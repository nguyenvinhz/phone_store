package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api")
class Checkout {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final PayGateway gateway;
    private static final SecureRandom random=new SecureRandom();
    Checkout(JdbcTemplate db, Accounts accounts,PayGateway gateway) {
        this.db=db; this.accounts=accounts; this.gateway=gateway;
    }

    record Item(long offer,int qty,long price) {}
    record Request(UUID token,String recipient,String phone,String address,String note,
                   String coupon,boolean express,List<Item> items) {}
    record Line(long id,long seller,String shop,String label,int stock,long price,int qty) {}
    record Parcel(long seller,String shop,long subtotal,long discount,long shipping,long total,List<Line> lines) {}

    @PostMapping("/quote")
    @Transactional(readOnly=true)
    List<Parcel> quote(@RequestBody Request request,HttpSession session) {
        return calculate(request,accounts.current(session).id(),false);
    }
    private List<Parcel> calculate(Request r,long buyer,boolean lock) {
        check(r.items!=null && !r.items.isEmpty() && r.items.size()<=40,"Chọn từ 1 đến 40 phiên bản máy.");
        var unique=new TreeMap<Long,Item>();
        for(Item item:r.items) {
            check(item!=null && item.qty>=1 && item.qty<=10,"Mỗi phiên bản được mua từ 1 đến 10 máy.");
            check(unique.put(item.offer,item)==null,"Phiên bản bị lặp trong đơn.");
        }
        Map<Long,List<Line>> groups=new LinkedHashMap<>();
        // Lock offers in a stable order, including when two carts have a different display order.
        for(Item item:unique.values()) {
            var rows=db.query("""
                SELECT o.id,o.seller,a.shop,CONCAT(m.name,' · ',o.storage,' GB · ',o.color),o.stock,o.price
                FROM offers o JOIN models m ON m.id=o.model JOIN accounts a ON a.id=o.seller
                WHERE o.id=? AND o.active AND m.active
                """+(lock?" FOR UPDATE":""),
                (rs,n)->new Line(rs.getLong(1),rs.getLong(2),rs.getString(3),rs.getString(4),
                    rs.getInt(5),rs.getLong(6),item.qty),item.offer);
            if(rows.isEmpty()) throw new Problem(409,"Sản phẩm đã ngừng bán. Vui lòng cập nhật giỏ hàng.");
            var line=rows.getFirst();
            check(line.seller!=buyer,"Bạn không thể đặt hàng từ gian hàng của mình.");
            if(line.stock<item.qty) throw new Problem(409,line.label+" chỉ còn "+line.stock+" máy.");
            if(line.price!=item.price) throw new Problem(409,"Giá vừa thay đổi. Vui lòng kiểm tra lại giỏ hàng.");
            groups.computeIfAbsent(line.seller,k->new ArrayList<>()).add(line);
        }
        boolean coupon="MOBI200".equalsIgnoreCase(r.coupon);
        check(coupon||r.coupon==null||r.coupon.isBlank(),"Mã giảm giá không hợp lệ.");
        var parcels=new ArrayList<Parcel>();
        for(var lines:groups.values()) {
            long subtotal=lines.stream().mapToLong(l->l.qty*l.price).sum();
            long discount=coupon&&subtotal>=10000000 ? 200000 : 0;
            long shipping=r.express ? 50000 : 0;
            var first=lines.getFirst();
            parcels.add(new Parcel(first.seller,first.shop,subtotal,discount,shipping,subtotal-discount+shipping,lines));
        }
        check(!coupon||parcels.stream().anyMatch(p->p.discount>0),"Mã yêu cầu tối thiểu 10 triệu đồng tại một gian hàng.");
        return parcels;
    }
    @GetMapping("/checkouts/{token}")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    List<String> receipt(@PathVariable UUID token,HttpSession session) {
        long buyer=accounts.current(session).id();
        // Wait for a checkout already holding this buyer's lock. Never replay a purchase here.
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR SHARE",Long.class,buyer);
        return codesFor(buyer,token.toString());
    }
    private List<String> codesFor(long buyer,String token) {
        return db.queryForList("SELECT code FROM orders WHERE buyer=? AND token=? ORDER BY seller FOR SHARE",String.class,buyer,token);
    }
    @PostMapping("/checkout")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    List<String> checkout(@RequestBody Request r,HttpSession session) throws NoSuchAlgorithmException {
        return place(r,session,false);
    }
    @PostMapping("/checkout/payos")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    List<String> online(@RequestBody Request r,HttpSession session) throws NoSuchAlgorithmException {
        if(!gateway.enabled()) throw new Problem(503,"Thanh toán payOS chưa được bật.");
        return place(r,session,true);
    }
    private List<String> place(Request r,HttpSession session,boolean online) throws NoSuchAlgorithmException {
        long buyer=accounts.current(session).id();
        check(r.token!=null,"Thiếu mã phiên thanh toán.");
        String token=r.token.toString(), note=clean(r.note,0,300,"Ghi chú");
        var delivery=Accounts.validateDelivery(r.recipient,r.phone,r.address);
        var digest=MessageDigest.getInstance("SHA-256");
        if(online) digest.update("PAYOS:".getBytes(StandardCharsets.UTF_8));
        String hash=HexFormat.of().formatHex(digest.digest(r.toString().getBytes(StandardCharsets.UTF_8)));
        // Serialize retries for the same buyer. A retry returns the original codes even after a stock change.
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,buyer);
        // Session validation may already have created a snapshot in an enclosing transaction.
        // Both reads must see the commit of the previous owner of the buyer lock.
        var used=db.queryForList("SELECT fingerprint FROM checkouts WHERE buyer=? AND token=? FOR SHARE",String.class,buyer,token);
        if(!used.isEmpty()) {
            if(!hash.equals(used.getFirst())) throw new Problem(409,"Phiên thanh toán đã được sử dụng.");
            return codesFor(buyer,token);
        }
        var parcels=calculate(r,buyer,true);
        db.update("INSERT INTO checkouts VALUES(?,?,?)",buyer,token,hash);
        String status=online?"AWAITING_PAYMENT":"NEW";
        if(online) {
            long amount=parcels.stream().mapToLong(Parcel::total).sum();
            db.update("""
                INSERT INTO payos_payments(order_code,buyer,token,amount,expires)
                VALUES(?,?,?,?,UNIX_TIMESTAMP()+900)
                """,random.nextLong(1_000_000_000_000L,9_000_000_000_000L),buyer,token,amount);
        }
        var codes=new TreeMap<Long,String>();
        for(var p:parcels) {
            String code="MG"+UUID.randomUUID().toString().replace("-","").substring(0,13).toUpperCase(Locale.ROOT);
            db.update("""
                INSERT INTO orders(code,buyer,seller,token,recipient,phone,address,note,subtotal,discount,shipping,status)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
                """,code,buyer,p.seller,token,delivery.recipient(),delivery.phone(),delivery.address(),note,p.subtotal,p.discount,p.shipping,status);
            for(var l:p.lines) {
                if(db.update("UPDATE offers SET stock=stock-?,version=version+1 WHERE id=? AND stock>=?",
                    l.qty,l.id,l.qty)!=1) throw new Problem(409,"Sản phẩm vừa hết hàng.");
                db.update("INSERT INTO order_lines VALUES(?,?,?,?,?)",code,l.id,l.label,l.price,l.qty);
            }
            db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,?,?,'')",code,status,buyer);
            codes.put(p.seller,code);
        }
        return List.copyOf(codes.values());
    }
}
