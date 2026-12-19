
function showHelp(){
 let rows=[['空格','暂停或继续回听、录音或试念，空闲时开始试念'],['↑ ↓','前后翻句，也可以点击正文或左侧逐句列表'],['M','标记当前句，回头集中补录'],['R','单独重录当前句，旧版仍可试听'],['Ctrl + Enter','从当前句开始录音，录制中按一次结束'],['Ctrl + O','从文件导入新稿'],['F11','专注全屏'],['Esc','停止回听、取消倒数、关面板或退出专注模式']]
 modal('念稿快捷键','help',rows.map(([key,val])=>'<div class="shortcut"><div>'+key.split(' ').map(k=>k==='+'?'':('<kbd>'+k+'</kbd>')).join('')+'</div><span>'+val+'</span></div>').join('')+
 '<p class="tip">左下角先选麦克风。'+(engine?'「试念」可在本机识别中文，不保存声音。开始录音前可设置倒数。':'网页版只支持手动翻句。要按语音自动翻句，请双击桌面版。')+' 口误时按 M 做标记。正文底色对应录音来源，点「全部录音」可以批量换版。点每句右边的版号，直接进入「单句选版」试听、换版或重录。</p><p class="tip">单独补录不会覆盖原声。请在版本列表选择「用这版」后再导出。语音跟随识别的是位置，读音和专名可能有误，正文不会被识别结果改写。</p>')
}
async function windowCmd(op){
 if(!engine){
  if(document.fullscreenElement)await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
  return
 }
 const ans=await call(op)
 $('pin').classList.toggle('sel',ans.pin);$('compact').classList.toggle('sel',ans.mini)
 document.body.classList.toggle('focusMode',ans.full);document.body.classList.toggle('miniMode',ans.mini)
 hideNav();reposition(false)
}
function exitScreen(){
 if(document.body.classList.contains('miniMode'))return windowCmd('compact')
 if(document.body.classList.contains('focusMode')||document.fullscreenElement)return windowCmd('fullscreen')
}
function actions(){
 const exit=make('button','icon');exit.id='exitFocus';exit.innerHTML=ico('Minimize');exit.title='退出专注模式 Esc';exit.onclick=guard(exitScreen)
 document.querySelector('.bar').append(exit)
 $('library').onclick=library;$('edit').onclick=()=>editor(pr,true)
 $('import').onclick=()=>editor();$('file').onchange=guard(async()=>{const f=$('file').files[0];$('file').value='';if(f)await importFile(f)})
 $('help').onclick=showHelp;$('settings').onclick=settings;$('device').onclick=guard(()=>micSettings())
 $('voiceQuick').onclick=guard(()=>micPanel())
 $('fxProgress').onclick=()=>showList()
 $('pin').onclick=guard(()=>windowCmd('front'));$('compact').onclick=guard(()=>windowCmd('compact'));$('fs').onclick=guard(()=>windowCmd('fullscreen'))
 document.addEventListener('fullscreenchange',()=>{if(!engine)document.body.classList.toggle('focusMode',!!document.fullscreenElement)})
 $('close').onclick=closeModal
 $('modal').addEventListener('cancel',e=>{
  e.preventDefault()
  if(busy)return
  const back=$('backRemove')||$('backPurge')||$('backBin')||$('abBack')
  if(back)back.click()
  else if($('backBatch'))$('backBatch').click()
  else if($('backTakes')?.dataset.return==='list')$('backTakes').click()
  else closeModal()
 })
 window.addEventListener('dragover',e=>{if(!e.dataTransfer?.types?.includes('Files'))return;e.preventDefault();if(!session&&!busy&&!preparing&&!$('modal').open)$('drop').hidden=false})
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
 window.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;if(!busy&&!preparing&&!session)importFile(e.dataTransfer.files[0]).catch(warn)})
 document.addEventListener('keydown',e=>{
   if(e.isComposing||e.altKey||e.metaKey)return
   if($('modal').open){
    if(choiceShortcut(e))return
    if((e.code==='KeyS'||e.code==='Enter')&&e.ctrlKey&&$('applyEdit')){e.preventDefault();$('applyEdit').click()}
    return
   }
   if(e.code==='Space'&&!review&&e.target.closest?.('#reviewButtons,.cueVersion,#sourceLegend,#browse,#currentTake,#voiceQuick,#device,#fxProgress'))return
   if(e.target===$('reviewSeek')){
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.code))return
   }else if(e.target.matches('input,textarea,select'))return
   const table={
    Space:()=>review?toggleReview():session?pauseSession():startSession('practice'),ArrowLeft:()=>move(pr.index-1),ArrowUp:()=>move(pr.index-1),
    ArrowRight:()=>move(pr.index+1),ArrowDown:()=>move(pr.index+1),
    KeyM:flagLine,KeyR:retry,F11:()=>windowCmd('fullscreen'),KeyF:()=>windowCmd('fullscreen'),
    Equal:()=>$('larger').click(),Minus:()=>$('smaller').click(),
    Home:()=>move(0),End:()=>move(pr.lines.length-1),
    Escape:()=>review?stopPlay():abortStart?abortStart():document.body.classList.contains('reveal')?hideNav():exitScreen()
   }
   let command=e.ctrlKey?({KeyO:()=>$('file').click(),Enter:()=>$('record').click(),KeyS:flush})[e.code]:table[e.code]
   if(!command)return;e.preventDefault()
   if(e.repeat&&!e.code.startsWith('Arrow')||busy||preparing&&e.code!=='Escape'||session&&e.ctrlKey&&e.code==='KeyO')return
   guard(command)()
 })
}
async function boot(){
 icons();await restore()
 setPrefs();lay();readerInit();takesInit();reviewInit();audioInit();actions()
 showSession();resumeCaptures()
 document.documentElement.dataset.ready='true'
}
boot().catch(warn)
