import {useRef,useState} from 'react'
import {MapPin,Plus,RefreshCw,ShieldCheck} from 'lucide-react'
import {api,Busy,Empty,Fail,Field,formData,go,Heading,Modal,normalize,useQuery,useStore} from './ui'

function PickupEditor({location,close,done}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const fields=formData(event)
    setBusy(true);fail('')
    try{
      await api('pickup-locations'+(location.id?'/'+location.id:''),{
        name:fields.name,address:fields.address,hours:fields.hours,
        active:fields.active==='on',version:location.version||0
      })
      done()
    }catch(error){fail(error.message)}finally{setBusy(false)}
  }
  return <Modal title={location.id?'Sửa điểm nhận hàng':'Thêm điểm nhận hàng'} close={close}>
    <form className="stack" onSubmit={submit}>
      <Field name="name" label="Tên điểm nhận" defaultValue={location.name} minLength={2} maxLength={90}/>
      <Field name="address" label="Địa chỉ điểm nhận" defaultValue={location.address} minLength={12} maxLength={250}/>
      <Field name="hours" label="Giờ mở cửa" defaultValue={location.hours} minLength={2} maxLength={120}/>
      <label className="row"><input name="active" type="checkbox" defaultChecked={location.active}/>Cho phép đặt nhận tại đây</label>
      <Fail message={error}/>
      <button className="primary" disabled={busy}>{busy?'Đang lưu…':'Lưu điểm nhận'}</button>
    </form>
  </Modal>
}

export function PickupDesk(){
  const {notify}=useStore()
  const [locations,reload,error]=useQuery('pickup-locations?manage=true')
  const [editor,edit]=useState(null)
  return <>
    <Heading title="Điểm nhận hàng" back="management">
      <button className="primary" onClick={()=>edit({active:false})}><Plus size={18}/>Thêm điểm nhận</button>
    </Heading>
    <div className="stack">
      <Fail message={error}/>
      {!locations&&!error&&<Busy/>}
      {locations?.length===0&&<Empty title="Chưa có điểm nhận hàng"/>}
      {locations?.map(location=><article key={location.id} className="box stack">
        <div className="row between wraprow">
          <h3 className="row"><MapPin size={18}/>{location.name}</h3>
          <span className="badge">{location.active?'Đang nhận đơn':'Đã ẩn'}</span>
        </div>
        <div className="row between wraprow"><div>
          <p>{location.address}</p><p>{location.hours}</p>
        </div><button className="outline" onClick={()=>edit(location)}>Sửa điểm nhận</button></div>
      </article>)}
    </div>
    {editor&&<PickupEditor location={editor} close={()=>edit(null)}
      done={()=>{edit(null);reload();notify('Đã lưu điểm nhận hàng')}}/>}
  </>
}

const warrantyStates={
  REQUESTED:'Chờ tiếp nhận',RECEIVED:'Đã nhận máy',SERVICING:'Đang kiểm tra',
  READY:'Sẵn sàng trả máy',CLOSED:'Đã trả máy',DECLINED:'Từ chối tiếp nhận',CANCELLED:'Đã rút yêu cầu'
}
const staffSteps={
  REQUESTED:[['RECEIVED','Xác nhận đã nhận máy'],['DECLINED','Từ chối tiếp nhận']],
  RECEIVED:[['SERVICING','Bắt đầu kiểm tra'],['READY','Ghi nhận kết quả']],
  SERVICING:[['READY','Ghi nhận kết quả']],
  READY:[['CLOSED','Xác nhận đã trả máy']]
}

