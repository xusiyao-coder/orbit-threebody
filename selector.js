'use strict'
// Assignments move three colored slots. Profiles carry the exact provider,
// model ID, reasoning effort and speed of each slot, even with repeated models.
let draftTeam,draftProfiles
const catalog=()=>onServer?(status.catalog||[]):exampleCatalog
const draftConfig=()=>({assignment:Team.validate(draftTeam),profiles:structuredClone(draftProfiles)})
const providerName=p=>p==='codex'?'Codex':'Antigravity'
const countModels=p=>catalog().filter(g=>g.provider===p).length
function connectionInfo(){
 if(!status.connected)return '<div class="hint alert">当前为独立预览。双击「启动 Orbit.command」连接本机模型。</div>'
 const row=(name,ok,text)=>`<div class="row"><span>${name}</span><span style="color:${ok?'var(--mint)':'#ffc07e'}">${!status.checked?'同步中':esc(text)}</span></div>`
 return row('Antigravity CLI',countModels('agy'),countModels('agy')?'已同步 '+countModels('agy')+' 组模型':status.note)+
 row('Codex CLI',status.codexAuth&&countModels('codex'),(status.codexAuth?'已登录':'待登录')+' · '+countModels('codex')+' 个模型'+(status.cached?'（缓存）':''))
}
function teamEditor(config){
 draftTeam=Team.validate(Team.get(config))
 draftProfiles=Team.fill(config,catalog())
 return `<section class="roster" aria-label="角色与模型">
  <div class="rosterTop"><strong>角色与模型</strong>
   <button type="button" data-act="resetRoles" title="恢复默认模型、档位和分工">恢复初始分工</button>
   <button type="button" data-act="rotateRoles">${icon('swap')}一键轮换</button>
  </div>
  <div id="modelRows"></div>
  <div class="catalogBar"><span class="catalogNotes"><span id="catalogState"></span><span class="profileNote" id="profileNote" hidden></span></span>${onServer?'<button type="button" data-act="detect" title="重新检测连接和模型权限">'+icon('refresh')+'刷新模型</button>':''}</div>
  <div class="srOnly" id="teamAnnounce" aria-live="polite"></div>
 </section>`
}
const opt=(value,name,active,disabled=false)=>`<option value="${esc(value)}"${active?' selected':''}${disabled?' disabled':''}>${esc(name)}</option>`
function modelOptions(groups,group,x){
 const section=(label,list)=>list.length?`<optgroup label="${label}">${list.map(g=>opt(g.key,g.name,g===group)).join('')}</optgroup>`:''
 return (group?'':opt('',!status.checked&&onServer?'正在同步…':x.name+' · 未列出',true,true))+
   section('Antigravity',groups.filter(g=>g.provider==='agy'))+
   section('Codex',groups.filter(g=>g.provider==='codex'&&!g.hidden))+
   section('Codex · 默认隐藏',groups.filter(g=>g.provider==='codex'&&g.hidden))
}
function supported(g,x){
 return !!g&&g.tiers.some(t=>t.id===x.id&&t.effort===x.effort)&&(!x.speed||x.speed==='default'||g.speeds.some(s=>s.id===x.speed))
}
function renderModels(){
 const groups=catalog(),ctx={assignment:draftTeam,profiles:draftProfiles}
 const notices=new Set()
 $('modelRows').innerHTML=`<div class="routeHeader" aria-hidden="true"><span>角色</span><span>模型</span><span>推理档位</span><span>速度</span></div>`+
 Team.phases.map((p,i)=>{
   const slot=draftTeam[p],x=draftProfiles[slot],g=Team.match(groups,x),label=Team.labels[p]
   const next=Team.phases[i+1],swap='交换'+label+'与'+Team.labels[next]
   const {brand}=Team.identity(ctx,slot)
   if(g?.hidden)notices.add('已选 Codex 默认隐藏的模型，使用权限以实际调用为准。')
   if(x.speed==='priority')notices.add('Fast 会消耗更多额度。')
   const select=(field,name,items,disabled=false)=>`<select data-phase="${p}" data-field="${field}" aria-label="${label+name}" title="${esc(Team.model(ctx,slot))}"${disabled?' disabled':''}>${items}</select>`
   const tiers=g?.tiers||[{effort:x.effort}]
   const efforts=(!tiers.some(t=>t.effort===x.effort)?opt('','请重选',true,true):'')+tiers.map(t=>opt(t.effort,Team.effortName(t.effort),x.effort===t.effort)).join('')
   const speeds=x.provider==='codex'?opt('default','标准',!x.speed||x.speed==='default')+(g?.speeds||[]).filter(s=>s.id!=='default').map(s=>opt(s.id,s.name,x.speed===s.id)).join(''):opt('','—',true)
   const missing=groups.length&&!supported(g,x)
   return `<div class="routeRow ${slot}${missing?' missing':''}">
    <div class="routeJob"><strong>${icon(brand)}${label}</strong><small>${providerName(x.provider)}</small></div>
    ${select('model','模型',modelOptions(groups,g,x),!groups.length)}
    ${select('effort','档位',efforts,!g||tiers.length===1&&tiers[0].effort===x.effort)}
    ${select('speed','速度',speeds,!g?.speeds.length)}
    ${next?`<button type="button" class="swapBtn" data-swap="${p}-${next}" title="${swap}" aria-label="${swap}">${icon('swap')}</button>`:''}
   </div>`
 }).join('')
 const total=groups.reduce((n,g)=>n+g.tiers.length,0)
 $('catalogState').textContent=onServer&&!status.checked?'正在同步本机模型…':(onServer?'':'演示目录 · ')+'Antigravity '+countModels('agy')+'  ·  Codex '+countModels('codex')+'  ·  共 '+total+' 种组合'+(status.cached?'（含缓存）':'')
 $('profileNote').hidden=!notices.size
 $('profileNote').textContent=[...notices].join(' ')
 const summary=Team.phases.map(p=>Team.labels[p]+'由 '+Team.model(ctx,draftTeam[p])+' 负责').join('，')
 $('teamAnnounce').textContent=summary
 if($('modeHint'))modeUpdate(document.querySelector('[data-mode].on').dataset.mode)
}
function bindTeamEditor(){
 $('modelRows').onchange=e=>{
   const {phase,field}=e.target.dataset
   if(!field)return
   const slot=draftTeam[phase],x=draftProfiles[slot],value=e.target.value
   const g=field==='model'?catalog().find(g=>g.key===value):Team.match(catalog(),x)
   if(!g)return
   draftProfiles[slot]=field==='model'?Team.select(g):Team.select(g,field==='effort'?value:x.effort,field==='speed'?value:x.speed)
   if($('formError'))$('formError').hidden=true
   renderModels()
   document.querySelector(`[data-phase="${phase}"][data-field="${field}"]`)?.focus({preventScroll:true})
 }
 renderModels()
}
function refreshCatalog(){
 if($('checks'))$('checks').innerHTML=connectionInfo()
 if(!$('modelRows'))return
 draftProfiles=Team.fill({profiles:draftProfiles},catalog())
 renderModels()
}
function updateTeam(next){
 const old=draftTeam
 draftTeam=Team.validate(next)
 const swap=document.activeElement?.dataset.swap
 renderModels()
 if(swap)document.querySelector(`[data-swap="${swap}"]`)?.focus({preventScroll:true})
 if(!matchMedia('(prefers-reduced-motion:reduce)').matches)
  all('.routeJob').forEach((node,i)=>{
   const p=Team.phases[i]
   if(old[p]!==draftTeam[p])node.animate([{opacity:.25,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:200})
  })
}
function roleDialog(){
 dialog('互换角色',`<p class="help">每个角色都能选两边的模型。点击相邻角色间的箭头，模型、档位和速度会一起交换。</p>
  ${teamEditor(task)}
  <div class="hint">新分工从下一项任务开始生效，当前任务和历史记录保持原样。</div>`,
  btn('teamDemo','play','预览演示')+btn('saveRoles','','设为默认')+btn('teamNew','plus','新建任务','primary'))
 bindTeamEditor()
}
function showSettings(){
 dialog('模型与连接',`<div id="checks" class="detail">${connectionInfo()}</div>
  ${teamEditor(settings)}
  <label>自动修订上限<select id="limit">${[0,1,2].map(n=>opt(n,n?n+' 轮':'仅审查，不修订',n===+settings.limit)).join('')}</select></label>
  <p class="help">保存后，新任务会沿用这套模型和档位。</p>`,btn('saveSettings','','保存设置','primary'))
 bindTeamEditor()
}
function modeUpdate(m){
 const launch=$('launch')
 if(!launch||launch.dataset.busy)return
 all('[data-mode]').forEach(b=>b.classList.toggle('on',b.dataset.mode===m))
 $('workspacePick').hidden=m==='demo'
 $('attachments').hidden=m==='demo'
 const hint=$('modeHint'),group=p=>draftProfiles[draftTeam[p]]
 const missing=Team.phases.filter(p=>{
  const x=group(p)
  return !(m==='manual'&&x.provider==='agy')&&!supported(Team.match(catalog(),x),x)
 })
 const manual=Team.phases.filter(p=>group(p).provider==='agy').map(p=>Team.labels[p]).join('、')
 let error=''
 if(m!=='demo'){
   if(!status.connected)error='独立预览仅支持演示，请双击启动脚本后再运行真实任务。'
   else if(!status.modelPicker)error='请重新启动 Orbit 本机服务，加载模型目录。'
   else if(activeId)error='已有实际任务在进行，请先打开任务历史查看。'
   else if(!status.checked)error='正在同步本机模型和档位，请稍候。'
   else if(missing.length)error=missing.map(p=>Team.labels[p]).join('、')+'的模型或档位未列出，请重新选择或刷新模型。'
   else if(!status.codexAuth&&Team.phases.some(p=>group(p).provider==='codex'))error='请先登录 Codex，再点「刷新模型」。'
 }
 hint.className='hint'+(error?' alert':'')
 hint.textContent=error||(m==='demo'?'仅模拟协作流程，不调用模型或修改项目。':
  (m==='manual'&&manual?manual+'需在 Antigravity 中手动完成并交回结果。':'将使用本机模型额度。')+
  group('execute').name+' 负责修改项目，'+(settings.limit?'最多自动修订 '+settings.limit+' 轮。':'仅审查，不自动修订。'))
 launch.disabled=!!error
 launch.innerHTML=icon('play')+(m==='demo'?'开始演示':m==='manual'&&group('plan').provider==='agy'?'准备交接':'开始协作')
}
