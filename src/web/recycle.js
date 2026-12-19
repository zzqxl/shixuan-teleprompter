// Deleting a sentence only removes a reference. A whole source carries all of
// its remaining cuts to the bin. Keep numbers stable when arrays have holes.
function reserveNumbers(p){
 let n=p.recordSeq||0
 p.sources.forEach((s,i)=>{s.serial??=i+1;n=Math.max(n,s.serial)})
 p.recordSeq=n
 const totals=p.versionSeq??={}
 for(const [i,arr] of Object.entries(p.versions))arr.forEach((v,j)=>{
  v.serial??=j+1;totals[i]=Math.max(totals[i]||0,v.serial)
 })
}
function recycleRows(s,only=null){
 return pr.lines.flatMap((_,i)=>options(i).filter(v=>v.src===s.id&&(!only||only(i,v)))
  .map(v=>({i,v,selected:pick(i)===v})))
}
function deletionPlan(s,only=null){
 const rows=recycleRows(s,only)
 return {s,whole:!only,rows,used:rows.filter(r=>r.selected).map(r=>r.i)}
}
function deletionValid(plan){
 if(!pr.sources.includes(plan.s)||processing.has(plan.s.id)||plan.s.job&&!plan.s.job.error)return false
 if(plan.whole&&recycleRows(plan.s).length!==plan.rows.length)return false
 return plan.rows.every(({i,v,selected})=>options(i).includes(v)&&selected===(pick(i)===v))
}
function trashCount(){return pr.trash?.length||0}
function rememberView(view){
 if(!view)return
 if($('recordingList'))view.rawScroll=$('recordingList').scrollTop
 if($('choiceList'))view.scroll=$('choiceList').scrollTop
}
function returnView(view){
 if(!view)return showList()
 if(view.sourceId)view.target='source:'+pr.sources.findIndex(s=>s.id===view.sourceId)
 if(!view.target||view.target==='source:-1'||view.target.startsWith('source:')&&!pr.sources[+view.target.split(':')[1]])view.target='latest'
 presentChoices(view)
}
async function changeLibrary(fn){
 if(session||busy||preparing)throw Error('请先完成当前操作。')
 stopPlay()
 const owner=pr,prev=structuredClone({versions:pr.versions,chosen:pr.chosen,versionHistory:pr.versionHistory,
  trash:pr.trash,voiceFx:pr.voiceFx,last:pr.last})
 const sources=pr.sources.slice()
 busy=true
 try{
  reserveNumbers(pr);fn()
  pr.last=Date.now()
  await flush()
  if(writeFail){
   Object.assign(owner,prev,{sources})
   throw Error('无法保存选版，已取消修改。请检查存储空间。')
  }
 }finally{busy=false;nav();paint(false,lastHighlight);showSession()}
}
async function trashPlans(plans,allowSelected=false){
 if(!plans.length||plans.some(x=>!deletionValid(x)||!allowSelected&&x.used.length))throw Error('录音或选版已变化，请返回重新核对。')
 const deleted=new Set()
 await changeLibrary(()=>{
  for(const {s,whole,rows} of plans){
   const entry={id:uid(),src:s.id,name:recordingName(s),when:Date.now(),rows:[]}
   for(const {i,v,selected} of rows){
    const record={i,v,selected}
    if(pr.voiceFx?.takes?.[v.key]){record.effect=pr.voiceFx.takes[v.key];delete pr.voiceFx.takes[v.key]}
    entry.rows.push(record);deleted.add(v.key)
    pr.versions[i]=pr.versions[i].filter(q=>q!==v)
    if(!pr.versions[i].length)delete pr.versions[i]
    if(selected)delete pr.chosen[i]
   }
   if(whole){
    entry.source=s
    if(pr.voiceFx?.sources?.[s.id]){entry.effect=pr.voiceFx.sources[s.id];delete pr.voiceFx.sources[s.id]}
    pr.sources=pr.sources.filter(q=>q!==s)
   }
   ;(pr.trash??=[]).unshift(entry)
  }
  if(pr.versionHistory)for(const k of ['undo','redo'])pr.versionHistory[k]=pr.versionHistory[k].filter(e=>e.changes.every(c=>!deleted.has(c.before)&&!deleted.has(c.after)))
 })
}
async function restoreTrash(entry){
 if(!pr.trash?.includes(entry))throw Error('回收记录已变化')
 const s=entry.source||pr.sources.find(x=>x.id===entry.src)
 if(!s)throw Error('请先还原对应的整条录音。')
 if(entry.source&&pr.sources.some(x=>x.id===s.id)||entry.rows.some(r=>!pr.lines[r.i]||options(r.i).some(q=>q.key===r.v.key)))throw Error('句子或录音发生冲突，回收记录已保留。')
 if(s.length>0){
  await readSamples(s.id,s.length-1,1)
  if(baked(s))await readSamples(s.render.id,s.length-1,1)
 }
 let kept=0
 await changeLibrary(()=>{
  if(entry.source){
   pr.sources.push(s);pr.sources.sort((a,b)=>a.serial-b.serial)
   if(entry.effect){const fx=pr.voiceFx??={on:true};(fx.sources??={})[s.id]=entry.effect}
  }
  for(const {i,v,selected,effect} of entry.rows){
   const arr=pr.versions[i]??=[]
   arr.push(v);arr.sort((a,b)=>a.serial-b.serial)
   if(effect){const fx=pr.voiceFx??={on:true};(fx.takes??={})[v.key]=effect}
   if(selected&&!pr.chosen[i])pr.chosen[i]=v.key
   else if(selected)kept++
  }
  pr.trash=pr.trash.filter(e=>e!==entry)
 })
 return kept
}
function purgeSet(entry){
 return entry.source?pr.trash.filter(x=>x.src===entry.src):[entry]
}
function audioKeys(s){return [s.id,s.render?.id,...s.retired||[]].filter(Boolean)}
function canRemoveSource(s){
 const ids=new Set(audioKeys(s))
 return !processing.has(s.id)&&!captureJobs.some(j=>j.s.id===s.id)&&!state.projects.some(p=>
  p.sources.some(x=>audioKeys(x).some(id=>ids.has(id)))||
  Object.values(p.versions).some(a=>a.some(q=>ids.has(q.src)))||
  p.trash?.some(t=>(p!==pr||t.src!==s.id)&&(ids.has(t.src)||t.source&&audioKeys(t.source).some(id=>ids.has(id)))))
}
async function eraseWeb(s){
 const keys=audioKeys(s)
 if(!keys.every(k=>/^[0-9a-f]{20,32}$/.test(k)))throw Error('录音编号有误')
 const d=await db()
 await new Promise((ok,no)=>{
  const txn=d.transaction('audio','readwrite')
  txn.oncomplete=ok;txn.onerror=txn.onabort=()=>no(txn.error||Error('清除失败'))
  for(const key of keys)txn.objectStore('audio').delete(key)
 })
 for(const key of keys)volatileFiles.delete(key)
}
async function purgeTrash(entries){
 if(!entries.length||busy||session||preparing||entries.some(e=>!pr.trash.includes(e)))throw Error('回收站状态已变化')
 const sources=entries.filter(e=>e.source)
 if(sources.some(e=>!canRemoveSource(e.source)))throw Error('仍有文稿或任务引用录音，文件已保留。')
 busy=true;stopPlay()
 try{
  await flush()
  if(writeFail)throw Error('保存失败，已取消清除。')
  for(const e of sources){
   if(!canRemoveSource(e.source))throw Error('录音仍在使用，文件已保留。')
   if(engine)await call('trashPurge',{id:e.id,project:pr.id,raw:e.src})
   else await eraseWeb(e.source)
   for(const [key,data] of voiceCache)if(key.split('|').includes(e.src)){
    voiceBytes-=data.byteLength;voiceCache.delete(key)
   }
   pr.trash=pr.trash.filter(x=>x.src!==e.src)
   await flush()
   if(writeFail)throw Error('文件已清除，回收记录保存失败，请重试。')
  }
  pr.trash=pr.trash.filter(x=>!entries.includes(x))
  await flush()
  if(writeFail)throw Error('回收记录保存失败，请重试。')
 }finally{busy=false;showSession()}
}
