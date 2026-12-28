// Exercise the reported storefront issues on the loopback test instance only.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const base='http://127.0.0.1:8091/'
const channel=process.env.MOBIGO_BROWSER_CHANNEL||'chrome'
const button=(el,name)=>el.getByRole('button',{name,exact:true})
const phone='iPhone 17 Pro Max'
const samsung='Samsung Galaxy S25 Ultra'

async function chooseVersion(page,catalog,silver){
  const data=structuredClone(catalog)
  const versions=data.offers.filter(o=>o.model===silver.model)
  const orange=versions.find(o=>o.storage===256&&o.color==='Cam vũ trụ')
  const dark=versions.find(o=>o.storage===256&&o.color==='Xanh đậm')
  for(const o of versions)o.stock=[orange.id,dark.id,silver.id].includes(o.id)?4:0
  const fixture=route=>route.fulfill({json:data})
  await page.route('**/api/catalog',fixture)
  await page.reload()
  const card=page.locator('.card').filter({hasText:phone}).first()
  const dialog=page.getByRole('dialog')
  await button(card,'Bạc').click()
  assert.ok(await button(card,'Thêm '+phone+' vào giỏ').isDisabled())
  await button(card,'Xanh đậm').click()
  assert.equal(await card.locator('.cardlink').getAttribute('href'),'#phone/'+dark.model+'/'+dark.id)
  assert.equal(await card.locator('.prices b').innerText(),new Intl.NumberFormat('vi-VN').format(dark.price)+'₫')
  await button(card,'Xem nhanh '+phone).click()
  assert.equal(await button(dialog,'Xanh đậm').getAttribute('aria-pressed'),'true')
  await button(dialog,'512 GB').click()
  assert.equal(await button(dialog,'Bạc').getAttribute('aria-pressed'),'true')
  assert.equal(await dialog.getByRole('link',{name:'Xem chi tiết'}).getAttribute('href'),'#phone/'+silver.model+'/'+silver.id)
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await button(dialog,'Thêm vào giỏ').click()
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mg-cartguest'))[0].id),silver.id)
  await card.locator('.cardlink').click()
  await button(page.locator('.product'),'512 GB').click()
  await page.reload()
  await page.locator('.product .choice.selected').filter({hasText:'Bạc'}).waitFor()
  await button(page,'MobiGo trang chủ').click()
  assert.equal(await page.locator('.product-strip a').first().getAttribute('href'),'#phone/'+silver.model+'/'+silver.id)
  await page.unroute('**/api/catalog',fixture)
}

async function cartVariants(page,catalog,silver){
  const choices=catalog.offers.filter(o=>o.model===silver.model&&o.storage===512)
  const orange=choices.find(o=>o.color==='Cam vũ trụ')
  const data=structuredClone(catalog)
  for(const item of data.offers)if([silver.id,orange.id].includes(item.id))item.stock=4
  const fixture=route=>route.fulfill({json:data})
  await page.route('**/api/catalog',fixture)
  await page.evaluate(items=>localStorage.setItem('mg-cartguest',JSON.stringify(items)),[
    {id:silver.id,qty:2},{id:orange.id,qty:1,selected:false}
  ])
  await page.goto(base+'#cart')
  await page.reload()
  const dialog=page.getByRole('dialog')
  const lines=page.locator('.cart-items .cartline')
  await lines.nth(1).waitFor()
  const edit=()=>lines.first().locator('.change-variant').click()
  await edit()
  await button(dialog,'Cam vũ trụ').click()
  assert.ok(await button(dialog,'Gộp phiên bản').isDisabled())
  await page.keyboard.press('Escape')
  await page.getByLabel('Chọn tất cả').check()
  await edit()
  await button(dialog,'Cam vũ trụ').click()
  await button(dialog,'Gộp phiên bản').click()
  assert.equal(await lines.count(),1)
  assert.equal(await lines.locator('.qty b').innerText(),'3')
  await edit()
  await button(dialog,'Bạc').click()
  await button(dialog,'Cập nhật giỏ').click()
  await page.reload()
  await lines.locator('.change-variant').filter({hasText:'512 GB · Bạc'}).waitFor()
  assert.equal(await lines.locator('.line-total b').innerText(),new Intl.NumberFormat('vi-VN').format(silver.price*3)+'₫')
  await page.unroute('**/api/catalog',fixture)
  await page.evaluate(()=>localStorage.removeItem('mg-cartguest'))
}

