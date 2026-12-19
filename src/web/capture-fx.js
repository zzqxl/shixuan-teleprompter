// A microphone preset is captured at the start of each recording. A finished
// file is NEVER processed at playback. Old, editable 1.4 mixes stay independent.
let hasLocalAI=false
const micQuality={fast:'快速',high:'高质量',max:'极致'}
const micModules=[
 ['noise','AI 人声降噪','压低风扇、电流和键盘等背景声','noise','AudioLines'],
 ['room','房间去混响','收短房间反射的拖尾，保留字尾','room','Waves'],
 ['studio','录音棚音效','调整厚度、清晰度与明亮度','strength','MicVocal'],
 ['clean','人声杂音抑制','柔化齿音、喷麦、口水声和呼吸','cleanup','WandSparkles'],
 ['level','智能响度','稳定轻重音，限制突发峰值','level','Gauge']
]
function micPreset(name='natural'){
 const v=voicePreset(name)
 return {on:v.preset!=='raw',quality:hasLocalAI?'max':'fast',v:{...v,breath:v.breath||21},
  modules:{noise:true,room:true,studio:true,clean:true,level:true},room:21,cleanup:65,level:85,click:45}
}
function microphoneProfile(value){
 const base=micPreset(),v=cleanVoice(value?.v||prefs?.voiceNext||base.v)
 const c={...base,v,on:value?.on??(v.preset!=='raw')}
 for(const [k] of micModules)if(typeof value?.modules?.[k]==='boolean')c.modules[k]=value.modules[k]
 for(const key of ['room','cleanup','level','click'])if(Number.isFinite(value?.[key]))c[key]=clamp(value[key],0,100)
 if(Object.hasOwn(micQuality,value?.quality))c.quality=value.quality
 if(!isNative)c.quality='fast'
 if(value?.presetId)c.presetId=String(value.presetId)
 if(v.preset==='raw')c.v=base.v
 return c
}
function currentMic(){
 const c=microphoneProfile(prefs.micFx)
 if(!hasLocalAI)c.quality='fast'
 return c
}
function fxStrength(c,key){return c.v[key]??c[key]}
function micActive(c){return c.on&&micModules.some(([id,,,key])=>c.modules[id]&&fxStrength(c,key)>0)}
function shouldFilter(c){return c.on&&c.quality!=='fast'&&c.modules.noise&&c.v.noise>0}
function micTechnique(c){
 return !micActive(c)?'原声直录':shouldFilter(c)?'DeepFilterNet3 · CPU + DSP':'本地 DSP'
}
function captureParams(profile){
 const p=profile,m=p.modules,c={...p.v},ai=shouldFilter(p)
 const tone=m.studio?c.strength/100:0,clean=m.clean?p.cleanup/65:0,loud=m.level?p.level/85:0
 for(const key of ['clear','body','warm','bright','air','near','mud'])c[key]*=tone
 c.hp*=Math.min(tone*2,1)
 for(const key of ['deess','plosive','breath'])c[key]*=clean*.75
 c.click=Math.min(100,p.click*clean)
 c.gate=m.noise?c.gate*Math.min(1,c.noise/40)*(ai?.38:.75):0
 c.noise=m.noise?c.noise*(ai?.045:.82):0
 c.room=m.room?p.room:0
 c.ratio=1+(c.ratio-1)*loud*.78
 c.levelMix=Math.min(1,loud)
 c.comp&&=!!loud;c.match&&=!!loud;c.limit&&=!!loud;c.trim*=Math.min(1,loud)
 c.strength=100;c.precise=p.quality==='max'
 return c
}
async function enhanceBlock(src,from,to,profile,signal,stage=()=>{}){
 signal.throwIfAborted()
 const params=captureParams(profile),n=to-from
 let input
 if(shouldFilter(profile)){
  if(!hasLocalAI)throw Error('本地 AI 降噪不可用，请改用快速模式或选用原声。')
  stage('AI 降噪')
  const id=uid(),db=Math.round(1+profile.v.noise*.33)
  const release=()=>call('filterRelease',{id}).catch(()=>{})
  signal.addEventListener('abort',release,{once:true})
  try{
   const result=await call('filterRun',{id,raw:src.id,from,count:n,db,
    ...(src.probe?{pcm:b64(new Uint8Array(src.probe.buffer,src.probe.byteOffset+2*from,n*2))}:{})})
   signal.throwIfAborted()
   if(result.samples!==n)throw Error('降噪长度不一致')
   input=new Int16Array(n)
   for(let k=0;k<n;k+=240000){
    signal.throwIfAborted()
    const count=Math.min(240000,n-k)
    const part=unbase(await call('filterRead',{id,from:k,count}))
    if(part.length!==count*2)throw Error('降噪输出不完整')
    input.set(new Int16Array(part.buffer),k)
   }
   params.inputGain=result.gain
  }finally{signal.removeEventListener('abort',release);await release()}
 }else{
  stage('读取原声')
  input=src.probe?src.probe.slice(from,to):await readSamples(src.id,from,n,signal)
 }
 signal.throwIfAborted()
 if(input.length!==n)throw Error('录音长度不一致')
 stage(profile.modules.room&&profile.room?'去混响与调音':'人声调音')
 const out=await voiceJob(input,params,signal)
 if(out.pcm.length!==n)throw Error('处理后长度异常')
 return out
}
async function renderClip(src,lo,hi,c,signal){
 if(!micActive(c))return null
 return (await enhanceBlock(src,lo,hi,c,signal)).pcm
}
function fixedSource(s){return !!(s?.mic||s?.render||s?.useRaw)}
function baked(s){return s?.render&&!s.useRaw?s.render.id:null}
function activeSound(v){return !!baked(versionSource(v))||voiceActive(voiceSettings(v))}
function outputPath(s){return baked(s)?s.render.path||s.render.id:s.path||s.id}
function newSerial(p,s){
 p.recordSeq=Math.max(p.recordSeq||0,p.sources.length,...p.sources.map(x=>x.serial||0))+1
 s.serial=p.recordSeq
}
function nextVersion(p,i){
 const serials=p.versionSeq??={},arr=p.versions[i]||[]
 return serials[i]=Math.max(serials[i]||0,arr.length,...arr.map(x=>x.serial||0))+1
}
function recordNumber(s){return s?.serial||pr.sources.indexOf(s)+1}
function versionNumber(i,v){return v?.serial||options(i).indexOf(v)+1}
function finalizeWaiting(p,s){
 const items=s.waiting||[]
 let chosen=0
 for(const {i,v,auto} of items){
  const arr=p.versions[i]??=[]
  if(arr.some(x=>x.key===v.key))continue
  arr.push(v);arr.sort((a,b)=>(a.serial||0)-(b.serial||0))
  if(auto&&!v.partial&&!p.chosen[i]){p.chosen[i]=v.key;chosen++}
 }
 delete s.waiting
 return {chosen,total:items.length}
}
function rawDescription(p,s){
 return {id:s.id,project:p.id,when:s.when,device:s.device,autoGain:s.autoGain,rate:SR,samples:s.length,
  mic:s.mic,format:'PCM16 mono',clips:s.clips||0}
}
async function saveRawNote(p,s){
 if(engine)await call('rawNote',rawDescription(p,s))
}
const captureJobs=[],processing=new Map()
let captureDraining=false
function pendingSources(p=pr){return p.sources.filter(s=>s.job&&!s.job.error)}
function renderText(s){
 const progress=processing.get(s.id)
 return progress?.stage||(s.job?.error?'优化失败':s.job?'排队中':baked(s)?voiceName(s.render.config.v):'原声')
}
function statusCapture(){
 if(!pr)return
 const b=$('fxProgress')
 if(b){
  const live=pendingSources(),failed=pr.sources.filter(s=>s.job?.error)
  b.hidden=!(live.length||failed.length)
  if(!b.hidden){
   b.textContent=live.length?renderText(live[0])+(live.length>1?' · '+live.length+' 条':''):'优化失败 · '+failed.length+' 条'
   b.title='打开录音与选版查看进度';b.disabled=!!(busy||session||preparing)
   b.classList.toggle('failed',!live.length)
  }
 }
 for(const el of $$('[data-job-label]')){
  const s=pr.sources.find(x=>x.id===el.dataset.jobLabel)
  if(s?.job)el.textContent=renderText(s)
 }
}
function updateCapture(p,s,done=null){
 if(pr!==p)return
 statusCapture()
 if(done){
  if(!session&&!preparing&&!review){nav();paint(false,lastHighlight)}
  showSession()
  if(typeof refreshOpenSources==='function')refreshOpenSources()
 }
}
async function buildCapture(p,s,job,signal,stage){
 const result=uid(),config=job.config,stats=[],t0=performance.now(),blobs=[]
 let wrote=0,started=false,prior=null
 try{
  if(engine){
   await call('renderOpen',{id:result,raw:s.id,samples:s.length})
   started=true
  }
  // Bound peak memory on long reads. The overlap is rendered on both sides
  // with context, then crossfaded once in the original sample coordinates.
  for(let start=0;start<s.length;start+=voiceSpan){
   signal.throwIfAborted()
   const end=Math.min(start+voiceSpan,s.length),hi=Math.min(s.length,end+voiceOverlap)
   const lo=Math.max(0,start-S(.9)),to=Math.min(s.length,hi+S(.9))
   const mark=msg=>stage(msg+(s.length>voiceSpan?' '+(1+Math.floor(start/voiceSpan))+'/'+Math.ceil(s.length/voiceSpan):''))
   const out=await enhanceBlock(s,lo,to,config,signal,mark)
   signal.throwIfAborted()
   stats.push(out.stats)
   const pcm=out.pcm.subarray(start-lo,end-lo)
   if(prior)for(let j=0;j<Math.min(prior.length,pcm.length);j++){
    const f=.5-.5*Math.cos(Math.PI*j/prior.length)
    pcm[j]=Math.round((1-f)*prior[j]+f*pcm[j])
   }
   prior=out.pcm.slice(end-lo,hi-lo)
   mark('保存优化录音')
   if(engine){
    const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength)
    for(let off=0;off<bytes.length;off+=384000){
     signal.throwIfAborted()
     await call('renderWrite',{id:result,pcm:b64(bytes.subarray(off,off+384000))})
    }
   }else blobs.push(pcm.slice())
   wrote+=pcm.length
  }
  signal.throwIfAborted()
  if(wrote!==s.length||!p.sources.includes(s)||s.job!==job)throw Error('音频记录已变化')
  const render={id:result,raw:s.id,config,device:s.device,project:p.id,rate:SR,samples:wrote,stats,
   app:'1.5.0',engine:micTechnique(config),when:Date.now(),elapsed:Math.round(performance.now()-t0)}
  if(engine){
   const saved=await call('renderEnd',render)
   started=false
   if(saved.samples!==s.length)throw Error('写入长度不一致')
   render.path=saved.name
  }else{
   const header=new Uint8Array(44)
   header.set(new Uint8Array(await wave(new Int16Array(0)).arrayBuffer()))
   const view=new DataView(header.buffer)
   view.setUint32(4,wrote*2+36,true);view.setUint32(40,wrote*2,true)
   await keepWeb(result,new Blob([header,...blobs],{type:'audio/wav'}),true)
  }
  return render
 }finally{
  if(started)await call('renderAbort',{id:result}).catch(()=>{})
 }
}
function enqueueCapture(p,s,after=null){
 if(!s.job||s.job.error||processing.has(s.id)||captureJobs.some(x=>x.s===s))return
 captureJobs.push({p,s,job:s.job,after})
 updateCapture(p,s)
 if(!captureDraining)queueMicrotask(drainCaptures)
}
async function drainCaptures(){
 if(captureDraining)return
 captureDraining=true
 try{
  while(captureJobs.length){
   const {p,s,job,after}=captureJobs.shift()
   if(!state.projects.includes(p)||!p.sources.includes(s)||s.job!==job)continue
   const controller=new AbortController(),info={controller,stage:'准备优化'}
   processing.set(s.id,info)
   const stage=msg=>{info.stage=msg;updateCapture(p,s)}
   let msg,completed=false
   try{
    const render=await buildCapture(p,s,job,controller.signal,stage)
    if(!p.sources.includes(s)||s.job!==job)continue
    if(s.render)(s.retired??=[]).push(s.render.id)
    const wasStaged=!!s.waiting
    s.render=render;delete s.useRaw;delete s.job
    const {total,chosen}=finalizeWaiting(p,s)
    msg='录音 '+pad(s.serial||p.sources.indexOf(s)+1)+' 已优化'+(wasStaged?' · '+total+' 句入轨 · '+chosen+' 句新选用':' · 已保留选版和切点')
    completed=true
   }catch(e){
    if(s.job!==job||!p.sources.includes(s))continue
    job.error=e.message||'处理未完成'
    msg='优化失败，已保留'+(s.render?'上次音轨':'原声')+'。在「录音与选版」中重试。'
   }finally{processing.delete(s.id)}
   await flush()
   updateCapture(p,s,true)
   if(pr===p&&!busy&&!session&&!preparing&&!review&&!$('modal').open&&!writeFail){
    if(completed&&after&&pr.index===after.i&&p.sources.at(-1)===s&&!playback)showTake(after.i,after.key)
    else notify(msg,4900)
   }
  }
 }finally{captureDraining=false;statusCapture()}
}
function resumeCaptures(){
 for(const p of state.projects)for(const s of p.sources)if(s.job&&!s.job.error)enqueueCapture(p,s)
 statusCapture()
}
async function restartCapture(s,config,view){
 if(!pr.sources.includes(s)||s.job&&!s.job.error||processing.has(s.id))return
 if(!micActive(config))return notify('请先打开麦克风效果，或直接用原声。')
 const p=pr
 stopPlay()
 s.job={config:microphoneProfile(config)}
 await flush()
 if(!writeFail)enqueueCapture(p,s)
 else s.job.error='保存任务失败'
 if(p===pr)presentChoices(view)
}
async function bypassCapture(s,view,raw=true){
 if(!pr.sources.includes(s)||processing.has(s.id)||s.job&&!s.job.error)return
 stopPlay()
 if(raw){s.useRaw=true;delete s.job;finalizeWaiting(pr,s)}
 else if(s.render)delete s.useRaw
 refreshChoices();statusCapture();presentChoices(view)
}
function exportBlocked(){
 return pr.sources.some(s=>s.waiting&&s.job)
}
