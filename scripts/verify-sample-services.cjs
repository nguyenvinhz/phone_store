// Dedicated loopback QA store only. Never sign in to the public store with local fixtures.
const fs=require('node:fs')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const base='http://127.0.0.1:8092/'
const password=randomUUID()
const adminPassword=fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1]
const post=(p,path,data)=>p.request.post(base+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const go=(p,path)=>p.goto(base+'#'+path)
const desk=p=>p.locator('.sample-services')
const card=(p,key)=>desk(p).locator('article').filter({hasText:key})
const badge=(p,key,status)=>card(p,key).locator('.badge').getByText(status,{exact:true}).waitFor({timeout:18000})
async function get(p,path){
  const res=await p.request.get(base+'api/'+path)
  assert.equal(res.status(),200,path)
  return res.json()
}
async function register(p,role){
  const email=role+randomUUID()+'@example.com'
  assert.ok((await post(p,'auth/email-code',{purpose:'REGISTER',email})).ok())
  const code=fs.readFileSync('.local/mail-capture/REGISTER-'+Buffer.from(email).toString('hex')+'.txt','utf8').trim()
  assert.ok((await post(p,'register',{name:'QA '+role,email,password,code})).ok())
  return email
}
async function fits(p){
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),p.url())
}
async function action(p,key,title,status,fields={}){
  await button(card(p,key),title).click()
  const dialog=p.getByRole('dialog',{name:title})
  for(const [k,v] of Object.entries(fields))await dialog.locator('[name='+k+']').fill(String(v))
  await button(dialog,'Xác nhận').click()
  await badge(p,key,status)
  await fits(p)
}
async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const [buyer,admin,staff,other]=await Promise.all([360,1280,1024,320].map(width=>browser.newPage({viewport:{width,height:840}})))
    const errors=[]
    for(const page of [buyer,admin,staff,other]){
      page.setDefaultTimeout(12000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',r=>{if(r.method()==='POST'&&!r.url().startsWith(base+'api/sample-'))errors.push('Unexpected form submission')})
    }
    const health=await get(admin,'health')
    assert.equal(health.revision,'local')
    assert.equal(health.payos,false)
    assert.equal((await get(buyer,'store')).samples,true)
    assert.ok((await post(admin,'login',{email:'admin@mobigo.vn',password:adminPassword})).ok())
    const address=await register(buyer,'buyer')
    const worker=await register(staff,'support')
    assert.ok((await post(other,'login',{email:address,password})).ok())
    assert.ok((await post(admin,'staff',{email:worker,job:'SUPPORT'})).ok())
    for(const kind of ['invoices','trade','installments'])
      assert.equal((await staff.request.get(base+'api/sample-services?kind='+kind+'&manage=true')).status(),403)
    const sku=(await get(buyer,'catalog')).offers.find(o=>o.sampleStock>3)
    await go(buyer,'sample-orders/installments/'+sku.id)
    await go(admin,'installment-desk')
    await go(other,'installments')
    await button(buyer,'Yêu cầu trả góp mẫu').click()
    await desk(buyer).locator('article').first().waitFor()
    const app=(await get(buyer,'sample-services?kind=installments'))[0]
    assert.equal(app.offer,sku.id)
    const loan='MẪU-TG-'+app.id
    await badge(other,loan,'Chờ xử lý')
    await fits(other)
    await badge(admin,loan,'Chờ xử lý')
    await action(admin,loan,'Gửi báo giá','Đã báo giá',{amount:sku.samplePrice+300001})
    await badge(buyer,loan,'Đã báo giá')
    await action(buyer,loan,'Đồng ý báo giá','Đã đồng ý báo giá')
    await badge(admin,loan,'Đã đồng ý báo giá')
    await action(admin,loan,'Tạo đơn trả góp mẫu','Đã tạo đơn')
    await badge(buyer,loan,'Đã tạo đơn')
    const {orderCode}= (await get(buyer,'sample-services?kind=installments'))[0]
    assert.match(orderCode,/^MAU-[A-F0-9]{16}$/)
    const financed=(await get(buyer,'sample-orders')).find(o=>o.code===orderCode)
    assert.equal(financed.events[0].actor,'Cửa hàng')
    for(const status of ['CONFIRMED','SHIPPING','DELIVERED'])assert.ok((await post(admin,'sample-orders/'+orderCode,{status})).ok())
    console.log('PASS installment quote, acceptance, order creation, handover and automatic refresh')
    await go(buyer,'orders')
    await button(buyer,'Tải lại đơn mẫu').waitFor()
    await buyer.getByRole('link',{name:'Hóa đơn mẫu',exact:true}).click()
    await button(buyer,'Yêu cầu hóa đơn mẫu').click()
    await desk(buyer).locator('article').first().waitFor()
    await go(admin,'invoice-desk')
    await action(admin,orderCode,'Lập hóa đơn mẫu','Đã lập hóa đơn mẫu')
    await badge(buyer,orderCode,'Đã lập hóa đơn mẫu')
    await card(buyer,orderCode).getByText(/HD-MAU-/).waitFor()
    console.log('PASS sample invoice for delivered order')
    await go(other,'warranty')
    await go(staff,'warranty-desk')
    await desk(other).locator('[name=detail]').fill('Loa ngoài bị rè')
    await button(other,'Gửi yêu cầu bảo hành mẫu').click()
    await badge(other,orderCode,'Chờ xử lý')
    await badge(staff,orderCode,'Chờ xử lý')
    for(const args of [['Xác nhận đã nhận máy','Đã nhận máy'],['Bắt đầu kiểm tra','Đang kiểm tra'],
      ['Ghi nhận kết quả','Sẵn sàng trả máy',{note:'Đã sửa loa'}],['Xác nhận đã trả máy','Đã trả máy']]){
      await action(staff,orderCode,...args)
      await badge(other,orderCode,args[1])
    }
    await fits(other)
    console.log('PASS support processed warranty with all four updates visible on mobile')
    await go(buyer,'trade-in')
    await desk(buyer).locator('[name=device]').fill('Máy cũ thử 128 GB')
    await button(buyer,'Gửi máy cũ để báo giá').click()
    await desk(buyer).locator('article').first().waitFor()
    await go(admin,'trade-desk')
    const trade='MẪU-TC-'+(await get(buyer,'sample-services?kind=trade'))[0].id
    for(const [p,title,label,fields] of [[admin,'Gửi báo giá','Đã báo giá',{amount:4200000}],
      [buyer,'Yêu cầu kiểm tra máy','Chờ kiểm tra máy'],[admin,'Gửi giá chốt','Chờ đồng ý giá chốt',{amount:3900000}],
      [buyer,'Đồng ý giá chốt','Đã đồng ý giá chốt'],[admin,'Hoàn tất thu cũ','Đã kết thúc']]){
      await action(p,trade,title,label,fields)
      await badge(p===admin?buyer:admin,trade,label)
    }
    assert.equal((await get(buyer,'sample-services?kind=trade'))[0].events.length,6)
    for(const path of ['orders','warranties','invoices','trade-ins','installments'])assert.deepEqual(await get(buyer,path),[])
    assert.deepEqual(errors,[])
    console.log('PASS trade-in quotes, buyer decisions, closure and no live transactions')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack.slice(0,900));process.exitCode=1})
