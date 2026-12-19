// Every sentence has local version numbers. A recording ID instead spans all of its sentences.
function versionTag(i,v){return v?'V'+versionNumber(i,v):'待选'}
function recordingName(s){
 if(!s)return '来源缺失'
 return '录音 '+pad(recordNumber(s))+(s.alias?' · '+s.alias:'')
}
function recordedAt(s,full=false){
 if(!s?.when)return ''
 const d=new Date(s.when)
 return (full?pad(d.getMonth()+1)+'/'+pad(d.getDate())+' ':'')+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())
}
function versionSource(v){return pr.sources.find(s=>s.id===v?.src)}
// A take number is local to its sentence. Keep the same colour for a recording across the manuscript.
const sourceColors=['#3478ed','#079979','#9355dc','#df6c33','#d34480','#168cae','#768e26','#595ee4']
function sourceColor(n){
 if(n<0)return 'var(--dim)'
 if(pr.sources[n])n=recordNumber(pr.sources[n])-1
 return sourceColors[n]||'hsl('+Math.round(n*137.508%360)+' 65% 46%)'
}
function syncCueVersions(){
 const legend=$('sourceLegend'),has=!!pr.sources.length
 const widthChanged=has!==document.body.classList.contains('hasCueVersions')
 document.body.classList.toggle('hasCueVersions',has)
 if(widthChanged&&showing>=0)reposition(false)
 legend.hidden=!has
 if(!has){legend.replaceChildren();return}
 const sources=new Map(pr.sources.map((s,j)=>[s.id,j])),inUse=new Set()
 for(const [i,el] of lineNodes.entries()){
   const row=el.parentElement,btn=el.nextElementSibling,all=options(i),v=pick(i),n=sources.get(v?.src)??-1
   const state=n>=0?'used':all.length?'pending':'empty'
   const name=n>=0?'录音 '+pad(recordNumber(pr.sources[n])):state==='pending'?'待选':'未录'
   const tag=n>=0?versionTag(i,v):name
   row.dataset.choice=state
   row.style.setProperty('--recording',state==='pending'?'#d38c16':sourceColor(n))
   if(n>=0){row.dataset.source=n;inUse.add(n)}else delete row.dataset.source
   const label='第 '+(i+1)+' 句 · '+(n>=0?'已用 '+versionCaption(i,v):name)+(all.length?'，共 '+all.length+' 版':'')+'。打开单句选版'
   btn.title=label;btn.setAttribute('aria-label',label)
   btn.innerHTML='<span class="cueTag"><b>'+tag+'</b>'+(all.length?'<small> · '+all.length+'版</small>':'')+'</span>'+
     (n>=0?'<span class="cueSource">'+name+'</span>':'')
 }
 const ids=[...inUse].sort((a,b)=>a-b)
 legend.innerHTML=ids.slice(0,3).map(j=>'<span class="legendItem" style="--recording:'+sourceColor(j)+'" title="'+safe(recordingName(pr.sources[j]))+'"><i></i>录音 '+pad(recordNumber(pr.sources[j]))+'</span>').join('')+
   (ids.length>3?'<span class="legendMore">+'+(ids.length-3)+'</span>':'')+'<span class="openRecordings">'+ico('Layers2')+'全部录音</span>'
}
function versionCaption(i,v){
 if(!v)return options(i).length?'尚未选用':'未录音'
 const s=versionSource(v)
 return versionTag(i,v)+' · '+recordingName(s)+' · '+recordedAt(s)+' · '+seconds(v)
}
function vReady(v){
 const s=versionSource(v)
 return !!s&&Number.isInteger(v.start)&&Number.isInteger(v.end)&&v.start>=0&&v.end>v.start&&v.end<=s.length
}
function listNumbers(indices){
 const nums=[...indices].sort((a,b)=>a-b),out=[]
 if(!nums.length)return '无'
 for(let j=0;j<nums.length;){
  const start=nums[j++];let end=start
  while(j<nums.length&&nums[j]===end+1)end=nums[j++]
  out.push(start===end?String(start+1):(start+1)+'–'+(end+1))
 }
 return '第 '+out.join('、')+' 句'
}
function recordingLines(s){
 return pr.lines.flatMap((_,i)=>options(i).some(v=>v.src===s.id)?[i]:[])
}
// Persist reversible edits only. No audio or copies of script text are stored in history.
function choiceChange(i,v,range){
 if(!vReady(v)||!options(i).includes(v))return null
 const before=pick(i)?.key||null,after=v.key
 const c={i,before,after}
 if(range&&(range[0]!==v.start||range[1]!==v.end||v.partial)){
  if(!vReady({...v,start:range[0],end:range[1]}))return null
  c.trim={before:[v.start,v.end,!!v.partial],after:[range[0],range[1],false]}
 }
 return before!==after||c.trim?c:null
}
function historyForProject(){
 return pr.versionHistory||{undo:[],redo:[]}
}
function applyChoiceEdit(edit,backwards=false){
 if(session||preparing||busy||!edit?.changes.length)return false
 const from=backwards?'after':'before',to=backwards?'before':'after'
 // Check every line first. A stale redo must never replace a later recording.
 for(const c of edit.changes){
  const arr=options(c.i),v=arr.find(q=>q.key===c.after)
  if((pick(c.i)?.key||null)!==c[from]||!v||c[to]&&!arr.some(q=>q.key===c[to]))return false
  if(c.trim){
   const t=c.trim[from]
   if(v.start!==t[0]||v.end!==t[1]||!!v.partial!==t[2])return false
  }
 }
 stopPlay()
 for(const c of edit.changes){
  if(c.trim){
   const v=options(c.i).find(q=>q.key===c.after)
   ;[v.start,v.end,v.partial]=c.trim[to]
  }
  if(c[to])pr.chosen[c.i]=c[to]
  else delete pr.chosen[c.i]
 }
 return true
}
function refreshChoices(){
 pr.last=Date.now()
 nav();paint(false,lastHighlight);showSession();flush()
}
function commitChoices(label,changes){
 const edit={label,changes:changes.filter(Boolean)}
 if(!edit.changes.length)return false
 if(!applyChoiceEdit(edit)){notify('选版状态已变化，请重新核对。');return false}
 const h=pr.versionHistory=historyForProject()
 h.undo.push(edit);h.redo=[]
 if(h.undo.length>25)h.undo.shift()
 refreshChoices()
 return true
}
function pickVersion(i,v,range=null){
 if(!vReady(v))return false
 const change=choiceChange(i,v,range)
 if(!change)return pick(i)===v
 return commitChoices(titleFor(i)+' 选用 '+versionTag(i,v),[change])
}
function stepChoiceHistory(dir){
 const h=historyForProject(),edit=h[dir].at(-1)
 if(!edit)return
 if(!applyChoiceEdit(edit,dir==='undo'))return notify('这些句子的录音已变化，已保留当前选版。')
 h[dir].pop();h[dir==='undo'?'redo':'undo'].push(edit)
 refreshChoices()
 return (dir==='undo'?'已撤销':'已重做')+' · '+edit.label
}
function historyBar(){
 const h=historyForProject()
 return '<div class="choiceHistory">'+['undo','redo'].map((key,n)=>{
  const title=n?'重做':'撤销',edit=h[key].at(-1)
  return '<button class="small" id="choice'+key+'" aria-label="'+title+'选版" title="'+title+(edit?' · '+safe(edit.label):'')+'（Ctrl+'+(n?'Y':'Z')+'）"'+(edit?'':' disabled')+'>'+ico(n?'Redo2':'Undo2')+'<span>'+title+'</span></button>'
 }).join('')+'</div>'
}
function bindChoiceHistory(after){
 for(const key of ['undo','redo'])$('choice'+key).onclick=()=>{
  const message=stepChoiceHistory(key)
  if(message){after();notify(message)}
 }
}
function choiceShortcut(e){
 if(!e.ctrlKey||e.target.matches('input,select,textarea')||e.repeat)return false
 const key=e.code==='KeyY'||e.code==='KeyZ'&&e.shiftKey?'redo':e.code==='KeyZ'?'undo':''
 if(!key||!$('choice'+key))return false
 e.preventDefault();$('choice'+key).click();return true
}
function targetChoice(i,target){
 const arr=options(i)
 if(target==='latest')return arr.at(-1)
 const [kind,j]=target.split(':')
 if(kind==='source')return arr.findLast(v=>v.src===pr.sources[+j]?.id)
 if(kind==='version')return arr.find(v=>versionNumber(i,v)===Number(j)+1)
}
function batchPlan(indices,target){
 const rows=[...indices].sort((a,b)=>a-b).map(i=>{
  const v=targetChoice(i,target),old=pick(i)
  const state=!v?'missing':!vReady(v)?'invalid':old===v?'same':v.partial?'pending':'change'
  return {i,v,old,state}
 })
 return {rows,changes:rows.filter(r=>r.state==='change'),same:rows.filter(r=>r.state==='same').length,
    skipped:rows.filter(r=>!['change','same'].includes(r.state)).length}
}
function batchTargetName(target){
 if(target==='latest')return '各句最新版'
 const [kind,j]=target.split(':')
 return kind==='source'?recordingName(pr.sources[+j]):'各句 V'+(+j+1)
}
function batchOptions(){
 const sources=pr.sources.map((s,j)=>'<option value="source:'+j+'">'+safe(recordingName(s))+' · '+recordedAt(s)+' · '+recordingLines(s).length+' 句</option>').reverse()
 const numbers=new Set(pr.lines.flatMap((_,i)=>options(i).map(v=>versionNumber(i,v))))
 const byVersion=[...numbers].sort((a,b)=>a-b).map(n=>'<option value="version:'+(n-1)+'">各句 V'+n+'</option>')
 return (sources.length?'<optgroup label="按同一次录音">'+sources.join('')+'</optgroup>':'')+
  '<optgroup label="按每句的版号"><option value="latest">各句最新版</option>'+byVersion.join('')+'</optgroup>'
}
function parseLineRange(text,count){
 const s=text.trim().replace(/[～~到至–—]/g,'-').replace(/[，、；;]/g,',').replace(/\s*-\s*/g,'-').replace(/\s*,\s*/g,',').replace(/\s+/g,',')
 if(!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(s))return null
 const picked=new Set()
 for(const token of s.split(',')){
  const [a,b=a]=token.split('-').map(Number)
  if(a<1||b>count||a>b||!Number.isSafeInteger(a)||!Number.isSafeInteger(b))return null
  for(let k=a;k<=b;k++)picked.add(k-1)
 }
 return picked
}
function showList(which='raw',focus=pr.index){
 if(busy||preparing||session)return
 const latest=pr.sources.findLast(s=>s.kind!=='one')||pr.sources.at(-1)
 const view={tab:which,focus,filter:'all',query:'',checked:new Set(),last:null,scroll:null,
   target:latest?'source:'+pr.sources.indexOf(latest):'latest'}
 presentChoices(view)
}
function presentChoices(view){
 const raw=view.tab==='raw'
 modal('录音与选版','choices',
    '<div class="choiceTop"><div class="seg" role="group" aria-label="选版方式"><button id="listRaw" class="'+(raw?'sel':'')+'" aria-pressed="'+raw+'">'+ico('AudioWaveform')+'全部录音</button>'+
    '<button id="listLines" class="'+(!raw?'sel':'')+'" aria-pressed="'+(!raw)+'">'+ico('ListOrdered')+'单句选版</button></div>'+
    '<span class="choiceCount">已选用 <b>'+recorded()+'</b> / '+pr.lines.length+' 句</span><span class="flex"></span>'+historyBar()+'</div>'+
    '<div id="choicePane"></div>')
 const pane=$('choicePane')
 $('listLines').onclick=()=>{if(raw){view.rawScroll=$('recordingList').scrollTop;view.tab='lines';presentChoices(view)}}
 $('listRaw').onclick=()=>{if(!raw){view.scroll=$('choiceList').scrollTop;view.tab='raw';presentChoices(view)}}
 bindChoiceHistory(()=>{
   if(raw)view.rawScroll=$('recordingList').scrollTop;else view.scroll=$('choiceList').scrollTop
  presentChoices(view)
 })
 if(raw)recordingTab(view,pane)
 else lineTab(view,pane)
 watchVisibleSources(view,pane)
}
function compareVersions(versions){
 const gap=S(.36),starts=[]
 let size=0,shown=-1
 for(const v of versions){starts.push(size);size+=totalSamples(v)+gap}
 function highlight(seconds){
  const index=starts.findLastIndex(start=>start<=S(seconds))
  if(index===shown)return
  shown=index
  const list=$('versions'),rows=$$('.version',list)
  rows.forEach((row,k)=>row.classList.toggle('auditioning',k===index))
  const active=rows[index]
  if(active)list.scrollTop=Math.max(0,active.offsetTop-list.offsetTop-50)
  $('compareTakes').innerHTML=ico('Square')+'正在听 V'+(versions[index].serial||index+1)
 }
 return hear($('compareTakes'),async signal=>{
  const out=new Int16Array(size-gap)
  for(const [k,v] of versions.entries()){
   const pcm=await readTake(v,signal)
   signal.throwIfAborted()
   if(pcm.length!==totalSamples(v))throw Error('原声长度有变化，请检查录音文件。')
   out.set(pcm,starts[k])
  }
  highlight(0)
  return out
 },highlight)
}
function matchesChoiceQuery(i,query){
 const search=query.trim().toLowerCase()
 return !search||(/^\d+$/.test(search)?i+1===Number(search):pr.lines[i].text.toLowerCase().includes(search))
}
function lineFilter(i,key){
 const arr=options(i)
 switch(key){
  case 'multi':return arr.length>1
  case 'pending':return arr.length&&!pick(i)
  case 'marked':return pr.flags.includes(i)
  case 'none':return !arr.length
  default:return true
 }
}
function optionPill(i,v,k){
 const used=pick(i)===v,caption=safe(versionCaption(i,v)),tag=versionTag(i,v)
 return '<div class="optionPill'+(used?' used':'')+(v.partial?' tentative':'')+'" style="--recording:'+sourceColor(pr.sources.indexOf(versionSource(v)))+'">'+
    '<button class="miniListen" data-sample="'+i+','+k+'" title="试听 '+caption+'" aria-label="试听第 '+(i+1)+' 句 '+tag+'">'+ico('Play')+'</button>'+
    '<button class="takeSwitch" data-choose="'+i+','+k+'" aria-pressed="'+used+'" title="'+(used?'当前使用 ':v.partial?'待确认，打开核对 ':'选用 ')+caption+'"'+(used?' disabled':'')+'>'+
    (used?ico('Check'):v.partial?ico('CircleAlert'):'')+tag+'</button></div>'
}
function lineRow(view,i){
 const arr=options(i),v=pick(i),flag=pr.flags.includes(i)
 const meta=v?'已用 '+versionTag(i,v)+' · '+recordingName(versionSource(v))+' · '+seconds(v):arr.length?'待选版':'未录音'
 return '<div class="choiceLine'+(view.checked.has(i)?' checked':'')+(view.focus===i?' here':'')+'" data-index="'+i+'">'+
   '<label class="rowNumber"><input type="checkbox" data-mark="'+i+'" aria-label="勾选第 '+(i+1)+' 句" '+(view.checked.has(i)?'checked':'')+'><span>'+pad(i+1)+'</span></label>'+
   '<button class="lineText" data-goto="'+i+'" title="'+safe(pr.lines[i].text)+' · 返回正文定位"><b>'+safe(pr.lines[i].text)+'</b>'+
   '<small>'+(flag?'<span class="gold">已标记 · </span>':'')+'<span class="'+(v?'hasChoice':arr.length?'gold':'')+'">'+safe(meta)+'</span></small></button>'+
   '<div class="inlineOptions">'+arr.map((q,k)=>optionPill(i,q,k)).join('')+'</div>'+
   '<div class="choiceActions">'+(arr.length?'<button class="small" data-versions="'+i+'" title="对比版本或调整切点" aria-label="第 '+(i+1)+' 句版本和切点">'+ico('SlidersHorizontal')+'<span>详情</span></button>':'')+
   '<button class="small" data-redo="'+i+'" title="'+(arr.length?'重录':'单录')+'第 '+(i+1)+' 句" aria-label="'+(arr.length?'重录':'单录')+'第 '+(i+1)+' 句">'+ico('Mic')+'<span>'+(arr.length?'重录':'单录')+'</span></button></div></div>'
}
function lineTab(view,pane){
 const all=pr.lines.map((_,i)=>i)
 const filters=[['all','全部'],['multi','多版本'],['pending','待选'],['marked','已标记'],['none','未录']]
 pane.innerHTML='<div class="choiceFilter"><div class="filterTags">'+filters.map(([k,s])=>'<button class="small" data-filter="'+k+'" aria-pressed="'+(view.filter===k)+'">'+s+' <small>'+all.filter(i=>lineFilter(i,k)).length+'</small></button>').join('')+
  '</div><input id="lineSearch" type="search" placeholder="搜索台词或句号" aria-label="搜索台词或句号" value="'+safe(view.query)+'"></div>'+
  '<div class="choiceTools"><label><input type="checkbox" id="allVisible"><span id="visibleCount">全选当前结果</span></label>'+
  '<button id="openRange" class="small">'+ico('ListChecks')+'按句号勾选</button><button class="small" id="clearChecks">清空勾选</button><button class="small" id="cleanVersions" title="只清理已勾选句子里的未选用版本">'+ico('Trash2')+'清理未选版</button>'+
  '<span class="flex"></span><small class="inlineHelp">点 ▶ 试听，点版号选用。蓝色 ✓ 为当前版本。</small></div>'+
  '<div id="rangeBox" hidden><input id="lineRange" type="text" placeholder="如 1-14，21，30-36" aria-label="文稿句号范围">'+
  '<button class="small" id="applyRange">勾选范围</button><button class="small" id="rangeChapter">当前章节</button><button class="small" id="cancelRange">收起</button></div>'+
  '<div id="choiceList" tabindex="-1"></div>'+
  '<div class="choiceFoot"><b id="checkedCount"></b><select id="batchTarget" aria-label="换成哪个版本">'+batchOptions()+'</select>'+
  '<button class="solid" id="batchPreview">'+ico('Layers2')+'批量换版</button><span class="flex"></span>'+
  '<button id="openMix" class="outline">'+ico('FolderOutput')+'导出配音</button></div>'
 const list=$('choiceList')
 let visible=[]
 function updateChecks(){
  const selectedCount=visible.filter(i=>view.checked.has(i)).length
  $('allVisible').checked=visible.length>0&&selectedCount===visible.length
  $('allVisible').indeterminate=selectedCount>0&&selectedCount<visible.length
  $('allVisible').disabled=!visible.length
  $('visibleCount').textContent='全选当前 '+visible.length+' 句'
  const n=view.checked.size,extra=n-selectedCount
  $('checkedCount').textContent='勾选 '+n+' 句'+(extra?'（含未显示 '+extra+' 句）':'')
  $('checkedCount').title=listNumbers(view.checked)
  $('clearChecks').disabled=!n
  $('batchPreview').disabled=!n
  $('cleanVersions').disabled=!n
  for(const e of $$('[data-mark]',list)){
   e.checked=view.checked.has(+e.dataset.mark)
   e.closest('.choiceLine').classList.toggle('checked',e.checked)
  }
 }
 function render(reset=false){
  stopPlay()
  visible=all.filter(i=>lineFilter(i,view.filter)&&matchesChoiceQuery(i,view.query))
  list.innerHTML=visible.map(i=>lineRow(view,i)).join('')||'<p class="emptyChoices">没有匹配的句子。<button class="small" id="resetFilter">显示全部</button></p>'
  if($('resetFilter'))$('resetFilter').onclick=()=>{view.query='';view.filter='all';view.scroll=0;presentChoices(view)}
  if(reset)list.scrollTop=0
  else if(view.scroll!==null)list.scrollTop=view.scroll
  else{
   const focusRow=list.querySelector('.here')
   if(focusRow){
    const top=focusRow.getBoundingClientRect().top-list.getBoundingClientRect().top
    const anchor=focusRow.offsetHeight*Math.floor(list.clientHeight*.36/Math.max(1,focusRow.offsetHeight))
    list.scrollTop=top-anchor
   }
  }
  updateChecks()
 }
 function detail(i,key){
  view.scroll=list.scrollTop;view.focus=i
  showTake(i,key,view)
 }
 function mark(i,yes){if(yes)view.checked.add(i);else view.checked.delete(i)}
 list.onclick=guard(e=>{
  const el=e.target.closest('input,button')
  if(!el)return
  const d=el.dataset
  if('mark' in d){
   const i=+d.mark,a=visible.indexOf(view.last),b=visible.indexOf(i)
   if(e.shiftKey&&a>=0)for(let t=Math.min(a,b);t<=Math.max(a,b);t++)mark(visible[t],el.checked)
   else mark(i,el.checked)
   view.last=i;updateChecks();return
  }
  if('sample' in d){
   const [i,k]=d.sample.split(',').map(Number)
   return hear(el,signal=>readTake(options(i)[k],signal))
  }
  if('choose' in d){
   const [i,k]=d.choose.split(',').map(Number),v=options(i)[k]
   if(v.partial)return detail(i,v.key)
   if(!vReady(v))return notify('这一版的来源或切点无效，原选版已保留。')
   if(!pickVersion(i,v))return
   view.scroll=list.scrollTop;view.focus=i;presentChoices(view)
   return
  }
  if('goto' in d){closeModal();move(+d.goto);return}
  if('versions' in d)return detail(+d.versions,null)
  if('redo' in d)return startSession('one',+d.redo)
 })
 for(const btn of $$('[data-filter]',pane))btn.onclick=()=>{
  view.filter=btn.dataset.filter;view.last=null
  for(const item of $$('[data-filter]',pane))item.setAttribute('aria-pressed',String(item===btn))
  render(true)
 }
 $('lineSearch').oninput=e=>{view.query=e.target.value;view.last=null;render(true)}
 $('allVisible').onchange=e=>{for(const i of visible)mark(i,e.target.checked);view.last=null;updateChecks()}
 $('clearChecks').onclick=()=>{view.checked.clear();view.last=null;updateChecks()}
 $('openRange').onclick=()=>{$('rangeBox').hidden=!$('rangeBox').hidden;if(!$('rangeBox').hidden)$('lineRange').focus()}
 $('cancelRange').onclick=()=>$('rangeBox').hidden=true
 function addRange(set){
  if(!set)return notify('请输入 1 到 '+pr.lines.length+' 之间的句号，例如 1-5，8。')
  set.forEach(i=>view.checked.add(i));view.last=null;$('rangeBox').hidden=true;updateChecks()
 }
 $('applyRange').onclick=()=>addRange(parseLineRange($('lineRange').value,pr.lines.length))
 $('lineRange').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('applyRange').click()}}
 $('rangeChapter').onclick=()=>addRange(all.filter(i=>pr.lines[i].ch===pr.lines[pr.index].ch))
 $('batchTarget').value=view.target
 $('batchTarget').onchange=e=>view.target=e.target.value
 $('batchPreview').onclick=()=>{view.scroll=list.scrollTop;showBatch(view,view.checked,view.target)}
 $('cleanVersions').onclick=()=>cleanUnused(view,new Set(view.checked))
 $('openMix').onclick=()=>showExport(view)
 render()
}
function recordingTab(view,pane){
 const cards=pr.sources.map((s,j)=>{
  const ids=recordingLines(s),hits=ids.filter(i=>pick(i)?.src===s.id).length
  const name=recordingName(s)
  return '<article class="sourceCard" style="--recording:'+sourceColor(j)+'"><div class="sourceMain"><button class="listen miniListen" data-hear="'+j+'" title="播放整条'+(baked(s)?'优化音频':'原声')+'" aria-label="播放 '+safe(name)+(baked(s)?' 的优化音频':' 的原声')+'">'+ico('Play')+'</button>'+
   '<div class="sourceInfo"><div class="sourceName"><b>'+safe(name)+'</b><button class="small" data-alias="'+j+'" title="给这次录音起个名字" aria-label="重命名录音 '+recordNumber(s)+'">'+ico('SquarePen')+'</button></div>'+
   '<small>'+recordedAt(s,true)+' · '+(s.kind==='one'?'单句补录':'连续录音')+' · '+seconds({start:0,end:s.length})+'</small></div>'+
   '<div class="sourceUsage"><b>'+(s.waiting?'待入轨 '+s.waiting.length+' 版':'已用 '+hits+' / '+ids.length+' 句')+'</b><div><i style="width:'+(ids.length?hits/ids.length*100:0)+'%"></i></div></div></div>'+
   '<div class="sourceButtons"><span class="sourceSpan" title="'+listNumbers(ids)+'">'+(ids.length?listNumbers(ids):'尚无分句')+'</span>'+
   '<button class="small" data-save="'+j+'">'+ico(engine?'FolderOpen':'Download')+(engine?'原声目录':'下载')+'</button>'+
   '<button class="outline" data-select-source="'+j+'" '+(ids.length?'':'disabled')+'>勾选这批</button>'+
   '<button class="solid" data-source-use="'+j+'" '+(ids.length?'':'disabled')+'>按这次换版</button></div>'+sourceTools(s,j)+'</article>'
 }).reverse().join('')
 pane.innerHTML='<div class="sourceActions"><span>色标对应正文底色，点 ▶ 听整条</span><span class="flex"></span>'+
  '<button class="small" id="trackFx">'+ico('SlidersHorizontal')+'旧录音调音</button>'+
  '<button class="small" id="cleanUnused" '+(pr.sources.length?'':'disabled')+'>'+ico('ListChecks')+'清理未用</button>'+
  '<button class="small" id="openRecycle">'+ico('Trash2')+'回收站'+(trashCount()?' · '+trashCount():'')+'</button></div>'+
    '<div id="recordingList">'+(cards||'<p class="emptyChoices">录音结束后，你可以在这里听完整原声、命名和换版。</p>')+'</div>'+
    '<div class="choiceFoot"><button id="sourceDir" class="small desktop">'+ico('FolderOpen')+'录音目录</button><button id="processedDir" class="small desktop">'+ico('FolderOpen')+'优化录音</button><span class="flex"></span><button class="outline" id="openMix">'+ico('FolderOutput')+'导出配音</button></div>'
 const list=$('recordingList')
 list.scrollTop=view.rawScroll||0
 for(const el of $$('[data-hear]',pane))el.onclick=guard(()=>{
  const s=pr.sources[+el.dataset.hear]
  return hear(el,signal=>readSamples(baked(s)||s.id,0,s.length,signal))
 })
 for(const el of $$('[data-save]',pane))el.onclick=guard(async()=>{
  const s=pr.sources[+el.dataset.save]
  if(engine)return call('folder',{type:'raw'})
  download(wave(await readSamples(s.id,0,s.length)),s.label+'_'+s.id+'.wav')
 })
 for(const el of $$('[data-alias]',pane))el.onclick=()=>{
  const j=+el.dataset.alias,s=pr.sources[j],box=el.parentElement
  box.innerHTML='<input type="text" aria-label="录音备注名" maxlength="30" placeholder="例如 关降噪" value="'+safe(s.alias||'')+'"><button class="small" title="保存名称">'+ico('Check')+'</button><button class="small" title="取消改名">'+ico('X')+'</button>'
  const input=box.querySelector('input'),[ok,cancel]=box.querySelectorAll('button')
  function finish(save){
   if(save){s.alias=input.value.trim().slice(0,30);nav();showSession();flush()}
   view.rawScroll=list.scrollTop;presentChoices(view)
  }
  input.onkeydown=e=>{
   if(e.isComposing)return
   if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(e.key==='Enter')}
  }
  ok.onclick=()=>finish(true);cancel.onclick=()=>finish(false)
  input.focus();input.select()
 }
 for(const el of $$('[data-select-source]',pane))el.onclick=()=>{
  const j=+el.dataset.selectSource
  view.checked=new Set(recordingLines(pr.sources[j]));view.tab='lines';view.filter='all';view.query='';view.last=null
  view.target='source:'+j;view.focus=[...view.checked][0];view.scroll=null;view.rawScroll=list.scrollTop
  presentChoices(view)
 }
 for(const el of $$('[data-source-use]',pane))el.onclick=()=>{
  const j=+el.dataset.sourceUse
  view.rawScroll=list.scrollTop
  showBatch(view,recordingLines(pr.sources[j]),'source:'+j)
 }
 $('sourceDir').onclick=guard(()=>call('folder'))
 bindSourceTools(view,pane)
 $('openMix').onclick=()=>showExport(view)
}
function showBatch(view,indices,target){
 const plan=batchPlan(indices,target),changes=plan.changes
 const label=batchTargetName(target)
 const desc={same:'已在使用',pending:'待确认，跳过',missing:'没有这版',invalid:'切点或来源无效'}
 const before=changes.filter(r=>r.old).map(r=>({i:r.i,v:r.old}))
 const after=changes.map(r=>({i:r.i,v:r.v}))
 const rows=plan.rows.map(r=>{
  const change=r.state==='change'
  return '<div class="changeLine '+(change?'changing':'')+'"><span class="num">'+pad(r.i+1)+'</span><b title="'+safe(pr.lines[r.i].text)+'">'+safe(pr.lines[r.i].text)+'</b>'+
   '<div class="changeTags"><span title="'+safe(versionCaption(r.i,r.old))+'">'+(r.old?versionTag(r.i,r.old):'未选')+'</span>'+
   (change?ico('ArrowRight')+'<strong title="'+safe(versionCaption(r.i,r.v))+'">'+versionTag(r.i,r.v)+'</strong>':'<small>'+desc[r.state]+'</small>')+'</div>'+
   '<span class="changeOrigin">'+(change?safe(recordingName(versionSource(r.v))):'保持原样')+'</span></div>'
 }).join('')
 modal('核对批量换版','choices batch',
  '<div class="planHead"><div><small>换成</small><b>'+safe(label)+'</b></div><div class="planTotals">'+
  '<span><b>'+changes.length+'</b> 句更换</span><span>'+plan.same+' 句已在用</span><span>'+plan.skipped+' 句跳过</span></div></div>'+
  '<div class="planInfo"><span>仅核对 '+plan.rows.length+' 句，另外 '+(pr.lines.length-plan.rows.length)+' 句不变。保留原声、切点和标记。</span></div>'+
  '<div id="changeList">'+rows+'</div>'+
  '<div class="choiceFoot"><button id="backBatch" class="small">'+ico('ArrowLeft')+'返回</button>'+
  '<div class="compareTools"><button id="beforeBatch" title="只听更换前已选用的 '+before.length+' 句" class="outline" '+(before.length?'':'disabled')+'>'+ico('Play')+'换前 '+before.length+' 句</button>'+
  '<button id="afterBatch" title="只听即将更换的 '+after.length+' 句" class="outline" '+(after.length?'':'disabled')+'>'+ico('Play')+'换后 '+after.length+' 句</button></div>'+
  '<span class="flex"></span><button class="solid" id="applyBatch" '+(changes.length?'':'disabled')+'>'+ico('Check')+(changes.length?'确认更换 '+changes.length+' 句':'无需更换')+'</button></div>')
 $('backBatch').onclick=()=>presentChoices(view)
 for(const [key,items] of [['beforeBatch',before],['afterBatch',after]]){
  $(key).onclick=guard(()=>hear($(key),signal=>compose(items,signal)))
 }
 $('applyBatch').onclick=()=>{
  if(!changes.length||changes.some(r=>pick(r.i)!==r.old||targetChoice(r.i,target)!==r.v||r.v.partial||!vReady(r.v)))return notify('选版状态已变化，请返回重新核对。')
  const edits=changes.map(r=>choiceChange(r.i,r.v))
  if(edits.some(x=>!x)||!commitChoices(changes.length+' 句换成 '+label,edits))return
  view.checked.clear();view.last=null;view.focus=changes[0].i
  presentChoices(view)
  notify('已换 '+changes.length+' 句，其他句子不变。可点右上角「撤销」。')
 }
}
