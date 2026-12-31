import {useRef,useState} from 'react'
import {SharedOrders} from './samples'
import {PreorderDesk} from './preorders'
import {Store,Package,Plus,RefreshCw,Pencil,Star,ShoppingCart,ShieldCheck,Check,Truck,ClipboardCheck,CheckCircle2,XCircle,RotateCcw,Copy,Clock3,MapPin,Search,FileText,CreditCard,Repeat2} from 'lucide-react'
import {useStore,money,size,go,api,Phone,Modal,Empty,Heading,Fail,Busy,Field,formData,useQuery,normalize,sum,storeTime as date} from './ui'
import {Sale,needsAction,firstOrderDay} from './sales'
import {BranchStock,Replenishment} from './branches'
import {StockList} from './stock'
import {StockSheet,StaffButton} from './operations'
import {BusinessDesk} from './business'
import {WarrantyRequest} from './retail'
import {PickupTicket,holding,expired} from './pickup'

const names={AWAITING_STOCK:'Chờ kiểm hàng',DEPOSIT_READY:'Sẵn sàng đặt cọc',INTERNAL_NEW:'Chờ kiểm tra',INTERNAL_CHECK:'Đang kiểm tra',INTERNAL_DONE:'Đã trả về kho',AWAITING_PAYMENT:'Chờ thanh toán',NEW:'Chờ xác nhận',CONFIRMED:'Đã xác nhận',SHIPPING:'Đang giao',READY_FOR_PICKUP:'Sẵn sàng nhận tại cửa hàng',DELIVERED:'Đã giao',CANCEL_REQUESTED:'Chờ hoàn cọc',CANCELLED:'Đã hủy',UNDELIVERED:'Giao thất bại',RETURN_REQUESTED:'Yêu cầu trả hàng',REFUNDED:'Đã hoàn tiền',REJECTED:'Từ chối trả hàng'}
const pickupNames={DELIVERED:'Đã nhận tại cửa hàng',UNDELIVERED:'Khách không đến nhận'}
const stateTitle=(status,pickup,deposit)=>deposit&&status==='AWAITING_PAYMENT'?'Chờ đặt cọc':pickup&&pickupNames[status]||names[status]
function actionTitle(status,online,pickup,deposit){
  if(status==='DELIVERED'&&deposit)return 'Đã giao và thu phần còn lại'
  if(status==='DELIVERED')return pickup?(online?'Xác nhận đã bàn giao máy':'Đã bàn giao và thu tiền'):online?'Đã giao hàng':actions.DELIVERED
  if(status==='UNDELIVERED'&&pickup)return 'Kết thúc giữ hàng do khách không đến'
  return actions[status]
}
const actions={DEPOSIT_READY:'Xác nhận đủ máy và mở cọc',INTERNAL_CHECK:'Nhận kiểm hàng',INTERNAL_DONE:'Hoàn tất và trả về kho',CONFIRMED:'Xác nhận đơn',SHIPPING:'Bắt đầu giao',READY_FOR_PICKUP:'Báo sẵn sàng nhận',DELIVERED:'Đã giao và thu COD',CANCEL_REQUESTED:'Yêu cầu hủy và hoàn cọc',CANCELLED:'Hủy đơn',UNDELIVERED:'Đã nhận lại hàng giao thất bại',RETURN_REQUESTED:'Yêu cầu trả hàng',REFUNDED:'Đã nhận hàng và hoàn tiền',REJECTED:'Từ chối trả hàng'}
const next={AWAITING_STOCK:['DEPOSIT_READY','CANCELLED'],DEPOSIT_READY:['CANCELLED'],INTERNAL_NEW:['INTERNAL_CHECK','CANCELLED'],INTERNAL_CHECK:['INTERNAL_DONE','CANCELLED'],NEW:['CONFIRMED','CANCELLED'],CONFIRMED:['SHIPPING','CANCELLED'],SHIPPING:['DELIVERED','UNDELIVERED'],RETURN_REQUESTED:['REFUNDED','REJECTED']}
const pickupNext={CONFIRMED:['READY_FOR_PICKUP','CANCELLED'],READY_FOR_PICKUP:['DELIVERED','UNDELIVERED','CANCELLED']}
function Handover({order,preparing,confirming}){
  const collect=order.payment==='COD'||order.payment==='DEPOSIT_PAID'
  return <div className="stack handoff">
    <div className="dispatch-to">
      <b>{order.recipient} · {order.phone}</b>
      <p>{order.pickupName||order.carrier||(order.shipping?'Giao nhanh':'Giao tiêu chuẩn')} · {order.address}</p>
      {order.note&&<p>Ghi chú · {order.note}</p>}
      {order.staffNotes?.[0]&&<p>Ghi chú nội bộ · {order.staffNotes[0].body}</p>}
    </div>
    {order.items.map(l=><div className="row" key={l.offer}>
      <Phone offer={l}/><span>{l.label} <b>× {l.qty}</b></span>
    </div>)}
    {confirming?<><div className="row between wraprow"><b>{order.pickupName?'Thu tại quầy':'Thu khi giao máy'}</b><strong>{money(collect?order.balance:0)}</strong></div>
      <p>Kiểm tra thông tin người nhận và từng phiên bản trước khi xác nhận.{!!order.holdsStock&&' Kho đã trừ số máy này.'}</p>
    </>:preparing?<><p>Đối chiếu màu, dung lượng và số lượng trước khi báo khách đến nhận.
      {holding(order)&&' Từ lúc báo sẵn sàng, cửa hàng giữ máy trong 24 giờ.'}</p>
      {!!order.appointment&&<Field name="reason" label="Địa chỉ quầy nhận máy đã hẹn với khách" minLength={12} maxLength={250}/>}
    </>:<>
      <div className="row between wraprow"><b>{order.pickupName?'Thu tại quầy':'Thu khi giao máy'}</b><strong>{money(collect?order.balance:0)}</strong></div>
      <p>{collect&&order.balance>0?'Chỉ xác nhận sau khi đã bàn giao đủ máy và thu đúng số tiền trên.':'Đơn đã thanh toán đủ. Xác nhận khi đã bàn giao máy.'}</p>
    </>}
  </div>
}
function PackingList({order}){
  const [inHouse,choose]=useState(true)
  const [packed,mark]=useState([])
  const due=order.payment==='COD'||order.payment==='DEPOSIT_PAID'?order.balance:0
  return <div className="stack handoff">
    <div className="dispatch-to">
      <b><MapPin size={17}/> {order.recipient} · {order.phone}</b>
      <p>{order.address}</p>{order.note&&<p>Ghi chú · {order.note}</p>}
      <span>{order.shipping?'Giao nhanh':'Tiêu chuẩn'} · Thu khi giao <b>{money(due)}</b></span>
    </div>
    <fieldset><legend>Đã đóng gói đúng phiên bản và số lượng ({packed.length}/{order.items.length})</legend>
      {order.items.map(l=><label className="row" key={l.offer}>
        <input name="packed" type="checkbox" value={l.offer} required checked={packed.includes(l.offer)}
          onChange={e=>mark(e.target.checked?[...packed,l.offer]:packed.filter(id=>id!==l.offer))}/>
        <Phone offer={l}/><span>{l.label} <b>× {l.qty}</b></span>
      </label>)}
    </fieldset>
    <fieldset><legend>Hình thức bàn giao</legend>
      <div className="row wraprow">
        <label className="row"><input type="radio" name="delivery" value="inHouse" checked={inHouse} onChange={()=>choose(true)}/>MobiGo tự giao</label>
        <label className="row"><input type="radio" name="delivery" value="partner" checked={!inHouse} onChange={()=>choose(false)}/>Đối tác vận chuyển</label>
      </div>
    </fieldset>
    {inHouse?<small>Dùng mã đơn hàng làm mã giao hàng của MobiGo.</small>:<>
      <Field name="carrier" label="Đơn vị vận chuyển" list="shipping-carriers" placeholder="GHN, GHTK hoặc hãng khác" minLength={2} maxLength={64}/>
      <datalist id="shipping-carriers"><option value="GHN"/><option value="GHTK"/></datalist>
      <Field name="tracking" label="Mã vận đơn" minLength={3} maxLength={48}/>
      <small>Khách xem được tên đơn vị và mã vận đơn. Không nhập thông tin cá nhân của tài xế.</small>
    </>}
  </div>
}
function OrderDialog({data,close,done}){
  const {code,status,item,refundDue,total}=data
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const reason=['CANCELLED','CANCEL_REQUESTED','RETURN_REQUESTED','REJECTED','REFUNDED','UNDELIVERED'].includes(status)
  const dispatch=status==='SHIPPING'&&!data.trial
  async function submit(e){
    e.preventDefault()
    const values=formData(e)
    if(busy)return
    const shipment=dispatch?{inHouse:values.delivery==='inHouse',carrier:values.carrier,tracking:values.tracking,
      packed:new FormData(e.currentTarget).getAll('packed').map(Number)}:null
    setBusy(true)
    try{
      if(item) await api('orders/'+code+'/reviews',{...values,offer:item.offer,rating:+values.rating})
      else await api('orders/'+code,dispatch?{status,dispatch:shipment}:{status,...values})
      done()
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  const trialPay=data.trial&&['AWAITING_PAYMENT','NEW'].includes(status)
  return <Modal title={dispatch?'Đóng gói và bàn giao':trialPay?(status==='NEW'?'Xác nhận cọc thử':'Mở phiên cọc thử'):item?'Đánh giá sản phẩm':data.refundDue&&data.deposit?'Ghi nhận đã hoàn cọc':actionTitle(status,data.online,data.pickup,data.deposit)} close={close} wide={dispatch}>
    <form className="stack" onSubmit={submit}>
      <b>{item?.label||code}</b>
      {data.trial&&<p className="hint">Đơn thử nghiệm · Thay đổi sẽ hiển thị trong tài khoản khách. Không thu tiền hoặc giao máy thực tế.</p>}
      {item?<><label className="field">Số sao<select name="rating">{[5,4,3,2,1].map(x=><option value={x} key={x}>{x} sao</option>)}</select></label>
        <Field label="Nhận xét" name="body" minLength="3" maxLength="500"/></>:
        dispatch?<PackingList order={data.order}/>:
        !data.trial&&['CONFIRMED','READY_FOR_PICKUP','DELIVERED'].includes(status)?<Handover order={data.order} preparing={status==='READY_FOR_PICKUP'} confirming={status==='CONFIRMED'}/>:
        data.earlyCancel?<><p>Hủy toàn bộ đơn này và trả máy về kho?</p>
          <Field label="Lý do hủy (tùy chọn)" name="reason" required={false} maxLength={300}/></>:
        trialPay?<p>{status==='NEW'?'Xác nhận cọc thử '+money(data.deposit)+' để nhân viên tiếp tục xử lý đơn?':'Mở phiên cọc thử trong 15 phút? Hết hạn, hệ thống sẽ trả máy về kho.'}</p>:
        data.trial&&status!=='READY_FOR_PICKUP'?<>
          <p>Chuyển đơn sang “{stateTitle(status,data.pickup,data.deposit)}”?</p>
          {reason&&<Field name="reason" label="Lý do xử lý" minLength={3} maxLength={300}/>}
        </>:
        status==='DEPOSIT_READY'?<><p>Đã kiểm tra đủ máy đúng màu và dung lượng cho đơn này? Khách sẽ có 24 giờ để mở phiên đặt cọc {money(data.deposit)} qua payOS.</p>
          <label className="row"><input type="checkbox" required/>Đã kiểm tra máy và có thể giao hàng</label></>:
        status==='READY_FOR_PICKUP'&&data.appointment?<><p>Khách sẽ thấy địa chỉ này trong đơn và có 24 giờ để nhận máy.</p>
          <Field name="reason" label="Địa chỉ quầy nhận máy đã hẹn với khách" minLength={12} maxLength={250}/></>:
        refundDue&&status==='REFUNDED'?<>
          <p>{data.installment?'Đối soát hoàn tiền với đối tác trả góp trước khi ghi nhận. ':''}Chỉ ghi nhận sau khi đã đối soát hoàn {money(total)} cho đơn này.</p>
          <Field label="Mã đối soát nội bộ" name="reason" minLength="3" maxLength="64" pattern="[a-zA-Z0-9][a-zA-Z0-9_.\/\-]{2,63}"/>
          <small>Mã sẽ hiện trong lịch sử đơn. Không nhập thông tin ngân hàng hoặc thông tin cá nhân.</small>
        </>:status==='RETURN_REQUESTED'?<>
          <p>Yêu cầu trả hàng áp dụng cho toàn bộ đơn. Bạn có thể theo dõi phản hồi trong lịch sử đơn.</p>
          <label className="field">Lý do trả hàng
            <textarea name="reason" required minLength={3} maxLength={300} rows={4} placeholder="Mô tả vấn đề và tình trạng máy khi nhận hàng"/>
            <small>Không ghi thông tin tài khoản ngân hàng.</small>
          </label>
        </>:reason?<><p>{status==='REFUNDED'?'Chỉ xác nhận sau khi đã hoàn '+money(total)+' ngoài hệ thống. Máy trả về cần kiểm tra trước khi nhập lại kho.':'Thao tác áp dụng cho toàn bộ đơn hàng.'}</p>
          <Field label={status==='REFUNDED'?'Mã đối soát hoàn tiền':'Lý do'} name="reason" minLength="3" maxLength="300"/></>:<p>Bạn xác nhận chuyển đơn hàng sang trạng thái “{stateTitle(status,data.pickup,data.deposit)}”?</p>}
      <Fail message={error}/><button className="primary" disabled={busy}>{dispatch?'Xác nhận bàn giao':'Xác nhận'}</button>
    </form></Modal>
}
function OrderTrack({order:o,pickup}){
  const steps=[
    ['NEW','Đặt hàng',Package],
    ['CONFIRMED','Xác nhận',ClipboardCheck],
    pickup?['READY_FOR_PICKUP','Sẵn sàng',Store]:['SHIPPING','Vận chuyển',Truck],
    ['DELIVERED','Nhận máy',CheckCircle2]
  ]
  const stopped=['CANCELLED','UNDELIVERED','CANCEL_REQUESTED','REJECTED'].includes(o.status)
  const statusIndex=steps.findIndex(([status])=>status===o.status)
  let current=statusIndex
  if(['AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT'].includes(o.status)){
    current=0
    steps[0][1]=o.status==='AWAITING_STOCK'?'Kiểm hàng':o.deposit?'Đặt cọc':'Thanh toán'
  }else if(statusIndex<0){
    // Cancellations, failed deliveries and returns follow the recorded path only.
    const history=new Set(o.events.map(e=>e.status))
    const reached=steps.filter(([s])=>history.has(s))
    steps.splice(0,steps.length,...reached.slice(-3))
    if(!steps.length)steps.push(['CREATED','Tạo đơn',Package])
    current=steps.length
    steps.push([o.status,stateTitle(o.status,pickup,o.deposit),stopped?XCircle:RotateCcw])
  }
  return <ol className={'order-track'+(stopped?' stopped':'')} aria-label="Tiến trình đơn hàng">
    {steps.map(([id,label,Icon],i)=><li key={id} data-reached={i<=current} aria-current={i===current?'step':undefined}>
      <span aria-hidden="true">{i<current?<Check size={17}/>:<Icon size={17}/>}</span>{label}
    </li>)}
  </ol>
}
const queues=[
  ['waiting','Chờ xử lý',Clock3,['NEW','AWAITING_STOCK','DEPOSIT_READY','AWAITING_PAYMENT','INTERNAL_NEW']],
  ['packing','Chuẩn bị hàng',Package,['CONFIRMED','INTERNAL_CHECK']],
  ['transit','Giao & nhận',Truck,['SHIPPING','READY_FOR_PICKUP']],
  ['complete','Đã nhận máy',CheckCircle2,['DELIVERED','INTERNAL_DONE']],
  ['issues','Hủy & trả hàng',RotateCcw,['CANCELLED','CANCEL_REQUESTED','UNDELIVERED','RETURN_REQUESTED','REFUNDED','REJECTED']]
]
function SalesSummary({orders}){
  const real=orders.filter(o=>!o.isTrial&&!o.isInternal)
  const collectable=real.filter(o=>['COD','DEPOSIT_PAID'].includes(o.payment))
  const collected=collectable.filter(o=>['DELIVERED','REJECTED','RETURN_REQUESTED'].includes(o.status))
  const outstanding=collectable.filter(o=>['SHIPPING','READY_FOR_PICKUP'].includes(o.status)&&!expired(o))
  const refunds=real.filter(o=>o.refundDue)
  return <dl className="sales-summary" aria-label="Số liệu thu hộ theo bộ lọc, loại trừ đơn thử nghiệm và nội bộ">
    <div><dt>Đã thu khi giao máy</dt><dd>{money(sum(collected,o=>o.balance??o.total))}</dd></div>
    <div><dt>Chờ thu khi giao máy</dt><dd>{money(sum(outstanding,o=>o.balance??o.total))}</dd></div>
    <div><dt>Chờ đối soát hoàn tiền</dt><dd>{money(sum(refunds,o=>o.refundAmount??o.total))}</dd></div>
  </dl>
}
function Shipment({order:o,sales,reload}){
  const [syncing,wait]=useState(false)
  const [problem,fail]=useState('')
  async function sync(){
    wait(true);fail('')
    try{await api('orders/'+o.code+'/carrier',{});reload();notify('Đã cập nhật thông tin từ hãng')}
    catch(err){fail(err.message)}
    finally{wait(false)}
  }
  const {notify}=useStore()
  const confirmed=o.events.find(e=>e.status==='CONFIRMED')
  const moving=['CONFIRMED','SHIPPING'].includes(o.status)
  if(!o.tracking&&!moving)return null
  const start=Number(confirmed?.createdMs)
  const format=days=>new Date(start+days*86400000).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',timeZone:'Asia/Ho_Chi_Minh'})
  async function copy(){
    try{await navigator.clipboard.writeText(o.tracking);notify('Đã sao chép mã vận đơn')}
    catch{notify('Hãy chọn mã vận đơn để sao chép thủ công.')}
  }
  return <div className="shipment row">
    <Truck size={22}/>
    <div>
      <b>{o.carrier|| (o.status==='CONFIRMED'?'Đang chuẩn bị hàng':'Đang vận chuyển')}</b>
      {o.tracking&&<span> · Mã vận đơn <b>{o.tracking}</b></span>}
      {o.dispatchedMs&&<small>Bàn giao lúc {date(Number(o.dispatchedMs))}</small>}
      {o.carrierStatus&&<small><b>{o.carrier} · {o.carrierStatus}</b> · {date(Number(o.carrierEventMs))}</small>}
      {sales&&o.canProcess&&o.canSync===false&&<small>Chưa kết nối API {o.carrier}. Đối chiếu vận đơn với hãng trước khi xác nhận.</small>}
      {sales&&o.canProcess&&o.canSync&&<>
        <button className="link carrier-sync" disabled={syncing} onClick={sync}><RefreshCw size={15}/>{syncing?'Đang tra cứu…':'Đồng bộ vận đơn'}</button>
        {o.carrierCheckedMs&&<small>Đã tra cứu lúc {date(Number(o.carrierCheckedMs))}. Kiểm tra tiền thu hoặc máy trả trước khi chốt đơn.</small>}
        <Fail message={problem}/>
      </>}
      {moving&&!!start&&!o.carrierStatus&&<small>Dự kiến nhận {o.shipping?format(1)+' – '+format(2):format(3)+' – '+format(5)} · {o.shipping?'Giao nhanh':'Giao tiêu chuẩn'}</small>}
    </div>
    {o.tracking&&<button className="icon" aria-label="Sao chép mã vận đơn" onClick={copy}><Copy size={18}/></button>}
  </div>
}
export function Orders({sales=false,initialCode='',heldOffer=0}){
  const {refresh,notify,cart,changeCart,user,store}=useStore()
  const [orders,reload,error]=useQuery('orders?sales='+sales,8000)
  const [filter,set]=useState(''),[modal,open]=useState(null),[query,search]=useState(initialCode)
  const [paying,setPaying]=useState(false),[reordering,setReordering]=useState(false)
  const [method,chooseMethod]=useState('')
  const [queue,chooseQueue]=useState('')
  const [actionable,onlyActions]=useState(false),[sort,sortBy]=useState('new'),[payment,payFilter]=useState('')
  const [days,period]=useState(0)
  const pending=orders?.some(o=>!o.isTrial&&o.payment==='PENDING'&&!o.priorPayment)
  async function resume(order){
    setPaying(true)
    try{const {url}=await api('payos/'+order+'/link',{}); location.assign(url)}
    catch(err){notify(err.message);reload();setPaying(false)}
  }
  async function buyAgain(order){
    setReordering(true)
    try{
      const current=await refresh()
      if(!current)return
      const next=new Map(cart.map(line=>[line.id,line]))
      const offers=new Map(current.offers.map(o=>[o.id,o]))
      let added=0,requested=0
      for(const item of order.items){
        requested+=item.qty
        const offer=offers.get(item.offer),old=next.get(item.offer)?.qty||0
        if(!offer||(!old&&next.size>=40))continue
        const quantity=Math.min(item.qty,Math.min(10,offer.stock)-old)
        if(quantity<=0)continue
        next.set(item.offer,{id:item.offer,qty:old+quantity,label:item.label})
        added+=quantity
      }
      if(!added){notify('Giỏ đã đủ số lượng hoặc các phiên bản đã hết hàng.');return}
      changeCart([...next.values()])
      go('cart')
      notify(`Đã thêm ${added}/${requested} máy vào giỏ theo tồn kho hiện tại`)
    }finally{setReordering(false)}
  }
  if(error&&!orders)return <Empty title={error} label="Tải lại" action={()=>location.reload()}/>
  if(!orders)return <Busy/>
  const channel=o=>o.isInternal?'internal':o.pickupName?'pickup':'delivery'
  const term=normalize(query)
  const since=days?firstOrderDay(days):0
  const scoped=orders.filter(o=>(!days||o.createdMs>=since)&&(!payment||payment===o.payment)&&
    (!heldOffer||o.holdsStock&&o.items.some(i=>i.offer===heldOffer))&&
    (sales&&/^#\d+$/.test(term)?o.items.some(i=>i.offer===Number(term.slice(1))):
      normalize([o.code,o.phone,o.recipient,o.pickupName,o.address,o.carrier,o.tracking,...o.items.map(i=>i.label)].join(' ')).includes(term)))
  const stages=queues.find(([key])=>key===queue)?.[3]
  const inStage=o=>(!stages||stages.includes(o.status))&&
    (!filter||filter===o.status||(filter==='REFUND_DUE'&&o.refundDue)||(filter==='PICKUP_HOLD'&&holding(o)&&!expired(o)))
  const inChannel=o=>!method||method===channel(o)
  const forStaff=o=>!actionable||needsAction(o)
  const matched=scoped.filter(o=>inChannel(o)&&forStaff(o))
  const channels=sales?scoped.filter(o=>inStage(o)&&forStaff(o)):orders
  const visible=matched.filter(inStage)
  if(filter==='PICKUP_HOLD')visible.sort((a,b)=>a.pickupExpires-b.pickupExpires)
  else if(sort==='old')visible.sort((a,b)=>a.createdMs-b.createdMs)
  else if(sort==='total')visible.sort((a,b)=>b.total-a.total)
  function clearFilters(){
    if(heldOffer){go('sales');return}
    onlyActions(false);sortBy('new');payFilter('');period(0)
    if(initialCode){go('orders');return}
    set('');search('');chooseMethod('');chooseQueue('')
  }
  return <><Heading title={sales?'Đơn bán':'Đơn hàng của tôi'} back={sales&&user.role==='ADMIN'?'management':'home'}>
      {!sales&&<a className="outline order-warranty" href="#warranty" aria-label="Hồ sơ bảo hành"><ShieldCheck size={18}/><span>Hồ sơ bảo hành</span></a>}
    </Heading>
    {(store?.preorders||store?.stockSales)&&<PreorderDesk sales={sales}/>}
    <SharedOrders sales={sales} preferReal={!!heldOffer} realCount={orders.length} realOrders={<div className={'stack order-desk'+(sales?' selling':'')}>
      <div className="row between order-list-heading"><b>{orders.filter(o=>o.payment!=='INTERNAL').length} đơn hàng{sales&&orders.some(o=>o.payment==='INTERNAL')&&' · '+orders.filter(o=>o.payment==='INTERNAL').length+' đơn nội bộ'}</b>
        {sales&&<select className="sale-period" aria-label="Ngày đặt" value={days} onChange={e=>period(Number(e.target.value))}>
          <option value="0">Mọi ngày đặt</option><option value="1">Đặt hôm nay</option>
          <option value="7">7 ngày qua</option><option value="30">30 ngày qua</option>
        </select>}
        <button className="icon" aria-label="Tải lại" onClick={reload}><RefreshCw/></button></div>
      {sales&&<SalesSummary orders={visible}/>}
      {!!heldOffer&&<div className="hint">Đơn đang giữ máy #{heldOffer} · {sum(visible,o=>sum(o.items,i=>i.offer===heldOffer?i.qty:0))} máy trong kết quả</div>}
      <div className="order-queues" role="group" aria-label="Lọc theo tiến trình">
        {queues.map(([key,label,Icon,statuses])=><button key={key} aria-pressed={key===queue}
          onClick={()=>{chooseQueue(queue===key?'':key);set('')}}>
          <Icon size={19}/><span>{sales&&key==='waiting'?'Đang chờ':label}</span><b>{matched.filter(o=>statuses.includes(o.status)).length}</b>
        </button>)}
      </div>
      {error&&<p role="status" className="hint">Chưa cập nhật được đơn hàng. Đang hiển thị dữ liệu lần trước.</p>}
      {pending&&!sales&&<p role="status" className="hint">Đang chờ xác nhận từ payOS. Nếu đã chuyển tiền, vui lòng đợi cập nhật và không thanh toán lại.</p>}
      <div className="order-list-heading stack order-methods">
        <div className="row wraprow" role="group" aria-label="Cách nhận đơn">
          {sales&&<button className="choice work-due" aria-pressed={actionable} onClick={()=>onlyActions(!actionable)}>
            <ClipboardCheck size={17}/>Cần xử lý · {scoped.filter(o=>inStage(o)&&inChannel(o)&&needsAction(o)).length}
          </button>}
          {[['','Tất cả'],['pickup','Tại cửa hàng'],['delivery','Giao tận nhà'],...(sales&&orders.some(o=>o.isInternal)?[['internal','Nội bộ']]:[])].map(([id,label])=>
            <button key={id} className={'choice'+(id===method?' selected':'')} aria-pressed={method===id} onClick={()=>chooseMethod(id)}>
              {label} · {channels.filter(o=>!id||channel(o)===id).length}
            </button>)}
        </div>
        {orders.some(o=>o.isTrial)&&<p>Đơn có nhãn “Thử nghiệm” dùng chung tồn kho. Không thu tiền, liên hệ người nhận hay giao máy thực tế.</p>}
      </div>
      <div className="row orderfilter"><div className="desk-search"><Search size={18}/><input type="search" aria-label="Tìm đơn hàng"
        placeholder={sales?'Mã đơn hoặc SĐT':'Mã đơn hoặc tên máy'}
        title={sales?'Tìm theo mã đơn, số điện thoại, vận đơn, tên máy hoặc #mã phiên bản':undefined}
        value={query} onChange={e=>search(e.target.value)}/></div>
        <select aria-label="Trạng thái" value={filter} onChange={e=>{set(e.target.value);chooseQueue('')}}><option value="">Tất cả trạng thái</option>
        <option value="PICKUP_HOLD">Giữ tại quầy · Gần hết hạn trước</option>
        <option value="REFUND_DUE">Cần đối soát hoàn tiền</option>
        {Object.entries(names).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
        {sales&&<>
          <select aria-label="Thanh toán" value={payment} onChange={e=>payFilter(e.target.value)}>
            <option value="">Mọi thanh toán</option>
            {Object.entries({COD:'Trả khi nhận máy',PAID:'Đã thanh toán',DEPOSIT_PAID:'Đã đặt cọc',INSTALLMENT:'Trả góp',RESERVED:'Chưa mở cọc',PENDING:'Chờ thanh toán',CANCELLED:'Đã hủy thanh toán',INTERNAL:'Nội bộ'}).map(([id,label])=>
              orders.some(o=>o.payment===id)&&<option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Sắp xếp đơn" disabled={filter==='PICKUP_HOLD'} value={filter==='PICKUP_HOLD'?'deadline':sort} onChange={e=>sortBy(e.target.value)}>
            {filter==='PICKUP_HOLD'&&<option value="deadline">Gần hết hạn trước</option>}
            <option value="new">Mới nhất</option><option value="old">Cũ nhất</option><option value="total">Giá trị cao nhất</option>
          </select>
        </>}
      </div>
      {!!(method||filter||query||queue||actionable||sort!=='new'||payment||heldOffer||days)&&<div className="order-list-heading row between"><small role="status">{visible.length} đơn phù hợp</small>
        <button className="link" onClick={clearFilters}>Xóa bộ lọc</button></div>}
      {!visible.length&&<Empty title={orders.length?'Chưa có đơn phù hợp':sales?'Chưa có đơn bán':'Chưa có đơn hàng'}
        label={orders.length?'Hiện tất cả đơn':sales?'Tải lại đơn':'Khám phá điện thoại'} action={orders.length?clearFilters:sales?reload:undefined}/>}
      {visible.map(o=>{
        const pickup=!!o.pickupName,trial=!!o.isTrial
        const deposit=Number(o.deposit)||0
        const internal=o.payment==='INTERNAL',reserved=o.payment==='RESERVED'
        const canCancel=['NEW','AWAITING_STOCK','DEPOSIT_READY'].includes(o.status)||pickup&&o.status==='READY_FOR_PICKUP'
        const canReturn=o.status==='DELIVERED'&&+o.returnable&&!+o.openWarranty
        let steps=sales?(pickup&&pickupNext[o.status]||next[o.status]||[]):canCancel?['CANCELLED']:canReturn?['RETURN_REQUESTED']:[]
        const online=!reserved&&!internal&&o.payment!=='COD',installment=o.payment==='INSTALLMENT'
        if(sales&&o.canProcess===false)steps=[]
        if(sales&&o.canRecordRefund)steps=['REFUNDED']
        if(online)steps=steps.filter(s=>s!=='CANCELLED')
        if(trial&&o.status==='AWAITING_PAYMENT'&&(!sales||o.canProcess))steps=['CANCELLED']
        if(o.payment==='DEPOSIT_PAID'&&['NEW','CONFIRMED'].includes(o.status)&&(!sales||o.canProcess!==false))
          steps=[...steps,'CANCEL_REQUESTED']
        if(expired(o))steps=[]
        const method=reserved?'Chưa thu tiền · Tổng đơn':deposit?(o.status==='REFUNDED'?'Đã ghi nhận hoàn tiền':o.payment==='DEPOSIT_PAID'?'Đã cọc '+money(o.depositPaid):
          o.payment==='PENDING'?'Chờ đặt cọc '+money(deposit):'Đặt cọc · Đã hủy'):
          installment?(o.status==='REFUNDED'?'Trả góp · Đã ghi nhận hoàn':'Trả góp · Đã đối soát'):
          !online?(pickup?'Thanh toán tại cửa hàng':'COD'):o.status==='REFUNDED'?'payOS · Đã hoàn tiền':o.payment==='PAID'?'payOS · Đã thanh toán':o.payment==='PENDING'?'payOS · Chưa thanh toán':'payOS · Đã hủy'
        const actionButtons=steps.map((s,i)=><button key={s} className={i||!sales?'outline':'primary'} onClick={()=>open({status:s,code:o.code,online,pickup,installment,trial,
              order:o,earlyCancel:!sales&&s==='CANCELLED'&&['NEW','AWAITING_STOCK','DEPOSIT_READY'].includes(o.status),
              appointment:!!o.appointment,deposit,balance:o.balance,refundDue:o.refundDue,total:o.refundAmount??o.total})}>
              {o.refundDue&&deposit&&s==='REFUNDED'?'Ghi nhận đã hoàn cọc':actionTitle(s,online,pickup,deposit)}</button>)
        const details=<>
            <p>{o.recipient}{o.phone&&' · '+o.phone}{!pickup&&' · '+o.address}</p>
            {o.note&&<p>Ghi chú · {o.note}</p>}
            {!internal&&<p>{pickup?'Nhận tại cửa hàng':o.shipping?'Giao nhanh':'Tiêu chuẩn'} · {money(o.shipping)} &nbsp; Giảm giá · {money(o.discount)}</p>}
            <ol className="order-history">{o.events.map((ev,i)=><li key={i}><small>{date(ev.createdMs??ev.created)}</small>
              <b>{stateTitle(ev.status,pickup,deposit)}</b>{ev.reason&&<p>{ev.reason}</p>}</li>)}</ol>
        </>
        const alerts=<>
          {internal&&<p className="hint">Kiểm hàng đầu kỳ · Đã tách máy khỏi tồn bán. Không thu tiền. Hoàn tất hoặc hủy để trả máy về kho.</p>}
          {reserved&&<div className="hint stack"><b>Tiền cọc {money(deposit)} · Trả khi nhận {money(o.balance-deposit)}</b>
            <span>{o.status==='AWAITING_STOCK'?'Đã giữ hàng. Cửa hàng kiểm tra máy trước khi mở cọc.':trial?'Đã kiểm tra máy. Khách có thể mở phiên cọc thử.':'Đã kiểm tra máy. Khách có thể mở phiên cọc 15 phút qua payOS.'}</span>
            <small>Giữ đến {date(Number(o.pickupExpires))}</small>
          </div>}
          {o.refundDue&&<p className="hint">Cửa hàng cần đối soát khoản hoàn {money(o.refundAmount??o.total)} cho đơn này.</p>}
          {o.payment==='DEPOSIT_PAID'&&!['DELIVERED','REFUNDED','UNDELIVERED','CANCEL_REQUESTED','RETURN_REQUESTED','REJECTED'].includes(o.status)&&
            <p className="hint">Còn thanh toán {money(o.balance)} khi nhận máy.</p>}
          {sales&&trial&&o.status==='AWAITING_PAYMENT'&&<small>Hết hạn {date(Number(o.pickupExpires))}</small>}
        </>
        const shipment=!pickup&&!internal&&!trial&&<Shipment order={o} sales={sales} reload={reload}/>
        if(sales)return <Sale key={o.code} order={o} state={stateTitle(o.status,pickup,deposit)} method={method}
          actions={actionButtons} reload={reload} shipment={shipment} alerts={alerts} details={details}/>
        return <article className="box stack order" key={o.code} data-state={o.status}>
          <div className="row wraprow order-title"><h3 className="row">{pickup?<Store/>:<Package/>}{internal&&'Nội bộ · '}{o.code}</h3>
            <small>{date(o.createdMs??o.created)}</small><span className="badge">{stateTitle(o.status,pickup,deposit)}</span>
            {trial&&<span className="trial-tag">Thử nghiệm{!!o.allocated&&(+o.received?' · Đã xuất kho':' · Đã giữ kho')}</span>}
          </div>
          {!sales&&!internal&&<OrderTrack order={o} pickup={pickup}/>}
          {shipment}
          {alerts}
          {pickup&&<PickupTicket order={o}/>}
          {o.items.map(l=><div className="cartline" key={l.offer}><Phone offer={l}/><div className="lineinfo">
            <b>{l.label}</b><small>{internal?l.qty+' máy':l.qty+' × '+money(l.price)}</small></div>
            {!trial&&!sales&&+o.received===1&&<div className="row wraprow">
              {l.rating?<span>{l.rating} ★</span>:<button className="outline" onClick={()=>open({code:o.code,item:l})}><Star size={15}/>Đánh giá</button>}
              {['DELIVERED','REJECTED'].includes(o.status)&&<button className="outline"
                onClick={()=>open({code:o.code,item:l,warranty:true})}><ShieldCheck size={15}/>Yêu cầu bảo hành</button>}
            </div>}
          </div>)}
          {!sales&&o.status==='DELIVERED'&&<p className="after-sale">{+o.returnable?<>{!!+o.openWarranty&&<>
            Đơn có <a className="link" href="#warranty">hồ sơ bảo hành</a> đang xử lý. Cần đóng hồ sơ trước khi yêu cầu trả hàng.{' '}</>}
            Hạn yêu cầu trả toàn bộ đơn là {o.returnUntilMs?date(Number(o.returnUntilMs)):'7 ngày sau khi nhận máy'}.
          </>:'Đã hết thời hạn yêu cầu trả hàng 7 ngày.'}</p>}
          {!sales&&o.status==='RETURN_REQUESTED'&&<p className="after-sale">Cửa hàng đang xử lý yêu cầu trả hàng. Bạn có thể theo dõi kết quả tại đây.</p>}
          <details><summary>Chi tiết và lịch sử đơn</summary>
            {details}
          </details>
          <div className="row between wraprow"><div>{internal?'Luân chuyển nội bộ':<>{method} <strong>{money(o.total)}</strong></>}</div><div className="row wraprow">
            {!sales&&!!o.priorPayment&&<small>Phiên cũ đã đóng. Nếu đã chuyển tiền, vui lòng liên hệ cửa hàng.</small>}
            {trial&&!sales&&['DEPOSIT_READY','AWAITING_PAYMENT'].includes(o.status)&&<button className="primary"
              onClick={()=>open({code:o.code,status:o.status==='DEPOSIT_READY'?'AWAITING_PAYMENT':'NEW',trial,deposit})}>
              {o.status==='DEPOSIT_READY'?'Mở phiên cọc thử':'Xác nhận cọc thử'} · {money(deposit)}</button>}
            {trial&&o.status==='AWAITING_PAYMENT'&&<small>Hết hạn {date(Number(o.pickupExpires))}</small>}
            {!trial&&!sales&&o.status==='DEPOSIT_READY'&&<button className="primary" disabled={paying} onClick={()=>resume(o.code)}>Đặt cọc qua payOS · {money(deposit)}</button>}
            {!trial&&!sales&&!o.priorPayment&&o.payment==='PENDING'&&<button className="primary" disabled={paying} onClick={()=>resume(o.code)}>{deposit?'Đặt cọc qua payOS':'Mở payOS'} · {money(o.paymentTotal)}</button>}
            {!trial&&!sales&&(o.invoiceRequested||!['CANCELLED','REFUNDED','UNDELIVERED'].includes(o.status))&&
              <a className="outline" href={'#invoices/'+o.code}>{o.invoiceIssued?'Xem hóa đơn điện tử':o.invoiceRequested?'Thông tin hóa đơn':'Yêu cầu hóa đơn điện tử'}</a>}
            {!trial&&!sales&&['DELIVERED','CANCELLED','UNDELIVERED','REFUNDED','REJECTED'].includes(o.status)&&<button className="outline" disabled={reordering} onClick={()=>buyAgain(o)}><ShoppingCart size={16}/>Mua lại</button>}
            {actionButtons}</div>
          </div>
        </article>
      })}
    </div>}/>
    {modal?.warranty&&<WarrantyRequest code={modal.code} item={modal.item} close={()=>open(null)}
      done={()=>{open(null);go('warranty');notify('Đã gửi yêu cầu bảo hành')}}/>}
    {modal&&!modal.warranty&&<OrderDialog data={modal} close={()=>open(null)} done={()=>{open(null);reload();refresh();notify('Đã cập nhật đơn hàng')}}/>}
  </>
}
function Edit({data,models,close,done}){
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const {store}=useStore()
  const model=data==='model'||data.type==='model',existing=model&&data.id
  const [online,setOnline]=useState(data.onlineStock!=null)
  async function submit(e){
    e.preventDefault()
    const body=formData(e)
    setBusy(true)
    try{
      if(online){
        await api('inventory/'+data.id+'/online',{version:data.version,price:Number(body.price),capacity:Number(body.capacity),active:!!body.active})
        done();return
      }
      if(!model){
        for(let k of ['price','original','stock','model','storage'])if(body[k])body[k]=Number(body[k])
        body.active=!!body.active
        body.confirmed=!!body.confirmed
        if(!body.original)body.original=body.price
        body.version=data.version??0
        if(data.id){body.id=data.id;body.model=data.model;body.storage=data.storage;body.color=data.color}
      }
      await api(existing?'models/'+data.id+'/details':model?'models':'inventory',body);done()
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title={existing?'Sửa mẫu máy':model?'Thêm mẫu máy':data.id?'Cập nhật phiên bản':'Đăng bán điện thoại'} close={()=>{if(!busy)close()}}>
    <form className="stack" onSubmit={submit}>
      {model?<>{Object.entries({name:'Tên máy',brand:'Hãng',image:'Đường dẫn ảnh HTTPS',screen:'Màn hình',camera:'Camera sau',cpu:'Vi xử lý',os:'Hệ điều hành'}).map(([key,v])=>
        <Field key={key} name={key} label={v} type={key==='image'?'url':'text'} required={key!=='image'||!existing}
          defaultValue={key==='image'?'':data[key]} placeholder={key==='image'&&existing?'Để trống để giữ ảnh hiện tại':undefined}/>)}</>:<>
        {data.id?<b>{data.name} · {size(data.storage)} · {data.color}</b>:<>
          <label className="field">Mẫu máy<select name="model" required>{models.filter(m=>+m.active).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <div className="formgrid"><Field name="color" label="Màu sắc" minLength="2" maxLength="45"/>
          <label className="field">Dung lượng<select name="storage">{[64,128,256,512,1024,2048].map(n=><option value={n} key={n}>{size(n)}</option>)}</select></label></div>
        </>}
        {data.onlineStock!=null&&<div className="choices">
          <button type="button" className={'choice '+(online?'selected':'')} aria-pressed={online} onClick={()=>setOnline(true)}>Kho online</button>
          <button type="button" className={'choice '+(!online?'selected':'')} aria-pressed={!online} onClick={()=>setOnline(false)}>Nhập kho đã kiểm</button>
        </div>}
        {online?<div className="stack" key="online">
          <p className="hint">{data.onlineCapacity-data.onlineStock} máy đang chờ xác nhận. Hạn mức bao gồm các máy này. Đặt 0 để ngừng nhận nếu không có đơn chờ.</p>
          <Field name="price" label="Giá bán (₫)" type="number" min="100000" max="500000000" defaultValue={data.listingPrice}/>
          <Field name="capacity" label="Hạn mức nhận đơn online" type="number" min={data.onlineCapacity-data.onlineStock} max="9999" defaultValue={data.onlineCapacity}/>
        </div>:<>
        {!!data.openingStock&&<p className="hint">Tồn đầu kỳ do hệ thống khởi tạo. Sau khi xác nhận số lượng, đơn mới được mở cọc ngay. Chỉ tính máy còn bán được sau khi trừ đơn đang giữ.</p>}
        {!!data.unverified&&<p className="hint">{data.referencePrice?'Giá tham khảo '+money(data.referencePrice)+'. ':''}Nhập giá bán của MobiGo và số máy thực tế có thể bán sau khi trừ các đơn đã giữ.</p>}
        <Field name="original" label="Giá niêm yết (₫)" type="number" min="100000" max="500000000" required={false} placeholder="Mặc định bằng giá bán" defaultValue={data.unverified?'':data.original}/>
        <Field name="price" label="Giá bán (₫)" type="number" min="100000" max="500000000" defaultValue={data.unverified?data.listingPrice??'':data.price}/>
        <Field name="stock" label="Tổng tồn có thể bán tại tất cả kho" type="number" min="0" max="100000" defaultValue={data.unverified?'':data.stock}/>
        </>}
        <label className="row"><input type="checkbox" name="active" defaultChecked={!data.id||!!+data.active}/>Hiển thị phiên bản</label>
        {store?.live&&!online&&<label className="row"><input type="checkbox" name="confirmed" required/>Tôi đã xác nhận giá và số lượng thực tế</label>}
      </>}
      <Fail message={error}/><button className="primary" disabled={busy}>Lưu thay đổi</button>
    </form></Modal>
}
export function Management({initialOffer}){
  const {refresh,notify,user}=useStore()
  const owner=user.role==='ADMIN'
  const [inventory,reload,error]=useQuery('inventory',15000)
  const [tab,setTab]=useState('Kho hàng'),[edit,open]=useState(null),[query,search]=useState('')
  const [selectedOffer,selectOffer]=useState(initialOffer)
  const inventoryPanel=useRef(null)
  function showDemand(offerId){
    setTab('Kho hàng')
    selectOffer(offerId)
    requestAnimationFrame(()=>inventoryPanel.current?.focus())
  }
  function updated(){refresh();reload()}
  function done(){updated();open(null);notify('Đã lưu thay đổi')}
  if(error)return <Empty title={error} action={()=>location.reload()} label="Tải lại"/>
  if(!inventory)return <Busy/>
  const {models,offers}=inventory
  const matchingModels=models.filter(m=>normalize(m.name+' '+m.brand).includes(normalize(query)))
  return <div className="warehouse"><Heading title={owner?'Quản lý cửa hàng':'Quản lý kho'}>
    <button className="icon" aria-label="Tải lại kho" onClick={reload}><RefreshCw size={18}/></button>
  </Heading>
  {owner&&<><div className="row wraprow retail-admin-links">
    <StaffButton/>
    <a className="outline" href="#pickup-desk"><Store size={18}/>Điểm nhận hàng</a>
    <a className="outline" href="#warranty-desk"><ShieldCheck size={18}/>Bảo hành</a>
    <a className="outline" href="#installment-desk"><CreditCard size={18}/>Trả góp</a>
    <a className="outline" href="#invoice-desk"><FileText size={18}/>Hóa đơn điện tử</a>
    <a className="outline" href="#trade-desk"><Repeat2 size={18}/>Thu cũ</a>
  </div>
    <BusinessDesk reloadInventory={reload} key={inventory.offers.reduce((n,o)=>n+o.version+1,0)} select={showDemand}/></>}
    <div className="stack box inventory-panel" ref={inventoryPanel} tabIndex={-1} role="region" aria-label="Danh sách trong kho">
      <div className="row between inventory-tabs"><div className="choices">
        {(owner?['Kho hàng','Mẫu máy','Tồn từng kho','Gợi ý nhập hàng']:['Kho hàng','Tồn từng kho','Gợi ý nhập hàng']).map(t=><button className={'choice '+(tab===t?'selected':'')} key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);selectOffer(null);search('')}}>{t}</button>)}</div>
        {owner&&['Kho hàng','Mẫu máy'].includes(tab)&&<button className="primary" onClick={()=>open(tab==='Mẫu máy'?'model':{})}><Plus size={17}/>{tab==='Mẫu máy'?'Thêm mẫu máy':'Đăng bán'}</button>}
      </div>
      {tab==='Tồn từng kho'?<BranchStock updated={updated} owner={owner}/>:tab==='Gợi ý nhập hàng'?<Replenishment select={showDemand}/>:tab==='Kho hàng'?<>
        <StockSheet sampleCount={offers.filter(o=>o.sampleStock!=null).length} count={offers.length} done={updated}/>
        <StockList offers={offers} models={models} owner={owner} edit={open} selected={selectedOffer}
          clearSelected={()=>selectOffer(null)} updated={updated}/>
      </>:<><input type="search" value={query} aria-label="Tìm mẫu máy" placeholder="Tìm theo tên máy hoặc hãng…" onChange={e=>search(e.target.value)}/>
      {!matchingModels.length&&<p>Không tìm thấy mẫu máy phù hợp.</p>}
      {matchingModels.map(m=><div key={m.id} className="row between wraprow"><b>{m.name}</b><div className="row">
        <button className="icon" aria-label={'Sửa mẫu '+m.name} onClick={()=>open({...m,type:'model'})}><Pencil size={17}/></button>
        <button className="outline" onClick={async()=>{try{await api('models/'+m.id,{active:!+m.active});done()}catch(e){notify(e.message)}}}>{+m.active?'Ẩn mẫu':'Hiển thị'}</button>
      </div></div>)}</>}
    </div>
    {edit&&<Edit data={edit} models={models} close={()=>open(null)} done={done}/>}</div>
}
