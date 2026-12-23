// Disposable systemd runner only. Exercise the actual packaged JSON contracts.
import http from 'node:http'
import assert from 'node:assert/strict'
import {unzipSync,strFromU8} from 'fflate'
import {workbook} from './dist/inventory-xlsx.js'

assert.equal(process.env.GITHUB_ACTIONS,'true')
let cookie=''
function call(path,body){
  const headers={Host:'example.test','Content-Type':'application/json','X-MobiGo':'1',Cookie:cookie}
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port:8080,path:'/api/'+path,headers,method:body?'POST':'GET'},res=>{
      let data=''
      res.setEncoding('utf8')
      res.on('data',chunk=>{data+=chunk})
      res.on('end',()=>{
        if(res.statusCode!==200)return reject(new Error(path+' HTTP '+res.statusCode))
        if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0]
        resolve(JSON.parse(data))
      })
    })
    req.on('error',reject)
    req.end(body?JSON.stringify(body):undefined)
  })
}
assert.equal((await call('health')).revision,'smoke')
assert.equal((await call('login',{email:'admin@mobigo.vn',password:'ci-fixture-only'})).role,'ADMIN')
assert.deepEqual(await call('preorders?sales=true'),[])
await assert.rejects(call('sample-orders?sales=true'),/HTTP 404/)
await assert.rejects(call('sample-services?kind=trade'),/HTTP 404/)
await assert.rejects(call('inventory/imports/sample'),/HTTP 404/)
await assert.rejects(call('store/samples',{enabled:true}),/HTTP 404/)
const {offers}=await call('inventory')
assert.ok(offers.every(o=>o.price>0&&o.stock>0&&o.openingStock&&o.onlineStock==null&&o.sampleStock==null))
const orders=await call('orders?sales=true')
assert.equal(orders.filter(o=>o.payment==='INTERNAL'&&o.total===0).length,4)
assert.deepEqual(await call('orders?sales=false'),[])
const file=await workbook(offers,'example.test').toArrayBuffer()
const grid=strFromU8(unzipSync(new Uint8Array(file))['xl/worksheets/sheet1.xml'])
assert.equal(grid.match(/<row /g).length,offers.length+1)
const rows=offers.map((o,i)=>({line:i+2,id:String(o.id),version:String(o.version),name:o.name,
  storage:String(o.storage),condition:+o.preowned?'Máy cũ':'Máy mới',color:o.color,price:'2000000',stock:'0'}))
const result=await call('inventory/imports/preview',{rows,confirmed:false})
assert.equal(result.errors.length,0)
assert.equal(result.changes.length,offers.length)
assert.equal((await call('inventory/imports')).length,0)
console.log('Excel export and preview validated for',offers.length,'variants')
