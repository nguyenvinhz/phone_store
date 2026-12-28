import {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Heart,Search,UserRound,ShoppingCart,Package,LogOut,Store as Shop,ChevronDown,ShieldCheck,X,Info,CheckCircle2,ArrowUpRight,Repeat2,FileText,CreditCard,ChartColumn} from 'lucide-react'
import {Store,useStore,Mark,api,go,sum,unique,Busy,Modal,Field,Fail,formData,getLocal,saveLocal,Empty,Heading,DeliveryFields,useQuery,Phone,size,orderLimit,offerLabel,matchCatalog,catalogModels,cartKey,likeKey} from './ui'
import {Home,Product,Favorites,Compare} from './catalog'
import {Cart,Checkout,Success} from './basket'
import {Orders,Management} from './work'
import {Overview} from './overview'
import {GoogleButton,GoogleAccount,PasswordField} from './identity'
import {TradeIn,TradeDesk} from './trade-in'
import {PickupDesk,WarrantyDesk} from './retail'
import {InvoiceDesk,InvoiceOrder} from './invoice'
import {InstallmentDesk,InstallmentRequest} from './installment'
import {Seller} from './business'
import {SampleCheckout,SampleOrders,SampleNotice} from './samples'
import {Preorder} from './preorders'
import {Advisor} from './advisor'
import '@fontsource-variable/inter'
import './style.css'
import './storefront.css'
import './services.css'
import './purchase.css'
import './commerce.css'
import './admin.css'
import './overview.css'
import './polish.css'

