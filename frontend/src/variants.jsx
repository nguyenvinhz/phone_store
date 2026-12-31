import {useState} from 'react'
import {ZoomIn} from 'lucide-react'
import {CheckOption,Modal,Phone,offerLabel,orderLimit,size,unique} from './ui'
import {finishShade} from './finishes.mjs'

export function Swatch({color}){
  const shade=finishShade(color)
  return <span className="swatch" aria-hidden="true" style={{backgroundColor:shade}}>{!shade&&color[0]}</span>
}

export function availability(o){
  if(o.online)return o.stock?'Tối đa '+orderLimit(o.stock)+' máy mỗi đơn':'Tạm hết lượt'
  if(o.sample)return 'Kho mẫu '+o.stock+' máy'
  if(!o.stock)return o.paused?'Tạm ngừng nhận đơn':o.unverified?'Chưa mở bán':'Tạm hết hàng'
  return (o.openingStock?'Tồn bán ':'Còn ')+o.stock+' máy'+(o.stock>10?' · Tối đa 10 máy mỗi đơn':'')
}

function ColorGallery({colors,offer,select,close}){
  const [id,view]=useState(offer.id)
  const current=colors.find(o=>o.id===id)||offer
  return <Modal title={offer.name+' · '+size(offer.storage)} close={close} wide>
    <div className="color-gallery">
      <Phone offer={current} label={current.name} caption/>
      <div className="choices" role="group" aria-label="Xem từng màu">
        {colors.map(o=><button key={o.id} type="button" aria-label={o.color} title={o.color}
          aria-pressed={o.id===current.id} onClick={()=>view(o.id)}><Swatch color={o.color}/></button>)}
      </div>
      <div role="status"><h3>{current.color}</h3>{offerLabel(current)} · {availability(current)}</div>
      <button type="button" className="primary" onClick={()=>{if(current.id!==offer.id)select(current.id);close()}}>
        {current.id===offer.id?'Xong':(current.stock?'Chọn màu ':'Xem màu ')+current.color}
      </button>
    </div>
  </Modal>
}

export function VariantOptions({offers,offer,select}){
  const [gallery,show]=useState(false)
  const colors=offers.filter(o=>o.storage===offer.storage)
  const capacities=unique(offers.map(o=>o.storage)).sort((a,b)=>a-b)
  return <>
    <div><h3>Dung lượng</h3>
      <div className="choices storage-list" role="group" aria-label="Dung lượng">
        {capacities.map(storage=>{
          const choices=offers.filter(o=>o.storage===storage)
          const sameColor=choices.find(o=>o.color===offer.color)
          const active=storage===offer.storage
          // Show the price of the exact color that will be selected.
          const target=active?offer:sameColor?.stock?sameColor:choices.find(o=>o.stock)||sameColor||choices[0]
          const label=target.stock?offerLabel(target):availability(target)
          return <CheckOption key={storage} aria-label={size(storage)} aria-description={target.color+' · '+label}
            active={active} data-price={target.color===offer.color?label:target.color+' · '+label} onClick={()=>select(target.id)}>{size(storage)}</CheckOption>
        })}
      </div>
    </div>
    <div><div className="row between color-heading"><h3>Màu sắc</h3>
        <button className="link row" type="button" onClick={()=>show(true)}><ZoomIn size={17}/>Xem ảnh màu</button>
      </div>
      {gallery&&<ColorGallery colors={colors} offer={offer} select={select} close={()=>show(false)}/>}
      <div className="choices color-list" role="group" aria-label="Màu sắc">
        {colors.map(o=><CheckOption key={o.id} active={o.id===offer.id} aria-label={o.color}
          aria-description={availability(o)} data-unavailable={!o.stock} data-note={!o.stock?availability(o):undefined}
          onClick={()=>select(o.id)}><Phone offer={o}/><span><Swatch color={o.color}/>{o.color}</span></CheckOption>)}
      </div>
    </div>
  </>
}
