package vn.mobigo;

import jakarta.servlet.http.HttpSession;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.ObjectMapper;
import static vn.mobigo.Problem.*;

@RestController
@RequestMapping("/api/orders")
class CarrierSync {
    private final JdbcTemplate db;
    private final Accounts accounts;
    private final Storefront shop;
    private final CarrierGateway gateway;
    private final TransactionTemplate tx;
    private final AtomicBoolean running=new AtomicBoolean();
    private final Set<String> fetching=java.util.concurrent.ConcurrentHashMap.newKeySet();
    private String cursor="";

    CarrierSync(JdbcTemplate db,Accounts accounts,Storefront shop,CarrierGateway gateway,TransactionTemplate tx){
        this.db=db;
        this.accounts=accounts;
        this.shop=shop;
        this.gateway=gateway;
        this.tx=tx;
    }

    static String standardName(String name){
        return switch(name.toLowerCase(Locale.ROOT)){
            case "ghn","giao hàng nhanh","giaohangnhanh" -> "GHN";
            case "ghtk","giao hàng tiết kiệm","giaohangtietkiem" -> "GHTK";
            default -> name;
        };
    }
    record Shipment(String code,String carrier,String tracking) {}
    record Update(String state,String detail,long eventAt) {
        Update {
            // Allow a small clock skew, never let a bad timestamp block future updates indefinitely.
            check(eventAt>0&&eventAt<=System.currentTimeMillis()+Duration.ofMinutes(5).toMillis(),
                "Thời gian cập nhật của hãng không hợp lệ.");
        }
    }

    private List<Shipment> pending(String suffix,Object... params){
        return db.query("""
            SELECT t.code,s.carrier,s.tracking FROM orders t JOIN order_shipments s ON s.code=t.code
            LEFT JOIN carrier_updates c ON c.code=t.code
            WHERE t.status='SHIPPING' AND NOT EXISTS(SELECT 1 FROM trial_orders x WHERE x.code=t.code)
              AND NOT EXISTS(SELECT 1 FROM internal_orders w WHERE w.code=t.code) AND
            """+shop.orderScope("t")+" "+suffix,(r,i)->new Shipment(r.getString(1),standardName(r.getString(2)),r.getString(3)),params);
    }

    @PostMapping("/{code}/carrier")
    void sync(@PathVariable String code,HttpSession session){
        var staff=accounts.current(session);
        allow(staff.sales());
        var rows=pending("AND t.code=? AND t.buyer<>?",code,staff.id());
        if(rows.isEmpty())throw new Problem(409,"Chỉ tra cứu được vận đơn đang giao do bạn phụ trách.");
        sync(rows.getFirst());
    }

    // Never call a carrier under a database lock. A carrier report is evidence, not a
    // cash receipt or proof that the merchant has physically received a returned device.
    private void sync(Shipment s){
        if(!gateway.configured(s.carrier))throw new Problem(503,"Chưa kết nối hãng vận chuyển này. Hãy kiểm tra và xác nhận thủ công.");
        if(!fetching.add(s.code))throw new Problem(409,"Đang tra cứu vận đơn này.");
        try{
            var latest=gateway.lookup(s);
            tx.executeWithoutResult(ignored->{
                var states=db.queryForList("SELECT status FROM orders WHERE code=? FOR UPDATE",String.class,s.code);
                if(!states.equals(List.of("SHIPPING")))throw new Problem(409,"Đơn đã kết thúc giao hàng.");
                var prior=db.query("SELECT event_at,state FROM carrier_updates WHERE code=? FOR UPDATE",
                    (r,i)->Map.entry(r.getLong(1),r.getString(2)),s.code);
                if(!prior.isEmpty()){
                    var last=prior.getFirst();
                    if(last.getKey()>latest.eventAt&&last.getKey()<=System.currentTimeMillis()+Duration.ofMinutes(5).toMillis())
                        throw new Problem(409,"Hãng trả về dữ liệu cũ. Đã giữ kết quả mới hơn.");
                    if(last.getKey()==latest.eventAt&&!last.getValue().equals(latest.state))
                        throw new Problem(409,"Hai trạng thái khác nhau cùng thời điểm. Hãy đối chiếu với hãng.");
                }
                db.update("""
                    INSERT INTO carrier_updates(code,state,detail,event_at) VALUES(?,?,?,?)
                    ON DUPLICATE KEY UPDATE state=?,detail=?,event_at=?,checked_at=CURRENT_TIMESTAMP
                    """,s.code,latest.state,latest.detail,latest.eventAt,latest.state,latest.detail,latest.eventAt);
            });
        }finally{fetching.remove(s.code);}
    }

