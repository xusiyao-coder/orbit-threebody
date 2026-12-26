'use strict'
// Slot keys (gemini/codex/opus) keep legacy colors and history stable.
// The profile selects the provider. Only the phase determines permissions.
const OrbitTeam=(()=>{
 const defaults=Object.freeze({plan:'gemini',execute:'codex',review:'opus'})
 const names=Object.freeze({gemini:'Gemini',codex:'Codex',opus:'Opus'})
 const phases=Object.freeze(Object.keys(defaults))
 const labels=Object.freeze({plan:'规划',execute:'执行',review:'监督'})
 function validate(value=defaults){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||
     phases.some(p=>!Object.hasOwn(value,p)||!Object.values(defaults).includes(value[p]))||
     new Set(Object.values(value)).size!==3)throw Error('每个角色都需要独立的配置。')
  return Object.fromEntries(phases.map(p=>[p,value[p]]))
 }
 const get=t=>t.assignment??defaults
 const job=(t,agent)=>phases.find(p=>get(t)[p]===agent)
 const variant=t=>t.geminiVariant??t.planner??'Carbon'
 const codex=t=>t.codexModel??t.executor??''
 const profile=(t,slot)=>{
   if(t.profiles?.[slot])return t.profiles[slot]
   if(slot==='codex')return {provider:'codex',id:codex(t),name:codex(t)||'Codex',effort:'',speed:''}
   if(slot==='opus')return {provider:'agy',id:'claude-opus-5-5-high',name:'Claude Opus 5.5',effort:'high',speed:''}
   return {provider:'agy',id:'gemini-4-'+variant(t).toLowerCase()+'-high',name:'Gemini 4 '+variant(t),effort:'high',speed:''}
 }
 const effortName=x=>({xhigh:'XHigh',xlow:'XLow',priority:'Fast',default:'标准',none:'None'})[x]||(!x?'内置档位':x[0].toUpperCase()+x.slice(1))
 const model=(t,slot)=>{
   const x=profile(t,slot)
   return [x.name,x.effort&&effortName(x.effort),x.speed&&effortName(x.speed)].filter(Boolean).join(' · ')
 }
 function identity(t,slot){
   const x=profile(t,slot)
   const brand=x.provider==='codex'?'codex':/claude|sonnet|opus/i.test(x.name)?'opus':'gemini'
   const short=x.provider==='codex'?'Codex':/^(?:Claude )?Opus/i.test(x.name)?'Opus':/Sonnet/i.test(x.name)?'Sonnet':/Gemini/i.test(x.name)?'Gemini':/Orchestrator/i.test(x.name)?'Orchestrator':x.name.slice(0,12)
   return {brand,short}
 }
 function tag(t,slot){
   if(slot==='system')return '系统'
   const {short}=identity(t,slot)
   return Object.values(defaults).filter(k=>identity(t,k).short===short).length>1?short+' · '+labels[job(t,slot)]:short
 }
 function match(groups,x){
   return groups.find(g=>g.provider===x.provider&&g.tiers.some(l=>l.id===x.id))
 }
 function select(group,effort,speed){
   const tier=group.tiers.find(l=>l.effort===effort)||group.tiers.find(l=>l.effort===group.preferred)||group.tiers[0]
   const chosen=group.provider==='codex'?(speed==='default'||group.speeds.some(v=>v.id===speed)?speed:(group.preferredSpeed||'default')):''
   return {provider:group.provider,id:tier.id,name:group.name,effort:tier.effort,speed:chosen}
 }
 function fill(t,groups){
   return Object.fromEntries(Object.values(defaults).map(k=>{
     const x=profile(t,k)
     const group=match(groups,x)||(!x.id&&x.provider==='codex'&&(groups.find(g=>g.provider==='codex'&&g.isDefault)||groups.find(g=>g.provider==='codex'&&!g.hidden)))
     return [k,group&&(!x.effort||group.tiers.some(v=>v.effort===x.effort))?select(group,x.effort,x.speed):{...x}]
   }))
 }
 function swap(a,phase,agent){
  const other=job({assignment:a},agent)
  return validate({...a,[other]:a[phase],[phase]:agent})
 }
 function rotate({plan,execute,review}){
  return validate({plan:review,execute:plan,review:execute})
 }
 return Object.freeze({defaults,names,phases,labels,validate,get,job,variant,codex,model,profile,tag,identity,select,fill,match,effortName,swap,rotate})
})()
if(typeof module!=='undefined')module.exports=OrbitTeam