function SearchBox(){
  const {models,query,search}=useStore()
  const [focused,setFocused]=useState(false),[index,setIndex]=useState(-1)
  const input=useRef(null)
  const suggestions=focused&&query.trim()?matchCatalog(models,query).slice(0,5):[]
  const expanded=suggestions.length>0
  function submit(e){
    e.preventDefault()
    const product=suggestions[index]
    if(product)go('phone/'+product.id+'/'+product.best.id)
    else search(query.trim())
    setFocused(false)
    input.current.blur()
  }
  function keys(e){
    if(e.key==='Escape'){setFocused(false);setIndex(-1);return}
    if(!expanded || !['ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    const next=e.key==='ArrowDown'?(index+1)%suggestions.length:(index<=0?suggestions.length-1:index-1)
    setIndex(next)
    document.getElementById('search-item-'+suggestions[next].id)?.scrollIntoView({block:'nearest'})
  }
  useEffect(()=>{
    const shortcut=e=>{
      if(e.key==='/'&&!['TEXTAREA','INPUT','SELECT'].includes(e.target.tagName)&&!e.target.isContentEditable&&!document.querySelector('dialog[open]')){
        e.preventDefault();input.current?.focus()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  },[])
  return <form className="search" role="search" onSubmit={submit} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
    <Search size={20}/><input type="search" role="combobox" aria-label="Tìm kiếm điện thoại" ref={input} placeholder="Tìm điện thoại, hãng…"
      value={query} autoComplete="off" aria-expanded={expanded} aria-autocomplete="list" aria-controls={expanded?'search-items':undefined}
      aria-activedescendant={expanded&&suggestions[index]?'search-item-'+suggestions[index].id:undefined}
      onFocus={()=>{setFocused(true);setIndex(-1)}} onKeyDown={keys} onChange={e=>{setFocused(true);setIndex(-1);search(e.target.value)}}/>
    {query?<button type="button" className="icon" aria-label="Xóa tìm kiếm" onClick={()=>{search('');input.current.focus()}}><X size={17}/></button>:<kbd>/</kbd>}
    {expanded&&<div className="search-items box" id="search-items" role="listbox" aria-label="Gợi ý sản phẩm">
      {suggestions.map((m,i)=><a key={m.id} id={'search-item-'+m.id} role="option" aria-selected={index===i} href={'#phone/'+m.id+'/'+m.best.id} tabIndex={-1} onClick={()=>setFocused(false)}
        onPointerMove={()=>setIndex(i)}><Phone image={m.image}/><span>{m.name}<small>{m.preowned?'Máy cũ · ':''}{size(m.best.storage)} · {m.best.color} · {offerLabel(m.best)}{!m.best.stock&&!m.best.unverified&&!m.best.paused&&' · Hết hàng'}</small></span><ArrowUpRight size={16}/></a>)}
    </div>}
  </form>
}

function Header(){
  const {user,setAuth,home,cart,likes,logout,route,samples}=useStore()
  const seller=['ADMIN','SALES'].includes(user?.role)
  const warehouse=['ADMIN','INVENTORY'].includes(user?.role)
  const owner=user?.role==='ADMIN'
  const support=user?.role==='SUPPORT'
  const desk=owner&&['overview','pickup-desk','installment-desk','invoice-desk','trade-desk','warranty-desk'].includes(route)
    ||route==='management'&&warehouse||route==='sales'&&seller||route==='warranty-desk'&&support
  const [open,menu]=useState(false)
  const panel=useRef()
  useEffect(()=>{menu(false)},[route,user?.id])
  useEffect(()=>{
    const outside=e=>{if(!panel.current?.contains(e.target))menu(false)}
    const shortcuts=e=>{if(e.key==='Escape'&&panel.current?.contains(document.activeElement)){menu(false);panel.current.querySelector('.login').focus()}}
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',shortcuts)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',shortcuts)}
  },[])
  function link(page,Icon,label,badge){
    return <a className={'navitem '+(route===page?'accent':'')} href={'#'+page} aria-label={label} aria-current={route===page?'page':undefined}>
      <span><Icon size={22}/>{badge>0&&<sup>{badge}</sup>}</span><span>{label}</span></a>
  }
  return <header className={desk?'admin-header':''}><div className="wrap navbar">
    <button className="brand" onClick={home} aria-label="MobiGo trang chủ"><Mark/></button>
    {!desk&&<SearchBox/>}
    <nav aria-label={desk?'Quản trị cửa hàng':'Điều hướng cửa hàng'}>
    {desk?<>{owner&&link('overview',ChartColumn,'Tổng quan')}{warehouse&&link('management',Shop,'Kho hàng')}{seller&&link('sales',Package,'Đơn bán')}{support&&link('warranty-desk',ShieldCheck,'Bảo hành')}</>:<>
      {link('favorites',Heart,'Yêu thích',likes.length)}{link(seller?'sales':samples&&!user?'sample-orders':'orders',Package,seller?'Đơn bán':'Đơn hàng')}{link('cart',ShoppingCart,'Giỏ hàng',sum(cart,l=>l.qty))}
      {user?.role!=='ADMIN'&&<Advisor key={user?.id||'guest'}/>}
    </>}
    <div className="account" ref={panel} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))menu(false)}}>
      <button className="login" aria-label={user?.name||'Đăng nhập'} aria-expanded={user?open:undefined} onClick={()=>user?menu(!open):setAuth(true)}>
        <UserRound size={20}/><span>{user?.role==='ADMIN'?'Quản trị':user?user.name.split(' ').at(-1):'Đăng nhập'}</span>{user&&<ChevronDown size={15}/>}</button>
      {open&&user&&<div className="menu box" onClick={()=>menu(false)}>
        <b>{user.name}</b><small>{user.email}</small>
        <a href="#profile"><UserRound/>Tài khoản của tôi</a>
        <a href="#orders"><Package/>Đơn mua của tôi</a>
        <a href={user.role==='ADMIN'?'#invoice-desk':'#invoices'}><FileText/>{user.role==='ADMIN'?'Quản lý hóa đơn':'Hóa đơn điện tử'}</a>
        <a href={user.role==='ADMIN'?'#installment-desk':'#installments'}><CreditCard/>{user.role==='ADMIN'?'Quản lý trả góp':'Hồ sơ trả góp'}</a>
        <a href={user.role==='ADMIN'?'#warranty-desk':'#warranty'}><ShieldCheck/>{user.role==='ADMIN'?'Quản lý bảo hành':'Hồ sơ bảo hành'}</a>
        <a href={user.role==='ADMIN'?'#trade-desk':'#trade-in'}><Repeat2/>{user.role==='ADMIN'?'Quản lý thu cũ':'Thu cũ đổi mới'}</a>
        {user.role==='INVENTORY'&&<a href="#management"><Shop/>Quản lý kho</a>}
        {user.role==='SALES'&&<a href="#sales"><Package/>Đơn bán</a>}
        {user.role==='SUPPORT'&&<a href="#warranty-desk"><ShieldCheck/>Quản lý bảo hành</a>}
        {user.role==='ADMIN'&&<>
          <a href="#overview"><ChartColumn/>Tổng quan</a>
          <a href="#management"><Shop/>Quản lý cửa hàng</a>
          <a href="#pickup-desk"><Shop/>Điểm nhận hàng</a>
          <a href="#sales"><Package/>Đơn bán</a></>}
        <button onClick={logout}><LogOut/>Đăng xuất</button>
      </div>}
    </div></nav>
  </div></header>
}
function useEmailCode(purpose,email,fail){
  const [sending,setSending]=useState(false)
  const [sent,setSent]=useState({})
  const [,tick]=useState(0)
  const key=purpose+':'+email.trim().toLowerCase()
  const remaining=Math.max(0,Math.ceil(((sent[key]||0)-Date.now())/1000))
  const counting=remaining>0
  useEffect(()=>{
    if(!counting)return
    const timer=setInterval(()=>tick(n=>n+1),1000)
    return ()=>clearInterval(timer)
  },[counting])
  async function send(e){
    const input=(e.currentTarget.form||e.currentTarget).elements.email
    if(sending||remaining||(input&&!input.checkValidity()))return
    setSending(true);fail('')
    try{
      await api('auth/email-code',purpose==='CHANGE'?{purpose}:{purpose,email})
      setSent(previous=>({...previous,[key]:Date.now()+60000}))
    }catch(error){fail(error.message)}finally{setSending(false)}
  }
  function fields(busy){
    const login=purpose==='LOGIN'
    return <>
      <button type={login&&!sent[key]?'submit':'button'} className={login&&!sent[key]?'primary':'outline'}
        onClick={login&&!sent[key]?undefined:send} disabled={busy||sending||counting}>
        {sending?'Đang gửi…':remaining?'Gửi lại sau '+remaining+' giây':sent[key]?'Gửi lại mã xác thực':login?'Gửi mã đăng nhập':'Gửi mã xác thực'}</button>
      {sent[key]&&<p role="status">{login?'Nếu email đã đăng ký tài khoản khách hàng, bạn sẽ nhận mã gồm 8 chữ số.':'Kiểm tra email để lấy mã gồm 8 chữ số.'} Mã có hiệu lực trong 10 phút.</p>}
      {(!login||sent[key])&&<Field key={key} label="Mã xác thực email" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus={login}
        pattern="[0-9]{8}" minLength={8} maxLength={8}/>}
    </>
  }
  return {sending,fields,send,sent:!!sent[key],clear:()=>setSent({})}
}
function Auth({required}){
  const {setAuth,signIn,home,notify}=useStore()
  const [mode,switchMode]=useState('login'),[error,fail]=useState(''),[busy,setBusy]=useState(false)
  const [email,setEmail]=useState('')
  const [methods]=useQuery('auth/methods')
  const [link,setLink]=useState(null)
  const [invalid,setInvalid]=useState('')
  const register=mode==='register',reset=mode==='reset',emailStep=register||reset
  const otp=mode==='otp',login=mode==='login'||otp
  const {sending,fields,send,sent,clear}=useEmailCode(otp?'LOGIN':register?'REGISTER':'RESET',email,fail)
  function clearError(){setInvalid('');fail('')}
  function change(next){
    switchMode(next);clearError();setLink(null)
    if(!login||!['login','otp'].includes(next))setEmail('')
  }
  async function googleSignIn(credential){
    if(busy||sending)return
    setBusy(true);clearError()
    try{
      const result=await api('auth/google',{credential})
      if(result.user)signIn(result.user)
      else {switchMode('link');setLink(result)}
    }catch(e){fail(e.message)}finally{setBusy(false)}
  }
  function fieldError(e){
    const input=e.target
    const messages={
      email:input.validity.valueMissing?'Vui lòng nhập địa chỉ email.':'Địa chỉ email không hợp lệ.',
      name:'Vui lòng nhập họ và tên từ 2 ký tự.',
      code:'Vui lòng nhập mã xác thực gồm 8 chữ số.',
      password:'Vui lòng nhập mật khẩu từ 8 ký tự.'
    }
    setInvalid(input.name)
    fail(messages[input.name])
    input.focus()
  }
  async function submit(e){
    e.preventDefault()
    const firstInvalid=e.currentTarget.querySelector(':invalid')
    if(firstInvalid){firstInvalid.checkValidity();return}
    const data=formData(e)
    if(busy||sending)return
    if(otp&&!sent){await send(e);return}
    setBusy(true);fail('')
    try{
      if(link)signIn(await api('auth/google/link',{ticket:link.ticket,password:data.password}))
      else if(otp)signIn(await api('auth/email-login',data))
      else if(reset){
        await api('auth/reset',{email:data.email,code:data.code,newPassword:data.password})
        clear();change('login');notify('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.')
      }else signIn(await api(register?'register':'login',data))
    }
    catch(e){if(link)change('login');fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title={link?'Liên kết Google':register?'Tạo tài khoản':reset?'Quên mật khẩu':'Đăng nhập'} close={()=>{if(!busy&&!sending){setAuth(false);if(required)home()}}}>
    {required&&login&&<p>Đăng nhập để tiếp tục với tài khoản MobiGo.</p>}
    {(login||register)&&methods?.clientId&&<GoogleButton clientId={methods.clientId} busy={busy||sending} submit={googleSignIn}/>}
    {login&&methods?.emailLogin&&<div className="signin-tabs" role="group" aria-label="Cách đăng nhập">
      <button disabled={busy||sending} aria-pressed={!otp} onClick={()=>change('login')}>Mật khẩu</button>
      <button disabled={busy||sending} aria-pressed={otp} onClick={()=>change('otp')}>Mã email</button>
    </div>}
    <form className="stack signin-form" key={mode} noValidate onInvalid={fieldError} onChange={clearError} onSubmit={submit}>
    {link&&<p>Email <b>{link.email}</b> đã có tài khoản. Nhập mật khẩu MobiGo để liên kết Google và giữ nguyên đơn hàng của bạn.</p>}
    {otp&&!sent&&<p>Dành cho khách hàng đã đăng ký. Nhân viên và quản trị viên dùng mật khẩu.</p>}
    {register&&<Field label="Họ và tên" name="name" autoComplete="name" minLength="2" maxLength="80"/>}
    {!link&&<Field label="Email" name="email" type="email" pattern=".+@.+\..+" autoComplete="email" maxLength="120" value={email}
      aria-invalid={invalid==='email'} aria-describedby={invalid==='email'?'email-error':undefined}
      readOnly={sending||busy} onChange={e=>setEmail(e.target.value)}/>}
    {invalid==='email'&&<p id="email-error" className="fail" role="alert">{error}</p>}
    {(emailStep||otp)&&fields(busy)}
    {!otp&&<PasswordField label={reset?'Mật khẩu mới':'Mật khẩu'} name="password" placeholder="Tối thiểu 8 ký tự" minLength="8" maxLength="128" autoComplete={emailStep?'new-password':'current-password'}/>}
    {invalid!=='email'&&<Fail message={error}/>}
    {(!otp||sent)&&<button className="primary" disabled={busy||sending}>{busy?'Đang xử lý…':link?'Liên kết và đăng nhập':register?'Đăng ký':reset?'Đặt lại mật khẩu':'Đăng nhập'}</button>}
    {!login?<button type="button" className="link" disabled={busy||sending} onClick={()=>change('login')}>{link?'Quay lại đăng nhập':'Đã có tài khoản? Đăng nhập'}</button>:
      <div className="signin-links">{!otp&&<button type="button" className="link" disabled={busy} onClick={()=>change('reset')}>Quên mật khẩu?</button>}
        <button type="button" className="link" disabled={busy||sending} onClick={()=>change('register')}>Chưa có tài khoản? Đăng ký</button></div>}
    </form></Modal>
}
function Profile(){
  const {user,notify}=useStore()
  const [saved,reload,error]=useQuery('address')
  const [methods,refreshMethods]=useQuery('auth/methods')
  const creating=methods?.passwordSet===false
  const [pending,setPending]=useState(false),[failure,fail]=useState({})
  const {sending,fields,clear}=useEmailCode('CHANGE',user.email,password=>fail(errors=>({...errors,password})))
  async function save(path,e){
    e.preventDefault()
    if(pending||path==='password'&&sending)return
    const form=e.currentTarget
    const body=path==='address/remove'?{}:formData(e)
    setPending(true);fail({})
    try{
      await api(path,body)
      if(path==='password'){form.reset();clear();refreshMethods()}
      else reload()
      notify(path==='password'?creating?'Đã tạo mật khẩu MobiGo':'Đã đổi mật khẩu và đăng xuất các phiên khác':path==='address'?'Đã lưu địa chỉ':'Đã xóa địa chỉ')
    }catch(e){fail({[path==='password'?'password':'address']:e.message})}
    finally{setPending(false)}
  }
  return <><Heading title="Tài khoản của tôi"/>
    <div className="split">
      <form className="box stack" key={JSON.stringify(saved)} onSubmit={e=>save('address',e)}>
        <h2>Địa chỉ mặc định</h2><p>Thông tin này sẽ được điền sẵn khi thanh toán. Bạn vẫn có thể thay đổi cho từng đơn.</p>
        {saved&&<DeliveryFields user={user} saved={saved}/>}
        <Fail message={failure.address||error}/>
        <div className="row actions">{saved?.phone&&<button type="button" className="outline" disabled={pending} onClick={e=>save('address/remove',e)}>Xóa địa chỉ</button>}
          <button className="primary" disabled={!saved||pending}>Lưu địa chỉ</button></div>
      </form>
      <div className="stack"><GoogleAccount methods={methods} reload={refreshMethods}/>
      <form className="box stack" onSubmit={e=>save('password',e)}>
        <h2>{creating?'Tạo mật khẩu MobiGo':'Đổi mật khẩu'}</h2>
        <p className="profile-name">{user.name} · {user.email}</p>
        {!creating&&<PasswordField label="Mật khẩu hiện tại" name="currentPassword" autoComplete="current-password" maxLength="128"/>}
        <PasswordField label="Mật khẩu mới" name="newPassword" minLength="8" maxLength="128" placeholder="Tối thiểu 8 ký tự" autoComplete="new-password"/>
        {fields(pending)}
        <Fail message={failure.password}/>
        <button className="primary" disabled={pending||sending}>{creating?'Tạo mật khẩu':'Đổi mật khẩu'}</button>
      </form></div>
    </div></>
}
function InfoDialog({close}){
  const {business,store,samples}=useStore()
  const [policy]=useQuery('store-policy')
  return <Modal title="Hướng dẫn mua hàng" close={close}><div className="stack">
    {store?.stockSales&&<><b>Giữ hàng trong kho</b><p>Mỗi đơn trừ tồn ngay khi được tạo. Nếu cần kiểm hàng, nhân viên xác nhận trong 48 giờ. Khi đủ máy, bạn có 24 giờ để mở phiên đặt cọc tại mục Đơn hàng. Hết hạn, đơn tự hủy và máy trở lại kho.</p></>}
    {store?.preorders&&!store.stockSales&&<><b>Đặt hàng online</b><p>Chọn khu vực nhận máy hoặc giao tận nhà. Đơn chờ xác nhận tối đa 48 giờ, không thu tiền. Kiểm tra phản hồi tại mục Đơn hàng trước khi đến nhận.</p></>}
    <b>Thanh toán</b>
    {samples?<p>Đơn trải nghiệm dùng giá mô phỏng. Bạn không cần chuyển tiền và cửa hàng không giao máy.</p>:<p>Chọn điểm nhận để giữ máy và thanh toán tại cửa hàng.{' '}
      {policy?.depositPercent>0?'Với đơn giao tận nhà, đặt cọc '+policy.depositPercent+'% qua payOS và thanh toán phần còn lại khi nhận máy.':
        policy?'Với đơn giao tận nhà, bạn có thể thanh toán khi nhận hàng hoặc chọn payOS nếu có.':'Xem các phương thức hiện có ở bước thanh toán.'}</p>}
    <a className="link" href="#stores" onClick={close}>Xem khu vực và điểm nhận máy</a>
    <b>Vận chuyển</b><p>Tính từ khi cửa hàng xác nhận đơn, giao tiêu chuẩn miễn phí trong khoảng 3–5 ngày, giao nhanh 50.000₫ trong khoảng 1–2 ngày.</p>
    <b>Hủy đơn</b><p>Vào Đơn hàng để hủy đơn chưa thanh toán khi đang chờ xác nhận hoặc khi đã sẵn sàng nhận tại quầy. {policy?.depositPercent>0&&!samples&&'Nếu đã cọc, bạn có thể yêu cầu hủy và hoàn cọc trước khi cửa hàng bắt đầu giao.'}</p>
    <b>Trả hàng và bảo hành</b><p>Trong 7 ngày kể từ khi nhận máy, bạn có thể yêu cầu trả toàn bộ đơn. Cần đóng hồ sơ bảo hành đang xử lý trước khi gửi yêu cầu trả hàng. Bạn có thể theo dõi kết quả và gửi yêu cầu bảo hành theo từng máy trong Đơn hàng.</p>
    {business?.warranty&&<><b>Bảo hành tại MobiGo</b><p>{business.warranty}</p></>}
    <b>Thông tin của bạn</b><p>MobiGo dùng email để xác thực tài khoản, lưu các phiên bản bạn theo dõi và dùng thông tin đặt hàng để xử lý giao nhận, hóa đơn và bảo hành. Bạn có thể bỏ theo dõi trong Yêu thích và xóa địa chỉ đã lưu trong Tài khoản.</p>
    <Seller business={business}/>
  </div></Modal>
}
function path(){
  const route=location.hash.slice(1)||'home'
  if(route==='home'&&location.href!==location.origin+'/')history.replaceState(history.state,'','/')
  return route
}
// Older lists only stored numeric model IDs. Pin each to its displayed offer once.
function resolveLikes(saved,models){
  if(!saved.some(Number.isInteger))return saved
  const defaults=new Map(models.map(m=>[m.id,likeKey(m.best)]))
  return unique(saved.map(id=>defaults.get(id)??id))
}
function App(){
  const [url,setUrl]=useState(path),[user,setUser]=useState(null),[catalog,setCatalog]=useState(null)
  const [query,setQuery]=useState(''),[auth,setAuth]=useState(false),[dialog,setDialog]=useState('')
  const [realCart,setCart]=useState([]),[savedLikes,setLikes]=useState([]),[compare,setCompare]=useState([])
  const [cartVoucher,setCartVoucher]=useState(false)
  const [recent,setRecent]=useState(()=>getLocal('recent'))
  const [preferredStore,preferStore]=useState(null)
  const [store,reloadStore]=useQuery('store')
  const [savedInterest,setInterest]=useState(null)
  async function reloadWatching(){
    if(!user||user.role==='ADMIN')return
    try{setInterest({id:user.id,items:await api('store/requests')})}
    catch{notify('Chưa tải được danh sách theo dõi. Hãy thử lại.')}
  }
  useEffect(()=>{setInterest(null);void reloadWatching()},[user?.id])
  const watching=user&&savedInterest?.id===user.id?savedInterest.items:[]
  const [toast,tell]=useState(''),[error,fail]=useState(''),[reset,resetHome]=useState(0)
  const timer=useRef()
  const [route,id,offerId]=url.split('/')
  const key=user?.id||'guest'
  const samples=!!catalog?.offers.some(o=>o.sampleStock!=null)
  const [trialCarts,trial]=useState(()=>getLocal('trial-baskets',{}))
  const cart=samples?(trialCarts[key]||[]):realCart
  const notify=msg=>{tell(msg);clearTimeout(timer.current);timer.current=setTimeout(()=>tell(''),3200)}
  function home(){setQuery('');resetHome(r=>r+1);go();window.scrollTo(0,0)}
  function replacePage(next){
    history.replaceState(history.state,'','#'+next)
    setUrl(next)
  }
  function search(q){setQuery(q);if(route!=='home')go();window.scrollTo(0,0)}
  const selectedCart=cart.filter(line=>line.selected!==false)
  const voucherKey=(k,trial=samples)=>(trial?'trial-voucher':'voucher')+k
  function setVoucher(enabled){
    setCartVoucher(enabled);saveLocal(voucherKey(key),enabled)
  }
  function loadLocal(k,trial=samples){
    setCart(getLocal('cart'+k));setLikes(getLocal('likes'+k))
    setCartVoucher(getLocal(voucherKey(k,trial),false))
  }
  function changeCart(c){
    if(!c.length)setVoucher(false)
    if(samples){
      const next={...trialCarts,[key]:c}
      trial(next);saveLocal('trial-baskets',next)
    }else {setCart(c);saveLocal('cart'+key,c)}
  }
  function finishCart(snapshot){
    if(!snapshot)return
    const baskets=samples?getLocal('trial-baskets',{}):null
    const latest=samples?(baskets[key]||[]):getLocal('cart'+key)
    // A different tab may have changed the cart while the receipt was pending.
    if(cartKey(latest.filter(l=>l.selected!==false))!==snapshot)return
    const remaining=latest.filter(l=>l.selected===false)
    if(samples){
      const next={...baskets,[key]:remaining}
      trial(next);saveLocal('trial-baskets',next)
    }else changeCart(remaining)
    setVoucher(false)
  }
  function signIn(u){
    if(!user){
      if(cart.length){
        // At checkout, the shopper has only selected items from the guest cart.
        const proceeding=['checkout','try','order','preorder'].includes(route)&&!id
        const existing=samples?(trialCarts[u.id]||[]):getLocal('cart'+u.id)
        const merged=existing.map(line=>({...line,selected:!proceeding&&line.selected!==false}))
        let review=false
        for(const line of cart){
          const found=merged.find(x=>x.id===line.id)
          if(!found)merged.push(line)
          else{
            if(proceeding&&line.selected!==false)review=true
            found.qty=Math.min(10,found.qty+line.qty)
            found.selected=line.selected!==false
          }
        }
        if(samples){
          const next={...trialCarts,[u.id]:merged,guest:[]}
          trial(next);saveLocal('trial-baskets',next)
        }else saveLocal('cart'+u.id,merged)
        saveLocal(voucherKey(u.id),cartVoucher)
        if(review){go('cart');notify('Đã gộp các phiên bản trùng nhau. Hãy kiểm tra số lượng trước khi đặt.')}
      }
      saveLocal(voucherKey('guest'),false)
      saveLocal('likes'+u.id,unique([...resolveLikes(getLocal('likes'+u.id),models),...likes]))
      saveLocal('cartguest',[]);saveLocal('likesguest',[])
      loadLocal(u.id)
    }
    setUser(u);setAuth(false)
  }
  async function logout(){
    try{await api('logout',{});setUser(null);preferStore(null);loadLocal('guest');setCompare([]);home()}
    catch(e){notify(e.message)}
  }
  async function refresh(){
    try{
      const data=await api('catalog')
      setCatalog(data);reloadStore()
      if(!data.offers.some(o=>o.sampleStock!=null))preferStore(p=>p?.sample?null:p)
      return data
    }catch(e){notify(e.message);return null}
  }
  useEffect(()=>{
    function handle(){
      const next=path()
      if(next.startsWith('success/'))tell('')
      setUrl(next);setDialog('');window.scrollTo(0,0)
    }
    function expired(){setUser(null);preferStore(null);setDialog('');loadLocal('guest');setCompare([]);setAuth(true)}
    window.addEventListener('session-ended',expired)
    window.addEventListener('hashchange',handle)
    Promise.all([api('catalog'),api('me')]).then(([data,u])=>{
      if(u.id)setUser(u)
      loadLocal(u.id||'guest',data.offers.some(o=>o.sampleStock!=null));setCatalog(data)
    }).catch(()=>fail('Không thể tải dữ liệu từ máy chủ.'))
    return ()=>{window.removeEventListener('hashchange',handle);window.removeEventListener('session-ended',expired)}
  },[])
  // A manager can change staff assignments while the employee's tab stays open.
  // Check even during a dialog so a revoked workspace and its controls unmount.
  useEffect(()=>{
    if(!user)return
    let active=true,checking=false
    async function syncAccount(){
      if(document.hidden||checking)return
      checking=true
      try{
        const next=await api('me')
        if(!active)return
        if(!next.id){window.dispatchEvent(new Event('session-ended'));return}
        // Another tab signed in to a different account. Discard all page state.
        if(next.id!==user.id){location.reload();return}
        if(next.role===user.role)return
        setUser(next)
        if(['overview','sales','management','warranty-desk'].includes(path().split('/')[0]))go('orders')
        notify('Quyền tài khoản đã thay đổi. Menu đã được cập nhật.')
      }catch{
        // Keep the current screen on a network failure and retry on the next tick.
      }finally{checking=false}
    }
    const timer=setInterval(syncAccount,10000)
    document.addEventListener('visibilitychange',syncAccount)
    window.addEventListener('focus',syncAccount)
    return ()=>{
      active=false
      clearInterval(timer)
      document.removeEventListener('visibilitychange',syncAccount)
      window.removeEventListener('focus',syncAccount)
    }
  },[user])
  // A different shopper or a return can change stock while this page stays open.
  useEffect(()=>{
    if(!catalog||!['home','phone','favorites','compare','cart'].includes(route))return
    let active=true,checking=false
    async function syncStock(){
      if(document.hidden||checking||document.querySelector('dialog[open]'))return
      checking=true
      try{
        const stock=await api('catalog/stock?online=true')
        if(!active)return
        const offers=catalog.offers
        if(Object.keys(stock).length!==offers.length||offers.some(o=>stock[o.id]!== (o.onlineStock!=null?'online:'+o.onlineStock:o.sampleStock??o.stock))){
          const latest=await api('catalog')
          if(active){setCatalog(latest);reloadStore()}
        }
      }catch{
        // Keep the visible selection on connection loss. Checkout rechecks every item.
      }finally{checking=false}
    }
    const timer=setInterval(syncStock,15000)
    document.addEventListener('visibilitychange',syncStock)
    window.addEventListener('focus',syncStock)
    return ()=>{
      active=false
      clearInterval(timer)
      document.removeEventListener('visibilitychange',syncStock)
      window.removeEventListener('focus',syncStock)
    }
  },[catalog,route])
  const models=useMemo(()=>catalog?catalogModels(catalog):[],[catalog])
  const likes=useMemo(()=>resolveLikes(savedLikes,models),[savedLikes,models])
  useEffect(()=>{
    if(likes.length!==savedLikes.length||likes.some((id,i)=>id!==savedLikes[i])){
      saveLocal('likes'+key,likes)
      setLikes(likes)
    }
  },[key,likes,savedLikes])
  const model=models.find(m=>m.id===+id)
  function rememberViewed(offer){
    const previous=getLocal('recent')
    if(previous[0]?.offer===offer.id)return
    const next=[{model:offer.model,offer:offer.id},...previous.filter(x=>(x.model??x)!==offer.model)].slice(0,8)
    saveLocal('recent',next)
    setRecent(next)
  }
  function toggleLike(id){
    let on=likes.includes(id),next=on?likes.filter(x=>x!==id):[...likes,id]
    setLikes(next);saveLocal('likes'+key,next)
    notify(on?'Đã bỏ khỏi yêu thích':'Đã thêm vào yêu thích')
  }
  function toggleCompare(id,offer){
    const selected=compare.find(c=>c.id===id)
    if(selected&&offer!=null&&offer!==selected.offer){
      setCompare(compare.map(c=>c.id===id?{id,offer}:c))
      notify('Đã cập nhật phiên bản trong bảng so sánh')
    }
    else if(selected)setCompare(compare.filter(c=>c.id!==id))
    else if(compare.length>=3)notify('Chọn tối đa 3 máy để so sánh')
    else setCompare([...compare,{id,offer}])
  }
  function add(o,qty=1,buy=false){
    if(!!o.sample!==samples)return notify('Hãy tải lại danh mục trước khi thêm máy.')
    if(user?.role==='ADMIN')return notify('Vui lòng dùng tài khoản khách hàng để mua sản phẩm.')
    if(buy){go((o.online?'order/':samples?'try/':'buy/')+o.id+'/'+qty);return}
    let current=cart.find(x=>x.id===o.id),next=(current?.qty||0)+qty
    if(next>orderLimit(o.stock))return notify('Tối đa '+orderLimit(o.stock)+' máy mỗi đơn. Trong giỏ đã có '+(current?.qty||0)+' máy.')
    if(!current&&cart.length>=40)return notify('Giỏ đã có 40 phiên bản. Hãy đặt đơn hoặc xóa bớt sản phẩm.')
    const line={id:o.id,qty:next,label:o.name+(o.preowned?' · Cũ':'')+' · '+o.color+' · '+o.storage+' GB'}
    changeCart(current?cart.map(x=>x.id===o.id?line:x):[...cart,line])
    notify(samples?'Đã thêm vào giỏ hàng mẫu':'Đã thêm vào giỏ hàng')
  }
  if(error)return <Empty title={error} action={()=>location.reload()} label="Thử lại"/>
  if(!catalog)return <Busy/>
  const required=!user&&['profile','order','preorder','checkout','try','buy','orders','overview','management','sales','success','trade-desk','warranty','warranty-desk','pickup-desk','installments','installment-desk','invoices','invoice-desk'].includes(route)
  const staff=user?.role==='ADMIN'
  const onlineId=oid=>models.some(m=>m.offers.some(o=>o.id===oid&&o.online))
  let content
  switch(route){
    case 'home': content=<Home key={reset}/>;break
    case 'phone': content=model&&<Product key={id} model={model} offerId={+offerId} selectVersion={oid=>replacePage('phone/'+id+'/'+oid)}/>;break
    case 'favorites':content=<Favorites/>;break
    case 'profile':content=<Profile/>;break
    case 'compare':content=<Compare/>;break
    case 'cart':content=<Cart/>;break
    case 'order':case 'preorder':content=<Preorder key={url} id={+id} qty={+offerId}/>;break
    case 'try':content=samples?<SampleCheckout key={url} id={+id} qty={+offerId}/>:<Home key={reset}/>;break
    case 'sample-orders':content=samples?<SampleOrders initial={id} preferred={offerId} key={key+url}/>:user?<Orders key={key+"-orders"}/>:<Home key={reset}/>;break
    case 'checkout':content=samples?<Empty title="Hãy mở giỏ hàng mẫu để đặt thử"/>:<Checkout key="basket"/>;break
    case 'buy':content=onlineId(+id)?<Preorder key={url} id={+id} qty={+offerId}/>:samples?<Empty title="Cửa hàng chưa nhận đơn thật"/>:
      <Checkout key="direct" direct={{id:+id,qty:+offerId}} changeDirect={(oid,qty)=>replacePage('buy/'+oid+'/'+qty)}/>;break
    case 'success':content=<Success codes={id}/>;break
    case 'orders':content=<Orders key={key+url} initialCode={id}/>;break
    case 'overview':content=staff&&<Overview/>;break
    case 'sales':content=(staff||user?.role==='SALES')&&<Orders key={key+url} sales heldOffer={id==='held'?+offerId:0}/>;break
    case 'management':content=(staff||user?.role==='INVENTORY')&&<Management key={key+url} initialOffer={+id||null}/>;break
    case 'trade-in':content=<TradeIn key={url} targetId={+id}/>;break
    case 'trade-desk':content=staff&&<TradeDesk/>;break
    case 'stores':content=<PickupDesk key="stores"/>;break
    case 'pickup-desk':content=staff&&<PickupDesk key="pickup-desk" manage/>;break
    case 'warranty':content=<WarrantyDesk key="warranty"/>;break
    case 'warranty-desk':content=(staff||user?.role==='SUPPORT')&&<WarrantyDesk key="warranty-desk" manage/>;break
    case 'installments':content=!staff&&(id&&onlineId(+id)?<Preorder key={url} id={+id} qty={1} consult/>:id&&!samples?<InstallmentRequest key={url} offerId={+id}/>:<InstallmentDesk key="installments"/>);break
    case 'installment-desk':content=staff&&<InstallmentDesk key="installment-desk" manage/>;break
    case 'invoices':content=!staff&&(id?<InvoiceOrder key={url} code={id}/>:<InvoiceDesk key="invoices"/>);break
    case 'invoice-desk':content=staff&&<InvoiceDesk key="invoice-desk" manage/>;break
  }
  return <Store.Provider value={{user,samples,cart,selectedCart,cartVoucher,setVoucher,finishCart,changeCart,add,likes,toggleLike,compare,toggleCompare,models,query,search,notify,
    logout,setAuth,signIn,home,route,refresh,setDialog,recent,rememberViewed,preferredStore,preferStore,watching,reloadWatching,business:store?.business,store}}>
    <a className="skip" href="#store-main" onClick={e=>{e.preventDefault();document.getElementById('store-main').focus()}}>Đến nội dung chính</a>
    <Header/>
    <main className="wrap" id="store-main" tabIndex={-1}>{samples&&!required&&<SampleNotice/>}{required?<Busy/>:content||<Empty title="Trang không tồn tại"/>}</main>
    <footer><div className="wrap row between"><button onClick={home}><Mark/></button>
      <a className="footer-trade" href="#stores"><Shop size={18}/>Cửa hàng</a>
      <button onClick={()=>setDialog('info')}><Info/> Hỗ trợ mua hàng</button>
      <button onClick={()=>setDialog('info')}><ShieldCheck/> Đổi trả và bảo hành</button>
      <a className="footer-trade" href="#trade-in"><Repeat2 size={18}/> Thu cũ đổi mới</a>
      <a className="footer-trade" href={staff?'#invoice-desk':'#invoices'}><FileText size={18}/> Hóa đơn điện tử</a>
      <Seller business={store?.business}/><small>© {new Date().getFullYear()} MobiGo</small>
    </div></footer>
    {(auth||required)&&<Auth required={required}/>}
    {dialog&&<InfoDialog close={()=>setDialog('')}/>}
    {toast&&<div className="toast row" role="status"><CheckCircle2 size={18}/>{toast}</div>}
  </Store.Provider>
}
createRoot(document.getElementById('root')).render(<App/>)
