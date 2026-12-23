import {useState} from 'react'
import {ChevronRight,Clock3,RefreshCw} from 'lucide-react'
import {api,CheckOption,Empty,Fail,go,Heading,Modal,money,Phone,size,storeTime,sum,useQuery,useStore} from './ui'

const choices={DELIVERY:'Giao tận nhà',PICKUP:'Nhận tại cửa hàng',INSTALLMENT:'Tư vấn trả góp'}
const states={REQUESTED:'Chờ phản hồi',REPLIED:'Đã phản hồi',UNAVAILABLE:'Chưa có hàng',CANCELLED:'Đã hủy'}

export function Preorder({id,qty}){
  const {user,cart,models,changeCart,notify,refresh}=useStore()
  const [preference,choose]=useState('DELIVERY')
  const [error,fail]=useState(''),[busy,work]=useState(false)
  const [token]=useState(()=>crypto.randomUUID())
  const offers=models.flatMap(m=>m.offers)
  const lines=(id?[{id,qty}]:cart).map(l=>({...l,o:offers.find(o=>o.id===l.id)}))
  if(user.role==='ADMIN')return <Empty title="Dùng tài khoản khách hàng để đặt trước"/>
  if(!lines.some(l=>l.o?.preorder)||lines.some(l=>!l.o||!Number.isInteger(l.qty)||l.qty<1||l.qty>10||(!l.o.preorder&&l.qty>l.o.stock)))
    return <Empty title="Vui lòng kiểm tra lại phiên bản và số lượng" label="Xem giỏ hàng" action={()=>go('cart')}/>
  async function send(){
    if(busy)return
    work(true)
    fail('')
    try{
      const {code}=await api('preorders',{token,preference,items:lines.map(({o,qty})=>({offer:o.id,price:o.price,qty}))})
      if(!id)changeCart([])
      go('orders')
      notify('Đã nhận yêu cầu '+code)
    }catch(e){
      fail(e.status?e.message:'Chưa nhận được phản hồi. Hãy kiểm tra Đơn hàng trước khi gửi lại.')
      if(e.status===409)refresh()
    }finally{work(false)}
  }
  return <><Heading title="Đặt trước điện thoại" back={id?'phone/'+lines[0].o.model+'/'+id:'cart'}/>
    <div className="split">
      <section className="box stack">
        <h2>Bạn muốn mua theo cách nào?</h2>
        <div className="choices">{Object.entries(choices).map(([key,text])=>
          <CheckOption key={key} active={key===preference} disabled={busy} onClick={()=>choose(key)}>{text}</CheckOption>)}</div>
        {lines.map(({o,qty})=><div className="cartline" key={o.id}>
          <Phone image={o.image} label={o.name}/><div className="lineinfo"><b>{o.name}</b>
          <small>{size(o.storage)} · {o.color}{o.preowned?' · Máy cũ':''}</small>
          <strong>{qty} × {money(o.price)}</strong></div>
        </div>)}
      </section>
      <section className="stack box summary">
        <h2>Yêu cầu đặt trước</h2>
        <div className="row between"><span>Tạm tính</span><strong>{money(sum(lines,l=>l.o.price*l.qty))}</strong></div>
        <div className="row between"><span>Thanh toán hôm nay</span><strong>{money(0)}</strong></div>
        <p>MobiGo sẽ kiểm tra hàng và trả lời bạn trong <a href="#orders" className="link">Đơn hàng</a>. Yêu cầu này chưa giữ máy. Bạn sẽ quyết định mua sau khi xem giá và thời gian nhận.</p>
        <Fail message={error}/>
        <button className="primary" disabled={busy} onClick={send}>{busy?'Đang gửi…':'Gửi yêu cầu đặt trước'}<ChevronRight size={18}/></button>
      </section>
    </div>
  </>
}

export function PreorderDesk({sales}){
  const {notify}=useStore()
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
      notify(sales?'Đã gửi phản hồi':'Đã hủy yêu cầu đặt trước')
    }catch(e){fail(e.message)}finally{work(false);reload()}
  }
  if(!rows?.length)return <Fail message={error}/>
  const pending=rows.filter(r=>r.status==='REQUESTED').length
  return <section className="stack preorder-desk">
    <div className="row between"><h2 className="row"><Clock3 size={21}/>Đặt trước</h2>
      <button className="icon" aria-label="Cập nhật đặt trước" onClick={reload}><RefreshCw size={18}/></button>
    </div>
    <Fail message={error}/>
    {rows.slice(0,all?rows.length:Math.max(pending,3)).map(r=>
      <article className="box stack order" key={r.code}>
        <div className="row between wraprow"><b>{r.code}</b><span className="badge">{states[r.status]}</span></div>
        <small>{sales&&r.customer+' · '}{storeTime(r.createdMs)} · {choices[r.preference]}</small>
        {r.items.map(l=><a className="row between wraprow" key={l.offer} href={'#phone/'+l.model+'/'+l.offer}>
          <b>{l.label}</b><span>{l.qty} × {money(l.price)}</span>
        </a>)}
        {r.reply&&<div className="hint stack"><b>MobiGo · {storeTime(r.updatedMs)}</b><p>{r.reply}</p></div>}
        {r.status==='REQUESTED'&&(!sales||!!+r.canReply)&&<div className="row between wraprow">
          <span>{sales?'Kiểm tra tình trạng hàng trước khi trả lời khách.':'Chưa giữ máy · Chưa thu tiền'}</span>
          <button className={sales?'primary':'outline'} onClick={()=>{fail('');select(r)}}>{sales?'Phản hồi khách':'Hủy đặt trước'}</button>
        </div>}
      </article>)}
    {rows.length>Math.max(pending,3)&&<button className="link" onClick={()=>expand(!all)}>{all?'Thu gọn':'Xem tất cả yêu cầu'}</button>}
    {selected&&<Modal title={sales?'Phản hồi khách':'Hủy đặt trước'} close={()=>{if(!busy)select(null)}}>
      <form className="stack" onSubmit={save}>
        <b>{selected.code}</b>
        {sales?<><label className="field">Kết quả<select name="status"><option value="REPLIED">Đã tư vấn</option><option value="UNAVAILABLE">Chưa có hàng</option></select></label>
          <label className="field">Nội dung phản hồi<input name="reply" required minLength={3} maxLength={350}/></label>
          <small>Khách xem phản hồi trong Đơn hàng. Không gửi hướng dẫn chuyển tiền tại đây.</small></>:<p>Bạn muốn hủy yêu cầu này?</p>}
        <Fail message={problem}/>
        <button className="primary" disabled={busy}>{sales?'Gửi phản hồi':'Xác nhận hủy'}</button>
      </form>
    </Modal>}
  </section>
}
