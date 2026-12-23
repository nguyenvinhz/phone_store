import {useRef,useState} from 'react'
import {SampleRecords} from './samples'
import {ArrowRight,ArrowUpRight,ClipboardList,RefreshCw,Repeat2,ShieldCheck,Smartphone} from 'lucide-react'
import {api,Busy,Fail,Field,formData,Heading,Modal,money,size,useQuery,useStore} from './ui'

const conditions={GOOD:'Hoạt động tốt, ít dấu sử dụng',WORN:'Hoạt động tốt, trầy hoặc móp nhẹ',DAMAGED:'Có lỗi hoặc hư hỏng cần kiểm tra'}
const statuses={SUBMITTED:'Chờ báo giá',QUOTED:'Đã có báo giá',REJECTED:'Không nhận thu',INSPECTION_REQUESTED:'Chờ kiểm tra máy',FINAL_QUOTED:'Chờ đồng ý giá chốt',FINAL_ACCEPTED:'Đã đồng ý giá chốt',WITHDRAWN:'Đã rút yêu cầu',CLOSED:'Đã kết thúc'}
const steps=[
  [Smartphone,'Gửi thông tin máy','Nhập tên máy, dung lượng và tình trạng. Có thể chọn mẫu bạn muốn đổi lên.'],
  [ClipboardList,'Xem giá dự kiến','Cửa hàng phản hồi trong mục Yêu cầu của tôi. Bạn có thể tiếp tục hoặc rút yêu cầu.'],
  [ShieldCheck,'Kiểm tra và chốt giá','Chủ cửa hàng cần kiểm tra thiết bị thực tế trước khi chốt giá thu và khoản chênh lệch.']
]

export function TradeInBanner(){
  return <section className="trade-banner" aria-label="Thu cũ đổi mới">
    <div className="trade-banner-copy">
      <h2>Thu cũ đổi mới</h2>
      <p>Gửi tình trạng điện thoại cũ để nhận báo giá trước khi chọn máy mới.</p>
      <a className="primary" href="#trade-in">Xem chính sách <ArrowUpRight size={17}/></a>
    </div>
    <div className="trade-banner-art" aria-hidden="true"/>
  </section>
}

