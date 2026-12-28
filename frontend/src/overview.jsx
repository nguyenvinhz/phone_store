import {useRef,useState} from 'react'
import {ArrowRight,Boxes,CalendarDays,ChevronLeft,ChevronRight,Download,Info,Package,RefreshCw,Wallet} from 'lucide-react'
import {Busy,Empty,Heading,Modal,money,sum,useQuery} from './ui'

const metrics=[
  ['revenue','Doanh thu thuần',Wallet],
  ['orders','Đơn đặt mới',Package],
  ['stock','Tồn cuối kỳ',Boxes]
]
const columns=[
  ['orders','Đơn đặt'],['delivered','Đã giao'],['cancelled','Hủy / giao lỗi'],['returns','Đã trả'],
  ['sales','Tiền hàng'],['refunded','Hoàn hàng'],['revenue','Doanh thu thuần'],['stock','Tồn cuối kỳ']
]
const number=n=>n.toLocaleString('vi-VN')
const display=(key,n)=>n==null?'—':['sales','refunded','revenue'].includes(key)?money(n):number(n)
const label=(iso,monthly)=>iso.slice(0,monthly?7:10).split('-').reverse().join('/')
const digits=n=>String(n).padStart(2,'0')
const totalFor=rows=>Object.fromEntries(columns.map(([k])=>[k,k==='stock'?rows.at(-1).stock:sum(rows,row=>row[k])]))

function exportData({monthly,points,start}){
  const lines=[
    [monthly?'Tháng':'Ngày',...columns.map(([,title])=>title)],
    ...points.map(p=>[p.date.slice(0,monthly?7:10),...columns.map(([key])=>p[key]??'')])
  ]
  const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a')
  a.download='MobiGo-'+start.slice(0,monthly?4:7)+'.csv'
  a.href=url
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}

function Period({report,change,chosen}){
  const {monthly,start,today}=report
  const [year,month]=start.split('-').map(Number)
  const [currentYear,currentMonth]=today.split('-').map(Number)
  const now=year===currentYear&&(monthly||month===currentMonth)
  function step(dir){
    if(monthly)return change(year+dir)
    const d=new Date(Date.UTC(year,month-1+dir,1))
    change(d.getUTCFullYear(),d.getUTCMonth()+1)
  }
  return <div className="report-period">
    <div className="period-mode" role="group" aria-label="Độ chi tiết">
      <button aria-pressed={!monthly} onClick={()=>monthly&&change(year,chosen+1)}>Theo ngày</button>
      <button aria-pressed={monthly} onClick={()=>!monthly&&change(year)}>Theo tháng</button>
    </div>
    <div className="period-nav">
      <button className="icon" aria-label="Kỳ trước" disabled={year===2000&&(monthly||month===1)} onClick={()=>step(-1)}><ChevronLeft size={18}/></button>
      {!monthly&&<select aria-label="Tháng báo cáo" value={month} onChange={e=>change(year,+e.target.value)}>
        {Array.from({length:year===currentYear?currentMonth:12},(_,i)=><option key={i} value={i+1}>Tháng {digits(i+1)}</option>)}
      </select>}
      <select aria-label="Năm báo cáo" value={year} onChange={e=>{
        const y=+e.target.value
        change(y,monthly?null:y===currentYear?Math.min(month,currentMonth):month)
      }}>
        {Array.from({length:currentYear-1999},(_,i)=><option key={i}>{currentYear-i}</option>)}
      </select>
      <button className="icon" aria-label="Kỳ sau" disabled={now} onClick={()=>step(1)}><ChevronRight size={18}/></button>
    </div>
    {!now&&<button className="link" onClick={()=>change(currentYear,monthly?null:currentMonth)}>Về kỳ hiện tại</button>}
    <small>{label(start)} – {label(report.end)}</small>
  </div>
}

// Use a zero baseline for both earnings and net refunds, including months with a negative balance.
function chartScale(values){
  const hi=Math.max(0,...values),lo=Math.min(0,...values)
  const raw=Math.max(1,(hi-lo)/4)
  const magnitude=10**Math.floor(Math.log10(raw))
  const step=[1,2,2.5,5,10].map(x=>x*magnitude).find(n=>n>=raw&&Number.isInteger(n))
  const top=Math.ceil(hi/step),bottom=Math.floor(lo/step)
  const count=Math.max(1,top-bottom)
  const ticks=Array.from({length:count+1},(_,i)=>(bottom+i)*step)
  const position=n=>(n/step-bottom)/count*100
  return {ticks,position}
}
function axis(n){
  const unit=Math.abs(n)>=1e9?1e9:Math.abs(n)>=1e6?1e6:1
  return number(n/unit)+({1:'',1000000:' tr',1000000000:' tỷ'}[unit])
}

