import {queryCodex,cachedCodex,agyModels,validateProfiles} from './catalog.mjs'
import Team from './team.js'
import {cliEnv} from './local.mjs'
import http from 'node:http'
import fs from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {homedir} from 'node:os'
import {resolve,join,delimiter,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readSubmission,uploadLimits} from './attachments.mjs'
import {Pipeline,makeTask,terminal,normalizeTask,explain} from './pipeline.mjs'

const exec=promisify(execFile),base=dirname(fileURLToPath(import.meta.url))
const data=resolve(process.env.ORBIT_DATA||join(base,'.orbit'))
const tasksDir=join(data,'tasks'),projects=join(data,'projects')
for(const dir of [tasksDir,projects])fs.mkdirSync(dir,{recursive:true,mode:0o700})
const port=Number(process.env.ORBIT_PORT||4717),origin='http://127.0.0.1:'+port,token=randomBytes(32).toString('hex')
function find(name,paths){
 const options=[...paths,...(process.env.PATH||'').split(delimiter).filter(p=>p.startsWith('/')).map(p=>join(p,name))]
 return options.filter(Boolean).find(p=>{try{fs.accessSync(p,fs.constants.X_OK);return fs.statSync(p).isFile()}catch{return false}})
}
const bins={
 agy:find('agy',[process.env.ORBIT_AGY,join(homedir(),'.local/bin/agy'),join(base,'bin/agy')]),
 codex:find('codex',[process.env.ORBIT_CODEX,join(homedir(),'.local/bin/codex'),'/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex','/Applications/Codex.app/Contents/Resources/codex'])
}
const tasks=new Map(),folders=new Map()
let running=null,picking=false,checking,starting=false
let access={agy:!!bins.agy,codex:!!bins.codex,catalog:[],note:'尚未检测模型权限。'}
const persist=t=>{
 const path=join(tasksDir,t.id+'.json')
 fs.writeFileSync(path+'.part',JSON.stringify(t),{mode:0o600});fs.renameSync(path+'.part',path)
}
for(const f of fs.readdirSync(tasksDir)){
 if(!/^[a-f0-9-]{36}\.json$/.test(f))continue
 try{
  const t=JSON.parse(fs.readFileSync(join(tasksDir,f),'utf8'))
  if(f!==t.id+'.json')continue
  normalizeTask(t)
  if(!terminal(t.state)&&t.state!=='waiting'){
    t.state='interrupted';t.error='本机服务曾中断，请检查项目已有改动后复用任务。';t.end=t.logs.at(-1)?.at||Date.now()
    for(const s of t.steps)if(s.status==='running'){s.status='interrupted';s.end=t.end}
    persist(t)
  }
  tasks.set(t.id,t)
  if(t.state==='waiting'&&!running)running=new Pipeline(t,bins,persist)
 }catch{console.warn('无法载入历史记录',f)}
}
const active=()=>running&&!terminal(running.t.state)?running.t.id:null
async function check(){
 const opts={cwd:base,timeout:30000,maxBuffer:1024*1024,env:cliEnv()}
 let agy=[],codex=[]
 const r={agy:!!bins.agy,codex:!!bins.codex,checked:Date.now(),catalog:[],codexAuth:false,note:''}
 await Promise.all([
   (async()=>{
    if(!bins.agy){r.note='没有找到 agy。请先安装 Antigravity CLI。';return}
    try{
     const {stdout,stderr}=await exec(bins.agy,['models'],opts)
     agy=agyModels(stdout+'\n'+stderr)
     r.note=agy.length?'已同步 Antigravity 模型。':'当前账号未列出 Antigravity 模型。'
    }catch(e){r.note=explain(e.killed?'模型查询超时，请检查网络。':e.stderr||e.stdout||e.message)}
   })(),
   (async()=>{
    if(!bins.codex)return
    try{await exec(bins.codex,['login','status'],opts);r.codexAuth=true}catch{}
   })(),
   (async()=>{
    if(!bins.codex)return
    try{codex=await queryCodex(bins.codex,opts)}
    catch{codex=cachedCodex();r.cached=!!codex.length}
   })()
 ])
 r.catalog=[...agy,...codex];r.checked=Date.now()
 access=r;return r
}
function detect(){
 if(!checking)checking=check().finally(()=>{checking=null})
 return checking
}
function allowedFolder(path){
 const cwd=fs.realpathSync(path)
 if(!fs.statSync(cwd).isDirectory()||['/',homedir(),base,data,tasksDir,projects].includes(cwd))throw Error('请选一个具体的项目文件夹。')
 fs.accessSync(cwd,fs.constants.R_OK|fs.constants.W_OK)
 const id=randomUUID();folders.set(id,cwd)
 return {id,path:cwd}
}
async function choose(){
 if(picking)throw Error('请先完成已打开的文件夹选择。')
 if(process.platform!=='darwin')throw Error('请通过 ORBIT_WORKSPACE 指定项目目录。')
 picking=true
 try{
  const {stdout}=await exec('/usr/bin/osascript',['-e','POSIX path of (choose folder with prompt "选择要交给 Orbit 的项目文件夹")'],{timeout:150000})
  return allowedFolder(stdout.trim())
 }catch(e){if(/-128/.test(e.message))return null;throw Error('未能选择该目录，请选择可写的项目文件夹。')}
 finally{picking=false}
}
const defaultFolder=process.env.ORBIT_WORKSPACE?allowedFolder(process.env.ORBIT_WORKSPACE):null
const summary=({id,title,mode,state,folder,start,end,assignment,profiles})=>({id,title,mode,state,folder,start,end,assignment,profiles})
async function start(body,upload){
 if(active()||starting)throw Error('已有实际任务在运行，请先在任务历史中查看。')
 starting=true
 try{
   let save
   if(upload)({body,save}=await readSubmission(upload))
   if(!body || 'attachments' in body || 'inputs' in body)throw Error('请通过添加附件选择文件。')
   const chosen=body.folderId?folders.get(body.folderId):null
   if(body.folderId&&!chosen)throw Error('文件夹选择已过期，请重新选择。')
   const cwd=chosen||join(projects,'orbit-'+new Date().toISOString().slice(0,10)+'-'+randomUUID().slice(0,6))
   const t=makeTask(body,cwd)
   if(!access.checked||Date.now()-access.checked>300000)await detect()
   const requested=body.profiles??Team.fill(t,access.catalog)
   const need=Object.values(requested)
   if(need.some(x=>x?.provider==='codex')&&!access.codexAuth)throw Error('请登录 Codex 后重新检测。')
   if(t.mode==='auto'&&need.some(x=>x?.provider==='agy')&&!access.catalog.some(g=>g.provider==='agy'))throw Error(access.note)
   t.profiles=validateProfiles(requested,access.catalog,t.mode)
   if(!chosen)fs.mkdirSync(cwd,{mode:0o700})
   else if(fs.realpathSync(cwd)!==chosen)throw Error('该路径已经变化，请重新选择。')
   if(save){
     try{t.attachments=await save(cwd)}
     catch(e){if(!chosen)try{fs.rmdirSync(cwd)}catch{};throw e}
   }
   try{t.branch=(await exec('/usr/bin/git',['branch','--show-current'],{cwd,timeout:2000})).stdout.trim()}catch{}
   running=new Pipeline(t,bins,persist)
   tasks.set(t.id,t);persist(t);void running.advance()
   return t
 }finally{starting=false}
}

