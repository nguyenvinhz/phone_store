package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/store")
class Storefront {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final boolean live;
    boolean live(){return live;}
    @Value("${mobigo.release-catalog:true}") private boolean releaseCatalog;
    boolean release(){return live&&releaseCatalog;}
    void requireTraining(){
        if(release())throw new Problem(404,"Không tìm thấy chức năng này.");
    }
    // Keep older transactions that still need payment reconciliation or after-sales support.
    // Callers supply only the fixed SQL alias of their orders table.
    String orderScope(String alias){
        if(!release())return "TRUE";
        if(!Set.of("t","o").contains(alias))throw new IllegalArgumentException("Invalid order alias");
        return """
            (EXISTS(SELECT 1 FROM live_orders lo WHERE lo.code=%1$s.code)
             OR EXISTS(SELECT 1 FROM payos_payments pp WHERE pp.buyer=%1$s.buyer
                AND pp.token=%1$s.token AND pp.state IN ('PENDING','PAID'))
             OR EXISTS(SELECT 1 FROM installment_requests ir WHERE ir.order_code=%1$s.code)
             OR EXISTS(SELECT 1 FROM order_invoices oi WHERE oi.code=%1$s.code AND oi.source IS NOT NULL)
             OR EXISTS(SELECT 1 FROM warranty_cases wc WHERE wc.code=%1$s.code))
            """.formatted(alias);
    }
    void requireOrder(String code){
        if(release()&&!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM orders o WHERE o.code=? AND "
            +orderScope("o")+")",Boolean.class,code)))throw new Problem(404,"Không tìm thấy đơn hàng.");
    }

    Storefront(JdbcTemplate db,Accounts accounts,@Value("${mobigo.live:false}") boolean live) {
        this.db=db;
        this.accounts=accounts;
        this.live=live;
    }

    boolean open(boolean lock) {
        return !live || Boolean.TRUE.equals(db.queryForObject(
            "SELECT taking_orders FROM store_profile WHERE id=1"+(lock?" FOR SHARE":""),Boolean.class));
    }

    boolean hasOpeningStock(){
        return release()&&Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM opening_stock)",Boolean.class));
    }

    boolean samples(boolean open){
        return live&&!release()&&!open&&Boolean.TRUE.equals(db.queryForObject(
            "SELECT enabled FROM sample_settings WHERE id=1",Boolean.class));
    }
    record SampleSettings(boolean enabled) {}

    @PostMapping("/samples")
    @Transactional
    void setSamples(@RequestBody SampleSettings input,HttpSession session){
        requireTraining();
        allow(accounts.current(session).admin());
        check(live&&!open(true),"Chỉ bật dữ liệu mẫu khi cửa hàng đang ngừng nhận đơn.");
        db.update("UPDATE sample_settings SET enabled=? WHERE id=1",input.enabled);
    }

    void requireOpen(boolean lock) {
        if(!open(lock))throw new Problem(409,"Cửa hàng chưa nhận đơn mới. Bạn chưa cần thanh toán.");
    }

    record Business(String name,String taxCode,String address,String phone,String email,String warranty,
                    boolean takingOrders,int version) {}

    @GetMapping
    Map<String,Object> profile(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        if(manage)allow(accounts.current(session).admin());
        var info=db.queryForObject("""
            SELECT business_name,tax_code,address,phone,email,warranty,taking_orders,version
            FROM store_profile WHERE id=1
            """,(r,i)->new Business(r.getString(1),r.getString(2),r.getString(3),r.getString(4),
                r.getString(5),r.getString(6),r.getBoolean(7),r.getInt(8)));
        var result=new java.util.HashMap<String,Object>();
        result.put("live",live);
        boolean stockSales=hasOpeningStock();
        result.put("preorders",release()&&!stockSales);
        result.put("stockSales",stockSales);
        result.put("open",!live||info.takingOrders);
        result.put("samples",samples(info.takingOrders));
        if(manage||!info.name.isBlank())result.put("business",info);
        if(manage)result.put("ready",db.queryForObject("""
            SELECT COUNT(*) FROM offers o JOIN (SELECT offer FROM verified_offers UNION SELECT offer FROM opening_stock) v ON o.id=v.offer
            JOIN models m ON m.id=o.model WHERE o.active AND m.active AND o.stock>0 AND o.seller=?
            """,Integer.class,Accounts.OWNER));
        return result;
    }

    static boolean fictional(String value){
        String plain=java.text.Normalizer.normalize(value,java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}","").toLowerCase(java.util.Locale.ROOT);
        return plain.matches("(?s).*\\b(mo\\s*phong|kiem thu|thu nghiem|demo|test)\\b.*");
    }
    record SalesSwitch(int version,boolean enabled){}
    @PostMapping("/sales")
    @Transactional
    void toggle(@RequestBody SalesSwitch change,HttpSession session){
        allow(accounts.current(session).admin()&&hasOpeningStock());
        if(db.update("""
            UPDATE store_profile SET taking_orders=?,version=version+1 WHERE id=1 AND version=?
            """,change.enabled,change.version)!=1)
            throw new Problem(409,"Thông tin vừa thay đổi. Vui lòng tải lại.");
    }

    @PostMapping
    @Transactional
    void update(@RequestBody Business input,HttpSession session){
        allow(accounts.current(session).admin());
        String name=clean(input.name,2,150,"Tên người bán"),address=clean(input.address,12,250,"Địa chỉ"),
            tax=clean(input.taxCode,0,30,"Mã số thuế doanh nghiệp"),phone=clean(input.phone,8,18,"Điện thoại"),
            email=clean(input.email,5,120,"Email"),warranty=clean(input.warranty,12,1200,"Chính sách bảo hành");
        check(!fictional(name+" "+address),"Vui lòng dùng tên và địa chỉ kinh doanh thật.");
        check(phone.matches("(?:0|[+]84)[0-9]{9,10}"),"Số điện thoại liên hệ không hợp lệ.");
        check(tax.isBlank()||tax.matches("[0-9]{10}(-[0-9]{3})?"),"Kiểm tra lại mã số thuế doanh nghiệp.");
        check(email.matches("[^@\\s]+@[^@\\s]+[.][^@\\s]+"),"Email liên hệ không hợp lệ.");
        if(db.update("""
            UPDATE store_profile SET business_name=?,tax_code=?,address=?,phone=?,email=?,warranty=?,
                taking_orders=?,version=version+1 WHERE id=1 AND version=?
            """,name,tax,address,phone,email,warranty,input.takingOrders,input.version)!=1)
            throw new Problem(409,"Thông tin đã thay đổi. Hãy tải lại trước khi lưu.");
        if(live&&input.takingOrders)db.update("UPDATE sample_settings SET enabled=false WHERE id=1");
    }

    boolean isTrial(String code){
        return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM trial_orders WHERE code=?)",Boolean.class,code));
    }
    void requireCommercialOrder(String code){
        if(isTrial(code))throw new Problem(409,"Chức năng này không áp dụng cho đơn thử nghiệm.");
    }

    // Never let a cancellation from before the production cutover create physical stock.
    void restock(String code) {
        if(isTrial(code)&&db.update("UPDATE trial_orders SET allocated=false WHERE code=? AND allocated",code)==0)return;
        db.update("""
            UPDATE offers o JOIN order_lines l ON o.id=l.offer
            SET o.stock=o.stock+l.qty,o.version=o.version+1 WHERE l.code=?
            AND (? OR EXISTS(SELECT 1 FROM live_orders t WHERE t.code=l.code))
            """,code,!live);
        Branches.restore(db,code,live);
        StockClosing.order(db,live,code);
    }

    @GetMapping("/requests")
    List<Map<String,Object>> requests(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage)allow(user.admin());
        if(!manage)return db.queryForList("SELECT offer FROM stock_requests WHERE buyer=?",user.id());
        return db.queryForList("""
            SELECT s.offer,m.name,o.storage,o.color,COUNT(*) AS interested
            FROM stock_requests s JOIN offers o ON o.id=s.offer JOIN models m ON m.id=o.model
            GROUP BY s.offer,m.name,o.storage,o.color ORDER BY interested DESC,s.offer
            """);
    }

    record Interest(boolean interested) {}
    @PostMapping("/requests/{offer}")
    @Transactional
    void interest(@PathVariable long offer,@RequestBody Interest input,HttpSession session){
        var user=accounts.current(session);
        allow(!user.admin());
        if(!input.interested){
            db.update("DELETE FROM stock_requests WHERE buyer=? AND offer=?",user.id(),offer);
            return;
        }
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,user.id());
        check(db.queryForObject("SELECT COUNT(*) FROM stock_requests WHERE buyer=? AND offer<>?",Integer.class,user.id(),offer)<40,
            "Bạn có thể theo dõi tối đa 40 phiên bản.");
        check(db.queryForObject("""
            SELECT COUNT(*) FROM offers o JOIN models m ON o.model=m.id
            WHERE o.id=? AND o.seller=? AND o.active AND m.active
            """,Integer.class,offer,Accounts.OWNER)==1,"Phiên bản đã ngừng kinh doanh.");
        db.update("INSERT IGNORE INTO stock_requests(buyer,offer) VALUES(?,?)",user.id(),offer);
    }
}