function Plot({points,monthly,metric,chosen,choose}){
  const values=points.map(p=>p[metric]).filter(n=>n!=null)
  const {ticks,position}=chartScale(values)
  const zero=position(0)
  const title=metrics.find(([id])=>metric===id)[1]
  if(!values.length)return <div className="plot-empty"><Boxes/><b>Chưa có số liệu tồn kho kỳ này</b>
    <p>Kho chỉ có số dư từ ngày bắt đầu ghi nhận.</p></div>
  return <div className="report-plot" role="group" aria-label={'Biểu đồ '+title.toLowerCase()}>
    {ticks.map(n=><div className="plot-rule" key={n} data-zero={n===0} style={{bottom:position(n)+'%'}}><span>{axis(n)}</span></div>)}
    <div className="plot-bars">
      {points.map((p,i)=>{
        const n=p[metric],y=position(n??0)
        const tick=monthly?'T'+(i+1):digits(i+1)
        const text=label(p.date,monthly)+' · '+(n==null?'Chưa ghi nhận':display(metric,n))
        return <button key={p.date} aria-label={text} title={text} aria-pressed={chosen===i}
          onClick={()=>choose(i)} data-loss={n<0} data-missing={n==null}>
          {n!=null&&<span style={{height:Math.abs(y-zero)+'%',bottom:Math.min(y,zero)+'%'}}/>}
          <small>{tick}</small>
        </button>
      })}
    </div>
  </div>
}

function Breakdown({point:p,monthly,metric,change}){
  const [year,month]=p.date.split('-').map(Number)
  const detail=key=>p[key]==null?'Chưa ghi nhận':display(key,p[key])+(key==='stock'?' máy':'')
  const featured=metrics.find(([id])=>id===metric)
  const rest=metrics.filter(([id])=>id!==metric)
  return <section className="report-detail" aria-label="Chi tiết kỳ đã chọn" aria-live="polite">
    <h2><CalendarDays size={19}/>{monthly?'Tháng ':'Ngày '}{label(p.date,monthly)}</h2>
    <div className="report-amount"><span>{featured[1]}</span><b>{detail(metric)}</b></div>
    <dl>
      <div><dt>Tiền hàng đã giao</dt><dd>{money(p.sales)}</dd></div>
      <div><dt>Tiền hàng hoàn</dt><dd>{money(p.refunded)}</dd></div>
      <div><dt>{rest[0][1]}</dt><dd>{detail(rest[0][0])}</dd></div>
      <div><dt>Giao thành công</dt><dd>{number(p.delivered)}</dd></div>
      <div><dt>Hủy hoặc giao lỗi</dt><dd>{number(p.cancelled)}</dd></div>
      <div><dt>Đã trả hàng</dt><dd>{number(p.returns)}</dd></div>
      <div><dt>{rest[1][1]}</dt><dd>{detail(rest[1][0])}</dd></div>
    </dl>
    {monthly&&<button onClick={()=>change(year,month)}>Xem từng ngày <ArrowRight size={16}/></button>}
  </section>
}

function ReportTable({report,totals,chosen,choose}){
  const {monthly,points}=report
  function cells(row){
    return columns.map(([k])=><td key={k} data-column={k} data-negative={row[k]<0}>{display(k,row[k])}</td>)
  }
  return <section className="report-table">
    <h2>Chi tiết theo {monthly?'tháng':'ngày'}</h2>
    <div className="table" tabIndex={0} role="region" aria-label="Số liệu chi tiết">
      <table>
        <thead><tr><th>{monthly?'Tháng':'Ngày'}</th>{columns.map(([k,name])=><th key={k}>{name}</th>)}</tr></thead>
        <tbody>{points.map((p,i)=><tr key={p.date} data-selected={chosen===i}>
          <th scope="row"><button className="link" aria-pressed={chosen===i} onClick={()=>choose(i)}>{label(p.date,monthly)}</button></th>
          {cells(p)}
        </tr>).reverse()}</tbody>
        <tfoot><tr><th scope="row">Cả kỳ</th>{cells(totals)}</tr></tfoot>
      </table>
    </div>
    <small>Tiền tính bằng đồng. Tồn kho tính bằng máy tại cuối kỳ hoặc đến hiện tại. Dấu gạch ngang là kỳ chưa có số dư kho.</small>
  </section>
}

