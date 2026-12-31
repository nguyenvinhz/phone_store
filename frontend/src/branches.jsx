import {useState} from 'react'
import {ArrowRight,ArrowLeftRight,RefreshCw,Search,Warehouse} from 'lucide-react'
import {api,Busy,Fail,Modal,Phone,size,Field,storeTime,normalize,sum,useQuery,useStore} from './ui'
import './branches.css'

const central={id:0,name:'Kho chính',active:true}
const matches=(o,q)=>q.trim().split(/\s+/).every(s=>s.startsWith('#')?'#'+o.id===s:
  normalize(o.name+' '+size(o.storage)+' '+o.color).includes(normalize(s)))
const title=o=>o.name+' · '+size(o.storage)+' · '+o.color
const format=s=>s.split('-').reverse().join('/')
function Filter({query,set}){
  return <div className="desk-search"><Search size={17}/><input aria-label="Tìm phiên bản" type="search" value={query}
    onChange={e=>set(e.target.value)} placeholder="Tên máy, màu hoặc #mã"/></div>
}
function Variant({o,photo}){
  return <div className="stock-item">{photo&&<Phone offer={o}/>}<div><b>{o.name}</b>
    <small>{size(o.storage)} · {o.color} · #{o.id}</small></div></div>
}
function LoadError({error,reload}){
  return <div className="row"><Fail message={error}/><button className="outline" onClick={reload}>Tải lại</button></div>
}
function Transfer({offer:o,points,location,close,done}){
  const sources=points.filter(p=>o.units(p.id)>0)
  const [from,source]=useState(o.units(location)>0?location:sources[0].id)
  const destinations=points.filter(p=>p.id!==from&&+p.active)
  const [target,destination]=useState(()=>destinations.find(p=>p.id===location)?.id??destinations[0]?.id)
  const to=destinations.find(p=>p.id===target)||destinations[0]
  const [qty,quantity]=useState('1'),[busy,wait]=useState(false),[error,fail]=useState('')
  const count=Number(qty),limit=o.units(from)
  const valid=Number.isInteger(count)&&count>=1&&count<=limit&&!!to
  const point=p=>p.name+(p.id?' · '+p.address:'')+(!+p.active?' (đã đóng)':'')
  async function save(e){
    e.preventDefault()
    if(!valid||busy)return
    const reason=new FormData(e.currentTarget).get('reason').trim()
    wait(true);fail('')
    try{
      await api('inventory/'+o.id+'/transfer',{version:o.version,from,to:to.id,qty:count,reason})
      done('Đã chuyển '+count+' máy đến '+to.name)
    }catch(err){fail(err.message);wait(false)}
  }
  return <Modal close={()=>{if(!busy)close()}} title="Điều chuyển kho">
    <form className="stack branch-form" onSubmit={save}>
      <Variant o={o} photo/>
      <label className="field">Từ kho<select value={from} onChange={e=>source(Number(e.target.value))} required>
        {sources.map(p=><option key={p.id} value={p.id}>{point(p)} · {o.units(p.id)} máy</option>)}</select></label>
      <label className="field">Đến kho<select value={to?.id??''} onChange={e=>destination(Number(e.target.value))} required>
        {destinations.map(p=><option key={p.id} value={p.id}>{point(p)}</option>)}</select></label>
      <Field label="Số máy chuyển" name="count" type="number" step="1" min="1" max={limit} value={qty} onChange={e=>quantity(e.target.value)}/>
      <div className="move-preview" role="status"><span>Kho xuất <b>{limit} → {valid?limit-count:'—'}</b></span>
        <span>Kho nhận <b>{to?o.units(to.id):'—'} → {valid?o.units(to.id)+count:'—'}</b></span></div>
      <Field label="Lý do điều chuyển" name="reason" minLength={3} maxLength={250}/>
      <label className="row"><input type="checkbox" required/>Tôi xác nhận kho nhận đã kiểm đủ số máy.</label>
      <small>Tổng tồn vẫn là {o.stock} máy. Phiếu ghi nhận việc bàn giao đã hoàn tất.</small>
      <Fail message={error}/><button className="primary" disabled={!valid||busy}>{busy?'Đang lưu…':'Xác nhận điều chuyển'}</button>
    </form>
  </Modal>
}

