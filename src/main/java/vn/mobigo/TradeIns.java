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
               t.note,t.status,t.amount,t.decision_note AS decisionNote,t.closing_note AS closingNote,t.created,t.updated,
               q.amount AS finalAmount,q.note AS inspectionNote
        FROM trade_ins t LEFT JOIN models m ON m.id=t.target_model
        LEFT JOIN trade_in_final_quotes q ON q.trade_id=t.id
        """;
    private final JdbcTemplate db;
    private final Accounts accounts;

    private final Storefront shop;
    TradeIns(JdbcTemplate db, Accounts accounts,Storefront shop) { this.db=db; this.accounts=accounts; this.shop=shop; }

    record Request(UUID token,String device,int storage,String condition,Integer targetModel,String note) {}
    record Decision(String status,Long amount,String note) {}
    record Choice(String status) {}
    private record Saved(long id,String device,int storage,String condition,Integer target,String note) {}

    @GetMapping
    List<Map<String,Object>> list(@RequestParam(defaultValue="false") boolean manage,HttpSession session) {
        var user=accounts.current(session);
        if(manage) {
            allow(user.admin());
            return db.queryForList(LIST+" ORDER BY (t.status IN ('SUBMITTED','INSPECTION_REQUESTED','FINAL_ACCEPTED')) DESC,t.id DESC LIMIT 100");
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
        // A valuation request is independent of the payment and delivery channels.
        if(!shop.release()||shop.hasOpeningStock())shop.requireOpen(true);
        if(request.targetModel!=null)
            check(db.queryForObject("SELECT COUNT(*) FROM models WHERE id=? AND active",Integer.class,request.targetModel)==1,
                "Mẫu máy mới không còn trong danh mục.");
        db.update("""
            INSERT INTO trade_ins(buyer,token,device,storage,device_condition,target_model,note) VALUES(?,?,?,?,?,?,?)
            """,buyer.id(),request.token.toString(),device,request.storage,request.condition,request.targetModel,note);
        return Map.of("id",db.queryForObject("SELECT LAST_INSERT_ID()",Long.class));
    }

    @PostMapping("/{id}/decision")
    @Transactional
    void decide(@PathVariable long id,@RequestBody Decision decision,HttpSession session) {
        allow(accounts.current(session).admin());
        String next=clean(decision.status,2,25,"Trạng thái");
        boolean quote=next.equals("QUOTED");
        boolean inspected=next.equals("FINAL_QUOTED");
        boolean close=next.equals("CLOSED");
        check(quote||inspected||close||next.equals("REJECTED"),"Thao tác không hợp lệ.");
        Long amount=decision.amount;
        check(quote||inspected?amount!=null&&amount>0&&amount<=500000000:amount==null,"Giá thu chưa hợp lệ.");
        String note=clean(singleLine(decision.note),quote?0:3,300,"Nội dung phản hồi");
        if(inspected) {
            if(db.update("UPDATE trade_ins SET status=? WHERE id=? AND status='INSPECTION_REQUESTED'",next,id)!=1)changed();
            db.update("INSERT INTO trade_in_final_quotes(trade_id,amount,note) VALUES(?,?,?)",id,amount,note);
            return;
        }
        if(db.update("""
            UPDATE trade_ins SET status=?,amount=COALESCE(?,amount),decision_note=COALESCE(?,decision_note),closing_note=?
            WHERE id=? AND ((? AND status IN ('INSPECTION_REQUESTED','FINAL_ACCEPTED')) OR
                (NOT ? AND status='SUBMITTED'))
            """,next,amount,close?null:note,close?note:null,id,close,close)!=1)changed();
    }

    @PostMapping("/{id}/choice")
    void choose(@PathVariable long id,@RequestBody Choice choice,HttpSession session) {
        var buyer=accounts.current(session);
        allow(!buyer.admin());
        String next=clean(choice.status,2,25,"Trạng thái");
        String from=switch(next) {
            case "INSPECTION_REQUESTED" -> "'QUOTED'";
            case "FINAL_ACCEPTED" -> "'FINAL_QUOTED'";
            case "WITHDRAWN" -> "'SUBMITTED','QUOTED','INSPECTION_REQUESTED','FINAL_QUOTED'";
            default -> throw new Problem(400,"Thao tác không hợp lệ.");
        };
        if(db.update("UPDATE trade_ins SET status=? WHERE id=? AND buyer=? AND status IN ("+from+")",
            next,id,buyer.id())!=1)changed();
    }

    private static void changed() {
        throw new Problem(409,"Yêu cầu không còn ở trạng thái phù hợp. Hãy tải lại danh sách.");
    }

    private static String singleLine(String note) {
        return note==null?null:note.replaceAll("\\R", " ");
    }
}
