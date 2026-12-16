import {existsSync} from 'node:fs'
import {execSync} from 'node:child_process'
import './database.mjs'

const run=command=>execSync(command,{stdio:'inherit',windowsHide:true})
if(!existsSync('frontend/node_modules/react')) run('npm --prefix frontend install')
run('npm --prefix frontend run build')
const wrapper=process.platform==='win32'?'.\\mvnw.cmd':'sh ./mvnw'
const cache=existsSync('.local/repository')?' -Dmaven.repo.local=.local/repository':''
const verify=process.argv.includes('--test')
const testServer=process.argv.includes('--test-server')
if(testServer){
  process.env.SERVER_PORT='8091'
  process.env.SPRING_DATASOURCE_URL='jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8'
}
if(verify||testServer){
  for(const k of ['PAYOS_CLIENT_ID','PAYOS_API_KEY','PAYOS_CHECKSUM_KEY'])process.env[k]=''
}
run(wrapper+cache+(verify?' test':' spring-boot:run'))
