package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/pickup-locations")
class PickupLocations {
    private final JdbcTemplate db;
    private final Accounts accounts;

    PickupLocations(JdbcTemplate db, Accounts accounts) {
        this.db=db;
        this.accounts=accounts;
    }

    record Location(long id,String name,String address,String hours,boolean active,int version) {}
    record Settings(String name,String address,String hours,Boolean active,Integer version) {}

    @GetMapping
    List<Location> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        if(manage) allow(accounts.current(session).admin());
        return db.query("""
            SELECT id,name,address,hours,active,version FROM pickup_locations
            WHERE (? OR active) ORDER BY active DESC,name,id
            """,(r,i)->new Location(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),
                r.getBoolean(5),r.getInt(6)),manage);
    }

    @PostMapping
    void create(@RequestBody Settings input,HttpSession session) {
        allow(accounts.current(session).admin());
        var settings=validate(input);
        db.update("INSERT INTO pickup_locations(name,address,hours,active) VALUES(?,?,?,?)",
            settings.name,settings.address,settings.hours,settings.active);
    }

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
    }

    private static Settings validate(Settings input) {
        check(input.active!=null,"Chọn trạng thái nhận đơn của cửa hàng.");
        return new Settings(clean(input.name,2,90,"Tên điểm nhận"),
            clean(input.address,12,250,"Địa chỉ điểm nhận"),clean(input.hours,2,120,"Giờ mở cửa"),
            input.active,input.version);
    }
}
