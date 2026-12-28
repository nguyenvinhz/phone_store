package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/admin/overview")
class Overview {
    private static final ZoneId VIETNAM=ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;

    Overview(JdbcTemplate db,Accounts accounts,Storefront shop){
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
    }

    record Point(String date,long orders,long delivered,long cancelled,long returns,
                 long sales,long refunded,long revenue,Long stock) {}
    record Report(String today,String start,String end,boolean monthly,List<Point> points) {}

    private static class Totals {
        long orders,delivered,cancelled,returns,sales,refunded;
        Point finish(LocalDate date,Long stock){
            return new Point(date.toString(),orders,delivered,cancelled,returns,sales,refunded,sales-refunded,stock);
        }
    }

    @GetMapping
    @Transactional(readOnly=true)
    Report report(@RequestParam(required=false) Integer year,@RequestParam(required=false) Integer month,
                  HttpSession session){
        allow(accounts.current(session).admin());
        LocalDate today=LocalDate.now(VIETNAM);
        boolean monthly=year!=null&&month==null;
        int y=year==null?today.getYear():year;
        int m=monthly?1:month==null?today.getMonthValue():month;
        check(y>=2000&&y<=today.getYear()&&m>=1&&m<=12,"Kỳ thống kê không hợp lệ.");
        LocalDate start=LocalDate.of(y,m,1);
        check(!start.isAfter(today),"Chưa có thống kê cho kỳ tương lai.");
        LocalDate end=(monthly?start.plusYears(1):start.plusMonths(1)).minusDays(1);
        if(end.isAfter(today))end=today;
        var periods=new LinkedHashMap<LocalDate,Totals>();
        for(var date=start;!date.isAfter(end);date=monthly?date.plusMonths(1):date.plusDays(1))
            periods.put(date,new Totals());

        // Order volume belongs to the creation date. Merchandise revenue belongs to the
        // handover date. Only refunds of delivered goods reverse previously earned revenue.
        // The sales desk still manages historical orders with a previous seller ID.
        // In live training mode only orders created in the live store are billable.
        String scope=shop.live()&&!shop.release()
            ?"EXISTS(SELECT 1 FROM live_orders l WHERE l.code=t.code)":shop.orderScope("t");
        db.query("""
            WITH customer_orders AS (
                SELECT t.code,t.created,t.delivered,t.subtotal-t.discount AS amount FROM orders t
                WHERE %s
                  AND NOT EXISTS(SELECT 1 FROM internal_orders w WHERE w.code=t.code)
                  AND NOT EXISTS(SELECT 1 FROM trial_orders x WHERE x.code=t.code)
            ), activity AS (
                SELECT created AS event_time,'PLACED' AS kind,0 AS amount FROM customer_orders
                UNION ALL
                SELECT delivered,'DELIVERED',amount FROM customer_orders WHERE delivered IS NOT NULL
                UNION ALL
                SELECT e.created,e.status,o.amount FROM order_events e JOIN customer_orders o ON o.code=e.code
                WHERE e.status IN ('CANCELLED','UNDELIVERED') OR (e.status='REFUNDED' AND o.delivered IS NOT NULL)
            )
            SELECT FLOOR((UNIX_TIMESTAMP(event_time)+25200)/86400) AS epoch_day,
                   SUM(kind='PLACED') AS placed,SUM(kind='DELIVERED') AS delivered,
                   SUM(kind IN ('CANCELLED','UNDELIVERED')) AS cancelled,SUM(kind='REFUNDED') AS returned,
                   SUM(IF(kind='DELIVERED',amount,0)) AS sales,SUM(IF(kind='REFUNDED',amount,0)) AS refunded
            FROM activity WHERE event_time>=FROM_UNIXTIME(?) AND event_time<FROM_UNIXTIME(?)
            GROUP BY epoch_day
            """.formatted(scope),rs->{
                LocalDate date=LocalDate.ofEpochDay(rs.getLong("epoch_day"));
                Totals t=periods.get(monthly?date.withDayOfMonth(1):date);
                t.orders+=rs.getLong("placed");
                t.delivered+=rs.getLong("delivered");
                t.cancelled+=rs.getLong("cancelled");
                t.returns+=rs.getLong("returned");
                t.sales+=rs.getLong("sales");
                t.refunded+=rs.getLong("refunded");
            },start.atStartOfDay(VIETNAM).toEpochSecond(),end.plusDays(1).atStartOfDay(VIETNAM).toEpochSecond());

        var balances=StockClosing.history(db,shop.live(),start,end);
        var points=new ArrayList<Point>();
        for(var period:periods.entrySet()){
            var date=period.getKey();
            var balance=balances.floorEntry(monthly?date.plusMonths(1).minusDays(1):date);
            points.add(period.getValue().finish(date,balance==null?null:balance.getValue()));
        }
        return new Report(today.toString(),start.toString(),end.toString(),monthly,points);
    }
}
