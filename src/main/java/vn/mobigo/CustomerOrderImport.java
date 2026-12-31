package vn.mobigo;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

// One-time v31 upgrade. The former practice tables are read-only migration input.
// The account fingerprint identifies the existing QA buyer without publishing its email.
// It never authenticates a session or grants a role.
@Component
class CustomerOrderImport {
    private final JdbcTemplate db;
    private final String buyerKey;
    private static final String MIGRATION="shared-customer-orders-v1";
    private static final Set<String> ACTIVE=Set.of("NEW","CONFIRMED","READY_FOR_PICKUP","SHIPPING",
        "AWAITING_STOCK","DEPOSIT_READY","AWAITING_PAYMENT","CANCEL_REQUESTED");

    CustomerOrderImport(JdbcTemplate db,@Value("${mobigo.order-import-buyer-key:937cd8d81c76ffa31d3de581e8944dc9d17924224b9a26d71fcae49f95981158}") String buyerKey){
        this.db=db;
        this.buyerKey=buyerKey;
    }

    static boolean ready(JdbcTemplate db){
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT NOT EXISTS(
                SELECT 1 FROM practice_orders p
                LEFT JOIN trial_orders t ON p.code=t.code
                LEFT JOIN orders o ON o.code=t.code
                LEFT JOIN live_orders l ON l.code=t.code
                WHERE l.code IS NULL OR o.buyer=o.seller
                   OR NOT EXISTS(SELECT 1 FROM order_lines i WHERE i.code=p.code)
                   OR NOT EXISTS(SELECT 1 FROM order_events e WHERE e.code=p.code)
            )
            """,Boolean.class));
    }

    // Called inside Seed's transaction. Never attach records to the first registered customer.
    void run(){
        if(db.queryForObject("SELECT COUNT(*) FROM catalog_imports WHERE name=?",Integer.class,MIGRATION)>0)return;
        if(db.queryForObject("SELECT COUNT(*) FROM practice_orders",Integer.class)==0)return;
        var ids=db.queryForList("""
            SELECT id FROM accounts a WHERE a.role='BUYER' AND id<>?
            AND SHA2(CONCAT('mobigo/qa-purchases/',LOWER(a.email)),256)=?
            AND NOT EXISTS(SELECT 1 FROM staff_assignments s WHERE s.account_id=a.id) FOR UPDATE
            """,Long.class,Accounts.OWNER,buyerKey);
        if(ids.size()!=1)return;
        long buyer=ids.getFirst();
        var rows=db.queryForList("""
            SELECT p.code,p.pickup_name,e.status,p.deposit,
                (SELECT MIN(l.id) FROM pickup_locations l
                 WHERE LOCATE(SUBSTRING_INDEX(p.pickup_name,' · ',1),l.name)>0 AND l.active) AS location
            FROM practice_orders p JOIN practice_events e ON e.code=p.code
            WHERE e.step_no=(SELECT MAX(step_no) FROM practice_events x WHERE x.code=p.code)
            ORDER BY p.created,p.code
            """);
        if(rows.size()!=48||rows.stream().anyMatch(r->r.get("pickup_name")!=null&&r.get("location")==null))return;
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES(?)",MIGRATION)==0)return;
        for(var row:rows){
            String code=(String)row.get("code"),status=(String)row.get("status");
            boolean pickup=row.get("pickup_name")!=null;
            String token=UUID.randomUUID().toString();
            db.update("INSERT INTO checkouts VALUES(?,?,'QA_IMPORT')",buyer,token);
            db.update("""
                INSERT INTO orders(code,buyer,seller,token,recipient,phone,address,note,subtotal,discount,shipping,status,created,delivered)
                SELECT p.code,?,?,?,p.recipient,REPLACE(p.phone,' ',''),p.address,'',
                    (SELECT SUM(price*qty) FROM practice_lines WHERE code=p.code),p.discount,p.shipping,?,p.created,
                    (SELECT MAX(created) FROM practice_events WHERE code=p.code AND status='DELIVERED')
                FROM practice_orders p WHERE p.code=?
                """,buyer,Accounts.OWNER,token,status,code);
            db.update("INSERT INTO live_orders VALUES(?)",code);
            db.update("INSERT INTO order_lines SELECT code,offer,label,price,qty FROM practice_lines WHERE code=?",code);
            db.update("""
                INSERT INTO order_events(code,status,actor,reason,created)
                SELECT code,status,COALESCE(actor,IF(status IN ('NEW','AWAITING_STOCK','AWAITING_PAYMENT','RETURN_REQUESTED'),?,?)),
                    reason,created FROM practice_events WHERE code=? ORDER BY step_no
                """,buyer,Accounts.OWNER,code);
            // Historical sales are already covered by the opening balance. Only outstanding
            // reservations consume available units, and every line must be available together.
            boolean active=ACTIVE.contains(status);
            boolean held=active&&reserve(code);
            db.update("""
                INSERT INTO trial_orders(code,allocated,deposit_confirmed)
                SELECT ?,?,? AND EXISTS(SELECT 1 FROM order_events WHERE code=? AND status='NEW')
                """,code,held,!pickup,code);
            if(pickup){
                db.update("INSERT INTO order_pickups SELECT ?,id,name,hours FROM pickup_locations WHERE id=?",code,row.get("location"));
                if(held)db.update("INSERT INTO pickup_holds VALUES(?,TIMESTAMPADD(HOUR,?,NOW()))",code,
                    status.equals("READY_FOR_PICKUP")?24:48);
            }else{
                db.update("INSERT INTO delivery_deposits VALUES(?,?)",code,row.get("deposit"));
                if(held&&Set.of("AWAITING_STOCK","DEPOSIT_READY","AWAITING_PAYMENT").contains(status)){
                    db.update("INSERT INTO deposit_holds VALUES(?,TIMESTAMPADD(HOUR,?,NOW()))",
                        code,status.equals("AWAITING_STOCK")?48:24);
                }
            }
            if(active&&!held){
                db.update("UPDATE orders SET status='CANCELLED' WHERE code=?",code);
                db.update("UPDATE trial_orders SET deposit_confirmed=false WHERE code=?",code);
                db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,'CANCELLED',?,'Không đủ tồn khi chuyển đơn thử nghiệm')",
                    code,Accounts.OWNER);
            }
        }
        if(!ready(db))throw new IllegalStateException("Incomplete order import");
    }

    private boolean reserve(String code){
        var lines=db.queryForList("""
            SELECT o.id,o.stock,l.qty,IF(o.active AND m.active,1,0) AS available FROM order_lines l
            JOIN offers o ON o.id=l.offer JOIN models m ON m.id=o.model
            WHERE l.code=? ORDER BY o.id FOR UPDATE
            """,code);
        for(var line:lines)if(((Number)line.get("available")).intValue()!=1||
            ((Number)line.get("stock")).intValue()<((Number)line.get("qty")).intValue())return false;
        for(var line:lines){
            Branches.reserve(db,code,((Number)line.get("id")).longValue(),((Number)line.get("stock")).intValue(),((Number)line.get("qty")).intValue(),null);
            if(db.update("UPDATE offers SET stock=stock-?,version=version+1 WHERE id=? AND stock>=?",
                line.get("qty"),line.get("id"),line.get("qty"))!=1)throw new IllegalStateException("Reservation conflict");
        }
        return true;
    }
}
