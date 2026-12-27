import {useState,useEffect,useRef} from 'react'
import {Store,Check,Trash2,ArrowRight,Truck,CheckCircle2,TicketPercent,Banknote,RefreshCw,Clock3} from 'lucide-react'
import {useStore,api,orderLimit,money,offerLabel,go,sum,size,Phone,Heading,Empty,Field,Fail,Busy,formData,useQuery,DeliveryFields,cartKey,voucher} from './ui'
import {Quantity} from './catalog'
import {CheckoutInvoice,readInvoice} from './invoice'

function useLines(direct,showAll=false){
  const {models,cart,selectedCart}=useStore()
  const offers=models.flatMap(m=>m.offers)
  return (direct?[direct]:showAll?cart:selectedCart).map(l=>({...l,offer:offers.find(o=>o.id===l.id)}))
}

function Steps({step}){
  return <ol className="purchase-steps" aria-label="Tiến trình mua hàng">
    {['Giỏ hàng','Thanh toán','Hoàn tất'].map((title,i)=><li key={title} data-done={step>i} aria-current={i===step?'step':undefined}>
      <span>{i<step?<Check size={15}/>:i+1}</span>{title}
    </li>)}
  </ol>
}

export function Cart(){
  const {changeCart,cart,home,refresh,samples,models,add,cartVoucher,setVoucher}=useStore()
  const lines=useLines(null,true)
  const selected=lines.filter(l=>l.selected!==false)
  const orderOnline=selected.some(l=>l.offer?.online)
  useEffect(()=>{refresh()},[])
  const invalid=selected.some(l=>!l.offer||orderLimit(l.offer.stock)<l.qty)||selected.length>40
  const total=sum(selected,l=>(l.offer?.price||0)*l.qty)
  const eligible=!invalid&&total>=voucher.minimum
  const discount=cartVoucher&&eligible?voucher.amount:0
  function update(l,qty){
    changeCart(qty?cart.map(x=>x.id===l.id?{...x,qty}:x):cart.filter(x=>x.id!==l.id))
  }
  function choose(checked,id){
    changeCart(cart.map(l=>id==null||l.id===id?{...l,selected:checked}:l))
  }
  return <><Heading title={'Giỏ hàng ('+sum(cart,l=>l.qty)+')'}/>
    {!lines.length?samples?<div className="box stack sample-records">
      <h2>Chọn máy để thử đặt hàng</h2>
      {models.filter(m=>m.best.sample&&m.best.stock>0).slice(0,3).map(m=><div className="sample-line" key={m.id}>
        <Phone image={m.image}/><div><b>{m.name}</b><small>{size(m.best.storage)} · {m.best.color} · {offerLabel(m.best)}</small></div>
        <button className="outline" onClick={()=>add(m.best)}>Thêm</button>
      </div>)}
      <button className="link" onClick={home}>Xem tất cả điện thoại</button>
    </div>:<Empty title="Giỏ hàng của bạn đang trống"/>:<>
    {!orderOnline&&!samples&&<Steps step={0}/>}
    <div className="split"><div className="stack">
      <div className="box cart-items">
        <div className="row between select-items">
          <label className="row"><input type="checkbox" checked={selected.length===lines.length}
            ref={el=>{if(el)el.indeterminate=selected.length>0&&selected.length<lines.length}}
            onChange={e=>choose(e.target.checked)}/>Chọn tất cả</label>
          <small>{selected.length}/{lines.length} sản phẩm</small>
        </div>
        {lines.map(l=>{
          const o=l.offer
          return <div className="cartline" key={l.id}>
            <input type="checkbox" aria-label={'Chọn '+(o?o.name+' '+size(o.storage)+' '+o.color:l.label)} checked={l.selected!==false} onChange={e=>choose(e.target.checked,l.id)}/>
            {o?<><Phone image={o.image}/><div className="lineinfo"><a href={'#phone/'+o.model+'/'+o.id}><b>{o.name}</b></a>
              <small>{size(o.storage)} · {o.color}{o.preowned?' · Máy cũ':''}</small>
              <strong>{offerLabel(o)}</strong>{o.online&&<small>Đặt online</small>}{l.qty>orderLimit(o.stock)&&<Fail message={o.stock?'Tối đa '+orderLimit(o.stock)+' máy mỗi đơn':o.online?'Tạm hết lượt đặt':'Phiên bản đã hết hàng'}/>}</div>
              {o.stock>0&&(l.qty>orderLimit(o.stock)?<button className="outline" onClick={()=>update(l,orderLimit(o.stock))}>Giảm còn {orderLimit(o.stock)}</button>:
                <Quantity value={l.qty} max={o.stock} onChange={n=>update(l,n)}/>)}</>:<div className="lineinfo"><b>{l.label}</b><Fail message="Phiên bản đã ngừng bán"/></div>}
            <button className="icon" aria-label="Xóa sản phẩm" onClick={()=>update(l,0)}><Trash2 size={19}/></button>
          </div>
        })}
      </div>
      <button className="link" onClick={home}>Tiếp tục mua sắm</button>
    </div><div className="stack box summary">
      <h2>Tóm tắt đơn hàng</h2>
      <div className="cart-promotion">
        <div className="row"><TicketPercent size={20}/><b>{voucher.code}</b>
          <button className="link" disabled={!eligible&&!cartVoucher} onClick={()=>setVoucher(!cartVoucher)}>{cartVoucher?'Gỡ mã':'Áp dụng'}</button></div>
        <p>Giảm {money(voucher.amount)} cho đơn từ 10 triệu.</p>
        {!eligible&&!invalid&&<small>Chọn thêm {money(voucher.minimum-total)} để dùng mã.</small>}
      </div>
      <div className="stack calculations" aria-live="polite">
        <div className="row between"><span>Tiền hàng ({sum(selected,l=>l.qty)} máy)</span><b>{invalid?'—':money(total)}</b></div>
        {discount>0&&<div className="row between savings"><span>Giảm giá</span><b>−{money(discount)}</b></div>}
        <div className="row between total"><b>Tạm tính</b><strong>{invalid?'—':money(total-discount)}</strong></div>
      </div>
      <p>{orderOnline?'MobiGo sẽ kiểm tra các phiên bản đã chọn và phản hồi trước khi bạn thanh toán.':'Giao tiêu chuẩn miễn phí. Bạn có thể chọn cách nhận máy ở bước tiếp theo.'}</p>
      <button className="primary" disabled={invalid||!selected.length} onClick={()=>go(orderOnline?'order':samples?'try':'checkout')}>{orderOnline?'Đặt hàng':samples?'Đặt thử':'Thanh toán'} <ArrowRight size={18}/></button>
      {!selected.length&&<small>Chọn ít nhất một sản phẩm để tiếp tục.</small>}
      {invalid&&<Fail message={selected.length>40?'Mỗi đơn mua tối đa 40 phiên bản. Hãy chọn ít sản phẩm hơn.':'Cập nhật số lượng hoặc bỏ chọn sản phẩm không đủ hàng.'}/>}
    </div></div></>}
  </>
}
function pendingCheckout(key){
  try{
    const saved=JSON.parse(sessionStorage.getItem(key))
    if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(saved?.token))return saved
  }catch{}
  return null
}
export function Checkout({direct}){
  const {user,finishCart,cartVoucher,setVoucher,notify,refresh,preferredStore,preferStore}=useStore()
  const lines=useLines(direct)
  const [saved,,addressError]=useQuery("address")
  const [options]=useQuery("health")
  const [policy,,policyError]=useQuery('store-policy')
  const [locations,reloadLocations,locationError]=useQuery('pickup-locations')
  const pickupAvailable=!locationError&&!!locations?.length
  const [online,setOnline]=useState(false)
  const product=lines[0]?.offer
  const back=direct?(product?'phone/'+product.model+'/'+direct.id:'home'):'cart'
  const initialCode=!direct&&cartVoucher&&sum(lines,l=>(l.offer?.price||0)*l.qty)>=voucher.minimum?voucher.code:''
  const [coupon,setCoupon]=useState(initialCode),[code,type]=useState(initialCode),[express,toggle]=useState(false)
  function apply(value){
    setCoupon(value)
    if(!direct)setVoucher(value.toUpperCase()===voucher.code)
  }
  const [pickupMode,choosePickupMode]=useState(!!preferredStore),[selection,selectPickup]=useState(preferredStore)
  const pickup=pickupMode&&pickupAvailable?locations.find(p=>p.id===selection?.id&&p.version===selection.version):null
  const depositRequired=(policy?.depositPercent||0)>0
  const payOnline=depositRequired?!pickupMode:online
  const [quote,setQuote]=useState(null),[error,fail]=useState(''),[busy,setBusy]=useState(false)
  const [refreshable,setRefreshable]=useState(false),[requoting,setRequoting]=useState(false),[quoteVersion,nextQuote]=useState(0)
  const pendingKey='mg-pending-'+user.id
  const [pending,setPending]=useState(()=>pendingCheckout(pendingKey))
  const [token]=useState(()=>pending?.token||crypto.randomUUID())
  const [retry,setRetry]=useState(0),[unverified,setUnverified]=useState(false)
  const lock=useRef(false)

  useEffect(()=>{
    if(!pending)return
    let active=true
    setUnverified(false)
    api('checkouts/'+pending.token).then(codes=>{
      if(!active)return
      if(!Array.isArray(codes))throw new Error()
      sessionStorage.removeItem(pendingKey)
      if(!codes.length){setPending(null);return}
      finishCart(pending.cart)
      preferStore(null)
      location.replace('#orders')
      notify('Đã tìm thấy đơn hàng vừa đặt. Bạn không cần đặt lại.')
      refresh()
    }).catch(()=>{if(active)setUnverified(true)})
    return ()=>{active=false}
  },[pending,retry])
  const items=lines.map(l=>({offer:l.id,qty:l.qty,price:l.offer?.price||0}))
  const request={items,coupon,express:!pickupMode&&express,...(pickup&&{pickupLocation:pickup.id,pickupVersion:pickup.version})}
  const fingerprint=JSON.stringify(request)
  useEffect(()=>{
    if(!items.length||pending||pickupMode&&!pickup){
      setQuote(null);fail('');setRefreshable(false)
      return
    }
    let active=true
    fail('');setQuote(null);setRefreshable(false)
    api('quote',request).then(result=>{if(active)setQuote({result,fingerprint,quoteVersion})}).catch(e=>{
      if(active){fail(e.message);setRefreshable(!e.status||e.status>=500||e.status===409)}
    })
    return ()=>{active=false}
  },[fingerprint,pending,quoteVersion,pickupMode,pickup?.id])
  const parcels=(!pickupMode||pickup)&&quote?.fingerprint===fingerprint&&quote.quoteVersion===quoteVersion?quote.result:null
  const checkStock=payOnline&&parcels?.some(p=>p.deposit>0&&p.lines.some(l=>l.openingStock))
  async function refreshQuote(){
    setRequoting(true)
    if(pickupMode)reloadLocations()
    if(await refresh())nextQuote(n=>n+1)
    setRequoting(false)
  }
  async function place(e){
    e.preventDefault()
    if(lock.current||!parcels||pending||!policy||payOnline&&!options?.payos)return
    const fields=formData(e)
    const {recipient,phone,address,note}=fields
    const invoice=readInvoice(fields)
    const attempt={token,cart:direct?null:cartKey(lines)}
    lock.current=true;setBusy(true);fail('')
    try{
      // Persist only the retry ID and product quantities, never the delivery form.
      sessionStorage.setItem(pendingKey,JSON.stringify(attempt))
      const result=await api(payOnline?'checkout/payos':'checkout',{...request,token,recipient,phone:phone.trim(),address,note,invoice})
      if(!Array.isArray(result)||!result.length)throw new Error()
      sessionStorage.removeItem(pendingKey)
      finishCart(attempt.cart)
      preferStore(null)
      if(checkStock){
        refresh()
        location.replace('#orders')
        notify('Đã giữ máy. Bạn có thể đặt cọc trong Đơn hàng sau khi cửa hàng xác nhận.')
        return
      }
      if(payOnline){
        try{
          const {url}=await api('payos/'+result[0]+'/link',{})
          location.replace(url)
        }catch{
          location.replace('#orders')
          setTimeout(()=>notify('Đã lưu yêu cầu. Mở lại payOS trong Đơn hàng để tiếp tục thanh toán.'),100)
        }
        return
      }
      sessionStorage.setItem('mg-success-'+user.id,result.join(','))
      sessionStorage.setItem('mg-success-pickup-'+user.id,pickupMode?'1':'0')
      location.replace('#success/'+result.join(','))
      refresh()
    }catch(err){
      if(!err.status||err.status>=500){
        fail('Chưa nhận được phản hồi đặt hàng. Hãy kiểm tra đơn trước khi đặt lại.')
        setPending(attempt)
        return
      }
      sessionStorage.removeItem(pendingKey)
      if(err.status===401){notify(err.message);location.reload();return}
      fail(err.message)
      if(err.status===409){setQuote(null);setRefreshable(true);if(pickupMode)reloadLocations()}
    }finally{lock.current=false;setBusy(false)}
  }
  if(pending)return <div className="box empty">
    {unverified?<><h2>Chưa thể kiểm tra đơn vừa gửi</h2>
      <p>Hãy kết nối lại mạng để kiểm tra trước khi đặt thêm đơn.</p>
      <button className="primary" onClick={()=>setRetry(n=>n+1)}>Kiểm tra lại</button></>:
      <p role="status">Đang kiểm tra đơn vừa gửi…</p>}
    <a className="link" href="#orders">Xem đơn hàng của tôi</a>
  </div>
  if(!lines.length)return <Empty title="Chưa chọn sản phẩm" label="Xem giỏ hàng" action={()=>go("cart")}/>
  return <><Heading title="Thanh toán" back={back}/><Steps step={1}/>
    <form className="split checkout" onSubmit={place}>
      <div className="stack">
        <div className="stack box"><h2 className="row">{pickupMode?<Store/>:<Truck/>}Cách nhận hàng</h2>
          <div className="choices" role="group" aria-label="Cách nhận hàng">
            <label className="row"><input type="radio" name="fulfillment" checked={!pickupMode} disabled={busy} onChange={()=>{choosePickupMode(false);preferStore(null)}}/>Giao tận nơi</label>
            <label className="row"><input type="radio" name="fulfillment" checked={pickupMode} disabled={busy||!pickupAvailable} aria-describedby={pickupAvailable?undefined:'pickup-status'} onChange={()=>choosePickupMode(true)}/>Nhận tại cửa hàng</label>
          </div>
          {!pickupAvailable&&<div id="pickup-status" className="stack hint" role="status">
            <span>{locationError?'Chưa tải được danh sách điểm nhận.':locations?'Hiện chưa có điểm nhận mở. Bạn có thể chọn giao tận nơi.':'Đang kiểm tra điểm nhận…'}</span>
            {(locationError||locations)&&<div className="row"><button className="link" type="button" disabled={busy} onClick={reloadLocations}><RefreshCw size={15}/> Tải lại điểm nhận</button></div>}
          </div>}
          {pickupMode?pickupAvailable&&<>
            <div className="row between"><b>Điểm nhận hàng</b>
              <button type="button" className="link" onClick={reloadLocations} disabled={busy}><RefreshCw size={15}/> Tải lại điểm nhận</button>
            </div>
            {selection&&!pickup&&<p role="alert" className="fail">Điểm nhận vừa thay đổi. Vui lòng chọn lại cửa hàng.</p>}
            <div className="pickup-choices" role="radiogroup" aria-label="Điểm nhận hàng">
              {locations.map(point=><label key={point.id}>
                <input type="radio" name="pickup" required checked={pickup?.id===point.id} disabled={busy} onChange={()=>{selectPickup(point);preferStore(null)}}/>
                <span><b>{point.name}</b><small>{point.address}</small><small><Clock3 size={14}/> {point.hours}</small></span>
              </label>)}
            </div>
            {pickup&&<p>{pickup.appointment?'Nhân viên sẽ gửi địa chỉ quầy cụ thể trong Đơn hàng. ':''}Đến nhận sau khi đơn chuyển sang “Sẵn sàng nhận tại cửa hàng”.</p>}
          </>:<>
            <label className="row"><input type="radio" name="shipping" value="standard" checked={!express} disabled={busy} onChange={()=>toggle(false)}/>Tiêu chuẩn · 3–5 ngày · Miễn phí</label>
            <label className="row"><input type="radio" name="shipping" value="express" checked={express} disabled={busy} onChange={()=>toggle(true)}/>Giao nhanh · 1–2 ngày · 50.000₫ cho cả đơn</label>
          </>}
        </div>
        <div className="stack box"><h2>Thông tin nhận hàng</h2>
          {saved||addressError?<DeliveryFields user={user} saved={saved} pickup={pickupMode}/>:<Busy/>}
          <Field name="note" label="Ghi chú (tùy chọn)" required={false} maxLength="300"/>
        </div>
        <div className="stack box"><h2 className="row"><Banknote/>Phương thức thanh toán</h2>
          {depositRequired?pickupMode?<>
            <b>Thanh toán tại cửa hàng khi nhận máy</b><p>Cửa hàng giữ máy trong {policy.pickupHoursAfterReady} giờ sau khi báo sẵn sàng.</p>
          </>:<>
            <b>Đặt cọc {policy.depositPercent}% qua payOS</b>
            {checkStock&&<p className="hint">Đơn trừ kho ngay và được giữ tối đa 48 giờ để kiểm hàng. Sau khi nhân viên xác nhận đủ máy, mở Đơn hàng trong 24 giờ để đặt cọc. Bạn có thể hủy miễn phí trước khi mở payOS.</p>}
            <p>Phiên đặt cọc có hiệu lực {policy.depositMinutes} phút. Đơn chuyển sang chờ xác nhận sau khi hệ thống nhận tiền cọc. Bạn thanh toán phần còn lại khi nhận máy.</p>
            {options&&!options.payos&&<Fail message="Kênh đặt cọc đang gián đoạn. Vui lòng thử lại sau."/>}
          </>:<>
            <label className="row"><input type="radio" name="payment" value="cod" checked={!online} disabled={busy} onChange={()=>setOnline(false)}/>{pickupMode?'Thanh toán tại cửa hàng':'Thanh toán khi nhận hàng (COD)'}</label>
            {options?.payos&&<label className="row"><input type="radio" name="payment" value="payos" checked={online} disabled={busy} onChange={()=>setOnline(true)}/>Chuyển khoản bằng mã QR qua payOS</label>}
            <p>{online?'Giữ hàng 15 phút để thanh toán cả đơn.':'Trả tiền cho toàn bộ đơn khi nhận hàng.'}</p>
          </>}
        </div>
        <CheckoutInvoice user={user} disabled={busy}/>
      </div>
      <div className="box stack summary"><h2>Chi tiết thanh toán</h2>
        <div className="row voucher"><input aria-label="Mã giảm giá" placeholder="Mã giảm giá" value={code} disabled={busy||!!coupon} onChange={e=>type(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();apply(code.trim())}}}/>
          <button type="button" className="outline" disabled={busy||!code.trim()} onClick={()=>apply(coupon?'':code.trim())}>{coupon?'Gỡ mã':'Áp dụng'}</button></div>
        {!coupon&&<button type="button" className="link" disabled={busy||!!parcels&&parcels[0].subtotal<voucher.minimum} onClick={()=>{apply(voucher.code);type(voucher.code)}}>Dùng MOBI200 · Giảm 200.000₫ từ 10 triệu</button>}
        {!error&&!parcels&&(!pickupMode||pickup)&&<Busy/>}
        {parcels?.map(p=><div className="parcel" key="order">
          {p.lines.map(l=><p className="quote-item" key={l.id}>
            <Phone image={lines.find(row=>row.id===l.id)?.offer?.image}/><span>{l.label}<b>{l.qty} × {money(l.price)}</b></span>
          </p>)}
          <div className="row between"><span>Tiền hàng</span>{money(p.subtotal)}</div>
          <div className="row between"><span>{pickupMode?'Nhận tại '+pickup.name:'Phí giao'}</span>{money(p.shipping)}</div>
          {p.discount>0&&<div className="row between savings"><span>Giảm giá</span>−{money(p.discount)}</div>}
          {!!p.deposit&&<>
            <div className="row between"><span>{checkStock?'Cọc sau khi xác nhận':'Đặt cọc ngay'}</span><b>{money(p.deposit)}</b></div>
            <div className="row between"><span>Trả khi nhận máy</span><b>{money(p.balance)}</b></div>
          </>}
          {!p.deposit&&<div className="row between"><b>{payOnline?'Giá trị đơn':'Trả khi nhận'}</b><b>{money(p.total)}</b></div>}</div>)}
        {parcels&&<div className="row between total"><b>Tổng cộng</b><strong>{money(sum(parcels,p=>p.total))}</strong></div>}
        <Fail message={error||policyError}/>
        {refreshable&&<button type="button" className="outline" disabled={requoting} onClick={refreshQuote}><RefreshCw size={17}/>{requoting?'Đang cập nhật…':'Cập nhật giá và tồn kho'}</button>}
        <button className="primary" disabled={busy||!parcels||!policy||payOnline&&!options?.payos||(!saved&&!addressError)}>
          {busy?'Đang xử lý…':depositRequired?(pickupMode?'Giữ máy tại cửa hàng':checkStock?'Đặt giao và chờ xác nhận cọc':'Tiếp tục đặt cọc'):online?'Tiếp tục đến payOS':'Xác nhận đặt hàng'}
        </button>
        <a href={'#'+back} className="link">{direct?'Quay lại sản phẩm':'Quay lại giỏ hàng'}</a>
      </div>
    </form></>
}
export function Success({codes}){
  const {user}=useStore()
  if(!codes||sessionStorage.getItem('mg-success-'+user.id)!==codes)return <Empty title="Xem lại đơn hàng của bạn" label="Đơn hàng" action={()=>go('orders')}/>
  const pickup=sessionStorage.getItem('mg-success-pickup-'+user.id)==='1'
  return <><Steps step={2}/><div className="box empty"><CheckCircle2 size={54}/><h1>{pickup?'Đã gửi yêu cầu giữ máy':'Đặt hàng thành công!'}</h1>
    <p>{pickup?'Theo dõi mã giữ máy và đến cửa hàng khi được báo sẵn sàng.':'Mã đơn hàng của bạn'}</p>{codes?.split(',').map(c=><b key={c}>{c}</b>)}
    <a className="primary" href="#orders">Theo dõi đơn hàng</a>
    <a href="#home" className="link">Tiếp tục mua sắm</a></div></>
}
