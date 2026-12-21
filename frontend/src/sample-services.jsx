import {useState} from 'react'
import {RefreshCw} from 'lucide-react'
import {api,Busy,Fail,Field,formData,Modal,money,normalize,size,useQuery,useStore} from './ui'

const prefix={invoices:'HĐ',installments:'TG',warranty:'BH',trade:'TC'}
const states={REQUESTED:'Chờ xử lý',QUOTED:'Đã báo giá',ACCEPTED:'Đã đồng ý báo giá',ORDERED:'Đã tạo đơn',
  DECLINED:'Đã từ chối',WITHDRAWN:'Đã rút yêu cầu',ISSUED:'Đã lập hóa đơn mẫu',RECEIVED:'Đã nhận máy',
  SERVICING:'Đang kiểm tra',READY:'Sẵn sàng trả máy',INSPECTION_REQUESTED:'Chờ kiểm tra máy',
  FINAL_QUOTED:'Chờ đồng ý giá chốt',FINAL_ACCEPTED:'Đã đồng ý giá chốt',CLOSED:'Đã kết thúc'}
const buttons={QUOTED:'Gửi báo giá',ACCEPTED:'Đồng ý báo giá',ORDERED:'Tạo đơn trả góp mẫu',DECLINED:'Từ chối',
  WITHDRAWN:'Rút yêu cầu',ISSUED:'Lập hóa đơn mẫu',RECEIVED:'Xác nhận đã nhận máy',SERVICING:'Bắt đầu kiểm tra',
  READY:'Ghi nhận kết quả',INSPECTION_REQUESTED:'Yêu cầu kiểm tra máy',FINAL_QUOTED:'Gửi giá chốt',
  FINAL_ACCEPTED:'Đồng ý giá chốt',CLOSED:'Hoàn tất thu cũ'}
const start={invoices:'Yêu cầu hóa đơn mẫu',warranty:'Gửi yêu cầu bảo hành mẫu',trade:'Gửi máy cũ để báo giá',installments:'Yêu cầu trả góp mẫu'}
const code=(kind,id)=>'MẪU-'+prefix[kind]+'-'+id
const when=ms=>new Date(ms).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
const action=(kind,next)=>kind==='warranty'&&next==='CLOSED'?'Xác nhận đã trả máy':buttons[next]
const state=(kind,status)=>kind==='warranty'&&status==='CLOSED'?'Đã trả máy':states[status]

function RequestFields({kind,preferred}){
  const {models}=useStore()
  const variants=models.flatMap(m=>m.offers).filter(o=>o.sample&&o.stock>0)
  const [id,choose]=useState(variants.find(o=>o.id===+preferred)?.id||variants[0]?.id)
  const selected=variants.find(o=>o.id===id)
  if(!selected)return <p>Chưa có máy mẫu còn hàng.</p>
  return <>
    {kind==='trade'&&<>
      <Field label="Tên và dung lượng máy cũ" name="device" minLength={3} maxLength={120} placeholder="Ví dụ iPhone 13 128 GB"/>
      <label className="field">Tình trạng máy<select name="condition">
        <option>Hoạt động tốt</option><option>Trầy xước nhẹ</option><option>Cần sửa chữa</option>
      </select></label>
    </>}
    <label className="field">{kind==='trade'?'Máy muốn đổi lên':'Phiên bản trả góp'}
      <select name="offer" value={id} required onChange={e=>choose(+e.target.value)}>
        {variants.map(o=><option value={o.id} key={o.id}>{o.name} · {size(o.storage)} · {o.color}</option>)}
      </select>
    </label>
    <input type="hidden" name="price" value={selected.price}/>
    <b>Giá mẫu {money(selected.price)}</b>
    {kind==='installments'&&<div className="formgrid">
      <label className="field">Kỳ hạn<select name="months" defaultValue="6">
        {[3,6,9,12,18,24].map(m=><option key={m} value={m}>{m} tháng</option>)}
      </select></label>
      <Field key={id} label="Trả trước (đ)" type="number" min="0" max={selected.price-1} name="upfront" defaultValue={Math.round(selected.price*0.3)}/>
    </div>}
    <button className="primary">{start[kind]}</button>
  </>
}

