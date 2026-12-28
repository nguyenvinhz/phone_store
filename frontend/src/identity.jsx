import {useEffect,useRef,useState} from 'react'
import {Eye,EyeOff,Link2} from 'lucide-react'
import {api,Field,Fail,formData,Modal,useStore} from './ui'

export function PasswordField(props){
  const [shown,show]=useState(false)
  return <div className="password-field">
    <Field {...props} type={shown?'text':'password'}/>
    <button type="button" className="icon" aria-label={(shown?'Ẩn ':'Hiện ')+props.label.toLowerCase()} onClick={()=>show(!shown)}>
      {shown?<EyeOff size={18}/>:<Eye size={18}/>}
    </button>
  </div>
}

let sdk
function loadGoogle(){
  if(window.google?.accounts?.id)return Promise.resolve(window.google.accounts.id)
  if(!sdk)sdk=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    const failed=()=>{
      clearTimeout(timer)
      script.remove()
      sdk=null
      reject(new Error('Chưa tải được Google. Bạn vẫn có thể đăng nhập bằng mật khẩu.'))
    }
    const timer=setTimeout(failed,12000)
    script.src='https://accounts.google.com/gsi/client'
    script.async=true
    script.onload=()=>{
      clearTimeout(timer)
      if(window.google?.accounts?.id)resolve(window.google.accounts.id)
      else failed()
    }
    script.onerror=failed
    document.head.appendChild(script)
  })
  return sdk
}

export function GoogleButton({clientId,busy,submit}){
  const target=useRef(null),latest=useRef()
  latest.current={busy,submit}
  const [error,fail]=useState(''),[retry,attempt]=useState(0),[loading,wait]=useState(true)
  useEffect(()=>{
    const node=target.current
    let active=true
    async function init(){
      wait(true);fail('')
      try{
        const [google,{nonce}]=await Promise.all([loadGoogle(),api('auth/google/start',{})])
        if(!active)return
        google.initialize({client_id:clientId,nonce,auto_select:false,ux_mode:'popup',callback:async response=>{
          if(!active||latest.current.busy||!response.credential)return
          await latest.current.submit(response.credential)
          if(active)attempt(i=>i+1)
        }})
        google.renderButton(node,{theme:'outline',type:'standard',text:'continue_with',size:'large',
          locale:'vi',shape:'rectangular',width:Math.min(node.clientWidth,400)})
      }catch(e){if(active)fail(e.message)}
      finally{if(active)wait(false)}
    }
    init()
    return ()=>{active=false;node.replaceChildren()}
  },[clientId,retry])
  return <div className="google-choice">
    <div className="google-button" ref={target} inert={busy?'':undefined}/>
    {loading&&<small role="status">Đang tải Google…</small>}
    {error&&<><small role="alert">{error}</small><button className="link" disabled={busy} onClick={()=>attempt(i=>i+1)}>Thử lại Google</button></>}
    <div className="sign-divider">hoặc dùng email và mật khẩu</div>
  </div>
}

export function GoogleAccount({methods,reload}){
  const {notify}=useStore()
  const [open,toggle]=useState(false),[busy,work]=useState(false),[error,fail]=useState('')
  if(!methods?.googleLinked)return null
  async function unlink(e){
    e.preventDefault()
    if(busy)return
    work(true);fail('')
    try{
      await api('auth/google/unlink',formData(e))
      toggle(false);reload();notify('Đã gỡ liên kết Google và đăng xuất các phiên khác')
    }catch(e){fail(e.message)}finally{work(false)}
  }
  return <section className="box connection">
    <h2><Link2 size={20}/> Đã liên kết Google</h2>
    {!methods.passwordSet?<p>Tạo mật khẩu MobiGo trước khi gỡ liên kết.</p>:
      <button className="link" onClick={()=>{fail('');toggle(true)}}>Gỡ liên kết Google</button>}
    {open&&<Modal title="Gỡ liên kết Google" close={()=>{if(!busy)toggle(false)}}>
      <form className="stack" onSubmit={unlink}>
        <p>Bạn có thể tiếp tục dùng mật khẩu MobiGo. Thao tác này sẽ đăng xuất các phiên khác.</p>
        <PasswordField label="Mật khẩu hiện tại" name="password" autoComplete="current-password" maxLength="128"/>
        <Fail message={error}/>
        <button className="primary" disabled={busy}>Xác nhận gỡ liên kết</button>
      </form>
    </Modal>}
  </section>
}
