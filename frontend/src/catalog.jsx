import {useEffect,useRef,useState} from 'react'
import {Heart,ArrowRight,Copy,Share2,ArrowUpDown,ChevronDown,ChevronLeft,ChevronRight,LayoutGrid,SlidersHorizontal,ShoppingCart,ArrowLeftRight,Truck,ShieldCheck,Star,Check,X,Plus,Minus,Eye,RotateCcw,CreditCard,Tag,Clock3,Pause,Play,Repeat2,Search} from 'lucide-react'
import {useStore,money,size,unique,matchCatalog,go,sum,Price,Phone,Like,CheckOption,Modal,Empty,Heading,Discount} from './ui'
import {Interest} from './business'
import {offerLabel,orderLimit,voucher,likeKey} from './ui'
import {TradeInBanner} from './trade-in'
import {availability,Swatch,VariantOptions} from './variants'

function Apple(){
  return <svg viewBox="0 0 24 24" width="1.12em" height="1.12em" fill="currentColor" aria-hidden="true">
    <path d="M17.06.5a5.6 5.6 0 0 1-1.32 3.97 4.84 4.84 0 0 1-3.68 1.77 5.25 5.25 0 0 1 1.36-3.82A5.94 5.94 0 0 1 17.06.5ZM21.7 17.36c-.5 1.23-.74 1.8-1.39 2.84-.98 1.56-2.36 3.5-4.07 3.52-1.52.01-1.91-1-3.97-.98-2.08.01-2.51 1-4.03.98-1.71-.02-3.01-1.77-3.99-3.33C1.52 16.02 1.23 10.92 3 8.23a6.11 6.11 0 0 1 4.97-2.8c1.84 0 3 1 4.52 1s2.36-1.01 4.5-1.01a6.03 6.03 0 0 1 4.51 2.38 5.19 5.19 0 0 0 .2 9.56Z"/>
  </svg>
}
function Brand({name}){
  if(!name)return <><LayoutGrid size={19}/>Tất cả</>
  return <span className={'logo '+name}>{name==='Apple'&&<Apple/>}
    {name==='Xiaomi'&&<svg width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" rx="7" fill="#ff6900"/><path d="M5 17V8h6q4 0 4 4v5m-5-5.5V17m9-10v10" fill="none" stroke="white" strokeWidth="2.1"/></svg>}{name}</span>
}
const featuredPhones=[
  {id:2,sprite:'1',asset:'/hero-galaxy-s25-ultra.webp',tone:'steel'},
  {id:1,sprite:'0',asset:'/hero-iphone-17-pro-max.webp',tone:'amber'},
  {id:3,sprite:'2',asset:'/hero-iphone-17.webp',tone:'violet'}
]
function Hero({browse,deals,models}){
  const {notify}=useStore()
  async function copyCode(){
    try{
      await navigator.clipboard.writeText(voucher.code)
      notify('Đã sao chép mã MOBI200')
    }catch{notify('Dùng mã MOBI200 trong giỏ hàng hoặc khi thanh toán.')}
  }
  const [page,turn]=useState(0),[paused,setPaused]=useState(false)
  const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[canMove,setCanMove]=useState(false)
  const hero=useRef(null)
  const slides=[{asset:'/hero-phones.webp',tone:'indigo'},...featuredPhones.flatMap(phone=>{
    const model=models.find(m=>m.id===phone.id&&(m.best.stock||m.best.paused))
    return model?[{model,asset:model.image===phone.sprite?phone.asset:null,tone:phone.tone}]:[]
  })]
  const p=page%slides.length,{model:m,asset,tone}=slides[p]
  useEffect(()=>{
    const preference=matchMedia('(prefers-reduced-motion: reduce)')
    let visible=true
    const update=()=>setCanMove(visible&&!preference.matches&&!document.hidden)
    const observer=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>=.25;update()},{threshold:.25})
    observer.observe(hero.current)
    preference.addEventListener('change',update)
    document.addEventListener('visibilitychange',update)
    update()
    return ()=>{observer.disconnect();preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',update)}
  },[])
  const animated=canMove&&!paused
  const rotating=animated&&!hovered&&!focused&&slides.length>1
  useEffect(()=>{
    if(!rotating)return
    const timer=setTimeout(()=>turn((p+1)%slides.length),7500)
    return ()=>clearTimeout(timer)
  },[rotating,p,slides.length])
  const move=next=>{setPaused(true);turn(next)}
  const step=delta=>move(current=>(current+slides.length+delta)%slides.length)
  return <div className={'spotlight'+(animated?' motion-active':'')}>
    <section className={'hero'+(m?' hero-featured':'')+(rotating?' rotating':'')} aria-label="Sản phẩm tiêu điểm" ref={hero}
      onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(true)}} onPointerLeave={()=>setHovered(false)}
      onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
      <div className="herocopy" aria-live={rotating?'off':'polite'} aria-atomic="true">
        <h1>{m?m.name.replace('Samsung ',''):<>Tìm điện thoại<br/><span>hợp với bạn.</span></>}</h1>
        {m?<div className="from">{m.best.stock?<>{m.best.sample?'Giá mẫu':'Từ'} <strong>{money(m.best.price)}</strong></>:m.cpu}</div>:
          <p>So sánh cấu hình, giá và dung lượng.</p>}
        {m?<a href={'#phone/'+m.id} className="cta">Xem sản phẩm <ArrowRight size={18}/></a>:
          <button type="button" className="cta" onClick={browse}>Khám phá điện thoại <ArrowRight size={18}/></button>}
      </div>
      <div className={'hero-scene hero-scene-'+tone} aria-hidden="true">
        <div className="hero-glow"/>
        <svg className="hero-rays" viewBox="0 0 900 350" preserveAspectRatio="none">
          <defs><linearGradient id="ray" x2="1" y2="0">
            <stop stopColor="#8796ff" stopOpacity="0"/><stop offset=".48" stopColor="#a5b9ff"/>
            <stop offset=".72" stopColor="#effcff"/><stop offset="1" stopColor="#91bbff"/>
          </linearGradient></defs>
          <g fill="none" stroke="url(#ray)">
            {Array.from({length:16},(_,i)=><path key={i} opacity={.6/(i+1)}
              d={`M140 ${400+i*12}Q590 ${290-i*7} 930 ${48-i*14}`} strokeWidth={i?1:2}/>)}
            <path d="M200 370Q545 340 944 55" opacity=".4"/>
          </g>
        </svg><span className="hero-ground"/>
        {asset?<img className={'hero-devices'+(m?' hero-product-devices':'')} key={asset} src={asset}
          width="880" height="880" alt="" fetchPriority={m?'auto':'high'} decoding="async"/>:
          <div className="hero-fallback"><Phone offer={m.best}/></div>}
      </div>
      {slides.length>1&&<>
        <div className="indicators">{slides.map(({model},i)=><button key={model?.id||0} aria-label={model?.name||'Giới thiệu cửa hàng'} aria-pressed={i===p} onClick={()=>move(i)}/>)}</div>
        <div className="arrows"><button className="rotation-toggle" aria-label={paused?'Bật tự chuyển banner':'Tạm dừng banner'} onClick={()=>{
          if(paused){setHovered(false);setFocused(false)}
          setPaused(!paused)
        }}>{paused?<Play/>:<Pause/>}</button>
          <button aria-label="Ảnh trước" onClick={()=>step(-1)}><ChevronLeft/></button>
          <button aria-label="Ảnh sau" onClick={()=>step(1)}><ChevronRight/></button></div>
        {rotating&&<span aria-hidden="true" className="hero-progress" key={p}/>}</>}
    </section>
    <div className="promotions">
      {models.some(m=>m.best.paused)?<aside className="offer-panel compare-offer">
        <h2>So sánh máy</h2><p>Đối chiếu giá và cấu hình</p>
        <button className="promo-link" onClick={browse} aria-label="Tìm máy để so sánh">Chọn máy <ArrowRight size={16}/></button>
        <ArrowLeftRight className="offer-icon"/>
      </aside>:<aside className="offer-panel">
        <h2>Giảm {money(voucher.amount)}</h2><p>Cho đơn từ 10 triệu</p>
        <div className="offer-code">
          <button type="button" onClick={copyCode} aria-label="Sao chép mã MOBI200">{voucher.code} <Copy size={15}/></button>
          <button type="button" aria-label="Xem điện thoại đang giảm giá" onClick={deals}><ArrowRight size={18}/></button>
        </div>
        <img src="/coupon.svg" alt="" className="offer-icon"/>
      </aside>}
      <TradeInBanner/>
    </div>
  </div>
}

