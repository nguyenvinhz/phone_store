package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

// Staff-only customer scenarios. No live buyer, checkout, payment, stock or fulfilment records.
@RestController
@RequestMapping("/api/practice-orders")
class PracticeOrders {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final int percent;
    PracticeOrders(JdbcTemplate db,Accounts accounts,@Value("${mobigo.delivery-deposit-percent:10}") int percent){
        this.db=db; this.accounts=accounts; this.percent=percent;
    }
    record Line(long offer,String label,String image,long price,int qty) {}
    record Event(String status,String reason,long createdMs) {}
    record Ticket(String code,String recipient,String phone,String address,String pickupName,
                  long shipping,long discount,long total,long deposit,long createdMs,
                  List<Line> items,List<Event> events,List<String> actions) {}
    record Change(int step,String status,String reason) {}

    private static List<String> actions(String status,boolean pickup,boolean admin){
        return switch(status){
            case "AWAITING_STOCK" -> List.of("DEPOSIT_READY","CANCELLED");
            case "DEPOSIT_READY" -> List.of("AWAITING_PAYMENT","CANCELLED");
            case "AWAITING_PAYMENT" -> List.of("NEW","CANCELLED");
            case "NEW" -> List.of("CONFIRMED",pickup?"CANCELLED":"CANCEL_REQUESTED");
            case "CONFIRMED" -> pickup?List.of("READY_FOR_PICKUP","CANCELLED"):List.of("SHIPPING","CANCEL_REQUESTED");
            case "READY_FOR_PICKUP" -> List.of("DELIVERED","UNDELIVERED","CANCELLED");
            case "SHIPPING" -> List.of("DELIVERED","UNDELIVERED");
            case "DELIVERED" -> List.of("RETURN_REQUESTED");
            case "RETURN_REQUESTED" -> admin?List.of("REFUNDED","REJECTED"):List.of();
            case "UNDELIVERED","CANCEL_REQUESTED" -> admin&&!pickup?List.of("REFUNDED"):List.of();
            default -> List.of();
        };
    }

    @GetMapping
    @Transactional(readOnly=true)
    List<Ticket> list(HttpSession session){
        var user=accounts.current(session);
        allow(user.sales());
        Map<String,List<Line>> lines=new HashMap<>();
        Map<String,List<Event>> events=new HashMap<>();
        db.query("SELECT * FROM practice_lines ORDER BY code,offer",r->{
            lines.computeIfAbsent(r.getString("code"),k->new ArrayList<>()).add(new Line(r.getLong("offer"),
                r.getString("label"),r.getString("image"),r.getLong("price"),r.getInt("qty")));
        });
        db.query("SELECT * FROM practice_events ORDER BY code,step_no",r->{
            events.computeIfAbsent(r.getString("code"),k->new ArrayList<>()).add(new Event(r.getString("status"),
                r.getString("reason"),r.getTimestamp("created").getTime()));
        });
        return db.query("SELECT * FROM practice_orders ORDER BY created DESC,code",(r,i)->{
            String code=r.getString("code"),point=r.getString("pickup_name");
            var items=lines.get(code);
            var history=events.get(code);
            long shipping=r.getLong("shipping"),discount=r.getLong("discount");
            long total=items.stream().mapToLong(l->l.price*l.qty).sum()+shipping-discount;
            return new Ticket(code,r.getString("recipient"),r.getString("phone"),r.getString("address"),point,
                shipping,discount,total,r.getLong("deposit"),r.getTimestamp("created").getTime(),items,history,
                actions(history.getLast().status,point!=null,user.admin()));
        });
    }

    @PostMapping("/{code}")
    @Transactional
    void change(@PathVariable String code,@RequestBody Change change,HttpSession session){
        var user=accounts.current(session);
        allow(user.sales());
        var points=db.query("SELECT pickup_name IS NOT NULL FROM practice_orders WHERE code=? FOR UPDATE",
            (r,i)->r.getBoolean(1),code);
        if(points.isEmpty())throw new Problem(404,"Không tìm thấy đơn giả lập.");
        var current=db.queryForMap("SELECT step_no,status FROM practice_events WHERE code=? ORDER BY step_no DESC LIMIT 1 FOR UPDATE",code);
        if(((Number)current.get("step_no")).intValue()!=change.step)
            throw new Problem(409,"Đơn vừa thay đổi. Hãy đóng và mở lại chi tiết đơn.");
        String next=clean(change.status,2,30,"Trạng thái");
        allow(actions((String)current.get("status"),points.getFirst(),user.admin()).contains(next));
        boolean required=Set.of("CANCELLED","CANCEL_REQUESTED","UNDELIVERED","RETURN_REQUESTED","REFUNDED","REJECTED").contains(next);
        String note=clean(change.reason,required?3:0,300,"Ghi chú");
        db.update("INSERT INTO practice_events VALUES(?,?,?,?,NOW(3),?)",code,change.step+1,next,note,user.id());
    }

