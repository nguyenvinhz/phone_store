import {useState} from 'react'
import {ArrowRight,ArrowLeftRight,RefreshCw,Search,Warehouse} from 'lucide-react'
import {api,Busy,CheckOption,Fail,Modal,Phone,size,Field,storeTime,normalize,sum,useQuery,useStore} from './ui'
import {IncidentForm,IncidentHistory} from './incidents'
import './branches.css'

const central={id:0,name:'Kho chính',active:true}
const condition=o=>+o.preowned?'Máy cũ':'Máy mới'
const matches=(o,q)=>q.trim().split(/\s+/).every(s=>s.startsWith('#')?'#'+o.id===s:
  normalize(o.name+' '+size(o.storage)+' '+o.color+' '+condition(o)).includes(normalize(s)))
const title=o=>o.name+' · '+size(o.storage)+' · '+o.color+' · '+condition(o)+' · #'+o.id
const format=s=>s.split('-').reverse().join('/')
function Filter({query,set}){
  return <div className="desk-search"><Search size={17}/><input aria-label="Tìm phiên bản" type="search" value={query}
    onChange={e=>set(e.target.value)} placeholder="Tên máy, màu hoặc #mã"/></div>
}
function Variant({o,photo}){
  return <div className="stock-item">{photo&&<Phone offer={o}/>}<div><b>{o.name}{!!+o.preowned&&' · Máy cũ'}</b>
    <small>{size(o.storage)} · {o.color} · #{o.id}{!!+o.hidden&&' · Đang ẩn'}</small></div></div>
}
function LoadError({error,reload}){
  return <div className="row"><Fail message={error}/><button className="outline" onClick={reload}>Tải lại</button></div>
}
function Transfer({offer:o,points,location,close,done}){
  const [dispatch,setDispatch]=useState(false)
  const sources=points.filter(p=>o.units(p.id)>0)
  const [from,source]=useState(o.units(location)>0?location:sources[0].id)
  const destinations=points.filter(p=>p.id!==from&&+p.active)
  const [target,destination]=useState(()=>destinations.find(p=>p.id===location)?.id??destinations[0]?.id)
  const to=destinations.find(p=>p.id===target)||destinations[0]
  const [qty,quantity]=useState('1'),[busy,wait]=useState(false),[error,fail]=useState(''),[stale,expire]=useState(false)
  const count=Number(qty),limit=o.units(from)
  const valid=Number.isInteger(count)&&count>=1&&count<=limit&&!!to
  const point=p=>p.name+(p.id?' · '+p.address:'')+(!+p.active?' (đã đóng)':'')
  async function save(e){
    e.preventDefault()
    if(!valid||busy||stale)return
    const reason=new FormData(e.currentTarget).get('reason').trim()
    wait(true);fail('')
    try{
      const id=await api('inventory/'+o.id+(dispatch?'/transit':'/transfer'),{version:o.version,from,to:to.id,qty:count,reason})
      done(dispatch?'Đã xuất '+count+' máy · Phiếu #'+id:'Đã chuyển '+count+' máy đến '+to.name)
    }catch(err){fail(err.message);expire(err.status===409);wait(false)}
  }
  return <Modal close={()=>{if(!busy)close()}} title="Điều chuyển kho">
    <form className="stack branch-form" onSubmit={save}>
      <Variant o={o} photo/>
      <div className="choices receipt-options" role="group" aria-label="Tình trạng bàn giao">
        <CheckOption active={!dispatch} onClick={()=>setDispatch(false)}>Đã nhận đủ</CheckOption>
        <CheckOption active={dispatch} onClick={()=>setDispatch(true)}>Gửi đi</CheckOption>
      </div>
      <label className="field">Từ kho<select value={from} onChange={e=>source(Number(e.target.value))} required>
        {sources.map(p=><option key={p.id} value={p.id}>{point(p)} · {o.units(p.id)} máy</option>)}</select></label>
      <label className="field">Đến kho<select value={to?.id??''} onChange={e=>destination(Number(e.target.value))} required>
        {destinations.map(p=><option key={p.id} value={p.id}>{point(p)}</option>)}</select></label>
      <Field label="Số máy chuyển" name="count" type="number" step="1" min="1" max={limit} value={qty} onChange={e=>quantity(e.target.value)}/>
      <div className="move-preview" role="status"><span>Kho xuất <b>{limit} → {valid?limit-count:'—'}</b></span>
        {dispatch?<span>Đang chuyển <b>{valid?count:'—'}</b></span>:<span>Kho nhận <b>{to?o.units(to.id):'—'} → {valid?o.units(to.id)+count:'—'}</b></span>}</div>
      <Field label="Lý do điều chuyển" name="reason" minLength={3} maxLength={250}/>
      <label className="row"><input key={[dispatch,from,to?.id,qty].join('/')} type="checkbox" required/>
        {dispatch?'Tôi đã xuất máy khỏi kho gửi.':'Tôi xác nhận kho nhận đã kiểm đủ số máy.'}</label>
      <small>{dispatch?'Máy đang chuyển tạm ngừng bán. Kho nhận kiểm đến đâu, ghi nhận đến đó.':
        'Tổng tồn vẫn là '+o.stock+' máy. Phiếu ghi nhận việc bàn giao đã hoàn tất.'}</small>
      <Fail message={error}/>
      {stale?<button type="button" className="outline" onClick={close}>Đóng và tải lại phiếu</button>:
      <button className="primary" disabled={!valid||busy}>{busy?'Đang lưu…':dispatch?'Xác nhận gửi đi':'Xác nhận điều chuyển'}</button>}
    </form>
  </Modal>
}

