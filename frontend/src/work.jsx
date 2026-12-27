import {useRef,useState} from 'react'
import {SharedOrders} from './samples'
import {PreorderDesk} from './preorders'
import {Store,Package,Plus,RefreshCw,Pencil,Star,ShoppingCart,ShieldCheck,Check,Truck,ClipboardCheck,CheckCircle2,XCircle,RotateCcw} from 'lucide-react'
import {useStore,money,size,go,api,Phone,Modal,Empty,Heading,Fail,Busy,Field,formData,useQuery,normalize,sum,storeTime as date} from './ui'
import {StockSheet,StaffButton} from './operations'
import {BusinessDesk} from './business'
import {WarrantyRequest} from './retail'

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
function OrderDialog({data,close,done}){
  const {code,status,item,refundDue,total}=data
  const [error,fail]=useState(''),[busy,setBusy]=useState(false)
  const reason=['CANCELLED','CANCEL_REQUESTED','RETURN_REQUESTED','REJECTED','REFUNDED','UNDELIVERED'].includes(status)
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
  const trialPay=data.trial&&['AWAITING_PAYMENT','NEW'].includes(status)
  return <Modal title={trialPay?(status==='NEW'?'Xác nhận cọc thử':'Mở phiên cọc thử'):item?'Đánh giá sản phẩm':data.refundDue&&data.deposit?'Ghi nhận đã hoàn cọc':actionTitle(status,data.online,data.pickup,data.deposit)} close={close}>
    <form className="stack" onSubmit={submit}>
      <b>{item?.label||code}</b>
      {data.trial&&<p className="hint">Đơn thử nghiệm · Thay đổi sẽ hiển thị trong tài khoản khách. Không thu tiền hoặc giao máy thực tế.</p>}
      {item?<><label className="field">Số sao<select name="rating">{[5,4,3,2,1].map(x=><option value={x} key={x}>{x} sao</option>)}</select></label>
        <Field label="Nhận xét" name="body" minLength="3" maxLength="500"/></>:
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
        </>:reason?<><p>{status==='REFUNDED'?'Chỉ xác nhận sau khi đã hoàn tiền ngoài hệ thống. Máy trả về cần kiểm tra trước khi nhập lại kho.':'Thao tác áp dụng cho toàn bộ đơn hàng.'}</p>
          <Field label={status==='REFUNDED'?'Mã đối soát hoàn tiền':'Lý do'} name="reason" minLength="3" maxLength="300"/></>:<p>{data.deposit&&status==='DELIVERED'?'Xác nhận sau khi đã bàn giao máy và thu '+money(data.balance)+'.':'Bạn xác nhận chuyển đơn hàng sang trạng thái “'+stateTitle(status,data.pickup,data.deposit)+'”?'}</p>}
      <Fail message={error}/><button className="primary" disabled={busy}>Xác nhận</button>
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
export function Orders({sales=false}){
  const {refresh,notify,cart,changeCart,user,store}=useStore()
  const [orders,reload,error]=useQuery('orders?sales='+sales,8000)
  const [filter,set]=useState(''),[modal,open]=useState(null),[query,search]=useState('')
  const [paying,setPaying]=useState(false),[reordering,setReordering]=useState(false)
  const [method,chooseMethod]=useState('')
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
  const visible=orders.filter(o=>(!method||method===channel(o))&&(!filter||filter===o.status||(filter==='REFUND_DUE'&&o.refundDue))&&normalize(o.code+o.phone+o.recipient+(o.pickupName||'')+o.address+o.items.map(i=>i.label)).includes(normalize(query)))
  return <><Heading title={sales?'Đơn bán':'Đơn hàng của tôi'} back={sales&&user.role==='ADMIN'?'management':'home'}>
      {!sales&&<a className="outline order-warranty" href="#warranty" aria-label="Hồ sơ bảo hành"><ShieldCheck size={18}/><span>Hồ sơ bảo hành</span></a>}
    </Heading>
    {(store?.preorders||store?.stockSales)&&<PreorderDesk sales={sales}/>}
    <SharedOrders sales={sales} realCount={orders.length} realOrders={<div className="stack">
      <div className="row between order-list-heading"><b>{orders.filter(o=>o.payment!=='INTERNAL').length} đơn hàng{sales&&orders.some(o=>o.payment==='INTERNAL')&&' · '+orders.filter(o=>o.payment==='INTERNAL').length+' đơn nội bộ'}</b>
        <button className="icon" aria-label="Tải lại" onClick={reload}><RefreshCw/></button></div>
      {sales&&<div className="box row between"><span>Tiền thu khi nhận hàng <b>{money(sum(orders.filter(o=>!o.isTrial&&['COD','DEPOSIT_PAID'].includes(o.payment)&&['DELIVERED','REJECTED','RETURN_REQUESTED'].includes(o.status)),o=>o.balance??o.total))}</b></span></div>}
      {error&&<p role="status" className="hint">Chưa cập nhật được đơn hàng. Đang hiển thị dữ liệu lần trước.</p>}
      {pending&&!sales&&<p role="status" className="hint">Đang chờ xác nhận từ payOS. Nếu đã chuyển tiền, vui lòng đợi cập nhật và không thanh toán lại.</p>}
      {orders.some(o=>o.isTrial)&&<div className="order-list-heading stack order-methods">
        <div className="row wraprow" role="group" aria-label="Cách nhận đơn">
          {[['','Tất cả'],['pickup','Tại cửa hàng'],['delivery','Giao tận nhà'],...(sales?[['internal','Nội bộ']]:[])].map(([id,label])=>
            <button key={id} className={'choice'+(id===method?' selected':'')} aria-pressed={method===id} onClick={()=>chooseMethod(id)}>
              {label} · {orders.filter(o=>!id||channel(o)===id).length}
            </button>)}
        </div>
        <p>Đơn có nhãn “Thử nghiệm” dùng chung tồn kho. Không thu tiền, liên hệ người nhận hay giao máy thực tế.</p>
      </div>}
      <div className="row orderfilter"><input type="search" aria-label="Tìm đơn hàng" placeholder="Tìm mã đơn, điện thoại, người nhận, cửa hàng…" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Trạng thái" value={filter} onChange={e=>set(e.target.value)}><option value="">Tất cả trạng thái</option>
        <option value="REFUND_DUE">Cần đối soát hoàn tiền</option>
        {Object.entries(names).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
      </div>
      {(method||filter||query)&&<div className="order-list-heading row between"><small role="status">{visible.length} đơn phù hợp</small>
        <button className="link" onClick={()=>{set('');search('');chooseMethod('')}}>Xóa bộ lọc</button></div>}
      {!visible.length&&<Empty title="Chưa có đơn phù hợp"/>}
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
        if(trial&&o.status==='AWAITING_PAYMENT')steps=['CANCELLED']
        if(o.payment==='DEPOSIT_PAID'&&['NEW','CONFIRMED'].includes(o.status)&&(!sales||o.canProcess!==false))
          steps=[...steps,'CANCEL_REQUESTED']
        const method=reserved?'Chưa thu tiền · Tổng đơn':deposit?(o.status==='REFUNDED'?'Đã ghi nhận hoàn tiền':o.payment==='DEPOSIT_PAID'?'Đã cọc '+money(o.depositPaid):
          o.payment==='PENDING'?'Chờ đặt cọc '+money(deposit):'Đặt cọc · Đã hủy'):
          installment?(o.status==='REFUNDED'?'Trả góp · Đã ghi nhận hoàn':'Trả góp · Đã đối soát'):
          !online?(pickup?'Thanh toán tại cửa hàng':'COD'):o.status==='REFUNDED'?'payOS · Đã hoàn tiền':o.payment==='PAID'?'payOS · Đã thanh toán':o.payment==='PENDING'?'payOS · Chưa thanh toán':'payOS · Đã hủy'
        return <article className="box stack order" key={o.code}>
          <div className="row between wraprow"><h3 className="row"><Store/>{internal&&'Nội bộ · '}{o.code}</h3><span className="badge">{stateTitle(o.status,pickup,deposit)}</span></div>
          <div className="row between wraprow">
            <small>{date(o.createdMs??o.created)}</small>
            {trial&&<span className="trial-tag">Thử nghiệm{!!o.allocated&&(+o.received?' · Đã xuất kho':' · Đã giữ kho')}</span>}
          </div>
          {!sales&&!internal&&<OrderTrack order={o} pickup={pickup}/>}
          {sales&&!internal&&<div className="row between wraprow"><b>{o.recipient}</b>
            <small>{pickup?'Nhận tại cửa hàng':o.shipping?'Giao nhanh':'Giao tận nhà'}</small></div>}
          {internal&&<p className="hint">Kiểm hàng đầu kỳ · Đã tách máy khỏi tồn bán. Không thu tiền. Hoàn tất hoặc hủy để trả máy về kho.</p>}
          {reserved&&<div className="hint stack"><b>Tiền cọc {money(deposit)} · Trả khi nhận {money(o.balance-deposit)}</b>
            <span>{o.status==='AWAITING_STOCK'?'Đã giữ hàng. Cửa hàng kiểm tra máy trước khi mở cọc.':trial?'Đã kiểm tra máy. Khách có thể mở phiên cọc thử.':'Đã kiểm tra máy. Khách có thể mở phiên cọc 15 phút qua payOS.'}</span>
            <small>Giữ đến {date(Number(o.pickupExpires))}</small>
          </div>}
          {pickup&&<div className="hint stack"><b>Nhận tại {o.pickupName}</b><span>{o.address} · {o.pickupHours}</span>
            {!!o.appointment&&['NEW','CONFIRMED'].includes(o.status)&&<small>Chờ địa chỉ quầy và thông báo sẵn sàng trước khi đến.</small>}
            {o.status==='READY_FOR_PICKUP'&&o.pickupExpires&&<span>Giữ đến {date(Number(o.pickupExpires))}.</span>}
            {!trial&&!sales&&o.status==='READY_FOR_PICKUP'&&<span>Mang theo mã đơn và số điện thoại đã dùng để đặt hàng.</span>}</div>}
          {o.refundDue&&<p className="hint">Cửa hàng cần đối soát khoản hoàn {money(o.refundAmount??o.total)} cho đơn này.</p>}
          {o.payment==='DEPOSIT_PAID'&&!['DELIVERED','REFUNDED','UNDELIVERED','CANCEL_REQUESTED','RETURN_REQUESTED','REJECTED'].includes(o.status)&&
            <p className="hint">Còn thanh toán {money(o.balance)} khi nhận máy.</p>}
          {o.items.map(l=><div className="cartline" key={l.offer}><Phone image={l.image}/><div className="lineinfo">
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
            <p>{o.recipient}{o.phone&&' · '+o.phone}{!pickup&&' · '+o.address}</p>
            {o.note&&<p>Ghi chú · {o.note}</p>}
            {!internal&&<p>{pickup?'Nhận tại cửa hàng':o.shipping?'Giao nhanh':'Tiêu chuẩn'} · {money(o.shipping)} &nbsp; Giảm giá · {money(o.discount)}</p>}
            <ol className="order-history">{o.events.map((ev,i)=><li key={i}><small>{date(ev.createdMs??ev.created)}</small>
              <b>{stateTitle(ev.status,pickup,deposit)}</b>{ev.reason&&<p>{ev.reason}</p>}</li>)}</ol>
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
            {steps.map((s,i)=><button key={s} className={i||!sales?'outline':'primary'} onClick={()=>open({status:s,code:o.code,online,pickup,installment,trial,
              appointment:!!o.appointment,deposit,balance:o.balance,refundDue:o.refundDue,total:o.refundAmount??o.total})}>
              {o.refundDue&&deposit&&s==='REFUNDED'?'Ghi nhận đã hoàn cọc':actionTitle(s,online,pickup,deposit)}</button>)}</div>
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
        <Field name="stock" label="Tồn kho" type="number" min="0" max="100000" defaultValue={data.unverified?'':data.stock}/>
        </>}
        <label className="row"><input type="checkbox" name="active" defaultChecked={!data.id||!!+data.active}/>Hiển thị phiên bản</label>
        {store?.live&&!online&&<label className="row"><input type="checkbox" name="confirmed" required/>Tôi đã xác nhận giá và số lượng thực tế</label>}
      </>}
      <Fail message={error}/><button className="primary" disabled={busy}>Lưu thay đổi</button>
    </form></Modal>
}
export function Management(){
  const {refresh,notify,store,user}=useStore()
  const owner=user.role==='ADMIN'
  const [inventory,reload,error]=useQuery('inventory',15000)
  const [tab,setTab]=useState('Kho hàng'),[edit,open]=useState(null),[query,search]=useState('')
  const [stockFilter,setStockFilter]=useState('all')
  const [selectedOffer,selectOffer]=useState(null)
  const inventoryPanel=useRef(null)
  function showDemand(offerId){
    setTab('Kho hàng')
    setStockFilter('all')
    search('')
    selectOffer(offerId)
    requestAnimationFrame(()=>inventoryPanel.current?.focus())
  }
  function filterStock(value){
    setStockFilter(value)
    selectOffer(null)
  }
  function done(){refresh();reload();open(null);notify('Đã lưu thay đổi')}
  if(error)return <Empty title={error} action={()=>location.reload()} label="Tải lại"/>
  if(!inventory)return <Busy/>
  const {models,offers}=inventory
  const enabled=new Set(models.filter(m=>+m.active).map(m=>m.id))
  function status(o){
    if(!+o.active||!enabled.has(o.model))return 'hidden'
    if(o.sampleStock!=null)return 'sample'
    if(o.openingStock&&o.stock>3)return 'opening'
    if(o.onlineStock!=null)return o.onlineStock?'online':'full'
    if(o.unverified)return 'unchecked'
    if(!o.stock)return 'out'
    return o.stock<=3?'low':'available'
  }
  const statuses={...(offers.some(o=>o.openingStock)?{opening:'Tồn đầu kỳ'}:{}),...(offers.some(o=>o.onlineStock!=null)?{online:'Đặt online',full:'Hết lượt'}:{}),...(offers.some(o=>o.sampleStock!=null)?{sample:'Mô phỏng'}:{}),...(store?.live?{unchecked:'Chưa kiểm kho'}:{}),hidden:'Đã ẩn',out:'Hết hàng',low:'Sắp hết',available:'Đang bán'}
  const out=offers.filter(o=>status(o)==='out').length,low=offers.filter(o=>status(o)==='low').length
  const terms=query.trim().split(/[\s·,]+/).map(normalize).filter(Boolean)
  const matchingOffers=offers.filter(o=>{
    if(selectedOffer!=null)return o.id===selectedOffer
    if(stockFilter!=='all'&&status(o)!==stockFilter)return false
    const text=normalize(o.name+' '+size(o.storage)+' '+o.color)
    return terms.every(term=>text.includes(term))
  })
  const matchingModels=models.filter(m=>normalize(m.name+' '+m.brand).includes(normalize(query)))
  return <><Heading title={owner?'Quản lý cửa hàng':'Quản lý kho'}/>{owner&&<><div className="row wraprow retail-admin-links">
    <a className="primary" href="#sales"><Package size={18}/>Đơn bán</a>
    <StaffButton/>
    <a className="outline" href="#pickup-desk"><Store size={18}/>Điểm nhận hàng</a>
    <a className="outline" href="#warranty-desk"><ShieldCheck size={18}/>Bảo hành</a>
    <a className="outline" href="#installment-desk">Trả góp</a>
    <a className="outline" href="#invoice-desk">Hóa đơn điện tử</a>
    <a className="outline" href="#trade-desk">Thu cũ</a>
  </div>
    <BusinessDesk reloadInventory={reload} key={inventory.offers.reduce((n,o)=>n+o.version+1,0)} select={showDemand}/></>}
    <StockSheet sampleCount={offers.filter(o=>o.sampleStock!=null).length} count={offers.length} done={()=>{refresh();reload()}}/>
    <div className="stack box" ref={inventoryPanel} tabIndex={-1} role="region" aria-label="Danh sách trong kho">
      <div className="row wraprow between"><div className="choices">
        {(owner?['Kho hàng','Mẫu máy']:['Kho hàng']).map(t=><button className={'choice '+(tab===t?'selected':'')} key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);selectOffer(null);search('')}}>{t}</button>)}</div>
        {owner&&<button className="outline" onClick={()=>open(tab==='Mẫu máy'?'model':{})}><Plus size={17}/>{tab==='Mẫu máy'?'Thêm mẫu máy':'Đăng bán'}</button>}
        <button className="icon" aria-label="Tải lại kho" onClick={reload}><RefreshCw size={18}/></button>
      </div>
      {tab==='Kho hàng'?<>
        <div className="choices inventory-metrics">
          {offers.some(o=>o.sampleStock!=null)&&<button className="choice" aria-pressed={stockFilter==='sample'} onClick={()=>filterStock('sample')}><b>{offers.filter(o=>o.sampleStock!=null).length}</b> Mô phỏng</button>}
          {offers.some(o=>o.onlineStock!=null)&&<button className="choice" aria-pressed={stockFilter==='online'} onClick={()=>filterStock('online')}><b>{offers.filter(o=>status(o)==='online').length}</b> Kho online</button>}
          {[[offers.length,'Tất cả phiên bản','all'],[low,'Sắp hết','low'],[out,'Hết hàng','out']].map(([count,label,key])=>
            <button key={key} className="choice" aria-pressed={selectedOffer==null&&stockFilter===key} onClick={()=>filterStock(key)}><b>{count}</b> {label}</button>)}
        </div>
        <div className="row orderfilter inventory-filter"><input type="search" value={query} aria-label="Tìm trong kho" placeholder="Tìm theo máy, màu, dung lượng…" onChange={e=>{selectOffer(null);search(e.target.value)}}/>
          <select aria-label="Tình trạng kho" value={stockFilter} onChange={e=>filterStock(e.target.value)}><option value="all">Tất cả trạng thái</option>
            {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
        {selectedOffer!=null&&<div className="row between wraprow hint">
          <span>Phiên bản khách quan tâm</span>
          <button className="link" onClick={()=>selectOffer(null)}>Bỏ lọc phiên bản</button>
        </div>}
        {!matchingOffers.length&&<p>Không tìm thấy phiên bản phù hợp.</p>}
        <div className="table"><table><thead><tr>{['Mẫu máy','Giá bán','Tồn','Trạng thái',...(owner?['Sửa']:[])].map(x=><th key={x}>{x}</th>)}</tr></thead>
          <tbody>{matchingOffers.map(o=>
            <tr key={o.id}><td><b>{o.name}{o.preowned?' · Máy cũ':''}</b><small>{size(o.storage)} · {o.color}{!!o.openingStock&&o.stock<=3&&' · Tồn đầu kỳ'}</small></td><td>{o.listingPrice?money(o.listingPrice):o.samplePrice?money(o.samplePrice):o.unverified?'—':money(o.price)}</td><td>{o.onlineStock!=null?<>{o.onlineStock} / {o.onlineCapacity}<small>Lượt đặt</small></>:o.sampleStock??(o.unverified?'—':o.stock)}</td>
            <td><span className={'badge inventory-'+status(o)}>{statuses[status(o)]}</span></td>
            {owner&&<td><button className="icon" aria-label={'Sửa '+o.name} onClick={()=>open(o)}><Pencil size={17}/></button></td>}</tr>)}
          </tbody></table></div>
      </>:<><input type="search" value={query} aria-label="Tìm mẫu máy" placeholder="Tìm theo tên máy hoặc hãng…" onChange={e=>search(e.target.value)}/>
      {!matchingModels.length&&<p>Không tìm thấy mẫu máy phù hợp.</p>}
      {matchingModels.map(m=><div key={m.id} className="row between wraprow"><b>{m.name}</b><div className="row">
        <button className="icon" aria-label={'Sửa mẫu '+m.name} onClick={()=>open({...m,type:'model'})}><Pencil size={17}/></button>
        <button className="outline" onClick={async()=>{try{await api('models/'+m.id,{active:!+m.active});done()}catch(e){notify(e.message)}}}>{+m.active?'Ẩn mẫu':'Hiển thị'}</button>
      </div></div>)}</>}
    </div>
    {edit&&<Edit data={edit} models={models} close={()=>open(null)} done={done}/>}</>
}
