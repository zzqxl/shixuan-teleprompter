const SR=48000,S=n=>Math.round(n*SR)
const capJS="class VoiceInput extends AudioWorkletProcessor{constructor(){super();this.buf=new Int16Array(2400);this.n=0;this.on=false;this.port.onmessage=({data:d})=>{if(!d.gate)this.send();this.on=!!d.gate;this.port.postMessage({ack:d.id})}}send(){if(!this.n)return;let b=this.buf.slice(0,this.n);this.port.postMessage({pcm:b},[b.buffer]);this.n=0}process(x){let v=x[0]?.[0];if(v&&this.on)for(let q of v){this.buf[this.n++]=Math.max(-32768,Math.min(32767,Math.round(q*32768)));if(this.n===this.buf.length)this.send()}return true}}registerProcessor('xuan-input',VoiceInput)"
let devices=[],testInput=null,epochCounter=0,previewUrl='',meterLevel=0
let inputState={native:null,web:[],hidden:true,primary:'',error:''},inputScan=0,onInputsChanged=null
const winInput=id=>!!id&&id.startsWith('win:')
const audioKey=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,'').replace(/\s+/g,'').trim()
const endpointName=s=>audioKey(s).replace(/^(?:麦克风|话筒|microphone|linein|线路输入|阵列麦克风|麦克风阵列|microphonearray)\((.*)\)$/i,'$1')
function uniqueInput(items,label){
 for(const norm of [audioKey,endpointName]){
  const key=norm(label)
  if(!key)continue
  const matches=items.filter(x=>norm(x.label)===key)
  if(matches.length===1)return matches[0]
  if(matches.length>1)return null
 }
 return null
}
async function browserInputs(){
 if(!navigator.mediaDevices?.enumerateDevices)throw Error('当前环境无法读取麦克风列表')
 return (await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='audioinput')
}
function usableInputs(items){
 const seen=new Set()
 return items.filter(d=>{
  if(!d.deviceId||d.deviceId==='default'||d.deviceId==='communications'||seen.has(d.deviceId))return false
  seen.add(d.deviceId);return true
 })
}
async function deviceList(){
 const seq=++inputScan
 const [b,w]=await Promise.allSettled([browserInputs(),isNative?call('microphones'):Promise.resolve(null)])
 if(seq!==inputScan)return devices
 const all=b.status==='fulfilled'?b.value:[]
 const native=w.status==='fulfilled'&&Array.isArray(w.value)?w.value:null
 const web=usableInputs(all)
 const hidden=!web.some(d=>d.label)
 const primary=native?.find(d=>d.isDefault)?.label||all.find(d=>d.deviceId==='default')?.label?.replace(/^(默认值?|Default)\s*[-–—]\s*/i,'')||''
 const error=b.status==='rejected'&&!native?.length?audioMessage(b.reason):''
 inputState={native,web,hidden,primary,error}
 const list=[]
 const comm=native?.find(d=>d.isCommunications)?.label||all.find(d=>d.deviceId==='communications')?.label?.replace(/^(通信|Communications)\s*[-–—]\s*/i,'')||''
 if(comm||prefs.mic==='communications'){
   const backup=prefs.mic==='communications'?prefs.micLabel?.replace(/^(通信|系统通信|Communications)\s*[-–—·]\s*/i,''):''
   list.push({deviceId:'communications',label:'系统通信'+((comm||backup)?' · '+(comm||backup):''),alias:true})
 }
 for(const d of native||[]){
   const pair=uniqueInput(web,d.label)
   // Identical native labels cannot safely be mapped by array order.
   if(!uniqueInput(native,d.label)&&!hidden)continue
   list.push({deviceId:d.deviceId,label:d.label,browserId:pair?.deviceId||'',native:true})
 }
 for(const d of web){
   if(list.some(x=>x.browserId===d.deviceId))continue
   list.push({deviceId:d.deviceId,label:d.label||'输入设备 '+(list.length+1),native:false})
 }
 devices=list
 // Restore a selection made before the native picker was introduced.
 if(prefs.mic&&!winInput(prefs.mic)&&prefs.mic!=='communications'&&!devices.some(d=>d.deviceId===prefs.mic)){
  const fromOld=devices.find(d=>d.browserId===prefs.mic)||uniqueInput(devices,prefs.micLabel)
  if(fromOld?.native){prefs.mic=fromOld.deviceId;prefs.micLabel=fromOld.label;persist()}
 }
 if(prefs.mic){
  const found=devices.find(x=>x.deviceId===prefs.mic)
  if(found?.label&&found.label!==prefs.micLabel){prefs.micLabel=found.label;persist()}
 }
 if(!session)$('micName').textContent=prefs.mic?prefs.micLabel:'系统默认'
 return devices
}
function endStream(s){for(const t of s?.getTracks()||[])t.stop()}
// A temporary permission stream never enters the meter, recorder or speech engine.
// Enumeration must finish before release on browsers with session-only permissions.
async function unlockInputs(){
 let probe
 try{
  probe=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
  await deviceList()
  return usableInputs(await browserInputs())
 }finally{endStream(probe)}
}
async function selectedStream(constraints,valid){
 const picked=prefs.mic,label=prefs.micLabel
 const check=()=>{if(!valid()||prefs.mic!==picked)throw Error('已取消麦克风连接')}
 const request=async id=>{
   check()
   const audio=id?{...constraints,deviceId:{exact:id}}:constraints
   const stream=await navigator.mediaDevices.getUserMedia({audio,video:false})
   try{
     check()
     const track=stream.getAudioTracks()[0]
     if(!track||track.readyState==='ended')throw Error('没有可用的输入音轨')
     const used=track.getSettings?.().deviceId
     if(id&&id!=='communications'&&used&&used!==id)throw Error('实际输入与所选麦克风不一致。请刷新设备后重试。')
     return stream
   }catch(e){endStream(stream);throw e}
 }
 if(!picked)return request('')
 if(picked==='communications')return request('communications')
 if(!winInput(picked)){
   try{return await request(picked)}
   catch(e){
     if(!['OverconstrainedError','NotFoundError'].includes(e.name)||!label)throw e
     const next=uniqueInput(usableInputs(await browserInputs()),label)
     if(!next)throw e
     const stream=await request(next.deviceId)
     prefs.mic=next.deviceId;prefs.micLabel=next.label;persist()
     return stream
   }
 }
 const native=await call('microphones')
 const endpoint=native.find(d=>d.deviceId===picked)
 if(!endpoint)throw Error('所选麦克风已断开，请重新连接或选择其他输入设备。')
 if(!uniqueInput(native,endpoint.label))throw Error('系统中存在同名麦克风，请点「获取设备名称」后按设备编号选择。')
 check()
 let inputs=usableInputs(await browserInputs())
 let pair=uniqueInput(inputs,endpoint.label)
 if(!pair&&!inputs.some(d=>d.label)){
   const cached=devices.find(d=>d.deviceId===picked)?.browserId
   if(cached){
     try{return await request(cached)}
     catch(e){if(!['NotFoundError','OverconstrainedError'].includes(e.name))throw e}
   }
   check()
   inputs=await unlockInputs()
   check()
   pair=uniqueInput(inputs,endpoint.label)
 }
 if(!pair)throw Error('无法匹配这支麦克风，请点「刷新设备」后在列表中重选输入。已阻止切换到其他设备。')
 return request(pair.deviceId)
}
function meter(pcm){
 let peak=0,sum=0
 for(let q of pcm){let v=q/32768;sum+=v*v;peak=Math.max(peak,Math.abs(v))}
 const db=20*Math.log10(1e-7+Math.sqrt(sum/Math.max(1,pcm.length))),max=20*Math.log10(1e-7+peak)
 const level=clamp((db+60)/56,0,1);meterLevel=Math.max(level,meterLevel*.71)
 document.body.style.setProperty('--meter',meterLevel.toFixed(3))
 document.body.style.setProperty('--metercolor',max>-.4?'var(--hot)':max>-6?'var(--gold)':'var(--accent)')
 if($('dbLevel'))$('dbLevel').textContent=(peak>0?Math.round(db)+' dBFS':'静音')+(max>-.4?' · 可能削波':'')
 return {peak,db}
}
function clearMeter(){meterLevel=0;document.body.style.setProperty('--meter','0')}
function audioMessage(e){
 return ({NotAllowedError:'未获得麦克风权限。请重新允许访问，或在 Windows「隐私和安全性 → 麦克风」中允许桌面应用访问。',NotFoundError:'没有检测到可用麦克风，请先连接设备。',OverconstrainedError:'所选麦克风不可用。请打开左下角的麦克风列表重新选择。',NotReadableError:'麦克风正在被其他程序占用，或设备已断开。请检查后重试。',AbortError:'设备连接中断，请重新选择麦克风。'})[e.name]||e.message||'麦克风初始化失败'
}
async function openMic(callback,disconnected,valid=()=>true){
 let stream,ctx,node,out,src,closed=false,enabled=false,seq=0,waiting=new Map()
 function release(){
  if(closed)return;closed=true;enabled=false
  if(stream)for(const t of stream.getTracks()){t.onended=null;t.stop()}
  if(node){node.onmessage=null;if(node.port)node.port.onmessage=null;node.onaudioprocess=null;node.disconnect()}
  if(src)src.disconnect()
  if(out)out.disconnect()
  if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  for(let r of waiting.values())r();waiting.clear();clearMeter()
 }
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('当前页面不能打开麦克风。请用桌面版或 Edge 打开。')
  const c={channelCount:{ideal:1},sampleRate:{ideal:SR},echoCancellation:false,noiseSuppression:false,autoGainControl:!!prefs.autoGain}
  stream=await selectedStream(c,valid)
  const track=stream.getAudioTracks()[0];if(!track)throw Error('未获取到音频设备')
  track.onended=()=>{if(!closed)disconnected?.()}
  ctx=new AudioContext({sampleRate:SR,latencyHint:'interactive'})
  await ctx.resume();if(ctx.sampleRate!==SR)throw Error('未能创建 48 kHz 录音通道')
  src=ctx.createMediaStreamSource(stream)
  out=ctx.createGain();out.gain.value=0;out.connect(ctx.destination)
  try{
   let mod=URL.createObjectURL(new Blob([capJS],{type:'text/javascript'}))
   try{await ctx.audioWorklet.addModule(mod)}finally{URL.revokeObjectURL(mod)}
   node=new AudioWorkletNode(ctx,'xuan-input',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]})
   node.port.onmessage=({data:d})=>{
    if(d.ack){const ok=waiting.get(d.ack);if(ok)ok();waiting.delete(d.ack)}
    else if(!closed&&d.pcm)callback(d.pcm)
   }
   node.onprocessorerror=()=>{if(!closed)disconnected?.()}
  }catch{
   node=ctx.createScriptProcessor(2048,1,1)
   node.onaudioprocess=e=>{
    if(!enabled||closed)return
    const input=e.inputBuffer.getChannelData(0),z=new Int16Array(input.length)
    for(let i=0;i<input.length;i++)z[i]=clamp(Math.round(input[i]*32768),-32768,32767)
    callback(z)
   }
  }
  src.connect(node);node.connect(out)
  async function gate(on){
    if(closed)return
    enabled=on
    if(node.port)await new Promise(ok=>{
     let id=++seq;const handle=setTimeout(()=>{waiting.delete(id);ok()},420)
     waiting.set(id,()=>{clearTimeout(handle);ok()});node.port.postMessage({id,gate:on})
    })
  }
  if(!session&&valid())await deviceList().catch(()=>{})
  if(!valid()||track.readyState==='ended')throw Error('麦克风连接已结束');return {gate,release,label:track.label||prefs.micLabel||'系统默认',rate:ctx.sampleRate,backend:node.port?'AudioWorklet':'ScriptProcessor'}
 }catch(e){release();throw Error(audioMessage(e))}
}
function stopTest(){
 const x=testInput;testInput=null
 if(x?.release)x.release()
 if($('testMic')){$('testMic').textContent='测试麦克风';$('testMic').disabled=false}
 if($('dbLevel'))$('dbLevel').textContent='未开启'
}
function countIn(n,kind){
 if(!n)return Promise.resolve(true)
 return new Promise(ok=>{
   const box=$('countdown');box.hidden=false;$('countKind').textContent=kind
   let end=performance.now()+n*1000,handle=0
   const done=yes=>{clearInterval(handle);abortStart=null;box.hidden=true;ok(yes)}
   const tick=()=>{let t=Math.ceil((end-performance.now())/1000);if(t<=0)done(true);else $('count').textContent=t}
   abortStart=()=>done(false)
   handle=setInterval(tick,45);tick()
 })
}
function accept(s,pcm){
 if(!s||session!==s||s.paused)return
 const l=meter(pcm)
 if(s.record)s.frames.push(pcm)
 s.samples+=pcm.length
 if(l.peak>.001)s.maxPeak=Math.max(l.peak,s.maxPeak)
 if(l.peak>.993){
  s.clips++
  if(s.record&&(!s.lastClipWarning||s.samples-s.lastClipWarning>S(8))){
   s.lastClipWarning=s.samples
   notify('输入接近过载，请调低麦克风增益或稍微离远一点。',3300)
  }
 }
 if(l.db>-44)s.lastSound=s.samples
 if(s.record||s.follow)pushAudio({epoch:s.follow?s.epoch:-1,keep:s.record,id:s.id,pcm:b64(new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength))})
 $('recClock').textContent=time(s.samples/SR)
 if(s.samples>S(5)&&s.maxPeak<.001&&s.record)$('heard').textContent='没有电平，请检查麦克风'
 if(s.record&&s.one&&s.follow&&prefs.autoEnd&&s.finishedAt&&s.samples>Math.max(s.finishedAt+S(.45),s.lastSound+S(.82))&&!s.finishing){stopSession().catch(warn)}
}
function startBlock(s,k){
 s.epoch=++epochCounter
 s.tracker=new align.Follower(pr.lines,k,s.one)
 const block={base:k,begin:s.samples,tracker:s.tracker,idx:k,end:null,epoch:s.epoch,mark:[]}
 s.blocks.push(block)
 return block
}
async function startSession(kind='full',at=pr.index){
 if(preparing||busy||session)return
 stopPlay();stopTest();closeModal()
 if(kind==='practice'&&mode==='manual')return notify('手动模式已就绪。按 ↑ ↓ 翻句；点击开始录音才会保存声音。',4500)
 if(at!==pr.index){pr.index=at;paint(false,0)}
 preparing=true;showSession();let mic
 let s={id:uid(),one:kind==='one',record:kind!=='practice',follow:mode==='speech',epoch:-1,at,kind,micFx:currentMic(),autoGain:!!prefs.autoGain,
        frames:[],samples:0,blocks:[],paused:false,finishing:false,finishedAt:0,maxPeak:0,lastSound:0,clips:0}
 try{
   if(s.follow&&!modelExists)throw Error('此处没有离线识别组件，请切换为手动翻句。')
   startBlock(s,at)
   if(s.follow)await call('startSpeech',{epoch:s.epoch})
   mic=await openMic(pcm=>accept(s,pcm),()=>{
    if(session===s&&!s.finishing){stopSession(false,true).catch(warn);notify('麦克风已断开，已有录音已停止。重新连接后可补录。',6600)}
    else if(abortStart)abortStart()
   })
   s.mic=mic
   $('micName').textContent=mic.label
   if(s.record&&!(await countIn(prefs.count,s.one?'单录第 '+(at+1)+' 句':'从第 '+(at+1)+' 句开始录音'))){mic.release();return}
   if(s.record&&engine)await call('audioOpen',{id:s.id,title:pr.title,label:s.one?'第'+pad(at+1)+'句':'从第'+pad(at+1)+'句起'})
   $('heard').textContent=s.one?'单句录音，读完可按结束':'请按自己的节奏朗读'
   $('recClock').textContent='00:00'
   session=s;paint(true,0)
   await mic.gate(true)
 }catch(e){mic?.release();session=null;throw e}
 finally{preparing=false;showSession()}
}
function onWords(event){
 const s=session
 if(!s||!s.follow||s.paused)return
 const block=s.blocks.find(x=>x.epoch===event.epoch)
 if(!block)return
 const res=block.tracker.consume(event);if(!res)return
 block.idx=res.idx
 if(block!==s.blocks.at(-1))return
 if(res.finished&&!s.finishedAt)s.finishedAt=s.samples
 if(!s.finishing){
   pr.index=res.idx
   paint(true,res.letter)
   if(res.finished)$('heard').textContent=s.one?'已读到句尾':'已读到末句，按结束保存'
   else $('heard').textContent='识别到「'+event.text.slice(-15)+'」'
 }
}
function manualAnchor(n){
 const s=session
 if(!s||n===pr.index)return
 let b=s.blocks.at(-1)
 b.end=s.samples
 if(!s.follow&&n===pr.index+1&&b.idx===pr.index){
  b.mark.push({ix:n,t:s.samples/SR});b.idx=n;b.end=null
 }else{
  startBlock(s,n);s.finishedAt=0
  if(s.follow)call('startSpeech',{epoch:s.epoch}).catch(warn)
 }
}
async function pauseSession(){
 const s=session
 if(!s||s.finishing||s.switching)return
 s.switching=true
 try{
  if(!s.paused){await s.mic.gate(false);s.paused=true;clearMeter();$('heard').textContent='可点句子重新定位，继续后接着录'}
  else{s.paused=false;$('heard').textContent='';await s.mic.gate(true)}
 }finally{s.switching=false;showSession()}
}
async function stopSession(quiet=false,interrupted=false){
 const s=session;if(!s||s.finishing)return false
 s.finishing=true;showSession()
 let success=false
 try{
  await s.mic.gate(false);s.mic.release()
  if(s.follow){
   const paused=s.paused;s.paused=false
   await call('flushSpeech',{epoch:s.epoch}).catch(e=>{notify('离线跟随中断，保留现有录音。',5500)})
   s.paused=paused
  }
  if(s.record){
   if(engine){
    const done=await call('audioEnd',{id:s.id})
    if(done.samples!==s.samples)throw Error('原录音长度与缓存不符，请在原始录音目录中检查。')
    s.path=done.name
   }
   await commitTake(s,quiet,interrupted)
  }else if(!quiet)notify('试念已结束，没有保存麦克风声音。')
  success=true
 }finally{
  s.mic.release();session=null;preparing=false;clearMeter()
  paint(false,0);nav();showSession();await flush()
 }
 return success
}
async function retry(){
 if(preparing||busy)return
 const k=pr.index
 if(session){if(session.finishing)return;await stopSession(true)}
 await startSession('one',k)
}
function audioInit(){
 $('record').onclick=guard(()=>session?stopSession():startSession('full'))
 $('take').onclick=guard(retry);$('rehearse').onclick=guard(()=>startSession('practice'))
 $('pause').onclick=guard(pauseSession);$('cancelCount').onclick=()=>abortStart?.()
 navigator.mediaDevices?.addEventListener('devicechange',()=>onInputsChanged?.())
}
