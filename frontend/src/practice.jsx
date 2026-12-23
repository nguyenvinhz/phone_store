import {useState} from 'react'
import {ChevronRight,Package,Store,Truck,RefreshCw,Search} from 'lucide-react'
import {api,useStore,useQuery,normalize,money,storeTime,Phone,Heading,Modal,Fail,Busy,Empty} from './ui'
import './practice.css'

export function SalesTabs({practice=false}){
  return <nav className="sales-tabs" aria-label="Loại đơn bán">
    <a href="#sales" aria-current={!practice?'page':undefined}>Đơn cửa hàng</a>
    <a href="#sales/practice" aria-current={practice?'page':undefined}>Đơn khách giả lập</a>
  </nav>
}
const actions={
  DEPOSIT_READY:'Xác nhận đủ máy',AWAITING_PAYMENT:'Mở phiên cọc',NEW:'Xác nhận khách đã cọc',
  CONFIRMED:'Xác nhận đơn',READY_FOR_PICKUP:'Báo sẵn sàng nhận',SHIPPING:'Bắt đầu giao',DELIVERED:'Bàn giao máy',
  UNDELIVERED:'Giao thất bại',CANCEL_REQUESTED:'Yêu cầu hoàn cọc',CANCELLED:'Hủy đơn',
  RETURN_REQUESTED:'Gửi yêu cầu trả hàng',REFUNDED:'Xác nhận hoàn tiền',REJECTED:'Từ chối trả hàng'
}
const reasons=['UNDELIVERED','CANCEL_REQUESTED','CANCELLED','RETURN_REQUESTED','REFUNDED','REJECTED']
const stage=o=>o.events.at(-1).status
const method=o=>o.pickupName?'Nhận tại cửa hàng':o.shipping?'Giao nhanh':'Giao tiêu chuẩn'
function Status({status,label}){
  const tone=['DELIVERED','REFUNDED'].includes(status)?'green':
    ['UNDELIVERED','REJECTED','CANCELLED'].includes(status)?'red':
    ['READY_FOR_PICKUP','SHIPPING','CONFIRMED','DEPOSIT_READY'].includes(status)?'blue':'gold'
  return <span className={'practice-status '+tone}>{label}</span>
}

function Receipt({order:o,close,updated,stateTitle}){
  const [next,choose]=useState(''),[note,edit]=useState(''),[error,fail]=useState(''),[busy,wait]=useState(false)
  const pickup=!!o.pickupName
  const seen=s=>o.events.some(e=>e.status===s)
  const label=s=>stateTitle(s,pickup,o.deposit)
  const paid=seen('NEW')&&!!o.deposit
  const amount=seen('DELIVERED')?o.total:o.deposit
  const action=s=>pickup&&s==='UNDELIVERED'?'Khách không đến nhận':actions[s]
  async function submit(e){
    e.preventDefault()
    if(!next||busy)return
    wait(true)
    try{
      await api('practice-orders/'+o.code,{step:o.events.length,status:next,reason:note})
      updated()
    }catch(ex){fail(ex.message);wait(false)}
  }
  return <Modal title={'Đơn giả lập · '+o.code} wide close={close}>
    <div className="stack practice-detail">
      <div className="row between wraprow"><b>{o.recipient} · {o.phone}</b><Status status={stage(o)} label={label(stage(o))}/></div>
      <p>{method(o)} · {o.pickupName||o.address}</p>
      {o.items.map(l=><div className="row" key={l.offer}><Phone image={l.image}/>
        <div><b>{l.label}</b><small>{l.qty} × {money(l.price)}</small></div></div>)}
      <section className="practice-total">
        <div><span>Tiền hàng</span>{money(o.total+o.discount-o.shipping)}</div>
        {!!o.discount&&<div><span>MOBI200</span>−{money(o.discount)}</div>}
        <div><span>Phí giao hàng</span>{money(o.shipping)}</div>
        <div><b>Tổng đơn</b><b>{money(o.total)}</b></div>
        {!!o.deposit&&<div><span>{paid?'Đã cọc':seen('CANCELLED')?'Cọc đã hủy':'Cọc dự kiến'}</span>{money(o.deposit)}</div>}
        {seen('REFUNDED')?<div><span>Đã hoàn</span>{money(amount)}</div>:
          !pickup&&['UNDELIVERED','CANCEL_REQUESTED'].includes(stage(o))?<div><span>Cần hoàn cọc</span>{money(o.deposit)}</div>:
          !seen('UNDELIVERED')&&!seen('CANCELLED')&&!seen('DELIVERED')&&<div><span>Trả lúc nhận máy</span>{money(o.total-o.deposit)}</div>}
      </section>
      <details open><summary>Lịch sử xử lý</summary>
        <ol>{o.events.map((ev,i)=><li key={i}>
          <span>{label(ev.status)}</span><small>{storeTime(ev.createdMs)}</small>
          {ev.reason&&<p>{ev.reason}</p>}
        </li>)}</ol>
      </details>
      {o.actions.length>0&&<form onSubmit={submit} className="stack">
        <div className="row wraprow">{o.actions.map(s=><button key={s} type="button" disabled={busy}
          className={'choice'+(s===next?' selected':'')} aria-pressed={s===next}
          onClick={()=>{choose(s);fail('')}}>{action(s)}</button>)}</div>
        {next&&<>
          <label className="field">{reasons.includes(next)?'Lý do xử lý':'Ghi chú (tùy chọn)'}
            <input value={note} onChange={e=>edit(e.target.value)} maxLength={300} required={reasons.includes(next)} minLength={reasons.includes(next)?3:0}/>
          </label>
          <Fail message={error}/>
          <button disabled={busy} className="primary">Lưu trạng thái giả lập</button>
        </>}
      </form>}
    </div>
  </Modal>
}

