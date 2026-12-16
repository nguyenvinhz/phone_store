import {useState,useEffect,useRef} from 'react'
import {Store,Trash2,ArrowRight,Truck,CheckCircle2,TicketPercent,Banknote} from 'lucide-react'
import {useStore,api,money,go,sum,size,unique,Phone,Heading,Empty,Field,Fail,Busy,formData,useQuery,DeliveryFields} from './ui'
import {Quantity} from './catalog'

function useLines(direct){
  const {models,cart}=useStore()
  const offers=models.flatMap(m=>m.offers)
  return (direct?[direct]:cart).map(l=>({...l,offer:offers.find(o=>o.id===l.id)}))
}
export function Cart(){
  const {changeCart,cart,home,refresh}=useStore()
  const lines=useLines()
  useEffect(()=>{refresh()},[])
  const invalid=lines.some(l=>!l.offer||l.offer.stock<l.qty)
  const total=sum(lines,l=>(l.offer?.price||0)*l.qty)
  function update(l,qty){
    changeCart(qty?cart.map(x=>x.id===l.id?{...x,qty}:x):cart.filter(x=>x.id!==l.id))
  }
  return <><Heading title={'Giỏ hàng ('+sum(cart,l=>l.qty)+')'}/>
    {!lines.length?<Empty title="Giỏ hàng của bạn đang trống"/>:<div className="split"><div className="stack">
      {unique(lines.map(l=>l.offer?.shop)).map(shop=><div key={shop||'-'} className="box">
        <h3 className="row"><Store size={18}/>{shop||'Ngừng kinh doanh'}</h3>
        {lines.filter(l=>l.offer?.shop===shop).map(l=>{
          let o=l.offer
          return <div className="cartline" key={l.id}>
            {o?<><Phone image={o.image}/><div className="lineinfo"><a href={'#phone/'+o.model+'/'+o.id}><b>{o.name}</b></a>
              <small>{size(o.storage)} · {o.color}</small>
              <strong>{money(o.price)}</strong>{l.qty>o.stock&&<Fail message={'Chỉ còn '+o.stock+' máy'}/>}</div>
              <Quantity value={l.qty} max={o.stock} onChange={n=>update(l,n)}/></>:<div className="lineinfo">{l.label}</div>}
            <button className="icon" aria-label="Xóa sản phẩm" onClick={()=>update(l,0)}><Trash2 size={19}/></button>
          </div>
        })}
      </div>)}
      <button className="link" onClick={home}>Tiếp tục mua sắm</button>
    </div><div className="stack box summary">
      <h2>Tóm tắt đơn hàng</h2>
      <div className="row between"><span>Tạm tính</span><strong>{money(total)}</strong></div>
      <div className="hint"><TicketPercent/> Nhập MOBI200 khi thanh toán để giảm 200.000₫ cho mỗi gian hàng từ 10 triệu đồng.</div>
      <p>Phí vận chuyển và ưu đãi sẽ được tính khi thanh toán.</p>
      <button className="primary" disabled={invalid} onClick={()=>go('checkout')}>Thanh toán <ArrowRight size={18}/></button>
      {invalid&&<Fail message="Vui lòng cập nhật các sản phẩm không đủ hàng."/>}
    </div></div>}
  </>
}
export function Checkout({direct}){
  const {user,changeCart,notify,refresh}=useStore()
  const lines=useLines(direct)
  const [saved,,addressError]=useQuery("address")
  const [options]=useQuery("health")
  const [online,setOnline]=useState(false)
  const product=lines[0]?.offer
  const back=direct?(product?'phone/'+product.model+'/'+direct.id:'home'):'cart'
  const [coupon,apply]=useState(''),[code,type]=useState(''),[express,toggle]=useState(false)
  const [quote,setQuote]=useState(null),[error,fail]=useState(''),[busy,setBusy]=useState(false)
  const [token]=useState(()=>crypto.randomUUID())
  const lock=useRef(false)
  const items=lines.map(l=>({offer:l.id,qty:l.qty,price:l.offer?.price||0}))
  const request={items,coupon,express}
  const fingerprint=JSON.stringify(request)
  useEffect(()=>{
    if(!items.length)return
    let active=true
    fail('');setQuote(null)
    api('quote',request).then(result=>{if(active)setQuote({result,fingerprint})}).catch(e=>{if(active)fail(e.message)})
    return ()=>{active=false}
  },[fingerprint])
  const parcels=quote?.fingerprint===fingerprint?quote.result:null
  async function place(e){
    e.preventDefault()
    if(lock.current||!parcels)return
    const data=formData(e)
    lock.current=true;setBusy(true);fail('')
    try{
      const result=await api(online?'checkout/payos':'checkout',{...request,token,...data,phone:data.phone.trim()})
      if(!direct)changeCart([])
      if(online){
        try{
          const {url}=await api('payos/'+result[0]+'/link',{})
          location.replace(url)
        }catch{
          location.replace('#orders')
          setTimeout(()=>notify('Đã giữ hàng. Hãy thử lại payOS trong Đơn hàng.'),100)
        }
        return
      }
      sessionStorage.setItem('mg-success-'+user.id,result.join(','))
      location.replace('#success/'+result.join(','))
      refresh()
    }catch(err){
      if(err.status===401){notify(err.message);location.reload();return}
      fail(err.message)
      if(err.status===409)setQuote(null)
    }finally{lock.current=false;setBusy(false)}
  }
  if(!lines.length)return <Empty title="Giỏ hàng trống"/>
  return <><Heading title="Thanh toán" back={back}/>
    <form className="split" onSubmit={place}>
      <div className="stack">
        <div className="stack box"><h2>Thông tin nhận hàng</h2>
          {saved||addressError?<DeliveryFields user={user} saved={saved}/>:<Busy/>}
          <Field name="note" label="Ghi chú (tùy chọn)" required={false} maxLength="300"/>
        </div>
        <div className="stack box"><h2 className="row"><Truck/>Vận chuyển</h2>
          <label className="row"><input type="radio" checked={!express} disabled={busy} onChange={()=>toggle(false)}/>Tiêu chuẩn · 3–5 ngày · Miễn phí</label>
          <label className="row"><input type="radio" checked={express} disabled={busy} onChange={()=>toggle(true)}/>Giao nhanh · 1–2 ngày · 50.000₫/gian hàng</label>
        </div>
        <div className="stack box"><h2 className="row"><Banknote/>Phương thức thanh toán</h2>
          <label className="row"><input type="radio" checked={!online} disabled={busy} onChange={()=>setOnline(false)}/>Thanh toán khi nhận hàng (COD)</label>
          {options?.payos&&<label className="row"><input type="radio" checked={online} disabled={busy} onChange={()=>setOnline(true)}/>Chuyển khoản bằng mã QR qua payOS</label>}
          {online?<p className="hint">Thanh toán một lần cho tất cả gian hàng. Giữ hàng 15 phút. Đây là bản thử nghiệm dùng tài khoản nhận tiền thật. Không chuyển tiền khi dùng thử.</p>:
          <p>Mỗi gian hàng giao và thu tiền riêng. Kiểm tra tên máy, màu và dung lượng trước khi xác nhận.</p>}
        </div>
      </div>
      <div className="box stack summary"><h2>Chi tiết thanh toán</h2>
        <div className="row voucher"><input aria-label="Mã giảm giá" placeholder="Mã giảm giá" value={code} disabled={busy||!!coupon} onChange={e=>type(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();apply(code.trim())}}}/>
          <button type="button" className="outline" disabled={busy||!code.trim()} onClick={()=>apply(coupon?'':code.trim())}>{coupon?'Gỡ mã':'Áp dụng'}</button></div>
        {!coupon&&<button type="button" className="link" disabled={busy} onClick={()=>{apply('MOBI200');type('MOBI200')}}>Dùng MOBI200 · Giảm 200.000₫ từ 10 triệu/shop</button>}
        {!error&&!parcels&&<Busy/>}
        {parcels?.map(p=><div className="parcel" key={p.seller}>
          <h3>{p.shop}</h3>
          {p.lines.map(l=><p key={l.id}>{l.qty} × {l.label} · {money(l.price)}</p>)}
          <div className="row between"><span>Phí giao</span>{money(p.shipping)}</div>
          {p.discount>0&&<div className="row between accent"><span>Giảm giá</span>−{money(p.discount)}</div>}
          <div className="row between"><b>{online?'Giá trị đơn':'Trả khi nhận'}</b><b>{money(p.total)}</b></div></div>)}
        {parcels&&<div className="row between"><b>Tổng cộng</b><strong>{money(sum(parcels,p=>p.total))}</strong></div>}
        <Fail message={error}/>
        <button className="primary" disabled={busy||!parcels||(!saved&&!addressError)}>{busy?'Đang đặt hàng…':online?'Tiếp tục đến payOS':'Xác nhận đặt hàng'}</button>
        <a href={'#'+back} className="link">{direct?'Quay lại sản phẩm':'Quay lại giỏ hàng'}</a>
      </div>
    </form></>
}
export function Success({codes}){
  const {user}=useStore()
  if(!codes||sessionStorage.getItem('mg-success-'+user.id)!==codes)return <Empty title="Xem lại đơn hàng của bạn" label="Đơn hàng" action={()=>go('orders')}/>
  return <div className="box empty"><CheckCircle2 size={54}/><h1>Đặt hàng thành công!</h1>
    <p>Mã đơn hàng của bạn</p>{codes?.split(',').map(c=><b key={c}>{c}</b>)}
    <a className="primary" href="#orders">Theo dõi đơn hàng</a>
    <a href="#home" className="link">Tiếp tục mua sắm</a></div>
}
