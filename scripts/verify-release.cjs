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
    await clean(admin)
    await buyer.goto(url)
    await buyer.getByText('Khám phá điện thoại',{exact:true}).last().waitFor()
    await clean(buyer)
    const {offers}=await (await buyer.request.get(url+'api/catalog')).json()
    assert.ok(offers.length>=476&&offers.every(o=>o.preorder&&o.stock===0&&o.price>0))
    const link=url+'#phone/'+offers[0].model+'/'+offers[0].id
    await buyer.goto(link)
    await button(buyer,'Đặt trước').waitFor()
    await clean(buyer)
    await button(buyer,'Tăng số lượng').click()
    await button(buyer,'Thêm vào giỏ').click()
    await buyer.getByRole('link',{name:'Giỏ hàng',exact:true}).click()
    await buyer.getByText('Giỏ hàng (2)',{exact:true}).waitFor()
    await clean(buyer)
    await button(buyer,'Đặt trước').click()
    await button(buyer,'Tư vấn trả góp').click()
    await clean(buyer)
    await button(buyer,'Gửi yêu cầu đặt trước').click()
    const mine=buyer.locator('.preorder-desk article').first()
    await mine.getByText('Chờ phản hồi').waitFor()
    const code=await mine.locator('b').first().innerText()
    assert.match(code,/^DT-/)
    await clean(buyer)
    await staff.goto(url+'#sales')
    const card=staff.locator('.preorder-desk article').filter({hasText:code})
    await button(card,'Phản hồi khách').click()
    await staff.getByLabel('Nội dung phản hồi').fill('Cửa hàng đang kiểm tra hàng.')
    await button(staff,'Gửi phản hồi').click()
    await card.getByText('Đã phản hồi').waitFor()
    await clean(staff)
    await buyer.reload()
    await buyer.getByText('Cửa hàng đang kiểm tra hàng.').first().waitFor()
    await buyer.goto(link)
    await button(buyer,'Đặt trước').click()
    await button(buyer,'Gửi yêu cầu đặt trước').click()
    await button(buyer,'Hủy đặt trước').click()
    await button(buyer,'Xác nhận hủy').click()
    await buyer.locator('.preorder-desk').getByText('Đã hủy').first().waitFor()
    for(const route of ['sample-orders','try','favorites','stores','trade-in','warranty','installments','invoices']){
      await buyer.goto(url+'#'+route)
      await buyer.locator('main h1,main h2').first().waitFor()
      await clean(buyer)
    }
    assert.deepEqual(errors,[])
    console.log('PASS release catalog, 476 listings, admin, sales reply, buyer cancellation, mobile and retired pages')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