export function PracticeDesk({stateTitle}){
  const {notify}=useStore()
  const [orders,reload,error]=useQuery('practice-orders',15000)
  const [filter,setFilter]=useState('all'),[status,setStatus]=useState(''),[query,search]=useState(''),[active,open]=useState(null)
  if(error&&!orders)return <Empty title={error} label="Về đơn bán" action={()=>location.hash='sales'}/>
  if(!orders)return <Busy/>
  const pickup=orders.filter(o=>o.pickupName).length
  const groups=[['all','Tất cả',orders.length,Package],['pickup','Tại cửa hàng',pickup,Store],['delivery','Giao tận nhà',orders.length-pickup,Truck]]
  const group=orders.filter(o=>filter==='all'||(filter==='pickup')===!!o.pickupName)
  const counts=new Map()
  for(const o of group)counts.set(stage(o),(counts.get(stage(o))||0)+1)
  const filterTitle=s=>filter==='all'&&s==='DELIVERED'?'Đã giao / đã nhận máy':
    filter==='all'&&s==='UNDELIVERED'?'Giao thất bại / không đến nhận':stateTitle(s,filter==='pickup',true)
  const visible=group.filter(o=>(!status||stage(o)===status)&&normalize([o.code,o.recipient,o.phone,o.address,...o.items.map(l=>l.label)].join(' ')).includes(normalize(query)))
  const reset=()=>{search('');setFilter('all');setStatus('')}
  return <>
    <Heading title="Đơn bán" back="sales"/>
    <SalesTabs practice/>
    <div className="practice-desk stack">
      <div className="row between"><p>Nhân viên có thể thử xử lý đơn tại đây. Các thao tác không phát sinh giao hàng, thanh toán, doanh thu hay thay đổi tồn kho.</p>
        <button className="icon" aria-label="Tải lại đơn" onClick={reload}><RefreshCw size={18}/></button></div>
      <div className="practice-groups">{groups.map(([key,title,count,Icon])=>
        <button key={key} aria-pressed={filter===key} onClick={()=>{setFilter(key);setStatus('')}}>
          <Icon size={21}/><span>{title}</span><b>{count}</b>
        </button>)}</div>
      <div className="practice-tools">
        <label><Search size={17}/><input type="search" aria-label="Tìm đơn khách" placeholder="Tìm mã đơn, tên khách, máy…" value={query} onChange={e=>search(e.target.value)}/></label>
        <select aria-label="Trạng thái đơn khách" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái ({group.length})</option>
          {status&&!counts.has(status)&&<option value={status}>{filterTitle(status)} (0)</option>}
          {[...counts].map(([s,n])=><option value={s} key={s}>{filterTitle(s)} ({n})</option>)}
        </select>
      </div>
      <Fail message={error}/>
      {!visible.length?<Empty title="Không tìm thấy đơn phù hợp" label="Xóa bộ lọc" action={reset}/>:<>
        <small role="status">Hiển thị {visible.length} đơn · Mới nhất trước</small>
        <div className="practice-list">{visible.map(o=>
          <button type="button" className="practice-row" key={o.code} onClick={()=>open(o)}>
            <span className="practice-buyer"><b>{o.recipient}</b><small>{o.code} · {storeTime(o.createdMs)}</small></span>
            <span className="practice-item"><Phone image={o.items[0].image}/><span>{o.items[0].label}
              <small>{o.items.reduce((count,l)=>count+l.qty,0)} máy · {method(o)}</small></span></span>
            <span className="practice-value"><b>{money(o.total)}</b><small>{o.pickupName||o.address}</small></span>
            <Status status={stage(o)} label={stateTitle(stage(o),!!o.pickupName,o.deposit)}/>
            <ChevronRight size={17}/>
          </button>)}</div>
      </>}
    </div>
    {active&&<Receipt order={active} stateTitle={stateTitle} close={()=>{open(null);reload()}}
      updated={()=>{open(null);reload();notify('Đã cập nhật đơn giả lập '+active.code)}}/>}
  </>
}
