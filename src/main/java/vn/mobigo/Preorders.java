package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

/** Slots are reserved while staff check availability. Only regular checkout may charge or count a sale. */
@RestController
@RequestMapping("/api/preorders")
class Preorders {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;

    Preorders(JdbcTemplate db,Accounts accounts,Storefront shop){
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
    }
    record Request(UUID token,String preference,List<Checkout.Item> items,String recipient,String phone,
                   String address,Long pickupLocation,Integer pickupVersion,String coupon) {}
    private record Point(String name,String address,String hours) {}
    private Point point(Request input){
        if(!"PICKUP".equals(input.preference))return null;
        var options=db.query("""
            SELECT k.name,k.address,k.hours FROM pickup_locations k
            LEFT JOIN appointment_areas a ON a.location_id=k.id
            LEFT JOIN verified_locations v ON v.location_id=k.id
            WHERE k.id=? AND k.version=? AND k.active
              AND (a.location_id IS NOT NULL OR (? AND v.location_id IS NOT NULL)) FOR SHARE
            """,(r,n)->new Point(r.getString(1),r.getString(2),r.getString(3)),
            input.pickupLocation,input.pickupVersion,shop.open(true));
        if(options.isEmpty())throw new Problem(409,"Điểm nhận đã thay đổi. Vui lòng chọn lại.");
        return options.getFirst();
    }
    record Decision(String status,String reply) {}
    record Receipt(String code) {}

    private Accounts.User current(HttpSession session){
        if(!shop.release())throw new Problem(404,"Không tìm thấy chức năng này.");
        return accounts.current(session);
    }

