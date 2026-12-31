package vn.mobigo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import static vn.mobigo.Problem.*;

@Service
class EmailCodes {
    private static final org.slf4j.Logger log=LoggerFactory.getLogger(EmailCodes.class);
    enum Purpose {
        REGISTER("xác thực tài khoản"), CHANGE("đổi mật khẩu"), RESET("đặt lại mật khẩu");
        final String action;
        Purpose(String action) { this.action=action; }
    }
    private record Challenge(String proof,boolean expired,int attempts) {}
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final SecureRandom random=new SecureRandom();
    private final JavaMailSenderImpl smtp;
    private final Path capture;
    private final String sender;
    private final String ownerAddress;
    private final byte[] secret;

    EmailCodes(JdbcTemplate db,TransactionTemplate tx,
               @Value("${mobigo.mail.username:}") String username,
               @Value("${mobigo.mail.password:}") String password,
               @Value("${mobigo.mail.code-key:}") String key,
               @Value("${mobigo.mail.owner-address:}") String ownerAddress,
               @Value("${mobigo.mail.capture:}") String captureDirectory) {
        this.db=db;
        this.tx=tx;
        this.sender=username;
        this.ownerAddress=ownerAddress;
        this.capture=System.getenv("MOBIGO_REVISION")==null&&!captureDirectory.isBlank()?Path.of(captureDirectory):null;
        this.secret=key.length()>=32?key.getBytes(StandardCharsets.UTF_8):null;
        this.smtp=username.isBlank()||password.isBlank()?null:new JavaMailSenderImpl();
        if(smtp!=null) {
            smtp.setHost("smtp.gmail.com");
            smtp.setPort(587);
            smtp.setUsername(username);
            smtp.setPassword(password.replace(" ",""));
            smtp.setDefaultEncoding("UTF-8");
            var options=smtp.getJavaMailProperties();
            options.setProperty("mail.smtp.auth","true");
            options.setProperty("mail.smtp.starttls.enable","true");
            options.setProperty("mail.smtp.starttls.required","true");
            options.setProperty("mail.smtp.ssl.checkserveridentity","true");
            options.setProperty("mail.smtp.connectiontimeout","4500");
            options.setProperty("mail.smtp.timeout","6000");
            options.setProperty("mail.smtp.writetimeout","6000");
        }
    }

    boolean enabled() {
        return secret!=null&&(smtp!=null||capture!=null);
    }

