package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/sample-orders")
class SampleOrders {
    @ModelAttribute
    void checkAccess(){shop.requireTraining();}
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;
    private final int percent;
    private static final Map<String,String> LOCATIONS=Map.of(
        "sample-0","MobiGo Bến Thành","sample-1","MobiGo Hoàn Kiếm","sample-2","MobiGo Hải Châu",
        "sample-3","MobiGo Ninh Kiều","sample-4","MobiGo Lê Chân","sample-5","MobiGo Nha Trang");

    SampleOrders(JdbcTemplate db,Accounts accounts,Storefront shop,
                 @Value("${mobigo.delivery-deposit-percent:10}") int percent) {
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
        this.percent=percent;
    }

    record Request(UUID token,String method,String point,boolean coupon,List<Checkout.Item> items) {}
    record Receipt(String code) {}
    @PostMapping
    @Transactional
    Receipt create(@RequestBody Request request,HttpSession session) {
        var user=accounts.current(session);
        allow(!user.admin());
        check(request.token!=null,"Thiếu mã đặt thử.");
        check(request.method!=null&&Set.of("pickup","home","fast").contains(request.method),"Chọn cách nhận máy.");
        boolean pickup=request.method.equals("pickup");
        String location=request.point==null?null:LOCATIONS.get(request.point);
        check(pickup?location!=null:request.point==null,"Chọn lại điểm nhận mẫu.");
        var sorted=Checkout.sortedItems(request.items);
        // Serialize retries per customer, including a retry after the last unit was reserved.
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,user.id());
        var prior=db.queryForList("""
            SELECT code,fingerprint=SHA2(?,256) AS matchesRequest FROM sample_orders
            WHERE buyer=? AND token=? FOR SHARE
            """,request.toString(),user.id(),request.token.toString());
        if(!prior.isEmpty()){
            if(((Number)prior.getFirst().get("matchesRequest")).intValue()!=1)
                throw new Problem(409,"Phiên này đã đặt một đơn khác. Hãy kiểm tra đơn của bạn.");
            return new Receipt((String)prior.getFirst().get("code"));
        }
        if(shop.open(true)||!Boolean.TRUE.equals(db.queryForObject(
                "SELECT enabled FROM sample_settings WHERE id=1 FOR SHARE",Boolean.class)))
            throw new Problem(409,"Cửa hàng đã ngừng nhận đơn mẫu.");
        String code="MAU-"+UUID.randomUUID().toString().replace("-","").substring(0,16).toUpperCase(Locale.ROOT);
        save(code,user.id(),user.id(),request,location,sorted);
        return new Receipt(code);
    }

    // Only invoked by the startup transaction. No synthetic users or login credentials.
    void seedExamples() {
        if(!shop.samples(shop.open(true))||
            db.queryForObject("SELECT EXISTS(SELECT 1 FROM sample_orders)",Boolean.class))return;
        var items=db.query("""
            SELECT MIN(o.id) FROM offers o JOIN models m ON m.id=o.model
            JOIN sample_order_stock b ON b.offer=o.id
            LEFT JOIN verified_offers v ON v.offer=o.id
            WHERE o.seller=? AND o.active AND m.active AND v.offer IS NULL AND b.available>=4
            GROUP BY m.id ORDER BY MIN(o.id) LIMIT 2
            """,(r,i)->r.getLong(1),Accounts.OWNER);
        for(int i=0;i<items.size();i++){
            long offer=items.get(i);
            long price=db.queryForObject("SELECT price FROM sample_inventory WHERE offer=?",Long.class,offer);
            var line=new Checkout.Item(offer,1,price);
            String code=i==0?"MAU-GIU-MAY":"MAU-GIAO-NHANH";
            var request=new Request(UUID.randomUUID(),i==0?"pickup":"fast",i==0?"sample-0":null,price>=10000000,List.of(line));
            save(code,null,null,request,i==0?LOCATIONS.get(request.point):null,request.items);
            if(i==1)apply(code,"CONFIRMED",null);
        }
    }

    // Called only in the transaction finalizing an accepted training quote.
    String fromInstallment(long buyer,long offer,long price,Accounts.User creator) {
        allow(creator.admin());
        String code="MAU-"+UUID.randomUUID().toString().replace("-","").substring(0,16).toUpperCase(Locale.ROOT);
        var items=List.of(new Checkout.Item(offer,1,price));
        save(code,buyer,creator.id(),new Request(UUID.randomUUID(),"financed",null,false,items),null,items);
        return code;
    }

    private void save(String code,Long buyer,Long actor,Request request,String location,Collection<Checkout.Item> sorted) {
        var lines=new ArrayList<Checkout.Line>();
        for(var item:sorted){
            var rows=db.query("""
                SELECT o.id,CONCAT(m.name,IF(e.preowned,' · Cũ',''),' · ',o.storage,' GB · ',o.color),
                    b.available,s.price
                FROM offers o JOIN models m ON m.id=o.model
                JOIN sample_inventory s ON s.offer=o.id JOIN sample_order_stock b ON b.offer=s.offer
                LEFT JOIN verified_offers v ON v.offer=o.id LEFT JOIN model_editions e ON e.model=m.id
                WHERE o.id=? AND o.seller=? AND o.active AND m.active AND v.offer IS NULL FOR UPDATE
                """,(r,i)->new Checkout.Line(r.getLong(1),r.getString(2),r.getInt(3),r.getLong(4),item.qty()),
                item.offer(),Accounts.OWNER);
            if(rows.isEmpty()||rows.getFirst().price()!=item.price())
                throw new Problem(409,"Phiên bản hoặc giá mẫu đã thay đổi. Vui lòng chọn lại.");
            var line=rows.getFirst();
            if(line.stock()<line.qty())throw new Problem(409,line.label()+" chỉ còn "+line.stock()+" máy mẫu.");
            lines.add(line);
        }
        var p=Checkout.totals(lines,request.coupon,request.method.equals("fast"),location!=null,
            request.method.equals("financed")?0:percent);
        db.update("""
            INSERT INTO sample_orders(code,buyer,token,fingerprint,method,pickup_name,subtotal,shipping,discount,deposit,status,expires)
            VALUES(?,?,?,SHA2(?,256),?,?,?,?,?,?,'NEW',IF(?,NOW()+INTERVAL 48 HOUR,NULL))
            """,code,buyer,request.token.toString(),request.toString(),request.method,location,
            p.subtotal(),p.shipping(),p.discount(),p.deposit(),location!=null&&buyer!=null);
        for(var l:lines){
            db.update("UPDATE sample_order_stock SET available=available-? WHERE offer=?",l.qty(),l.id());
            bumpStockRevision(db,l.id());
            db.update("INSERT INTO sample_order_lines(code,offer,label,price,qty) VALUES(?,?,?,?,?)",
                code,l.id(),l.label(),l.price(),l.qty());
        }
        event(code,"NEW",actor);
    }

    void restoreHoldDeadlines() {
        db.update("""
            UPDATE sample_orders SET expires=created+INTERVAL 48 HOUR
            WHERE buyer IS NOT NULL AND method='pickup' AND status IN ('NEW','CONFIRMED') AND expires IS NULL
            """);
    }

    // Recover only the initial actor of legacy sample orders from their matching approval event.
    void restoreInstallmentActors(){
        db.update("""
            UPDATE sample_order_events e
            JOIN sample_orders t ON t.code=e.code AND t.method='financed'
            JOIN sample_service_cases c ON c.order_code=t.code AND c.buyer=t.buyer
            JOIN sample_service_events s ON s.case_id=c.id AND s.status='ORDERED'
            SET e.actor=s.actor
            WHERE e.status='NEW' AND e.actor=t.buyer AND c.kind='installments'
              AND c.status='ORDERED' AND s.actor=? AND s.actor<>t.buyer
            """,Accounts.OWNER);
    }

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean sales,HttpSession session) {
        var user=accounts.current(session);
        if(sales)allow(user.sales());
        var rows=db.queryForList("""
            SELECT t.code,t.buyer,COALESCE(a.name,'Khách minh họa') AS customer,t.method,t.pickup_name AS pickupName,t.status,
                t.subtotal,t.shipping,t.discount,t.deposit,t.subtotal+t.shipping-t.discount AS total,
                UNIX_TIMESTAMP(t.created)*1000 AS createdMs,UNIX_TIMESTAMP(t.expires)*1000 AS expiresMs,
                UNIX_TIMESTAMP(NOW(3))*1000 AS nowMs,
                IF(t.status='DELIVERED',(SELECT UNIX_TIMESTAMP(MAX(d.created)+INTERVAL 7 DAY)*1000
                    FROM sample_order_events d WHERE d.code=t.code AND d.status='DELIVERED'),NULL) AS returnUntilMs,
                EXISTS(SELECT 1 FROM sample_service_cases c WHERE c.buyer=t.buyer AND c.order_code=t.code
                    AND c.kind IN ('warranty','invoices') AND c.status NOT IN ('WITHDRAWN','DECLINED','CLOSED','ISSUED')) AS serviceOpen
            FROM sample_orders t LEFT JOIN accounts a ON a.id=t.buyer
            WHERE (? OR t.buyer=?) ORDER BY t.created DESC,t.code
            """,sales,user.id());
        if(rows.isEmpty())return rows;
        var lines=Orders.byOrder(db.queryForList("""
            SELECT l.code,l.offer,l.label,l.qty,l.price,m.image,o.color,ci.image AS colorImage FROM sample_order_lines l
            JOIN sample_orders t ON t.code=l.code JOIN offers o ON o.id=l.offer JOIN models m ON m.id=o.model
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            WHERE (? OR t.buyer=?) ORDER BY l.code,l.offer
            """,sales,user.id()));
        var events=Orders.byOrder(db.queryForList("""
            SELECT e.code,e.status,UNIX_TIMESTAMP(e.created)*1000 AS createdMs,n.note,
                CASE WHEN e.actor IS NULL THEN 'Hệ thống' WHEN e.actor=t.buyer THEN 'Khách hàng'
                     WHEN ? THEN a.name ELSE 'Cửa hàng' END AS actor
            FROM sample_order_events e JOIN sample_orders t ON t.code=e.code LEFT JOIN accounts a ON a.id=e.actor
            LEFT JOIN sample_order_notes n ON n.event_id=e.id
            WHERE (? OR t.buyer=?) ORDER BY e.id
            """,sales,sales,user.id()));
        for(var row:rows){
            boolean own=row.remove("buyer") instanceof Number buyer&&buyer.longValue()==user.id();
            long now=((Number)row.remove("nowMs")).longValue();
            boolean expired=row.get("expiresMs") instanceof Number end&&end.longValue()<=now;
            boolean withinWeek=row.get("returnUntilMs") instanceof Number deadline&&deadline.longValue()>=now;
            boolean blocked=((Number)row.remove("serviceOpen")).intValue()!=0;
            row.put("returnBlocked",withinWeek&&blocked);
            row.put("actions",expired||sales&&own?List.of():actions((String)row.get("status"),
                row.get("pickupName")!=null,own,user.admin(),withinWeek&&!blocked));
            row.put("items",lines.get(row.get("code")));
            row.put("events",events.get(row.get("code")));
        }
        return rows;
    }

    private static List<String> actions(String status,boolean pickup,boolean own,boolean admin,boolean returnable) {
        if(own){
            if("DELIVERED".equals(status)&&returnable)return List.of("RETURN_REQUESTED");
            boolean canCancel="NEW".equals(status)||pickup&&"READY_FOR_PICKUP".equals(status);
            return canCancel?List.of("CANCELLED"):List.of();
        }
        return switch(status){
            case "NEW" -> List.of("CONFIRMED","CANCELLED");
            case "CONFIRMED" -> List.of(pickup?"READY_FOR_PICKUP":"SHIPPING","CANCELLED");
            case "READY_FOR_PICKUP" -> List.of("DELIVERED","CANCELLED");
            case "SHIPPING" -> List.of("DELIVERED","UNDELIVERED");
            case "RETURN_REQUESTED" -> admin?List.of("RETURN_RECEIVED","REJECTED"):List.of("RETURN_RECEIVED");
            case "RETURN_RECEIVED" -> admin?List.of("REFUNDED","REJECTED"):List.of();
            case "REFUNDED" -> admin?List.of("RESTOCKED","QUARANTINED"):List.of();
            default -> List.of();
        };
    }
    record Change(String status,String note) {
        Change(String status){this(status,null);}
    }
    private static final Set<String> ADMIN_STEPS=Set.of("REJECTED","REFUNDED","RESTOCKED","QUARANTINED");
    record State(long buyer,String status,boolean pickup,boolean expired) {}
    @PostMapping("/{code}")
    @Transactional
    void transition(@PathVariable String code,@RequestBody Change change,HttpSession session) {
        var user=accounts.current(session);
        var state=db.queryForObject("""
            SELECT buyer,status,pickup_name IS NOT NULL,expires<=NOW() FROM sample_orders
            WHERE code=? AND (? OR buyer=?) FOR UPDATE
            """,(r,i)->new State(r.getLong(1),r.getString(2),r.getBoolean(3),r.getBoolean(4)),code,user.sales(),user.id());
        boolean own=state.buyer==user.id();
        String next=clean(change.status,2,24,"Trạng thái");
        boolean request=next.equals("RETURN_REQUESTED");
        allow(!own||"CANCELLED".equals(next)||request);
        if(ADMIN_STEPS.contains(next))allow(user.admin());
        if(state.expired||!actions(state.status,state.pickup,own,user.admin(),request).contains(next))
            throw new Problem(409,"Không thể chuyển trạng thái. Vui lòng kiểm tra lại đơn mẫu.");
        if(request){
            // New warranty and invoice requests lock this same order before insertion.
            if(db.queryForList("""
                SELECT id FROM sample_order_events WHERE code=? AND status='DELIVERED'
                AND created>=NOW(3)-INTERVAL 7 DAY FOR SHARE
                """,Long.class,code).isEmpty())throw new Problem(409,"Đã hết 7 ngày trả hàng mẫu.");
            if(!db.queryForList("""
                SELECT id FROM sample_service_cases WHERE buyer=? AND order_code=?
                AND kind IN ('warranty','invoices') AND status NOT IN ('WITHDRAWN','DECLINED','CLOSED','ISSUED') FOR SHARE
                """,Long.class,user.id(),code).isEmpty())
                throw new Problem(409,"Đơn đang được xử lý bảo hành hoặc lập hóa đơn mẫu.");
        }
        boolean reason=request||next.equals("RETURN_RECEIVED")||ADMIN_STEPS.contains(next);
        String note=clean(change.note,reason?3:0,300,"Ghi chú");
        apply(code,next,user.id());
        if(!note.isEmpty())db.update("INSERT INTO sample_order_notes(event_id,note) VALUES(LAST_INSERT_ID(),?)",note);
    }

    private void event(String code,String status,Long actor) {
        db.update("INSERT INTO sample_order_events(code,status,actor) VALUES(?,?,?)",code,status,actor);
    }
    // Call after locking and changing sample_order_stock in the same transaction.
    static void bumpStockRevision(JdbcTemplate db,long offer) {
        db.update("""
            INSERT INTO sample_stock_revisions(offer,revision) VALUES(?,1)
            ON DUPLICATE KEY UPDATE revision=revision+1
            """,offer);
    }
    private void apply(String code,String status,Long actor) {
        db.update("""
            UPDATE sample_orders SET status=?,expires=CASE ? WHEN 'READY_FOR_PICKUP' THEN NOW()+INTERVAL 24 HOUR
                WHEN 'CONFIRMED' THEN expires ELSE NULL END
            WHERE code=?
            """,status,status,code);
        if(Set.of("CANCELLED","EXPIRED","UNDELIVERED","RESTOCKED").contains(status)){
            for(var line:db.queryForList("SELECT offer,qty FROM sample_order_lines WHERE code=? ORDER BY offer",code)){
                db.update("UPDATE sample_order_stock SET available=available+? WHERE offer=?",line.get("qty"),line.get("offer"));
                bumpStockRevision(db,((Number)line.get("offer")).longValue());
            }
        }
        event(code,status,actor);
    }

    @Scheduled(initialDelay=60000,fixedDelay=60000)
    @Transactional
    void expire() {
        if(shop.release())return;
        var codes=db.queryForList("""
            SELECT code FROM sample_orders WHERE status IN ('NEW','CONFIRMED','READY_FOR_PICKUP') AND expires<=NOW()
            ORDER BY expires LIMIT 100 FOR UPDATE SKIP LOCKED
            """,String.class);
        for(String code:codes)apply(code,"EXPIRED",null);
    }
}
