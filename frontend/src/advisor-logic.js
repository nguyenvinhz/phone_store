import {money,normalize} from './ui'

export const uses={
  gaming:{label:'Chơi game',reason:'Ưu tiên chip và tần số quét màn hình.'},
  camera:{label:'Chụp ảnh',reason:'Ưu tiên độ phân giải camera chính và số camera sau theo thông số niêm yết.'},
  daily:{label:'Dùng hằng ngày',reason:'Ưu tiên giá dễ tiếp cận, dung lượng và màn hình trong tầm tiền.'},
  mixed:{label:'Game và chụp ảnh',reason:'Cân bằng thông số chip, màn hình và camera sau.'}
}
const words=text=>text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d').trim()
const phrased=text=>` ${words(text).replace(/[^a-z0-9+]+/g,' ').trim()} `
const priceNumber=String.raw`(?:\d{1,3}(?:[., ]\d{3}){2}|\d+(?:[.,]\d+)?)`
const million=String.raw`\s*(?:trieu|tr|m|cu)\b`
const amount=raw=>{
  if(/^\d{1,3}(?:[., ]\d{3}){2}$/.test(raw))return Number(raw.replace(/\D/g,''))
  const number=Number(raw.replace(',','.'))
  return Number.isFinite(number)?Math.round(number<1000?number*1e6:number):0
}

export function parseBudget(input,expectingBudget=false){
  const text=words(input.replace(/cũ/gi,'đã dùng'))
  const range=text.match(new RegExp(`(?<![\\w.,])(${priceNumber})(?:${million})?\\s*(?:[-–—]|den|toi)\\s*(${priceNumber})(?:${million}|\\s*(?:d|vnd)\\b|\\s*$)`))
  if(range){
    const min=amount(range[1]),max=amount(range[2])
    return max>0&&min<=max?{min,max,exclusive:false}:null
  }
  const value=text.match(new RegExp(`(?<![\\w.,-])(${priceNumber})(?:${million}|\\s*(?:d|vnd)\\b)`))?.[1]
    ||text.match(/(?<![\w.,-])\d{1,3}(?:[., ]\d{3}){2}(?!\d)/)?.[0]
    ||text.match(/\b(?:tam|khoang|ngan sach|duoi|toi da|khong qua)\s*(\d+(?:[.,]\d+)?)(?:$|\s)/)?.[1]
    ||(expectingBudget&&text.match(/^\d+(?:[.,]\d+)?$/)?.[0])
  if(!value||amount(value)<=0)return null
  return {min:0,max:amount(value),exclusive:/\bduoi\b/.test(text)}
}

export function budgetLabel(budget){
  if(!budget)return ''
  if(budget.min)return `${money(budget.min)} – ${money(budget.max)}`
  return `${budget.exclusive?'Dưới':'Tối đa'} ${money(budget.max)}`
}

export function useFrom(input){
  const text=phrased(input)
  const gaming=/ (?:game|gaming|pubg|lien quan|genshin|free fire|toc chien|choi tro choi)(?: |$)/.test(text)
  const camera=/ (?:chup|camera|quay|anh dep|selfie|nhiep anh)(?: |$)/.test(text)
  if(gaming&&camera)return 'mixed'
  if(gaming)return 'gaming'
  if(camera)return 'camera'
  if(/ (?:hang ngay|co ban|hoc|cong viec|lam viec|luot web|mang xa hoi|nghe goi|xem phim|pho thong|can bang|van phong|binh thuong)(?: |$)/.test(text))return 'daily'
  return null
}

export function devicePreferences(input,models){
  const text=phrased(input)
  if(/ (?:hang nao cung duoc|bat ky hang|khong gioi han hang|khong loc hang|tat ca hang) /.test(text))return {brand:null,os:null}
  const brand=/ (?:iphone|apple) /.test(text)?'Apple':models.find(m=>text.includes(phrased(m.brand)))?.brand
  const os=/ android /.test(text)?'Android':/ ios /.test(text)?'iOS':undefined
  if(brand)return {brand,os:os||null}
  if(os)return {brand:null,os}
  return {}
}

