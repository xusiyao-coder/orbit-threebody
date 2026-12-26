// Offline regression checks. No CLI or model requests are made here.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import Team from './team.js'
import {Pipeline,makeTask,mask,invocation,normalizeTask} from './pipeline.mjs'

const plan={summary:'检查交付',steps:[{title:'执行步骤',detail:'核验输出'}]}
const pass={verdict:'PASS',report:'已验证'}
const revise={verdict:'REVISE',report:'补充验证'}
const options={mode:'auto',planner:'Carbon',limit:1,prompt:'本地测试',executor:''}
function mock(answers,opts={}){
 const dir=mkdtempSync(join(tmpdir(),'orbit-unit-'))
 const t=makeTask({...options,...opts},dir)
 const pipe=new Pipeline(t,{},()=>{})
 pipe.execute=async s=>{
  const r=answers.shift()
  if(s.phase==='execute')writeFileSync(join(dir,'example.txt'),'ok')
  if(r instanceof Error)throw r
  return r
 }
 return pipe
}
const turn=()=>new Promise(resolve=>setImmediate(resolve))
test('plan, execute, review, repair, review again',async()=>{
 const p=mock([plan,'first',revise,'fixed',pass])
 await p.advance()
 assert.equal(p.t.state,'done')
 assert.equal(p.t.steps.length,5)
 assert.equal(p.t.round,1)
 assert.match(p.t.steps[3].detail,/补充验证/)
 assert.equal(p.t.files[0].path,'example.txt')
})
test('unresolved review never marks success',async()=>{
 const p=mock([plan,'first',revise],{limit:0})
 await p.advance()
 assert.equal(p.t.state,'review')
})
test('manual handoff keeps invalid input pending and runs only Codex',async()=>{
 const p=mock(['implement'],{mode:'manual'})
 await p.advance()
 assert.equal(p.t.state,'waiting')
 assert.throws(()=>p.action('handoff','bad json'))
 assert.equal(p.t.state,'waiting')
 p.action('handoff',JSON.stringify(plan));await turn()
 assert.equal(p.t.state,'waiting');assert.match(p.t.handoff,/implement/)
 p.action('handoff',JSON.stringify(pass))
 assert.equal(p.t.state,'done')
})
test('pausing stops the next step until resumed',async()=>{
 const p=mock([plan,'implementation',pass])
 const finished=p.advance();p.action('pause');await finished
 assert.equal(p.t.state,'paused');assert.equal(p.t.steps[1].status,'pending')
 p.action('resume');await turn();assert.equal(p.t.state,'done')
})
test('an aborted manual request cannot trigger execution',async()=>{
 const p=mock([],{mode:'manual'})
 await p.advance();p.action('stop')
 assert.equal(p.t.state,'stopped');assert.throws(()=>p.action('handoff',JSON.stringify(plan)))
})
test('fail closed on invalid plans, execution failures, and missing review',async()=>{
 for(const answers of [[{steps:[]}],[plan,Error('execution failed')],[plan,'ok',{}]]){
   const p=mock(answers);await p.advance()
   assert.equal(p.t.state,'failed')
 }
})
test('reject flags as model IDs and remove login links from messages',()=>{
 assert.throws(()=>mock([],{executor:'--example'}))
 assert.doesNotMatch(mask('https://accounts.google.com/test?hidden=1'),/hidden/)
})

