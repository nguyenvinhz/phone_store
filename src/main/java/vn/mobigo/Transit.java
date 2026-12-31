package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/inventory/transit")
class Transit {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;

    Transit(JdbcTemplate db,Accounts accounts,Storefront shop){
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
    }

    record Receipt(int expected,int qty,Boolean toSource,String note) {}
    private record Route(long offer,long source,long destination) {}

    @PostMapping("/{id}/receipts")
    @Transactional
    void receive(@PathVariable long id,@RequestBody Receipt input,HttpSession session){
        var actor=accounts.current(session);
        allow(actor.inventory());
        check(input.toSource!=null,"Chọn nơi đã nhận máy.");
        check(input.qty>0&&input.qty<=input.expected,"Số nhận phải từ 1 đến số máy còn đang chuyển.");
        String note=clean(input.note,input.toSource?3:0,250,"Ghi chú nhận hàng");
        // The route is immutable. Acquire location locks in the same order as dispatch.
        var routes=db.query("""
            SELECT t.offer,t.from_id,t.to_id FROM branch_transfers t JOIN offers o ON t.offer=o.id
            JOIN branch_transit b ON b.transfer_id=t.id WHERE t.id=? AND o.seller=?
            """,(r,i)->new Route(r.getLong(1),r.getLong(2),r.getLong(3)),id,Accounts.OWNER);
        if(routes.isEmpty())throw new Problem(404,"Không tìm thấy phiếu đang chuyển.");
        var route=routes.getFirst();
        long target=input.toSource?route.source:route.destination;
        if(target!=0)check(Boolean.TRUE.equals(db.queryForObject(
            "SELECT active FROM pickup_locations WHERE id=? FOR SHARE",Boolean.class,target)),
            "Điểm nhận đang đóng. Hãy kiểm tra lại.");
        db.queryForObject("SELECT id FROM offers WHERE id=? FOR UPDATE",Long.class,route.offer);
        // The balance only decreases. Repeating a partial receipt must not credit a second time.
        if(db.update("UPDATE branch_transit SET remaining=remaining-? WHERE transfer_id=? AND remaining=?",
                input.qty,id,input.expected)!=1)
            throw new Problem(409,"Phiếu đã thay đổi. Tải lại để kiểm tra số máy còn đang chuyển.");
        Branches.add(db,route.offer,target,input.qty);
        db.update("UPDATE offers SET stock=stock+?,version=version+1 WHERE id=?",input.qty,route.offer);
        db.update("INSERT INTO branch_receipts(transfer_id,operator_id,qty,to_source,note) VALUES(?,?,?,?,?)",
            id,actor.id(),input.qty,input.toSource,note);
        StockClosing.offers(db,shop.live(),List.of(route.offer));
    }

    // All outstanding shipments stay actionable even when newer transfers fill the recent log.
    static List<Map<String,Object>> log(JdbcTemplate db,boolean pending){
        String scope=pending?"WHERE b.remaining>0 ORDER BY t.id":"WHERE b.remaining IS NULL OR b.remaining=0 ORDER BY t.id DESC LIMIT 30";
        var rows=db.queryForList("""
            SELECT t.id,t.offer,t.qty,COALESCE(f.name,'Kho chính') AS source,COALESCE(d.name,'Kho chính') AS destination,
                   t.reason,a.name AS operatorName,UNIX_TIMESTAMP(t.created_at)*1000 AS createdMs,b.remaining
            FROM branch_transfers t LEFT JOIN pickup_locations f ON f.id=t.from_id
            LEFT JOIN pickup_locations d ON d.id=t.to_id JOIN accounts a ON a.id=t.operator_id
            LEFT JOIN branch_transit b ON b.transfer_id=t.id
            """+scope);
        var ids=rows.stream().filter(r->r.get("remaining")!=null).map(r->r.get("id")).toList();
        if(ids.isEmpty())return rows;
        String slots=String.join(",",Collections.nCopies(ids.size(),"?"));
        var receipts=db.queryForList("""
            SELECT r.transfer_id AS transferId,r.qty,r.to_source AS toSource,r.note,a.name AS operatorName,
                   UNIX_TIMESTAMP(r.created_at)*1000 AS createdMs
            FROM branch_receipts r JOIN accounts a ON a.id=r.operator_id WHERE r.transfer_id IN (
            """+slots+") ORDER BY r.id",ids.toArray());
        var grouped=new HashMap<Object,List<Map<String,Object>>>();
        for(var receipt:receipts)grouped.computeIfAbsent(receipt.get("transferId"),k->new ArrayList<>()).add(receipt);
        for(var row:rows)row.put("receipts",grouped.getOrDefault(row.get("id"),List.of()));
        return rows;
    }
}
