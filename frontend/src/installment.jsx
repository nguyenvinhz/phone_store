import {useRef,useState} from 'react'
import {SampleRecords} from './samples'
import {CreditCard,RefreshCw} from 'lucide-react'
import {api,Busy,DeliveryFields,Empty,Fail,Field,formData,go,Heading,Modal,money,normalize,size,useQuery,useStore} from './ui'

const durations=[3,6,9,12,18,24]
const types={CARD:'Thẻ tín dụng',FINANCE:'Công ty tài chính'}
const statuses={REQUESTED:'Chờ tư vấn',QUOTED:'Có báo giá',ACCEPTED:'Chờ xác nhận đối tác',ORDERED:'Đã tạo đơn',DECLINED:'Đã từ chối',WITHDRAWN:'Đã rút yêu cầu'}
const titles={quote:'Gửi báo giá đối tác',accept:'Đồng ý báo giá',withdraw:'Rút yêu cầu trả góp',decline:'Từ chối hồ sơ',settle:'Ghi nhận đối soát và tạo đơn'}
const durationOptions=durations.map(n=><option key={n} value={n}>{n} tháng</option>)

export function InstallmentRequest({offerId}){
  const {models,user,notify}=useStore()
  const model=models.find(model=>model.offers.some(offer=>offer.id===offerId))
  const offer=model?.offers.find(offer=>offer.id===offerId)
  const [saved,,addressError]=useQuery('address')
  const [points]=useQuery('pickup-locations')
  const [pointId,selectPoint]=useState(''),[months,setMonths]=useState(6),[upfront,setUpfront]=useState('')
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const token=useRef(crypto.randomUUID()),locked=useRef(false)
  const point=points?.find(row=>row.id===Number(pointId))
  const principal=Math.max(0,(offer?.price||0)-(Number(upfront)||0))

  async function submit(event){
    event.preventDefault()
    if(locked.current)return
    const values=formData(event)
    locked.current=true;setBusy(true);fail('')
    try{
      await api('installments',{token:token.current,offer:offer.id,price:offer.price,method:values.method,
        months,upfront:Number(upfront)||0,recipient:values.recipient,phone:values.phone,address:values.address,
        pickupLocation:point?.id,pickupVersion:point?.version})
      go('installments');notify('Đã gửi yêu cầu tư vấn trả góp')
    }catch(error){fail(error.message)}finally{locked.current=false;setBusy(false)}
  }

  if(!offer?.stock)return <Empty title="Phiên bản chưa có hàng" label="Xem danh mục" action={()=>go('home')}/>
  return <>
    <Heading title="Đăng ký trả góp" back={'phone/'+model.id+'/'+offer.id}/>
    <div className="split">
      <form className="box stack" onSubmit={submit}>
        <h2>Phương án quan tâm</h2>
        <label className="field">Hình thức trả góp<select name="method">
          {Object.entries(types).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="formgrid">
          <label className="field">Kỳ hạn mong muốn<select name="months" value={months} onChange={e=>setMonths(Number(e.target.value))}>{durationOptions}</select></label>
          <Field label="Dự kiến trả trước (₫)" name="upfrontEstimate" type="number" min={0} max={offer.price-1}
            value={upfront} onChange={e=>setUpfront(e.target.value)} required={false} placeholder="0"/>
        </div>
        <h2>Thông tin liên hệ và nhận máy</h2>
        {!!points?.length&&<label className="field">Cách nhận máy<select value={pointId} onChange={e=>selectPoint(e.target.value)}>
          <option value="">Giao tiêu chuẩn tận nơi</option>
          {points.map(point=><option key={point.id} value={point.id}>Nhận tại {point.name} · {point.address}</option>)}
        </select></label>}
        {point&&<p className="hint">{point.address} · {point.hours}</p>}
        {saved||addressError?<DeliveryFields user={user} saved={saved} pickup={!!point}/>:<Busy/>}
        <Fail message={error}/>
        <button className="primary" disabled={busy||!saved&&!addressError}>{busy?'Đang gửi…':'Gửi yêu cầu tư vấn trả góp'}</button>
        <a className="link" href="#installments">Xem hồ sơ trả góp của tôi</a>
      </form>
      <section className="box stack summary">
        <h2 className="row"><CreditCard/>Tạm tính phần giá máy</h2>
        <b>{model.name} · {size(offer.storage)} · {offer.color}</b>
        <div className="row between"><span>Giá máy</span><b>{money(offer.price)}</b></div>
        <div className="row between"><span>Phần giá máy chia trong {months} tháng</span><b>{money(Math.ceil(principal/months))}/tháng</b></div>
        <p>Mức chia trên chưa gồm lãi và phí. Đối tác sẽ xác nhận điều kiện và số tiền thực tế trước khi bạn ký hồ sơ.</p>
        <p>Gửi yêu cầu để cửa hàng liên hệ tư vấn. Máy được giữ khi hồ sơ đã đối soát và tạo đơn.</p>
      </section>
    </div>
  </>
}

function InstallmentDialog({item,mode,close,done}){
  const [busy,setBusy]=useState(false),[error,fail]=useState('')
  const staff=['quote','settle','decline'].includes(mode)
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const values=formData(event)
    let body=values
    if(mode==='quote')body={provider:values.provider,terms:values.terms,months:Number(values.months),upfront:Number(values.upfront),
      monthly:Number(values.monthly),lastPayment:Number(values.lastPayment),fees:Number(values.fees)}
    if(mode==='settle')body={reference:values.reference,receivedAmount:Number(values.receivedAmount)}
    if(!staff)body={status:mode==='accept'?'ACCEPTED':'WITHDRAWN'}
    setBusy(true);fail('')
    try{await api('installments/'+item.id+'/'+(staff?mode:'choice'),body);done()}
    catch(error){fail(error.message)}finally{setBusy(false)}
  }
  return <Modal title={titles[mode]} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>TG-{item.id} · {item.label}</b>
      {mode==='quote'&&<>
        <Field name="provider" label="Đối tác cấp báo giá" maxLength={90} minLength={2}/>
        <label className="field">Kỳ hạn<select name="months" defaultValue={item.requestedMonths}>{durationOptions}</select></label>
        <div className="formgrid">
          <Field name="upfront" label="Trả trước (₫)" type="number" min={0} max={item.price-1} defaultValue={item.requestedUpfront}/>
          <Field name="monthly" label="Trả mỗi kỳ đến kỳ áp chót (₫)" type="number" min={1} max={500000000}/>
          <Field name="lastPayment" label="Trả kỳ cuối (₫)" type="number" min={1} max={500000000}/>
          <Field name="fees" label="Phí thu riêng (₫)" type="number" min={0} max={500000000} defaultValue={0}/>
        </div>
        <label className="field">Điều kiện của đối tác<textarea name="terms" rows={3} required minLength={3} maxLength={300}/></label>
      </>}
      {mode==='settle'&&<>
        <p>Xác nhận sau khi đối tác hoàn tất hồ sơ và cửa hàng đã đối soát đủ {money(item.price)} cho máy này. Thao tác tạo đơn giữ hàng để bàn giao.</p>
        <Field name="receivedAmount" label="Số tiền đã đối soát (₫)" type="number" min={1}/>
        <Field name="reference" label="Mã đối soát nội bộ" minLength={3} maxLength={64}/>
      </>}
      {mode==='decline'&&<Field name="reason" label="Lý do trả lời khách" minLength={3} maxLength={300}/>}
      {mode==='accept'&&<p>Tổng chi phí theo báo giá của {item.provider} là {money(item.total)}. Cửa hàng sẽ tiếp tục xác nhận hồ sơ với đối tác.</p>}
      {mode==='withdraw'&&<p>Bạn muốn rút yêu cầu này? Nếu đã làm hồ sơ với đối tác, vui lòng liên hệ cửa hàng để xác nhận.</p>}
      <Fail message={error}/>
      <button className="primary" disabled={busy}>{busy?'Đang xử lý…':'Xác nhận'}</button>
    </form>
  </Modal>
}

