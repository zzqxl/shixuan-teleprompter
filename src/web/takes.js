const totalSamples=v=>v.end-v.start
const seconds=v=>(totalSamples(v)/SR).toFixed(2)+' 秒'
const cutName=(i,v)=>'第 '+(i+1)+' 句 · 第 '+(versionNumber(i,v))+' 版'
function singleBounds(pcm){
 let step=480,active=[],model=0
 for(let i=0;i<pcm.length;i+=step){
   let sum=0;for(let j=i;j<Math.min(pcm.length,i+step);j+=4)sum+=pcm[j]*pcm[j]
   const v=Math.sqrt(sum/(step/4));model=Math.max(model,v);active.push(v)
 }
 let threshold=Math.max(28,Math.min(390,model*.018))
 const gate=active.map((k,i)=>k>=threshold&&(active[i-1]>=threshold||active[i+1]>=threshold))
 let a=gate.indexOf(true),b=gate.lastIndexOf(true)
 if(a<0||b-a<5)return [0,pcm.length]
 let start=Math.max(0,a*step-S(.115)),end=Math.min(pcm.length,(b+1)*step+S(.155))
 return [start,end]
}
function splitBlocks(s,pcm){
 let parts=[]
 for(const b of s.blocks){
  const lo=b.begin,hi=b.end??s.samples
  if(hi-lo<S(.1))continue
  let k=b.base,begin=lo,edits=[]
  if(!s.one&&s.follow){
   const tr=b.tracker
   for(let x of tr.changes){
     if(tr.cur-tr.starts[x.ix]<=0)break
     let estimate=tr.boundary(x.ix,x.t)+lo/SR
     let cut=Math.round(align.lowCut(pcm,SR,estimate,begin/SR+.11,hi/SR-.11)*SR)
     if(cut>begin+S(.08)&&cut<=hi-S(.08)){
       edits.push({at:cut,ix:x.ix})
     }
   }
  }else if(!s.one)edits=b.mark.map(x=>({at:Math.round(x.t*SR),ix:x.ix}))
  for(const x of edits){
   if(x.at-begin>S(.085))parts.push({i:k,start:begin,end:x.at,partial:false,manual:!s.follow})
   begin=x.at;k=x.ix
  }
  if(hi-begin>=S(.09)){
   const tr=b.tracker
   const progress=s.follow?(tr.cur-tr.starts[k])/Math.max(1,tr.starts[k+1]-tr.starts[k]):1
   let a=begin,end=hi
   if(s.one){let pair=singleBounds(pcm.subarray(a,end));end=a+pair[1];a+=pair[0]}
   if(end-a>S(.08))parts.push({i:k,start:a,end,partial:progress<.68&&s.follow,manual:!s.follow})
  }
 }
 return parts
}
async function commitTake(s,quiet,interrupted){
 const pcm=new Int16Array(s.samples);let idx=0
 for(const f of s.frames){pcm.set(f,idx);idx+=f.length}
 s.frames.length=0
 if(!engine)await keepWeb(s.id,wave(pcm))
 if(!pcm.length){notify('这次没有收到音频，请检查麦克风。');return}
 const when=Date.now(),label=s.one?'单录第 '+(s.at+1)+' 句':'从第 '+(s.at+1)+' 句起'
 const src={id:s.id,when,label,at:s.at,length:pcm.length,path:s.path||'',device:s.mic?.label||'',kind:s.kind,follow:s.follow}
 newSerial(pr,src);pr.sources.push(src)
 src.mic=s.micFx||currentMic();src.autoGain=!!s.autoGain;src.clips=s.clips||0
 const pendingFx=micActive(src.mic)
 if(pendingFx){src.job={config:src.mic};src.waiting=[]}
 const parts=splitBlocks(s,pcm)
 let chosen=0,changed=0,ignored=0,newItem=null,last=s.at
 for(const part of parts){
  const k=part.i;if(!pr.lines[k])continue
  const v={src:s.id,start:part.start,end:part.end,original:[part.start,part.end],key:uid(),when,partial:part.partial||s.maxPeak<.001,clipped:s.clips>0}
   v.serial=nextVersion(pr,k)
   if(pendingFx)src.waiting.push({i:k,v,auto:!pr.chosen[k]})
   else{
    ;(pr.versions[k]??=[]).push(v)
    if(!pr.chosen[k]&&!v.partial){pr.chosen[k]=v.key;chosen++}
   }
   if(pr.chosen[k]&&pr.chosen[k]!==v.key)changed++
  if(v.partial){ignored++;if(!pr.flags.includes(k))pr.flags.push(k)}
  newItem=v;last=k
 }
 pr.last=Date.now();pr.index=last
  const owner=pr
  await flush()
  if(writeFail)return
  await saveRawNote(owner,src).catch(e=>notify('原声已保存，处理记录写入失败。'+e.message,7000))
  if(pendingFx){
   enqueueCapture(owner,src,s.one&&newItem&&!quiet?{i:last,key:newItem.key}:null)
   if(!quiet)notify('原声已保存，正在后台优化。可以继续录音。'+(s.clips?' 输入接近过载。':''),3600)
   return
  }
  if(quiet)return
 if(s.one&&newItem){setTimeout(()=>showTake(last,newItem.key),75)}
 else if(!newItem)notify('本次太短，原始音频仍保存在录音库。',4900)
 else {
  let a=['已保存原声',parts.length+' 句',chosen+' 句已选用']
  if(changed)a.push(changed+' 句有新版本待选')
  if(ignored)a.push(ignored+' 句需确认')
  if(s.clips)a.push('检测到过载，建议回听')
  if(interrupted)a.push('录音曾中断')
  notify(a.join(' · '),6000)
 }
}
let playback=null
function stopPlay(finished=false){
 playback?.abort();playback=null
 const a=$('player')
 a.onended=a.ontimeupdate=a.onplay=a.onpause=a.onseeked=a.onerror=null
 a.pause()
 if(a.hasAttribute('src')){a.removeAttribute('src');a.load()}
 if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=''}
 for(const el of $$('.playing')){el.classList.remove('playing');el.innerHTML=el.dataset.restore||'播放'}
 for(const el of $$('.auditioning'))el.classList.remove('auditioning')
 if(review)endReview(finished===true)
}
async function hear(el,getPcm,callback){
 let playing=el.classList.contains('playing')
 stopPlay()
 if(playing)return
 el.dataset.restore=el.innerHTML;el.classList.add('playing');el.innerHTML=ico('Square')+'停止'
 if(el.classList.contains('miniListen'))el.innerHTML=ico('Square')
 return playPcm(getPcm,a=>{if(callback)a.ontimeupdate=()=>callback(a.currentTime)})
}
// The reader and all editing dialogs share one player, including pending reads.
async function playPcm(getPcm,ready){
 const a=$('player'),job=playback=new AbortController()
 try{
  const pcm=await getPcm(job.signal)
  if(job.signal.aborted)return
  if(!pcm?.length)throw Error('还没有可听的声音')
  a.onended=()=>{if(playback===job&&a.ended)stopPlay(true)}
  a.onerror=()=>{if(playback===job&&a.error){stopPlay();notify('录音播放失败，请检查原始录音。')}}
  previewUrl=URL.createObjectURL(wave(pcm));a.src=previewUrl
  ready(a,pcm.length)
  await a.play()
 }catch(e){
  if(playback!==job||e.name==='AbortError'&&a.paused&&previewUrl)return
  stopPlay();throw e
 }
}
function sourceOf(v){const src=pr.sources.find(s=>s.id===v.src);if(!src)throw Error('找不到对应的音频来源');return src}
function readTake(v,signal,mode='active'){return voiceRead(v,signal,mode)}
function selected(){
 return pr.lines.map((line,i)=>({line:line.text,i,v:pick(i)})).filter(x=>x.v)
}
function stamp(k){
 const ms=Math.round(k*1000/SR)
 return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+String(ms%1000).padStart(3,'0')
}
function csvField(t){
 let s=String(t)
 if(/^\s*[=+\-@]/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
function editList(items,mode='active'){
 let t=0,srt=[],raw=[],csv=[['句号','章节','文稿','成品入点','成品出点','起点样本','终点样本不含','选用版本','来源文件','来源入点秒','来源出点秒'].join(',')]
 items.forEach(({line,i,v},j)=>{
  let hi=t+totalSamples(v)
  raw.push(line)
  srt.push((j+1)+'\r\n'+stamp(t)+' --> '+stamp(hi)+'\r\n'+line)
  const f=sourceOf(v)
  csv.push([i+1,pr.chapters[pr.lines[i].ch].name,line,stamp(t),stamp(hi),t,hi,versionNumber(i,v),(mode==='raw'?f.path||f.id:outputPath(f)).split(/[\\/]/).at(-1),(v.start/SR).toFixed(5),(v.end/SR).toFixed(5)].map(csvField).join(','))
  t=hi
 })
 return {srt:srt.join('\r\n\r\n')+'\r\n',txt:raw.join('\r\n')+'\r\n',csv:csv.join('\r\n')+'\r\n',length:t}
}
async function processItems(items,onData,signal,mode='active'){
 for(let j=0;j<items.length;j++){
  signal?.throwIfAborted()
  const {v}=items[j],pcm=await readTake(v,signal,mode),left=items[j-1]?.v,right=items[j+1]?.v
  signal?.throwIfAborted()
  if(pcm.length!==totalSamples(v))throw Error('录音长度有变化，请检查原始录音。')
  // Keep continuous audio intact. Only soften a hard edit or an effect change.
  const head=voiceBoundary(left,v,mode),tail=voiceBoundary(v,right,mode)
  let fade=Math.min(240,Math.floor(pcm.length/4))
  if(head||tail)for(let t=0;t<fade;t++){
   const g=.5-.5*Math.cos(Math.PI*t/fade)
   if(head)pcm[t]=Math.round(pcm[t]*g)
   if(tail)pcm[pcm.length-1-t]=Math.round(pcm[pcm.length-1-t]*g)
  }
  await onData(pcm,j)
 }
}
async function compose(items,signal,mode='active'){
 let all=new Int16Array(items.reduce((t,x)=>t+totalSamples(x.v),0)),k=0
 await processItems(items,pcm=>{all.set(pcm,k);k+=pcm.length},signal,mode)
 return all
}
async function exportItems(items,label,mode='active'){
 if(session||busy||preparing||!items.length)return
 if(exportBlocked()||pendingSources().length)return notify('有录音尚未优化完成，请先到「录音与选版」查看。')
 const hasVoice=items.some(x=>activeSound(x.v))
 const modes=!hasVoice?['raw']:mode==='both'?['raw','active']:[mode]
 const out=$('exportStatus')
 let complete=0
 stopPlay();busy=true;showSession()
 try{
  for(const choice of modes){
   const ed=editList(items,choice),id=uid(),suffix=choice==='raw'?'原声版':'美化版'
   const tag=label+'_'+suffix
   let opened=false
   try{
    if(engine){
     await call('audioOpen',{id,title:pr.title,label:tag,export:true});opened=true
     await processItems(items,async(pcm,k)=>{
      if(out)out.textContent='正在合成'+suffix+' · '+(k+1)+' / '+items.length
      const b=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength)
      for(let off=0;off<b.length;off+=384000)await call('write',{id,pcm:b64(b.subarray(off,off+384000))})
     },null,choice)
     const ret=await call('audioEnd',{id,export:true,...ed});opened=false
     if(ret.samples!==ed.length)throw Error('导出长度不一致，请保留原始录音后重试')
    }else{
     const filename=pr.title.replace(/[\\/:*?"<>|]/g,'_')+'_'+tag+'_'+Date.now()
     download(wave(await compose(items,null,choice)),filename+'.wav')
    }
    complete++
   }finally{
    if(opened)await call('audioEnd',{id,export:true}).catch(()=>{})
   }
  }
  const version=modes.length===2?'原声版与美化版':modes[0]==='raw'?'原声版':'美化版'
  if(out)out.textContent=(engine?'已导出 ':'已请求下载 ')+items.length+' 句 · '+version+' · '+(editList(items).length/SR).toFixed(2)+' 秒。'+(engine?'附 WAV、时间表、SRT 和文稿。':modes.length===2?'如果浏览器限制多文件下载，可分别导出。':'可单独下载时间表和字幕。')
  if(engine){
   if($('doneOpen'))$('doneOpen').hidden=false
   notify('已保存到「念稿录音 / 导出」',5200)
  }
 }catch(e){
  if(out)out.textContent=complete?'原声版已导出，美化版未完成。':'导出未完成。'
  throw e
 }finally{busy=false;showSession()}
}
