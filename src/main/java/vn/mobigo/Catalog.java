package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api")
class Catalog {
    private final JdbcTemplate db;
    private final Accounts accounts;
    Catalog(JdbcTemplate db, Accounts accounts) {this.db=db; this.accounts=accounts;}

    @GetMapping("/catalog")
    @Transactional(readOnly=true)
    Map<String,Object> catalog() {
        return Map.of("models",db.queryForList("""
            SELECT id,brand,name,image,screen,cpu,camera,system_name AS os FROM models
            WHERE active=1 ORDER BY id
            """),
            "offers",db.queryForList("""
            SELECT o.id,model,seller,shop,color,storage,price,original,stock FROM offers o
            JOIN models m ON m.id=o.model JOIN accounts a ON a.id=o.seller
            WHERE o.active AND m.active ORDER BY price,o.id
            """),
            "reviews",db.queryForList("""
            SELECT o.model,a.name,r.rating,r.body,s.shop FROM reviews r
            JOIN orders t ON r.code=t.code JOIN accounts a ON a.id=t.buyer
            JOIN offers o ON o.id=r.offer JOIN accounts s ON s.id=o.seller ORDER BY r.created DESC
            """));
    }
    @GetMapping("/inventory")
    Object inventory(HttpSession session) {
        var u=accounts.current(session);
        allow(u.seller()||u.admin());
        return Map.of("models",db.queryForList("SELECT id,name,brand,active FROM models ORDER BY id"),
            "offers",db.queryForList("""
                SELECT o.*,m.name,a.shop FROM offers o JOIN models m ON m.id=o.model
                JOIN accounts a ON a.id=o.seller WHERE ? OR o.seller=? ORDER BY o.id DESC
                """,u.admin(),u.id()));
    }
    record Model(String brand,String name,String image,String screen,String cpu,String camera,String os) {}
    @PostMapping("/models")
    void add(@RequestBody Model m,HttpSession session) {
        allow(accounts.current(session).admin());
        var image=clean(m.image,10,500,"Ảnh");
        check(image.matches("https://[^\\s]+"),"Vui lòng nhập đường dẫn ảnh HTTPS.");
        db.update("INSERT INTO models(brand,name,image,screen,cpu,camera,system_name) VALUES(?,?,?,?,?,?,?)",
            clean(m.brand,2,35,"Hãng"),clean(m.name,2,90,"Tên máy"),image,clean(m.screen,2,100,"Màn hình"),
            clean(m.cpu,2,90,"Chip"),clean(m.camera,2,100,"Camera"),clean(m.os,2,30,"Hệ điều hành"));
    }
    record Visibility(boolean active) {}
    @PostMapping("/models/{id}")
    void visibility(@PathVariable int id,@RequestBody Visibility v,HttpSession session) {
        allow(accounts.current(session).admin());
        check(db.update("UPDATE models SET active=? WHERE id=?",v.active,id)==1,"Không tìm thấy mẫu máy.");
    }
    record Offer(Long id,int model,String color,int storage,long price,long original,int stock,boolean active,int version) {}
    @PostMapping("/inventory")
    void save(@RequestBody Offer o,HttpSession session) {
        var u=accounts.current(session);
        allow(u.seller()||u.admin());
        check(o.price>=100000 && o.price<=o.original && o.original<=500000000,
                "Giá từ 100.000 đến 500 triệu đồng và không vượt giá niêm yết.");
        check(o.stock>=0 && o.stock<=100000,"Tồn kho phải từ 0 đến 100.000.");
        if(o.id==null) {
            allow(u.seller());
            check(Set.of(64,128,256,512,1024,2048).contains(o.storage),"Dung lượng không hợp lệ.");
            check(db.update("""
                INSERT INTO offers(model,seller,color,storage,price,original,stock,active)
                SELECT id,?,?,?,?,?,?,? FROM models WHERE id=? AND active
                """,u.id(),clean(o.color,2,45,"Màu"),o.storage,o.price,o.original,o.stock,o.active,o.model)==1,
                "Mẫu máy không còn kinh doanh.");
        } else {
            int n=db.update("""
                UPDATE offers SET price=?,original=?,stock=?,active=?,version=version+1
                WHERE id=? AND (seller=? OR ?) AND version=?
                """,o.price,o.original,o.stock,o.active,o.id,u.id(),u.admin(),o.version);
            if(n==0) throw new Problem(409,"Phiên bản không hợp lệ hoặc tồn kho vừa thay đổi. Hãy tải lại kho.");
        }
    }
}
