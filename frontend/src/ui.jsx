import {createContext,useContext,useEffect,useRef,useState} from 'react'
import {finishKey,finishShade} from './finishes.mjs'
import {ArrowLeft, X, Heart, Check, PackageOpen} from 'lucide-react'

export const Store=createContext(null)
export const useStore=()=>useContext(Store)
export const orderLimit=stock=>Math.min(10,stock)
export const cartKey=lines=>JSON.stringify(lines.map(({id,qty})=>[id,qty]))
export const voucher={code:'MOBI200',minimum:10000000,amount:200000}
export const money=n=>new Intl.NumberFormat('vi-VN').format(n)+'₫'
export const storeTime=value=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
export const size=n=>n>=1024?(n/1024)+' TB':n+' GB'
export const unique=list=>[...new Set(list)]
export const normalize=str=>str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d').replace(/\s/g,'')
export function catalogModels(catalog){
  function byModel(rows){
    const grouped=new Map()
    for(const row of rows){
      if(!grouped.has(row.model))grouped.set(row.model,[])
      grouped.get(row.model).push(row)
    }
    return grouped
  }
  const offers=byModel(catalog.offers),reviews=byModel(catalog.reviews)
  return catalog.models.flatMap(model=>{
    const variants=(offers.get(model.id)||[]).map(o=>({...o,image:model.image,name:model.name,preowned:!!model.preowned,
      ...(o.onlineStock!=null?{online:true,stock:o.onlineStock}:{}),
      ...(o.sampleStock!=null?{sample:true,stock:o.sampleStock,price:o.samplePrice,original:o.sampleOriginal}:{})
    })).sort((a,b)=>(a.price??Infinity)-(b.price??Infinity))
    const best=variants.find(o=>o.stock>0)||variants[0]
    return best?[{...model,offers:variants,best,reviews:reviews.get(model.id)||[]}]:[]
  })
}
export function matchCatalog(models,query){
  const terms=query.trim().replace(/iphone\s+(1[1-8])\b/i,'iphone$1').split(/[\s,]+/).map(normalize).filter(Boolean)
  if(!terms.length)return models
  return models.flatMap(m=>{
    const model=normalize(`${m.brand} ${m.name} ${m.cpu} ${m.os} ${m.releaseYear||''} ${m.preowned?'máy cũ':'máy mới'}`)
    const offers=m.offers.filter(o=>{
      const variant=normalize(`${o.color} ${o.storage}GB ${size(o.storage)}`)
      return terms.every(term=>model.includes(term)||variant.includes(term))
    })
    return offers.length?[{...m,offers,best:offers.find(o=>o.stock)||offers[0]}]:[]
  })
}
export const sum=(arr,by)=>arr.reduce((v,x)=>v+by(x),0)
export function go(page='home'){
  if(page==='home'&&!location.hash)return
  location.hash=page
}
export const formData=e=>Object.fromEntries(new FormData(e.currentTarget))
export const getLocal=(key,initial=[])=>{try{return JSON.parse(localStorage.getItem('mg-'+key))??initial}catch{return initial}}
export const saveLocal=(key,val)=>localStorage.setItem('mg-'+key,JSON.stringify(val))
export async function api(path,body){
  const res=await fetch('/api/'+path,body===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json','X-MobiGo':'1'},body:JSON.stringify(body)
  })
  let result=await res.json().catch(()=>null)
  if(!res.ok){
    if(res.status===401&&path!=='login')window.dispatchEvent(new Event('session-ended'))
    const err=new Error(result?.message||'Không thể xử lý yêu cầu. Vui lòng thử lại.')
    err.status=res.status
    throw err
  }
  return result
}
export function useQuery(url,refreshMs=0){
  const [data,setData]=useState(null),[error,setError]=useState(''),[count,reload]=useState(0)
  const loading=useRef(false)
  useEffect(()=>{
    let active=true
    loading.current=true
    api(url).then(r=>{
      if(active){setData(r);setError('')}
    }).catch(e=>{
      if(!active)return
      if(e.status===401||e.status===403)setData(null)
      setError(e.message)
    }).finally(()=>{if(active)loading.current=false})
    return ()=>{active=false}
  },[url,count])
  // An empty list can gain its first order or request in another session.
  useEffect(()=>{
    if(!refreshMs)return
    function update(){
      if(document.hidden||loading.current||document.querySelector('dialog[open]'))return
      loading.current=true
      reload(n=>n+1)
    }
    const timer=setInterval(update,refreshMs)
    document.addEventListener('visibilitychange',update)
    window.addEventListener('focus',update)
    return ()=>{
      clearInterval(timer)
      document.removeEventListener('visibilitychange',update)
      window.removeEventListener('focus',update)
    }
  },[refreshMs])
  return [data,()=>reload(n=>n+1),error]
}
export function Mark(){return <span className="word"><img src="/mark.svg?v=2" alt=""/>Mobi<span>Go</span></span>}
const previews=typeof __PHONE_PREVIEWS__==='undefined'?{}:__PHONE_PREVIEWS__
const photoNotes={store:'Ảnh do cửa hàng cung cấp',preview:'Màu mô phỏng, có thể khác máy thực tế',
  model:'Ảnh chung của mẫu máy, chưa có ảnh màu này',swatch:'Chưa có ảnh cho màu này'}