function ReceiptHistory({move}){
  return <>{move.receipts?.map((r,i)=><p key={i} className="receipt-event">
    <b>{+r.toSource?'Trả về '+move.source:'Nhận tại '+move.destination} · {r.qty} máy</b>
    <small>{r.operatorName} · {storeTime(Number(r.createdMs))}{r.note?' · '+r.note:''}</small>
  </p>)}</>
}

function LogEntry({move:m,byId}){
  return <div className="transfer-entry">
    <b>Phiếu #{m.id} · {byId.has(m.offer)?title(byId.get(m.offer)):'#'+m.offer} · {m.qty} máy</b>
    <p>{m.source} <ArrowRight size={14}/> {m.destination}</p>
    <small>{m.reason} · {m.operatorName} · {storeTime(Number(m.createdMs))}</small>
    {m.remaining>0&&<p>Đang chuyển {m.remaining} máy</p>}
    <ReceiptHistory move={m}/><IncidentHistory move={m}/>
  </div>
}

function FoundTransfer({id,byId}){
  const [data,reload,error]=useQuery('inventory/transit/'+id,15000)
  if(error)return <LoadError error={error} reload={reload}/>
  if(!data)return <Busy/>
  return <LogEntry move={data} byId={byId}/>
}

function TransferLog({recent,byId}){
  const [number,enter]=useState(''),[id,find]=useState('')
  return <details className="transfer-log" onToggle={e=>{if(!e.currentTarget.open){enter('');find('')}}}>
    <summary>Lịch sử điều chuyển · {recent.length} phiếu đã xong gần nhất</summary>
    <form className="find-transfer" onSubmit={e=>{e.preventDefault();find(number.replace('#',''))}}>
      <input aria-label="Mã phiếu điều chuyển" placeholder="Tra phiếu cũ theo mã, ví dụ #12" inputMode="numeric" pattern="#?[0-9]+" maxLength={18}
        required value={number} onChange={e=>{enter(e.target.value.trim());find('')}}/>
      <button className="outline">Tra phiếu</button>
      {id&&<button className="link" type="button" onClick={()=>{find('');enter('')}}>Xem gần đây</button>}
    </form>
    {id?<FoundTransfer key={id} id={id} byId={byId}/>:recent.length?
      recent.map(m=><LogEntry key={m.id} move={m} byId={byId}/>):<p>Chưa có phiếu điều chuyển.</p>}
  </details>
}