export function TradeIn({targetId}){
  const {user,models,setAuth,store,samples}=useStore()
  const target=models.find(m=>m.id===targetId)
  return <>
    <section className="trade-hero">
      <div className="trade-hero-copy">
        <span className="trade-kicker"><Repeat2 size={18}/> Chính sách đổi máy</span>
        <h1>Thu cũ đổi mới</h1>
        <p>Nhận báo giá dự kiến cho điện thoại đang dùng và chủ động quyết định có đổi lên máy mới hay không.</p>
        <div className="row wraprow"><a className="primary" href="#trade-requests" onClick={e=>{
          e.preventDefault()
          document.getElementById('trade-requests')?.focus()
        }}>Gửi yêu cầu báo giá <ArrowRight size={17}/></a>
        {user?.role==='ADMIN'&&<a className="outline" href="#trade-desk">Quản lý yêu cầu</a>}</div>
      </div>
      <div className="trade-hero-art" aria-hidden="true"/>
    </section>
    <section className="trade-step-grid" aria-label="Các bước thu cũ">{steps.map(([Icon,title,text])=><div className="box" key={title}>
      <span className="trade-step-icon"><Icon size={21}/></span><h2>{title}</h2><p>{text}</p>
    </div>)}</section>
    <div className="trade-layout">
      <section className="box trade-policy" aria-labelledby="trade-policy-title">
        <h2 id="trade-policy-title">Điều kiện và cách tính giá</h2>
        <details open><summary>Máy nào có thể gửi báo giá?</summary>
          <p>Điện thoại thuộc quyền sở hữu của bạn, có thể xác định mẫu, dung lượng và tình trạng. Hãy khai rõ các lỗi như vỡ màn, vào nước hoặc không lên nguồn. Cửa hàng xem xét riêng từng trường hợp.</p>
        </details>
        <details><summary>Giá thu được xác định thế nào?</summary>
          <p>Báo giá dự kiến dựa trên model, dung lượng, ngoại hình và khả năng hoạt động. Sau khi kiểm tra máy, cửa hàng xác nhận giá thu và tính phần chênh lệch từ giá máy mới.</p>
        </details>
        <details><summary>Cần chuẩn bị gì khi giao máy?</summary>
          <p>Sao lưu dữ liệu, tháo SIM và thoát tài khoản khỏi thiết bị theo hướng dẫn của hãng trước khi bàn giao. Chỉ gửi tình trạng máy trong biểu mẫu.</p>
        </details>
        <details><summary>Có thể đổi ý sau khi gửi không?</summary>
          <p>Bạn có thể rút yêu cầu trước khi đồng ý giá chốt. Việc bàn giao và thanh toán giá thu được đối soát tại cửa hàng.</p>
        </details>
      </section>
      <section id="trade-requests" tabIndex={-1} className="trade-requests" aria-label="Yêu cầu thu cũ">
        {user?.role==='ADMIN'?<div className="box stack"><h2>Yêu cầu thu cũ</h2><a className="primary" href="#trade-desk">Mở trang xử lý yêu cầu</a></div>:
          user?<BuyerRequests target={target} models={models}/>:samples?<SampleRecords kind="trade"/>:store?.open===false&&!store?.preorders?<p className="hint">Chưa tiếp nhận yêu cầu thu cũ mới.</p>:<div className="box stack"><h2>Nhận báo giá máy cũ</h2>
            {target&&<p>Máy mới bạn đang xem: <b>{target.name}</b></p>}
            <p>Đăng nhập để gửi thông tin thiết bị và xem phản hồi trong tài khoản của bạn.</p>
            <button className="primary" onClick={()=>setAuth(true)}>Đăng nhập để gửi yêu cầu</button></div>}
      </section>
    </div>
  </>
}