export function BranchStock({updated,owner}){
  const {notify}=useStore()
  const [data,reload,error]=useQuery('inventory/branches',15000)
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
      <small>{visible.length} phiên bản theo bộ lọc · Tổng các kho {sum(visible,o=>o.stock)} máy có thể bán</small></div></div>
    {!canReceive&&<p>Chưa có quầy nhận điều chuyển. {owner?<a className="link" href="#pickup-desk">Mở điểm nhận hàng</a>:'Liên hệ chủ cửa hàng để mở quầy.'}</p>}
    <small>Máy chưa phân về quầy thuộc kho chính. Đơn nhận tại quầy ưu tiên lấy máy ở quầy đó, sau đó đến kho chính và các quầy khác.</small>
    <details className="transfer-log"><summary>Lịch sử điều chuyển · {data.recent.length} phiếu gần nhất</summary>
      {!data.recent.length&&<p>Chưa có phiếu điều chuyển.</p>}
      {data.recent.map(m=><div key={m.id}><b>#{m.offer} · {m.qty} máy · {m.source} <ArrowRight size={14}/> {m.destination}</b>
        <p>{m.reason}</p><small>{m.operatorName} · {storeTime(Number(m.createdMs))}</small></div>)}</details>
    {!visible.length?<p>Không có phiên bản phù hợp.</p>:<div className="branch-list">
      <div className="branch-row table-title"><span>Phiên bản</span><span>Tại kho chọn</span><span>Kho khác</span><span>Tổng tồn</span><span>Thao tác</span></div>
      {visible.map(o=><div className="branch-row" key={o.id}>
        <Variant o={o} photo/>
        <b data-label="Tại kho chọn">{o.units(selected.id)}</b><span data-label="Kho khác">{o.stock-o.units(selected.id)}</span><span data-label="Tổng tồn">{o.stock}</span>
        <button className="outline" disabled={!o.stock||(!canReceive&&o.units(0)===o.stock)}
          aria-label={'Điều chuyển '+title(o)} onClick={()=>edit(o)}><ArrowLeftRight size={16}/>Điều chuyển</button>
      </div>)}</div>}
    {current&&<Transfer offer={current} location={selected.id} points={points} close={()=>edit(null)}
      done={message=>{edit(null);notify(message);reload();updated()}}/>}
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
    <p>Dự kiến = số máy đã giao trong 28 ngày × {days} ÷ 28, làm tròn lên. Gợi ý nhập là phần còn thiếu sau khi trừ tồn có thể bán của tất cả kho.</p>
    <small>Chỉ tính phiên bản đang bán có lượt giao trong kỳ. Số liệu có thể thấp khi hết hàng dài ngày. Không tự tạo phiếu nhập.</small>
    {!list.length?<p>{data.items.length?'Không có phiên bản phù hợp.':'Chưa có máy giao đủ điều kiện trong 28 ngày qua.'}</p>:
      <div className="branch-list">
        <div className="branch-row plan-row table-title"><span>Phiên bản</span><span>Đã giao</span><span>Dự kiến</span><span>Có thể bán</span><span>Cần nhập</span><span>Thao tác</span></div>
        {list.map(o=><div className="branch-row plan-row" key={o.id}>
          <Variant o={o}/><span data-label="Đã giao">{o.sold}</span><span data-label="Dự kiến">{o.demand}</span>
          <span data-label="Có thể bán">{o.stock}</span><b data-label="Cần nhập">{o.reorder}</b>
          <button className="link" onClick={()=>select(o.id)}>Xem kho <ArrowRight size={15}/></button>
        </div>)}
      </div>}
  </section>
}
