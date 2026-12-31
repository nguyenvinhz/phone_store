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
    private final EmailCodes codes;
    @org.springframework.beans.factory.annotation.Value("${mobigo.live:false}") private boolean live;
    Accounts(JdbcTemplate db,EmailCodes codes) { this.db=db; this.codes=codes; }
    static final long OWNER=1;
    record User(long id, String name, String email, String role) {
        boolean admin() {return id==OWNER && role.equals("ADMIN");}
        boolean inventory() {return admin()||role.equals("INVENTORY");}
        boolean sales() {return admin()||role.equals("SALES");}
        boolean support() {return admin()||role.equals("SUPPORT");}
    }
    record Credentials(String name,String email,String password) {}
    record Registration(String name,String email,String password,String code) {}
    record EmailCode(EmailCodes.Purpose purpose,String email) {}
    record Reset(String email,String code,String newPassword) {}
    record Delivery(String recipient,String phone,String address) {}
    record Password(String currentPassword,String newPassword,String code) {}
    private record Login(long id,String email,String hash) {}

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
    boolean matches(String password,String encoded) {
        if(password==null||password.length()>128)return false;
        var parts=encoded.split(":");
        return MessageDigest.isEqual(HexFormat.of().parseHex(parts[1]),derive(password,HexFormat.of().parseHex(parts[0])));
    }
    User current(HttpSession s) {
        Long id=(Long)s.getAttribute("user");
        if(id==null) throw new Problem(401,"Vui lòng đăng nhập để tiếp tục.");
        var users=db.query("""
            SELECT a.id,a.name,a.email,a.role,a.password_hash,s.job FROM accounts a
            LEFT JOIN staff_assignments s ON s.account_id=a.id
            LEFT JOIN managed_staff m ON m.account_id=a.id
            WHERE a.id=? AND (m.account_id IS NULL OR m.job=s.job)
            """,
            (r,i)->{
                if(live && id==4 && "buyer@mobigo.vn".equalsIgnoreCase(r.getString(3)))
                    throw new Problem(401,"Tài khoản không hoạt động.");
                if((id==2 || id==3) && "SELLER".equals(r.getString(4)))
                    throw new Problem(401,"Tài khoản bán hàng mẫu đã ngừng hoạt động.");
                if(!r.getString(5).substring(0,32).equals(s.getAttribute("loginVersion")))
                    throw new Problem(401,"Phiên đăng nhập đã hết hạn.");
                String role=id==OWNER && "ADMIN".equals(r.getString(4))?"ADMIN":"BUYER";
                if("BUYER".equals(r.getString(4)) && r.getString(6)!=null)role=r.getString(6);
                if(Boolean.TRUE.equals(s.getAttribute("buyerOnly"))&&!"BUYER".equals(role))
                    throw new Problem(401,"Hãy đăng nhập bằng mật khẩu để sử dụng quyền nhân viên.");
                return new User(r.getLong(1),r.getString(2),r.getString(3),role);
            },id);
        if(users.isEmpty())throw new Problem(401,"Phiên đăng nhập đã hết hạn.");
        return users.getFirst();
    }
    record StaffMember(String name,String email,String job,boolean managed,boolean locked) {}
    @GetMapping("/staff")
    List<StaffMember> staff(HttpSession s) {
        allow(current(s).admin());
        return db.query("""
            SELECT a.name,a.email,m.job,TRUE AS managed,s.account_id IS NULL AS locked
            FROM managed_staff m JOIN accounts a ON a.id=m.account_id
            LEFT JOIN staff_assignments s ON s.account_id=m.account_id AND s.job=m.job
            UNION ALL
            SELECT a.name,a.email,s.job,FALSE,FALSE FROM staff_assignments s
            JOIN accounts a ON a.id=s.account_id
            WHERE NOT EXISTS(SELECT 1 FROM managed_staff m WHERE m.account_id=s.account_id)
            ORDER BY managed DESC,name,email
            """,(r,n)->new StaffMember(r.getString(1),r.getString(2),r.getString(3),r.getBoolean(4),r.getBoolean(5)));
    }
    record Assignment(String email,String job) {}
    @PostMapping("/staff")
    @Transactional
    void assign(@RequestBody Assignment input,HttpSession s) {
        allow(current(s).admin());
        var address=email(input.email);
        String job=clean(input.job,4,20,"Vai trò");
        check(Set.of("BUYER","INVENTORY","SALES","SUPPORT").contains(job),"Vai trò không hợp lệ.");
        var ids=db.queryForList("""
            SELECT id FROM accounts WHERE email=? AND BINARY LOWER(email)=BINARY ? AND role='BUYER' AND id<>?
            AND NOT (id=4 AND email='buyer@mobigo.vn') FOR UPDATE
            """,Long.class,address,address,OWNER);
        check(ids.size()==1,"Không tìm thấy tài khoản phù hợp. Nhân viên cần đăng ký bằng email cá nhân trước.");
        long id=ids.getFirst();
        var managed=db.queryForList("SELECT job FROM managed_staff WHERE account_id=?",String.class,id);
        if(job.equals("BUYER")){
            int removed=db.update("DELETE FROM staff_assignments WHERE account_id=?",id);
            if(removed==1&&!managed.isEmpty()){
                // Retire the previous operator's password and sessions, including after reinstatement.
                db.update("UPDATE accounts SET password_hash=? WHERE id=?",hash(UUID.randomUUID().toString()),id);
                codes.invalidatePasswordCodes(address);
            }
            return;
        }
        check(managed.isEmpty()||job.equals(managed.getFirst()),"Tài khoản nội bộ chỉ dùng được cho đúng vị trí đã cấp.");
        db.update("""
            INSERT INTO staff_assignments(account_id,job) VALUES(?,?) ON DUPLICATE KEY UPDATE job=?
            """,id,job,job);
    }
    @GetMapping("/me")
    Object me(HttpSession s) {
        if(s.getAttribute("user")==null) return Map.of();
        try{return current(s);}
        catch(Problem ex){s.invalidate();return Map.of();}
    }
    static Delivery validateDelivery(String recipient,String phone,String address) {
        var contact=validateContact(recipient,phone);
        return new Delivery(contact.recipient,contact.phone,clean(address,12,250,"Địa chỉ"));
    }
    record Contact(String recipient,String phone) {}
    static Contact validateContact(String recipient,String phone) {
        check(phone!=null && phone.matches("0[35789][0-9]{8}"),"Số điện thoại Việt Nam chưa hợp lệ.");
        return new Contact(clean(recipient,2,80,"Họ tên"),phone);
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
    @Transactional(noRollbackFor=Problem.class)
    void password(@RequestBody Password p,HttpServletRequest req) {
        var s=req.getSession();
        var user=current(s);
        long id=user.id();
        String stored=db.queryForObject("SELECT password_hash FROM accounts WHERE id=? FOR UPDATE",String.class,id);
        if(hasPassword(id))check(matches(p.currentPassword,stored),"Mật khẩu hiện tại chưa đúng.");
        validatePassword(p.newPassword);
        check(!p.newPassword.equals(p.currentPassword),"Hãy dùng mật khẩu mới khác mật khẩu cũ.");
        codes.consume(EmailCodes.Purpose.CHANGE,user.email(),p.code);
        String encoded=hash(p.newPassword);
        db.update("UPDATE accounts SET password_hash=? WHERE id=?",encoded,id);
        db.update("UPDATE google_identities SET password_set=true WHERE account_id=?",id);
        codes.invalidatePasswordCodes(user.email());
        req.changeSessionId();
        s.setAttribute("loginVersion",encoded.substring(0,32));
    }
    boolean hasPassword(long id){
        return !Boolean.TRUE.equals(db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM google_identities WHERE account_id=? AND NOT password_set)",Boolean.class,id));
    }
    private User signIn(HttpServletRequest request,long id,String encoded) {
        return signIn(request,id,encoded,false);
    }
    User signIn(HttpServletRequest request,long id,String encoded,boolean buyerOnly) {
        var s=request.getSession();
        request.changeSessionId();
        s.removeAttribute("googleChallenge");
        s.removeAttribute("googleLink");
        s.setAttribute("buyerOnly",buyerOnly);
        s.setAttribute("user",id);
        s.setAttribute("loginVersion",encoded.substring(0,32));
        try{return current(s);}
        catch(Problem e){s.invalidate();throw e;}
    }
    static String email(String raw) {
        String email=clean(raw,5,120,"Email").toLowerCase(Locale.ROOT);
        check(email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"),"Email không hợp lệ.");
        return email;
    }
    private static void validatePassword(String password) {
        check(password!=null&&password.length()>=8&&password.length()<=128&&!password.isBlank(),
            "Mật khẩu phải có từ 8 đến 128 ký tự.");
    }
    private List<Login> loginRecords(String email,boolean lock) {
        return db.query("""
            SELECT id,email,password_hash FROM accounts WHERE email=? AND BINARY LOWER(email)=BINARY ?
            AND NOT (id IN (2,3) AND role='SELLER')
            AND (? OR NOT (id=4 AND email='buyer@mobigo.vn'))
            AND NOT EXISTS(SELECT 1 FROM managed_staff m WHERE m.account_id=accounts.id AND NOT EXISTS(
              SELECT 1 FROM staff_assignments s WHERE s.account_id=m.account_id AND s.job=m.job))
            """+(lock?" FOR UPDATE":""),(r,i)->new Login(r.getLong(1),r.getString(2),r.getString(3)),email,email,!live);
    }
    record Buyer(long id,String hash) {}
    List<Buyer> buyersForUpdate(String email){
        return db.query("""
            SELECT a.id,a.password_hash FROM accounts a
            WHERE a.email=? AND BINARY LOWER(a.email)=BINARY ? AND a.role='BUYER' AND a.id<>?
              AND (? OR NOT (a.id=4 AND a.email='buyer@mobigo.vn'))
              AND NOT EXISTS(SELECT 1 FROM staff_assignments s WHERE s.account_id=a.id)
              AND NOT EXISTS(SELECT 1 FROM managed_staff m WHERE m.account_id=a.id)
            FOR UPDATE
            """,(r,n)->new Buyer(r.getLong(1),r.getString(2)),email,email,OWNER,!live);
    }
    @PostMapping("/auth/email-code")
    void requestCode(@RequestBody EmailCode request,HttpServletRequest http) {
        check(request.purpose!=null,"Vui lòng chọn loại xác thực.");
        String peer=http.getRemoteAddr();
        if(request.purpose==EmailCodes.Purpose.CHANGE) {
            var user=current(http.getSession());
            codes.send(request.purpose,user.email(),codes.destination(user.id(),user.email()),peer,false);
            return;
        }
        String email=email(request.email);
        String destination=null;
        if(request.purpose==EmailCodes.Purpose.RESET) {
            var users=loginRecords(email,false);
            if(!users.isEmpty())destination=codes.destination(users.getFirst().id,users.getFirst().email);
        }else if(db.queryForObject("SELECT COUNT(*) FROM accounts WHERE email=?",Integer.class,email)==0) {
            destination=email;
        }
        codes.send(request.purpose,email,destination,peer,true);
    }
    @PostMapping("/register")
    @Transactional(noRollbackFor=Problem.class)
    User register(@RequestBody Registration c,HttpServletRequest req) {
        String name=clean(c.name,2,80,"Họ tên"),email=email(c.email);
        validatePassword(c.password);
        codes.consume(EmailCodes.Purpose.REGISTER,email,c.code);
        String encoded=hash(c.password);
        db.update("INSERT INTO accounts(name,email,password_hash) VALUES(?,?,?)",name,email,encoded);
        return signIn(req,db.queryForObject("SELECT id FROM accounts WHERE email=?",Long.class,email),encoded);
    }
    @PostMapping("/auth/reset")
    @Transactional(noRollbackFor=Problem.class)
    void reset(@RequestBody Reset input,HttpServletRequest req) {
        String email=email(input.email);
        validatePassword(input.newPassword);
        var users=loginRecords(email,true);
        codes.consume(EmailCodes.Purpose.RESET,email,input.code);
        if(users.isEmpty())throw new Problem(400,"Mã xác thực chưa đúng hoặc đã hết hạn.");
        var account=users.getFirst();
        db.update("UPDATE accounts SET password_hash=? WHERE id=?",hash(input.newPassword),account.id);
        db.update("UPDATE google_identities SET password_set=true WHERE account_id=?",account.id);
        codes.invalidatePasswordCodes(email);
        var session=req.getSession(false);
        if(session!=null&&Objects.equals(session.getAttribute("user"),account.id))session.invalidate();
    }
    @PostMapping("/login")
    User login(@RequestBody Credentials c,HttpServletRequest req) {
        validatePassword(c.password);
        var rows=loginRecords(email(c.email),false);
        if(rows.isEmpty() || !matches(c.password,rows.getFirst().hash))
            throw new Problem(401,"Email hoặc mật khẩu chưa đúng.");
        return signIn(req,rows.getFirst().id,rows.getFirst().hash);
    }
    @PostMapping("/logout")
    void logout(HttpSession s) {s.invalidate();}
}