function Benefits(){
  const {setDialog}=useStore()
  return <div className="benefits" aria-label="Chính sách cửa hàng">
    {[[Truck,'Giao miễn phí','Giao tiêu chuẩn 3–5 ngày'],[ShieldCheck,'Bảo hành theo máy','Tra cứu trong đơn hàng'],[RotateCcw,'Đổi trả trong 7 ngày','Yêu cầu trong lịch sử đơn'],[CreditCard,'Nhận tại cửa hàng','Xem các điểm nhận máy']].map(([Icon,title,text])=>
      <button key={title} onClick={()=>Icon===CreditCard?go('stores'):setDialog('info')}><span className="benefit-icon"><Icon size={22}/></span><span><b>{title}</b><small>{text}</small></span></button>)}
  </div>
}

const bands=['Mọi mức giá','Dưới 10 triệu','10 – 20 triệu','20 – 30 triệu','Từ 30 triệu']
const ranges=[[0,Infinity],[0,10],[10,20],[20,30],[30,Infinity]]
const featuredModels=['iPhone 17 Pro Max','Samsung Galaxy S25 Ultra','iPhone 18 Pro','Samsung Galaxy S26','Xiaomi 17T']
const featuredRank=m=>(!m.best.stock?featuredModels.length+1:0)+(featuredModels.includes(m.name)?featuredModels.indexOf(m.name):featuredModels.length)
const releaseYears=models=>unique(models.map(m=>m.releaseYear).filter(Boolean)).sort((a,b)=>b-a)
const condition=m=>m.preowned?'Máy cũ':'Máy mới'
const defaults={brand:'',year:0,condition:'',price:0,storage:0,os:'',stock:false,deals:false}
const sortLabels={featured:'Nổi bật',year:'Năm ra mắt gần nhất',newest:'Mới thêm',low:'Giá thấp đến cao',high:'Giá cao đến thấp',discount:'Giảm nhiều nhất',rating:'Đánh giá cao'}
function Filters({filters,apply,close,models,all}){
  const [f,set]=useState(filters)
  const opts=(key,label,values,format=x=>x)=><div><h3>{label}</h3><div className="choices">
    {values.map(x=><CheckOption key={x} active={f[key]===x} onClick={()=>set({...f,[key]:x===f[key]?defaults[key]:x})}>{format(x)}</CheckOption>)}
  </div></div>
  return <Modal title="Bộ lọc" close={close} wide><div className="stack">
    {opts('brand','Thương hiệu',unique(all.map(m=>m.brand)))}
    {opts('year','Năm ra mắt',releaseYears(all))}
    {opts('condition','Tình trạng',['Máy mới','Máy cũ'])}
    {opts('price','Mức giá',[1,2,3,4],x=>bands[x])}
    {opts('storage','Dung lượng',unique(all.flatMap(m=>m.offers.map(o=>o.storage))).sort((a,b)=>a-b),size)}
    {opts('os','Hệ điều hành',unique(all.map(m=>m.os)))}
    <label className="row"><input type="checkbox" checked={f.stock} onChange={e=>set({...f,stock:e.target.checked})}/> Chỉ hiện máy có thể đặt</label>
    <label className="row"><input type="checkbox" checked={f.deals} onChange={e=>set({...f,deals:e.target.checked})}/> Chỉ hiện máy đang giảm giá</label>
    <div className="row actions"><button className="outline" onClick={()=>set(defaults)}>Đặt lại</button>
      <button className="primary" onClick={()=>{apply(f);close()}}>Xem {filterProducts(models,f).length} sản phẩm</button></div>
  </div></Modal>
}
function filterProducts(models,f){
  const [min,max]=ranges[f.price]
  return models.filter(m=>(!f.brand||f.brand===m.brand)&&(!f.os||f.os===m.os)
    &&(!f.year||f.year===m.releaseYear)&&(!f.condition||f.condition===condition(m))).flatMap(m=>{
    let offers=m.offers.filter(o=>(!f.storage||o.storage===f.storage)&&
      (!f.stock||o.stock>0)&&(!f.deals||o.price<o.original)&&(!f.price||o.price!=null&&o.price>=min*1e6&&o.price<max*1e6))
    if(!offers.length)return []
    return [{...m,offers,best:offers.find(o=>o.stock)||offers[0]}]
  })
}
function CompareButton({id,offer}){
  const {toggleCompare,compare}=useStore()
  const on=compare.some(c=>c.id===id&&c.offer===offer)
  return <button className={'compare '+(on?'accent':'')} aria-pressed={on} onClick={()=>toggleCompare(id,offer)}>{on?<Check/>:<ArrowLeftRight/>}{on?'Đã chọn':'So sánh'}</button>
}
function Grid({items,favorites=false}){
  const {models}=useStore()
  const [preview,setPreview]=useState(null)
  const [selected,choose]=useState({})
  const model=preview&&models.find(m=>m.id===preview.model)
  function select(modelId,id){
    if(!favorites)choose(previous=>({...previous,[modelId]:id}))
  }
  return <><div className="grid">{items.map((m,index)=>
    <ProductCard key={favorites?m.best.id:m.id} model={m} index={index} favorites={favorites} preview={setPreview}
      selected={selected[m.id]} select={id=>select(m.id,id)}/>
  )}</div>{model&&<QuickView model={model} id={preview.id} close={()=>setPreview(null)}
    select={id=>{setPreview({model:model.id,id});select(model.id,id)}}/>}</>
}
function ProductCard({model:m,index,favorites,preview,selected,select}){
  const {add}=useStore()
  // The quick view can show every variant. The card must respect the active filters.
  const o=favorites?m.best:m.offers.find(x=>x.id===selected)||m.best
  const colors=m.offers.filter(x=>x.storage===o.storage)
  const shown=colors.slice(0,4)
  if(!shown.includes(o))shown[3]=o
  const href='#phone/'+m.id+'/'+o.id
  return <article className="card" style={{'--card-delay':`${index%4*34}ms`}}>
      <Discount o={o}/><Like offer={o}/>
      <a className="cardlink" href={href}>
        <div className="card-art"><Phone offer={o}/></div>
        <small className="card-brand">{m.brand+(m.releaseYear?' · '+m.releaseYear:'')}{m.preowned?' · Máy cũ':''}</small>
        <h3>{m.name}</h3>
        {favorites?<div className="specs saved-variant"><span>{size(o.storage)}</span><span>{o.color}</span></div>:
          <div className="specs"><span>{size(o.storage)}</span><span>{m.screen.split(' ')[0]}</span>{m.reviews.length>0&&<span><Star size={13} fill="#ffac18" stroke="none"/>{(sum(m.reviews,r=>r.rating)/m.reviews.length).toFixed(1)}</span>}</div>}
        <Price offer={o}/>
        <div className="muted variant" data-stock={!!o.stock}>{!favorites&&o.color+' · '}{o.online?o.stock?'Đặt online':'Tạm hết lượt':o.sample?'Kho mẫu '+o.stock+' máy':o.stock?o.openingStock?'Có thể giữ máy':'Còn hàng':availability(o)}</div>
      </a>
      {!favorites&&colors.length>1&&<div className="card-colors" role="group" aria-label={'Màu '+m.name+' '+size(o.storage)}>
        {shown.map(x=><button key={x.id} type="button" aria-label={x.color} aria-pressed={x.id===o.id}
          data-unavailable={!x.stock} title={x.color+' · '+availability(x)} aria-description={availability(x)}
          onClick={()=>select(x.id)}><Swatch color={x.color}/></button>)}
        {colors.length>4&&<button type="button" aria-label={'Xem tất cả màu '+m.name} onClick={()=>preview(o)}>+{colors.length-4}</button>}
      </div>}
      <div className="row between cardfoot"><CompareButton id={m.id} offer={o.id}/><div className="row card-actions">
        <button className="quick quick-view" aria-label={'Xem nhanh '+m.name} onClick={()=>preview(o)}><Eye size={17}/></button>
        <button className="quick" disabled={!o.stock} aria-label={'Thêm '+m.name+' vào giỏ'} onClick={()=>add(o)}><ShoppingCart size={17}/></button>
      </div></div>
    </article>
}
function PriceSource({model,offer}){
  const {sourceUrl,observedOn,referencePrice,sourceAvailable}=offer
  return <div className="price-source">
    <strong>{condition(model)}{model.releaseYear&&' · Ra mắt năm '+model.releaseYear}</strong>
    {sourceUrl&&!offer.online&&<small>Giá tham khảo {money(referencePrice)} tại{' '}
      <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{sourceUrl.includes('cellphones.com.vn/')?'CellphoneS':'Thế Giới Di Động'}</a>
      {' ngày '+observedOn.slice(0,10).split('-').reverse().join('/')}
      {!sourceAvailable&&' · Nguồn đã hết hàng khi tra cứu'}
    </small>}
  </div>
}
function QuickView({model:m,id,select,close}){
  const {add}=useStore()
  const o=m.offers.find(x=>x.id===id)||m.best
  return <Modal title={m.name} close={close} wide><div className="preview">
    <div className="preview-photo"><Phone offer={o} label={m.name} caption/>
      <b>{m.screen}</b><b>{m.cpu}</b>
    </div>
    <div className="stack"><Price offer={o}/><PriceSource model={m} offer={o}/>
      <VariantOptions offers={m.offers} offer={o} select={select}/>
      <p role="status">{size(o.storage)} · {o.color} · {availability(o)}</p>
      <button className="primary" disabled={!o.stock} onClick={()=>{add(o);close()}}><ShoppingCart size={17}/>Thêm vào giỏ</button>
      <a className="link" href={'#phone/'+m.id+'/'+o.id} onClick={close}>Xem chi tiết <ArrowRight size={16}/></a>
    </div>
  </div></Modal>
}
function ComparePicker({close}){
  const {models,compare,toggleCompare}=useStore()
  const [query,setQuery]=useState('')
  const search=useRef(null)
  useEffect(()=>{search.current.focus()},[])
  const available=models.filter(m=>!compare.some(c=>c.id===m.id))
  const matches=matchCatalog(available,query)
  function pick(m){
    toggleCompare(m.id,m.best.id)
    close()
  }
  return <Modal title="Chọn thêm máy" close={close} wide>
    <div className="picker-search row"><Search size={19}/>
      <input ref={search} type="search" aria-label="Tìm máy để so sánh" placeholder="Tên máy, GB, màu"
        value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close()}}}/>
      {query&&<button className="icon" aria-label="Xóa từ khóa" onClick={()=>{setQuery('');search.current.focus()}}><X size={17}/></button>}
    </div>
    <small className="picker-count" role="status">Đã chọn {compare.length}/3 máy · {matches.length} kết quả</small>
    <div className="picker-options" key={query}>
      {matches.map(m=><button className="row" key={m.id} onClick={()=>pick(m)}>
        <Phone offer={m.best}/>
        <span><b>{m.name}</b><small>{size(m.best.storage)} · {m.best.color}</small><strong>{offerLabel(m.best)}</strong></span>
        <Plus size={20} aria-hidden="true"/>
      </button>)}
      {!matches.length&&<p>Không tìm thấy máy khác phù hợp. Hãy thử tên máy hoặc màu khác.</p>}
    </div>
  </Modal>
}
function comparisonItems(models,compare){
  return compare.flatMap(c=>{
    const m=models.find(model=>model.id===c.id)
    return m?[{...m,best:m.offers.find(o=>o.id===c.offer)||m.best}]:[]
  })
}
function CompareBar(){
  const {models,compare,toggleCompare}=useStore()
  const [picking,setPicking]=useState(false)
  const items=comparisonItems(models,compare)
  return items.length>0&&<>
    <div className="comparebar row">{items.map(m=><button key={m.id} onClick={()=>toggleCompare(m.id)} aria-label={'Bỏ '+m.name}><Phone offer={m.best}/><X size={15}/></button>)}
      {items.length===1?<button className="primary" onClick={()=>setPicking(true)}><Plus size={17}/>Chọn thêm máy</button>:
        <button className="primary" onClick={()=>go('compare')}>So sánh ({items.length})</button>}
    </div>
    {picking&&<ComparePicker close={()=>setPicking(false)}/>}
  </>
}
export function Home(){
  const {models,query,home,recent,preferredStore,preferStore}=useStore()
  const [f,set]=useState(defaults),[sort,sortBy]=useState('featured'),[modal,show]=useState(false)
  const [page,setPage]=useState(1)
  const brands=['',...unique(models.map(m=>m.brand))]
  const matched=matchCatalog(models,query)
  const results=filterProducts(matched,f)
  if(sort==='featured')results.sort((a,b)=>featuredRank(a)-featuredRank(b))
  if(sort==='year')results.sort((a,b)=>b.releaseYear-a.releaseYear||Number(!!b.best.stock)-Number(!!a.best.stock))
  if(sort==='newest')results.sort((a,b)=>b.id-a.id)
  if(sort==='low')results.sort((a,b)=>(a.best.price??Infinity)-(b.best.price??Infinity))
  if(sort==='high')results.sort((a,b)=>b.best.price-a.best.price)
  if(sort==='discount')results.sort((a,b)=>(a.best.original?a.best.price/a.best.original:1)-(b.best.original?b.best.price/b.best.original:1))
  if(sort==='rating')results.sort((a,b)=>score(b)-score(a)||b.reviews.length-a.reviews.length)
  const pageSize=12,visible=results.slice(0,page*pageSize)
  const count=Object.keys(f).filter(k=>k!=='brand'&&f[k]!==defaults[k]).length
  const update=next=>{set(next);setPage(1)}
  function browse(){
    const catalog=document.getElementById('store-catalog')
    catalog?.focus({preventScroll:true})
    catalog?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
  function deals(){update({...defaults,deals:true,stock:true});sortBy('discount');browse()}
  return <>
    {preferredStore&&<div className="store-choice box row">
      <div><small>Chọn máy để giữ tại</small><strong>{preferredStore.name}</strong><small>{preferredStore.address}</small></div>
      <a className="link" href="#stores">Đổi cửa hàng</a>
      <button className="link" onClick={()=>preferStore(null)}>Bỏ chọn</button>
    </div>}
    {!query&&!preferredStore&&<><Hero browse={browse} deals={deals} models={models}/><Benefits/></>}
    <section className="catalog-section" id="store-catalog" tabIndex={-1} aria-label="Danh mục điện thoại">
    <div className="toolbar">
      <div className="row catalog-title">
      <h2>{query?'Kết quả tìm kiếm':f.brand?'Điện thoại '+f.brand:'Khám phá điện thoại'}</h2>
      <span className="catalog-count" aria-live="polite">{results.length} sản phẩm</span></div>
      <div className="tools">
        <button className={'tool '+(f.deals?'active':'')} aria-pressed={f.deals} onClick={()=>update({...f,deals:!f.deals})}><Tag size={17}/> Đang giảm giá</button>
        <button className={'tool '+(count?'active':'')} onClick={()=>show(true)}><SlidersHorizontal size={17}/>Bộ lọc{count?' ('+count+')':''}</button>
        <label className="tool yearfilter">{f.year||'Năm ra mắt'}<ChevronDown size={16}/>
          <select aria-label="Năm ra mắt" value={f.year} onChange={e=>update({...f,year:+e.target.value})}>
            <option value={0}>Tất cả các năm</option>
            {releaseYears(models).map(year=><option key={year}>{year}</option>)}
          </select>
        </label>
        <label className="tool sort"><ArrowUpDown size={17}/><span className="muted">Sắp xếp:</span>
          {sortLabels[sort]}<ChevronDown size={16}/>
          <select aria-label="Sắp xếp" value={sort} onChange={e=>{sortBy(e.target.value);setPage(1)}}>
            {Object.entries(sortLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
    </div>
    {models.some(m=>m.best.paused)&&!models.some(m=>m.offers.some(o=>o.sample||o.online))&&<div className="preview-mode" role="status"><b>Cửa hàng chưa nhận đơn mới.</b> Bạn có thể so sánh máy và theo dõi phiên bản mình thích. Vui lòng chưa chuyển tiền.</div>}
    <div className="brands" aria-label="Thương hiệu">{brands.map(b=><button key={b} aria-label={b||'Tất cả'} aria-pressed={b===f.brand} onClick={()=>update({...f,brand:b})}><Brand name={b}/></button>)}</div>
    <div className="catalog-shortcuts" role="group" aria-label="Chọn nhanh theo giá và tình trạng">
      {bands.map((label,i)=><button key={label} aria-label={'Lọc giá '+label} aria-pressed={i===f.price}
        onClick={()=>update({...f,price:i===f.price?0:i})}>{label}</button>)}
      <label><input type="checkbox" checked={f.stock} onChange={e=>update({...f,stock:e.target.checked})}/>Có thể đặt ngay</label>
      <label><input type="checkbox" checked={f.condition==='Máy cũ'} onChange={e=>update({...f,condition:e.target.checked?'Máy cũ':''})}/>Máy cũ</label>
    </div>
    {count>0&&<div className="choices applied">{Object.keys(f).filter(k=>k!=='brand'&&f[k]!==defaults[k]).map(k=>{
      const label={os:f.os,year:f.year,condition:f.condition,storage:size(f.storage),price:bands[f.price],stock:'Có thể đặt',deals:'Đang giảm giá'}[k]
      return <button className="badge" key={k} aria-label={'Bỏ lọc '+label} onClick={()=>update({...f,[k]:defaults[k]})}>{label}<X size={13}/></button>
    })}<button className="link" onClick={()=>update(defaults)}>Xóa bộ lọc</button></div>}
    {visible.length?<Grid items={visible}/>:<Empty icon={Search} title="Không tìm thấy điện thoại" text="Thử thay đổi từ khóa hoặc bộ lọc." action={home} label="Xem tất cả"/>}
    {visible.length<results.length&&<div className="load-products"><button className="outline" onClick={()=>setPage(n=>n+1)}>
      Xem thêm {Math.min(pageSize,results.length-visible.length)} sản phẩm <ChevronDown size={17}/></button></div>}
    </section>
    {!query&&<ProductStrip title="Đã xem gần đây" icon={Clock3} items={recent.flatMap(entry=>{
      const model=models.find(m=>m.id===(entry.model??entry))
      const best=entry.offer?model?.offers.find(o=>o.id===entry.offer):model?.best
      return best?[{...model,best}]:[]
    }).slice(0,4)}/>}
    {modal&&<Filters filters={f} models={matched} all={models} apply={update} close={()=>show(false)}/>}
    <CompareBar/>
  </>
}
const score=m=>m.reviews.length?sum(m.reviews,r=>r.rating)/m.reviews.length:0
function ProductStrip({title,icon:Icon,items}){
  if(!items.length)return null
  return <section className="product-strip"><h2>{Icon&&<Icon size={20}/>} {title}</h2><div>
    {items.map(m=><a className="box" key={m.id} href={'#phone/'+m.id+'/'+m.best.id}><Phone offer={m.best}/><span><b>{m.name}</b>
      <small>{size(m.best.storage)} · {m.best.color}</small><small>{offerLabel(m.best)}</small></span></a>)}
  </div></section>
}
export function Favorites(){
  const {likes,models,watching,samples}=useStore()
  const watched=models.flatMap(m=>m.offers.filter(o=>watching.some(r=>r.offer===o.id)))
  const saved=new Set(likes)
  const items=models.flatMap(m=>m.offers.filter(o=>saved.has(likeKey(o))).map(best=>({...m,best})))
  return <><Heading title="Yêu thích"/>
    {!!watched.length&&<div className="stack stock-list"><h2>Theo dõi hàng</h2>
      {watched.map(o=><a className="box" key={o.id} href={'#phone/'+o.model+'/'+o.id}><Phone offer={o}/><span><b>{o.name}</b><small>{o.color} · {size(o.storage)} · {offerLabel(o)}</small></span><strong>{o.online?o.stock?'Đặt online':'Tạm hết lượt':o.sample?'Kho mẫu':o.stock?o.openingStock?'Có thể giữ máy':'Còn hàng':'Chưa mở bán'}</strong></a>)}
    </div>}
    {items.length?<Grid items={items} favorites/>:watched.length?null:samples?<><p className="hint">Gợi ý để trải nghiệm. Nhấn trái tim trên máy bạn thích để lưu vào danh sách.</p><Grid items={models.filter(m=>m.best.sample).slice(0,4)}/></>:<Empty icon={Heart} title="Chưa có điện thoại yêu thích" text="Nhấn vào biểu tượng trái tim để lưu máy bạn quan tâm."/>}<CompareBar/></>
}

export function Quantity({value,onChange,max}) {
  return <div className="qty"><button aria-label="Giảm số lượng" disabled={value<=1} onClick={()=>onChange(value-1)}><Minus/></button>
    <b>{value}</b><button aria-label="Tăng số lượng" disabled={value>=orderLimit(max)} onClick={()=>onChange(value+1)}><Plus/></button></div>
}
function features(m){
  return {
    'Tình trạng':condition(m),'Năm ra mắt':m.releaseYear||'Chưa cập nhật',
    'Màn hình':m.screen,'Vi xử lý':m.cpu,'Camera sau':m.camera,'Hệ điều hành':m.os,
    'Bộ nhớ':unique(m.offers.map(o=>o.storage)).sort((a,b)=>a-b).map(size).join(', ')
  }
}
function Specs({m}){
  return <dl>{Object.entries(features(m)).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}
export function Compare(){
  const {compare,models,toggleCompare,samples}=useStore()
  const [picking,setPicking]=useState(false)
  const [differences,filter]=useState(false)
  const suggest=samples&&compare.length===0
  const items=suggest?models.filter(m=>m.best.sample).slice(0,3):comparisonItems(models,compare)
  const specs=items.map(m=>({'Phiên bản':size(m.best.storage)+' · '+m.best.color,...features(m)}))
  const rows=Object.keys(specs[0]||{}).filter(label=>!differences||unique(specs.map(s=>s[label])).length>1)
  return <><Heading title="So sánh điện thoại"/>
    {picking&&<ComparePicker close={()=>setPicking(false)}/>}
    {items.length<2?<Empty icon={ArrowLeftRight} title="Hãy chọn ít nhất hai máy" action={()=>setPicking(true)} label="Chọn thêm điện thoại"/>:<>
      <div className="row between wraprow comparison-actions">
        <label className="row"><input type="checkbox" checked={differences} onChange={e=>filter(e.target.checked)}/>Chỉ xem điểm khác biệt</label>
        {items.length<3&&!suggest&&<button className="link" onClick={()=>setPicking(true)}><Plus size={16}/> Thêm máy</button>}
        {suggest&&<small>So sánh mẫu</small>}
      </div>
      <div className="box comparison" tabIndex={0} role="region" aria-label="Bảng so sánh điện thoại">
        <table style={{'--columns':items.length}}>
          <thead><tr><th scope="col">Thông số</th>
            {items.map(m=><th key={m.id} scope="col">
              {!suggest&&<button className="icon" onClick={()=>toggleCompare(m.id)} aria-label={'Bỏ '+m.name+' khỏi so sánh'}><X size={18}/></button>}
              <a href={'#phone/'+m.id+'/'+m.best.id}><Phone offer={m.best}/><span>{m.name}</span></a>
              <Price offer={m.best}/>
            </th>)}
          </tr></thead>
          <tbody>{rows.map(label=><tr key={label}><th scope="row">{label}</th>
            {specs.map((spec,i)=><td key={items[i].id}>{spec[label]}</td>)}
          </tr>)}</tbody>
          <tfoot><tr><td/>{items.map(m=><td key={m.id}><a className="primary" href={'#phone/'+m.id+'/'+m.best.id}>Xem chi tiết</a></td>)}</tr></tfoot>
        </table>
        {!rows.length&&<p>Các thông số đã công bố giống nhau.</p>}
      </div>
    </>}
  </>
}
function Reviews({model}){
  const [stars,choose]=useState(0),[count,show]=useState(3)
  const reviews=model.reviews.filter(r=>!stars||r.rating===stars)
  return <>
    <div className="review-tools">
      <b><Star size={19} fill="currentColor"/>{score(model).toFixed(1)} / 5</b>
      <select aria-label="Lọc đánh giá theo số sao" value={stars} onChange={e=>{choose(+e.target.value);show(3)}}>
        <option value={0}>Tất cả đánh giá</option>
        {[5,4,3,2,1].map(n=><option value={n} key={n}>{n} sao ({model.reviews.filter(r=>r.rating===n).length})</option>)}
      </select>
    </div>
    {!reviews.length&&<p>Chưa có đánh giá {stars} sao.</p>}
    {reviews.slice(0,count).map((r,i)=><article className="review" key={i}>
      <div className="row between wraprow"><b>{r.name}</b><span aria-label={r.rating+' sao'}>
        {Array.from({length:r.rating},(_,i)=><Star key={i} size={15} fill="currentColor" aria-hidden="true"/>)}
      </span></div>
      <small><ShieldCheck size={14}/> Đã mua tại MobiGo</small><p>{r.body}</p>
    </article>)}
    {count<reviews.length&&<button className="link" onClick={()=>show(count+5)}>Xem thêm đánh giá <ChevronDown size={15}/></button>}
  </>
}
export function Product({model:m,offerId,selectVersion}){
  const {add,models,user,watching,notify,rememberViewed}=useStore()
  const [qty,setQty]=useState(1)
  const [initial]=useState(m.best.id)
  const o=m.offers.find(x=>x.id===(offerId||initial))||m.best
  useEffect(()=>{rememberViewed(o);setQty(1)},[o.id])
  useEffect(()=>setQty(n=>Math.max(1,Math.min(n,orderLimit(o.stock)))),[o.stock])
  const similar=models.filter(x=>x.id!==m.id&&x.best.stock).sort((a,b)=>Number(b.brand===m.brand)-Number(a.brand===m.brand)||Math.abs(a.best.price-o.price)-Math.abs(b.best.price-o.price)).slice(0,4)
  async function share(){
    const url=new URL('#phone/'+m.id+'/'+o.id,location.href).href
    try{
      if(navigator.share)await navigator.share({title:m.name,url})
      else{await navigator.clipboard.writeText(url);notify('Đã sao chép liên kết sản phẩm')}
    }catch(e){if(e.name!=='AbortError')window.prompt('Sao chép liên kết sản phẩm',url)}
  }
  return <><Heading title={m.name}><button className="outline share" onClick={share} aria-label="Chia sẻ sản phẩm"><Share2 size={17}/><span>Chia sẻ</span></button></Heading><div className="product">
    <div className="box visual"><Like offer={o}/><Phone offer={o} label={m.name} caption version/>
      <CompareButton id={m.id} offer={o.id}/>
      <div className="device-stats">
        <div><small>Màn hình</small><b>{m.screen.split(' ')[0]}</b></div>
        <div><small>Vi xử lý</small><b>{m.cpu}</b></div>
        <div><small>Tình trạng</small><b>{condition(m)}</b></div>
      </div>
    </div>
    <div className="box stack offer-config">
      <div className="row"><Price offer={o}/><Discount o={o}/></div>
      {!!o.stock&&o.price>=voucher.minimum&&<div className="product-deal"><Tag size={17}/>Giảm thêm {money(voucher.amount)} với mã {voucher.code}</div>}
      <PriceSource model={m} offer={o}/>
      <VariantOptions offers={m.offers} offer={o} select={selectVersion}/>
      {!!o.stock&&<><div className="row wraprow"><Quantity value={qty} onChange={setQty} max={o.stock}/><small>{availability(o)}</small></div>
      <div className="product-subtotal row between" aria-live="polite"><span>Tạm tính · {qty} máy</span><strong>{money(o.price*qty)}</strong></div>
      <div className="row actions"><button className="outline" disabled={!o.stock} onClick={()=>add(o,qty)}><ShoppingCart size={18}/>Thêm vào giỏ</button>
        <button className="primary" disabled={!o.stock} onClick={()=>add(o,qty,true)}>{o.sample?'Đặt thử':'Mua ngay'}</button></div></>}
      {!!o.openingStock&&!!o.stock&&<p className="hint">Giữ máy miễn phí tại cửa hàng. Nếu chọn giao tận nhà, cửa hàng sẽ kiểm tra máy trước khi bạn đặt cọc.</p>}
      {o.online&&!!o.stock&&<p className="hint">Giao tận nhà hoặc hẹn nhận máy. MobiGo xác nhận hàng và thời gian nhận trước khi bạn thanh toán.</p>}
      {(o.sample||(!o.stock)||watching.some(r=>r.offer===o.id))&&<Interest offer={o}/>}
      {o.sample&&!o.stock&&<p>Phiên bản này đã hết máy mẫu.</p>}
      {o.sample&&!!o.stock&&<a className="outline" href={'#sample-orders/installments/'+o.id}><CreditCard size={18}/>{user?'Trả góp mô phỏng':'Xem ví dụ trả góp'}</a>}
      {!!o.stock&&!o.sample&&user?.role!=='ADMIN'&&<a className="outline" href={'#installments/'+o.id}><CreditCard size={18}/>Tư vấn trả góp</a>}
      <div className="row terms"><Truck/> Miễn phí giao tiêu chuẩn <ShieldCheck/> Bảo hành theo máy</div>
      <a className="trade-product-link" href={'#trade-in/'+m.id}><Repeat2 size={19}/><span><b>Thu cũ đổi lên {m.name}</b><small>Gửi tình trạng máy cũ để nhận báo giá dự kiến</small></span><ArrowRight size={18}/></a>
    </div>
    <div className="box"><h2>Thông số kỹ thuật</h2><Specs m={m}/></div>
    <div className="box stack reviews"><h2>{o.sample&&!m.reviews.length?'Tư vấn chọn máy':'Đánh giá ('+m.reviews.length+')'}</h2>
      {!m.reviews.length&&(o.sample?<div className="stack">
        <h3>{size(o.storage)} · {o.color}</h3>
        <p>{o.storage<=128?'Hợp với nhu cầu cơ bản nếu bạn thường sao lưu ảnh và video.':o.storage<=256?'Có thể lưu nhiều ứng dụng và ảnh. Nếu thường quay video dài, hãy cân nhắc dung lượng lớn hơn.':'Phù hợp nếu bạn thường xuyên quay video, tải game nặng hoặc lưu nội dung ngoại tuyến.'}</p>
        <p>{m.preowned?'Khi xem máy cũ, hãy kiểm tra pin, màn hình, camera và lịch sử sửa chữa.':'Máy dùng '+m.cpu+', màn hình '+m.screen+'.'}</p>
      </div>:<p>Chưa có đánh giá từ người mua.</p>)}
      {!!m.reviews.length&&<Reviews model={m}/>}
    </div></div><ProductStrip title="Sản phẩm tương tự" items={similar}/><CompareBar/></>
}
