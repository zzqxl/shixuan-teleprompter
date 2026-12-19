let releaseDialog=()=>{},draft=null
function modal(title,type,content){
 const d=$('modal')
 stopPlay()
 if(d.open){stopTest();releaseDialog()}
 releaseDialog=()=>{}
 const n=$('notice')
 n.hidden=true;d.append(n)
 d.className=type;$('dialogName').textContent=title;$('content').innerHTML=content
 $('dialogIcon').innerHTML=ico(({mic:'Mic',cut:'Scissors',settings:'SlidersHorizontal',editor:title==='导入文稿'?'FileInput':'SquarePen',help:'Keyboard',library:title==='文稿库'?'BookOpen':'AudioWaveform',out:'FolderOutput'})[type]||'AudioLines')
 if(!d.open)d.showModal();$('content').scrollTop=0
}
function closeModal(){
 if(busy)return
 if($('modal').open)$('modal').close()
 stopPlay();stopTest();releaseDialog();releaseDialog=()=>{}
 if($('notice').parentNode!==$('sessionRow'))$('sessionRow').append($('notice'))
}
function loadPr(p){
 state.current=p.id;pr=p;activeTab='chap';p.last=Date.now()
 closeModal();lay();showSession();flush()
}
function library(){
 let list=[...state.projects].sort((a,b)=>b.last-a.last)
 modal('文稿库','library','<div class="row"><button id="add" class="solid">'+ico('Plus')+'新建文稿</button><button class="outline" id="newFile">'+ico('FileInput')+'导入文稿</button><span class="flex"></span><small>'+list.length+' 份文稿</small></div><div class="takeList">'+list.map((p,i)=>'<div class="vrow '+(pr===p?'focusRow':'')+'"><button class="stack" data-load="'+i+'"><b>'+safe(p.title)+'</b><small>'+p.chapters.length+' 节 · '+p.lines.length+' 句 · 已选 '+Object.keys(p.chosen).length+' 句</small></button>'+(pr===p?'<span class="selectedLabel">当前</span>':'')+'<button class="small" data-copy="'+i+'">'+ico('Copy')+'复制</button></div>').join('')+'</div><p class="tip">稿件和选句自动保存在本机。复制文稿可重新录制，不会带入之前的声音。</p>')
 for(const e of $$('[data-load]'))e.onclick=()=>loadPr(list[+e.dataset.load])
 for(const e of $$('[data-copy]'))e.onclick=()=>{const p=list[+e.dataset.copy];editor({title:p.title+' · 副本',raw:p.raw,manualBreaks:p.manualBreaks})}
 $('add').onclick=()=>editor();$('newFile').onclick=()=>$('file').click()
}
function editor(obj={},edit=false){
 const original=edit?pr:null,withVoice=!!(original?.sources.length||original?.trash?.length)
 modal(edit?'编辑文稿':'导入文稿','editor',
   (edit?'':'<button id="blankBox">'+ico('Upload')+'<div><b>选择文稿或直接拖入</b><small>Word 文档（.docx） · TXT · MD · SRT · VTT</small></div></button><div id="scriptList" class="desktop" hidden></div>')+
   '<label class="field"><span>文稿标题</span><input id="titleEdit" type="text" maxlength="96" placeholder="为这篇稿子起个名字"></label>'+
   '<div class="fieldHead"><label for="editArea">口播正文</label><small id="editCount"></small></div>'+
   '<textarea id="editArea" spellcheck="false" placeholder="粘贴或输入要念的内容。用 # 加空格标出章节名。"></textarea>'+
   '<div class="row"><label class="check"><input id="perLine" type="checkbox">每行一句，不再按标点拆分</label><span class="flex"></span><button id="previewBreak" class="small">'+ico('ListOrdered')+'预览分句</button></div>'+
   '<div id="previewLines" hidden></div><p class="tip" id="importTip"></p>'+
   '<div class="dialogFoot"><button class="small" id="txtOut">'+ico('FileDown')+'另存 TXT</button><span class="flex"></span><button id="cancelEdit" class="textBtn">取消</button><button class="solid" id="applyEdit">'+ico('Check')+(withVoice?'另存为新稿':edit?'保存修改':'载入提词器')+'</button></div>')
 $('titleEdit').value=obj.title||'';$('editArea').value=obj.raw??'';$('perLine').checked=!!obj.manualBreaks
 const hint=withVoice?'这篇稿子已有录音，改稿将另存一份，原稿与录音保留。':obj.aside?'已按 Word 样式略过 '+obj.aside+' 条栏目、动作指示和拍摄备注。请预览后载入。':obj.sub?'只读取字幕文字，所有时间码都已略过。':'章节标题用「# 标题」单独成行。空行也可分节。'
 $('importTip').textContent=hint
 const parse=()=>{
  let raw=$('editArea').value.trim()
  if(raw.length>150000){$('editCount').textContent='文稿过长，请分批导入';$('applyEdit').disabled=true;return}
  const x=parseScript(raw,$('perLine').checked)
  $('editCount').textContent=x.chapters.length+' 节 · '+x.lines.length+' 句 · '+x.lines.reduce((n,r)=>n+r.text.replace(/\s/g,'').length,0)+' 字'
  $('applyEdit').disabled=x.lines.length===0
  if(!$('previewLines').hidden)$('previewLines').innerHTML=x.lines.map((z,i)=>'<div class="vrow"><span class="num">'+pad(i+1)+'</span><span>'+safe(z.text)+'</span></div>').join('')
  return x
 }
 $('editArea').oninput=parse;$('perLine').onchange=parse;parse()
 $('previewBreak').onclick=()=>{$('previewLines').hidden=!$('previewLines').hidden;parse();if(!$('previewLines').hidden)$('previewLines').scrollIntoView({block:'nearest'})}
 if($('blankBox')){
   $('blankBox').append($('scriptArt').content.cloneNode(true))
   $('blankBox').onclick=()=>$('file').click()
 }
 const panel=$('scriptList')
 if(panel&&engine){
  call('scripts').then(list=>{
   if(!panel.isConnected||!list.length)return
   panel.hidden=false
   panel.innerHTML='<div class="sectionTitle">从「剧本」文件夹选择</div><div class="row"><select id="folderFile" aria-label="剧本文件">'+list.map(x=>'<option value="'+safe(x.code)+'">'+safe(x.name)+'</option>').join('')+'</select><button id="getFile" class="outline">读取正文</button></div>'
   $('getFile').onclick=guard(async()=>{
    const r=await call('script',{code:$('folderFile').value})
    if(panel.isConnected)await importFile(new File([unbase(r.data)],r.name))
   })
  }).catch(()=>{panel.hidden=true})
 }
 $('txtOut').onclick=()=>download(new Blob(['\ufeff'+$('editArea').value],{type:'text/plain;charset=utf-8'}),($('titleEdit').value||'口播稿')+'.txt')
 $('cancelEdit').onclick=closeModal
 $('applyEdit').onclick=()=>{
   const x=parse();if(!x?.lines.length)return notify('请先输入要念的正文')
   const title=$('titleEdit').value.trim()||x.lines[0].text.slice(0,20)
   let p=project(title,$('editArea').value.trim(),$('perLine').checked)
   if(original&&!withVoice&&!original.example)state.projects.splice(state.projects.indexOf(original),1,p)
   else state.projects.push(p)
   loadPr(p)
 }
}
async function importFile(file){
 if(!file||busy||session||preparing)return
 const meta=await readScript(file)
 editor(meta)
}
function settings(){
 const fields=[['font','文字大小',20,86,1,'px'],['leading','行距',1.1,2.2,.05,'×'],['width','文字宽度',58,92,1,'%'],['focus','视线位置',6,55,1,'%'],['count','开录倒数',0,9,1,' 秒']]
 const themePanel='<div class="tonePanel">'+[['day','白日模式','Sun'],['night','黑夜模式','MoonStar']].map(([tone,name,icon])=>'<button data-tone="'+tone+'"><span class="toneIcon">'+ico(icon)+'</span><b>'+name+'</b><span class="radio">'+ico('Check')+'</span></button>').join('')+'</div>'
 modal('提词与录音设置','settings',themePanel+fields.map(([k,l,min,max,step,u])=>'<label class="opt"><span>'+l+'</span><input data-opt="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+prefs[k]+'"><output id="v_'+k+'">'+prefs[k]+u+'</output></label>').join('')+
 '<div class="toggles">'+[['mirror','水平镜像'],['illustrations','显示插画'],['followInside','标出已读文字'],['autoEnd','单句读完自动停止']].map(([k,l])=>'<label class="check"><input type="checkbox" data-bool="'+k+'" '+(prefs[k]?'checked':'')+'>'+l+'</label>').join('')+'</div><p class="tip">单句自动停止仅适用于语音跟随模式。整稿录音由你手动结束，不按时间强制翻句。</p><div class="dialogFoot"><button class="small" id="defaults">恢复默认显示</button><span class="flex"></span><button id="okPrefs" class="solid">完成</button></div>')
 setTone(prefs.light)
 for(const e of $$('[data-tone]'))e.onclick=()=>{setTone(e.dataset.tone==='day');persist()}
 for(const e of $$('[data-opt]')){
   const ink=()=>e.style.setProperty('--filled',((+e.value-e.min)/(e.max-e.min)*100)+'%')
   ink()
   e.oninput=()=>{const k=e.dataset.opt;ink();prefs[k]=+e.value;$('v_'+k).value=e.value+fields.find(x=>x[0]===k)[5];setPrefs();persist()}
 }
 for(const e of $$('[data-bool]'))e.onchange=()=>{prefs[e.dataset.bool]=e.checked;setPrefs();persist()}
 $('defaults').onclick=()=>{for(let k of ['font','width','leading','focus','mirror','light','weight','illustrations'])prefs[k]=recipes[k];setPrefs();persist();settings()}
 $('okPrefs').onclick=closeModal
}
async function micSettings(draft=null){
 modal('麦克风与声音设置','mic',voiceTabs('device')+'<div class="field"><div class="fieldHead"><label for="micSelect">录音输入设备</label><small id="inputCount" role="status">正在查找设备…</small></div><select id="micSelect" aria-describedby="micTip" disabled><option>正在查找设备…</option></select></div>'+
 '<div class="row"><button id="testMic" class="solid" disabled>测试麦克风</button><button class="small" id="refresh">'+ico('RefreshCcw')+'刷新设备</button><span class="flex"></span><span class="num" id="dbLevel">未开启</span></div>'+
 '<div class="db"><div><div class="meter"></div><div class="scale"><span>−60</span><span>−40</span><span>−24</span><span>−12</span><span>0</span></div></div>'+ico('Mic')+'</div>'+
 '<label class="check"><input id="autoGain" type="checkbox" '+(prefs.autoGain?'checked':'')+'>启用设备自动增益</label>'+
 '<p class="tip" id="micTip" role="status">正在读取输入设备，不会开启麦克风。</p><button id="listMics" class="outline" hidden>获取设备名称</button>'+
 '<div class="dialogFoot"><small>48 kHz · 16 位 · 单声道 WAV</small><span class="flex"></span><button class="solid" id="micOK">完成</button></div>')
 $('voiceBasicTab').onclick=()=>micPanel(draft,'basic')
 $('voiceAdvancedTab').onclick=()=>micPanel(draft,'advanced')
 const select=$('micSelect'),test=$('testMic'),tip=$('micTip'),unlock=$('listMics'),refreshButton=$('refresh')
 let alive=true,scan=0,stamp='',fault='',refreshTimer=0,loadingNames=false
 const visible=()=>alive&&select.isConnected&&$('modal').open
 const missing=()=>!!prefs.mic&&!devices.some(d=>d.deviceId===prefs.mic)
 function status(){
  if(!visible())return
  const locked=inputState.hidden&&!inputState.native?.length
  const duplicate=!!inputState.native?.some(d=>!uniqueInput(inputState.native,d.label))
  const unavailable=missing()&&!!inputState.native&&winInput(prefs.mic)
  const connecting=testInput&&!testInput.release
  const active=testInput?.release
  const usable=devices.filter(d=>!d.alias).length
  $('inputCount').textContent=usable?'可选设备 '+usable+' 个':locked?'等待授权':'未检测到设备'
  unlock.hidden=!!(active||connecting)||!(locked||duplicate&&inputState.hidden||fault&&inputState.hidden||missing()&&inputState.hidden)
  unlock.disabled=loadingNames
  unlock.textContent=loadingNames?'正在请求权限…':'获取设备名称'
  test.disabled=!!(unavailable||connecting||loadingNames)
  test.textContent=active?'停止测试':connecting?'正在连接…':'测试麦克风'
  refreshButton.disabled=!!(connecting||loadingNames)
  select.disabled=!!(connecting||loadingNames||!devices.length&&!prefs.mic)
  $('autoGain').disabled=!!(connecting||loadingNames)
  tip.classList.toggle('micError',!!(fault||unavailable||inputState.error))
  if(fault)tip.textContent=fault
  else if(loadingNames)tip.textContent='请在权限提示中选择允许。获取名称后会立即释放麦克风。'
  else if(active)tip.textContent='正在测试「'+testInput.label+'」。只显示电平，不保存、不外放。'
  else if(connecting)tip.textContent='正在连接所选麦克风，请留意权限提示。'
  else if(unavailable)tip.textContent='上次选择的麦克风已断开。请接回设备或改选其他输入。'
  else if(inputState.error)tip.textContent=inputState.error
  else if(locked)tip.textContent='设备名称尚未开放。点「获取设备名称」并允许访问，再选择麦克风。不会保存声音。'
  else if(duplicate&&inputState.hidden)tip.textContent='检测到同名麦克风。点「获取设备名称」后，可分别选择并测试。'
  else if(prefs.mic==='communications')tip.textContent='跟随 Windows 默认通信设备。固定使用某支麦克风时，请选择列表中对应的设备名称。'
  else if(inputState.hidden&&winInput(prefs.mic))tip.textContent='首次授权时会短暂连接默认输入以识别名称。只测试所选麦克风，不保存声音。'
  else tip.textContent='选好后点「测试麦克风」，说话时电平条应该跳动。测试不保存声音，点「完成」即停止。'
 }
 function fill(){
  if(!visible())return
  const current=JSON.stringify([devices.map(x=>[x.deviceId,x.label]),prefs.mic,inputState.primary])
  if(stamp!==current){
    stamp=current
    const primary=inputState.primary?'系统默认 · '+inputState.primary:'系统默认麦克风'
    select.replaceChildren(new Option(primary,''))
    const counts=new Map()
    for(const d of devices){
      let label=d.label
      if(devices.filter(o=>o.label===label).length>1){
        const n=1+(counts.get(label)||0);counts.set(label,n);label+=' · '+n
      }
      select.add(new Option(label,d.deviceId))
    }
    if(missing())select.add(new Option((prefs.micLabel||'已选设备')+(inputState.hidden&&!winInput(prefs.mic)?'（待授权）':'（已断开）'),prefs.mic))
    select.value=prefs.mic
    select.title=select.selectedOptions[0]?.text||''
  }
  status()
 }
 async function refresh(explicit=false){
   const ticket=++scan
   if(explicit)fault=''
   try{await deviceList()}catch(e){if(ticket===scan)fault=audioMessage(e)}
   if(ticket===scan&&visible())fill()
 }
 const retry=()=>{
   if(!visible())return
   clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh(),180)
 }
 onInputsChanged=retry
 const polling=isNative?setInterval(()=>{if(visible()&&!document.hidden&&!loadingNames&&!testInput)refresh()},2600):null
 releaseDialog=()=>{alive=false;clearTimeout(refreshTimer);clearInterval(polling);if(onInputsChanged===retry)onInputsChanged=null}
 function stop(){stopTest();fault='';status()}
 async function begin(){
   if(!visible())return
   const marker={}
   testInput=marker;fault='';status()
   let dev
   try{
     dev=await openMic(meter,()=>{
       if(!visible()||testInput!==dev&&testInput!==marker)return
       stop();fault='麦克风已断开，请重新选择。';status();retry()
     },()=>visible()&&testInput===marker)
     if(!visible()||testInput!==marker){dev.release();return}
     testInput=dev
     await dev.gate(true)
     if(visible()&&testInput===dev)fill()
   }catch(e){
     if(!visible()||testInput!==marker&&testInput!==dev)return
     stopTest();fault=audioMessage(e);status();await refresh()
   }
 }
 select.onchange=guard(async()=>{
   const resume=!!testInput?.release
   stopTest();fault=''
   prefs.mic=select.value
   prefs.micLabel=devices.find(d=>d.deviceId===select.value)?.label||'系统默认'
   setPrefs();persist();fill()
   if(resume)await begin()
 })
 $('autoGain').onchange=guard(async()=>{
   const resume=!!testInput?.release
   stopTest();fault='';prefs.autoGain=$('autoGain').checked;persist();status()
   if(resume)await begin()
 })
 test.onclick=guard(async()=>{if(testInput)stop();else await begin()})
 unlock.onclick=guard(async()=>{
  if(loadingNames||testInput)return
  fault='';loadingNames=true;status()
  try{await unlockInputs();if(!devices.some(d=>!d.alias))fault='没有找到可用的输入设备，请检查连接及系统麦克风权限。'}
  catch(e){fault=audioMessage(e)}
  finally{loadingNames=false;if(visible())fill()}
 })
 refreshButton.onclick=guard(()=>refresh(true))
 $('micOK').onclick=()=>{closeModal();flush()}
 await refresh()
}
