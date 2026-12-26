import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {mkdtemp,rm,readFile,readdir,writeFile,unlink,symlink,realpath} from 'node:fs/promises'
import {Readable} from 'node:stream'
import {readSubmission,uploadLimits} from './attachments.mjs'
import {makeTask,invocation,Pipeline,instructions} from './pipeline.mjs'

const body={mode:'auto',prompt:'保留原件\n参考文档',limit:1}
const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
async function workspace(t){
 const path=await realpath(await mkdtemp(join(tmpdir(),'orbit-attachments-test-')))
 t.after(async()=>rm(path,{force:true,recursive:true}))
 return path
}
function request(inputs,data=Buffer.alloc(0),step=97,header=false){
 const source=Buffer.concat([Buffer.from(JSON.stringify({...body,inputs})+'\n'),data])
 function* parts(){for(let n=0;n<source.length;n+=step)yield source.subarray(n,n+step)}
 const r=Readable.from(parts())
 r.headers=header?{'content-length':String(source.length)}:{}
 return r
}
test('UTF-8 line split at any byte, duplicate names, binary data, zero bytes, no existing files overwritten',async t=>{
 const cwd=await workspace(t),name='照片 🏃‍♂️.png'
 await writeFile(join(cwd,name),'原文件')
 const docs=Buffer.from([0,13,10,0,1,2,255,128])
 const r=await readSubmission(request([
   {name,size:tiny.length},{name:'../'+name,size:tiny.length},
   {name:'C:\\演示\\素材.pptx',size:docs.length},{name:'换行\n文件.txt',size:0}
 ],Buffer.concat([tiny,tiny,docs]),1,true))
 assert.deepEqual(r.body,body)
 const saved=await r.save(cwd)
 assert.equal(saved.length,4)
 assert.equal(await readFile(join(cwd,name),'utf8'),'原文件')
 assert.notEqual(saved[0].path,saved[1].path)
 assert(saved.every(f=>dirname(f.path)===dirname(saved[0].path)&&!f.path.includes('..')))
 assert.equal(saved[1].name,name.normalize('NFC'))
 assert.equal(saved[2].name,'素材.pptx')
 assert.equal(saved[3].name,'换行_文件.txt')
 for(const [i,val] of [tiny,tiny,docs,Buffer.alloc(0)].entries())assert.deepEqual(await readFile(join(cwd,saved[i].path)),val)
})
test('large files span many input chunks and use a unique directory each time',async t=>{
 const cwd=await workspace(t),data=Buffer.alloc(6*1024*1024+163,128)
 data.write('尾',data.length-4)
 const run=async()=> (await readSubmission(request([{name:'report.pdf',size:data.length}],data,67013,true))).save(cwd)
 const [first,second]=await Promise.all([run(),run()])
 assert.notEqual(first[0].path,second[0].path)
 assert.deepEqual(await readFile(join(cwd,first[0].path)),data)
})
test('reject invalid manifests, bogus paths and size mismatches',async()=>{
 const f={name:'file',size:0}
 for (const items of [[],[{...f,name:'..'}],[{...f,name:''}],[{...f,size:1.5}],[{...f,size:-1}],[{...f,size:uploadLimits.bytes+1}],Array(33).fill(f)])
   await assert.rejects(readSubmission(request(items)))
 await assert.rejects(readSubmission(request([f],tiny,12,true)))
})
test('rollback incomplete uploads including previous files in this batch only',async t=>{
 const cwd=await workspace(t)
 await writeFile(join(cwd,'keep.txt'),'ok')
 for(const size of [3,8]){
   const upload=await readSubmission(request([{name:'ok.txt',size:2},{name:'bad.zip',size}],Buffer.from('ABCDEFG')))
   await assert.rejects(upload.save(cwd))
   assert.deepEqual(await readdir(cwd),['keep.txt'])
 }
})
test('automatic roles, manual handoff, and follow-up steps receive references. Only image copies are passed as --image',async t=>{
 const cwd=await workspace(t)
 const submission=await readSubmission(request([{name:'图.png',size:tiny.length},{name:'参考.txt',size:4}],Buffer.concat([tiny,Buffer.from('test')])))
 const task=makeTask(body,cwd);task.attachments=await submission.save(cwd)
 for(const s of task.steps){
  const content=instructions(task,s)
  for(const a of task.attachments)assert(content.includes(a.path))
  assert(!content.includes(tiny.toString('base64')))
  const {args,code}=invocation(task,s,{codex:'codex',agy:'agy'})
  assert.equal(args.includes('--image'),code)
  if(code)assert.equal(args[args.indexOf('--image')+1],join(cwd,task.attachments[0].path))
 }
 task.mode='manual'
 const p=new Pipeline(task,{},()=>{})
 await p.advance()
 assert.equal(task.state,'waiting')
 assert(task.handoff.includes(task.attachments[1].path))
 p.action('stop')
})
test('do not implicitly attach modified or symlinked copies',async t=>{
 const cwd=await workspace(t)
 const task=makeTask(body,cwd)
 task.attachments=await (await readSubmission(request([{name:'picture.png',size:tiny.length}],tiny))).save(cwd)
 const path=join(cwd,task.attachments[0].path)
 const hasImage=()=>invocation(task,task.steps[1],{codex:'test'}).args.includes('--image')
 assert(hasImage())
 await writeFile(path,'other')
 assert(!hasImage())
 await unlink(path)
 const other=join(cwd,'different.png')
 await writeFile(other,tiny)
 await symlink(other,path)
 assert(!hasImage())
})

