import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Bot,MessageCircle,Send,X} from 'lucide-react'
import {matchCatalog,money,normalize,Phone,size,useStore} from './ui'

const prompts=['Máy dưới 10 triệu','Tìm iPhone','Thu cũ đổi mới','Theo dõi đơn']
const greeting={text:'Chào bạn! Bạn có thể nói ngân sách, dòng máy đang xem hoặc hỏi về thu cũ, giao hàng và thanh toán.'}
const tradeLink={label:'Xem chính sách và gửi yêu cầu',href:'#trade-in'}

function budgetFor(input){
  const numbers=[...input.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|m)\b/gi)]
  if(numbers.length)return Number(numbers.at(-1)[1].replace(',','.'))*1e6
  const grouped=input.match(/\b\d{1,3}(?:[., ]\d{3}){2}\b|\b\d{6,9}\b/)
  return grouped?Number(grouped[0].replace(/\D/g,'')):null
}

function reply(question,models){
  const q=normalize(question)
  if(/thucu|doimoi|baogiamaycu|trade-?in/.test(q))return {text:'Bạn gửi thông tin máy cũ để chủ cửa hàng báo giá dự kiến. Nếu muốn tiếp tục, cửa hàng sẽ kiểm tra thiết bị trước khi chốt giá.',link:tradeLink}
  if(/theodoidon|madon|doncuatoi|donhangcuatoi|doncuaminh|donhangodau|huydon/.test(q))return {text:'Bạn xem trạng thái, lịch sử và các thao tác có thể thực hiện trong Đơn hàng. Đơn COD chờ xác nhận có thể hủy tại đó.',link:{label:'Mở đơn hàng',href:'#orders'}}
  if(/thanhtoan|payos|chuyenkhoan|cod/.test(q))return {text:'Có COD trả khi nhận hàng. Nếu màn hình thanh toán hiển thị payOS, bạn có thể chọn mã QR. Kiểm tra tổng tiền và phương thức trước khi xác nhận.'}
  if(/giaohang|vanchuyen|phiship|giaonhanh|mienphiship/.test(q)||/\bship\b/i.test(question))return {text:'Giao tiêu chuẩn miễn phí, dự kiến 3–5 ngày. Giao nhanh dự kiến 1–2 ngày, phí 50.000₫ cho cả đơn.'}
  if(/baohanh|doitra|trahang|hoantien/.test(q))return {text:'Máy có bảo hành 12 tháng theo chính sách hãng. Nếu cần trả, bạn có thể gửi yêu cầu từ Đơn hàng trong 7 ngày kể từ khi nhận.',link:{label:'Mở đơn hàng',href:'#orders'}}
  if(/sosanh/.test(q))return {text:'Bấm So sánh trên tối đa 3 mẫu trong danh mục. Khi đã chọn từ 2 mẫu, bạn có thể xem màn hình, chip, camera và dung lượng cùng lúc.',link:{label:'Mở danh mục',href:'#home'}}

  const brand=/(iphone|apple)/.test(q)?'Apple':models.map(m=>m.brand).find(name=>q.includes(normalize(name)))
  const budget=budgetFor(question)
  const modelMatches=models.filter(m=>q.includes(normalize(m.name.replace(/^Samsung /,'')))).sort((a,b)=>b.name.length-a.name.length)
  let options=modelMatches.length?modelMatches.slice(0,1):brand?models.filter(m=>m.brand===brand):matchCatalog(models,question)
  if(!options.length&&!brand&&budget)options=models
  if(!options.length&&!budget&&!brand)return {text:'Bạn thử nhập tên máy, thương hiệu hoặc ngân sách, ví dụ “iPhone 15” hay “Samsung dưới 12 triệu”. Mình cũng có thể hướng dẫn thu cũ, đổi trả và theo dõi đơn.'}
  const strictLower=/duoi/.test(q)
  const products=options.flatMap(m=>{
    const offer=m.offers.find(o=>o.stock>0&&(!budget||(strictLower?o.price<budget:o.price<=budget)))
    return offer?[{model:m,offer}]:[]
  }).sort((a,b)=>a.offer.price-b.offer.price).slice(0,3)
  if(!products.length)return {text:'Chưa thấy mẫu còn hàng phù hợp với yêu cầu này. Bạn có thể thử hãng khác hoặc thay đổi ngân sách.'}
  return {text:budget?`Các phiên bản đang còn hàng ${strictLower?'dưới':'trong mức'} ${money(budget)}`:'Một vài phiên bản còn hàng để bạn tham khảo',products}
}

export function Advisor(){
  const {models}=useStore()
  const [open,setOpen]=useState(false),[question,setQuestion]=useState(''),[messages,setMessages]=useState([greeting])
  const launcher=useRef(null),field=useRef(null),log=useRef(null),sequence=useRef(0)

  function close(){setOpen(false);launcher.current?.focus()}

  useEffect(()=>{if(open)field.current?.focus({preventScroll:true})},[open])
  useEffect(()=>{if(open&&log.current)log.current.scrollTop=log.current.scrollHeight},[messages,open])

  function ask(text){
    const value=text.trim()
    if(!value)return
    const sent={id:++sequence.current,text:value,fromUser:true}
    const answer={id:++sequence.current,...reply(value,models)}
    setMessages(previous=>[...previous.slice(-18),sent,answer])
    setQuestion('')
  }

  return <div className="advisor-dock">
    {open&&<section className="advisor-panel" role="dialog" aria-labelledby="advisor-title" id="mobigo-advisor"
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}}}>
      <div className="advisor-header"><span className="advisor-avatar" aria-hidden="true"><Bot size={23}/></span>
        <div><h2 id="advisor-title">Tư vấn MobiGo</h2><small>Trợ lý tự động</small></div>
        <button className="icon" aria-label="Đóng tư vấn" onClick={close}><X size={20}/></button>
      </div>
      <div className="advisor-log" ref={log} role="log" aria-label="Cuộc tư vấn">
        {messages.map(message=><div className={'advisor-message'+(message.fromUser?' from-user':'')} key={message.id||0}>
          <p>{message.text}</p>
          {message.link&&<a className="advisor-link" href={message.link.href} onClick={close}>{message.link.label} <ArrowUpRight size={14}/></a>}
          {message.products?.map(({model,offer})=><a className="advisor-product" key={offer.id} href={`#phone/${model.id}/${offer.id}`} onClick={close}>
            <Phone image={model.image}/><span><b>{model.name}</b><small>{size(offer.storage)} · {money(offer.price)}</small></span><ArrowUpRight size={15}/>
          </a>)}
        </div>)}
      </div>
      <div className="advisor-prompts" aria-label="Câu hỏi gợi ý">{prompts.map(text=><button key={text} onClick={()=>ask(text)}>{text}</button>)}</div>
      <form className="advisor-form" onSubmit={e=>{e.preventDefault();ask(question)}}>
        <input aria-label="Câu hỏi tư vấn" ref={field} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Bạn cần tìm máy nào?" maxLength={200}/>
        <button className="primary" type="submit" aria-label="Gửi câu hỏi" disabled={!question.trim()}><Send size={17}/></button>
      </form>
    </section>}
    <button className="advisor-launcher" ref={launcher} aria-label="Chat tư vấn" aria-expanded={open} aria-controls={open?'mobigo-advisor':undefined} onClick={()=>open?close():setOpen(true)}>
      <MessageCircle size={23}/><span>Tư vấn</span>
    </button>
  </div>
}
