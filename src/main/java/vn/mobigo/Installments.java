package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.security.NoSuchAlgorithmException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/installments")
class Installments {
    private static final Set<Integer> MONTHS=Set.of(3,6,9,12,18,24);
    private static final long MAX_PAYMENT=500_000_000;
    private static final String SELECT="""
        SELECT i.id,i.offer,i.label,i.price,i.method,i.requested_months AS requestedMonths,
            i.requested_upfront AS requestedUpfront,i.recipient,i.phone,i.address,k.name AS pickupName,
            i.status,i.provider,i.quoted_months AS quotedMonths,i.upfront,i.monthly,i.last_payment AS lastPayment,
            i.fees,i.upfront+i.monthly*(i.quoted_months-1)+i.last_payment+i.fees AS total,
            i.terms,i.reason,i.order_code AS orderCode,i.created
        FROM installment_requests i LEFT JOIN pickup_locations k ON k.id=i.pickup_location
        """;
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Checkout checkout;

    Installments(JdbcTemplate db,Accounts accounts,Checkout checkout) {
        this.db=db;
        this.accounts=accounts;
        this.checkout=checkout;
    }

    record Request(UUID token,long offer,long price,String method,int months,long upfront,
                   String recipient,String phone,String address,Long pickupLocation,Integer pickupVersion) {}
    record Quote(String provider,int months,long upfront,long monthly,long lastPayment,long fees,String terms) {}
    record Choice(String status) {}
    record Decline(String reason) {}
    record Settlement(long receivedAmount,String reference) {}
    private record Application(long id,long buyer,Request request,String status,String orderCode,String reference) {}

