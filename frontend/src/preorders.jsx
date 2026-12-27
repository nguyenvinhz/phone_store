import {useState} from 'react'
import {ChevronRight,Clock3,RefreshCw} from 'lucide-react'
import {api,cartKey,CheckOption,DeliveryFields,Empty,Fail,go,Heading,Modal,money,orderLimit,Phone,size,storeTime,sum,useQuery,useStore,voucher} from './ui'

const choices={DELIVERY:'Giao tận nhà',PICKUP:'Hẹn nhận máy',INSTALLMENT:'Tư vấn trả góp'}
const states={EXPIRED:'Đã hết hạn',REQUESTED:'Chờ xác nhận',REPLIED:'Đã phản hồi',UNAVAILABLE:'Chưa có hàng',CANCELLED:'Đã hủy'}

export function Preorder({id,qty,consult=false}){
  const {user,selectedCart,models,finishCart,cartVoucher,setVoucher,notify,refresh,preferredStore}=useStore()
  const [preference,choose]=useState(consult?'INSTALLMENT':preferredStore?'PICKUP':'DELIVERY')
  const [area,select]=useState(preferredStore)
  const [locations,reload,errorArea]=useQuery('pickup-locations?appointments=true')
  const [saved]=useQuery('address')
  const [error,fail]=useState(''),[busy,work]=useState(false)
  const [token]=useState(()=>crypto.randomUUID())
  const [useCoupon,apply]=useState(!id&&cartVoucher)
  const offers=models.flatMap(m=>m.offers)
  const lines=(id?[{id,qty}]:selectedCart).map(l=>({...l,o:offers.find(o=>o.id===l.id)}))
  if(user.role==='ADMIN')return <Empty title="Dùng tài khoản khách hàng để đặt hàng"/>
  if(!lines.some(l=>l.o?.online)||lines.some(l=>!l.o||!Number.isInteger(l.qty)||l.qty<1||l.qty>orderLimit(l.o.stock)))
    return <Empty title="Vui lòng kiểm tra lại phiên bản và số lượng" label="Xem giỏ hàng" action={()=>go('cart')}/>
  const price=sum(lines,l=>l.o.price*l.qty)
  const coupon=useCoupon&&price>=voucher.minimum?voucher.code:''
  const pickup=preference==='PICKUP'
  const location=pickup&&locations?.find(l=>l.id===area?.id&&l.version===area.version)
  async function send(event){
    event.preventDefault()
    if(busy)return
    const fields=Object.fromEntries(new FormData(event.currentTarget))
    work(true)
    fail('')
    try{
      const {code}=await api('preorders',{token,preference,...fields,coupon,
        ...(location?{pickupLocation:location.id,pickupVersion:location.version}:{}),
        items:lines.map(({o,qty})=>({offer:o.id,price:o.price,qty}))})
      if(!id)finishCart(cartKey(lines))
      refresh()
      go('orders')
      notify('Đã nhận đơn '+code)
    }catch(e){
      fail(e.status?e.message:'Chưa nhận được phản hồi. Hãy kiểm tra Đơn hàng trước khi gửi lại.')
      if(e.status===409){refresh();reload()}
    }finally{work(false)}
  }
  return <><Heading title="Đặt hàng online" back={id?'phone/'+lines[0].o.model+'/'+id:'cart'}/>
    <form className="split" onSubmit={send}>
      <section className="box stack">
        <h2>Hình thức nhận máy</h2>
        <div className="choices">{Object.entries(choices).map(([key,text])=>
          <CheckOption key={key} active={key===preference} disabled={busy} onClick={()=>choose(key)}>{text}</CheckOption>)}</div>
        {pickup&&<>
          <Fail message={errorArea}/>
          {locations?.length===0&&<p>Hiện chưa có điểm nhận. Bạn có thể chọn giao tận nhà.</p>}
          <div className="pickup-choices">{locations?.map(p=><button key={p.id} type="button" className={'choice '+(p.id===location?.id?'selected':'')} aria-pressed={p.id===location?.id}
            onClick={()=>select(p)}><b>{p.name}</b><small>{p.address}</small><small>{p.hours}</small></button>)}</div>
          <small>Vui lòng chờ nhân viên xác nhận địa chỉ và giờ hẹn trong Đơn hàng trước khi đến.</small>
        </>}
        <h2>Thông tin liên hệ</h2>
        <DeliveryFields user={user} saved={saved} pickup={preference!=='DELIVERY'}/>
        {preference==='DELIVERY'&&<small>Giao tiêu chuẩn miễn phí trong 3–5 ngày sau khi xác nhận máy và hoàn tất đặt cọc.</small>}
        {preference==='INSTALLMENT'&&<small>Nhân viên sẽ liên hệ tư vấn. Chưa phát sinh hợp đồng trả góp.</small>}
      </section>
      <section className="stack box summary">
        <h2>Đơn hàng của bạn</h2>
        {lines.map(({o,qty})=><div className="cartline" key={o.id}>
          <Phone image={o.image} label={o.name}/><div className="lineinfo"><b>{o.name}</b>
          <small>{size(o.storage)} · {o.color}{o.preowned?' · Máy cũ':''}</small>
          <strong>{qty} × {money(o.price)}</strong></div>
        </div>)}
        {price>=voucher.minimum&&<label className="row"><input type="checkbox" disabled={busy} checked={useCoupon} onChange={e=>{apply(e.target.checked);if(!id)setVoucher(e.target.checked)}}/>Áp dụng MOBI200 · Giảm 200.000₫</label>}
        <div className="row between"><span>Tạm tính</span><strong>{money(price-(coupon?voucher.amount:0))}</strong></div>
        <div className="row between"><span>Thanh toán hôm nay</span><strong>{money(0)}</strong></div>
        <p>Đơn chờ xác nhận tối đa 48 giờ. MobiGo sẽ báo tình trạng máy, giá và lịch nhận trong <a href="#orders" className="link">Đơn hàng</a>. Bạn có thể hủy miễn phí trong lúc chờ.</p>
        <Fail message={error}/>
        <button className="primary" disabled={busy||(pickup&&!location)}>{busy?'Đang gửi…':preference==='INSTALLMENT'?'Gửi yêu cầu tư vấn':'Xác nhận đặt hàng'}<ChevronRight size={18}/></button>
      </section>
    </form>
  </>
}

