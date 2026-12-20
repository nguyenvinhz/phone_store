import {useState} from 'react'
import {FlaskConical,Store,Truck,ArrowRight,CheckCircle2} from 'lucide-react'
import {useStore,useQuery,Phone,Heading,Empty,CheckOption,money,size,sum,go,getLocal,saveLocal} from './ui'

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

const keyFor=user=>'practice-orders-'+(user?.id||'guest')
const label=o=>o.name+' · '+size(o.storage)+' · '+o.color
const stepsFor=pickup=>['Chờ xác nhận','Đã xác nhận',pickup?'Sẵn sàng tại quầy':'Đang giao',pickup?'Đã nhận máy':'Đã giao']

export function SampleCheckout({id,qty}){
  const {cart,changeCart,models,user,preferredStore,notify}=useStore()
  const [policy]=useQuery('store-policy')
  const [method,setMethod]=useState('pickup')
  const [point,choose]=useState(preferredStore?.sample?preferredStore.id:sampleLocations[0].id)
  const [coupon,apply]=useState(true)
  const pickup=method==='pickup',location=sampleLocations.find(p=>p.id===point)
  const offers=models.flatMap(m=>m.offers)
  const lines=(id?[{id,qty}]:cart).map(line=>({...line,offer:offers.find(o=>o.id===line.id&&o.sample)}))
  if(!lines.length||lines.some(l=>!l.offer||!Number.isInteger(l.qty)||l.qty<1||l.qty>Math.min(l.offer.stock,10)))
    return <Empty title="Hãy chọn lại máy để đặt thử"/>
  const subtotal=sum(lines,l=>l.offer.price*l.qty)
  const shipping=method==='fast'?50000:0,discount=coupon&&subtotal>=10000000?200000:0
  const total=subtotal+shipping-discount
  const percent=policy?.depositPercent??10
  const deposit=pickup?0:Math.ceil(total*percent/100)
  function record(){
    const key=keyFor(user)
    const order={code:'MẪU-'+Date.now(),items:lines.map(l=>l.qty+' × '+label(l.offer)),pickup,step:0,
      delivery:pickup?location.name:method==='fast'?'Giao nhanh':'Giao tiêu chuẩn',total,deposit}
    saveLocal(key,[order,...getLocal(key)].slice(0,20))
    if(!id)changeCart([])
    notify('Đã tạo đơn mô phỏng trên trình duyệt này')
    go('sample-orders')
  }
  return <><Heading title="Đặt thử" back={id?'phone/'+lines[0].offer.model+'/'+id:'cart'}/>
    <div className="split"><section className="box stack">
      <h2>Chọn cách nhận máy</h2>
      <div className="choices">{[['pickup','Giữ tại quầy'],['home','Giao tiêu chuẩn'],['fast','Giao nhanh']].map(([key,text])=>
        <CheckOption key={key} active={method===key} onClick={()=>setMethod(key)}>{key==='pickup'?<Store size={17}/>:<Truck size={17}/>}{text}</CheckOption>)}</div>
      {pickup?<><label className="field">Điểm nhận mô phỏng<select value={point} onChange={e=>choose(e.target.value)}>
        {sampleLocations.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
      </select></label><p>{location.address} · {location.hours}</p><small>Giữ máy 24 giờ từ lúc sẵn sàng. Không cần cọc.</small></>:
        <p>{method==='fast'?'Dự kiến 1–2 ngày':'Dự kiến 3–5 ngày'} · Cọc mẫu {percent}%. Không nhập thông tin cá nhân hoặc chuyển tiền.</p>}
      {lines.map(({offer,qty})=><div key={offer.id} className="sample-line"><Phone image={offer.image}/>
        <div><b>{label(offer)}</b><small>{qty} × {money(offer.price)}</small></div></div>)}
    </section>
    <section className="stack box summary"><h2>Chi phí mô phỏng</h2>
      {subtotal>=10000000&&<label className="row"><input type="checkbox" checked={coupon} onChange={e=>apply(e.target.checked)}/>Áp dụng MOBI200</label>}
      {[['Tiền máy',subtotal],['Ưu đãi',-discount],['Vận chuyển',shipping],['Tổng cộng',total],['Cọc mẫu',deposit],['Khi nhận máy',total-deposit]].map(([title,amount])=>
        <div className="row between" key={title}><span>{title}</span><b>{money(amount)}</b></div>)}
      <button className="primary" onClick={record}>Tạo đơn mẫu</button>
      <small>Chỉ lưu trên trình duyệt này. Không trừ kho thật, không gửi yêu cầu thanh toán.</small>
    </section></div></>
}

const sections={orders:'Đơn hàng',warranty:'Bảo hành',trade:'Thu cũ',installments:'Trả góp',invoices:'Hóa đơn'}
export function SampleOrders({initial}){
  const [tab,set]=useState(Object.hasOwn(sections,initial)?initial:'orders')
  return <><Heading title="Hồ sơ mô phỏng"/>
    <div className="choices sample-tabs">{Object.entries(sections).map(([key,text])=>
      <CheckOption key={key} active={tab===key} onClick={()=>set(key)}>{text}</CheckOption>)}</div>
    <SampleRecords key={tab} kind={tab}/>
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

export function SampleRecords({kind='orders'}){
  const {samples,models,user}=useStore()
  const key=keyFor(user)
  const [orders,update]=useState(()=>getLocal(key))
  if(!samples)return null
  const choices=models.filter(m=>m.best.sample)
  const offers=[...new Set([choices[0],choices.find(m=>m.brand==='Samsung'),choices.find(m=>m.brand==='Xiaomi')].filter(Boolean).concat(choices))].slice(0,3).map(m=>m.best)
  const rows=examples(offers,kind)
  function change(order,step){
    const next=orders.map(o=>o.code===order.code?{...o,step}:o)
    update(next);saveLocal(key,next)
  }
  return <section className="box stack sample-records">
    <h3>{sections[kind]} mô phỏng</h3>
    {kind==='orders'&&orders.map(o=><article className="stack" key={o.code}>
      <div className="row between wraprow"><b>{o.code}</b><span className="badge">{o.step<0?'Đã hủy':stepsFor(o.pickup)[o.step]}</span></div>
      {o.items.map((name,i)=><span key={i}>{name}</span>)}
      <small>{o.delivery} · Tổng {money(o.total)} · Cọc mẫu {money(o.deposit)}</small>
      {o.step>=0&&o.step<3&&<div className="choices">
        <button className="outline" onClick={()=>change(o,o.step+1)}><CheckCircle2 size={16}/>Chuyển sang “{stepsFor(o.pickup)[o.step+1]}”</button>
        {o.step===0&&<button className="link" onClick={()=>change(o,-1)}>Hủy đơn mẫu</button>}
      </div>}
    </article>)}
    {rows.map(({offer:o,code,text,status})=><a className="sample-line" key={code} href={'#phone/'+o.model+'/'+o.id}>
      <Phone image={o.image}/><div><small>{code} · {status}</small><b>{label(o)}</b><small>{text}</small></div>
    </a>)}
    <small>Dữ liệu minh họa được tách riêng khỏi hồ sơ và doanh thu thật.</small>
  </section>
}