export function InstallmentDesk({manage=false}){
  const {notify,samples}=useStore()
  const [items,reload,error]=useQuery('installments?manage='+manage,10000)
  const [query,search]=useState(''),[editor,edit]=useState(null)
  const visible=items?.filter(item=>normalize([item.id,item.label,item.recipient,item.orderCode].join(' ')).includes(normalize(query)))
  return <>
    <Heading title={manage?'Quản lý trả góp':'Hồ sơ trả góp'} back={manage?'management':'home'}>
      <button className="icon" aria-label="Tải lại hồ sơ trả góp" onClick={reload}><RefreshCw/></button>
    </Heading>
    <div className="stack">
      <Fail message={error}/>
      {!items&&!error&&<Busy/>}
      {!!items?.length&&<div className="row orderfilter"><input type="search" value={query}
        aria-label="Tìm hồ sơ trả góp" placeholder="Mã hồ sơ, máy, người nhận hoặc mã đơn…" onChange={e=>search(e.target.value)}/></div>}
      {samples&&<SampleRecords kind="installments" manage={manage}/>}
      {(!samples||items?.length>0)&&visible?.length===0&&<Empty icon={CreditCard} title={query?'Không tìm thấy hồ sơ phù hợp':'Chưa có hồ sơ trả góp'}
        label={query?'Xóa tìm kiếm':manage?'Quản lý cửa hàng':'Xem danh mục'} action={()=>query?search(''):go(manage?'management':'home')}/>}
      {visible?.map(item=>{
        const active=['REQUESTED','QUOTED','ACCEPTED'].includes(item.status)
        return <article className="box stack order" key={item.id}>
          <div className="row between wraprow"><h3 className="row"><CreditCard size={20}/>TG-{item.id}</h3>
            <span className="badge">{statuses[item.status]}</span></div>
          <b>{item.label} · {money(item.price)}</b>
          <p>{types[item.method]} · Muốn trả trước {money(item.requestedUpfront)} · {item.requestedMonths} tháng</p>
          {manage&&<p>{item.recipient} · {item.phone} · {item.pickupName||item.address}</p>}
          {item.provider&&<div className="stack hint"><h3>{item.provider} · {item.quotedMonths} tháng</h3>
            <div>Trả trước {money(item.upfront)}</div>
            <div>{item.quotedMonths-1} kỳ × {money(item.monthly)} · Kỳ cuối {money(item.lastPayment)}</div>
            <div>Phí thu riêng {money(item.fees)} · <b>Tổng dự kiến {money(item.total)}</b></div>
            <span>{item.terms}</span>
          </div>}
          {item.reason&&<p>{item.reason}</p>}
          {item.orderCode&&<a className="outline" href={manage?'#sales':'#orders'}>Đơn {item.orderCode}</a>}
          {active&&<div className="row wraprow">
            {manage&&item.status==='REQUESTED'&&<button className="primary" onClick={()=>edit({item,mode:'quote'})}>{titles.quote}</button>}
            {manage&&item.status==='ACCEPTED'&&<button className="primary" onClick={()=>edit({item,mode:'settle'})}>{titles.settle}</button>}
            {manage&&<button className="outline" onClick={()=>edit({item,mode:'decline'})}>{titles.decline}</button>}
            {!manage&&item.status==='QUOTED'&&<button className="primary" onClick={()=>edit({item,mode:'accept'})}>{titles.accept}</button>}
            {!manage&&<button className="outline" onClick={()=>edit({item,mode:'withdraw'})}>{titles.withdraw}</button>}
          </div>}
        </article>
      })}
    </div>
    {editor&&<InstallmentDialog {...editor} close={()=>edit(null)}
      done={()=>{edit(null);reload();notify('Đã cập nhật hồ sơ trả góp')}}/>}
  </>
}
