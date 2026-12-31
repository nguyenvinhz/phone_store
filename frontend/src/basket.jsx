import {useState,useEffect,useRef} from 'react'
import {ShoppingCart,Store,Check,Trash2,ArrowRight,Truck,CheckCircle2,TicketPercent,Banknote,RefreshCw,Clock3,ChevronDown,ShieldCheck,MapPin,Search,X,Copy} from 'lucide-react'
import {useStore,api,orderLimit,money,offerLabel,go,sum,size,Phone,Heading,Empty,Field,Fail,Busy,formData,useQuery,DeliveryFields,cartKey,voucher,Modal} from './ui'
import {VariantOptions} from './variants'
import {matchLocations,PickupTicket} from './pickup'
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

function CartVariant({line,model,close,changeDirect,onChoose}){
  const {cart,changeCart,notify}=useStore()
  const [chosen,select]=useState(line.id)
  const offers=onChoose?model.offers.filter(o=>!o.online):model.offers
  const offer=offers.find(o=>o.id===chosen)
  if(!offer)return <Modal title="Đổi phiên bản" close={close}><p>Phiên bản đã ngừng bán. Hãy chọn lại từ danh mục.</p></Modal>
  const existing=!changeDirect&&cart.find(l=>l.id===chosen&&l.id!==line.id)
  const quantity=line.qty+(existing?.qty||0)
  const different=existing&&(existing.selected!==false)!==(line.selected!==false)
  const short=quantity>orderLimit(offer.stock)
  function replace(){
    if(short||different||chosen===line.id)return
    if(changeDirect)changeDirect(chosen,quantity)
    else{
      const label=[model.name,size(offer.storage),offer.color].join(' · ')
      changeCart(cart.filter(l=>l.id!==chosen).map(l=>l.id===line.id?{...l,id:chosen,qty:quantity,label}:l))
      notify(existing?'Đã gộp các máy cùng phiên bản':'Đã cập nhật phiên bản trong giỏ')
    }
    onChoose?.(offer)
    close()
  }
  return <Modal title="Đổi phiên bản" close={close}><div className="stack variant-editor">
    <div className="row"><Phone offer={offer}/><div><b>{model.name}</b><small>{size(offer.storage)} · {offer.color}</small><strong>{offerLabel(offer)}</strong></div></div>
    <VariantOptions offers={offers} offer={offer} select={select}/>
    {different?<Fail message="Hai phiên bản có lựa chọn thanh toán khác nhau. Hãy chọn cả hai hoặc bỏ chọn cả hai trước khi gộp."/>:
      short?<Fail message={offer.stock?'Chỉ có thể mua tối đa '+orderLimit(offer.stock)+' máy phiên bản này.':'Phiên bản này đã hết hàng.'}/>:
      <div className="row between"><span>{existing?'Sau khi gộp · ':''}{quantity} máy</span><b>{money(quantity*offer.price)}</b></div>}
    <div className="row actions"><button className="outline" onClick={close}>Hủy</button>
      <button className="primary" onClick={replace} disabled={different||short||chosen===line.id}>{changeDirect?'Chọn phiên bản':existing?'Gộp phiên bản':'Cập nhật giỏ'}</button></div>
  </div></Modal>
}
export function Cart(){
  const {changeCart,cart,home,refresh,samples,models,add,cartVoucher,setVoucher}=useStore()
  const [editing,edit]=useState(null)
  const lines=useLines(null,true)
  const edited=lines.find(l=>l.id===editing)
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
        <Phone offer={m.best}/><div><b>{m.name}</b><small>{size(m.best.storage)} · {m.best.color} · {offerLabel(m.best)}</small></div>
        <button className="outline" onClick={()=>add(m.best)}>Thêm</button>
      </div>)}
      <button className="link" onClick={home}>Xem tất cả điện thoại</button>
    </div>:<Empty icon={ShoppingCart} title="Giỏ hàng của bạn đang trống"/>:<>
    {!orderOnline&&!samples&&<Steps step={0}/>}
    {edited?.offer&&<CartVariant line={edited} model={models.find(m=>m.id===edited.offer.model)} close={()=>edit(null)}/>}
    <div className="split cart-page"><div className="stack">
      <div className="box cart-items">
        <div className="row between select-items">
          <label className="row"><input type="checkbox" checked={selected.length===lines.length}
            ref={el=>{if(el)el.indeterminate=selected.length>0&&selected.length<lines.length}}
            onChange={e=>choose(e.target.checked)}/>Chọn tất cả</label>
          <small>{selected.length}/{lines.length} sản phẩm</small>
        </div>
        {lines.map(l=>{
          const o=l.offer
          return <div className="cartline" key={l.id} data-selected={l.selected!==false}>
            <input type="checkbox" aria-label={'Chọn '+(o?o.name+' '+size(o.storage)+' '+o.color:l.label)} checked={l.selected!==false} onChange={e=>choose(e.target.checked,l.id)}/>
            {o?<><Phone offer={o}/><div className="lineinfo"><a href={'#phone/'+o.model+'/'+o.id}><b>{o.name}</b></a>
              <button className="change-variant" onClick={()=>edit(l.id)} aria-label={'Đổi phiên bản '+o.name+' '+size(o.storage)+' '+o.color}>
                {size(o.storage)} · {o.color}{o.preowned?' · Máy cũ':''} <ChevronDown size={15}/></button>
              <strong>{offerLabel(o)}</strong>{o.online&&<small>Đặt online</small>}{l.qty>orderLimit(o.stock)&&<Fail message={o.stock?'Tối đa '+orderLimit(o.stock)+' máy mỗi đơn':o.online?'Tạm hết lượt đặt':'Phiên bản đã hết hàng'}/>}</div>
              {o.stock>0&&(l.qty>orderLimit(o.stock)?<button className="outline" onClick={()=>update(l,orderLimit(o.stock))}>Giảm còn {orderLimit(o.stock)}</button>:
                <Quantity value={l.qty} max={o.stock} onChange={n=>update(l,n)}/>)}</>:<div className="lineinfo"><b>{l.label}</b><Fail message="Phiên bản đã ngừng bán"/></div>}
            {o&&o.price!=null&&<div className="line-total"><small>Thành tiền</small><b>{money(o.price*l.qty)}</b></div>}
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
        {!invalid&&<progress aria-label="Giá trị đơn đủ điều kiện giảm giá" max={voucher.minimum} value={Math.min(total,voucher.minimum)}/>}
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
const lineName=line=>line.offer?[line.offer.name,size(line.offer.storage),line.offer.color].join(' · '):line.label||'Phiên bản đã chọn'
const linePrices=lines=>new Map(lines.map(l=>[l.id,l.offer?.price]))

function StockReview({lines,problems,edit,changeDirect,disabled}){
  const {models,cart,changeCart}=useStore()
  function adjust(id,qty){
    if(changeDirect)changeDirect(id,qty)
    else changeCart(cart.map(l=>l.id!==id?l:qty?{...l,qty}:{...l,selected:false}))
  }
  return <section className="quote-review" aria-label="Cập nhật sản phẩm">
    <h3>Kiểm tra lại số lượng</h3>
    {problems.map(line=>{
      const o=line.offer
      const max=orderLimit(o?.stock||0)
      const alternative=models.find(m=>m.id===o?.model)?.offers.some(x=>
        x.id!==line.id&&!x.online&&orderLimit(x.stock)>=line.qty)
      return <div key={line.id}>
        <b>{lineName(line)}</b>
        <p>{!o?'Phiên bản đã ngừng bán.':max?'Bạn chọn '+line.qty+' máy. Hiện có thể mua '+max+' máy.':'Phiên bản này hiện không có sẵn.'}</p>
        <div className="row wraprow">
          {max>0&&<button type="button" className="outline" disabled={disabled} onClick={()=>adjust(line.id,max)}>Giảm còn {max} máy</button>}
          {alternative&&<button type="button" className="outline" disabled={disabled} onClick={()=>edit(line.id)}>Đổi phiên bản</button>}
          {lines.length>1&&<button type="button" className="link" disabled={disabled} onClick={()=>adjust(line.id,0)}>Để lại trong giỏ</button>}
        </div>
      </div>
    })}
  </section>
}

export function Checkout({direct,changeDirect}){
  const {user,models,finishCart,cartVoucher,setVoucher,notify,refresh,preferredStore,preferStore}=useStore()
  const lines=useLines(direct)
  const [editing,edit]=useState(null)
  const edited=lines.find(l=>l.id===editing)
  const [accepted,accept]=useState(()=>linePrices(lines))
  const changes=lines.filter(l=>l.offer?.price!=null&&accepted.get(l.id)!=null&&accepted.get(l.id)!==l.offer.price)
  const shortages=lines.filter(l=>!l.offer||l.qty>orderLimit(l.offer.stock))
  const insufficient=shortages.length>0
  const subtotal=sum(lines,l=>(l.offer?.price||0)*l.qty)
  const [saved,,addressError]=useQuery("address")
  const [changedAddress,remember]=useState(null),[another,chooseAnother]=useState(false)
  const [savingAddress,setSavingAddress]=useState(false),[addressIssue,reportAddress]=useState('')
  const preferred=changedAddress||saved
  async function saveDefault(e){
    const form=e.currentTarget.form
    const contact={}
    for(const name of ['recipient','phone','address']){
      const input=form.elements.namedItem(name)
      if(!input.reportValidity())return
      contact[name]=input.value.trim()
    }
    setSavingAddress(true)
    reportAddress('')
    try{
      await api('address',contact)
      remember(contact)
      chooseAnother(false)
      notify('Đã lưu địa chỉ mặc định')
    }catch(e){reportAddress(e.message)}
    finally{setSavingAddress(false)}
  }
  const [options,reloadOptions,optionsError]=useQuery("health")
  const [policy,reloadPolicy,policyError]=useQuery('store-policy')
  const [locations,reloadLocations,locationError]=useQuery('pickup-locations')
  const pickupAvailable=!locationError&&!!locations?.length
  const [online,setOnline]=useState(false)
  const product=lines[0]?.offer
  const back=direct?(product?'phone/'+product.model+'/'+direct.id:'home'):'cart'
  const initialCode=!direct&&cartVoucher&&subtotal>=voucher.minimum?voucher.code:''
  const [coupon,setCoupon]=useState(initialCode),[code,type]=useState(initialCode),[express,toggle]=useState(false)
  const belowMinimum=coupon.toUpperCase()===voucher.code&&subtotal<voucher.minimum
  function apply(value){
    setCoupon(value)
    if(!direct)setVoucher(value.toUpperCase()===voucher.code)
  }
  const [pickupMode,choosePickupMode]=useState(!!preferredStore),[selection,selectPickup]=useState(preferredStore)
  const [locationQuery,searchLocations]=useState('')
  const points=matchLocations(locations||[],locationQuery)
  const pickup=pickupMode&&pickupAvailable?locations.find(p=>p.id===selection?.id&&p.version===selection.version):null
  function filterLocations(value){
    searchLocations(value)
    if(selection&&!matchLocations([selection],value).length){
      selectPickup(null)
      preferStore(null)
    }
  }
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
  const request={items,coupon:belowMinimum?'':coupon,express:!pickupMode&&express,...(pickup&&{pickupLocation:pickup.id,pickupVersion:pickup.version})}
  const fingerprint=JSON.stringify(request)
  useEffect(()=>{
    if(!items.length||pending||insufficient||pickupMode&&!pickup){
      setQuote(null);fail('');setRefreshable(false)
      return
    }
    let active=true
    fail('');setQuote(null);setRefreshable(false)
    api('quote',request).then(result=>{if(active)setQuote({result,fingerprint,quoteVersion})}).catch(e=>{
      if(active){fail(e.message);setRefreshable(!e.status||e.status>=500||e.status===409)}
    })
    return ()=>{active=false}
  },[fingerprint,pending,quoteVersion,pickupMode,pickup?.id,insufficient])
  const parcels=!insufficient&&(!pickupMode||pickup)&&quote?.fingerprint===fingerprint&&quote.quoteVersion===quoteVersion?quote.result:null
  const checkStock=payOnline&&parcels?.some(p=>p.deposit>0&&p.lines.some(l=>l.openingStock))
  async function refreshQuote(){
    setRequoting(true)
    if(pickupMode)reloadLocations()
    if(await refresh())nextQuote(n=>n+1)
    setRequoting(false)
  }
  const blocked=busy||requoting||savingAddress||!parcels||!policy||payOnline&&!options?.payos||
    (!saved&&!addressError)||!!pending||changes.length>0||belowMinimum
  async function place(e){
    e.preventDefault()
    if(lock.current||blocked)return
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
  const verification=pending&&<div className="box empty">
    {unverified?<><h2>Chưa thể kiểm tra đơn vừa gửi</h2>
      <p>Hãy kết nối lại mạng để kiểm tra trước khi đặt thêm đơn.</p>
      <button className="primary" onClick={()=>setRetry(n=>n+1)}>Kiểm tra lại</button></>:
      <p role="status">Đang kiểm tra đơn vừa gửi…</p>}
    <a className="link" href="#orders">Xem đơn hàng của tôi</a>
  </div>
  if(!lines.length)return verification||<Empty title="Chưa chọn sản phẩm" label="Xem giỏ hàng" action={()=>go("cart")}/>
  return <>{verification}
    {edited?.offer&&<CartVariant line={edited} model={models.find(m=>m.id===edited.offer.model)}
      close={()=>edit(null)} changeDirect={changeDirect} onChoose={o=>accept(prices=>new Map(prices).set(o.id,o.price))}/>}
    <div hidden={!!pending}>
    <Heading title="Thanh toán" back={back}/><Steps step={1}/>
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
            <div className="desk-search pickup-search">
              <Search size={18}/>
              <input type="search" aria-label="Tìm điểm nhận" placeholder="Tên cửa hàng, quận hoặc tỉnh thành" value={locationQuery}
                disabled={busy} onChange={e=>filterLocations(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/>
              {locationQuery&&<button type="button" className="icon" disabled={busy} onClick={()=>filterLocations('')} aria-label="Xóa tìm điểm nhận"><X size={17}/></button>}
            </div>
            {!points.length&&<p role="status">Không tìm thấy điểm nhận. Hãy thử tên đường hoặc tỉnh thành khác.</p>}
            {selection&&!pickup&&<p role="alert" className="fail">Điểm nhận vừa thay đổi. Vui lòng chọn lại cửa hàng.</p>}
            <div className="pickup-choices" role="radiogroup" aria-label="Điểm nhận hàng">
              {points.map(point=><label key={point.id}>
                <input type="radio" name="pickup" required checked={pickup?.id===point.id} disabled={busy} onChange={()=>{selectPickup(point);preferStore(null)}}/>
                <span><b>{point.name}</b><small>{point.address}</small><small><Clock3 size={14}/> {point.hours}</small></span>
              </label>)}
            </div>
            {pickup&&<p>{pickup.appointment?'Nhân viên sẽ gửi địa chỉ quầy cụ thể trong Đơn hàng. ':''}Đến nhận sau khi đơn chuyển sang “Sẵn sàng nhận tại cửa hàng”.</p>}
            {!pickup&&points.length>0&&<small>Chọn một điểm nhận để xem tổng tiền.</small>}
          </>:<>
            <label className="row"><input type="radio" name="shipping" value="standard" checked={!express} disabled={busy} onChange={()=>toggle(false)}/>Tiêu chuẩn · 3–5 ngày · Miễn phí</label>
            <label className="row"><input type="radio" name="shipping" value="express" checked={express} disabled={busy} onChange={()=>toggle(true)}/>Giao nhanh · 1–2 ngày · 50.000₫ cho cả đơn</label>
          </>}
        </div>
        <div className="stack box"><h2 className="row"><MapPin/>Thông tin nhận hàng</h2>
          {addressError&&!changedAddress&&<p className="hint">Không tải được địa chỉ mặc định. Bạn vẫn có thể nhập thông tin để nhận máy.</p>}
          {!pickupMode&&preferred?.address&&<div className="row between wraprow address-switch">
            <b>{another?'Địa chỉ khác':'Địa chỉ mặc định'}</b>
            <button type="button" className="link" disabled={busy||savingAddress} onClick={()=>{chooseAnother(!another);reportAddress('')}}>
              {another?'Dùng địa chỉ mặc định':'Nhập địa chỉ khác'}</button>
          </div>}
          {saved||addressError?<fieldset disabled={busy||savingAddress} className="stack checkout-contact">
            <DeliveryFields key={another?'another':'default'} user={user} saved={another?null:preferred} pickup={pickupMode}/>
          </fieldset>:<Busy/>}
          {!pickupMode&&(saved||addressError)&&<div className="address-save">
            <button type="button" className="link" onClick={saveDefault} disabled={busy||savingAddress}>
              {savingAddress?'Đang lưu…':'Lưu làm địa chỉ mặc định'}</button>
            <small>Nếu không lưu, thông tin bạn nhập chỉ dùng cho đơn này.</small>
            <Fail message={addressIssue}/>
          </div>}
          <Field name="note" label="Ghi chú (tùy chọn)" required={false} maxLength="300"/>
        </div>
        <div className="stack box"><h2 className="row"><Banknote/>Phương thức thanh toán</h2>
          {depositRequired?pickupMode?<>
            <b>Thanh toán tại cửa hàng khi nhận máy</b>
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
          {pickupMode&&!payOnline&&policy&&<p className="hint">Cửa hàng có {policy.pickupPreparationHours} giờ để chuẩn bị máy. Sau khi nhận thông báo sẵn sàng, bạn có {policy.pickupHoursAfterReady} giờ để đến lấy. Quá hạn, đơn sẽ tự hủy.</p>}
        </div>
        <CheckoutInvoice user={user} disabled={busy}/>
      </div>
      <div className="box stack summary"><h2>Chi tiết thanh toán</h2>
        <div className="row voucher"><input aria-label="Mã giảm giá" placeholder="Mã giảm giá" value={code} disabled={busy||!!coupon} onChange={e=>type(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();apply(code.trim())}}}/>
          <button type="button" className="outline" disabled={busy||!code.trim()} onClick={()=>apply(coupon?'':code.trim())}>{coupon?'Gỡ mã':'Áp dụng'}</button></div>
        {!coupon&&<button type="button" className="link" disabled={busy||insufficient||subtotal<voucher.minimum} onClick={()=>{apply(voucher.code);type(voucher.code)}}>Dùng MOBI200 · Giảm 200.000₫ từ 10 triệu</button>}
        {!insufficient&&belowMinimum&&<Fail message="Tiền hàng dưới 10 triệu đồng. Gỡ mã MOBI200 để tiếp tục hoặc chọn thêm máy trong giỏ."/>}
        {insufficient&&<StockReview lines={lines} problems={shortages} edit={edit} changeDirect={changeDirect} disabled={requoting}/>}
        {!insufficient&&!error&&!parcels&&(!pickupMode||pickup)&&<Busy/>}
        {!insufficient&&changes.length>0&&<section className="quote-review" aria-label="Giá mới">
          <h3>Đơn giá vừa thay đổi</h3>
          {changes.map(line=><div key={line.id}>
            <b>{lineName(line)}</b>
            <div className="row wraprow"><del>{money(accepted.get(line.id))}</del>
              <ArrowRight size={15}/><b>{money(line.offer.price)}</b></div>
          </div>)}
          <button type="button" className="outline" disabled={!parcels||requoting} onClick={()=>accept(linePrices(lines))}>Đồng ý giá mới</button>
        </section>}
        {parcels?.map(p=><div className="parcel" key="order">
          {p.lines.map(l=><p className="quote-item" key={l.id}>
            <Phone offer={lines.find(row=>row.id===l.id)?.offer}/><span>{l.label}<b>{l.qty} × {money(l.price)}</b>
              {pickupMode&&pickup&&!pickup.appointment&&l.inStore!=null&&<small>{l.inStore?'Đủ máy tại quầy đã chọn':'Cần chuẩn bị thêm máy từ kho khác'}</small>}</span>
          </p>)}
          <div className="row between"><span>Tiền hàng</span>{money(p.subtotal)}</div>
          <div className="row between"><span>{pickupMode?'Phí nhận tại quầy':'Phí giao'}</span>{money(p.shipping)}</div>
          {p.discount>0&&<div className="row between savings"><span>Giảm giá</span>−{money(p.discount)}</div>}
        </div>)}
        {parcels&&<>
          <div className="row between total"><b>Tổng cộng</b><strong>{money(sum(parcels,p=>p.total))}</strong></div>
          <div className="checkout-recap" aria-live="polite">
            <div className="row"><ShieldCheck size={18}/><b>{pickupMode?'Nhận tại cửa hàng':express?'Giao nhanh':'Giao tiêu chuẩn'}</b></div>
            <p>{pickupMode?<>{pickup.name}<br/>{pickup.address}<br/>{pickup.hours}</>:express?'Dự kiến 1–2 ngày sau xác nhận':'Dự kiến 3–5 ngày sau xác nhận'}</p>
            <div className="row between"><span>{checkStock?'Cọc sau khi xác nhận':payOnline&&depositRequired?'Đặt cọc ngay':'Thanh toán ngay'}</span>
              <b>{money(payOnline?sum(parcels,p=>p.deposit||p.total):0)}</b></div>
            {(!payOnline||depositRequired)&&<div className="row between"><span>Trả khi nhận máy</span>
              <b>{money(sum(parcels,p=>p.total-(p.deposit||0)))}</b></div>}
            {checkStock&&<small>Chờ cửa hàng kiểm đủ máy trước khi đặt cọc.</small>}
          </div>
        </>}
        <Fail message={error||policyError||(payOnline&&optionsError)}/>
        {(policyError||payOnline&&optionsError)&&<button type="button" className="outline" disabled={busy}
          onClick={()=>{reloadPolicy();reloadOptions()}}>Tải lại phương thức thanh toán</button>}
        {(refreshable||insufficient)&&<button type="button" className="outline" disabled={requoting} onClick={refreshQuote}><RefreshCw size={17}/>{requoting?'Đang cập nhật…':'Cập nhật giá và tồn kho'}</button>}
        <button className="primary" disabled={blocked}>
          {busy?'Đang xử lý…':depositRequired?(pickupMode?'Giữ máy tại cửa hàng':checkStock?'Đặt giao và chờ xác nhận cọc':'Tiếp tục đặt cọc'):online?'Tiếp tục đến payOS':'Xác nhận đặt hàng'}
        </button>
        <a href={'#'+back} className="link">{direct?'Quay lại sản phẩm':'Quay lại giỏ hàng'}</a>
      </div>
    </form></div></>
}
export function Success({codes}){
  const {user}=useStore()
  if(!codes||sessionStorage.getItem('mg-success-'+user.id)!==codes)return <Empty title="Xem lại đơn hàng của bạn" label="Đơn hàng" action={()=>go('orders')}/>
  return <><Steps step={2}/>{codes.split(',').map(code=><Receipt key={code} code={code}/>)}</>
}
function Receipt({code}){
  const {notify}=useStore()
  const [order,reload,error]=useQuery('orders/'+encodeURIComponent(code),15000)
  const pickup=!!order?.pickupName
  async function copy(){
    try{await navigator.clipboard.writeText(code);notify('Đã sao chép mã đơn hàng')}
    catch{notify('Hãy chọn mã đơn hàng để sao chép thủ công.')}
  }
  if(!order&&!error)return <Busy/>
  const title=!order?'Đã ghi nhận đơn hàng':order.status!=='NEW'?'Thông tin đơn hàng':pickup?'Đã gửi yêu cầu giữ máy':'Đặt hàng thành công!'
  return <section className="receipt box">
    <div className="receipt-heading row">
      {order?.status==='NEW'&&<CheckCircle2 size={38}/>}
      <div><h1>{title}</h1>
        <div className="row"><b>{code}</b><button className="icon" aria-label="Sao chép mã đơn hàng" onClick={copy}><Copy size={17}/></button></div>
      </div>
    </div>
    {error&&<div className="stack"><p role="alert">Chưa tải được chi tiết. Bạn không cần đặt lại đơn này.</p>
      <button className="outline" onClick={reload}>Tải lại chi tiết</button></div>}
    {order&&<>
      {pickup?<PickupTicket order={order}/>:<div className="shipment row">
        <Truck size={22}/><div><b>{order.shipping?'Giao nhanh':'Giao tiêu chuẩn'}</b>
          <p>{order.recipient} · {order.phone}</p><small>{order.address}</small></div>
      </div>}
      <div className="receipt-lines">
        {order.items.map(item=><div className="row" key={item.offer}>
          <Phone offer={item}/>
          <div>{item.label}<small>{item.qty} × {money(item.price)}</small></div>
          <b>{money(item.qty*item.price)}</b>
        </div>)}
      </div>
      <div className="stack calculations">
        {!!order.discount&&<div className="row between savings"><span>Giảm giá</span><b>−{money(order.discount)}</b></div>}
        {!pickup&&<div className="row between"><span>Phí giao hàng</span><b>{money(order.shipping)}</b></div>}
        <div className="row between total"><b>{order.status==='NEW'?(pickup?'Trả tại quầy':'Trả khi nhận máy'):'Tổng giá trị đơn'}</b>
          <strong>{money(order.total)}</strong></div>
      </div>
      {order.status!=='NEW'&&<p>Đơn đã được cập nhật. Chọn “Theo dõi đơn hàng” để xem trạng thái mới nhất.</p>}
    </>}
    <div className="receipt-links">
      <a className="primary" href={'#orders/'+code}>Theo dõi đơn hàng <ArrowRight size={17}/></a>
      <a href="#home" className="link">Tiếp tục mua sắm</a>
    </div>
  </section>
}
