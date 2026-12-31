import {useState} from 'react'
import {AlertTriangle,ArrowRight} from 'lucide-react'
import {api,Fail,Field,Modal,storeTime} from './ui'

const kinds={DAMAGED:'Hư hỏng',MISSING:'Thất lạc'}
const outcomes=m=>({DESTINATION:'Nhập tại '+m.destination,SOURCE:'Trả về '+m.source,LOSS:'Ghi nhận tổn thất'})

export function IncidentHistory({move,resolve}){
  return move.incidents?.map(i=><div key={i.id} className={'incident-entry'+(i.unresolved?' unresolved':'')}>
    <b>{kinds[i.kind]} · {i.qty} máy · Sự cố #{i.id}</b>
    <small>{i.operatorName} · {storeTime(Number(i.createdMs))} · {i.note}</small>
    {i.decisions.map((d,index)=><div className="receipt-event" key={index}>
      <b>{outcomes(move)[d.outcome]} · {d.qty} máy</b>
      <small>{d.operatorName} · {storeTime(Number(d.createdMs))} · {d.note}</small>
    </div>)}
    {i.unresolved>0&&<div className="incident-next">
      <strong>Chờ chủ cửa hàng xử lý {i.unresolved} máy</strong>
      {resolve&&<button className="outline" onClick={()=>resolve({move,incident:i})}>Xử lý sự cố</button>}
    </div>}
  </div>)
}

export function IncidentForm({move:m,incident,done,close,children}){
  const expected=incident?incident.unresolved:m.remaining
  const [qty,setQty]=useState('1'),[choice,choose]=useState(''),[note,write]=useState('')
  const [busy,wait]=useState(false),[error,fail]=useState(''),[stale,expired]=useState(false)
  const options=incident?outcomes(m):kinds
  const n=Number(qty),loss=choice==='LOSS'
  const valid=choice&&Number.isInteger(n)&&n>0&&n<=expected&&note.trim().length>=3
  async function save(e){
    e.preventDefault()
    if(!valid||busy||stale)return
    wait(true);fail('')
    const path='inventory/transit/'+m.id+'/incidents'
    const data={expected,qty:n,note:note.trim()}
    try{
      if(incident)await api(path+'/'+incident.id+'/decisions',{...data,outcome:choice})
      else await api(path,{...data,kind:choice})
      done(options[choice]+' · '+n+' máy · Phiếu #'+m.id)
    }catch(err){fail(err.message);expired(err.status===409);wait(false)}
  }
  return <Modal close={()=>{if(!busy)close()}} title={(incident?'Xử lý sự cố':'Báo sự cố')+' · Phiếu #'+m.id}>
    <form className="stack branch-form" onSubmit={save}>
      {children}
      <small className="transfer-route">{m.source} <ArrowRight size={14}/> {m.destination}</small>
      {incident&&<div className="incident-entry unresolved">
        <b>{kinds[incident.kind]} · #{incident.id} · {expected} máy chờ xử lý</b>
        <small>{incident.operatorName} · {incident.note}</small>
      </div>}
      <label className="field">{incident?'Kết quả kiểm tra':'Loại sự cố'}
        <select required value={choice} onChange={e=>choose(e.target.value)}>
          <option value="" disabled>Chọn {incident?'kết quả':'loại sự cố'}</option>
          {Object.entries(options).map(([key,text])=><option key={key} value={key}>{text}</option>)}
        </select>
      </label>
      <Field label={'Số máy (tối đa '+expected+')'} type="number" min="1" max={expected} step="1" value={qty} onChange={e=>setQty(e.target.value)}/>
      <Field label={incident?'Căn cứ xử lý':'Mô tả sự cố'} minLength={3} maxLength={250} value={note} onChange={e=>write(e.target.value)}
        placeholder={incident?'Biên bản đối chiếu hoặc kết quả kiểm máy':'Tình trạng kiện hàng, số biên bản…'}/>
      {!incident?<p className="incident-hint">Máy gặp sự cố sẽ được tách khỏi hàng đang chuyển. Kho chưa được cộng máy cho đến khi chủ cửa hàng xác nhận đủ điều kiện bán.</p>:
        choice&&<p role="status" className={'incident-hint'+(loss?' loss':'')}>
          {loss?<><AlertTriangle size={16}/> Khép lại số máy này mà không nhập kho. Thao tác này không thể hoàn tác trên phiếu.</>:
            options[choice]+'. Chỉ xác nhận máy đã kiểm và đủ điều kiện bán.'}</p>}
      <label className="row"><input key={[qty,choice].join('/')} type="checkbox" required/>
        {loss?'Tôi xác nhận số máy tổn thất và đã đối chiếu chứng từ.':'Tôi đã kiểm tra đúng phiếu và số lượng.'}</label>
      <Fail message={error}/>
      {stale?<button type="button" className="outline" onClick={close}>Đóng và tải lại phiếu</button>:
        <button className={'primary'+(loss?' confirm-loss':'')} disabled={!valid||busy}>
          {busy?'Đang lưu…':!incident?'Gửi báo cáo sự cố':loss?'Xác nhận tổn thất':'Xác nhận nhập máy'}</button>}
    </form>
  </Modal>
}