export function WarrantyRequest({code,item,close,done}){
  const [token]=useState(()=>crypto.randomUUID())
  const [busy,setBusy]=useState(false),[error,fail]=useState('')
  const lock=useRef(false)
  async function submit(event){
    event.preventDefault()
    if(lock.current)return
    const {serial,issue}=formData(event)
    lock.current=true;setBusy(true);fail('')
    try{
      await api('warranties',{token,order:code,offer:item.offer,serial,issue})
      done()
    }catch(error){fail(error.message)}finally{lock.current=false;setBusy(false)}
  }
  return <Modal title="Yêu cầu bảo hành" close={close}>
    <form className="stack" onSubmit={submit}>
      <b>{item.label}</b><small>Đơn hàng {code}</small>
      <Field label="IMEI hoặc số sê-ri" name="serial" autoComplete="off" minLength={5} maxLength={32}/>
      <label className="field">Mô tả tình trạng
        <textarea name="issue" required minLength={10} maxLength={500} rows={4}/>
      </label>
      <p>Hãy nhập mã trên thiết bị hoặc hộp máy. Cửa hàng sẽ kiểm tra thiết bị và điều kiện bảo hành khi tiếp nhận.</p>
      <Fail message={error}/>
      <button className="primary" disabled={busy}>{busy?'Đang gửi…':'Gửi yêu cầu bảo hành'}</button>
    </form>
  </Modal>
}

function WarrantyUpdate({record,change,close,done}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const [status,title]=change
  const required=status==='DECLINED'||status==='READY'
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const {note}=formData(event)
    setBusy(true);fail('')
    try{await api('warranties/'+record.id,{status,note});done()}
    catch(error){fail(error.message)}finally{setBusy(false)}
  }
  return <Modal title={title} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>Hồ sơ BH-{record.id} · {record.label}</b>
      <Field name="note" label={status==='DECLINED'?'Lý do':status==='READY'?'Kết quả kiểm tra':'Ghi chú cho khách (tùy chọn)'}
        required={required} minLength={required?3:0} maxLength={300}/>
      <Fail message={error}/><button className="primary" disabled={busy}>Xác nhận</button>
    </form>
  </Modal>
}

export function WarrantyDesk({manage=false}){
  const {notify}=useStore()
  const [records,reload,error]=useQuery('warranties?manage='+manage)
  const [query,setQuery]=useState(''),[editor,edit]=useState(null)
  const visible=records?.filter(record=>normalize(['BH-'+record.id,record.code,record.label,record.serial].join(' ')).includes(normalize(query)))
  return <>
    <Heading title={manage?'Quản lý bảo hành':'Hồ sơ bảo hành'} back={manage?'management':'orders'}>
      <button className="icon" aria-label="Tải lại bảo hành" onClick={reload}><RefreshCw/></button>
    </Heading>
    <div className="stack">
      <Fail message={error}/>
      {!records&&!error&&<Busy/>}
      {!!records?.length&&<div className="row orderfilter"><input type="search" value={query}
        aria-label="Tìm hồ sơ bảo hành" placeholder="Mã đơn, mã hồ sơ, máy hoặc IMEI / sê-ri…" onChange={e=>setQuery(e.target.value)}/></div>}
      {visible?.length===0&&<Empty title={query?'Không tìm thấy hồ sơ phù hợp':'Chưa có hồ sơ bảo hành'}
        label={manage?'Quản lý cửa hàng':'Xem đơn hàng'} action={()=>go(manage?'management':'orders')}/>}
      {visible?.map(record=>{
        const changes=manage?staffSteps[record.status]||[]:record.status==='REQUESTED'?[['CANCELLED','Rút yêu cầu']]:[]
        return <article className="box stack order" key={record.id}>
          <div className="row between wraprow"><h3 className="row"><ShieldCheck size={20}/>BH-{record.id}</h3>
            <span className="badge">{warrantyStates[record.status]}</span></div>
          <b>{record.label}</b><small>Đơn {record.code} · IMEI / sê-ri {record.serial}</small>
          <p>{record.issue}</p>
          {manage&&<p>{record.recipient} · {record.phone}</p>}
          <details><summary>Lịch sử xử lý</summary>
            {record.events.map((event,index)=><p key={index}>
              {new Date(event.created).toLocaleString('vi-VN')} · <b>{warrantyStates[event.status]}</b> {event.note}
            </p>)}
          </details>
          {!!changes.length&&<div className="row wraprow">
            {changes.map(change=><button className="outline" key={change[0]} onClick={()=>edit({record,change})}>{change[1]}</button>)}
          </div>}
        </article>
      })}
    </div>
    {editor&&<WarrantyUpdate {...editor} close={()=>edit(null)}
      done={()=>{edit(null);reload();notify('Đã cập nhật hồ sơ bảo hành')}}/>}
  </>
}
