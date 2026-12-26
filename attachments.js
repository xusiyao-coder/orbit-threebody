'use strict'
// This code is shared by the local web app and the macOS WKWebView.
// Until the user submits, files are File objects in this dialog only.
const OrbitAttachments=(()=>{
 const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
 const markup=()=>'<section id="attachments" aria-label="任务附件">'+
  '<input type="file" id="fileInput" multiple hidden>'+
  '<div class="attachLine"><button type="button" id="attachAdd">'+icon('clip')+'添加附件</button>'+
  '<span id="attachInfo" aria-live="polite"></span><button type="button" id="attachClear" hidden>清空</button></div>'+
  '<div id="attachList" hidden></div><div id="attachError" role="alert" hidden></div></section>'
 function bind(previous=0){
  const form=$('dialogForm'),dialog=$('dialog'),panel=$('attachments'),list=$('attachList')
  const input=$('fileInput'),error=$('attachError'),info=$('attachInfo')
  const selected=[]
  const total=()=>selected.reduce((n,f)=>n+f.file.size,0)
  let counter=0
  function remove(i,amount=1){
   for(const entry of selected.splice(i,amount))if(entry.url)URL.revokeObjectURL(entry.url)
  }
  function say(message=''){
   error.hidden=!message;error.textContent=message
  }
  function draw(){
   const count=selected.length
   info.textContent=count?count+' 个附件 · '+size(total())+' · 开始后复制到工作目录':
    previous?'上次有 '+previous+' 个附件，如需使用请重新添加':'拖入文件或照片，或按 ⌘V 粘贴截图'
   info.title='可多选，支持 PDF、PPT、Word、表格、照片等。单次最多 32 个文件，共 512 MB。'
   $('attachClear').hidden=list.hidden=!count
   list.replaceChildren()
   selected.forEach(({file,url,name},i)=>{
    const row=document.createElement('div')
    row.className='attachItem';row.title=name+' · '+size(file.size)
    row.innerHTML='<div class="fileIcon">'+icon('file')+'</div><div class="fileMeta"><span></span><small></small></div>'+
     '<button type="button" class="ic">'+icon('close')+'</button>'
    if(url){
     const img=document.createElement('img')
     img.alt='';img.draggable=false
     img.onerror=()=>img.remove()
     img.src=url
     row.firstChild.append(img)
    }
    row.querySelector('span').textContent=name
    row.querySelector('small').textContent=size(file.size)
    const b=row.querySelector('button')
    b.title='移除 '+name
    b.setAttribute('aria-label',b.title)
    b.onclick=()=>{remove(i);say();draw()}
    list.append(row)
   })
  }
  function add(files,paste=false,folders=false){
   if(!files.length&&!folders)return
   const limits=status.attachments||{count:32,bytes:512*1024*1024}
   const errors=new Set()
   if(folders)errors.add('请添加具体文件，文件夹请在下方选择为工作目录。')
   for(const file of files){
    if(selected.length>=limits.count||total()+file.size>limits.bytes){
     errors.add('部分文件未添加。单次最多 '+limits.count+' 个文件，共 '+Math.round(limits.bytes/1048576)+' MB。')
     continue
    }
    const photo=/^image\/(?:png|jpeg|webp|gif|heic|heif|bmp|avif|tiff)$/i.test(file.type)
    let name=file.name
    if(paste&&photo&&/^(?:image|pasted[- ]?image|unknown|untitled|blob)(?:\.[^.]+)?$/i.test(name)){
     name='粘贴图片-'+(++counter)+'.'+(file.type==='image/jpeg'?'jpg':file.type.split('/')[1])
    }
    const url=photo?URL.createObjectURL(file):''
    selected.push({file,name,url})
   }
   draw()
   say([...errors].join(' '))
   list.scrollTop=list.scrollHeight
   panel.scrollIntoView({block:'nearest'})
  }
  const enabled=()=>!panel.hidden&&!form.inert&&dialog.open
  const picker=()=>{if(enabled())input.click()}
  $('attachAdd').onclick=picker
  input.onchange=()=>{add([...input.files]);input.value=''}
  $('attachClear').onclick=()=>{remove(0,selected.length);say();draw()}
  const hasFiles=transfer=>transfer&&Array.from(transfer.types||[]).includes('Files')
  function transferFiles(data,paste){
   const items=Array.from(data.items||[]).filter(x=>x.kind==='file')
   const folders=items.some(x=>x.webkitGetAsEntry?.()?.isDirectory)
   const files=items.length?items.filter(x=>!x.webkitGetAsEntry?.()?.isDirectory).map(x=>x.getAsFile()).filter(Boolean):Array.from(data.files||[])
   if(!files.length&&!folders)return false
   add(files,paste,folders)
   return true
  }
  function drag(e){
   if(!hasFiles(e.dataTransfer))return
   e.preventDefault()
   if(!enabled()){e.dataTransfer.dropEffect='none';return}
   e.dataTransfer.dropEffect='copy'
   panel.classList.add('dragging')
  }
  function leave(e){if(!dialog.contains(e.relatedTarget))panel.classList.remove('dragging')}
  function drop(e){
   if(!hasFiles(e.dataTransfer))return
   e.preventDefault()
   panel.classList.remove('dragging')
   if(enabled()&&!transferFiles(e.dataTransfer,false))say('未能读取拖入的文件，请点「添加附件」选择。')
  }
  function paste(e){
   if(enabled()&&e.clipboardData&&transferFiles(e.clipboardData,true))e.preventDefault()
  }
  function onCancel(e){if(form.inert)e.preventDefault()}
  function key(e){
   if(enabled()&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o'){e.preventDefault();picker()}
  }
  const handlers={dragenter:drag,dragover:drag,dragleave:leave,drop,paste,cancel:onCancel,keydown:key}
  for(const [event,fn] of Object.entries(handlers))dialog.addEventListener(event,fn)
  draw()
  return {
   get count(){return selected.length},
   destroy(){
    for(const [event,fn] of Object.entries(handlers))dialog.removeEventListener(event,fn)
    remove(0,selected.length)
   },
   send(body,progress){
    if(!selected.length)return api('start',body)
    if(!status.attachments)throw Error('本机服务需要更新，请退出并重新打开三体协作。')
    const inputs=selected.map(({name,file})=>({name,size:file.size}))
    const blob=new Blob([JSON.stringify({...body,inputs})+'\n',...selected.map(x=>x.file)],{type:'application/octet-stream'})
    return new Promise((resolve,reject)=>{
     const req=new XMLHttpRequest()
     req.open('POST','/api/start')
     req.setRequestHeader('X-Orbit',token)
     req.responseType='json'
     req.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.floor(100*e.loaded/e.total))}
     req.onload=()=>{
      if(req.status===200&&req.response?.id)resolve(req.response)
      else reject(Error(req.response?.error||'无法保存附件，请重新检查文件和工作目录。'))
     }
     req.onabort=req.onerror=()=>reject(Error('附件传输中断。请检查本机连接，并确认原文件没有移动或改名。'))
     req.send(blob)
    })
   }
  }
 }
 function details(t){
  if(!t.attachments?.length)return ''
  return '<div class="fileDetails"><strong>任务附件 · '+t.attachments.length+'</strong>'+
   t.attachments.map(a=>'<div>'+icon('file')+'<span>'+esc(a.path)+'</span><small>'+size(a.size)+'</small></div>').join('')+
   '<small>位于工作目录的独立附件文件夹中。</small></div>'
 }
 return {markup,bind,details}
})()

