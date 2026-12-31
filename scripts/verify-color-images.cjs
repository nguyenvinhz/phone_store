// Only on the loopback test store. No real photo host or live inventory writes.
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const base='http://127.0.0.1:8091/'
const photo='https://images.example.test/blue.webp'
const button=(page,name)=>page.getByRole('button',{name,exact:true})
async function run(){
  const browser=await chromium.launch({channel:process.env.MOBIGO_BROWSER_CHANNEL||'chrome',headless:true})
  const admin=await browser.newPage({viewport:{width:1280,height:860}})
  const buyer=await browser.newPage({viewport:{width:375,height:780}})
  const get=async path=>(await admin.request.get(base+'api/'+path)).json()
  const post=(path,data)=>admin.request.post(base+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
  const errors=[]
  let offer,removed=false
  try{
    for(const p of [admin,buyer]){
      p.setDefaultTimeout(8000)
      p.on('pageerror',e=>errors.push(e.message))
      await p.route('https://images.example.test/**',route=>route.fulfill({status:404}))
    }
    const health=await get('health')
    assert.ok(health.revision==='local'&&!health.payos&&!(await get('store')).live)
    const password=fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1]
    assert.ok((await post('login',{email:'admin@mobigo.vn',password})).ok())
    const data=await get('catalog')
    const model=data.models.find(m=>m.name==='Samsung Galaxy S25+')
    const matching=d=>d.offers.filter(o=>o.model===model.id&&o.color==='Xanh navy')
    const variants=matching(data)
    assert.equal(variants.length,2)
    assert.ok(variants.every(o=>!o.colorImage))
    offer=variants[0]
    const url=base+'#phone/'+model.id+'/'+offer.id
    await buyer.goto(url)
    const visual=buyer.locator('.visual')
    const preview=await visual.locator('img[data-photo=preview]').getAttribute('src')
    const file='frontend/dist'+preview
    assert.ok(fs.existsSync(file))
    await admin.route(photo,route=>route.fulfill({path:file}))
    await admin.goto(base+'#management')
    await admin.getByRole('searchbox',{name:'Tìm trong kho'}).fill('#'+offer.id)
    const edit=button(admin,'Ảnh màu Xanh navy '+model.name+' '+offer.storage+' GB')
    await edit.click()
    const dialog=admin.getByRole('dialog',{name:'Ảnh theo màu'})
    const input=dialog.getByLabel('Đường dẫn ảnh HTTPS')
    const save=button(dialog,'Lưu ảnh')
    await input.fill('http://images.example.test/insecure.png')
    assert.ok(await save.isDisabled())
    await input.fill('https://images.example.test/missing.jpg')
    await dialog.getByText(/Không tải được ảnh/).waitFor()
    assert.ok(await save.isDisabled())
    await input.fill(photo)
    await dialog.getByText(/Kiểm tra màu máy/).waitFor()
    await save.click()
    await dialog.waitFor({state:'detached'})
    await admin.locator('.stock-item img[data-photo=store]').first().waitFor()
    const latest=matching(await get('catalog'))
    assert.ok(latest.every(o=>o.colorImage===photo&&o.photoRevision!=null))
    assert.deepEqual(latest.map(o=>({...o,colorImage:null,photoRevision:null})),variants)

    // On the shopper's device the same URL can be unavailable, slow or valid.
    const refresh=buyer.waitForResponse(base+'api/catalog')
    await buyer.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await refresh
    await visual.locator('img[data-photo=preview]').waitFor()
    assert.equal(await visual.locator('img').getAttribute('src'),preview)
    let release
    const hold=new Promise(resolve=>{release=resolve})
    await buyer.route(photo,async route=>{await hold;await route.fulfill({path:file})})
    await buyer.reload({waitUntil:'domcontentloaded'})
    await visual.locator('img[data-photo=store]').waitFor()
    await button(buyer.locator('.product'),'Bạc').click()
    release()
    await visual.locator('img[data-photo=preview][data-color="Bạc"]').evaluate(el=>el.decode())
    await button(buyer.locator('.product'),'Xanh navy').click()
    await visual.locator('img[data-photo=store]').evaluate(el=>el.decode())
    assert.equal(await visual.locator('img').getAttribute('src'),photo)
    await edit.click()
    await button(dialog,'Gỡ ảnh riêng').click()
    await button(dialog,'Xác nhận gỡ ảnh').click()
    await dialog.waitFor({state:'detached'})
    assert.deepEqual(matching(await get('catalog')),variants)
    removed=true
    await buyer.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await visual.locator('img[data-photo=preview][data-color="Xanh navy"]').waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS owner photo preview, HTTPS, sharing by color, broken and slow images, removal and unchanged stock')
  }finally{
    try{
      if(offer&&!removed)await post('inventory/'+offer.id+'/color-image',{image:'',previous:photo})
    }finally{await browser.close()}
  }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
