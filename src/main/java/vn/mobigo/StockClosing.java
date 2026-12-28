package vn.mobigo;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/** Write the balance in the same transaction as the stock change, even when nobody opens the dashboard. */
final class StockClosing {
    private StockClosing() {}

    static void baseline(JdbcTemplate db,boolean live){
        save(db,live,"",List.of());
    }
    static void offers(JdbcTemplate db,boolean live,List<Long> ids){
        if(ids.isEmpty())return;
        String slots=String.join(",",Collections.nCopies(ids.size(),"?"));
        save(db,live," AND o.id IN ("+slots+")",ids);
    }
    static void order(JdbcTemplate db,boolean live,String code){
        save(db,live," AND o.id IN (SELECT offer FROM order_lines WHERE code=?)",List.of(code));
    }
    private static void save(JdbcTemplate db,boolean live,String condition,List<?> values){
        var args=new ArrayList<Object>(List.of(live,live,Accounts.OWNER));
        args.addAll(values);
        db.update("""
            INSERT INTO inventory_daily(live,offer,stock_day,units)
            SELECT ?,balances.id,DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR),balances.qty
            FROM (
                SELECT o.id,IF(? AND v.offer IS NULL AND s.offer IS NULL,0,o.stock) AS qty
                FROM offers o LEFT JOIN verified_offers v ON v.offer=o.id
                LEFT JOIN opening_stock s ON s.offer=o.id
                WHERE o.seller=? %s
            ) balances
            ON DUPLICATE KEY UPDATE units=balances.qty
            """.formatted(condition),args.toArray());
    }

    // Carry unchanged variants across days and months. Keep one prior balance per variant
    // so the opening total is known without fabricating history before the first snapshot.
    static NavigableMap<LocalDate,Long> history(JdbcTemplate db,boolean live,LocalDate start,LocalDate end){
        var balances=new TreeMap<LocalDate,Long>();
        db.query("""
            WITH previous_day AS (
                SELECT offer,MAX(stock_day) AS last_day FROM inventory_daily
                WHERE live=? AND stock_day<? GROUP BY offer
            ), samples AS (
                SELECT d.offer,CAST(? AS DATE) AS stock_day,d.units FROM inventory_daily d
                JOIN previous_day p ON p.offer=d.offer AND p.last_day=d.stock_day WHERE d.live=?
                UNION ALL
                SELECT offer,stock_day,units FROM inventory_daily WHERE live=? AND stock_day BETWEEN ? AND ?
            ), changes_by_offer AS (
                SELECT stock_day,units-COALESCE(LAG(units) OVER(PARTITION BY offer ORDER BY stock_day),0) AS delta
                FROM samples
            )
            SELECT stock_day,SUM(delta) AS change_qty FROM changes_by_offer GROUP BY stock_day ORDER BY stock_day
            """,rs->{
                long before=balances.isEmpty()?0:balances.lastEntry().getValue();
                balances.put(rs.getObject("stock_day",LocalDate.class),before+rs.getLong("change_qty"));
            },live,start,start.minusDays(1),live,live,start,end);
        return balances;
    }
}
