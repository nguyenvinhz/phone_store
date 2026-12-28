import {useState} from 'react'
import {FlaskConical,Store,Truck,ArrowRight,RefreshCw} from 'lucide-react'
import {useStore,useQuery,Phone,Heading,Empty,CheckOption,money,size,sum,go,api,Busy,Fail,Modal,normalize,storeTime as when,cartKey,voucher} from './ui'
import {SampleServiceDesk} from './sample-services'

export const sampleLocations=[
  ['Bến Thành','TP. Hồ Chí Minh','08:00 – 21:30'],
  ['Hoàn Kiếm','Hà Nội','08:00 – 21:00'],
  ['Hải Châu','Đà Nẵng','08:30 – 21:00'],
  ['Ninh Kiều','Cần Thơ','08:00 – 20:30'],
  ['Lê Chân','Hải Phòng','08:30 – 21:00'],
  ['Nha Trang','Khánh Hòa','08:00 – 21:00']
].map(([district,city,hours],i)=>({id:'sample-'+i,name:'MobiGo '+district,
  address:'Quầy mẫu A0'+(i+1)+' · '+district+', '+city,hours,sample:true}))

export function SampleNotice(){
  const {route}=useStore()
  return <aside className="sample-notice row between wraprow">
    <div className="row"><FlaskConical size={19}/><span><b>Chế độ trải nghiệm</b> · Giá và tồn kho mô phỏng. Không thu tiền hay giao máy.</span></div>
    {route!=='sample-orders'&&<a className="row" href="#sample-orders">Xem đơn mẫu <ArrowRight size={15}/></a>}
  </aside>
}

const label=o=>o.name+' · '+size(o.storage)+' · '+o.color
const stepsFor=pickup=>['Chờ xác nhận','Đã xác nhận',pickup?'Sẵn sàng tại quầy':'Đang giao',pickup?'Đã nhận máy':'Đã giao']

