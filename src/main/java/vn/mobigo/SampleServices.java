package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

/** The training workflows do not call lenders, billing providers or live checkout. */
@RestController
@RequestMapping("/api/sample-services")
class SampleServices {
    @ModelAttribute
    void checkAccess(){shop.requireTraining();}
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;
    private final SampleOrders orders;

    SampleServices(JdbcTemplate db,Accounts accounts,Storefront shop,SampleOrders orders) {
        this.db=db;this.accounts=accounts;this.shop=shop;this.orders=orders;
    }
    enum Kind {installments,invoices,trade,warranty}
    record Request(UUID token,Kind kind,String orderCode,Long offer,Long price,int months,long upfront,String detail) {}
    record Change(String status,Long amount,String note) {}
    record Item(String label,long price,int quantity) {}
    record Ticket(long id,long buyer,Kind kind,String status,String orderCode,Long offer,long price) {}

    private void active(){
        if(!shop.samples(shop.open(true))||!db.queryForObject(
            "SELECT enabled FROM sample_settings WHERE id=1 FOR SHARE",Boolean.class))
            throw new Problem(409,"Cửa hàng đã tắt chế độ trải nghiệm.");
    }
    private static boolean manages(Accounts.User u,Kind kind){
        return u.admin()||kind==Kind.warranty&&u.support();
    }
    private static List<String> actions(Kind kind,String state,boolean own){
        if(own)return switch(kind){
            case installments -> switch(state){
                case "QUOTED" -> List.of("ACCEPTED","WITHDRAWN");
                case "REQUESTED","ACCEPTED" -> List.of("WITHDRAWN");
                default -> List.of();
            };
            case trade -> switch(state){
                case "REQUESTED","INSPECTION_REQUESTED" -> List.of("WITHDRAWN");
                case "QUOTED" -> List.of("INSPECTION_REQUESTED","WITHDRAWN");
                case "FINAL_QUOTED" -> List.of("FINAL_ACCEPTED","WITHDRAWN");
                default -> List.of();
            };
            case warranty -> state.equals("REQUESTED")?List.of("WITHDRAWN"):List.of();
            case invoices -> List.of();
        };
        return switch(kind){
            case installments -> switch(state){
                case "REQUESTED" -> List.of("QUOTED","DECLINED");
                case "QUOTED" -> List.of("DECLINED");
                case "ACCEPTED" -> List.of("ORDERED","DECLINED");
                default -> List.of();
            };
            case trade -> switch(state){
                case "REQUESTED" -> List.of("QUOTED","DECLINED");
                case "INSPECTION_REQUESTED" -> List.of("FINAL_QUOTED","DECLINED");
                case "FINAL_ACCEPTED" -> List.of("CLOSED");
                default -> List.of();
            };
            case invoices -> state.equals("REQUESTED")?List.of("ISSUED"):List.of();
            case warranty -> switch(state){
                case "REQUESTED" -> List.of("RECEIVED","DECLINED");
                case "RECEIVED" -> List.of("SERVICING","READY");
                case "SERVICING" -> List.of("READY");
                case "READY" -> List.of("CLOSED");
                default -> List.of();
            };
        };
    }

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam Kind kind,@RequestParam(defaultValue="false") boolean manage,HttpSession session){
        var user=accounts.current(session);
        if(manage)allow(manages(user,kind));
        if(!shop.samples(shop.open(false)))throw new Problem(409,"Chế độ trải nghiệm đang tắt.");
        var rows=db.queryForList("""
            SELECT c.id,c.buyer,c.status,c.order_code AS orderCode,c.offer,c.label,c.detail,c.price,
                c.months,c.upfront,c.amount,a.name AS customer,UNIX_TIMESTAMP(c.updated)*1000 AS updatedMs
            FROM sample_service_cases c JOIN accounts a ON a.id=c.buyer
            WHERE c.kind=? AND (? OR c.buyer=?) ORDER BY c.updated DESC,c.id DESC
            """,kind.name(),manage,user.id());
        if(rows.isEmpty())return rows;
        var history=Orders.byOrder(db.queryForList("""
            SELECT CAST(e.case_id AS CHAR) AS code,e.status,e.note,e.amount,UNIX_TIMESTAMP(e.created)*1000 AS createdMs,
                IF(e.actor=c.buyer,'Khách hàng','Cửa hàng') AS actor
            FROM sample_service_events e JOIN sample_service_cases c ON c.id=e.case_id
            WHERE c.kind=? AND (? OR c.buyer=?) ORDER BY e.id
            """,kind.name(),manage,user.id()));
        if(kind==Kind.invoices){
            var lines=Orders.byOrder(db.queryForList("""
                SELECT l.code,l.label,l.price,l.qty,t.subtotal,t.shipping,t.discount
                FROM sample_service_cases c JOIN sample_orders t ON t.code=c.order_code AND t.buyer=c.buyer
                JOIN sample_order_lines l ON l.code=t.code
                WHERE c.kind='invoices' AND (? OR c.buyer=?) ORDER BY l.offer
                """,manage,user.id()));
            for(var row:rows)row.put("items",lines.get(row.get("orderCode")));
        }
        for(var row:rows){
            boolean own=((Number)row.remove("buyer")).longValue()==user.id();
            row.put("actions",manage&&own?List.of():actions(kind,(String)row.get("status"),own));
            row.put("events",history.get(row.get("id").toString()));
        }
        return rows;
    }

    private Item purchase(long buyer,Request r) {
        check(r.orderCode!=null&&r.orderCode.matches("MAU-[A-F0-9]{16}"),"Chọn đơn mẫu đã nhận.");
        var rows=db.query("""
            SELECT t.subtotal+t.shipping-t.discount,l.label,l.price,l.qty
            FROM sample_orders t JOIN sample_order_lines l ON l.code=t.code
            WHERE t.buyer=? AND t.code=? AND t.status IN ('DELIVERED','REJECTED') AND (? IS NULL OR l.offer=?)
            ORDER BY l.offer FOR SHARE
            """,(rs,i)->r.kind==Kind.invoices?
            new Item("Đơn "+r.orderCode,rs.getLong(1),1):new Item(rs.getString(2),rs.getLong(3),rs.getInt(4)),
            buyer,r.orderCode,r.offer,r.offer);
        if(rows.isEmpty())throw new Problem(409,"Chọn đúng máy trong đơn mẫu bạn đã nhận.");
        return rows.getFirst();
    }
    private Item catalog(long offer){
        var items=db.query("""
            SELECT CONCAT(m.name,' · ',o.storage,' GB · ',o.color),s.price,b.available
            FROM offers o JOIN models m ON m.id=o.model JOIN sample_inventory s ON s.offer=o.id
            JOIN sample_order_stock b ON b.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id
            WHERE o.id=? AND o.seller=? AND o.active AND m.active AND v.offer IS NULL AND b.available>0 FOR SHARE
            """,(rs,i)->new Item(rs.getString(1),rs.getLong(2),rs.getInt(3)),offer,Accounts.OWNER);
        if(items.isEmpty())throw new Problem(409,"Phiên bản mẫu đã hết hàng hoặc ngừng bán.");
        return items.getFirst();
    }
    @PostMapping
    @Transactional
    Map<String,Long> submit(@RequestBody Request r,HttpSession session) {
        var user=accounts.current(session);
        allow(!user.admin());
        check(r.kind!=null&&r.token!=null,"Thiếu loại hồ sơ hoặc mã gửi.");
        active();
        long buyer=user.id();
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,buyer);
        var prior=db.queryForList("""
            SELECT id,fingerprint=SHA2(?,256) AS sameRequest FROM sample_service_cases
            WHERE buyer=? AND token=? FOR SHARE
            """,r.toString(),buyer,r.token.toString());
        if(!prior.isEmpty()){
            if(((Number)prior.getFirst().get("sameRequest")).intValue()!=1)
                throw new Problem(409,"Lượt gửi này đã có hồ sơ khác.");
            return Map.of("id",((Number)prior.getFirst().get("id")).longValue());
        }
        boolean purchased=r.kind==Kind.invoices||r.kind==Kind.warranty;
        check((r.offer==null)==(r.kind==Kind.invoices)&&purchased==(r.orderCode!=null),"Chọn đúng máy và đơn mẫu.");
        var item=purchased?purchase(buyer,r):catalog(r.offer);
        if(!purchased&&!Objects.equals(r.price,item.price))throw new Problem(409,"Giá máy mẫu đã thay đổi.");
        String detail="";
        if(r.kind==Kind.trade||r.kind==Kind.warranty)detail=clean(r.detail,5,300,"Mô tả thiết bị");
        if(r.kind==Kind.installments)check(Set.of(3,6,9,12,18,24).contains(r.months)&&r.upfront>=0&&r.upfront<item.price,
            "Kiểm tra số tháng và số tiền trả trước.");
        else check(r.months==0&&r.upfront==0,"Thông tin trả góp không phù hợp.");
        int count=db.queryForObject("""
            SELECT COUNT(*) FROM sample_service_cases WHERE buyer=? AND kind=? AND order_code <=> ? AND offer <=> ?
              AND status NOT IN ('WITHDRAWN','DECLINED','CLOSED','ORDERED') FOR SHARE
            """,Integer.class,buyer,r.kind.name(),r.orderCode,r.offer);
        if(count>=(r.kind==Kind.warranty?item.quantity:1))throw new Problem(409,"Hồ sơ đã tồn tại. Hãy xem lịch sử xử lý.");
        db.update("""
            INSERT INTO sample_service_cases(buyer,token,fingerprint,kind,status,order_code,offer,label,detail,price,months,upfront)
            VALUES(?,?,SHA2(?,256),?,'REQUESTED',?,?,?,?,?,?,?)
            """,buyer,r.token.toString(),r.toString(),r.kind.name(),r.orderCode,r.offer,item.label,detail,item.price,r.months,r.upfront);
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        event(id,buyer,"REQUESTED",null,"");
        return Map.of("id",id);
    }
    private void event(long id,long actor,String state,Long amount,String note){
        db.update("INSERT INTO sample_service_events(case_id,actor,status,amount,note) VALUES(?,?,?,?,?)",
            id,actor,state,amount,note);
    }
    @PostMapping("/{id}")
    @Transactional
    void change(@PathVariable long id,@RequestBody Change change,HttpSession session){
        var user=accounts.current(session);
        active();
        var c=db.queryForObject("""
            SELECT id,buyer,kind,status,order_code,offer,price FROM sample_service_cases WHERE id=? FOR UPDATE
            """,(rs,i)->new Ticket(rs.getLong(1),rs.getLong(2),Kind.valueOf(rs.getString(3)),rs.getString(4),
                rs.getString(5),rs.getObject(6,Long.class),rs.getLong(7)),id);
        boolean own=c.buyer==user.id();
        allow(own||manages(user,c.kind));
        String next=clean(change.status,2,24,"Trạng thái");
        if(!actions(c.kind,c.status,own).contains(next))throw new Problem(409,"Thao tác không còn phù hợp. Hãy tải lại hồ sơ.");
        String note=clean(change.note==null?"":change.note,Set.of("READY","DECLINED").contains(next)?3:0,300,"Phản hồi");
        Long amount=change.amount;
        if(next.equals("QUOTED")||next.equals("FINAL_QUOTED")){
            check(amount!=null&&amount>0&&amount<=500000000,"Số tiền báo giá không hợp lệ.");
            if(c.kind==Kind.installments)check(amount>=c.price,"Tổng trả góp phải bao gồm giá máy.");
        } else check(amount==null,"Không thể thay đổi số tiền tại bước này.");
        if(c.kind==Kind.installments&&Set.of("QUOTED","ACCEPTED").contains(next)&&catalog(c.offer).price!=c.price)
            throw new Problem(409,"Giá máy mẫu đã thay đổi.");
        String order=next.equals("ORDERED")?orders.fromInstallment(c.buyer,c.offer,c.price,user):c.orderCode;
        db.update("UPDATE sample_service_cases SET status=?,amount=COALESCE(?,amount),order_code=? WHERE id=?",
            next,amount,order,id);
        event(id,user.id(),next,amount,note);
    }
}
