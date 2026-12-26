'use strict'
// Each orbit is the projection of a circle. The independent basis vectors keep
// all three bodies apart while the luminous dust follows the same flight paths.
function orbitalView(onPick) {
 const canvas=document.getElementById('sky'), ctx=canvas.getContext('2d',{alpha:false})
 const host=document.getElementById('universe'), PI=Math.PI, TAU=PI*2
 const roles=[
  {id:'gemini',name:'Gemini',rgb:'130,146,255',hot:'211,220,255',path:[-.68,-.38,-.18,-.87],scale:.87,palette:[[3,6,28],[23,26,100],[58,75,222],[121,155,255],[208,206,255],[255,255,255]]},
  {id:'opus',name:'Opus',rgb:'255,143,78',hot:'255,224,170',path:[.695,-.435,-.24,.81],scale:.79,palette:[[30,6,5],[88,24,9],[207,66,22],[253,148,64],[255,224,159],[255,249,237]]},
  {id:'codex',name:'Codex',rgb:'57,243,210',hot:'183,255,239',path:[.055,.56,-1.05,-.14],scale:1.1,palette:[[0,15,23],[4,57,67],[0,143,148],[34,222,194],[158,255,231],[244,255,255]]}
 ]
 let w=0,h=0,dpr=1,zoom=1,ang=0,seconds=0,rate=1,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,
     pan=[0,0],drag=null,focus='codex',dirty=true,last=0,seed=31225,background
 const rnd=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
 const clamp=(x,l=0,u=1)=>Math.max(l,Math.min(u,x))
 const buffer=(x,y)=>{const c=document.createElement('canvas'); c.width=x;c.height=y;return c}
 const noiseGrid=Float32Array.from({length:65536},rnd)
 function noise(x,y) {
   const i=Math.floor(x),j=Math.floor(y)
   let a=x-i,b=y-j;a*=a*(3-2*a);b*=b*(3-2*b)
   let k=(j*256+i)&65535
   return (noiseGrid[k]*(1-a)+noiseGrid[(k+1)&65535]*a)*(1-b)+(noiseGrid[(k+256)&65535]*(1-a)+noiseGrid[(k+257)&65535]*a)*b
 }
 function turbulence(x,y,n=6) {
   let v=0,f=.5
   for(let i=0;i<n;i++) {
     v+=f*noise(x,y)
     const u=x*1.74+y*1.13; y=y*1.74-x*1.13;x=u;f*=.52
   }
   return v
 }
 function sphere(s,shift) {
   const N=270,c=buffer(N,N),b=c.getContext('2d'),pixels=b.createImageData(N,N),px=pixels.data
   for(let j=0;j<N;j++) for(let i=0;i<N;i++) {
     const x=(i+.5)*2/N-1,y=(j+.5)*2/N-1,rr=x*x+y*y
     if(rr>=1)continue
     const z=Math.sqrt(1-rr),u=x+.31*z+shift*24,v=y+.26*z
     const warp=turbulence(2.8*u,3.1*v),warp2=turbulence(4.5*u+2,3*v+2)
     const cloud=turbulence(u*3.2+5*warp2+3*warp, v*6.2+5*warp+warp2,8)
     const fine=turbulence(11*u+4*cloud, 15*v+5*warp,6)
     const lit=clamp(.50*z-.66*y-.47*x+.065)
     const rim=(1-z)**2
     const sheen=clamp(.5-.28*x-.46*y)
     let intensity=.022+.55*lit+.35*rim+.25*sheen*rim+.19*sheen
        +((cloud-.51)*1.14+(fine-.51)*.75+(warp-.52)*.49+(rnd()-.5)*.14)*(.28+.8*lit+.15*rim)
     if(s.id==='codex') intensity+=.036
     const pos=clamp(intensity,0,.9999)*5,a=Math.floor(pos),mix=pos-a
     const p=4*(j*N+i)
     for(let k=0;k<3;k++)px[p+k]=s.palette[a][k]*(1-mix)+s.palette[a+1][k]*mix+Math.exp(-z*10)*105
     px[p+3]=255*clamp((1-rr)*N*.25)
   }
   b.putImageData(pixels,0,0)
   return c
 }
 function shine(b,x,y,r,rgb,opacity,power=1){
   const g=b.createRadialGradient(x,y,0,x,y,r)
   ;[[0,1],[.15,.72],[.35,.32],[.55,.12],[.8,.025],[1,0]].forEach(([p,f])=>g.addColorStop(p,`rgba(${rgb},${Math.min(1,opacity*f**power)})`))
   b.fillStyle=g;b.fillRect(x-r,y-r,2*r,2*r)
 }
 function starfield() {
   seed=58131
   const c=buffer(w*dpr,h*dpr),b=c.getContext('2d')
   b.scale(dpr,dpr); b.fillStyle='#05080f';b.fillRect(0,0,w,h)
   const m=buffer(Math.ceil(w/2),Math.ceil(h/2)),a=m.getContext('2d'),p=a.createImageData(m.width,m.height)
   for(let j=0;j<m.height;j++) for(let i=0;i<m.width;i++){
     const x=i/m.width,y=j/m.height,u=x*5,v=y*3
     const f=turbulence(u,v),d=turbulence(u*1.7+2.8*f,v*2.3+2*f+4)
     const cloud=(f*.32+d*.68)**3*clamp(1.24-2.3*Math.abs(.22+x*.53-y+f*.4-.2))
     const warm=x*x, k=4*(j*m.width+i)
     p.data[k]=5+cloud*(19+warm*74)
     p.data[k+1]=8+cloud*(39+26*y)
     p.data[k+2]=16+cloud*(103-warm*48)
     p.data[k+3]=255
   }
   a.putImageData(p,0,0);b.drawImage(m,0,0,w,h)
   b.globalCompositeOperation='lighter'
   shine(b,.28*w,.4*h,.56*w,'42,51,141',.13)
   shine(b,.73*w,.38*h,.34*w,'172,80,34',.085)
   shine(b,.52*w,.65*h,.47*w,'0,105,117',.105)
   for(let n=0;n<w*h/190;n++) {
     const x=rnd()*w,y=rnd()*h,mag=rnd()**6,r=.18+mag*.72,color=['221,240,255','143,168,227','255,207,163','195,213,255'][n%4]
     const opacity=rnd()*.46+.12+mag*.23
     if(mag>.9)shine(b,x,y,5,color,.18)
     b.fillStyle=`rgba(${color},${opacity})`
     b.beginPath();b.arc(x,y,r,0,TAU);b.fill()
     if(mag>.986){
       b.fillStyle='rgba(196,217,255,.32)'; b.fillRect(x-.24,y-3,.48,6);b.fillRect(x-3,y-.24,6,.48)
     }
   }
   return c
 }
 function resize(){
   const nw=host.clientWidth,nh=host.clientHeight
   if(!nw||!nh)return
   if(nw===w&&nh===h&&dpr===Math.min(devicePixelRatio||1,2))return
   w=nw;h=nh;dpr=Math.min(devicePixelRatio||1,2)
   canvas.width=w*dpr; canvas.height=h*dpr
   ctx.setTransform(dpr,0,0,dpr,0,0);background=starfield();dirty=true
 }
 const layer=document.getElementById('bodies')
 roles.forEach((s,i)=>{
   s.map=sphere(s,i+1)
   s.dust=Array.from({length:1450},()=>[rnd()**1.6*2.9,(rnd()+rnd()+rnd()-1.5),(rnd()+rnd()-1),rnd(),rnd()])
   s.el=document.createElement('button')
   s.el.className='planet '+s.id;s.el.title='查看 '+s.name+' 进程'
   s.el.innerHTML=`<span class="pname">${icon(s.id)}${s.name}</span><span class="job"><span class="jobLabel"></span><b>·</b><span class="jobStatus"></span></span>`
   s.el.onclick=()=>onPick(s.id);layer.append(s.el)
 })
 function ellipse(b, t, r=1) {
   const co=Math.cos(t),si=Math.sin(t)
   return [w*.5+pan[0]+(b[0]*co+b[2]*si)*w*.393*r*zoom,h*(w<660?.492:.466)+pan[1]+(b[1]*co+b[3]*si)*h*(w<660?.292:.355)*r*zoom]
 }
 function orbit(s) {
   const b=s.path, main=s.id===focus
   function path(t0,t1,r,count){
     ctx.beginPath()
     for(let i=0;i<=count;i++){
       const p=ellipse(b,ang+t0+(t1-t0)*i/count,r)
       if(i)ctx.lineTo(...p);else ctx.moveTo(...p)
     }
   }
   ctx.globalCompositeOperation='lighter'
   for(const [r,a,l] of [[1,.41,.85],[1.025,.10,.75],[.975,.11,.6],[1.074,.07,.7]]) {
     path(0,TAU,r,220);ctx.closePath();ctx.strokeStyle=`rgba(${s.rgb},${a})`;ctx.lineWidth=l;ctx.stroke()
   }
   for(let j=0;j<64;j++){
     const p=(1-j/64)**2
     path(-j*.047,-(j+1)*.047-.001,1,4)
     for(const [sz,a] of [[25,.033],[9,.080],[3.5,.16],[1.35,.75]]) {
       ctx.lineWidth=sz*(main?1.22:1);ctx.strokeStyle=`rgba(${s.rgb},${p*a})`;ctx.stroke()
     }
   }
   ctx.fillStyle=`rgb(${s.hot})`
   for(const [t,dx,dy,r,a] of s.dust){
     const tail=(t+seconds*.008*a)%2.9
     const [x,y]=ellipse(b,ang-tail)
     const width=(r**4*23+3+tail*1.4)*zoom
     ctx.globalAlpha=(1-tail/3)*(.16+.65*a)
     const dim=(a>.962?1.6:.4+a*.67)*Math.sqrt(zoom)
     ctx.fillRect(x+dx*width,y+dy*width,dim,dim)
   }
   ctx.globalAlpha=1
   for(let i=0;i<5;i++){
     const [x,y]=ellipse(b,ang+i*1.256+seconds*.045+.6)
     shine(ctx,x,y,8,s.rgb,.4)
     ctx.beginPath();ctx.arc(x,y,1.45,0,TAU);ctx.fill()
   }
   ctx.globalCompositeOperation='source-over'
 }
 function planet(s) {
   const [x,y]=ellipse(s.path,ang)
   const small=w<570, r=Math.min(w*.049,h*.089)*s.scale*zoom*(small?1.23:1)
   const active=focus===s.id
   ctx.globalCompositeOperation='lighter'
   shine(ctx,x,y,4.5*r,s.rgb,.20)
   shine(ctx,x,y,2*r,s.rgb,.48)
   shine(ctx,x,y,1.34*r,s.rgb,.74,.57)
   if(active){
     for(const [n,alpha] of [[1.18,.37],[1.26,.16]]){
       ctx.beginPath();ctx.arc(x,y,r*n,0,TAU);ctx.strokeStyle=`rgba(${s.rgb},${alpha})`;ctx.lineWidth=.8;ctx.stroke()
     }
     ctx.save();ctx.translate(x,y);ctx.rotate(seconds*.18)
     ctx.strokeStyle=`rgba(${s.hot},.73)`;ctx.lineWidth=1.5
     for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(0,0,r*1.18,i*PI/2,i*PI/2+.32);ctx.stroke()}
     ctx.restore()
   }
   ctx.globalCompositeOperation='source-over'
   ctx.drawImage(s.map,x-r,y-r,r*2,r*2)
   ctx.strokeStyle=`rgba(${s.hot},.85)`;ctx.lineWidth=1.05
   ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.stroke()
   ctx.globalCompositeOperation='lighter'
   shine(ctx,x-.59*r,y-.78*r,.74*r,s.hot,.36)
   shine(ctx,x-.59*r,y-.78*r,.25*r,'255,255,255',.48)
   ctx.globalCompositeOperation='source-over'
   // Move the annotation above the planet when it approaches the viewport edge.
   const margin = r*(active?1.23:1)+10
   const above = y+r+((x<120||x>w-120)?112:74)>h && y>h*.65
   const lx=Math.round(clamp(x,53,w-53)),ly=Math.round(above?y-margin-47:y+margin)
   
   s.el.style.transform=`translate3d(${lx-61}px,${ly}px,0)`
   s.el.style.setProperty('--diam',`${2*margin}px`)
   s.el.classList.toggle('above',above)
   s.el.classList.toggle('selected',active)
 }
 function draw(now) {
   requestAnimationFrame(draw)
   if(!w||!h||!host.clientWidth||document.hidden||(!dirty&&(paused||drag||now-last<31)))return
   let delta=clamp((now-last)/1000,0,.09); last=now
   if(!paused&&!drag&&!dirty&&!host.querySelector('.planet:hover,.planet:focus-visible')){
     seconds+=delta*rate;ang+=delta*rate*TAU/196
   }
   dirty=false
   ctx.drawImage(background,0,0,w,h)
   roles.forEach(orbit); roles.forEach(planet)
 }
 function adjust(z) {zoom=clamp(z,.68,2.1);dirty=true}
 canvas.onpointerdown=e=>{if(!e.button){drag=[e.clientX-pan[0],e.clientY-pan[1]];canvas.setPointerCapture(e.pointerId)}}
 canvas.onpointermove=e=>{if(drag){pan=[clamp(e.clientX-drag[0],-w*.42,w*.42),clamp(e.clientY-drag[1],-h*.4,h*.4)];dirty=true}}
 canvas.onlostpointercapture=()=>drag=null
 const fit=()=>{pan=[0,0];adjust(1)}
 canvas.ondblclick=fit
 new ResizeObserver(resize).observe(host)
 resize();requestAnimationFrame(draw)
 return {
   set(active,states,task) {
     if(active!==focus)dirty=true
     focus=active
     roles.forEach(s=>{
       const label=OrbitTeam.labels[OrbitTeam.job(task,s.id)]+'者'
       const {short,brand}=OrbitTeam.identity(task,s.id)
       const name=s.el.querySelector('.pname')
       if(s.name!==short||s.brand!==brand){
         s.name=short;s.brand=brand
         name.innerHTML=icon(brand)
         name.append(document.createTextNode(short))
       }
       s.el.querySelector('.jobLabel').textContent=label
       s.el.querySelector('.jobStatus').textContent=states[s.id]
       s.el.title='查看 '+OrbitTeam.model(task,s.id)+' · '+label+'进程'
     })
   },
   zoom:n=>adjust(zoom+n),fit,
   get paused(){return paused},toggle(){paused=!paused;dirty=true},speed(n){rate=n}
 }
}
