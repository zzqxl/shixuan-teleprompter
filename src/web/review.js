// Playback is read-only. The assembled track uses the same cuts and fades as export.
let review=null
function recentRecording(){
 return pr.sources.findLast(s=>s.kind!=='one'&&s.length>0)
}
function syncReviewButtons(lock){
 const i=pr.index,v=pick(i),n=recorded(),raw=recentRecording()
 $('reviewButtons').hidden=!!lock
 $('playLine').disabled=!!lock||!options(i).length
 $('playLine').title=v?'播放'+cutName(i,v):options(i).length?'播放本句最新录音，暂未选用':'本句还没有分句录音'
 $('playAll').disabled=!!lock||!n
 $('playAll').title=n?'按文稿顺序播放已选的 '+n+' 句，和导出一致':'请先录音并选用版本'
 $('playRaw').hidden=!raw
 $('playRaw').disabled=!!lock||!raw
 $('playRaw').title=raw?'最近一次连录 · '+raw.label+' · '+time(raw.length/SR)+'，含未分句部分':''
}
function reviewPlan(kind){
 const i=pr.index
 if(kind==='line'){
  const chosen=pick(i),v=chosen||options(i).at(-1)
  if(!v)return
  const detail='第 '+(versionNumber(i,v))+' 版'+(chosen?'':' · 未选用')
  return {label:titleFor(i),detail,cues:[],samples:totalSamples(v),read:signal=>readTake(v,signal)}
 }
 if(kind==='raw'){
  const src=recentRecording()
  if(!src)return
  const cues=[]
  // A take's edited range may be shorter than its position on the original timeline.
  pr.lines.forEach((_,i)=>{
   for(const v of options(i))if(v.src===src.id){
    const [start,end]=v.original||[v.start,v.end]
    cues.push({i,start,end})
   }
  })
  cues.sort((a,b)=>a.start-b.start)
  return {label:'整条原声',detail:src.label,cues,samples:src.length,read:signal=>readSamples(src.id,0,src.length,signal)}
 }
 const items=selected()
 if(!items.length)return
 let samples=0
 const cues=items.map(({i,v})=>{
  const start=samples
  samples+=totalSamples(v)
  return {i,start,end:samples}
 })
 const missing=pr.lines.length-items.length
 return {label:'连播 '+items.length+' 句',detail:missing?'跳过 '+missing+' 句':'已选整稿',cues,samples,read:signal=>compose(items,signal)}
}
function cueAt(cues,sample){
 let lo=0,hi=cues.length
 while(lo<hi){
  const mid=(lo+hi)>>1
  if(cues[mid].start<=sample)lo=mid+1
  else hi=mid
 }
 const cue=cues[lo-1]
 return cue&&sample<cue.end?cue.i:-1
}
function reviewClock(s){
 return time(s)+(review.samples<10*SR?'.'+(Math.floor(s*10+1e-7)%10):'')
}
function updateReview(seconds){
 const r=review
 if(!r)return
 const sample=clamp(S(seconds),0,r.samples-1)
 $('reviewSeek').value=seconds
 const value=reviewClock(seconds)
 if($('reviewElapsed').textContent!==value){
  $('reviewElapsed').textContent=value
  $('reviewSeek').setAttribute('aria-valuetext',value+' / '+$('reviewDuration').textContent)
 }
 if(r.kind==='line')return
 const i=cueAt(r.cues,sample)
 if(i===r.lastCue)return
 r.lastCue=i
 if(r.kind==='raw')$('reviewDetail').textContent=i<0?'未分句':titleFor(i)
 if(i>=0&&i!==pr.index){pr.index=i;paint(true,0)}
}
function trackReview(){
 const a=$('player'),r=review
 if(!r||!r.ready)return
 cancelAnimationFrame(r.frame)
 const paused=a.paused
 btn('pauseReview',paused?'Play':'Pause',paused?'继续':'暂停')
 $('pauseReview').setAttribute('aria-label',paused?'继续播放':'暂停播放')
 function tick(){
  if(r!==review)return
  updateReview(a.currentTime)
  if(!a.paused)r.frame=requestAnimationFrame(tick)
 }
 tick()
}
async function startReview(kind){
 if(!pr||session||busy||preparing||$('modal').open)return
 const plan=reviewPlan(kind)
 if(!plan?.samples)return notify('没有可播放的录音。')
 stopPlay()
 const r=review={...plan,kind,origin:pr.index,ready:false,frame:0}
 document.body.classList.add('reviewing')
 $('reviewBar').hidden=false
 $('reviewLabel').textContent=r.label
 $('reviewDetail').textContent=r.detail
 $('reviewInfo').title=r.label+' · '+r.detail
 $('reviewSeek').max=r.samples/SR
 $('reviewSeek').value=0
 $('reviewSeek').disabled=$('pauseReview').disabled=true
 $('reviewElapsed').textContent=reviewClock(0)
 $('reviewDuration').textContent=reviewClock(r.samples/SR)
 $('reviewSeek').setAttribute('aria-valuetext',$('reviewElapsed').textContent+' / '+$('reviewDuration').textContent)
 btn('pauseReview','Clock3','读取中')
 $('pauseReview').setAttribute('aria-label','正在读取录音')
 await playPcm(r.read,(a,length)=>{
  if(length!==r.samples)throw Error('录音长度有变化，请检查原始录音。')
  r.ready=true
  $('reviewSeek').disabled=$('pauseReview').disabled=false
  a.onplay=a.onpause=trackReview
  a.onseeked=a.ontimeupdate=()=>updateReview(a.currentTime)
  updateReview(0)
 })
}
async function toggleReview(){
 const a=$('player'),r=review
 if(!r?.ready)return
 if(!a.paused){a.pause();return}
 try{await a.play()}catch(e){
  if(review===r&&e.name!=='AbortError'){stopPlay();throw e}
 }
}
function endReview(finished){
 const r=review
 cancelAnimationFrame(r.frame)
 review=null
 document.body.classList.remove('reviewing')
 $('reviewBar').hidden=true
 // End of track returns to the reading position. Stop holds the line for a retake.
 if(finished&&pr.index!==r.origin){pr.index=r.origin;paint(false,0)}
}
function reviewInit(){
 $('playLine').onclick=guard(()=>startReview('line'))
 $('playAll').onclick=guard(()=>startReview('all'))
 $('playRaw').onclick=guard(()=>startReview('raw'))
 $('pauseReview').onclick=guard(toggleReview)
 $('stopReview').onclick=()=>stopPlay()
 $('reviewSeek').oninput=()=>{
  if(!review?.ready)return
  const seconds=Number($('reviewSeek').value)
  $('player').currentTime=seconds
  updateReview(seconds)
 }
}
