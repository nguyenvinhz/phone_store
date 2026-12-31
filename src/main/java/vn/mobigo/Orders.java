package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/orders")
class Orders {
    // Stock has already been deducted. Shipping is no longer on the shop floor.
    static final String HELD="""
        (t.status IN ('INTERNAL_NEW','INTERNAL_CHECK','AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT',
                      'NEW','CONFIRMED','READY_FOR_PICKUP','CANCEL_REQUESTED')
         AND (x.code IS NULL OR x.allocated)
         AND (? OR EXISTS(SELECT 1 FROM live_orders lo WHERE lo.code=t.code)))
        """;
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Warranties warranties;
    private final TransactionTemplate tx;
    private final Storefront shop;
    Orders(JdbcTemplate db, Accounts accounts,Warranties warranties,TransactionTemplate tx,Storefront shop) {
        this.shop=shop;
        this.db=db;
        this.accounts=accounts;
        this.warranties=warranties;
        this.tx=tx;
    }

    @org.springframework.beans.factory.annotation.Autowired private CarrierGateway carriers;

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean sales,HttpSession session) {
        return find(sales,null,session);
    }

    @GetMapping("/{code}")
    @Transactional(readOnly=true)
    Map<String,Object> receipt(@PathVariable String code,HttpSession session) {
        var rows=find(false,code,session);
        if(rows.isEmpty())throw new Problem(404,"Không tìm thấy đơn hàng.");
        return rows.getFirst();
    }

    private List<Map<String,Object>> find(boolean sales,String code,HttpSession session) {
        var user=accounts.current(session);
        if(sales) allow(user.sales());
        var rows=db.queryForList("""
            SELECT t.code,t.recipient,t.phone,t.address,t.note,t.subtotal,t.shipping,t.discount,
                t.subtotal+t.shipping-t.discount AS total,t.status,t.created,UNIX_TIMESTAMP(t.created)*1000 AS createdMs,
                IFNULL(t.delivered>=NOW()-INTERVAL 7 DAY,0) AS returnable,t.delivered IS NOT NULL AS received,
                UNIX_TIMESTAMP(t.delivered+INTERVAL 7 DAY)*1000 AS returnUntilMs,
                EXISTS(SELECT 1 FROM warranty_cases wc WHERE wc.code=t.code AND wc.status IN (%s)) AS openWarranty,
                w.code IS NOT NULL AS isInternal,a.location_id IS NOT NULL AS appointment,
                x.code IS NOT NULL AS isTrial,IFNULL(x.allocated,0) AS allocated,
                %s AS holdsStock,
                CASE WHEN w.code IS NOT NULL THEN 'INTERNAL'
                     WHEN t.status IN ('AWAITING_STOCK','DEPOSIT_READY') THEN 'RESERVED'
                     WHEN x.deposit_confirmed THEN 'DEPOSIT_PAID'
                     WHEN x.code IS NOT NULL AND t.status='AWAITING_PAYMENT' THEN 'PENDING'
                     WHEN x.code IS NOT NULL AND d.code IS NOT NULL THEN 'CANCELLED'
                     WHEN f.id IS NOT NULL THEN 'INSTALLMENT'
                     WHEN d.code IS NOT NULL AND p.state='PAID' THEN 'DEPOSIT_PAID'
                     ELSE COALESCE(p.state,'COD') END AS payment,
                (? AND p.state='PENDING' AND NOT EXISTS(SELECT 1 FROM live_orders l WHERE l.code=t.code)) AS priorPayment,
                IF(?,NULL,p.amount) AS paymentTotal,t.buyer AS buyerId,
                k.location_name AS pickupName,k.hours AS pickupHours,
                UNIX_TIMESTAMP(COALESCE(h.expires,dh.expires))*1000 AS pickupExpires,
                TIMESTAMPDIFF(SECOND,NOW(),h.expires) AS pickupSecondsLeft,
                COALESCE(d.amount,0) AS deposit,IF(p.state='PAID' OR x.deposit_confirmed,COALESCE(d.amount,0),0) AS depositPaid,
                b.code IS NOT NULL AS invoiceRequested,b.source IS NOT NULL AS invoiceIssued,
                sh.carrier,sh.tracking,UNIX_TIMESTAMP(sh.dispatched)*1000 AS dispatchedMs,
                cu.detail AS carrierStatus,cu.event_at AS carrierEventMs,UNIX_TIMESTAMP(cu.checked_at)*1000 AS carrierCheckedMs
            FROM orders t
            LEFT JOIN payos_payments p ON p.buyer=t.buyer AND p.token=t.token
            LEFT JOIN order_pickups k ON k.code=t.code
            LEFT JOIN appointment_areas a ON a.location_id=k.location_id
            LEFT JOIN internal_orders w ON w.code=t.code
            LEFT JOIN trial_orders x ON x.code=t.code
            LEFT JOIN pickup_holds h ON h.code=t.code LEFT JOIN deposit_holds dh ON dh.code=t.code
            LEFT JOIN delivery_deposits d ON d.code=t.code
            LEFT JOIN installment_requests f ON f.order_code=t.code
            LEFT JOIN order_invoices b ON b.code=t.code
            LEFT JOIN order_shipments sh ON sh.code=t.code
            LEFT JOIN carrier_updates cu ON cu.code=t.code
            WHERE (? OR (t.buyer=? AND w.code IS NULL)) AND (? IS NULL OR t.code=?) AND %s
            ORDER BY t.created DESC,t.code
            """.formatted(Warranties.OPEN,HELD,shop.orderScope("t")),!shop.live(),shop.live(),sales,sales,user.id(),code,code);
        if(rows.isEmpty()) return rows;
        var codes=rows.stream().map(row->row.get("code")).toArray();
        String keys=String.join(",",Collections.nCopies(codes.length,"?"));
        var lines=db.queryForList("""
            SELECT l.*,m.image,o.model,o.color,ci.image AS colorImage,r.rating FROM order_lines l JOIN offers o ON l.offer=o.id
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            JOIN models m ON m.id=o.model LEFT JOIN reviews r ON r.code=l.code AND r.offer=l.offer
            WHERE l.code IN (
            """+keys+") ORDER BY l.code,l.offer",codes);
        if(sales){
            var allocations=db.queryForList("""
                SELECT a.code,a.offer,a.qty,p.name FROM branch_allocations a JOIN pickup_locations p ON p.id=a.location_id
                WHERE a.code IN (
                """+keys+") ORDER BY a.code,a.offer,a.location_id",codes);
            var byLine=new HashMap<String,List<Map<String,Object>>>();
            for(var a:allocations)byLine.computeIfAbsent(a.get("code")+":"+a.get("offer"),k->new ArrayList<>()).add(a);
            for(var line:lines)line.put("sources",byLine.getOrDefault(line.get("code")+":"+line.get("offer"),List.of()));
        }
        var events=db.queryForList("SELECT code,status,reason,created,UNIX_TIMESTAMP(created)*1000 AS createdMs FROM order_events WHERE code IN ("+keys+") ORDER BY id",codes);
        var itemsByOrder=byOrder(lines);
        var historyByOrder=byOrder(events);
        var notesByOrder=sales?byOrder(db.queryForList("""
            SELECT n.code,n.id,n.body,a.name AS operatorName,UNIX_TIMESTAMP(n.created_at)*1000 AS createdMs
            FROM order_staff_notes n JOIN accounts a ON a.id=n.operator_id WHERE n.code IN (
            """+keys+") ORDER BY n.id DESC",codes)):Map.<String,List<Map<String,Object>>>of();
        for(var row:rows) {
            boolean due=Set.of("UNDELIVERED","CANCEL_REQUESTED").contains(row.get("status")) &&
                Set.of("PAID","INSTALLMENT","DEPOSIT_PAID").contains(row.get("payment"));
            row.put("refundDue",due);
            long depositPaid=((Number)row.get("depositPaid")).longValue();
            long total=((Number)row.get("total")).longValue();
            row.put("refundAmount",due&&depositPaid>0?depositPaid:total);
            row.put("balance",total-depositPaid);
            boolean own=((Number)row.remove("buyerId")).longValue()==user.id();
            if(sales&&!own)row.put("staffNotes",notesByOrder.getOrDefault(row.get("code"),List.of()));
            if(!sales)row.remove("holdsStock");
            if(sales&&!own&&row.get("carrier") instanceof String carrier&&"SHIPPING".equals(row.get("status"))){
                String platform=CarrierSync.standardName(carrier);
                if(Set.of("GHN","GHTK").contains(platform))row.put("canSync",carriers!=null&&carriers.configured(platform));
            }
            row.put("canRecordRefund",due && sales && user.admin() && !own);
            row.put("canProcess",sales && (!own||"INTERNAL".equals(row.get("payment"))) && (user.admin() || !"RETURN_REQUESTED".equals(row.get("status"))));
            row.put("items",itemsByOrder.getOrDefault(row.get("code"),List.of()));
            row.put("events",historyByOrder.getOrDefault(row.get("code"),List.of()));
        }
        return rows;
    }
    record Note(String body) {}
    @PostMapping("/{code}/notes")
    @Transactional
    void note(@PathVariable String code,@RequestBody Note input,HttpSession session){
        var operator=accounts.current(session);
        allow(operator.sales());
        shop.requireOrder(code);
        var buyers=db.queryForList("SELECT buyer FROM orders WHERE code=?",Long.class,code);
        if(buyers.isEmpty())throw new Problem(404,"Không tìm thấy đơn hàng.");
        allow(operator.id()!=buyers.getFirst());
        db.update("INSERT INTO order_staff_notes(code,operator_id,body) VALUES(?,?,?)",
            code,operator.id(),clean(input.body,3,500,"Ghi chú nội bộ"));
    }
    static Map<String,List<Map<String,Object>>> byOrder(List<Map<String,Object>> rows) {
        var grouped=new HashMap<String,List<Map<String,Object>>>();
        for(var row:rows)grouped.computeIfAbsent((String)row.get("code"),key->new ArrayList<>()).add(row);
        return grouped;
    }
    private static final Map<String,Set<String>> STEPS=Map.of(
        "INTERNAL_NEW",Set.of("INTERNAL_CHECK","CANCELLED"),
        "INTERNAL_CHECK",Set.of("INTERNAL_DONE","CANCELLED"),
        "AWAITING_STOCK",Set.of("DEPOSIT_READY","CANCELLED"),
        "DEPOSIT_READY",Set.of("CANCELLED"),
        "NEW",Set.of("CONFIRMED","CANCELLED"),
        "CONFIRMED",Set.of("SHIPPING","CANCELLED"),
        "SHIPPING",Set.of("DELIVERED","UNDELIVERED"),
        "RETURN_REQUESTED",Set.of("REFUNDED","REJECTED"));
    record Dispatch(boolean inHouse,String carrier,String tracking,List<Long> packed) {}
    record Change(String status,String reason,Dispatch dispatch) {
        Change(String status,String reason){this(status,reason,null);}
    }

    // The order is locked by transition. A handoff and its status event commit together.
    private void dispatch(String code,Dispatch d){
        check(d!=null&&d.packed!=null,"Kiểm tra từng phiên bản trước khi giao hàng.");
        var expected=db.queryForList("SELECT offer FROM order_lines WHERE code=?",Long.class,code);
        check(!expected.isEmpty()&&expected.size()==d.packed.size()&&new HashSet<>(d.packed).containsAll(expected),
            "Danh sách đóng gói chưa khớp đơn hàng. Vui lòng kiểm tra lại.");
        String carrier=d.inHouse?"MobiGo":clean(d.carrier,2,64,"Đơn vị vận chuyển").replaceAll("\\s+"," ");
        String tracking=d.inHouse?code:clean(d.tracking,3,48,"Mã vận đơn");
        if(!d.inHouse){
            check(!carrier.equalsIgnoreCase("MobiGo")&&carrier.matches("[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} .&+()/-]*"),
                "Nhập tên đơn vị vận chuyển hoặc chọn MobiGo tự giao.");
            check(tracking.matches("[a-zA-Z0-9][a-zA-Z0-9_.-]{2,47}"),"Mã vận đơn chỉ gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.");
        }
        carrier=CarrierSync.standardName(carrier);
        try{
            db.update("INSERT INTO order_shipments(code,carrier,tracking) VALUES(?,?,?)",code,carrier,tracking);
        }catch(org.springframework.dao.DuplicateKeyException duplicate){
            throw new Problem(409,"Mã vận đơn đã được sử dụng. Vui lòng kiểm tra lại.");
        }
    }
    record State(long buyer,String status,boolean withinWeek,boolean pickup,boolean installment,boolean deposit,boolean expiredHold,boolean trial,boolean confirmedDeposit) {}
    @PostMapping("/{code}")
    @Transactional
    void transition(@PathVariable String code,@RequestBody Change c,HttpSession session) {
        var u=accounts.current(session);
        shop.requireOrder(code);
        var t=db.queryForObject("""
            SELECT o.buyer,o.status,o.delivered>=NOW()-INTERVAL 7 DAY,k.code IS NOT NULL,f.id IS NOT NULL,
                d.code IS NOT NULL,COALESCE(h.expires,dh.expires)<=NOW(),x.code IS NOT NULL,x.deposit_confirmed
            FROM orders o LEFT JOIN order_pickups k ON k.code=o.code LEFT JOIN pickup_holds h ON h.code=o.code LEFT JOIN deposit_holds dh ON dh.code=o.code
            LEFT JOIN delivery_deposits d ON d.code=o.code
            LEFT JOIN trial_orders x ON x.code=o.code
            LEFT JOIN installment_requests f ON f.order_code=o.code WHERE o.code=? FOR UPDATE
            """,(rs,i)->new State(rs.getLong(1),rs.getString(2),rs.getBoolean(3),rs.getBoolean(4),rs.getBoolean(5),
                rs.getBoolean(6),rs.getBoolean(7),rs.getBoolean(8),rs.getBoolean(9)),code);
        boolean buyer=t.buyer==u.id(), staff=u.sales();
        allow(buyer||staff);
        String next=clean(c.status,2,30,"Trạng thái");
        boolean internal=t.status.startsWith("INTERNAL_");
        if(internal)allow(staff);
        if(next.equals("REFUNDED"))allow(u.admin()&&!buyer);
        boolean cancelRefund=next.equals("REFUNDED")&&t.status.equals("CANCEL_REQUESTED");
        boolean paymentRefund=next.equals("REFUNDED")&&(t.status.equals("UNDELIVERED")||cancelRefund);
        if(paymentRefund) {
            // Only the platform can attest an external refund for this undelivered parcel.
            // Its inventory was already restored when the delivery failed.
            allow(u.admin() && !buyer);
            int paid=db.queryForObject("""
                SELECT COUNT(*) FROM orders o JOIN payos_payments p ON p.buyer=o.buyer AND p.token=o.token
                WHERE o.code=? AND p.state='PAID'
                """,Integer.class,code);
            if(paid!=1&&!t.installment&&!t.confirmedDeposit)throw new Problem(409,"Đơn này chưa ghi nhận thanh toán trước.");
        }
        if(next.equals("CANCELLED") && (t.installment||t.confirmedDeposit||db.queryForObject("""
            SELECT COUNT(*) FROM orders o JOIN payos_payments p ON p.buyer=o.buyer AND p.token=o.token
            WHERE o.code=?
            """,Integer.class,code)>0)) throw new Problem(409,"Đơn đã có phương thức thanh toán trước cần đối soát trước khi hủy.");
        // Only the linked test buyer can simulate a deposit. No payment row or external call.
        boolean trialPayment=t.trial&&t.deposit&&buyer&&(
            t.status.equals("DEPOSIT_READY")&&next.equals("AWAITING_PAYMENT")||
            t.status.equals("AWAITING_PAYMENT")&&next.equals("NEW"));
        boolean trialCancel=t.trial&&t.status.equals("AWAITING_PAYMENT")&&next.equals("CANCELLED");
        boolean canReturn=buyer && next.equals("RETURN_REQUESTED") && t.status.equals("DELIVERED") && t.withinWeek;
        boolean canCancel=buyer && next.equals("CANCELLED") &&
            (Set.of("NEW","AWAITING_STOCK","DEPOSIT_READY").contains(t.status) || t.pickup && t.status.equals("READY_FOR_PICKUP"));
        boolean requestCancellation=t.deposit&&next.equals("CANCEL_REQUESTED")&&Set.of("NEW","CONFIRMED").contains(t.status);
        Set<String> steps=STEPS.getOrDefault(t.status,Set.of());
        if(t.pickup && t.status.equals("CONFIRMED"))steps=Set.of("READY_FOR_PICKUP","CANCELLED");
        if(t.pickup && t.status.equals("READY_FOR_PICKUP"))steps=Set.of("DELIVERED","UNDELIVERED","CANCELLED");
        boolean canProcess=staff && (!buyer||internal) && steps.contains(next) && (u.admin()||!t.status.equals("RETURN_REQUESTED"));
        if(!canCancel&&!canReturn&&!canProcess&&!paymentRefund&&!requestCancellation&&!trialPayment&&!trialCancel)
            throw new Problem(409,"Không thể chuyển trạng thái này. Hãy tải lại đơn hàng.");
        if(t.expiredHold&&(trialPayment||Set.of("CONFIRMED","READY_FOR_PICKUP","DELIVERED","DEPOSIT_READY").contains(next)))
            throw new Problem(409,"Lượt giữ máy đã hết hạn.");
        if(canReturn && warranties.hasOpenCases(code))
            throw new Problem(409,"Đơn đang có hồ sơ bảo hành. Vui lòng đóng hồ sơ trước khi yêu cầu trả hàng.");
        boolean earlyCancel=canCancel&&!t.status.equals("READY_FOR_PICKUP");
        boolean required=!earlyCancel&&Set.of("CANCELLED","CANCEL_REQUESTED","RETURN_REQUESTED","REJECTED","UNDELIVERED","REFUNDED").contains(next);
        String reason=clean(c.reason,required?3:0,300,"Lý do hoặc mã đối soát");
        if(earlyCancel&&reason.isEmpty())reason="Khách hủy trước khi xác nhận";
        if(next.equals("SHIPPING")&&!t.trial)dispatch(code,c.dispatch);
        else check(c.dispatch==null,"Không thể bàn giao vận chuyển ở bước này.");
        if(trialPayment){
            shop.requireOpen(true);
            if(next.equals("AWAITING_PAYMENT")){
                db.update("UPDATE deposit_holds SET expires=NOW()+INTERVAL 15 MINUTE WHERE code=?",code);
                reason="Mở phiên đặt cọc thử trong 15 phút";
            }else{
                db.update("UPDATE trial_orders SET deposit_confirmed=true WHERE code=?",code);
                db.update("DELETE FROM deposit_holds WHERE code=?",code);
                reason="Đã xác nhận cọc thử, không chuyển tiền";
            }
        }
        if(next.equals("READY_FOR_PICKUP")&&db.queryForObject("""
            SELECT COUNT(*) FROM order_pickups k JOIN appointment_areas a ON k.location_id=a.location_id
            WHERE k.code=?
            """,Integer.class,code)>0){
            String address=clean(reason,12,250,"Địa chỉ nhận máy đã hẹn");
            check(!Storefront.fictional(address)&&!address.startsWith("Khu vực "),"Nhập địa chỉ quầy nhận máy cụ thể.");
            db.update("UPDATE orders SET address=? WHERE code=?",address,code);
        }
        if(next.equals("DEPOSIT_READY")){
            shop.requireOpen(true);
            check(t.deposit&&!t.pickup,"Đơn không hỗ trợ đặt cọc.");
            check(db.update("UPDATE deposit_holds SET expires=NOW()+INTERVAL 24 HOUR WHERE code=? AND expires>NOW()",code)==1,
                "Đã hết hạn giữ hàng.");
            reason=t.trial?"Đã kiểm tra đủ máy. Khách có thể thử đặt cọc trong 24 giờ.":"Đã kiểm tra đủ máy, mời khách đặt cọc trong 24 giờ.";
        }
        if(paymentRefund&&!t.trial)check(reason.matches("[a-zA-Z0-9][a-zA-Z0-9_./-]{2,63}"),
            "Nhập mã đối soát nội bộ từ 3 đến 64 ký tự, không chứa khoảng trắng.");
        db.update("UPDATE orders SET status=?,delivered=IF(?='DELIVERED',NOW(),delivered) WHERE code=?",next,next,code);
        if(next.equals("READY_FOR_PICKUP"))db.update("UPDATE pickup_holds SET expires=TIMESTAMPADD(HOUR,?,NOW()) WHERE code=?",
            Checkout.PICKUP_READY_HOURS,code);
        // Customer returns require a quality inspection before manual resale.
        if(next.equals("CANCELLED")||next.equals("UNDELIVERED")||next.equals("INTERNAL_DONE")||cancelRefund||
            t.trial&&next.equals("REFUNDED"))shop.restock(code);
        db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,?,?,?)",code,next,u.id(),reason);
    }

    @Scheduled(initialDelay=30000,fixedDelay=60000)
    void expirePickupHolds() {
        var codes=db.queryForList("""
            SELECT o.code FROM orders o LEFT JOIN pickup_holds h ON h.code=o.code LEFT JOIN deposit_holds dh ON dh.code=o.code
            WHERE o.status IN ('NEW','CONFIRMED','READY_FOR_PICKUP','AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT') AND COALESCE(h.expires,dh.expires)<=NOW()
            AND %s ORDER BY COALESCE(h.expires,dh.expires) LIMIT 30
            """.formatted(shop.orderScope("o")),String.class);
        for(String code:codes)tx.executeWithoutResult(ignored->expireHold(code));
    }

    private void expireHold(String code) {
        if(db.update("""
            UPDATE orders o LEFT JOIN pickup_holds h ON h.code=o.code LEFT JOIN deposit_holds dh ON dh.code=o.code SET o.status='CANCELLED'
            WHERE o.code=? AND o.status IN ('NEW','CONFIRMED','READY_FOR_PICKUP','AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT') AND COALESCE(h.expires,dh.expires)<=NOW()
            """,code)!=1)return;
        shop.restock(code);
        db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,'CANCELLED',?,'Lượt giữ máy đã hết hạn')",
            code,Accounts.OWNER);
    }

    record Review(long offer,int rating,String body) {}
    @PostMapping("/{code}/reviews")
    @Transactional
    void review(@PathVariable String code,@RequestBody Review r,HttpSession session) {
        long buyer=accounts.current(session).id();
        shop.requireOrder(code);
        shop.requireCommercialOrder(code);
        check(r.rating>=1 && r.rating<=5,"Chọn từ 1 đến 5 sao.");
        int n=db.update("""
            INSERT INTO reviews(code,offer,rating,body)
            SELECT t.code,l.offer,?,? FROM orders t JOIN order_lines l ON t.code=l.code
            WHERE t.code=? AND t.buyer=? AND l.offer=? AND t.delivered IS NOT NULL
            """,r.rating,clean(r.body,3,500,"Nhận xét"),code,buyer,r.offer);
        allow(n==1);
    }
}
