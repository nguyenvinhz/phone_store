package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

/** A sourcing request never holds inventory, creates a payment or counts as revenue. */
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
    record Request(UUID token,String preference,List<Checkout.Item> items) {}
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
        var lines=new ArrayList<Object[]>();
        String code="DT-"+UUID.randomUUID().toString().replace("-","").substring(0,16).toUpperCase(Locale.ROOT);
        boolean pending=false;
        for(var item:items){
            var offers=db.queryForList("""
                SELECT CONCAT(m.name,IF(e.preowned,' · Cũ',''),' · ',o.storage,' GB · ',o.color) AS label,
                  IF(v.offer IS NULL,p.price,o.price) AS price,v.offer AS verified,o.stock
                FROM offers o JOIN models m ON m.id=o.model LEFT JOIN model_editions e ON e.model=m.id
                LEFT JOIN listing_prices p ON p.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id
                WHERE o.id=? AND o.seller=? AND o.active AND m.active FOR SHARE
                """,item.offer(),Accounts.OWNER);
            if(offers.isEmpty())throw new Problem(409,"Máy đã ngừng kinh doanh. Hãy chọn lại sản phẩm.");
            var row=offers.getFirst();
            if(!(row.get("price") instanceof Number price)||price.longValue()!=item.price())
                throw new Problem(409,"Giá đã thay đổi. Hãy kiểm tra lại giỏ hàng.");
            if(row.get("verified")==null)pending=true;
            else if(((Number)row.get("stock")).intValue()<item.qty())
                throw new Problem(409,"Không đủ hàng. Hãy kiểm tra lại giỏ hàng.");
            lines.add(new Object[]{code,item.offer(),row.get("label"),item.price(),item.qty()});
        }
        if(!pending)throw new Problem(409,"Các phiên bản đã được kiểm kho. Hãy vào giỏ hàng để đặt mua.");
        db.update("INSERT INTO preorders(code,buyer,token,request_body,preference) VALUES(?,?,?,?,?)",
            code,user.id(),input.token.toString(),input.toString(),input.preference);
        db.batchUpdate("INSERT INTO preorder_lines(code,offer,label,price,qty) VALUES(?,?,?,?,?)",lines);
        return new Receipt(code);
    }

    @GetMapping
    @Transactional(readOnly=true)
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean sales,HttpSession session){
        var user=current(session);
        if(sales)allow(user.sales());
        var rows=db.queryForList("""
            SELECT p.code,p.preference,p.status,p.reply,a.name AS customer,p.buyer<>? AS canReply,
                UNIX_TIMESTAMP(p.created)*1000 AS createdMs,UNIX_TIMESTAMP(p.updated)*1000 AS updatedMs
            FROM preorders p JOIN accounts a ON a.id=p.buyer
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
    }
}