    @GetMapping
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage)allow(user.admin());
        return db.queryForList(SELECT+"""
            WHERE (? OR i.buyer=?) ORDER BY (i.status IN ('REQUESTED','ACCEPTED')) DESC,i.id DESC LIMIT 100
            """,manage,user.id());
    }

    @PostMapping
    @Transactional(isolation=Isolation.READ_COMMITTED)
    Map<String,Long> submit(@RequestBody Request raw,HttpSession session) {
        var user=accounts.current(session);
        allow(!user.admin());
        check(raw.token!=null,"Thiếu mã yêu cầu trả góp.");
        check(MONTHS.contains(raw.months),"Kỳ hạn trả góp chưa hợp lệ.");
        check(raw.price>0&&raw.price<=MAX_PAYMENT&&raw.upfront>=0&&raw.upfront<raw.price,"Số tiền dự định trả trước chưa hợp lệ.");
        String method=clean(raw.method,3,12,"Hình thức trả góp");
        check(Set.of("CARD","FINANCE").contains(method),"Vui lòng chọn thẻ tín dụng hoặc công ty tài chính.");
        var contact=Accounts.validateContact(raw.recipient,raw.phone);
        String address=raw.pickupLocation==null?clean(raw.address,12,250,"Địa chỉ nhận máy"):"";
        var request=new Request(raw.token,raw.offer,raw.price,method,raw.months,raw.upfront,
            contact.recipient(),contact.phone(),address,raw.pickupLocation,raw.pickupVersion);
        lockBuyer(user.id());
        var past=db.query("SELECT * FROM installment_requests WHERE buyer=? AND token=? FOR SHARE",
            (rs,i)->fromRow(rs),user.id(),request.token.toString());
        if(!past.isEmpty()) {
            if(!past.getFirst().request.equals(request))changed();
            return Map.of("id",past.getFirst().id);
        }
        int active=db.queryForObject("""
            SELECT COUNT(*) FROM installment_requests WHERE buyer=? AND offer=? AND status IN ('REQUESTED','QUOTED','ACCEPTED')
            """,Integer.class,user.id(),request.offer);
        if(active>0)throw new Problem(409,"Phiên bản này đã có yêu cầu trả góp đang xử lý.");
        var lines=checkout.preview(purchase(request),user.id()).getFirst().lines();
        db.update("""
            INSERT INTO installment_requests(buyer,token,offer,label,price,method,requested_months,requested_upfront,
                recipient,phone,address,pickup_location,pickup_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,user.id(),request.token.toString(),request.offer,lines.getFirst().label(),request.price,request.method,
            request.months,request.upfront,request.recipient,request.phone,request.address,request.pickupLocation,request.pickupVersion);
        return Map.of("id",db.queryForObject("SELECT LAST_INSERT_ID()",Long.class));
    }

    @PostMapping("/{id}/quote")
    @Transactional
    void quote(@PathVariable long id,@RequestBody Quote quote,HttpSession session) {
        allow(accounts.current(session).admin());
        var app=find(id,true);
        if(!app.status.equals("REQUESTED"))changed();
        String provider=clean(quote.provider,2,90,"Tên đối tác");
        String terms=clean(quote.terms,3,300,"Điều kiện của báo giá");
        check(MONTHS.contains(quote.months)&&quote.upfront>=0&&quote.upfront<app.request.price&&
            quote.monthly>0&&quote.monthly<=MAX_PAYMENT&&quote.lastPayment>0&&quote.lastPayment<=MAX_PAYMENT&&
            quote.fees>=0&&quote.fees<=MAX_PAYMENT,"Kiểm tra kỳ hạn, khoản trả trước, trả từng kỳ và phí.");
        long total=quote.upfront+quote.monthly*(quote.months-1L)+quote.lastPayment+quote.fees;
        check(total>=app.request.price&&total<=MAX_PAYMENT,"Tổng trả góp phải bao gồm giá máy và các khoản phí áp dụng.");
        checkout.preview(purchase(app.request),app.buyer);
        db.update("""
            UPDATE installment_requests SET status='QUOTED',provider=?,quoted_months=?,upfront=?,monthly=?,
                last_payment=?,fees=?,terms=? WHERE id=?
            """,provider,quote.months,quote.upfront,quote.monthly,quote.lastPayment,quote.fees,terms,id);
    }

    @PostMapping("/{id}/choice")
    @Transactional
    void choose(@PathVariable long id,@RequestBody Choice choice,HttpSession session) {
        var user=accounts.current(session);
        var app=find(id,true);
        allow(!user.admin()&&app.buyer==user.id());
        String status=clean(choice.status,2,16,"Trạng thái");
        boolean valid=switch(status) {
            case "ACCEPTED" -> app.status.equals("QUOTED");
            case "WITHDRAWN" -> Set.of("REQUESTED","QUOTED","ACCEPTED").contains(app.status);
            default -> false;
        };
        if(!valid)changed();
        if(status.equals("ACCEPTED"))checkout.preview(purchase(app.request),app.buyer);
        db.update("UPDATE installment_requests SET status=? WHERE id=?",status,id);
    }

    @PostMapping("/{id}/decline")
    void decline(@PathVariable long id,@RequestBody Decline decline,HttpSession session) {
        allow(accounts.current(session).admin());
        String reason=clean(decline.reason,3,300,"Lý do");
        if(db.update("""
            UPDATE installment_requests SET status='DECLINED',reason=?
            WHERE id=? AND status IN ('REQUESTED','QUOTED','ACCEPTED')
            """,reason,id)!=1)changed();
    }

    @PostMapping("/{id}/settle")
    @Transactional(isolation=Isolation.READ_COMMITTED)
    Map<String,String> settle(@PathVariable long id,@RequestBody Settlement settlement,HttpSession session) throws NoSuchAlgorithmException {
        allow(accounts.current(session).admin());
        String reference=clean(settlement.reference,3,64,"Mã đối soát");
        check(reference.matches("[A-Za-z0-9][A-Za-z0-9._/-]{2,63}"),"Mã đối soát chỉ dùng chữ, số hoặc ký tự . _ / -");
        if(settlement.receivedAmount<=0)throw new Problem(400,"Nhập số tiền cửa hàng đã đối soát.");
        long buyer=find(id,false).buyer;
        lockBuyer(buyer);
        var app=find(id,true);
        check(settlement.receivedAmount==app.request.price,"Số tiền thực nhận phải bằng giá máy trong hồ sơ.");
        if(app.status.equals("ORDERED")&&Objects.equals(reference,app.reference))return Map.of("code",app.orderCode);
        if(!app.status.equals("ACCEPTED"))changed();
        String code=checkout.settleInstallment(purchase(app.request),buyer);
        db.update("UPDATE installment_requests SET status='ORDERED',order_code=?,settlement_ref=? WHERE id=?",code,reference,id);
        return Map.of("code",code);
    }

    private void lockBuyer(long buyer) {
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,buyer);
    }
    private Application find(long id,boolean lock) {
        return db.queryForObject("SELECT * FROM installment_requests WHERE id=?"+(lock?" FOR UPDATE":""),
            (rs,i)->fromRow(rs),id);
    }
    private static Application fromRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new Application(rs.getLong("id"),rs.getLong("buyer"),new Request(
            UUID.fromString(rs.getString("token")),rs.getLong("offer"),rs.getLong("price"),rs.getString("method"),
            rs.getInt("requested_months"),rs.getLong("requested_upfront"),rs.getString("recipient"),
            rs.getString("phone"),rs.getString("address"),rs.getObject("pickup_location",Long.class),
            rs.getObject("pickup_version",Integer.class)),rs.getString("status"),rs.getString("order_code"),
            rs.getString("settlement_ref"));
    }
    private static Checkout.Request purchase(Request request) {
        return new Checkout.Request(request.token,request.recipient,request.phone,request.address,
            "Đơn từ hồ sơ trả góp đã đối soát.",null,false,List.of(new Checkout.Item(request.offer,1,request.price)),
            request.pickupLocation,request.pickupVersion);
    }
    private static void changed() {
        throw new Problem(409,"Hồ sơ đã thay đổi hoặc không ở trạng thái phù hợp. Vui lòng tải lại.");
    }
}