    private static final List<String> PICKUP=List.of(
        "NEW","CONFIRMED","READY_FOR_PICKUP","NEW","READY_FOR_PICKUP","CONFIRMED",
        "NEW","READY_FOR_PICKUP","DELIVERED","CANCELLED","DELIVERED","UNDELIVERED",
        "DELIVERED","DELIVERED","RETURN_REQUESTED","DELIVERED","CANCELLED","REFUNDED",
        "DELIVERED","REJECTED","DELIVERED","DELIVERED","DELIVERED","DELIVERED");
    private static final List<String> DELIVERY=List.of(
        "AWAITING_STOCK","DEPOSIT_READY","AWAITING_PAYMENT","NEW","CONFIRMED","AWAITING_STOCK",
        "SHIPPING","CONFIRMED","SHIPPING","DEPOSIT_READY","CANCEL_REQUESTED","SHIPPING",
        "CANCELLED","DELIVERED","UNDELIVERED","RETURN_REQUESTED","DELIVERED","REFUNDED",
        "DELIVERED","REJECTED","DELIVERED","DELIVERED","DELIVERED","DELIVERED");
    private static final List<String> POINTS=List.of("Bến Thành · TP. Hồ Chí Minh","Hoàn Kiếm · Hà Nội","Hải Châu · Đà Nẵng");
    private static final List<String> AREAS=List.of("Bình Thạnh, TP. Hồ Chí Minh","Cầu Giấy, Hà Nội","Sơn Trà, Đà Nẵng",
        "Ninh Kiều, Cần Thơ","Lê Chân, Hải Phòng","Tân Bình, TP. Hồ Chí Minh","Long Biên, Hà Nội","Nha Trang, Khánh Hòa");
    private static final List<String> NAMES=List.of("Minh Anh","Đức Huy","Thùy Linh","Khánh Duy","Bảo Ngọc","Hoàng Nam",
        "Phương Thảo","Quốc Bảo","Ngọc Mai","Gia Hân","Hải Đăng","Tú Uyên","Anh Khoa","Hà My","Bảo Trân","Đình Phúc");
    private static final List<String> FAMILIES=List.of("Nguyễn","Phạm","Trần","Võ","Lê","Đặng","Đỗ","Bùi","Hồ","Hoàng","Vũ","Dương");

    private static List<String> history(boolean pickup,String last){
        var path=new ArrayList<String>();
        if(!pickup)path.addAll(List.of("AWAITING_STOCK","DEPOSIT_READY","AWAITING_PAYMENT"));
        path.addAll(List.of("NEW","CONFIRMED",pickup?"READY_FOR_PICKUP":"SHIPPING","DELIVERED","RETURN_REQUESTED"));
        if(path.contains(last))return path.subList(0,path.indexOf(last)+1);
        int end=switch(last){
            case "CANCELLED" -> pickup?1:2;
            case "UNDELIVERED" -> path.indexOf("DELIVERED");
            case "CANCEL_REQUESTED" -> path.indexOf("SHIPPING");
            default -> path.size();
        };
        var result=new ArrayList<>(path.subList(0,end));
        result.add(last);
        return result;
    }

