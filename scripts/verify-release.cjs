// A disposable, local release database with mail capture and dummy payOS options. Never submit payment.
const {chromium}=require(require('node:fs').existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const url='http://127.0.0.1:8092/'
const password=fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1]
async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const errors=[]
  try{
    const buyer=await browser.newPage({viewport:{width:375,height:840}})
    const admin=await browser.newPage({viewport:{width:1390,height:920}})
    const staff=await browser.newPage({viewport:{width:1100,height:800}})
    for(const page of [buyer,admin,staff]){
      page.setDefaultTimeout(6500)
      page.on('pageerror',e=>errors.push(e.message))
    }
    const post=(page,path,data)=>page.request.post(url+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
    const register=async(page,prefix)=>{
      const email=prefix+Date.now()+'@example.com'
      const pass=require('node:crypto').randomUUID()+'Ab3!'
      assert.ok((await post(page,'auth/email-code',{purpose:'REGISTER',email})).ok())
      const code=fs.readFileSync('.local/mail-capture/REGISTER-'+Buffer.from(email).toString('hex')+'.txt','utf8').trim()
      assert.ok((await post(page,'register',{email,name:'Release '+prefix,password:pass,code})).ok())
      return email
    }
    const button=(page,name)=>page.getByRole('button',{name,exact:true})
    const clean=async page=>{
      const body=await page.locator('body').innerText()
      assert.doesNotMatch(body,/mô phỏng|đặt thử|chế độ trải nghiệm|đơn mẫu|giá mẫu|kho mẫu|dữ liệu mẫu|MAU-|thanh toán thử/i)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),page.url())
    }
    const profile=await (await buyer.request.get(url+'api/store')).json()
    assert.ok(profile.stockSales&&profile.live&&!profile.samples&&profile.open)
    assert.equal((await buyer.request.get(url+'api/sample-orders')).status(),404)
    await register(buyer,'buyer')
    const email=await register(staff,'sales')
    assert.ok((await post(admin,'login',{email:'admin@mobigo.vn',password})).ok())
    assert.ok((await post(admin,'staff',{email,job:'SALES'})).ok())
    await admin.goto(url+'#management')
    await button(admin,'Nhập Excel').waitFor()
    await admin.getByText('Đang nhận đơn',{exact:true}).waitFor()
    await clean(admin)
    await admin.goto(url+'#pickup-desk')
    await admin.locator('.pickup-card').first().waitFor()
    assert.equal(await admin.locator('.pickup-card').count(),3)
    const get=async(pg,path)=>{
      const res=await pg.request.get(url+'api/'+path)
      assert.ok(res.ok(),path+' '+res.status())
      return res.json()
    }
    const orders=async(pg,sales=false)=>get(pg,'orders?sales='+sales)
    const work=(await orders(staff,true)).filter(o=>o.payment==='INTERNAL')
    assert.equal(work.length,4)
    assert.ok(work.every(o=>o.total===0))
    assert.equal((await orders(buyer)).length,0)
    const {offers}=await get(buyer,'catalog')
    assert.ok(offers.length>=476&&offers.every(o=>o.stock>=0&&o.onlineStock==null))
    const sku=offers.find(o=>o.price>=10000000&&o.stock>3&&o.openingStock)
    async function balance(offer,expected){
      const stock=await get(buyer,'catalog/stock?online=true')
      assert.equal(stock[offer],expected)
      assert.equal((await get(admin,'inventory')).offers.find(o=>o.id===offer).stock,expected)
    }
    function card(page,code){return page.locator('article.order').filter({hasText:code})}
    async function step(page,code,title,reason=''){
      await button(card(page,code),title).click()
      const dialog=page.locator('dialog')
      if(reason)await dialog.locator('input[name=reason]').fill(reason)
      if(title.includes('đủ máy'))await dialog.getByRole('checkbox').check()
      await button(dialog,'Xác nhận').click()
      await dialog.waitFor({state:'detached'})
    }
    const link=url+'#phone/'+sku.model+'/'+sku.id
    await buyer.goto(link)
    await button(buyer,'Mua ngay').waitFor()
    await clean(buyer)
    await button(buyer,'Tăng số lượng').click()
    await button(buyer,'Thêm vào giỏ').click()
    await buyer.getByRole('link',{name:'Giỏ hàng',exact:true}).click()
    await button(buyer,'Thanh toán').click()
    await buyer.getByLabel('Nhận tại cửa hàng',{exact:true}).check()
    await buyer.getByRole('radio',{name:/Bến Thành/}).check()
    await buyer.locator('input[name=phone]').fill('0900000000')
    await clean(buyer)
    await button(buyer,'Giữ máy tại cửa hàng').click()
    await buyer.getByRole('link',{name:'Theo dõi đơn hàng'}).click()
    const pickup=(await orders(buyer)).find(o=>o.pickupName)
    assert.ok(pickup.appointment)
    await balance(sku.id,sku.stock-2)
    await staff.goto(url+'#sales')
    await step(staff,pickup.code,'Xác nhận đơn')
    await step(staff,pickup.code,'Báo sẵn sàng nhận','12 đường vào trung tâm')
    await buyer.reload()
    await card(buyer,pickup.code).getByText(/12 đường vào trung tâm/).first().waitFor()
    await step(buyer,pickup.code,'Hủy đơn','Thay đổi kế hoạch nhận máy')
    await balance(sku.id,sku.stock)
    console.log('PASS pickup: cart, two units, confirmed address, staff and customer stock reversal')
    await buyer.goto(link)
    await button(buyer,'Mua ngay').click()
    await buyer.locator('input[name=phone]').fill('0900000000')
    await buyer.locator('input[name=address]').fill('12 đường vào trung tâm')
    await buyer.getByRole('button',{name:/Dùng MOBI200/}).click()
    await buyer.getByText('Cọc sau khi xác nhận').waitFor()
    await clean(buyer)
    await button(buyer,'Đặt giao và chờ xác nhận cọc').click()
    await buyer.locator('article.order').getByText('Chờ kiểm hàng',{exact:true}).first().waitFor()
    const order=(await orders(buyer)).find(o=>o.status==='AWAITING_STOCK')
    assert.equal(order.deposit,(sku.price-200000)/10)
    await balance(sku.id,sku.stock-1)
    assert.equal((await post(buyer,'payos/'+order.code+'/link',{})).status(),409)
    await staff.reload()
    await step(staff,order.code,'Xác nhận đủ máy và mở cọc')
    await buyer.reload()
    await card(buyer,order.code).getByRole('button',{name:/Đặt cọc qua payOS/}).waitFor()
    await clean(buyer)
    await step(buyer,order.code,'Hủy đơn','Chuyển sang nhận tại cửa hàng')
    await balance(sku.id,sku.stock)
    console.log('PASS delivery: MOBI200, reset stock, no link until approval, no payment submitted')
    await admin.goto(url+'#sales')
    const job=work.find(o=>o.status==='INTERNAL_NEW')
    if(job){
      const offer=job.items[0].offer
      const before=(await get(buyer,'catalog/stock'))[offer]
      await step(admin,job.code,'Nhận kiểm hàng')
      await step(admin,job.code,'Hoàn tất và trả về kho')
      await balance(offer,before+1)
      assert.equal((await orders(buyer)).some(o=>o.code===job.code),false)
    }
    await clean(admin)
    await clean(staff)
    assert.equal((await buyer.request.get(url+'api/orders?sales=true')).status(),403)
    assert.equal((await orders(buyer)).some(o=>o.isTrial),false)
    assert.equal(await admin.getByRole('link',{name:'Đơn khách giả lập'}).count(),0)
    assert.deepEqual(errors,[])
    console.log('PASS 476 stock balances, internal orders, mobile, no payment activity')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
