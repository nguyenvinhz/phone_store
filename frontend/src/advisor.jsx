import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Bot,MessageCircle,RotateCcw,Send,X} from 'lucide-react'
import {api,catalogModels,money,normalize,Phone,size,useStore,useQuery} from './ui'
import {budgetLabel,comparePhones,devicePreferences,namedDevices,parseBudget,recommend,useFrom,uses} from './advisor-logic'

const blank={budget:null,use:null,brand:null,os:null}
const budgetQuestion='Bạn muốn mua điện thoại trong khoảng bao nhiêu tiền?'
const useQuestion='Bạn ưu tiên chơi game, chụp ảnh hay dùng hằng ngày?'
const initial=[{id:0,text:`Chào bạn! ${budgetQuestion} Bạn có thể chọn mức giá bên dưới hoặc nhập, ví dụ “8–12 triệu”.`}]
const budgetOptions=['Dưới 8 triệu','5–10 triệu','10–20 triệu','Tối đa 30 triệu']
const useOptions=Object.values(uses).map(item=>item.label)
const orderLink={label:'Mở đơn hàng',href:'#orders'}

function policyReply(q,policy,question){
  if(/thucu|doimaycu|baogiamaycu|trade-?in/.test(q))return {text:'Bạn gửi thông tin máy cũ để cửa hàng báo giá dự kiến. Giá thu được chốt sau khi kiểm tra thiết bị.',link:{label:'Xem chính sách và gửi yêu cầu',href:'#trade-in'}}
  if(/theodoidon|madon|doncuatoi|donhangcuatoi|donhangodau|huydon/.test(q))return {text:'Bạn có thể theo dõi trạng thái và lịch sử trong Đơn hàng. Mở đơn để xem các lựa chọn hủy hoặc hoàn cọc theo trạng thái.',link:orderLink}
  if(/thanhtoan|payos|chuyenkhoan|datcoc|tiencoc|cocbao|giaotannha|giaotannoi/.test(q)||/\bcod\b/i.test(question)){
    if(!policy)return {text:'Chọn cách nhận máy ở bước thanh toán để xem số tiền cần trả trước.'}
    return {text:policy.depositPercent?
      `Giao tận nhà cần đặt cọc ${policy.depositPercent}% qua payOS trong ${policy.depositMinutes} phút. Phần còn lại trả khi nhận máy. Đặt giữ tại cửa hàng không cần cọc.`:
      'Bạn có thể trả khi nhận máy hoặc chọn payOS nếu có ở bước thanh toán.'}
  }
  if(/cuahang|giumay|diemnhan|giucho/.test(q))return {
    text:'Chọn điểm nhận, chọn máy và gửi yêu cầu giữ máy. Thanh toán tại cửa hàng.'+(policy?` Máy được giữ ${policy.pickupHoursAfterReady} giờ kể từ khi cửa hàng báo sẵn sàng.`:''),
    link:{label:'Tìm điểm nhận',href:'#stores'}
  }
  if(/giaohang|vanchuyen|phiship|giaonhanh|mienphiship|^ship$/.test(q))return {text:'Giao tiêu chuẩn miễn phí, dự kiến 3–5 ngày. Giao nhanh dự kiến 1–2 ngày, phí 50.000₫ cho cả đơn.'}
  if(/baohanh|doitra|trahang|hoantien/.test(q))return {text:'Xem bảo hành của từng máy trong Đơn hàng. Bạn có thể gửi yêu cầu trả hàng trong 7 ngày kể từ khi nhận.',link:orderLink}
  return null
}

function Result({products,close}){
  const rows=[['Tình trạng',m=>m.preowned?'Máy cũ':'Máy mới'],[products[0].offer.sample?'Giá mẫu':products[0].offer.unverified&&!products[0].offer.online?'Tham khảo':'Giá',(_,o)=>money(o.price)],['Dung lượng',(_,o)=>size(o.storage)],['Chip',m=>m.cpu],['Màn hình',m=>m.screen],['Camera sau',m=>m.camera]]
  return <>
    {products.map(({model,offer})=><a className="advisor-product" key={offer.id} href={`#phone/${model.id}/${offer.id}`} onClick={close}>
      <Phone offer={offer}/><span><b>{model.name}</b><small>{model.preowned?'Máy cũ · ':''}{size(offer.storage)} · {offer.color} · {money(offer.price)}</small></span><ArrowUpRight size={15}/>
    </a>)}
    {products.length>1&&<table className="advisor-compare">
      <caption>So sánh {products.length} máy</caption>
      <thead><tr><th scope="col">Thông số</th>{products.map(({model})=><th scope="col" key={model.id}>{model.name.replace(/^Samsung |^Google /,'')}</th>)}</tr></thead>
      <tbody>{rows.map(([label,value])=><tr key={label}><th scope="row">{label}</th>{products.map(({model,offer})=><td key={model.id}>{value(model,offer)||'Chưa có'}</td>)}</tr>)}</tbody>
    </table>}
  </>
}