function PurchaseFields({kind,preferred}){
  const [orders,reload,error]=useQuery('sample-orders?sales=false',10000)
  if(error)return <><Fail message={error}/><button type="button" className="outline" onClick={reload}>Tải lại</button></>
  if(!orders)return <Busy/>
  const received=orders.filter(o=>['DELIVERED','REJECTED'].includes(o.status))
  const choices=received.flatMap(o=>kind==='invoices'?[{value:o.code,label:o.code+' · '+money(o.total)}]:
    o.items.map(item=>({value:o.code+'/'+item.offer,label:item.label+' · '+o.code})))
  if(!choices.length)return <p>Chỉ áp dụng cho máy đã nhận. <a className="link" href="#orders">Xem đơn hàng</a></p>
  return <>
    <label className="field">{kind==='invoices'?'Đơn đã nhận':'Máy đã nhận'}
      <select name="purchase" required defaultValue={choices.find(o=>o.value.split('/')[0]===preferred)?.value}>
        {choices.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
    {kind==='warranty'&&<Field name="detail" minLength={5} maxLength={300} label="Mô tả lỗi" placeholder="Ví dụ loa ngoài bị rè"/>}
    <button className="primary">{start[kind]}</button>
  </>
}

function Quote({row,kind}){
  if(kind==='trade'&&row.amount){
    const difference=row.price-row.amount
    return <div className="hint">Giá thu {money(row.amount)} · {difference>=0?'Bù thêm ':'Chênh lệch dư '}{money(Math.abs(difference))}</div>
  }
  if(kind!=='installments')return null
  const monthly=Math.floor((row.amount-row.upfront)/row.months)
  return <div className="hint">Trả trước {money(row.upfront)} · {row.months} tháng
    {row.amount&&<><p>{row.months-1} kỳ × {money(monthly)} · Kỳ cuối {money(row.amount-row.upfront-monthly*(row.months-1))}</p>
      <p>Tổng {money(row.amount)} · Phí {money(row.amount-row.price)}</p></>}
  </div>
}

function ServiceDialog({kind,row,next,busy,close,submit,error}){
  const quoting=['QUOTED','FINAL_QUOTED'].includes(next)
  const required=['READY','DECLINED'].includes(next)
  return <Modal title={action(kind,next)} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>{code(kind,row.id)} · {row.label}</b>
      <Quote row={row} kind={kind}/>
      {quoting&&<Field label={kind==='installments'?'Tổng gồm trả trước và phí (đ)':'Giá thu (đ)'}
        type="number" name="amount" min={kind==='installments'?row.price:1} max={500000000}
        defaultValue={kind==='installments'?row.price:row.amount||''}/>}
      {(quoting||required)&&<Field label={next==='READY'?'Kết quả kiểm tra':next==='DECLINED'?'Lý do':'Ghi chú'}
        name="note" minLength={required?3:0} required={required} maxLength={300}/>}
      <p>{next==='ORDERED'?'Tạo một đơn giao tiêu chuẩn và trừ một máy trong kho mẫu.':'Thao tác chỉ áp dụng cho hồ sơ mẫu.'}</p>
      <Fail message={error}/>
      <button className="primary" disabled={busy}>Xác nhận</button>
    </form>
  </Modal>
}

export function SampleServiceDesk({kind,title,manage,preferred}){
  const {notify,refresh}=useStore()
  const [rows,reload,loadError]=useQuery('sample-services?kind='+kind+'&manage='+manage,10000)
  const [query,search]=useState(''),[editor,edit]=useState(null)
  const [busy,work]=useState(false),[error,fail]=useState('')
  const [token,renew]=useState(()=>crypto.randomUUID())
  const visible=rows?.filter(row=>normalize([code(kind,row.id),row.orderCode,row.customer,row.label,row.detail].join(' ')).includes(normalize(query)))
  async function submit(e){
    e.preventDefault()
    if(busy)return
    const form=e.currentTarget,f=formData(e)
    work(true);fail('')
    try{
      if(editor){
        const {row,next}=editor
        await api('sample-services/'+row.id,{status:next,note:f.note||'',amount:f.amount?Number(f.amount):null})
        if(next==='ORDERED')void refresh()
        edit(null)
        notify('Đã cập nhật '+code(kind,row.id))
      }else{
        const [orderCode,offer]=f.purchase?.split('/')||[]
        const detail=kind==='trade'?f.device.trim()+' · '+f.condition:f.detail
        const result=await api('sample-services',{token,kind,detail,orderCode,offer:Number(offer||f.offer)||null,
          months:Number(f.months||0),upfront:Number(f.upfront||0),price:Number(f.price)||null})
        renew(crypto.randomUUID());search('');form.reset()
        notify('Đã nhận '+code(kind,result.id))
      }
    }catch(err){fail(err.message);if(err.status===409)edit(null)}
    finally{work(false);reload()}
  }
  return <section className="box stack sample-records shared-orders sample-services">
    <div className="row between"><h3>{title} mô phỏng</h3>
      <button className="icon" aria-label="Tải lại hồ sơ mẫu" onClick={reload}><RefreshCw size={18}/></button></div>
    <small>Chỉ dùng dữ liệu giả lập. Không nhập thông tin cá nhân. Không tạo khoản vay, chứng từ hợp lệ hay giao dịch thật.</small>
    {!manage&&<form onSubmit={submit}><fieldset className="stack" disabled={busy}>
      {['invoices','warranty'].includes(kind)?<PurchaseFields kind={kind} preferred={preferred}/>:<RequestFields kind={kind} preferred={preferred}/>}
    </fieldset></form>}
    <Fail message={loadError||(!editor&&error)}/>
    {!rows&&!loadError&&<Busy/>}
    {!!rows?.length&&<input type="search" aria-label="Tìm hồ sơ mẫu" placeholder="Tìm theo mã, máy hoặc khách hàng" value={query} onChange={e=>search(e.target.value)}/>}
    {visible?.length===0&&<p>{query?'Không tìm thấy hồ sơ mẫu phù hợp.':'Chưa có yêu cầu mẫu.'}</p>}
    {visible?.map(row=><article className="stack" key={row.id}>
      <div className="row between wraprow"><b>{code(kind,row.id)}</b><span className="badge">{state(kind,row.status)}</span></div>
      <small>{manage&&row.customer+' · '}{when(row.updatedMs)}</small>
      <b>{row.label} · {money(row.price)}</b>
      {row.detail&&<p>{row.detail}</p>}
      {row.orderCode&&kind!=='invoices'&&(manage&&kind==='warranty'?<small>Đơn {row.orderCode}</small>:
        <a className="link" href={manage?'#sales':'#orders'}>{row.orderCode}</a>)}
      <Quote row={row} kind={kind}/>
      {kind==='invoices'&&<div className="hint sample-bill">
        {row.status==='ISSUED'&&<b>Hóa đơn mẫu HD-MAU-{row.id}</b>}
        <p>{row.customer} · {when(row.updatedMs)}</p>
        {row.items.map((item,i)=><div className="row between wraprow" key={i}>
          <span>{item.label}</span><span>{item.qty} × {money(item.price)}</span>
        </div>)}
        <p>Giảm {money(row.items[0].discount)} · Vận chuyển {money(row.items[0].shipping)}</p>
        <b>Tổng cộng {money(row.price)}</b>
        <small>Chỉ để minh họa, không có giá trị thanh toán hay kê khai.</small>
      </div>}
      {row.events.at(-1)?.note&&<p>{row.events.at(-1).note}</p>}
      <details><summary>Lịch sử xử lý</summary>
        {row.events.map((ev,i)=><p key={i}>{when(ev.createdMs)} · {ev.actor} · <b>{state(kind,ev.status)}</b>
          {ev.amount?' · '+money(ev.amount):''} {ev.note}</p>)}
      </details>
      {!!row.actions.length&&<div className="choices">{row.actions.map(next=>
        <button className={['WITHDRAWN','DECLINED'].includes(next)?'outline':'primary'} key={next}
          onClick={()=>{fail('');edit({row,next})}}>{action(kind,next)}</button>)}</div>}
    </article>)}
    {editor&&<ServiceDialog {...editor} kind={kind} error={error} busy={busy} close={()=>{if(!busy){edit(null);fail('')}}} submit={submit}/>}
  </section>
}
