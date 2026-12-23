package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.List;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/invoices")
class Invoices {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final PayGateway payments;
    private static final ZoneId SHOP_ZONE=ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String LIST="""
        SELECT i.code,i.kind,i.customer_name AS customerName,i.email,i.tax_code AS taxCode,
            i.billing_address AS billingAddress,i.source,i.invoice_number AS invoiceNumber,
            CAST(i.issued_on AS CHAR) AS issuedOn,i.lookup_url AS lookupUrl,i.version,o.status AS orderStatus,
            o.delivered IS NOT NULL AS received,o.subtotal+o.shipping-o.discount AS total,
            EXISTS(SELECT 1 FROM payos_payments p WHERE p.buyer=o.buyer AND p.token=o.token
                AND p.state='PAID' AND p.link_id IS NOT NULL)
                AND NOT EXISTS(SELECT 1 FROM delivery_deposits d WHERE d.code=o.code) AS payosPaid
        FROM order_invoices i JOIN orders o ON o.code=i.code
        """;

    private final Storefront shop;
    Invoices(JdbcTemplate db,Accounts accounts,PayGateway payments,Storefront shop) {
        this.shop=shop;
        this.db=db;
        this.accounts=accounts;
        this.payments=payments;
    }

    record Details(String kind,String customerName,String email,String taxCode,String billingAddress) {
        String fingerprint() {
            return String.join(Character.toString(0),kind,customerName,email,
                taxCode==null?"":taxCode,billingAddress==null?"":billingAddress);
        }
    }
    record Attachment(int version,String invoiceNumber,LocalDate issuedOn,String lookupUrl) {}
    record Sync(int version) {}
    private record Order(long buyer,String status,boolean delivered) {}
    private record Source(String type,String documentId) {}

