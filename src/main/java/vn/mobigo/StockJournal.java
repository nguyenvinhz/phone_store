package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/inventory/{offer}")
class StockJournal {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;

    StockJournal(JdbcTemplate db,Accounts accounts,Storefront shop){
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
    }

    record Adjustment(Integer version,int delta,String reason) {}

    @PostMapping("/adjustments")
    @Transactional
    void adjust(@PathVariable long offer,@RequestBody Adjustment input,HttpSession session){
        var operator=accounts.current(session);
        allow(operator.inventory());
        check(input.version!=null&&input.version>=0,"Thiếu phiên bản kho. Vui lòng tải lại.");
        check(input.delta!=0&&input.delta>=-100000&&input.delta<=100000,"Số lượng phải từ 1 đến 100.000 máy.");
        String reason=clean(input.reason,3,250,"Lý do điều chỉnh");
        var rows=db.queryForList("""
            SELECT o.stock FROM offers o
            WHERE o.id=? AND o.seller=? AND o.version=?
              AND (? OR EXISTS(SELECT 1 FROM verified_offers v WHERE v.offer=o.id))
            FOR UPDATE
            """,Integer.class,offer,Accounts.OWNER,input.version,!shop.live());
        if(rows.isEmpty())throw new Problem(409,"Kho đã thay đổi hoặc chưa được kiểm. Hãy tải lại và đối chiếu trước khi lưu.");
        int before=rows.getFirst(),after=before+input.delta;
        check(after>=0,"Số máy xuất vượt quá số máy có thể bán.");
        check(after<=100000,"Tồn sau khi nhập không được vượt 100.000 máy.");
        Branches.checkTotal(db,offer,after);
        db.update("UPDATE offers SET stock=?,version=version+1 WHERE id=?",after,offer);
        StockClosing.offers(db,shop.live(),List.of(offer));
        recordChange(db,offer,operator.id(),input.delta>0?"IN":"OUT",before,after,reason);
    }

    static void recordChange(JdbcTemplate db,long offer,long actor,String kind,int before,int after,String reason){
        db.update("""
            INSERT INTO stock_adjustments(offer,operator_id,kind,previous_stock,stock,reason)
            VALUES(?,?,?,?,?,?)
            """,offer,actor,kind,before,after,reason);
    }

    @GetMapping("/adjustments")
    List<Map<String,Object>> history(@PathVariable long offer,HttpSession session){
        allow(accounts.current(session).inventory());
        // This journal reports manual changes only. Reservations are tracked by the orders themselves.
        return db.queryForList("""
            SELECT j.kind,j.previous_stock AS previousStock,j.stock,j.reason,a.name AS operatorName,
                   UNIX_TIMESTAMP(j.created_at)*1000 AS createdMs
            FROM (
                SELECT id,offer,operator_id,kind,previous_stock,stock,reason,created_at
                FROM stock_adjustments WHERE offer=?
                UNION ALL
                SELECT i.id,c.offer,i.operator_id,'EXCEL',c.previous_stock,c.stock,
                       CONCAT('Lượt nhập Excel #',i.id),i.created_at
                FROM inventory_changes c JOIN inventory_imports i ON c.import_id=i.id
                WHERE c.offer=? AND (c.previous_stock IS NULL OR c.previous_stock<>c.stock)
            ) j JOIN accounts a ON a.id=j.operator_id JOIN offers o ON o.id=j.offer
            WHERE o.seller=? ORDER BY j.created_at DESC,j.id DESC LIMIT 30
            """,offer,offer,Accounts.OWNER);
    }
}
