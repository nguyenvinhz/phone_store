package vn.mobigo;

import jakarta.servlet.http.*;
import java.security.*;
import java.util.*;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api")
class Accounts {
    private final JdbcTemplate db;
    Accounts(JdbcTemplate db) { this.db=db; }
    record User(long id, String name, String email, String role, String shop) {
        boolean admin() {return role.equals("ADMIN");}
        boolean seller() {return role.equals("SELLER");}
    }
    record Credentials(String name,String email,String password) {}
    record Application(String shop) {}
    record Decision(boolean approve) {}
    record Delivery(String recipient,String phone,String address) {}
    record Password(String currentPassword,String newPassword) {}

    private static byte[] derive(String password, byte[] salt) {
        try {
            var spec=new PBEKeySpec(password.toCharArray(),salt,600000,256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException e) {throw new IllegalStateException(e);}
    }
    static String hash(String password) {
        byte[] salt=new byte[16];
        new SecureRandom().nextBytes(salt);
        return HexFormat.of().formatHex(salt)+":"+HexFormat.of().formatHex(derive(password,salt));
    }
    private boolean matches(String password,String encoded) {
        var parts=encoded.split(":");
        return MessageDigest.isEqual(HexFormat.of().parseHex(parts[1]),derive(password,HexFormat.of().parseHex(parts[0])));
    }
    User current(HttpSession s) {
        Long id=(Long)s.getAttribute("user");
        if(id==null) throw new Problem(401,"Vui lòng đăng nhập để tiếp tục.");
        return db.queryForObject("SELECT id,name,email,role,shop,password_hash FROM accounts WHERE id=?",
            (r,i)->{
                if(!r.getString(6).substring(0,32).equals(s.getAttribute("loginVersion")))
                    throw new Problem(401,"Phiên đăng nhập đã hết hạn.");
                return new User(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5));
            },id);
    }
    @GetMapping("/me")
    Object me(HttpSession s) {
        if(s.getAttribute("user")==null) return Map.of();
        try{return current(s);}
        catch(Problem ex){s.invalidate();return Map.of();}
    }
    static Delivery validateDelivery(String recipient,String phone,String address) {
        check(phone!=null && phone.matches("0[35789][0-9]{8}"),"Số điện thoại Việt Nam chưa hợp lệ.");
        return new Delivery(clean(recipient,2,80,"Họ tên"),phone,clean(address,12,250,"Địa chỉ"));
    }
    @GetMapping("/address")
    Object address(HttpSession s) {
        var rows=db.queryForList("SELECT recipient,phone,address FROM profiles WHERE account_id=?",current(s).id());
        return rows.isEmpty()?Map.of():rows.getFirst();
    }
    @PostMapping("/address")
    void updateAddress(@RequestBody Delivery d,HttpSession s) {
        long id=current(s).id();
        var v=validateDelivery(d.recipient,d.phone,d.address);
        db.update("""
            INSERT INTO profiles(account_id,recipient,phone,address) VALUES(?,?,?,?)
            ON DUPLICATE KEY UPDATE recipient=?,phone=?,address=?
            """,id,v.recipient,v.phone,v.address,v.recipient,v.phone,v.address);
    }
    @PostMapping("/address/remove")
    void removeAddress(HttpSession s) {
        db.update("DELETE FROM profiles WHERE account_id=?",current(s).id());
    }
    @PostMapping("/password")
    @Transactional
    void password(@RequestBody Password p,HttpServletRequest req) {
        var s=req.getSession();
        long id=current(s).id();
        String stored=db.queryForObject("SELECT password_hash FROM accounts WHERE id=? FOR UPDATE",String.class,id);
        check(p.currentPassword!=null && p.currentPassword.length()<=128 && matches(p.currentPassword,stored),
                "Mật khẩu hiện tại chưa đúng.");
        check(p.newPassword!=null && p.newPassword.length()>=8 && p.newPassword.length()<=128 &&
            !p.newPassword.isBlank() && !p.newPassword.equals(p.currentPassword),"Hãy dùng mật khẩu mới khác mật khẩu cũ và có 8–128 ký tự.");
        String encoded=hash(p.newPassword);
        db.update("UPDATE accounts SET password_hash=? WHERE id=?",encoded,id);
        req.changeSessionId();
        s.setAttribute("loginVersion",encoded.substring(0,32));
    }
    private User signIn(HttpServletRequest request,long id,String encoded) {
        var s=request.getSession();
        request.changeSessionId();
        s.setAttribute("user",id);
        s.setAttribute("loginVersion",encoded.substring(0,32));
        return current(s);
    }
    private String email(Credentials c) {
        String email=clean(c.email,5,120,"Email").toLowerCase(Locale.ROOT);
        check(email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"),"Email không hợp lệ.");
        check(c.password!=null && c.password.length()>=8 && c.password.length()<=128 && !c.password.isBlank(),
            "Mật khẩu phải có từ 8 đến 128 ký tự.");
        return email;
    }
    @PostMapping("/register")
    User register(@RequestBody Credentials c,HttpServletRequest req) {
        String name=clean(c.name,2,80,"Họ tên"),email=email(c);
        String encoded=hash(c.password);
        db.update("INSERT INTO accounts(name,email,password_hash) VALUES(?,?,?)",name,email,encoded);
        return signIn(req,db.queryForObject("SELECT id FROM accounts WHERE email=?",Long.class,email),encoded);
    }
    @PostMapping("/login")
    User login(@RequestBody Credentials c,HttpServletRequest req) {
        var rows=db.queryForList("SELECT id,password_hash FROM accounts WHERE email=?",email(c));
        if(rows.isEmpty() || !matches(c.password,(String)rows.getFirst().get("password_hash")))
            throw new Problem(401,"Email hoặc mật khẩu chưa đúng.");
        return signIn(req,(Long)rows.getFirst().get("id"),(String)rows.getFirst().get("password_hash"));
    }
    @PostMapping("/logout")
    void logout(HttpSession s) {s.invalidate();}
    @PostMapping("/shops")
    User apply(@RequestBody Application a,HttpSession s) {
        var u=current(s);
        allow(db.update("UPDATE accounts SET shop=?,role='PENDING' WHERE id=? AND role='BUYER'",
                clean(a.shop,3,80,"Tên gian hàng"),u.id)==1);
        return current(s);
    }
    @GetMapping("/shops")
    Object pending(HttpSession s) {
        allow(current(s).admin());
        return db.queryForList("SELECT id,name,email,shop,role FROM accounts WHERE role IN ('PENDING','SELLER') ORDER BY id DESC");
    }
    @PostMapping("/shops/{id}")
    void decide(@PathVariable long id,@RequestBody Decision d,HttpSession s) {
        allow(current(s).admin());
        check(db.update("UPDATE accounts SET role=?,shop=IF(?,shop,NULL) WHERE id=? AND role='PENDING'",
            d.approve?"SELLER":"BUYER",d.approve,id)==1,"Yêu cầu đã được xử lý.");
    }
}
