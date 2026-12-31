package vn.mobigo;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ApplicationArguments;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.List;
import java.util.Map;

@Component
class Seed implements ApplicationRunner {
    private final JdbcTemplate db;
    private final String password;
    @Value("${mobigo.live:false}") private boolean live;
    @Value("${mobigo.canonical-url:}") private String site;
    @Value("${mobigo.release-catalog:true}") private boolean releaseCatalog;
    private final SampleOrders sampleOrders;
    private final CustomerOrderImport imported;
    Seed(JdbcTemplate db,SampleOrders sampleOrders,CustomerOrderImport imported, @Value("${mobigo.seed-password:}") String password) {
        this.db=db; this.password=password; this.sampleOrders=sampleOrders; this.imported=imported;
    }
    @Override @Transactional(rollbackFor=IOException.class)
    public void run(ApplicationArguments args) throws IOException {
        if(db.queryForObject("SELECT COUNT(*) FROM accounts",Integer.class)>0) {
            if(!live)migrateDemoInventory();
        } else {
            createStore();
        }
        expandDemoCatalog();
        importPriceSnapshot();
        if(live&&releaseCatalog){
            var team=new ClassPathResource("private/mobigo-team-v1.txt");
            if(team.exists()){
                if(!"https://mobigo.duckdns.org".equals(site))throw new IllegalStateException("Wrong store for provisioning");
                provisionTeam(team.getContentAsString(java.nio.charset.StandardCharsets.US_ASCII).lines().toList());
            }
            publishCatalog();
            openStock();
            imported.run();
        }else if(live){
            seedSamples();
            sampleOrders.restoreHoldDeadlines();
            sampleOrders.restoreInstallmentActors();
            sampleOrders.seedExamples();
        }
        StockClosing.baseline(db,live);
    }

    // One deployment only. Only fresh IDs can receive an assignment. Seed.run owns the transaction.
    void provisionTeam(List<String> verifiers){
        if(db.queryForObject("SELECT COUNT(*) FROM managed_staff",Integer.class)>0)return;
        if(verifiers.size()!=3||verifiers.stream().distinct().count()!=3||
            verifiers.stream().anyMatch(v->!v.matches("[0-9a-f]{32}:[0-9a-f]{64}")))
            throw new IllegalStateException("Invalid staff initialization");
        if(db.queryForObject("SELECT COUNT(*) FROM accounts WHERE id=1 AND role='ADMIN' AND email='admin@mobigo.vn'",Integer.class)!=1||
            db.queryForObject("SELECT COUNT(*) FROM accounts WHERE email IN ('kho@mobigo.vn','banhang@mobigo.vn','cskh@mobigo.vn')",Integer.class)!=0)
            throw new IllegalStateException("Staff account conflict");
        createManaged("kho@mobigo.vn","Quản lý kho","INVENTORY",verifiers.get(0));
        createManaged("banhang@mobigo.vn","Quản lý bán hàng","SALES",verifiers.get(1));
        createManaged("cskh@mobigo.vn","Chăm sóc khách hàng","SUPPORT",verifiers.get(2));
    }
    private void createManaged(String address,String name,String job,String verifier){
        db.update("INSERT INTO accounts(email,name,password_hash) VALUES(?,?,?)",address,name,verifier);
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        db.update("INSERT INTO managed_staff(account_id,job) VALUES(?,?)",id,job);
        db.update("INSERT INTO staff_assignments(account_id,job) VALUES(?,?)",id,job);
        db.update("DELETE FROM email_challenges WHERE email=?",address);
    }

