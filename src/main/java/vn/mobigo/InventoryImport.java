package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/inventory/imports")
class InventoryImport {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront store;

    InventoryImport(JdbcTemplate db,Accounts accounts,Storefront store){
        this.db=db;
        this.accounts=accounts;
        this.store=store;
    }

    // Strings keep invalid spreadsheet values intact for per-line validation.
    record Row(int line,String id,String name,String storage,String color,String condition,String version,
               String price,String stock) {}
    record Sheet(List<Row> rows,boolean confirmed) {}
    record Issue(int line,String message) {}
    record Change(int line,long id,String name,int storage,String color,Long previousPrice,Integer previousStock,
                  long price,int stock,boolean hidden,int version) {}
    record Report(List<Change> changes,List<Issue> errors,int unchanged,Long importId) {}
    private record Item(long id,String name,int storage,String color,boolean used,int version,
                        long price,int stock,boolean verified,boolean hidden) {}

    @GetMapping
    List<Map<String,Object>> history(HttpSession session){
        allow(accounts.current(session).inventory());
        return db.queryForList("""
            SELECT i.id,a.name,i.created_at AS created,COUNT(*) AS total
            FROM inventory_imports i JOIN accounts a ON a.id=i.operator_id
            JOIN inventory_changes c ON c.import_id=i.id
            GROUP BY i.id,a.name,i.created_at ORDER BY i.id DESC LIMIT 10
            """);
    }

    @PostMapping("/preview")
    @Transactional(readOnly=true)
    Report preview(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,false);
    }

    @PostMapping
    @Transactional
    Report apply(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,true);
    }

    private static long number(String value,long min,long max,String error){
        check(value!=null && value.matches("[0-9]{1,15}"),error);
        long n=Long.parseLong(value);
        check(n>=min && n<=max,error);
        return n;
    }
    private static boolean blank(String s){return s==null||s.isBlank();}

    private Report process(Sheet sheet,HttpSession session,boolean save){
        var operator=accounts.current(session);
        allow(operator.inventory());
        check(!save||sheet.confirmed,"Hãy xác nhận giá bán và tồn kho thực tế trước khi nhập.");
        check(sheet.rows!=null&&!sheet.rows.isEmpty()&&sheet.rows.size()<=2000,"Chọn từ 1 đến 2.000 dòng cần cập nhật.");
        var errors=new ArrayList<Issue>();
        var changes=new ArrayList<Change>();
        var selected=new TreeMap<Long,Row>();
        for(var r:sheet.rows){
            check(r!=null&&r.line>=2&&r.line<=1048576,"Số dòng không hợp lệ.");
            if(blank(r.price)&&blank(r.stock))continue;
            try{
                long id=number(r.id,1,Long.MAX_VALUE,"Mã phiên bản không hợp lệ.");
                var previous=selected.putIfAbsent(id,r);
                if(previous!=null)errors.add(new Issue(r.line,"Trùng mã phiên bản với dòng "+previous.line+"."));
            }catch(Problem e){errors.add(new Issue(r.line,e.getMessage()));}
        }
        var items=new HashMap<Long,Item>();
        if(!selected.isEmpty()){
            String slots=String.join(",",Collections.nCopies(selected.size(),"?"));
            var args=new ArrayList<Object>(List.of(!store.live(),Accounts.OWNER));
            args.addAll(selected.keySet());
            var found=db.query("""
                SELECT o.id,m.name,o.storage,o.color,e.preowned,o.version,o.price,o.stock,
                  (? OR v.offer IS NOT NULL),NOT(o.active AND m.active)
                FROM offers o JOIN models m ON m.id=o.model LEFT JOIN model_editions e ON e.model=m.id
                LEFT JOIN verified_offers v ON v.offer=o.id WHERE o.seller=? AND o.id IN (
                """+slots+") ORDER BY o.id"+(save?" FOR UPDATE":""),
                (r,n)->new Item(r.getLong(1),r.getString(2),r.getInt(3),r.getString(4),r.getBoolean(5),
                    r.getInt(6),r.getLong(7),r.getInt(8),r.getBoolean(9),r.getBoolean(10)),args.toArray());
            for(var item:found)items.put(item.id,item);
        }
        int unchanged=0;
        for(var entry:selected.entrySet()){
            var row=entry.getValue();
            var item=items.get(entry.getKey());
            try{
                check(item!=null,"Không tìm thấy mã phiên bản trong kho.");
                check(item.name.equals(row.name)&&item.color.equals(row.color)&&String.valueOf(item.storage).equals(row.storage)
                      &&(item.used?"Máy cũ":"Máy mới").equals(row.condition),"Thông tin máy không khớp với mã phiên bản.");
                check(String.valueOf(item.version).equals(row.version),"Kho vừa thay đổi. Tải mẫu mới và kiểm tra lại.");
                check(item.verified||(!blank(row.price)&&!blank(row.stock)),"Lần kiểm kho đầu cần cả giá bán và tồn kho.");
                long price=blank(row.price)?item.price:number(row.price,100000,500000000,"Giá bán phải là số nguyên từ 100.000 đến 500.000.000 đồng.");
                int stock=blank(row.stock)?item.stock:(int)number(row.stock,0,100000,"Tồn kho phải là số nguyên từ 0 đến 100.000.");
                if(item.verified&&item.price==price&&item.stock==stock){unchanged++;continue;}
                changes.add(new Change(row.line,item.id,item.name,item.storage,item.color,
                    item.verified?item.price:null,item.verified?item.stock:null,price,stock,item.hidden,item.version));
            }catch(Problem e){errors.add(new Issue(row.line,e.getMessage()));}
        }
        Long importId=null;
        if(save&&errors.isEmpty()&&!changes.isEmpty()){
            db.update("INSERT INTO inventory_imports(operator_id) VALUES(?)",operator.id());
            long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
            // Do not turn a reference price or a previous price into an advertised discount.
            int[] counts=db.batchUpdate("""
                UPDATE offers SET original=IF(?, ?,original),price=?,stock=?,version=version+1
                WHERE id=? AND seller=? AND version=?
                """,changes.stream().map(c->new Object[]{c.previousPrice==null||c.previousPrice!=c.price,
                    c.price,c.price,c.stock,c.id,Accounts.OWNER,c.version}).toList());
            for(int n:counts)if(n==0)throw new Problem(409,"Kho đã thay đổi. Chưa ghi dòng nào, hãy tải mẫu mới.");
            if(store.live())db.batchUpdate("""
                INSERT INTO verified_offers(offer) VALUES(?) ON DUPLICATE KEY UPDATE verified_at=CURRENT_TIMESTAMP
                """,changes.stream().map(c->new Object[]{c.id}).toList());
            db.batchUpdate("""
                INSERT INTO inventory_changes(import_id,offer,previous_price,previous_stock,price,stock) VALUES(?,?,?,?,?,?)
                """,changes.stream().map(c->new Object[]{id,c.id,c.previousPrice,c.previousStock,c.price,c.stock}).toList());
            importId=id;
        }
        changes.sort(Comparator.comparingInt(Change::line));
        errors.sort(Comparator.comparingInt(Issue::line));
        return new Report(changes,errors,unchanged,importId);
    }
}
