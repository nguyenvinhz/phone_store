package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/inventory")
class Branches {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;

    Branches(JdbcTemplate db, Accounts accounts, Storefront shop) {
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
    }

    record Move(Integer version,Long from,Long to,int qty,String reason) {}
    record Balance(long location,int units) {}

    // Lock the offer before reading its breakdown, even under REPEATABLE READ.
    // Rows are sparse. Existing stores start with all units at the central warehouse.
    static List<Balance> balances(JdbcTemplate db,long offer){
        return db.query("SELECT location_id,units FROM branch_stock WHERE offer=? AND units>0 ORDER BY location_id FOR UPDATE",
            (r,i)->new Balance(r.getLong(1),r.getInt(2)),offer);
    }

    static void checkTotal(JdbcTemplate db,long offer,int total){
        check(total>=balances(db,offer).stream().mapToInt(Balance::units).sum(),
            "Tồn mới thấp hơn số máy tại các quầy. Hãy điều chuyển về kho chính trước.");
    }

    static void reserve(JdbcTemplate db,String code,long offer,int before,int qty,Long pickup){
        var sources=balances(db,offer);
        if(sources.isEmpty())return;
        int central=before-sources.stream().mapToInt(Balance::units).sum();
        check(central>=0,"Số dư kho không khớp. Vui lòng kiểm kê lại.");
        // Local pickup first, then central, then other counters in a stable order.
        int left=qty;
        for(var row:sources)if(Objects.equals(pickup,row.location))left-=take(db,code,offer,row,left);
        left-=Math.min(left,central);
        for(var row:sources)if(left>0&&!Objects.equals(pickup,row.location))left-=take(db,code,offer,row,left);
        if(left!=0)throw new Problem(409,"Kho vừa thay đổi. Vui lòng kiểm tra lại.");
    }

    private static int take(JdbcTemplate db,String code,long offer,Balance row,int need){
        int qty=Math.min(need,row.units);
        remove(db,offer,row.location,qty);
        db.update("INSERT INTO branch_allocations(code,offer,location_id,qty) VALUES(?,?,?,?)",code,offer,row.location,qty);
        return qty;
    }

    private static void remove(JdbcTemplate db,long offer,long location,int qty){
        if(db.update("UPDATE branch_stock SET units=units-? WHERE offer=? AND location_id=? AND units>=?",
            qty,offer,location,qty)!=1)throw new Problem(409,"Điểm xuất không đủ máy. Hãy tải lại kho.");
    }

    static void restore(JdbcTemplate db,String code,boolean live){
        db.update("""
            UPDATE branch_stock b JOIN branch_allocations a ON b.offer=a.offer AND b.location_id=a.location_id
            SET b.units=b.units+a.qty WHERE a.code=?
              AND (? OR EXISTS(SELECT 1 FROM live_orders t WHERE t.code=a.code))
            """,code,!live);
    }

    @GetMapping("/branches")
    @Transactional(readOnly=true)
    Map<String,Object> stock(HttpSession session){
        allow(accounts.current(session).inventory());
        var locations=db.queryForList("""
            SELECT p.id,p.name,p.active,p.address FROM pickup_locations p
            LEFT JOIN appointment_areas a ON a.location_id=p.id
            LEFT JOIN verified_locations v ON v.location_id=p.id
            WHERE a.location_id IS NULL AND (? OR v.location_id IS NOT NULL)
            ORDER BY p.active DESC,p.name,p.id
            """,!shop.live());
        var offers=db.queryForList("""
            SELECT o.id,o.version,o.stock,o.model,m.name,o.storage,o.color,m.image,ci.image AS colorImage
            FROM offers o JOIN models m ON m.id=o.model
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            WHERE o.seller=? AND (? OR EXISTS(SELECT 1 FROM verified_offers v WHERE v.offer=o.id)
                OR EXISTS(SELECT 1 FROM opening_stock k WHERE k.offer=o.id))
            ORDER BY m.name,o.storage,o.color,o.id
            """,Accounts.OWNER,!shop.live());
        var units=db.queryForList("SELECT offer,location_id AS location,units FROM branch_stock WHERE units>0");
        var recent=db.queryForList("""
            SELECT t.id,t.offer,t.qty,COALESCE(f.name,'Kho chính') AS source,COALESCE(d.name,'Kho chính') AS destination,
                   t.reason,a.name AS operatorName,UNIX_TIMESTAMP(t.created_at)*1000 AS createdMs
            FROM branch_transfers t LEFT JOIN pickup_locations f ON f.id=t.from_id
            LEFT JOIN pickup_locations d ON d.id=t.to_id JOIN accounts a ON a.id=t.operator_id
            ORDER BY t.id DESC LIMIT 30
            """);
        return Map.of("locations",locations,"offers",offers,"units",units,"recent",recent);
    }