    @Scheduled(initialDelay=90000,fixedDelay=300000)
    void poll(){
        boolean ghn=gateway.configured("GHN"),ghtk=gateway.configured("GHTK");
        if(!(ghn||ghtk)||!running.compareAndSet(false,true))return;
        // Keep carrier latency off the scheduler used by payments and pickup expirations.
        Thread.startVirtualThread(()->{
            try{
                var batch=pending("""
                    AND ((? AND s.carrier IN ('GHN','Giao hàng nhanh','giaohangnhanh'))
                      OR (? AND s.carrier IN ('GHTK','Giao hàng tiết kiệm','giaohangtietkiem')))
                    AND (c.checked_at IS NULL OR c.checked_at<NOW()-INTERVAL 4 MINUTE)
                    ORDER BY t.code<=?,t.code LIMIT 24
                    """,ghn,ghtk,cursor);
                for(var s:batch){
                    cursor=s.code;
                    try{sync(s);}catch(Problem ignored){ /* Keep the last verified result on provider outages. */ }
                }
            }finally{running.set(false);}
        });
    }
}

@Component
class CarrierGateway {
    private final String ghnToken,shopId,ghtkToken,source;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    private final ObjectMapper json=new ObjectMapper();

    CarrierGateway(@Value("${mobigo.ghn.token:}") String ghnToken,@Value("${mobigo.ghn.shop-id:}") String shopId,
                   @Value("${mobigo.ghtk.token:}") String ghtkToken,@Value("${mobigo.ghtk.source:}") String source){
        this.ghnToken=ghnToken.strip();
        this.shopId=shopId.strip();
        this.ghtkToken=ghtkToken.strip();
        this.source=source.strip();
    }
    boolean configured(String carrier){
        return switch(carrier){
            case "GHN" -> !ghnToken.isBlank()&&shopId.matches("[1-9][0-9]*");
            case "GHTK" -> !ghtkToken.isBlank()&&!source.isBlank();
            default -> false;
        };
    }
    HttpRequest request(CarrierSync.Shipment parcel){
        String code=parcel.tracking();
        check(configured(parcel.carrier())&&code.matches("[A-Za-z0-9][A-Za-z0-9._-]{2,47}"),"Vận đơn không hợp lệ.");
        var req=HttpRequest.newBuilder().timeout(Duration.ofSeconds(7)).GET().header("Accept","application/json");
        if("GHN".equals(parcel.carrier()))return req.uri(URI.create(
            "https://online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/detail?order_code="+code))
            .header("Token",ghnToken).header("ShopId",shopId).build();
        return req.uri(URI.create("https://services.giaohangtietkiem.vn/services/shipment/v2/"+code))
            .header("Token",ghtkToken).header("X-Client-Source",source).build();
    }
    CarrierSync.Update lookup(CarrierSync.Shipment parcel){
        try{
            var response=client.send(request(parcel),HttpResponse.BodyHandlers.ofString());
            if(response.statusCode()==200)return parse(parcel,response.body());
        }catch(InterruptedException e){Thread.currentThread().interrupt();}
        catch(Exception ignored){ /* Do not expose addresses, response bodies or access tokens. */ }
        throw new Problem(502,"Chưa xác minh được vận đơn. Hãy kiểm tra mã hoặc thử lại sau.");
    }
    CarrierSync.Update parse(CarrierSync.Shipment parcel,String body){
        var root=json.readTree(body);
        boolean ghn=parcel.carrier().equals("GHN");
        var data=root.path(ghn?"data":"order");
        String code=data.path(ghn?"order_code":"label_id").asString("");
        check(parcel.tracking().equals(code),"Sai mã vận đơn.");
        String state=data.path("status").asString("");
        check(state.matches("[a-zA-Z0-9_-]{1,50}"),"Trạng thái vận đơn không hợp lệ.");
        if(ghn){
            check(root.path("code").asInt(0)==200&&shopId.equals(data.path("shop_id").asString("")),"Sai cửa hàng GHN.");
            String label=switch(state){
                case "ready_to_pick" -> "Chờ lấy hàng";
                case "picking" -> "Đang lấy hàng";
                case "picked" -> "Đã lấy hàng";
                case "storing","sorting" -> "Đang xử lý tại kho";
                case "transporting","transferring" -> "Đang trung chuyển";
                case "delivering" -> "Đang giao cho khách";
                case "delivered" -> "Đã giao cho khách";
                case "delivery_fail" -> "Giao chưa thành công";
                case "waiting_to_return","return","returning","return_transporting","return_sorting" -> "Đang xử lý hoàn hàng";
                case "returned" -> "Đã hoàn hàng";
                case "cancel" -> "Hãng đã hủy vận đơn";
                default -> "Mã trạng thái GHN · "+state;
            };
            return new CarrierSync.Update(state,label,Instant.parse(data.path("updated_date").asString("")).toEpochMilli());
        }
        check(root.path("success").asBoolean(false),"Hãng chưa xác nhận vận đơn.");
        var changed=LocalDateTime.parse(data.path("modified").asString("").replace(' ','T')).atZone(ZoneId.of("Asia/Ho_Chi_Minh"));
        return new CarrierSync.Update(state,clean(data.path("status_text").asString(""),1,140,"Trạng thái vận chuyển"),changed.toInstant().toEpochMilli());
    }
}
