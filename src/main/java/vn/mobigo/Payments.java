package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.util.*;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
class Payments {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final PayGateway gateway;
    private final TransactionTemplate tx;
    private final EmailCodes emailCodes;
    @Value("${mobigo.revision:local}") private String revision;

    private final Storefront shop;
    Payments(JdbcTemplate db,Accounts accounts,PayGateway gateway,TransactionTemplate tx,EmailCodes emailCodes,Storefront shop) {
        this.shop=shop;
        this.db=db; this.accounts=accounts; this.gateway=gateway; this.tx=tx; this.emailCodes=emailCodes;
    }

    @GetMapping("/api/health")
    Object health() {
        db.queryForObject("SELECT 1",Integer.class);
        return Map.of("revision",revision,"payos",gateway.enabled(),"webhook",gateway.webhookReady(),
            "mail",emailCodes.enabled(),"orderDeskReady",shop.release()&&CustomerOrderImport.ready(db));
    }

    // Redirect query parameters are untrusted. Only a signed notification or API response can settle a payment.
    @GetMapping("/payos/return")
    ResponseEntity<Void> back() {
        return ResponseEntity.status(303).header("Location","/#orders").build();
    }

    record Payment(long code,long amount,String state,long expires,String link,String url,long buyer,String token){}
    private Payment find(long code,boolean lock) {
        var rows=db.query("""
            SELECT order_code,amount,state,expires,link_id,checkout_url,buyer,token
            FROM payos_payments WHERE order_code=?
            """+(lock?" FOR UPDATE":""),(r,i)->new Payment(r.getLong(1),r.getLong(2),r.getString(3),
                r.getLong(4),r.getString(5),r.getString(6),r.getLong(7),r.getString(8)),code);
        return rows.isEmpty()?null:rows.getFirst();
    }
    private static long now(){return Instant.now().getEpochSecond();}

    @PostMapping("/api/payos/{order}/link")
    Object link(@PathVariable String order,HttpSession session) {
        if(!gateway.enabled()) throw new Problem(503,"Thanh toán payOS chưa được bật.");
        long buyer=tx.execute(ignored->{
            long id=accounts.current(session).id();
            startDeposit(order,id);
            return id;
        });
        // Commit the payment number before contacting payOS so retries always use the same number.
        return tx.execute(ignored->openLink(order,buyer));
    }

