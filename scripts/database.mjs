import {spawn,execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {existsSync,mkdirSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs'
import {resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

const base=resolve('.local'), data=resolve(base,'data'), init=resolve(base,'init.sql')
const root=resolve(base,'root.cnf'), settings=resolve(base,'settings.properties')
const connect=['--defaults-file='+root,'--protocol=tcp','--host=127.0.0.1','--port=33317']
const run=(app,args)=>execFileSync(app,args,{windowsHide:true,stdio:'pipe'})
const secret=()=>randomBytes(16).toString('hex')
const save=(name,content)=>writeFileSync(name,content,{mode:0o600})
function ready(){
  if(!existsSync(root)) return false
  try {run('mysql',[...connect,'-e','SELECT 1','mobigo']);return true}
  catch {return false}
}
async function start(){
  if(ready()) return
  mkdirSync(base,{recursive:true})
  if(!existsSync(resolve(data,'mysql'))){
    run('mysqld',['--no-defaults','--initialize-insecure','--datadir='+data])
  }
  if(!existsSync(settings)){
    const password=secret(), db=secret()
    save(root,'[client]\nuser=root\npassword='+password+'\n')
    save(init,`ALTER USER 'root'@'localhost' IDENTIFIED BY '${password}';
CREATE DATABASE IF NOT EXISTS mobigo CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS mobigo_test CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'mobigo'@'localhost' IDENTIFIED BY '${db}';
GRANT ALL ON mobigo.* TO 'mobigo'@'localhost';
GRANT ALL ON mobigo_test.* TO 'mobigo'@'localhost';
`)
    save(settings,'spring.datasource.password='+db+'\nmobigo.seed-password='+secret().slice(0,16)+'\n')
  }
  const args=['--no-defaults','--datadir='+data,'--port=33317','--bind-address=127.0.0.1',
    '--mysqlx=OFF','--skip-log-bin','--log-error='+resolve(base,'mysql.log')]
  if(existsSync(init)) args.push('--init-file='+init)
  const server=spawn('mysqld',args,{windowsHide:true,detached:true,stdio:'ignore'})
  server.unref()
  for(let n=0;n<40;n++){
    await sleep(350)
    if(ready()){
      if(existsSync(init)) unlinkSync(init)
      return
    }
    if(server.exitCode!==null) break
  }
  throw new Error('Cannot start MySQL. Check .local/mysql.log')
}
if(process.argv.includes('--stop')) run('mysqladmin',[...connect,'shutdown'])
else {
  await start()
  const demo=resolve(base,'demo.txt')
  if(!existsSync(demo)){
    const pass=readFileSync(settings,'utf8').match(/^mobigo.seed-password=(.+)$/m)?.[1]
    if(pass) save(demo,`MobiGo • http://127.0.0.1:8080

Tài khoản thử nghiệm trên máy này
Người mua             buyer@mobigo.vn
An Phát Mobile        shop@mobigo.vn
Minh Khôi Store       store@mobigo.vn
Quản trị sàn          admin@mobigo.vn

Mật khẩu ban đầu dùng chung cho 4 tài khoản
${pass}

Chỉ sử dụng cục bộ. Không đưa tệp này lên Git hoặc dùng tài khoản mẫu cho hệ thống thật.
`)
  }
}
