const totalSamples=v=>v.end-v.start
const seconds=v=>(totalSamples(v)/SR).toFixed(2)+' 秒'
const cutName=(i,v)=>'第 '+(i+1)+' 句 · 第 '+(options(i).indexOf(v)+1)+' 版'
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
 pr.sources.push(src)
 const parts=splitBlocks(s,pcm)
 let chosen=0,changed=0,ignored=0,newItem=null,last=s.at
 for(const part of parts){
  const k=part.i;if(!pr.lines[k])continue
  const v={src:s.id,start:part.start,end:part.end,original:[part.start,part.end],key:uid(),when,partial:part.partial||s.maxPeak<.001,clipped:s.clips>0}
  if(!pr.versions[k])pr.versions[k]=[]
  pr.versions[k].push(v)
  if(!pr.chosen[k]&&!v.partial){pr.chosen[k]=v.key;chosen++}
  else if(pr.chosen[k])changed++
  if(v.partial){ignored++;if(!pr.flags.includes(k))pr.flags.push(k)}
  newItem=v;last=k
 }
 pr.last=Date.now();pr.index=last
 await flush()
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
let playSerial=0
function stopPlay(){
 playSerial++
 const a=$('player');a.pause();a.onended=null;a.ontimeupdate=null
 a.removeAttribute('src')
 if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=''}
 for(const el of $$('.playing')){el.classList.remove('playing');el.innerHTML=el.dataset.restore||'播放'}
}
async function hear(el,getPcm,callback){
 let playing=el.classList.contains('playing')
 stopPlay()
 if(playing)return
 const me=playSerial
 const a=$('player');el.dataset.restore=el.innerHTML;el.classList.add('playing');el.innerHTML=ico('Square')+'停止'
 try{
  const pcm=await getPcm()
  if(me!==playSerial)return
  if(!pcm?.length)throw Error('还没有可听的声音')
  previewUrl=URL.createObjectURL(wave(pcm));a.src=previewUrl
  a.onended=()=>stopPlay()
  if(callback)a.ontimeupdate=()=>callback(a.currentTime)
  await a.play()
 }catch(e){if(me===playSerial){stopPlay();throw e}}
}
function sourceOf(v){const src=pr.sources.find(s=>s.id===v.src);if(!src)throw Error('找不到对应的音频来源');return src}
function readTake(v){return readSamples(v.src,v.start,v.end-v.start)}
function pickVersion(i,v){
 pr.chosen[i]=v.key;pr.flags=pr.flags.filter(q=>q!==i);pr.last=Date.now()
 nav();paint(false,lastHighlight);showSession();flush()
}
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
function editList(items){
 let t=0,srt=[],raw=[],csv=[['句号','章节','文稿','成品入点','成品出点','起点样本','终点样本不含','选用版本','来源文件','来源入点秒','来源出点秒'].join(',')]
 items.forEach(({line,i,v},j)=>{
  let hi=t+totalSamples(v)
  raw.push(line)
  srt.push((j+1)+'\r\n'+stamp(t)+' --> '+stamp(hi)+'\r\n'+line)
  const f=sourceOf(v)
  csv.push([i+1,pr.chapters[pr.lines[i].ch].name,line,stamp(t),stamp(hi),t,hi,options(i).indexOf(v)+1,f.path?f.path.split(/[\\/]/).at(-1):f.id,(v.start/SR).toFixed(5),(v.end/SR).toFixed(5)].map(csvField).join(','))
  t=hi
 })
 return {srt:srt.join('\r\n\r\n')+'\r\n',txt:raw.join('\r\n')+'\r\n',csv:csv.join('\r\n')+'\r\n',length:t}
}
async function processItems(items,onData){
 for(let j=0;j<items.length;j++){
  const {v}=items[j],pcm=await readTake(v),left=items[j-1]?.v,right=items[j+1]?.v
  // Never touch a contiguous run. At an edit only soften a few milliseconds on each edge.
  const head=left&&(left.src!==v.src||left.end!==v.start)
  const tail=right&&(right.src!==v.src||right.start!==v.end)
  let fade=Math.min(240,Math.floor(pcm.length/4))
  if(head||tail)for(let t=0;t<fade;t++){
   const g=.5-.5*Math.cos(Math.PI*t/fade)
   if(head)pcm[t]=Math.round(pcm[t]*g)
   if(tail)pcm[pcm.length-1-t]=Math.round(pcm[pcm.length-1-t]*g)
  }
  await onData(pcm,j)
 }
}
async function compose(items){
 let all=new Int16Array(items.reduce((t,x)=>t+totalSamples(x.v),0)),k=0
 await processItems(items,pcm=>{all.set(pcm,k);k+=pcm.length})
 return all
}
async function exportItems(items,label){
 if(session||busy||preparing||!items.length)return
 stopPlay();busy=true;showSession()
 const id=uid(),ed=editList(items),filename=pr.title.replace(/[\\/:*?"<>|]/g,'_')+'_'+label+'_'+Date.now()
 const out=$('exportStatus')
 let opened=false
 try{
   if(engine){
    await call('audioOpen',{id,title:pr.title,label,export:true});opened=true
    await processItems(items,async(pcm,k)=>{
     if(out)out.textContent='正在合成 '+(k+1)+' / '+items.length
     const b=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength)
     for(let off=0;off<b.length;off+=384000)await call('write',{id,pcm:b64(b.subarray(off,off+384000))})
    })
    const ret=await call('audioEnd',{id,export:true,...ed});opened=false
    if(ret.samples!==ed.length)throw Error('导出长度不一致，请保留原始录音后重试')
    if(out)out.textContent='已导出 '+items.length+' 句 · '+(ed.length/SR).toFixed(2)+' 秒。WAV、分句时间表、SRT 和文稿均已保存。'
    if($('doneOpen'))$('doneOpen').hidden=false
    notify('已保存到「录音 / 导出」',5200)
   }else{
    download(wave(await compose(items)),filename+'.wav')
    if(out)out.textContent='WAV 已提供下载。还可单独下载选句时间表和字幕。'
   }
 }finally{
  if(opened)await call('audioEnd',{id,export:true}).catch(()=>{})
  busy=false;showSession()
 }
}