export function namedDevices(input,models){
  const text=phrased(input)
  const matches=models.map(model=>({id:model.id,name:phrased(model.name.replace(/^Samsung |^Google /,''))}))
    .filter(m=>[m.name,m.name.replace(/ (?:4g|5g) $/,' ')].some(alias=>{
      const index=text.indexOf(alias)
      return index>=0&&!/^(?:pro|max|ultra|plus|lite|mini|fe) /.test(text.slice(index+alias.length))
    }))
  return matches.map(m=>m.id)
}

// Use the catalog's chip families and display/camera specifications as sorting signals.
function chipTier(cpu){
  const key=normalize(cpu)
  if(/a20|a19pro|a18pro|snapdragon8elite|dimensity9|exynos26/.test(key))return 5
  if(/a19|a18|a17|dimensity8[345]|snapdragon8[+]?gen[123]|exynos2[45]/.test(key))return 4
  if(/a1[456]|tensor|exynos(1[456]|2[12])|snapdragon[78]|dimensity7/.test(key))return 3
  if(/snapdragon6gen|exynos13|helio/.test(key))return 2
  return 1
}

function fit(model,offer,use){
  const frequency=Number(model.screen.match(/(\d+)\s*hz/i)?.[1]||0)
  const sensor=(model.camera.match(/\d+(?:\.\d+)?/g)||[]).map(Number)
  const gaming=chipTier(model.cpu)*20+Math.min(frequency,144)/8
  const camera=Math.min(sensor[0]||0,200)/8+sensor.filter(mp=>mp>=8).length*8
  if(use==='gaming')return gaming
  if(use==='camera')return camera
  if(use==='mixed')return gaming/2+camera
  return chipTier(model.cpu)*3+frequency/20+Math.min(offer.storage,512)/32-offer.price/1e6
}

export function recommend(models,{budget,use,brand,os,preowned},named=[],{referenceOnly=false}={}){
  const explicit=named.length>=2||(!budget&&named.length===1)
  const candidates=models.flatMap(model=>{
    if(preowned!=null&&!!model.preowned!==preowned)return []
    if(explicit ? !named.includes(model.id) : (brand&&model.brand!==brand)||(os&&model.os!==os))return []
    const offer=model.offers.filter(o=>(referenceOnly?(o.sample?o.stock>0:o.preorder||o.referencePrice>0&&o.unverified):o.stock>0)&&(!budget||(o.price>=budget.min&&(budget.exclusive?o.price<budget.max:o.price<=budget.max))))
      .sort((a,b)=>a.price-b.price||b.storage-a.storage)[0]
    return offer?[{model,offer}]:[]
  })
  return candidates.sort((a,b)=>Number(named.includes(b.model.id))-Number(named.includes(a.model.id))
    ||fit(b.model,b.offer,use)-fit(a.model,a.offer,use)||a.offer.price-b.offer.price||a.model.id-b.model.id).slice(0,3)
}

export function comparePhones(products,use){
  if(products.length<2)return ''
  const first=products[0],cheapest=products.reduce((a,b)=>a.offer.price<=b.offer.price?a:b)
  const price=first===cheapest?`Mẫu này cũng có giá thấp nhất trong nhóm (${money(cheapest.offer.price)}).`:
    `${cheapest.model.name} có giá thấp nhất trong nhóm (${money(cheapest.offer.price)}).`
  if(use==='gaming')return `Ưu tiên ${first.model.name} với chip ${first.model.cpu} và màn hình ${first.model.screen}. ${price}`
  if(use==='camera')return `Xem cấu hình camera sau của ${first.model.name} (${first.model.camera}). ${price}`
  if(use==='mixed')return `Xem ${first.model.name} nếu muốn cân bằng chip ${first.model.cpu} với camera sau ${first.model.camera}. ${price}`
  const storage=products.reduce((a,b)=>a.offer.storage>=b.offer.storage?a:b)
  if(storage.offer.storage>cheapest.offer.storage)return `${cheapest.model.name} có giá thấp nhất. ${storage.model.name} có dung lượng cao hơn nếu bạn cần lưu nhiều ứng dụng và ảnh.`
  return `${cheapest.model.name} có giá thấp nhất trong nhóm. Bạn có thể đối chiếu chip, màn hình và camera theo bảng để chọn mẫu phù hợp.`
}