const files={'/':'text/html','/index.html':'text/html','/style.css':'text/css','/app.js':'text/javascript','/attachments.js':'text/javascript','/sky.js':'text/javascript','/icons.js':'text/javascript','/team.js':'text/javascript','/sample-catalog.js':'text/javascript','/selector.js':'text/javascript','/orbit.svg':'image/svg+xml'}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Referrer-Policy','no-referrer')
 const reply=(x,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x))}
 if(req.headers.host!==new URL(origin).host||(req.headers.origin&&req.headers.origin!==origin)||req.headers['sec-fetch-site']==='cross-site')return reply({error:'仅限本机同源访问。'},403)
 try{
   const path=new URL(req.url,origin).pathname
   if(req.method==='GET'){
     if(Object.hasOwn(files,path)){
       res.writeHead(200,{'Content-Type':files[path]+'; charset=utf-8'})
       return res.end(fs.readFileSync(join(base,path==='/'?'index.html':path)))
     }
     if(path==='/api/health')return reply({app:'Orbit',pid:process.pid})
     if(path==='/api/status')return reply({modelPicker:true,roleSwap:true,attachments:uploadLimits,starting,token,active:active(),...access,defaultFolder})
     if(path==='/api/tasks')return reply([...tasks.values()].map(summary))
     if(path.startsWith('/api/tasks/')){
       const id=path.slice(11),t=tasks.get(id)
       if(t)return reply({...t,metrics:active()===id?await running.metrics():undefined})
     }
   }else if(req.method==='POST'){
     if(req.headers['x-orbit']!==token||req.headers.origin!==origin)return reply({error:'页面连接已更新，请刷新。'},403)
     if(path==='/api/start' && req.headers['content-type']==='application/octet-stream')return reply(await start(null,req))
     if(req.headers['content-type']!=='application/json')return reply({error:'不支持的请求格式。'},415)
     let buf='';req.setEncoding('utf8')
     for await(const chunk of req){buf+=chunk;if(buf.length>50000)throw Error('请求内容过长。')}
     const body=JSON.parse(buf)
     if(path==='/api/detect')return reply(await detect())
     if(path==='/api/folder')return reply(await choose())
     if(path==='/api/start')return reply(await start(body))
     if(path==='/api/control'){
       if(active()!==body.id||!active())throw Error('此任务已结束。')
       running.action(body.action,body.payload)
       return reply(running.t)
     }
     if(path==='/api/reveal'){
       const t=tasks.get(body.id)
       if(!t||process.platform!=='darwin')throw Error('无法打开目录。')
       await exec('/usr/bin/open',[t.cwd]);return reply({ok:true})
     }
   }
   reply({error:'未找到对应内容。'},404)
 }catch(e){reply({error:explain(e.message)},400)}
})
function openApp(){if(process.argv.includes('--open'))exec('/usr/bin/open',[origin]).catch(()=>{})}
server.on('error',async e=>{
 if(e.code==='EADDRINUSE'){
   try{
     const health=await (await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1800)})).json()
     if(health.app==='Orbit'){openApp();console.log('Orbit 正在运行',origin);return}
   }catch{}
 }
 console.error('本机端口无法使用，可设置 ORBIT_PORT 指定其他端口。',e.message);process.exitCode=1
})
server.listen(port,'127.0.0.1',()=>{
 console.log('Orbit 三体协作台 · '+origin+'\n仅本机可访问。按 Control+C 关闭，运行中的子进程将终止。')
 openApp();void detect()
})
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{
 if(running?.proc&&!running.stopping)running.action('stop')
 server.close();server.closeAllConnections()
})

