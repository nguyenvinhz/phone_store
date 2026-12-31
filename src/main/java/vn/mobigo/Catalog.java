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
    private final Storefront shop;
    Catalog(JdbcTemplate db, Accounts accounts, Storefront shop) {this.db=db; this.accounts=accounts; this.shop=shop;}

    @GetMapping("/catalog")
    @Transactional(readOnly=true)
    Map<String,List<Map<String,Object>>> catalog() {
        boolean open=shop.open(false);
        boolean samples=shop.samples(open);
        return Map.of("models",db.queryForList("""
            SELECT id,brand,name,image,screen,cpu,camera,system_name AS os,e.release_year AS releaseYear,
                e.preowned FROM models m LEFT JOIN model_editions e ON e.model=m.id
            WHERE active=1 ORDER BY id
            """),
            "offers",db.queryForList("""
            SELECT o.id,o.model,o.color,o.storage,ci.image AS colorImage,CRC32(ci.image) AS photoRevision,
                IF(? OR v.offer IS NOT NULL OR s0.offer IS NOT NULL,o.price,COALESCE(p.price,r.reference_price)) AS price,
                IF(? OR v.offer IS NOT NULL OR s0.offer IS NOT NULL,o.original,COALESCE(p.price,r.reference_price)) AS original,
                IF(v.offer IS NULL AND s0.offer IS NULL AND p.price IS NOT NULL,i.available,NULL) AS onlineStock,
                IF(? AND (? OR v.offer IS NOT NULL OR s0.offer IS NOT NULL),o.stock,0) AS stock,
                (? AND v.offer IS NULL AND s0.offer IS NULL) AS unverified,(s0.offer IS NOT NULL AND v.offer IS NULL) AS openingStock,? AS paused,r.source_url AS sourceUrl,
                r.reference_price AS referencePrice,DATE_FORMAT(r.observed_on,'%Y-%m-%d') AS observedOn,
                r.source_available AS sourceAvailable,
                IF(? AND v.offer IS NULL,s.price,NULL) AS samplePrice,
                IF(? AND v.offer IS NULL,s.original,NULL) AS sampleOriginal,
                IF(? AND v.offer IS NULL,b.available,NULL) AS sampleStock
            FROM offers o LEFT JOIN sample_inventory s ON s.offer=o.id LEFT JOIN sample_order_stock b ON b.offer=s.offer
            LEFT JOIN listing_prices p ON p.offer=o.id AND ? LEFT JOIN online_inventory i ON i.offer=p.offer
            JOIN models m ON m.id=o.model LEFT JOIN offer_references r ON r.offer=o.id
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            LEFT JOIN verified_offers v ON v.offer=o.id LEFT JOIN opening_stock s0 ON s0.offer=o.id
            WHERE o.seller=? AND o.active AND m.active ORDER BY price,o.id
            """,!shop.live(),!shop.live(),open,!shop.live(),shop.live(),!open,samples,samples,samples,shop.release(),Accounts.OWNER),
            "reviews",db.queryForList("""
            SELECT o.model,a.name,r.rating,r.body FROM reviews r
            JOIN orders t ON r.code=t.code JOIN accounts a ON a.id=t.buyer
            JOIN offers o ON o.id=r.offer JOIN models m ON m.id=o.model
            WHERE m.active AND t.delivered IS NOT NULL
                AND (? OR EXISTS(SELECT 1 FROM live_orders l WHERE l.code=t.code)) ORDER BY r.created DESC
            """,!shop.live()));
    }
    // Public availability only. Never return private counts for paused or unverified variants.
    @GetMapping("/catalog/stock")
    @Transactional(readOnly=true)
    Map<Long,Object> availability(@RequestParam(defaultValue="false") boolean online) {
        return updates(online).stock();
    }
    // A sparse fingerprint lets open tabs notice photo edits without repeatedly
    // downloading URLs or changing stock versions. Keep /stock backwards compatible.
    record Updates(Map<Long,Object> stock,Map<Long,Long> photos){}
    @GetMapping("/catalog/updates")
    @Transactional(readOnly=true)
    Updates updates(@RequestParam(defaultValue="true") boolean online) {
        boolean open=shop.open(false),samples=shop.samples(open);
        var stock=new LinkedHashMap<Long,Object>();
        var photos=new HashMap<Long,Long>();
        db.query("""
            SELECT o.id,IF(? AND v.offer IS NULL AND s0.offer IS NULL,i.available,NULL) AS online_stock,
                CASE WHEN ? AND v.offer IS NULL THEN COALESCE(b.available,0)
                WHEN ? AND (? OR v.offer IS NOT NULL OR s0.offer IS NOT NULL) THEN o.stock ELSE 0 END,CRC32(ci.image) AS photo_revision
            FROM offers o JOIN models m ON m.id=o.model LEFT JOIN verified_offers v ON v.offer=o.id LEFT JOIN opening_stock s0 ON s0.offer=o.id
            LEFT JOIN sample_order_stock b ON b.offer=o.id LEFT JOIN online_inventory i ON i.offer=o.id
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            WHERE o.seller=? AND o.active AND m.active ORDER BY o.id
            """,rs->{
                long id=rs.getLong(1);
                stock.put(id,rs.getObject(2)==null?rs.getInt(3):"online:"+rs.getInt(2));
                long revision=rs.getLong("photo_revision");
                if(!rs.wasNull())photos.put(id,revision);
            },online&&shop.release(),samples,open,!shop.live(),Accounts.OWNER);
        return new Updates(stock,photos);
    }
    @GetMapping("/inventory")
    Object inventory(HttpSession session) {
        allow(accounts.current(session).inventory());
        boolean samples=shop.samples(shop.open(false));
        return Map.of("models",db.queryForList("""
                SELECT id,name,brand,image,screen,cpu,camera,system_name AS os,active FROM models ORDER BY id
                """),
            "offers",db.queryForList("""
                SELECT o.id,o.model,o.color,o.storage,o.price,o.original,o.stock,o.active,o.version,m.name,ci.image AS colorImage,COALESCE(h.units,0) AS reserved,
                    (? AND v.offer IS NULL AND s0.offer IS NULL) AS unverified,(s0.offer IS NOT NULL AND v.offer IS NULL) AS openingStock,r.reference_price AS referencePrice,e.preowned,
                    IF(v.offer IS NULL AND s0.offer IS NULL,p.price,NULL) AS listingPrice,
                    IF(v.offer IS NULL AND s0.offer IS NULL,i.available,NULL) AS onlineStock,IF(v.offer IS NULL AND s0.offer IS NULL,i.capacity,NULL) AS onlineCapacity,
                    IF(? AND v.offer IS NULL,s.price,NULL) AS samplePrice,
                    IF(? AND v.offer IS NULL,b.available,NULL) AS sampleStock,
                    COALESCE(rev.revision,0) AS sampleVersion
                FROM offers o LEFT JOIN sample_inventory s ON s.offer=o.id LEFT JOIN sample_order_stock b ON b.offer=s.offer JOIN models m ON m.id=o.model
                LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
                LEFT JOIN sample_stock_revisions rev ON rev.offer=b.offer
                LEFT JOIN listing_prices p ON p.offer=o.id AND ? LEFT JOIN online_inventory i ON i.offer=p.offer
                LEFT JOIN verified_offers v ON v.offer=o.id LEFT JOIN opening_stock s0 ON s0.offer=o.id LEFT JOIN offer_references r ON r.offer=o.id
                LEFT JOIN (
                    SELECT l.offer,SUM(l.qty) AS units FROM order_lines l JOIN orders t ON t.code=l.code
                    LEFT JOIN trial_orders x ON x.code=t.code WHERE %s GROUP BY l.offer
                ) h ON h.offer=o.id
                LEFT JOIN model_editions e ON e.model=m.id WHERE o.seller=? ORDER BY o.id DESC
                """.formatted(Orders.HELD),shop.live(),samples,samples,shop.release(),!shop.live(),Accounts.OWNER));
    }
    record ColorImage(String image,String previous){}
    // A finish belongs to a model across all capacities. Editing a photograph
    // must never confirm an opening balance, change price or reserve a unit.
    @PostMapping("/inventory/{offer}/color-image")
    @Transactional
    void colorImage(@PathVariable long offer,@RequestBody ColorImage input,HttpSession session) {
        allow(accounts.current(session).admin());
        check(input.image!=null,"Thiếu đường dẫn ảnh.");
        String image=input.image.isBlank()?null:imageUrl(input.image);
        var rows=db.queryForList("""
            SELECT o.model,o.color,ci.image FROM offers o JOIN models m ON m.id=o.model
            LEFT JOIN model_color_images ci ON ci.model=o.model AND ci.color=o.color
            WHERE o.id=? AND o.seller=? FOR UPDATE
            """,offer,Accounts.OWNER);
        check(!rows.isEmpty(),"Không tìm thấy phiên bản.");
        var row=rows.getFirst();
        if(!Objects.equals(row.get("image"),input.previous))
            throw new Problem(409,"Ảnh màu này vừa thay đổi. Hãy tải lại kho trước khi sửa.");
        if(image==null){
            db.update("DELETE FROM model_color_images WHERE model=? AND color=?",row.get("model"),row.get("color"));
        }else{
            db.update("""
                INSERT INTO model_color_images(model,color,image) VALUES(?,?,?)
                ON DUPLICATE KEY UPDATE image=?
                """,row.get("model"),row.get("color"),image,image);
        }
    }
    private static String imageUrl(String value){
        String url=clean(value,10,500,"Ảnh");
        try{
            var uri=java.net.URI.create(url);
            if("https".equalsIgnoreCase(uri.getScheme())&&uri.getHost()!=null&&uri.getUserInfo()==null)
                return url;
        }catch(IllegalArgumentException ignored){}
        throw new Problem(400,"Vui lòng nhập đường dẫn ảnh HTTPS hợp lệ.");
    }
    record OnlineLimit(int version,int capacity,long price,boolean active){}
    @PostMapping("/inventory/{offer}/online")
    @Transactional
    void limit(@PathVariable long offer,@RequestBody OnlineLimit input,HttpSession session){
        allow(accounts.current(session).admin()&&shop.release());
        check(input.price>=100000&&input.price<=500000000,"Giá bán từ 100.000 đến 500 triệu đồng.");
        check(input.capacity>=0&&input.capacity<=9999,"Giới hạn từ 0 đến 9.999 máy.");
        var rows=db.queryForList("""
            SELECT i.capacity-i.available AS reserved
            FROM offers o JOIN online_inventory i ON i.offer=o.id
            JOIN listing_prices p ON p.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id LEFT JOIN opening_stock s0 ON s0.offer=o.id
            WHERE o.id=? AND o.seller=? AND o.version=? AND v.offer IS NULL AND s0.offer IS NULL FOR UPDATE
            """,offer,Accounts.OWNER,input.version);
        if(rows.isEmpty())throw new Problem(409,"Kho vừa thay đổi. Vui lòng tải lại phiên bản.");
        int reserved=((Number)rows.getFirst().get("reserved")).intValue();
        check(input.capacity>=reserved,"Đang có "+reserved+" máy chờ xác nhận. Không thể giảm dưới số này.");
        db.update("UPDATE offers SET active=?,version=version+1 WHERE id=?",input.active,offer);
        db.update("UPDATE listing_prices SET price=? WHERE offer=?",input.price,offer);
        db.update("UPDATE online_inventory SET capacity=?,available=? WHERE offer=?",input.capacity,input.capacity-reserved,offer);
    }
    record Model(String brand,String name,String image,String screen,String cpu,String camera,String os) {}
    @PostMapping("/models")
    void add(@RequestBody Model m,HttpSession session) {
        allow(accounts.current(session).admin());
        var data=modelData(m,false);
        db.update("INSERT INTO models(brand,name,image,screen,cpu,camera,system_name) VALUES(?,?,?,?,?,?,?)",
            data.brand,data.name,data.image,data.screen,data.cpu,data.camera,data.os);
    }
    @PostMapping("/models/{id}/details")
    void edit(@PathVariable int id,@RequestBody Model m,HttpSession session) {
        allow(accounts.current(session).admin());
        var data=modelData(m,true);
        check(db.update("""
            UPDATE models SET brand=?,name=?,image=COALESCE(?,image),screen=?,cpu=?,camera=?,system_name=? WHERE id=?
            """,data.brand,data.name,data.image,data.screen,data.cpu,data.camera,data.os,id)==1,"Không tìm thấy mẫu máy.");
    }
    private Model modelData(Model m,boolean keepBlankImage) {
        String image=null;
        if(!keepBlankImage||m.image!=null&&!m.image.isBlank()) {
            image=imageUrl(m.image);
        }
        return new Model(clean(m.brand,2,35,"Hãng"),clean(m.name,2,90,"Tên máy"),image,
            clean(m.screen,2,100,"Màn hình"),clean(m.cpu,2,90,"Chip"),
            clean(m.camera,2,100,"Camera"),clean(m.os,2,30,"Hệ điều hành"));
    }
    record Visibility(boolean active) {}
    @PostMapping("/models/{id}")
    void visibility(@PathVariable int id,@RequestBody Visibility v,HttpSession session) {
        allow(accounts.current(session).admin());
        check(db.update("UPDATE models SET active=? WHERE id=?",v.active,id)==1,"Không tìm thấy mẫu máy.");
    }
    record Offer(Long id,int model,String color,int storage,long price,long original,int stock,boolean active,int version,boolean confirmed) {}
    @PostMapping("/inventory")
    @Transactional
    void save(@RequestBody Offer o,HttpSession session) {
        var u=accounts.current(session);
        allow(u.admin());
        if(shop.live())check(o.confirmed,"Xác nhận giá bán và số máy đã kiểm kho trước khi lưu.");
        check(o.price>=100000 && o.price<=o.original && o.original<=500000000,
                "Giá từ 100.000 đến 500 triệu đồng và không vượt giá niêm yết.");
        check(o.stock>=0 && o.stock<=100000,"Tồn kho phải từ 0 đến 100.000.");
        long id;
        if(o.id==null) {
            check(Set.of(64,128,256,512,1024,2048).contains(o.storage),"Dung lượng không hợp lệ.");
            check(db.update("""
                INSERT INTO offers(model,seller,color,storage,price,original,stock,active)
                SELECT id,?,?,?,?,?,?,? FROM models WHERE id=? AND active
                """,u.id(),clean(o.color,2,45,"Màu"),o.storage,o.price,o.original,o.stock,o.active,o.model)==1,
                "Mẫu máy không còn kinh doanh.");
            id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
            StockJournal.recordChange(db,id,u.id(),"CREATE",0,o.stock,"Đăng bán phiên bản");
        } else {
            id=o.id;
            var before=db.queryForList("SELECT stock FROM offers WHERE id=? AND seller=? AND version=? FOR UPDATE",
                Integer.class,id,u.id(),o.version);
            if(before.isEmpty())throw new Problem(409,"Phiên bản không hợp lệ hoặc tồn kho vừa thay đổi. Hãy tải lại kho.");
            Branches.checkTotal(db,id,o.stock);
            db.update("""
                UPDATE offers SET price=?,original=?,stock=?,active=?,version=version+1
                WHERE id=? AND seller=? AND version=?
                """,o.price,o.original,o.stock,o.active,o.id,u.id(),o.version);
            if(before.getFirst()!=o.stock)StockJournal.recordChange(db,id,u.id(),"COUNT",before.getFirst(),o.stock,"Cập nhật tồn tại màn hình sửa phiên bản");
        }
        if(shop.live()){
            db.update("""
                INSERT INTO verified_offers(offer) VALUES(?)
                ON DUPLICATE KEY UPDATE verified_at=CURRENT_TIMESTAMP
                """,id);
        }
        StockClosing.offers(db,shop.live(),List.of(id));
    }
}