    // Health check reports only the immutable scenario set, never live sales or staff activity.
    static boolean ready(JdbcTemplate db){
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT COUNT(*)=48 AND COUNT(p.pickup_name)=24 AND COUNT(DISTINCT e.status)=14
            FROM practice_orders p JOIN (
                SELECT code,MAX(step_no) AS last_step FROM practice_events WHERE actor IS NULL GROUP BY code
            ) s ON s.code=p.code
            JOIN practice_events e ON e.code=p.code AND e.step_no=s.last_step
            WHERE EXISTS(SELECT 1 FROM practice_lines l WHERE l.code=p.code)
            """,Boolean.class));
    }

    // Run inside the startup transaction. Subsequent deploys preserve work by staff.
    void seed(){
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES('practice-orders-v1')")==0)return;
        var variants=db.query("""
            SELECT o.id,CONCAT(m.name,IF(e.preowned,' · Cũ',''),' · ',o.storage,' GB · ',o.color),m.image,o.price
            FROM offers o JOIN models m ON o.model=m.id LEFT JOIN model_editions e ON e.model=m.id
            WHERE m.active AND o.active AND o.seller=? AND o.price>0
            ORDER BY o.stock>0 DESC,MOD(o.id*7919,10007),o.id
            """,(r,i)->new Line(r.getLong(1),r.getString(2),r.getString(3),r.getLong(4),1),Accounts.OWNER);
        if(variants.isEmpty()){
            db.update("DELETE FROM catalog_imports WHERE name='practice-orders-v1'");
            return;
        }
        var now=Instant.now();
        for(int n=0;n<PICKUP.size()+DELIVERY.size();n++){
            int j=n/2;
            boolean pickup=n%2==0;
            String status=(pickup?PICKUP:DELIVERY).get(j);
            var path=history(pickup,status);
            String code="GL-"+(82061-n*17);
            String recipient=FAMILIES.get((n*5+n/16)%FAMILIES.size())+" "+NAMES.get(n%NAMES.size());
            String point=pickup?POINTS.get(j%POINTS.size()):null;
            String address=pickup?point:AREAS.get(j%AREAS.size());
            Line first=variants.get(n%variants.size());
            var lines=new ArrayList<Line>();
            lines.add(new Line(first.offer,first.label,first.image,first.price,n%13==6?2:1));
            if(n%7==4&&variants.size()>1)lines.add(variants.get((n+1)%variants.size()));
            var cart=lines.stream().map(l->new Checkout.Line(l.offer,l.label,l.qty,l.price,l.qty)).toList();
            var totals=Checkout.totals(cart,n%3!=0&&first.price>=10000000,!pickup&&j%3==1,pickup,percent);
            long ageMinutes=j<13?6+j*j*7L+n*3L:1440L+(j-12)*950L+n*5L;
            if(status.equals("AWAITING_PAYMENT"))ageMinutes=21;
            Instant start=now.minusSeconds(ageMinutes*60);
            db.update("INSERT INTO practice_orders VALUES(?,?,?,?,?,?,?,?,?)",code,recipient,
                "09•• ••• "+(101+n*17),address,point,totals.shipping(),totals.discount(),totals.deposit(),Timestamp.from(start));
            for(var line:lines)db.update("INSERT INTO practice_lines VALUES(?,?,?,?,?,?)",code,line.offer,line.label,line.image,line.price,line.qty);
            for(int step=0;step<path.size();step++){
                String state=path.get(step);
                String note=switch(state){
                    case "CANCELLED" -> pickup?"Khách đổi phiên bản máy":"Khách đổi kế hoạch mua";
                    case "UNDELIVERED" -> pickup?"Quá giờ hẹn nhận máy":"Không liên hệ được người nhận";
                    case "CANCEL_REQUESTED" -> "Đề nghị hoàn cọc do thay đổi lịch giao";
                    case "RETURN_REQUESTED" -> "Khách báo màn hình chớp khi mở camera";
                    case "REFUNDED" -> "Đã tiếp nhận máy và hoàn tiền";
                    case "REJECTED" -> "Máy có dấu hiệu va đập sau khi bàn giao";
                    case "NEW" -> pickup?"Giữ máy tại cửa hàng":"Đã đặt cọc";
                    default -> "";
                };
                long minutes=step*8L;
                if(state.equals("DELIVERED"))minutes=ageMinutes/2;
                if(state.equals("RETURN_REQUESTED"))minutes=ageMinutes*2/3;
                if(state.equals("REFUNDED")||state.equals("REJECTED"))minutes=ageMinutes*4/5;
                db.update("INSERT INTO practice_events VALUES(?,?,?,?,?,NULL)",code,step+1,state,note,Timestamp.from(start.plusSeconds(minutes*60)));
            }
        }
    }
}
