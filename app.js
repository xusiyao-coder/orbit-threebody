'use strict'
const $=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll(s))
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const pretty=s=>esc(s).replace(/\x60([^\n\x60]+)\x60/g,'<code>$1</code>')
const pad=n=>String(n).padStart(2,'0')
function duration(ms,long=false){
 const n=Math.max(0,Math.floor(ms/1000)),hr=Math.floor(n/3600)
 return (long||hr?pad(hr)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60)
}
const time=ms=>new Date(ms).toTimeString().slice(0,8)
const Team=OrbitTeam
const descriptions={plan:'需求规划',execute:'代码执行',review:'监督审查'}
const nameOfJob=(r,t=task)=>descriptions[Team.job(t,r)]
const teamOrder=t=>Team.phases.map(p=>Team.get(t)[p])
const teamText=t=>teamOrder(t).map(r=>Team.tag(t,r)).join(' → ')
const stateNames={running:'执行中',pending:'等待中',waiting:'待交接',paused:'已暂停',pausing:'暂停中',done:'已完成',stopped:'已终止',failed:'失败',review:'待处理',interrupted:'已中断'}
const modes={auto:'自动协作',manual:'手动交接',demo:'演示模式'}
const agent=(r,t=task)=>`<span class="agent ${r}" title="${r==='system'?'系统':esc(Team.model(t,r))}">${icon(r==='system'?'system':Team.identity(t,r).brand)}<span>${esc(Team.tag(t,r))}</span></span>`
const badge=s=>`<span class="badge ${s}"><i class="dot"></i>${stateNames[s]}</span>`
const model=(r,t=task)=>Team.model(t,r)
const btn=(a,i,title,cl='')=>`<button class="btn ${cl}" data-act="${a}" aria-label="${title}" title="${title}">${i?icon(i):''}${title}</button>`
const live=t=>['running','paused','waiting','pausing'].includes(t?.state)
const onServer=location.protocol.startsWith('http')
const saved=read('orbit.config',{})
let savedTeam
try{savedTeam=Team.validate(saved.assignment)}catch{savedTeam=Team.defaults}
const settings={geminiVariant:Team.variant(saved),codexModel:Team.codex(saved),limit:saved.limit??1,assignment:savedTeam,profiles:saved.profiles}
let status={connected:false},activeId=null,token='',noticeTimer,tab='log',filter='',follow=true,task,historyList=[],demoList=read('orbit.demo',[]),logKey='',struct='',picker=null
function read(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
function tell(s){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,3400)}
async function api(path,data){
 if(!onServer)throw Error('请双击启动脚本，连接本机服务。')
 const res=await fetch('/api/'+path,data===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json','X-Orbit':token},body:JSON.stringify(data)})
 const x=await res.json();if(!res.ok)throw Error(x.error||'请求失败')
 return x
}
function sample(title='',config=settings){
 const assignment=Team.validate(config.assignment),geminiVariant=Team.variant(config),codexModel=Team.codex(config)
 const initial=!title,now=Date.now(),start=now-(initial?218000:0)
 const list=initial?['分析需求与制定方案','搭建认证服务与数据模型','实现登录接口与会话管理','编写并运行集成测试','代码审查与验收']:['分析需求与制定方案','搭建基础结构','实现核心功能','运行测试与检查','代码审查与验收']
 return {id:initial?'sample':'demo-'+now,initial,title:title||'构建用户认证模块',mode:'demo',assignment,profiles:Team.fill(config,catalog().length?catalog():exampleCatalog),geminiVariant,codexModel,folder:'orbit-web',branch:initial?'feat/auth':'demo/task',state:'running',start,steps:list.map((title,i)=>{const phase=i===0?'plan':i===4?'review':'execute';return {role:assignment[phase],phase,title,status:'pending'}}),logs:[],files:[]}
}
function simulate(t){
 if(t.state!=='running')return
 const start=t.start,a=t.initial?[0,42,155,285,343,381]:[0,7,16,28,38,46],elapsed=(Date.now()-start)/1000
 const agents=teamOrder(t)
 const msgs=t.initial?[
 [0,0,'接收任务，分析登录、注册与会话续期需求。'],[9,0,'检查项目结构和现有 API 约定。'],[34,0,'将任务分为数据模型、会话接口、集成测试三步。'],
 [42,0,'方案已生成，交给 '+Team.tag(t,agents[1])+' 执行。'],[46,1,'创建用户数据模型  `src/models/user.ts`','src/models/user.ts'],[102,1,'新增认证服务  `src/services/auth.ts`','src/services/auth.ts'],
 [151,1,'完成用户模型与密码校验，基础测试通过。'],[155,1,'开始实现登录接口与会话管理。'],[167,1,'创建路由文件  `src/routes/auth.ts`','src/routes/auth.ts'],[184,1,'已接入 POST /api/login，添加请求参数校验。'],[204,1,'正在实现 JWT 签发与刷新逻辑…'],
 [230,1,'新增会话工具  `src/lib/session.ts`','src/lib/session.ts'],[246,1,'为受保护的路由接入鉴权中间件。'],[269,1,'已覆盖令牌过期与退出登录场景。'],
 [285,1,'编写集成测试  `tests/auth.test.ts`','tests/auth.test.ts'],[308,1,'运行  `npm test -- auth`'],[332,1,'12 个测试全部通过，准备提交审查。'],
 [343,2,'收到执行结果，开始独立审查实现与测试。'],[355,2,'检查令牌过期、会话撤销与错误处理。'],[381,2,'审查通过。已验证登录、续期和退出流程。']
 ]:[[0,0,'已接收演示任务，正在规划步骤。'],[6,0,'模拟方案已就绪，分三步交给 '+Team.tag(t,agents[1])+'。'],[7,1,'检查示例目录结构。'],[13,1,'准备示例入口文件。','src/main.ts'],[16,1,'模拟实现核心功能。'],[24,1,'生成示例模块。','src/app.ts'],[28,1,'模拟运行测试。','tests/app.test.ts'],[37,1,'示例测试通过。'],[38,2,'根据模拟方案审查执行结果。'],[46,2,'演示结束。没有调用模型或写入项目。']]
 t.logs=msgs.filter(m=>m[0]<=elapsed).map(([sec,i,msg])=>({at:start+sec*1000,role:agents[i],msg}))
 t.files=msgs.filter(m=>m[0]<=elapsed&&m[3]).map(([sec,i,,path])=>({path,at:start+sec*1000,kind:'add',role:agents[i]}))
 t.steps.forEach((s,i)=>{
   s.status=elapsed>=a[i+1]?'done':elapsed>=a[i]?'running':'pending'
   if(s.status!=='pending'){
    s.start=start+a[i]*1000;s.pid=[4178,4261,4264,4301,4322][i]
    if(s.status==='done'){
      s.end=start+a[i+1]*1000
      s.result=t.logs.filter(l=>l.role===s.role&&l.at>=s.start&&(l.at<s.end||i===4)).map(l=>l.msg).join('\n')
    }
   }
 })
 if(elapsed>=a[5]){t.state='done';t.end=start+a[5]*1000}
}
function storeDemo(t){
 if(t.mode!=='demo'||t.initial)return
 demoList=[t,...demoList.filter(d=>d.id!==t.id)].slice(0,20);save('orbit.demo',demoList)
}
task=sample();simulate(task)
const sky=orbitalView(showAgent)
const headTime=s=>s.start?duration((s.end||task.pauseAt||task.end||Date.now())-s.start):'—'
function roleStep(r){
 const arr=task.steps.filter(s=>s.role===r)
 return arr.find(s=>!['pending','done'].includes(s.status))||arr.findLast(s=>s.status==='done')||arr.at(0)||{role:r,status:'pending',title:nameOfJob(r)}
}
function render(force=false){
 const t=task,run=t.steps.find(s=>!['done','pending'].includes(s.status)),states={}
 for(const r of teamOrder(task)){
   const s=roleStep(r);states[r]=s.status==='pending'?'待命':s.status==='running'?({plan:'规划中',execute:'执行中',review:'审查中'})[Team.job(t,r)]:stateNames[s.status]
 }
 const sig=[t.id,t.state,t.error,teamText(t),t.steps.map(s=>s.status+'-'+s.title).join(','),run?.pid].join('|')
 if(force||struct!==sig){
   struct=sig
   $('taskName').textContent=t.title;$('taskName').title=t.prompt||t.title
   $('taskState').className='badge '+t.state;$('taskState').innerHTML=`<i class="dot"></i>${stateNames[t.state]}`
   $('taskMeta').innerHTML=`<span title="${esc(t.cwd||t.folder)}">${icon('folder')}<em>${esc(t.folder)}</em></span>${t.branch?`<span class="branch">${icon('branch')}<em>${esc(t.branch)}</em></span>`:''}<span>${icon('clock')}<span id="timer"></span></span><button data-act="meta">${icon(t.mode==='demo'?'demo':'info')}<span class="mode">${modes[t.mode]}</span></button>${t.attachments?.length?`<button data-act="meta" class="fileCounter">${icon('clip')}${t.attachments.length} 个附件</button>`: ''}`
   let action=t.state==='running'?btn('pause','pause',t.mode==='demo'?'暂停':'本步后暂停'):t.state==='pausing'?btn('resume','play','取消暂停'):t.state==='paused'?btn('resume','play','继续','primary'):t.state==='waiting'?btn('handoff','copy','交接','primary'):''
   $('taskActions').innerHTML=live(t)?action+btn('stop','stop','终止','danger'):t.mode==='demo'?btn('restart','refresh','重新演示'):btn('reveal','folder','打开目录')+btn('duplicate','copy','复用任务')
   $('taskActions').insertAdjacentHTML('afterbegin',btn('roles','swap','互换角色'))
   $('issue').hidden=!t.error&&t.state!=='waiting'
   $('issue').innerHTML=icon('info')+`<span>${esc(t.error||'等待手动交接 · 请将提示词发给 Antigravity 中的 '+model(run?.role)+'，再填入回复。')}</span>`+(t.state==='waiting'?btn('handoff','','查看提示词'):btn('settings','','检查连接'))
   if(t.state==='review'){
     $('issue').hidden=false
     $('issue').innerHTML=icon('info')+'<span>'+esc(Team.tag(t,Team.get(t).review))+' 仍有修改意见，已达到自动修订上限。</span>'+btn('lastReview','','查看意见')
   }
   sky.set(run?.status==='running'?run.role:'',states,t)
   const num=t.steps.filter(s=>s.status==='done').length
   $('progressText').innerHTML=`<strong>${num}</strong> / ${t.steps.length}<b>${Math.floor(num/t.steps.length*100)}%</b>`
   $('progress').innerHTML=t.steps.map(s=>`<span class="${s.status}"></span>`).join('')
   $('timeline').innerHTML=t.steps.map((s,i)=>`<button class="step ${s.status} ${s.role}" data-step="${i}" title="${esc(s.title)} · ${stateNames[s.status]}">
     <span class="marker">${s.status==='done'?icon('check'):['stopped','failed','interrupted'].includes(s.status)?icon('close'):s.status==='paused'?icon('pauseFill'):s.status==='waiting'?icon('copy'):''}</span>
     <span class="stepBody"><span class="stepTitle">${esc(s.title)}</span><span class="model">${icon(Team.identity(t,s.role).brand)}${esc(model(s.role))}</span></span>
     <time></time></button>`).join('')
   const cur=$('timeline').querySelector('.running,.waiting,.failed')
   if(cur&&cur.offsetTop+cur.offsetHeight>$('timeline').scrollTop+$('timeline').clientHeight)$('timeline').scrollTop=cur.offsetTop-90
 }
 $('timer').textContent=duration((t.end||t.pauseAt||Date.now())-t.start,true)
 all('.step time').forEach((el,i)=>{el.textContent=headTime(t.steps[i])})
 if(!$('table').hidden)renderTable()
 renderContent(force)
 if($('dialog').open&&$('dialog').dataset.agent)agentContent($('dialog').dataset.agent)
}
function renderTable(){
 const demo=task.mode==='demo'
 $('table').innerHTML=`<div class="process head"><span>智能体</span><span>状态</span><span>PID</span><span>耗时</span><span>CPU</span><span>内存</span></div>`+
 teamOrder(task).map(r=>{
   const s=roleStep(r),metrics=task.metrics?.pid===s.pid?task.metrics:null
   return `<button class="process" data-agent="${r}"><span>${agent(r)}<small>${nameOfJob(r)}</small></span><span>${stateNames[s.status]}</span><span>${s.pid||'—'}</span><span>${headTime(s)}</span><span>${metrics?metrics.cpu+'%':'—'}</span><span>${metrics?metrics.mb+' M':'—'}</span>${icon('right')}</button>`
 }).join('')+`<p class="procHint">${demo?'演示进程 · PID 为示例数据，未调用本机模型。':'显示各模型当前或最近一次进程。CPU 和内存仅统计正在运行的主进程。'}</p>`
}

function renderContent(force=false){
 const t=task,c=$('content'),id=[t.id,t.state,tab,filter,t.logs.at(-1)?.at,t.logs.length,t.files.length,t.steps.map(s=>s.status)].join('|')
 if(!force&&id===logKey)return
 logKey=id
 $('fileCount').textContent=t.files.length
 all('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab))
 for(const el of [$('filter'),$('follow'),$('download'),document.querySelector('.logActions .separator')])el.hidden=tab!=='log'
 $('filter').innerHTML=(filter?esc(Team.tag(task,filter)):'全部智能体')+icon('down')
 $('follow').classList.toggle('on',follow)
 $('follow').title=follow?'关闭自动跟随':'滚动到最新日志'
 const old=c.scrollTop
 let body=''
 if(tab==='log'){
   const logs=t.logs.filter(l=>!filter||l.role===filter)
   body=logs.map((l,i)=>{
     const raw=l.msg.trim(),one=raw.replace(/\n+/g,' · ').replace(/\*\*|###? |```(?:text|sh|json)?/g,'').replace(/\s+/g,' ')
     const more=one.length>78||raw.includes('\n')
     const preview=more?one.slice(0,78).trim()+(one.length>78?'…':''):raw
     const msg=more?`<button class="moreLog" data-log="${t.logs.indexOf(l)}" title="查看完整日志"><span>${pretty(preview)}</span>${icon('right')}</button>`:`<span>${pretty(preview)}</span>`
     return `<div class="line ${l.error?'error':''} ${i===logs.length-1&&t.state==='running'&&!filter?'live':''}"><time>${time(l.at)}</time>${agent(l.role)}${msg}</div>`
   }).join('')
 }else if(tab==='files'){
   body=t.files.slice().reverse().map(f=>`<div class="entry">${agent(f.role||Team.get(t).execute)}<span>${esc(f.path)}</span><small class="right">${({add:'新增',update:'修改',delete:'删除'})[f.kind]||'变更'}</small><small>${time(f.at)}</small></div>`).join('')
 }else{
   body=t.steps.map((s,i)=>s.result?`<button class="entry" data-step="${i}">${agent(s.role)}<span>${esc(s.title)}</span><small class="right">${headTime(s)}</small>${icon('right')}</button>`:'').join('')
 }
 c.innerHTML=body||`<div class="empty">${icon(({files:'file',results:'box',log:'terminal'})[tab])}${({files:'尚未检测到文件变更',results:'步骤完成后可在这里查看产出',log:'暂时没有匹配的日志'})[tab]}</div>`
 if(tab==='log'){
    c.style.paddingBottom=''
    if(follow&&c.clientHeight>0&&c.scrollHeight>c.clientHeight){
      let h=7,rows=c.querySelectorAll('.line')
      for(let i=rows.length-1;i>=0;i--){
        const r=rows[i].offsetHeight
        if(h+r>c.clientHeight-6)break
        h+=r
      }
      if(h>9)c.style.paddingBottom=Math.min(38,Math.max(8,c.clientHeight-h))+'px'
    }
    c.scrollTop=follow?c.scrollHeight:old
 }else c.style.paddingBottom=''
 c.classList.toggle('fade',c.scrollTop>3)
}
$('content').onscroll=()=>{const c=$('content');c.classList.toggle('fade',c.scrollTop>3)}
let attachmentDraft
function releaseFiles(){
 attachmentDraft?.destroy()
 attachmentDraft=null
}
function dialog(title,body,footer='',attr=''){
 releaseFiles()
 const d=$('dialog');d.dataset.agent=attr
 d.innerHTML=`<form id="dialogForm"><div class="dialogHead"><h2>${esc(title)}</h2><button type="button" class="ic" data-act="close" aria-label="关闭">${icon('close')}</button></div><div class="dialogBody">${body}</div>${footer?`<div class="footer">${footer}</div>`:''}</form>`
 all('#dialog button:not(.submit)').forEach(el=>el.type='button')
 $('dialogForm').onsubmit=e=>e.preventDefault()
 if(!d.open)d.showModal()
 d.scrollTop=0
}
const detail=rows=>`<div class="detail">${rows.map(([k,v])=>`<div class="row"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}</div>`
function showAgent(r){
 dialog(Team.identity(task,r).short+' · '+nameOfJob(r),'<div id="details"></div><div id="lastEvent" class="hint"></div>',btn('filterAgent','terminal','查看对应日志','primary'),r);agentContent(r)
}
function agentContent(r){
 const s=roleStep(r),metric=task.metrics?.pid===s.pid?task.metrics:null
 $('details').innerHTML=detail([['模型',model(r)],['来源',task.mode==='demo'?'模拟演示':Team.profile(task,r).provider==='codex'?'Codex CLI':task.mode==='manual'?'手动交接 · Antigravity':'Antigravity CLI'],['状态',stateNames[s.status]],['当前步骤',s.title],['进程号'+(task.mode==='demo'?'（示例）':''),s.pid||'—'],['步骤耗时',headTime(s)],['CPU / 内存',metric?metric.cpu+'% / '+metric.mb+' MB':'—'],['退出码',s.code??'—']])
 $('lastEvent').textContent=task.logs.filter(l=>l.role===r).at(-1)?.msg||'等待上游步骤完成。'
}
function showStep(i){
 const s=task.steps[i]
 dialog(s.title,detail([[nameOfJob(s.role),model(s.role)],['步骤状态',stateNames[s.status]],['耗时',headTime(s)],['进程号'+(task.mode==='demo'?'（示例）':''),s.pid||'—'],['退出码',s.code??'—']])+(s.detail?`<div class="help">${esc(s.detail)}</div>`:'')+`<pre>${esc(s.result||s.error||task.logs.filter(l=>l.role===s.role&&l.at>=s.start&&l.at<=(s.end||Date.now())).slice(-8).map(l=>l.msg).join('\n')||'该步骤尚未产出结果。')}</pre>`,`<button class="btn" data-agent="${s.role}">${icon('list')}查看进程</button>`+(s.status==='waiting'?btn('handoff','copy','手动交接','primary'):''))
}
function menu(anchor,list,selected,action) {
 const m=$('menu'),rect=anchor.getBoundingClientRect()
 m.hidden=false;m.innerHTML=list.map(([k,s])=>`<button data-value="${esc(k)}">${esc(s)} ${k===selected?icon('check'):''}</button>`).join('')
 m.style.left=Math.min(rect.left,innerWidth-m.offsetWidth-12)+'px'
 m.style.top=(rect.bottom+9+m.offsetHeight>innerHeight?rect.top-m.offsetHeight-6:rect.bottom+6)+'px'
 m.onclick=e=>{const b=e.target.closest('button');if(b){action(b.dataset.value);m.hidden=true}}
}
function switchTab(name){
 tab=name;renderContent(true);if(tab!=='log')$('content').scrollTop=0
}
function switchView(list){
 $('stage').classList.toggle('showList',list);$('table').hidden=!list
 $('orbits').classList.toggle('on',!list);$('processes').classList.toggle('on',list)
 if(list)renderTable()
}
function expand(id,b){
 const on=$(id).classList.toggle('large')
 document.body.classList.toggle('enlarged',on)
 b.innerHTML=icon(on?'shrink':'expand');b.title=on?'还原视图':'放大视图';b.setAttribute('aria-label',b.title);if(id==='console')renderContent(true)
}
function updateMotion(){
 const label=sky.paused?'继续环绕':'暂停环绕'
 $('motion').title=label;$('motion').setAttribute('aria-label',label)
 $('motion').innerHTML=icon(sky.paused?'play':'pauseFill')
}
$('motion').onclick=()=>{sky.toggle();updateMotion()};updateMotion()
$('plus').onclick=()=>sky.zoom(.16);$('minus').onclick=()=>sky.zoom(-.16);$('fit').onclick=sky.fit
let speed='1'
$('speed').onclick=()=>menu($('speed'),['0.5','1','2','4'].map(n=>[n,n+'×']),speed,n=>{speed=n;sky.speed(+n);$('speed').innerHTML=n+'× '+icon('down')})
$('wide').onclick=()=>expand('stage',$('wide'));$('expandLog').onclick=()=>expand('console',$('expandLog'))
$('processes').onclick=()=>switchView(true);$('orbits').onclick=()=>switchView(false)
$('filter').onclick=()=>menu($('filter'),[['','全部智能体'],...teamOrder(task).map(r=>[r,Team.tag(task,r)]),['system','系统']],filter,n=>{filter=n;renderContent(true)})
$('follow').onclick=()=>{follow=!follow;renderContent(true)}
$('content').onwheel=e=>{if(tab==='log'&&follow&&e.deltaY<0){follow=false;$('follow').classList.remove('on');$('follow').title='滚动到最新日志'}}
$('download').onclick=()=>{
 const link=document.createElement('a')
 const content=task.logs.filter(l=>!filter||l.role===filter).map(l=>time(l.at)+'  '+Team.tag(task,l.role)+'  '+l.msg).join('\n')
 link.href=URL.createObjectURL(new Blob([modes[task.mode]+' · '+task.title+'\n规划 → 执行 → 监督  '+teamText(task)+'\n'+content],{type:'text/plain;charset=utf-8'}))
 link.download='orbit-'+task.id+'.log';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function showTask(t){
 task=t;filter='';follow=true;tab='log'
 if(onServer)history.replaceState(null,'',location.pathname+(t.mode!=='demo'?'?task='+t.id:'')+'#desk')
 else location.hash='desk'
 $('dialog').close();page();render(true)
}
function page(){
 const past=location.hash==='#history'
 $('history').hidden=!past;$('desk').hidden=past
 $('deskLink').classList.toggle('on',!past);$('historyLink').classList.toggle('on',past)
 if(past)refreshHistory();else render(true)
}
async function refreshHistory(){
 if(status.connected)try{historyList=await api('tasks')}catch{}
 showRecords()
}
function showRecords(){
 for(const t of demoList)if(t.state==='running')simulate(t)
 const q=$('search').value.trim().toLowerCase(),items=[...historyList,...demoList,task.initial?task:sample()].filter(t=>(t.title+' '+t.folder).toLowerCase().includes(q)).sort((a,b)=>a.initial?1:b.initial?-1:b.start-a.start)
 $('records').innerHTML=items.map(t=>`<button class="record" data-record="${esc(t.id)}">${icon(t.mode==='demo'?'demo':'folder')}<span class="desc"><b>${esc(t.title)}</b><small>${modes[t.mode]} · ${esc(teamText(t))} · ${esc(t.folder)} · ${t.initial?'内置示例':new Date(t.start).toLocaleString('zh-CN',{hour12:false})}</small></span>${badge(t.state)}${icon('right')}</button>`).join('')||'<div class="empty">未找到相关任务</div>'
}
$('search').oninput=showRecords
function openFromLink(){
 if(location.hash!=='#new'||$('dialog').open)return
 history.replaceState(null,'',location.pathname+location.search+'#desk')
 newTask()
}
window.onhashchange=()=>{page();openFromLink()}
let resizeTimer
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>renderContent(true),120)})
async function pickTask(id){
 if(id==='sample'){const t=task.initial?task:sample();simulate(t);showTask(t)}
 else if(id.startsWith('demo-')){const t=demoList.find(d=>d.id===id);if(t){simulate(t);showTask(t)}}
 else showTask(await api('tasks/'+id))
}

function pickerHtml(){
 return `<div id="folderInfo" class="help">${esc(picker?.path||'自动创建独立项目目录')}</div><div class="row">${btn('chooseFolder','folder','选择文件夹','mini')}${picker?btn('clearFolder','close','使用空目录','mini'):''}</div>`
}
function newTask(copy=false,config=copy?task:settings){
 picker=status.defaultFolder||null
 const mode=!status.connected?'demo':copy?task.mode:'auto'
 dialog('新建任务',`<div class="modes">${Object.entries(modes).map(([m,n])=>`<button data-mode="${m}">${n}</button>`).join('')}</div>
 <label>任务描述<textarea required id="prompt" autofocus maxlength="6000" placeholder="描述目标、约束和验收标准…">${copy?esc(task.prompt||task.title):''}</textarea></label>
 ${OrbitAttachments.markup()}
 <div class="field" id="workspacePick"><span>工作目录</span><div class="detail" id="folderPick">${pickerHtml()}</div></div>
 ${teamEditor(config)}
 <div id="modeHint"></div><div class="hint alert" id="formError" hidden></div>`,btn('close','','取消')+'<button id="launch" class="btn primary submit" type="submit"></button>')
 attachmentDraft=OrbitAttachments.bind(copy?task.attachments?.length:0)
 modeUpdate(mode)
 bindTeamEditor()
 $('dialogForm').onsubmit=async e=>{
  e.preventDefault()
  const mode=document.querySelector('[data-mode].on').dataset.mode,prompt=$('prompt').value.trim()
  const options={limit:settings.limit,...draftConfig()}
  const error=$('formError'),launch=$('launch')
  if(launch.disabled)return
  if(!prompt){error.hidden=false;error.textContent='请填写任务描述。';return}
  if(mode==='demo'){
   const t=sample(prompt,options);simulate(t);storeDemo(t);showTask(t);return
  }
  const form=$('dialogForm')
  form.inert=true;error.hidden=true
  launch.disabled=true;launch.dataset.busy='1'
  const progress=p=>launch.textContent=p<100?'上传附件 '+p+'%':'正在准备…'
  launch.textContent=attachmentDraft.count?'上传附件…':'连接中…'
  try{
    const t=await attachmentDraft.send({...options,mode,prompt,folderId:picker?.id},progress)
    activeId=t.id;showTask(t)
    if(t.state==='waiting')handoff()
  }catch(err){
    form.inert=false;delete launch.dataset.busy
    error.hidden=false;error.textContent=err.message;launch.disabled=false;launch.textContent='重新尝试'
    error.scrollIntoView({block:'nearest'})
  }
 }
}
function handoff(){
 const s=task.steps.find(s=>s.status==='waiting')
 if(!s)return
 const phase=Team.job(task,s.role),plan=phase==='plan',write=phase==='execute'
 dialog(Team.labels[phase]+'交接 · '+model(s.role),`<p class="help">在 Antigravity 打开同一目录，选择 ${esc(model(s.role))}，发送下面的提示词。${write?'请让它在指定目录完成本步，再粘贴执行报告。':'请粘贴完整 JSON 回复。'}</p>
 <div class="row">${btn('reveal','folder','打开目录','mini')}${btn('copy','copy','复制提示词','mini')}</div><pre id="handoffText">${esc(task.handoff)}</pre>
 <label>模型回复<textarea id="reply" maxlength="20000" placeholder='${write?'修改内容、验证证据与遗留问题':plan?'{"summary":"方案","steps":[{"title":"步骤","detail":"验收条件"}]}':'{"verdict":"PASS","report":"审查意见"}'}'></textarea></label>
 <div class="hint">${plan?'确认后将交给 '+esc(Team.tag(task,Team.get(task).execute))+' 执行。':write?'本步结果会传给下一步骤，最终交由 '+esc(Team.tag(task,Team.get(task).review))+' 审查。':'如果返回 REVISE 并且仍有修订次数，将由 '+esc(Team.tag(task,Team.get(task).execute))+' 按意见修改。'}</div><div class="hint alert" id="handError" hidden></div>`,btn('close','','稍后处理')+btn('submitHandoff','arrow','确认交接','primary'))
}
function showMeta(){
 const demo=task.mode==='demo'
 dialog('任务详情',`<pre>${esc(task.prompt||task.title)}</pre>`+OrbitAttachments.details(task)+detail([['协作模式',modes[task.mode]],['工作目录',task.cwd||task.folder],['创建时间',new Date(task.start).toLocaleString('zh-CN',{hour12:false})],...Team.phases.map(p=>[Team.labels[p],model(Team.get(task)[p])]),['自动修订',demo?'—':(task.round||0)+' / '+task.limit]])+(demo?'<div class="hint">当前为模拟演示。文件、日志和进程号是示例，未写入本机项目。</div>':''),demo?btn('new','plus','新建任务','primary'):btn('reveal','folder','打开项目目录','primary'))
}
async function control(a,payload){
 if(task.mode==='demo'){
   const t=task,now=Date.now()
   if(a==='resume'){
     t.start+=now-t.pauseAt;delete t.pauseAt;t.state='running';simulate(t)
   }else if(a==='pause'){
     t.pauseAt=now;t.state='paused';t.steps.filter(s=>s.status==='running').forEach(s=>s.status='paused')
   }else if(a==='stop'){
     t.end=t.pauseAt||now;t.state='stopped';t.steps.filter(s=>['running','paused'].includes(s.status)).forEach(s=>{s.status='stopped';s.end=t.end})
   }
   storeDemo(t)
 }else{
   task=await api('control',{id:task.id,action:a,payload})
   if(!live(task))activeId=null
 }
 render(true)
}

async function refreshStatus(first=false){
 const previousCheck=status.checked
 if(!onServer)return
 try{
   const result=await api('status')
   token=result.token;activeId=result.active
   status={...result,connected:true}
   $('linkState').textContent='本地已连接';$('connect').classList.remove('off')
   if(first&&task.initial&&!location.hash.includes('history')&&location.hash!=='#demo'){
      const previous=new URLSearchParams(location.search).get('task')
      let chosen=activeId||previous
      if(!chosen&&location.hash!=='#demo'){
        const recent=(await api('tasks')).sort((a,b)=>b.start-a.start)[0]
        chosen=recent?.id
      }
      if(chosen&&/^[a-f0-9-]{36}$/.test(chosen)){
        const t=await api('tasks/'+chosen).catch(()=>null)
        if(t&&task.initial&&!$('dialog').open){task=t;render(true)}
      }
   }
 }catch{
   status.connected=false;$('linkState').textContent='服务离线';$('connect').classList.add('off')
 }
 if(previousCheck!==status.checked)refreshCatalog()
 else if($('checks'))$('checks').innerHTML=connectionInfo()
 if($('modeHint')&&$('launch').textContent!=='连接中…')modeUpdate(document.querySelector('[data-mode].on').dataset.mode)
}
async function act(a,el){
 switch(a){
   case 'close':$('dialog').close();break
   case 'meta':showMeta();break
   case 'new':newTask();break
   case 'duplicate':newTask(true);break
   case 'roles':roleDialog();break
   case 'rotateRoles':updateTeam(Team.rotate(draftTeam));break
   case 'resetRoles':draftProfiles=Team.fill({},catalog());updateTeam(Team.defaults);break
   case 'saveRoles':{
    Object.assign(settings,draftConfig())
    save('orbit.config',settings);$('dialog').close()
    tell('新任务默认分工已保存 · '+teamText(settings));break
   }
   case 'teamNew':newTask(false,draftConfig());break
   case 'teamDemo':{
     const demo=sample('',draftConfig())
     simulate(demo);showTask(demo);break
   }
   case 'settings':showSettings();break
   case 'restart':{
    const t=sample(task.title,task)
    if(task.initial){t.initial=true;t.id='sample';t.branch=task.branch;t.steps=sample('',task).steps}
    simulate(t);storeDemo(t);showTask(t);break
   }
   case 'stop':dialog('终止任务？',task.mode==='demo'?'将停止本次演示，随时可以重新开始。':'当前进程将收到终止信号，后续步骤不会启动。已写入的改动将保留，请在项目中检查。',btn('close','','取消')+btn('confirmStop','stop','确认终止','warn'));break
   case 'confirmStop':$('dialog').close();await control('stop');break
   case 'pause':case 'resume':await control(a);break
   case 'filterAgent':filter=$('dialog').dataset.agent;$('dialog').close();if($('stage').classList.contains('large'))$('wide').click();switchTab('log');$('console').scrollIntoView({block:'nearest'});break
   case 'chooseFolder':{
    el.disabled=true
    try{const f=await api('folder',{});if(f&&$('folderPick')){picker=f;$('folderPick').innerHTML=pickerHtml()}}
    finally{el.disabled=false}
    break
   }
   case 'clearFolder':picker=null;$('folderPick').innerHTML=pickerHtml();break
   case 'lastReview':showStep(task.steps.length-1);break
   case 'reveal':await api('reveal',{id:task.id});break
   case 'handoff':handoff();break
   case 'copy':await navigator.clipboard.writeText(task.handoff);el.textContent='已复制';break
   case 'submitHandoff':
    el.disabled=true
    try{await control('handoff',$('reply').value);$('dialog').close()}
    catch(e){$('handError').hidden=false;$('handError').textContent=e.message;el.disabled=false}
    break
   case 'detect':
    el.disabled=true;el.textContent='检测中…'
    try{status={...status,...await api('detect',{})};refreshCatalog()}
    finally{el.disabled=false;el.innerHTML=icon('refresh')+'刷新模型'}
    break
   case 'saveSettings':{
    Object.assign(settings,draftConfig(),{limit:+$('limit').value});save('orbit.config',settings)
    $('dialog').close();tell('已保存，新任务将使用这些设置。');break
   }
 }
}
$('settings').onclick=$('connect').onclick=showSettings
$('create').onclick=()=>newTask()
$('dialog').addEventListener('click',e=>{if(e.target===$('dialog')&&!$('dialogForm')?.inert)$('dialog').close()})
$('dialog').addEventListener('close',()=>{if(!$('dialog').open){releaseFiles();$('dialog').innerHTML=''}})
document.addEventListener('click',async e=>{
 const b=e.target.closest('button')
 if(!e.target.closest('#menu,#filter,#speed'))$('menu').hidden=true
 if(!b)return
 const d=b.dataset
 try{
   if(d.act){e.preventDefault();await act(d.act,b)}
   if(d.swap){e.preventDefault();const [one,two]=d.swap.split('-');updateTeam(Team.swap(draftTeam,one,draftTeam[two]))}
   if(d.mode)modeUpdate(d.mode)
   if(d.tab)switchTab(d.tab)
   if(d.step!==undefined)showStep(+d.step)
   if(d.log!==undefined){
     const l=task.logs[+d.log]
     if(l)dialog(Team.tag(task,l.role)+' · '+time(l.at),'<pre>'+esc(l.msg)+'</pre>')
   }
   if(d.agent)showAgent(d.agent)
   if(d.record)await pickTask(d.record)
 }catch(e){
   if($('dialog').open){
    let err=$('actionError')
    if(!err){err=document.createElement('div');err.className='hint alert';err.id='actionError';document.querySelector('.dialogBody').append(err)}
    err.textContent=e.message
   }else tell(e.message)
 }
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('dialog').open){
  $('menu').hidden=true;document.querySelector('.large #wide,.large #expandLog')?.click()
 }
})
let polling=false,ticks=0
async function tick(){
 if(polling||document.hidden)return
 polling=true
 try{
  if(++ticks%8===0||(onServer&&!status.checked&&ticks%2===0))await refreshStatus()
  if(task.mode==='demo'&&task.state==='running'){
    const count=task.logs.length;simulate(task)
    if(task.logs.length!==count)storeDemo(task)
  }else if(task.mode!=='demo'&&live(task)){
    const current=task
    try{
     const t=await api('tasks/'+current.id)
     if(task===current){task=t;if(!live(t))activeId=null}
    }catch{status.connected=false;$('linkState').textContent='服务离线';$('connect').classList.add('off')}
  }
  if(!$('desk').hidden)render()
  else if(ticks%4===0)refreshHistory()
 }finally{polling=false}
}
if(!onServer)$('connect').classList.add('off')
page();refreshStatus(true).then(()=>{if(location.hash==='#history')refreshHistory();openFromLink()})
setInterval(tick,1000)
document.addEventListener('visibilitychange',tick)

