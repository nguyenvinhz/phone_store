import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Heart,Search,UserRound,ShoppingCart,Package,LogOut,Store as Shop,ChevronDown,ShieldCheck,X,Info,CheckCircle2} from 'lucide-react'
import {Store,useStore,Mark,api,go,sum,unique,Busy,Modal,Field,Fail,formData,getLocal,saveLocal,Empty,Heading,DeliveryFields,useQuery} from './ui'
import {Home,Product,Favorites,Compare} from './catalog'
import {Cart,Checkout,Success} from './basket'
import {Orders,Management} from './work'
import './style.css'

function Header(){
  const {user,setAuth,home,query,search,cart,likes,logout,setDialog,route}=useStore()
  const [open,menu]=useState(false)
  const panel=useRef(),input=useRef()
  useEffect(()=>{
    const outside=e=>{if(!panel.current?.contains(e.target))menu(false)}
    function shortcuts(e){
      if(e.key==='Escape')menu(false)
      if(e.key==='/'&&!['TEXTAREA','INPUT','SELECT'].includes(e.target.tagName)&&!document.querySelector('dialog[open]')){
        e.preventDefault();input.current?.focus()
      }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',shortcuts)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',shortcuts)}
  },[])
  function link(page,Icon,label,badge){
    return <a className={'navitem '+(route===page?'accent':'')} href={'#'+page} aria-label={label}>
      <span><Icon size={22}/>{badge>0&&<sup>{badge}</sup>}</span><span>{label}</span></a>
  }
  return <header><div className="wrap navbar">
    <button className="brand" onClick={home} aria-label="MobiGo trang chủ"><Mark/></button>
    <form className="search" role="search" onSubmit={e=>{e.preventDefault();search(query.trim());input.current.blur()}}>
      <Search size={21}/><input type="search" aria-label="Tìm kiếm điện thoại" ref={input} placeholder="Bạn muốn tìm điện thoại nào?"
        value={query} onChange={e=>search(e.target.value)}/>
      {query?<button type="button" className="icon" aria-label="Xóa tìm kiếm" onClick={()=>search('')}><X size={17}/></button>:<kbd>/</kbd>}
    </form>
    <nav>{link('favorites',Heart,'Yêu thích',likes.length)}{link('orders',Package,'Đơn hàng')}{link('cart',ShoppingCart,'Giỏ hàng',sum(cart,l=>l.qty))}
    <div className="account" ref={panel}>
      <button className="login" aria-label={user?.name||'Đăng nhập'} onClick={()=>user?menu(!open):setAuth(true)}>
        <UserRound size={20}/><span>{user?user.name.split(' ').at(-1):'Đăng nhập'}</span>{user&&<ChevronDown size={15}/>}</button>
      {open&&user&&<div className="menu box" onClick={()=>menu(false)}>
        <b>{user.name}</b><small>{user.email}</small>
        <a href="#profile"><UserRound/>Tài khoản của tôi</a>
        <a href="#orders"><Package/>Đơn mua của tôi</a>
        {['SELLER','ADMIN'].includes(user.role)?<>
          <a href="#management"><Shop/>{user.role==='ADMIN'?'Quản trị sàn':'Quản lý gian hàng'}</a>
          <a href="#sales"><Package/>Đơn bán</a></>:<button onClick={()=>setDialog('shop')}><Shop/>{user.role==='PENDING'?'Đang chờ duyệt':'Mở gian hàng'}</button>}
        <button onClick={logout}><LogOut/>Đăng xuất</button>
      </div>}
    </div></nav>
  </div></header>
}
function Auth({required}){
  const {setAuth,signIn,home}=useStore()
  const [register,toggle]=useState(false),[error,fail]=useState(''),[busy,setBusy]=useState(false)
  async function submit(e){
    e.preventDefault()
    const data=formData(e)
    if(busy)return
    setBusy(true);fail('')
    try{signIn(await api(register?'register':'login',data))}
    catch(e){fail(e.message)}finally{setBusy(false)}
  }
  return <Modal title={register?'Tạo tài khoản':'Đăng nhập'} close={()=>{if(!busy){setAuth(false);if(required)home()}}}>
    {required&&<p>Đăng nhập để đặt hàng và theo dõi đơn của bạn.</p>}
    <form className="stack" onSubmit={submit}>
    {register&&<Field label="Họ và tên" name="name" autoComplete="name" minLength="2" maxLength="80"/>}
    <Field label="Email" name="email" type="email" autoComplete="email" maxLength="120"/>
    <Field label="Mật khẩu" name="password" type="password" placeholder="Tối thiểu 8 ký tự" minLength="8" maxLength="128" autoComplete={register?'new-password':'current-password'}/>
    <Fail message={error}/><button className="primary" disabled={busy}>{busy?'Đang xử lý…':register?'Đăng ký':'Đăng nhập'}</button>
    <button type="button" className="link" onClick={()=>{toggle(!register);fail('')}}>{register?'Đã có tài khoản? Đăng nhập':'Chưa có tài khoản? Đăng ký'}</button>
    </form></Modal>
}
function Profile(){
  const {user,notify}=useStore()
  const [saved,reload,error]=useQuery('address')
  const [pending,setPending]=useState(false),[failure,fail]=useState({})
  async function save(path,e){
    e.preventDefault()
    if(pending)return
    const form=e.currentTarget
    const body=path==='address/remove'?{}:formData(e)
    setPending(true);fail({})
    try{
      await api(path,body)
      if(path==='password')form.reset()
      else reload()
      notify(path==='password'?'Đã đổi mật khẩu và đăng xuất các phiên khác':path==='address'?'Đã lưu địa chỉ':'Đã xóa địa chỉ')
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
      <form className="box stack" onSubmit={e=>save('password',e)}>
        <h2>Đổi mật khẩu</h2>
        <p>{user.name} · {user.email}</p>
        <Field label="Mật khẩu hiện tại" name="currentPassword" type="password" autoComplete="current-password" maxLength="128"/>
        <Field label="Mật khẩu mới" name="newPassword" type="password" minLength="8" maxLength="128" placeholder="Tối thiểu 8 ký tự" autoComplete="new-password"/>
        <Fail message={failure.password}/>
        <button className="primary" disabled={pending}>Đổi mật khẩu</button>
      </form>
    </div></>
}
function InfoDialog({kind,close}){
  const {user,signIn,notify}=useStore()
  const [error,fail]=useState('')
  if(kind==='shop')return <Modal title="Mở gian hàng" close={close}>
    {user.role==='PENDING'?<p>Gian hàng {user.shop} đang chờ quản trị viên xét duyệt. Hãy tải lại trang để kiểm tra kết quả.</p>:
      <form className="stack" onSubmit={async e=>{
        e.preventDefault()
        try{signIn(await api('shops',formData(e)));close();notify('Đã gửi yêu cầu mở gian hàng')}catch(e){fail(e.message)}
      }}><p>Sau khi được duyệt, bạn có thể đăng bán các mẫu điện thoại trong danh mục và xử lý đơn của mình.</p>
      <Field label="Tên gian hàng" name="shop" minLength="3" maxLength="80"/><Fail message={error}/>
      <button className="primary">Gửi yêu cầu</button></form>}
  </Modal>
  return <Modal title="Hướng dẫn mua hàng" close={close}><div className="stack">
    <b>Đặt hàng và thanh toán</b><p>Chọn mẫu, dung lượng, màu và gian hàng. Đăng nhập để đặt đơn. Mỗi gian hàng giao và thu tiền riêng khi bạn nhận máy.</p>
    <b>Vận chuyển</b><p>Tiêu chuẩn miễn phí, dự kiến 3–5 ngày. Giao nhanh 50.000₫ mỗi gian hàng, dự kiến 1–2 ngày.</p>
    <b>Hủy đơn, đổi trả và bảo hành</b><p>Bạn có thể hủy trước khi người bán xác nhận. Trong 7 ngày sau khi nhận, vào Đơn hàng để gửi yêu cầu trả toàn bộ đơn nếu máy bị lỗi hoặc giao sai. Gian hàng đối soát và hoàn tiền trực tiếp sau khi kiểm tra. Bảo hành tại hãng 12 tháng theo điều kiện của từng hãng.</p>
    <b>Về bản chạy thử</b><p>Giá, tồn kho, hình ảnh, thông số và chính sách dùng để minh họa. Không giao hàng hoặc thu tiền thật. Vui lòng dùng thông tin thử nghiệm.</p>
  </div></Modal>
}
const path=()=>location.hash.slice(1)||'home'
function App(){
  const [url,setUrl]=useState(path),[user,setUser]=useState(null),[catalog,setCatalog]=useState(null)
  const [query,setQuery]=useState(''),[auth,setAuth]=useState(false),[dialog,setDialog]=useState('')
  const [cart,setCart]=useState([]),[likes,setLikes]=useState([]),[compare,setCompare]=useState([])
  const [toast,tell]=useState(''),[error,fail]=useState(''),[reset,resetHome]=useState(0)
  const timer=useRef()
  const [route,id,offerId]=url.split('/')
  const key=user?.id||'guest'
  const notify=msg=>{tell(msg);clearTimeout(timer.current);timer.current=setTimeout(()=>tell(''),3200)}
  function home(){setQuery('');resetHome(r=>r+1);go();window.scrollTo(0,0)}
  function search(q){setQuery(q);if(route!=='home')go();window.scrollTo(0,0)}
  function loadLocal(k){setCart(getLocal('cart'+k));setLikes(getLocal('likes'+k))}
  function changeCart(c){setCart(c);saveLocal('cart'+key,c)}
  function signIn(u){
    if(!user){
      let merged=getLocal('cart'+u.id)
      for(let l of cart){
        const found=merged.find(x=>x.id===l.id)
        if(found)found.qty=Math.min(10,found.qty+l.qty)
        else merged.push(l)
      }
      saveLocal('cart'+u.id,merged)
      saveLocal('likes'+u.id,unique([...getLocal('likes'+u.id),...likes]))
      saveLocal('cartguest',[]);saveLocal('likesguest',[])
      loadLocal(u.id)
    }
    setUser(u);setAuth(false)
  }
  async function logout(){
    try{await api('logout',{});setUser(null);loadLocal('guest');setCompare([]);home()}
    catch(e){notify(e.message)}
  }
  async function refresh(){
    try {setCatalog(await api('catalog'))}catch(e){notify(e.message)}
  }
  useEffect(()=>{
    function handle(){tell('');setUrl(path());if(path()!=='home')setQuery('');setDialog('');window.scrollTo(0,0)}
    function expired(){setUser(null);setDialog('');loadLocal('guest');setCompare([]);setAuth(true)}
    window.addEventListener('session-ended',expired)
    window.addEventListener('hashchange',handle)
    Promise.all([api('catalog'),api('me')]).then(([data,u])=>{
      if(u.id)setUser(u)
      loadLocal(u.id||'guest');setCatalog(data)
    }).catch(()=>fail('Không thể tải dữ liệu từ máy chủ.'))
    return ()=>{window.removeEventListener('hashchange',handle);window.removeEventListener('session-ended',expired)}
  },[])
  function toggleLike(id){
    let on=likes.includes(id),next=on?likes.filter(x=>x!==id):[...likes,id]
    setLikes(next);saveLocal('likes'+key,next)
    notify(on?'Đã bỏ khỏi yêu thích':'Đã thêm vào yêu thích')
  }
  function toggleCompare(id){
    if(compare.includes(id))setCompare(compare.filter(x=>x!==id))
    else if(compare.length>=3)notify('Chọn tối đa 3 máy để so sánh')
    else setCompare([...compare,id])
  }
  function add(o,qty=1,buy=false){
    if(o.seller===user?.id)return notify('Hãy chọn gian hàng khác để mua.')
    if(buy){go('buy/'+o.id+'/'+qty);return}
    let current=cart.find(x=>x.id===o.id),next=(current?.qty||0)+qty
    if(next>Math.min(o.stock,10))return notify('Vượt số lượng có thể mua. Vui lòng kiểm tra giỏ hàng.')
    changeCart([...cart.filter(x=>x.id!==o.id),{id:o.id,qty:next,label:o.name+' · '+o.color+' · '+o.storage+' GB'}])
    notify('Đã thêm vào giỏ hàng')
  }
  if(error)return <Empty title={error} action={()=>location.reload()} label="Thử lại"/>
  if(!catalog)return <Busy/>
  const models=catalog.models.map(m=>{
    const offers=catalog.offers.filter(o=>o.model===m.id).map(o=>({...o,image:m.image,name:m.name}))
    const reviews=catalog.reviews.filter(r=>r.model===m.id)
    return {...m,offers,best:offers.find(x=>x.stock)||offers[0],reviews}
  }).filter(m=>m.best)
  const model=models.find(m=>m.id===+id)
  const required=!user&&['profile','checkout','buy','orders','management','sales','success'].includes(route)
  const staff=['ADMIN','SELLER'].includes(user?.role)
  let content
  switch(route){
    case 'home': content=<Home key={reset}/>;break
    case 'phone': content=model&&<Product key={url} model={model} offerId={+offerId}/>;break
    case 'favorites':content=<Favorites/>;break
    case 'profile':content=<Profile/>;break
    case 'compare':content=<Compare/>;break
    case 'cart':content=<Cart/>;break
    case 'checkout':content=<Checkout key="basket"/>;break
    case 'buy':content=<Checkout key={url} direct={{id:+id,qty:+offerId}}/>;break
    case 'success':content=<Success codes={id}/>;break
    case 'orders':content=<Orders key="orders"/>;break
    case 'sales':content=staff&&<Orders key="sales" sales/>;break
    case 'management':content=staff&&<Management/>;break
  }
  return <Store.Provider value={{user,cart,changeCart,add,likes,toggleLike,compare,toggleCompare,models,query,search,notify,
    logout,setAuth,signIn,home,route,refresh,setDialog}}>
    <Header/>
    <main className="wrap">{required?<Busy/>:content||<Empty title="Trang không tồn tại"/>}</main>
    <footer><div className="wrap row between"><button onClick={home}><Mark/></button>
      <button onClick={()=>setDialog('info')}><Info/> Hướng dẫn mua hàng</button>
      <button onClick={()=>setDialog('info')}><ShieldCheck/> Đổi trả và bảo hành</button>
      <small>© 2026 MobiGo · Bản thử nghiệm</small>
    </div></footer>
    {(auth||required)&&<Auth required={required}/>}
    {dialog&&<InfoDialog kind={dialog} close={()=>setDialog('')}/>}
    {toast&&<div className="toast row" role="status"><CheckCircle2 size={18}/>{toast}</div>}
  </Store.Provider>
}
createRoot(document.getElementById('root')).render(<App/>)
