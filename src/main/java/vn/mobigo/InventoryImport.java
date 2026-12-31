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
                        long price,int stock,boolean verified,boolean hidden,boolean opening,int atBranches) {}

    @GetMapping
    List<Map<String,Object>> history(HttpSession session){
        return history(session,false);
    }

    @GetMapping("/sample")
    List<Map<String,Object>> sampleHistory(HttpSession session){
        return history(session,true);
    }

    private List<Map<String,Object>> history(HttpSession session,boolean sample){
        if(sample)store.requireTraining();
        allow(accounts.current(session).inventory());
        String prefix=sample?"sample_":"";
        return db.queryForList("""
            SELECT i.id,a.name,i.created_at AS created,UNIX_TIMESTAMP(i.created_at)*1000 AS createdMs,COUNT(*) AS total
            FROM %sinventory_imports i JOIN accounts a ON a.id=i.operator_id
            JOIN %sinventory_changes c ON c.import_id=i.id
            GROUP BY i.id,a.name,i.created_at ORDER BY i.id DESC LIMIT 10
            """.formatted(prefix,prefix));
    }

    @PostMapping("/preview")
    @Transactional(readOnly=true)
    Report preview(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,false,false);
    }

    @PostMapping
    @Transactional
    Report apply(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,true,false);
    }

    @PostMapping("/sample/preview")
    @Transactional(readOnly=true)
    Report previewSample(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,false,true);
    }

    @PostMapping("/sample")
    @Transactional
    Report applySample(@RequestBody Sheet sheet,HttpSession session){
        return process(sheet,session,true,true);
    }

    private static long number(String value,long min,long max,String error){
        check(value!=null && value.matches("[0-9]{1,15}"),error);
        long n=Long.parseLong(value);
        check(n>=min && n<=max,error);
        return n;
    }
    private static boolean blank(String s){return s==null||s.isBlank();}

    private Report process(Sheet sheet,HttpSession session,boolean save,boolean sample){
        if(sample)store.requireTraining();
        var operator=accounts.current(session);
        allow(operator.inventory());
        if(sample&&(!store.live()||store.open(save)||!Boolean.TRUE.equals(db.queryForObject(
            "SELECT enabled FROM sample_settings WHERE id=1"+(save?" FOR SHARE":""),Boolean.class))))
            throw new Problem(409,"Kho mô phỏng đã tắt. Chưa nhập dòng nào.");
        check(!save||sheet.confirmed,sample?"Hãy xác nhận nhập kho mô phỏng.":"Hãy xác nhận giá bán và tồn kho thực tế trước khi nhập.");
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
            var args=new ArrayList<Object>();
            if(!sample)args.add(!store.live());
            args.add(Accounts.OWNER);
            args.addAll(selected.keySet());
            String query=sample?"""
                SELECT o.id,m.name,o.storage,o.color,e.preowned,COALESCE(rev.revision,0),s.price,b.available,
                  TRUE,NOT(o.active AND m.active),FALSE,0
                FROM offers o JOIN models m ON m.id=o.model LEFT JOIN model_editions e ON e.model=m.id
                JOIN sample_inventory s ON s.offer=o.id JOIN sample_order_stock b ON b.offer=o.id
                LEFT JOIN sample_stock_revisions rev ON rev.offer=o.id
                LEFT JOIN verified_offers v ON v.offer=o.id WHERE v.offer IS NULL AND o.seller=? AND o.id IN (
                """:"""
                SELECT o.id,m.name,o.storage,o.color,e.preowned,o.version,o.price,o.stock,
                  (? OR v.offer IS NOT NULL),NOT(o.active AND m.active),s0.offer IS NOT NULL,
                  COALESCE((SELECT SUM(b.units) FROM branch_stock b WHERE b.offer=o.id),0)
                FROM offers o JOIN models m ON m.id=o.model LEFT JOIN model_editions e ON e.model=m.id
                LEFT JOIN opening_stock s0 ON s0.offer=o.id LEFT JOIN verified_offers v ON v.offer=o.id WHERE o.seller=? AND o.id IN (
                """;
            var found=db.query(query+slots+") ORDER BY o.id"+(save?" FOR UPDATE":""),
                (r,n)->new Item(r.getLong(1),r.getString(2),r.getInt(3),r.getString(4),r.getBoolean(5),
                    r.getInt(6),r.getLong(7),r.getInt(8),r.getBoolean(9),r.getBoolean(10),r.getBoolean(11),r.getInt(12)),args.toArray());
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
                check(((sample?"sample-":"")+item.version).equals(row.version),"Kho vừa thay đổi. Tải mẫu mới và kiểm tra lại.");
                check(item.verified||(!blank(row.price)&&!blank(row.stock)),"Lần kiểm kho đầu cần cả giá bán và tồn kho.");
                long price=blank(row.price)?item.price:number(row.price,100000,500000000,"Giá bán phải là số nguyên từ 100.000 đến 500.000.000 đồng.");
                int stock=blank(row.stock)?item.stock:(int)number(row.stock,0,100000,"Tồn kho phải là số nguyên từ 0 đến 100.000.");
                check(stock>=item.atBranches,"Tồn mới thấp hơn số máy tại quầy. Điều chuyển về kho chính trước.");
                if(item.verified&&item.price==price&&item.stock==stock){unchanged++;continue;}
                changes.add(new Change(row.line,item.id,item.name,item.storage,item.color,
                    item.verified||item.opening?item.price:null,item.verified||item.opening?item.stock:null,price,stock,item.hidden,item.version));
            }catch(Problem e){errors.add(new Issue(row.line,e.getMessage()));}
        }
        Long importId=null;
        if(save&&errors.isEmpty()&&!changes.isEmpty()){
            String prefix=sample?"sample_":"";
            db.update("INSERT INTO "+prefix+"inventory_imports(operator_id) VALUES(?)",operator.id());
            long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
            if(sample)saveSamples(changes);
            else saveReal(changes);
            db.batchUpdate("""
                INSERT INTO %sinventory_changes(import_id,offer,previous_price,previous_stock,price,stock) VALUES(?,?,?,?,?,?)
                """.formatted(prefix),changes.stream().map(c->new Object[]{id,c.id,c.previousPrice,c.previousStock,c.price,c.stock}).toList());
            importId=id;
        }
        changes.sort(Comparator.comparingInt(Change::line));
        errors.sort(Comparator.comparingInt(Issue::line));
        return new Report(changes,errors,unchanged,importId);
    }

    private void saveSamples(List<Change> changes){
        for(var c:changes){
            if(c.previousPrice!=c.price)
                db.update("UPDATE sample_inventory SET price=?,original=? WHERE offer=?",c.price,c.price,c.id);
            db.update("UPDATE sample_order_stock SET available=? WHERE offer=?",c.stock,c.id);
            SampleOrders.bumpStockRevision(db,c.id);
        }
    }

    private void saveReal(List<Change> changes){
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
        StockClosing.offers(db,store.live(),changes.stream().map(Change::id).toList());
    }
}