    @GetMapping
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage)allow(user.admin());
        return db.queryForList(LIST+"""
            WHERE (? OR o.buyer=?) AND %s ORDER BY i.source IS NULL DESC,i.created DESC,i.code LIMIT 100
            """.formatted(shop.orderScope("o")),manage,user.id());
    }

    @GetMapping("/{code}")
    Map<String,Object> detail(@PathVariable String code,HttpSession session) {
        var user=accounts.current(session);
        allowOrder(code,user,false);
        var rows=db.queryForList(LIST+" WHERE o.code=?",code);
        return rows.isEmpty()?Map.of():rows.getFirst();
    }

    @PostMapping("/{code}")
    @Transactional
    void request(@PathVariable String code,@RequestBody Details details,HttpSession session) {
        var user=accounts.current(session);
        allow(!user.admin());
        var order=allowOrder(code,user,true);
        if(List.of("CANCELLED","UNDELIVERED","REFUNDED").contains(order.status))
            throw new Problem(409,"Đơn đã kết thúc. Vui lòng liên hệ cửa hàng về hóa đơn.");
        var validated=validate(details);
        var existing=db.queryForList("SELECT source FROM order_invoices WHERE code=? FOR UPDATE",String.class,code);
        if(existing.isEmpty()) {
            insert(code,validated);
        } else {
            if(existing.getFirst()!=null)throw new Problem(409,"Hóa đơn đã phát hành. Vui lòng liên hệ cửa hàng để điều chỉnh.");
            db.update("""
                UPDATE order_invoices SET kind=?,customer_name=?,email=?,tax_code=?,billing_address=?,version=version+1
                WHERE code=?
                """,validated.kind,validated.customerName,validated.email,validated.taxCode,validated.billingAddress,code);
        }
    }

    @PostMapping("/{code}/attach")
    @Transactional
    void attach(@PathVariable String code,@RequestBody Attachment attachment,HttpSession session) {
        var user=accounts.current(session);
        allow(user.admin());
        var order=allowOrder(code,user,true);
        if(!order.delivered)throw new Problem(409,"Chỉ ghi nhận hóa đơn của đơn đã bàn giao.");
        recordIssued(code,attachment.version,"EXTERNAL",attachment.invoiceNumber,attachment.issuedOn,lookup(attachment.lookupUrl),null);
    }

    @PostMapping("/{code}/payos")
    void sync(@PathVariable String code,@RequestBody Sync sync,HttpSession session) {
        var user=accounts.current(session);
        allow(user.admin());
        allowOrder(code,user,false);
        if(db.queryForObject("SELECT COUNT(*) FROM order_invoices WHERE code=? AND version=? AND source IS NULL",
            Integer.class,code,sync.version)!=1)changed();
        var docs=payments.issuedInvoices(paidLink(code));
        if(docs.size()!=1)throw new Problem(409,docs.isEmpty()?"payOS chưa có hóa đơn cho đơn này.":
            "Link thanh toán có nhiều hóa đơn. Vui lòng xác minh và gắn hóa đơn đúng từ nhà cung cấp.");
        var doc=docs.getFirst();
        recordIssued(code,sync.version,"PAYOS",doc.number(),doc.issuedOn(),null,doc.id());
    }

    @GetMapping("/{code}/pdf")
    ResponseEntity<byte[]> download(@PathVariable String code,HttpSession session) {
        allowOrder(code,accounts.current(session),false);
        var result=db.queryForObject("SELECT source,provider_invoice_id FROM order_invoices WHERE code=?",
            (r,i)->new Source(r.getString(1),r.getString(2)),code);
        if(!"PAYOS".equals(result.type))throw new Problem(404,"Đơn này chưa có bản PDF từ payOS.");
        byte[] data=payments.invoicePdf(paidLink(code),result.documentId);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
            .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"hoa-don-"+code+".pdf\"")
            .cacheControl(CacheControl.noStore()).body(data);
    }

    void insert(String code,Details details) {
        db.update("INSERT INTO order_invoices(code,kind,customer_name,email,tax_code,billing_address) VALUES(?,?,?,?,?,?)",
            code,details.kind,details.customerName,details.email,details.taxCode,details.billingAddress);
    }

    static Details validate(Details details) {
        String kind=clean(details.kind,2,12,"Loại hóa đơn");
        check(List.of("PERSONAL","BUSINESS").contains(kind),"Loại hóa đơn chưa hợp lệ.");
        String name=clean(details.customerName,2,160,kind.equals("BUSINESS")?"Tên doanh nghiệp":"Họ và tên");
        String email=clean(details.email,5,120,"Email nhận hóa đơn");
        check(email.matches("[^\\s@]+@[^\\s@.]+(?:\\.[^\\s@.]+)+"),"Email nhận hóa đơn chưa hợp lệ.");
        if(kind.equals("PERSONAL"))return new Details(kind,name,email,null,null);
        String tax=clean(details.taxCode,10,14,"Mã số thuế");
        check(tax.matches("[0-9]{10}(?:-?[0-9]{3})?"),"Mã số thuế doanh nghiệp cần 10 hoặc 13 chữ số.");
        return new Details(kind,name,email,tax,clean(details.billingAddress,8,250,"Địa chỉ xuất hóa đơn"));
    }

    private Order allowOrder(String code,Accounts.User user,boolean lock) {
        shop.requireOrder(code);
        shop.requireCommercialOrder(code);
        if(db.queryForObject("SELECT COUNT(*) FROM internal_orders WHERE code=?",Integer.class,code)>0)
            throw new Problem(404,"Đơn nội bộ không có hóa đơn.");
        check(code.matches("MG[A-F0-9]{13}"),"Mã đơn chưa hợp lệ.");
        var order=db.queryForObject("SELECT buyer,status,delivered IS NOT NULL FROM orders WHERE code=?"+(lock?" FOR UPDATE":""),
            (r,i)->new Order(r.getLong(1),r.getString(2),r.getBoolean(3)),code);
        allow(user.admin()||order.buyer==user.id());
        return order;
    }

    private String paidLink(String code) {
        var links=db.queryForList("""
            SELECT p.link_id FROM orders o JOIN payos_payments p ON p.buyer=o.buyer AND p.token=o.token
            WHERE o.code=? AND p.state='PAID' AND p.link_id IS NOT NULL
            AND (SELECT COUNT(*) FROM orders x WHERE x.buyer=o.buyer AND x.token=o.token)=1
            AND NOT EXISTS(SELECT 1 FROM delivery_deposits d WHERE d.code=o.code)
            """,String.class,code);
        if(links.isEmpty())throw new Problem(409,"Đơn này không có liên kết payOS đã thanh toán riêng.");
        return links.getFirst();
    }

    private void recordIssued(String code,int version,String source,String number,LocalDate date,String link,String providerId) {
        String validNumber=clean(number,1,35,"Số hóa đơn");
        check(validNumber.matches("[A-Za-z0-9][A-Za-z0-9./_-]{0,34}"),"Số hóa đơn chưa hợp lệ.");
        check(date!=null&&!date.isAfter(LocalDate.now(SHOP_ZONE)),"Ngày phát hành chưa hợp lệ.");
        if(db.update("""
            UPDATE order_invoices SET source=?,invoice_number=?,issued_on=?,lookup_url=?,provider_invoice_id=?,version=version+1
            WHERE code=? AND version=? AND source IS NULL
            """,source,validNumber,date,link,providerId,code,version)!=1)changed();
    }

    private static String lookup(String raw) {
        String value=clean(raw,12,700,"Đường dẫn tra cứu");
        try {
            URI uri=URI.create(value);
            String normalized=uri.toASCIIString();
            if("https".equals(uri.getScheme())&&uri.getHost()!=null&&uri.getUserInfo()==null&&
                (uri.getPort()==-1||uri.getPort()==443)&&normalized.length()<=700)return normalized;
        }catch(IllegalArgumentException ignored){}
        throw new Problem(400,"Đường dẫn hóa đơn phải dùng HTTPS của nhà cung cấp.");
    }

    private static void changed() {
        throw new Problem(409,"Thông tin hóa đơn đã thay đổi. Vui lòng tải lại.");
    }
}
