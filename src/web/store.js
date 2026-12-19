let state,pr,prefs,modelReady=false,modelExists=false,workspace='',activeTab='chap',mode=isNative?'speech':'manual'
let notices,changeTimer,busy=false,session=null,preparing=false,abortStart=null,shiftKey='',queuePage='',editing=false,modelErr=''
const recipes={font:43,width:87,leading:1.55,weight:650,count:3,focus:20,mirror:false,light:true,illustrations:true,mic:'',micLabel:'系统默认',mode,autoEnd:true,autoGain:false,followInside:true}
const pending=new Map()
let reqNumber=0
function call(op,arg={}){
 if(!engine)return Promise.reject(Error('请在桌面版使用此功能'))
 return new Promise((resolve,reject)=>{
   const rid=++reqNumber
   let t=setTimeout(()=>{pending.delete(rid);reject(Error('响应超时，请重试'))},op==='filterRun'?450000:op==='filterInstall'?150000:22000)
   pending.set(rid,{resolve,reject,t});engine.postMessage({op,arg,rid})
 })
}
function pushAudio(arg){if(engine)engine.postMessage({op:'pcm',arg,rid:0})}
if(engine)engine.addEventListener('message',e=>{
 const x=e.data
 if(x.rid){const r=pending.get(x.rid);if(r){pending.delete(x.rid);clearTimeout(r.t);if(x.ok)r.resolve(x.value);else r.reject(Error(x.reason))}return}
 if(x.topic==='model-ready'){modelReady=true;if(state)showSession()}
 if(x.topic==='words')onWords(x)
 if(x.topic==='speech-error'){modelErr=x.reason;modelReady=false;if(state){showSession();notify('语音跟随不可用，可切换为手动翻句。',7000)}}
 if(x.topic==='record-error'){if(session&&!session.finishing)stopSession(false,true);notify('录音写入失败，请检查保存目录。'+x.reason,10000)}
 if(x.topic==='close-request'){if(session){stopSession().then(()=>{if(!session)notify('录音已保存，可关闭窗口。')})}else notify('请等保存完成后再关闭窗口')}
})
function notify(s,ms=3200){clearTimeout(notices);$('notice').textContent=s;$('notice').hidden=false;notices=setTimeout(()=>$('notice').hidden=true,ms)}
function warn(err){console.warn(err);notify(err.message||String(err),5000)}
function guard(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(warn)}
const dbKey='shixuan.public.studio.v1'
function makeDefault(){
 const p=project('给明天的自己留一段声音',EXAMPLE)
 p.example=true
 return {schema:1,projects:[p],current:p.id,prefs:{...recipes}}
}
async function restore(){
 let data
 if(engine){
  const r=await call('info')
  workspace=r.root;modelReady=r.modelReady;modelExists=r.hasModel;hasLocalAI=!!r.noiseModel
  if(r.state)data=JSON.parse(r.state)
 }else{
  try{data=JSON.parse(localStorage.getItem(dbKey)||'null')}catch{}
 }
 if(!data?.projects?.length||data.schema!==1)data=makeDefault()
 state=data
 prefs=state.prefs={...recipes,...state.prefs}
 mode=isNative&&modelExists?prefs.mode:'manual'
 pr=state.projects.find(p=>p.id===state.current)||state.projects[0]
 if(!isNative)document.body.classList.add('webonly')
}
let saving=Promise.resolve(),writeFail=false
function stateText(){
 // Background autosaves should not replace the reading position with a playback frame.
 if(!review)return JSON.stringify(state)
 const projects=state.projects.map(p=>p===pr?{...p,index:review.origin}:p)
 return JSON.stringify({...state,projects})
}
async function flush(){
 clearTimeout(changeTimer)
 if(!state)return
 const text=stateText()
 saving=saving.catch(()=>{}).then(async()=>{
   if(engine)await call('save',JSON.parse(text))
   else localStorage.setItem(dbKey,text)
 })
 try{await saving;writeFail=false}catch(e){writeFail=true;notify('未能保存工作进度，先导出录音。'+e.message,9500)}
}
function persist(){clearTimeout(changeTimer);changeTimer=setTimeout(flush,240)}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state)flush()})
window.addEventListener('beforeunload',e=>{
 if(state&&!engine){try{localStorage.setItem(dbKey,stateText())}catch{}}
 if(!isNative&&(session||preparing||busy)){e.preventDefault();e.returnValue=''}
})
function b64(bytes){
 let s='';for(let i=0;i<bytes.length;i+=24000)s+=String.fromCharCode(...bytes.subarray(i,i+24000))
 return btoa(s)
}
function unbase(s){const v=atob(s),u=new Uint8Array(v.length);for(let k=0;k<v.length;k++)u[k]=v.charCodeAt(k);return u}
let idb
function db(){
 if(!idb)idb=new Promise((resolve,reject)=>{
   let req=indexedDB.open('shixuan-public-pcm-v1',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('audio')
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 });return idb
}
const volatileFiles=new Map()
async function keepWeb(id,blob,strict=false){
 volatileFiles.set(id,blob)
 try{
   const d=await db();await new Promise((yes,no)=>{
     let t=d.transaction('audio','readwrite');t.objectStore('audio').put(blob,id);t.oncomplete=yes;t.onabort=t.onerror=()=>no(t.error)
   });volatileFiles.delete(id)
 }catch{if(strict){volatileFiles.delete(id);throw Error('浏览器空间不足，未保存优化录音')}notify('浏览器未能持久保存，原始文件已提供下载。关闭前请导出。',8000);download(blob,'原始录音_'+id+'.wav')}
}
async function readSamples(id,from,count,signal){
 signal?.throwIfAborted()
 if(count<=0)return new Int16Array(0)
 if(engine){
  let pcm=new Int16Array(count)
  for(let i=0;i<count;i+=260000){
   signal?.throwIfAborted()
   const bytes=unbase(await call('read',{id,from:from+i,count:Math.min(count-i,260000)}))
   pcm.set(new Int16Array(bytes.buffer),i)
  }
  return pcm
 }
 let blob=volatileFiles.get(id)
 if(!blob){
  const d=await db();blob=await new Promise((ok,no)=>{let x=d.transaction('audio').objectStore('audio').get(id);x.onsuccess=()=>ok(x.result);x.onerror=()=>no(x.error)})
 }
 if(!blob)throw Error('浏览器中找不到该录音，请使用之前导出的 WAV')
 return new Int16Array(await blob.slice(44+from*2,44+(from+count)*2).arrayBuffer())
}
function download(blob,name){
 let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function wave(pcm){
 let a=new ArrayBuffer(44),v=new DataView(a),w=(off,n)=>v.setUint32(off,n,true),h=(off,n)=>v.setUint16(off,n,true),tag=(off,t)=>{for(let i=0;i<t.length;i++)v.setUint8(off+i,t.charCodeAt(i))}
 tag(0,'RIFF');w(4,pcm.byteLength+36);tag(8,'WAVEfmt ');w(16,16);h(20,1);h(22,1);w(24,48000);w(28,96000);h(32,2);h(34,16);tag(36,'data');w(40,pcm.byteLength)
 return new Blob([a,pcm],{type:'audio/wav'})
}
function options(i){return pr.versions[i]||[]}
function pick(i){return options(i).find(v=>v.key===pr.chosen[i])||null}
function recorded(){return pr.lines.reduce((n,_,i)=>n+!!pick(i),0)}
function titleFor(i){return '第 '+(i+1)+' 句'}