    private void startDeposit(String order,long buyer){
        shop.requireCommercialOrder(order);
        if(shop.live()&&db.queryForObject("SELECT COUNT(*) FROM live_orders WHERE code=?",Integer.class,order)==0)
            throw new Problem(409,"Phiên này đã đóng. Vui lòng kiểm tra đơn hàng trước khi đặt lại.");
        // Do not start the 15-minute payOS window until the buyer opens a confirmed deposit.
        var waiting=db.queryForList("""
            SELECT o.status,o.token,d.amount,IF(h.expires<=NOW(),1,0) AS expired
            FROM orders o JOIN delivery_deposits d ON d.code=o.code JOIN deposit_holds h ON h.code=o.code
            WHERE o.code=? AND o.buyer=? AND o.status IN ('AWAITING_STOCK','DEPOSIT_READY') FOR UPDATE
            """,order,buyer);
        if(!waiting.isEmpty()){
            var row=waiting.getFirst();
            if(!"DEPOSIT_READY".equals(row.get("status"))||((Number)row.get("expired")).intValue()!=0)
                throw new Problem(409,"Chưa có xác nhận hàng hoặc đã hết hạn giữ máy.");
            shop.requireOpen(true);
            Checkout.createPayment(db,buyer,(String)row.get("token"),((Number)row.get("amount")).longValue());
            db.update("DELETE FROM deposit_holds WHERE code=?",order);
            db.update("UPDATE orders SET status='AWAITING_PAYMENT' WHERE code=?",order);
            db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,'AWAITING_PAYMENT',?,'Mở phiên đặt cọc 15 phút')",order,buyer);
        }
    }
    private Object openLink(String order,long buyer){
        long code=db.queryForObject("""
            SELECT p.order_code FROM orders o JOIN payos_payments p ON p.buyer=o.buyer AND p.token=o.token
            WHERE o.code=? AND o.buyer=?
            """,Long.class,order,buyer);
        // Serialize link creation for this checkout only, after the inventory transaction has committed.
        var p=find(code,true);
        if(!"PENDING".equals(p.state) || now()>=p.expires)
            throw new Problem(409,"Phiên thanh toán đã kết thúc. Hãy tải lại đơn hàng.");
        if(p.url!=null) return Map.of("url",p.url);
        var created=gateway.create(code,p.amount,p.expires);
        db.update("UPDATE payos_payments SET link_id=?,checkout_url=? WHERE order_code=?",created.id(),created.url(),code);
        return Map.of("url",created.url());
    }

    @PostMapping(value="/api/payos/webhook",consumes=MediaType.APPLICATION_JSON_VALUE)
    void webhook(@RequestBody String body) {
        if(!gateway.enabled()) throw new Problem(503,"payOS chưa sẵn sàng.");
        check(body.length()<32768,"Webhook quá lớn.");
        var data=gateway.verify(body);
        if(!"00".equals(data.getCode())) return;
        var p=find(data.getOrderCode(),false);
        if(p==null) return; // payOS sends a signed example when registering the webhook.
        check("VND".equals(data.getCurrency()) && data.getAmount()==p.amount &&
              data.getPaymentLinkId().equals(p.link),"Sai giao dịch hoặc số tiền.");
        finish(p,true);
    }

    @Scheduled(initialDelay=15000,fixedDelay=20000)
    void reconcile() {
        // Poll as a fallback when the browser closes or the webhook is delayed.
        var codes=db.queryForList("""
            SELECT order_code FROM payos_payments WHERE state='PENDING' AND checked_at<UNIX_TIMESTAMP()-30
            AND (link_id IS NOT NULL OR expires<=UNIX_TIMESTAMP()) ORDER BY checked_at LIMIT 15
            """,Long.class);
        for(long code:codes) {
            try {
                db.update("UPDATE payos_payments SET checked_at=UNIX_TIMESTAMP() WHERE order_code=?",code);
                refresh(code);
            } catch(RuntimeException ex) {
                LoggerFactory.getLogger(Payments.class).warn("Payment reconciliation deferred for {} ({})",code,ex.getClass().getSimpleName());
            }
        }
    }
    void refresh(long code) {
        var p=find(code,false);
        if(p==null || !"PENDING".equals(p.state))return;
        if(p.link==null) {
            if(now()>=p.expires) finish(p,false);
            return;
        }
        if(!gateway.enabled())return;
        var status=gateway.query(p.link);
        check(status.code()==code && status.amount()==p.amount && p.link.equals(status.id()),"Sai phiên payOS.");
        switch(status.state()) {
            case PAID -> { if(status.paid()==p.amount) finish(p,true); }
            case EXPIRED,CANCELLED,FAILED -> { if(status.paid()==0) finish(p,false); }
            default -> { /* Keep the reservation during processing or partial payment. */ }
        }
    }

    private void finish(Payment snapshot,boolean paid) {
        tx.executeWithoutResult(ignored->{
            var p=find(snapshot.code,true);
            if(!p.state.equals("PENDING") || !Objects.equals(snapshot.link,p.link))return;
            var orders=db.queryForList("""
                SELECT code FROM orders WHERE buyer=? AND token=? AND status='AWAITING_PAYMENT' FOR UPDATE
                """,String.class,p.buyer,p.token);
            if(orders.isEmpty())throw new IllegalStateException("Missing reserved orders");
            String status=paid?"NEW":"CANCELLED";
            for(String order:orders) {
                boolean deposit=db.queryForObject("SELECT COUNT(*) FROM delivery_deposits WHERE code=?",Integer.class,order)>0;
                String reason=paid?(deposit?"Đã xác nhận tiền cọc qua payOS":"Đã nhận thanh toán qua payOS"):
                    (deposit?"Phiên đặt cọc đã hủy hoặc hết hạn":"Phiên payOS đã hủy hoặc hết hạn");
                if(!paid)shop.restock(order);
                db.update("UPDATE orders SET status=? WHERE code=?",status,order);
                db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,?,?,?)",order,status,p.buyer,reason);
            }
            db.update("UPDATE payos_payments SET state=? WHERE order_code=?",paid?"PAID":"CANCELLED",p.code);
        });
    }
}