export function PreorderDesk({sales}){
  const {notify,refresh}=useStore()
  const [rows,reload,error]=useQuery('preorders?sales='+sales,10000)
  const [selected,select]=useState(null),[busy,work]=useState(false),[problem,fail]=useState('')
  const [all,expand]=useState(false)
  async function save(e){
    e.preventDefault()
    if(busy)return
    work(true)
    try{
      const fields=new FormData(e.currentTarget)
      await api('preorders/'+selected.code,{status:sales?fields.get('status'):'CANCELLED',reply:fields.get('reply')||''})
      select(null)
      notify(sales?'Đã gửi phản hồi':'Đã hủy đơn online')
    }catch(e){fail(e.message)}finally{work(false);reload();refresh()}
  }
  if(!rows?.length)return <Fail message={error}/>
  const pending=rows.filter(r=>r.status==='REQUESTED').length
  return <section className="stack preorder-desk">
    <div className="row between"><h2 className="row"><Clock3 size={21}/>Đơn online</h2>
      <button className="icon" aria-label="Cập nhật đơn online" onClick={reload}><RefreshCw size={18}/></button>
    </div>
    <Fail message={error}/>
    {rows.slice(0,all?rows.length:Math.max(pending,3)).map(r=>
      <article className="box stack order" key={r.code}>
        <div className="row between wraprow"><b>{r.code}</b><span className="badge">{states[r.status]}</span></div>
        <small>{sales&&r.customer+' · '}{storeTime(r.createdMs)} · {choices[r.preference]}</small>
        {r.items.map(l=><a className="row between wraprow" key={l.offer} href={'#phone/'+l.model+'/'+l.offer}>
          <b>{l.label}</b><span>{l.qty} × {money(l.price)}</span>
        </a>)}
        {r.recipient&&<div className="stack hint">
          <b>{r.recipient} · {r.phone}</b>
          {r.address&&<span>{r.pickupName&&r.pickupName+' · '}{r.address}</span>}
          {r.hours&&<small>{r.hours} · Chờ xác nhận địa điểm trước khi đến.</small>}
          <span>Tạm tính {money(sum(r.items,l=>l.qty*l.price)-(r.coupon?200000:0))}{r.coupon&&' · Đã áp dụng '+r.coupon}</span>
          {r.status==='REQUESTED'&&<small>Hạn xác nhận {storeTime(r.expiresMs)}</small>}
        </div>}
        {r.reply&&<div className="hint stack"><b>MobiGo · {storeTime(r.updatedMs)}</b><p>{r.reply}</p></div>}
        {r.status==='REQUESTED'&&(!sales||!!+r.canReply)&&<div className="row between wraprow">
          <span>{sales?'Kiểm tra tình trạng hàng trước khi trả lời khách.':'Chưa thu tiền'}</span>
          <button className={sales?'primary':'outline'} onClick={()=>{fail('');select(r)}}>{sales?'Phản hồi khách':'Hủy đơn online'}</button>
        </div>}
      </article>)}
    {rows.length>Math.max(pending,3)&&<button className="link" onClick={()=>expand(!all)}>{all?'Thu gọn':'Xem tất cả yêu cầu'}</button>}
    {selected&&<Modal title={sales?'Phản hồi khách':'Hủy đơn online'} close={()=>{if(!busy)select(null)}}>
      <form className="stack" onSubmit={save}>
        <b>{selected.code}</b>
        {sales?<><label className="field">Kết quả<select name="status"><option value="REPLIED">Đã tư vấn</option><option value="UNAVAILABLE">Chưa có hàng</option></select></label>
          <label className="field">Nội dung phản hồi<input name="reply" required minLength={3} maxLength={350}/></label>
          <small>Khi trả lời, lượt đặt được trả về kho online. Chỉ xác nhận nhận máy khi có hàng. Không yêu cầu chuyển tiền qua tin nhắn.</small></>:<p>Bạn muốn hủy yêu cầu này?</p>}
        <Fail message={problem}/>
        <button className="primary" disabled={busy}>{sales?'Gửi phản hồi':'Xác nhận hủy'}</button>
      </form>
    </Modal>}
  </section>
}
