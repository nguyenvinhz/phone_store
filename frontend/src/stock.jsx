import {useEffect,useState} from 'react'
import {ArrowDownToLine,ArrowUpFromLine,ArrowLeftRight,Boxes,PackageOpen,PackageMinus,ClipboardList,Pencil,Search,Camera} from 'lucide-react'
import {api,Fail,Field,Modal,Phone,money,normalize,size,storeTime,sum,useQuery,useStore} from './ui'

function status(o,model){
  if(!+o.active||!+model?.active)return 'hidden'
  if(o.sampleStock!=null)return 'sample'
  if(o.openingStock&&o.stock>3)return 'opening'
  if(o.onlineStock!=null)return o.onlineStock?'online':'full'
  if(o.unverified)return 'unchecked'
  if(!o.stock)return 'out'
  return o.stock<=3?'low':'available'
}
const labels={available:'Đang bán',low:'Sắp hết',out:'Hết hàng',hidden:'Đã ẩn',opening:'Tồn đầu kỳ',online:'Đặt online',full:'Hết lượt',sample:'Mô phỏng',unchecked:'Chưa kiểm kho'}
const kinds={IN:'Nhập hàng',OUT:'Xuất hàng',COUNT:'Kiểm kê',CREATE:'Khởi tạo',EXCEL:'Excel'}
const adjustable=o=>o.sampleStock==null&&o.onlineStock==null&&!o.unverified&&!o.openingStock
const available=o=>o.onlineStock??o.sampleStock??(o.unverified?null:o.stock)
const price=o=>o.listingPrice??o.samplePrice??(o.unverified?null:o.price)

function validPhoto(url){
  try{
    const u=new URL(url)
    return /^https:\/\//i.test(url)&&u.hostname&&!u.username&&!u.password
  }catch{return false}
}

function ColorImageEditor({offer:o,close,done}){
  const previous=o.colorImage||''
  const [input,setInput]=useState(previous),[loaded,setLoaded]=useState('')
  const [error,fail]=useState(null),[busy,working]=useState(false)
  const url=input.trim(),stale=error?.status===409
  const valid=!url||validPhoto(url)
  const canSave=!busy&&!stale&&valid&&url!==previous&&(!url||loaded===url)
  async function save(e){
    e.preventDefault()
    if(!canSave)return
    working(true)
    try{
      await api('inventory/'+o.id+'/color-image',{image:url,previous:previous||null})
      done(url?'Đã cập nhật ảnh màu '+o.color:'Đã gỡ ảnh màu '+o.color)
    }catch(e){fail(e);working(false)}
  }
  return <Modal title="Ảnh theo màu" close={()=>{if(!busy)close()}}>
    <form className="stack photo-editor" onSubmit={save}>
      <div><h3>{o.name} · {o.color}</h3><small>Áp dụng cho mọi dung lượng của màu này.</small></div>
      {valid&&url?<PhotoTest key={url} url={url} ready={setLoaded}/>:
        <div className="photo-test"><Phone offer={{...o,colorImage:null}} label={o.name} caption/></div>}
      <Field label="Đường dẫn ảnh HTTPS" type="url" placeholder="https://…" maxLength={500} value={input}
        required={false} disabled={busy||stale} onChange={e=>{if(e.target.value.trim()!==url)setLoaded('');setInput(e.target.value);fail(null)}}/>
      {!valid&&<Fail message="Dùng liên kết HTTPS trực tiếp đến ảnh, không kèm tài khoản hoặc mật khẩu."/>}
      {previous&&!url&&<small>Lưu để gỡ ảnh riêng và dùng lại hình hiển thị phía trên.</small>}
      <Fail message={error?.message}/>
      {stale?<button className="outline" type="button" onClick={()=>done('Đang tải lại kho')}>Đóng và tải lại kho</button>:
        <div className="row between">
          {previous&&url&&<button type="button" className="link" disabled={busy} onClick={()=>{setInput('');setLoaded('');fail(null)}}>Gỡ ảnh riêng</button>}
          <button className="primary" disabled={!canSave}>{busy?'Đang lưu…':previous&&!url?'Xác nhận gỡ ảnh':'Lưu ảnh'}</button>
        </div>}
    </form>
  </Modal>
}

function PhotoTest({url,ready}){
  const [state,show]=useState('waiting')
  useEffect(()=>{
    const timer=setTimeout(()=>show('loading'),400)
    return ()=>clearTimeout(timer)
  },[])
  return <div className="photo-test" role="status">
    {state==='error'?<Fail message="Không tải được ảnh. Kiểm tra lại liên kết và quyền truy cập."/>:
      <>{state!=='waiting'&&<img src={url} referrerPolicy="no-referrer" alt="Xem trước ảnh mới"
        onLoad={()=>{show('ok');ready(url)}} onError={()=>show('error')}/>}
      <small>{state==='ok'?'Kiểm tra màu máy trong ảnh trước khi lưu.':'Đang kiểm tra ảnh…'}</small></>}
  </div>
}