function Receive({move:m,close,done}){
  const [toSource,back]=useState(false),[quantity,change]=useState(String(m.remaining))
  const [busy,wait]=useState(false),[error,fail]=useState(''),[stale,expire]=useState(false)
  const qty=Number(quantity),valid=Number.isInteger(qty)&&qty>0&&qty<=m.remaining
  const destination=toSource?m.source:m.destination
  async function save(e){
    e.preventDefault()
    if(!valid||busy||stale)return
    const note=new FormData(e.currentTarget).get('note').trim()
    wait(true);fail('')
    try{
      await api('inventory/transit/'+m.id+'/receipts',{expected:m.remaining,qty,toSource,note})
      done('Đã nhập '+qty+' máy tại '+destination+' · Phiếu #'+m.id)
    }catch(err){fail(err.message);expire(err.status===409);wait(false)}
  }
  return <Modal close={()=>{if(!busy)close()}} title={'Nhận máy · Phiếu #'+m.id}>
    <form className="stack branch-form" onSubmit={save}>
      <Variant o={m.variant} photo/>
      <div className="choices receipt-options" role="group" aria-label="Nơi thực nhận">
        <CheckOption active={!toSource} onClick={()=>back(false)}>Nhận tại đích</CheckOption>
        <CheckOption active={toSource} onClick={()=>back(true)}>Trả về nơi gửi</CheckOption>
      </div>
      <label className="field">Số máy đã kiểm tại {destination}
        <input name="qty" type="number" required min="1" max={m.remaining} step="1" value={quantity} onChange={e=>change(e.target.value)}/>
      </label>
      <div className="move-preview" role="status"><span>Đã gửi <b>{m.qty}</b></span>
        <span>Còn đang chuyển <b>{m.remaining} → {valid?m.remaining-qty:'—'}</b></span></div>
      <Field name="note" label={toSource?'Lý do trả lại':'Ghi chú (nếu có)'} required={toSource} minLength={toSource?3:0} maxLength={250}/>
      <label className="row"><input key={[quantity,toSource].join('/')} type="checkbox" required/>
        Tôi đã kiểm máy thực nhận và có thể bán tại kho này.</label>
      <small>Chỉ nhập số đã nhận. Phần còn lại tiếp tục nằm trong phiếu chờ.</small>
      <Fail message={error}/>
      {stale?<button type="button" className="outline" onClick={close}>Đóng và tải lại phiếu</button>:
      <button className="primary" disabled={!valid||busy}>{busy?'Đang lưu…':toSource?'Xác nhận nhận lại':'Xác nhận nhập kho'}</button>}
    </form>
  </Modal>
}