async function pickupDeadlines(page){
  const now=Date.now()
  const common={recipient:'Khách thử',phone:'0900000000',pickupName:'Điểm nhận thử',pickupHours:'09:00–19:00',
    address:'12 đường Kiểm Thử, Thành phố Mẫu',createdMs:now,items:[],events:[],status:'READY_FOR_PICKUP',
    total:10000000,balance:10000000,payment:'COD',shipping:0,discount:0}
  const orders=[7200,-10,1600,9000].map((seconds,i)=>({...common,code:'MGHOLD'+i,
    pickupSecondsLeft:seconds,pickupExpires:now+seconds*1000}))
  orders[0].status='CONFIRMED'
  orders[3].status='DELIVERED'
  await page.route('**/api/orders?sales=false',route=>route.fulfill({json:orders}))
  await page.goto(base+'#orders')
  const rows=page.locator('article.order')
  await rows.nth(1).getByText(/Đã hết hạn giữ máy/).waitFor()
  assert.equal(await button(rows.nth(1),'Hủy đơn').count(),0)
  await page.getByLabel('Trạng thái',{exact:true}).selectOption('PICKUP_HOLD')
  assert.deepEqual(await rows.locator('.order-title h3').allTextContents(),['MGHOLD2','MGHOLD0'])
  await rows.first().getByText('Còn 26 phút').waitFor()
  await rows.last().getByText(/Hạn chuẩn bị/).waitFor()
  assert.ok(await rows.first().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
}

// Intercept every submission, including retries. Exercise the real quote API once
// the synthetic stale catalog has been replaced by current inventory.
async function checkoutChanges(page,catalog,silver){
  const session=await (await page.request.get(base+'api/me')).json()
  const storage='mg-cart'+session.id
  const stale=structuredClone(catalog)
  const stocked=catalog.offers.find(o=>o.model===silver.model&&o.stock>=1&&o.stock<10)
    ||catalog.offers.find(o=>o.stock>=1&&o.stock<10)
  assert.ok(stocked)
  const earlier=stale.offers.find(o=>o.id===stocked.id)
  earlier.price+=125000
  earlier.stock++
  const qty=earlier.stock
  const soldOut=stale.offers.find(o=>o.id===silver.id)
  const alternate=stale.offers.find(o=>o.model===silver.model&&o.storage===silver.storage&&o.color==='Cam vũ trụ')
  const basket=[{id:silver.id,qty:1},{id:alternate.id,qty:1}]
  const cart=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storage)
  const submit=button(page,'Xác nhận đặt hàng')
  const sent=[]
  await page.route('**/api/checkout',route=>{
    sent.push(route.request().postDataJSON())
    return route.abort('failed')
  })
  await page.route('**/api/checkouts/*',route=>route.fulfill({json:[]}))
  await page.evaluate(({key,basket})=>localStorage.setItem(key,JSON.stringify(basket)),{key:storage,basket})
  await page.route('**/api/catalog',route=>route.fulfill({json:stale}),{times:1})
  await page.goto(base+'#buy/'+stocked.id+'/'+qty)
  await page.reload()
  const address='12 đường Kiểm Thử, Thành phố Mẫu'
  await page.locator('[name=phone]').fill('0900000000')
  await page.locator('[name=address]').fill(address)
  await page.locator('[name=note]').fill('Gọi trước khi giao')
  await page.getByLabel('Gửi yêu cầu hóa đơn điện tử').check()
  await button(page,'Cập nhật giá và tồn kho').click()
  await button(page,'Giảm còn '+stocked.stock+' máy').click()
  await page.locator('.parcel').waitFor()
  assert.ok(await submit.isDisabled())
  assert.equal(await page.locator('.quote-review del').innerText(),new Intl.NumberFormat('vi-VN').format(earlier.price)+'₫')
  await button(page,'Đồng ý giá mới').click()
  assert.ok(await submit.isEnabled())
  await Promise.all([page.waitForResponse(r=>r.url().includes('/api/checkouts/')),submit.click()])
  await page.locator('.parcel').waitFor()
  assert.equal(sent.length,1)
  assert.deepEqual(sent[0].items,[{offer:stocked.id,qty:stocked.stock,price:stocked.price}])
  assert.equal(await page.locator('[name=address]').inputValue(),address)
  assert.equal(await page.locator('[name=note]').inputValue(),'Gọi trước khi giao')
  assert.ok(await page.getByLabel('Gửi yêu cầu hóa đơn điện tử').isChecked())
  assert.deepEqual(await cart(),basket)

  // Keep a sold-out item in the cart without purchasing it, then test direct replacement.
  soldOut.stock=0
  alternate.stock=3
  alternate.price=9000000
  const data=structuredClone(stale)
  await page.route('**/api/catalog',route=>route.fulfill({json:data}))
  await page.route('**/api/quote',route=>{
    const {items}=route.request().postDataJSON()
    const lines=items.map(({offer:id,qty,price})=>({id,qty,price,label:phone}))
    const subtotal=lines.reduce((total,l)=>total+l.price*l.qty,0)
    return route.fulfill({json:[{lines,subtotal,total:subtotal,discount:0,shipping:0,deposit:0}]})
  })
  await page.goto(base+'#checkout')
  await page.reload()
  await page.getByLabel('Mã giảm giá',{exact:true}).fill('MOBI200')
  await button(page,'Áp dụng').click()
  await button(page,'Để lại trong giỏ').click()
  await page.locator('.parcel').waitFor()
  await page.getByText(/Gỡ mã MOBI200 để tiếp tục/).waitFor()
  assert.ok(await submit.isDisabled())
  await button(page,'Gỡ mã').click()
  assert.ok(await submit.isEnabled())
  assert.equal(await page.locator('.quote-item').count(),1)
  const changed=await cart()
  assert.equal(changed[0].selected,false)
  await page.goto(base+'#buy/'+silver.id+'/1')
  await button(page,'Đổi phiên bản').click()
  const dialog=page.getByRole('dialog')
  await button(dialog,'Cam vũ trụ').click()
  await button(dialog,'Chọn phiên bản').click()
  await page.locator('.parcel').waitFor()
  assert.equal(page.url(),base+'#buy/'+alternate.id+'/1')
  assert.deepEqual(await cart(),changed)
  assert.equal(sent.length,1)
}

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
  await page.goto(base)
  await page.locator('.card').first().waitFor()
  await chooseVersion(page,catalog,silver)
  await cartVariants(page,catalog,silver)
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
  await pickupDeadlines(page)
  await checkoutChanges(page,catalog,silver)
  assert.deepEqual(errors,[])
  console.log('PASS',channel,width,'variants, quick view, recent phones, cart merging, comparison, favorites, Vietnamese auth, sign-in, pickup deadlines, checkout stock/price changes and retry')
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
