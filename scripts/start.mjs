import {existsSync} from 'node:fs'
import {execSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import './database.mjs'

const run=command=>execSync(command,{stdio:'inherit',windowsHide:true})
if(!existsSync('frontend/node_modules/sharp')||!existsSync('frontend/node_modules/react')||!existsSync('frontend/node_modules/@fontsource-variable/inter')) run('npm --prefix frontend install')
run('npm --prefix frontend run build')
const wrapper=process.platform==='win32'?'.\\mvnw.cmd':'sh ./mvnw'
const cache=existsSync('.local/repository')?' -Dmaven.repo.local=.local/repository':''
const verify=process.argv.includes('--test')
const testServer=process.argv.includes('--test-server')
if(testServer){
  process.env.SERVER_PORT='8091'
  process.env.SERVER_ADDRESS='127.0.0.1'
  process.env.MOBIGO_LIVE='false'
  process.env.MOBIGO_DELIVERY_DEPOSIT_PERCENT='0'
  process.env.MOBIGO_MAIL_CAPTURE='.local/mail-capture'
  process.env.MOBIGO_MAIL_CODE_KEY=randomBytes(32).toString('hex')
  process.env.SPRING_DATASOURCE_URL='jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8'
}
if(verify||testServer){
  // Keep browser fixtures on loopback and out of deployment, SMTP and payment channels.
  for(const k of ['MOBIGO_GHN_TOKEN','MOBIGO_GHN_SHOP_ID','MOBIGO_GHTK_TOKEN','MOBIGO_GHTK_SOURCE','PAYOS_CLIENT_ID','PAYOS_API_KEY','PAYOS_CHECKSUM_KEY','MOBIGO_MAIL_USERNAME',
    'MOBIGO_MAIL_PASSWORD','MOBIGO_REVISION','SPRING_PROFILES_ACTIVE','SPRING_APPLICATION_JSON'])delete process.env[k]
}
run(wrapper+cache+(verify?' test':' spring-boot:run'))
