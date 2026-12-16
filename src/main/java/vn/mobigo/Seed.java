package vn.mobigo;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ApplicationArguments;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;

@Component
class Seed implements ApplicationRunner {
    private final JdbcTemplate db;
    private final String password;
    Seed(JdbcTemplate db, @Value("${mobigo.seed-password:}") String password) {
        this.db=db; this.password=password;
    }
    @Override @Transactional
    public void run(ApplicationArguments args) {
        if(db.queryForObject("SELECT COUNT(*) FROM accounts",Integer.class)>0) return;
        if(password.length()<12) throw new IllegalStateException("Set MOBIGO_SEED_PASSWORD (12+ characters) before first run.");
        account(1,"admin","Quản trị","ADMIN",null);
        account(2,"shop","An Phát","SELLER","An Phát Mobile");
        account(3,"store","Minh Khôi","SELLER","Minh Khôi Store");
        account(4,"buyer","Ngọc Anh","BUYER",null);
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
    private void account(int id,String email,String name,String role,String shop) {
        db.update("INSERT INTO accounts(id,email,name,role,shop,password_hash) VALUES(?,?,?,?,?,?)",
            id,email+"@mobigo.vn",name,role,shop,Accounts.hash(password));
    }
    private void phone(int id,String brand,String name,String screen,String cpu,String camera,
            int base,int price,int original,int extra,String... colors) {
        db.update("INSERT INTO models VALUES(?,?,?,?,?,?,?,?,1)",
            id,brand,name,""+(id-1),screen,cpu,camera,brand.equals("Apple")?"iOS":"Android");
        for(int seller=2;seller<=3;seller++) {
            for(int level=0;level<=(extra==0?0:1);level++) {
                for(int i=0;i<colors.length;i++){
                    long markup=level*extra+(i*100L)+(seller==(id%2==1?2:3)?0:250);
                    db.update("INSERT INTO offers(model,seller,color,storage,price,original,stock) VALUES(?,?,?,?,?,?,?)",
                        id,seller,colors[i],base<<level,(price+markup)*1000,(original+markup)*1000,
                        i==2 && level==1 ? 0 : 5+(id+seller+i)%12);
                }
            }
        }
    }
}
