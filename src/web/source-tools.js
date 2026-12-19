let refreshOpenSources=null
function sourceTools(s,j){
 const running=s.job&&!s.job.error,failed=s.job?.error
 let label=running?renderText(s):failed?'优化失败':s.render&&!s.useRaw?voiceName(s.render.config.v)+' · '+micQuality[s.render.config.quality]:fixedSource(s)?'原声':'旧录音'
 const hint=failed?failed+(s.render?'，仍可使用上次音轨':'，原声已保存'):s.render?s.render.engine+' · '+(s.render.elapsed/1000).toFixed(1)+' 秒':label
 return '<div class="sourceTools"><span data-job-label="'+s.id+'" class="sourceState '+(failed?'issue':running?'working':baked(s)?'ready':'')+'" title="'+safe(hint)+'">'+safe(label)+'</span>'+
  (s.render?'<button class="small" data-wet="'+j+'" title="在同一位置切换原声和优化版">'+ico('ArrowLeftRight')+'原声对比</button>':'')+
  (!running&&failed?'<button class="small" data-retry="'+j+'">'+ico('RotateCw')+'重试</button>':'')+
  (!running&&(failed||s.render)?'<button class="small" data-bypass="'+j+'">'+(s.useRaw&&s.render&&!failed?'用优化版':'用原声')+'</button>':'')+
  (!running?'<button class="small" data-optimize="'+j+'">'+ico('Sparkles')+(s.render?'重新优化':'优化录音')+'</button>':'')+
  '<span class="flex"></span><button class="small dangerLink" data-remove-recording="'+j+'" aria-label="删除'+safe(recordingName(s))+'" '+(running?'disabled title="请等待优化完成"':'')+'>'+ico('Trash2')+'删除</button></div>'+
  (failed?'<div class="sourceFailure">'+safe(hint)+'</div>':'')
}
function bindSourceTools(view,pane){
 const set=(key,fn)=>{
  for(const el of $$('[data-'+key+']',pane))el.onclick=guard(()=>{
   rememberView(view)
   const s=pr.sources[+el.getAttribute('data-'+key)]
   return fn(s,el)
  })
 }
 set('wet',s=>compareRecorded(s,0,s.length,()=>presentChoices(view)))
 set('retry',s=>restartCapture(s,s.job.config,view))
 set('bypass',s=>bypassCapture(s,view,!(s.useRaw&&s.render&&!s.job?.error)))
 set('optimize',s=>micPanel(null,'basic',s,view))
 set('remove-recording',s=>deleteSource(s,view))
 $('openRecycle').onclick=()=>openRecycle(view)
 $('cleanUnused').onclick=()=>cleanUnused(view)
 $('trackFx').onclick=()=>voicePanel()
 $('trackFx').hidden=!pr.sources.some(s=>!fixedSource(s))
 if($('processedDir'))$('processedDir').onclick=guard(()=>call('folder',{type:'enhanced'}))
}
function compareRecorded(s,lo,hi,back,label='整条录音'){
 const r=s.render
 if(!r)return
 const title=voiceName(r.config.v)+' · '+micQuality[r.config.quality]
 const stats=r.stats?.length===1?r.stats[0]:null
 const level=Number.isFinite(stats?.lufs)?' · '+stats.lufs.toFixed(1)+' LUFS':''
 modal('原声对比 · '+recordingName(s),'voice listenBaked',
  '<p class="tip">'+safe(label)+' · '+safe(title)+level+'</p>'+
  '<section class="voiceListen"><div class="abTop"><small>'+safe(r.engine)+'</small><small id="abStatus" role="status"></small></div>'+
  comparisonControls()+
  '<div class="dialogFoot"><small>仅供试听，切换不会改变选版。</small><span class="flex"></span><button class="outline" id="abBack">'+ico('ArrowLeft')+'返回选版</button></div>')
 const player=voiceAuditioner(()=>({src:s,lo,hi,render:signal=>readSamples(r.id,lo,hi-lo,signal)}))
 releaseDialog=()=>player.stop()
 $('abBack').onclick=back
 player.refresh(true)
}
function watchVisibleSources(view,pane){
 const refresh=()=>{
  if(!pane.isConnected||!$('modal').open||!$('modal').classList.contains('choices'))return
  if(playback||pane.querySelector('.sourceName input')||document.activeElement?.matches('#lineSearch,#lineRange')){
   setTimeout(()=>{if(refreshOpenSources===refresh)refresh()},500);return
  }
  rememberView(view)
  presentChoices(view)
 }
 refreshOpenSources=refresh
 releaseDialog=()=>{if(refreshOpenSources===refresh)refreshOpenSources=null}
}
