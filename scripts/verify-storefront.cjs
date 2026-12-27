// Exercise the reported storefront issues on the loopback test instance only.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const base='http://127.0.0.1:8091/'
const channel=process.env.MOBIGO_BROWSER_CHANNEL||'chrome'
const button=(el,name)=>el.getByRole('button',{name,exact:true})
const phone='iPhone 17 Pro Max'
const samsung='Samsung Galaxy S25 Ultra'

async function check(page,width){
  const click=name=>button(page,name).click()
  const dialog=page.getByRole('dialog')
  const favorites=()=>page.getByRole('link',{name:'Yêu thích',exact:true}).click()
  const errors=[],posts=[]
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.url())})
  const health=await (await page.request.get(base+'api/health')).json()
  assert.equal(health.revision,'local')
  assert.equal(health.payos,false)
  const catalog=await (await page.request.get(base+'api/catalog')).json()
  const model=catalog.models.find(m=>m.name===phone)
  const silver=catalog.offers.find(o=>o.model===model.id&&o.storage===512&&o.color==='Bạc')
  const href='#phone/'+model.id+'/'+silver.id
  const price=n=>new Intl.NumberFormat('vi-VN').format(n)+'₫'
  await page.goto(base+href)
  await click('So sánh')
  await click('Chọn thêm máy')
  const find=dialog.getByRole('searchbox')
  await find.waitFor()
  assert.ok(await find.evaluate(el=>el===document.activeElement))
  assert.equal(await dialog.getByText(phone,{exact:true}).count(),0)
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await find.fill('khong-tim-thay-345')
  await dialog.getByText(/Không tìm thấy máy/).waitFor()
  await page.keyboard.press('Escape')
  await click('Chọn thêm máy')
  await find.fill('s25 ultra')
  await dialog.getByText(samsung,{exact:true}).click()
  await click('So sánh (2)')
  const table=page.locator('.comparison')
  await table.getByText('512 GB · Bạc',{exact:true}).waitFor()
  await click('Thêm máy')
  assert.equal(await dialog.getByText(samsung,{exact:true}).count(),0)
  await find.fill('iphone 17')
  await dialog.getByText('iPhone 17',{exact:true}).click()
  await table.getByText('iPhone 17',{exact:true}).waitFor()
  assert.equal(await table.locator('thead a').count(),3)
  assert.equal(await button(page,'Thêm máy').count(),0)
  await table.getByText(phone,{exact:true}).click()
  await click('Thêm yêu thích')
  await click('Cam vũ trụ')
  await click('Thêm yêu thích')
  await favorites()
  const cards=page.locator('.card')
  await cards.nth(1).waitFor()
  assert.equal(await cards.locator('.compare[aria-pressed=true]').count(),1)
  await button(cards.filter({hasText:'Cam vũ trụ'}),'So sánh').click()
  await button(cards.filter({hasText:'Bạc'}),'So sánh').click()
  await button(page,'So sánh (3)').waitFor()
  await cards.filter({hasText:'Cam vũ trụ'}).getByRole('button',{name:'Bỏ yêu thích'}).click()
  await page.reload()
  const card=page.locator('.card')
  await card.getByText(price(silver.price),{exact:true}).waitFor()
  assert.equal(await card.count(),1)
  assert.deepEqual(await card.locator('.specs span').allTextContents(),['512 GB','Bạc'])
  assert.equal(await card.locator('a').getAttribute('href'),href)
  await card.locator('a').click()
  await page.locator('.product').waitFor()
  assert.deepEqual(await page.locator('.product .choice.selected').allTextContents(),['512 GB','Bạc'])
  await favorites()
  // Simulate a stock and price change without altering the warehouse.
  await page.route('**/api/catalog',route=>{
    const updated=structuredClone(catalog)
    const offer=updated.offers.find(o=>o.id===silver.id)
    offer.stock=0
    offer.price+=1000
    return route.fulfill({json:updated})
  },{times:1})
  await page.reload()
  await card.getByText(price(silver.price+1000),{exact:true}).waitFor()
  assert.equal(await card.locator('a').getAttribute('href'),href)
  assert.ok(await card.getByRole('button',{name:/vào giỏ/}).isDisabled())
  await click('Đăng nhập')
  const email=dialog.locator('[name=email]')
  for(const mode of ['Đăng nhập','Chưa có tài khoản? Đăng ký','Quên mật khẩu?']){
    if(mode!=='Đăng nhập')await click(mode)
    const submit=button(dialog,mode==='Đăng nhập'?mode:'Gửi mã xác thực')
    await submit.click()
    await dialog.getByText('Vui lòng nhập địa chỉ email.',{exact:true}).waitFor()
    assert.equal(await email.getAttribute('aria-invalid'),'true')
    for(const bad of ['email','abc@domain']){
      await email.fill(bad)
      await submit.click()
      await dialog.getByText('Địa chỉ email không hợp lệ.',{exact:true}).waitFor()
    }
    await email.fill('buyer@mobigo.vn')
    assert.equal(await dialog.getByRole('alert').count(),0)
    if(mode!=='Đăng nhập')await click('Đã có tài khoản? Đăng nhập')
  }
  assert.deepEqual(posts,[])
  // A returning customer can have the old numeric IDs and a guest favorite.
  await page.evaluate(id=>localStorage.setItem('mg-likes4',JSON.stringify([id,id])),catalog.models.find(m=>m.name===samsung).id)
  await email.fill('buyer@mobigo.vn')
  await dialog.locator('[name=password]').fill(fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1])
  await button(dialog,'Đăng nhập').click()
  await dialog.waitFor({state:'detached'})
  await page.reload()
  await cards.getByText(samsung,{exact:true}).waitFor()
  assert.equal(await cards.count(),2)
  await cards.locator('a[href="'+href+'"]').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS',channel,width,'comparison picker, saved variants, price/stock refresh, Vietnamese auth, legacy favorites and sign-in')
}

async function run(){
  const browser=await chromium.launch({channel,headless:true})
  try{
    for(const width of [1366,360]){
      const page=await browser.newPage({viewport:{width,height:820},locale:'en-US'})
      try{await check(page,width)}finally{await page.close()}
    }
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