    // Opening prices are independent of old reservations, simulated discounts and physical stock.
    void publishCatalog(){
        db.update("UPDATE sample_settings SET enabled=false WHERE id=1 AND enabled");
        db.update("""
            INSERT IGNORE INTO listing_prices(offer,price)
            SELECT o.id,COALESCE(s.price,r.reference_price,o.price)
            FROM offers o LEFT JOIN sample_inventory s ON s.offer=o.id
            LEFT JOIN offer_references r ON r.offer=o.id
            LEFT JOIN verified_offers v ON v.offer=o.id
            WHERE o.seller=? AND v.offer IS NULL
            """,Accounts.OWNER);
        // Allocate intake once. Restarts never refill holds or overwrite a stock count.
        db.update("""
            INSERT IGNORE INTO online_inventory(offer,capacity,available)
            SELECT offer,units,units FROM (
                SELECT p.offer,CASE WHEN e.preowned THEN 2+MOD(o.id*7,3)
                    WHEN e.release_year>=2025 THEN 6+MOD(o.id*7,10)
                    ELSE 3+MOD(o.id*7,5) END AS units
                FROM listing_prices p JOIN offers o ON o.id=p.offer
                LEFT JOIN model_editions e ON e.model=o.model
                LEFT JOIN verified_offers v ON v.offer=p.offer
                WHERE o.seller=? AND v.offer IS NULL
            ) opening
            """,Accounts.OWNER);
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES('online-store-areas-v1')")==1){
            db.update("""
                UPDATE store_profile SET business_name='MobiGo Online',
                    warranty='Gửi yêu cầu trong mục Bảo hành kèm mã đơn và IMEI. MobiGo xác nhận điều kiện bảo hành theo từng máy trước khi bạn thanh toán.',
                    version=version+1
                WHERE id=1 AND business_name='' AND version=0 AND NOT taking_orders
                """);
            if(db.queryForObject("SELECT COUNT(*) FROM verified_locations",Integer.class)==0){
                area("Hồ Chí Minh · Bến Thành","Khu vực đường Lê Lợi, Bến Thành, TP. Hồ Chí Minh");
                area("Hà Nội · Hoàn Kiếm","Khu vực phố Tràng Tiền, Hoàn Kiếm, Hà Nội");
                area("Đà Nẵng · Hải Châu","Khu vực đường Bạch Đằng, Hải Châu, Đà Nẵng");
            }
        }
    }
    private void area(String name,String address){
        if(db.update("""
            INSERT IGNORE INTO pickup_locations(name,address,hours,active) VALUES(?,?,?,true)
            """,name,address,"Theo lịch hẹn với nhân viên")==1)
            db.update("INSERT INTO appointment_areas VALUES(LAST_INSERT_ID())");
    }

    // A one-time opening balance for the original online store. Never refill stock on restart.
    void openStock(){
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES('opening-stock-v1')")==0)return;
        if(db.update("""
            UPDATE store_profile SET taking_orders=true,version=version+1
            WHERE id=1 AND business_name='MobiGo Online' AND version=1 AND NOT taking_orders
            """)!=1)return;
        db.update("""
            INSERT INTO opening_stock(offer,units)
            SELECT o.id,i.capacity FROM offers o JOIN online_inventory i ON i.offer=o.id
            JOIN models m ON m.id=o.model JOIN listing_prices p ON p.offer=o.id
            LEFT JOIN verified_offers v ON v.offer=o.id
            WHERE o.seller=? AND o.active AND m.active AND v.offer IS NULL
            """,Accounts.OWNER);
        db.update("""
            UPDATE offers o JOIN opening_stock s ON s.offer=o.id JOIN listing_prices p ON p.offer=o.id
            SET o.stock=s.units,o.price=p.price,o.original=p.price,o.version=o.version+1
            """);
        // Internal inspection orders reserve a device, never represent a customer or a sale.
        for(String model:List.of("iPhone 17 Pro Max","Samsung Galaxy S25 Ultra","Xiaomi 15 Ultra","OPPO Reno14 5G")){
            var rows=db.queryForList("""
                SELECT o.id,CONCAT(m.name,' · ',o.storage,' GB · ',o.color) AS label
                FROM offers o JOIN models m ON m.id=o.model JOIN opening_stock s ON s.offer=o.id
                WHERE m.name=? AND o.stock>=2 ORDER BY o.stock DESC,o.id LIMIT 1 FOR UPDATE
                """,model);
            if(rows.isEmpty())continue;
            var item=rows.getFirst();
            String token=java.util.UUID.randomUUID().toString(),code="NB"+token.replace("-","").substring(0,13).toUpperCase(java.util.Locale.ROOT);
            db.update("INSERT INTO checkouts VALUES(?,?,?)",Accounts.OWNER,token,"INTERNAL");
            db.update("""
                INSERT INTO orders(code,buyer,seller,token,recipient,phone,address,note,subtotal,discount,shipping,status)
                VALUES(?,?,?,?,'Bộ phận kiểm kho','','Kho MobiGo','Đối chiếu phiên bản, phụ kiện và tình trạng máy trước khi mở bán.',0,0,0,'INTERNAL_NEW')
                """,code,Accounts.OWNER,Accounts.OWNER,token);
            db.update("INSERT INTO internal_orders VALUES(?)",code);
            db.update("INSERT INTO live_orders VALUES(?)",code);
            db.update("INSERT INTO order_lines VALUES(?,?,?,0,1)",code,item.get("id"),item.get("label"));
            db.update("UPDATE offers SET stock=stock-1,version=version+1 WHERE id=?",item.get("id"));
            db.update("INSERT INTO order_events(code,status,actor,reason) VALUES(?,'INTERNAL_NEW',?,'Giữ 1 máy để kiểm hàng')",code,Accounts.OWNER);
        }
    }

    void seedSamples(){
        // Only copy public reference prices or the initial catalog values, never a private stock count.
        db.update("""
            INSERT IGNORE INTO sample_inventory(offer,price,original,stock)
            SELECT o.id,COALESCE(r.reference_price,o.price),
                CASE WHEN MOD(o.id,3)=0 THEN COALESCE(r.reference_price,o.price)
                     ELSE COALESCE(r.reference_price,o.price)+
                          ROUND(COALESCE(r.reference_price,o.price)*(5+MOD(o.id,9))/100,-4) END,
                IF(e.preowned,1+MOD(o.id*7,5),2+MOD(o.id*7,24))
            FROM offers o LEFT JOIN offer_references r ON r.offer=o.id
            LEFT JOIN model_editions e ON e.model=o.model
            LEFT JOIN verified_offers v ON v.offer=o.id
            WHERE o.seller=? AND v.offer IS NULL
            """,Accounts.OWNER);
        db.update("INSERT IGNORE INTO sample_order_stock(offer,available) SELECT offer,stock FROM sample_inventory");
    }

    record Snapshot(String observedOn,Map<String,Integer> releaseYears,List<Device> devices) {}
    record Device(String name,String brand,int year,boolean used,String image,String screen,String cpu,
                  String camera,String source,boolean available,List<Variant> variants) {}
    record Variant(int storage,String color,long price) {}

    void importPriceSnapshot() throws IOException {
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES('price-snapshot-2026-12-19')")==0)return;
        Snapshot data;
        try(var stream=new ClassPathResource("phones-2026-12-19.json").getInputStream()){
            data=new ObjectMapper().readValue(stream,Snapshot.class);
        }
        data.releaseYears.forEach((name,year)->db.update("""
            INSERT IGNORE INTO model_editions(model,release_year,preowned)
            SELECT id,?,false FROM models WHERE name=?
            """,year,name));
        for(var phone:data.devices){
            if(db.update("""
                INSERT INTO models(brand,name,image,screen,cpu,camera,system_name)
                SELECT ?,?,?,?,?,?,? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM models WHERE name=?)
                """,phone.brand,phone.name,phone.image,phone.screen,phone.cpu,phone.camera,
                phone.brand.equals("Apple")?"iOS":"Android",phone.name)==0)continue;
            int model=db.queryForObject("SELECT id FROM models WHERE name=?",Integer.class,phone.name);
            db.update("INSERT INTO model_editions VALUES(?,?,?)",model,phone.year,phone.used);
            for(var variant:phone.variants){
                // Quantities are fixtures for this demo, independent of the retailer's inventory.
                db.update("""
                    INSERT INTO offers(model,seller,color,storage,price,original,stock)
                    VALUES(?,?,?,?,?,?,?)
                    """,model,Accounts.OWNER,variant.color,variant.storage,variant.price,variant.price,live||!phone.available?0:phone.used?2:5);
                db.update("""
                    INSERT INTO offer_references(offer,source_url,reference_price,observed_on,source_available)
                    VALUES(LAST_INSERT_ID(),?,?,?,?)
                    """,phone.source,variant.price,data.observedOn,phone.available);
            }
        }
    }

    private void createStore() {
        if(password.length()<12) throw new IllegalStateException("Set MOBIGO_SEED_PASSWORD (12+ characters) before first run.");
        account(1,"admin","Chủ cửa hàng","ADMIN");
        if(!live)createLocalFixtures();
        createCatalog();
    }

    private void createLocalFixtures(){
        account(4,"buyer","Ngọc Anh","BUYER");
        // New demo databases only. Never republish a point that an operator closed or renamed.
        db.update("""
            INSERT INTO pickup_locations(name,address,hours,active) VALUES
            ('MobiGo Bến Thành','Quầy A01, khu trải nghiệm MobiGo, Bến Thành, TP. Hồ Chí Minh (mô phỏng)','08:00–21:00 hằng ngày',true),
            ('MobiGo Hoàn Kiếm','Quầy B02, khu trải nghiệm MobiGo, Hoàn Kiếm, Hà Nội (mô phỏng)','08:30–21:00 hằng ngày',true),
            ('MobiGo Hải Châu','Quầy C03, khu trải nghiệm MobiGo, Hải Châu, Đà Nẵng (mô phỏng)','08:00–20:30 hằng ngày',true)
            """);
    }

    private void createCatalog(){
        phone(1,"Apple","iPhone 17 Pro Max","6.9″ OLED · 120 Hz","Apple A19 Pro","48 + 48 + 48 MP",256,34990,37990,6000,"Cam vũ trụ","Bạc","Xanh đậm");
        phone(2,"Samsung","Samsung Galaxy S25 Ultra","6.9″ AMOLED · 120 Hz","Snapdragon 8 Elite","200 + 50 + 50 + 10 MP",256,25990,33990,3500,"Xám titan","Đen titan","Xanh titan");
        phone(3,"Apple","iPhone 17","6.3″ OLED · 120 Hz","Apple A19","48 + 48 MP",256,21990,24990,5500,"Tím oải hương","Trắng","Đen");
        phone(4,"Xiaomi","Xiaomi 15 Ultra","6.73″ AMOLED · 120 Hz","Snapdragon 8 Elite","50 + 50 + 50 + 200 MP",512,27990,32990,0,"Đen","Trắng","Bạc");
        phone(5,"OPPO","OPPO Reno14 5G","6.59″ AMOLED · 120 Hz","Dimensity 8350","50 + 50 + 8 MP",256,13990,15990,1500,"Xanh","Trắng","Đen");
        phone(6,"Apple","iPhone 16","6.1″ OLED · 60 Hz","Apple A18","48 + 12 MP",128,17990,22990,3000,"Xanh lưu ly","Trắng","Hồng");
        phone(7,"Samsung","Samsung Galaxy A56 5G","6.7″ AMOLED · 120 Hz","Exynos 1580","50 + 12 + 5 MP",128,8490,9990,1000,"Xám đậm","Hồng","Xám nhạt");
        phone(8,"vivo","vivo V50 5G","6.77″ AMOLED · 120 Hz","Snapdragon 7 Gen 3","50 + 50 MP",256,10990,12990,1500,"Xanh lá","Đen","Đỏ");
        phone(9,"realme","realme 14 Pro+ 5G","6.83″ OLED · 120 Hz","Snapdragon 7s Gen 3","50 + 50 + 8 MP",256,11490,13990,1800,"Vàng","Trắng","Xám");
        phone(10,"HONOR","HONOR 400 5G","6.55″ AMOLED · 120 Hz","Snapdragon 7 Gen 3","200 + 12 MP",256,9990,12990,1500,"Bạc","Đen","Vàng");
        phone(11,"Apple","iPhone 15","6.1″ OLED · 60 Hz","Apple A16 Bionic","48 + 12 MP",128,15490,19990,3000,"Hồng","Xanh","Đen");
        phone(12,"Samsung","Samsung Galaxy S25","6.2″ AMOLED · 120 Hz","Snapdragon 8 Elite","50 + 12 + 10 MP",256,16490,22990,3000,"Xanh mint","Xanh navy","Bạc");
    }
    // Reuse one existing demo SKU per variant. Keep IDs referenced by old orders,
    // never add the two sets of sample stock, and never overwrite an owner SKU.
    void migrateDemoInventory() {
        db.update("""
            UPDATE offers target
            JOIN (
                SELECT o.id,ROW_NUMBER() OVER (
                    PARTITION BY o.model,o.storage,o.color
                    ORDER BY o.active DESC,(o.stock>0) DESC,o.price,o.id
                ) AS preference
                FROM offers o JOIN accounts a ON a.id=o.seller
                WHERE a.role='SELLER' AND ((a.id=2 AND a.email='shop@mobigo.vn')
                    OR (a.id=3 AND a.email='store@mobigo.vn'))
            ) demo ON demo.id=target.id AND demo.preference=1
            JOIN accounts owner ON owner.id=? AND owner.role='ADMIN'
            LEFT JOIN offers existing ON existing.seller=owner.id AND existing.model=target.model
                AND existing.storage=target.storage AND existing.color=target.color
            SET target.seller=owner.id,target.version=target.version+1
            WHERE existing.id IS NULL
            """,Accounts.OWNER);
    }
    private void account(int id,String email,String name,String role) {
        db.update("INSERT INTO accounts(id,email,name,role,password_hash) VALUES(?,?,?,?,?)",
            id,email+"@mobigo.vn",name,role,Accounts.hash(password));
    }
    private void phone(int id,String brand,String name,String screen,String cpu,String camera,
            int base,int price,int original,int extra,String... colors) {
        db.update("INSERT INTO models VALUES(?,?,?,?,?,?,?,?,1)",
            id,brand,name,""+(id-1),screen,cpu,camera,brand.equals("Apple")?"iOS":"Android");
        variants(id,base,price,original,extra,colors);
    }

    void expandDemoCatalog() {
        // Record the import in the same transaction as the catalog rows, including on an existing store.
        if(db.update("INSERT IGNORE INTO catalog_imports(name) VALUES('storefront-2026')")==0) return;
        importPhone(0,"Apple","iPhone 16 Pro","6.3″ OLED · 120 Hz","Apple A18 Pro","48 + 48 + 12 MP",128,24990,28990,3000,"Titan tự nhiên","Titan đen","Titan trắng");
        importPhone(1,"Apple","iPhone 16e","6.1″ OLED · 60 Hz","Apple A18","48 MP",128,13490,16990,3000,"Đen","Trắng");
        importPhone(2,"Samsung","Samsung Galaxy S25+","6.7″ AMOLED · 120 Hz","Snapdragon 8 Elite","50 + 12 + 10 MP",256,20990,25990,3500,"Xanh navy","Bạc","Xanh mint");
        importPhone(3,"Samsung","Samsung Galaxy A36 5G","6.7″ AMOLED · 120 Hz","Snapdragon 6 Gen 3","50 + 8 + 5 MP",128,6790,8290,1000,"Tím","Đen","Trắng");
        importPhone(4,"Xiaomi","Xiaomi 15","6.36″ AMOLED · 120 Hz","Snapdragon 8 Elite","50 + 50 + 50 MP",256,18990,22990,2000,"Đen","Trắng","Xanh lá");
        importPhone(5,"Xiaomi","Redmi Note 14 Pro 5G","6.67″ AMOLED · 120 Hz","Dimensity 7300-Ultra","200 + 8 + 2 MP",256,7490,8990,1300,"Xanh lá","Đen","Tím");
        importPhone(6,"POCO","POCO X7 Pro","6.67″ AMOLED · 120 Hz","Dimensity 8400-Ultra","50 + 8 MP",256,7990,9790,1200,"Xanh lá","Đen","Vàng");
        importPhone(7,"OPPO","OPPO Reno13 F 5G","6.67″ AMOLED · 120 Hz","Snapdragon 6 Gen 1","50 + 8 + 2 MP",256,7990,9990,0,"Xám","Tím","Xanh");
        importPhone(8,"Google","Google Pixel 9","6.3″ OLED · 120 Hz","Google Tensor G4","50 + 48 MP",128,16490,19990,2200,"Sứ","Đen","Xanh lá");
        importPhone(9,"OnePlus","OnePlus 13","6.82″ AMOLED · 120 Hz","Snapdragon 8 Elite","50 + 50 + 50 MP",256,19990,23990,2500,"Xanh dương","Đen","Trắng");
        importPhone(10,"vivo","vivo Y29 4G","6.68″ LCD · 120 Hz","Snapdragon 685","50 + 2 MP",128,4590,5490,500,"Nâu","Trắng");
        importPhone(11,"Nothing","Nothing Phone (3a)","6.77″ AMOLED · 120 Hz","Snapdragon 7s Gen 3","50 + 50 + 8 MP",128,8990,10490,1100,"Trắng","Đen","Xanh dương");
    }

    private void importPhone(int artwork,String brand,String name,String screen,String cpu,String camera,
            int base,int price,int original,int extra,String... colors) {
        if(db.update("""
            INSERT INTO models(brand,name,image,screen,cpu,camera,system_name)
            SELECT ?,?,?,?,?,?,? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM models WHERE name=?)
            """,brand,name,"grid:"+artwork,screen,cpu,camera,brand.equals("Apple")?"iOS":"Android",name)==0) return;
        int id=db.queryForObject("SELECT id FROM models WHERE name=?",Integer.class,name);
        variants(id,base,price,original,extra,colors);
    }

    private void variants(int id,int base,int price,int original,int extra,String... colors) {
        for(int level=0;level<=(extra==0?0:1);level++) {
            for(int i=0;i<colors.length;i++){
                long markup=level*extra+i*100L;
                db.update("INSERT INTO offers(model,seller,color,storage,price,original,stock) VALUES(?,?,?,?,?,?,?)",
                    id,Accounts.OWNER,colors[i],base<<level,(price+markup)*1000,(original+markup)*1000,
                    live || i==2 && level==1 ? 0 : 5+(id+(id%2==1?2:3)+i)%12);
            }
        }
    }
}
