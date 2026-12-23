import {useRef,useState} from 'react'
import {SampleRecords,sampleLocations} from './samples'
import {Clock3,MapPin,Plus,RefreshCw,ShieldCheck,Store,Search,Pencil,Power} from 'lucide-react'
import {api,Busy,Empty,Fail,Field,formData,go,Heading,Modal,normalize,storeTime,useQuery,useStore} from './ui'

function PickupEditor({location,toggle,close,done,refresh}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const action=location.active?'Đóng điểm nhận':'Mở điểm nhận'
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const {name,address,hours,active}=toggle?location:formData(event)
    setBusy(true);fail('')
    try{
      await api('pickup-locations'+(location.id?'/'+location.id:''),{
        name,address,hours,active:toggle?!active:active==='on',version:location.version??0
      })
      done(toggle?(location.active?'Đã đóng ':'Đã mở ')+name:'Đã lưu điểm nhận hàng')
    }catch(error){
      if(error.status===409)refresh()
      fail(error.message)
    }finally{setBusy(false)}
  }
  return <Modal title={toggle?action:location.id?'Sửa điểm nhận hàng':'Thêm điểm nhận hàng'} close={()=>{if(!busy)close()}}>
    <form className="stack" onSubmit={submit}>
      {toggle?<><b>{location.name}</b><p>{location.address}</p>
        <p>{location.active?'Cửa hàng sẽ ngừng nhận yêu cầu mới. Các đơn đã đặt vẫn giữ nguyên địa chỉ và giờ nhận máy.':location.appointment?'Khách giữ máy có thể hẹn nhận tại khu vực này.':'Khách có thể chọn cửa hàng này khi đặt giữ máy hoặc đăng ký trả góp.'}</p>
      </>:<>
        <Field name="name" label="Tên điểm nhận" defaultValue={location.name} minLength={2} maxLength={90}/>
        <Field name="address" label="Địa chỉ điểm nhận" defaultValue={location.address} minLength={12} maxLength={250}/>
        <Field name="hours" label="Giờ mở cửa" defaultValue={location.hours} minLength={2} maxLength={120} placeholder="08:00–21:00 hằng ngày"/>
        <label className="row"><input name="active" type="checkbox" defaultChecked={location.active}/>Cho phép đặt nhận tại đây</label>
      </>}
      <Fail message={error}/>
      <div className="row actions">
        <button type="button" className="outline" disabled={busy} onClick={close}>Hủy</button>
        <button className="primary" disabled={busy}>{busy?'Đang lưu…':toggle?action:'Lưu điểm nhận'}</button>
      </div>
    </form>
  </Modal>
}

function searchKey(text){
  return normalize(text).replace(/[^a-z0-9]/g,'')
}

