package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/trade-ins")
class TradeIns {
    private static final Set<Integer> STORAGES=Set.of(0,32,64,128,256,512,1024,2048);
    private static final Set<String> CONDITIONS=Set.of("GOOD","WORN","DAMAGED");
    private static final String LIST="""
        SELECT t.id,t.device,t.storage,t.device_condition AS deviceCondition,m.name AS target,
               t.note,t.status,t.amount,t.decision_note AS decisionNote,t.closing_note AS closingNote,t.created,t.updated
        FROM trade_ins t LEFT JOIN models m ON m.id=t.target_model
        """;
    private final JdbcTemplate db;
    private final Accounts accounts;

    TradeIns(JdbcTemplate db, Accounts accounts) { this.db=db; this.accounts=accounts; }

    record Request(UUID token,String device,int storage,String condition,Integer targetModel,String note) {}
    record Decision(String status,Long amount,String note) {}
    record Choice(String status) {}
    private record Saved(long id,String device,int storage,String condition,Integer target,String note) {}

    @GetMapping
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage) {
            allow(user.admin());
            return db.queryForList(LIST+" ORDER BY (t.status IN ('SUBMITTED','INSPECTION_REQUESTED')) DESC,t.id DESC LIMIT 100");
        }
        return db.queryForList(LIST+" WHERE t.buyer=? ORDER BY t.id DESC LIMIT 100",user.id());
    }

    @PostMapping
    @Transactional
    Map<String,Long> submit(@RequestBody Request request,HttpSession session) {
        var buyer=accounts.current(session);
        allow(!buyer.admin());
        check(request.token!=null,"Thiếu mã yêu cầu. Hãy tải lại trang.");
        String device=clean(request.device,2,100,"Tên máy cũ");
        String note=clean(singleLine(request.note),0,500,"Ghi chú");
        check(STORAGES.contains(request.storage),"Dung lượng chưa hợp lệ.");
        check(request.condition!=null&&CONDITIONS.contains(request.condition),"Vui lòng chọn tình trạng máy.");
        // Serialize submissions per buyer so a lost response can be retried with the same token.
        db.queryForObject("SELECT id FROM accounts WHERE id=? FOR UPDATE",Long.class,buyer.id());
        var saved=db.query("""
            SELECT id,device,storage,device_condition,target_model,note FROM trade_ins WHERE buyer=? AND token=? FOR UPDATE
            """,(r,i)->new Saved(r.getLong(1),r.getString(2),r.getInt(3),r.getString(4),r.getObject(5,Integer.class),r.getString(6)),
            buyer.id(),request.token.toString());
        if(!saved.isEmpty()) {
            var previous=saved.getFirst();
            if(!previous.equals(new Saved(previous.id,device,request.storage,request.condition,request.targetModel,note)))
                throw new Problem(409,"Phiên gửi đã được dùng. Hãy xem yêu cầu đã gửi trước khi tạo yêu cầu mới.");
            return Map.of("id",previous.id);
        }
        if(request.targetModel!=null)
            check(db.queryForObject("SELECT COUNT(*) FROM models WHERE id=? AND active",Integer.class,request.targetModel)==1,
                "Mẫu máy mới không còn trong danh mục.");
        db.update("""
            INSERT INTO trade_ins(buyer,token,device,storage,device_condition,target_model,note) VALUES(?,?,?,?,?,?,?)
            """,buyer.id(),request.token.toString(),device,request.storage,request.condition,request.targetModel,note);
        return Map.of("id",db.queryForObject("SELECT LAST_INSERT_ID()",Long.class));
    }

    @PostMapping("/{id}/decision")
    void decide(@PathVariable long id,@RequestBody Decision decision,HttpSession session) {
        allow(accounts.current(session).admin());
        String next=clean(decision.status,2,25,"Trạng thái");
        boolean quote=next.equals("QUOTED");
        boolean close=next.equals("CLOSED");
        check(quote||close||next.equals("REJECTED"),"Thao tác không hợp lệ.");
        Long amount=decision.amount;
        check(quote?amount!=null&&amount>0&&amount<=500000000:amount==null,"Giá dự kiến chưa hợp lệ.");
        String note=clean(singleLine(decision.note),quote?0:3,300,"Nội dung phản hồi");
        if(db.update("""
            UPDATE trade_ins SET status=?,amount=COALESCE(?,amount),decision_note=COALESCE(?,decision_note),closing_note=?
            WHERE id=? AND status=?
            """,next,amount,close?null:note,close?note:null,id,close?"INSPECTION_REQUESTED":"SUBMITTED")==0) changed();
    }

    @PostMapping("/{id}/choice")
    void choose(@PathVariable long id,@RequestBody Choice choice,HttpSession session) {
        var buyer=accounts.current(session);
        allow(!buyer.admin());
        String next=clean(choice.status,2,25,"Trạng thái");
        boolean proceed=next.equals("INSPECTION_REQUESTED");
        check(proceed||next.equals("WITHDRAWN"),"Thao tác không hợp lệ.");
        if(db.update("""
            UPDATE trade_ins SET status=? WHERE id=? AND buyer=? AND
                (status='QUOTED' OR (? AND status IN ('SUBMITTED','INSPECTION_REQUESTED')))
            """,next,id,buyer.id(),!proceed)==0) changed();
    }

    private static void changed() {
        throw new Problem(409,"Yêu cầu không còn ở trạng thái phù hợp. Hãy tải lại danh sách.");
    }

    private static String singleLine(String note) {
        return note==null?null:note.replaceAll("\\R", " ");
    }
}
