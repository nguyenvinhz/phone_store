package vn.mobigo;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import static vn.mobigo.Problem.*;

@Component
class GoogleIdentity {
    private final String clientId;
    private final GoogleIdTokenVerifier verifier;
    private static final String INVALID="Không xác minh được tài khoản Google. Vui lòng thử lại.";

    GoogleIdentity(@Value("${mobigo.google.client-id:}") String clientId){
        this.clientId=configured(clientId)?clientId:"";
        verifier=this.clientId.isEmpty()?null:new GoogleIdTokenVerifier.Builder(new NetHttpTransport(),GsonFactory.getDefaultInstance())
            .setAudience(List.of(this.clientId)).setAcceptableTimeSkewSeconds(30).build();
    }
    static boolean configured(String id){
        return id!=null&&id.matches("[0-9]+-[a-zA-Z0-9_-]+\\.apps\\.googleusercontent\\.com");
    }
    String clientId(){return clientId;}
    record Identity(String subject,String email,String name,boolean hosted) {}

    Identity verify(String credential,String nonce){
        check(verifier!=null&&credential!=null&&credential.length()<=8192,INVALID);
        GoogleIdToken token;
        try{
            token=GoogleIdToken.parse(verifier.getJsonFactory(),credential);
        }catch(IOException|RuntimeException ex){throw new Problem(400,INVALID);}
        check("RS256".equals(token.getHeader().getAlgorithm())&&nonce.equals(token.getPayload().get("nonce")),INVALID);
        try{
            check(verifier.verify(token),INVALID);
            return verifiedClaims(token.getPayload(),nonce);
        }catch(IOException|GeneralSecurityException e){
            throw new Problem(503,"Chưa kết nối được với Google. Hãy thử lại hoặc đăng nhập bằng mật khẩu.");
        }catch(IllegalArgumentException|NullPointerException|ClassCastException ex){
            throw new Problem(400,INVALID);
        }
    }

    static Identity verifiedClaims(GoogleIdToken.Payload claims,String nonce){
        check(nonce.equals(claims.get("nonce"))&&Boolean.TRUE.equals(claims.getEmailVerified()),INVALID);
        String subject=claims.getSubject();
        check(subject!=null&&subject.matches("[!-~]{1,255}"),INVALID);
        String email=Accounts.email(claims.getEmail());
        boolean hosted=email.endsWith("@gmail.com")||claims.getHostedDomain()!=null&&!claims.getHostedDomain().isBlank();
        String name=claims.get("name") instanceof String n?n.strip():"";
        if(name.length()<2||name.length()>80||name.chars().anyMatch(Character::isISOControl))name="Khách hàng";
        return new Identity(subject,email,name,hosted);
    }
}
