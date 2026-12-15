
function showTake(i,preferred=null){
 if(!pr.lines[i])return
 const arr=options(i)
 const v=arr.find(q=>q.key===preferred)||pick(i)||arr.at(-1)
 if(!v){
   move(i);closeModal();return
 }
 const file=sourceOf(v),id=arr.indexOf(v),current=pick(i)
 modal('第 '+(i+1)+' 句 · 试听与选版','cut',
  '<p class="quote">'+safe(pr.lines[i].text)+'</p>'+
  '<div id="versions">'+arr.map((q,k)=>'<div class="version '+(q===v?'focused':'')+'"><button class="listen" data-listen="'+k+'" title="听第 '+(k+1)+' 版">'+ico('Play')+'</button><button data-ver="'+k+'" class="pick"><b>第 '+(k+1)+' 版</b><small>'+seconds(q)+' · '+new Date(q.when).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+'</small></button>'+
  (q.partial?'<small class="gold">待确认</small>':'')+(q.clipped?'<small class="gold" title="原录音中检测到过载">峰值高</small>':'')+
  (q===current?'<span class="selectedLabel">'+ico('Check')+'已选用</span>':'<button class="outline" data-pick="'+k+'">用这版</button>')+'</div>').join('')+'</div>'+
  '<div class="row trimName"><b>编辑第 '+(id+1)+' 版</b><span class="flex"></span><button class="small" id="resetTrim">'+ico('RotateCcw')+'原始切点</button></div>'+
  '<div class="waveBox"><canvas id="wave" width="1160" height="170"></canvas></div>'+
  '<div class="row handles">'+['入点','出点'].map((t,j)=>'<div><small>'+t+'</small><button data-nudge="'+j+',-1" aria-label="'+t+'往前 50 毫秒">−</button><b class="num" id="stamp'+j+'"></b><button data-nudge="'+j+',1" aria-label="'+t+'往后 50 毫秒">+</button></div>').join('')+'</div>'+
  '<div class="row"><small>拖动波形两端微调，或用加减键每次调 0.05 秒。</small><span class="flex"></span><button class="small" id="joinPreview" title="带上前后两句的一小段一起听">听衔接</button><button class="small" id="hearTrim">'+ico('Play')+'听选区</button></div>'+
  '<div class="dialogFoot"><button class="outline" id="again">'+ico('RotateCcw')+'重录这句</button><button id="backTakes" class="small">全部录音</button><span class="flex"></span><button id="useNext" class="outline">选用并录下一句</button><button id="useCut" class="solid">'+ico('Check')+'保存并选用</button></div>')
 let range=[v.start,v.end],buffer=null,currentSample=0
 const c=$('wave')
 const style=getComputedStyle(document.body)
 const swatch=k=>style.getPropertyValue('--wave-'+k).trim()
 const waveInk={base:swatch('base'),region:swatch('region'),line:swatch('line'),peak:swatch('peak'),quiet:swatch('quiet'),handle:swatch('handle'),position:swatch('position')}
 let left=Math.max(0,Math.min(v.original[0],v.start)-S(.8)),right=Math.min(file.length,Math.max(v.original[1],v.end)+S(.8))
 const position=(s)=>clamp((s-left)/(right-left),0,1)*c.width
 function trim(pt,val){
   stopPlay();currentSample=0
   range[pt]=pt===0?clamp(Math.round(val),0,range[1]-S(.075)):clamp(Math.round(val),range[0]+S(.075),file.length)
   draw()
 }
 function draw(){
  if(!c.isConnected)return
  const g=c.getContext('2d'),w=c.width,h=c.height
  const a=position(range[0]),b=position(range[1])
  g.fillStyle=waveInk.base;g.fillRect(0,0,w,h);g.fillStyle=waveInk.region;g.fillRect(a,0,b-a,h)
  g.fillStyle=waveInk.line;g.fillRect(0,h/2,w,1)
  if(buffer){
   let ratio=buffer.length/w,max=900
   const peaks=[]
   for(let q=0;q<w;q+=4){let peak=0;for(let k=Math.floor(ratio*q);k<Math.min(buffer.length,Math.ceil(ratio*(q+3)));k+=2)peak=Math.max(peak,Math.abs(buffer[k]));peaks.push(peak);max=Math.max(max,peak)}
   for(let q=0;q<peaks.length;q++){
    let m=Math.max(2,peaks[q]/max*h*.91),x=q*4
    g.fillStyle=x>=a&&x<=b?waveInk.peak:waveInk.quiet
    g.beginPath();g.roundRect(x,h/2-m/2,2.65,m,1.3);g.fill()
   }
  }
  g.fillStyle=waveInk.handle
  for(let u of [a,b]){
    const hX=clamp(u-10,0,w-20)
    g.fillStyle=waveInk.handle;g.fillRect(clamp(u-1.8,0,w-4),0,3.6,h)
    g.beginPath();g.roundRect(hX,h/2-22,20,44,7);g.fill()
    g.fillStyle=waveInk.base;g.fillRect(hX+8.5,h/2-10,3,20)
  }
  if(currentSample){g.fillStyle=waveInk.position;g.fillRect(position(currentSample),0,4,h)}
  range.forEach((q,i)=>$('stamp'+i).textContent=(q/SR).toFixed(2)+' s')
 }
 function reload(){
   const point=left
   readSamples(v.src,left,right-left).then(p=>{if(point!==left)return;buffer=p;draw()}).catch(warn)
 }
 draw();reload()
 let grab=-1
 function cursor(e){
   const r=c.getBoundingClientRect()
   return left+clamp((e.clientX-r.x)/r.width,0,1)*(right-left)
 }
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);let t=cursor(e);grab=t<.5*(range[0]+range[1])?0:1;trim(grab,t)}
 c.onpointermove=e=>{if(grab>=0)trim(grab,cursor(e))}
 c.onpointerup=c.onpointercancel=()=>grab=-1
 for(const el of $$('[data-nudge]'))el.onclick=()=>{
   let [k,d]=el.dataset.nudge.split(',').map(Number);trim(k,range[k]+d*S(.05))
   if(range[0]<left||range[1]>right){left=Math.max(0,range[0]-S(.8));right=Math.min(file.length,range[1]+S(.8));reload()}
 }
 for(const el of $$('[data-ver]'))el.onclick=()=>showTake(i,arr[+el.dataset.ver].key)
 for(const el of $$('[data-listen]'))el.onclick=guard(()=>hear(el,()=>readTake(arr[+el.dataset.listen])))
 for(const el of $$('[data-pick]'))el.onclick=()=>{let choice=arr[+el.dataset.pick];pickVersion(i,choice);showTake(i,choice.key)}
 $('hearTrim').onclick=guard(()=>hear($('hearTrim'),()=>readSamples(v.src,range[0],range[1]-range[0]),t=>{currentSample=range[0]+t*SR;draw()}))
 $('resetTrim').onclick=()=>{stopPlay();range=v.original.slice();currentSample=0;draw()}
 $('joinPreview').hidden=!pick(i-1)&&!pick(i+1)
 $('joinPreview').onclick=guard(()=>hear($('joinPreview'),()=>{
  const a=pick(i-1),b=pick(i+1),items=[]
  if(a)items.push({v:{...a,start:Math.max(a.start,a.end-S(1.9))}})
  items.push({v:{...v,start:range[0],end:range[1]}})
  if(b)items.push({v:{...b,end:Math.min(b.end,b.start+S(1.9))}})
  return compose(items)
 }))
 $('useNext').hidden=i===pr.lines.length-1
 $('useNext').onclick=guard(async()=>{v.start=range[0];v.end=range[1];v.partial=false;pickVersion(i,v);closeModal();await startSession('one',i+1)})
 $('again').onclick=guard(()=>startSession('one',i))
 $('backTakes').onclick=()=>showList('lines',i)
 $('useCut').onclick=()=>{v.start=range[0];v.end=range[1];v.partial=false;pickVersion(i,v);closeModal();notify('第 '+(i+1)+' 句已选第 '+(id+1)+' 版，其余句子不变。')}
}
function showList(which='lines',focus=pr.index){
 const raw=which==='raw'
 modal('录音与选句','library','<div class="row"><div class="seg"><button id="listLines" class="'+(!raw?'sel':'')+'">逐句选择</button><button id="listRaw" class="'+(raw?'sel':'')+'">整条原声</button></div><span class="flex"></span><small>'+recorded()+' / '+pr.lines.length+' 句已选</small></div><div class="takeList">'+
 (raw?(pr.sources.length?pr.sources.map((s,j)=>'<div class="vrow"><button class="listen" data-hear="'+j+'">'+ico('Play')+'</button><div class="stack"><b>'+safe(s.label)+'</b><small>'+new Date(s.when).toLocaleString('zh-CN')+' · '+(s.length/SR).toFixed(2)+' 秒</small></div><button class="small" data-save="'+j+'">'+ico(engine?'FolderOpen':'Download')+(engine?'原声目录':'下载')+'</button></div>').reverse().join(''):'<div class="beforeExport"><h3>这里会保留每一条原声</h3><p>录音结束后，可以回到这里试听完整录音。</p></div>'):
 pr.lines.map((r,i)=>{
  const v=pick(i),n=options(i).length
  return '<div data-index="'+i+'" class="vrow '+(i===focus?'focusRow':'')+'"><span class="num">'+pad(i+1)+'</span><button class="stack" data-goto="'+i+'"><b>'+safe(r.text)+'</b><small>'+(pr.flags.includes(i)?'★ 已标记 · ':'')+(v?'已选第 '+(options(i).indexOf(v)+1)+' 版 · '+seconds(v):n?'需要选版':'未录音')+'</small></button>'+(n?'<button class="small" data-versions="'+i+'">'+ico('Headphones')+n+' 版</button>':'')+'<button class="small" data-redo="'+i+'">'+ico('Mic')+(n?'重录':'单录')+'</button></div>'
 }).join(''))+'</div><div class="dialogFoot"><button id="sourceDir" class="small desktop">'+ico('FolderOpen')+'录音目录</button><span class="flex"></span><button class="solid" id="openMix">'+ico('FolderOutput')+'导出配音</button></div>')
 if(raw&&!pr.sources.length)document.querySelector('.beforeExport').prepend($('voiceArt').content.cloneNode(true))
 $('listLines').onclick=()=>showList('lines');$('listRaw').onclick=()=>showList('raw')
 for(const e of $$('[data-hear]'))e.onclick=guard(()=>{let s=pr.sources[+e.dataset.hear];return hear(e,()=>readSamples(s.id,0,s.length))})
 for(const e of $$('[data-save]'))e.onclick=guard(async()=>{
  let s=pr.sources[+e.dataset.save];if(engine)return call('folder',{type:'raw'})
  download(wave(await readSamples(s.id,0,s.length)),s.label+'_'+s.id+'.wav')
 })
 for(const e of $$('[data-goto]'))e.onclick=()=>{closeModal();move(+e.dataset.goto)}
 for(const e of $$('[data-versions]'))e.onclick=()=>showTake(+e.dataset.versions)
 for(const e of $$('[data-redo]'))e.onclick=guard(()=>startSession('one',+e.dataset.redo))
 $('sourceDir').onclick=guard(()=>call('folder'))
 $('openMix').onclick=showExport
 const el=document.querySelector('.focusRow')
 if(el)requestAnimationFrame(()=>el.scrollIntoView({block:'center'}))
}
function missingSpans(numbers){
 const blocks=[]
 for(let j=0;j<numbers.length;){
   const low=numbers[j++]
   let high=low
   while(j<numbers.length&&numbers[j]===high+1)high=numbers[j++]
   blocks.push(low===high?String(low):low+'–'+high)
 }
 return '第 '+blocks.slice(0,8).join('、')+' 句'+(blocks.length>8?'等，共 '+numbers.length+' 句':'')
}
function showExport(){
 const items=selected(),d=editList(items),missing=[],needed=pr.lines.length-items.length
 pr.lines.forEach((x,i)=>{if(!pick(i))missing.push(i+1)})
 if(!items.length){
   const any=pr.sources.length>0
   const heading=any?'还没有选用的句子':'这篇稿子还没有录音'
   const body=any?'打开「录音与选句」，试听并选择想保留的版本。':'先录一段人声，选好要保留的句子，再回来导出。'
   modal('导出配音','out','<div class="beforeExport"><h3>'+heading+'</h3><p>'+body+'</p></div>'+
      '<div class="dialogFoot"><button id="more" class="small">'+(any?'返回提词器':'录音与选句')+'</button><span class="flex"></span><button id="chooseWork" class="solid">'+ico(any?'AudioWaveform':'BookOpen')+(any?'去选句':'返回提词器')+'</button></div>')
   document.querySelector('.beforeExport').prepend($('voiceArt').content.cloneNode(true))
   $('more').onclick=any?closeModal:()=>showList()
   $('chooseWork').onclick=any?()=>showList():closeModal
   return
 }
 const label=needed?'已选'+items.length+'句':'完整配音'
 modal('导出配音','out','<div class="exportFacts"><b>'+items.length+' <small>/ '+pr.lines.length+' 句</small></b><b>'+time(d.length/SR)+' <small>时长</small></b><b>WAV <small>48 kHz · 单声道</small></b></div>'+
  (needed?'<p class="warn">'+missingSpans(missing)+'尚未选用，导出时会跳过。</p>':'<p class="tip">所有句子都已选好，按文稿顺序拼接。连续原声保持原样，换版处做短淡入淡出。</p>')+
  (pr.flags.length?'<p class="warn">另有 '+pr.flags.length+' 句带标记。标记不影响导出，可先检查。</p>':'')+
  (engine?'<p class="folder">输出位置<br><b>'+safe(workspace)+'\\导出</b></p><p class="tip">每次另存新文件。另附实际录音时间表、SRT 和纯文字稿，不匹配任何已有视频。</p>':'<div class="row"><button id="webSrt" class="small">分句 SRT</button><button id="webCSV" class="small">选句时间表</button></div>')+
  '<p id="exportStatus"></p><div class="dialogFoot"><button id="more" class="small">返回选句</button><button id="doneOpen" class="small desktop" hidden>'+ico('FolderOpen')+'打开目录</button><span class="flex"></span><button class="outline" id="listenMix">'+ico('Play')+'试听</button><button class="solid" id="output">'+ico('Download')+(needed?'导出已选句':'导出整稿')+'</button></div>')
 $('listenMix').disabled=$('output').disabled=!items.length
 $('more').onclick=()=>{if(!busy)showList()}
 $('doneOpen').onclick=guard(()=>call('folder',{type:'export'}))
 $('listenMix').onclick=guard(()=>hear($('listenMix'),()=>compose(items)))
 $('output').onclick=guard(async()=>{
  const b=$('output'),l=$('listenMix');l.disabled=b.disabled=true
  try{await exportItems(items,label)}finally{b.disabled=l.disabled=false}
 })
 if(!engine){
  for(let [k,t]of [['webCSV','csv'],['webSrt','srt']]){$(k).disabled=!items.length;$(k).onclick=()=>download(new Blob(['\ufeff'+d[t]],{type:'text/plain;charset=utf-8'}),pr.title+'.'+t)}
 }
}
function takesInit(){
 $('currentTake').onclick=()=>showTake(pr.index)
 $('browse').onclick=()=>showList()
 $('export').onclick=showExport
}
