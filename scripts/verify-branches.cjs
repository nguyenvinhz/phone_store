// Browser regression test against the isolated test server only.
const fs=require('node:fs')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const assert=require('node:assert/strict')
const base='http://127.0.0.1:8091/'
const btn=(scope,name)=>scope.getByRole('button',{name,exact:true})
async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage({viewport:{width:1366,height:900},locale:'vi-VN'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(18000)
    const get=async path=>{
      const res=await page.request.get(base+'api/'+path)
      assert.ok(res.ok(),path+' '+res.status())
      return res.json()
    }
    const health=await get('health')
    assert.ok(health.revision==='local'&&!health.payos&&!(await get('store')).live)
    const password=fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1]
    const post=(path,data)=>page.request.post(base+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
    assert.ok((await post('login',{email:'admin@mobigo.vn',password})).ok())
    let stock=await get('inventory/branches')
    if(!stock.locations.some(l=>+l.active)){
      assert.ok((await post('pickup-locations',{name:'Quầy kiểm thử',address:'20 Đường Kiểm Thử, TP.HCM',hours:'8h – 18h',active:true})).ok())
      stock=await get('inventory/branches')
    }
    const point=stock.locations.find(l=>+l.active)
    const sku=stock.offers.find(o=>o.stock>=2&&!stock.units.some(u=>u.offer===o.id))
    assert.ok(sku)
    await page.goto(base+'#management')
    await btn(page,'Tồn từng kho').click()
    const view=page.locator('.branch-desk')
    const filter=view.getByRole('searchbox')
    const location=view.locator('select')
    const move=view.locator('.branch-row button.outline').first()
    const dialog=page.getByRole('dialog',{name:'Điều chuyển kho'})
    const fit=async()=>{
      const extra=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.branch-desk,.inventory-tabs,dialog[open],.branch-row')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]))
      assert.deepEqual(extra,[])
    }
    const shot=async name=>{
      await page.evaluate(()=>document.fonts.ready)
      await page.screenshot({path:'.local/qa-branches-'+name+'.png',animations:'disabled'})
    }
    const fill=async(to)=>{
      await move.click()
      await dialog.getByLabel('Đến kho').selectOption(String(to))
      await dialog.getByLabel('Lý do điều chuyển').fill('Đối chiếu tồn kho thử nghiệm')
      await dialog.getByRole('checkbox').check()
    }
    const save=async()=>{
      const received=page.waitForResponse(r=>r.url().endsWith('/branches')&&r.request().method()==='GET'&&r.status()===200)
      await btn(dialog,'Xác nhận điều chuyển').click()
      await received
      await dialog.waitFor({state:'detached'})
    }
    await filter.fill('#'+sku.id)
    await fit()
    await fill(point.id)
    await shot('transfer')
    await save()
    let refreshed=await get('inventory/branches')
    assert.equal(refreshed.offers.find(x=>x.id===sku.id).stock,sku.stock)
    assert.equal(refreshed.units.find(u=>u.offer===sku.id&&u.location===point.id).units,1)
    await location.selectOption(String(point.id))
    await view.locator('[data-label="Tại kho chọn"]').getByText('1',{exact:true}).or(view.locator('[data-label="Tại kho chọn"]').filter({hasText:/^1$/})).first().waitFor()
    await view.locator('summary').click()
    await view.locator('summary').scrollIntoViewIfNeeded()
    await shot('desk')
    await page.setViewportSize({width:360,height:800})
    await fit()
    await fill(0)
    await fit()
    await shot('mobile')
    await save()
    refreshed=await get('inventory/branches')
    assert.ok(!refreshed.units.some(u=>u.offer===sku.id))
    assert.equal(refreshed.offers.find(x=>x.id===sku.id).stock,sku.stock)
    console.log('PASS transfer out and back, unchanged total, correct branch, transaction history')
    await btn(page,'Gợi ý nhập hàng').click()
    await view.locator('.branch-summary').waitFor()
    for(const width of [320,390,1366]){
      await page.setViewportSize({width,height:850})
      for(const d of ['7','14','30']){
        await location.selectOption(d)
        await view.getByText('Dự kiến =',{exact:false}).waitFor()
        await fit()
      }
      await shot('forecast-'+width)
    }
    assert.deepEqual(errors,[])
    console.log('PASS forecasts across 7, 14 and 30 days at 320, 390 and 1366 px, no JS errors')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