export function SampleCheckout({id,qty}){
  const {selectedCart,cartVoucher,setVoucher,finishCart,models,user,preferredStore,notify,refresh}=useStore()
  const [token]=useState(()=>crypto.randomUUID())
  const [busy,setBusy]=useState(false),[error,fail]=useState('')
  const [policy,reload,policyError]=useQuery('store-policy')
  const [method,setMethod]=useState('pickup')
  const [point,choose]=useState(preferredStore?.sample?preferredStore.id:sampleLocations[0].id)
  const [coupon,apply]=useState(id?true:cartVoucher)
  const pickup=method==='pickup',location=sampleLocations.find(p=>p.id===point)
  const offers=models.flatMap(m=>m.offers)
  const lines=(id?[{id,qty}]:selectedCart).map(line=>({...line,offer:offers.find(o=>o.id===line.id&&o.sample)}))
  if(user.role==='ADMIN')return <Empty title="Hãy dùng tài khoản khách hàng để đặt thử" label="Xem đơn bán" action={()=>go('sales')}/>
  if(policyError)return <Empty title={policyError} label="Tải lại" action={reload}/>
  if(!policy)return <Busy/>
  if(!lines.length||lines.some(l=>!l.offer||!Number.isInteger(l.qty)||l.qty<1||l.qty>Math.min(l.offer.stock,10)))
    return <Empty title="Hãy chọn lại máy để đặt thử"/>
  const subtotal=sum(lines,l=>l.offer.price*l.qty)
  const shipping=method==='fast'?50000:0,discount=coupon&&subtotal>=voucher.minimum?voucher.amount:0
  const total=subtotal+shipping-discount
  const percent=policy.depositPercent
  const deposit=pickup?0:Math.ceil(total*percent/100)
  async function record(){
    if(busy)return
    setBusy(true);fail('')
    try{
      const {code}=await api('sample-orders',{token,method,point:pickup?point:null,coupon:discount>0,
        items:lines.map(({offer,qty})=>({offer:offer.id,price:offer.price,qty}))})
      if(!id)finishCart(cartKey(lines))
      notify('Cửa hàng đã nhận đơn mẫu '+code)
      go('orders')
      refresh()
    }catch(e){
      fail(e.message)
      if(e.status===409)refresh()
      setBusy(false)
    }
  }
  return <><Heading title="Đặt thử" back={id?'phone/'+lines[0].offer.model+'/'+id:'cart'}/>
    <div className="split"><section className="box stack">
      <h2>Chọn cách nhận máy</h2>
      <div className="choices">{[['pickup','Giữ tại quầy'],['home','Giao tiêu chuẩn'],['fast','Giao nhanh']].map(([key,text])=>
        <CheckOption key={key} disabled={busy} active={method===key} onClick={()=>setMethod(key)}>{key==='pickup'?<Store size={17}/>:<Truck size={17}/>}{text}</CheckOption>)}</div>
      {pickup?<><label className="field">Điểm nhận mô phỏng<select disabled={busy} value={point} onChange={e=>choose(e.target.value)}>
        {sampleLocations.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
      </select></label><p>{location.address} · {location.hours}</p><small>Giữ máy 24 giờ từ lúc sẵn sàng. Không cần cọc.</small></>:
        <p>{method==='fast'?'Dự kiến 1–2 ngày':'Dự kiến 3–5 ngày'} · Cọc mẫu {percent}%. Không nhập thông tin cá nhân hoặc chuyển tiền.</p>}
      {lines.map(({offer,qty})=><div key={offer.id} className="sample-line"><Phone image={offer.image}/>
        <div><b>{label(offer)}</b><small>{qty} × {money(offer.price)}</small></div></div>)}
    </section>
    <section className="stack box summary"><h2>Chi phí mô phỏng</h2>
      {subtotal>=voucher.minimum&&<label className="row"><input type="checkbox" disabled={busy} checked={coupon} onChange={e=>{apply(e.target.checked);if(!id)setVoucher(e.target.checked)}}/>Áp dụng MOBI200</label>}
      {[['Tiền máy',subtotal],['Ưu đãi',discount>0?-discount:0],['Vận chuyển',shipping],['Tổng cộng',total],['Cọc mẫu',deposit],['Khi nhận máy',total-deposit]].map(([title,amount])=>
        <div className="row between" key={title}><span>{title}</span><b>{money(amount)}</b></div>)}
      <Fail message={error}/>
      <button className="primary" disabled={busy} onClick={record}>{busy?'Đang gửi đơn…':'Tạo đơn mẫu'}</button>
      <small>Cửa hàng sẽ nhận đơn và cập nhật trạng thái trong tài khoản của bạn. Đơn mẫu không thu tiền hay giao máy.</small>
    </section></div></>
}

const sections={orders:'Đơn hàng',warranty:'Bảo hành',trade:'Thu cũ',installments:'Trả góp',invoices:'Hóa đơn'}
export function SampleOrders({initial,preferred}){
  const {user}=useStore()
  const [tab,set]=useState(Object.hasOwn(sections,initial)?initial:'orders')
  return <><Heading title="Hồ sơ mô phỏng"/>
    <div className="choices sample-tabs">{Object.entries(sections).map(([key,text])=>
      <CheckOption key={key} active={tab===key} onClick={()=>set(key)}>{text}</CheckOption>)}</div>
    {tab==='orders'&&user?<SharedOrders sales={user.role==='ADMIN'||user.role==='SALES'}/>:
      <SampleRecords key={tab} kind={tab} preferred={initial===tab?preferred:null} manage={user?.role==='ADMIN'}/>}
  </>
}

function examples(offers,kind){
  return offers.map((o,i)=>{
    const pickup=i%2===0,total=o.price
    const upfront=Math.ceil(total*0.3)
    const months=[6,9,12][i]
    const record={
      orders:{status:stepsFor(pickup)[i],text:(pickup?sampleLocations[i].name:'Giao tiêu chuẩn')+' · '+money(total)},
      warranty:{status:['Đã tiếp nhận','Đang kiểm tra','Chờ trả máy'][i],text:['Kiểm tra pin','Loa thoại nhỏ','Đã thay cáp sạc'][i]},
      trade:{status:['Chờ kiểm định','Đã báo giá','Đã chốt giá'][i],text:'Giá thu dự kiến '+money(Math.round(total*(0.42+i*0.08)/10000)*10000)},
      installments:{status:['Chờ tư vấn','Đã gửi phương án','Đã duyệt mẫu'][i],text:'Trả trước '+money(upfront)+' · '+months+' tháng × khoảng '+money(Math.ceil((total-upfront)/months))+' (chưa tính phí)'},
      invoices:{status:['Chờ lập','Đã lập mẫu','Đã điều chỉnh'][i],text:money(total)+' · Chứng từ minh họa, không có giá trị thanh toán'}
    }[kind]
    return {...record,code:'MẪU-0'+(i+1),offer:o}
  })
}

export function SampleRecords({kind='orders',manage=false,preferred}){
  const {samples,models,user,setAuth}=useStore()
  if(!samples)return null
  if(user&&kind!=='orders')return <SampleServiceDesk key={kind+'-'+manage+'-'+user.id} kind={kind} title={sections[kind]} manage={manage} preferred={preferred}/>
  const choices=models.filter(m=>m.best.sample)
  const offers=[...new Set([choices[0],choices.find(m=>m.brand==='Samsung'),choices.find(m=>m.brand==='Xiaomi')].filter(Boolean).concat(choices))].slice(0,3).map(m=>m.best)
  const rows=examples(offers,kind)
  return <section className="box stack sample-records">
    <h3>{sections[kind]} mô phỏng</h3>
    {kind==='orders'&&<a href="#orders" className="outline">Đăng nhập để xem đơn của bạn</a>}
    {kind!=='orders'&&<button className="outline" onClick={()=>setAuth(true)}>Đăng nhập để gửi yêu cầu mẫu</button>}
    {rows.map(({offer:o,code,text,status})=><a className="sample-line" key={code} href={'#phone/'+o.model+'/'+o.id}>
      <Phone image={o.image}/><div><small>{code} · {status}</small><b>{label(o)}</b><small>{text}</small></div>
    </a>)}
    <small>Dữ liệu minh họa được tách riêng khỏi hồ sơ và doanh thu thật.</small>
  </section>
}

const states={NEW:'Chờ xác nhận',CONFIRMED:'Đã xác nhận',SHIPPING:'Đang giao',READY_FOR_PICKUP:'Sẵn sàng nhận',
  DELIVERED:'Đã giao',CANCELLED:'Đã hủy',UNDELIVERED:'Giao thất bại',EXPIRED:'Hết hạn giữ máy',
  RETURN_REQUESTED:'Chờ tiếp nhận trả hàng',RETURN_RECEIVED:'Đã nhận máy trả',REJECTED:'Từ chối trả hàng',
  REFUNDED:'Đã hoàn tiền mẫu',RESTOCKED:'Đã hoàn tiền và nhập kho mẫu',QUARANTINED:'Đã hoàn tiền · Tách riêng máy trả'}
const actions={CONFIRMED:'Xác nhận đơn mẫu',SHIPPING:'Bắt đầu giao',READY_FOR_PICKUP:'Báo sẵn sàng nhận',
  DELIVERED:'Xác nhận đã giao',CANCELLED:'Hủy đơn mẫu',UNDELIVERED:'Giao thất bại',
  RETURN_REQUESTED:'Yêu cầu trả hàng mẫu',RETURN_RECEIVED:'Tiếp nhận máy trả',REJECTED:'Từ chối trả hàng',
  REFUNDED:'Xác nhận hoàn tiền mẫu',RESTOCKED:'Nhập lại kho mẫu',QUARANTINED:'Tách riêng máy trả'}
const noteLabels={RETURN_REQUESTED:'Lý do trả toàn bộ đơn',RETURN_RECEIVED:'Tình trạng máy khi nhận',
  REJECTED:'Lý do từ chối',REFUNDED:'Ghi chú hoàn tiền mẫu',RESTOCKED:'Kết quả kiểm định tất cả máy',
  QUARANTINED:'Lý do chưa đưa máy vào kho bán'}
const stateName=(o,status)=>o.pickupName&&status==='DELIVERED'?'Đã nhận tại quầy':states[status]
const actionName=(o,status)=>o.pickupName&&status==='DELIVERED'?'Bàn giao máy':actions[status]

export function SharedOrders(props){
  const {samples}=useStore()
  return samples?<TrainingOrders {...props}/>:props.realOrders
}
function TrainingOrders({sales,realOrders,realCount,preferReal}){
  const {samples,refresh,notify}=useStore()
  const [showTrial,switchTab]=useState(!preferReal&&(samples||!realOrders))
  const [orders,reload,error]=useQuery('sample-orders?sales='+sales,samples||showTrial?10000:0)
  const [query,search]=useState(''),[filter,setFilter]=useState('')
  const [confirm,select]=useState(null),[busy,setBusy]=useState(false),[problem,fail]=useState('')
  const pending=orders?.filter(o=>o.status==='NEW').length||0
  async function submit(e){
    e.preventDefault()
    if(busy)return
    setBusy(true)
    try{
      await api('sample-orders/'+confirm.order.code,{status:confirm.status,note:e.currentTarget.elements.note?.value})
      notify('Đã cập nhật '+confirm.order.code)
      refresh()
    }catch(e){fail(e.message)}
    finally{select(null);setBusy(false);reload()}
  }
  const visible=orders?.filter(o=>(!filter||o.status===filter)&&
    normalize([o.code,o.customer,o.pickupName,...o.items.map(l=>l.label)].join(' ')).includes(normalize(query)))
  const showTabs=realOrders&&(samples||orders?.length>0||error)
  return <>
    {showTabs&&<div className="choices sample-tabs">
      <CheckOption active={showTrial} onClick={()=>switchTab(true)}>Đơn mẫu {orders&&'('+orders.length+')'}{sales&&pending>0?' · '+pending+' chờ xác nhận':''}</CheckOption>
      <CheckOption active={!showTrial} onClick={()=>switchTab(false)}>Đơn thật {realCount!=null&&'('+realCount+')'}</CheckOption>
    </div>}
    {realOrders&&(!showTrial||!showTabs)?realOrders:<section className="box stack sample-records shared-orders">
      <div className="row between wraprow"><h2>{sales?'Đơn mẫu của cửa hàng':'Đơn mẫu của tôi'}</h2>
        <button className="icon" aria-label="Tải lại đơn mẫu" onClick={()=>{fail('');reload()}}><RefreshCw size={19}/></button></div>
      <small>{sales?'Chỉ xử lý mô phỏng. Không giao máy hoặc thu tiền.':'Cửa hàng cập nhật trạng thái tại đây. Đơn mẫu không thu tiền hay giao máy.'}</small>
      <div className="row orderfilter">
        <input type="search" placeholder="Tìm mã đơn, tên máy, điểm nhận…" aria-label="Tìm đơn mẫu" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Trạng thái đơn mẫu" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(states).map(([s,title])=><option key={s} value={s}>{s==='DELIVERED'?'Đã giao hoặc nhận tại quầy':title}</option>)}
        </select>
      </div>
      <Fail message={problem||error}/>
      {!orders&&!error&&<Busy/>}
      {visible?.length===0&&<p>{orders.length?'Không tìm thấy đơn mẫu phù hợp.':sales?'Chưa có đơn mẫu từ khách hàng.':'Bạn chưa đặt đơn mẫu nào.'}</p>}
      {visible?.map(o=><article key={o.code} className="stack">
        <div className="row between wraprow"><b>{o.code}</b><span className="badge">{stateName(o,o.status)}</span></div>
        <small>{sales&&o.customer+' · '}{when(o.createdMs)}</small>
        {o.items.map((item,i)=><div className="sample-line" key={i}><Phone image={item.image}/>
          <div><b>{item.label}</b><small>{item.qty} × {money(item.price)}</small></div></div>)}
        <div className="row between wraprow"><b>{o.pickupName||(o.method==='fast'?'Giao nhanh':o.method==='financed'?'Trả góp mẫu · Giao tiêu chuẩn':'Giao tiêu chuẩn')}</b><strong>{money(o.total)}</strong></div>
        {o.expiresMs&&<span>{o.status==='READY_FOR_PICKUP'?'Giữ máy đến':'Hạn chuẩn bị máy'} {when(o.expiresMs)}</span>}
        {o.actions.includes('RETURN_REQUESTED')&&<small>Có thể trả toàn bộ đơn đến {when(o.returnUntilMs)}.</small>}
        {o.returnBlocked&&<small>Đơn đang xử lý bảo hành hoặc hóa đơn mẫu. Hạn yêu cầu trả hàng là {when(o.returnUntilMs)}.</small>}
        {o.events.at(-1)?.note&&<p><b>{o.events.at(-1).actor}</b> · {o.events.at(-1).note}</p>}
        {sales&&o.status==='REFUNDED'&&<small>Đang chờ kiểm định. Chỉ nhập kho nếu tất cả máy đủ điều kiện bán lại.</small>}
        <details><summary>Chi phí và lịch sử đơn</summary>
          <p>Tiền máy {money(o.subtotal)} · Giảm {money(o.discount)} · Phí giao {money(o.shipping)}</p>
          {o.method==='financed'?<p>Đã đối soát mô phỏng · Khi nhận {money(0)}</p>:!o.pickupName&&<p>Cọc mẫu {money(o.deposit)} · Khi nhận {money(o.total-o.deposit)}</p>}
          {o.events.map((ev,i)=><p key={i}>{when(ev.createdMs)} · <b>{stateName(o,ev.status)}</b> · {ev.actor}{ev.note&&' · '+ev.note}</p>)}
        </details>
        {samples&&!sales&&['DELIVERED','REJECTED'].includes(o.status)&&<div className="choices">
          <a className="outline" href={'#sample-orders/invoices/'+o.code}>Hóa đơn mẫu</a>
          <a className="outline" href={'#sample-orders/warranty/'+o.code}>Bảo hành mẫu</a>
        </div>}
        {!!o.actions.length&&<div className="choices">{o.actions.map(s=><button key={s}
          className={['CANCELLED','UNDELIVERED','REJECTED','RETURN_REQUESTED','QUARANTINED'].includes(s)?'outline':'primary'} onClick={()=>{fail('');select({order:o,status:s})}}>
          {actionName(o,s)}</button>)}</div>}
      </article>)}
      {confirm&&<Modal title={actionName(confirm.order,confirm.status)} close={()=>{if(!busy)select(null)}}>
        <form className="stack" onSubmit={submit}><b>{confirm.order.code} · {money(confirm.order.total)}</b>
          <p>Chuyển đơn mẫu sang “{stateName(confirm.order,confirm.status)}”?</p>
          {confirm.status==='REFUNDED'&&<small>Chỉ mô phỏng hoàn tiền. Số máy có thể bán vẫn giữ nguyên.</small>}
          {confirm.status==='RESTOCKED'&&<small>Xác nhận tất cả {sum(confirm.order.items,l=>l.qty)} máy đã được kiểm định và đủ điều kiện bán lại.</small>}
          {noteLabels[confirm.status]&&<label>{noteLabels[confirm.status]}
            <input name="note" required minLength={3} maxLength={300} placeholder="Chỉ dùng thông tin giả lập"/></label>}
          <button className="primary" type="submit" disabled={busy}>Xác nhận</button>
        </form>
      </Modal>}
    </section>}
  </>
}