export function Phone({offer={},...props}){
  // A fresh image element prevents a slow response from showing the previous color.
  const {image,color,colorImage}=offer
  return <PhonePhoto key={JSON.stringify([image,color,colorImage])} offer={offer} {...props}/>
}
function PhonePhoto({offer,label='',caption=false,version=false}){
  const {image,color,colorImage}=offer
  const [failed,skip]=useState([])
  const id=previews[image]?.[finishKey(color)]
  const preview=typeof id==='string'?'/finishes/'+id+'.webp':null
  const src=[colorImage,preview,image].find(url=>url&&!failed.includes(url))
  const source=!src?'swatch':src===colorImage?'store':src===preview?'preview':'model'
  const tile=/^(grid:)?(\d{1,2})$/.exec(src)
  const i=Number(tile?.[2])
  const alt=label?[label,color,photoNotes[source]].filter(Boolean).join(' · '):''
  const meta={'data-photo':source,'data-color':color,title:color?color+' · '+photoNotes[source]:undefined}
  return <>
    {src&&!tile?<img key={src} {...meta} className="phone" src={src} alt={alt} loading={caption?'eager':'lazy'}
      decoding="async" referrerPolicy="no-referrer" onError={()=>skip(old=>[...old,src])}/>:
      <span {...meta} role={alt?'img':undefined} aria-label={alt||undefined} aria-hidden={alt?undefined:true}
        className={tile?'phone sprite'+(tile[1]?' extra-sprite':''):'phone no-photo'}
        style={tile?{backgroundPosition:(i%4)*100/3+'% '+Math.floor(i/4)*50+'%'}:{'--shade':finishShade(color)}}/>}
    {caption&&(version?<div className="version-caption" aria-live="polite">
      <b>{size(offer.storage)} · {color}</b><small>{photoNotes[source]}</small>
    </div>:<small>{photoNotes[source]}</small>)}
  </>
}
export const likeKey=offer=>offer.model+':'+offer.id
export function Like({offer}) {
  const {likes,toggleLike}=useStore(),id=likeKey(offer),on=likes.includes(id)
  return <button className={'icon like '+(on?'on':'')} aria-pressed={on} aria-label={on?'Bỏ yêu thích':'Thêm yêu thích'} onClick={()=>toggleLike(id)}>
    <Heart size={21} fill={on?'currentColor':'none'}/></button>
}
export function CheckOption({active,children,...props}){
  return <button type="button" className={'choice '+(active?'selected':'')} aria-pressed={active} {...props}>
    {active&&<Check size={15}/>}{children}</button>
}
export function Modal({title,children,close,wide=false}){
  const ref=useRef(null)
  useEffect(()=>{
    let el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog aria-label={title} className={wide?'wide':''} ref={ref} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <section className="modal"><div className="row between"><h2>{title}</h2>
    <button className="icon" onClick={close} aria-label="Đóng"><X/></button></div>{children}</section></dialog>
}
export function Empty({title='Chưa có sản phẩm',text,action,label='Tiếp tục mua sắm',icon:Icon=PackageOpen}){
  return <div className="box empty"><Icon size={50} aria-hidden="true"/><h2>{title}</h2>{text&&<p>{text}</p>}
    <button className="primary" onClick={action||(()=>go())}>{label}</button></div>
}
export function Heading({title,back='home',children}){
  const {home}=useStore()
  return <div className="heading row between"><div className="row">
    <button className="icon" onClick={back==='home'?home:()=>go(back)} aria-label="Quay lại"><ArrowLeft/></button>
    <h1>{title}</h1></div>{children}</div>
}
export function offerLabel(o){
  if(o.price==null)return 'Đang cập nhật giá'
  return (o.sample?'Giá mẫu ':o.unverified&&!o.online?'Tham khảo ':'')+money(o.price)
}
export function Price({offer:o}){
  if(!o.price)return <div className="prices"><b>Đang cập nhật giá</b></div>
  if(o.sample)return <div className="prices reference"><small className="reference-label">Giá mô phỏng</small><b>{money(o.price)}</b></div>
  if(o.unverified&&!o.online)return <div className="prices reference"><small className="reference-label">Giá tham khảo</small><b>{money(o.price)}</b></div>
  return <div className="prices"><b>{money(o.price)}</b>{o.original>o.price&&<del>{money(o.original)}</del>}</div>
}
export function Field({label,...props}){
  return <label className="field">{label}<input required {...props}/></label>
}
export function DeliveryFields({saved,user,pickup=false}){
  return <>
    <div className="formgrid">
      <Field name="recipient" label="Họ và tên" defaultValue={saved?.recipient||user.name} autoComplete="name" minLength="2" maxLength="80"/>
      <Field name="phone" label="Số điện thoại" defaultValue={saved?.phone} type="tel" autoComplete="tel" pattern="0[35789][0-9]{8}" title="Số di động Việt Nam có 10 chữ số" placeholder="09xxxxxxxx"/>
    </div>
    <div hidden={pickup}><Field name="address" label="Địa chỉ giao hàng" defaultValue={saved?.address} autoComplete="street-address" minLength="12" maxLength="250" required={!pickup} disabled={pickup} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố"/></div>
  </>
}
export function Fail({message}){return message?<p className="fail" role="alert">{message}</p>:null}
export function Busy(){return <p role="status" className="busy">Đang tải…</p>}
export function Discount({o}){
  if(!o.original||o.unverified)return null
  const percent=Math.round((1-o.price/o.original)*100)
  return percent>0?<span className="discount">-{percent}%</span>:null
}
