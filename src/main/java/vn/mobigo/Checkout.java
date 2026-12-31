package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.beans.factory.annotation.Value;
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
    private final Invoices invoices;
    private final int depositPercent;
    private final Storefront shop;
    private static final int PICKUP_PREPARATION_HOURS=48;
    static final int PICKUP_READY_HOURS=24;
    private static final SecureRandom random=new SecureRandom();
    Checkout(JdbcTemplate db, Accounts accounts,PayGateway gateway,Invoices invoices,Storefront shop,
             @Value("${mobigo.delivery-deposit-percent:10}") int depositPercent) {
        if(depositPercent<0||depositPercent>100)throw new IllegalArgumentException("Invalid delivery deposit percentage");
        this.db=db; this.accounts=accounts; this.gateway=gateway; this.invoices=invoices;
        this.depositPercent=depositPercent;
        this.shop=shop;
    }

    private enum Payment { COD,PAYOS,INSTALLMENT }
    record Item(long offer,int qty,long price) {}
    record Request(UUID token,String recipient,String phone,String address,String note,
                   String coupon,boolean express,List<Item> items,Long pickupLocation,Integer pickupVersion,Invoices.Details invoice) {
        Request(UUID token,String recipient,String phone,String address,String note,
                String coupon,boolean express,List<Item> items) {
            this(token,recipient,phone,address,note,coupon,express,items,null,null,null);
        }
        Request(UUID token,String recipient,String phone,String address,String note,
                String coupon,boolean express,List<Item> items,Long pickupLocation,Integer pickupVersion) {
            this(token,recipient,phone,address,note,coupon,express,items,pickupLocation,pickupVersion,null);
        }
        String fingerprintInput() {
            // Keep the recorded representation for delivery requests made before store pickup.
            String delivery="Request[token=%s, recipient=%s, phone=%s, address=%s, note=%s, coupon=%s, express=%s, items=%s]"
                .formatted(token,recipient,phone,address,note,coupon,express,items);
            return pickupLocation==null?delivery:"Pickup %d v%d: %s".formatted(pickupLocation,pickupVersion,delivery);
        }
    }
    record Line(long id,String label,int stock,long price,int qty,boolean openingStock,Boolean inStore) {
        Line(long id,String label,int stock,long price,int qty){this(id,label,stock,price,qty,false,null);}
    }
    record Parcel(long subtotal,long discount,long shipping,long total,long deposit,long balance,List<Line> lines) {}
    private record Pickup(long id,String name,String address,String hours) {}

    @GetMapping("/store-policy")
    Map<String,Integer> policy() {
        return Map.of("depositPercent",depositPercent,"pickupPreparationHours",PICKUP_PREPARATION_HOURS,
            "pickupHoursAfterReady",PICKUP_READY_HOURS,"depositMinutes",15);
    }

    @PostMapping("/quote")
    @Transactional(readOnly=true)
    List<Parcel> quote(@RequestBody Request request,HttpSession session) {
        long buyer=accounts.current(session).id();
        return preview(request,buyer);
    }
    List<Parcel> preview(Request request,long buyer) {
        pickup(request,false);
        return calculate(request,buyer,false);
    }
    private Pickup pickup(Request request,boolean lock) {
        if(request.pickupLocation==null)return null;
        check(!request.express,"Đơn nhận tại cửa hàng không sử dụng giao nhanh.");
        check(request.pickupVersion!=null&&request.pickupVersion>=0,"Thiếu thông tin điểm nhận. Vui lòng chọn lại.");
        var options=db.query("""
            SELECT id,name,address,hours FROM pickup_locations WHERE id=? AND version=? AND active
            AND (? OR EXISTS(SELECT 1 FROM verified_locations v WHERE v.location_id=pickup_locations.id)
                   OR (? AND EXISTS(SELECT 1 FROM appointment_areas a WHERE a.location_id=pickup_locations.id)))
            """+(lock?" FOR SHARE":""),(r,i)->new Pickup(r.getLong(1),r.getString(2),r.getString(3),r.getString(4)),
            request.pickupLocation,request.pickupVersion,!shop.live(),shop.hasOpeningStock());
        if(options.isEmpty())throw new Problem(409,"Điểm nhận đã thay đổi. Vui lòng cập nhật thông tin hoặc chọn giao tận nơi.");
        return options.getFirst();
    }
    static Collection<Item> sortedItems(List<Item> items) {
        check(items!=null && !items.isEmpty() && items.size()<=40,"Chọn từ 1 đến 40 phiên bản máy.");
        var unique=new TreeMap<Long,Item>();
        for(Item item:items) {
            check(item!=null && item.qty>=1 && item.qty<=10,"Mỗi phiên bản được mua từ 1 đến 10 máy.");
            check(unique.put(item.offer,item)==null,"Phiên bản bị lặp trong đơn.");
        }
        return unique.values();
    }
    private List<Parcel> calculate(Request r,long buyer,boolean lock) {
        shop.requireOpen(lock);
        check(buyer!=Accounts.OWNER,"Vui lòng dùng tài khoản khách hàng để mua sản phẩm.");
        var lines=new ArrayList<Line>();
        // Lock offers in a stable order, including when two carts have a different display order.
        for(Item item:sortedItems(r.items)) {
            var rows=db.query("""
                SELECT o.id,CONCAT(m.name,IF(e.preowned,' · Cũ',''),' · ',o.storage,' GB · ',o.color),o.stock,o.price,
                    s.offer IS NOT NULL AND v.offer IS NULL,
                    IF(? IS NULL,NULL,COALESCE((SELECT b.units FROM branch_stock b WHERE b.offer=o.id AND b.location_id=?),0)>=?)
                FROM offers o JOIN models m ON m.id=o.model
                LEFT JOIN model_editions e ON e.model=m.id
                LEFT JOIN opening_stock s ON s.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id
                WHERE o.id=? AND o.seller=? AND o.active AND m.active
                AND (? OR v.offer IS NOT NULL OR s.offer IS NOT NULL)
                """+(lock?" FOR UPDATE":""),
                (rs,n)->new Line(rs.getLong(1),rs.getString(2),rs.getInt(3),rs.getLong(4),item.qty,rs.getBoolean(5),rs.getObject(6,Boolean.class)),
                r.pickupLocation,r.pickupLocation,item.qty,item.offer,Accounts.OWNER,!shop.live());
            if(rows.isEmpty()) throw new Problem(409,"Sản phẩm đã ngừng bán. Vui lòng cập nhật giỏ hàng.");
            var line=rows.getFirst();
            if(line.stock<item.qty) throw new Problem(409,line.label+" chỉ còn "+line.stock+" máy.");
            if(line.price!=item.price) throw new Problem(409,"Giá vừa thay đổi. Vui lòng kiểm tra lại giỏ hàng.");
            lines.add(line);
        }
        boolean coupon="MOBI200".equalsIgnoreCase(r.coupon);
        check(coupon||r.coupon==null||r.coupon.isBlank(),"Mã giảm giá không hợp lệ.");
        return List.of(totals(lines,coupon,r.express,r.pickupLocation!=null,depositPercent));
    }
    static Parcel totals(List<Line> lines,boolean coupon,boolean express,boolean pickup,int depositPercent) {
        long subtotal=lines.stream().mapToLong(l->l.qty*l.price).sum();
        check(!coupon||subtotal>=10000000,"Mã yêu cầu tổng tiền hàng từ 10 triệu đồng.");
        long discount=coupon?200000:0;
        long shipping=express?50000:0;
        long total=subtotal-discount+shipping;
        long deposit=!pickup?(total*depositPercent+99)/100:0;
        return new Parcel(subtotal,discount,shipping,total,deposit,total-deposit,lines);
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
        return place(r,accounts.current(session).id(),Payment.COD);
    }
    @PostMapping("/checkout/payos")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    List<String> online(@RequestBody Request r,HttpSession session) throws NoSuchAlgorithmException {
        if(!gateway.enabled()) throw new Problem(503,"Thanh toán payOS chưa được bật.");
        return place(r,accounts.current(session).id(),Payment.PAYOS);
    }
    String settleInstallment(Request r,long buyer) throws NoSuchAlgorithmException {
        return place(r,buyer,Payment.INSTALLMENT).getFirst();
    }
    private List<String> place(Request r,long buyer,Payment payment) throws NoSuchAlgorithmException {
        check(r.token!=null,"Thiếu mã phiên thanh toán.");
        String token=r.token.toString(), note=clean(r.note,0,300,"Ghi chú");
        var invoice=r.invoice==null?null:Invoices.validate(r.invoice);
        var digest=MessageDigest.getInstance("SHA-256");
        if(payment!=Payment.COD) digest.update((payment.name()+":").getBytes(StandardCharsets.UTF_8));
        digest.update(r.fingerprintInput().getBytes(StandardCharsets.UTF_8));
        if(invoice!=null) {
            digest.update((byte)0);
            digest.update(invoice.fingerprint().getBytes(StandardCharsets.UTF_8));
        }
        String hash=HexFormat.of().formatHex(digest.digest());
        // Serialize retries for the same buyer. A retry returns the original codes even after a stock change.
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,buyer);
        // Session validation may already have created a snapshot in an enclosing transaction.
        // Both reads must see the commit of the previous owner of the buyer lock.
        var used=db.queryForList("SELECT fingerprint FROM checkouts WHERE buyer=? AND token=? FOR SHARE",String.class,buyer,token);
        if(!used.isEmpty()) {
            if(!hash.equals(used.getFirst())) throw new Problem(409,"Phiên thanh toán đã được sử dụng.");
            return codesFor(buyer,token);
        }
        if(depositPercent>0&&payment==Payment.COD&&r.pickupLocation==null)
            throw new Problem(409,"Đơn giao tận nơi cần đặt cọc qua payOS.");
        if(depositPercent>0&&payment==Payment.PAYOS&&r.pickupLocation!=null)
            throw new Problem(409,"Đơn giữ máy tại cửa hàng thanh toán khi đến nhận.");
        var pickup=pickup(r,true);
        var delivery=Accounts.validateDelivery(r.recipient,r.phone,pickup==null?r.address:pickup.address);
        var p=calculate(r,buyer,true).getFirst();
        db.update("INSERT INTO checkouts VALUES(?,?,?)",buyer,token,hash);
        boolean checkStock=payment==Payment.PAYOS&&p.deposit>0&&p.lines.stream().anyMatch(Line::openingStock);
        String status=checkStock?"AWAITING_STOCK":payment==Payment.PAYOS?"AWAITING_PAYMENT":"NEW";
        if(payment==Payment.PAYOS&&!checkStock)createPayment(db,buyer,token,p.deposit>0?p.deposit:p.total);
        String code="MG"+UUID.randomUUID().toString().replace("-","").substring(0,13).toUpperCase(Locale.ROOT);
        db.update("""
            INSERT INTO orders(code,buyer,seller,token,recipient,phone,address,note,subtotal,discount,shipping,status)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
            """,code,buyer,Accounts.OWNER,token,delivery.recipient(),delivery.phone(),delivery.address(),note,p.subtotal,p.discount,p.shipping,status);
        if(shop.live())db.update("INSERT INTO live_orders(code) VALUES(?)",code);
        if(pickup!=null) db.update("INSERT INTO order_pickups(code,location_id,location_name,hours) VALUES(?,?,?,?)",
            code,pickup.id,pickup.name,pickup.hours);
        if(checkStock)db.update("INSERT INTO deposit_holds(code,expires) VALUES(?,NOW()+INTERVAL 48 HOUR)",code);
        // Only unpaid reservations may expire automatically, independent of the delivery deposit policy.
        if(pickup!=null&&payment==Payment.COD)
            db.update("INSERT INTO pickup_holds(code,expires) VALUES(?,TIMESTAMPADD(HOUR,?,NOW()))",code,PICKUP_PREPARATION_HOURS);
        if(payment==Payment.PAYOS&&p.deposit>0)
            db.update("INSERT INTO delivery_deposits(code,amount) VALUES(?,?)",code,p.deposit);
        if(invoice!=null) invoices.insert(code,invoice);
        for(var l:p.lines) {
            if(db.update("UPDATE offers SET stock=stock-?,version=version+1 WHERE id=? AND stock>=?",
                l.qty,l.id,l.qty)!=1) throw new Problem(409,"Sản phẩm vừa hết hàng.");
            db.update("INSERT INTO order_lines VALUES(?,?,?,?,?)",code,l.id,l.label,l.price,l.qty);
            Branches.reserve(db,code,l.id,l.stock,l.qty,pickup==null?null:pickup.id);
        }
        StockClosing.order(db,shop.live(),code);
        db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,?,?,'')",code,status,buyer);
        return List.of(code);
    }

    static void createPayment(JdbcTemplate db,long buyer,String token,long amount){
        db.update("""
            INSERT INTO payos_payments(order_code,buyer,token,amount,expires)
            VALUES(?,?,?,?,UNIX_TIMESTAMP()+900)
            """,random.nextLong(1_000_000_000_000L,9_000_000_000_000L),buyer,token,amount);
    }
}
