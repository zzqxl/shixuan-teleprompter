function binHeading(entry){
 if(entry.source)return entry.name+' · 整条录音'
 if(entry.rows.length===1){
  const {i,v}=entry.rows[0]
  return titleFor(i)+' '+versionTag(i,v)+' · '+entry.name
 }
 return entry.name+' · '+entry.rows.length+' 个句子版本'
}
function deleteSource(s,view){
 rememberView(view)
 removalDialog([deletionPlan(s)],view)
}
function deleteSingle(i,v,view,back){
 removalDialog([deletionPlan(sourceOf(v),(_,q)=>q===v)],view,back)
}
function cleanUnused(view,scope=null){
 rememberView(view)
 const plans=pr.sources.map(s=>deletionPlan(s,scope?(i,v)=>scope.has(i)&&!!pick(i)&&v!==pick(i):null))
  .filter(x=>!scope||x.rows.length)
 removalDialog(plans,view,null,scope?'versions':'sources')
}
function removalDialog(plans,view,back=null,bulk=''){
 if(view?.target?.startsWith('source:'))view.sourceId=pr.sources[+view.target.split(':')[1]]?.id
 const whole=bulk==='sources'||plans[0]?.whole
 const impacted=bulk?[]:plans.flatMap(x=>x.used)
 const allowed=x=>deletionValid(x)&&(!bulk||!x.used.length)
 const good=plans.filter(allowed)
 const chosen=new Set(good)
 const row=plan=>{
  const {s,rows,used}=plan,ok=allowed(plan)
  const label=whole?recordingName(s):!bulk?titleFor(rows[0].i)+' '+versionTag(rows[0].i,rows[0].v)+' · '+recordingName(s):recordingName(s)
  const affected=[...new Set(rows.map(r=>r.i))]
  const summary=used.length?'已选用 '+listNumbers(used):!ok?'优化中，暂不删除':rows.length?listNumbers(affected):s.waiting?.length?'尚未入轨':'没有分句'
  const duration=s.length<SR*60?(s.length/SR).toFixed(2)+' 秒':time(s.length/SR)
  return '<label class="binLine'+(!ok?' protected':'')+'">'+(bulk?'<input type="checkbox" data-bin-choice="'+plans.indexOf(plan)+'" '+(ok?'checked':'disabled')+'>':'')+
   '<span class="binMain"><b>'+safe(label)+'</b><small>'+summary+'</small></span><span class="binNum">'+(used.length&&bulk?'已保护':!ok?'处理中':whole?duration+' · '+(rows.length||s.waiting?.length||0)+' 版':rows.length+' 版')+'</span></label>'
 }
 const title=bulk==='sources'?'清理未使用的录音':bulk?'清理未选用版本':whole?'删除整条录音':'删除单句版本'
 const intro=bulk==='sources'?'仅勾选整条都没用到的录音。只要仍有一句在用，就会自动保护。':bulk?'仅清理勾选范围里已有选用结果的句子。保留当前选用、待选句和整条音频。':whole?'移走该录音及其全部句子版本。可以在回收站中还原。':'只移走这个版本。其他句子、整条原声和优化音频都会保留。'
 modal(title,'binDialog',
  '<div class="binIntro">'+ico('Trash2')+'<span>'+intro+'</span></div>'+
  '<div class="binList">'+([...good,...plans.filter(p=>!allowed(p))].map(row).join('')||'<div class="binEmpty">当前范围没有可清理的内容</div>')+'</div>'+
  (impacted.length?'<label class="binRisk"><input type="checkbox" id="ackChosen"><span>确认取消 '+listNumbers(impacted)+' 的选用。这些句子将留空，导出会跳过，不会自动换版。</span></label>':'')+
  '<div class="dialogFoot"><button class="small" id="backRemove">取消</button><span class="flex"></span><small id="binSummary"></small>'+
  '<button id="moveToBin" class="solid danger">'+ico('Trash2')+'移入回收站</button></div>')
 const button=$('moveToBin'),ack=$('ackChosen')
 function refresh(){
  const total=[...chosen].reduce((a,x)=>a+(x.rows.length||x.s.waiting?.length||0),0)
  $('binSummary').textContent=!good.length?'没有可删除的内容':(whole?chosen.size+' 条录音 · ':'')+total+' 个版本'
  button.disabled=!chosen.size||!!ack&&!ack.checked
 }
 if(ack)ack.onchange=refresh
 for(const el of $$('[data-bin-choice]'))el.onchange=()=>{
  const x=plans[+el.dataset.binChoice]
  if(el.checked&&allowed(x))chosen.add(x);else chosen.delete(x)
  refresh()
 }
 $('backRemove').onclick=()=>back?back():returnView(view)
 button.onclick=guard(async()=>{
  if(button.disabled)return
  button.disabled=true
  try{
   await trashPlans([...chosen],!!ack?.checked)
   if(!whole&&!bulk&&options(plans[0].rows[0].i).length)showTake(plans[0].rows[0].i,null,view)
   else returnView(view)
   notify('已移入回收站。可从「全部录音」还原。')
  }catch(e){refresh();throw e}
 })
 refresh()
}
function openRecycle(view){
 rememberView(view)
 const entries=pr.trash||[]
 modal('录音回收站','binDialog', '<div class="binIntro">'+ico('RotateCcw')+'<span>还原时保留原编号和切点，已有选用不会被替换。只有永久删除整条录音才清除音频文件。</span></div>'+
  '<div class="binList">'+(entries.map((e,j)=>{
   const blocked=!e.source&&!pr.sources.some(s=>s.id===e.src)
   return '<div class="binLine"><span class="binMain"><b>'+safe(binHeading(e))+'</b><small>'+recordedAt(e,true)+' · '+(blocked?'请先还原整条录音':e.rows.length?listNumbers([...new Set(e.rows.map(r=>r.i))]):'没有分句')+'</small></span>'+
    '<button class="outline" data-restore="'+j+'" '+(blocked?'disabled':'')+'>'+ico('RotateCcw')+'还原</button>'+
    '<button class="small dangerLink" data-purge="'+j+'">永久删除</button></div>'
  }).join('')||'<div class="binEmpty">'+ico('Trash2')+'回收站是空的</div>')+'</div>'+
  '<div class="dialogFoot"><button class="small" id="backBin">'+ico('ArrowLeft')+'返回选版</button><span class="flex"></span><button class="outline dangerLink" id="emptyBin" '+(entries.length?'':'disabled')+'>清空回收站</button></div>')
 $('backBin').onclick=()=>returnView(view)
 for(const el of $$('[data-restore]'))el.onclick=guard(async()=>{
  if(busy||el.disabled)return
  const e=entries[+el.dataset.restore]
  el.disabled=true
  try{
   const kept=await restoreTrash(e)
   openRecycle(view);notify(kept?'已还原，保留了 '+kept+' 句后选的版本。':'已还原 · '+binHeading(e))
  }finally{el.disabled=false}
 })
 for(const el of $$('[data-purge]'))el.onclick=()=>confirmPurge(purgeSet(entries[+el.dataset.purge]),view)
 $('emptyBin').onclick=()=>confirmPurge([...entries],view)
}
function confirmPurge(entries,view){
 const count=entries.filter(e=>e.source).length
 modal('确认永久删除','binDialog','<div class="binIntro dangerLink">'+ico('TriangleAlert')+'<span>'+
  (count?'将永久移除 '+count+' 条录音的原声、优化音频、处理记录及其关联句子版本。已导出文件保留。':'只删除以下句子版本的回收记录，整条音频文件保留。')+'</span></div>'+
  '<div class="binList">'+entries.map(e=>'<div class="binLine"><b>'+safe(binHeading(e))+'</b></div>').join('')+'</div>'+
  '<label class="binRisk"><input type="checkbox" id="ackPurge"><span>我确认永久删除以上内容，操作无法撤销。</span></label>'+
  '<div class="dialogFoot"><button class="outline" id="backPurge">取消</button><span class="flex"></span><button class="solid danger" id="doPurge" disabled>'+ico('Trash2')+'永久删除</button></div>')
 $('backPurge').onclick=()=>openRecycle(view)
 $('ackPurge').onchange=()=>$('doPurge').disabled=!$('ackPurge').checked
 $('doPurge').onclick=guard(async()=>{
  if(!$('ackPurge').checked||busy)return
  $('doPurge').disabled=$('backPurge').disabled=$('ackPurge').disabled=true
  try{await purgeTrash(entries);openRecycle(view);notify('已永久删除 '+entries.length+' 条回收记录。')}
  catch(e){openRecycle(view);throw e}
 })
}
