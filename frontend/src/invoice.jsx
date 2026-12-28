import {useState} from 'react'
import {SampleRecords} from './samples'
import {FileText,RefreshCw} from 'lucide-react'
import {api,Busy,Empty,Fail,Field,formData,go,Heading,Modal,money,normalize,useQuery,useStore} from './ui'

function InvoiceFields({initial,disabled}){
  const [kind,choose]=useState(initial.kind||'PERSONAL')
  return <fieldset className="stack payment-fieldset" disabled={disabled}>
    <label className="field">Loại hóa đơn
      <select name="invoiceKind" value={kind} onChange={e=>choose(e.target.value)}>
        <option value="PERSONAL">Cá nhân</option>
        <option value="BUSINESS">Doanh nghiệp</option>
      </select>
    </label>
    <Field key={kind} name="invoiceName" label={kind==='BUSINESS'?'Tên doanh nghiệp':'Họ tên trên hóa đơn'}
      defaultValue={kind===(initial.kind||'PERSONAL')?initial.customerName:''} minLength={2} maxLength={160}/>
    <Field name="invoiceEmail" label="Email nhận hóa đơn" type="email" defaultValue={initial.email} maxLength={120}/>
    {kind==='BUSINESS'&&<>
      <Field name="invoiceTaxCode" label="Mã số thuế doanh nghiệp" defaultValue={initial.taxCode} minLength={10} maxLength={14}/>
      <Field name="invoiceAddress" label="Địa chỉ xuất hóa đơn" defaultValue={initial.billingAddress} minLength={8} maxLength={250}/>
    </>}
  </fieldset>
}

export function readInvoice(values){
  if(!values.invoiceKind)return null
  return {kind:values.invoiceKind,customerName:values.invoiceName,email:values.invoiceEmail,
    taxCode:values.invoiceTaxCode,billingAddress:values.invoiceAddress}
}

export function CheckoutInvoice({user,disabled}){
  const [requested,toggle]=useState(false)
  return <section className="stack box">
    <h2 className="row"><FileText/>Hóa đơn điện tử</h2>
    <label className="row"><input type="checkbox" checked={requested} disabled={disabled}
      onChange={e=>toggle(e.target.checked)}/>Gửi yêu cầu hóa đơn điện tử</label>
    {requested&&<InvoiceFields initial={{customerName:user.name,email:user.email}} disabled={disabled}/>}
  </section>
}

function InvoiceRecord({item,manage,action}){
  const issued=!!item.source
  const canAttach=!!item.received
  return <article className="box stack order invoice-record">
    <div className="row between wraprow">
      <h3 className="row"><FileText size={20}/>{item.code}</h3>
      <span className="badge">{issued?'Đã có hóa đơn':'Chờ hóa đơn'}</span>
    </div>
    <b>{item.kind==='BUSINESS'?'Doanh nghiệp':'Cá nhân'} · {item.customerName}</b>
    <p>{item.email}{item.taxCode?' · MST '+item.taxCode:''}</p>
    {item.billingAddress&&<p>{item.billingAddress}</p>}
    <p>Giá trị đơn · {money(item.total)}</p>
    {issued?<><p>Số hóa đơn <b>{item.invoiceNumber}</b> · {item.issuedOn}</p>
      <div className="row wraprow">
        {item.source==='PAYOS'?<a className="outline" href={'/api/invoices/'+item.code+'/pdf'}>Tải PDF hóa đơn</a>:
          <a className="outline" href={item.lookupUrl} target="_blank" rel="noopener noreferrer">Mở hóa đơn của nhà cung cấp</a>}
      </div></>:manage?<div className="row wraprow">
      {canAttach&&<button className="outline" onClick={()=>action(item,'attach')}>Gắn hóa đơn đã phát hành</button>}
      {!!item.payosPaid&&<button className="outline" onClick={()=>action(item,'payos')}>Đồng bộ hóa đơn payOS</button>}
      {!canAttach&&!item.payosPaid&&<small>Chờ đơn được bàn giao hoặc có hóa đơn từ payOS.</small>}
    </div>:null}
  </article>
}

