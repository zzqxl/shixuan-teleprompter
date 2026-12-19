
function showTake(i,preferred=null,view=null,drafts=new Map()){
 if(!pr.lines[i])return
 const arr=options(i)
 const v=arr.find(q=>q.key===preferred)||pick(i)||arr.at(-1)
 if(!v){
   move(i);closeModal();return
 }
 const file=sourceOf(v),current=pick(i)
 if(view)view.focus=i
 const list=pr.lines.flatMap((l,n)=>options(n).length&&(!view||lineFilter(n,view.filter)&&matchesChoiceQuery(n,view.query))?[n]:[])
 const prev=list.findLast(n=>n<i),next=list.find(n=>n>i)
 modal('第 '+(i+1)+' 句 · 试听与选版','cut',
  '<div class="cutTools"><button class="small" id="backTakes">'+ico('ArrowLeft')+(view?'返回列表':'全部录音')+'</button>'+
  '<button class="small" id="prevCut" title="上一条有录音的句子">'+ico('ChevronLeft')+'上一句</button><button class="small" id="nextCut" title="下一条有录音的句子">下一句'+ico('ChevronRight')+'</button><span class="flex"></span>'+historyBar()+'</div>'+
  '<p class="quote">'+safe(pr.lines[i].text)+'</p>'+
  '<div class="cutSummary"><span>当前选用 <b>'+(current?versionTag(i,current):'未选')+'</b> · 共 '+arr.length+' 版</span>'+(file.render?'<button class="small" id="compareRaw">'+ico('ArrowLeftRight')+'原声对比</button>':'')+(arr.length>1?'<button id="compareTakes" class="small">'+ico('ListMusic')+'依次对比</button>':'')+'</div>'+
  '<div id="versions">'+arr.map((q,k)=>'<div class="version '+(q===v?'focused ':'')+(q===current?'activeVersion':'')+'"><button class="listen miniListen" data-listen="'+k+'" title="试听 '+versionTag(i,q)+'" aria-label="试听 '+versionTag(i,q)+'">'+ico('Play')+'</button>'+
  '<button data-ver="'+k+'" class="pick" aria-pressed="'+(q===v)+'" title="打开这版的切点"><b>'+versionTag(i,q)+'<span style="--recording:'+sourceColor(pr.sources.indexOf(versionSource(q)))+'">'+safe(recordingName(versionSource(q)))+'</span></b><small>'+recordedAt(versionSource(q),true)+' · '+seconds(q)+(baked(versionSource(q))?' · 已优化':'')+(q.partial?' · 待确认':'')+'</small></button>'+
  (q===current?'<span class="selectedLabel">'+ico('Check')+'已选用</span>':'<button class="outline" data-pick="'+k+'">'+(q.partial?'确认选用':'用这版')+'</button>')+'<button class="small dangerLink dropVer" data-remove-version="'+k+'" aria-label="删除 '+versionTag(i,q)+'" title="删除 '+versionTag(i,q)+'">'+ico('Trash2')+'</button></div>').join('')+'</div>'+
  '<div class="row trimName"><b>调整 '+versionTag(i,v)+' 切点</b><small id="editStatus" class="gold"></small><span class="flex"></span><button class="small" id="resetTrim">'+ico('RotateCcw')+'原始切点</button></div>'+
  '<div class="waveBox"><canvas id="wave" width="1160" height="170"></canvas></div>'+
  '<div class="row handles">'+['入点','出点'].map((t,j)=>'<div><small>'+t+'</small><button data-nudge="'+j+',-1" aria-label="'+t+'往前 50 毫秒">−</button><b class="num" id="stamp'+j+'"></b><button data-nudge="'+j+',1" aria-label="'+t+'往后 50 毫秒">+</button></div>').join('')+'</div>'+
  '<div class="row"><small>拖动波形两端微调，或用加减键每次调 0.05 秒。</small><span class="flex"></span><button class="small" id="joinPreview" title="带上前后两句的一小段一起听">听衔接</button><button class="small" id="hearTrim">'+ico('Play')+'听选区</button></div>'+
  '<div class="dialogFoot"><button class="outline" id="again">'+ico('RotateCcw')+'重录这句</button><span class="flex"></span><button id="useNext" class="outline">选用并录下一句</button><button id="useCut" class="solid">'+ico('Check')+'保存并选用</button></div>')
 let range=drafts.get(v.key)?.slice()||[v.start,v.end],buffer=null,currentSample=0
 function asEdited(q){
  const cut=q===v?range:drafts.get(q.key)
  return cut?{...q,start:cut[0],end:cut[1]}:q
 }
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
  const dirty=range[0]!==v.start||range[1]!==v.end
  if(dirty)drafts.set(v.key,range.slice());else drafts.delete(v.key)
  $('editStatus').textContent=dirty?'未保存':v.partial?'待确认':''
  if(buffer&&!dirty){
   const start=Math.max(0,range[0]-left),end=Math.min(buffer.length,range[1]-left)
   let peak=0
   for(let j=start;j<end;j++)peak=Math.max(peak,Math.abs(buffer[j]))
   if(peak>32538)$('editStatus').textContent='本句峰值高'
   else if(peak<33)$('editStatus').textContent='声音很小，请核对'
  }
 }
 function reload(){
   const point=left
   readSamples(baked(file)||v.src,left,right-left).then(p=>{if(point!==left)return;buffer=p;draw()}).catch(warn)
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
 bindChoiceHistory(()=>showTake(i,null,view))
 if(view)$('backTakes').dataset.return='list'
 $('prevCut').disabled=prev===undefined;$('nextCut').disabled=next===undefined
 $('prevCut').onclick=()=>showTake(prev,null,view,drafts)
 $('nextCut').onclick=()=>showTake(next,null,view,drafts)
 const active=$('versions').querySelector('.focused')
 if(active)$('versions').scrollTop=Math.max(0,active.offsetTop-$('versions').offsetTop-55)
 for(const el of $$('[data-ver]'))el.onclick=()=>showTake(i,arr[+el.dataset.ver].key,view,drafts)
 for(const el of $$('[data-listen]'))el.onclick=guard(()=>hear(el,signal=>readTake(asEdited(arr[+el.dataset.listen]),signal)))
 for(const el of $$('[data-remove-version]'))el.onclick=()=>deleteSingle(i,arr[+el.dataset.removeVersion],view,()=>showTake(i,v.key,view,drafts))
 if($('compareRaw'))$('compareRaw').onclick=()=>compareRecorded(file,range[0],range[1],()=>showTake(i,v.key,view,drafts),titleFor(i)+' '+versionTag(i,v))
 for(const el of $$('[data-pick]'))el.onclick=()=>{
  const choice=arr[+el.dataset.pick],q=asEdited(choice)
  if(!pickVersion(i,choice,[q.start,q.end]))return notify('不能选用这版，请核对原声和切点。')
  drafts.delete(choice.key);showTake(i,choice.key,view,drafts)
 }
 if($('compareTakes'))$('compareTakes').onclick=guard(()=>compareVersions(arr.map(asEdited)))
 $('hearTrim').onclick=guard(()=>hear($('hearTrim'),signal=>readTake(asEdited(v),signal),t=>{currentSample=range[0]+t*SR;draw()}))
 $('resetTrim').onclick=()=>{stopPlay();range=v.original.slice();currentSample=0;draw()}
 $('joinPreview').hidden=!pick(i-1)&&!pick(i+1)
 $('joinPreview').onclick=guard(()=>hear($('joinPreview'),signal=>{
  const a=pick(i-1),b=pick(i+1),items=[]
  if(a)items.push({v:{...a,start:Math.max(a.start,a.end-S(1.9))}})
  items.push({v:{...v,start:range[0],end:range[1]}})
  if(b)items.push({v:{...b,end:Math.min(b.end,b.start+S(1.9))}})
  return compose(items,signal)
 }))
 $('useNext').hidden=i===pr.lines.length-1
 $('useNext').onclick=guard(async()=>{if(!pickVersion(i,v,range))return notify('请核对选区');closeModal();await startSession('one',i+1)})
 $('again').onclick=guard(()=>startSession('one',i))
 $('backTakes').onclick=()=>view?presentChoices(view):showList('raw',i)
 $('useCut').onclick=()=>{
  if(!pickVersion(i,v,range))return notify('请核对选区')
  if(view)presentChoices(view);else closeModal()
  notify('第 '+(i+1)+' 句已选 V'+(versionNumber(i,v))+'，其余句子不变。')
 }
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
function showExport(view=null){
 if(exportBlocked()||pendingSources().length){
  showList()
  notify('还有录音待优化。完成后即可导出，也可以在录音卡片里处理失败的任务。',5800)
  return
 }
 const items=selected(),d=editList(items),missing=[],needed=pr.lines.length-items.length
 pr.lines.forEach((x,i)=>{if(!pick(i))missing.push(i+1)})
 if(!items.length){
   const any=pr.sources.length>0
   const heading=any?'还没有选用的句子':'这篇稿子还没有录音'
   const body=any?'打开「录音与选版」，试听并选择想保留的版本。':'先录一段人声，选好要保留的句子，再回来导出。'
   modal('导出配音','out','<div class="beforeExport"><h3>'+heading+'</h3><p>'+body+'</p></div>'+
      '<div class="dialogFoot"><button id="more" class="small">'+(any?'返回提词器':'录音与选版')+'</button><span class="flex"></span><button id="chooseWork" class="solid">'+ico(any?'AudioWaveform':'BookOpen')+(any?'去选句':'返回提词器')+'</button></div>')
   document.querySelector('.beforeExport').prepend($('voiceArt').content.cloneNode(true))
   $('more').onclick=any?closeModal:()=>showList()
   $('chooseWork').onclick=any?()=>showList('lines'):closeModal
   return
 }
 const label=needed?'已选'+items.length+'句':'完整配音'
 const enhanced=items.filter(x=>activeSound(x.v)).length
 modal('导出配音','out','<div class="exportFacts"><b>'+items.length+' <small>/ '+pr.lines.length+' 句</small></b><b>'+time(d.length/SR)+' <small>时长</small></b><b>WAV <small>48 kHz · 单声道</small></b></div>'+
  (needed?'<p class="warn">'+missingSpans(missing)+'尚未选用，导出时会跳过。</p>':'<p class="tip">所有句子都已选好，按文稿顺序拼接。换版或美化设置变化处做短淡入淡出。</p>')+
  '<div class="mixVoice"><label for="mixMode">导出声音</label><select id="mixMode">'+
  '<option value="raw">原声版</option><option value="active" '+(enhanced?'selected':'disabled')+'>美化版</option><option value="both" '+(enhanced?'':'disabled')+'>原声版 + 美化版</option></select>'+
  '<small id="mixInfo"></small></div>'+
  (pr.flags.length?'<p class="warn">另有 '+pr.flags.length+' 句带标记。标记不影响导出，可先检查。</p>':'')+
  (engine?'<p class="folder">输出位置<br><b>'+safe(workspace)+'\\导出</b></p><p class="tip">每次另存新文件。另附实际录音时间表、SRT 和纯文字稿，不匹配任何已有视频。</p>':'<div class="row"><button id="webSrt" class="small">分句 SRT</button><button id="webCSV" class="small">选句时间表</button></div>')+
  '<p id="exportStatus"></p><div class="dialogFoot"><button id="more" class="small">返回选句</button><button id="doneOpen" class="small desktop" hidden>'+ico('FolderOpen')+'打开目录</button><span class="flex"></span><button class="outline" id="listenMix">'+ico('Play')+'试听</button><button class="solid" id="output">'+ico('Download')+(needed?'导出已选句':'导出整稿')+'</button></div>')
 $('listenMix').disabled=$('output').disabled=!items.length
 $('more').onclick=()=>{if(!busy){if(view)presentChoices(view);else showList('lines')}}
 $('doneOpen').onclick=guard(()=>call('folder',{type:'export'}))
 const menu=$('mixMode')
 function explain(){
  $('mixInfo').textContent=!enhanced?'已选句均为原声。需要优化时，可在「全部录音」里为原声选择重新优化。':menu.value==='raw'?'使用已选版本和切点，不加美化。':(menu.value==='both'?'分别另存两份，试听播放美化版。':'')+'已选 '+items.length+' 句，其中 '+enhanced+' 句使用美化。'
 }
 menu.onchange=()=>{stopPlay();explain()};explain()
 $('listenMix').onclick=guard(()=>hear($('listenMix'),signal=>compose(items,signal,menu.value==='raw'?'raw':'active')))
 $('output').onclick=guard(async()=>{
  const b=$('output'),l=$('listenMix');l.disabled=b.disabled=menu.disabled=true
  try{await exportItems(items,label,menu.value)}finally{b.disabled=l.disabled=menu.disabled=false}
 })
 if(!engine){
  for(let [k,t]of [['webCSV','csv'],['webSrt','srt']]){$(k).disabled=!items.length;$(k).onclick=()=>download(new Blob(['\ufeff'+editList(items,menu.value)[t]],{type:'text/plain;charset=utf-8'}),pr.title+'.'+t)}
 }
}
function takesInit(){
 $('currentTake').onclick=$('sourceLegend').onclick=$('browse').onclick=()=>showList()
 $('export').onclick=()=>showExport()
}