    String destination(long account,String email) {
        if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM managed_staff WHERE account_id=?)",Boolean.class,account)))
            return ownerAddress.isBlank()?null:ownerAddress;
        return account==Accounts.OWNER&&!ownerAddress.isBlank()?ownerAddress:email;
    }

    void send(Purpose purpose,String email,String destination,String peer,boolean anonymous) {
        available();
        if(!anonymous&&destination==null)throw new Problem(503,"Chưa cấu hình email nhận mã của chủ cửa hàng.");
        String code=String.format(Locale.ROOT,"%08d",random.nextInt(100_000_000));
        String proof=proof(purpose.name()+"\n"+email+"\n"+code);
        boolean reserved=Boolean.TRUE.equals(tx.execute(ignored->reserve(purpose,email,peer,proof,anonymous)));
        if(!reserved||destination==null)return;
        Runnable deliver=()->{
            try {
                if(capture==null) {
                    var message=new SimpleMailMessage();
                    message.setFrom(sender);
                    message.setTo(destination);
                    message.setSubject("MobiGo · Mã "+purpose.action);
                    String target=destination.equalsIgnoreCase(email)?"":"Tài khoản MobiGo "+email+"\n";
                    message.setText(target+"Mã "+purpose.action+" của bạn là "+code+".\nMã có hiệu lực trong 10 phút. "+
                        "Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email. Không chia sẻ mã cho người khác.");
                    smtp.send(message);
                    log.info("Gmail accepted verification message ({})",purpose);
                } else {
                    Files.createDirectories(capture);
                    Files.writeString(capture.resolve(purpose.name()+"-"+HexFormat.of().formatHex(email.getBytes(StandardCharsets.UTF_8))+".txt"),code);
                }
            }catch(RuntimeException | IOException failure){
                log.warn("Verification email delivery failed ({})",failure.getClass().getSimpleName());
                db.update("UPDATE email_challenges SET expires=NOW() WHERE email=? AND purpose=? AND proof=?",email,purpose.name(),proof);
                if(!anonymous)throw new Problem(503,"Chưa gửi được mã qua email. Vui lòng thử lại sau.");
            }
        };
        // A local test can start reading as soon as the capture file is created.
        // Finish writing it before returning. Production email delivery stays asynchronous.
        if(anonymous&&capture==null)Thread.startVirtualThread(deliver);
        else deliver.run();
    }

    private boolean reserve(Purpose purpose,String email,String peer,String proof,boolean anonymous) {
        long hour=Instant.now().getEpochSecond()/3600;
        if(!rate("peer:"+peer,hour,24)||!rate("email:"+email,hour,8)) {
            if(!anonymous)throw new Problem(429,"Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau.");
            return false;
        }
        db.update("""
            INSERT IGNORE INTO email_challenges(email,purpose,proof,issued,expires)
            VALUES(?,?,?,NOW()-INTERVAL 1 MINUTE,NOW())
            """,email,purpose.name(),proof);
        boolean ready=Boolean.TRUE.equals(db.queryForObject("""
            SELECT issued<=NOW()-INTERVAL 60 SECOND FROM email_challenges WHERE email=? AND purpose=? FOR UPDATE
            """,Boolean.class,email,purpose.name()));
        if(!ready) {
            if(!anonymous)throw new Problem(429,"Vui lòng đợi 60 giây trước khi yêu cầu gửi lại mã.");
            return false;
        }
        db.update("""
            UPDATE email_challenges SET proof=?,issued=NOW(),expires=NOW()+INTERVAL 10 MINUTE,attempts=0
            WHERE email=? AND purpose=?
            """,proof,email,purpose.name());
        return true;
    }

    private boolean rate(String scope,long hour,int limit) {
        String key=proof(scope);
        db.update("INSERT IGNORE INTO mail_limits(scope_key,bucket,requests) VALUES(?,?,0)",key,hour);
        return db.update("UPDATE mail_limits SET requests=requests+1 WHERE scope_key=? AND bucket=? AND requests<?",
            key,hour,limit)==1;
    }

    void consume(Purpose purpose,String email,String input) {
        available();
        check(input!=null&&input.matches("[0-9]{8}"),"Nhập mã xác thực gồm 8 chữ số.");
        var rows=db.query("""
            SELECT proof,expires<=NOW(),attempts FROM email_challenges WHERE email=? AND purpose=? FOR UPDATE
            """,(r,i)->new Challenge(r.getString(1),r.getBoolean(2),r.getInt(3)),email,purpose.name());
        if(rows.isEmpty()||rows.getFirst().expired||rows.getFirst().attempts>=5)
            throw new Problem(400,"Mã đã hết hạn hoặc hết lượt thử. Vui lòng gửi mã mới.");
        String actual=proof(purpose.name()+"\n"+email+"\n"+input);
        if(!MessageDigest.isEqual(rows.getFirst().proof.getBytes(StandardCharsets.US_ASCII),actual.getBytes(StandardCharsets.US_ASCII))) {
            db.update("UPDATE email_challenges SET attempts=attempts+1 WHERE email=? AND purpose=?",email,purpose.name());
            throw new Problem(400,"Mã xác thực chưa đúng.");
        }
        db.update("DELETE FROM email_challenges WHERE email=? AND purpose=?",email,purpose.name());
    }

    void invalidatePasswordCodes(String email) {
        db.update("DELETE FROM email_challenges WHERE email=? AND purpose IN ('CHANGE','RESET')",email);
    }

    @Scheduled(initialDelay=60000,fixedDelay=3600000)
    void cleanExpired() {
        db.update("DELETE FROM email_challenges WHERE expires<NOW()-INTERVAL 1 DAY");
        db.update("DELETE FROM mail_limits WHERE bucket<?",Instant.now().getEpochSecond()/3600-2);
    }

    private String proof(String input) {
        try {
            Mac mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret,"HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        }catch(GeneralSecurityException e){throw new IllegalStateException(e);}
    }

    private void available() {
        if(!enabled())throw new Problem(503,"Xác thực email chưa sẵn sàng. Vui lòng thử lại sau.");
    }
}
