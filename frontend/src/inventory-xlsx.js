import writeExcelFile from 'write-excel-file/browser'
import {unzipSync,strFromU8} from 'fflate'

const fields=['Mã phiên bản','Tên máy','Bộ nhớ (GB)','Màu','Tình trạng','Giá bán mới (đ)','Tồn kho mới','Giá bán hiện tại','Tồn hiện tại','Giá tham khảo (đ)','Phiên bản kho']
const sampleFields=['Giá mô phỏng (đ)','Tồn mô phỏng']
const trainingFields=[...fields.slice(0,5),'Giá mẫu mới (đ)','Tồn mẫu mới','Giá mẫu hiện tại','Tồn mẫu hiện tại',fields[9],'Phiên bản kho mẫu']
const widths=[17,39,16,23,16,21,17,21,16,23,34,22,19]
const editable=i=>i===5||i===6

export function workbook(offers,host,training=false){
  if(training){
    offers=offers.filter(o=>o.sampleStock!=null&&o.sampleVersion!=null).map(o=>({
      ...o,price:o.samplePrice,stock:o.sampleStock,unverified:false,version:'sample-'+o.sampleVersion
    }))
    requireValid(offers.length,'Không còn phiên bản mô phỏng. Hãy tải lại kho.')
  }
  const samples=!training&&offers.some(o=>o.sampleStock!=null)
  const columns=training?trainingFields:samples?[...fields,...sampleFields]:fields
  const header=columns.map((value,i)=>({value,fontWeight:'bold',color:'#ffffff',backgroundColor:editable(i)?'#047857':'#162447',height:26}))
  const data=offers.slice().sort((a,b)=>a.id-b.id).map((o,index)=>
    [o.id,o.name,o.storage,o.color,+o.preowned?'Máy cũ':'Máy mới',null,null,
      +o.unverified?o.listingPrice??null:o.price,+o.unverified?null:o.stock,o.referencePrice,host+'#'+o.version,...(samples?[o.samplePrice,o.sampleStock]:[])].map((value,i)=>({
        value:value??null,backgroundColor:editable(i)?'#d1fae5':index%2?'#f1f5f9':'#ffffff',
        color:i>=11?'#85530b':i===9?'#64748b':'#172554',format:value!=null&&[7,9,11].includes(i)?'#,##0':undefined
      })))
  return writeExcelFile([header,...data],{
    // Keep compression on the page. Large workbooks otherwise use blob workers blocked by our CSP.
    worker:false,sheet:training?'Kho mẫu MobiGo':'Kho MobiGo',stickyRowsCount:1,stickyColumnsCount:2,columns:widths.slice(0,columns.length).map((width,i)=>({width:training&&i===10?43:width}))
  })
}

export function download(offers,training=false){
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())
  return workbook(offers,location.host,training).toFile((training?'MobiGo-mo-phong-':'MobiGo-kho-')+day+'.xlsx')
}

const invalid='File không đúng mẫu. Hãy tải lại file Excel từ kho MobiGo.'
function requireValid(ok,message=invalid){if(!ok)throw new Error(message)}
function xml(bytes){
  const content=strFromU8(bytes)
  requireValid(!/<!DOCTYPE|<!ENTITY/i.test(content))
  const doc=new DOMParser().parseFromString(content,'application/xml')
  requireValid(!doc.querySelector('parsererror'))
  return doc
}
const nodes=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name))
const stringValue=el=>nodes(el,'t').map(n=>n.textContent).join('')
function parseSheet(files,training){
  const data=xml(files['xl/worksheets/sheet1.xml'])
  const strings=files['xl/sharedStrings.xml']?nodes(xml(files['xl/sharedStrings.xml']),'si').map(stringValue):[]
  const rows=nodes(data,'row')
  requireValid(rows.length>0&&rows.length<=2001,'File phải có tiêu đề và tối đa 2.000 dòng dữ liệu.')
  let previous=0
  const result=[]
  for(const row of rows){
    const line=Number(row.getAttribute('r'))
    requireValid(Number.isInteger(line)&&line>previous&&line<=1048576&&(previous||line===1))
    previous=line
    const cells={}
    for(const c of nodes(row,'c')){
      const ref=/^([A-Z]+)(\d+)$/.exec(c.getAttribute('r'))
      requireValid(ref&&+ref[2]===line&&!(ref[1] in cells))
      const key=ref[1],type=c.getAttribute('t')||'n'
      const raw=nodes(c,'v')[0]?.textContent??''
      requireValid(!nodes(c,'f').length,'Ô '+key+line+' chứa công thức. Hãy dán dưới dạng giá trị.')
      let value=raw
      if(type==='s')value=strings[Number(raw)]
      else if(type==='inlineStr')value=stringValue(c)
      else if(type==='n'&&/^\d+\.0+$/.test(raw))value=raw.split('.')[0]
      else requireValid(type==='n'||type==='str','Ô '+key+line+' sai định dạng. Chỉ dùng số nguyên và văn bản.')
      requireValid(typeof value==='string'&&value.length<=160)
      requireValid(!value||/^[A-M]$/.test(key),'Có dữ liệu ngoài mẫu tại ô '+key+line+'.')
      cells[key]=value.trim()
    }
    if(line===1){
      if(cells.L||cells.M)requireValid(cells.L===sampleFields[0]&&cells.M===sampleFields[1])
      requireValid((training?trainingFields:fields).every((field,i)=>cells[String.fromCharCode(65+i)]===field),
        training?'Hãy dùng file Excel của kho mô phỏng.':cells.K===trainingFields[10]?'File mô phỏng không thể nhập vào kho thật.':invalid)
    }else if(cells.F||cells.G){
      requireValid(cells.K?.startsWith(location.host+'#'),'Dòng '+line+' không thuộc kho này hoặc đã mất mã kiểm tra. Hãy tải mẫu mới tại đây.')
      const version=cells.K.slice(location.host.length+1)
      requireValid((training?/^sample-\d+$/:/^\d+$/).test(version),'Dòng '+line+' không khớp loại kho đang chọn.')
      result.push({line,id:cells.A,name:cells.B,storage:cells.C,color:cells.D,condition:cells.E,
        price:cells.F,stock:cells.G,version})
    }
  }
  requireValid(result.length,'Chưa có giá hoặc tồn kho mới. Điền vào cột F và G màu xanh rồi lưu lại file.')
  return result
}

// Only read the grid and shared strings. No spreadsheet formulas or links are evaluated.
export async function read(file,training=false){
  requireValid(/\.xlsx$/i.test(file.name)&&file.size<=2097152,'Chọn file .xlsx có dung lượng tối đa 2 MB.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  let size=0
  const seen=new Set()
  let files
  try{
    files=unzipSync(bytes,{filter:entry=>{
      const path=entry.name
      requireValid(!/vbaProject|^xl\/worksheets\/sheet(?!1\.xml$)\d+\.xml$/i.test(path))
      if(!['xl/worksheets/sheet1.xml','xl/sharedStrings.xml'].includes(path))return false
      size+=entry.originalSize
      requireValid(size<=8388608&&!seen.has(path))
      seen.add(path)
      return true
    }})
    requireValid(files['xl/worksheets/sheet1.xml'])
  }catch{throw new Error('Không đọc được file. Dùng mẫu .xlsx một trang tính, không đặt mật khẩu hoặc dùng macro.')}
  return parseSheet(files,training)
}
