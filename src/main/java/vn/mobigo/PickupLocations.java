package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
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

    record Location(long id,String name,String address,String hours,boolean active,int version) {}
    record Settings(String name,String address,String hours,Boolean active,Integer version) {}

    @GetMapping
    List<Location> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        if(manage) allow(accounts.current(session).admin());
        if(!manage&&!shop.open(false))return List.of();
        return db.query("""
            SELECT id,name,address,hours,(active AND (? OR v.location_id IS NOT NULL)) AS published,version
            FROM pickup_locations k LEFT JOIN verified_locations v ON k.id=v.location_id
            WHERE (? OR (active AND (? OR v.location_id IS NOT NULL))) ORDER BY published DESC,name,id
            """,(r,i)->new Location(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),
                r.getBoolean(5),r.getInt(6)),!shop.live(),manage,!shop.live()).stream()
            .filter(point->!shop.release()||!Storefront.fictional(point.name+" "+point.address)).toList();
    }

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
        if(db.update("""
            UPDATE pickup_locations SET name=?,address=?,hours=?,active=?,version=version+1
            WHERE id=? AND version=?
            """,settings.name,settings.address,settings.hours,settings.active,id,settings.version)!=1)
            throw new Problem(409,"Điểm nhận đã thay đổi. Vui lòng tải lại danh sách.");
        if(shop.live()&&settings.active)db.update("INSERT IGNORE INTO verified_locations VALUES(?)",id);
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
