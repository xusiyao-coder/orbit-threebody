import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'

const effortOrder=['none','minimal','low','medium','high','xhigh','max','ultra','persistent']
const valid=s=>typeof s==='string'&&s.length<220&&/^[\w][\w./:@+-]*$/.test(s)
function levels(options){
 const seen=new Set()
 return options.filter(o=>{
  const k=o.id+'\n'+o.effort
  if(seen.has(k)||!valid(o.id)||o.effort&&!valid(o.effort))return false
  seen.add(k);return true
 }).sort((a,b)=>effortOrder.indexOf(a.effort)-effortOrder.indexOf(b.effort))
}
// Keep exact IDs, including models with their own built-in policy, such as Orchestrator.
export function agyModels(text){
 const groups=new Map()
 for(const line of text.replace(/\x1b\[[0-9;]*m/g,'').split(/\r?\n/)){
  const match=line.trim().match(/^(\S+)(?:\t+| {2,})(.+)$/)
  if(!match||!valid(match[1])||/^(?:model|id|slug|name|fetching)$/i.test(match[1]))continue
  const [,id,title]=match
  const effort=id.match(/-(none|minimal|low|medium|high|xhigh|max|ultra|persistent)$/i)?.[1]?.toLowerCase()||''
  const base=effort?id.slice(0,-effort.length-1):id,key='agy:'+base
  const name=title.trim().replace(/\s*\((?:none|minimal|low|medium|high|xhigh|extra high|max|ultra|persistent)\)$/i,'')
  const group=groups.get(key)||{key,provider:'agy',name,tiers:[],speeds:[]}
  group.tiers.push({id,effort})
  groups.set(key,group)
 }
 return [...groups.values()].map(g=>({...g,tiers:levels(g.tiers),preferred:g.tiers.find(t=>t.effort==='high')?.effort??g.tiers[0].effort}))
}
export function codexModels(rows,config={}){
 const groups=new Map()
 for(const row of rows){
   const id=row.model||row.slug||row.id
   if(!valid(id))continue
   const key='codex:'+id,name=row.displayName||row.display_name||id
   const options=row.supportedReasoningEfforts||row.supported_reasoning_levels||[]
   const tiers=levels(options.length?options.map(v=>({id,effort:v.reasoningEffort||v.effort||v})): [{id,effort:row.defaultReasoningEffort||row.default_reasoning_level||''}])
   if(!tiers.length)continue
   const services=row.serviceTiers||row.service_tiers||[]
   const speeds=services.filter(t=>valid(t.id)).map(t=>({id:t.id,name:t.name||t.id}))
   if(!speeds.length)for(const s of row.additionalSpeedTiers||row.additional_speed_tiers||[])if(valid(s))speeds.push({id:s==='fast'?'priority':s,name:s==='fast'?'Fast':s})
   const def=id===config.model,effort=def&&config.model_reasoning_effort||row.defaultReasoningEffort||row.default_reasoning_level
   const speed=config.service_tier==='fast'?'priority':config.service_tier
   const preferred=tiers.find(x=>x.effort===effort)?.effort??tiers[0].effort
   groups.set(key,{key,provider:'codex',name,hidden:!!row.hidden||row.visibility==='hide',isDefault:config.model?def:!!row.isDefault,
     tiers,speeds,preferred,preferredSpeed:speeds.find(x=>x.id===speed)?.id||''})
 }
 return [...groups.values()]
}
// Only model metadata leaves this short-lived stdio client. No threads are started.
export function queryCodex(bin,{env,cwd},overrides=[]){
 return new Promise((resolve,reject)=>{
   const proc=spawn(bin,['app-server','--stdio',...overrides],{cwd,env,stdio:['pipe','pipe','ignore']})
   const rows=[],seen=new Set()
   let closed=false,config={},id=2
   const timeout=setTimeout(()=>finish(Error('Codex 模型查询超时。')),15000)
   function finish(err){
     if(closed)return
     closed=true;clearTimeout(timeout);proc.stdin.end()
     if(proc.exitCode===null){const cleanup=setTimeout(()=>{if(proc.exitCode===null)proc.kill('SIGTERM')},900);cleanup.unref()}
     if(err)return reject(err)
     const models=codexModels(rows,config)
     return models.length?resolve(models):reject(Error('Codex 未列出模型。'))
   }
   function send(method,params,num){
     proc.stdin.write(JSON.stringify({id:num,method,params})+'\n')
   }
   proc.once('error',()=>finish(Error('无法启动 Codex 模型查询。')))
   proc.once('close',()=>finish(Error('Codex 模型服务提前退出。')))
   proc.stdin.on('error',()=>finish(Error('Codex 查询连接中断。')))
   createInterface({input:proc.stdout}).on('line',line=>{
     if(closed)return
     let msg;try{msg=JSON.parse(line)}catch{return}
     if(msg.method||msg.id==null)return
     if(msg.error&&msg.id!==1)return finish(Error('Codex 模型查询失败。'))
     if(msg.id===0){
       send('initialized',{})
       send('config/read',{includeLayers:false},1)
     }else if(msg.id===1){
       const c=msg.result?.config||{}
       config={model:c.model,model_reasoning_effort:c.model_reasoning_effort,service_tier:c.service_tier}
       send('model/list',{includeHidden:true,limit:100},id)
     }else if(msg.id===id){
       rows.push(...(msg.result?.data||[]))
       const cursor=msg.result?.nextCursor
       if(cursor&&!seen.has(cursor)){seen.add(cursor);send('model/list',{includeHidden:true,cursor,limit:100},++id)}
       else finish()
     }
   })
   send('initialize',{clientInfo:{name:'orbit_local',title:'Orbit',version:'1.0.0'}},0)
 })
}
export function cachedCodex(){
 try{
   const p=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'models_cache.json')
   return codexModels(JSON.parse(readFileSync(p,'utf8')).models)
 }catch{return []}
}
export function validateProfiles(profiles,catalog,mode){
 const slots=['gemini','codex','opus']
 if(!profiles||Object.keys(profiles).length!==3)throw Error('请选择三个角色各自的模型。')
 return Object.fromEntries(slots.map(slot=>{
  const x=profiles[slot]
  if(!x||!['agy','codex'].includes(x.provider))throw Error('请选择有效的模型来源。')
  const group=catalog.find(g=>g.provider===x.provider&&g.tiers.some(v=>v.id===x.id&&v.effort===x.effort))
  if(!group){
   if(mode==='manual'&&x.provider==='agy'&&valid(x.id)&&(!x.effort||valid(x.effort)))
    return [slot,{provider:'agy',id:x.id,name:x.id,effort:x.effort||'',speed:''}]
   throw Error('当前账号没有列出该模型或档位，请刷新模型列表后重新选择。')
  }
  const speed=x.speed||''
  if(speed&&!(speed==='default'&&x.provider==='codex')&&!group.speeds.some(s=>s.id===speed))throw Error('该模型未提供所选速度档位。')
  return [slot,{provider:x.provider,id:x.id,name:group.name,effort:x.effort,speed}]
 }))
}