export function PickupDesk({manage=false}){
  const {notify,preferStore,home,user,store,samples}=useStore()
  const [realLocations,reload,error]=useQuery('pickup-locations?appointments=true'+(manage?'&manage=true':''))
  const locations=realLocations&&samples?[...(manage?realLocations:[]),...sampleLocations]:realLocations
  const [editor,edit]=useState(null),[query,search]=useState(''),[status,filter]=useState('all')
  const open=locations?.filter(p=>p.active).length||0
  const hasAreas=locations?.some(p=>p.appointment)
  const terms=query.split(/\s+/).map(searchKey).filter(Boolean)
  const visible=locations?.filter(point=>{
    if(status==='sample'?!point.sample:status!=='all'&&(point.sample||point.active!==(status==='open')))return false
    const index=searchKey(point.name+' '+point.address)
    const aliases=index.replaceAll('hochiminh','hcm')
    return terms.every(term=>index.includes(term)||aliases.includes(term))
  })
  function reset(){filter('all');search('')}
  function done(message){
    if(!editor.location.id)reset()
    edit(null);reload();notify(message)
  }
  return <section className="pickup-desk">
    <Heading title={manage?'Điểm nhận hàng':'Cửa hàng MobiGo'} back={manage?'management':'home'}>
      {manage?<button className="primary" onClick={()=>edit({location:{active:false}})}><Plus size={18}/>Thêm điểm nhận</button>:
        <a className="primary" href="#home">Chọn điện thoại</a>}
    </Heading>
    <div className="stack">
      {manage&&store?.live&&<p className="hint">Khách giữ máy có thể chọn khu vực hẹn nhận. Xác nhận địa chỉ cụ thể với khách trước khi hẹn. Dùng “Thêm điểm nhận” để mở quầy có địa chỉ cố định.</p>}
      {samples&&<p className="hint">Các quầy ghi “Mô phỏng” chỉ để thử giữ máy. Vui lòng không đến nhận hàng tại những địa chỉ này.</p>}
      {!manage&&!samples&&<div className="pickup-guide">
        <Store size={28}/>{hasAreas?<div><h3>Chọn khu vực hẹn nhận máy</h3><p>Chọn khu vực thuận tiện khi giữ máy. Nhân viên sẽ xác nhận máy, địa điểm và giờ hẹn trong Đơn hàng.</p><small>Chỉ đến sau khi hai bên đã thống nhất địa chỉ cụ thể.</small></div>:<div><h3>Giữ máy trước, thanh toán tại quầy</h3>
          <p>Chọn “Nhận tại cửa hàng” khi thanh toán. Bạn có 24 giờ để nhận máy từ khi cửa hàng báo sẵn sàng.</p>
          <small>Chỉ đến cửa hàng sau khi nhận được thông báo máy đã sẵn sàng trong Đơn hàng.</small>
        </div>}
      </div>}
      <div className="pickup-tools">
        <label className="pickup-search"><Search size={18}/><input type="search" aria-label="Tìm điểm nhận" value={query} onChange={e=>search(e.target.value)} placeholder="Tìm cửa hàng, địa chỉ, thành phố…"/></label>
        {manage&&<select aria-label="Trạng thái điểm nhận" value={status} onChange={e=>filter(e.target.value)}>
          <option value="all">Tất cả ({locations?.length||0})</option>
          <option value="open">Đang nhận đơn ({open})</option>
          <option value="closed">Đã đóng ({(realLocations?.length||0)-open})</option>
          {samples&&<option value="sample">Mô phỏng ({sampleLocations.length})</option>}
        </select>}
        <button className="outline" aria-label="Tải lại điểm nhận" title="Tải lại điểm nhận" onClick={reload}><RefreshCw size={17}/></button>
      </div>
      <Fail message={error}/>
      {!locations&&!error&&<Busy/>}
      {!error&&locations&&visible.length===0&&<div className="box stack" role="status">
        <h3>{locations.length?'Không tìm thấy điểm nhận phù hợp':manage?'Chưa có điểm nhận hàng':'Hiện chưa có cửa hàng nhận giữ máy'}</h3>
        {!!locations.length&&<button className="link" onClick={reset}>Xóa bộ lọc</button>}
      </div>}
      <div className="pickup-grid">
        {visible?.map(location=><article key={location.id} className="box pickup-card" aria-label={location.name}>
          <div className="row between"><span className="pickup-icon"><Store size={22}/></span>
            <span className={'pickup-state'+(location.active?'':' closed')}>{location.sample?'Mô phỏng':location.active?location.appointment?'Nhận theo hẹn':'Đang nhận đơn':'Đã đóng'}</span></div>
          <h3>{location.name}</h3>
          <p><MapPin size={17}/>{location.address}</p>
          <p><Clock3 size={17}/>{location.hours}</p>
          {!manage&&user?.role!=='ADMIN'&&<button type="button" className="outline" disabled={!!error}
            onClick={()=>{preferStore(location);home();notify('Đã chọn '+location.name+(location.sample?' để đặt thử.':'. Hãy chọn máy để đặt hàng.'))}}>{location.appointment?'Chọn khu vực này':'Chọn cửa hàng này'}</button>}
          {manage&&!location.sample&&<div className="pickup-actions">
            <button className="outline" onClick={()=>edit({location})}><Pencil size={15}/>Sửa điểm nhận</button>
            <button className={location.active?'outline':'primary'} onClick={()=>edit({location,toggle:true})}>
              <Power size={15}/>{location.active?'Đóng điểm nhận':'Mở điểm nhận'}</button>
          </div>}
        </article>)}
      </div>
    </div>
    {editor&&<PickupEditor {...editor} close={()=>edit(null)} refresh={reload} done={done}/>}
  </section>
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
  const {notify,user,samples}=useStore()
  const back=manage?(user.role==='ADMIN'?'management':'home'):'orders'
  const [records,reload,error]=useQuery('warranties?manage='+manage,10000)
  const [query,setQuery]=useState(''),[editor,edit]=useState(null)
  const visible=records?.filter(record=>normalize(['BH-'+record.id,record.code,record.label,record.serial].join(' ')).includes(normalize(query)))
  return <>
    <Heading title={manage?'Quản lý bảo hành':'Hồ sơ bảo hành'} back={back}>
      <button className="icon" aria-label="Tải lại bảo hành" onClick={reload}><RefreshCw/></button>
    </Heading>
    <div className="stack">
      <Fail message={error}/>
      {!records&&!error&&<Busy/>}
      {!!records?.length&&<div className="row orderfilter"><input type="search" value={query}
        aria-label="Tìm hồ sơ bảo hành" placeholder="Mã đơn, mã hồ sơ, máy hoặc IMEI / sê-ri…" onChange={e=>setQuery(e.target.value)}/></div>}
      {samples&&<SampleRecords kind="warranty" manage={manage}/>}
      {(!samples||records?.length>0)&&visible?.length===0&&<Empty title={query?'Không tìm thấy hồ sơ phù hợp':'Chưa có hồ sơ bảo hành'}
        label={manage?(back==='home'?'Trang chủ':'Quản lý cửa hàng'):'Xem đơn hàng'} action={()=>go(back)}/>}
      {visible?.map(record=>{
        const changes=manage?(record.canProcess?staffSteps[record.status]||[]:[]):record.status==='REQUESTED'?[['CANCELLED','Rút yêu cầu']]:[]
        return <article className="box stack order" key={record.id}>
          <div className="row between wraprow"><h3 className="row"><ShieldCheck size={20}/>BH-{record.id}</h3>
            <span className="badge">{warrantyStates[record.status]}</span></div>
          <b>{record.label}</b><small>Đơn {record.code} · IMEI / sê-ri {record.serial}</small>
          <p>{record.issue}</p>
          {manage&&<p>{record.recipient} · {record.phone}</p>}
          <details><summary>Lịch sử xử lý</summary>
            {record.events.map((event,index)=><p key={index}>
              {storeTime(event.createdMs??event.created)} · <b>{warrantyStates[event.status]}</b> {event.note}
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
