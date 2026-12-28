import {CheckOption,offerLabel,orderLimit,size,unique} from './ui'

// These are visual hints. The catalog's full color name identifies the actual version.
const finishes={
  'xanh đậm':'#334669','xanh navy':'#29365a','xanh đen':'#1f3545','xanh lá':'#88a78e',
  'xanh lục':'#478a77','xanh bơ':'#b9cea2','xanh mint':'#ace2d5','xanh mòng két':'#428885',
  'xanh tím':'#8785ba','xanh':'#86afd9','bạc':'#d6dadf','xám':'#95989b','đen':'#34383c',
  'trắng':'#faf9f5','sứ':'#f6f1e8','cam':'#f18737','đỏ':'#ab394e','hồng':'#edb9c5',
  'tím':'#a99bd1','vàng':'#ebd496','đồng':'#b9825d','kem':'#f8edcc','nâu':'#977868','titan':'#bcb3a6',
  'băng thanh':'#d4e6ee','trời đêm':'#292f3f'
}
export function Swatch({color}){
  const name=color.toLowerCase()
  const shade=finishes[Object.keys(finishes).find(key=>name.includes(key))]
  return <span className="swatch" aria-hidden="true" style={{backgroundColor:shade}}>{!shade&&color[0]}</span>
}

export function availability(o){
  if(o.online)return o.stock?'Tối đa '+orderLimit(o.stock)+' máy mỗi đơn':'Tạm hết lượt'
  if(o.sample)return 'Kho mẫu '+o.stock+' máy'
  if(!o.stock)return o.paused?'Tạm ngừng nhận đơn':o.unverified?'Chưa mở bán':'Tạm hết hàng'
  return (o.openingStock?'Tồn bán ':'Còn ')+o.stock+' máy'+(o.stock>10?' · Tối đa 10 máy mỗi đơn':'')
}

export function VariantOptions({offers,offer,select}){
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
            active={active} data-price={label} onClick={()=>select(target.id)}>{size(storage)}</CheckOption>
        })}
      </div>
    </div>
    <div><h3>Màu sắc</h3>
      <div className="choices color-list" role="group" aria-label="Màu sắc">
        {colors.map(o=><CheckOption key={o.id} active={o.id===offer.id} aria-label={o.color}
          aria-description={availability(o)} data-unavailable={!o.stock} data-note={!o.stock?availability(o):undefined}
          onClick={()=>select(o.id)}><Swatch color={o.color}/>{o.color}</CheckOption>)}
      </div>
    </div>
  </>
}