const permutations=[]
for(const plan of Object.keys(Team.names)){
 for(const execute of Object.keys(Team.names)){
  if(plan===execute)continue
  const review=Object.keys(Team.names).find(r=>r!==plan&&r!==execute)
  permutations.push({plan,execute,review})
 }
}
test('reject duplicate roles and invalid model identifiers, normalize old tasks',()=>{
 for(const assignment of [null,{},['gemini','opus','codex'],{...Team.defaults,execute:'opus'},{...Team.defaults,plan:'bad'}]){
  assert.throws(()=>mock([],{assignment}))
 }
 const prior=normalizeTask({planner:'Neon',executor:'old-codex',steps:[{role:'opus'}]})
 assert.equal(prior.steps[0].phase,'review')
 assert.equal(prior.geminiVariant,'Neon')
 assert.equal(prior.codexModel,'old-codex')
 assert.deepEqual(prior.assignment,Team.defaults)
})
test('rotation and direct swaps only produce valid teams',()=>{
 let a=Team.defaults
 for(let i=0;i<3;i++)a=Team.rotate(a)
 assert.deepEqual(a,Team.defaults)
 assert.equal(permutations.length,6)
 for(const t of permutations){
   for(const p of Team.phases)for(const r of Object.keys(Team.names)){
     const changed=Team.swap(t,p,r)
     assert.equal(changed[p],r)
     assert.equal(changed[Team.job({assignment:t},r)],t[p])
   }
 }
})
for(const assignment of permutations){
 const path=Object.values(assignment).join(' → ')
 test('CLI permissions, structured responses and repair routing • '+path,async()=>{
   const p=mock([plan,'first',revise,'fixed',pass],{assignment,geminiVariant:'Neon',codexModel:'configured-model'})
   const fn=p.execute
   p.execute=async s=>{
     const {bin,args,model,write}=invocation(p.t,s,{codex:'codex',agy:'agy'})
     assert.equal(s.role,assignment[s.phase])
     assert.equal(write,s.phase==='execute')
     assert.equal(bin,s.role==='codex'?'codex':'agy')
     if(bin==='codex'){
       assert.equal(args[args.indexOf('--sandbox')+1],write?'workspace-write':'read-only')
       assert.equal(args[args.indexOf('-m')+1],'configured-model')
     }else{
       assert.equal(args[args.indexOf('--model')+1],s.role==='opus'?'claude-opus-5-5-high':'gemini-4-neon-high')
       assert.equal(args[args.indexOf('--mode')+1],write?'auto':'plan')
       assert.ok(args.includes('--sandbox'))
     }
     const pos=args.indexOf(bin==='agy'?'--json-schema':'--output-schema')
     if(write)assert.equal(pos,-1)
     else assert.ok(pos>=0&&args[pos+1].endsWith(s.phase+'.schema.json'))
     return fn(s)
   }
   await p.advance()
   assert.equal(p.t.state,'done')
   assert.deepEqual(p.t.steps.map(s=>s.role),[assignment.plan,assignment.execute,assignment.review,assignment.execute,assignment.review])
   assert.equal(p.t.files[0].role,assignment.execute)
   assert.match(p.t.logs.at(-1).msg,new RegExp(Team.names[assignment.review]))
 })
 test('manual Antigravity handoff • '+path,async()=>{
   const p=mock([],{assignment,mode:'manual'})
   const result={plan,execute:'写入成功',review:pass}
   p.execute=async s=>{
     assert.equal(s.role,'codex')
     return result[s.phase]
   }
   await p.advance()
   for(let i=0;i<2;i++){
     const s=p.t.steps.find(s=>s.status==='waiting')
     assert.ok(s)
     assert.notEqual(s.role,'codex')
     if(s.phase==='execute'){
       writeFileSync(join(p.t.cwd,'manual.txt'),'verified')
       p.action('handoff',result.execute)
     }else p.action('handoff',JSON.stringify(result[s.phase]))
     await turn()
   }
   assert.equal(p.t.state,'done')
   if(assignment.execute!=='codex')assert.equal(p.t.files[0].role,assignment.execute)
 })
}

