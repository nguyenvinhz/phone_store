package vn.mobigo;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import vn.payos.model.v2.paymentRequests.PaymentLinkStatus;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={
    "spring.datasource.url=jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8",
    "spring.datasource.username=mobigo",
    "payos.client-id=test-only","payos.api-key=test-only","payos.checksum-key=local-test-key",
    "mobigo.public-url=https://example.test",
    "mobigo.delivery-deposit-percent=0",
    "mobigo.mail.code-key=isolated-test-email-codes-2026-do-not-deploy",
    "mobigo.mail.capture=target/test-mail"
})
@Transactional
class CommerceTest {
    @Autowired JdbcTemplate db;
    @Test void sourcedInventoryCoversBothSystemsAndPreservesStoreChanges() throws Exception {
        var rows=db.queryForList("""
            SELECT m.name,m.image,e.release_year,e.preowned,o.id,o.price,o.stock,
                r.reference_price,r.observed_on,r.source_url,r.source_available
            FROM models m JOIN model_editions e ON e.model=m.id
            JOIN offers o ON o.model=m.id JOIN offer_references r ON r.offer=o.id
            """);
        assertTrue(rows.size()>=300);
        var refs=catalog.catalog().get("offers").stream().filter(o->o.get("sourceUrl")!=null).toList();
        assertTrue(refs.stream().anyMatch(o->o.get("sourceUrl").toString().endsWith("/iphone-18-pro.html")));
        assertTrue(refs.stream().allMatch(o->"2026-12-19".equals(o.get("observedOn"))));
        for(var row:rows){
            assertTrue(String.valueOf(row.get("source_url")).matches("https://(cellphones[.]com[.]vn/|www[.]thegioididong[.]com/dtdd/).+"));
            assertEquals("2026-12-19",String.valueOf(row.get("observed_on")));
            assertTrue(((Number)row.get("reference_price")).longValue()>0);
            assertNotNull(getClass().getResource("/static"+row.get("image")));
        }
        for(String os:List.of("Android","iOS"))assertEquals(8,db.queryForObject("""
            SELECT COUNT(DISTINCT e.release_year) FROM model_editions e JOIN models m ON e.model=m.id
            WHERE system_name=? AND release_year BETWEEN 2019 AND 2026
            """,Integer.class,os));
        long id=db.queryForObject("""
            SELECT MIN(o.id) FROM offers o JOIN models m ON m.id=o.model JOIN model_editions e ON e.model=m.id
            WHERE m.name='iPhone 11' AND e.preowned AND o.storage=64
            """,Long.class);
        db.update("UPDATE offers SET stock=0,price=1000000 WHERE id=?",id);
        seed.importPriceSnapshot();
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM offers WHERE id=? AND stock=0 AND price=1000000",Integer.class,id));
        assertEquals(rows.size(),db.queryForObject("SELECT COUNT(*) FROM offer_references",Integer.class));
    }
    @Autowired Checkout checkout;
    @Autowired Storefront shop;
    @Autowired Orders orders;
    @Autowired TradeIns tradeIns;
    @Autowired PickupLocations pickupLocations;
    @Autowired Warranties warranties;
    @Autowired Installments installments;
    @Autowired Invoices invoices;
    @Autowired Catalog catalog;
    @Autowired Seed seed;
    @Autowired Accounts accounts;
    @Autowired EmailCodes codes;
    @Autowired Payments payments;
    @Autowired TransactionTemplate tx;
    @MockitoSpyBean PayGateway gateway;
    long first,second;
    MockHttpSession buyer=session(4), owner=session(1), other;

    static MockHttpSession session(long id) {
        var session=new MockHttpSession();
        session.setAttribute("user",id);
        return session;
    }
    long offer(long seller,long price,int stock) {
        String color=UUID.randomUUID().toString();
        db.update("INSERT INTO offers(model,seller,color,storage,price,original,stock) VALUES(1,?,?,256,?,?,?)",
            seller,color,price,price,stock);
        return db.queryForObject("SELECT id FROM offers WHERE color=?",Long.class,color);
    }
    @BeforeEach void setup(){
        assertEquals("mobigo_test",db.queryForObject("SELECT DATABASE()",String.class));
        db.update("INSERT IGNORE INTO accounts(name,email,password_hash) SELECT 'Khách khác','other@fixture.test',password_hash FROM accounts WHERE id=4");
        other=session(db.queryForObject("SELECT id FROM accounts WHERE email='other@fixture.test'",Long.class));
        for(var session:List.of(buyer,owner,other)){
            session.setAttribute("loginVersion",loginVersion((Long)session.getAttribute("user")));
        }
        first=offer(1,10000000,2);
        second=offer(1,9000000,3);
    }
    @Autowired InventoryImport imports;
    @Autowired StockJournal journal;
    @Autowired Overview overview;
    @Autowired Branches branches;
    @Autowired Transit transit;

    Transit.Incident missing(int remaining,int qty){
        return new Transit.Incident(remaining,qty,Transit.Kind.MISSING,"Kiện hàng thiếu máy đã ghi biên bản");
    }
    Transit.Decision resolve(int remaining,int qty,Transit.Outcome outcome){
        return new Transit.Decision(remaining,qty,outcome,"Đã đối chiếu số lượng và chứng từ");
    }

    @Test void onlyOwnerCanResolveAndOnlyPhysicalRecoveryAddsStock(){
        long a=counter("Quầy kiểm tra");
        long id=branches.dispatch(first,transfer(0,0,a,2),owner);
        accounts.assign(new Accounts.Assignment("other@fixture.test","INVENTORY"),owner);
        assertEquals(403,assertThrows(Problem.class,()->transit.report(id,missing(2,1),buyer)).status);
        assertEquals(403,assertThrows(Problem.class,()->transit.find(id,buyer)).status);
        long issue=transit.report(id,missing(2,2),other);
        var decision=resolve(2,1,Transit.Outcome.DESTINATION);
        assertEquals(403,assertThrows(Problem.class,()->transit.decide(id,issue,decision,other)).status);
        assertEquals(0,stock(first));
        assertThrows(Problem.class,()->pickupLocations.update(a,new PickupLocations.Settings("Quầy kiểm tra","12 Đường thử nghiệm, TP.HCM","9h–18h",false,0),owner));
        assertTrue(Transit.log(db,true).stream().anyMatch(r->r.get("id").equals(id)));
        assertTrue(Transit.log(db,false).stream().noneMatch(r->r.get("id").equals(id)));
        transit.decide(id,issue,decision,owner);
        assertEquals(1,units(a));assertEquals(1,stock(first));
        assertEquals(409,assertThrows(Problem.class,()->transit.decide(id,issue,decision,owner)).status);
        transit.decide(id,issue,resolve(1,1,Transit.Outcome.LOSS),owner);
        assertEquals(1,units(a));assertEquals(1,stock(first));
        assertFalse(Transit.log(db,true).stream().anyMatch(r->r.get("id").equals(id)));
        var history=transit.find(id,other);
        var event=(Map<?,?>)((List<?>)history.get("incidents")).getFirst();
        assertEquals(0,event.get("unresolved"));assertEquals(2,((List<?>)event.get("decisions")).size());
        assertEquals(1,db.queryForObject("SELECT units FROM inventory_daily WHERE live=false AND offer=? ORDER BY stock_day DESC LIMIT 1",Integer.class,first));
    }

    @Test void damageDoesNotReduceReplenishmentAndRecoveryCreditsOnlyOnce() throws Exception {
        long a=counter("Quầy kiểm định máy vỡ");
        db.update("UPDATE offers SET stock=98 WHERE id=?",first);
        for(int i=0;i<10;i++){
            String code=checkout.checkout(request("",new Checkout.Item(first,8,10000000)),buyer).getFirst();
            deliver(code);
            db.update("UPDATE orders SET delivered=NOW()-INTERVAL 2 DAY WHERE code=?",code);
        }
        long id=branches.dispatch(first,transfer(10,0,a,1),owner);
        java.util.function.Supplier<Branches.Suggestion> plan=()->branches.plan(30,owner).items().stream()
            .filter(x->x.id()==first).findFirst().orElseThrow();
        var before=plan.get();
        long issue=transit.report(id,new Transit.Incident(1,1,Transit.Kind.DAMAGED,"Vỡ màn hình khi vận chuyển"),owner);
        var held=plan.get();
        assertEquals(68,before.reorder());assertEquals(69,held.reorder());
        assertEquals(1,held.onHold());assertEquals(0,held.inTransit());assertEquals(17,held.stock());
        transit.decide(id,issue,resolve(1,1,Transit.Outcome.SOURCE),owner);
        assertEquals(before.reorder(),plan.get().reorder());
        assertEquals(0,units(a));assertEquals(18,stock(first));
        assertEquals(0,plan.get().onHold());
    }

    @Test void mixedHandoverKeepsAnAuditTrailForEveryUnit(){
        long a=counter("Quầy gửi máy"),b=counter("Quầy nhận máy");
        db.update("UPDATE offers SET stock=5 WHERE id=?",first);
        branches.transfer(first,transfer(0,0,a,5),owner);
        long id=branches.dispatch(first,transfer(1,a,b,5),owner);
        long missing=transit.report(id,missing(5,2),owner);
        long damaged=transit.report(id,new Transit.Incident(3,1,Transit.Kind.DAMAGED,"Máy bị vỡ"),owner);
        transit.receive(id,new Transit.Receipt(2,2,false,"Kiểm tra đạt"),owner);
        assertEquals(2,stock(first));
        transit.decide(id,damaged,resolve(1,1,Transit.Outcome.SOURCE),owner);
        transit.decide(id,missing,resolve(2,1,Transit.Outcome.DESTINATION),owner);
        transit.decide(id,missing,resolve(1,1,Transit.Outcome.LOSS),owner);
        assertEquals(1,units(a));assertEquals(3,units(b));assertEquals(4,stock(first));
        var history=transit.find(id,owner);
        assertEquals(0,history.get("remaining"));assertEquals(0,((Number)history.get("onHold")).intValue());
        assertEquals(1,((List<?>)history.get("receipts")).size());
        assertEquals(2,((List<?>)history.get("incidents")).size());
    }

    @Test void refusesInvalidOrCrossTransferDecisions(){
        long a=counter("Quầy xác minh");
        long id=branches.dispatch(first,transfer(0,0,a,1),owner);
        long another=branches.dispatch(first,transfer(1,0,a,1),owner);
        for(var bad:List.of(missing(1,-1),missing(1,2),new Transit.Incident(1,1,null,"Kiểm kê"),new Transit.Incident(1,1,Transit.Kind.MISSING," ")))
            assertEquals(400,assertThrows(Problem.class,()->transit.report(id,bad,owner)).status);
        long issue=transit.report(id,missing(1,1),owner);
        assertEquals(409,assertThrows(Problem.class,()->transit.report(id,missing(1,1),owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->transit.receive(id,new Transit.Receipt(1,1,false,""),owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->transit.decide(another,issue,resolve(1,1,Transit.Outcome.SOURCE),owner)).status);
        for(var bad:List.of(resolve(1,0,Transit.Outcome.LOSS),resolve(1,2,Transit.Outcome.SOURCE),
                resolve(1,1,null),new Transit.Decision(1,1,Transit.Outcome.LOSS," ")))
            assertEquals(400,assertThrows(Problem.class,()->transit.decide(id,issue,bad,owner)).status);
        assertEquals(0,stock(first));assertEquals(0,units(a));
    }

    @Test void movingOrDisputedCargoKeepsItsOriginalDestination(){
        long a=counter("Quầy tại Thủ Đức");
        long id=branches.dispatch(first,transfer(0,0,a,1),owner);
        var changed=new PickupLocations.Settings("Quầy tại Gò Vấp","30 Nguyễn Thái Sơn, TP.HCM","8h–18h",true,0);
        assertThrows(Problem.class,()->pickupLocations.update(a,changed,owner));
        long issue=transit.report(id,missing(1,1),owner);
        assertThrows(Problem.class,()->pickupLocations.update(a,changed,owner));
        transit.decide(id,issue,resolve(1,1,Transit.Outcome.LOSS),owner);
        pickupLocations.update(a,changed,owner);
        assertEquals("Quầy tại Thủ Đức",transit.find(id,owner).get("destination"));
    }

    @Test void renamingCounterDoesNotRewriteTransferHistory(){
        long a=counter("Điểm cũ");
        long id=branches.dispatch(first,transfer(0,0,a,1),owner);
        transit.receive(id,new Transit.Receipt(1,1,false,""),owner);
        pickupLocations.update(a,new PickupLocations.Settings("Điểm mới","12 Đường thử nghiệm, TP.HCM","9h–18h",true,0),owner);
        assertEquals("Điểm cũ",transit.find(id,owner).get("destination"));
        long back=branches.dispatch(first,transfer(2,a,0,1),owner);
        transit.receive(back,new Transit.Receipt(1,1,false,""),owner);
        pickupLocations.update(a,new PickupLocations.Settings("Điểm mới nhất","12 Đường thử nghiệm, TP.HCM","9h–18h",true,1),owner);
        assertEquals("Điểm cũ",transit.find(id,owner).get("destination"));
        assertEquals("Điểm mới",transit.find(back,owner).get("source"));
    }

    @Test void aClosedTransferIsRetrievableAfterThirtyNewerMoves(){
        long a=counter("Quầy tra cứu phiếu");
        long id=branches.dispatch(first,transfer(0,0,a,1),owner);
        transit.receive(id,new Transit.Receipt(1,1,false,"Xác nhận đủ máy"),owner);
        for(int i=0;i<30;i++)branches.transfer(first,transfer(i+2,i%2==0?a:0,i%2==0?0:a,1),owner);
        assertTrue(Transit.log(db,false).stream().noneMatch(r->r.get("id").equals(id)));
        assertEquals(1,((List<?>)transit.find(id,owner).get("receipts")).size());
        assertEquals(404,assertThrows(Problem.class,()->transit.find(-1,owner)).status);
    }

    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void receiptAndDamageReportCannotBothClaimTheLastPhone() throws Exception {
        long a=counter("Quầy "+UUID.randomUUID());
        long id=branches.dispatch(first,transfer(0,0,a,2),owner);
        var gate=new CyclicBarrier(2);
        Callable<Boolean> report=()->{
            gate.await(5,TimeUnit.SECONDS);
            try{transit.report(id,missing(2,2),owner);return true;}
            catch(Problem e){assertEquals(409,e.status);return false;}
        };
        Callable<Boolean> receive=()->{
            gate.await(5,TimeUnit.SECONDS);
            try{transit.receive(id,new Transit.Receipt(2,2,false,""),owner);return true;}
            catch(Problem e){assertEquals(409,e.status);return false;}
        };
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var l=pool.submit(report);var r=pool.submit(receive);
            assertNotEquals(l.get(10,TimeUnit.SECONDS),r.get(10,TimeUnit.SECONDS));
            assertEquals(2,stock(first)+((Number)transit.find(id,owner).get("onHold")).intValue());
            assertEquals(units(a),stock(first));
        }finally{
            db.update("DELETE FROM branch_incidents WHERE transfer_id=?",id);
            db.update("DELETE FROM branch_receipts WHERE transfer_id=?",id);
            db.update("DELETE FROM branch_transit WHERE transfer_id=?",id);
            db.update("DELETE FROM branch_transfers WHERE id=?",id);
            db.update("DELETE FROM branch_stock WHERE offer=?",first);
            db.update("DELETE FROM pickup_locations WHERE id=?",a);
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }

    @Test void transitCannotBeSoldAndSupportsSplitReceiptAndPhysicalReturn() throws Exception {
        long a=counter("Quầy nhận từng phần");
        long id=branches.dispatch(first,transfer(0,0,a,2),owner);
        assertEquals(0,stock(first));assertEquals(0,units(a));
        assertEquals(409,assertThrows(Problem.class,this::buy).status);
        var one=new Transit.Receipt(2,1,false,"Đã kiểm");
        transit.receive(id,one,owner);
        assertEquals(1,stock(first));assertEquals(1,units(a));
        assertEquals(409,assertThrows(Problem.class,()->transit.receive(id,one,owner)).status);
        var log=Transit.log(db,true).stream().filter(m->((Number)m.get("id")).longValue()==id).findFirst().orElseThrow();
        assertEquals(1,((Number)log.get("remaining")).intValue());
        assertEquals(1,((List<?>)log.get("receipts")).size());
        transit.receive(id,new Transit.Receipt(1,1,true,"Đã nhận về kho gốc"),owner);
        assertEquals(1,units(a));assertEquals(2,stock(first));
        assertTrue(Transit.log(db,true).stream().noneMatch(m->((Number)m.get("id")).longValue()==id));
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM branch_receipts WHERE transfer_id=?",Integer.class,id));
        String code=buy();assertEquals(1,units(a));
        orders.transition(code,new Orders.Change("CANCELLED",""),buyer);
        assertEquals(2,stock(first));
    }

    @Test void transitChecksBothCountersRolesAndCurrentBalance(){
        long a=counter("Quầy gửi"),b=counter("Quầy nhận");
        branches.transfer(first,transfer(0,0,a,2),owner);
        var send=transfer(1,a,b,2);
        assertEquals(403,assertThrows(Problem.class,()->branches.dispatch(first,send,buyer)).status);
        long id=branches.dispatch(first,send,owner);
        assertEquals(0,units(a));assertEquals(0,units(b));
        assertEquals(409,assertThrows(Problem.class,()->branches.dispatch(first,send,owner)).status);
        for(long loc:List.of(a,b))assertThrows(Problem.class,()->pickupLocations.update(loc,
            new PickupLocations.Settings("Quầy tạm đóng","12 Đường thử nghiệm, TP.HCM","9h–18h",false,0),owner));
        assertEquals(403,assertThrows(Problem.class,()->transit.receive(id,new Transit.Receipt(2,1,false,""),buyer)).status);
        for(var receipt:List.of(new Transit.Receipt(2,2,true,""),new Transit.Receipt(2,3,false,""),
                new Transit.Receipt(2,0,false,""),new Transit.Receipt(2,1,null,"")))
            assertThrows(Problem.class,()->transit.receive(id,receipt,owner));
        assertEquals(0,stock(first));
        transit.receive(id,new Transit.Receipt(2,2,false,""),owner);
        assertEquals(2,units(b));assertEquals(2,stock(first));
        pickupLocations.update(a,new PickupLocations.Settings("Quầy gửi","12 Đường thử nghiệm, TP.HCM","9h–18h",false,0),owner);
    }

    @Test void forecastSeparatesUnknownHistoryStockoutsAndMovingUnits() throws Exception {
        long a=counter("Quầy dự báo");
        db.update("UPDATE offers SET stock=10 WHERE id=?",first);
        var code=checkout.checkout(request("",new Checkout.Item(first,8,10000000)),buyer).getFirst();
        deliver(code);
        db.update("UPDATE orders SET delivered=NOW()-INTERVAL 2 DAY WHERE code=?",code);
        var today=java.time.LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));
        db.update("INSERT INTO inventory_daily VALUES(false,?,?,0),(false,?,?,3)",first,today.minusDays(15),first,today.minusDays(4));
        long id=branches.dispatch(first,transfer(1,0,a,2),owner);
        var item=branches.plan(14,owner).items().stream().filter(x->x.id()==first).findFirst().orElseThrow();
        assertEquals(2,item.inTransit());assertEquals(0,item.stock());assertEquals(2,item.reorder());
        assertEquals(15,item.knownDays());assertEquals(11,item.emptyDays());
        db.update("INSERT INTO inventory_daily VALUES(false,?,?,0),(false,?,?,5)",first,today.minusDays(40),first,today.minusDays(28));
        transit.receive(id,new Transit.Receipt(2,1,false,""),owner);
        var next=branches.plan(14,owner).items().stream().filter(x->x.id()==first).findFirst().orElseThrow();
        assertEquals(1,next.inTransit());assertEquals(1,next.stock());assertEquals(2,next.reorder());
        assertEquals(28,next.knownDays());assertEquals(11,next.emptyDays());
        assertEquals(1,db.queryForObject("SELECT units FROM inventory_daily WHERE live=false AND offer=? AND stock_day=?",Integer.class,first,today));
    }

    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void onlyOneReceiverCanCreditTheSameShipment() throws Exception {
        long a=counter("Quầy thử "+UUID.randomUUID());
        long id=branches.dispatch(first,transfer(0,0,a,2),owner);
        var barrier=new CyclicBarrier(2);
        Callable<Integer> attempt=()->{
            barrier.await(5,TimeUnit.SECONDS);
            try{transit.receive(id,new Transit.Receipt(2,1,false,""),owner);return 1;}
            catch(Problem e){assertEquals(409,e.status);return 0;}
        };
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var left=pool.submit(attempt);var right=pool.submit(attempt);
            assertEquals(1,left.get(10,TimeUnit.SECONDS)+right.get(10,TimeUnit.SECONDS));
            assertEquals(1,units(a));assertEquals(1,stock(first));
        }finally{
            db.update("DELETE FROM branch_receipts WHERE transfer_id=?",id);
            db.update("DELETE FROM branch_transit WHERE transfer_id=?",id);
            db.update("DELETE FROM branch_transfers WHERE offer=?",first);
            db.update("DELETE FROM branch_stock WHERE offer=?",first);
            db.update("DELETE FROM pickup_locations WHERE id=?",a);
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }

