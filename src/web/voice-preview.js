// Two phase-aligned Web Audio sources run on the same clock. Switching A/B is a
// short gain ramp, independent of decoding, file seeking, or the selected take.
function voiceAuditioner(getClip){
 const $play=$('abPlay'),$a=$('abRaw'),$b=$('abWet'),$seek=$('abSeek'),$at=$('abAt'),$time=$('abLength')
 const $match=$('abMatch'),$loop=$('abLoop'),$msg=$('abStatus')
 let ctx,layer,ready=null,active='wet',timer=0,frame=0,dead=false,job=null,playing=false,want=false,offset=0,duration=0,t0=0
 const stamp=s=>time(s)+'.'+Math.floor(s*10+1e-6)%10
 function position(){
  if(!playing)return offset
  const t=Math.max(0,ctx.currentTime-t0)
  return $loop.checked&&duration?t%duration:Math.min(duration,t)
 }
 function showTime(){
  const t=position()
  $seek.value=t;$at.textContent=stamp(t)
  $seek.setAttribute('aria-valuetext',$at.textContent+' / '+$time.textContent)
 }
 function controls(){
  const live=playing||want
  $play.innerHTML=ico(live?'Pause':'Play')
  $play.setAttribute('aria-label',live?'暂停试听':'播放试听')
  $play.title=live?'暂停试听':'播放试听'
  $a.setAttribute('aria-pressed',String(active==='raw'))
  $b.setAttribute('aria-pressed',String(active==='wet'))
 }
 function gains(){
  if(!layer)return
  const now=ctx.currentTime,delta=ready.delta
  for(const entry of layer){
   const adjust=entry.mode==='raw'?Math.min(0,delta):Math.min(0,-delta)
   const target=entry.mode===active?($match.checked?10**(adjust/20):1):0
   const param=entry.gain.gain
   param.cancelScheduledValues(now);param.setValueAtTime(param.value,now);param.linearRampToValueAtTime(target,now+.012)
  }
 }
 function drop(fade=true){
  if(!layer)return
  const now=ctx.currentTime
  for(const e of layer){
   const p=e.gain.gain
   p.cancelScheduledValues(now);p.setValueAtTime(p.value,now)
   p.linearRampToValueAtTime(0,now+(fade?.012:0))
   try{e.source.stop(now+(fade?.014:0))}catch{}
  }
  layer=null
 }
 function pause(reset=false){
  offset=reset?0:position()
  want=false;playing=false;drop();cancelAnimationFrame(frame);controls();showTime()
 }
 function tick(){
  if(dead||!playing)return
  if(!$loop.checked&&position()>=duration){pause(true);return}
  showTime();frame=requestAnimationFrame(tick)
 }
 function start(){
  if(dead||!ctx||!ready||!duration)return
  offset=position()
  if(offset>=duration-.0001)offset=0
  drop();cancelAnimationFrame(frame)
  const at=ctx.currentTime
  layer=['raw','wet'].map(mode=>{
   const source=ctx.createBufferSource(),gain=ctx.createGain()
   source.buffer=ready[mode];source.loop=$loop.checked;gain.gain.value=0
   source.connect(gain).connect(ctx.destination)
   source.onended=()=>{source.disconnect();gain.disconnect()}
   source.start(at,offset)
   return {source,gain,mode}
  })
  t0=at-offset;playing=true;want=false;controls();gains();tick()
 }
 async function choose(which){
  if(!duration||dead)return
  active=which;controls();gains()
  if(playing)return
  want=true;controls()
  try{
   if(!ctx)ctx=new AudioContext({sampleRate:SR})
   if(ctx.state!=='running')await ctx.resume()
   if(dead||!want)return
   if(ready)start()
   else if(!job)refresh(false,true)
  }catch(e){if(!dead){pause();$msg.textContent='无法启动试听，请检查播放设备。'}}
 }
 function buffer(pcm){
  const b=new AudioBuffer({numberOfChannels:1,sampleRate:SR,length:pcm.length}),a=b.getChannelData(0)
  for(let i=0;i<a.length;i++)a[i]=pcm[i]/32768
  return b
 }
 let clipKey=''
 async function load(run,clip){
  const {src,lo,hi,c}=clip,{signal}=run
  try{
   const key=src.id+'|'+lo+'|'+hi
   const keep=ready&&clipKey===key
   const raw=keep?null:src.probe||await voiceRawBlock(src,lo,hi,signal)
   const wet=clip.render?await clip.render(signal):voiceActive(c)?await voiceRange(src,lo,hi,c,signal):null
   signal.throwIfAborted()
   if(dead||job!==run)return
   const dsp=createVoiceDSP(),a=keep?ready.raw:buffer(raw),b=wet?buffer(wet):a
   const l1=keep?ready.l1:dsp.loudness(raw),l2=wet?dsp.loudness(wet):l1
   const delta=l1> -65&&l2> -65?clamp(l2-l1,-24,24):0
   ready={raw:a,wet:b,l1,l2,delta};clipKey=key
   $msg.textContent=wet?'原声 '+l1.toFixed(1)+'  ·  美化 '+l2.toFixed(1)+' LUFS':'当前为原声直出'
   $msg.title='等响度仅影响试听，不改变导出。'
   if(playing||(want&&ctx?.state==='running'))start()
  }catch(e){
   if(dead||job!==run||signal.aborted)return
   pause(true);ready=null
   $msg.textContent='试听失败 · '+e.message
  }finally{if(job===run)job=null}
 }
 function refresh(reset=false,immediate=false){
  clearTimeout(timer);job?.abort();job=null
  const clip=getClip()
  if(reset||!clip){
   pause(true);ready=null;clipKey=''
   duration=clip?(clip.hi-clip.lo)/SR:0
   $time.textContent=stamp(duration);$seek.max=duration;showTime()
   for(const element of [$a,$b,$play,$seek,$('abSwap'),$loop,$match])element.disabled=!duration
  }
  if(!duration||!clip){$msg.textContent='录完后可以在这里试听';return}
  const run=job=new AbortController()
  $msg.textContent='正在处理…'
  timer=setTimeout(()=>load(run,clip),immediate||reset?0:220)
 }
 $a.onclick=()=>choose('raw');$b.onclick=()=>choose('wet')
 $('abSwap').onclick=()=>choose(active==='raw'?'wet':'raw')
 $play.onclick=()=>playing||want?pause():choose(active)
 $match.onchange=gains
 $loop.onchange=()=>{
  if(!layer)return
  const t=Math.max(0,ctx.currentTime-t0)%duration
  t0=ctx.currentTime-t
  for(const node of layer)node.source.loop=$loop.checked
 }
 $seek.oninput=()=>{
  offset=+$seek.value
  if(playing){t0=ctx.currentTime-offset;start()}
  showTime()
 }
 controls()
 return {refresh,stop(){
  dead=true;clearTimeout(timer);job?.abort();cancelAnimationFrame(frame)
  drop(false);ready=null
  if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
 }}
}