function Guide({close}){
  return <Modal title="Cách tính số liệu" close={close}>
    <div className="stack report-guide">
      <p><b>Doanh thu thuần</b> tính tiền máy sau giảm giá vào ngày giao thành công, trừ tiền hàng vào ngày xác nhận hoàn cho máy đã giao. Phí vận chuyển, khoản cọc và tiền hoàn cho đơn chưa giao không tính vào doanh thu.</p>
      <p><b>Đơn đặt mới</b> tính theo ngày tạo, kể cả đơn hủy sau đó. Giao, hủy, giao lỗi và trả hàng được thống kê theo ngày phát sinh từng sự kiện. Đơn nội bộ, đơn mẫu và đơn thử nghiệm được loại khỏi thống kê bán hàng.</p>
      <p><b>Tồn cuối kỳ</b> là tổng số máy còn lại sau khi trừ các đơn giữ máy, gồm cả phiên bản đang ẩn. Kho mô phỏng và hạn mức đặt online được tách riêng. Ngày chưa ghi nhận số dư hiển thị dấu gạch ngang.</p>
      <p>Thời gian tính theo giờ Việt Nam. Kỳ đang diễn ra hiển thị dữ liệu đến hiện tại.</p>
    </div>
  </Modal>
}

function Report({query,metric,selectMetric,change}){
  const [report,reload,error]=useQuery('admin/overview'+query,30000)
  const [focus,setFocus]=useState(null),[guide,showGuide]=useState(false)
  const panel=useRef(null)
  if(!report)return error?<Empty title={error} action={reload} label="Thử lại"/>:<Busy/>
  const {monthly,points}=report
  const chosen=focus!=null&&focus<points.length?focus:points.length-1
  const totals=totalFor(points)
  const title=metrics.find(([id])=>metric===id)[1]
  return <div className="overview">
    <Heading title="Tổng quan kinh doanh">
      <div className="row">
        <button className="icon" aria-label="Tải lại số liệu" onClick={reload}><RefreshCw size={18}/></button>
        <button className="outline" aria-label="Xuất CSV" title="Xuất CSV" onClick={()=>exportData(report)}><Download size={17}/><span>Xuất CSV</span></button>
      </div>
    </Heading>
    {error&&<p className="hint" role="status">Chưa thể cập nhật. Đang hiển thị kết quả lần tải gần nhất.</p>}
    <Period report={report} change={change} chosen={chosen}/>
    <div className="report-main" ref={panel}>
      <section className="report-chart">
        <div className="metric-tabs" role="group" aria-label="Chỉ số trên biểu đồ">
          {metrics.map(([k,name,Icon])=><button key={k} aria-pressed={metric===k} onClick={()=>selectMetric(k)}>
            <span><Icon size={17}/>{name}</span><b>{display(k,totals[k])}</b>
          </button>)}
        </div>
        <div className="plot-heading">
          <h2>{title} theo {monthly?'tháng':'ngày'}</h2>
          <select aria-label={monthly?'Xem tháng':'Xem ngày'} value={chosen} onChange={e=>setFocus(+e.target.value)}>
            {points.map((p,i)=><option key={p.date} value={i}>{monthly?'Tháng ':'Ngày '}{label(p.date,monthly)}</option>)}
          </select>
        </div>
        <Plot points={points} monthly={monthly} metric={metric} chosen={chosen} choose={setFocus}/>
        <div className="plot-foot">
          <small>{metric==='stock'&&points.some(p=>p.stock==null)?'Dấu gạch ngang thể hiện kỳ chưa ghi nhận tồn.':'Chọn một cột để xem chi tiết.'}</small>
          <button className="link" onClick={()=>showGuide(true)}><Info size={15}/>Cách tính</button>
        </div>
      </section>
      <Breakdown point={points[chosen]} monthly={monthly} metric={metric} change={change}/>
    </div>
    <ReportTable report={report} totals={totals} chosen={chosen} choose={i=>{
      setFocus(i);panel.current.scrollIntoView({block:'start'})
    }}/>
    {guide&&<Guide close={()=>showGuide(false)}/>}
  </div>
}
export function Overview(){
  const [query,period]=useState(''),[metric,selectMetric]=useState('revenue')
  function change(year,month){
    period('?year='+year+(month?'&month='+month:''))
  }
  return <Report key={query} query={query} metric={metric} selectMetric={selectMetric} change={change}/>
}
