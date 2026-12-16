package vn.mobigo;

import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.annotation.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={
    "spring.datasource.url=jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8",
    "spring.datasource.username=mobigo"
})
@Transactional
class CommerceTest {
    @Autowired JdbcTemplate db;
    @Autowired Checkout checkout;
    @Autowired Orders orders;
    @Autowired Catalog catalog;
    @Autowired Accounts accounts;
    long first,second;
    MockHttpSession buyer=session(4), seller=session(2), other=session(3);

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
        for(var session:List.of(buyer,seller,other)){
            session.setAttribute("loginVersion",loginVersion((Long)session.getAttribute("user")));
        }
        first=offer(2,10000000,2);
        second=offer(3,9000000,3);
    }
    String loginVersion(long id){
        return db.queryForObject("SELECT LEFT(password_hash,32) FROM accounts WHERE id=?",String.class,id);
    }
    @Test void addressAndPassword(){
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
        assertThrows(Problem.class,()->accounts.password(new Accounts.Password("wrong","New-password-123"),request));
        accounts.password(new Accounts.Password("Test-old-123","New-password-123"),request);
        assertEquals(4,accounts.current(buyer).id());
        assertThrows(Problem.class,()->accounts.current(stale));
    }
    int stock(long id){return db.queryForObject("SELECT stock FROM offers WHERE id=?",Integer.class,id);}
    Checkout.Request request(String coupon,Checkout.Item... lines){
        return new Checkout.Request(UUID.randomUUID(),"Khách thử","0900000000","Địa chỉ giao thử nghiệm","",coupon,true,List.of(lines));
    }
    Checkout.Item item(){return new Checkout.Item(first,1,10000000);}
    String buy() throws Exception {return checkout.checkout(request("",item()),buyer).getFirst();}
    void move(String code,String step){orders.transition(code,new Orders.Change(step,"Kiểm thử"),seller);}
    void deliver(String code){move(code,"CONFIRMED");move(code,"SHIPPING");move(code,"DELIVERED");}

    @Test void splitAndPriceByShop() throws Exception {
        var r=request("MOBI200",item(),new Checkout.Item(second,1,9000000));
        var quote=checkout.quote(r,buyer);
        assertEquals(2,quote.size());
        assertEquals(9850000,quote.getFirst().total());
        assertEquals(9050000,quote.getLast().total());
        assertEquals(2,stock(first));
        var codes=checkout.checkout(r,buyer);
        assertEquals(2,codes.size());
        assertEquals(1,stock(first));
        assertEquals(2,stock(second));
        assertEquals(18900000,db.queryForObject("SELECT SUM(subtotal-discount+shipping) FROM orders WHERE token=?",Long.class,r.token().toString()));
        assertEquals(codes,checkout.checkout(r,buyer));
        assertEquals(1,stock(first));
        var changed=new Checkout.Request(r.token(),r.recipient(),r.phone(),r.address(),"Sửa ghi chú","",true,r.items());
        assertThrows(Problem.class,()->checkout.checkout(changed,buyer));
    }
    @Test void validationAndOwnership() {
        assertThrows(Problem.class,()->checkout.quote(request("",item()),new MockHttpSession()));
        assertThrows(Problem.class,()->checkout.quote(request("",item()),seller));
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
        var edit=new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,9,false,0);
        assertThrows(Problem.class,()->catalog.save(edit,other));
        assertThrows(Problem.class,()->catalog.save(edit,buyer));
        buy();
        assertThrows(Problem.class,()->catalog.save(edit,seller));
        assertEquals(1,stock(first));
        catalog.save(new Catalog.Offer(first,1,"Xanh",256,10000000,10000000,1,false,1),seller);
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
    @Test void approvalIsAdminOnly(){
        String name="shop"+UUID.randomUUID();
        var request=new Accounts.Application(name);
        accounts.apply(request,buyer);
        var decision=new Accounts.Decision(true);
        assertThrows(Problem.class,()->accounts.decide(4,decision,seller));
        assertFalse(accounts.current(buyer).seller());
        var admin=session(1);
        admin.setAttribute("loginVersion",loginVersion(1));
        accounts.decide(4,decision,admin);
        assertTrue(accounts.current(buyer).seller());
        assertEquals(name,accounts.current(buyer).shop());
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
            for(var r:List.of(left,right)){
                String token=r.token().toString();
                db.update("DELETE e FROM order_events e JOIN orders t ON t.code=e.code WHERE t.token=?",token);
                db.update("DELETE l FROM order_lines l JOIN orders t ON t.code=l.code WHERE t.token=?",token);
                db.update("DELETE FROM orders WHERE token=?",token);
                db.update("DELETE FROM checkouts WHERE token=?",token);
            }
            db.update("DELETE FROM offers WHERE id IN (?,?)",first,second);
        }
    }
    int attempt(CyclicBarrier start,Checkout.Request r,MockHttpSession user) throws Exception {
        start.await(5,TimeUnit.SECONDS);
        try {return checkout.checkout(r,user).size();}
        catch(Problem e){assertEquals(409,e.status);return 0;}
    }
}
