// Self-contained 48 kHz mono renderer, also used inside a local Worker.
// Input is immutable. Every stage preserves the number and timing of samples.
function createVoiceDSP(){
 const rate=48000,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),amp=d=>Math.pow(10,d/20)
 const level=power=>10*Math.log10(Math.max(power,1e-14))
 function filter(a,b0,b1,b2,a0,a1,a2){
  b0/=a0;b1/=a0;b2/=a0;a1/=a0;a2/=a0
  let u=0,v=0
  for(let i=0;i<a.length;i++){
   const x=a[i],y=b0*x+u
   u=b1*x-a1*y+v;v=b2*x-a2*y
   a[i]=y
  }
 }
 function eq(a,type,hz,gain,q=.7071){
  if(!gain&&type!=='hp')return
  const w=2*Math.PI*hz/rate,c=Math.cos(w),s=Math.sin(w)/(2*q),A=amp(gain/2)
  if(type==='hp')filter(a,(1+c)/2,-(1+c),(1+c)/2,1+s,-2*c,1-s)
  else if(type==='peak')filter(a,1+s*A,-2*c,1-s*A,1+s/A,-2*c,1-s/A)
  else{
   const r=2*Math.sqrt(A)*s,p=A+1,m=A-1
   filter(a,A*(p+m*c+r),-2*A*(m+p*c),A*(p+m*c-r),p-m*c+r,2*(m-p*c),p-m*c-r)
  }
 }
 // Integrated K-weighted mono level. A short audition still gets one block.
 function loudness(x){
  if(!x.length)return -140
  const a=Float32Array.from(x)
  filter(a,1.53512485958697,-2.69169618940638,1.19839281085285,1,-1.69065929318241,.73248077421585)
  filter(a,1,-2,1,1,-1.99004745483398,.99007225036621)
  const blocks=[],hop=4800,span=Math.min(a.length,4*hop),scale=x instanceof Int16Array?1/32768:1
  let energy=0,mean=0
  for(let i=0;i<a.length;i++){
   energy+=a[i]*a[i]
   if(i>=span)energy-=a[i-span]*a[i-span]
   if(i+1>=span&&(i+1-span)%hop===0){
    const b=energy*scale*scale/span
    if(b>1.17247e-7){blocks.push(b);mean+=b}
   }
  }
  if(!blocks.length)return -140
  let sum=0,cnt=0,gate=.1*mean/blocks.length
  for(const b of blocks)if(b>=gate){sum+=b;cnt++}
  return level(sum/cnt)-.691
 }
 const N=1024,H=N>>1,rev=new Uint16Array(N),win=new Float64Array(N),co=new Float64Array(N),si=new Float64Array(N)
 const edges=[0,2,3,5,7,10,13,17,22,28,35,44,54,65,78,92,107,124,143,164,187,212,240,271,306,345,388,436,489,513]
 const bands=edges.length-1
 for(let i=0;i<N;i++){
  let n=i,j=0
  for(let r=1;r<N;r*=2){j=j*2+(n&1);n>>=1}
  rev[i]=j;win[i]=Math.sin((i+.5)*Math.PI/N)
  co[i]=Math.cos(2*Math.PI*i/N);si[i]=Math.sin(2*Math.PI*i/N)
 }
 function fft(r,m,inv){
  for(let i=1;i<N;i++){
   const j=rev[i]
   if(j<=i)continue
   let v=r[i];r[i]=r[j];r[j]=v;v=m[i];m[i]=m[j];m[j]=v
  }
  for(let d=1;d<N;d*=2){
   const step=N/(d*2)
   for(let i=0;i<N;i+=d*2)for(let j=i,k=0;j<i+d;j++,k+=step){
    const t=j+d,cs=co[k],sn=inv?si[k]:-si[k]
    const u=r[t]*cs-m[t]*sn,v=r[t]*sn+m[t]*cs
    r[t]=r[j]-u;m[t]=m[j]-v;r[j]+=u;m[j]+=v
   }
  }
 }
 function spectrum(a,at,r,m,p){
  const from=Math.max(0,-at),to=Math.min(N,a.length-at)
  m.fill(0);r.fill(0)
  for(let j=from;j<to;j++)r[j]=a[at+j]*win[j]
  fft(r,m,false)
  let energy=0
  for(let b=0;b<bands;b++){
   let sum=0
   for(let j=edges[b];j<edges[b+1];j++)sum+=(r[j]*r[j]+m[j]*m[j])*(j===0||j===H?1:2)
   p[b]=sum*2/(N*N);energy+=p[b]
  }
  return energy
 }
 // Estimate a quiet spectrum from low-energy, non-silent frames in this recording.
 // Do not use a loud sustained vowel as the noise reference.
 function floor(a,r,m,p){
  const frames=[]
  for(let i=0;i+N<=a.length;i+=N){
   let sum=0
   for(let j=i;j<i+N;j++)sum+=a[j]*a[j]
   if(sum/N>1e-11)frames.push({i,power:sum/N})
  }
  frames.sort((x,y)=>x.power-y.power)
  const base=new Float64Array(bands),count=Math.min(140,Math.ceil(frames.length*.1))
  if(!count)return {base,db:-78}
  let sum=0
  for(let j=0;j<count;j++){
   const u=frames[Math.floor(j*frames.length*.1/count)]
   sum+=spectrum(a,u.i,r,m,p)
   for(let k=0;k<bands;k++)base[k]+=p[k]/count
  }
  const db=level(sum/count),scale=Math.min(1,amp(2*(-49-db)))
  for(let b=0;b<bands;b++)base[b]*=scale
  return {base,db:clamp(db,-80,-49)}
 }
 function cleanup(a,c,mix,stats){
  const r=new Float64Array(N),m=new Float64Array(N),p=new Float64Array(bands)
  const {base,db}=floor(a,r,m,p)
  stats.floor=db
  const y=new Float32Array(a.length),gains=new Float64Array(bands).fill(1),desired=new Float64Array(bands)
  // Per-band delayed energy estimates the late field, not direct speech.
  const late=new Float64Array(bands),history=new Float64Array(bands*5)
  let pause=0,quiet=0,breathy=0,delay=0
  for(let at=-H;at<a.length;at+=H){
   const e=spectrum(a,at,r,m,p),dbNow=level(e)
   const lows=p[0]+p[1]*.35
   let hiss=0,body=0
   for(let j=2;j<11;j++)body+=p[j]
   for(let j=15;j<22;j++)hiss+=p[j]
   // Downward expansion has separate attack / release and never closes entirely.
   const pivot=Math.max(-57,Math.min(-42,db+14))
   quiet=dbNow<pivot?quiet+1:0
   const silence=clamp((pivot-dbNow)/10,0,1)*Math.min(quiet/5,1)
   pause+=(silence-pause)*(silence>pause?.20:.95)
   const spit=clamp((level(hiss)-Math.max(-48,level(body)-16))/14,0,1)
   const puff=clamp((level(lows)-Math.max(-37,level(body)-6))/11,0,1)
   const air=clamp((level(hiss)-level(e)+18)/12,0,1)*clamp((-34-dbNow)/8,0,1)*clamp((dbNow+61)/10,0,1)
   breathy+=(air-breathy)*(air>breathy?.105:.48)
   const breath=Math.max(0,breathy-.47)*1.88
   const suppress=mix*c.noise*.21,background=mix*(pause*c.gate*.19+breath*c.breath*.12)
   for(let b=0;b<bands;b++){
    const hz=(edges[b]+edges[b+1]-1)*rate/(2*N)
    const snr=base[b]/(base[b]+p[b]*.67+1e-17)
    const rumble=hz<200?puff*c.plosive*.24*clamp((200-hz)/120,0,1):0
    const sibilance=spit*c.deess*.128*clamp((hz-3600)/1700,0,1)*clamp((13500-hz)/3700,0,1)
    let room=0
    if(c.room){
     const idx=delay*bands+b
     late[b]+=(history[idx]-late[b])*(hz<800?.14:.23)
     history[idx]=p[b]
     const tail=late[b]/(late[b]+p[b]+1e-13)
     // Guard continuous vowels, fast consonants and the very low end.
     room=c.room*.086*clamp((tail-.55)/.43,0,1)*clamp((hz-85)/180,.18,1)
     if(c.precise)room*=clamp((level(late[b])-level(base[b])+4)/14,.2,1)
    }
    desired[b]=amp(-background-suppress*snr-mix*(rumble+sibilance+room))
   }
   delay=(delay+1)%5
   for(let b=0;b<bands;b++){
    const raw=desired[b]*.76+(desired[b-1]??desired[b])*.12+(desired[b+1]??desired[b])*.12
    // Recover quickly when speech emerges from a pause. Blend adjoining bands.
    gains[b]+=(raw-gains[b])*(raw>gains[b]?.86:(puff>.2||spit>.25?.68:.30))
   }
   for(let b=0;b<bands;b++){
    const lo=edges[b],hi=edges[b+1],v=gains[b],l=(v+(gains[b-1]??v))/2,h=(v+(gains[b+1]??v))/2
    for(let j=lo;j<hi;j++){
     const t=(j-lo+.5)/(hi-lo),g=t<.5?l+2*t*(v-l):v+(t*2-1)*(h-v)
     r[j]*=g;m[j]*=g
     if(j&&j<H){r[N-j]=r[j];m[N-j]=-m[j]}
    }
   }
   fft(r,m,true)
   for(let j=Math.max(0,-at);j<Math.min(N,a.length-at);j++)y[at+j]+=r[j]*win[j]/N
  }
  return y
 }
 function compress(a,c,mix){
  const strength=(1-1/c.ratio)*mix,threshold=c.threshold,makeup=Math.max(0,Math.min(3,(-threshold-13)*strength*.5))
  let env=0,last=1
  // A 2.5 ms sidechain with a soft knee. No change in output timing.
  for(let i=0;i<a.length;i+=120){
   const end=Math.min(a.length,i+120)
   let sum=0
   for(let j=i;j<end;j++)sum+=a[j]*a[j]
   const over=level(sum/(end-i))-threshold
   const reduction=(over>4?over:over< -4?0:(over+4)**2/16)*strength
   env+=(reduction-env)*(reduction>env?.235:.019)
   const gain=amp(makeup-env),step=(gain-last)/(end-i)
   for(let j=i;j<end;j++){last+=step;a[j]*=last}
  }
 }
 // The look-ahead only reads future samples. It adds no padding / group delay to the file.
 function finish(a,boost,ceiling,stats,precise=false){
  const pcm=new Int16Array(a.length),q=new Int32Array(256)
  // Catch inter-sample overshoots with a four-phase cubic estimate.
  let detector=a
  if(precise&&ceiling<1){
   detector=new Float32Array(a.length)
   for(let i=0;i<a.length;i++){
    const v=a[i],u=a[i-1]??v,w=a[i+1]??v,z=a[i+2]??w
    let top=Math.abs(v)
    const c1=.5*(w-u),c2=u-2.5*v+2*w-.5*z,c3=.5*(z-u)+1.5*(v-w)
    for(let f=.25;f<1;f+=.25)top=Math.max(top,Math.abs(v+f*(c1+f*(c2+f*c3))))
    detector[i]=top
   }
  }
  let head=0,end=0,gain=1,lowest=1,peak=0
  for(let i=0,j=0;i<a.length;i++){
   if(ceiling<1){
    while(head<end&&q[head&255]<i)head++
    for(;j<Math.min(a.length,i+241);j++){
     const u=Math.abs(detector[j])
     while(head<end&&Math.abs(detector[q[(end-1)&255]])<=u)end--
     q[(end++)&255]=j
    }
    const max=Math.abs(detector[q[head&255]])*boost,need=max>ceiling?ceiling/max:1
    gain+=(need-gain)*(need<gain?.036:.00024)
    lowest=Math.min(lowest,gain)
   }
   const x=a[i]*boost*gain
   const v=Math.round(clamp(x,-ceiling,ceiling)*32768)
   pcm[i]=clamp(v,-32768,32767);peak=Math.max(peak,Math.abs(pcm[i]))
  }
  stats.peak=level((peak/32768)**2);stats.protection=-level(lowest**2)
  return pcm
 }
 // Repair only isolated, short outliers. A sustained or voiced transient is
 // left alone, including the leading edge of an ordinary plosive.
 function declick(a,strength){
  let count=0
  for(let i=16;i<a.length-17;i++){
   const d=a[i]-a[i-1],e=a[i]-a[i+1]
   if(d*e<=0||Math.min(Math.abs(d),Math.abs(e))<.012)continue
   let context=.001
   for(let j=1;j<=14;j++)context=Math.max(context,Math.abs(a[i-j]-a[i-j-1]),Math.abs(a[i+j]-a[i+j+1]))
   const ratio=Math.min(Math.abs(d),Math.abs(e))/context
   if(ratio<5.5||Math.abs(a[i-1]-a[i+1])>2*context)continue
   a[i]+=((a[i-1]+a[i+1])*.5-a[i])*clamp((ratio-5)/5,0,1)*strength
   count++;i+=2
  }
  return count
 }
 function render(raw,c){
  const stats={},mix=c.strength/100
  if(!mix||c.preset==='raw'||!raw.length)return {pcm:raw,stats}
  const inputGain=c.inputGain||1
  let a=Float32Array.from(raw,s=>s*inputGain/32768)
  if(c.click)stats.clicks=declick(a,c.click*.01)
  if(c.hp)eq(a,'hp',c.hp*Math.min(1,2*mix),0,.707)
  if(c.noise||c.plosive||c.deess||c.gate||c.breath||c.room)a=cleanup(a,c,mix,stats)
  // The 48 kHz speech chain leaves the pitch, cut points and length untouched.
  eq(a,'peak',158,mix*c.body*.048,.86)
  eq(a,'peak',262,mix*c.warm*.030,.8)
  eq(a,'peak',485,-mix*c.mud*.070,1.02)
  eq(a,'peak',1280,mix*c.near*.032,.82)
  eq(a,'peak',2860,mix*c.clear*.068,.85)
  eq(a,'shelf',4860,mix*c.bright*.079)
  eq(a,'shelf',9800,mix*c.air*.052)
  if(c.comp)compress(a,c,mix)
  const before=loudness(a)
  // Never normalize silence, an unplugged mic, or a quiet tail up to speech level.
  const correction=c.match&&before> -45?clamp(c.target-before,-9,8)*Math.min(1,mix*1.65)*(c.levelMix??1):0
  stats.change=correction+mix*c.trim
  const ceiling=c.limit?amp(c.ceiling):1
  let pcm=finish(a,amp(stats.change),ceiling,stats,c.precise)
  stats.lufs=loudness(pcm)
  // Recheck the level after peak protection without driving the limiter into sustained clipping.
  if(c.match&&c.limit&&correction!==0&&stats.protection>0&&stats.protection<7){
   const loss=before+stats.change-stats.lufs
   if(loss>.15&&loss<1.6){
    stats.change+=Math.min(.8,loss)
    pcm=finish(a,amp(stats.change),ceiling,stats,c.precise)
    stats.lufs=loudness(pcm)
   }
  }
  return {pcm,stats}
 }
 return {render,loudness}
}