    @PostMapping
    @Transactional
    Receipt submit(@RequestBody Request input,HttpSession session){
        var user=current(session);
        allow(!user.admin());
        check(input.token!=null&&input.preference!=null&&Set.of("DELIVERY","PICKUP","INSTALLMENT").contains(input.preference),
            "Chọn cách mua máy và gửi lại yêu cầu.");
        var items=Checkout.sortedItems(input.items);
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,user.id());
        var prior=db.queryForList("SELECT code,request_body FROM preorders WHERE buyer=? AND token=? FOR UPDATE",
            user.id(),input.token.toString());
        if(!prior.isEmpty()){
            if(!input.toString().equals(prior.getFirst().get("request_body")))
                throw new Problem(409,"Bạn đã gửi yêu cầu khác. Vui lòng kiểm tra trong Đơn hàng.");
            return new Receipt((String)prior.getFirst().get("code"));
        }
        check(db.queryForObject("SELECT COUNT(*) FROM preorders WHERE buyer=? AND status='REQUESTED'",Integer.class,user.id())<10,
            "Bạn có 10 yêu cầu đang chờ. Vui lòng kiểm tra trong Đơn hàng.");
        var point=point(input);
        var contact=Accounts.validateContact(input.recipient,input.phone);
        String address=point!=null?point.address:"DELIVERY".equals(input.preference)?clean(input.address,12,250,"Địa chỉ"):"";
        String coupon=input.coupon==null?"":input.coupon.strip().toUpperCase(Locale.ROOT);
        var lines=new ArrayList<Object[]>();
        var holds=new ArrayList<Object[]>();
        long total=0;
        String code="DH-"+UUID.randomUUID().toString().replace("-","").substring(0,16).toUpperCase(Locale.ROOT);
        for(var item:items){
            var offers=db.queryForList("""
                SELECT CONCAT(m.name,IF(e.preowned,' · Cũ',''),' · ',o.storage,' GB · ',o.color) AS label,
                  IF(v.offer IS NULL,p.price,o.price) AS price,v.offer AS verified,o.stock,i.available
                FROM offers o JOIN models m ON m.id=o.model LEFT JOIN model_editions e ON e.model=m.id
                LEFT JOIN listing_prices p ON p.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id
                LEFT JOIN online_inventory i ON i.offer=p.offer
                WHERE o.id=? AND o.seller=? AND o.active AND m.active
                  AND NOT EXISTS(SELECT 1 FROM opening_stock s WHERE s.offer=o.id) FOR UPDATE
                """,item.offer(),Accounts.OWNER);
            if(offers.isEmpty())throw new Problem(409,"Máy đã ngừng kinh doanh. Hãy chọn lại sản phẩm.");
            var row=offers.getFirst();
            if(!(row.get("price") instanceof Number price)||price.longValue()!=item.price())
                throw new Problem(409,"Giá đã thay đổi. Hãy kiểm tra lại giỏ hàng.");
            total+=item.price()*item.qty();
            if(row.get("verified")==null){
                if(!(row.get("available") instanceof Number n)||n.intValue()<item.qty())
                    throw new Problem(409,"Số lượng có thể đặt vừa thay đổi. Hãy kiểm tra lại giỏ hàng.");
                holds.add(new Object[]{code,item.offer(),item.qty()});
            }else if(!shop.open(false)||((Number)row.get("stock")).intValue()<item.qty())
                throw new Problem(409,"Không đủ hàng. Hãy kiểm tra lại giỏ hàng.");
            lines.add(new Object[]{code,item.offer(),row.get("label"),item.price(),item.qty()});
        }
        check(coupon.isEmpty()||("MOBI200".equals(coupon)&&total>=10000000),"Mã giảm giá không áp dụng cho đơn này.");
        if(holds.isEmpty())throw new Problem(409,"Các phiên bản đã được kiểm kho. Hãy vào giỏ hàng để đặt mua.");
        db.update("INSERT INTO preorders(code,buyer,token,request_body,preference) VALUES(?,?,?,?,?)",
            code,user.id(),input.token.toString(),input.toString(),input.preference);
        db.batchUpdate("INSERT INTO preorder_lines(code,offer,label,price,qty) VALUES(?,?,?,?,?)",lines);
        db.update("""
            INSERT INTO online_orders(code,recipient,phone,address,pickup_name,hours,coupon,expires)
            VALUES(?,?,?,?,?,?,?,NOW()+INTERVAL 48 HOUR)
            """,code,contact.recipient(),contact.phone(),address,point==null?null:point.name,point==null?null:point.hours,coupon);
        for(var hold:holds){
            if(db.update("UPDATE online_inventory SET available=available-? WHERE offer=? AND available>=?",
                hold[2],hold[1],hold[2])!=1)throw new Problem(409,"Đã hết lượt đặt. Vui lòng cập nhật giỏ hàng.");
        }
        db.batchUpdate("INSERT INTO online_holds(code,offer,qty) VALUES(?,?,?)",holds);
        return new Receipt(code);
    }

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean sales,HttpSession session){
        var user=current(session);
        if(sales)allow(user.sales());
        var rows=db.queryForList("""
            SELECT p.code,p.preference,p.status,p.reply,a.name AS customer,p.buyer<>? AS canReply,
                d.recipient,d.phone,d.address,d.pickup_name AS pickupName,d.hours,d.coupon,UNIX_TIMESTAMP(d.expires)*1000 AS expiresMs,
                UNIX_TIMESTAMP(p.created)*1000 AS createdMs,UNIX_TIMESTAMP(p.updated)*1000 AS updatedMs
            FROM preorders p JOIN accounts a ON a.id=p.buyer LEFT JOIN online_orders d ON d.code=p.code
            WHERE (? OR p.buyer=?) ORDER BY p.status='REQUESTED' DESC,p.updated DESC LIMIT 200
            """,user.id(),sales,user.id());
        if(rows.isEmpty())return rows;
        String slots=String.join(",",Collections.nCopies(rows.size(),"?"));
        var lines=db.queryForList("""
            SELECT l.code,l.offer,l.label,l.qty,l.price,o.model
            FROM preorder_lines l JOIN offers o ON o.id=l.offer WHERE l.code IN (
            """+slots+") ORDER BY l.offer",rows.stream().map(row->row.get("code")).toArray());
        var groups=new HashMap<Object,List<Map<String,Object>>>();
        for(var line:lines)groups.computeIfAbsent(line.remove("code"),k->new ArrayList<>()).add(line);
        for(var row:rows)row.put("items",groups.get(row.get("code")));
        return rows;
    }

    @PostMapping("/{code}")
    @Transactional
    void decide(@PathVariable String code,@RequestBody Decision input,HttpSession session){
        var user=current(session);
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM online_orders WHERE code=? AND expires<=NOW())",Boolean.class,code)))
            throw new Problem(409,"Đơn đã hết thời gian xác nhận.");
        int changed;
        if("CANCELLED".equals(input.status)){
            changed=db.update("""
                UPDATE preorders SET status='CANCELLED',updated=NOW(3)
                WHERE code=? AND buyer=? AND status='REQUESTED'
                """,code,user.id());
        }else{
            allow(user.sales());
            check("REPLIED".equals(input.status)||"UNAVAILABLE".equals(input.status),"Trạng thái không hợp lệ.");
            String note=clean(input.reply,3,350,"Phản hồi");
            changed=db.update("""
                UPDATE preorders SET status=?,reply=?,staff=?,updated=NOW(3)
                WHERE code=? AND buyer<>? AND status='REQUESTED'
                """,input.status,note,user.id(),code,user.id());
        }
        if(changed!=1)throw new Problem(409,"Yêu cầu không còn chờ xử lý. Hãy tải lại danh sách.");
        release(code);
    }

    // Only the transaction that closes REQUESTED may release these slots.
    private void release(String code){
        db.update("""
            UPDATE online_inventory i JOIN online_holds h ON i.offer=h.offer
            SET i.available=i.available+h.qty WHERE h.code=?
            """,code);
    }

    @Scheduled(initialDelay=45000,fixedDelay=60000)
    @Transactional
    void expire(){
        if(!shop.release())return;
        for(String code:db.queryForList("""
            SELECT p.code FROM online_orders d JOIN preorders p ON p.code=d.code
            WHERE d.expires<=NOW() AND p.status='REQUESTED' ORDER BY d.expires LIMIT 50
            """,String.class)){
            if(db.update("UPDATE preorders SET status='EXPIRED',updated=NOW(3) WHERE code=? AND status='REQUESTED'",code)==1)
                release(code);
        }
    }
}
