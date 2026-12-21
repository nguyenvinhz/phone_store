import {useRef,useState} from 'react'
import {FileSpreadsheet,Download,Upload,History,UsersRound} from 'lucide-react'
import {api,Fail,Field,Modal,money,size,useQuery,useStore} from './ui'

const path='inventory/imports'
const excel=()=>import('/inventory-xlsx.js')

export function StockSheet({count,done,samples}){
  const picker=useRef(null)
  const {notify}=useStore()
  const [busy,work]=useState(''),[error,fail]=useState(''),[preview,view]=useState(null)
  const [history,reload,historyError]=useQuery(path)
  const [confirmed,confirm]=useState(false)

  async function run(action){
    fail('')
    try{await action()}catch(e){fail(e.message)}finally{work('')}
  }
  function download(){
    work('Đang tạo file…')
    run(async()=>{
      const [xlsx,inventory]=await Promise.all([excel(),api('inventory')])
      await xlsx.download(inventory.offers)
    })
  }
  function upload(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    work('Đang kiểm tra…')
    confirm(false)
    run(async()=>{
      const rows=await (await excel()).read(file)
      const report=await api(path+'/preview',{rows,confirmed:false})
      view({report,rows,name:file.name})
    })
  }
  function save(){
    work('Đang lưu…')
    run(async()=>{
      const report=await api(path,{rows:preview.rows,confirmed})
      if(!report.importId){
        confirm(false)
        view({...preview,report})
        return
      }
      view(null)
      reload()
      done()
      notify('Đã cập nhật '+report.changes.length+' phiên bản · Lượt nhập #'+report.importId)
    })
  }
  function close(){if(!busy){view(null);fail('')}}
  const report=preview?.report
  return <section className="stock-sheet">
    <div className="row between wraprow">
      <div className="row"><span className="sheet-icon"><FileSpreadsheet/></span>
        <div><h3>Nhập giá và tồn kho bằng Excel</h3><small>Mẫu gồm {count} phiên bản · .xlsx, tối đa 2 MB</small></div></div>
      <div className="row wraprow sheet-actions">
        <button className="outline" disabled={!!busy} onClick={download}><Download size={17}/>Tải mẫu Excel</button>
        <button className="primary" disabled={!!busy} onClick={()=>picker.current.click()}><Upload size={17}/>Nhập Excel</button>
        <input type="file" hidden ref={picker} accept=".xlsx" aria-label="Chọn file Excel" onChange={upload}/>
      </div>
    </div>
    <p>Điền <b>F · Giá bán mới</b> và <b>G · Tồn kho mới</b> bằng số nguyên. Nhập số máy còn có thể bán, trừ máy đã giữ. Điền 0 nếu hết hàng.</p>
    <small>Lần đầu cần cả hai cột. Với máy đã kiểm kho, ô trống giữ nguyên giá trị cũ. Giữ nguyên các cột còn lại.</small>
    {samples&&<p className="sample-explanation">Cột L và M chứa giá và tồn kho mô phỏng. Hai cột này chỉ dùng để tham khảo, không tự ghi vào kho thật.</p>}
    {busy&&!preview&&<p role="status">{busy}</p>}
    {!preview&&<Fail message={error}/>}
    {historyError&&<Fail message={historyError}/>}
    {!!history?.length&&<details><summary><History size={15}/> Lịch sử nhập gần đây</summary>
      {history.map(h=><p key={h.id}>#{h.id} · {new Date(h.created).toLocaleString('vi-VN')} · {h.name} · {h.total} phiên bản</p>)}
    </details>}
    {preview&&<Modal title="Kiểm tra trước khi nhập" wide close={close}>
      <div className="stack stock-report">
        <div><small>{preview.name} · Giá và tồn cũ ở trên, số mới ở dưới</small><h3>{report.changes.length} thay đổi · {report.unchanged} giữ nguyên · {report.errors.length} lỗi</h3></div>
        {!!report.errors.length&&<div className="stock-errors" role="alert">
          <b>Chưa nhập dòng nào. Sửa file rồi chọn lại.</b>
          {report.errors.map((e,i)=><p key={i}>Dòng {e.line} · {e.message}</p>)}
        </div>}
        {!!report.changes.length&&<div className="table"><table><thead><tr><th>Dòng / Máy</th><th>Giá bán</th><th>Tồn</th></tr></thead>
          <tbody>{report.changes.map(c=><tr key={c.id}>
            <td><b>{c.line} · {c.name}</b><small>{size(c.storage)} · {c.color}{c.hidden?' · Đang ẩn':''}</small></td>
            <td><small>{c.previousPrice==null?'Chưa xác nhận':money(c.previousPrice)}</small>{money(c.price)}</td>
            <td><small>{c.previousStock??'—'}</small>{c.stock}</td>
          </tr>)}</tbody></table></div>}
        <Fail message={error}/>
        {!report.errors.length&&!!report.changes.length?<>
          <small>Khi đổi giá bán, giá niêm yết cũng được đặt bằng giá mới. Máy đang ẩn vẫn ẩn. Nếu cửa hàng đang mở, khách có thể mua ngay sau khi lưu.</small>
          <label className="row"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>Tôi đã kiểm tra giá bán và tồn kho thực tế.</label>
          <button className="primary" disabled={!confirmed||!!busy} onClick={save}>{busy||'Xác nhận nhập '+report.changes.length+' phiên bản'}</button>
        </>:<button className="outline" onClick={close}>Đóng</button>}
      </div>
    </Modal>}
  </section>
}

const jobs={INVENTORY:'Kho hàng',SALES:'Bán hàng',SUPPORT:'Chăm sóc khách hàng'}
const scopes={INVENTORY:'Xem kho, nhập giá và tồn kho qua Excel.',SALES:'Xử lý đơn hàng và giao nhận. Chủ cửa hàng duyệt trả hàng và hoàn tiền.',SUPPORT:'Tiếp nhận và xử lý hồ sơ bảo hành.'}

export function StaffButton(){
  const [open,set]=useState(false)
  return <><button className="outline" onClick={()=>set(true)}><UsersRound size={18}/>Nhân viên</button>
    {open&&<Staff close={()=>set(false)}/>}</>
}
function Staff({close}){
  const [staff,reload,loadError]=useQuery('staff')
  const [job,role]=useState('INVENTORY'),[email,address]=useState('')
  const [pending,review]=useState(null),[error,fail]=useState(''),[busy,work]=useState(false)
  const {notify,samples}=useStore()
  async function save(){
    work(true)
    fail('')
    try{
      await api('staff',pending)
      review(null)
      address('')
      reload()
      notify('Đã cập nhật quyền nhân viên')
    }catch(e){fail(e.message);review(null)}finally{work(false)}
  }
  return <Modal title="Phân quyền nhân viên" wide close={()=>!busy&&close()}>
    {pending?<div className="stack">
      <p>{pending.job==='BUYER'?'Thu hồi quyền nhân viên của':'Cấp quyền '+jobs[pending.job]+' cho'} <b>{pending.email}</b>?</p>
      <p>{scopes[pending.job]} Quyền cũ sẽ được thay thế ngay.</p>
      <div className="row"><button className="outline" disabled={busy} onClick={()=>review(null)}>Quay lại</button>
        <button className="primary" disabled={busy} onClick={save}>Xác nhận</button></div>
    </div>:<div className="stack">
      <form className="stack" onSubmit={e=>{e.preventDefault();review({email:email.trim(),job})}}>
        <p>Dùng email nhân viên đã đăng ký tại MobiGo. Mỗi người có một vai trò. Menu của nhân viên tự cập nhật khi mở lại trang hoặc sau khoảng 10 giây.</p>
        <Field label="Email nhân viên" name="email" type="email" value={email} onChange={e=>address(e.target.value)} maxLength={120}/>
        <select aria-label="Vai trò" value={job} onChange={e=>role(e.target.value)}>
          {Object.entries(jobs).map(([key,text])=><option key={key} value={key}>{text}</option>)}
        </select>
        <small>{scopes[job]}</small>
        <Fail message={error||loadError}/><button className="primary">Cấp hoặc đổi quyền</button>
      </form>
      {samples&&staff?.length===0&&<div className="stack"><b>Đội ngũ mẫu · Không có quyền đăng nhập</b>
        {['Minh Anh','Quốc Bảo','Thu Hà'].map((name,i)=><div className="row between wraprow" key={name}>{name}<span className="badge">{Object.values(jobs)[i]}</span></div>)}
      </div>}
      {staff?.map(s=><div className="row wraprow between staff-member" key={s.email}>
        <div><b>{s.name} · {jobs[s.job]}</b><small>{s.email}</small></div>
        <div className="row"><button className="link" onClick={()=>{address(s.email);role(s.job)}}>Sửa</button>
        <button className="outline" onClick={()=>review({email:s.email,job:'BUYER'})}>Thu hồi</button></div>
      </div>)}
    </div>}
  </Modal>
}
