import {useState} from 'react'
import {Store,ClipboardCheck,Bell,PhoneCall,Mail} from 'lucide-react'
import {api,Busy,Fail,Field,formData,Modal,size,useQuery,useStore} from './ui'

export function Seller({business:b}){
  if(!b?.name)return null
  return <div className="seller-details">
    <b>{b.name}{b.taxCode&&' · MST '+b.taxCode}</b>
    {b.address?<span>{b.address}</span>:<span>Đặt hàng trực tuyến · Giao tận nhà hoặc hẹn nhận máy</span>}
    <div className="row wraprow">
      {b.phone&&<a href={'tel:'+b.phone}><PhoneCall size={15}/>{b.phone}</a>}
      {b.email?<a href={'mailto:'+b.email}><Mail size={15}/>{b.email}</a>:<a href="#stores">Xem khu vực nhận máy</a>}
    </div>
  </div>
}

function EditBusiness({value,close,done}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  async function save(event){
    event.preventDefault()
    const fields=formData(event)
    setBusy(true)
    try{
      await api('store',{...fields,takingOrders:!!fields.takingOrders,version:value.version})
      done()
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title="Thông tin kinh doanh" wide close={()=>{if(!busy)close()}}>
    <form className="stack" onSubmit={save}>
      <p>Khách sẽ thấy thông tin liên hệ và chính sách này trên website. Chỉ nhập thông tin được phép công khai.</p>
      <div className="formgrid">
        <Field name="name" label="Tên đơn vị bán hàng" defaultValue={value.name} minLength={2} maxLength={150}/>
        <Field name="taxCode" label="Mã số thuế doanh nghiệp (nếu có)" defaultValue={value.taxCode} required={false} maxLength={14}/>
      </div>
      <Field name="address" label="Địa chỉ kinh doanh" defaultValue={value.address} minLength={12} maxLength={250}/>
      <div className="formgrid">
        <Field name="phone" type="tel" label="Điện thoại hỗ trợ" defaultValue={value.phone} maxLength={18}/>
        <Field name="email" type="email" label="Email hỗ trợ" defaultValue={value.email} maxLength={120}/>
      </div>
      <label className="field">Điều kiện và thời hạn bảo hành máy mới, máy cũ
        <textarea name="warranty" defaultValue={value.warranty} minLength={12} maxLength={1200} required rows={3}/>
      </label>
      <small>Giao tiêu chuẩn miễn phí 3–5 ngày, giao nhanh 50.000₫ trong 1–2 ngày. Giữ máy 24 giờ sau khi báo sẵn sàng. Nhận yêu cầu trả hàng trong 7 ngày. MOBI200 giảm 200.000₫ từ 10 triệu.</small>
      <label className="row"><input type="checkbox" name="takingOrders" defaultChecked={value.takingOrders}/>Nhận đơn mới và cho phép đặt cọc qua payOS</label>
      <small>Chỉ mở bán phiên bản có giá và số lượng đã xác nhận. Bỏ chọn để tạm ngừng nhận đơn mới. Đơn đã tạo vẫn được xử lý.</small>
      <Fail message={error}/><button className="primary" disabled={busy}>Lưu và công bố thông tin</button>
    </form>
  </Modal>
}

export function BusinessDesk({select,reloadInventory}){
  const {notify,refresh,models}=useStore()
  const [data,reload,error]=useQuery('store?manage=true')
  const [requests,,requestError]=useQuery('store/requests?manage=true',15000)
  const [edit,setEdit]=useState(false)
  const [switching,wait]=useState(false)
  const [confirmSwitch,setConfirmSwitch]=useState(false)
  async function toggleSales(){
    wait(true)
    try{
      await api('store/sales',{version:data.business.version,enabled:!data.open})
      await refresh()
      notify(data.open?'Đã tạm ngừng nhận đơn':'Đã mở lại cửa hàng')
    }catch(e){notify(e.message)}finally{setConfirmSwitch(false);wait(false);reload()}
  }
  async function toggleSamples(){
    wait(true)
    try{
      await api('store/samples',{enabled:!data.samples})
      reloadInventory();reload();await refresh()
      notify(data.samples?'Đã ẩn dữ liệu mẫu':'Đã bật dữ liệu mẫu')
    }catch(e){notify(e.message)}finally{wait(false)}
  }
  if(error)return <Fail message={error}/>
  if(!data)return <Busy/>
  if(!data.live)return null
  return <section className="box stack launch">
    <div className="row wraprow between">
      <div><h2 className="row"><Store size={22}/>{data.open?'Đang nhận đơn':data.preorders&&!data.stockSales?'Đang nhận đơn online':'Chưa nhận đơn mới'}</h2>
        <p>{data.preorders&&!data.stockSales&&models.flatMap(m=>m.offers).filter(o=>o.online&&o.stock>0).length+' phiên bản nhận đơn online · '}{data.ready} phiên bản còn tồn bán{requests&&' · '+requests.length+' phiên bản có khách quan tâm'}</p>
      </div>
      <div className="row wraprow">
        {data.stockSales&&<button className="outline" onClick={()=>setConfirmSwitch(true)}>{data.open?'Tạm ngừng nhận đơn':'Mở lại cửa hàng'}</button>}
        <button className="primary" onClick={()=>setEdit(true)}>Thông tin và mở bán</button>
      </div>
    </div>
    {confirmSwitch&&<Modal title={data.open?'Tạm ngừng nhận đơn':'Mở lại cửa hàng'} close={()=>{if(!switching)setConfirmSwitch(false)}}>
      <div className="stack">
        <p>{data.open?'Khách sẽ không thể đặt thêm đơn. Hãy tiếp tục xử lý các đơn đã nhận.':'Khách sẽ có thể giữ máy và đặt giao tận nhà theo số tồn hiện tại.'}</p>
        <button className="primary" disabled={switching} onClick={toggleSales}>Xác nhận</button>
      </div>
    </Modal>}
    {!data.open&&!data.preorders&&!data.stockSales&&<div className="row between wraprow sample-control">
      <div><b>{data.samples?'Đang mô phỏng '+models.flatMap(m=>m.offers).filter(o=>o.sample).length+' phiên bản':'Dữ liệu mẫu đang ẩn'}</b>
        <small>Chỉ áp dụng cho máy chưa kiểm kho. Tự tắt khi mở bán thật.</small></div>
      <button className="outline" disabled={switching} onClick={toggleSamples}>{data.samples?'Tắt dữ liệu mẫu':'Bật dữ liệu mẫu'}</button>
    </div>}
    {data.stockSales&&<p>Tồn đầu kỳ đã được nhập vào kho bán hàng. Đơn giữ máy và giao tận nhà trừ chung số tồn. Kiểm tra đủ hàng trước khi mở cọc từng đơn, hoặc xác nhận số lượng thực tế qua Excel để mở cọc ngay cho các đơn mới.</p>}
    {data.preorders&&!data.stockSales&&<p>Kho online là hạn mức nhận đơn chờ xác nhận trong 48 giờ. Đơn này không thu tiền. Nhập số máy đã kiểm để chuyển từng phiên bản sang bán trực tiếp.</p>}
    <p>Tải file Excel bên dưới để nhập giá và số máy có thể bán. Cập nhật địa chỉ và giờ nhận máy trong <a className="link" href="#pickup-desk">Điểm nhận hàng</a>.</p>
    <Fail message={requestError}/>
    {!!requests?.length&&<details><summary>Nhu cầu theo phiên bản</summary>
      {requests.map(r=><button className="link" key={r.offer} onClick={()=>select(r.offer)}>{r.name} · {size(r.storage)} · {r.color} · {r.interested} người</button>)}
    </details>}
    {edit&&<EditBusiness value={data.business} close={()=>setEdit(false)} done={()=>{
      setEdit(false);reloadInventory();reload();refresh();notify('Đã cập nhật thông tin kinh doanh')
    }}/>}
  </section>
}

export function Interest({offer}){
  const {user,setAuth,notify,watching,reloadWatching}=useStore()
  const [busy,setBusy]=useState(false)
  const active=watching.some(r=>r.offer===offer.id)
  async function toggle(){
    if(!user){setAuth(true);return}
    setBusy(true)
    try{
      await api('store/requests/'+offer.id,{interested:!active})
      await reloadWatching()
      notify(active?'Đã bỏ theo dõi phiên bản':'Đã lưu vào mục Theo dõi hàng trong Yêu thích')
    }catch(e){notify(e.message)}finally{setBusy(false)}
  }
  return <section className="interest stack">
    <b>{offer.online?offer.stock?'Đặt online':'Tạm hết lượt đặt':offer.stock&&!offer.sample?'Đang theo dõi · Còn hàng':offer.unverified?'Chưa mở bán phiên bản này':offer.paused?'Tạm ngừng nhận đơn':'Tạm hết hàng'}</b>
    {user?.role!=='ADMIN'&&<>
      {(!offer.stock||offer.sample)&&<span>Theo dõi màu {offer.color} · {size(offer.storage)} trong mục Yêu thích. Bạn chưa cần đặt cọc.</span>}
      <button className={active?'outline':'primary'} disabled={busy} onClick={toggle}>
        {active?<ClipboardCheck size={18}/>:<Bell size={18}/>}{active?'Bỏ theo dõi':user?'Theo dõi phiên bản':'Đăng nhập để theo dõi'}
      </button>
    </>}
  </section>
}