    long counter(String name){
        pickupLocations.create(new PickupLocations.Settings(name,"12 Đường thử nghiệm, TP.HCM","9h–18h",true,0),owner);
        return db.queryForObject("SELECT id FROM pickup_locations WHERE name=?",Long.class,name);
    }
    int units(long id){
        return db.queryForObject("SELECT COALESCE(SUM(units),0) FROM branch_stock WHERE offer=? AND location_id=?",Integer.class,first,id);
    }
    Branches.Move transfer(int version,long from,long to,int qty){
        return new Branches.Move(version,from,to,qty,"Kiểm kê và bàn giao");
    }
    @Test void transfersKeepTheTotalAndRejectOldOrIneligibleMoves(){
        long a=counter("Điểm thử A"),b=counter("Điểm thử B");
        assertThrows(Problem.class,()->branches.stock(buyer));
        assertThrows(Problem.class,()->branches.transfer(first,transfer(0,0,a,1),buyer));
        assertThrows(Problem.class,()->branches.transfer(first,transfer(0,a,a,1),owner));
        assertThrows(Problem.class,()->branches.transfer(first,transfer(0,0,b,3),owner));
        branches.transfer(first,transfer(0,0,a,2),owner);
        assertEquals(409,assertThrows(Problem.class,()->branches.transfer(first,transfer(0,a,b,1),owner)).status);
        branches.transfer(first,transfer(1,a,b,1),owner);
        assertEquals(1,units(a));
        assertEquals(1,units(b));
        assertEquals(2,stock(first));
        branches.transfer(first,transfer(2,b,0,1),owner);
        assertEquals(0,units(b));
        assertEquals(2,stock(first));
        assertEquals(3,db.queryForObject("SELECT COUNT(*) FROM branch_transfers WHERE offer=?",Integer.class,first));
    }

    @Test void pickupConsumesLocalFirstAndCancellationRestoresItsSource() throws Exception {
        long a=counter("Quầy ưu tiên");
        branches.transfer(first,transfer(0,0,a,1),owner);
        var r=new Checkout.Request(UUID.randomUUID(),"Khách thử","0900000000","","","",false,List.of(item()),a,0);
        assertEquals(Boolean.TRUE,checkout.quote(r,buyer).getFirst().lines().getFirst().inStore());
        String code=checkout.checkout(r,buyer).getFirst();
        assertEquals(Boolean.FALSE,checkout.quote(r,buyer).getFirst().lines().getFirst().inStore());
        assertEquals(0,units(a));
        assertThrows(Problem.class,()->pickupLocations.update(a,new PickupLocations.Settings("Quầy ưu tiên","12 Đường thử nghiệm, TP.HCM","9h–18h",false,0),owner));
        assertEquals(1,stock(first));
        assertEquals(code,checkout.checkout(r,buyer).getFirst());
        var item=(Map<?,?>)((List<?>)orders.receipt(code,buyer).get("items")).getFirst();
        assertFalse(item.containsKey("sources"));
        var detail=(Map<?,?>)((List<?>)ticket(orders,owner,true,code).get("items")).getFirst();
        assertTrue(detail.get("sources").toString().contains("Quầy ưu tiên"));
        orders.transition(code,new Orders.Change("CANCELLED",""),buyer);
        assertEquals(1,units(a));
        assertEquals(2,stock(first));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CANCELLED",""),buyer));
        assertEquals(1,units(a));
    }

    @Test void centralAndBranchQuantitiesSurviveFailedDelivery() throws Exception {
        long a=counter("Quầy giao hàng");
        branches.transfer(first,transfer(0,0,a,1),owner);
        var r=request("",new Checkout.Item(first,2,10000000));
        assertNull(checkout.quote(r,buyer).getFirst().lines().getFirst().inStore());
        String code=checkout.checkout(r,buyer).getFirst();
        assertEquals(0,units(a));assertEquals(0,stock(first));
        move(code,"CONFIRMED");move(code,"SHIPPING");move(code,"UNDELIVERED");
        assertEquals(1,units(a));assertEquals(2,stock(first));
        var next=buy();
        assertEquals(1,units(a));
        assertEquals(1,stock(first));
        deliver(next);
        assertEquals(1,units(a));
    }

    @Test void forecastOmitsInternalAndTrialOrdersAndOldSales() throws Exception {
        for(var category:List.of("internal","trial","old")){
            db.update("UPDATE offers SET stock=10 WHERE id=?",first);
            String code=buy();deliver(code);
            db.update("UPDATE orders SET delivered=NOW()-INTERVAL 3 DAY WHERE code=?",code);
            if(category.equals("internal"))db.update("INSERT INTO internal_orders(code) VALUES(?)",code);
            if(category.equals("trial"))db.update("INSERT INTO trial_orders(code,allocated,deposit_confirmed) VALUES(?,true,false)",code);
            if(category.equals("old"))db.update("UPDATE orders SET delivered=NOW()-INTERVAL 30 DAY WHERE code=?",code);
        }
        assertTrue(branches.plan(7,owner).items().stream().noneMatch(x->x.id()==first));
    }