export function Advisor(){
  const {models,store}=useStore()
  const [policy]=useQuery('store-policy')
  const [open,setOpen]=useState(false),[question,setQuestion]=useState(''),[messages,setMessages]=useState(initial)
  const [prefs,setPrefs]=useState(blank),[pending,setPending]=useState(false),[lastQuery,setLastQuery]=useState(null)
  const dock=useRef(null),launcher=useRef(null),field=useRef(null),log=useRef(null),sequence=useRef(0),locked=useRef(false)

  function close(){setOpen(false);launcher.current?.focus()}
  function append(...entries){
    const next=entries.map(entry=>({id:++sequence.current,...entry}))
    setMessages(previous=>[...previous.slice(-20),...next])
  }
  function reset(){setPrefs(blank);setQuestion('');setMessages(initial);setLastQuery(null)}
  function revise(key){
    setPrefs({...prefs,[key]:null})
    setLastQuery(null)
    append({text:key==='budget'?budgetQuestion:useQuestion})
  }

  useEffect(()=>{
    if(!open)return
    field.current?.focus({preventScroll:true})
    const outside=e=>{if(!dock.current?.contains(e.target))setOpen(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[open])
  useEffect(()=>{
    const area=log.current,last=area?.lastElementChild
    if(!open||!last)return
    const start=last.getBoundingClientRect().top-area.getBoundingClientRect().top+area.scrollTop
    area.scrollTop=Math.min(start-9,area.scrollHeight)
  },[messages,open,pending])

  async function find(query){
    locked.current=true
    setPending(true)
    setLastQuery(query)
    try{
      const stock=catalogModels(await api('catalog'))
      const paused=stock.some(m=>m.best.paused)&&!stock.some(m=>m.offers.some(o=>o.online))
      const products=recommend(stock,query.prefs,query.named,{referenceOnly:paused})
      const reason=uses[query.prefs.use]?.reason
      if(!products.length){
        append({text:paused?'Chưa có giá tham khảo phù hợp. Bạn thử đổi mức giá hoặc hãng nhé.':'Hiện chưa có phiên bản còn hàng theo tiêu chí này. Bạn muốn đổi ngân sách, bỏ lọc hãng hay tìm mẫu khác?'})
      }else{
        const count=products.length
        const text=products.some(p=>p.offer.sample)?'Đây là các máy phù hợp theo giá và số lượng mô phỏng. Bạn có thể đặt thử mà không cần chuyển tiền.':products.some(p=>p.offer.openingStock)?'Các phiên bản này đang nhận giữ máy. Nếu giao tận nhà, MobiGo xác nhận hàng trước khi mở cọc.':products.some(p=>p.offer.online)?'Bạn có thể đặt online các phiên bản này. MobiGo sẽ xác nhận hàng và lịch nhận trong mục Đơn hàng.':paused?'Cửa hàng chưa nhận đơn mới. Đây là các mẫu để so sánh theo giá tham khảo, chưa xác nhận còn hàng.':count===1?'Hiện có 1 máy còn hàng phù hợp.':`Mình tìm thấy ${count} máy còn hàng phù hợp.`
        append({text:reason?`${text} ${reason}`:text,products,comparison:comparePhones(products,query.prefs.use)})
      }
    }catch{
      append({text:'Chưa lấy được giá và tồn kho. Bạn có thể thử kiểm tra lại ngay tại đây.',retry:true})
    }finally{
      locked.current=false
      setPending(false)
    }
  }

  function ask(raw){
    const value=raw.trim()
    if(!value||locked.current)return
    const q=normalize(value)
    const purchase=/dattruoc|cuahang|diemnhan|giumay|coc|thanhtoan|payos|giaotannha|giaotannoi|chuyenkhoan|^cod$/.test(q)
    const answer=store?.open===false&&purchase?{text:store.preorders?
      'Chọn màu, dung lượng rồi bấm Mua ngay. Bạn có thể chọn giao tận nhà, hẹn nhận máy hoặc tư vấn trả góp. MobiGo phản hồi trong Đơn hàng. Chưa cần chuyển tiền.':
      'Bạn có thể chọn màu và dung lượng để theo dõi trong mục Yêu thích.'}:policyReply(q,policy,value)
    setQuestion('')
    const sent={text:value,fromUser:true}
    if(answer){append(sent,answer);return}

    const named=namedDevices(value,models)
    const budget=parseBudget(value,!prefs.budget)
    const use=useFrom(value)
    const filters=named.length>=2?{}:devicePreferences(value,models)
    const condition=/maycu(?!a)|dienthoaicu(?!a)|daquasudung/.test(q)?true:/maymoi|dienthoaimoi/.test(q)?false:prefs.preowned
    const next={...prefs,...filters,preowned:condition,budget:budget||prefs.budget,use:use||prefs.use}
    setPrefs(next)
    const direct=named.length>=2||named.length===1&&!next.budget&&!next.use
    const compare=/sosanh|goiy|dexuat|kiemtralai/.test(q)
    if(direct||(next.budget&&next.use&&(budget||use||condition!==prefs.preowned||named.length||Object.keys(filters).length||compare))){
      append(sent)
      void find({prefs:next,named})
      return
    }
    let text=next.budget?useQuestion:budgetQuestion
    if(next.budget&&use===null&&budget)text=`Mình đã ghi nhận ${budgetLabel(next.budget).toLowerCase()}. ${useQuestion}`
    if(!next.budget&&use)text=`Mình sẽ ưu tiên ${uses[use].label.toLowerCase()}. ${budgetQuestion}`
    if(next.budget&&next.use)text='Bạn có thể đổi ngân sách, nhu cầu hoặc nhập tên máy muốn so sánh.'
    append(sent,{text})
  }

  const prompts=!prefs.budget?budgetOptions:!prefs.use?useOptions:[]
  return <div className="advisor-dock" ref={dock}>
    <button className="advisor-launcher" ref={launcher} aria-label="Chat tư vấn" aria-expanded={open} aria-controls={open?'mobigo-advisor':undefined} onClick={()=>open?close():setOpen(true)}>
      <MessageCircle size={21}/><span>Tư vấn</span>
    </button>
    {open&&<section className="advisor-panel" role="dialog" aria-labelledby="advisor-title" id="mobigo-advisor"
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}}}>
      <div className="advisor-header"><span className="advisor-avatar" aria-hidden="true"><Bot size={23}/></span>
        <div><h2 id="advisor-title">Tư vấn MobiGo</h2><small>Chọn máy theo nhu cầu</small></div>
        <button className="icon" aria-label="Bắt đầu lại cuộc tư vấn" disabled={pending} onClick={reset}><RotateCcw size={17}/></button>
        <button className="icon" aria-label="Đóng tư vấn" onClick={close}><X size={20}/></button>
      </div>
      <div className="advisor-context" aria-label="Tiêu chí tư vấn" hidden={!prefs.budget&&!prefs.use&&!prefs.brand&&!prefs.os&&prefs.preowned==null}>
        {prefs.budget&&<button onClick={()=>revise('budget')} disabled={pending} aria-label="Đổi ngân sách">{budgetLabel(prefs.budget)}</button>}
        {prefs.use&&<button onClick={()=>revise('use')} disabled={pending} aria-label="Đổi nhu cầu">{uses[prefs.use].label}</button>}
        {prefs.preowned!=null&&<button onClick={()=>setPrefs({...prefs,preowned:null})} disabled={pending} aria-label="Bỏ lọc tình trạng">{prefs.preowned?'Máy cũ':'Máy mới'} <X size={12}/></button>}
        {(prefs.brand||prefs.os)&&<button onClick={()=>ask('Không lọc hãng')} disabled={pending} aria-label="Bỏ lọc hãng">{prefs.brand||prefs.os} <X size={12}/></button>}
      </div>
      <div className="advisor-log" ref={log} role="log" aria-label="Cuộc tư vấn">
        {messages.map(message=><div className={'advisor-message'+(message.fromUser?' from-user':'')+(message.products?' advisor-result':'')} key={message.id}>
          <p>{message.text}</p>
          {message.link&&<a className="advisor-link" href={message.link.href} onClick={close}>{message.link.label} <ArrowUpRight size={14}/></a>}
          {message.products&&<Result products={message.products} close={close}/>}
          {message.comparison&&<p className="advisor-insight">{message.comparison}</p>}
          {message.retry&&message===messages.at(-1)&&lastQuery&&<button className="advisor-link" disabled={pending} onClick={()=>void find(lastQuery)}>Kiểm tra lại</button>}
        </div>)}
        {pending&&<p className="advisor-status" role="status">Đang kiểm tra giá và tồn kho…</p>}
      </div>
      <div className="advisor-prompts" aria-label="Câu hỏi gợi ý">
        {prompts.map(text=><button key={text} disabled={pending} onClick={()=>ask(text)}>{text}</button>)}
        <button disabled={pending} onClick={()=>ask('Thu cũ đổi mới')}>Thu cũ đổi mới</button>
        <button disabled={pending} onClick={()=>ask('Theo dõi đơn')}>Theo dõi đơn</button>
      </div>
      <form className="advisor-form" onSubmit={e=>{e.preventDefault();ask(question)}}>
        <input aria-label="Câu hỏi tư vấn" ref={field} value={question} onChange={e=>setQuestion(e.target.value)}
          placeholder={prefs.budget?'Nhập nhu cầu hoặc tên máy…':'Ví dụ 10 triệu, chơi game'} maxLength={200}/>
        <button className="primary" type="submit" aria-label="Gửi câu hỏi" disabled={pending||!question.trim()}><Send size={17}/></button>
      </form>
    </section>}
  </div>
}