function StockAdjustment({offer:o,close,done}){
  const path='inventory/'+o.id+'/adjustments'
  const [history,,historyError]=useQuery(path)
  const [sign,direction]=useState(1),[qty,quantity]=useState('1'),[reason,explain]=useState('')
  const [busy,working]=useState(false),[error,fail]=useState(null)
  const after=o.stock+sign*Number(qty)
  const valid=Number.isInteger(Number(qty))&&Number(qty)>0&&after>=0&&after<=100000
  const stale=error?.status===409
  async function submit(e){
    e.preventDefault()
    if(busy||!valid||stale||reason.trim().length<3)return
    working(true)
    try{
      await api(path,{version:o.version,delta:sign*Number(qty),reason:reason.trim()})
      done(sign===1?'Đã nhập '+qty+' máy':'Đã xuất '+qty+' máy')
    }catch(e){fail(e);working(false)}
  }
  return <Modal title="Nhập / xuất kho" close={()=>{if(!busy)close()}} wide>
    <div className="stock-item"><Phone offer={o}/><div><b>{o.name}</b><small>#{o.id} · {size(o.storage)} · {o.color}</small></div></div>
    <div className="movement">
      <form className="stack" onSubmit={submit}>
        <div className="movement-type" role="group" aria-label="Loại điều chỉnh">
          <button type="button" aria-pressed={sign===1} onClick={()=>direction(1)}><ArrowDownToLine size={17}/>Nhập thêm</button>
          <button type="button" aria-pressed={sign===-1} onClick={()=>direction(-1)}><ArrowUpFromLine size={17}/>Xuất bớt</button>
        </div>
        <small>Phiếu này điều chỉnh kho chính. Muốn chuyển máy giữa các quầy, mở Tồn từng kho.</small>
        <Field name="quantity" type="number" min="1" max={sign===1?100000-o.stock:o.stock} step="1" label="Số máy" value={qty} onChange={e=>quantity(e.target.value)}/>
        <div className="movement-preview" aria-live="polite">
          <span>Tổng có thể bán <b>{o.stock} → {valid?after:'—'}</b></span>
          <small>{o.reserved} máy đang giữ cho đơn, đã trừ khỏi tồn bán.</small>
          {!valid&&<Fail message={after<0?'Số máy xuất vượt tồn bán.':after>100000?'Tồn tối đa 100.000 máy.':'Nhập số nguyên dương.'}/>}
        </div>
        <Field label="Lý do" name="reason" minLength="3" maxLength="250" value={reason} onChange={e=>explain(e.target.value)}
          placeholder={sign===1?'Ví dụ, nhập lô hàng mới':'Ví dụ, chuyển máy đi bảo hành'}/>
        <Fail message={error?.message}/>
        {stale?<button type="button" className="outline" onClick={()=>done('Đang tải lại kho')}>Đóng và tải lại kho</button>:
          <button className="primary" disabled={busy||!valid||reason.trim().length<3}>{busy?'Đang lưu…':sign===1?'Xác nhận nhập':'Xác nhận xuất'}</button>}
      </form>
      <section className="movement-log">
        <h3>Lịch sử điều chỉnh</h3>
        <small>30 lần gần nhất, gồm cả Excel. Đơn hàng được theo dõi riêng.</small>
        <Fail message={historyError}/>
        {!historyError&&!history&&<p>Đang tải…</p>}
        {history?.length===0&&<p>Chưa có điều chỉnh nào.</p>}
        {history?.map((entry,i)=><div key={i}>
          <div className="row between"><b>{kinds[entry.kind]}</b><strong>{entry.previousStock??'—'} → {entry.stock}</strong></div>
          <p>{entry.reason}</p><small>{entry.operatorName} · {storeTime(entry.createdMs)}</small>
        </div>)}
      </section>
    </div>
  </Modal>
}

