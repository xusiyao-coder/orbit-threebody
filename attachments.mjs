import {mkdtemp,writeFile,rm,open,readFile,stat} from 'node:fs/promises'
import {basename,extname,join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'

const exec=promisify(execFile)
export const uploadLimits=Object.freeze({count:32,bytes:512*1024*1024})
const maxHeader=64*1024
const invalid=()=>Error('附件数据不完整，请重新选择文件后再试。')
const tooLarge=()=>Error('每次最多添加 32 个文件，总大小不超过 512 MB。')
function cleanName(name){
 if(typeof name!=='string'||!name.trim()||name.length>1024)throw invalid()
 const safe=basename(name.replaceAll('\\','/')).normalize('NFC')
   .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069:]/g,'_').trim()
 if(!safe||safe==='.'||safe==='..')throw invalid()
 // Prefixes prevent option-like names, dotfiles and collisions, even on APFS.
 if(Buffer.byteLength(safe)<=220)return safe
 const ext=extname(safe).slice(-20)
 return Array.from(safe.slice(0,safe.length-ext.length)).slice(0,35).join('')+'…'+ext
}

// A single same-origin POST carries one UTF-8 JSON line (task and file sizes)
// followed by the exact bytes of each file. No Base64, client paths or temporary
// upload handles. Keep the request backpressured while validating the task.
export async function readSubmission(req){
 const length=req.headers['content-length']
 if(length && Number(length)>uploadLimits.bytes+maxHeader)throw tooLarge()
 const stream=req[Symbol.asyncIterator]()
 let header=[],size=0,tail,body
 while(true){
  const {done,value}=await stream.next()
  if(done)throw invalid()
  const nl=value.indexOf(10)
  const part=nl===-1?value:value.subarray(0,nl)
  size+=part.length
  if(size>=maxHeader)throw invalid()
  header.push(part)
  if(nl===-1)continue
  tail=value.subarray(nl+1)
  try{body=JSON.parse(Buffer.concat(header).toString('utf8'))}catch{throw invalid()}
  break
 }
 if(!Array.isArray(body?.inputs)||!body.inputs.length)throw invalid()
 if(body.inputs.length>uploadLimits.count)throw tooLarge()
 let total=0
 const inputs=body.inputs.map(file=>{
   if(!Number.isSafeInteger(file?.size)||file.size<0)throw invalid()
   total+=file.size
   if(total>uploadLimits.bytes)throw tooLarge()
   return {name:cleanName(file.name),size:file.size}
 })
 if(length!==undefined && Number(length)!==size+1+total)throw invalid()
 delete body.inputs
 // Contents and storage paths are always derived here, never from task JSON.
 async function save(cwd) {
  const directory=await mkdtemp(join(cwd,'Orbit-附件-'))
  const list=[]
  try {
   for(const file of inputs){
    let left=file.size
    const hash=createHash('sha256')
    async function* bytes(){
     while(left>0){
      if(!tail.length){
       const {done,value}=await stream.next()
       if(done)throw invalid()
       tail=value
      }
      const piece=tail.subarray(0,left)
      left-=piece.length
      tail=tail.subarray(piece.length)
      hash.update(piece)
      yield piece
     }
    }
    const prefix=String(list.length+1).padStart(2,'0')
    const path=join(basename(directory),prefix+'-'+file.name)
    await writeFile(join(cwd,path),bytes(),{flag:'wx',mode:0o600})
    list.push({...file,path,digest:hash.digest('hex')})
   }
   if(tail.length||!(await stream.next()).done)throw invalid()
   for(const file of list)await preparePhoto(cwd,file)
   return list
  }catch(err){
   // This directory was exclusively created by mkdtemp for this request.
   await rm(directory,{force:true,recursive:true}).catch(()=>{})
   if(err.code==='ENOSPC')throw Error('工作目录空间不足，无法保存附件。')
   if(err.code)throw Error('无法保存附件，请检查文件与工作目录权限。')
   throw err
  }
 }
 return {body,save}
}

// Pass common photos directly to the Codex CLI. Keep the original copy of
// HEIC and large photos too, with a smaller JPEG for models that need one.
async function preparePhoto(cwd,file){
 if(!file.size)return
 const ext=extname(file.name).toLowerCase()
 if(!/^\.(png|jpg|jpeg|webp|heic|heif|avif|tiff?|gif|bmp)$/.test(ext))return
 const source=join(cwd,file.path)
 const fd=await open(source,'r'),head=Buffer.alloc(16)
 try{await fd.read(head,0,head.length,0)}finally{await fd.close()}
 const png=ext==='.png'&&head.subarray(0,8).toString('hex')==='89504e470d0a1a0a'
 const jpeg=/^\.jpe?g$/.test(ext)&&head.subarray(0,3).toString('hex')==='ffd8ff'
 const webp=ext==='.webp'&&head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP'
 if((png||jpeg||webp)&&file.size<=8*1024*1024){file.image=file.path;return}
 if(process.platform!=='darwin')return
 const preview=file.path+'.preview.jpg'
 try{
   await exec('/usr/bin/sips',['-Z','2400','-s','format','jpeg',source,'--out',join(cwd,preview)],{timeout:18000})
   const dest=join(cwd,preview)
   const info=await stat(dest)
   if(info.size>0&&info.size<=8*1024*1024){
     file.imageDigest=createHash('sha256').update(await readFile(dest)).digest('hex')
     file.image=preview
   }
 }catch{
   // A nonstandard format stays available as an ordinary project file.
 }
}

