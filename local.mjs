import {execFileSync} from 'node:child_process'
import {readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'

// Reuse a loopback HTTP proxy only when it is already active in macOS.
// All environment changes are limited to this CLI invocation.
export function cliEnv(){
 const env={...process.env,NO_COLOR:'1'}
 if(process.platform==='darwin'&&!env.https_proxy&&!env.HTTPS_PROXY&&!env.ALL_PROXY&&!env.all_proxy){
  try{
   const settings=execFileSync('/usr/sbin/scutil',['--proxy'],{encoding:'utf8',timeout:2000})
   const port=settings.match(/\bHTTPSPort : (\d+)/)?.[1]
   if(port&&Number(port)<=65535&&/\bHTTPSEnable : 1\b/.test(settings)&&/\bHTTPSProxy : (127\.0\.0\.1|localhost)\s/.test(settings)){
     env.HTTPS_PROXY='http://127.0.0.1:'+port
     env.NO_PROXY=[env.NO_PROXY||env.no_proxy,'localhost','127.0.0.1','::1'].filter(Boolean).join(',')
   }
  }catch{}
 }
 return env
}
// Metadata fills in edits performed by shell commands without a file_change event.
// Never traverse symlinks or expose file contents to the web client.
const ignores=new Set(['.git','.orbit','node_modules','.venv','.cache','.next','vendor','target','__pycache__','.DS_Store'])
export function snapshot(cwd){
 const dates=new Map(),queue=['']
 let partial=false
 const started=Date.now()
 while(queue.length){
   const dir=queue.pop()
   let entries
   try{entries=readdirSync(join(cwd,dir),{withFileTypes:true})}catch{partial=true;continue}
   for(const e of entries){
     if(ignores.has(e.name)||e.isSymbolicLink())continue
     if(dates.size>=18000||Date.now()-started>1000)return {dates,partial:true}
     const rel=join(dir,e.name)
     if(e.isDirectory())queue.push(rel)
     else if(e.isFile())try{
       const s=lstatSync(join(cwd,rel))
       dates.set(rel,s.mtimeMs+'-'+s.size)
     }catch{partial=true}
   }
 }
 return {dates,partial}
}
export function changes(t,before,s){
 const after=snapshot(t.cwd)
 const record=(path,kind)=>{
   const i=t.files.findIndex(f=>f.path===path)
   if(i>=0&&t.files[i].at>=s.start)return
   if(i>=0)t.files.splice(i,1)
   if(t.files.length>=1000)return
   t.files.push({path,kind,at:Date.now(),role:s.role,source:'disk'})
 }
 for(const [path,mtime] of after.dates){
   if(before.dates.has(path)){if(before.dates.get(path)!==mtime)record(path,'update')}
   else if(!before.partial)record(path,'add')
 }
 if(!after.partial)for(const path of before.dates.keys())if(!after.dates.has(path))record(path,'delete')
 return before.partial||after.partial||t.files.length>=1000
}
