// Overrides use the immutable source id / version key. Changing the selected take
// never copies settings. The legacy master only bypasses the legacy mixer.
const voiceFields={
 strength:['美化强度',0,100,1,'%'],noise:['智能降噪',0,100,1,'%'],clear:['人声清晰',-60,100,1,'%'],
 body:['声音厚度',-60,100,1,'%'],warm:['温暖度',-60,100,1,'%'],deess:['齿音抑制',0,100,1,'%'],
 bright:['明亮度',-60,100,1,'%'],air:['空气感',-60,100,1,'%'],near:['贴耳感',-60,100,1,'%'],
 mud:['去浑浊',0,100,1,'%'],hp:['低频过滤',0,130,1,' Hz'],plosive:['喷麦抑制',0,100,1,'%'],
 gate:['停顿降噪',0,100,1,'%'],breath:['呼吸弱化',0,100,1,'%'],
 threshold:['压缩阈值',-36,-8,1,' dB'],ratio:['压缩比',1,5,.05,'∶1'],target:['目标响度',-26,-14,.5,' LUFS'],
 trim:['输出增益',-10,6,.5,' dB'],ceiling:['峰值上限',-6,-.5,.1,' dB']
}
function cleanVoice(c){
 const v=voicePreset(c?.preset)
 if(!c)return v
 for(const [key,[,lo,hi]] of Object.entries(voiceFields))if(Number.isFinite(c[key]))v[key]=clamp(c[key],lo,hi)
 for(const key of ['limit','comp','match'])if(typeof c[key]==='boolean')v[key]=c[key]
 if(c.preset==='custom'){v.preset='custom';v.name=String(c.name||'自定义').slice(0,22)}
 return v
}
function voiceName(c){return c?.name||VOICE_STYLES[c?.preset]?.[0]||'原声直出'}
function voiceActive(c){return !!c&&c.strength>0&&c.preset!=='raw'}
function voiceSettings(v,ignoreMaster=false){
 if(fixedSource(versionSource(v)))return null
 const fx=pr.voiceFx
 if(!ignoreMaster&&fx?.on===false)return null
 const c=fx?.takes?.[v?.key]||fx?.sources?.[v?.src]||fx?.project||null
 return c?cleanVoice(c):null
}
function assignVoice(scope,src,v,config){
 const fx=pr.voiceFx??={on:true}
 const c=config&&cleanVoice(config)
 if(scope==='project'){if(c)fx.project=c;else delete fx.project;return}
 const key=scope==='take'?v?.key:src?.id
 if(!key)throw Error('请选择有录音的范围')
 const map=scope==='take'?(fx.takes??={}):(fx.sources??={})
 if(c)map[key]=c;else delete map[key]
}
function voiceStatus(){
 const b=$('voiceQuick')
 if(!b||!pr)return
 const profile=currentMic(),on=micActive(profile)
 const name=voiceName(profile.v).replace('是暄·','')
 b.lastElementChild.textContent=on?name:'原声直录'
 b.classList.toggle('on',on)
 b.title='麦克风效果 · '+(on?name+' · '+micQuality[profile.quality]+' · '+micTechnique(profile):'已关闭')+' · 只影响之后的录音'
 b.setAttribute('aria-label',b.title)
 b.disabled=!!(session||preparing||busy)
 statusCapture()
}
// Render at source coordinates before cutting. Version previews and export use
// the same samples even when a cut is moved. Only local, bounded RAM is used.
const voiceCache=new Map()
let voiceBytes=0
function rememberVoice(key,data){
 if(data.byteLength>72*1024*1024)return data
 if(voiceCache.has(key))voiceBytes-=voiceCache.get(key).byteLength
 voiceCache.delete(key);voiceCache.set(key,data);voiceBytes+=data.byteLength
 while(voiceBytes>84*1024*1024){
  const oldest=voiceCache.keys().next().value
  voiceBytes-=voiceCache.get(oldest).byteLength;voiceCache.delete(oldest)
 }
 return data
}
function cachedVoice(key){
 const val=voiceCache.get(key)
 if(val){voiceCache.delete(key);voiceCache.set(key,val)}
 return val
}
function voiceJob(raw,c,signal){
 signal?.throwIfAborted()
 const code='const voice=('+createVoiceDSP.toString()+')();onmessage=e=>{try{const {raw,c}=e.data,r=voice.render(raw,c);postMessage(r,[r.pcm.buffer])}catch(error){postMessage({error:error.message})}}'
 if(typeof Worker==='undefined')return Promise.resolve(createVoiceDSP().render(raw,c))
 const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
 return new Promise((resolve,reject)=>{
  let worker
  const cleanup=()=>{worker?.terminate();URL.revokeObjectURL(url);signal?.removeEventListener('abort',cancel)}
  const cancel=()=>{cleanup();reject(new DOMException('已取消','AbortError'))}
  try{
   worker=new Worker(url)
   worker.onerror=e=>{cleanup();reject(Error('声音处理失败，请重试。'+(e.message||'')))}
   worker.onmessage=e=>{cleanup();if(e.data.error)reject(Error(e.data.error));else resolve(e.data)}
   signal?.addEventListener('abort',cancel,{once:true})
   const copy=raw.slice()
   worker.postMessage({raw:copy,c},[copy.buffer])
  }catch(e){cleanup();reject(e)}
 })
}
async function voiceRawBlock(src,lo,hi,signal){
 signal?.throwIfAborted()
 const key='raw|'+src.id+'|'+lo+'|'+hi
 const cache=cachedVoice(key)
 if(cache)return cache
 const data=await readSamples(src.id,lo,hi-lo,signal)
 signal?.throwIfAborted()
 if(data.length!==hi-lo)throw Error('原声长度与文稿记录不一致，请检查录音。')
 return rememberVoice(key,data)
}
// Long sources use independent, overlapping analysis windows with deterministic
// crossfades. Mono material shorter than three minutes uses one uninterrupted pass.
const voiceSpan=180*SR,voiceOverlap=Math.round(.15*SR)
async function voiceRange(src,lo,hi,settings,signal){
 signal?.throwIfAborted()
 if(lo<0||hi>src.length||hi<lo)throw Error('选区超出录音范围')
 if(!voiceActive(settings))return readSamples(src.id,lo,hi-lo,signal)
 const out=new Int16Array(hi-lo),config=cleanVoice(settings),identity=JSON.stringify(config)
 const span=voiceSpan,cross=voiceOverlap
 for(let idx=Math.max(0,Math.floor((lo-cross)/span));idx*span<hi;idx++){
  const start=idx*span,stop=Math.min(src.length,start+span)
  const from=Math.max(lo,start),to=Math.min(hi,stop+cross,src.length)
  if(to<=from)continue
  const pad=Math.round(.8*SR),L=Math.max(0,start-pad),R=Math.min(src.length,stop+cross+pad)
  const key=src.id+'|'+L+'|'+R+'|'+identity
  let pcm=cachedVoice(key)
  if(!pcm){
   const raw=await voiceRawBlock(src,L,R,signal)
   const r=await voiceJob(raw,config,signal)
   signal?.throwIfAborted()
   if(r.pcm.length!==R-L)throw Error('美化后时长异常，已停止处理。')
   pcm=rememberVoice(key,r.pcm)
  }
  let n=from
  if(idx>0)for(;n<Math.min(to,start+cross);n++){
   const f=.5-.5*Math.cos(Math.PI*(n-start)/cross)
   out[n-lo]=Math.round((1-f)*out[n-lo]+f*pcm[n-L])
  }
  if(n<to)out.set(pcm.subarray(n-L,to-L),n-lo)
 }
 return out
}
function voiceRead(v,signal,mode='active'){
 const built=mode==='raw'?null:baked(versionSource(v))
 if(built)return readSamples(built,v.start,v.end-v.start,signal)
 const c=mode==='raw'?null:voiceSettings(v)
 if(!voiceActive(c))return readSamples(v.src,v.start,v.end-v.start,signal)
 return voiceRange(sourceOf(v),v.start,v.end,c,signal)
}
function voiceBoundary(l,r,mode){
 if(!l||!r)return false
 if(l.src!==r.src||l.end!==r.start)return true
 if(mode==='raw')return false
 const a=voiceSettings(l),b=voiceSettings(r)
 return (voiceActive(a)||voiceActive(b))&&JSON.stringify(a)!==JSON.stringify(b)
}
