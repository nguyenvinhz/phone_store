// A disposable, local release database with mail capture and no payment credentials.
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
    assert.ok(profile.preorders&&profile.live&&!profile.samples&&!profile.open)
    assert.equal((await buyer.request.get(url+'api/sample-orders')).status(),404)
    await register(buyer,'buyer')
    const email=await register(staff,'sales')
    assert.ok((await post(admin,'login',{email:'admin@mobigo.vn',password})).ok())
    assert.ok((await post(admin,'staff',{email,job:'SALES'})).ok())
    await admin.goto(url+'#management')
    await button(admin,'Nhập Excel').waitFor()
    await admin.getByText('Đang nhận đơn online').waitFor()
    await admin.getByRole('button',{name:/^Sửa /}).first().click()
    await admin.getByLabel('Hạn mức nhận đơn online').waitFor()
    await admin.getByRole('button',{name:'Nhập kho đã kiểm',exact:true}).click()
    assert.equal(await admin.locator('input[name=stock]').inputValue(),'')
    await admin.keyboard.press('Escape')
    await clean(admin)
    await admin.goto(url+'#pickup-desk')
    await admin.locator('.pickup-card').first().waitFor()
    assert.equal(await admin.locator('.pickup-card').count(),3)
    await clean(admin)
    await buyer.goto(url)
    await buyer.getByText('Khám phá điện thoại',{exact:true}).last().waitFor()
    await clean(buyer)
    const {offers}=await (await buyer.request.get(url+'api/catalog')).json()
    assert.ok(offers.length>=476&&offers.every(o=>o.onlineStock>=2&&o.stock===0&&o.price>0))
    const chosen=offers.find(o=>o.price>=10000000&&o.onlineStock>=2)
    const checkOnline=async expected=>{
      const stock=await (await buyer.request.get(url+'api/catalog/stock?online=true')).json()
      assert.equal(stock[chosen.id],'online:'+expected)
      const inv=await (await admin.request.get(url+'api/inventory')).json()
      assert.equal(inv.offers.find(o=>o.id===chosen.id).onlineStock,expected)
    }
    const link=url+'#phone/'+chosen.model+'/'+chosen.id
    await buyer.goto(link)
    await button(buyer,'Mua ngay').waitFor()
    await clean(buyer)
    await button(buyer,'Tăng số lượng').click()
    await button(buyer,'Thêm vào giỏ').click()
    await buyer.getByRole('link',{name:'Giỏ hàng',exact:true}).click()
    await buyer.getByText('Giỏ hàng (2)',{exact:true}).waitFor()
    await clean(buyer)
    await button(buyer,'Đặt hàng').click()
    await button(buyer,'Hẹn nhận máy').click()
    await buyer.getByRole('button',{name:/Hồ Chí Minh · Bến Thành/}).click()
    await buyer.getByLabel('Số điện thoại',{exact:true}).fill('0900000000')
    await buyer.getByRole('checkbox',{name:/Áp dụng MOBI200/}).check()
    await clean(buyer)
    await button(buyer,'Xác nhận đặt hàng').click()
    const mine=buyer.locator('.preorder-desk article').first()
    await mine.getByText('Chờ xác nhận',{exact:true}).waitFor()
    await mine.getByText(/Đã áp dụng MOBI200/).waitFor()
    await mine.getByText(/Lê Lợi/).waitFor()
    await checkOnline(chosen.onlineStock-2)
    const code=await mine.locator('b').first().innerText()
    assert.match(code,/^DH-/)
    await clean(buyer)
    await staff.goto(url+'#sales')
    const card=staff.locator('.preorder-desk article').filter({hasText:code})
    await button(card,'Phản hồi khách').click()
    await staff.getByLabel('Nội dung phản hồi').fill('Cửa hàng đang kiểm tra hàng.')
    await button(staff,'Gửi phản hồi').click()
    await card.getByText('Đã phản hồi').waitFor()
    await checkOnline(chosen.onlineStock)
    await clean(staff)
    await buyer.reload()
    await buyer.getByText('Cửa hàng đang kiểm tra hàng.').first().waitFor()
    for(const kind of ['Giao tận nhà','Tư vấn trả góp']){
      await buyer.goto(link)
      await button(buyer,'Mua ngay').click()
      await button(buyer,kind).click()
      await buyer.getByLabel('Số điện thoại',{exact:true}).fill('0900000000')
      if(kind==='Giao tận nhà')await buyer.getByLabel('Địa chỉ giao hàng').fill('12 đường vào trung tâm')
      await button(buyer,kind==='Giao tận nhà'?'Xác nhận đặt hàng':'Gửi yêu cầu tư vấn').click()
      await button(buyer,'Hủy đơn online').waitFor()
      await checkOnline(chosen.onlineStock-1)
      await button(buyer,'Hủy đơn online').click()
      await button(buyer,'Xác nhận hủy').click()
      await button(buyer,'Hủy đơn online').waitFor({state:'detached'})
      await checkOnline(chosen.onlineStock)
    }
    for(const route of ['sample-orders','try','favorites','stores','trade-in','warranty','installments','invoices']){
      await buyer.goto(url+'#'+route)
      await buyer.locator('main h1,main h2').first().waitFor()
      await clean(buyer)
    }
    // Two signed-in customers compete for the last slot, then retry and cancel the winner.
    const rival=await browser.newPage()
    await register(rival,'second')
    const variant=offers.find(o=>o.onlineStock===2)
    const getRow=async()=> (await (await admin.request.get(url+'api/inventory')).json()).offers.find(o=>o.id===variant.id)
    const limit=async capacity=>post(admin,'inventory/'+variant.id+'/online',{
      capacity,active:true,price:variant.price,version:(await getRow()).version
    })
    assert.ok((await limit(1)).ok())
    const both=[buyer,rival]
    const requests=both.map(()=>({token:require('node:crypto').randomUUID(),preference:'INSTALLMENT',recipient:'Khách mua máy',
      phone:'0900000000',items:[{offer:variant.id,qty:1,price:variant.price}]}))
    const attempts=await Promise.all(both.map((page,i)=>post(page,'preorders',requests[i])))
    assert.deepEqual(attempts.map(r=>r.status()).sort(),[200,409])
    const winner=attempts.findIndex(r=>r.ok())
    const receipt=await attempts[winner].json()
    assert.deepEqual(await (await post(both[winner],'preorders',requests[winner])).json(),receipt)
    assert.equal((await getRow()).onlineStock,0)
    assert.ok((await post(both[winner],'preorders/'+receipt.code,{status:'CANCELLED'})).ok())
    assert.equal((await getRow()).onlineStock,1)
    assert.ok((await limit(2)).ok())
    assert.deepEqual(errors,[])
    console.log('PASS concurrent buyers, one last slot, duplicate retry and cancellation')
    console.log('PASS release catalog, 476 listings, pickup, coupon, delivery, installment consultation, stock, admin, sales reply, buyer cancellation, mobile and retired pages')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
