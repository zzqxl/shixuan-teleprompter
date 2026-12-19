function comparisonControls(){
 return '<div class="abControls"><button id="abPlay" class="solid"></button><div class="abPair"><button id="abRaw"><b>A</b> 原声</button><button id="abWet"><b>B</b> 美化</button></div>'+
  '<button id="abSwap" title="在同一位置切换原声和美化">'+ico('ArrowLeftRight')+'A/B 切换</button><span class="flex"></span>'+
  '<label title="只在试听时降低较响的一边"><input id="abMatch" type="checkbox" checked>等响度</label><label><input id="abLoop" type="checkbox">循环</label></div>'+
  '<div class="abTimeline"><span id="abAt"></span><input id="abSeek" type="range" min="0" max="0" step="0.01" aria-label="试听进度"><span id="abLength"></span></div></section>'
}
function voiceTabs(tab,legacy=false){
 return '<div class="seg voiceTabs" role="group" aria-label="麦克风设置">'+[
  [ 'device',legacy?'ArrowLeft':'Mic',legacy?'返回选版':'麦克风'],['basic','Sparkles',legacy?'原有美化':'麦克风效果'],['advanced','SlidersHorizontal','高级调音']
 ].map(([key,icon,title])=>'<button id="voice'+key[0].toUpperCase()+key.slice(1)+'Tab" class="'+(tab===key?'sel':'')+'" aria-pressed="'+(tab===key)+'">'+ico(icon)+title+'</button>').join('')+'</div>'
}
function voiceSliders(keys){
 return keys.map(key=>{
  const [label,lo,hi,step]=voiceFields[key]
  return '<label class="voiceSlider"><span>'+label+'</span><input aria-label="'+label+'" type="range" data-param="'+key+'" min="'+lo+'" max="'+hi+'" step="'+step+'"><output id="value_'+key+'"></output></label>'
 }).join('')
}
function voiceCheck(key,title,tip){
 return '<label class="voiceCheck" title="'+tip+'"><input type="checkbox" data-voice-check="'+key+'">'+title+'</label>'
}
function voicePanel(saved=null,tab='basic'){
 if(preparing||busy||session||!pr)return
 const takes=options(pr.index).filter(v=>!fixedSource(versionSource(v))),sources=pr.sources.filter(s=>!fixedSource(s))
 const selected=takes.find(v=>v.key===pr.chosen[pr.index])||takes.at(-1)
 const latest=sources.findLast(s=>s.length>0)
 const taken=sources.find(s=>s.id===selected?.src)
 const initial=pr.voiceFx?.takes?.[selected?.key]?'take':pr.voiceFx?.sources?.[taken?.id]?'source':pr.voiceFx?.project?'project':latest?'source':'project'
 const start=initial==='source'&&pr.voiceFx?.sources?.[taken?.id]?taken:latest
 const d=saved||{scope:initial,clip:initial==='take'?'v:'+selected.key:start?'s:'+start.id:'',on:pr.voiceFx?.on!==false,customId:'',reset:false}
 const clipOptions=(takes.length?'<optgroup label="第 '+(pr.index+1)+' 句">'+takes.map((v,i)=>'<option value="v:'+safe(v.key)+'">第 '+(pr.index+1)+' 句 · '+versionTag(pr.index,v)+' · '+safe(recordingName(versionSource(v)))+(v===selected?' · '+(pick(pr.index)?'已选用':'待选'):'')+'</option>').join('')+'</optgroup>':'')+
  (latest?'<optgroup label="整条录音">'+sources.filter(s=>s.length>0).slice().reverse().map(s=>'<option value="s:'+safe(s.id)+'">'+safe(recordingName(s))+' · 整条 · '+time(s.length/SR)+'</option>').join('')+'</optgroup>':'')
 const ab='<section class="voiceListen"><div class="abTop"><label for="voiceClip">试听来源</label><select id="voiceClip" '+(clipOptions?'':'disabled')+'>'+(clipOptions||'<option>还没有录音</option>')+'</select><small id="abStatus" role="status"></small></div>'+
  comparisonControls()
 modal('旧录音调音','mic voice',voiceTabs(tab,true)+
  '<div class="voiceHead"><div class="stylePicker">'+ico('Sparkles')+'<select id="voiceStyle" aria-label="美化预设"></select></div>'+
  '<label class="masterVoice"><span>旧录音美化</span><input id="voiceOn" type="checkbox" role="switch"><i></i></label></div>'+
  '<p id="voiceDesc"></p><div id="voiceBody"><div id="voiceBasic"><div class="voiceGrid">'+
   voiceSliders(['strength','noise','clear','body','warm','deess'])+'</div>'+
   '<div class="voiceChecks">'+voiceCheck('comp','动态压缩','控制重读时的音量起伏')+voiceCheck('limit','峰值保护','在输出前限制峰值')+voiceCheck('match','跨录音响度匹配','按整条录音调整到相同响度，保留句内的轻重变化')+voiceCheck('breath','弱化呼吸','对轻微换气声做有限衰减，在高级调节中可调强度')+'</div></div>'+
  '<div id="voiceAdvanced" hidden><div class="voiceGrid">'+voiceSliders(['bright','air','near','mud','hp','plosive','gate','breath','threshold','ratio','target','ceiling','trim'])+'</div></div></div>'+
  ab+
  '<div class="applyScope"><label for="voiceScope">应用到</label><select id="voiceScope">'+
  '<option value="take" '+(takes.length?'':'disabled')+'>本句当前版本</option><option value="source" '+(latest?'':'disabled')+'>整条录音</option>'+
  '<option value="project">全稿旧录音</option></select><small id="scopeNote"></small>'+
  '<button id="inheritVoice" class="small" hidden>取消单独设置</button></div>'+
  '<div id="voiceSaveBox" hidden><input type="text" id="voicePresetName" aria-label="预设名称" maxlength="22" placeholder="为你的预设命名"><button class="outline" id="storeStyle">保存</button><button id="dismissStyle" class="small">取消</button></div>'+
  '<div class="dialogFoot voiceFoot"><button class="small" id="voiceReset">'+ico('RotateCcw')+'恢复默认</button><button class="outline" id="voiceSave">'+ico('Save')+'保存为预设</button>'+
  '<span class="flex"></span><small>原始录音保持不变</small><button class="solid" id="voiceApply">'+ico('Check')+'应用设置</button></div>')
 const style=$('voiceStyle'),scope=$('voiceScope'),clip=$('voiceClip'),master=$('voiceOn'),saveBox=$('voiceSaveBox')
 const custom=()=>prefs.voicePresets||[]
 function target(){
  const v=takes.find(q=>d.clip==='v:'+q.key),src=v?versionSource(v):sources.find(q=>d.clip==='s:'+q.id)
  return {src,v}
 }
 function explicit(){
  const {src,v}=target(),fx=pr.voiceFx
  return d.scope==='take'?fx?.takes?.[v?.key]:d.scope==='source'?fx?.sources?.[src?.id]:fx?.project
 }
 function inherited(){
  const {src}=target(),fx=pr.voiceFx
  if(d.scope==='take'&&fx?.sources?.[src?.id])return fx.sources[src.id]
  if(d.scope==='take'||d.scope==='source')return fx?.project
 }
 function loadStyle(){
  const c=explicit()||inherited()
  d.c=c?cleanVoice(c):voicePreset()
  d.customId=custom().find(x=>x.name===c?.name)?.id||''
  d.reset=false;d.dirty=false
 }
 if(!d.c)loadStyle()
 clip.value=d.clip;scope.value=d.scope;master.checked=d.on
 function scopeText(){
  const {src,v}=target()
  if(!d.on)return '应用后旧录音回到原声，已保存的参数会保留。'
  if(d.reset)return '撤销此范围的单独设置，恢复上级设置。'
  if(d.scope==='take')return '仅第 '+(pr.index+1)+' 句 '+versionTag(pr.index,v)+(pick(pr.index)===v?'（已选用）':'（未选用）')+' · '+recordingName(src)
  if(d.scope==='source')return recordingName(src)+' · 已单独设置的句子优先。'
  const n=Object.keys(pr.voiceFx?.takes||{}).length+Object.keys(pr.voiceFx?.sources||{}).length
  return n?'已单独设置的 '+n+' 项保留各自参数。':'仅适用于旧录音，不影响已优化音轨或新录音。'
 }
 function selectStyle(){
  const c=d.c
  style.replaceChildren()
  for(const [key,[title]] of Object.entries(VOICE_STYLES))style.add(new Option(title,key))
  for(const {name,id} of custom())style.add(new Option(name,'user:'+id))
  if(c.preset==='custom'&&!d.customId)style.add(new Option(c.name||'自定义','custom'))
  style.value=d.customId?'user:'+d.customId:c.preset
 }
 function display(rebuild=true){
  const c=d.c,off=c.preset==='raw'
  if(rebuild)selectStyle()
  for(const el of $$('[data-param]',$('voiceBody'))){
   const key=el.dataset.param,val=c[key]
   el.value=val
   el.disabled=off||(key==='target'&&!c.match)||(key==='ceiling'&&!c.limit)||(['threshold','ratio'].includes(key)&&!c.comp)
   const out=$('value_'+key)
   out.textContent=key==='hp'&&!val?'关闭':val+voiceFields[key][4]
   el.setAttribute('aria-valuetext',out.textContent)
   el.style.setProperty('--fill',(val-(+el.min))/(el.max-el.min)*100+'%')
  }
  for(const el of $$('[data-voice-check]')){el.checked=!!c[el.dataset.voiceCheck];el.disabled=off}
  $('scopeNote').textContent=scopeText()
  $('scopeNote').title=scopeText()
  $('inheritVoice').hidden=!explicit()||!d.on||d.reset
  $('voiceDesc').textContent=!d.on?'当前仅供对比。应用关闭后，仅旧录音回到原声。':VOICE_STYLES[c.preset]?.[1]||'自定义参数 · 拖动滑块即可重新试听。'
  $('voiceApply').lastChild.textContent=!d.on?'关闭旧录音美化':'应用设置'
  $('voiceSave').disabled=off
  if(off)saveBox.hidden=true
 }
 function getClip(){
  const {src,v}=target()
  if(!src?.length)return null
  return {src,lo:v?.start??0,hi:v?.end??src.length,c:d.c}
 }
 const player=voiceAuditioner(getClip)
 releaseDialog=()=>player.stop()
 function tabTo(next){
  tab=next
  $('voiceBasic').hidden=tab!=='basic';$('voiceAdvanced').hidden=tab!=='advanced'
  for(const el of [$('voiceBasicTab'),$('voiceAdvancedTab')]){
   const on=tab==='basic'?el===$('voiceBasicTab'):el===$('voiceAdvancedTab')
   el.classList.toggle('sel',on);el.setAttribute('aria-pressed',String(on))
  }
  $('voiceBody').scrollTop=0
 }
 $('voiceDeviceTab').onclick=()=>showList()
 $('voiceBasicTab').onclick=()=>tabTo('basic')
 $('voiceAdvancedTab').onclick=()=>tabTo('advanced')
 function changed(rebuild=true){
  d.dirty=true;d.reset=false;display(rebuild);player.refresh()
 }
 style.onchange=()=>{
  const user=custom().find(x=>'user:'+x.id===style.value)
  d.customId=user?.id||''
  d.c=user?cleanVoice(user.c):voicePreset(style.value)
  changed()
 }
 function adjust(key,value){
  const rebuild=d.c.preset!=='custom'||!!d.customId
  d.c.preset='custom';d.customId='';d.c.name='自定义'
  d.c[key]=value
  changed(rebuild)
 }
 for(const el of $$('[data-param]'))el.oninput=()=>adjust(el.dataset.param,+el.value)
 for(const el of $$('[data-voice-check]'))el.onchange=()=>{
  const key=el.dataset.voiceCheck
  adjust(key,key==='breath'?(el.checked?28:0):el.checked)
 }
 master.onchange=()=>{d.on=master.checked;display(false)}
 function destination(){
  const {v,src}=target()
  if(d.scope==='take'&&!v){
   const prefer=selected||takes.find(q=>q.src===src?.id)
   if(prefer)d.clip='v:'+prefer.key
  }
  if(d.scope==='source'&&v&&src)d.clip='s:'+src.id
  clip.value=d.clip;scope.value=d.scope
  if(!d.dirty)loadStyle()
  d.reset=false;display();player.refresh(true)
 }
 scope.onchange=()=>{
  if(scope.value==='take'&&selected)d.clip='v:'+selected.key
  d.scope=scope.value;destination()
 }
 clip.onchange=()=>{
  d.clip=clip.value
  if(['take','source'].includes(d.scope))d.scope=d.clip.startsWith('v:')?'take':'source'
  destination()
 }
 $('voiceReset').onclick=()=>{d.c=voicePreset();d.customId='';changed()}
 $('inheritVoice').onclick=()=>{
  d.reset=true;d.dirty=false;d.c=cleanVoice(inherited()||voicePreset('raw'));d.customId=''
  display();player.refresh()
 }
 $('voiceSave').onclick=()=>{
  saveBox.hidden=!saveBox.hidden
  if(!saveBox.hidden){
   $('voicePresetName').value=''
   $('voicePresetName').focus()
  }
 }
 $('dismissStyle').onclick=()=>saveBox.hidden=true
 $('storeStyle').onclick=guard(async()=>{
  const name=$('voicePresetName').value.trim()
  if(!name)return notify('请填写预设名称。')
  if(custom().some(x=>x.name===name)||Object.values(VOICE_STYLES).some(x=>x[0]===name))return notify('这个名称已在使用，请换一个。')
  const c={...cleanVoice(d.c),preset:'custom',name}
  d.customId=uid();d.c=c;d.dirty=true;d.reset=false
  ;(prefs.voicePresets??=[]).push({name,id:d.customId,c:{...c}})
  saveBox.hidden=true;display();await flush()
  if(!writeFail)notify('已保存预设「'+name+'」，点应用设置即可使用。')
 })
 $('voicePresetName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('storeStyle').click()}}
 $('voiceApply').onclick=guard(async()=>{
  const {src,v}=target(),fx=pr.voiceFx??={on:true},wasOff=fx.on===false
  const restoreOnly=wasOff&&!d.dirty&&!d.reset&&!!(fx.project||Object.keys(fx.sources||{}).length||Object.keys(fx.takes||{}).length)
  fx.on=d.on
  if(d.on&&!restoreOnly)assignVoice(d.scope,src,v,d.reset?null:d.c)
  voiceStatus();closeModal();await flush()
  if(!writeFail)notify(!d.on?'已关闭旧录音美化，设置已保留。':d.reset?'已取消单独设置。':restoreOnly?'已恢复旧录音美化。':'已应用 · '+voiceName(d.c))
 })
 tabTo(tab);display();player.refresh(true)
}
