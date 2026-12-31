import {useRef,useState} from 'react'
import {FileSpreadsheet,Download,Upload,History,UsersRound} from 'lucide-react'
import {api,Fail,Field,Modal,money,size,storeTime,useQuery,useStore} from './ui'

const excel=()=>import('/inventory-xlsx.js')

export function StockSheet({count,done,sampleCount}){
  const [mode,setMode]=useState('sample')
  const training=sampleCount>0&&mode==='sample'
  return <section className="stock-sheet">
    {sampleCount>0&&<div className="choices sheet-mode" role="group" aria-label="Kho nhập Excel">
      <button className={'choice '+(training?'selected':'')} aria-pressed={training} onClick={()=>setMode('sample')}>Kho mô phỏng</button>
      <button className={'choice '+(!training?'selected':'')} aria-pressed={!training} onClick={()=>setMode('real')}>Kho thật</button>
    </div>}
    <ImportForm key={String(training)} training={training} samples={sampleCount>0} done={done} count={training?sampleCount:count}/>
  </section>
}

function ImportForm({count,done,samples,training}){
  const path='inventory/imports'+(training?'/sample':'')
  const picker=useRef(null)
  const {notify}=useStore()
  const [busy,work]=useState(''),[error,fail]=useState(''),[preview,view]=useState(null)
  const [history,reload,historyError]=useQuery(path,15000)
  const [confirmed,confirm]=useState(false)

  async function run(action){
    fail('')
    try{await action()}catch(e){fail(e.message)}finally{work('')}
  }
  function download(){
    work('Đang tạo file…')
    run(async()=>{
      const [xlsx,inventory]=await Promise.all([excel(),api('inventory')])
      await xlsx.download(inventory.offers,training)
    })
  }
  function upload(event){
    const file=event.target.files[0]
    event.target.value=''
    if(!file)return
    work('Đang kiểm tra…')
    confirm(false)
    run(async()=>{
      const rows=await (await excel()).read(file,training)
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
      notify('Đã cập nhật '+report.changes.length+' phiên bản · Lượt nhập '+(training?'mô phỏng ':'')+'#'+report.importId)
    })
  }
  function close(){if(!busy){view(null);fail('')}}
  const report=preview?.report
  return <>
    <div className="row between wraprow">
      <div className="row"><span className="sheet-icon"><FileSpreadsheet/></span>
        <div><h3>{training?'Nhập kho mô phỏng bằng Excel':'Nhập giá và tồn kho bằng Excel'}</h3><small>{count} phiên bản · .xlsx, tối đa 2 MB</small></div></div>
      <div className="row wraprow sheet-actions">
        <button className="outline" disabled={!!busy} onClick={download}><Download size={17}/>Tải file Excel</button>
        <button className="primary" disabled={!!busy} onClick={()=>picker.current.click()}><Upload size={17}/>Nhập Excel</button>
        <input type="file" hidden ref={picker} accept=".xlsx" aria-label="Chọn file Excel" onChange={upload}/>
      </div>
    </div>
    <details><summary>Hướng dẫn nhập Excel</summary>
    {training?<><p>Điền <b>F · Giá mẫu mới</b> hoặc <b>G · Tồn mẫu mới</b>. Nhập tổng số máy mẫu còn có thể đặt, trừ máy đã giữ. Ô trống giữ nguyên giá trị cũ.</p>
      <small>Chỉ áp dụng cho đơn mẫu. Kho thật và trạng thái mở bán không thay đổi.</small></>:<>
    <p>Điền <b>F · Giá bán mới</b> và <b>G · Tồn kho mới</b> bằng số nguyên. Nhập tổng số máy có thể bán của tất cả kho, đã trừ máy đang giữ. Điền 0 nếu hết hàng.</p>
    <small>Với tồn đầu kỳ, nhập cả hai cột để xác nhận số máy đã kiểm. Với máy đã kiểm kho, ô trống giữ nguyên giá trị cũ. Giữ nguyên các cột còn lại.</small>
    {samples&&<p className="sample-explanation">Cột L và M chứa giá và tồn kho mô phỏng. Hai cột này chỉ dùng để tham khảo, không tự ghi vào kho thật.</p>}
    </>}
    </details>
    {busy&&!preview&&<p role="status">{busy}</p>}
    {!preview&&<Fail message={error}/>}
    {historyError&&<Fail message={historyError}/>}
    {!!history?.length&&<details><summary><History size={15}/> {training?'Lịch sử nhập mô phỏng':'Lịch sử nhập gần đây'}</summary>
      {history.map(h=><p key={h.id}>#{h.id} · {storeTime(h.createdMs??h.created)} · {h.name} · {h.total} phiên bản</p>)}
    </details>}
    {preview&&<Modal title={training?'Kiểm tra trước khi nhập kho mô phỏng':'Kiểm tra trước khi nhập'} wide close={close}>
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
          <small>{training?'Đơn mẫu sẽ dùng số lượng mới. Không xác nhận tồn kho thật hoặc mở bán.':'Khi đổi giá bán, giá niêm yết cũng được đặt bằng giá mới. Máy đang ẩn vẫn ẩn. Nếu cửa hàng đang mở, khách có thể mua ngay sau khi lưu.'}</small>
          <label className="row"><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{training?'Tôi xác nhận chỉ cập nhật kho mô phỏng.':'Tôi đã kiểm tra giá bán và tồn kho thực tế.'}</label>
          <button className="primary" disabled={!confirmed||!!busy} onClick={save}>{busy||'Xác nhận nhập '+report.changes.length+' phiên bản'}</button>
        </>:<button className="outline" onClick={close}>Đóng</button>}
      </div>
    </Modal>}
  </>
}

const jobs={INVENTORY:'Kho hàng',SALES:'Bán hàng',SUPPORT:'Chăm sóc khách hàng'}
const scopes={INVENTORY:'Nhập, xuất và xem lịch sử điều chỉnh kho. Nhập giá và tồn kho qua Excel.',SALES:'Xử lý đơn hàng, giao nhận và ghi chú nội bộ. Chủ cửa hàng duyệt trả hàng và hoàn tiền.',SUPPORT:'Tiếp nhận và xử lý hồ sơ bảo hành.'}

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
  const managed=staff?.filter(s=>s.managed)||[]
  const personal=staff?.filter(s=>!s.managed)||[]
  const internal=managed.find(s=>s.email===pending?.email)
  function assign(e){
    e.preventDefault()
    fail('')
    const target=email.trim().toLowerCase()
    if(managed.some(s=>s.email===target)){
      fail('Hãy khóa hoặc mở khóa tài khoản này trong phần Tài khoản nội bộ.')
      return
    }
    review({email:target,job})
  }
  async function save(){
    work(true)
    fail('')
    try{
      await api('staff',pending)
      review(null)
      address('')
      reload()
      notify(internal?(internal.locked?'Đã mở khóa. Hãy đặt lại mật khẩu trước khi đăng nhập.':'Đã khóa tài khoản nội bộ'):'Đã cập nhật quyền nhân viên')
    }catch(e){fail(e.message);review(null)}finally{work(false)}
  }
  return <Modal title="Phân quyền nhân viên" wide close={()=>!busy&&close()}>
    {pending?<div className="stack">
      {internal?<><p>{internal.locked?'Mở khóa':'Khóa'} tài khoản <b>{pending.email}</b>?</p>
        <p>{internal.locked?'Sau khi mở khóa, dùng “Quên mật khẩu?” ở màn hình đăng nhập để đặt mật khẩu mới. Mã xác thực sẽ gửi về email chủ cửa hàng.':
          'Các phiên đăng nhập và mật khẩu hiện tại sẽ hết hiệu lực. Khi mở khóa, chủ cửa hàng cần đặt lại mật khẩu.'}</p></>:<>
        <p>{pending.job==='BUYER'?'Thu hồi quyền nhân viên của':'Cấp quyền '+jobs[pending.job]+' cho'} <b>{pending.email}</b>?</p>
        <p>{pending.job==='BUYER'?'Tài khoản sẽ trở lại quyền khách hàng.':scopes[pending.job]+' Quyền cũ sẽ được thay thế ngay.'}</p></>}
      <div className="row"><button className="outline" disabled={busy} onClick={()=>review(null)}>Quay lại</button>
        <button className="primary" disabled={busy} onClick={save}>Xác nhận</button></div>
    </div>:<div className="stack">
      {managed.length>0&&<section className="team-logins" aria-label="Tài khoản nội bộ">
        <h3>Tài khoản nội bộ</h3>
        <p>Mỗi tài khoản có một vai trò cố định. Mã đổi và đặt lại mật khẩu được gửi về email chủ cửa hàng.</p>
        {managed.map(s=><div className="staff-member" key={s.email}>
          <div><b>{jobs[s.job]}</b><small>{s.email}</small></div>
          <span className={s.locked?'team-locked':''}>{s.locked?'Đã khóa':'Hoạt động'}</span>
          <button className="outline" aria-label={(s.locked?'Mở khóa ':'Khóa ')+s.email}
            onClick={()=>{fail('');review({email:s.email,job:s.locked?s.job:'BUYER'})}}>{s.locked?'Mở khóa':'Khóa'}</button>
        </div>)}
      </section>}
      <form className="stack" onSubmit={assign}>
        <div><h3>Cấp quyền cho nhân viên</h3>
          <p>Dùng email cá nhân đã đăng ký tại MobiGo. Mỗi nhân viên có một vai trò.</p></div>
        <Field label="Email nhân viên" name="email" type="email" value={email} onChange={e=>address(e.target.value)} maxLength={120}/>
        <select aria-label="Vai trò" value={job} onChange={e=>role(e.target.value)}>
          {Object.entries(jobs).map(([key,text])=><option key={key} value={key}>{text}</option>)}
        </select>
        <small>{scopes[job]}</small>
        <Fail message={error||loadError}/><button className="primary" disabled={!staff||busy||!!loadError}>Cấp hoặc đổi quyền</button>
      </form>
      {samples&&staff?.length===0&&<div className="stack"><b>Đội ngũ mẫu · Không có quyền đăng nhập</b>
        {['Minh Anh','Quốc Bảo','Thu Hà'].map((name,i)=><div className="row between wraprow" key={name}>{name}<span className="badge">{Object.values(jobs)[i]}</span></div>)}
      </div>}
      {personal.map(s=><div className="row wraprow between staff-member" key={s.email}>
        <div><b>{s.name} · {jobs[s.job]}</b><small>{s.email}</small></div>
        <div className="row"><button className="link" onClick={()=>{address(s.email);role(s.job)}}>Sửa</button>
        <button className="outline" onClick={()=>review({email:s.email,job:'BUYER'})}>Thu hồi</button></div>
      </div>)}
    </div>}
  </Modal>
}
