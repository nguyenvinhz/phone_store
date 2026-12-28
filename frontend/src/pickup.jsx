import {Clock3,Store} from 'lucide-react'
import {money,normalize} from './ui'

export function matchLocations(locations,query){
  const key=text=>normalize(text).replace(/[^a-z0-9]/g,'')
  const terms=query.split(/\s+/).map(key).filter(Boolean)
  return locations.filter(point=>{
    const index=key(point.name+' '+point.address)
    const aliases=index.replaceAll('hochiminh','hcm')
    return terms.every(term=>index.includes(term)||aliases.includes(term))
  })
}

export const holding=o=>!!o.pickupName&&o.pickupSecondsLeft!=null&&['NEW','CONFIRMED','READY_FOR_PICKUP'].includes(o.status)
export const expired=o=>holding(o)&&o.pickupSecondsLeft<=0

const deadline=new Intl.DateTimeFormat('vi-VN',{
  hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'
})

export function PickupTicket({order:o,sales=false}){
  const ready=o.status==='READY_FOR_PICKUP'
  const preparing=['NEW','CONFIRMED'].includes(o.status)
  const waiting=ready||preparing
  const remaining=Number(o.pickupSecondsLeft)
  const hours=Math.floor(remaining/3600),minutes=Math.floor(remaining%3600/60)
  return <section className="pickup-ticket" aria-label="Thông tin nhận máy">
    <div className="row">
      <Store size={21}/><div><b>Nhận tại {o.pickupName}</b>
        <p>{o.address}</p><small>{o.pickupHours}</small></div>
    </div>
    {holding(o)&&<div className="pickup-deadline row wraprow" data-urgent={remaining<=3600}>
      <Clock3 size={17}/>
      {expired(o)?<b>Đã hết hạn giữ máy. Đang cập nhật đơn.</b>:<>
        <span>{ready?'Nhận trước':'Hạn chuẩn bị'} <b>{deadline.format(Number(o.pickupExpires))}</b></span>
        <span>Còn {hours>0?hours+' giờ ':''}{minutes>0?minutes+' phút':!hours?'dưới 1 phút':''}</span>
      </>}
    </div>}
    {waiting&&!expired(o)&&!o.isTrial&&<>
      {preparing&&!sales&&<p>{!!o.appointment&&'Cửa hàng sẽ gửi địa chỉ quầy tại đây. '}Chờ thông báo sẵn sàng trước khi đến nhận máy.</p>}
      {ready&&!sales&&<p>Mang theo mã đơn và số điện thoại đã dùng để đặt hàng.</p>}
      {ready&&<div className="row between wraprow pickup-payment">
        {o.payment==='COD'?<><span>{sales?'Thu tại quầy':'Trả tại quầy'}</span><b>{money(o.balance)}</b></>:<b>Đơn đã thanh toán</b>}
      </div>}
    </>}
  </section>
}
