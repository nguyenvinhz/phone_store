import {existsSync, writeFileSync, readFileSync} from 'node:fs'
import {execSync, spawn} from 'node:child_process'
import {delimiter} from 'node:path'
import './database.mjs'

const run=command=>execSync(command,{stdio:'inherit',windowsHide:true})
if(!existsSync('frontend/node_modules/react')) run('npm --prefix frontend install')
run('npm --prefix frontend run build')
const wrapper=process.platform==='win32'?'.\\mvnw.cmd':'sh ./mvnw'
const offline=existsSync('.local/repository')
const verify=process.argv.includes('--test')
const testServer=process.argv.includes('--test-server')
if(testServer){
  process.env.SERVER_PORT='8091'
  process.env.SPRING_DATASOURCE_URL='jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8'
}
if(verify) run(wrapper+(offline?' -o -Dmaven.repo.local=.local/repository':'')+' test')
else if(!offline) run(wrapper+' spring-boot:run')
else {
  // The local Maven cache contains the compiler but not the Boot packaging plugin.
  // Ask Maven for this project's resolved dependencies and launch its main class directly.
  const args=' -o -Dmaven.repo.local=.local/repository'
  const output=execSync(wrapper+args+' -X compile',{windowsHide:true,encoding:'utf8',maxBuffer:8e6})
  const match=output.match(/compilePath = \[(.+?)\]/)
  if (!match) throw new Error('Could not determine Java classpath')
  writeFileSync('.local/classpath',match[1].split(', ').join(delimiter))
  const java=spawn('java',['-cp',readFileSync('.local/classpath','utf8'),'vn.mobigo.MobiGo'],{stdio:'inherit',windowsHide:true})
  java.on('exit',code=>process.exitCode=code)
}
