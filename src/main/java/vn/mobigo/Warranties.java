package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/warranties")
class Warranties {
    private static final Set<String> ELIGIBLE_ORDERS=Set.of("DELIVERED","REJECTED");
    private static final String OPEN="'REQUESTED','RECEIVED','SERVICING','READY'";
    private static final Map<String,Set<String>> STAFF_STEPS=Map.of(
        "REQUESTED",Set.of("RECEIVED","DECLINED"),
        "RECEIVED",Set.of("SERVICING","READY"),
        "SERVICING",Set.of("READY"),
        "READY",Set.of("CLOSED"));
    private final JdbcTemplate db;
    private final Accounts accounts;

    private final Storefront shop;
    Warranties(JdbcTemplate db,Accounts accounts,Storefront shop) {
        this.shop=shop;
        this.db=db;
        this.accounts=accounts;
    }

    record Request(UUID token,String order,long offer,String serial,String issue) {}
    record Change(String status,String note) {}
    private record Saved(long id,String code,long offer,String serial,String issue) {}
    private record Order(long buyer,String status,boolean received) {}
    private record Case(long buyer,String status) {}

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage)allow(user.support());
        var cases=db.queryForList("""
            SELECT w.id,w.buyer,w.code,w.offer,w.serial,w.issue,w.status,w.created,w.updated,l.label,o.recipient,o.phone
            FROM warranty_cases w JOIN order_lines l ON l.code=w.code AND l.offer=w.offer
            JOIN orders o ON o.code=w.code
            WHERE (? OR w.buyer=?)
            ORDER BY (w.status IN (
            """+OPEN+")) DESC,w.id DESC LIMIT 100",manage,user.id());
        if(cases.isEmpty())return cases;
        var ids=cases.stream().map(row->row.get("id")).toArray();
        String slots=String.join(",",java.util.Collections.nCopies(ids.length,"?"));
        var events=db.queryForList("""
            SELECT case_id,status,note,created,UNIX_TIMESTAMP(created)*1000 AS createdMs FROM warranty_events WHERE case_id IN (
            """+slots+") ORDER BY id",ids);
        var history=new HashMap<Object,List<Map<String,Object>>>();
        for(var event:events)history.computeIfAbsent(event.remove("case_id"),ignored->new ArrayList<>()).add(event);
        for(var row:cases){
            long buyer=((Number)row.remove("buyer")).longValue();
            row.put("canProcess",manage && buyer!=user.id());
            row.put("events",history.getOrDefault(row.get("id"),List.of()));
        }
        return cases;
    }

    @PostMapping
    @Transactional
    Map<String,Long> submit(@RequestBody Request request,HttpSession session) {
        var user=accounts.current(session);
        allow(!user.admin());
        check(request.token!=null,"Thiếu mã yêu cầu bảo hành. Vui lòng tải lại trang.");
        String code=clean(request.order,15,15,"Mã đơn").toUpperCase(Locale.ROOT);
        shop.requireOrder(code);
        shop.requireCommercialOrder(code);
        String serial=clean(request.serial,5,32,"IMEI hoặc số sê-ri").toUpperCase(Locale.ROOT);
        check(serial.matches("[A-Z0-9][A-Z0-9-]{4,31}"),"IMEI hoặc số sê-ri chỉ dùng chữ, số và dấu gạch ngang.");
        String issue=clean(singleLine(request.issue),10,500,"Mô tả tình trạng");
        String token=request.token.toString();

        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,user.id());
        var prior=db.query("""
            SELECT id,code,offer,serial,issue FROM warranty_cases WHERE buyer=? AND token=? FOR SHARE
            """,(r,i)->new Saved(r.getLong(1),r.getString(2),r.getLong(3),r.getString(4),r.getString(5)),user.id(),token);
        if(!prior.isEmpty()) {
            var saved=prior.getFirst();
            if(!saved.equals(new Saved(saved.id,code,request.offer,serial,issue)))
                throw new Problem(409,"Phiên gửi đã được sử dụng. Hãy mở lịch sử yêu cầu.");
            return Map.of("id",saved.id);
        }
        var order=db.queryForObject("SELECT buyer,status,delivered IS NOT NULL FROM orders WHERE code=? FOR UPDATE",
            (r,i)->new Order(r.getLong(1),r.getString(2),r.getBoolean(3)),code);
        allow(order.buyer==user.id());
        if(!order.received||!ELIGIBLE_ORDERS.contains(order.status))
            throw new Problem(409,"Chỉ tiếp nhận bảo hành cho máy đã nhận và không trong quy trình trả hàng.");
        int quantity=db.queryForObject("SELECT qty FROM order_lines WHERE code=? AND offer=? FOR SHARE",Integer.class,code,request.offer);
        var opened=db.queryForList("""
            SELECT serial FROM warranty_cases WHERE code=? AND offer=? AND status IN (
            """+OPEN+") FOR UPDATE",String.class,code,request.offer);
        if(opened.contains(serial)||opened.size()>=quantity)
            throw new Problem(409,"Máy đã có hồ sơ đang xử lý. Vui lòng xem lịch sử bảo hành.");
        db.update("INSERT INTO warranty_cases(buyer,token,code,offer,serial,issue) VALUES(?,?,?,?,?,?)",
            user.id(),token,code,request.offer,serial,issue);
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        db.update("INSERT INTO warranty_events(case_id,status,note) VALUES(?,'REQUESTED','')",id);
        return Map.of("id",id);
    }

    @PostMapping("/{id}")
    @Transactional
    void transition(@PathVariable long id,@RequestBody Change change,HttpSession session) {
        var user=accounts.current(session);
        var current=db.queryForObject("SELECT buyer,status FROM warranty_cases WHERE id=? FOR UPDATE",
            (r,i)->new Case(r.getLong(1),r.getString(2)),id);
        allow(user.support()||current.buyer==user.id());
        String next=clean(change.status,2,24,"Trạng thái");
        boolean valid=user.support()&&current.buyer!=user.id()?STAFF_STEPS.getOrDefault(current.status,Set.of()).contains(next):
            "REQUESTED".equals(current.status)&&"CANCELLED".equals(next);
        if(!valid)throw new Problem(409,"Trạng thái hồ sơ đã thay đổi. Vui lòng tải lại.");
        int minimum=Set.of("DECLINED","READY").contains(next)?3:0;
        String note=clean(singleLine(change.note),minimum,300,"Nội dung cập nhật");
        db.update("UPDATE warranty_cases SET status=?,updated=NOW() WHERE id=?",next,id);
        db.update("INSERT INTO warranty_events(case_id,status,note) VALUES(?,?,?)",id,next,note);
    }

    boolean hasOpenCases(String code) {
        return !db.queryForList("SELECT id FROM warranty_cases WHERE code=? AND status IN ("+OPEN+") FOR UPDATE",Long.class,code)
            .isEmpty();
    }

    private static String singleLine(String message) {
        return message==null?null:message.replaceAll("\\R"," ");
    }
}
