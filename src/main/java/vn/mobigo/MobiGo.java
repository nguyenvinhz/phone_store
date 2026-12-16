package vn.mobigo;

import java.io.IOException;
import java.util.Map;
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
    public static void main(String[] args) {
        SpringApplication.run(MobiGo.class, args);
    }
}

// Mutations require a non-simple request. No cross-origin access is enabled.
@Component
class RequestFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        res.setHeader("X-Content-Type-Options","nosniff");
        res.setHeader("Content-Security-Policy","default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
        res.setHeader("Referrer-Policy","no-referrer");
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
