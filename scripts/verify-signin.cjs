// Only the local test server captures email. Google is simulated in this browser context.
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const {chromium}=require(fs.existsSync('.local/package/index.js')?'../.local/package':'playwright-core')
const base='http://127.0.0.1:8091/'
const email='signin'+Date.now()+'@example.com'
const password=randomUUID()
async function mail(purpose){
  const path='.local/mail-capture/'+purpose+'-'+Buffer.from(email).toString('hex')+'.txt'
  for(let i=0;i<60;i++){
    if(fs.existsSync(path)){
      const code=fs.readFileSync(path,'utf8')
      if(/^\d{8}$/.test(code))return code
    }
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  throw new Error('Missing '+purpose+' email')
}

async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const p=await browser.newPage({viewport:{width:360,height:640}})
    const errors=[]
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>errors.push(e.message))
    const get=async path=>(await p.request.get(base+'api/'+path)).json()
    const post=(path,data)=>p.request.post(base+'api/'+path,{data,headers:{'X-MobiGo':'1'}})
    const health=await get('health')
    assert.ok(health.revision==='local'&&!health.payos&&!(await get('store')).live)
    assert.ok((await post('auth/email-code',{email,purpose:'REGISTER'})).ok())
    const registration=await post('register',{email,password,name:'Kiểm thử',code:await mail('REGISTER')})
    assert.ok(registration.ok())
    const user=await registration.json()
    assert.ok((await post('logout',{})).ok())
    const methods=await get('auth/methods')
    assert.ok(!('emailLogin' in methods))
    assert.equal((await post('auth/email-code',{email,purpose:'LOGIN'})).status(),400)
    assert.equal((await post('auth/email-login',{email,code:'00000000'})).status(),404)
    assert.ok(!(await get('me')).id)
    const dialog=p.locator('dialog')
    const button=name=>dialog.getByRole('button',{name,exact:true})
    const field=name=>dialog.locator('input[name='+name+']')
    await p.goto(base+'#profile')
    await field('password').waitFor()
    assert.equal(await button('Mã email').count(),0)
    assert.equal(await field('code').count(),0)
    if(!methods.clientId)assert.equal(await p.locator('.google-choice').count(),0)
    await button('Hiện mật khẩu').click()
    assert.equal(await field('password').getAttribute('type'),'text')
    await button('Ẩn mật khẩu').click()
    assert.equal(await field('password').getAttribute('type'),'password')
    await field('email').fill(email)
    await field('password').fill(password)
    await field('password').press('Enter')
    await p.getByRole('heading',{name:'Tài khoản của tôi'}).waitFor()
    assert.equal((await get('me')).id,user.id)
    assert.ok((await post('logout',{})).ok())
    console.log('PASS mobile password login, keyboard, session and disabled email-code sign-in')

    const clientId='1234-test.apps.googleusercontent.com'
    await p.addInitScript(()=>{
      let init
      window.google={accounts:{id:{
        initialize:options=>{init=options},
        renderButton:node=>{
          const button=document.createElement('button')
          button.textContent='Test Google'
          button.onclick=()=>init.callback({credential:init.nonce+'-test'})
          node.append(button)
        }
      }}}
    })
    await p.route('**/api/auth/methods',route=>route.fulfill({json:{clientId}}))
    await p.route('**/api/auth/google/start',route=>route.fulfill({json:{nonce:'nonce'}}))
    let linked=false
    await p.route('**/api/auth/google',route=>{
      assert.equal(route.request().postDataJSON().credential,'nonce-test')
      return route.fulfill({json:{ticket:'ticket',email}})
    })
    await p.route('**/api/auth/google/link',async route=>{
      const data=route.request().postDataJSON()
      linked=data.ticket==='ticket'&&data.password===password
      // The simulated link must also establish a local session for authenticated
      // follow-up requests (the watch list and account refresh).
      assert.ok(linked)
      const response=await post('login',{email,password:data.password})
      assert.equal(response.status(),200)
      return route.fulfill({json:await response.json()})
    })
    await p.goto(base+'#home')
    await p.reload()
    await p.locator('.navbar .login').click()
    await button('Test Google').click()
    await dialog.getByText('Liên kết Google',{exact:true}).waitFor()
    assert.equal(linked,false)
    await field('password').fill(password)
    await button('Liên kết và đăng nhập').click()
    await dialog.waitFor({state:'hidden'})
    assert.ok(linked)
    assert.equal((await get('me')).id,user.id)
    assert.deepEqual(errors,[])
    console.log('PASS simulated Google callback and password confirmation for an existing email')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
