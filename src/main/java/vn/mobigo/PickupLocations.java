package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/pickup-locations")
class PickupLocations {
    private final JdbcTemplate db;
    private final Accounts accounts;

    private final Storefront shop;
    PickupLocations(JdbcTemplate db, Accounts accounts,Storefront shop) {
        this.shop=shop;
        this.db=db;
        this.accounts=accounts;
    }

    record Location(long id,String name,String address,String hours,boolean active,int version,boolean appointment) {}
    record Settings(String name,String address,String hours,Boolean active,Integer version) {}

    @GetMapping
    List<Location> list(@RequestParam(defaultValue="false") boolean manage,
                        @RequestParam(defaultValue="false") boolean appointments,HttpSession session) {
        if(manage) allow(accounts.current(session).admin());
        boolean counters=manage||shop.open(false);
        boolean areas=shop.release()&&(manage||(shop.hasOpeningStock()?counters:appointments));
        if(!counters&&!areas)return List.of();
        return db.query("""
            SELECT id,name,address,hours,(active AND (? OR v.location_id IS NOT NULL OR a.location_id IS NOT NULL)) AS published,
                version,a.location_id IS NOT NULL
            FROM pickup_locations k LEFT JOIN verified_locations v ON k.id=v.location_id
            LEFT JOIN appointment_areas a ON k.id=a.location_id
            WHERE (? OR active) AND ((? AND a.location_id IS NOT NULL)
              OR (? AND a.location_id IS NULL AND (? OR v.location_id IS NOT NULL)))
            ORDER BY published DESC,name,id
            """,(r,i)->new Location(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),
                r.getBoolean(5),r.getInt(6),r.getBoolean(7)),!shop.live(),manage,areas,counters,manage||!shop.live()).stream()
            .filter(point->!shop.release()||!Storefront.fictional(point.name+" "+point.address)).toList();
    }

    List<Location> list(boolean manage,HttpSession session){return list(manage,false,session);}

    @Transactional
    @PostMapping
    void create(@RequestBody Settings input,HttpSession session) {
        allow(accounts.current(session).admin());
        var settings=validate(input);
        db.update("INSERT INTO pickup_locations(name,address,hours,active) VALUES(?,?,?,?)",
            settings.name,settings.address,settings.hours,settings.active);
        if(shop.live()&&settings.active)db.update("INSERT INTO verified_locations VALUES(LAST_INSERT_ID())");
    }

    @Transactional
    @PostMapping("/{id}")
    void update(@PathVariable long id,@RequestBody Settings input,HttpSession session) {
        allow(accounts.current(session).admin());
        var settings=validate(input);
        check(settings.version!=null&&settings.version>=0,"Thiếu phiên bản điểm nhận. Vui lòng tải lại danh sách.");
        var previous=db.query("SELECT name,address FROM pickup_locations WHERE id=? AND version=? FOR UPDATE",
            (r,i)->Map.entry(r.getString(1),r.getString(2)),id,settings.version);
        if(previous.isEmpty())throw new Problem(409,"Điểm nhận đã thay đổi. Vui lòng tải lại danh sách.");
        var old=previous.getFirst();
        boolean renamed=!settings.name.equals(old.getKey());
        if(!settings.active||renamed||!settings.address.equals(old.getValue())){
            check(db.queryForList("""
                SELECT t.id FROM branch_transfers t JOIN branch_transit b ON t.id=b.transfer_id
                LEFT JOIN branch_incidents i ON i.transfer_id=b.transfer_id AND i.unresolved>0
                WHERE (t.from_id=? OR t.to_id=?) AND (b.remaining>0 OR i.id IS NOT NULL) LIMIT 1 FOR SHARE
                """,Long.class,id,id).isEmpty(),"Hãy xử lý máy đang chuyển và sự cố còn mở trước khi đổi tên, địa chỉ hoặc đóng điểm.");
        }
        if(!settings.active){
            check(db.queryForList("SELECT offer FROM branch_stock WHERE location_id=? AND units>0 LIMIT 1 FOR SHARE",Long.class,id).isEmpty(),
                "Hãy chuyển hết máy tại điểm này về kho chính trước khi đóng.");
            check(db.queryForList("""
                SELECT a.offer FROM branch_allocations a JOIN orders t ON a.code=t.code WHERE a.location_id=?
                AND t.status IN ('AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT','NEW','CONFIRMED',
                    'READY_FOR_PICKUP','CANCEL_REQUESTED','SHIPPING') LIMIT 1 FOR SHARE
                """,Long.class,id).isEmpty(),"Điểm này vẫn có máy đang giữ hoặc đang giao. Hãy xử lý đơn trước khi đóng.");
        }
        // Store each original name once, including transfers that predate the history table.
        if(renamed)db.update("""
            INSERT INTO transfer_point_names(transfer_id,location_id,name)
            SELECT t.id,?,? FROM branch_transfers t LEFT JOIN transfer_point_names n
              ON n.transfer_id=t.id AND n.location_id=?
            WHERE (t.from_id=? OR t.to_id=?) AND n.transfer_id IS NULL
            """,id,old.getKey(),id,id,id);
        if(db.update("""
            UPDATE pickup_locations SET name=?,address=?,hours=?,active=?,version=version+1
            WHERE id=? AND version=?
            """,settings.name,settings.address,settings.hours,settings.active,id,settings.version)!=1)
            throw new Problem(409,"Điểm nhận đã thay đổi. Vui lòng tải lại danh sách.");
        if(shop.live()&&settings.active)db.update("""
            INSERT IGNORE INTO verified_locations SELECT ? FROM DUAL
            WHERE NOT EXISTS(SELECT 1 FROM appointment_areas WHERE location_id=?)
            """,id,id);
    }

    private Settings validate(Settings input) {
        check(input.active!=null,"Chọn trạng thái nhận đơn của cửa hàng.");
        if(shop.live()&&(input.active||shop.release()))check(!Storefront.fictional(input.name+" "+input.address),
            "Hãy nhập tên và địa chỉ nhận máy thực tế trước khi mở điểm.");
        return new Settings(clean(input.name,2,90,"Tên điểm nhận"),
            clean(input.address,12,250,"Địa chỉ điểm nhận"),clean(input.hours,2,120,"Giờ mở cửa"),
            input.active,input.version);
    }
}
