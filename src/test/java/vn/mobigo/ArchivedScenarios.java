package vn.mobigo;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

// Recreate the archived v31 dataset only on the disposable test database.
class ArchivedScenarios {
    private final JdbcTemplate db;
    private final int percent=10;
    ArchivedScenarios(JdbcTemplate db){this.db=db;}
    record Line(long offer,String label,String image,long price,int qty) {}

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
