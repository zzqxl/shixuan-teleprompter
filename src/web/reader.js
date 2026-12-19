let lineNodes=[],animMove=0,showing=-1,lastHighlight=0,offsetY=0,dragStart=null,dragOffset=0,maskClick=0,lastScroll=0
function selectMode(next){
 if(session||preparing||busy)return
 if(next==='speech'&&(!modelExists||!isNative)){
   return notify(isNative?'请检查程序旁的「离线识别」文件夹。':'离线中文跟随请打开「是暄念稿器.exe」。网页版支持手动翻句和单句录音。',6500)
 }
 prefs.mode=mode=next
 setPrefs();showSession();persist()
}
let displayTone=''
function setTone(light){
 prefs.light=!!light
 const tone=prefs.light?'day':'night'
 document.body.classList.toggle('light',prefs.light)
 document.documentElement.style.colorScheme=prefs.light?'light':'dark'
 if(displayTone!==tone){
   displayTone=tone
   const t=$('theme'),next=prefs.light?'切换到黑夜模式':'切换到白日模式'
   t.title=next;t.setAttribute('aria-label',next)
   t.innerHTML=ico(prefs.light?'MoonStar':'Sun')
   if(engine)call('appearance',{light:prefs.light}).catch(()=>{})
 }
 for(const item of $$('[data-tone]')){
   item.classList.toggle('on',item.dataset.tone===tone)
   item.setAttribute('aria-pressed',String(item.dataset.tone===tone))
 }
}
function setPrefs(){
 const root=document.body,style=root.style
 style.setProperty('--size',prefs.font+'px')
 style.setProperty('--font','clamp(19px, min('+prefs.font+'px, 7.4vw), 90px)')
 style.setProperty('--leading',String(prefs.leading));style.setProperty('--weight',String(prefs.weight))
 style.setProperty('--col',prefs.width+'%')
 setTone(prefs.light)
 root.classList.toggle('noArt',prefs.illustrations===false)
 root.classList.toggle('mirrored',prefs.mirror)
 $('mirror').setAttribute('aria-pressed',String(prefs.mirror))
 $('mirror').classList.toggle('sel',prefs.mirror)
 $('fontVal').textContent=prefs.font
 $('micName').textContent=session?.mic?.label||prefs.micLabel||'系统默认'
 for(let el of $$('[data-mode]')){el.classList.toggle('sel',el.dataset.mode===mode);el.setAttribute('aria-pressed',el.dataset.mode===mode?'true':'false')}
 $('speech').disabled=!isNative||!modelExists||busy||preparing||!!session
 $('speech').title=isNative?'离线中文识别，按实际朗读内容翻句':'此功能需要桌面版'
 $('smaller').disabled=prefs.font<=20;$('larger').disabled=prefs.font>=86
 requestAnimationFrame(()=>reposition(false))
}
function nav(){
 const lines=activeTab==='line',items=lines?pr.lines:pr.chapters,n=$('nav')
 const scroll=n.scrollTop;n.classList.toggle('lines',lines)
 $('navCount').textContent=items.length+(lines?' 句':' 节')
 $('chapTab').classList.toggle('sel',!lines);$('lineTab').classList.toggle('sel',lines)
 $('chapTab').setAttribute('aria-pressed',String(!lines));$('lineTab').setAttribute('aria-pressed',String(lines))
 n.replaceChildren()
 const frag=document.createDocumentFragment()
 for(let [i,x] of items.entries()){
  const k=lines?i:x.start,label=lines?x.text:x.name
  const row=make('button','navRow')
  row.dataset.k=k;row.title=label
  row.append(make('span','num',pad(i+1)),make('span','l',label))
  const hi=lines?k+1:pr.chapters[i+1]?.start??pr.lines.length
  let count=0,flag=false;for(let q=k;q<hi;q++){if(pick(q))count++;if(pr.flags.includes(q))flag=true}
  if(flag)row.append(make('span','dot'))
  let end=make('span','navEnd')
  if(lines&&options(k).length>1){
   end.textContent=versionTag(k,pick(k));end.classList.add('navVersion')
   row.title+=' · '+versionCaption(k,pick(k))
  }
  else if(count===hi-k)end.innerHTML=ico('Check')
  else if(count)end.textContent=count+'/'+(hi-k)
  end.classList.toggle('done',!!count)
  row.append(end);row.onclick=()=>{move(k,'click');hideNav()}
  frag.append(row)
 }
 n.append(frag);n.scrollTop=scroll;paintNav()
 syncCueVersions()
}
function paintNav(){
 const j=activeTab==='line'?pr.index:pr.lines[pr.index].ch
 const p=$('nav'),active=p.children[j]
 for(const a of $$('.navRow.sel',p)){a.classList.remove('sel');a.removeAttribute('aria-current')}
 if(active){
   active.classList.add('sel');active.setAttribute('aria-current','true')
   const b=active.getBoundingClientRect(),area=p.getBoundingClientRect()
   if(b.top<area.top||b.bottom>area.bottom)p.scrollTop+=b.top-area.top-area.height*.38
 }
 $('chosenInfo').textContent='已选 '+recorded()+' / '+pr.lines.length+' 句'
}
// Prefer pauses in a Chinese sentence if all phrases fit without adding another line.
// The original characters stay in the same two spans used for speech tracking.
let fitKey=''
function phraseLengths(text){
 if(!/[，、。：；！？]/u.test(text))return null
 const parts=text.split(/(?<=[，、。：；！？])(?=[^”’」』）》])/u)
 if(parts.length<=1)return null
 return parts.map(s=>Array.from(s).reduce((n,c)=>n+(c.charCodeAt(0)>255 ? 1 : /[A-ZMW@]/.test(c) ? 0.9 : 0.6),0))
}
function fitPhrases(){
 const el=lineNodes[0]
 if(!el)return
 const units=getComputedStyle(el),em=parseFloat(units.fontSize)
 const width=el.clientWidth
 if(!width||!em)return
 const key=width+'_'+em
 if(key===fitKey)return
 fitKey=key
 const cap=width/(em*1.01)-.14
 for(const row of lineNodes){
   const pieces=row.phrases
   if(!pieces)continue
   let lines=1,total=0,used=0,can=cap>=10
   for(const len of pieces){
     total+=len
     if(len>cap){can=false;break}
     if(used+len>cap){lines++;used=0}
     used+=len
   }
   row.toggleAttribute('data-phrase',can&&lines>1&&lines<=Math.ceil(total/cap))
 }
}
function lay(){
 fitKey=''
 $('title').textContent=(pr.example?'示例  ·  ':'')+pr.title
 $('title').title=pr.title
 showing=-1
 $('script').replaceChildren()
 lineNodes=pr.lines.map((x,i)=>{
  const r=make('div','cue'),s=make('span','said'),v=make('span','left',x.text)
  r.append(s,v);r.dataset.n=i;r.phrases=phraseLengths(x.text)
  r.onclick=()=>{if(performance.now()>maskClick)move(i,'click')}
  r.title='定位到第 '+(i+1)+' 句'
  const row=make('div','cueRow'),badge=make('button','cueVersion')
  badge.type='button';badge.tabIndex=-1;badge.dataset.cueVersion=i;badge.setAttribute('aria-haspopup','dialog')
  badge.onclick=()=>{
    if(performance.now()<=maskClick||session||busy||preparing)return
    move(i,'click');showList('lines',i)
  }
  row.append(r,badge);$('script').append(row)
  return r
 })
 $('splits').innerHTML=pr.chapters.slice(1).map(c=>'<span style="left:'+100*c.start/pr.lines.length+'%"></span>').join('')
 nav()
 paint(false,0)
}
function reposition(smooth=true){
 const el=lineNodes[pr?.index]
 if(!el||!el.isConnected)return
 if(!smooth||!fitKey)fitPhrases()
 const pane=$('window'),script=$('script'),hh=pane.clientHeight,eh=el.offsetHeight
 if(!hh)return
 let rel=hh*prefs.focus/100
 let used=(lastHighlight||0)/Math.max(1,pr.lines[pr.index].text.length)
 if(eh>hh*.7)rel=Math.min(hh*.095,rel)-Math.max(0,eh-hh*.73)*clamp((used-.12)*1.32,0,1)
 else rel=Math.min(rel,hh*.76-eh)
 if(pr.index===0)rel=Math.min(rel,hh*.135)
 offsetY=rel-el.parentElement.offsetTop-el.offsetTop+dragOffset
 script.style.transition=smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'transform .285s cubic-bezier(.18,.74,.23,1)':'none'
 script.style.transform='translate3d(-50%,'+Math.round(offsetY)+'px,0)'
}
function paint(smooth=true,highlight=0){
 const j=pr.index,x=pr.lines[j];if(!x)return
 highlight=clamp(highlight,0,x.text.length)
 const change=showing!==j
 if(change){
  const old=showing
  if(old>=0&&lineNodes[old]){
    lineNodes[old].children[0].textContent=''
    lineNodes[old].children[1].textContent=pr.lines[old].text
  }
  for(let k of new Set([...Array.from({length:7},(_,i)=>j+i-3),...Array.from({length:7},(_,i)=>old+i-3)])){
    let node=lineNodes[k];if(!node)continue
    node.className='cue'+(k===j?' current':(k===j+1?' near':k===j-1?' behind':''))
    node.nextElementSibling.tabIndex=k===j?0:-1
  }
  showing=j;dragOffset=0
  $('chapter').textContent=pad(x.ch+1)+'  '+pr.chapters[x.ch].name
  $('counter').innerHTML='<b>'+pad(j+1)+'</b><span>/</span>'+pad(pr.lines.length)+' 句'
  paintNav()
 }
 $('flag').classList.toggle('sel',pr.flags.includes(j))
 $('flag').setAttribute('aria-pressed',String(pr.flags.includes(j)))
 $('flag').lastElementChild.textContent=pr.flags.includes(j)?'已标记':'标记'
 const q=lineNodes[j];if(!q)return
 if(!prefs.followInside)highlight=0
 if(change||highlight!==lastHighlight){
   q.children[0].textContent=x.text.slice(0,highlight)
   q.children[1].textContent=x.text.slice(highlight)
 }
 const before=lastHighlight;lastHighlight=highlight
 $('progress').style.width=(100*(j+(highlight/Math.max(1,x.text.length)))/pr.lines.length)+'%'
 if(change||before!==highlight||!smooth)reposition(smooth)
 if(change)showSession()
}
function move(k,why='key'){
 if(!pr||preparing||busy||session?.finishing)return
 if(review)stopPlay()
 k=clamp(k,0,pr.lines.length-1)
 if(session?.one)return notify('单句录音中，先结束这一句。')
 if(session?.record&&mode==='speech'&&k!==pr.index&&!session.paused){
  return notify('跟随录音中，请先暂停再定位，或按 M 标记这句。')
 }
 if(session&&k!==pr.index)manualAnchor(k)
 if(!session&&k===pr.index)reposition(true)
 pr.index=k;paint(true,0);persist()
}
function flagLine(){
 const n=pr.index,a=pr.flags,k=a.indexOf(n)
 if(k<0)a.push(n);else a.splice(k,1)
 paint(false,lastHighlight);nav();persist()
 notify(k<0?'已标记第 '+(n+1)+' 句，可在逐句列表中找到。':'已移除标记')
}
function hideNav(){document.body.classList.remove('reveal');$('shade').hidden=true}
function toggleNav(){
 if(innerWidth<=910||document.body.classList.contains('focusMode')||document.body.classList.contains('miniMode')){
  if(document.body.classList.contains('reveal'))return hideNav()
  document.body.classList.add('reveal');$('shade').hidden=false;paintNav()
 }else{document.body.classList.toggle('noNav');paintNav()}
}
function showSession(){
 if(!pr)return
 const live=!!session,s=session||{},rec=live&&s.record,paused=s.paused
 const lock=busy||preparing||live,cut=pr.index,has=!!options(cut).length
 document.body.classList.toggle('live',live&&!paused)
 document.body.classList.toggle('recording',!!rec)
 document.body.classList.toggle('paused',!!paused)
 document.body.classList.toggle('inSession',live)
 document.body.classList.toggle('loading',!!(preparing||mode==='speech'&&!modelReady))
 const takeIcon=(rec||has)?'RotateCcw':'Mic'
 if($('take').firstElementChild.dataset.i!==takeIcon)btn('take',takeIcon,' ')
 $('recClock').hidden=!live;$('record').disabled=!!(busy||preparing||s.finishing)
 $('record').lastElementChild.textContent=rec?'结束录音':live?'结束试念':'开始录音'
 $('record').classList.toggle('prac',live&&!rec)
 $('rehearse').hidden=live;$('rehearse').disabled=lock
 $('pause').hidden=!live;$('pause').disabled=!!s.finishing
 btn('pause',paused?'Play':'Pause',paused?'继续':'暂停')
 for(const id of ['speech','manual','device','edit','import','library','browse','export','settings'])$(id).disabled=!!lock
 $('speech').disabled=!!lock||!isNative||!modelExists
 $('prev').disabled=cut===0||!!s.one||!!s.finishing
 $('next').disabled=cut===pr.lines.length-1||!!s.one||!!s.finishing
 $('take').lastElementChild.textContent=rec?'重来本句':has?'重录本句':'单句录音'
 $('take').disabled=!!(busy||preparing||s.finishing||live&&!rec)
 $('currentTake').disabled=!!lock
 $('currentTake').lastElementChild.textContent=has?'选版 · '+versionTag(cut,pick(cut)):'选版'
 $('currentTake').title='打开全部录音，可批量换版或切到单句选版'+(has?'。本句 '+versionCaption(cut,pick(cut)):'')
 $('sourceLegend').disabled=!!lock
 if(lineNodes[cut])lineNodes[cut].nextElementSibling.tabIndex=lock?-1:0
 syncReviewButtons(lock)
 voiceStatus()
 $('liveState').textContent=s.finishing?'保存中':preparing?'准备麦克风':paused?'已暂停':live?(rec?(s.one?'单句录音中':'录音中'):'试念中'):(mode==='speech'?(modelErr?'模型不可用':modelReady?'跟随就绪':'正在加载离线识别'):'手动翻句')
 if(!live)$('heard').textContent=mode==='speech'?'试念或录音后自动翻句':'↑ ↓ 翻句，点击文字定位'
}
function readerInit(){
 $('theme').onclick=()=>{setTone(!prefs.light);persist()}
 $('collapse').onclick=toggleNav
 $('shade').onclick=$('closeNav').onclick=hideNav
 $('chapTab').onclick=()=>{activeTab='chap';nav()}
 $('lineTab').onclick=()=>{activeTab='line';nav()}
 $$('[data-mode]').forEach(b=>b.onclick=()=>selectMode(b.dataset.mode))
 const inc=n=>{prefs.font=clamp(prefs.font+n,20,86);setPrefs();persist()}
 $('smaller').onclick=()=>inc(-2);$('larger').onclick=()=>inc(2)
 $('mirror').onclick=()=>{prefs.mirror=!prefs.mirror;setPrefs();persist()}
 $('flag').onclick=flagLine
 $('prev').onclick=()=>move(pr.index-1);$('next').onclick=()=>move(pr.index+1)
 const pane=$('window')
 pane.addEventListener('wheel',e=>{
   if(e.ctrlKey||e.metaKey){e.preventDefault();inc(e.deltaY<0?2:-2);return}
   if(Math.abs(e.deltaY)<4||performance.now()-lastScroll<230)return
   lastScroll=performance.now()
   if(session?.record&&mode==='speech'&&!session.paused)return
   e.preventDefault();move(pr.index+(e.deltaY>0?1:-1))
 },{passive:false})
 pane.addEventListener('touchstart',e=>{dragStart=e.touches[0].clientY},{passive:true})
 pane.addEventListener('touchend',e=>{if(dragStart===null)return;let d=dragStart-e.changedTouches[0].clientY;dragStart=null;if(Math.abs(d)>46){maskClick=performance.now()+460;move(pr.index+(d>0?1:-1))}})
 new ResizeObserver(()=>{reposition(false);paintNav()}).observe(pane)
}