    @PostMapping("/{offer}/transfer")
    @Transactional
    void transfer(@PathVariable long offer,@RequestBody Move move,HttpSession session){
        var actor=accounts.current(session);
        allow(actor.inventory());
        check(move.version!=null&&move.from!=null&&move.to!=null&&move.from>=0&&move.to>=0&&!move.to.equals(move.from),
              "Chọn hai kho khác nhau.");
        check(move.qty>0&&move.qty<=100000,"Số máy điều chuyển phải từ 1 đến 100.000.");
        String reason=clean(move.reason,3,250,"Lý do điều chuyển");
        for(long id:new TreeSet<>(List.of(move.from,move.to))){
            if(id==0)continue;
            var active=db.queryForList("""
                SELECT p.active FROM pickup_locations p WHERE p.id=?
                AND NOT EXISTS(SELECT 1 FROM appointment_areas a WHERE a.location_id=p.id)
                AND (? OR EXISTS(SELECT 1 FROM verified_locations v WHERE v.location_id=p.id)) FOR SHARE
                """,Boolean.class,id,!shop.live());
            check(!active.isEmpty()&&(id!=move.to||active.getFirst()),"Điểm nhận không hợp lệ hoặc đã đóng.");
        }
        var total=db.queryForList("""
            SELECT stock FROM offers o WHERE id=? AND seller=? AND version=?
            AND (? OR EXISTS(SELECT 1 FROM verified_offers v WHERE v.offer=o.id)
                OR EXISTS(SELECT 1 FROM opening_stock k WHERE k.offer=o.id)) FOR UPDATE
            """,Integer.class,offer,Accounts.OWNER,move.version,!shop.live());
        if(total.isEmpty())throw new Problem(409,"Tồn kho vừa thay đổi. Hãy tải lại trước khi điều chuyển.");
        var allocated=balances(db,offer).stream().mapToInt(Balance::units).sum();
        if(move.from==0)check(total.getFirst()-allocated>=move.qty,"Kho chính không đủ máy để chuyển.");
        else remove(db,offer,move.from,move.qty);
        if(move.to!=0)db.update("""
            INSERT INTO branch_stock(offer,location_id,units) VALUES(?,?,?) ON DUPLICATE KEY UPDATE units=units+?
            """,offer,move.to,move.qty,move.qty);
        db.update("UPDATE offers SET version=version+1 WHERE id=?",offer);
        db.update("""
            INSERT INTO branch_transfers(offer,from_id,to_id,qty,operator_id,reason)
            VALUES(?,NULLIF(?,0),NULLIF(?,0),?,?,?)
            """,offer,move.from,move.to,move.qty,actor.id(),reason);
    }

    record Suggestion(long id,String name,int storage,String color,int stock,int sold,int demand,int reorder) {}
    record Plan(LocalDate start,LocalDate end,int days,List<Suggestion> items) {}

    @GetMapping("/replenishment")
    @Transactional(readOnly=true)
    Plan plan(@RequestParam(defaultValue="14") int days,HttpSession session){
        allow(accounts.current(session).inventory());
        check(Set.of(7,14,30).contains(days),"Chọn thời gian dự kiến 7, 14 hoặc 30 ngày.");
        var zone=ZoneId.of("Asia/Ho_Chi_Minh");
        var today=LocalDate.now(zone);
        var start=today.minusDays(28);
        String scope=shop.live()&&!shop.release()?"EXISTS(SELECT 1 FROM live_orders lo WHERE lo.code=t.code)":shop.orderScope("t");
        var items=db.query("""
            SELECT o.id,m.name,o.storage,o.color,o.stock,SUM(l.qty) AS sold
            FROM orders t JOIN order_lines l ON t.code=l.code JOIN offers o ON o.id=l.offer JOIN models m ON m.id=o.model
            WHERE o.seller=? AND o.active AND m.active AND t.delivered>=FROM_UNIXTIME(?) AND t.delivered<FROM_UNIXTIME(?)
              AND t.status<>'REFUNDED' AND %s
              AND NOT EXISTS(SELECT 1 FROM internal_orders w WHERE w.code=t.code)
              AND NOT EXISTS(SELECT 1 FROM trial_orders x WHERE x.code=t.code)
              AND (? OR EXISTS(SELECT 1 FROM verified_offers v WHERE v.offer=o.id)
                   OR EXISTS(SELECT 1 FROM opening_stock k WHERE k.offer=o.id))
            GROUP BY o.id,m.name,o.storage,o.color,o.stock
            """.formatted(scope),(r,i)->{
                int sold=r.getInt("sold"),stock=r.getInt("stock");
                int demand=Math.toIntExact(((long)sold*days+27)/28);
                return new Suggestion(r.getLong(1),r.getString(2),r.getInt(3),r.getString(4),stock,sold,demand,Math.max(0,demand-stock));
            },Accounts.OWNER,start.atStartOfDay(zone).toEpochSecond(),today.atStartOfDay(zone).toEpochSecond(),!shop.live());
        items.sort(Comparator.comparingInt(Suggestion::reorder).reversed().thenComparing(Suggestion::name).thenComparingLong(Suggestion::id));
        return new Plan(start,today.minusDays(1),days,items);
    }
}
