import {useState,useEffect} from 'react'
import {Store,Package,Plus,RefreshCw,Pencil,ChevronRight,Star} from 'lucide-react'
import {useStore,money,size,go,api,Phone,Modal,Empty,Heading,Fail,Busy,Field,formData,useQuery,normalize,sum} from './ui'

const names={AWAITING_PAYMENT:'Chờ thanh toán',NEW:'Chờ xác nhận',CONFIRMED:'Đã xác nhận',SHIPPING:'Đang giao',DELIVERED:'Đã giao',CANCELLED:'Đã hủy',UNDELIVERED:'Giao thất bại',RETURN_REQUESTED:'Yêu cầu trả hàng',REFUNDED:'Đã hoàn tiền',REJECTED:'Từ chối trả hàng'}
const actionTitle=(s,online)=>online&&s==='DELIVERED'?'Đã giao hàng':actions[s]
const actions={CONFIRMED:'Xác nhận đơn',SHIPPING:'Bắt đầu giao',DELIVERED:'Đã giao và thu COD',CANCELLED:'Hủy đơn',UNDELIVERED:'Đã nhận lại hàng giao thất bại',RETURN_REQUESTED:'Yêu cầu trả hàng',REFUNDED:'Đã nhận hàng và hoàn tiền',REJECTED:'Từ chối trả hàng'}
const next={NEW:['CONFIRMED','CANCELLED'],CONFIRMED:['SHIPPING','CANCELLED'],SHIPPING:['DELIVERED','UNDELIVERED'],RETURN_REQUESTED:['REFUNDED','REJECTED']}
const date=time=>new Date(time).toLocaleString('vi-VN')
function OrderDialog({data,close,done}){
  const {code,status,item,refundDue,total}=data
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const reason=['CANCELLED','RETURN_REQUESTED','REJECTED','REFUNDED','UNDELIVERED'].includes(status)
  async function submit(e){
    e.preventDefault()
    const values=formData(e)
    setBusy(true)
    try{
      if(item) await api('orders/'+code+'/reviews',{...values,offer:item.offer,rating:+values.rating})
      else await api('orders/'+code,{status,...values})
      done()
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title={item?'Đánh giá sản phẩm':actionTitle(status,data.online)} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>{item?.label||code}</b>
      {item?<><label className="field">Số sao<select name="rating">{[5,4,3,2,1].map(x=><option value={x} key={x}>{x} sao</option>)}</select></label>
        <Field label="Nhận xét" name="body" minLength="3" maxLength="500"/></>:
        refundDue&&status==='REFUNDED'?<>
          <p>Chỉ ghi nhận sau khi đã hoàn {money(total)} cho riêng đơn này bên ngoài MobiGo. Thao tác không chuyển tiền. Hàng đã được nhập kho khi giao thất bại.</p>
          <Field label="Mã đối soát nội bộ" name="reason" minLength="3" maxLength="64" pattern="[a-zA-Z0-9][a-zA-Z0-9_.\/\-]{2,63}"/>
          <small>Mã sẽ hiện trong lịch sử đơn. Không nhập thông tin ngân hàng hoặc thông tin cá nhân.</small>
        </>:reason?<><p>{status==='REFUNDED'?'Chỉ xác nhận sau khi đã hoàn tiền ngoài hệ thống. Máy trả về cần kiểm tra trước khi nhập lại kho.':'Thao tác áp dụng cho toàn bộ đơn của gian hàng.'}</p>
          <Field label={status==='REFUNDED'?'Mã đối soát hoàn tiền':'Lý do'} name="reason" minLength="3" maxLength="300"/></>:<p>Bạn xác nhận chuyển đơn hàng sang trạng thái “{names[status]}”?</p>}
      <Fail message={error}/><button className="primary" disabled={busy}>Xác nhận</button>
    </form></Modal>
}
export function Orders({sales=false}){
  const {refresh,notify}=useStore()
  const [orders,reload,error]=useQuery('orders?sales='+sales)
  const [filter,set]=useState(''),[modal,open]=useState(null),[query,search]=useState('')
  const [paying,setPaying]=useState(false)
  const pending=orders?.some(o=>o.payment==='PENDING')
  useEffect(()=>{
    if(!pending||sales)return
    const interval=setInterval(()=>{if(!document.hidden)reload()},8000)
    return ()=>clearInterval(interval)
  },[pending,sales])
  async function resume(order){
    setPaying(true)
    try{const {url}=await api('payos/'+order+'/link',{}); location.assign(url)}
    catch(err){notify(err.message);reload();setPaying(false)}
  }
  if(error)return <Empty title={error} label="Tải lại" action={()=>location.reload()}/>
  if(!orders)return <Busy/>
  const visible=orders.filter(o=>(!filter||filter===o.status||(filter==='REFUND_DUE'&&o.refundDue))&&normalize(o.code+o.phone+o.shop+o.recipient+o.items.map(i=>i.label)).includes(normalize(query)))
  return <><Heading title={sales?'Đơn bán':'Đơn hàng của tôi'} back={sales?'management':'home'}>
    <button className="icon" aria-label="Tải lại" onClick={reload}><RefreshCw/></button></Heading>
    <div className="stack">
      {sales&&<div className="box row between"><b>{orders.length} đơn</b><span>COD đã thu sau hoàn tiền <b>{money(sum(orders.filter(o=>o.payment==='COD'&&['DELIVERED','REJECTED','RETURN_REQUESTED'].includes(o.status)),o=>o.total))}</b></span></div>}
      {pending&&!sales&&<p role="status" className="hint">Đang chờ xác nhận từ payOS. Các đơn đặt cùng lúc dùng chung một mã QR. Nếu đã chuyển tiền, vui lòng đợi cập nhật và không thanh toán lại.</p>}
      <div className="row orderfilter"><input type="search" placeholder="Tìm mã đơn, điện thoại, gian hàng…" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Trạng thái" value={filter} onChange={e=>set(e.target.value)}><option value="">Tất cả trạng thái</option>
        <option value="REFUND_DUE">Cần đối soát hoàn tiền</option>
        {Object.entries(names).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
      </div>
      {!visible.length&&<Empty title="Chưa có đơn phù hợp"/>}
      {visible.map(o=>{
        let steps=sales?next[o.status]||[]:o.status==='NEW'?['CANCELLED']:o.status==='DELIVERED'&&+o.returnable?['RETURN_REQUESTED']:[]
        const online=o.payment!=='COD'
        if(sales&&o.canProcess===false)steps=[]
        if(sales&&o.canRecordRefund)steps=['REFUNDED']
        if(online)steps=steps.filter(s=>s!=='CANCELLED')
        const method=!online?'COD':o.status==='REFUNDED'?'payOS · Đã hoàn tiền':o.payment==='PAID'?'payOS · Đã thanh toán':o.payment==='PENDING'?'payOS · Chưa thanh toán':'payOS · Đã hủy'
        return <article className="box stack order" key={o.code}>
          <div className="row between"><h3 className="row"><Store/>{o.shop}</h3><span className="badge">{names[o.status]}</span></div>
          <small>{o.code} · {date(o.created)}</small>
          {o.refundDue&&<p className="hint">Đã nhận lại hàng. Quản trị viên cần đối soát khoản hoàn {money(o.total)} cho đơn này. Không chuyển tiền thêm.</p>}
          {o.items.map(l=><div className="cartline" key={l.offer}><Phone image={l.image}/><div className="lineinfo">
            <b>{l.label}</b><small>{l.qty} × {money(l.price)}</small></div>
            {!sales&&+o.received===1&&
              (l.rating?<span>{l.rating} ★</span>:<button className="outline" onClick={()=>open({code:o.code,item:l})}><Star size={15}/>Đánh giá</button>)}
          </div>)}
          <details><summary>Chi tiết và lịch sử đơn</summary>
            <p>{o.recipient} · {o.phone} · {o.address}</p>
            {o.note&&<p>Ghi chú · {o.note}</p>}
            <p>{o.shipping?'Giao nhanh':'Tiêu chuẩn'} · {money(o.shipping)} &nbsp; Giảm giá · {money(o.discount)}</p>
            {o.events.map((ev,i)=><p key={i}>{date(ev.created)} · <b>{names[ev.status]}</b> {ev.reason}</p>)}
          </details>
          <div className="row between wraprow"><div>{method} <strong>{money(o.total)}</strong></div><div className="row wraprow">
            {!sales&&o.payment==='PENDING'&&<button className="primary" disabled={paying} onClick={()=>resume(o.code)}>Mở payOS · {money(o.paymentTotal)}</button>}
            {steps.map((s,i)=><button key={s} className={i||!sales?'outline':'primary'} onClick={()=>open({status:s,code:o.code,online,refundDue:o.refundDue,total:o.total})}>{actionTitle(s,online)}</button>)}</div>
          </div>
        </article>
      })}
    </div>
    {modal&&<OrderDialog data={modal} close={()=>open(null)} done={()=>{open(null);reload();refresh();notify('Đã cập nhật đơn hàng')}}/>}
  </>
}
function Edit({data,models,close,done}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const model=data==='model'
  async function submit(e){
    e.preventDefault()
    const body=formData(e)
    setBusy(true)
    try{
      if(!model){
        for(let k of ['price','original','stock','model','storage'])if(body[k])body[k]=Number(body[k])
        body.active=!!body.active
        body.version=data.version??0
        if(data.id){body.id=data.id;body.model=data.model;body.storage=data.storage;body.color=data.color}
      }
      await api(model?'models':'inventory',body);done()
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title={model?'Thêm mẫu máy':data.id?'Cập nhật phiên bản':'Đăng bán điện thoại'} close={close}>
    <form className="stack" onSubmit={submit}>
      {model?<>{Object.entries({name:'Tên máy',brand:'Hãng',image:'Đường dẫn ảnh HTTPS',screen:'Màn hình',camera:'Camera sau',cpu:'Vi xử lý',os:'Hệ điều hành'}).map(([key,v])=>
        <Field key={key} name={key} label={v} type={key==='image'?'url':'text'}/>)}</>:<>
        {data.id?<b>{data.name} · {size(data.storage)} · {data.color} · {data.shop}</b>:<>
          <label className="field">Mẫu máy<select name="model" required>{models.filter(m=>+m.active).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <div className="formgrid"><Field name="color" label="Màu sắc" minLength="2" maxLength="45"/>
          <label className="field">Dung lượng<select name="storage">{[64,128,256,512,1024,2048].map(n=><option value={n} key={n}>{size(n)}</option>)}</select></label></div>
        </>}
        <Field name="original" label="Giá niêm yết (₫)" type="number" min="100000" max="500000000" defaultValue={data.original}/>
        <Field name="price" label="Giá bán (₫)" type="number" min="100000" max="500000000" defaultValue={data.price}/>
        <Field name="stock" label="Tồn kho" type="number" min="0" max="100000" defaultValue={data.stock}/>
        <label className="row"><input type="checkbox" name="active" defaultChecked={!data.id||!!+data.active}/>Mở bán</label>
      </>}
      <Fail message={error}/><button className="primary" disabled={busy}>Lưu thay đổi</button>
    </form></Modal>
}
export function Management(){
  const {user,refresh,notify}=useStore(),admin=user.role==='ADMIN'
  const [inventory,reload,error]=useQuery('inventory')
  const [tab,setTab]=useState('Kho hàng'),[edit,open]=useState(null),[query,search]=useState('')
  function done(){refresh();reload();open(null);notify('Đã lưu thay đổi')}
  if(error)return <Empty title={error} action={()=>location.reload()} label="Tải lại"/>
  if(!inventory)return <Busy/>
  const {models,offers}=inventory
  return <><Heading title={admin?'Quản trị sàn':user.shop}><a className="primary" href="#sales"><Package size={18}/>Đơn bán</a></Heading>
    <div className="stack box">
      <div className="row wraprow between"><div className="choices">
        {(admin?['Kho hàng','Mẫu máy','Gian hàng']:['Kho hàng']).map(t=><button className={'choice '+(tab===t?'selected':'')} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div>
        {((!admin&&tab==='Kho hàng')||tab==='Mẫu máy')&&<button className="outline" onClick={()=>open(admin?'model':{})}><Plus size={17}/>{admin?'Thêm mẫu máy':'Đăng bán'}</button>}
        <button className="icon" aria-label="Tải lại kho" onClick={reload}><RefreshCw size={18}/></button>
      </div>
      {tab==='Kho hàng'?<>
        <input type="search" value={query} placeholder="Tìm theo máy, màu, dung lượng, gian hàng…" onChange={e=>search(e.target.value)}/>
        <div className="table"><table><thead><tr>{['Mẫu máy','Gian hàng','Giá bán','Tồn','Trạng thái','Sửa'].map(x=><th key={x}>{x}</th>)}</tr></thead>
          <tbody>{offers.filter(o=>normalize(o.name+o.color+o.storage+o.shop).includes(normalize(query))).map(o=>
            <tr key={o.id}><td><b>{o.name}</b><small>{size(o.storage)} · {o.color}</small></td><td>{o.shop}</td><td>{money(o.price)}</td><td>{o.stock}</td>
            <td>{!+o.active?'Đã ẩn':!o.stock?'Hết hàng':!+models.find(m=>m.id===o.model).active?'Mẫu bị ẩn':'Đang bán'}</td>
            <td><button className="icon" aria-label={'Sửa '+o.name} onClick={()=>open(o)}><Pencil size={17}/></button></td></tr>)}
          </tbody></table></div>
      </>:tab==='Gian hàng'?<Shops/>:models.map(m=><div key={m.id} className="row between"><b>{m.name}</b>
        <button className="outline" onClick={async()=>{try{await api('models/'+m.id,{active:!+m.active});done()}catch(e){notify(e.message)}}}>{+m.active?'Ẩn mẫu':'Hiển thị'}</button>
      </div>)}
    </div>
    {edit&&<Edit data={edit} models={models} close={()=>open(null)} done={done}/>}</>
}
function Shops(){
  const {notify}=useStore()
  const [shops,reload,error]=useQuery('shops')
  async function decide(id,approve){
    try{await api('shops/'+id,{approve});reload()}catch(e){notify(e.message)}
  }
  if(error)return <Fail message={error}/>
  return shops?.map(s=><div key={s.id} className="row between wraprow">
    <div><b>{s.shop}</b><small>{s.name} · {s.email}</small></div>
    {s.role==='PENDING'?<div className="row"><button className="outline" onClick={()=>decide(s.id,false)}>Từ chối</button>
      <button className="primary" onClick={()=>decide(s.id,true)}>Duyệt</button></div>:<span className="badge">Đang bán</span>}
  </div>)
}