export function BranchStock({updated,owner}){
  const {notify}=useStore()
  const [data,reload,error]=useQuery('inventory/branches',15000)
  const [receipt,receive]=useState(null)
  const [caseForm,inspect]=useState(null),[revision,revise]=useState(0)
  const finish=message=>{edit(null);receive(null);inspect(null);revise(v=>v+1);notify(message);reload();updated()}
  const [query,search]=useState(''),[where,filter]=useState(0),[current,edit]=useState(null),[positive,only]=useState(false)
  if(error)return <LoadError error={error} reload={reload}/>
  if(!data)return <Busy/>
  const points=[central,...data.locations]
  const selected=points.find(p=>p.id===where)||central
  const locations=new Map(),totals=new Map()
  for(const row of data.units){
    locations.set(row.offer+'-'+row.location,row.units)
    totals.set(row.offer,(totals.get(row.offer)||0)+row.units)
  }
  const rows=data.offers.map(o=>({...o,units:id=>id===0?o.stock-(totals.get(o.id)||0):locations.get(o.id+'-'+id)||0}))
  const visible=rows.filter(o=>matches(o,query)&&(!positive||o.units(selected.id)>0))
  const byId=new Map(rows.map(o=>[o.id,o]))
  const pending=(data.pending||[]).map(m=>({...m,variant:byId.get(m.offer)}))
  const canReceive=points.some(p=>p.id&&+p.active)
  return <section className="stack branch-desk">
    <div className="branch-tools">
      <label className="field">Xem tồn tại<select value={selected.id} onChange={e=>filter(Number(e.target.value))}>
        {points.map(p=><option key={p.id} value={p.id}>{p.name}{p.id?' · '+p.address:''}{!+p.active?' (đã đóng)':''}</option>)}</select></label>
      <Filter query={query} set={search}/>
      <label className="row"><input type="checkbox" checked={positive} onChange={e=>only(e.target.checked)}/>Chỉ hiện còn hàng</label>
      <button className="icon" onClick={reload} aria-label="Tải lại tồn từng kho"><RefreshCw size={17}/></button>
    </div>
    <div className="branch-summary"><Warehouse size={22}/><div><b>{selected.name} · {sum(visible,o=>o.units(selected.id))} máy</b>
      <small>{visible.length} phiên bản theo bộ lọc · Tổng các kho {sum(visible,o=>o.stock)} máy chưa giữ cho đơn</small></div></div>
    {!canReceive&&<p>Chưa có quầy nhận điều chuyển. {owner?<a className="link" href="#pickup-desk">Mở điểm nhận hàng</a>:'Liên hệ chủ cửa hàng để mở quầy.'}</p>}
    <small>Máy chưa phân về quầy thuộc kho chính. Đơn nhận tại quầy ưu tiên lấy máy ở quầy đó, sau đó đến kho chính và các quầy khác.</small>
    {!!pending.length&&<section className="transit-queue">
      <h3>{sum(pending,m=>m.remaining)} máy đang chuyển
        {pending.some(m=>m.onHold>0)&&<span className="held-count"> · {sum(pending,m=>Number(m.onHold))} máy gặp sự cố</span>}
      </h3>
      <small>Tất cả các kho · Chưa cộng vào tồn có thể bán</small>
      {pending.map(m=><article key={m.id}>
        <div><b>Phiếu #{m.id} · {m.variant?title(m.variant):'Mã máy #'+m.offer}</b>
          <p>{m.source} <ArrowRight size={14}/> {m.destination}</p>
          <small>{m.reason} · {m.operatorName} · {storeTime(Number(m.createdMs))}</small>
          <ReceiptHistory move={m}/>
          <IncidentHistory move={m} resolve={owner&&m.variant?inspect:null}/>
        </div>
        {m.remaining>0&&<div className="transfer-actions"><b>Chờ {m.remaining}/{m.qty} máy</b>
          <button className="outline" disabled={!m.variant} onClick={()=>receive(m)}>Ghi nhận máy</button>
          <button className="link report-incident" disabled={!m.variant} onClick={()=>inspect({move:m})}>Báo sự cố</button>
        </div>}
      </article>)}
    </section>}
    <TransferLog recent={data.recent} byId={byId} key={revision}/>
    {!visible.length?<p>Không có phiên bản phù hợp.</p>:<div className="branch-list">
      <div className="branch-row table-title"><span>Phiên bản</span><span>Tại kho chọn</span><span>Kho khác</span><span>Tổng tồn</span><span>Thao tác</span></div>
      {visible.map(o=><div className="branch-row" key={o.id}>
        <Variant o={o} photo/>
        <b data-label="Tại kho chọn">{o.units(selected.id)}</b><span data-label="Kho khác">{o.stock-o.units(selected.id)}</span><span data-label="Tổng tồn">{o.stock}</span>
        <button className="outline" disabled={!o.stock||(!canReceive&&o.units(0)===o.stock)}
          aria-label={'Điều chuyển '+title(o)} onClick={()=>edit(o)}><ArrowLeftRight size={16}/>Điều chuyển</button>
      </div>)}</div>}
    {current&&<Transfer offer={current} location={selected.id} points={points} close={()=>{edit(null);reload()}}
      done={finish}/>}
    {receipt&&<Receive move={receipt} close={()=>{receive(null);reload()}} done={finish}/>}
    {caseForm&&<IncidentForm {...caseForm} close={()=>{inspect(null);reload()}} done={finish}>
      <Variant o={caseForm.move.variant} photo/>
    </IncidentForm>}
  </section>
}