function InvoiceUpdate({item,mode,close,done}){
  const [busy,setBusy]=useState(false),[error,fail]=useState('')
  async function submit(event){
    event.preventDefault()
    if(busy)return
    setBusy(true);fail('')
    try{await api('invoices/'+item.code+'/'+mode,{...formData(event),version:item.version});done()}
    catch(error){fail(error.message)}finally{setBusy(false)}
  }
  const attach=mode==='attach'
  return <Modal title={attach?'Gắn hóa đơn đã phát hành':'Đồng bộ hóa đơn payOS'} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>{item.code} · {item.customerName}</b>
      {attach?<><p>Dùng số, ngày và đường dẫn của hóa đơn đã phát hành tại nhà cung cấp.</p>
        <Field name="invoiceNumber" label="Số hóa đơn" maxLength={35}/>
        <Field name="issuedOn" label="Ngày phát hành" type="date"/>
        <Field name="lookupUrl" label="Đường dẫn tra cứu hóa đơn" type="url" maxLength={700}/>
      </>:<p>Kiểm tra hóa đơn đã phát hành cho link thanh toán riêng của đơn này.</p>}
      <Fail message={error}/>
      <button className="primary" disabled={busy}>{busy?'Đang xử lý…':'Xác nhận'}</button>
    </form>
  </Modal>
}

export function InvoiceDesk({manage=false}){
  const {notify,samples}=useStore()
  const [items,reload,error]=useQuery('invoices?manage='+manage,10000)
  const [editor,edit]=useState(null),[query,search]=useState('')
  const visible=items?.filter(item=>normalize([item.code,item.customerName,item.invoiceNumber].join(' ')).includes(normalize(query)))
  return <>
    <Heading title={manage?'Quản lý hóa đơn':'Hóa đơn điện tử'} back={manage?'management':'orders'}>
      <button className="icon" onClick={reload} aria-label="Tải lại hóa đơn"><RefreshCw/></button>
    </Heading>
    <div className="stack">
      <Fail message={error}/>
      {!items&&!error&&<Busy/>}
      {!!items?.length&&<div className="row orderfilter"><input type="search" aria-label="Tìm hóa đơn"
        placeholder="Mã đơn, tên người mua hoặc số hóa đơn…" value={query} onChange={event=>search(event.target.value)}/></div>}
      {samples&&<SampleRecords kind="invoices" manage={manage}/>}
      {(!samples||items?.length>0)&&visible?.length===0&&<Empty icon={FileText} title={query?'Không tìm thấy hóa đơn phù hợp':'Chưa có yêu cầu hóa đơn'}
        label={query?'Xóa tìm kiếm':manage?'Quản lý cửa hàng':'Xem đơn hàng'} action={()=>query?search(''):go(manage?'management':'orders')}/>}
      {visible?.map(item=><InvoiceRecord key={item.code} item={item} manage={manage} action={(item,mode)=>edit({item,mode})}/>)}
    </div>
    {editor&&<InvoiceUpdate {...editor} close={()=>edit(null)}
      done={()=>{edit(null);reload();notify('Đã cập nhật hóa đơn')}}/>}
  </>
}

export function InvoiceOrder({code}){
  const {user,notify}=useStore()
  const [item,reload,error]=useQuery('invoices/'+code,10000)
  const [busy,setBusy]=useState(false),[failure,fail]=useState('')
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const details=readInvoice(formData(event))
    setBusy(true);fail('')
    try{
      await api('invoices/'+code,details)
      reload();notify('Đã gửi thông tin hóa đơn')
    }catch(error){fail(error.message)}finally{setBusy(false)}
  }
  return <>
    <Heading title="Hóa đơn điện tử" back="orders"/>
    <div className="stack">
      <Fail message={error}/>
      {!item&&!error&&<Busy/>}
      {item?.code&&<InvoiceRecord item={item}/>}
      {item&&!item.source&&<form className="box stack order" onSubmit={submit}>
        <h2>{item.code?'Cập nhật thông tin xuất hóa đơn':'Yêu cầu hóa đơn'} · {code}</h2>
        <InvoiceFields key={item.version??'new'} initial={{customerName:user.name,email:user.email,...item}} disabled={busy}/>
        <Fail message={failure}/>
        <button className="primary" disabled={busy}>{busy?'Đang lưu…':'Lưu yêu cầu hóa đơn'}</button>
      </form>}
    </div>
  </>
}
