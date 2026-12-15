/* Incremental, local sentence alignment. The recognizer is never the script. */
function voiceAlignerFactory(pinyin) {
const digits='零一二三四五六七八九'
function readNumber(s){
 if(s.length>4||s[0]==='0')return s.split('').map(c=>digits[+c]).join('')
 let out='',pad=false
 for(let j=0;j<s.length;j++){
   let n=+s[j],q=s.length-j-1
   if(n===0){pad=out.length>0;continue}
   if(pad)out+='零';pad=false
   if(!(n===1&&q===1&&!out))out+=digits[n]
   out+=['','十','百','千'][q]
 }
 return out
}
function key(s){
 return (s||'').normalize('NFKC').toLowerCase().replace(/hello/gi,'哈喽').replace(/vip/gi,'贵宾').replace(/ai/gi,'ai').replace(/[0-9]+/g,readNumber).replace(/[^a-z0-9\u3400-\u9fff]/g,'').replace(/两/g,'二')
}
function sound(c){const code=c.charCodeAt(0)-0x4e00;return (code>=0&&code<pinyin.length)?pinyin[code]:c}
function encode(s){
 let plain=key(s),indices=[],raw=0
 for(const x of s){raw+=x.length;const p=key(s.slice(0,raw)).length;indices.length=Math.min(indices.length,p);while(indices.length<p)indices.push(raw)}
 if(indices.length)indices[indices.length-1]=s.length
 return {plain,indices}
}
function tokensOf(x){
 const toks=x.tokens||[],times=x.times||[],chars=[],ts=[],shift=x.offset??(x.segment||0)*32
 const push=(c,t)=>{for(const a of key(c)){chars.push(a);ts.push(t)}}
 let bytes=[],from=0
 const flush=()=>{if(bytes.length){push(new TextDecoder().decode(new Uint8Array(bytes)),from);bytes=[]}}
 for(let i=0;i<toks.length;i++){
  let u=toks[i],q=times[i]+shift,hex=/^<0x([0-9a-f]{2})>$/i.exec(u)
  if(hex){if(!bytes.length)from=q;bytes.push(parseInt(hex[1],16));continue}
  flush();push(u,q)
 }
 flush()
 const text=key(x.text)
 if(text!==chars.join('')){
  const arr=Array.from(text)
  return {chars:arr,ts:arr.map((_,i)=>ts[Math.floor(i*ts.length/Math.max(1,arr.length))]??x.t??0)}
 }
 return {chars,ts}
}
function findBest(seq,spoken,ts,cursor,start,limit){
 const lo=Math.max(start,cursor-55),hi=Math.min(limit,cursor+47)
 if(hi<=lo||spoken.length===0)return
 const ref=seq.slice(lo,hi)
 const A=spoken,B=ref,m=A.length,n=B.length,w=n+1,dp=new Float32Array((m+1)*w),dirs=new Uint8Array(dp.length)
 for(let i=1;i<=m;i++){
  const c=A[i-1],p=sound(c)
  for(let j=1;j<=n;j++){
   const k=i*w+j
   let other=B[j-1],v=dp[k-w-1]+(c===other?2.7:p===sound(other)?1.9:-1.5),d=1
   if(dp[k-w]-1.82>v){v=dp[k-w]-1.82;d=2}
   if(dp[k-1]-1.84>v){v=dp[k-1]-1.84;d=3}
   if(v>0){dp[k]=v;dirs[k]=d}
  }
 }
 let best=0,ix=0
 for(let j=1;j<=n;j++){
  const dist=(lo+j-cursor)
  let v=dp[m*w+j]-Math.min(45,Math.abs(dist-1))*.19-(dist>9?(dist-9)*.27:0)
  if(v>best){best=v;ix=j}
 }
 if(!ix)return
 let i=m,j=ix,links=[],exact=0,trailing=0
 while(i&&j&&dirs[i*w+j]){
  const d=dirs[i*w+j]
  if(d===1){
   const ok=sound(A[i-1])===sound(B[j-1])
   if(ok){exact++;links.push([lo+j-1,ts[i-1]])}
   else if(!exact)trailing++
   i--;j--
  }else if(d===2)i--
  else j--
 }
 let end=lo+ix
 if(trailing>1)end=links.length?links[0][0]+1:cursor
 let step=end-cursor
 if(exact===0||!links.length||step>Math.max(10,exact*2+3))return
 if(exact===1&&(step>2||end!==cursor+1||A[m-1]!==seq[cursor]))return
 if(step>4&&(exact<3||best<4.8))return
 if(links[0][0]<cursor-1||end<cursor)return
 return {end,links,score:best,exact}
}
class Follower{
 constructor(lines,start=0,one=false){
   this.catalog=lines.map(l=>encode(typeof l==='string'?l:l.text))
   this.starts=[0]
   for(const q of this.catalog)this.starts.push(this.starts.at(-1)+q.plain.length)
   this.flat=this.catalog.map(q=>q.plain).join('')
   this.reset(start,one)
 }
 reset(index,one=false){
   this.base=index;this.one=one;this.idx=index;this.floor=this.starts[index];this.cur=this.floor
   this.limit=one?this.starts[index+1]:this.flat.length;this.map=new Map();this.segment=-1
   this.prior={chars:[],ts:[]};this.latest={chars:[],ts:[]};this.final=false;this.changes=[]
 }
 consume(ev){
  const seg=ev.segment||0
  if(seg<this.segment)return null
  if(seg!==this.segment){this.prior=this.latest;this.segment=seg}
  const u=tokensOf(ev)
  const a=this.latest={chars:this.prior.chars.concat(u.chars).slice(-35),ts:this.prior.ts.concat(u.ts).slice(-35)}
  const hit=findBest(this.flat,a.chars,a.ts,this.cur,this.floor,this.limit)
  if(!hit)return null
  let previous=this.cur
  if(hit.end<previous)return null
  if(hit.end===previous&&this.final)return null
  for(const [k,t] of hit.links){
   if(Number.isFinite(t)&&!this.map.has(k))this.map.set(k,t)
  }
  this.cur=Math.max(this.cur,hit.end)
  const old=this.idx
  while(!this.one&&this.idx<this.catalog.length-1&&this.cur>=this.starts[this.idx+1])this.idx++
  const q=this.catalog[this.idx],count=this.cur-this.starts[this.idx]
  this.final=this.cur>=this.limit
  if(this.idx!==old)this.changes.push({ix:this.idx,t:ev.t})
  return {idx:this.idx,count,letter:count<=0?0:(q.indices[Math.min(q.indices.length,count)-1]||0),progress:count/Math.max(1,q.plain.length),finished:this.final,changed:this.idx!==old}
 }
 boundary(index,est){
  const k=this.starts[index]
  let before=null,after=null
  for(let i=0;i<9;i++){
    if(before===null&&this.map.has(k-1-i))before=this.map.get(k-1-i)+i*.156
    if(after===null&&this.map.has(k+i))after=this.map.get(k+i)-i*.156
  }
  if(before!==null&&after!==null&&after>=before-.1)return (before+after)/2-.122
  if(after!==null)return after-.21
  if(before!==null)return before-.04
  return est-.42
 }
}
function lowCut(samples,hz,center,lo=0,hi=samples.length/hz){
 const dur=samples.length/hz
 const ideal=Math.min(hi,Math.max(lo,center))
 let win=Math.floor(.012*hz),best=Infinity,top=ideal
 // Minimise short-time energy with a soft preference for the expected break.
 for(let t=Math.max(lo,ideal-.235);t<Math.min(hi,ideal+.236);t+=.002){
   const m=Math.round(t*hz)
   let power=0
   for(let j=Math.max(0,m-win);j<Math.min(samples.length,m+win);j+=4)power+=samples[j]*samples[j]
   const val=10*Math.log10(power/(win*.5)+.2)+Math.abs(ideal-t)*52
   if(val<best){best=val;top=t}
 }
 let k=Math.round(top*hz),d=Math.round(.004*hz)
 for(let i=0;i<d;i++){
  if(samples[k+i-1]*samples[k+i]<=0)return Math.max(0,Math.min(dur,(k+i)/hz))
  if(samples[k-i-1]*samples[k-i]<=0)return Math.max(0,Math.min(dur,(k-i)/hz))
 }
 return top
}
return {Follower,key,lowCut,encode,tokensOf}
}
if(typeof module!=='undefined'&&module.exports)module.exports=voiceAlignerFactory
