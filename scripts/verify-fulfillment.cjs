// Run on the isolated local test server. No real accounts, outbound mail or payment provider.
const fs=require('node:fs')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const base='http://127.0.0.1:8091/'
const ownerPassword=fs.readFileSync('.local/settings.properties','utf8').match(/seed-password=(.*)/)[1]
const id=Date.now()
const secret=randomUUID()+'aA3!'
const address='12 Đường Kiểm Thử, Thành phố Mẫu'
const email=role=>role.toLowerCase()+id+'@example.com'
const button=(el,name)=>el.getByRole('button',{name,exact:true})
const field=(p,name,value)=>p.locator('[name="'+name+'"]').fill(String(value))
const goto=(p,route)=>p.goto(base+'#'+route)
const get=async(p,path)=>{
  const r=await p.request.get(base+'api/'+path)
  assert.ok(r.ok(),path+' '+r.status())
  return r.json()
}
const post=(p,path,data)=>p.request.post(base+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
const wait=locator=>locator.waitFor({timeout:18000})
const confirm=async p=>{
  await p.locator('dialog .primary').click()
  await p.locator('dialog').waitFor({state:'detached'})
}
async function step(p,card,name,values={}){
  await button(card,name).click()
  for(const [key,value] of Object.entries(values))await field(p.locator('dialog'),key,value)
  await confirm(p)
}
async function register(p,role){
  const who=email(role)
  assert.ok((await post(p,'auth/email-code',{email:who,purpose:'REGISTER'})).ok())
  const code=fs.readFileSync('.local/mail-capture/REGISTER-'+Buffer.from(who).toString('hex')+'.txt','utf8').trim()
  assert.ok((await post(p,'register',{name:'Kiểm thử '+role,email:who,password:secret,code})).ok())
  assert.ok((await post(p,'logout',{})).ok())
}
async function login(p,role,route,expected=role){
  await goto(p,route)
  await field(p.locator('dialog'),'email',role==='ADMIN'?'admin@mobigo.vn':email(role))
  await field(p.locator('dialog'),'password',role==='ADMIN'?ownerPassword:secret)
  await confirm(p)
  assert.equal((await get(p,'me')).role,expected)
}
async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const errors=[]
  try{
    const pages=await Promise.all([390,1280,1366,1180,1280,360].map(width=>browser.newPage({viewport:{width,height:880}})))
    const [buyer,admin,sales,support,inventory,second]=pages
    for(const p of pages){
      p.setDefaultTimeout(10000)
      p.on('pageerror',err=>errors.push(err.message))
      p.on('request',r=>{if(r.url().startsWith(base+'api/payos')||r.url().includes('checkout/payos'))errors.push('unexpected payment endpoint')})
    }
    const health=await get(admin,'health')
    assert.equal(health.revision,'local')
    assert.equal(health.payos,false)
    assert.equal((await get(admin,'store')).live,false)
    await login(admin,'ADMIN','management')
    await register(buyer,'BUYER')
    await button(admin,'Nhân viên').click()
    const team=admin.getByRole('dialog',{name:'Phân quyền nhân viên'})
    for(const [person,role] of [[sales,'SALES'],[support,'SUPPORT'],[inventory,'INVENTORY']]){
      await register(person,role)
      if(role==='SALES'){
        await login(sales,'SALES','orders','BUYER')
        await wait(sales.getByRole('link',{name:'Đơn hàng',exact:true}))
      }
      await field(team,'email',email(role))
      await team.getByLabel('Vai trò').selectOption(role)
      await button(team,'Cấp hoặc đổi quyền').click()
      await button(team,'Xác nhận').click()
      await team.locator('.staff-member').filter({hasText:email(role)}).waitFor()
    }
    await button(team,'Đóng').click()
    const salesLink=sales.getByRole('link',{name:'Đơn bán',exact:true})
    await wait(salesLink)
    await salesLink.click()
    await Promise.all([[buyer,'BUYER','orders'],[support,'SUPPORT','warranty-desk'],
      [inventory,'INVENTORY','management'],[second,'BUYER','orders']].map(args=>login(...args)))
    await second.getByText('Chưa có đơn phù hợp').waitFor()
    await inventory.locator('tbody tr').first().waitFor()
    for(const [p,path] of [[buyer,'orders?sales=true'],[inventory,'orders?sales=true'],[support,'orders?sales=true'],
      [sales,'staff'],[sales,'inventory'],[sales,'warranties?manage=true'],[inventory,'invoices?manage=true'],
      [support,'installments?manage=true']]){
      assert.equal((await p.request.get(base+'api/'+path)).status(),403,path)
    }
    console.log('PASS five logins, staff assignment, permission boundaries and empty buyer session')
    const catalog=await get(buyer,'catalog')
    const sku=catalog.offers.find(o=>o.stock>=3&&o.price>=10000000)
    const stock=async()=> (await get(inventory,'inventory')).offers.find(o=>o.id===sku.id).stock
    const model=catalog.models.find(m=>m.id===sku.model)
    const storage=sku.storage>=1024?sku.storage/1024+' TB':sku.storage+' GB'
    const row=inventory.locator('tbody tr').filter({has:inventory.getByText(model.name,{exact:true})})
      .filter({hasText:storage+' · '+sku.color})
    const checkStock=qty=>wait(row.locator('td').nth(2).getByText(String(qty),{exact:true}))
    await checkStock(sku.stock)
    await goto(buyer,'phone/'+sku.model+'/'+sku.id)
    await button(buyer,'Mua ngay').click()
    await buyer.getByRole('radio',{name:'Nhận tại cửa hàng'}).check()
    await buyer.locator('input[name=pickup]').first().check()
    await field(buyer,'phone','0900000000')
    await buyer.getByRole('checkbox',{name:'Gửi yêu cầu hóa đơn điện tử'}).check()
    await button(buyer,'Xác nhận đặt hàng').click()
    await buyer.getByText('Đã gửi yêu cầu giữ máy').waitFor()
    const code=await buyer.getByText(/^MG[A-F0-9]{13}$/).textContent()
    await buyer.getByRole('link',{name:'Theo dõi đơn hàng'}).click()
    await goto(admin,'sales')
    const card=(p,key=code)=>p.locator('article.order').filter({hasText:key})
    const state=(p,label,key)=>wait(card(p,key).locator('.badge').getByText(label,{exact:true}))
    const sync=label=>Promise.all([buyer,second,sales,admin].map(p=>state(p,label)))
    await sync('Chờ xác nhận')
    await checkStock(sku.stock-1)
    assert.equal(await stock(),sku.stock-1)
    await step(sales,card(sales),'Xác nhận đơn')
    await sync('Đã xác nhận')
    await step(admin,card(admin),'Báo sẵn sàng nhận')
    await sync('Sẵn sàng nhận tại cửa hàng')
    await step(sales,card(sales),'Đã bàn giao và thu tiền')
    await sync('Đã nhận tại cửa hàng')
    assert.equal((await get(buyer,'orders'))[0].events.length,4)
    assert.equal(await stock(),sku.stock-1)
    console.log('PASS pickup in four open sessions, sales confirmation, admin ready, sales handover, stock and history')
    await goto(admin,'invoice-desk')
    await goto(second,'invoices')
    await state(second,'Chờ hóa đơn')
    const invoice='QA-'+id
    await step(admin,card(admin),'Gắn hóa đơn đã phát hành',{invoiceNumber:invoice,issuedOn:'2026-01-02',lookupUrl:'https://invoice.fixture.test/lookup/'+code})
    await state(second,'Đã có hóa đơn')
    await wait(card(buyer).getByText('Xem hóa đơn điện tử'))
    assert.ok((await card(second).innerText()).includes(invoice))
    await button(card(buyer),'Yêu cầu bảo hành').click()
    const serial='QA'+id
    await field(buyer,'serial',serial)
    await field(buyer,'issue','Kiểm tra loa cuộc gọi')
    await button(buyer,'Gửi yêu cầu bảo hành').click()
    await state(support,'Chờ tiếp nhận',serial)
    await goto(second,'orders')
    await wait(card(second).getByText(/Cần đóng hồ sơ trước khi yêu cầu trả hàng/))
    assert.equal(await button(card(second),'Yêu cầu trả hàng').count(),0)
    for(const [title,label,values] of [['Xác nhận đã nhận máy','Đã nhận máy'],['Bắt đầu kiểm tra','Đang kiểm tra'],
      ['Ghi nhận kết quả','Sẵn sàng trả máy',{note:'Đã kiểm tra âm thanh'}],['Xác nhận đã trả máy','Đã trả máy']]){
      await step(support,card(support,serial),title,values)
      await state(buyer,label,serial)
    }
    await wait(button(card(second),'Yêu cầu trả hàng'))
    console.log('PASS invoice delivery, warranty transitions and return eligibility visible to buyer')
    await goto(admin,'installment-desk')
    await goto(buyer,'installments/'+sku.id)
    await field(buyer,'phone','0900000000')
    await field(buyer,'address',address)
    await button(buyer,'Gửi yêu cầu tư vấn trả góp').click()
    await buyer.locator('article.order').first().waitFor()
    const application=(await get(buyer,'installments'))[0],key='TG-'+application.id
    await state(admin,'Chờ tư vấn',key)
    const monthly=Math.floor(sku.price/6)
    await step(admin,card(admin,key),'Gửi báo giá đối tác',{provider:'Đối tác kiểm thử',monthly,lastPayment:sku.price-monthly*5,terms:'Chỉ dùng trong kiểm thử nội bộ'})
    await state(buyer,'Có báo giá',key)
    await step(buyer,card(buyer,key),'Đồng ý báo giá')
    await state(admin,'Chờ xác nhận đối tác',key)
    assert.equal(await stock(),sku.stock-1)
    await step(admin,card(admin,key),'Ghi nhận đối soát và tạo đơn',{receivedAmount:sku.price,reference:'LOCAL-QA-'+id})
    await state(buyer,'Đã tạo đơn',key)
    const financed=(await get(buyer,'installments'))[0].orderCode
    assert.ok(financed)
    assert.equal(await stock(),sku.stock-2)
    await state(sales,'Chờ xác nhận',financed)
    await checkStock(sku.stock-2)
    assert.equal((await get(buyer,'orders')).find(o=>o.code===financed).payment,'INSTALLMENT')
    console.log('PASS installment quote, buyer consent, simulated local settlement, one stock deduction and new sales order')
    await goto(admin,'management')
    await button(admin,'Nhân viên').click()
    await button(team.locator('.staff-member').filter({hasText:email('SALES')}),'Thu hồi').click()
    await button(team,'Xác nhận').click()
    await team.locator('.staff-member').filter({hasText:email('SALES')}).waitFor({state:'detached'})
    assert.equal((await sales.request.get(base+'api/orders?sales=true')).status(),403)
    await card(sales,financed).waitFor({state:'detached',timeout:18000})
    await wait(sales.getByRole('link',{name:'Đơn hàng',exact:true}))
    assert.equal(await salesLink.count(),0)
    assert.equal(await sales.locator('article.order').count(),0)
    assert.deepEqual(errors,[])
    console.log('PASS revocation clears sales view, no payOS requests or browser errors')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1})
