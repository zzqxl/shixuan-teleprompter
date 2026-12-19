const extraMicFields={click:['轻微爆点',0,100,1,'%'],room:['去混响',0,100,1,'%'],cleanup:['净化强度',0,100,1,'%'],level:['平衡强度',0,100,1,'%']}
function fxSlider(k,compact=false){
 const [label,lo,hi,step]=voiceFields[k]||extraMicFields[k]
 return '<label class="voiceSlider'+(compact?' compactFx':'')+'"><span>'+label+'</span><input type="range" data-fx-slider="'+k+'" aria-label="'+label+'" min="'+lo+'" max="'+hi+'" step="'+step+'"><output></output></label>'
}
function micModuleRows(){
 const more=['建议关闭麦克风自带的降噪，避免重复处理。较大强度可能削弱轻声和尾音。','适合墙面反射较明显的房间。抑制后段反射，强度过大可能让声音变干。','均衡音色和空间感。可在高级调音中分别调整厚度、清晰度与高频。','保留自然换气，适度减轻爆点和连续气声。细节可在高级调音里调整。','对整条录音做响度匹配和动态控制。过载已写入原声时，无法还原丢失的波形。']
 return micModules.map(([key,title,tip,field,icon],i)=>'<div class="effectRow" data-effect="'+key+'">'+
  '<button class="fxName" data-explain="'+key+'" aria-expanded="false" aria-controls="why_'+key+'">'+ico('ChevronRight')+'<span class="fxIco">'+ico(icon)+'</span><span><b>'+title+'</b><small>'+tip+'</small></span></button>'+
  fxSlider(field,true)+'<label class="masterVoice"><input type="checkbox" role="switch" aria-label="'+title+'" data-module="'+key+'"><i></i></label>'+
  '<p id="why_'+key+'" hidden>'+more[i]+'</p></div>').join('')
}
let filterDownload=null
function micPanel(saved=null,tab='basic',source=null,view=null){
 if(session||preparing||busy||!pr)return
 const d=saved||{c:currentMic(),probe:null,clip:source?.id||''}
 const old=source,origin=pr
 if(old&&!d.c.on)d.c.on=true
 let c=d.c,dead=false,testing=null
 if(!hasLocalAI)c.quality='fast'
 const custom=()=>prefs.micPresets||[]
 const named=()=>prefs.voicePresets||[]
 const options=pr.sources.filter(s=>s.length&&(!old||s===old)).slice().reverse().map(s=>'<option value="'+safe(s.id)+'">'+safe(recordingName(s))+' · 前 '+Math.min(s.length/SR,15).toFixed(1)+' 秒</option>').join('')
 const test='<section class="voiceListen micListen"><div class="abTop"><button id="fxTest" class="outline">'+ico('Mic')+'录制测试</button>'+
  '<select aria-label="测试声音来源" id="fxClip"><option value="">'+(d.probe?'刚录的测试音':'选择已有录音试听')+'</option>'+options+'</select>'+
  '<small id="abStatus" role="status"></small></div>'+
  '<div class="testMeter" hidden><div class="meter"></div><span id="testClock"></span><small id="dbLevel"></small></div>'+
  comparisonControls()
 modal(old?'重新优化 · '+recordingName(old):'麦克风与声音设置','mic voice capture',
  voiceTabs(tab)+
  '<div class="voiceHead"><div class="stylePicker">'+ico('Sparkles')+'<select aria-label="麦克风效果预设" id="fxPreset"></select></div>'+
  '<select id="fxQuality" aria-label="处理质量">'+Object.entries(micQuality).map(([key,name])=>'<option value="'+key+'" '+(key!=='fast'&&!hasLocalAI?'disabled':'')+'>'+name+'</option>').join('')+'</select><span class="flex"></span>'+
  '<label class="masterVoice"><span>'+(old?'启用效果':'新录音自动优化')+'</span><input type="checkbox" id="fxOn" role="switch"><i></i></label></div>'+
  '<div class="fxHint"><span id="fxDevice"></span><span id="fxBackend"></span>'+
  (isNative&&!hasLocalAI?'<button class="small" id="fxInstall" title="从 GitHub 下载 DeepFilterNet 3，校验后在本机运行。">安装 AI 降噪 · 26 MB</button>':'')+'</div>'+
  '<div id="fxBody"><section id="fxBasic">'+micModuleRows()+'</section><section id="fxAdvanced" hidden>'+
  '<div class="voiceGrid">'+['body','warm','clear','bright','near','air','hp','mud','deess','plosive','breath','click','gate','trim','threshold','ratio','target','ceiling'].map(k=>fxSlider(k)).join('')+'</div>'+
  '<div class="voiceChecks">'+voiceCheck('comp','动态压缩','控制轻重音差距')+voiceCheck('match','响度匹配','按整条录音平衡响度')+voiceCheck('limit','峰值保护','预判峰值并降低过载风险')+'</div></section></div>'+
  test+'<p id="fxFootnote"></p>'+
  '<div id="voiceSaveBox" hidden><input type="text" id="fxPresetName" aria-label="预设名称" maxlength="22" placeholder="为麦克风预设命名"><button class="outline" id="storeMic">保存</button><button id="dismissMic" class="small">取消</button></div>'+
  '<div class="dialogFoot voiceFoot"><button class="small" id="fxReset">'+ico('RotateCcw')+'恢复默认</button><button class="outline" id="fxSave">'+ico('Save')+'保存为预设</button>'+
  '<span class="flex"></span><small id="fxTarget">'+(old?'只替换本条效果，保留原声和选版':'对之后的录音生效')+'</small><button class="solid" id="fxApply">'+ico('Check')+(old?'开始优化':'应用到麦克风')+'</button></div>')
 const preset=$('fxPreset'),master=$('fxOn'),quality=$('fxQuality'),clip=$('fxClip'),testButton=$('fxTest')
 const original=()=>Object.entries(VOICE_STYLES).filter(([key])=>key!=='raw').map(([key,[name]])=>new Option(name,key))
 function listStyles(){
  preset.replaceChildren(...original())
  for(const s of custom())preset.add(new Option(s.name,'saved:'+s.id))
  for(const s of named())preset.add(new Option(s.name+' · 原有预设','import:'+s.id))
  if(c.v.preset==='custom'&&!c.presetId)preset.add(new Option(c.v.name||'自定义','custom'))
  preset.value=c.presetId?'saved:'+c.presetId:c.v.preset
 }
 clip.value=d.clip
 function getClip(){
  if(testing||dead)return null
  const src=d.clip?origin.sources.find(x=>x.id===d.clip):d.probe
  if(!src)return null
  const hi=Math.min(src.length,15*SR),config=microphoneProfile(c)
  return {src,lo:0,hi,render:signal=>renderClip(src,0,hi,config,signal)}
 }
 const player=voiceAuditioner(getClip)
 const testBar=document.querySelector('.testMeter')
 function syncTest(){
  const on=!!testing
  testBar.hidden=!on
  clip.disabled=on||!!old
  testButton.hidden=!!old
  testButton.classList.toggle('inTest',on)
  testButton.innerHTML=on?ico('Square')+'结束测试':ico('Mic')+(d.probe?'重新测试':'录制测试')
  $('fxApply').disabled=on||!!(old&&!micActive(c))||!!(micActive(c)&&shouldFilter(c)&&!hasLocalAI)
  if(!on&&!getClip())$('abStatus').textContent='最长 15 秒 · 不入轨'
 }
 function tabTo(next){
  tab=next
  $('fxBasic').hidden=next!=='basic';$('fxAdvanced').hidden=next!=='advanced'
  for(const [id,key] of [['voiceBasicTab','basic'],['voiceAdvancedTab','advanced']]){
   $(id).classList.toggle('sel',next===key);$(id).setAttribute('aria-pressed',String(next===key))
  }
  $('fxBody').scrollTop=0
 }
 function display(rebuild=true){
  if(rebuild)listStyles()
  master.checked=c.on;quality.value=c.quality
  const label=old?old.device||'原始录音':$('micName').textContent||prefs.micLabel||'系统默认'
  $('fxDevice').textContent=label;$('fxDevice').title=label
  const backend=$('fxBackend')
  backend.textContent=micActive(c)?shouldFilter(c)&&!hasLocalAI?'AI 不可用 · 请选快速':micTechnique(c)+(c.quality==='max'&&c.modules.level&&c.level&&c.v.limit?' · 精细峰值保护':''):'保持原声'
  backend.title=hasLocalAI?'本机 CPU 离线处理，显卡可留给其他程序。快速模式使用数字信号处理。':'此处仅提供本地数字信号处理。'
   $('fxFootnote').textContent=old?'从整条原声重新处理。试听取前 15 秒，整条响度会根据全文调整。':!hasLocalAI?(isNative?'快速模式可离线使用。安装 AI 降噪将从 GitHub 下载 DeepFilterNet，音频留在本机。':'网页备用版使用本地 DSP，桌面版提供 AI 降噪。'):(micActive(c)?'录完自动优化，原声单独保留。':'录音将使用原声。')+'测试不会加入选版。'+(prefs.autoGain?' 当前已开设备自动增益。':'')
  $('fxApply').lastChild.textContent=old?'开始优化':micActive(c)?'应用到麦克风':'使用原声直录'
  for(const el of $$('[data-module]')){
   const k=el.dataset.module
   el.checked=c.modules[k];el.disabled=!c.on
   el.closest('.effectRow').classList.toggle('bypassed',!el.checked||!c.on)
  }
  const title=document.querySelector('[data-effect="noise"] b')
  title.textContent=c.quality==='fast'?'人声降噪':'AI 人声降噪'
  const groups={noise:['gate','noise'],room:['room'],clean:['cleanup','deess','breath','click','plosive'],level:['level','target','threshold','ratio','ceiling','trim']}
  for(const el of $$('[data-fx-slider]')){
   const k=el.dataset.fxSlider,val=fxStrength(c,k),out=el.nextElementSibling,field=voiceFields[k]||extraMicFields[k]
   const group=Object.keys(groups).find(id=>groups[id].includes(k))||'studio'
   el.value=val;el.disabled=!c.on||!c.modules[group]||(k==='target'&&!c.v.match)||(k==='ceiling'&&!c.v.limit)||(['ratio','threshold'].includes(k)&&!c.v.comp)
   out.textContent=k==='hp'&&!val?'关闭':val+field[4]
   el.setAttribute('aria-valuetext',out.textContent)
   el.style.setProperty('--fill',(val-Number(el.min))/(el.max-el.min)*100+'%')
  }
  for(const el of $$('[data-voice-check]')){el.checked=!!c.v[el.dataset.voiceCheck];el.disabled=!c.on||!c.modules.level}
  syncTest()
 }
 function update(changed=false,rebuild=true){
  if(changed){delete c.presetId;c.v.preset='custom';c.v.name='自定义'}
  d.c=c;display(rebuild);player.refresh()
  if(!getClip()&&!testing)$('abStatus').textContent='最长 15 秒 · 不入轨'
 }
 const install=$('fxInstall')
 if(install){
  const watchDownload=guard(async()=>{
   install.disabled=true;install.textContent='下载并校验中…'
   try{
    await filterDownload
    if(dead||origin!==pr)return
    install.remove()
    for(const option of quality.options)option.disabled=false
    c.quality='max';update()
    notify(old?'已启用 AI 降噪，可试听后开始优化。':'AI 降噪已安装，试听后点「应用到麦克风」保存设置。')
   }finally{
    if(!dead&&!hasLocalAI){install.disabled=false;install.textContent='重试安装 · 26 MB'}
   }
  })
  install.onclick=()=>{
   filterDownload??=call('filterInstall').then(ok=>{
    if(!ok)throw Error('未能安装 AI 降噪，可继续使用快速模式。')
    hasLocalAI=true
   }).finally(()=>{filterDownload=null})
   watchDownload()
  }
  if(filterDownload)watchDownload()
 }
 for(const el of $$('[data-explain]'))el.onclick=()=>{
  const hint=$('why_'+el.dataset.explain)
  hint.hidden=!hint.hidden;el.setAttribute('aria-expanded',String(!hint.hidden))
  if(!hint.hidden)hint.scrollIntoView({block:'nearest'})
 }
 $('voiceDeviceTab').onclick=guard(()=>old?presentChoices(view):micSettings(d))
 if(old)$('voiceDeviceTab').innerHTML=ico('ArrowLeft')+'返回选版'
 $('voiceBasicTab').onclick=()=>tabTo('basic')
 $('voiceAdvancedTab').onclick=()=>tabTo('advanced')
 master.onchange=()=>{c.on=master.checked;update()}
 quality.onchange=()=>{c.quality=quality.value;update()}
 preset.onchange=()=>{
  const key=preset.value,user=custom().find(s=>'saved:'+s.id===key),imp=named().find(s=>'import:'+s.id===key)
  const q=c.quality
  c=user?microphoneProfile(user.c):imp?microphoneProfile({v:imp.c}):micPreset(key)
  if(user)c.presetId=user.id;else c.quality=q
  if(!hasLocalAI)c.quality='fast'
  c.on=true;update()
 }
 for(const el of $$('[data-module]'))el.onchange=()=>{c.modules[el.dataset.module]=el.checked;update(true)}
 for(const el of $$('[data-fx-slider]'))el.oninput=()=>{
  const key=el.dataset.fxSlider,rebuild=c.v.preset!=='custom'||c.presetId
  if(key in c.v)c.v[key]=+el.value
  else c[key]=+el.value
  update(true,!!rebuild)
 }
 for(const el of $$('[data-voice-check]'))el.onchange=()=>{c.v[el.dataset.voiceCheck]=el.checked;update(true)}
 clip.onchange=()=>{d.clip=clip.value;player.refresh(true);syncTest()}
 function discardTest(){
  const t=testing;testing=null
  if(t){clearTimeout(t.timer);t.dev?.release()}
 }
 async function finishTest(t){
  if(t!==testing||t.ending||dead)return
  t.ending=true
  try{await t.dev?.gate(false)}finally{
   if(!dead&&t===testing){
    discardTest()
    if(t.n>S(.08)){
     const probe=t.data.slice(0,t.n)
     d.probe={probe,id:uid(),length:probe.length};d.clip=''
     clip.options[0].text='测试录音 · '+(probe.length/SR).toFixed(1)+' 秒';clip.value=''
    }else notify('测试时间太短，请重新录制。')
    player.refresh(true);syncTest()
   }
  }
 }
 testButton.onclick=guard(async()=>{
  if(testing)return finishTest(testing)
  const t=testing={n:0,data:new Int16Array(15*SR)}
  player.refresh(true);syncTest()
  $('testClock').textContent='正在打开麦克风…';$('abStatus').textContent='仅测试 · 不入轨'
  const valid=()=>!dead&&testing===t
  try{
   const dev=await openMic(pcm=>{
    if(!valid())return
    meter(pcm)
    const chunk=pcm.subarray(0,t.data.length-t.n)
    t.data.set(chunk,t.n);t.n+=chunk.length
    $('testClock').textContent=(t.n/SR).toFixed(1)+' / 15 秒'
    if(t.n>=t.data.length&&!t.ending)queueMicrotask(()=>finishTest(t).catch(warn))
   },()=>{if(valid())finishTest(t).catch(warn)},valid)
   if(!valid()){dev.release();return}
   t.dev=dev;await dev.gate(true)
   if(valid())t.timer=setTimeout(()=>finishTest(t).catch(warn),15700)
  }catch(e){if(valid()){discardTest();player.refresh(true);syncTest();notify(audioMessage(e),5000)}}
 })
 releaseDialog=()=>{dead=true;discardTest();player.stop()}
 $('fxReset').onclick=()=>{c=micPreset();update()}
 const box=$('voiceSaveBox')
 $('fxSave').onclick=()=>{box.hidden=!box.hidden;if(!box.hidden){$('fxPresetName').value='';$('fxPresetName').focus()}}
 $('dismissMic').onclick=()=>box.hidden=true
 $('storeMic').onclick=guard(async()=>{
  const name=$('fxPresetName').value.trim()
  if(!name||[...custom(),...named()].some(s=>s.name===name)||Object.values(VOICE_STYLES).some(([title])=>title===name))return notify('请换一个未使用的预设名称。')
  c.v.preset='custom';c.v.name=name;c.presetId=uid()
  ;(prefs.micPresets??=[]).push({name,id:c.presetId,c:microphoneProfile(c)})
  box.hidden=true;display();await flush()
  if(!writeFail)notify('已保存麦克风预设。')
 })
 $('fxPresetName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('storeMic').click()}}
 $('fxApply').onclick=guard(async()=>{
  if(testing)return
  if(old)return restartCapture(old,c,view)
  prefs.micFx=microphoneProfile(c)
  delete prefs.voiceNext
  closeModal();voiceStatus();await flush()
  if(!writeFail)notify(micActive(c)?'后续录音将自动优化 · '+voiceName(c.v):'后续录音使用原声。')
 })
 tabTo(tab);display();player.refresh(true);syncTest()
}