export function StockList({offers,models,owner,edit,selected,clearSelected,updated}){
  const {notify}=useStore()
  const [query,search]=useState(''),[filter,choose]=useState('all'),[brand,selectBrand]=useState(''),[sort,sortBy]=useState('recent')
  const [adjust,open]=useState(null),[photo,editPhoto]=useState(null)
  const byId=new Map(models.map(m=>[m.id,m]))
  const brands=[...new Set(models.map(m=>m.brand))].sort()
  const items=offers.map(o=>({...o,image:byId.get(o.model)?.image,status:status(o,byId.get(o.model))}))
  const count=id=>items.filter(o=>o.status===id).length
  const terms=query.trim().split(/[\s·,]+/).map(normalize).filter(Boolean)
  const matching=items.filter(o=>{
    if(selected!=null)return o.id===selected
    const make=byId.get(o.model)?.brand
    if(brand&&brand!==make)return false
    if(filter==='held'?o.reserved===0:filter!=='all'&&o.status!==filter)return false
    const text=normalize([o.name,make,size(o.storage),o.color].join(' '))
    return terms.every(term=>term.startsWith('#')?term==='#'+o.id:text.includes(term))
  })
  if(sort==='qty')matching.sort((a,b)=>(available(a)??Infinity)-(available(b)??Infinity))
  if(sort==='price')matching.sort((a,b)=>(price(a)??Infinity)-(price(b)??Infinity))
  if(sort==='name')matching.sort((a,b)=>a.name.localeCompare(b.name,'vi')||a.storage-b.storage)
  function reset(){
    search('');selectBrand('');choose('all');sortBy('recent');clearSelected()
  }
  function changeFilter(value){
    clearSelected();choose(value)
  }
  const metrics=[
    ['all','Tất cả phiên bản',items.length,Boxes],
    ['low','Sắp hết',count('low'),PackageMinus],
    ['out','Hết hàng',count('out'),PackageOpen],
    ['held','Máy đang giữ',sum(items,o=>o.reserved),ClipboardList]
  ]
  return <>
    <div className="stock-metrics" role="group" aria-label="Tổng quan kho">
      {metrics.map(([id,label,n,Icon])=><button key={id} data-filter={id} aria-pressed={selected==null&&filter===id}
        onClick={()=>{reset();choose(id)}}>
        <Icon size={21}/><span>{label}</span><b>{n.toLocaleString('vi-VN')}</b>
      </button>)}
    </div>
    <div className="stock-filter">
      <div className="desk-search"><Search size={18}/><input type="search" value={query} aria-label="Tìm trong kho" placeholder="Tên máy, #mã" title="Tìm theo tên máy, màu, dung lượng hoặc #mã phiên bản" onChange={e=>{clearSelected();search(e.target.value)}}/></div>
      <select aria-label="Hãng" value={brand} onChange={e=>{clearSelected();selectBrand(e.target.value)}}><option value="">Tất cả hãng</option>
        {brands.map(name=><option key={name}>{name}</option>)}</select>
      <select aria-label="Tình trạng kho" value={filter} onChange={e=>changeFilter(e.target.value)}><option value="all">Tất cả trạng thái</option>
        <option value="held">Đang giữ máy</option>
        {Object.entries(labels).filter(([key])=>count(key)||key===filter).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Sắp xếp kho" value={sort} onChange={e=>sortBy(e.target.value)}>
        <option value="recent">Mới nhất</option><option value="qty">Tồn ít trước</option><option value="price">Giá tăng dần</option><option value="name">Tên A – Z</option>
      </select>
    </div>
    <div className="row between stock-result">
      <small role="status">{selected!=null?'Phiên bản #'+selected+' · ':''}{matching.length} phiên bản · {filter==='held'?sum(matching,o=>o.reserved)+' máy đang giữ':'Sắp hết khi còn 1–3 máy'}</small>
      {(query||brand||selected!=null||filter!=='all'||sort!=='recent')&&<button className="link" onClick={reset}>{selected!=null?'Bỏ lọc phiên bản':'Xóa bộ lọc'}</button>}
    </div>
    {!matching.length?<p>Không tìm thấy phiên bản phù hợp.</p>:<div className="stock-table table"><table>
      <thead><tr>{['Phiên bản','Giá bán','Có thể bán','Đang giữ','Trạng thái','Thao tác'].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{matching.map(o=><tr key={o.id}>
        <td><div className="stock-item"><Phone offer={o}/><div>
          <b>{o.name}{!!o.preowned&&' · Máy cũ'}</b><small>{size(o.storage)} · {o.color} · #{o.id}{!!o.openingStock&&o.stock<=3&&' · Tồn đầu kỳ'}</small>
        </div></div></td>
        <td>{price(o)!=null?money(price(o)):'—'}</td>
        <td data-label="Có thể bán">{o.onlineStock!=null?<>{o.onlineStock} / {o.onlineCapacity}<small>Lượt đặt</small></>:<b>{available(o)??'—'}</b>}</td>
        <td data-label="Đang giữ">{owner&&o.reserved>0?<a className="held-link" href={'#sales/held/'+o.id} aria-label={'Xem đơn giữ máy #'+o.id}>{o.reserved}</a>:<span>{o.reserved}</span>}</td>
        <td><span className={'badge inventory-'+o.status}>{labels[o.status]}</span></td>
        <td><div className="stock-actions">
          {adjustable(o)&&<button className="outline" onClick={()=>open(o)} title="Điều chỉnh và xem lịch sử kho"><ArrowLeftRight size={15}/>Nhập / xuất</button>}
          {owner&&<button className="icon" title="Sửa ảnh theo màu" aria-label={'Ảnh màu '+o.color+' '+o.name+' '+size(o.storage)} onClick={()=>editPhoto(o)}><Camera size={17}/></button>}
          {owner&&<button className="icon" aria-label={'Sửa '+o.name} onClick={()=>edit(o)}><Pencil size={16}/></button>}
          {!owner&&!adjustable(o)&&<small>Chỉ xem</small>}
        </div></td>
      </tr>)}</tbody>
    </table></div>}
    {owner&&photo&&<ColorImageEditor offer={photo} close={()=>editPhoto(null)}
      done={message=>{editPhoto(null);updated();notify(message)}}/>}
    {adjust&&<StockAdjustment offer={adjust} close={()=>open(null)}
      done={message=>{open(null);updated();notify(message)}}/>}
  </>
}
