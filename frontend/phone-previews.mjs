// Prepare optional, local color illustrations once, not on the shopper's device.
// Only the exposed back is a material surface. Keep the display, glass, background
// and optics out of the tint. Coordinates are per artwork, never database IDs.
import sharp from 'sharp'
import {readFile,writeFile,mkdir,readdir,unlink} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {finishKey,finishShade} from './src/finishes.mjs'

// Bounds in a square 235-unit tile. Last field lists finishes for the seed sprites.
const tiles=[
  [33,15,116,221,'Cam vũ trụ|Bạc|Xanh đậm'],[40,15,112,220,'Xám titan|Đen titan|Xanh titan'],
  [35,19,107,221,'Tím oải hương|Trắng|Đen'],[30,16,114,221,'Đen|Trắng|Bạc'],
  [33,12,113,221,'Xanh|Trắng|Đen'],[32,12,109,221,'Xanh lưu ly|Trắng|Hồng'],
  [30,13,105,221,'Xám đậm|Hồng|Xám nhạt'],[22,13,107,221,'Xanh lá|Đen|Đỏ'],
  [31,12,116,223,'Vàng|Trắng|Xám'],[29,12,111,223,'Bạc|Đen|Vàng'],
  [23,14,102,224,'Hồng|Xanh|Đen'],[19,14,101,224,'Xanh mint|Xanh navy|Bạc']
]
const extra=[
  [37,49,119,221,'Titan tự nhiên|Titan đen|Titan trắng'],[36,48,118,221,'Đen|Trắng'],
  [35,49,119,221,'Xanh navy|Bạc|Xanh mint'],[35,50,118,221,'Tím|Đen|Trắng'],
  [36,45,119,217,'Đen|Trắng|Xanh lá'],[34,44,119,217,'Xanh lá|Đen|Tím'],
  [34,45,118,217,'Xanh lá|Đen|Vàng'],[35,45,119,217,'Xám|Tím|Xanh'],
  [36,36,119,209,'Sứ|Đen|Xanh lá'],[35,36,118,209,'Xanh dương|Đen|Trắng'],
  [34,36,119,209,'Nâu|Trắng'],[35,36,119,209,'Trắng|Đen|Xanh dương']
]
// Bounds in a 146-unit square containing the catalog photo. A fifth value
// protects camera bars or the second screen of a foldable above this height.
const backs={
  '11':[20,0,93,145],'11p':[18,0,90,145],'11pm':[20,0,92,145],
  '10s':[10,0,68,145],'10plus':[9,0,69,145],'nr10':[12,0,63,145],'10n':[8,4,52,141],
  mi9:[13,0,60,145],'12':[15,0,62,145],'12m':[15,0,62,145],'12p':[25,16,88,145],'12pm':[25,16,88,145],
  s20a:[18,5,65,140],s20b:[18,5,65,140],s20c:[21,5,65,141],s20d:[23,8,63,139],
  '20n':[19,7,60,139],s20e:[20,4,63,141],mi10:[24,1,55,144],reno5:[24,7,66,139],
  '13new':[19,5,55,140],'13m':[24,4,57,140],'13p':[23,3,64,142],'13pm':[24,4,61,142],
  '21s':[14,0,83,146],'21plus':[20,5,67,139],'21u':[19,7,65,141],zflip3:[21,12,66,135,37],
  mi11:[17,0,62,145],'14':[19,1,57,145],'14plus':[18,1,58,145],'14p':[14,0,62,145],'14pm':[14,0,62,145],
  '21fe':[17,3,63,142],'22s':[17,5,65,141],'22plus':[22,12,66,135],'22u':[32,9,75,137],
  zflip4:[20,4,63,141,32],zfold4:[12,1,72,145],mi12:[19,5,63,142],
  '15plus':[31,21,60,129],'15p':[24,12,64,134],'15pm':[24,12,64,134],
  '23s':[18,6,64,139],'23plus':[19,7,65,139],'23u':[32,9,75,136],'23fe':[20,5,60,141],
  mi13:[21,5,61,141],'16plusnew':[18,5,63,140],'16pm':[18,5,62,140],
  '24s':[24,15,67,138],'24plus':[26,9,69,137],'24u':[31,9,75,136],'24fe':[30,5,76,141],
  x8:[11,6,70,141],'25fe':[33,5,81,140],'25edge':[26,5,73,141],fold7:[25,17,53,129],
  '17e':[17,5,63,140],'18p':[15,2,82,144],'18pm':[16,3,82,144],
  '26plus':[18,5,64,140],'26u':[27,5,75,140],a37:[8,5,55,142],a57:[9,5,56,141],
  flip8:[24,8,57,125,66],x9u:[13,4,71,142],n6:[3,24,44,122],reno15:[14,4,67,142],
  reno16f:[10,4,70,142],x17t:[14,7,64,140],x17tp:[14,6,65,141],x17u:[13,5,62,140],
  rx15:[15,4,67,141],rx15p:[18,7,66,138],poco8:[12,4,69,141],poco9:[14,3,66,143],
  honor6:[16,6,62,140],'17p':[16,1,61,145],'26':[11,9,58,138],'26fe':[6,5,55,144],
  a7:[11,12,60,143],air:[15,1,63,145],c01:[13,1,66,145],duo:[5,29,41,117],
  fold8:[2,26,69,129],g37:[7,10,61,145],mi18p:[13,12,60,145],mi18pm:[13,12,60,145],
  v80:[9,8,57,144],x10:[7,5,65,144]
}
// The rear plate can extend above the foreground device. Stop at the top
// edge of its display. Preserve dark lens islands and folded cover displays.
const shoulders={
  '0':[150,23],'1':[134,22],'2':[140,27],'3':[135,26],'4':[133,22],'5':[137,20],
  '6':[140,22],'7':[135,20],'8':[134,21],'9':[131,22],'10':[130,22],'11':[129,21],
  'photo:11':[125,5]
}
const lenses={
  '3':[88,63,41],'grid:4':[76,87,35],'grid:9':[75,76,32],
  'grid:11':[70,74,32],'x8':[41,34,24],'x9u':[45,38,26],'n6':[24,38,16],
  'x17u':[44,32,26]
}
// The nearer half of a partially folded phone covers the back at an angle.
// All lengths here refer to the 146-unit photo canvas.
const foldEdges={zflip3:[89,126,61],zflip4:[95,137,59],flip8:[93,129,52]}
const cameraBars={
  '10s':[22,18,65,31],'10plus':[22,18,65,31],
  s20a:[25,11,40,42],s20b:[25,11,42,40],s20c:[28,11,54,49]
}
const proLenses={
  '18p':[[29,16],[29,34],[46,26]],
  '18pm':[[29,16],[29,32],[44,25]]
}
const clamp=x=>Math.min(1,Math.max(0,x))
function material(data,width,bounds,units,key){
  const scale=width/units
  const [cx,cy,r]=(lenses[key]||[]).map(n=>n*scale)
  const [right,screen]=(shoulders[units===146?'photo:'+key:key]||[]).map(n=>Math.round(n*scale))
  const [x1,y1,x2,y2,skip=0]=bounds.map(n=>Math.round(n*width/units))
  const fold=foldEdges[key],bar=cameraBars[key],glass=proLenses[key]
  const lum=i=>data[i]*.299+data[i+1]*.587+data[i+2]*.114
  // Sample mid-panel to preserve the source's relative lighting and texture.
  const sample=[]
  for(let y=Math.floor((y1+y2)/2);y<y1+(y2-y1)*.85;y++)
    for(let x=x1+5;x<x2-5;x++)sample.push(lum((y*width+x)*3))
  sample.sort((a,b)=>a-b)
  const mid=sample[Math.floor(sample.length/2)]
  const pixels=[]
  function edgeAt(y){
    if(key==='0')return Math.round(215*scale)
    if(key==='11'&&units===146&&y>141*scale)return Math.round(125*scale)
    if(fold){
      const [hinge,end,foot]=fold
      return Math.round(x2+(foot*scale-x2)*clamp((y/scale-hinge)/(end-hinge)))
    }
    return y<screen?right:x2
  }
  for(let y=Math.max(y1,skip);y<y2;y++)for(let x=x1,end=edgeAt(y);x<end;x++){
    const i=(y*width+x)*3,l=lum(i)
    // Include the prominent metal frame on the paired Pro Max artwork,
    // leaving the rounded display and its wallpaper untouched.
    if(key==='0'&&x>=x2&&y>=screen){
      const dx=Math.max(0,Math.abs(x/scale-165)-34),dy=Math.max(0,Math.abs(y/scale-122)-85)
      if(dx*dx+dy*dy<144)continue
    }
    if(bar&&x>=bar[0]*scale&&x<=bar[2]*scale&&y>=bar[1]*scale&&y<=bar[3]*scale)continue
    if(glass&&y<43*scale&&glass.some(([a,b])=>(x/scale-a)**2+(y/scale-b)**2<7.3**2))continue
    if(r&&(x-cx)**2+(y-cy)**2<r*r)continue
    const edge=Math.min(x-x1,x2-x,y-y1,y2-y)
    const optics=y-y1<(y2-y1)*.36&&!r&&!bar&&!fold&&!glass
    const inside=edge>scale*4
    const mask=(inside?1:clamp((255-l)/6))*(optics?clamp((l-9)/Math.min(45,mid*.48)):1)
    if(!mask)continue
    // Compress highlights on white backs and shadows on black ones. Stretching
    // those small ranges to full contrast would turn JPEG noise into blotches.
    const light=(l-mid)/(l>mid?Math.max(105,255-mid):Math.max(112,mid))
    pixels.push([i,mask,light])
  }
  return shade=>{
    const rgb=shade.slice(1).match(/../g).map(v=>parseInt(v,16))
    const copy=Buffer.from(data)
    for(const [i,mask,light] of pixels)for(let c=0;c<3;c++){
      const target=rgb[c]+light*(light>0?Math.max(10,Math.min(162,255-rgb[c])):Math.max(23,Math.min(178,rgb[c])))
      copy[i+c]=Math.round(255*clamp((data[i+c]+mask*(target-data[i+c]))/255))
    }
    return copy
  }
}
export async function previews(){
  const dir='dist/finishes'
  await mkdir(dir,{recursive:true})
  const entries={}
  async function add(image,photo,bounds,units,colors){
    const {data,info}=await photo.flatten({background:'#fff'}).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true})
    const render=material(data,info.width,bounds,units,image.split('/').pop().split('.')[0])
    const row={}
    await Promise.all([...new Set(colors.map(finishKey))].map(async key=>{
      const shade=finishShade(key)
      if(!shade)throw Error('Missing finish: '+image+' '+key)
      const output=await sharp(render(shade),{raw:info}).webp({quality:86}).toBuffer()
      const id=createHash('sha256').update(output).digest('hex').slice(0,16)
      await writeFile(dir+'/'+id+'.webp',output)
      row[key]=id
    }))
    entries[image]=Object.fromEntries(Object.entries(row).sort())
  }
  for(const [sprite,source,tileset] of [['','phones.png',tiles],['grid:','phone-grid.webp',extra]]){
    const base=sharp('public/'+source)
    const size=(await base.metadata()).width/4
    for(const [i,entry] of tileset.entries()){
      const tile=base.clone().extract({left:i%4*size,top:Math.floor(i/4)*size,width:size,height:size})
      await add(sprite+i,tile,entry.slice(0,4),235,entry[4].split('|'))
    }
  }
  const {devices}=JSON.parse(await readFile('../src/main/resources/phones-2026-12-19.json','utf8'))
  for(const {image,variants} of devices){
    const region=backs[image.split('/').pop().split('.')[0]]
    if(!region)continue
    const photo=sharp('public'+image).resize(400,400,{fit:'contain',background:'#fff'})
    await add(image,photo,region,146,variants.map(o=>o.color))
  }
  const keep=new Set(Object.values(entries).flatMap(row=>Object.values(row)))
  for(const file of await readdir(dir)){
    if(/^[a-f0-9]{16}\.webp$/.test(file)&&!keep.has(file.slice(0,16)))await unlink(dir+'/'+file)
  }
  return entries
}