import {agyModels,codexModels,validateProfiles} from './catalog.mjs'
import catalog from './sample-catalog.js'
const cli={agy:'bin/agy',codex:'bin/codex'}
const trio=profile=>Object.fromEntries(Object.values(Team.defaults).map(k=>[k,{...profile}]))
test('CLI model metadata preserves exact IDs, lists hidden models and supports built-in effort',()=>{
 const data=agyModels('Model\tName\nfamily-low\tFamily (Low)\nfamily-xhigh  Family (Extra High)\nfamily-low\tFamily (Low)\nauto\tOrchestrator\n')
 assert.equal(data.length,2)
 assert.deepEqual(data[0].tiers,[{id:'family-low',effort:'low'},{id:'family-xhigh',effort:'xhigh'}])
 assert.equal(data[1].tiers[0].effort,'')
 const models=codexModels([{model:'test-a',displayName:'Test A',supportedReasoningEfforts:[{reasoningEffort:'high'},{reasoningEffort:'low'}],serviceTiers:[{id:'priority',name:'Fast'}],hidden:true},{slug:'cache-b',supported_reasoning_levels:[{effort:'medium'}],additional_speed_tiers:['fast']}],{model:'test-a',model_reasoning_effort:'high',service_tier:'fast'})
 assert.equal(models[0].hidden,true)
 assert.deepEqual(Team.select(models[0]),{name:'Test A',provider:'codex',id:'test-a',effort:'high',speed:'priority'})
 assert.equal(Team.select(models[1],'medium','priority').speed,'priority')
})
test('all model, effort and speed choices reach the correct CLI for each phase',()=>{
 let combos=0,calls=0
 assert.equal(catalog.length,21)
 for(const group of catalog)for(const tier of group.tiers){
   combos++
   for(const speed of group.provider==='agy'?['']:['default',...group.speeds.map(x=>x.id)]){
     const chosen=Team.select(group,tier.effort,speed)
     const profiles=validateProfiles(trio(chosen),catalog,'auto')
     const t=makeTask({...options,profiles},process.cwd())
     assert.deepEqual(Team.fill(t,catalog),profiles)
     for(const step of t.steps){
       const {args,bin,code,write,model}=invocation(t,step,cli)
       const slot=t.assignment[step.phase]
       assert.equal(bin,cli[group.provider])
       assert.equal(write,step.phase==='execute')
       assert.equal(args[args.indexOf(code?'-m':'--model')+1],tier.id)
       assert.equal(model,Team.model(t,slot))
       if(code){
        assert.ok(args.includes('model_reasoning_effort='+JSON.stringify(tier.effort)))
        assert.ok(args.includes('service_tier='+JSON.stringify(speed)))
        assert.equal(args[args.indexOf('--sandbox')+1],write?'workspace-write':'read-only')
       }else{
        assert.equal(args[args.indexOf('--mode')+1],write?'auto':'plan')
        assert.ok(!args.includes('-c'))
       }
       calls++
     }
   }
 }
 assert.equal(combos,95)
 assert.equal(calls,510)
})
test('unknown providers, IDs, incompatible effort or speed fail before execution',()=>{
 const profiles=Team.fill({},catalog)
 const invalid=(slot,override)=>()=>validateProfiles({...profiles,[slot]:{...profiles[slot],...override}},catalog,'auto')
 for(const override of [{provider:'unknown'},{id:'--model'},{id:'missing'},{effort:'ultra'},{speed:'priority'}])
   assert.throws(invalid('gemini',override))
 assert.throws(invalid('codex',{speed:'other'}))
 assert.throws(invalid('codex',{effort:'turbo'}))
 assert.equal(validateProfiles({...profiles,codex:{...profiles.codex,name:'spoof'}},catalog,'auto').codex.name,profiles.codex.name)
})
test('duplicate models keep separate role tags, speed and effort through rotations and retries',async()=>{
 const g=catalog.find(g=>g.key==='codex:gpt-6.3-astra')
 const profiles={gemini:Team.select(g,'low','default'),codex:Team.select(g,'max','priority'),opus:Team.select(g,'persistent','default')}
 const assignment=Team.rotate(Team.defaults)
 const p=mock([plan,'draft',revise,'fixed',pass],{assignment,profiles,mode:'manual'})
 profiles.gemini.effort='high'
 await p.advance()
 assert.equal(p.t.state,'done')
 assert.equal(new Set(Object.keys(profiles).map(k=>Team.tag(p.t,k))).size,3)
 assert.deepEqual(p.t.steps.map(s=>Team.profile(p.t,s.role).effort),['persistent','low','max','low','max'])
})
test('manual mode follows provider in any slot and leaves automated phases to Codex',async()=>{
 const profiles=Team.fill({},catalog)
 const p=mock([plan,pass],{mode:'manual',profiles:{gemini:profiles.codex,codex:profiles.opus,opus:profiles.codex}})
 await p.advance()
 assert.equal(p.t.steps[1].status,'waiting')
 assert.equal(p.t.steps[1].role,'codex')
 p.action('handoff','手动完成')
 await turn()
 assert.equal(p.t.state,'done')
})
