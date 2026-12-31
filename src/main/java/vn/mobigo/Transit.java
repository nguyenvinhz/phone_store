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
        var route=lock(id);
        decrement(id,input.qty,input.expected);
        credit(route,input.toSource,input.qty);
        db.update("INSERT INTO branch_receipts(transfer_id,operator_id,qty,to_source,note) VALUES(?,?,?,?,?)",
            id,actor.id(),input.qty,input.toSource,note);
    }

    enum Kind {DAMAGED,MISSING}
    enum Outcome {SOURCE,DESTINATION,LOSS}
    record Incident(int expected,int qty,Kind kind,String note) {}
    record Decision(int expected,int qty,Outcome outcome,String note) {}

    @PostMapping("/{id}/incidents")
    @Transactional
    long report(@PathVariable long id,@RequestBody Incident input,HttpSession session){
        var actor=accounts.current(session);
        allow(actor.inventory());
        check(input.kind!=null,"Chọn loại sự cố.");
        check(input.qty>0&&input.qty<=input.expected,"Kiểm tra số máy còn đang chuyển.");
        String note=clean(input.note,3,250,"Mô tả sự cố");
        lock(id);
        decrement(id,input.qty,input.expected);
        db.update("INSERT INTO branch_incidents(transfer_id,operator_id,kind,qty,unresolved,note) VALUES(?,?,?,?,?,?)",
            id,actor.id(),input.kind.name(),input.qty,input.qty,note);
        return db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
    }

    @PostMapping("/{id}/incidents/{incident}/decisions")
    @Transactional
    void decide(@PathVariable long id,@PathVariable long incident,@RequestBody Decision input,HttpSession session){
        var actor=accounts.current(session);
        allow(actor.admin());
        check(input.outcome!=null,"Chọn kết quả xử lý.");
        check(input.qty>0&&input.qty<=input.expected,"Kiểm tra số máy còn chờ xử lý.");
        String note=clean(input.note,3,250,"Căn cứ xử lý");
        var route=lock(id);
        if(db.update("""
            UPDATE branch_incidents SET unresolved=unresolved-?
            WHERE id=? AND transfer_id=? AND unresolved=?
            """,input.qty,incident,id,input.expected)!=1)
            throw new Problem(409,"Sự cố không khớp hoặc đã được xử lý. Hãy kiểm tra lại phiếu.");
        // Dispatch already removed these units. Loss only closes the case.
        if(input.outcome!=Outcome.LOSS)credit(route,input.outcome==Outcome.SOURCE,input.qty);
        db.update("INSERT INTO branch_decisions(incident_id,operator_id,outcome,qty,note) VALUES(?,?,?,?,?)",
            incident,actor.id(),input.outcome.name(),input.qty,note);
    }

    // Lock locations before the SKU, matching dispatch and preventing closure mid-handoff.
    private Route lock(long id){
        var routes=db.query("""
            SELECT t.offer,t.from_id,t.to_id FROM branch_transfers t JOIN offers o ON t.offer=o.id
            JOIN branch_transit b ON b.transfer_id=t.id WHERE t.id=? AND o.seller=?
            """,(r,i)->new Route(r.getLong(1),r.getLong(2),r.getLong(3)),id,Accounts.OWNER);
        if(routes.isEmpty())throw new Problem(404,"Không tìm thấy phiếu đang chuyển.");
        var route=routes.getFirst();
        for(long location:new TreeSet<>(List.of(route.source,route.destination))){
            if(location!=0)check(Boolean.TRUE.equals(db.queryForObject(
                "SELECT active FROM pickup_locations WHERE id=? FOR SHARE",Boolean.class,location)),
                "Điểm liên quan đang đóng. Hãy kiểm tra lại.");
        }
        db.queryForObject("SELECT id FROM offers WHERE id=? FOR UPDATE",Long.class,route.offer);
        return route;
    }

    private void decrement(long id,int qty,int expected){
        if(db.update("UPDATE branch_transit SET remaining=remaining-? WHERE transfer_id=? AND remaining=?",
                qty,id,expected)!=1)
            throw new Problem(409,"Phiếu đã thay đổi. Tải lại để kiểm tra số máy còn đang chuyển.");
    }

    private void credit(Route route,boolean toSource,int qty){
        Branches.add(db,route.offer,toSource?route.source:route.destination,qty);
        db.update("UPDATE offers SET stock=stock+?,version=version+1 WHERE id=?",qty,route.offer);
        StockClosing.offers(db,shop.live(),List.of(route.offer));
    }

    @GetMapping("/{id}")
    @Transactional(readOnly=true)
    Map<String,Object> find(@PathVariable long id,HttpSession session){
        allow(accounts.current(session).inventory());
        var rows=read(db,"WHERE t.id=?",id);
        if(rows.isEmpty())throw new Problem(404,"Không tìm thấy phiếu điều chuyển.");
        return rows.getFirst();
    }

    static List<Map<String,Object>> log(JdbcTemplate db,boolean pending){
        // The queue includes incidents awaiting review even after transit falls to zero.
        return read(db,pending?"WHERE b.remaining>0 OR h.onHold>0 ORDER BY t.id":
            "WHERE COALESCE(b.remaining,0)=0 AND h.onHold IS NULL ORDER BY t.id DESC LIMIT 30");
    }

    private static List<Map<String,Object>> read(JdbcTemplate db,String scope,Object... params){
        var rows=db.queryForList("""
            SELECT t.id,t.offer,t.qty,COALESCE(sf.name,f.name,'Kho chính') AS source,
                   COALESCE(sd.name,d.name,'Kho chính') AS destination,
                   t.reason,a.name AS operatorName,UNIX_TIMESTAMP(t.created_at)*1000 AS createdMs,b.remaining,
                   COALESCE(h.onHold,0) AS onHold
            FROM branch_transfers t LEFT JOIN pickup_locations f ON f.id=t.from_id
            LEFT JOIN pickup_locations d ON d.id=t.to_id JOIN accounts a ON a.id=t.operator_id
            LEFT JOIN transfer_point_names sf ON sf.transfer_id=t.id AND sf.location_id=t.from_id
            LEFT JOIN transfer_point_names sd ON sd.transfer_id=t.id AND sd.location_id=t.to_id
            LEFT JOIN branch_transit b ON b.transfer_id=t.id
            LEFT JOIN (SELECT transfer_id,SUM(unresolved) AS onHold FROM branch_incidents
                       WHERE unresolved>0 GROUP BY transfer_id) h ON h.transfer_id=t.id
            """+scope,params);
        var ids=rows.stream().filter(r->r.get("remaining")!=null).map(r->r.get("id")).toList();
        if(ids.isEmpty())return rows;
        String inClause="("+String.join(",",Collections.nCopies(ids.size(),"?"))+")";
        var receipts=db.queryForList("""
            SELECT r.transfer_id AS transferId,r.qty,r.to_source AS toSource,r.note,a.name AS operatorName,
                   UNIX_TIMESTAMP(r.created_at)*1000 AS createdMs
            FROM branch_receipts r JOIN accounts a ON a.id=r.operator_id WHERE r.transfer_id IN
            """+inClause+" ORDER BY r.id",ids.toArray());
        var incidents=db.queryForList("""
            SELECT i.id,i.transfer_id AS transferId,i.qty,i.unresolved,i.kind,i.note,a.name AS operatorName,
                   UNIX_TIMESTAMP(i.created_at)*1000 AS createdMs
            FROM branch_incidents i JOIN accounts a ON a.id=i.operator_id WHERE i.transfer_id IN
            """+inClause+" ORDER BY i.id",ids.toArray());
        if(!incidents.isEmpty()){
            var decisions=db.queryForList("""
                SELECT d.incident_id AS incidentId,d.outcome,d.qty,d.note,a.name AS operatorName,
                       UNIX_TIMESTAMP(d.created_at)*1000 AS createdMs
                FROM branch_decisions d JOIN accounts a ON a.id=d.operator_id
                JOIN branch_incidents i ON d.incident_id=i.id WHERE i.transfer_id IN
                """+inClause+" ORDER BY d.id",ids.toArray());
            attach(incidents,decisions,"incidentId","decisions");
        }
        attach(rows,receipts,"transferId","receipts");
        attach(rows,incidents,"transferId","incidents");
        return rows;
    }

    private static void attach(List<Map<String,Object>> parents,List<Map<String,Object>> children,String foreignKey,String key){
        var grouped=new HashMap<Object,List<Map<String,Object>>>();
        for(var child:children)grouped.computeIfAbsent(child.get(foreignKey),k->new ArrayList<>()).add(child);
        for(var row:parents)row.put(key,grouped.getOrDefault(row.get("id"),List.of()));
    }
}
