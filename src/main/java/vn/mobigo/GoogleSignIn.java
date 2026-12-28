package vn.mobigo;

import jakarta.servlet.http.*;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/auth")
class GoogleSignIn {
    private final Accounts accounts;
    private final EmailCodes codes;
    private final GoogleIdentity google;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private static final String EXPIRED="Phiên Google đã hết hạn. Vui lòng chọn lại tài khoản.";
    private static final String CONFLICT="Không thể liên kết tài khoản này. Hãy đăng nhập bằng mật khẩu MobiGo.";

    GoogleSignIn(Accounts accounts,EmailCodes codes,GoogleIdentity google,JdbcTemplate db,TransactionTemplate tx){
        this.accounts=accounts;
        this.codes=codes;
        this.google=google;
        this.db=db;
        this.tx=tx;
    }

    record Methods(boolean emailLogin,String clientId,boolean googleLinked,boolean passwordSet) {}
    record Challenge(String nonce,Instant expires) {}
    record Credential(String credential) {}
    record Link(String ticket,String password) {}
    record Password(String password) {}
    record Result(Accounts.User user,String email,String ticket) {}
    private record Pending(String ticket,String subject,String email,String version,Instant expires) {}

    @GetMapping("/methods")
    Methods methods(HttpSession s){
        if(!(accounts.me(s) instanceof Accounts.User user))return new Methods(codes.enabled(),google.clientId(),false,true);
        var links=db.queryForList("SELECT password_set FROM google_identities WHERE account_id=?",Boolean.class,user.id());
        return new Methods(codes.enabled(),google.clientId(),!links.isEmpty(),links.isEmpty()||links.getFirst());
    }

    private static String random(){return UUID.randomUUID().toString();}
    private void enabled(HttpSession session){
        if(google.clientId().isBlank())throw new Problem(503,"Đăng nhập bằng Google chưa được bật.");
        check(session.getAttribute("user")==null,"Bạn đã đăng nhập. Vui lòng tải lại trang.");
    }

    @PostMapping("/google/start")
    Map<String,String> start(HttpSession session){
        enabled(session);
        var challenge=new Challenge(random(),Instant.now().plusSeconds(600));
        session.setAttribute("googleChallenge",challenge);
        return Map.of("nonce",challenge.nonce);
    }

    private static Object take(HttpSession session,String key){
        synchronized(session){
            var value=session.getAttribute(key);
            session.removeAttribute(key);
            return value;
        }
    }

    @PostMapping("/google")
    Result login(@RequestBody Credential input,HttpServletRequest req){
        var session=req.getSession();
        enabled(session);
        var challenge=(Challenge)take(session,"googleChallenge");
        check(challenge!=null&&Instant.now().isBefore(challenge.expires),EXPIRED);
        // Google's certificate lookup must never hold an account lock or a database connection.
        var identity=google.verify(input.credential,challenge.nonce);
        return tx.execute(status->authenticate(identity,req));
    }

    private Result authenticate(GoogleIdentity.Identity identity,HttpServletRequest req){
        String email=identity.email();
        var users=accounts.buyers(email,true);
        var linked=db.queryForList("SELECT account_id FROM google_identities WHERE subject=?",Long.class,identity.subject());
        if(!linked.isEmpty()){
            check(!users.isEmpty()&&users.getFirst().id()==linked.getFirst(),CONFLICT);
            var user=users.getFirst();
            return signed(req,user.id(),user.hash());
        }
        if(!users.isEmpty()){
            var user=users.getFirst();
            check(db.queryForObject("SELECT COUNT(*) FROM google_identities WHERE account_id=?",Integer.class,user.id())==0,CONFLICT);
            // A matching mailbox alone is never permission to attach a new identity.
            var pending=new Pending(random(),identity.subject(),email,user.hash().substring(0,32),Instant.now().plusSeconds(300));
            req.getSession().setAttribute("googleLink",pending);
            return new Result(null,email,pending.ticket);
        }
        check(db.queryForObject("SELECT COUNT(*) FROM accounts WHERE email=?",Integer.class,email)==0,CONFLICT);
        check(identity.hosted(),"Hãy đăng ký MobiGo bằng email này trước, sau đó liên kết Google bằng mật khẩu.");
        // Keep the existing random per-password session version until the buyer sets a local password.
        String hash=Accounts.hash(random());
        db.update("INSERT INTO accounts(email,name,password_hash) VALUES(?,?,?)",email,identity.name(),hash);
        long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
        attach(id,identity.subject(),false);
        return signed(req,id,hash);
    }

    private Result signed(HttpServletRequest req,long id,String hash){
        return new Result(accounts.signIn(req,id,hash,true),null,null);
    }
    private void attach(long id,String subject,boolean passwordSet){
        db.update("INSERT INTO google_identities(account_id,subject,password_set) VALUES(?,?,?)",id,subject,passwordSet);
    }

    @PostMapping("/google/link")
    @Transactional
    Accounts.User link(@RequestBody Link input,HttpServletRequest req){
        var session=req.getSession();
        enabled(session);
        var pending=(Pending)take(session,"googleLink");
        check(pending!=null&&pending.ticket.equals(input.ticket)&&Instant.now().isBefore(pending.expires),EXPIRED);
        var users=accounts.buyers(pending.email,true);
        check(!users.isEmpty()&&users.getFirst().hash().startsWith(pending.version),CONFLICT);
        var user=users.getFirst();
        check(accounts.matches(input.password,user.hash()),"Mật khẩu chưa đúng. Chọn lại Google để thử lại.");
        attach(user.id(),pending.subject,true);
        return accounts.signIn(req,user.id(),user.hash(),true);
    }

    @PostMapping("/google/unlink")
    @Transactional
    void unlink(@RequestBody Password input,HttpServletRequest req){
        var session=req.getSession();
        var user=accounts.current(session);
        String hash=db.queryForObject("SELECT password_hash FROM accounts WHERE id=? FOR UPDATE",String.class,user.id());
        check(accounts.hasPassword(user.id())&&accounts.matches(input.password,hash),"Mật khẩu hiện tại chưa đúng.");
        check(db.update("DELETE FROM google_identities WHERE account_id=?",user.id())==1,"Tài khoản chưa liên kết Google.");
        // Rotate the login version to close other sessions, preserving the local password.
        String updated=Accounts.hash(input.password);
        db.update("UPDATE accounts SET password_hash=? WHERE id=?",updated,user.id());
        codes.invalidatePasswordCodes(user.email());
        req.changeSessionId();
        session.setAttribute("loginVersion",updated.substring(0,32));
    }
}
