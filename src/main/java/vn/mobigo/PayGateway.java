package vn.mobigo;

import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import vn.payos.PayOS;
import vn.payos.core.ClientOptions;
import vn.payos.exception.PayOSException;
import vn.payos.model.v2.paymentRequests.*;
import vn.payos.model.webhooks.WebhookData;

@Component
class PayGateway {
    private final PayOS client;
    private final String callback;
    private volatile boolean webhookReady;

    PayGateway(@Value("${payos.client-id:}") String id,@Value("${payos.api-key:}") String key,
               @Value("${payos.checksum-key:}") String checksum,@Value("${mobigo.public-url:}") String url) {
        if(id.isBlank() && key.isBlank() && checksum.isBlank()) {
            client=null;
            callback=null;
            return;
        }
        if(id.isBlank() || key.isBlank() || checksum.isBlank() || !url.matches("https://[a-zA-Z0-9.-]+"))
            throw new IllegalStateException("Missing payOS credentials or HTTPS MOBIGO_PUBLIC_URL");
        callback=url+"/payos/return";
        client=new PayOS(ClientOptions.builder().clientId(id).apiKey(key).checksumKey(checksum)
                .timeoutMs(7000).maxRetries(0).build());
    }

    boolean enabled(){return client!=null;}
    boolean webhookReady(){return webhookReady;}

    @EventListener(ApplicationReadyEvent.class)
    void registerWebhook() {
        // Only our dedicated AWS channel is enrolled. Local/test clients must never replace a live URL.
        if(!enabled() || System.getenv("MOBIGO_REVISION")==null ||
           "true".equals(System.getenv("MOBIGO_SKIP_REGISTRATION"))) return;
        String url=callback.replace("/payos/return","/api/payos/webhook");
        Thread.startVirtualThread(()->{
            for(int attempt=0;attempt<4;attempt++){
                try {
                    var response=client.webhooks().confirm(url);
                    webhookReady=url.equals(response.getWebhookUrl());
                    if(webhookReady)return;
                } catch(RuntimeException e) {
                    org.slf4j.LoggerFactory.getLogger(PayGateway.class).warn("payOS registration failed ({})",e.getClass().getSimpleName());
                }
                try {Thread.sleep(15000);}
                catch(InterruptedException ex){Thread.currentThread().interrupt();return;}
            }
        });
    }
    record Link(String id,String url){}
    record Status(String id,long code,long amount,long paid,PaymentLinkStatus state){}
    record IssuedInvoice(String id,String number,LocalDate issuedOn){}

    List<IssuedInvoice> issuedInvoices(String link) {
        if(!enabled())throw new Problem(503,"payOS chưa được cấu hình.");
        try {
            var response=client.paymentRequests().invoices().get(link);
            if(response.getInvoices()==null)return List.of();
            return response.getInvoices().stream().map(invoice->{
                String id=invoice.getInvoiceId(),number=invoice.getInvoiceNumber();
                if(id==null||!id.matches("[A-Za-z0-9_-]{1,128}")||number==null||invoice.getIssuedTimestamp()==null)
                    throw unavailable();
                var date=Instant.ofEpochMilli(invoice.getIssuedTimestamp()).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toLocalDate();
                return new IssuedInvoice(id,number,date);
            }).toList();
        }catch(PayOSException | IllegalArgumentException e){throw unavailable();}
    }

    byte[] invoicePdf(String link,String document) {
        if(!enabled())throw new Problem(503,"payOS chưa được cấu hình.");
        if(document==null||!document.matches("[A-Za-z0-9_-]{1,128}"))throw unavailable();
        try {
            byte[] data=client.paymentRequests().invoices().download(document,link).getData();
            if(data==null||data.length<5||data.length>4_000_000||
                data[0]!='%'||data[1]!='P'||data[2]!='D'||data[3]!='F'||data[4]!='-')throw unavailable();
            return data;
        }catch(PayOSException | IllegalArgumentException e){throw unavailable();}
    }

    Link create(long code,long amount,long expires) {
        try {
            var response=client.paymentRequests().create(CreatePaymentLinkRequest.builder()
                .orderCode(code).amount(amount).description("MG"+(code%10000000))
                .expiredAt(expires).returnUrl(callback).cancelUrl(callback).build());
            var url=URI.create(response.getCheckoutUrl());
            if(response.getOrderCode()!=code || response.getAmount()!=amount ||
               !"VND".equals(response.getCurrency()) || response.getPaymentLinkId().isBlank() ||
               !"https".equals(url.getScheme()) || !"pay.payos.vn".equals(url.getHost()) ||
               url.getUserInfo()!=null || url.getPort()!=-1)
                throw unavailable();
            return new Link(response.getPaymentLinkId(),url.toString());
        } catch(PayOSException | IllegalArgumentException ex) {throw unavailable();}
    }

    Status query(String link) {
        try {
            var r=client.paymentRequests().get(link);
            if(!Objects.equals(r.getId(),link)) throw unavailable();
            return new Status(r.getId(),r.getOrderCode(),r.getAmount(),r.getAmountPaid(),r.getStatus());
        } catch(PayOSException ex) {throw unavailable();}
    }

    WebhookData verify(String body) {
        try {return client.webhooks().verify(body);}
        catch(PayOSException | IllegalArgumentException ex) {
            throw new Problem(400,"Webhook payOS không hợp lệ.");
        }
    }

    private Problem unavailable() {return new Problem(502,"Không thể kết nối payOS. Hãy thử lại từ Đơn hàng.");}
}
