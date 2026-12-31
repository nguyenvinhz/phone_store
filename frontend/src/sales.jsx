import {useState} from 'react'
import {ChevronDown,MessageSquareText,Package,Store,Truck} from 'lucide-react'
import {api,Fail,Field,Modal,Phone,money,storeTime,sum,useStore} from './ui'
import {expired,holding,PickupTicket} from './pickup'

// Include today in the selected number of calendar days, using Vietnam time (UTC+7).
export function firstOrderDay(days){
  const day=86400000,offset=7*3600000
  const midnight=Math.floor((Date.now()+offset)/day)*day-offset
  return midnight-(days-1)*day
}

export function needsAction(o){
  if(expired(o))return false
  return o.canRecordRefund||o.canProcess&&['NEW','AWAITING_STOCK','CONFIRMED','READY_FOR_PICKUP','SHIPPING','RETURN_REQUESTED','INTERNAL_NEW','INTERNAL_CHECK'].includes(o.status)
}

function StaffNotes({order:o,close,reload}){
  const {notify}=useStore()
  const [body,write]=useState(''),[busy,working]=useState(false),[error,fail]=useState('')
  async function submit(e){
    e.preventDefault()
    if(busy||body.trim().length<3)return
    working(true)
    try{
      await api('orders/'+o.code+'/notes',{body:body.trim()})
      reload();close();notify('Đã lưu ghi chú nội bộ')
    }catch(e){fail(e.message);working(false)}
  }
  return <Modal title="Ghi chú nội bộ" close={()=>{if(!busy)close()}}>
    <form className="stack" onSubmit={submit}>
      <div><b>{o.code}</b><small>Chỉ dành cho quản trị viên và nhân viên bán hàng. Khách mua đơn này không thấy ghi chú.</small></div>
      <Field name="body" label="Nội dung bàn giao" value={body} onChange={e=>write(e.target.value)} minLength={3} maxLength={500} placeholder="Ví dụ, đã hẹn khách nhận máy lúc 16h"/>
      <Fail message={error}/>
      <button className="primary" disabled={busy||body.trim().length<3}>{busy?'Đang lưu…':'Lưu ghi chú'}</button>
    </form>
    <div className="movement-log">
      {o.staffNotes.map(n=><div key={n.id}><p>{n.body}</p><small>{n.operatorName} · {storeTime(n.createdMs)}</small></div>)}
    </div>
  </Modal>
}

export function Sale({order:o,state,method,actions,reload,shipment,details,alerts}){
  const {user}=useStore()
  const [expanded,toggle]=useState(false),[notes,showNotes]=useState(false)
  const internal=!!o.isInternal,pickup=!!o.pickupName,trial=!!o.isTrial
  const product=o.items[0],units=sum(o.items,i=>i.qty)
  const Icon=internal?Package:pickup?Store:Truck
  const latest=o.staffNotes?.[0]
  return <article className="box order sale" data-state={o.status}>
    <div className="sale-head">
      <div className="sale-number"><b>{o.code}</b><small>{storeTime(o.createdMs??o.created)}</small></div>
      <div className="sale-contact"><b>{internal?'Kiểm hàng nội bộ':o.recipient}</b><small>{o.phone}</small></div>
      <div className="stock-item">{product&&<Phone offer={product}/>}<div>
        <b>{product?.label}</b><small>{units} máy{o.items.length>1?' · '+o.items.length+' phiên bản':''}{!!o.holdsStock&&' · Đang giữ kho'}</small>
      </div></div>
      <div className="sale-money"><b>{internal?'Không thu tiền':money(o.total)}</b><small>{internal?'Nội bộ':method}</small></div>
      <div className="sale-state"><span className="badge">{state}</span>
        {!!o.isTrial&&<span className="trial-tag">Thử nghiệm</span>}</div>
    </div>
    {alerts}
    {['RETURN_REQUESTED','CANCEL_REQUESTED'].includes(o.status)&&o.events.at(-1)?.reason&&
      <p className="note-preview"><b>Lý do yêu cầu</b> · {o.events.at(-1).reason}</p>}
    {pickup&&(expanded||holding(o)||o.status==='READY_FOR_PICKUP')&&<PickupTicket order={o} sales/>}
    {(expanded||o.tracking)&&shipment}
    {latest&&<p className="note-preview"><b>Ghi chú nội bộ</b> · {latest.body}</p>}
    {expanded&&<div className="sale-detail" id={'detail-'+o.code}>
      <div>{o.items.map(i=><div className="cartline" key={i.offer}>
        <Phone offer={i}/><div className="lineinfo"><b>{i.label}</b>
          <small>{internal?i.qty+' máy':i.qty+' × '+money(i.price)}
            {user.role==='ADMIN'&&<> · <a className="link" href={'#management/'+i.offer}>Xem kho #{i.offer}</a></>}
          </small>
          {i.sources?.length>0&&<small>Nguồn hàng · {[...i.sources.map(s=>s.name+' × '+s.qty),
            ...(i.qty>sum(i.sources,s=>s.qty)?['Kho chính × '+(i.qty-sum(i.sources,s=>s.qty))]:[])].join(' · ')}</small>}
        </div>
      </div>)}</div>
      <div>{details}</div>
    </div>}
    <div className="sale-tools">
      <small><Icon size={16}/>{internal?'Nội bộ':pickup?'Tại cửa hàng':o.shipping?'Giao nhanh':'Giao tận nhà'}</small>
      <button className="link" aria-expanded={expanded} aria-controls={expanded?'detail-'+o.code:undefined} onClick={()=>toggle(!expanded)}>
        {expanded?'Thu gọn':'Chi tiết'}<ChevronDown size={16}/>
      </button>
      {o.staffNotes&&<button className="link" onClick={()=>showNotes(true)}><MessageSquareText size={16}/>Ghi chú{latest?' ('+o.staffNotes.length+')':''}</button>}
      {!!actions.length&&<div className="sale-actions">{actions}</div>}
    </div>
    {notes&&<StaffNotes order={o} close={()=>showNotes(false)} reload={reload}/>}
  </article>
}
