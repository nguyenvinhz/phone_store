package vn.mobigo;

import java.io.IOException;
import java.net.URI;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.stereotype.Component;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.filter.OncePerRequestFilter;

@SpringBootApplication
@EnableScheduling
public class MobiGo {
    public static void main(String[] args) throws Exception {
        boolean deployed=System.getenv("MOBIGO_REVISION")!=null;
        if(deployed) {
            System.setProperty("spring.config.location","classpath:/application.properties");
            System.setProperty("spring.profiles.active","aws");
        }
        try {
            SpringApplication.run(MobiGo.class, args);
        } catch(Throwable cause) {
            if(deployed) unavailable(cause);
            throw cause;
        }
    }
    private static void unavailable(Throwable cause) throws Exception {
        // Report only a coarse error category, never messages, SQL, user data or credentials.
        String category="startup";
        for(Throwable e=cause;e!=null;e=e.getCause()){
            if(e instanceof java.sql.SQLException s) category="database-"+s.getErrorCode();
            if(e instanceof java.net.ConnectException) category="connection";
            if(e instanceof java.nio.file.AccessDeniedException) category="directory";
            if(e instanceof java.io.IOException && category.equals("startup")) category="io";
            if(e instanceof IllegalStateException && String.valueOf(e.getMessage()).contains("payOS")) category="payment-config";
            if(e instanceof IllegalStateException && String.valueOf(e.getMessage()).contains("MOBIGO_SEED")) category="seed-config";
            if(e instanceof OutOfMemoryError) category="capacity";
        }
        var body=category.getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        var server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",8080),8);
        server.createContext("/api/health",exchange->{
            try(exchange){
                exchange.getResponseHeaders().add("Cache-Control","no-store");
                exchange.sendResponseHeaders(503,body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        Thread.sleep(20000);
        server.stop(0);
    }
}

// Mutations require a non-simple request. No cross-origin access is enabled.
@Component
class RequestFilter extends OncePerRequestFilter {
    private final String canonicalHost;
    @Value("${mobigo.google.client-id:}") private String googleClient;
    RequestFilter(@Value("${mobigo.canonical-url:}") String publicUrl) {
        this.canonicalHost=publicUrl.isBlank()?"":URI.create(publicUrl).getHost();
        if(canonicalHost==null)throw new IllegalArgumentException("Invalid canonical website URL");
    }
    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        res.setHeader("X-Content-Type-Options","nosniff");
        boolean google=GoogleIdentity.configured(googleClient);
        String identity=google?" https://accounts.google.com/gsi/style; script-src 'self' https://accounts.google.com/gsi/client; "+
            "frame-src 'self' https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/":"";
        res.setHeader("Content-Security-Policy","default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'"+
            identity+"; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
        res.setHeader("Referrer-Policy",google?"strict-origin-when-cross-origin":"no-referrer");
        String host=req.getServerName();
        boolean healthProbe="127.0.0.1".equals(host)&&"127.0.0.1".equals(req.getRemoteAddr())&&
            "GET".equals(req.getMethod())&&"/api/health".equals(req.getRequestURI());
        if(!canonicalHost.isBlank()&&!canonicalHost.equalsIgnoreCase(host)&&!healthProbe) {
            res.setHeader("Cache-Control","no-store");
            res.setStatus(HttpServletResponse.SC_GONE);
            return;
        }
        if (req.getRequestURI().startsWith("/api/")) res.setHeader("Cache-Control","no-store");
        boolean webhook="POST".equals(req.getMethod()) && "/api/payos/webhook".equals(req.getRequestURI());
        if (!webhook && !"GET".equals(req.getMethod()) && !"HEAD".equals(req.getMethod()) &&
                (!"1".equals(req.getHeader("X-MobiGo")) || "cross-site".equals(req.getHeader("Sec-Fetch-Site")))) {
            res.sendError(403);
            return;
        }
        chain.doFilter(req,res);
    }
}

class Problem extends RuntimeException {
    final int status;
    Problem(int status, String message) { super(message); this.status=status; }
    static void check(boolean ok, String message) { if (!ok) throw new Problem(400,message); }
    static void allow(boolean ok) { if (!ok) throw new Problem(403,"Bạn không có quyền thực hiện thao tác này."); }
    static String clean(String raw,int min,int max,String field) {
        String value=raw==null ? "" : raw.strip();
        check(value.length()>=min && value.length()<=max && value.chars().noneMatch(Character::isISOControl),
                field+" phải có từ "+min+" đến "+max+" ký tự hợp lệ.");
        return value;
    }
}

@RestControllerAdvice
class Errors {
    @ExceptionHandler(Problem.class)
    ResponseEntity<?> problem(Problem p) {
        return ResponseEntity.status(p.status).body(Map.of("message",p.getMessage()));
    }
    @ExceptionHandler({HttpMessageNotReadableException.class, ServletRequestBindingException.class})
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    Map<String,String> invalid() { return Map.of("message","Dữ liệu gửi lên không hợp lệ."); }
    @ExceptionHandler(EmptyResultDataAccessException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    Map<String,String> missing() { return Map.of("message","Không tìm thấy dữ liệu."); }
    @ExceptionHandler({DuplicateKeyException.class, ConcurrencyFailureException.class})
    @ResponseStatus(HttpStatus.CONFLICT)
    Map<String,String> conflict() { return Map.of("message","Dữ liệu đã tồn tại hoặc vừa thay đổi. Vui lòng kiểm tra lại."); }
}