export function Replenishment({select}){
  const [days,choose]=useState(14),[query,search]=useState(''),[need,only]=useState(false)
  const [data,reload,error]=useQuery('inventory/replenishment?days='+days,60000)
  if(error)return <LoadError error={error} reload={reload}/>
  if(!data||data.days!==days)return <Busy/>
  const list=data.items.filter(o=>matches(o,query)&&(!need||o.reorder>0))
  return <section className="stack branch-desk">
    <div className="branch-tools">
      <label className="field">Dự kiến bán trong<select value={days} onChange={e=>choose(Number(e.target.value))}>
        {[7,14,30].map(d=><option key={d} value={d}>{d} ngày tới</option>)}</select></label>
      <Filter query={query} set={search}/>
      <label className="row"><input type="checkbox" checked={need} onChange={e=>only(e.target.checked)}/>Chỉ hiện cần nhập</label>
      <button className="icon" aria-label="Tải lại gợi ý" onClick={reload}><RefreshCw size={17}/></button>
    </div>
    <div className="branch-summary"><div><b>{sum(list,o=>o.reorder)} máy cần nhập thêm cho {list.filter(o=>o.reorder).length} phiên bản</b>
      <small>Theo bộ lọc · Số máy giao từ {format(data.start)} đến {format(data.end)}, loại đơn đã hoàn tiền, nội bộ và thử nghiệm</small></div></div>
    <p>Dự kiến = số máy đã giao trong 28 ngày × {days} ÷ 28, làm tròn lên. Gợi ý nhập là phần còn thiếu sau khi trừ số máy có thể bán và máy đang chuyển giữa các kho.</p>
    <small>Chỉ tính phiên bản đang bán có lượt giao trong kỳ. Ngày có tồn cuối ngày bằng 0 có thể làm dự báo thấp. Ngày chưa có dữ liệu được tính riêng. Không tự tạo phiếu nhập.</small>
    {!list.length?<p>{data.items.length?'Không có phiên bản phù hợp.':'Chưa có máy giao đủ điều kiện trong 28 ngày qua.'}</p>:
      <div className="branch-list">
        <div className="branch-row plan-row table-title"><span>Phiên bản</span><span>Đã giao</span><span>Dự kiến</span><span>Có thể bán</span><span>Cần nhập</span><span>Thao tác</span></div>
        {list.map(o=><div className="branch-row plan-row" key={o.id}>
          <div className="plan-variant"><Variant o={o}/>
            {o.knownDays<28&&<small>Mới có số dư {o.knownDays}/28 ngày</small>}
            {o.emptyDays>0&&<small className="plan-note">{o.emptyDays} ngày hết hàng lúc chốt</small>}
            {o.inTransit>0&&<small>Đang chuyển {o.inTransit} máy</small>}
            {o.onHold>0&&<small className="plan-note">{o.onHold} máy gặp sự cố, chưa tính vào nguồn hàng</small>}
          </div><span data-label="Đã giao">{o.sold}</span><span data-label="Dự kiến">{o.demand}</span>
          <span data-label="Có thể bán">{o.stock}</span><b data-label="Cần nhập">{o.reorder}</b>
          <button className="link" onClick={()=>select(o.id)}>Xem kho <ArrowRight size={15}/></button>
        </div>)}
      </div>}
  </section>
}