function BuyerRequests({target,models}){
  const {notify,store,samples}=useStore()
  const [items,reload,fetchError]=useQuery('trade-ins',10000)
  const [pending,setPending]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null)
  const token=useRef(null)

  async function submit(e){
    e.preventDefault()
    if(pending||receipt?.uncertain)return
    const form=e.currentTarget, fields=formData(e)
    token.current??=crypto.randomUUID()
    await send(form,{...fields,storage:Number(fields.storage),targetModel:Number(fields.targetModel)||null,token:token.current})
  }

  async function send(form,request){
    setPending(true)
    setError('')
    try {
      const result=await api('trade-ins',request)
      form.reset()
      token.current=null
      setReceipt(result)
      reload()
      notify('Đã gửi yêu cầu báo giá')
    } catch(e) {
      if(!e.status||e.status>=500) {
        setReceipt({uncertain:true,request})
        setError('Chưa xác nhận được lượt gửi. Hãy kiểm tra yêu cầu hoặc gửi lại thông tin vừa nhập.')
      } else {
        setReceipt(null)
        setError(e.message)
      }
    } finally {setPending(false)}
  }

  return <>
    {samples?<SampleRecords kind="trade" preferred={target?.best?.id}/>:store?.open===false&&!store?.preorders?<p className="hint">Chưa tiếp nhận yêu cầu thu cũ mới.</p>:<form className="box stack trade-form" onSubmit={submit}>
      <h2>Nhận báo giá máy cũ</h2>
      <fieldset disabled={pending||receipt?.uncertain} className="stack">
        <Field label="Tên máy cũ" name="device" placeholder="Ví dụ iPhone 13" minLength="2" maxLength="100"/>
        <div className="formgrid">
          <label className="field">Dung lượng máy cũ<select name="storage" defaultValue="0">
            <option value="0">Chưa rõ</option>{[32,64,128,256,512,1024,2048].map(v=><option key={v} value={v}>{size(v)}</option>)}
          </select></label>
          <label className="field">Tình trạng máy<select name="condition" required defaultValue="">
            <option value="" disabled>Chọn tình trạng</option>{Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
        </div>
        <label className="field">Máy mới quan tâm<select name="targetModel" defaultValue={target?.id||''}>
          <option value="">Chưa chọn</option>{models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
        <label className="field">Ghi chú về thiết bị<textarea name="note" maxLength={500} rows={3} placeholder="Ví dụ màn hình trầy, dung lượng pin 85%"/></label>
        <button className="primary" disabled={pending}>{pending?'Đang gửi…':'Gửi yêu cầu báo giá'}</button>
      </fieldset>
      <Fail message={error}/>
      {receipt?.uncertain&&<button type="button" className="outline" disabled={pending} onClick={e=>send(e.currentTarget.form,receipt.request)}>Gửi lại yêu cầu vừa nhập</button>}
      {receipt?.id&&<p className="trade-success" role="status">Đã tiếp nhận yêu cầu <b>TC{receipt.id}</b>. Bạn có thể theo dõi bên dưới.</p>}
    </form>}
    {(!samples||items?.length>0||fetchError)&&<section className="box stack trade-history">
      <div className="row between"><h2>Yêu cầu của tôi</h2><Refresh reload={reload}/></div>
      <Fail message={fetchError}/>
      {!items&&!fetchError?<Busy/>:items?.length===0?<p>Chưa có yêu cầu thu cũ.</p>:
        items?.map(item=><TradeRequest key={item.id} item={item} reload={reload}/>) }
    </section>}
  </>
}

function Refresh({reload}){
  return <button className="icon" aria-label="Cập nhật yêu cầu thu cũ" onClick={reload}><RefreshCw size={17}/></button>
}

export function TradeDesk(){
  const {samples}=useStore()
  const [items,reload,error]=useQuery('trade-ins?manage=true',10000)
  const [filter,setFilter]=useState('open')
  const visible=items?.filter(x=>filter==='all'||['SUBMITTED','INSPECTION_REQUESTED','FINAL_ACCEPTED'].includes(x.status))
  return <><Heading title="Quản lý thu cũ" back="management"/>
    {samples&&<SampleRecords kind="trade" manage/>}
    {(!samples||items?.length>0||error)&&<div className="box stack trade-desk">
      <div className="row between wraprow"><label className="field">Hiển thị yêu cầu<select value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="open">Cần xử lý</option><option value="all">Tất cả trạng thái</option></select></label><Refresh reload={reload}/></div>
      <Fail message={error}/>{!items&&!error?<Busy/>:visible?.length===0?<p>Chưa có yêu cầu phù hợp.</p>:
        visible?.map(item=><TradeRequest key={item.id} item={item} manage reload={reload}/>) }
    </div>}
  </>
}

function TradeRequest({item,manage,reload}){
  const {notify}=useStore()
  const [action,setAction]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('')
  const buyerActions=['SUBMITTED','QUOTED','INSPECTION_REQUESTED','FINAL_QUOTED'].includes(item.status)
  const quotesAmount=['QUOTED','FINAL_QUOTED'].includes(action)
  const titles={QUOTED:'Gửi báo giá',REJECTED:'Từ chối thu máy',CLOSED:'Kết thúc yêu cầu',INSPECTION_REQUESTED:'Tiếp tục kiểm tra máy',
    FINAL_QUOTED:'Chốt giá sau kiểm tra',FINAL_ACCEPTED:'Đồng ý giá thu',WITHDRAWN:'Rút yêu cầu'}

  async function update(e){
    e.preventDefault()
    if(pending)return
    const fields=formData(e)
    setPending(true)
    setError('')
    try{
      const body=manage?{status:action,amount:quotesAmount?Number(fields.amount):null,note:fields.note.trim()}:{status:action}
      await api(`trade-ins/${item.id}/${manage?'decision':'choice'}`,body)
      setAction('')
      reload()
      notify('Đã cập nhật yêu cầu thu cũ')
    }catch(e){setError(e.message)}finally{setPending(false)}
  }

  function choose(next){setError('');setAction(next)}
  return <article className="trade-ticket">
    <div className="row between wraprow"><h3>TC{item.id} · {item.device}{item.storage?' · '+size(item.storage):''}</h3><span className="badge">{statuses[item.status]}</span></div>
    <small>{conditions[item.deviceCondition]}{item.target?' · Muốn đổi lên '+item.target:''}</small>
    {item.note&&<p>{item.note}</p>}
    {item.amount&&<p className="trade-quote"><b>Giá dự kiến {money(item.amount)}</b></p>}
    {item.decisionNote&&<p>{item.decisionNote}</p>}{item.closingNote&&<p>{item.closingNote}</p>}
    {item.finalAmount&&<p className="trade-quote"><b>Giá thu sau kiểm tra {money(item.finalAmount)}</b></p>}
    {item.inspectionNote&&<p>{item.inspectionNote}</p>}
    {manage?<div className="row wraprow">
      {item.status==='SUBMITTED'&&<><button className="primary" onClick={()=>choose('QUOTED')}>Gửi báo giá</button><button className="outline" onClick={()=>choose('REJECTED')}>Từ chối thu máy</button></>}
      {item.status==='INSPECTION_REQUESTED'&&<button className="primary" onClick={()=>choose('FINAL_QUOTED')}>Chốt giá sau kiểm tra</button>}
      {['INSPECTION_REQUESTED','FINAL_ACCEPTED'].includes(item.status)&&<button className="outline" onClick={()=>choose('CLOSED')}>Kết thúc yêu cầu</button>}
    </div>:buyerActions&&<div className="row wraprow">
      {item.status==='QUOTED'&&<button className="primary" onClick={()=>choose('INSPECTION_REQUESTED')}>Tiếp tục kiểm tra máy</button>}
      {item.status==='FINAL_QUOTED'&&<button className="primary" onClick={()=>choose('FINAL_ACCEPTED')}>Đồng ý giá thu</button>}
      <button className="outline" onClick={()=>choose('WITHDRAWN')}>Rút yêu cầu</button>
    </div>}
    {action&&<Modal title={titles[action]} close={()=>{if(!pending)setAction('')}}><form className="stack" onSubmit={update}>
      <b>TC{item.id} · {item.device}</b>
      {manage?<>
        {quotesAmount&&<Field label={action==='QUOTED'?'Giá thu dự kiến (₫)':'Giá thu chốt (₫)'} name="amount" type="number" min="1" max="500000000"/>}
        {action==='CLOSED'&&item.status==='FINAL_ACCEPTED'&&<p>Ghi nhận sau khi đã đối soát tiền và bàn giao máy ngoài website.</p>}
        <label className="field">{action==='QUOTED'?'Ghi chú cho khách':action==='FINAL_QUOTED'?'Kết quả kiểm tra':'Lý do hoặc kết quả'}<textarea name="note" maxLength={300} minLength={action==='QUOTED'?0:3} required={action!=='QUOTED'} rows={3}/></label>
      </>:<p>{action==='WITHDRAWN'?'Bạn muốn rút yêu cầu này?':action==='FINAL_ACCEPTED'?
        'Bạn đồng ý bán máy cũ với giá '+money(item.finalAmount)+'. Cửa hàng sẽ đối soát tiền khi bàn giao máy.':
        'Cửa hàng sẽ thấy bạn muốn tiếp tục kiểm tra máy. Báo giá vẫn là mức dự kiến.'}</p>}
      <Fail message={error}/><button className="primary" disabled={pending}>{pending?'Đang lưu…':'Xác nhận'}</button>
    </form></Modal>}
  </article>
}