    @Test void adjustmentsAndSpreadsheetRespectAssignedUnits(){
        long a=counter("Quầy kiểm kê");
        branches.transfer(first,transfer(0,0,a,2),owner);
        assertThrows(Problem.class,()->journal.adjust(first,new StockJournal.Adjustment(1,-1,"Xuất máy"),owner));
        assertThrows(Problem.class,()->catalog.save(new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,1,true,1,true),owner));
        var sheet=new InventoryImport.Sheet(List.of(row(2,first,"","1"),row(3,second,"","7")),true);
        assertEquals(1,imports.preview(sheet,owner).errors().size());
        assertEquals(1,imports.apply(sheet,owner).errors().size());
        assertEquals(3,stock(second));assertEquals(2,stock(first));
        assertThrows(Problem.class,()->pickupLocations.update(a,new PickupLocations.Settings("Quầy kiểm kê","12 Đường thử nghiệm, TP.HCM","9h–18h",false,0),owner));
    }

    @Test void forecastUsesFullVietnamDaysAndUnitsAndNeverOrders() throws Exception {
        assertThrows(Problem.class,()->branches.plan(14,buyer));
        assertThrows(Problem.class,()->branches.plan(0,owner));
        db.update("UPDATE offers SET stock=9 WHERE id=?",first);
        var code=checkout.checkout(request("",new Checkout.Item(first,8,10000000)),buyer).getFirst();
        deliver(code);
        assertTrue(branches.plan(14,owner).items().stream().noneMatch(x->x.id()==first));
        db.update("UPDATE orders SET delivered=NOW()-INTERVAL 2 DAY WHERE code=?",code);
        var suggestion=branches.plan(14,owner).items().stream().filter(x->x.id()==first).findFirst().orElseThrow();
        assertEquals(8,suggestion.sold());assertEquals(4,suggestion.demand());assertEquals(3,suggestion.reorder());
        assertEquals(1,stock(first));
        assertEquals(9,branches.plan(30,owner).items().stream().filter(x->x.id()==first).findFirst().orElseThrow().demand());
        db.update("UPDATE orders SET status='REFUNDED' WHERE code=?",code);
        assertTrue(branches.plan(14,owner).items().stream().noneMatch(x->x.id()==first));
    }

    @Test void providerContractsVerifyTrackingShopAndTime(){
        var client=new CarrierGateway("mock","72","mock","fixture");
        var ghn=new CarrierSync.Shipment("test","GHN","QA-123");
        var ghtk=new CarrierSync.Shipment("test","GHTK","Q1.42");
        assertEquals("online-gateway.ghn.vn",client.request(ghn).uri().getHost());
        assertEquals("72",client.request(ghn).headers().firstValue("ShopId").orElseThrow());
        assertEquals("fixture",client.request(ghtk).headers().firstValue("X-Client-Source").orElseThrow());
        String a="""
            {"code":200,"data":{"shop_id":72,"order_code":"QA-123","status":"delivered","updated_date":"2023-07-15T04:49:47Z"}}
            """;
        String b="""
            {"success":true,"order":{"label_id":"Q1.42","status":"5","status_text":"Đã giao hàng","modified":"2023-07-15 11:49:47"}}
            """;
        assertEquals(client.parse(ghn,a).eventAt(),client.parse(ghtk,b).eventAt());
        assertThrows(Problem.class,()->client.parse(ghn,a.replace("72","73")));
        assertThrows(Problem.class,()->client.parse(ghn,a.replace("2023-","2099-")));
        assertThrows(Problem.class,()->client.parse(ghtk,b.replace("2023-","2099-")));
        assertThrows(Problem.class,()->client.parse(ghtk,b.replace("Q1.42","ABC")));
        assertThrows(Problem.class,()->client.parse(ghtk,b.replace("true","false")));
    }

    @Test void carrierResultsAreIdempotentAndSeparateFromDeliveryAndRevenue() throws Exception {
        String code=buy();move(code,"CONFIRMED");
        orders.transition(code,new Orders.Change("SHIPPING","",new Orders.Dispatch(false,"Giao hàng nhanh",code,List.of(first))),owner);
        var client=mock(CarrierGateway.class);
        var service=new CarrierSync(db,accounts,shop,client,tx);
        assertEquals(403,assertThrows(Problem.class,()->service.sync(code,buyer)).status);
        assertEquals(503,assertThrows(Problem.class,()->service.sync(code,owner)).status);
        when(client.configured("GHN")).thenReturn(true);
        var result=new CarrierSync.Update("delivered","Đã giao cho khách",1000);
        when(client.lookup(any())).thenReturn(result,result,new CarrierSync.Update("delivering","Đang giao",900));
        service.sync(code,owner);service.sync(code,owner);
        assertThrows(Problem.class,()->service.sync(code,owner));
        when(client.lookup(any())).thenReturn(new CarrierSync.Update("delivering","Đang giao",1000));
        assertEquals(409,assertThrows(Problem.class,()->service.sync(code,owner)).status);
        var receipt=orders.receipt(code,buyer);
        assertEquals("Đã giao cho khách",receipt.get("carrierStatus"));
        assertEquals("SHIPPING",receipt.get("status"));assertEquals(1,stock(first));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM carrier_updates WHERE code=?",Integer.class,code));
        move(code,"DELIVERED");
        assertEquals(409,assertThrows(Problem.class,()->service.sync(code,owner)).status);
    }

    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void competingTransfersCannotAllocateTheSameDeviceTwice() throws Exception {
        long a=counter("Điểm thử "+UUID.randomUUID());
        var barrier=new CyclicBarrier(2);
        Callable<Integer> attempt=()->{
            barrier.await(5,TimeUnit.SECONDS);
            try{branches.transfer(first,transfer(0,0,a,2),owner);return 1;}
            catch(Problem e){assertEquals(409,e.status);return 0;}
        };
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var left=pool.submit(attempt);var right=pool.submit(attempt);
            assertEquals(1,left.get(10,TimeUnit.SECONDS)+right.get(10,TimeUnit.SECONDS));
            assertEquals(2,units(a));assertEquals(2,stock(first));
        }finally{
            db.update("DELETE FROM branch_transfers WHERE offer=?",first);
            db.update("DELETE FROM branch_stock WHERE offer=?",first);
            db.update("DELETE FROM pickup_locations WHERE id=?",a);
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }


    @Test void overviewSplitsBookingDeliveryAndReturnAcrossVietnamMonths() throws Exception {
        assertEquals(403,assertThrows(Problem.class,()->overview.report(null,null,buyer)).status);
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        assertEquals(403,assertThrows(Problem.class,()->overview.report(2004,1,other)).status);
        assertThrows(Problem.class,()->overview.report(2004,13,owner));
        assertThrows(Problem.class,()->overview.report(2999,1,owner));
        String code=buy();
        deliver(code);
        orders.transition(code,new Orders.Change("RETURN_REQUESTED","Sai màu"),buyer);
        move(code,"REFUNDED");
        long midnight=java.time.Instant.parse("2004-01-31T17:00:00Z").getEpochSecond();
        db.update("UPDATE orders SET discount=200000,shipping=50000,created=FROM_UNIXTIME(?),delivered=FROM_UNIXTIME(?) WHERE code=?",
            midnight-1,midnight,code);
        db.update("UPDATE order_events SET created=FROM_UNIXTIME(?) WHERE code=? AND status='REFUNDED'",midnight+29*86400,code);
        var february=overview.report(2004,2,owner).points();
        assertEquals(29,february.size());
        assertEquals(9800000,february.getFirst().revenue());
        assertEquals(1,february.getFirst().delivered());
        assertEquals(0,february.getFirst().orders());
        var year=overview.report(2004,null,owner).points();
        assertEquals(12,year.size());
        assertEquals(1,year.getFirst().orders());
        assertEquals(0,year.getFirst().revenue());
        assertEquals(9800000,year.get(1).sales());
        assertEquals(1,year.get(2).returns());
        assertEquals(-9800000,year.get(2).revenue());
        assertEquals(0,year.stream().mapToLong(Overview.Point::revenue).sum());
        db.update("INSERT INTO trial_orders(code,allocated,deposit_confirmed) VALUES(?,false,false)",code);
        assertEquals(0,overview.report(2004,null,owner).points().get(1).delivered());
        db.update("DELETE FROM trial_orders WHERE code=?",code);
        db.update("INSERT INTO internal_orders(code) VALUES(?)",code);
        assertEquals(0,overview.report(2004,null,owner).points().getFirst().orders());
    }

    @Test void overviewCarriesOnlyKnownClosingStockIncludingDaysWithoutOrders(){
        db.update("""
            INSERT INTO inventory_daily(live,offer,stock_day,units) VALUES
              (false,?,'2004-02-02',2),(false,?,'2004-02-02',6),(false,?,'2004-02-29',1),
              (false,?,'2004-04-01',0),(true,?,'2004-02-29',500)
            """,first,second,first,second,first);
        var months=overview.report(2004,null,owner).points();
        assertNull(months.getFirst().stock());
        assertEquals(7L,months.get(1).stock());
        assertEquals(7L,months.get(2).stock());
        assertEquals(1L,months.get(3).stock());
        var feb=overview.report(2004,2,owner).points();
        assertNull(feb.getFirst().stock());
        assertEquals(8L,feb.get(27).stock());
        assertEquals(7L,feb.getLast().stock());
        assertEquals(7L,overview.report(2004,3,owner).points().getLast().stock());
        assertEquals(1L,overview.report(2004,4,owner).points().getFirst().stock());
    }
    @Test void overviewTracksReceiptsExcelSalesAndCancellationsWithoutDoubleCounting() throws Exception {
        StockClosing.baseline(db,false);
        long total=db.queryForObject("SELECT SUM(stock) FROM offers WHERE seller=1",Long.class);
        var start=overview.report(null,null,owner).points().getLast();
        assertEquals(total,start.stock());
        journal.adjust(first,new StockJournal.Adjustment(0,1,"Nhập kiểm thử"),owner);
        assertEquals(total+1,overview.report(null,null,owner).points().getLast().stock());
        imports.apply(new InventoryImport.Sheet(List.of(row(2,first,"","7")),true),owner);
        assertEquals(total+5,overview.report(null,null,owner).points().getLast().stock());
        String code=buy();
        assertEquals(total+4,overview.report(null,null,owner).points().getLast().stock());
        orders.transition(code,new Orders.Change("CANCELLED",""),buyer);
        var end=overview.report(null,null,owner).points().getLast();
        assertEquals(total+5,end.stock());
        assertEquals(start.orders()+1,end.orders());
        assertEquals(start.cancelled()+1,end.cancelled());
        assertEquals(start.revenue(),end.revenue());
    }

    @SuppressWarnings("unchecked")
    int reserved(long id){
        var inventory=(Map<String,List<Map<String,Object>>>)catalog.inventory(owner);
        return inventory.get("offers").stream().filter(row->row.get("id").equals(id))
            .mapToInt(row->((Number)row.get("reserved")).intValue()).findFirst().orElseThrow();
    }
    @Test void colorPhotosAreSharedOnlyWithinOneModelAndFinish() throws Exception {
        var photo="https://images.example.test/device-blue.webp";
        var change=new Catalog.ColorImage(photo,null);
        db.update("""
            INSERT INTO offers(model,seller,color,storage,price,original,stock)
            SELECT model,seller,color,512,price,original,stock FROM offers WHERE id=?
            """,first);
        db.update("""
            INSERT INTO offers(model,seller,color,storage,price,original,stock)
            SELECT 2,seller,color,256,price,original,stock FROM offers WHERE id=?
            """,first);
        var before=db.queryForMap("SELECT * FROM offers WHERE id=?",first);
        var color=before.get("color");
        assertEquals(403,assertThrows(Problem.class,()->catalog.colorImage(first,change,buyer)).status);
        for(var bad:List.of("http://example.test/x.png","https://user@example.test/photo","https:///image.png","javascript:alert(1)"))
            assertEquals(400,assertThrows(Problem.class,()->catalog.colorImage(first,new Catalog.ColorImage(bad,null),owner)).status);
        catalog.colorImage(first,change,owner);
        assertEquals(before,db.queryForMap("SELECT * FROM offers WHERE id=?",first));
        var all=catalog.catalog().get("offers");
        var matches=all.stream().filter(row->photo.equals(row.get("colorImage"))).toList();
        assertEquals(2,matches.size());
        var photos=catalog.updates(true).photos();
        for(var match:matches)assertEquals(((Number)match.get("photoRevision")).longValue(),photos.get(match.get("id")).longValue());
        assertFalse(photos.containsKey(second));
        assertTrue(matches.stream().allMatch(row->row.get("model").equals(before.get("model"))&&color.equals(row.get("color"))));
        var sibling=matches.stream().map(row->(Long)row.get("id")).filter(id->id!=first).findFirst().orElseThrow();
        assertEquals(409,assertThrows(Problem.class,()->catalog.colorImage(sibling,change,owner)).status);
        var code=buy();
        for(var order:List.of(ticket(orders,buyer,false,code),ticket(orders,owner,true,code))){
            var item=(Map<?,?>)((List<?>)order.get("items")).getFirst();
            assertEquals(color,item.get("color"));
            assertEquals(photo,item.get("colorImage"));
        }
        catalog.colorImage(sibling,new Catalog.ColorImage("",photo),owner);
        assertTrue(catalog.catalog().get("offers").stream().noneMatch(row->photo.equals(row.get("colorImage"))));
        assertFalse(catalog.updates(true).photos().containsKey(first));
    }

    @Test void adjustmentsRespectPermissionsVersionsAndAvailableUnits(){
        var receive=new StockJournal.Adjustment(0,5,"Nhập lô mới");
        assertThrows(Problem.class,()->journal.adjust(first,receive,buyer));
        assertThrows(Problem.class,()->journal.history(first,buyer));
        assertThrows(Problem.class,()->new StockJournal(db,accounts,new Storefront(db,accounts,true)).adjust(first,receive,owner));
        accounts.assign(new Accounts.Assignment("other@fixture.test","INVENTORY"),owner);
        journal.adjust(first,receive,other);
        assertEquals(409,assertThrows(Problem.class,()->journal.adjust(first,receive,other)).status);
        for(int delta:List.of(-8,0,100000))
            assertThrows(Problem.class,()->journal.adjust(first,new StockJournal.Adjustment(1,delta,"Kiểm kê"),other));
        assertThrows(Problem.class,()->journal.adjust(first,new StockJournal.Adjustment(1,-1," "),owner));
        assertEquals(7,stock(first));
        journal.adjust(first,new StockJournal.Adjustment(1,-2,"Máy trưng bày"),owner);
        assertEquals(5,stock(first));
        var log=journal.history(first,other);
        assertEquals(List.of("OUT","IN"),log.stream().map(x->x.get("kind")).toList());
        assertEquals("Khách khác",log.getLast().get("operatorName"));
        imports.apply(new InventoryImport.Sheet(List.of(row(2,first,"","8")),true),owner);
        assertEquals(8,stock(first));
        assertTrue(journal.history(first,owner).stream().anyMatch(x->"EXCEL".equals(x.get("kind"))));
    }
    @Test void onlyUnshippedOrdersHoldUnitsAndNotesStayInternal() throws Exception {
        String code=buy();
        assertEquals(1,reserved(first));
        assertEquals(1,stock(first));
        var note=new Orders.Note("Khách hẹn giao buổi sáng");
        assertThrows(Problem.class,()->orders.note(code,note,buyer));
        assertEquals(404,assertThrows(Problem.class,()->orders.note("missing",note,owner)).status);
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        assertThrows(Problem.class,()->orders.note(code,new Orders.Note(" "),other));
        orders.note(code,note,other);
        var desk=ticket(orders,owner,true,code);
        assertTrue(desk.get("staffNotes").toString().contains(note.body()));
        var receipt=orders.receipt(code,buyer);
        assertFalse(receipt.containsKey("staffNotes"));
        assertFalse(receipt.containsKey("holdsStock"));
        assertFalse(receipt.toString().contains(note.body()));
        move(code,"CONFIRMED");
        assertEquals(1,reserved(first));
        move(code,"SHIPPING");
        assertEquals(0,reserved(first));
        assertEquals(1,stock(first));
        String cancelled=buy();
        assertEquals(1,reserved(first));
        orders.transition(cancelled,new Orders.Change("CANCELLED",""),buyer);
        assertEquals(0,reserved(first));
        assertEquals(1,stock(first));
    }

    private CustomerOrderImport prepareImport(){
        db.update("UPDATE store_profile SET taking_orders=true WHERE id=1");
        db.update("UPDATE offers SET stock=GREATEST(stock,5)");
        for(String area:List.of("Bến Thành","Hoàn Kiếm","Hải Châu"))
            db.update("INSERT IGNORE INTO pickup_locations(name,address,hours,active) VALUES(?,?,'Theo lịch hẹn',true)",
                "Quầy "+area,"Khu vực "+area);
        new ArchivedScenarios(db).seed();
        String key=db.queryForObject("SELECT SHA2(CONCAT('mobigo/qa-purchases/',LOWER(email)),256) FROM accounts WHERE id=4",String.class);
        return new CustomerOrderImport(db,key);
    }
    private CustomerOrderImport linkPurchases(){
        var upgrade=prepareImport();
        upgrade.run();
        return upgrade;
    }

    private Map<String,Object> ticket(Orders desk,MockHttpSession who,boolean staff,String code){
        return desk.list(staff,who).stream().filter(o->o.get("code").equals(code)).findFirst().orElseThrow();
    }
    private String trial(String status,boolean pickup){
        return db.queryForObject("""
            SELECT o.code FROM orders o JOIN trial_orders t ON t.code=o.code
            LEFT JOIN order_pickups k ON k.code=o.code
            WHERE o.status=? AND (k.code IS NOT NULL)=? ORDER BY o.code LIMIT 1
            """,String.class,status,pickup);
    }
    private int trialBalance(String code){
        return db.queryForObject("SELECT SUM(o.stock) FROM offers o JOIN order_lines l ON o.id=l.offer WHERE l.code=?",Integer.class,code);
    }
    private int units(String code){
        return db.queryForObject("SELECT SUM(qty) FROM order_lines WHERE code=?",Integer.class,code);
    }
    @Test void importDoesNotReservePartialOrdersOrRefillOnRestart(){
        var upgrade=prepareImport();
        String code=db.queryForObject("""
            SELECT l.code FROM practice_lines l JOIN practice_events e ON e.code=l.code
            WHERE e.step_no=(SELECT MAX(x.step_no) FROM practice_events x WHERE x.code=l.code)
            AND e.status IN ('NEW','CONFIRMED','SHIPPING','READY_FOR_PICKUP')
            GROUP BY l.code HAVING COUNT(*)>1 LIMIT 1
            """,String.class);
        long unavailable=db.queryForObject("SELECT MAX(offer) FROM practice_lines WHERE code=?",Long.class,code);
        db.update("UPDATE offers SET stock=0 WHERE id=?",unavailable);
        int before=db.queryForObject("SELECT SUM(stock) FROM offers",Integer.class);
        upgrade.run();
        assertEquals("CANCELLED",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,code));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM trial_orders WHERE code=? AND allocated",Integer.class,code));
        int held=db.queryForObject("SELECT SUM(qty) FROM order_lines l JOIN trial_orders t ON t.code=l.code WHERE allocated",Integer.class);
        assertEquals(before-held,db.queryForObject("SELECT SUM(stock) FROM offers",Integer.class));
        db.update("UPDATE offers SET stock=10 WHERE id=?",unavailable);
        upgrade.run();
        assertEquals(10,db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,unavailable));
        assertEquals("CANCELLED",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,code));
    }
    @Test void archivedOrdersBecomeSharedPurchasesExactlyOnce(){
        var live=releaseShop();
        var desk=new Orders(db,accounts,warranties,tx,live);
        var starting=desk.list(false,other);
        db.update("UPDATE offers SET stock=GREATEST(stock,5)");
        int stock=db.queryForObject("SELECT SUM(stock) FROM offers",Integer.class);
        new ArchivedScenarios(db).seed();
        new CustomerOrderImport(db,"unknown").run();
        assertFalse(CustomerOrderImport.ready(db));
        assertEquals(stock,db.queryForObject("SELECT SUM(stock) FROM offers",Integer.class));
        var upgrade=linkPurchases();
        upgrade.run();
        assertTrue(CustomerOrderImport.ready(db));
        var visible=desk.list(false,buyer).stream().filter(o->o.get("code").toString().startsWith("GL-")).toList();
        assertEquals(48,visible.size());
        assertEquals(24,visible.stream().filter(o->o.get("pickupName")!=null).count());
        assertEquals(14,visible.stream().map(o->o.get("status")).distinct().count());
        assertEquals(48,desk.list(true,owner).stream().filter(o->o.get("code").toString().startsWith("GL-")).count());
        assertEquals(24,db.queryForObject("SELECT SUM(qty) FROM order_lines l JOIN trial_orders t ON l.code=t.code WHERE allocated",Integer.class));
        assertEquals(stock-24,db.queryForObject("SELECT SUM(stock) FROM offers",Integer.class));
        assertEquals(starting,desk.list(false,other));
        assertEquals(403,assertThrows(Problem.class,()->desk.list(true,other)).status);
        for(var o:visible){
            var events=(List<?>)o.get("events");
            assertFalse(events.isEmpty());
            assertEquals(o.get("status"),((Map<?,?>)events.getLast()).get("status"));
        }
        assertEquals(0,db.queryForObject("""
            SELECT COUNT(*) FROM orders o JOIN trial_orders x ON x.code=o.code
            JOIN payos_payments p ON o.buyer=p.buyer AND o.token=p.token
            """,Integer.class));
    }
    @Test void staffAndCustomerShareEventsAndReversals(){
        linkPurchases();
        var desk=new Orders(db,accounts,warranties,tx,releaseShop());
        String code=trial("NEW",true);
        var confirm=new Orders.Change("CONFIRMED","");
        assertEquals(403,assertThrows(Problem.class,()->desk.transition(code,confirm,other)).status);
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        int afterHold=trialBalance(code);
        desk.transition(code,confirm,other);
        assertEquals("CONFIRMED",ticket(desk,buyer,false,code).get("status"));
        desk.transition(code,new Orders.Change("READY_FOR_PICKUP","Quầy nhận máy số 1, tầng trệt"),owner);
        assertEquals("READY_FOR_PICKUP",ticket(desk,buyer,false,code).get("status"));
        assertEquals(afterHold,trialBalance(code));
        var cancel=new Orders.Change("CANCELLED","Đổi thời gian nhận");
        desk.transition(code,cancel,buyer);
        assertEquals("CANCELLED",ticket(desk,other,true,code).get("status"));
        assertEquals(409,assertThrows(Problem.class,()->desk.transition(code,cancel,owner)).status);
        assertEquals(afterHold+units(code),trialBalance(code));
        String shipping=trial("SHIPPING",false);
        int prior=trialBalance(shipping);
        desk.transition(shipping,new Orders.Change("UNDELIVERED","Không liên hệ được"),other);
        assertEquals(prior+units(shipping),trialBalance(shipping));
        assertEquals(true,ticket(desk,buyer,false,shipping).get("refundDue"));
        desk.transition(shipping,new Orders.Change("REFUNDED","Hoàn cọc thử"),owner);
        assertEquals(prior+units(shipping),trialBalance(shipping));
        String historical=trial("RETURN_REQUESTED",true);
        int opening=trialBalance(historical);
        desk.transition(historical,new Orders.Change("REFUNDED","Nhận máy cũ"),owner);
        assertEquals(opening,trialBalance(historical));
    }
    @Test void testBuyerCanExerciseDepositsButCannotUseRealPaymentOrPublishReviews(){
        linkPurchases();
        var live=releaseShop();
        var desk=new Orders(db,accounts,warranties,tx,live);
        String code=trial("AWAITING_STOCK",false);
        int held=trialBalance(code);
        desk.transition(code,new Orders.Change("DEPOSIT_READY",""),owner);
        assertEquals(409,assertThrows(Problem.class,()->payments.link(code,buyer)).status);
        assertEquals("RESERVED",ticket(desk,buyer,false,code).get("payment"));
        var begin=new Orders.Change("AWAITING_PAYMENT","");
        assertThrows(Problem.class,()->desk.transition(code,begin,owner));
        desk.transition(code,begin,buyer);
        assertEquals("PENDING",ticket(desk,owner,true,code).get("payment"));
        desk.transition(code,new Orders.Change("NEW",""),buyer);
        assertEquals("DEPOSIT_PAID",ticket(desk,owner,true,code).get("payment"));
        assertThrows(Problem.class,()->desk.transition(code,new Orders.Change("CANCELLED","Không nhận"),owner));
        desk.transition(code,new Orders.Change("CANCEL_REQUESTED","Đổi máy"),buyer);
        desk.transition(code,new Orders.Change("REFUNDED","Hoàn cọc thử"),owner);
        assertEquals(held+units(code),trialBalance(code));
        String delivered=trial("DELIVERED",true);
        assertEquals(409,assertThrows(Problem.class,()->desk.review(delivered,new Orders.Review(first,5,"Rất tốt"),buyer)).status);
    }
    private Storefront releaseShop(){
        var store=new Storefront(db,accounts,true);
        org.springframework.test.util.ReflectionTestUtils.setField(store,"releaseCatalog",true);
        return store;
    }
    @Test void publishOpeningPricesWithoutInventingStockOrReusingTrainingOrders(){
        var store=releaseShop();
        seed.seedSamples();
        db.update("UPDATE sample_inventory SET price=8200000 WHERE offer=?",first);
        seed.publishCatalog();
        db.update("UPDATE sample_inventory SET price=7300000 WHERE offer=?",first);
        seed.publishCatalog();
        assertFalse(store.samples(false));
        assertEquals(404,assertThrows(Problem.class,()->store.setSamples(new Storefront.SampleSettings(true),owner)).status);
        assertThrows(Problem.class,()->new InventoryImport(db,accounts,store).sampleHistory(owner));
        var publicCatalog=new Catalog(db,accounts,store);
        var offer=publicCatalog.catalog().get("offers").stream().filter(o->o.get("id").equals(first)).findFirst().orElseThrow();
        assertEquals(8200000L,((Number)offer.get("price")).longValue());
        assertNull(offer.get("sampleStock"));
        assertEquals(0,publicCatalog.availability(false).get(first));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM verified_offers WHERE offer=?",Integer.class,first));
        assertFalse(new Preorders(db,accounts,store).list(true,owner).stream().findAny().isPresent());
    }
    private Preorders.Request online(UUID id,String kind,List<Checkout.Item> items){
        return new Preorders.Request(id,kind,items,"Khách mua máy","0900000000","12 đường vào trung tâm",null,null,"");
    }
    private int intake(long offer){
        return db.queryForObject("SELECT available FROM online_inventory WHERE offer=?",Integer.class,offer);
    }
    @Test void onlinePickupUsesOnlyActiveAreasAndReleasesOnce(){
        var store=releaseShop();
        seed.publishCatalog();
        var points=new PickupLocations(db,accounts,store);
        var areas=points.list(false,true,buyer);
        assertEquals(3,areas.stream().filter(PickupLocations.Location::appointment).count());
        assertTrue(points.list(false,buyer).stream().noneMatch(PickupLocations.Location::appointment));
        var point=areas.stream().filter(PickupLocations.Location::appointment).findFirst().orElseThrow();
        var desk=new Preorders(db,accounts,store);
        int opening=intake(first);
        var items=List.of(new Checkout.Item(first,2,10000000));
        var req=new Preorders.Request(UUID.randomUUID(),"PICKUP",items,"Khách mua máy","0900000000","",point.id(),point.version(),"MOBI200");
        var receipt=desk.submit(req,buyer);
        assertEquals(receipt,desk.submit(req,buyer));
        assertEquals(opening-2,intake(first));
        points.update(point.id(),new PickupLocations.Settings(point.name(),point.address(),point.hours(),false,point.version()),owner);
        seed.publishCatalog();
        assertEquals(opening-2,intake(first));
        assertTrue(points.list(false,true,buyer).stream().noneMatch(p->p.id()==point.id()));
        assertThrows(Problem.class,()->desk.submit(new Preorders.Request(UUID.randomUUID(),"PICKUP",items,"Khách mua máy","0900000000","",point.id(),point.version(),""),buyer));
        var row=desk.list(true,owner).getFirst();
        assertEquals(point.address(),row.get("address"));
        assertEquals("MOBI200",row.get("coupon"));
        db.update("UPDATE online_orders SET expires=NOW()-INTERVAL 1 HOUR WHERE code=?",receipt.code());
        desk.expire();desk.expire();
        assertEquals(opening,intake(first));
        assertEquals("EXPIRED",desk.list(false,buyer).getFirst().get("status"));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM verified_locations WHERE location_id=?",Integer.class,point.id()));
    }
    @Test void limitedOnlineStockCannotOversellOrMoveMoney(){
        var store=releaseShop();
        seed.publishCatalog();
        var desk=new Preorders(db,accounts,store);
        db.update("UPDATE online_inventory SET available=1 WHERE offer=?",first);
        var request=online(UUID.randomUUID(),"DELIVERY",List.of(new Checkout.Item(first,1,10000000)));
        var receipt=desk.submit(request,buyer);
        assertEquals(0,intake(first));
        assertEquals("online:0",new Catalog(db,accounts,store).availability(true).get(first));
        assertThrows(Problem.class,()->desk.submit(online(UUID.randomUUID(),"DELIVERY",request.items()),other));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM payos_payments WHERE token=?",Integer.class,request.token().toString()));
        desk.decide(receipt.code(),new Preorders.Decision("CANCELLED",""),buyer);
        assertEquals(1,intake(first));
        assertThrows(Problem.class,()->desk.decide(receipt.code(),new Preorders.Decision("CANCELLED",""),buyer));
        assertEquals(1,intake(first));
    }
    @Test void editingIntakePreservesWaitingOrdersAndProtectsVerifiedStock(){
        var store=releaseShop();
        seed.publishCatalog();
        var desk=new Preorders(db,accounts,store);
        var onlineCatalog=new Catalog(db,accounts,store);
        var sale=desk.submit(online(UUID.randomUUID(),"DELIVERY",List.of(new Checkout.Item(first,2,10000000))),buyer);
        var change=new Catalog.OnlineLimit(0,7,9990000,true);
        assertThrows(Problem.class,()->onlineCatalog.limit(first,change,buyer));
        assertThrows(Problem.class,()->onlineCatalog.limit(first,new Catalog.OnlineLimit(0,1,9990000,true),owner));
        onlineCatalog.limit(first,change,owner);
        assertThrows(Problem.class,()->onlineCatalog.limit(first,change,owner));
        assertEquals(5,intake(first));
        assertEquals(2,stock(first));
        desk.decide(sale.code(),new Preorders.Decision("CANCELLED",""),buyer);
        seed.publishCatalog();
        assertEquals(7,intake(first));
        assertEquals(9990000L,db.queryForObject("SELECT price FROM listing_prices WHERE offer=?",Long.class,first));
        db.update("INSERT INTO verified_offers(offer) VALUES(?)",first);
        assertThrows(Problem.class,()->onlineCatalog.limit(first,new Catalog.OnlineLimit(1,9,9990000,true),owner));
    }
    @Test void preordersUseLiveAccountsPricesAndSalesPermissionsWithoutCharging(){
        var store=releaseShop();
        seed.publishCatalog();
        var desk=new Preorders(db,accounts,store);
        var items=List.of(new Checkout.Item(first,2,10000000),new Checkout.Item(second,1,9000000));
        int available=intake(first);
        var req=online(UUID.randomUUID(),"DELIVERY",items);
        assertThrows(Problem.class,()->desk.submit(req,owner));
        assertThrows(Problem.class,()->desk.submit(online(UUID.randomUUID(),"PICKUP",List.of(new Checkout.Item(first,1,10))),buyer));
        var receipt=desk.submit(req,buyer);
        assertEquals(receipt,desk.submit(req,buyer));
        assertThrows(Problem.class,()->desk.submit(online(req.token(),"PICKUP",items),buyer));
        assertEquals(2,stock(first));
        assertEquals(3,stock(second));
        assertTrue(desk.list(false,other).isEmpty());
        assertThrows(Problem.class,()->desk.list(true,other));
        var cancel=new Preorders.Decision("CANCELLED","");
        assertThrows(Problem.class,()->desk.decide(receipt.code(),cancel,other));
        var answer=new Preorders.Decision("REPLIED","Đã nhận thông tin.");
        assertThrows(Problem.class,()->desk.decide(receipt.code(),answer,buyer));
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        assertEquals(2,((List<?>)desk.list(true,other).getFirst().get("items")).size());
        assertEquals(available-2,intake(first));
        desk.decide(receipt.code(),answer,other);
        assertEquals(available,intake(first));
        assertThrows(Problem.class,()->desk.decide(receipt.code(),cancel,buyer));
        assertEquals(answer.reply(),desk.list(false,buyer).getFirst().get("reply"));
        var next=desk.submit(online(UUID.randomUUID(),"INSTALLMENT",items),buyer);
        desk.decide(next.code(),cancel,buyer);
        assertThrows(Problem.class,()->desk.decide(next.code(),answer,owner));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM orders WHERE code=?",Integer.class,receipt.code()));
    }

    InventoryImport.Row row(int line,long id,String price,String stock){
        return db.queryForObject("""
            SELECT m.name,o.color,o.version FROM offers o JOIN models m ON m.id=o.model WHERE o.id=?
            """,(r,n)->new InventoryImport.Row(line,""+id,r.getString(1),"256",r.getString(2),
                "Máy mới",r.getString(3),price,stock),id);
    }
    @Test void inventoryPreviewValidatesAllLinesAndProtectsConcurrentStock(){
        var live=new InventoryImport(db,accounts,new Storefront(db,accounts,true));
        var a=row(2,first,"7500000","0");
        var b=row(8,second,"8500000","21");
        var valid=new InventoryImport.Sheet(List.of(a,b),true);
        var preview=live.preview(valid,owner);
        assertEquals(2,preview.changes().size());
        assertNull(preview.changes().getFirst().previousPrice());
        assertNull(preview.importId());
        assertThrows(Problem.class,()->live.apply(new InventoryImport.Sheet(List.of(a),false),owner));
        for(var invalid:List.of(row(4,first,"8000000","4"),row(3,second,"","0"),
                row(8,second,"8500000","-1"),row(9,second,"=1000000","1"),row(10,second,"500000001","0"))){
            var result=live.apply(new InventoryImport.Sheet(List.of(a,invalid),true),owner);
            assertEquals(1,result.errors().size());
            assertNull(result.importId());
            assertEquals(2,db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,first));
        }
        db.update("UPDATE offers SET version=version+1,stock=stock-1 WHERE id=?",second);
        assertEquals(8,live.apply(valid,owner).errors().getFirst().line());
        assertEquals(2,db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,first));
        var done=live.apply(new InventoryImport.Sheet(List.of(a,row(8,second,"8500000","21")),true),owner);
        assertNotNull(done.importId());
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM inventory_changes WHERE import_id=?",Integer.class,done.importId()));
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM verified_offers WHERE offer IN (?,?)",Integer.class,first,second));
        assertEquals(0,db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,first));
        assertEquals(7500000,db.queryForObject("SELECT original FROM offers WHERE id=?",Integer.class,first));
        assertEquals(2,live.apply(valid,owner).errors().size());
        var partial=live.apply(new InventoryImport.Sheet(List.of(row(22,first,"","6"),row(11,second,"8500000","")),true),owner);
        assertEquals(1,partial.unchanged());
        assertEquals(7500000L,partial.changes().getFirst().price());
        assertEquals(6,db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,first));
    }
    private static final List<String> TEAM_EMAILS=List.of("stock@fixture.test","sales@fixture.test","care@fixture.test");
    private static final List<String> TEAM_JOBS=List.of("INVENTORY","SALES","SUPPORT");
    private static final List<String> TEAM_PASSWORDS=TEAM_JOBS.stream().map(r->UUID.randomUUID().toString()).toList();
    private static final List<String> TEAM_VERIFIERS=TEAM_PASSWORDS.stream().map(Accounts::hash).toList();
    private Accounts.User loginTeam(int slot,MockHttpServletRequest req){
        return accounts.login(new Accounts.Credentials(null,TEAM_EMAILS.get(slot),TEAM_PASSWORDS.get(slot)),req);
    }
    private void teamFixtures(){
        for(int i=0;i<3;i++){
            db.update("INSERT INTO accounts(name,email,password_hash) VALUES('Test',?,?)",TEAM_EMAILS.get(i),TEAM_VERIFIERS.get(i));
            long id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
            db.update("INSERT INTO managed_staff(account_id,job) VALUES(?,?)",id,TEAM_JOBS.get(i));
            db.update("INSERT INTO staff_assignments(account_id,job) VALUES(?,?)",id,TEAM_JOBS.get(i));
        }
    }
    @Test void grantingAPersonalAccountNeverMakesItStoreManaged(){
        db.update("INSERT INTO accounts(name,email,password_hash) VALUES('Test',?,?)",TEAM_EMAILS.getLast(),TEAM_VERIFIERS.getLast());
        accounts.assign(new Accounts.Assignment(TEAM_EMAILS.getLast(),"SUPPORT"),owner);
        var user=loginTeam(2,new MockHttpServletRequest());
        assertEquals("SUPPORT",user.role());
        assertEquals(user.email(),codes.destination(user.id(),user.email()));
        assertTrue(accounts.staff(owner).stream().anyMatch(s->s.email().equals(user.email())&&!s.managed()&&!s.locked()));
        accounts.assign(new Accounts.Assignment(user.email(),"BUYER"),owner);
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM managed_staff",Integer.class));
        assertEquals("BUYER",loginTeam(2,new MockHttpServletRequest()).role());
    }
    @Test void teamLoginsHaveExactlyOneJobAndNoAccessToTheOwnerDesk(){
        teamFixtures();
        assertEquals(3,accounts.staff(owner).stream().filter(r->r.managed()&&!r.locked()).count());
        assertTrue(accounts.current(owner).admin());
        for(int i=0;i<3;i++){
            var req=new MockHttpServletRequest();
            var user=loginTeam(i,req);
            assertEquals(TEAM_JOBS.get(i),user.role());
            assertEquals(i==0,user.inventory());
            assertEquals(i==1,user.sales());
            assertEquals(i==2,user.support());
            assertFalse(user.admin());
            assertThrows(Problem.class,()->accounts.staff(req.getSession()));
            assertThrows(Problem.class,()->accounts.assign(new Accounts.Assignment(user.email(),"BUYER"),req.getSession()));
            assertTrue(accounts.buyersForUpdate(user.email()).isEmpty());
            assertNull(codes.destination(user.id(),user.email()));
        }
    }
    @Test void lockingAnInternalLoginSurvivesRestartAndRetiresOldPasswordsAndSessions() throws Exception {
        teamFixtures();
        var req=new MockHttpServletRequest();
        var user=loginTeam(0,req);
        var email=user.email();
        assertThrows(Problem.class,()->accounts.assign(new Accounts.Assignment(email,"SALES"),owner));
        accounts.assign(new Accounts.Assignment(email,"BUYER"),owner);
        seed.run(null);
        assertThrows(Problem.class,()->accounts.current(req.getSession()));
        assertThrows(Problem.class,()->loginTeam(0,new MockHttpServletRequest()));
        assertTrue(accounts.buyersForUpdate(email).isEmpty());
        assertTrue(accounts.staff(owner).stream().anyMatch(r->email.equals(r.email())&&r.locked()&&r.managed()));
        accounts.assign(new Accounts.Assignment(email,"INVENTORY"),owner);
        assertThrows(Problem.class,()->accounts.current(req.getSession()));
        assertThrows(Problem.class,()->loginTeam(0,new MockHttpServletRequest()));
        assertEquals("SALES",loginTeam(1,new MockHttpServletRequest()).role());
    }
    @Test void onlyStoreManagedAddressesRouteRecoveryToTheOwner() throws Exception {
        teamFixtures();
        var mail=new EmailCodes(db,tx,"","","test-only-secret-for-local-capture-of-password-codes","owner@fixture.test","target/test-mail");
        var auth=new Accounts(db,mail);
        var user=loginTeam(2,new MockHttpServletRequest());
        assertEquals("owner@fixture.test",mail.destination(user.id(),user.email()));
        assertEquals("other@fixture.test",mail.destination(accounts.current(other).id(),"other@fixture.test"));
        var req=new MockHttpServletRequest();
        auth.requestCode(new Accounts.EmailCode(EmailCodes.Purpose.RESET,user.email()),req);
        String code=capturedCode(EmailCodes.Purpose.RESET,user.email());
        String next=UUID.randomUUID().toString();
        auth.reset(new Accounts.Reset(user.email(),code,next),req);
        seed.run(null);
        assertThrows(Problem.class,()->loginTeam(2,new MockHttpServletRequest()));
        assertEquals("SUPPORT",auth.login(new Accounts.Credentials(null,user.email(),next),req).role());
    }
    @Test void staffPermissionsAreScopedAndRevocationIsImmediate(){
        var sheet=new InventoryImport.Sheet(List.of(row(2,first,"9000000","11")),true);
        var warehouse=new Accounts.Assignment("other@fixture.test","INVENTORY");
        assertThrows(Problem.class,()->accounts.assign(warehouse,other));
        assertThrows(Problem.class,()->accounts.assign(new Accounts.Assignment("other@fixture.test","ADMIN"),owner));
        assertThrows(Problem.class,()->accounts.assign(new Accounts.Assignment("admin@mobigo.vn","SALES"),owner));
        assertThrows(Problem.class,()->imports.apply(sheet,buyer));
        accounts.assign(warehouse,owner);
        assertFalse(accounts.staff(owner).isEmpty());
        assertThrows(Problem.class,()->orders.list(true,other));
        assertThrows(Problem.class,()->warranties.list(true,other));
        assertThrows(Problem.class,()->accounts.staff(other));
        assertThrows(Problem.class,()->accounts.assign(warehouse,other));
        assertNotNull(catalog.inventory(other));
        assertNotNull(imports.apply(sheet,other).importId());
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        assertNotNull(orders.list(true,other));
        assertThrows(Problem.class,()->imports.preview(sheet,other));
        assertThrows(Problem.class,()->catalog.inventory(other));
        accounts.assign(new Accounts.Assignment("other@fixture.test","SUPPORT"),owner);
        assertNotNull(warranties.list(true,other));
        assertThrows(Problem.class,()->orders.list(true,other));
        accounts.assign(new Accounts.Assignment("other@fixture.test","BUYER"),owner);
        assertEquals("BUYER",accounts.current(other).role());
        assertThrows(Problem.class,()->warranties.list(true,other));
    }

    private SampleOrders sharedSamples() {
        var live=new Storefront(db,accounts,true);
        db.update("UPDATE store_profile SET taking_orders=false WHERE id=1");
        live.setSamples(new Storefront.SampleSettings(true),owner);
        seed.seedSamples();
        db.update("UPDATE sample_order_stock SET available=2 WHERE offer=?",first);
        return new SampleOrders(db,accounts,live,10);
    }
    private int sampleStock(){
        return db.queryForObject("SELECT available FROM sample_order_stock WHERE offer=?",Integer.class,first);
    }
    private InventoryImport.Row trainingRow(int line,long id,String price,String qty){
        var r=row(line,id,price,qty);
        int revision=db.queryForObject("SELECT COALESCE(MAX(revision),0) FROM sample_stock_revisions WHERE offer=?",Integer.class,id);
        return new InventoryImport.Row(line,r.id(),r.name(),r.storage(),r.color(),r.condition(),"sample-"+revision,price,qty);
    }
    @Test void staffExcelImportAndCustomerReservationsUseOneIsolatedSampleBalance(){
        var orders=sharedSamples();
        var live=new Storefront(db,accounts,true);
        var excel=new InventoryImport(db,accounts,live);
        var file=new InventoryImport.Sheet(List.of(trainingRow(2,first,"","8"),trainingRow(3,second,"8900000","0")),true);
        assertThrows(Problem.class,()->excel.previewSample(file,buyer));
        accounts.assign(new Accounts.Assignment("other@fixture.test","INVENTORY"),owner);
        assertEquals(2,excel.previewSample(file,other).changes().size());
        assertEquals(2,sampleStock());
        assertThrows(Problem.class,()->excel.applySample(new InventoryImport.Sheet(file.rows(),false),other));
        var result=excel.applySample(file,other);
        assertNotNull(result.importId());
        assertEquals(8,sampleStock());
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM sample_inventory_changes WHERE import_id=?",Integer.class,result.importId()));
        var history=excel.sampleHistory(owner).getFirst();
        assertEquals(result.importId(),history.get("id"));
        assertEquals(db.queryForObject("SELECT UNIX_TIMESTAMP(created_at)*1000 FROM sample_inventory_imports WHERE id=?",Long.class,result.importId()),
            ((Number)history.get("createdMs")).longValue());
        assertEquals(8900000L,db.queryForObject("SELECT price FROM sample_inventory WHERE offer=?",Long.class,second));
        var catalog=new Catalog(db,accounts,live);
        assertEquals(0,catalog.availability(false).get(second));
        assertEquals(8,catalog.availability(false).get(first));
        assertEquals(2,excel.applySample(file,other).errors().size());
        var stale=new InventoryImport.Sheet(List.of(trainingRow(2,first,"","12"),trainingRow(3,second,"","5")),true);
        assertEquals(2,excel.previewSample(stale,other).changes().size());
        var request=new SampleOrders.Request(UUID.randomUUID(),"pickup","sample-0",false,List.of(new Checkout.Item(first,2,10000000)));
        var code=orders.create(request,buyer).code();
        assertEquals(code,orders.create(request,buyer).code());
        assertEquals(6,sampleStock());
        assertEquals(1,excel.applySample(stale,other).errors().size());
        assertEquals(6,catalog.availability(false).get(first));
        assertEquals(0,catalog.availability(false).get(second));
        orders.transition(code,new SampleOrders.Change("CANCELLED"),buyer);
        assertEquals(8,sampleStock());
        assertNull(excel.applySample(stale,other).importId());
        seed.seedSamples();
        assertEquals(8,sampleStock());
        assertEquals(2,stock(first));
        assertEquals(3,stock(second));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM verified_offers WHERE offer IN (?,?)",Integer.class,first,second));
    }
    @Test void sampleSheetsCannotCrossLedgersOrOverrideConfirmedInventory(){
        sharedSamples();
        var live=new Storefront(db,accounts,true);
        var excel=new InventoryImport(db,accounts,live);
        var original=row(2,first,"12000000","7");
        var sample=trainingRow(2,first,"12000000","7");
        var testFile=new InventoryImport.Sheet(List.of(sample),true);
        var realFile=new InventoryImport.Sheet(List.of(original),true);
        assertNull(excel.apply(testFile,owner).importId());
        assertNull(excel.applySample(realFile,owner).importId());
        assertEquals(2,excel.applySample(new InventoryImport.Sheet(List.of(sample,sample,trainingRow(4,second,"","-1")),true),owner).errors().size());
        live.setSamples(new Storefront.SampleSettings(false),owner);
        assertEquals(409,assertThrows(Problem.class,()->excel.applySample(testFile,owner)).status);
        live.setSamples(new Storefront.SampleSettings(true),owner);
        var realId=excel.apply(realFile,owner).importId();
        assertNotNull(realId);
        assertEquals(db.queryForObject("SELECT UNIX_TIMESTAMP(created_at)*1000 FROM inventory_imports WHERE id=?",Long.class,realId),
            ((Number)excel.history(owner).getFirst().get("createdMs")).longValue());
        assertEquals(1,excel.applySample(testFile,owner).errors().size());
        assertEquals(7,stock(first));
        assertEquals(2,sampleStock());
        assertTrue(excel.sampleHistory(owner).isEmpty());
    }
    private SampleServices sampleServices(SampleOrders orders){
        return new SampleServices(db,accounts,new Storefront(db,accounts,true),orders);
    }
    private SampleServices.Change step(String status){
        return new SampleServices.Change(status,null,"Kết quả kiểm thử");
    }
    @Test void simulatedFinancingRequiresCustomerConsentAndReservesOnlyOnce(){
        var sales=sharedSamples();
        var desk=sampleServices(sales);
        var kind=SampleServices.Kind.installments;
        var request=new SampleServices.Request(UUID.randomUUID(),kind,null,first,10000000L,6,3000000,"");
        var id=desk.submit(request,buyer).get("id");
        assertEquals(id,desk.submit(request,buyer).get("id"));
        assertThrows(Problem.class,()->desk.submit(new SampleServices.Request(UUID.randomUUID(),kind,null,first,10000000L,6,3000000,""),buyer));
        assertTrue(desk.list(kind,false,other).isEmpty());
        assertThrows(Problem.class,()->desk.list(kind,true,other));
        assertThrows(Problem.class,()->desk.change(id,step("ORDERED"),owner));
        var quote=new SampleServices.Change("QUOTED",10200000L,"Tổng đã gồm phí");
        assertThrows(Problem.class,()->desk.change(id,quote,buyer));
        assertThrows(Problem.class,()->desk.change(id,new SampleServices.Change("QUOTED",9000000L,""),owner));
        desk.change(id,quote,owner);
        assertThrows(Problem.class,()->desk.change(id,step("ACCEPTED"),other));
        assertThrows(Problem.class,()->desk.change(id,step("ORDERED"),owner));
        desk.change(id,step("ACCEPTED"),buyer);
        assertEquals(2,sampleStock());
        desk.change(id,step("ORDERED"),owner);
        assertThrows(Problem.class,()->desk.change(id,step("ORDERED"),owner));
        assertEquals(1,sampleStock());
        assertEquals(2,stock(first));
        var order=sales.list(false,buyer).getFirst();
        assertEquals("financed",order.get("method"));
        assertEquals(0L,order.get("deposit"));
        var result=desk.list(kind,false,buyer).getFirst();
        assertEquals(order.get("code"),result.get("orderCode"));
        assertEquals(4,((List<?>)result.get("events")).size());
        assertEquals("ORDERED",result.get("status"));
        var code=(String)order.get("code");
        var actorSql="SELECT actor FROM sample_order_events WHERE code=? AND status='NEW'";
        assertEquals(Accounts.OWNER,db.queryForObject(actorSql,Long.class,code));
        assertEquals("Cửa hàng",((Map<?,?>)((List<?>)order.get("events")).getFirst()).get("actor"));
        db.update("UPDATE sample_order_events SET actor=4 WHERE code=? AND status='NEW'",code);
        var direct=sales.create(new SampleOrders.Request(UUID.randomUUID(),"home",null,false,
            List.of(new Checkout.Item(first,1,10000000))),buyer);
        sales.restoreInstallmentActors();
        sales.restoreInstallmentActors();
        assertEquals(Accounts.OWNER,db.queryForObject(actorSql,Long.class,code));
        assertEquals(4L,db.queryForObject(actorSql,Long.class,direct.code()));
        assertEquals(0,sampleStock());
    }
    @Test void simulatedTradeNeedsBothQuotesAndSeparateBuyerApprovals(){
        var desk=sampleServices(sharedSamples());
        var kind=SampleServices.Kind.trade;
        var request=new SampleServices.Request(UUID.randomUUID(),kind,null,first,10000000L,0,0,"Máy thử 128GB");
        var id=desk.submit(request,buyer).get("id");
        accounts.assign(new Accounts.Assignment("other@fixture.test","SUPPORT"),owner);
        var quote=new SampleServices.Change("QUOTED",3210000L,"Dự kiến");
        assertThrows(Problem.class,()->desk.change(id,quote,other));
        desk.change(id,quote,owner);
        assertThrows(Problem.class,()->desk.change(id,step("FINAL_ACCEPTED"),buyer));
        desk.change(id,step("INSPECTION_REQUESTED"),buyer);
        desk.change(id,new SampleServices.Change("FINAL_QUOTED",3000000L,"Sau kiểm tra"),owner);
        assertThrows(Problem.class,()->desk.change(id,step("CLOSED"),owner));
        desk.change(id,step("FINAL_ACCEPTED"),buyer);
        desk.change(id,step("CLOSED"),owner);
        var result=desk.list(kind,true,owner).getFirst();
        assertEquals(3000000L,result.get("amount"));
        assertEquals(6,((List<?>)result.get("events")).size());
        var next=desk.submit(new SampleServices.Request(UUID.randomUUID(),kind,null,first,10000000L,0,0,"Máy thử 256GB"),buyer);
        desk.change(next.get("id"),step("WITHDRAWN"),buyer);
        assertThrows(Problem.class,()->desk.change(next.get("id"),quote,owner));
        assertEquals(2,sampleStock());
    }
    @Test void sampleWarrantyAndInvoiceRequireDeliveredOwnedOrderAndRespectRevocation(){
        var sales=sharedSamples();
        var desk=sampleServices(sales);
        var code=sales.create(new SampleOrders.Request(UUID.randomUUID(),"home",null,false,
            List.of(new Checkout.Item(first,1,10000000))),buyer).code();
        var invoice=SampleServices.Kind.invoices;
        var warranty=SampleServices.Kind.warranty;
        var bill=new SampleServices.Request(UUID.randomUUID(),invoice,code,null,null,0,0,"");
        var repair=new SampleServices.Request(UUID.randomUUID(),warranty,code,first,null,0,0,"Loa bị rè");
        assertThrows(Problem.class,()->desk.submit(bill,buyer));
        assertThrows(Problem.class,()->desk.submit(repair,buyer));
        for(String s:List.of("CONFIRMED","SHIPPING","DELIVERED"))sales.transition(code,new SampleOrders.Change(s),owner);
        assertThrows(Problem.class,()->desk.submit(bill,other));
        assertThrows(Problem.class,()->desk.submit(repair,other));
        assertThrows(Problem.class,()->desk.submit(new SampleServices.Request(UUID.randomUUID(),warranty,code,second,null,0,0,"Loa bị rè"),buyer));
        var billId=desk.submit(bill,buyer).get("id");
        var id=desk.submit(repair,buyer).get("id");
        accounts.assign(new Accounts.Assignment("other@fixture.test","SUPPORT"),owner);
        assertThrows(Problem.class,()->desk.change(billId,step("ISSUED"),other));
        desk.change(billId,step("ISSUED"),owner);
        var issued=desk.list(invoice,false,buyer).getFirst();
        assertEquals("ISSUED",issued.get("status"));
        assertEquals(10000000L,issued.get("price"));
        assertEquals(1,((List<?>)issued.get("items")).size());
        assertThrows(Problem.class,()->desk.submit(new SampleServices.Request(UUID.randomUUID(),invoice,code,null,null,0,0,""),buyer));
        assertThrows(Problem.class,()->desk.submit(new SampleServices.Request(UUID.randomUUID(),warranty,code,first,null,0,0,"Loa bị rè"),buyer));
        assertEquals(1,desk.list(warranty,true,other).size());
        db.update("INSERT INTO staff_assignments(account_id,job) VALUES(4,'SUPPORT')");
        assertThrows(Problem.class,()->desk.change(id,step("RECEIVED"),buyer));
        desk.change(id,step("RECEIVED"),other);
        desk.change(id,step("SERVICING"),other);
        assertThrows(Problem.class,()->desk.change(id,new SampleServices.Change("READY",null,""),other));
        desk.change(id,step("READY"),other);
        accounts.assign(new Accounts.Assignment("other@fixture.test","BUYER"),owner);
        assertThrows(Problem.class,()->desk.change(id,step("CLOSED"),other));
        desk.change(id,step("CLOSED"),owner);
        assertEquals(5,((List<?>)desk.list(warranty,false,buyer).getFirst().get("events")).size());
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM order_invoices WHERE code=?",Integer.class,code));
        assertEquals(2,stock(first));
        new Storefront(db,accounts,true).setSamples(new Storefront.SampleSettings(false),owner);
        assertThrows(Problem.class,()->desk.submit(repair,buyer));
    }
    @Test void exampleOrdersAreStaffOnlyAndDoNotResetAfterRestart() {
        var samples=sharedSamples();
        samples.seedExamples();
        assertTrue(samples.list(false,buyer).isEmpty());
        assertTrue(samples.list(false,owner).isEmpty());
        var examples=samples.list(true,owner);
        assertEquals(2,examples.size());
        assertTrue(examples.stream().allMatch(o->"Khách minh họa".equals(o.get("customer"))));
        samples.transition("MAU-GIU-MAY",new SampleOrders.Change("CANCELLED"),owner);
        samples.transition("MAU-GIAO-NHANH",new SampleOrders.Change("SHIPPING"),owner);
        seed.seedSamples();
        samples.seedExamples();
        var rows=samples.list(true,owner);
        assertEquals(2,rows.size());
        assertTrue(rows.stream().anyMatch(o->"CANCELLED".equals(o.get("status"))));
        assertTrue(rows.stream().anyMatch(o->"SHIPPING".equals(o.get("status"))));
    }

    @Test void pendingPickupKeepsOriginalDeadlineAndExpiresBeforeHandover() {
        var s=sharedSamples();
        var lines=List.of(new Checkout.Item(first,1,10000000));
        for(int i=0;i<2;i++) {
            var code=s.create(new SampleOrders.Request(UUID.randomUUID(),"pickup","sample-0",false,lines),buyer).code();
            assertEquals(48,db.queryForObject("SELECT TIMESTAMPDIFF(HOUR,DATE_FORMAT(created,'%Y-%m-%d %H:%i:%s'),expires) FROM sample_orders WHERE code=?",Integer.class,code));
            if(i==1){
                db.update("UPDATE sample_orders SET created=NOW()-INTERVAL 1 HOUR,expires=NULL WHERE code=?",code);
                s.restoreHoldDeadlines();
                s.transition(code,new SampleOrders.Change("CONFIRMED"),owner);
                assertEquals(48,db.queryForObject("SELECT TIMESTAMPDIFF(HOUR,created,expires) FROM sample_orders WHERE code=?",Integer.class,code));
            }
            db.update("UPDATE sample_orders SET expires=NOW()-INTERVAL 1 MINUTE WHERE code=?",code);
            s.restoreHoldDeadlines();
            assertThrows(Problem.class,()->s.transition(code,new SampleOrders.Change("READY_FOR_PICKUP"),owner));
        }
        assertEquals(0,sampleStock());
        s.expire();s.expire();
        assertEquals(2,sampleStock());
        assertTrue(s.list(false,buyer).stream().allMatch(r->"EXPIRED".equals(r.get("status"))));
    }
    private String deliveredSample(SampleOrders s) {
        String code=s.create(new SampleOrders.Request(UUID.randomUUID(),"home",null,false,
            List.of(new Checkout.Item(first,1,10000000))),buyer).code();
        for(String status:List.of("CONFIRMED","SHIPPING","DELIVERED"))s.transition(code,new SampleOrders.Change(status),owner);
        return code;
    }
    @Test void sampleReturnRequiresInspectionAndOwnerDecisionBeforeRestockingOnce() {
        var s=sharedSamples();
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        var code=deliveredSample(s);
        var request=new SampleOrders.Change("RETURN_REQUESTED","Loa rè");
        var intake=new SampleOrders.Change("RETURN_RECEIVED","Đã nhận đủ máy");
        var refund=new SampleOrders.Change("REFUNDED","Hoàn mẫu");
        var restock=new SampleOrders.Change("RESTOCKED","Kiểm định đạt");
        assertEquals(List.of("RETURN_REQUESTED"),s.list(false,buyer).getFirst().get("actions"));
        assertThrows(Problem.class,()->s.transition(code,request,other));
        assertThrows(Problem.class,()->s.transition(code,new SampleOrders.Change("RETURN_REQUESTED"),buyer));
        s.transition(code,request,buyer);
        assertThrows(Problem.class,()->s.transition(code,refund,owner));
        assertThrows(Problem.class,()->s.transition(code,intake,buyer));
        s.transition(code,intake,other);
        assertEquals(403,assertThrows(Problem.class,()->s.transition(code,refund,other)).status);
        assertThrows(Problem.class,()->s.transition(code,restock,owner));
        s.transition(code,refund,owner);
        assertEquals(1,sampleStock());
        assertThrows(Problem.class,()->s.transition(code,restock,other));
        s.transition(code,restock,owner);
        assertThrows(Problem.class,()->s.transition(code,restock,owner));
        assertEquals(2,sampleStock());
        var events=(List<?>)s.list(false,buyer).getFirst().get("events");
        assertEquals("Kiểm định đạt",((Map<?,?>)events.getLast()).get("note"));
        assertEquals(8,events.size());
        var damaged=deliveredSample(s);
        s.transition(damaged,request,buyer);
        s.transition(damaged,intake,other);
        s.transition(damaged,refund,owner);
        s.transition(damaged,new SampleOrders.Change("QUARANTINED","Tách riêng máy lỗi"),owner);
        assertThrows(Problem.class,()->s.transition(damaged,restock,owner));
        assertEquals(1,sampleStock());
        assertEquals(2,stock(first));
    }
    @Test void sampleReturnsRespectDeliveryDateAndWarrantyEvenOnStaleRequests(){
        var s=sharedSamples();
        var desk=sampleServices(s);
        var code=deliveredSample(s);
        var request=new SampleOrders.Change("RETURN_REQUESTED","Giao nhầm màu");
        var repair=new SampleServices.Request(UUID.randomUUID(),SampleServices.Kind.warranty,code,first,null,0,0,"Kiểm tra loa");
        long id=desk.submit(repair,buyer).get("id");
        assertTrue((Boolean)s.list(false,buyer).getFirst().get("returnBlocked"));
        assertThrows(Problem.class,()->s.transition(code,request,buyer));
        desk.change(id,step("WITHDRAWN"),buyer);
        s.transition(code,request,buyer);
        var secondRepair=new SampleServices.Request(UUID.randomUUID(),SampleServices.Kind.warranty,code,first,null,0,0,"Kiểm tra pin");
        assertThrows(Problem.class,()->desk.submit(secondRepair,buyer));
        s.transition(code,new SampleOrders.Change("REJECTED","Đúng màu đã đặt"),owner);
        desk.submit(secondRepair,buyer);
        var old=deliveredSample(s);
        db.update("UPDATE sample_order_events SET created=NOW()-INTERVAL 8 DAY WHERE code=? AND status='DELIVERED'",old);
        assertThrows(Problem.class,()->s.transition(old,request,buyer));
        assertTrue(s.list(false,buyer).stream().allMatch(r->List.of().equals(r.get("actions"))));
        assertEquals(0,sampleStock());
    }
    @Test void sharedPickupIsPrivateIdempotentAndExpiresOnce() {
        var samples=sharedSamples();
        var lines=List.of(new Checkout.Item(first,2,10000000));
        var request=new SampleOrders.Request(UUID.randomUUID(),"pickup","sample-1",true,lines);
        assertEquals(401,assertThrows(Problem.class,()->samples.list(false,new MockHttpSession())).status);
        assertThrows(Problem.class,()->samples.create(request,owner));
        var receipt=samples.create(request,buyer);
        var code=receipt.code();
        assertEquals(receipt,samples.create(request,buyer));
        assertThrows(Problem.class,()->samples.create(new SampleOrders.Request(request.token(),"fast",null,true,lines),buyer));
        assertThrows(Problem.class,()->samples.create(new SampleOrders.Request(UUID.randomUUID(),"fast",null,true,lines),other));
        seed.seedSamples();
        assertEquals(0,sampleStock());
        assertEquals(2,stock(first));
        assertTrue(samples.list(false,other).isEmpty());
        assertThrows(Problem.class,()->samples.list(true,other));
        var confirm=new SampleOrders.Change("CONFIRMED");
        assertThrows(Problem.class,()->samples.transition(code,confirm,buyer));
        assertThrows(org.springframework.dao.EmptyResultDataAccessException.class,
            ()->samples.transition(code,new SampleOrders.Change("CANCELLED"),other));
        var record=samples.list(true,owner).getFirst();
        assertEquals(code,record.get("code"));
        assertEquals("MobiGo Hoàn Kiếm",record.get("pickupName"));
        assertEquals(19800000L,record.get("total"));
        assertEquals(0L,record.get("deposit"));
        for(String role:List.of("SUPPORT","INVENTORY")){
            accounts.assign(new Accounts.Assignment("other@fixture.test",role),owner);
            assertThrows(Problem.class,()->samples.list(true,other));
        }
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        assertEquals(code,samples.list(true,other).getFirst().get("code"));
        samples.transition(code,confirm,other);
        assertThrows(Problem.class,()->samples.transition(code,confirm,owner));
        assertThrows(Problem.class,()->samples.transition(code,new SampleOrders.Change("SHIPPING"),owner));
        samples.transition(code,new SampleOrders.Change("READY_FOR_PICKUP"),owner);
        var updated=samples.list(false,buyer).getFirst();
        assertEquals("READY_FOR_PICKUP",updated.get("status"));
        assertNotNull(updated.get("expiresMs"));
        assertEquals(3,((List<?>)updated.get("events")).size());
        db.update("UPDATE sample_orders SET expires=NOW()-INTERVAL 1 MINUTE WHERE code=?",code);
        assertThrows(Problem.class,()->samples.transition(code,new SampleOrders.Change("DELIVERED"),other));
        samples.expire();
        samples.expire();
        assertEquals(2,sampleStock());
        assertEquals("EXPIRED",samples.list(false,buyer).getFirst().get("status"));
        assertTrue(orders.list(true,owner).stream().noneMatch(o->code.equals(o.get("code"))));
    }

    @Test void buyerCanReleaseReadySamplePickupAndStockReturnsOnce() {
        var samples=sharedSamples();
        var request=new SampleOrders.Request(UUID.randomUUID(),"pickup","sample-1",true,
            List.of(new Checkout.Item(first,1,10000000)));
        var code=samples.create(request,buyer).code();
        var cancel=new SampleOrders.Change("CANCELLED");
        samples.transition(code,new SampleOrders.Change("CONFIRMED"),owner);
        assertThrows(Problem.class,()->samples.transition(code,cancel,buyer));
        samples.transition(code,new SampleOrders.Change("READY_FOR_PICKUP"),owner);
        assertEquals(List.of("CANCELLED"),samples.list(false,buyer).getFirst().get("actions"));
        assertEquals(1,sampleStock());
        samples.transition(code,cancel,buyer);
        var result=samples.list(true,owner).getFirst();
        assertEquals("CANCELLED",result.get("status"));
        assertNull(result.get("expiresMs"));
        assertThrows(Problem.class,()->samples.transition(code,cancel,buyer));
        assertThrows(Problem.class,()->samples.transition(code,new SampleOrders.Change("DELIVERED"),owner));
        samples.expire();
        assertEquals(2,sampleStock());
        assertEquals(2,stock(first));
    }

    @Test void deliveryUsesServerPricesAndNeverTouchesLiveStockOrPayments() {
        var samples=sharedSamples();
        var lines=List.of(new Checkout.Item(first,1,10000000));
        var order=new SampleOrders.Request(UUID.randomUUID(),"fast",null,true,lines);
        assertThrows(Problem.class,()->samples.create(new SampleOrders.Request(UUID.randomUUID(),"home",null,false,
            List.of(new Checkout.Item(first,1,1))),buyer));
        assertThrows(Problem.class,()->samples.create(new SampleOrders.Request(UUID.randomUUID(),"pickup","invalid",true,lines),buyer));
        var cancel=samples.create(order,buyer);
        samples.transition(cancel.code(),new SampleOrders.Change("CANCELLED"),buyer);
        assertThrows(Problem.class,()->samples.transition(cancel.code(),new SampleOrders.Change("CANCELLED"),owner));
        assertEquals(2,sampleStock());
        accounts.assign(new Accounts.Assignment("other@fixture.test","SALES"),owner);
        var code=samples.create(order,other).code();
        var row=samples.list(false,other).getFirst();
        assertEquals(9850000L,row.get("total"));
        assertEquals(985000L,row.get("deposit"));
        var confirm=new SampleOrders.Change("CONFIRMED");
        assertThrows(Problem.class,()->samples.transition(code,confirm,other));
        new Storefront(db,accounts,true).setSamples(new Storefront.SampleSettings(false),owner);
        assertThrows(Problem.class,()->samples.create(new SampleOrders.Request(UUID.randomUUID(),"home",null,true,lines),buyer));
        samples.transition(code,confirm,owner);
        samples.transition(code,new SampleOrders.Change("SHIPPING"),owner);
        samples.transition(code,new SampleOrders.Change("UNDELIVERED"),owner);
        assertEquals(2,sampleStock());
        assertEquals(2,stock(first));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM payos_payments WHERE token=?",Integer.class,order.token().toString()));
    }

    @Test void trainingDataCoversTheCatalogAndNeverActivatesSales() {
        var live=new Storefront(db,accounts,true);
        var liveCatalog=new Catalog(db,accounts,live);
        db.update("UPDATE store_profile SET taking_orders=false,version=0 WHERE id=1");
        assertThrows(Problem.class,()->live.setSamples(new Storefront.SampleSettings(true),buyer));
        live.setSamples(new Storefront.SampleSettings(true),owner);
        seed.seedSamples();
        seed.seedSamples();
        var rows=liveCatalog.catalog().get("offers");
        var visible=liveCatalog.availability(false);
        assertEquals(rows.size(),visible.size());
        for(var row:rows)assertEquals(((Number)Objects.requireNonNullElse(row.get("sampleStock"),row.get("stock"))).intValue(),
            visible.get(((Number)row.get("id")).longValue()));
        assertTrue(rows.size()>=476);
        assertTrue(rows.stream().allMatch(o->((Number)o.get("stock")).intValue()==0));
        assertTrue(rows.stream().filter(o->((Number)o.get("unverified")).intValue()==1)
            .allMatch(o->((Number)o.get("sampleStock")).intValue()>0&&((Number)o.get("samplePrice")).longValue()>0));
        assertEquals(2,stock(first));
        assertThrows(Problem.class,()->live.requireOpen(false));
        live.setSamples(new Storefront.SampleSettings(false),owner);
        assertTrue(liveCatalog.availability(false).values().stream().allMatch(n->n.equals(0)));
        assertTrue(liveCatalog.catalog().get("offers").stream().allMatch(o->o.get("samplePrice")==null));
        live.setSamples(new Storefront.SampleSettings(true),owner);
        liveCatalog.save(new Catalog.Offer(first,1,"Xanh",256,8500000,8500000,7,true,0,true),owner);
        seed.seedSamples();
        assertEquals(7,stock(first));
        var confirmed=liveCatalog.catalog().get("offers").stream()
            .filter(o->((Number)o.get("id")).longValue()==first).findFirst().orElseThrow();
        assertNull(confirmed.get("sampleStock"));
        assertEquals(0,liveCatalog.availability(false).get(first));
        assertEquals(8500000L,((Number)confirmed.get("price")).longValue());
        live.update(new Storefront.Business("MobiGo","","12 đường vào trung tâm",
            "0900000000","shop@example.org","Tiếp nhận bảo hành trực tiếp tại cửa hàng.",true,0),owner);
        assertThrows(Problem.class,()->live.setSamples(new Storefront.SampleSettings(true),owner));
        assertEquals(7,liveCatalog.availability(false).get(first));
        assertTrue(liveCatalog.catalog().get("offers").stream().allMatch(o->o.get("sampleStock")==null));
        db.update("UPDATE store_profile SET taking_orders=false WHERE id=1");
        assertFalse(live.samples(false));
    }

    @Test void releaseIsolatesHistoricalOrdersAndPointsButKeepsVerifiedSalesAndReconciliation() throws Exception {
        var store=releaseShop();
        var sales=new Orders(db,accounts,warranties,tx,store);
        var locations=new PickupLocations(db,accounts,store);
        String draft="Quầy "+UUID.randomUUID();
        locations.create(new PickupLocations.Settings(draft,"12 đường vào trung tâm","08:00–19:00",false,0),owner);
        assertTrue(locations.list(true,owner).stream().anyMatch(p->p.name().equals(draft)));
        assertTrue(locations.list(true,owner).stream().noneMatch(p->p.address().contains("mô phỏng")));
        var request=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","12 đường vào trung tâm",
            "","",false,List.of(new Checkout.Item(first,1,10000000)));
        String code=checkout.checkout(request,buyer).getFirst();
        assertTrue(sales.list(true,owner).stream().noneMatch(r->code.equals(r.get("code"))));
        assertTrue(sales.list(false,buyer).stream().noneMatch(r->code.equals(r.get("code"))));
        assertEquals(404,assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("CONFIRMED",""),owner)).status);
        assertEquals(404,assertThrows(Problem.class,()->new Invoices(db,accounts,gateway,store).detail(code,buyer)).status);
        db.update("INSERT INTO live_orders(code) VALUES(?)",code);
        assertTrue(sales.list(true,owner).stream().anyMatch(r->code.equals(r.get("code"))));
        assertTrue(sales.list(false,buyer).stream().anyMatch(r->code.equals(r.get("code"))));
        var online=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","12 đường vào trung tâm",
            "","",false,List.of(new Checkout.Item(second,1,9000000)));
        String pending=checkout.online(online,buyer).getFirst();
        assertTrue(sales.list(true,owner).stream().anyMatch(r->pending.equals(r.get("code"))));
    }
    @Test void stockLaunchPreservesBalancesAndInternalWorkNeverBecomesASale(){
        var store=releaseShop();
        seed.publishCatalog();
        seed.openStock();
        assertTrue(store.open(false));
        var sales=new Orders(db,accounts,warranties,tx,store);
        var catalog=new Catalog(db,accounts,store);
        assertTrue(catalog.catalog().get("offers").stream().allMatch(r->r.get("onlineStock")==null));
        var work=sales.list(true,owner).stream().filter(o->"INTERNAL".equals(o.get("payment"))).toList();
        assertEquals(4,work.size());
        var version=db.queryForObject("SELECT version FROM store_profile WHERE id=1",Integer.class);
        var pause=new Storefront.SalesSwitch(version,false);
        assertThrows(Problem.class,()->store.toggle(pause,buyer));
        store.toggle(pause,owner);
        seed.openStock();
        assertFalse(store.open(false));
        assertTrue(new PickupLocations(db,accounts,store).list(false,true,buyer).isEmpty());
        assertThrows(Problem.class,()->store.toggle(pause,owner));
        store.toggle(new Storefront.SalesSwitch(version+1,true),owner);
        assertTrue(store.open(false));
        assertTrue(sales.list(false,owner).stream().noneMatch(o->"INTERNAL".equals(o.get("payment"))));
        String code=(String)work.getFirst().get("code");
        long device=db.queryForObject("SELECT offer FROM order_lines WHERE code=?",Long.class,code);
        int held=stock(device);
        seed.publishCatalog();seed.openStock();
        assertEquals(held,stock(device));
        assertEquals(4,db.queryForObject("SELECT COUNT(*) FROM internal_orders",Integer.class));
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("DELIVERED",""),owner));
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("INTERNAL_CHECK",""),buyer));
        sales.transition(code,new Orders.Change("INTERNAL_CHECK",""),owner);
        sales.transition(code,new Orders.Change("INTERNAL_DONE",""),owner);
        assertEquals(held+1,stock(device));
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("INTERNAL_DONE",""),owner));
        assertEquals(held+1,stock(device));
        assertEquals(0,db.queryForObject("SELECT SUM(subtotal) FROM orders JOIN internal_orders USING(code)",Long.class));
    }

    @Test void liveStockReservationAtAppointmentRequiresFinalAddress() throws Exception {
        var store=releaseShop();
        seed.publishCatalog();seed.openStock();
        var sales=new Orders(db,accounts,warranties,tx,store);
        var point=new PickupLocations(db,accounts,store).list(false,buyer).stream()
            .filter(PickupLocations.Location::appointment).findFirst().orElseThrow();
        var production=new Checkout(db,accounts,gateway,invoices,store,10);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","","","",false,
            List.of(new Checkout.Item(first,1,10000000)),point.id(),point.version());
        int before=stock(first);
        var code=production.checkout(request,buyer).getFirst();
        assertEquals(code,production.checkout(request,buyer).getFirst());
        assertEquals(before-1,stock(first));
        assertEquals(before-1,new Catalog(db,accounts,store).availability(true).get(first));
        sales.transition(code,new Orders.Change("CONFIRMED",""),owner);
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("READY_FOR_PICKUP",""),owner));
        sales.transition(code,new Orders.Change("READY_FOR_PICKUP","12 đường vào trung tâm"),owner);
        assertEquals("12 đường vào trung tâm",sales.list(false,buyer).stream().filter(r->code.equals(r.get("code"))).findFirst().orElseThrow().get("address"));
        sales.transition(code,new Orders.Change("CANCELLED","Đổi máy"),buyer);
        assertEquals(before,stock(first));
    }

    @Test void deliveryLocksStockThenSalesReleasesDepositOnlyForTheBuyer() throws Exception {
        var store=releaseShop();
        seed.publishCatalog();seed.openStock();
        var sales=new Orders(db,accounts,warranties,tx,store);
        var production=new Checkout(db,accounts,gateway,invoices,store,10);
        var pay=new Payments(db,accounts,gateway,tx,null,store);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","12 đường vào trung tâm",
            "","MOBI200",false,List.of(new Checkout.Item(first,1,10000000)));
        int before=stock(first);
        String code=production.online(request,buyer).getFirst();
        assertEquals(before-1,stock(first));
        assertEquals("AWAITING_STOCK",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,code));
        assertThrows(Problem.class,()->pay.link(code,buyer));
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("DEPOSIT_READY",""),buyer));
        sales.transition(code,new Orders.Change("DEPOSIT_READY",""),owner);
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM payos_payments WHERE token=?",Integer.class,request.token().toString()));
        doReturn(new PayGateway.Link("stock-link","https://pay.payos.vn/web/stock-link")).when(gateway).create(anyLong(),eq(980000L),anyLong());
        assertEquals(pay.link(code,buyer),pay.link(code,buyer));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM payos_payments WHERE token=? AND amount=980000",Integer.class,request.token().toString()));
        assertEquals(0,db.queryForObject("SELECT COUNT(*) FROM deposit_holds WHERE code=?",Integer.class,code));
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("CANCELLED","Đổi máy"),buyer));
        assertEquals(before-1,stock(first));
    }

    @Test void openingBalanceDeliveryCanBeCancelledOnlyOnce() throws Exception {
        var store=releaseShop();
        seed.publishCatalog();seed.openStock();
        var sales=new Orders(db,accounts,warranties,tx,store);
        var production=new Checkout(db,accounts,gateway,invoices,store,10);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","12 đường vào trung tâm",
            "","",false,List.of(new Checkout.Item(first,1,10000000)));
        int before=stock(first);
        String code=production.online(request,buyer).getFirst();
        assertEquals(before-1,stock(first));
        sales.transition(code,new Orders.Change("CANCELLED","Đổi máy"),buyer);
        assertThrows(Problem.class,()->sales.transition(code,new Orders.Change("CANCELLED","Đổi máy"),owner));
        assertEquals(before,stock(first));
    }

    @Test void liveSalesNeedSellerAndPhysicalInventoryAndIgnoreOldRestocks() throws Exception {
        var live=new Storefront(db,accounts,true);
        var shopCatalog=new Catalog(db,accounts,live);
        var production=new Checkout(db,accounts,gateway,invoices,live,10);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách hàng","0912345678","12 đường vào trung tâm",
            "","",false,List.of(new Checkout.Item(first,1,10000000)));
        db.update("UPDATE store_profile SET taking_orders=false, version=0");
        var info=new Storefront.Business("Cửa hàng điện thoại","","12 đường vào trung tâm",
            "0900000000","shop@example.org","Tiếp nhận bảo hành trực tiếp tại cửa hàng.",true,0);
        assertThrows(Problem.class,()->live.update(info,buyer));
        assertEquals(409,assertThrows(Problem.class,()->production.online(request,buyer)).status);
        assertTrue(shopCatalog.catalog().get("offers").stream().allMatch(o->((Number)o.get("stock")).intValue()==0));
        live.update(info,owner);
        assertEquals(409,assertThrows(Problem.class,()->live.update(info,owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->production.online(request,buyer)).status);
        assertEquals(2,stock(first));
        String historical=checkout.checkout(request,buyer).getFirst();
        assertThrows(Problem.class,()->shopCatalog.save(new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,4,true,1,false),owner));
        shopCatalog.save(new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,4,true,1,true),owner);
        live.restock(historical);
        assertEquals(4,stock(first));
        String code=production.online(new Checkout.Request(UUID.randomUUID(),request.recipient(),request.phone(),request.address(),
            "","",false,request.items()),buyer).getFirst();
        assertEquals(3,stock(first));
        assertEquals(1000000L,db.queryForObject("SELECT amount FROM delivery_deposits WHERE code=?",Long.class,code));
        live.restock(code);
        assertEquals(4,stock(first));
        assertEquals(3,stock(second));
    }
    @Test void livePickupRequiresPublishedRealLocationAndStockInterestIsPrivate() {
        var live=new Storefront(db,accounts,true);
        var points=new PickupLocations(db,accounts,live);
        db.update("UPDATE store_profile SET taking_orders=true");
        assertThrows(Problem.class,()->points.create(new PickupLocations.Settings("Quầy hàng","Địa chỉ quầy (mô phỏng)","8h–19h",true,0),owner));
        String name="Quầy "+UUID.randomUUID();
        points.create(new PickupLocations.Settings(name,"12 đường vào trung tâm","8h–19h",true,0),owner);
        assertTrue(points.list(false,buyer).stream().anyMatch(p->p.name().equals(name)));
        assertTrue(points.list(false,buyer).stream().noneMatch(p->p.address().contains("mô phỏng")));
        live.interest(first,new Storefront.Interest(true),buyer);
        live.interest(first,new Storefront.Interest(true),buyer);
        assertEquals(1,live.requests(false,buyer).stream().filter(r->r.get("offer").equals(first)).count());
        assertThrows(Problem.class,()->live.requests(true,other));
        assertTrue(live.requests(true,owner).stream().noneMatch(r->r.containsKey("email")));
        live.interest(first,new Storefront.Interest(false),buyer);
        assertTrue(live.requests(false,buyer).stream().noneMatch(r->r.get("offer").equals(first)));
    }
    String loginVersion(long id){
        return db.queryForObject("SELECT LEFT(password_hash,32) FROM accounts WHERE id=?",String.class,id);
    }
    @Test void invoiceDetailsArePartOfCheckoutAndOnlyTheOwnerCanAttachAnIssuedInvoice() throws Exception {
        var details=new Invoices.Details("BUSINESS","Công ty Kiểm thử","invoice@fixture.test",
            "1234567890-001","12 đường Kiểm Thử, Thành phố Mẫu");
        UUID token=UUID.randomUUID();
        var items=List.of(new Checkout.Item(first,1,10000000));
        var request=new Checkout.Request(token,"Khách thử","0912345678","Số 1 đường Kiểm Thử",
            "","",false,items,null,null,details);
        String code=checkout.checkout(request,buyer).getFirst();
        assertEquals(List.of(code),checkout.checkout(request,buyer));
        var changed=new Checkout.Request(token,request.recipient(),request.phone(),request.address(),"","",false,items);
        assertEquals(409,assertThrows(Problem.class,()->checkout.checkout(changed,buyer)).status);
        assertEquals(details.taxCode(),invoices.detail(code,buyer).get("taxCode"));
        assertEquals(403,assertThrows(Problem.class,()->invoices.detail(code,other)).status);
        assertTrue(invoices.list(false,other).isEmpty());
        assertEquals(403,assertThrows(Problem.class,()->invoices.list(true,buyer)).status);
        var issued=new Invoices.Attachment(0,"HD-TEST01",java.time.LocalDate.of(2026,1,2),"https://invoice.fixture.test/receipt");
        assertEquals(403,assertThrows(Problem.class,()->invoices.attach(code,issued,buyer)).status);
        assertEquals(409,assertThrows(Problem.class,()->invoices.attach(code,issued,owner)).status);
        orders.transition(code,new Orders.Change("CONFIRMED",""),owner);
        move(code,"SHIPPING");
        orders.transition(code,new Orders.Change("DELIVERED",""),owner);
        var invalid=new Invoices.Attachment(0,"HD-TEST01",issued.issuedOn(),"https://invoice.fixture.test@other.test");
        assertEquals(400,assertThrows(Problem.class,()->invoices.attach(code,invalid,owner)).status);
        invoices.request(code,details,buyer);
        assertEquals(409,assertThrows(Problem.class,()->invoices.attach(code,issued,owner)).status);
        invoices.attach(code,new Invoices.Attachment(1,issued.invoiceNumber(),issued.issuedOn(),issued.lookupUrl()),owner);
        assertEquals(issued.lookupUrl(),invoices.detail(code,buyer).get("lookupUrl"));
        assertEquals("EXTERNAL",invoices.detail(code,buyer).get("source"));
        assertEquals(409,assertThrows(Problem.class,()->invoices.request(code,details,buyer)).status);
    }
    @Test void payosInvoiceSyncUsesThePaidLinkAndDownloadsOnlyForOrderParticipants() throws Exception {
        var details=new Invoices.Details("PERSONAL","Khách thử","invoice@fixture.test",null,null);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách thử","0912345678","Số 1 đường Kiểm Thử",
            "","",false,List.of(new Checkout.Item(first,1,10000000)),null,null,details);
        String code=checkout.online(request,buyer).getFirst();
        long payment=db.queryForObject("SELECT order_code FROM payos_payments WHERE buyer=4 AND token=?",Long.class,request.token().toString());
        db.update("UPDATE payos_payments SET link_id='INVOICE_TEST_LINK' WHERE order_code=?",payment);
        assertEquals(409,assertThrows(Problem.class,()->invoices.sync(code,new Invoices.Sync(0),owner)).status);
        payments.webhook(webhook(payment,10000000,"INVOICE_TEST_LINK"));
        assertEquals(403,assertThrows(Problem.class,()->invoices.sync(code,new Invoices.Sync(0),buyer)).status);
        doReturn(List.of(new PayGateway.IssuedInvoice("invoice-123","0000123",java.time.LocalDate.of(2026,1,2))))
            .when(gateway).issuedInvoices("INVOICE_TEST_LINK");
        invoices.sync(code,new Invoices.Sync(0),owner);
        assertEquals("PAYOS",invoices.detail(code,buyer).get("source"));
        assertEquals(403,assertThrows(Problem.class,()->invoices.download(code,other)).status);
        byte[] file="%PDF-1.7 test fixture".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        doReturn(file).when(gateway).invoicePdf("INVOICE_TEST_LINK","invoice-123");
        var pdf=invoices.download(code,buyer);
        assertArrayEquals(file,pdf.getBody());
        assertEquals(org.springframework.http.MediaType.APPLICATION_PDF,pdf.getHeaders().getContentType());
        assertTrue(pdf.getHeaders().getFirst("Content-Disposition").contains("attachment"));
    }
    @Test void installmentOnlyReservesStockAfterVerifiedSettlementAndIsNotCod() throws Exception {
        var form=new Installments.Request(UUID.randomUUID(),first,10000000,"FINANCE",6,2000000,
            "Khách thử","0912345678","Số 1 đường Kiểm Thử",null,null);
        var submitted=installments.submit(form,buyer);
        long id=submitted.get("id");
        assertEquals(submitted,installments.submit(form,buyer));
        assertTrue(installments.list(false,other).isEmpty());
        assertEquals(403,assertThrows(Problem.class,()->installments.list(true,other)).status);
        var terms=new Installments.Quote("Đối tác kiểm thử",6,2000000,1500000,1500000,100000,"Báo giá dùng trong môi trường thử.");
        assertEquals(403,assertThrows(Problem.class,()->installments.quote(id,terms,buyer)).status);
        installments.quote(id,terms,owner);
        assertEquals(11100000L,((Number)installments.list(false,buyer).getFirst().get("total")).longValue());
        var settlement=new Installments.Settlement(10000000,"SETTLE-TEST01");
        assertEquals(409,assertThrows(Problem.class,()->installments.settle(id,settlement,owner)).status);
        assertEquals(403,assertThrows(Problem.class,()->installments.choose(id,new Installments.Choice("ACCEPTED"),other)).status);
        installments.choose(id,new Installments.Choice("ACCEPTED"),buyer);
        assertEquals(2,stock(first));
        assertEquals(400,assertThrows(Problem.class,()->installments.settle(id,new Installments.Settlement(9900000,"WRONG"),owner)).status);
        db.update("UPDATE offers SET stock=0 WHERE id=?",first);
        assertEquals(409,assertThrows(Problem.class,()->installments.settle(id,settlement,owner)).status);
        db.update("UPDATE offers SET stock=2 WHERE id=?",first);
        var result=installments.settle(id,settlement,owner);
        assertEquals(result,installments.settle(id,settlement,owner));
        assertEquals(1,stock(first));
        String code=result.get("code");
        assertEquals("INSTALLMENT",orders.list(false,buyer).stream().filter(row->row.get("code").equals(code)).findFirst().orElseThrow().get("payment"));
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CANCELLED","Hủy thử"),buyer)).status);
        orders.transition(code,new Orders.Change("CONFIRMED",""),owner);
        move(code,"SHIPPING");
        orders.transition(code,new Orders.Change("UNDELIVERED","Đã nhận lại máy"),owner);
        orders.transition(code,new Orders.Change("REFUNDED","REF-TEST-INST"),owner);
        assertEquals(2,stock(first));
    }
    @Test void onlyOwnerCanEditCloseAndReopenOnePointAtATime() throws Exception {
        String a="MobiGo A "+UUID.randomUUID(), b="MobiGo B "+UUID.randomUUID();
        var point=new PickupLocations.Settings(a,"Quầy thử nghiệm A01","08:00–19:00",false,0);
        pickupLocations.create(point,owner);
        pickupLocations.create(new PickupLocations.Settings(b,"Quầy thử nghiệm B02","09:00–20:00",true,0),owner);
        var hidden=pickupLocations.list(true,owner).stream().filter(p->p.name().equals(a)).findFirst().orElseThrow();
        assertFalse(hidden.active());
        assertTrue(pickupLocations.list(false,buyer).stream().noneMatch(p->p.id()==hidden.id()));
        assertEquals(403,assertThrows(Problem.class,()->pickupLocations.list(true,buyer)).status);
        var open=new PickupLocations.Settings(a,"Quầy A01 đã cập nhật","09:00–21:00",true,hidden.version());
        assertEquals(403,assertThrows(Problem.class,()->pickupLocations.update(hidden.id(),open,buyer)).status);
        assertEquals(400,assertThrows(Problem.class,()->pickupLocations.update(hidden.id(),
            new PickupLocations.Settings(a,open.address(),open.hours(),true,null),owner)).status);
        assertEquals(400,assertThrows(Problem.class,()->pickupLocations.update(hidden.id(),
            new PickupLocations.Settings(a,open.address(),open.hours(),null,hidden.version()),owner)).status);
        pickupLocations.update(hidden.id(),open,owner);
        var current=pickupLocations.list(false,buyer).stream().filter(p->p.id()==hidden.id()).findFirst().orElseThrow();
        assertEquals(open.address(),current.address());
        assertEquals(open.hours(),current.hours());
        assertEquals(409,assertThrows(Problem.class,()->pickupLocations.update(hidden.id(),point,owner)).status);
        var request=new Checkout.Request(UUID.randomUUID(),"Khách thử","0912345678","","","",false,List.of(item()),current.id(),current.version());
        assertEquals(0,checkout.quote(request,buyer).getFirst().shipping());
        pickupLocations.update(current.id(),new PickupLocations.Settings(a,current.address(),current.hours(),false,current.version()),owner);
        var visible=pickupLocations.list(false,buyer);
        assertTrue(visible.stream().noneMatch(p->p.name().equals(a)));
        assertTrue(visible.stream().anyMatch(p->p.name().equals(b)));
        assertEquals(409,assertThrows(Problem.class,()->checkout.checkout(request,buyer)).status);
        var closed=pickupLocations.list(true,owner).stream().filter(p->p.id()==current.id()).findFirst().orElseThrow();
        pickupLocations.update(current.id(),new PickupLocations.Settings(a,closed.address(),closed.hours(),true,closed.version()),owner);
        assertTrue(pickupLocations.list(false,buyer).stream().anyMatch(p->p.id()==current.id()&&p.active()));
        assertEquals(409,assertThrows(Problem.class,()->checkout.checkout(request,buyer)).status);
        assertEquals(2,stock(first));
    }
    @Test void pickupUsesAnActiveLocationAndKeepsItsSnapshot() throws Exception {
        var settings=new PickupLocations.Settings("Điểm nhận kiểm thử","10 đường Kiểm Thử, Thành phố Mẫu","09:00–18:00",true,0);
        assertEquals(403,assertThrows(Problem.class,()->pickupLocations.create(settings,buyer)).status);
        pickupLocations.create(settings,owner);
        var location=pickupLocations.list(false,buyer).stream().filter(item->item.name().equals(settings.name())).findFirst().orElseThrow();
        var items=List.of(new Checkout.Item(first,1,10000000));
        var request=new Checkout.Request(UUID.randomUUID(),"Khách thử","0912345678",null,"","MOBI200",false,items,location.id(),location.version());
        assertEquals(9800000,checkout.quote(request,buyer).getFirst().total());
        assertEquals(0,checkout.quote(request,buyer).getFirst().shipping());
        String code=checkout.checkout(request,buyer).getFirst();
        pickupLocations.update(location.id(),new PickupLocations.Settings("Điểm đã đóng",settings.address(),"10:00–20:00",false,location.version()),owner);
        assertTrue(pickupLocations.list(false,buyer).stream().noneMatch(item->item.id()==location.id()));
        assertEquals(List.of(code),checkout.checkout(request,buyer));
        assertEquals(409,assertThrows(Problem.class,()->checkout.quote(request,buyer)).status);
        var order=orders.list(false,buyer).stream().filter(item->item.get("code").equals(code)).findFirst().orElseThrow();
        assertEquals(settings.address(),order.get("address"));
        assertEquals(settings.name(),order.get("pickupName"));
        assertEquals(settings.hours(),order.get("pickupHours"));
        var receipt=orders.receipt(code,buyer);
        assertEquals(order.get("items"),receipt.get("items"));
        assertEquals(9800000,((Number)receipt.get("total")).longValue());
        assertEquals(404,assertThrows(Problem.class,()->orders.receipt(code,other)).status);
        assertEquals(404,assertThrows(Problem.class,()->orders.receipt(code,owner)).status);
        assertEquals(404,assertThrows(Problem.class,()->orders.receipt("MGUNKNOWN",buyer)).status);
        orders.transition(code,new Orders.Change("CONFIRMED",""),owner);
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("SHIPPING",""),owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("READY_FOR_PICKUP",""),buyer)).status);
        orders.transition(code,new Orders.Change("READY_FOR_PICKUP",""),owner);
        orders.transition(code,new Orders.Change("DELIVERED",""),owner);
        assertEquals(1,stock(first));
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("DELIVERED",""),owner)).status);
    }
    @Test void paidPickupNoShowRestocksAndOnlyOwnerCanRecordRefund() throws Exception {
        var settings=new PickupLocations.Settings("Điểm nhận QR","11 đường Kiểm Thử, Thành phố Mẫu","09:00–18:00",true,0);
        pickupLocations.create(settings,owner);
        var location=pickupLocations.list(false,buyer).stream().filter(item->item.name().equals(settings.name())).findFirst().orElseThrow();
        var request=new Checkout.Request(UUID.randomUUID(),"Khách thử","0912345678",null,"","",false,
            List.of(new Checkout.Item(first,1,10000000)),location.id(),location.version());
        String code=checkout.online(request,buyer).getFirst();
        assertNull(orders.receipt(code,buyer).get("pickupExpires"));
        long payment=db.queryForObject("SELECT order_code FROM payos_payments WHERE buyer=4 AND token=?",Long.class,request.token().toString());
        db.update("UPDATE payos_payments SET link_id='PICKUP_TEST_LINK' WHERE order_code=?",payment);
        payments.webhook(webhook(payment,10000000,"PICKUP_TEST_LINK"));
        orders.transition(code,new Orders.Change("CONFIRMED",""),owner);
        orders.transition(code,new Orders.Change("READY_FOR_PICKUP",""),owner);
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CANCELLED","Không nhận"),buyer)).status);
        orders.transition(code,new Orders.Change("UNDELIVERED","Khách không đến nhận máy"),owner);
        assertEquals(2,stock(first));
        assertEquals(403,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("REFUNDED","REFUND-TEST"),buyer)).status);
        orders.transition(code,new Orders.Change("REFUNDED","REFUND-TEST"),owner);
        assertEquals(2,stock(first));
    }
    @Test void warrantyRequiresReceiptAndKeepsACustomerVisibleHistory() throws Exception {
        var request=new Checkout.Request(UUID.randomUUID(),"Khách thử","0912345678","12 đường Kiểm Thử, Thành phố Mẫu",
            "","",false,List.of(new Checkout.Item(first,1,10000000)));
        String code=checkout.checkout(request,buyer).getFirst();
        var caseRequest=new Warranties.Request(UUID.randomUUID(),code,first,"ABCD12345","Máy không phát âm thanh khi gọi.");
        assertEquals(409,assertThrows(Problem.class,()->warranties.submit(caseRequest,buyer)).status);
        assertEquals(403,assertThrows(Problem.class,()->warranties.submit(caseRequest,other)).status);
        orders.transition(code,new Orders.Change("CONFIRMED",""),owner);
        move(code,"SHIPPING");
        orders.transition(code,new Orders.Change("DELIVERED",""),owner);
        var result=warranties.submit(caseRequest,buyer);
        long id=result.get("id");
        assertEquals(result,warranties.submit(caseRequest,buyer));
        assertEquals(409,assertThrows(Problem.class,()->warranties.submit(
            new Warranties.Request(UUID.randomUUID(),code,first,"OTHER-123","Cùng dòng máy của đơn hàng."),buyer)).status);
        assertTrue(warranties.list(false,other).isEmpty());
        assertEquals(403,assertThrows(Problem.class,()->warranties.list(true,other)).status);
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("RETURN_REQUESTED","Trả lại do lỗi"),buyer)).status);
        var snapshot=orders.list(false,buyer).stream().filter(o->code.equals(o.get("code"))).findFirst().orElseThrow();
        assertEquals(1,((Number)snapshot.get("openWarranty")).intValue());
        assertEquals(db.queryForObject("SELECT UNIX_TIMESTAMP(delivered)*1000 FROM orders WHERE code=?",Long.class,code)+604800000L,
            ((Number)snapshot.get("returnUntilMs")).longValue());
        assertEquals(409,assertThrows(Problem.class,()->warranties.transition(id,new Warranties.Change("CLOSED",""),owner)).status);
        warranties.transition(id,new Warranties.Change("RECEIVED","Đã tiếp nhận máy"),owner);
        assertEquals(409,assertThrows(Problem.class,()->warranties.transition(id,new Warranties.Change("CANCELLED",""),buyer)).status);
        warranties.transition(id,new Warranties.Change("SERVICING",""),owner);
        assertEquals(400,assertThrows(Problem.class,()->warranties.transition(id,new Warranties.Change("READY",""),owner)).status);
        warranties.transition(id,new Warranties.Change("READY","Đã kiểm tra loa và cập nhật phần mềm."),owner);
        warranties.transition(id,new Warranties.Change("CLOSED","Đã bàn giao máy."),owner);
        var closed=orders.list(false,buyer).stream().filter(o->code.equals(o.get("code"))).findFirst().orElseThrow();
        assertEquals(0,((Number)closed.get("openWarranty")).intValue());
        var saved=warranties.list(false,buyer).stream().filter(item->item.get("id").equals(id)).findFirst().orElseThrow();
        assertEquals("CLOSED",saved.get("status"));
        assertEquals(5,((List<?>)saved.get("events")).size());
        var firstEvent=(Map<?,?>)((List<?>)saved.get("events")).getFirst();
        assertEquals(db.queryForObject("SELECT UNIX_TIMESTAMP(created)*1000 FROM warranty_events WHERE case_id=? ORDER BY id LIMIT 1",Long.class,id),
            ((Number)firstEvent.get("createdMs")).longValue());
        orders.transition(code,new Orders.Change("RETURN_REQUESTED","Đề nghị trả máy"),buyer);
        assertEquals(1,stock(first));
        assertEquals(409,assertThrows(Problem.class,()->warranties.submit(
            new Warranties.Request(UUID.randomUUID(),code,first,"ABCD12345","Máy vẫn còn lỗi âm thanh."),buyer)).status);
    }
    @Test void tradeInQuoteIsPrivateAndDoesNotAlterOrdersOrStock() {
        var form=new TradeIns.Request(UUID.randomUUID(),"Pixel 8",128,"WORN",1,"Trầy cạnh\nMáy hoạt động");
        var submitted=tradeIns.submit(form,buyer);
        long id=submitted.get("id");
        assertEquals(submitted,tradeIns.submit(form,buyer));
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.submit(new TradeIns.Request(form.token(),"Khác",128,"WORN",1,""),buyer)).status);
        assertTrue(tradeIns.list(false,other).stream().noneMatch(row->row.get("id").equals(id)));
        assertEquals(403,assertThrows(Problem.class,()->tradeIns.list(true,other)).status);
        var quote=new TradeIns.Decision("QUOTED",2500000L,"Kiểm tra màn hình khi nhận máy.");
        assertEquals(403,assertThrows(Problem.class,()->tradeIns.decide(id,quote,buyer)).status);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.choose(id,new TradeIns.Choice("INSPECTION_REQUESTED"),buyer)).status);
        tradeIns.decide(id,quote,owner);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.decide(id,quote,owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.choose(id,new TradeIns.Choice("INSPECTION_REQUESTED"),other)).status);
        tradeIns.choose(id,new TradeIns.Choice("INSPECTION_REQUESTED"),buyer);
        tradeIns.decide(id,new TradeIns.Decision("CLOSED",null,"Đã kiểm tra thực tế."),owner);
        var row=tradeIns.list(false,buyer).stream().filter(item->item.get("id").equals(id)).findFirst().orElseThrow();
        assertEquals("CLOSED",row.get("status"));
        assertEquals(2500000L,((Number)row.get("amount")).longValue());
        assertEquals(quote.note(),row.get("decisionNote"));
        assertEquals("Đã kiểm tra thực tế.",row.get("closingNote"));
        assertEquals(2,stock(first));
    }
    @Test void tradeInKeepsTheEstimateAndRequiresCustomerAcceptanceOfTheInspectedPrice() {
        var form=new TradeIns.Request(UUID.randomUUID(),"Galaxy S22",128,"WORN",1,"Trầy cạnh");
        long id=tradeIns.submit(form,buyer).get("id");
        tradeIns.decide(id,new TradeIns.Decision("QUOTED",2500000L,"Giá dự kiến"),owner);
        tradeIns.choose(id,new TradeIns.Choice("INSPECTION_REQUESTED"),buyer);
        var finalQuote=new TradeIns.Decision("FINAL_QUOTED",2200000L,"Đã kiểm tra ngoại hình và pin.");
        assertEquals(403,assertThrows(Problem.class,()->tradeIns.decide(id,finalQuote,buyer)).status);
        tradeIns.decide(id,finalQuote,owner);
        var closed=new TradeIns.Decision("CLOSED",null,"Đã nhận máy và đối soát.");
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.decide(id,closed,owner)).status);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.choose(id,new TradeIns.Choice("FINAL_ACCEPTED"),other)).status);
        tradeIns.choose(id,new TradeIns.Choice("FINAL_ACCEPTED"),buyer);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.decide(id,finalQuote,owner)).status);
        tradeIns.decide(id,closed,owner);
        var row=tradeIns.list(false,buyer).stream().filter(item->item.get("id").equals(id)).findFirst().orElseThrow();
        assertEquals("CLOSED",row.get("status"));
        assertEquals(2500000L,((Number)row.get("amount")).longValue());
        assertEquals(2200000L,((Number)row.get("finalAmount")).longValue());
        assertEquals(finalQuote.note(),row.get("inspectionNote"));
        assertEquals(closed.note(),row.get("closingNote"));
        assertEquals(2,stock(first));
    }
    @Test void withdrawingTradeInBlocksAnyLaterQuote() {
        var invalid=new TradeIns.Request(UUID.randomUUID(),"Pixel 8",128,"UNKNOWN",null," ");
        assertEquals(400,assertThrows(Problem.class,()->tradeIns.submit(invalid,buyer)).status);
        var form=new TradeIns.Request(UUID.randomUUID(),"Pixel 8",0,"DAMAGED",null,"");
        long id=tradeIns.submit(form,buyer).get("id");
        assertEquals(403,assertThrows(Problem.class,()->tradeIns.submit(form,owner)).status);
        tradeIns.choose(id,new TradeIns.Choice("WITHDRAWN"),buyer);
        assertEquals(409,assertThrows(Problem.class,()->tradeIns.decide(id,new TradeIns.Decision("QUOTED",1000000L,""),owner)).status);
        assertEquals("WITHDRAWN",db.queryForObject("SELECT status FROM trade_ins WHERE id=?",String.class,id));
    }
    String capturedCode(EmailCodes.Purpose purpose,String email) throws Exception {
        String hex=HexFormat.of().formatHex(email.getBytes(StandardCharsets.UTF_8));
        Path file=Path.of("target/test-mail",purpose.name()+"-"+hex+".txt");
        String code=Files.readString(file);
        assertTrue(code.matches("[0-9]{8}"),"Expected a complete verification code");
        Files.delete(file);
        return code;
    }
    @Test void emailMatchingPreservesAccentsAndIgnoresCase(){
        String address="other@fixture.test";
        db.update("UPDATE accounts SET password_hash=? WHERE email=?",Accounts.hash("Local-test-01"),address);
        var req=new MockHttpServletRequest();
        assertTrue(accounts.buyersForUpdate("óther@fixture.test").isEmpty());
        assertThrows(Problem.class,()->accounts.login(new Accounts.Credentials(null,"óther@fixture.test","Local-test-01"),req));
        assertEquals(address,accounts.login(new Accounts.Credentials(null,"OTHER@fixture.test","Local-test-01"),req).email());
    }

    @Test void googleSessionNeverElevatesToStaff() {
        String email="customer@fixture.test";
        var service=googleFixture(new GoogleIdentity.Identity("test-session",email,"Khách hàng",true));
        var req=new MockHttpServletRequest();
        String session=req.getSession().getId();
        var user=googleLogin(service,req).user();
        assertEquals("BUYER",user.role());
        assertNotEquals(session,req.getSession().getId());
        assertEquals(user,accounts.current(req.getSession()));
        accounts.assign(new Accounts.Assignment(email,"SALES"),owner);
        assertThrows(Problem.class,()->accounts.current(req.getSession()));
        assertTrue(accounts.buyersForUpdate(email).isEmpty());
        assertTrue(accounts.buyersForUpdate(accounts.current(owner).email()).isEmpty());
    }

    private GoogleSignIn googleFixture(GoogleIdentity.Identity identity){
        var google=mock(GoogleIdentity.class);
        when(google.clientId()).thenReturn("100-test.apps.googleusercontent.com");
        when(google.verify(eq("test-credential"),anyString())).thenReturn(identity);
        return new GoogleSignIn(accounts,codes,google,db,tx);
    }
    private GoogleSignIn.Result googleLogin(GoogleSignIn service,MockHttpServletRequest req){
        service.start(req.getSession());
        return service.login(new GoogleSignIn.Credential("test-credential"),req);
    }

    @Test void googleRequiresConfiguredClientVerifiedEmailAndSessionNonce(){
        var req=new MockHttpServletRequest();
        var disabled=new GoogleSignIn(accounts,codes,new GoogleIdentity(""),db,tx);
        assertEquals("",disabled.methods(req.getSession()).clientId());
        assertEquals(503,assertThrows(Problem.class,()->disabled.start(req.getSession())).status);
        var google=new GoogleIdentity("123-test.apps.googleusercontent.com");
        assertThrows(Problem.class,()->google.verify("invalid","nonce"));
        var payload=new com.google.api.client.googleapis.auth.oauth2.GoogleIdToken.Payload();
        payload.setSubject("google-1");
        payload.setEmail("Person@Gmail.com");
        payload.set("nonce","abc");
        payload.setEmailVerified(false);
        assertThrows(Problem.class,()->GoogleIdentity.verifiedClaims(payload,"abc"));
        payload.setEmailVerified(true);
        assertThrows(Problem.class,()->GoogleIdentity.verifiedClaims(payload,"xyz"));
        var id=GoogleIdentity.verifiedClaims(payload,"abc");
        assertEquals("person@gmail.com",id.email());
        assertTrue(id.hosted());
        payload.setEmail("person@external.test");
        assertFalse(GoogleIdentity.verifiedClaims(payload,"abc").hosted());
        var service=googleFixture(id);
        var credential=new GoogleSignIn.Credential("test-credential");
        assertThrows(Problem.class,()->service.login(credential,req));
        req.getSession().setAttribute("googleChallenge",new GoogleSignIn.Challenge("abc",java.time.Instant.EPOCH));
        assertThrows(Problem.class,()->service.login(credential,req));
    }

    @Test void googleSignupReusesSubjectAndAllowsFirstPasswordAndUnlink() throws Exception {
        String email="qa-"+UUID.randomUUID()+"@gmail.com";
        var service=googleFixture(new GoogleIdentity.Identity("test-"+UUID.randomUUID(),email,"Khách Google",true));
        var req=new MockHttpServletRequest();
        var user=googleLogin(service,req).user();
        assertEquals("BUYER",user.role());
        assertFalse(service.methods(req.getSession()).passwordSet());
        var otherReq=new MockHttpServletRequest();
        assertEquals(user,googleLogin(service,otherReq).user());
        assertThrows(Problem.class,()->accounts.password(new Accounts.Password(null,"New-password-123",null),req));
        accounts.requestCode(new Accounts.EmailCode(EmailCodes.Purpose.CHANGE,null),req);
        accounts.password(new Accounts.Password(null,"New-password-123",capturedCode(EmailCodes.Purpose.CHANGE,email)),req);
        assertTrue(service.methods(req.getSession()).passwordSet());
        assertThrows(Problem.class,()->accounts.current(otherReq.getSession()));
        var returning=new MockHttpServletRequest();
        assertEquals(user,googleLogin(service,returning).user());
        assertThrows(Problem.class,()->service.unlink(new GoogleSignIn.Password("Wrong-123"),req));
        service.unlink(new GoogleSignIn.Password("New-password-123"),req);
        assertFalse(service.methods(req.getSession()).googleLinked());
        assertThrows(Problem.class,()->accounts.current(returning.getSession()));
        assertEquals(user,accounts.login(new Accounts.Credentials(null,email,"New-password-123"),new MockHttpServletRequest()));
    }

    @Test void googleCannotClaimExistingEmailOrElevatedAccounts() {
        String email="other@fixture.test";
        var req=new MockHttpServletRequest();
        var service=googleFixture(new GoogleIdentity.Identity("test-link",email,"Khách",false));
        db.update("UPDATE accounts SET password_hash=? WHERE email=?",Accounts.hash("Local-password-01"),email);
        var pending=googleLogin(service,req);
        assertNull(pending.user());
        assertNull(req.getSession().getAttribute("user"));
        assertThrows(Problem.class,()->service.login(new GoogleSignIn.Credential("test-credential"),req));
        assertThrows(Problem.class,()->service.link(new GoogleSignIn.Link(pending.ticket(),"Not-password-01"),req));
        assertThrows(Problem.class,()->service.link(new GoogleSignIn.Link(pending.ticket(),"Local-password-01"),req));
        var again=googleLogin(service,req);
        var signed=service.link(new GoogleSignIn.Link(again.ticket(),"Local-password-01"),req);
        assertEquals(email,signed.email());
        assertTrue(service.methods(req.getSession()).passwordSet());
        assertEquals(signed,googleLogin(service,new MockHttpServletRequest()).user());
        accounts.assign(new Accounts.Assignment(email,"INVENTORY"),owner);
        assertThrows(Problem.class,()->googleLogin(service,new MockHttpServletRequest()));
        for(var address:List.of(accounts.current(owner).email(),"new@outside.test")){
            var blocked=googleFixture(new GoogleIdentity.Identity("different",address,"Khách",false));
            assertThrows(Problem.class,()->googleLogin(blocked,new MockHttpServletRequest()));
        }
    }
    @Test void addressAndPassword() throws Exception {
        var d=new Accounts.Delivery("Khách hàng","0900000000","Địa chỉ nhận hàng mẫu");
        accounts.updateAddress(d,buyer);
        assertNotEquals(accounts.address(buyer),accounts.address(other));
        accounts.removeAddress(buyer);
        assertEquals(Map.of(),accounts.address(buyer));
        assertThrows(Problem.class,()->accounts.updateAddress(new Accounts.Delivery("Người nhận","111","Thiếu"),buyer));
        db.update("UPDATE accounts SET password_hash=? WHERE id=4",Accounts.hash("Test-old-123"));
        buyer.setAttribute("loginVersion",loginVersion(4));
        var stale=session(4);
        stale.setAttribute("loginVersion",loginVersion(4));
        var request=new MockHttpServletRequest();
        request.setSession(buyer);
        assertThrows(Problem.class,()->accounts.password(new Accounts.Password("wrong","New-password-123",null),request));
        assertThrows(Problem.class,()->accounts.password(new Accounts.Password("Test-old-123","New-password-123",null),request));
        accounts.requestCode(new Accounts.EmailCode(EmailCodes.Purpose.CHANGE,null),request);
        String code=capturedCode(EmailCodes.Purpose.CHANGE,accounts.current(buyer).email());
        accounts.password(new Accounts.Password("Test-old-123","New-password-123",code),request);
        assertEquals(4,accounts.current(buyer).id());
        assertThrows(Problem.class,()->accounts.current(stale));
    }
    @Test void signupAndPasswordResetRequireAValidSingleUseCodeForTheirOwnPurpose() throws Exception {
        String email="qa-"+UUID.randomUUID()+"@fixture.test";
        var request=new MockHttpServletRequest();
        assertThrows(Problem.class,()->accounts.register(new Accounts.Registration("Khách thử",email,"Local-password-01",null),request));
        accounts.requestCode(new Accounts.EmailCode(EmailCodes.Purpose.REGISTER,email),request);
        String code=capturedCode(EmailCodes.Purpose.REGISTER,email);
        assertThrows(Problem.class,()->accounts.reset(new Accounts.Reset(email,code,"Local-password-02"),request));
        String wrong=code.equals("00000000")?"00000001":"00000000";
        assertThrows(Problem.class,()->accounts.register(new Accounts.Registration("Khách thử",email,"Local-password-01",wrong),request));
        assertEquals(1,db.queryForObject("SELECT attempts FROM email_challenges WHERE email=? AND purpose='REGISTER'",Integer.class,email));
        var signed=accounts.register(new Accounts.Registration("Khách thử",email,"Local-password-01",code),request);
        assertEquals(email,signed.email());
        assertThrows(Problem.class,()->accounts.register(new Accounts.Registration("Khách thử",email,"Local-password-01",code),request));

        accounts.requestCode(new Accounts.EmailCode(EmailCodes.Purpose.RESET,email),request);
        String resetCode=capturedCode(EmailCodes.Purpose.RESET,email);
        var resetRequest=new MockHttpServletRequest();
        accounts.reset(new Accounts.Reset(email,resetCode,"Local-password-02"),resetRequest);
        assertThrows(Problem.class,()->accounts.current(request.getSession()));
        assertThrows(Problem.class,()->accounts.reset(new Accounts.Reset(email,resetCode,"Local-password-03"),resetRequest));
        assertThrows(Problem.class,()->accounts.login(new Accounts.Credentials(null,email,"Local-password-01"),resetRequest));
        assertEquals(signed.id(),accounts.login(new Accounts.Credentials(null,email,"Local-password-02"),resetRequest).id());
    }
    @Test void deliveryRequiresTheExactDepositAndRestoresStockOnceAfterRefund() throws Exception {
        var production=new Checkout(db,accounts,gateway,invoices,shop,10);
        var r=request("MOBI200",item());
        var price=production.quote(r,buyer).getFirst();
        assertEquals(9850000,price.total());
        assertEquals(985000,price.deposit());
        assertEquals(8865000,price.balance());
        assertEquals(409,assertThrows(Problem.class,()->production.checkout(r,buyer)).status);
        assertEquals(2,stock(first));
        String code=production.online(r,buyer).getFirst();
        long payment=db.queryForObject("SELECT order_code FROM payos_payments WHERE buyer=4 AND token=?",Long.class,r.token().toString());
        db.update("UPDATE payos_payments SET link_id='DEPOSIT_TEST_LINK' WHERE order_code=?",payment);
        assertThrows(Problem.class,()->payments.webhook(webhook(payment,price.total(),"DEPOSIT_TEST_LINK")));
        payments.webhook(webhook(payment,price.deposit(),"DEPOSIT_TEST_LINK"));
        move(code,"CONFIRMED");
        orders.transition(code,new Orders.Change("CANCEL_REQUESTED","Xin hủy giao hàng"),buyer);
        var row=orders.list(true,owner).stream().filter(o->code.equals(o.get("code"))).findFirst().orElseThrow();
        assertEquals("DEPOSIT_PAID",row.get("payment"));
        assertEquals(price.deposit(),((Number)row.get("refundAmount")).longValue());
        assertEquals(price.balance(),((Number)row.get("balance")).longValue());
        assertEquals(1,stock(first));
        assertEquals(403,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("REFUNDED","REF-TEST1"),buyer)).status);
        orders.transition(code,new Orders.Change("REFUNDED","REF-TEST1"),owner);
        assertEquals(2,stock(first));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("REFUNDED","REF-TEST1"),owner));
        assertEquals(2,stock(first));
    }
    @Test void deliveryCollectsOnlyTheBalanceAfterOneVerifiedDeposit() throws Exception {
        var production=new Checkout(db,accounts,gateway,invoices,shop,10);
        var r=request("MOBI200",item());
        var price=production.quote(r,buyer).getFirst();
        String code=production.online(r,buyer).getFirst();
        assertEquals(List.of(code),production.online(r,buyer));
        assertEquals(409,assertThrows(Problem.class,()->move(code,"CONFIRMED")).status);
        long payment=db.queryForObject("SELECT order_code FROM payos_payments WHERE buyer=4 AND token=?",Long.class,r.token().toString());
        db.update("UPDATE payos_payments SET link_id='TEST_DELIVERY' WHERE order_code=?",payment);
        var receipt=webhook(payment,price.deposit(),"TEST_DELIVERY");
        payments.webhook(receipt);
        payments.webhook(receipt);
        var row=orders.list(false,buyer).stream().filter(o->code.equals(o.get("code"))).findFirst().orElseThrow();
        assertEquals("NEW",row.get("status"));
        assertEquals("DEPOSIT_PAID",row.get("payment"));
        assertEquals(price.deposit(),((Number)row.get("depositPaid")).longValue());
        assertEquals(price.total()-price.deposit(),((Number)row.get("balance")).longValue());
        deliver(code);
        payments.webhook(receipt);
        assertEquals(List.of("AWAITING_PAYMENT","NEW","CONFIRMED","SHIPPING","DELIVERED"),
            db.queryForList("SELECT status FROM order_events WHERE code=? ORDER BY id",String.class,code));
        assertEquals(1,stock(first));
    }
    @Test void pickupWithoutDeliveryDepositStillReservesStockForOnly48Hours() throws Exception {
        var settings=new PickupLocations.Settings("Quầy thanh toán khi nhận","Số 8 đường Kiểm Thử","08:00–19:00",true,0);
        pickupLocations.create(settings,owner);
        var point=pickupLocations.list(false,buyer).stream().filter(p->p.name().equals(settings.name())).findFirst().orElseThrow();
        var r=new Checkout.Request(UUID.randomUUID(),"Khách thử","0900000000","","","",false,List.of(item()),point.id(),point.version());
        var code=checkout.checkout(r,buyer).getFirst();
        var held=orders.receipt(code,buyer);
        long seconds=((Number)held.get("pickupSecondsLeft")).longValue();
        assertTrue(seconds>47*3600 && seconds<=48*3600);
        assertEquals(1,stock(first));
        move(code,"CONFIRMED");
        assertEquals(held.get("pickupExpires"),orders.receipt(code,buyer).get("pickupExpires"));
        db.update("UPDATE pickup_holds SET expires=NOW()-INTERVAL 1 SECOND WHERE code=?",code);
        assertEquals(409,assertThrows(Problem.class,()->move(code,"READY_FOR_PICKUP")).status);
        orders.expirePickupHolds();
        orders.expirePickupHolds();
        assertEquals("CANCELLED",orders.receipt(code,buyer).get("status"));
        assertEquals(2,stock(first));
    }
    @Test void anUnpaidStoreReservationExpiresAndRestocksOnlyOnce() throws Exception {
        var production=new Checkout(db,accounts,gateway,invoices,shop,10);
        var settings=new PickupLocations.Settings("Điểm giữ máy", "Số 1 đường Kiểm Thử", "09:00–18:00", true, 0);
        pickupLocations.create(settings,owner);
        var point=pickupLocations.list(false,buyer).stream().filter(p->p.name().equals(settings.name())).findFirst().orElseThrow();
        var r=new Checkout.Request(UUID.randomUUID(),"Khách thử","0900000000","","","",false,List.of(item()),point.id(),point.version());
        assertEquals(0,production.quote(r,buyer).getFirst().deposit());
        assertEquals(409,assertThrows(Problem.class,()->production.online(r,buyer)).status);
        String code=production.checkout(r,buyer).getFirst();
        move(code,"CONFIRMED");
        move(code,"READY_FOR_PICKUP");
        assertTrue(db.queryForObject("SELECT expires BETWEEN NOW()+INTERVAL 23 HOUR AND NOW()+INTERVAL 24 HOUR FROM pickup_holds WHERE code=?",Boolean.class,code));
        db.update("UPDATE pickup_holds SET expires=NOW()-INTERVAL 1 SECOND WHERE code=?",code);
        assertEquals(409,assertThrows(Problem.class,()->move(code,"DELIVERED")).status);
        orders.expirePickupHolds();
        orders.expirePickupHolds();
        assertEquals("CANCELLED",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,code));
        assertEquals(2,stock(first));
    }
    int stock(long id){return db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,id);}
    @Test void retiredHostsNeverServeTheShopOrRedirectToIt() throws Exception {
        var filter=new RequestFilter("https://mobigo.fixture.test");
        for(String host:List.of("mobigo.10b26924.nip.io","mobigo.16.178.105.36.sslip.io","127.0.0.1","other.test")) {
            for(String path:List.of("/","/main.js","/payos/return","/api/health","/api/catalog","/api/payos/webhook")) {
                String method=path.endsWith("/webhook")?"POST":"GET";
                var request=new MockHttpServletRequest(method,path);
                request.setServerName(host);
                request.setRemoteAddr("192.0.2.5");
                request.setQueryString("source=test");
                var response=new MockHttpServletResponse();
                filter.doFilter(request,response,(req,res)->fail("Retired host served the application"));
                assertEquals(410,response.getStatus());
                assertNull(response.getHeader("Location"));
                assertEquals(0,response.getContentAsByteArray().length);
            }
        }
    }
    @Test void publicDomainAndPrivateReleaseProbeStillReachTheApplication() throws Exception {
        var filter=new RequestFilter("https://mobigo.fixture.test");
        for(String host:List.of("mobigo.fixture.test","127.0.0.1")) {
            var request=new MockHttpServletRequest("GET",host.equals("127.0.0.1")?"/api/health":"/");
            request.setServerName(host);
            request.setRemoteAddr("127.0.0.1");
            var response=new MockHttpServletResponse();
            filter.doFilter(request,response,(req,res)->res.getWriter().write("ok"));
            assertEquals("ok",response.getContentAsString());
        }
    }
    Checkout.Request request(String coupon,Checkout.Item... lines){
        return new Checkout.Request(UUID.randomUUID(),"Khách thử","0900000000","Địa chỉ giao thử nghiệm","",coupon,true,List.of(lines));
    }
    Checkout.Item item(){return new Checkout.Item(first,1,10000000);}
    String buy() throws Exception {return checkout.checkout(request("",item()),buyer).getFirst();}
    void move(String code,String step){
        var packed=step.equals("SHIPPING")?new Orders.Dispatch(true,null,null,
            db.queryForList("SELECT offer FROM order_lines WHERE code=?",Long.class,code)):null;
        orders.transition(code,new Orders.Change(step,"Kiểm thử",packed),owner);
    }
    @Test void dispatchChecksContentsAuthorizationAndReferenceBeforeHandoff() throws Exception {
        String code=checkout.checkout(request("",item(),new Checkout.Item(second,1,9000000)),buyer).getFirst();
        String ref="QA-"+code;
        var handoff=new Orders.Change("SHIPPING","",new Orders.Dispatch(false,"Đối tác QA",ref,List.of(first,second)));
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(code,handoff,owner)).status);
        move(code,"CONFIRMED");
        assertThrows(Problem.class,()->orders.transition(code,handoff,buyer));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("SHIPPING",""),owner));
        for(var bad:List.of(new Orders.Dispatch(true,null,null,List.of(first)),
                new Orders.Dispatch(true,null,null,List.of(first,first)),
                new Orders.Dispatch(false,"Đối tác QA","bad reference",List.of(first,second)))){
            assertEquals(400,assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("SHIPPING","",bad),owner)).status);
        }
        assertEquals("CONFIRMED",ticket(orders,buyer,false,code).get("status"));
        orders.transition(code,handoff,owner);
        var parcel=ticket(orders,buyer,false,code);
        assertEquals(ref,parcel.get("tracking"));
        assertEquals("Đối tác QA",parcel.get("carrier"));
        assertNotNull(parcel.get("dispatchedMs"));
        assertTrue(orders.list(false,other).stream().noneMatch(row->code.equals(row.get("code"))));
        assertThrows(Problem.class,()->orders.transition(code,handoff,owner));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CANCELLED","Đổi máy"),buyer));
        String another=buy();
        move(another,"CONFIRMED");
        var duplicate=new Orders.Change("SHIPPING","",new Orders.Dispatch(false,"Đối tác QA",ref,List.of(first)));
        assertEquals(409,assertThrows(Problem.class,()->orders.transition(another,duplicate,owner)).status);
        move(another,"SHIPPING");
        assertEquals(another,ticket(orders,buyer,false,another).get("tracking"));
    }
    @Test void onlyCustomerCanCancelUnconfirmedOrderWithoutReason() throws Exception {
        int before=stock(first);
        String code=buy();
        var cancel=new Orders.Change("CANCELLED","");
        assertEquals(400,assertThrows(Problem.class,()->orders.transition(code,cancel,owner)).status);
        orders.transition(code,cancel,buyer);
        assertEquals(before,stock(first));
        assertEquals("CANCELLED",ticket(orders,buyer,false,code).get("status"));
        assertThrows(Problem.class,()->orders.transition(code,cancel,buyer));
        assertEquals(before,stock(first));
    }
    void deliver(String code){move(code,"CONFIRMED");move(code,"SHIPPING");move(code,"DELIVERED");}

    @Test void oneOrderOneShippingFeeAndOneDiscount() throws Exception {
        var r=request("MOBI200",item(),new Checkout.Item(second,1,9000000));
        var quote=checkout.quote(r,buyer);
        assertEquals(1,quote.size());
        assertEquals(18850000,quote.getFirst().total());
        assertEquals(50000,quote.getFirst().shipping());
        assertEquals(200000,quote.getFirst().discount());
        assertEquals(2,quote.getFirst().lines().size());
        assertEquals(2,stock(first));
        var codes=checkout.checkout(r,buyer);
        assertEquals(1,codes.size());
        assertEquals(1,stock(first));
        assertEquals(2,stock(second));
        assertEquals(18850000,db.queryForObject("SELECT SUM(subtotal-discount+shipping) FROM orders WHERE token=?",Long.class,r.token().toString()));
        assertEquals(codes,checkout.checkout(r,buyer));
        assertEquals(1,stock(first));
        var changed=new Checkout.Request(r.token(),r.recipient(),r.phone(),r.address(),"Sửa ghi chú","",true,r.items());
        assertThrows(Problem.class,()->checkout.checkout(changed,buyer));
    }
    @Test void changedPriceRequiresANewQuoteBeforePlacingOrder() throws Exception {
        var stale=request("",item());
        assertEquals(10050000,checkout.quote(stale,buyer).getFirst().total());
        db.update("UPDATE offers SET price=price-10000 WHERE id=?",first);
        assertEquals(409,assertThrows(Problem.class,()->checkout.checkout(stale,buyer)).status);
        assertEquals(2,stock(first));
        assertTrue(checkout.receipt(stale.token(),buyer).isEmpty());
        var updated=new Checkout.Request(stale.token(),stale.recipient(),stale.phone(),stale.address(),stale.note(),
            stale.coupon(),stale.express(),List.of(new Checkout.Item(first,1,9990000)));
        assertEquals(10040000,checkout.quote(updated,buyer).getFirst().total());
        assertEquals(1,checkout.checkout(updated,buyer).size());
        assertEquals(1,stock(first));
    }
    @Test void catalogImportPreservesOwnerChangesAndVariants() {
        int model=db.queryForObject("SELECT id FROM models WHERE name='Google Pixel 9'",Integer.class);
        db.update("UPDATE models SET active=0 WHERE id=?",model);
        db.update("UPDATE offers SET stock=0 WHERE model=?",model);
        int before=db.queryForObject("SELECT COUNT(*) FROM offers WHERE model=?",Integer.class,model);
        db.update("DELETE FROM catalog_imports WHERE name='storefront-2026'");
        seed.expandDemoCatalog();
        seed.expandDemoCatalog();
        assertTrue(before>0);
        assertEquals(before,db.queryForObject("SELECT COUNT(*) FROM offers WHERE model=? AND stock=0",Integer.class,model));
        assertFalse(db.queryForObject("SELECT active FROM models WHERE id=?",Boolean.class,model));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM catalog_imports WHERE name='storefront-2026'",Integer.class));
    }
    @Test void ownerCanEditModelWithoutReplacingArtworkOrOrderLabel() throws Exception {
        String code=buy();
        String artwork=db.queryForObject("SELECT image FROM models WHERE id=1",String.class);
        var edit=new Catalog.Model("Apple","iPhone 17 Pro Max kiểm thử",null,"6.9″ OLED","Apple A19 Pro","48 MP","iOS");
        assertEquals(403,assertThrows(Problem.class,()->catalog.edit(1,edit,buyer)).status);
        catalog.edit(1,edit,owner);
        assertEquals(edit.name(),db.queryForObject("SELECT name FROM models WHERE id=1",String.class));
        assertEquals(artwork,db.queryForObject("SELECT image FROM models WHERE id=1",String.class));
        assertFalse(db.queryForObject("SELECT label FROM order_lines WHERE code=?",String.class,code).contains("Max kiểm thử"));
    }
    @Test void recoveredReceiptIsPrivateAndCannotReorder() throws Exception {
        var r=request("",item(),new Checkout.Item(second,1,9000000));
        assertTrue(checkout.receipt(r.token(),buyer).isEmpty());
        var codes=checkout.checkout(r,buyer);
        assertThrows(Problem.class,()->checkout.receipt(r.token(),new MockHttpSession()));
        assertTrue(checkout.receipt(r.token(),other).isEmpty());
        assertTrue(checkout.receipt(UUID.randomUUID(),buyer).isEmpty());
        assertEquals(codes,checkout.receipt(r.token(),buyer));
        assertEquals(1,stock(first));
        assertEquals(2,stock(second));
    }
    @Test void separatePurchasesKeepTheirOwnHistory() throws Exception {
        var codes=List.of(buy(),checkout.checkout(request("",new Checkout.Item(second,1,9000000)),buyer).getFirst());
        move(codes.getFirst(),"CONFIRMED");
        var rows=orders.list(false,buyer).stream().filter(row->codes.contains(row.get("code"))).toList();
        assertEquals(2,rows.size());
        for(var row:rows) {
            var code=row.get("code");
            var items=(List<?>)row.get("items");
            var events=(List<?>)row.get("events");
            assertEquals(1,items.size());
            assertEquals(code,((Map<?,?>)items.getFirst()).get("code"));
            assertEquals(codes.getFirst().equals(code)?2:1,events.size());
            assertEquals("NEW",((Map<?,?>)events.getFirst()).get("status"));
            assertEquals(row.get("status"),((Map<?,?>)events.getLast()).get("status"));
            for(Object event:events)assertEquals(code,((Map<?,?>)event).get("code"));
        }
        assertEquals(2,orders.list(true,owner).stream().filter(row->codes.contains(row.get("code"))).count());
        assertThrows(Problem.class,()->orders.list(true,other));
    }
    long paymentCode(Checkout.Request r) {
        return db.queryForObject("SELECT order_code FROM payos_payments WHERE buyer=4 AND token=?",Long.class,r.token().toString());
    }
    String webhook(long code,long amount,String id) throws Exception {
        var data=new TreeMap<String,Object>();
        data.put("orderCode",code); data.put("amount",amount);
        data.put("currency","VND"); data.put("paymentLinkId",id);
        data.put("code","00"); data.put("desc","success");
        data.put("accountNumber","test"); data.put("description","MG");
        data.put("reference","sample"); data.put("transactionDateTime","2026-01-01 00:00:00");
        String payload=String.join("&",data.entrySet().stream().map(Object::toString).toList());
        var mac=javax.crypto.Mac.getInstance("HmacSHA256");
        mac.init(new javax.crypto.spec.SecretKeySpec("local-test-key".getBytes(),"HmacSHA256"));
        String signature=HexFormat.of().formatHex(mac.doFinal(payload.getBytes()));
        return new tools.jackson.databind.ObjectMapper().writeValueAsString(
            Map.of("code","00","success",true,"desc","success","data",data,"signature",signature));
    }
    @Test void prepaidCartAndSignedWebhook() throws Exception {
        var r=request("MOBI200",item(),new Checkout.Item(second,1,9000000));
        var codes=checkout.online(r,buyer);
        assertEquals(codes,checkout.online(r,buyer));
        assertThrows(Problem.class,()->checkout.checkout(r,buyer));
        long id=paymentCode(r);
        String order=codes.getFirst();
        assertThrows(Problem.class,()->move(order,"CONFIRMED"));
        assertThrows(Problem.class,()->orders.transition(order,new Orders.Change("CANCELLED","Hủy thử"),buyer));
        assertThrows(org.springframework.dao.EmptyResultDataAccessException.class,()->payments.link(order,other));
        doReturn(new PayGateway.Link("L1","https://pay.payos.vn/web/L1")).when(gateway).create(eq(id),eq(18850000L),anyLong());
        assertEquals(payments.link(order,buyer),payments.link(codes.getLast(),buyer));
        verify(gateway,times(1)).create(eq(id),eq(18850000L),anyLong());
        var signed=webhook(id,18850000,"L1");
        assertThrows(Problem.class,()->payments.webhook(signed.replace("sample","forged")));
        assertThrows(Problem.class,()->payments.webhook(webhook(id,1,"L1")));
        assertThrows(Problem.class,()->payments.webhook(webhook(id,18850000,"wrong")));
        assertEquals(303,payments.back().getStatusCode().value());
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM orders WHERE token=? AND status='AWAITING_PAYMENT'",Integer.class,r.token().toString()));
        payments.webhook(signed);
        payments.webhook(signed);
        for(String c:codes)assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM order_events WHERE code=? AND status='NEW'",Integer.class,c));
        assertEquals(1,stock(first));
        assertThrows(Problem.class,()->move(order,"CANCELLED"));
        move(order,"CONFIRMED");
    }
    @Test void payosPollingAndRestock() throws Exception {
        var r=request("",item());
        var order=checkout.online(r,buyer).getFirst();
        long id=paymentCode(r);
        db.update("UPDATE payos_payments SET link_id='L2' WHERE order_code=?",id);
        doReturn(new PayGateway.Status("L2",id,10050000,1,PaymentLinkStatus.UNDERPAID),
                 new PayGateway.Status("L2",id,10050000,0,PaymentLinkStatus.EXPIRED)).when(gateway).query("L2");
        payments.refresh(id);
        assertEquals(1,stock(first));
        payments.refresh(id);
        payments.refresh(id);
        assertEquals(2,stock(first));
        assertEquals("CANCELLED",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,order));
        payments.webhook(webhook(id,10050000,"L2"));
        assertEquals("CANCELLED",db.queryForObject("SELECT status FROM orders WHERE code=?",String.class,order));
    }
    @Test void payosRecoversMissingWebhook() throws Exception {
        var r=request("",item());
        String order=checkout.online(r,buyer).getFirst();
        long id=paymentCode(r);
        db.update("UPDATE payos_payments SET link_id='L3' WHERE order_code=?",id);
        doReturn(new PayGateway.Status("L3",id,10050000,10050000,PaymentLinkStatus.PAID)).when(gateway).query("L3");
        payments.refresh(id);
        assertEquals("PAID",db.queryForObject("SELECT state FROM payos_payments WHERE order_code=?",String.class,id));
        move(order,"CONFIRMED");
    }
    @Test void payosDisabledAndAbandoned() throws Exception {
        var r=request("",item());
        doReturn(false).when(gateway).enabled();
        assertThrows(Problem.class,()->checkout.online(r,buyer));
        assertEquals(2,stock(first));
        doReturn(true).when(gateway).enabled();
        checkout.online(r,buyer);
        long id=paymentCode(r);
        db.update("UPDATE payos_payments SET expires=0 WHERE order_code=?",id);
        payments.refresh(id);
        assertEquals(2,stock(first));
    }
    @Test void onlyWebhookBypassesCustomHeader() throws Exception {
        for(String path:List.of("/api/payos/webhook","/api/checkout/payos","/api/payos/webhook/","/api/payos/MG/link")){
            var res=new MockHttpServletResponse();
            new RequestFilter("").doFilter(new MockHttpServletRequest("POST",path),res,(req,response)->{});
            assertEquals(path.equals("/api/payos/webhook")?200:403,res.getStatus());
        }
    }
    @Test void validationAndOwnership() {
        assertThrows(Problem.class,()->checkout.quote(request("",item()),new MockHttpSession()));
        assertThrows(Problem.class,()->checkout.quote(request("",item()),owner));
        assertThrows(Problem.class,()->checkout.checkout(request("FAKE",item()),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("MOBI200",new Checkout.Item(second,1,9000000)),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("",item(),item()),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("",new Checkout.Item(first,1,1)),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("",new Checkout.Item(first,0,10000000)),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("",new Checkout.Item(first,11,10000000)),buyer));
        assertThrows(Problem.class,()->checkout.checkout(request("",item(),new Checkout.Item(second,4,9000000)),buyer));
        assertEquals(2,stock(first));
        assertEquals(3,stock(second));
    }
    @Test void deactivateAndStaleInventory() throws Exception {
        var edit=new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,9,false,0,false);
        assertThrows(Problem.class,()->catalog.save(edit,other));
        assertThrows(Problem.class,()->catalog.save(edit,buyer));
        buy();
        assertThrows(Problem.class,()->catalog.save(edit,owner));
        assertEquals(1,stock(first));
        catalog.save(new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,1,false,1,false),owner);
        assertThrows(Problem.class,()->checkout.checkout(request("",item()),buyer));
    }
    @Test void cancellationRestocksOnceOnly() throws Exception {
        String code=buy();
        var cancel=new Orders.Change("CANCELLED","Đổi máy");
        assertThrows(Problem.class,()->orders.transition(code,cancel,other));
        assertThrows(Problem.class,()->move(code,"DELIVERED"));
        orders.transition(code,cancel,buyer);
        assertEquals(2,stock(first));
        assertThrows(Problem.class,()->orders.transition(code,cancel,buyer));
        assertThrows(Problem.class,()->move(code,"CANCELLED"));
        assertEquals(2,stock(first));
    }
    @Test void failedDeliveryRestocks() throws Exception {
        String code=buy();
        move(code,"CONFIRMED");
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CANCELLED","Đổi ý"),buyer));
        move(code,"SHIPPING");
        move(code,"UNDELIVERED");
        assertEquals(2,stock(first));
        assertThrows(Problem.class,()->move(code,"DELIVERED"));
        var admin=session(1);
        admin.setAttribute("loginVersion",loginVersion(1));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("REFUNDED","RF-123"),admin));
        assertEquals(2,stock(first));
    }
    Map<String,Object> orderRow(String code,boolean sales,MockHttpSession viewer) {
        return orders.list(sales,viewer).stream().filter(row->code.equals(row.get("code"))).findFirst().orElseThrow();
    }
    @Test void failedPrepaidOrderNeedsOneExternalRefundWithoutRestockingTwice() throws Exception {
        var admin=session(1);
        admin.setAttribute("loginVersion",loginVersion(1));
        var r=request("MOBI200",item(),new Checkout.Item(second,1,9000000));
        var codes=checkout.online(r,buyer);
        var code=codes.getFirst();
        long id=paymentCode(r);
        db.update("UPDATE payos_payments SET link_id='TEST_FAILED_DELIVERY' WHERE order_code=?",id);
        payments.webhook(webhook(id,18850000,"TEST_FAILED_DELIVERY"));
        move(code,"CONFIRMED");
        move(code,"SHIPPING");
        move(code,"UNDELIVERED");
        var proof=new Orders.Change("REFUNDED","RF-TEST-07");
        assertEquals(2,stock(first));
        var summary=orderRow(code,true,admin);
        assertEquals(true,summary.get("canRecordRefund"));
        assertEquals(18850000L,((Number)summary.get("total")).longValue());
        assertEquals(true,orderRow(code,false,buyer).get("refundDue"));
        assertThrows(Problem.class,()->orderRow(code,true,other));
        for(var viewer:List.of(buyer,other))assertThrows(Problem.class,()->orders.transition(code,proof,viewer));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("REFUNDED","chưa hoàn"),admin));
        orders.transition(code,proof,admin);
        assertThrows(Problem.class,()->orders.transition(code,proof,admin));
        assertThrows(Problem.class,()->orders.review(code,new Orders.Review(first,5,"Chưa nhận"),buyer));
        assertEquals(false,orderRow(code,false,buyer).get("refundDue"));
        assertEquals("REFUNDED",orderRow(code,false,buyer).get("status"));
        assertEquals("PAID",orderRow(codes.getLast(),false,buyer).get("payment"));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM order_events WHERE code=? AND status='REFUNDED' AND actor=1 AND reason='RF-TEST-07'",Integer.class,code));
        assertEquals(2,stock(first));
        assertEquals(3,stock(second));
    }
    @Test void returnAndReview() throws Exception {
        String code=buy();
        var review=new Orders.Review(first,5,"Máy đẹp");
        assertThrows(Problem.class,()->orders.review(code,review,buyer));
        deliver(code);
        assertThrows(Problem.class,()->orders.review(code,review,other));
        orders.review(code,review,buyer);
        assertThrows(DuplicateKeyException.class,()->orders.review(code,review,buyer));
        orders.transition(code,new Orders.Change("RETURN_REQUESTED","Sai màu"),buyer);
        move(code,"REFUNDED");
        assertEquals(1,stock(first),"Returned devices require inspection");
        assertThrows(Problem.class,()->move(code,"REFUNDED"));
    }
    @Test void returnDeadline() throws Exception {
        String code=buy();
        deliver(code);
        db.update("UPDATE orders SET delivered=NOW()-INTERVAL 8 DAY WHERE code=?",code);
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("RETURN_REQUESTED","Sai màu"),buyer));
    }
    @Test void onlyOwnerCanPublishAndForeignOffersAreNeverSold() throws Exception {
        var sku=new Catalog.Offer(null,1,"Test "+UUID.randomUUID(),256,1000000,1200000,3,true,0,false);
        assertThrows(Problem.class,()->catalog.save(sku,buyer));
        assertThrows(Problem.class,()->catalog.inventory(other));
        catalog.save(sku,owner);
        assertEquals(1L,db.queryForObject("SELECT seller FROM offers WHERE color=?",Long.class,sku.color()));
        long foreign=offer(accounts.current(other).id(),1000000,3);
        assertThrows(Problem.class,()->checkout.checkout(request("",new Checkout.Item(foreign,1,1000000)),buyer));
        assertEquals(3,stock(foreign));
        var rows=catalog.catalog().get("offers");
        assertTrue(rows.stream().noneMatch(row->row.containsKey("shop") || row.containsKey("seller") ||
            ((Number)row.get("id")).longValue()==foreign));
    }
    @Test void migrateOnlyOneDemoSkuAndNeverOverwriteTheOwnersChanges() {
        for(int id=2;id<=3;id++){
            db.update("INSERT IGNORE INTO accounts(id,name,email,password_hash,role) VALUES(?,?,?,?,?)",
                id,"Legacy",id==2?"shop@mobigo.vn":"store@mobigo.vn","disabled","SELLER");
        }
        String color=UUID.randomUUID().toString();
        for(int id=2;id<=3;id++)db.update("INSERT INTO offers(model,seller,color,storage,price,original,stock) VALUES(1,?,?,256,?,2000000,?)",
            id,color,id*500000,id==2?0:7);
        seed.migrateDemoInventory();
        long sku=db.queryForObject("SELECT id FROM offers WHERE seller=1 AND color=?",Long.class,color);
        assertEquals(7,stock(sku));
        db.update("UPDATE offers SET stock=2,active=false WHERE id=?",sku);
        seed.migrateDemoInventory();
        assertEquals(2,stock(sku));
        assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM offers WHERE color=? AND seller=1 AND active=false",Integer.class,color));
        assertEquals(2,db.queryForObject("SELECT COUNT(*) FROM offers WHERE color=?",Integer.class,color));
    }
    @Test void oldOrderSurvivesMigrationAndOnlyOwnerCanFulfillIt() throws Exception {
        db.update("INSERT IGNORE INTO accounts(id,name,email,password_hash,role) VALUES(2,'Legacy','shop@mobigo.vn',?,'SELLER')",Accounts.hash("Legacy-123"));
        long booked=overview.report(null,null,owner).points().getLast().orders();
        String code=buy();
        db.update("UPDATE offers SET seller=2 WHERE id=?",first);
        db.update("UPDATE orders SET seller=2 WHERE code=?",code);
        var previous=session(2);
        previous.setAttribute("loginVersion",loginVersion(2));
        seed.migrateDemoInventory();
        assertEquals(booked+1,overview.report(null,null,owner).points().getLast().orders());
        assertThrows(Problem.class,()->orders.list(true,previous));
        assertThrows(Problem.class,()->orders.transition(code,new Orders.Change("CONFIRMED",""),previous));
        assertEquals("NEW",orderRow(code,false,buyer).get("status"));
        assertEquals(1,((List<?>)orderRow(code,true,owner).get("items")).size());
        move(code,"CONFIRMED");
        assertEquals("CONFIRMED",orderRow(code,false,buyer).get("status"));
        assertEquals(1,stock(first));
    }
    @Test void discountUsesTheWholeBasket() {
        long third=offer(1,1000000,1);
        var quote=checkout.quote(request("MOBI200",new Checkout.Item(third,1,1000000),new Checkout.Item(second,1,9000000)),buyer);
        assertEquals(1,quote.size());
        assertEquals(9850000,quote.getFirst().total());
    }
    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void concurrentRetryReadsCommittedOrderEvenWithAnOlderSnapshot() {
        var r=request("MOBI200",item(),new Checkout.Item(second,1,9000000));
        String token=r.token().toString();
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            tx.executeWithoutResult(ignored->{
                // Start the retry's InnoDB snapshot before the original request commits.
                accounts.current(buyer);
                var firstRequest=pool.submit(()->checkout.checkout(r,buyer));
                try {
                    var expected=firstRequest.get(10,TimeUnit.SECONDS);
                    assertEquals(1,expected.size());
                    assertEquals(expected,checkout.checkout(r,buyer));
                } catch(Exception e) {throw new AssertionError(e);}
            });
            assertEquals(1,stock(first));
            assertEquals(2,stock(second));
            assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM orders WHERE token=?",Integer.class,token));
        } finally {
            deleteCheckout(token);
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }
    void deleteCheckout(String token){
        db.update("DELETE e FROM order_events e JOIN orders t ON t.code=e.code WHERE t.token=?",token);
        db.update("DELETE l FROM order_lines l JOIN orders t ON t.code=l.code WHERE t.token=?",token);
        db.update("DELETE FROM orders WHERE token=?",token);
        db.update("DELETE FROM checkouts WHERE token=?",token);
    }
    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void lastDeviceRace() throws Exception {
        // Separate transactions must commit to make MySQL locks visible to both threads.
        db.update("UPDATE offers SET stock=1 WHERE id=?",first);
        var start=new CyclicBarrier(2);
        var left=request("",item());
        var right=request("",item());
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()) {
            var a=pool.submit(()->attempt(start,left,buyer));
            var b=pool.submit(()->attempt(start,right,other));
            assertEquals(1,a.get(15,TimeUnit.SECONDS)+b.get(15,TimeUnit.SECONDS));
            assertEquals(0,stock(first));
            assertEquals(1,db.queryForObject("SELECT COUNT(*) FROM order_lines WHERE offer=?",Integer.class,first));
        } finally {
            for(var r:List.of(left,right))deleteCheckout(r.token().toString());
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }
    int attempt(CyclicBarrier start,Checkout.Request r,MockHttpSession user) throws Exception {
        start.await(5,TimeUnit.SECONDS);
        try {return checkout.checkout(r,user).size();}
        catch(Problem e){assertEquals(409,e.status);return 0;}
    }
}
