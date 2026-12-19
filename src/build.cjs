'use strict'
const fs=require('fs'),{createCanvas}=require('@napi-rs/canvas'),icons=require('lucide')
process.chdir(__dirname)
function get(p){return fs.readFileSync('web/'+p,'utf8').replace(/^\ufeff/,'')}
function put(p,s){fs.writeFileSync('web/'+p,s)}
function drawLogo(s=256){
 const c=createCanvas(s,s),g=c.getContext('2d');g.scale(s/100,s/100)
 const grad=g.createLinearGradient(20,2,62,99);grad.addColorStop(0,'#598fff');grad.addColorStop(.55,'#3471f6');grad.addColorStop(1,'#2055db')
 g.fillStyle=grad;g.beginPath();g.roundRect(1,1,98,98,28);g.fill()
 g.strokeStyle='rgba(255,255,255,.25)';g.lineWidth=2;g.beginPath();g.roundRect(2.5,2.5,95,95,27);g.stroke()
 g.strokeStyle='white';g.lineCap='round';g.lineWidth=8.4
 for (const [x,top,base] of [[20,45,57],[35,31,70],[50,23,78],[65,41,65],[80,48,55]]){
   g.beginPath();g.moveTo(x,top);g.lineTo(x,base);g.stroke()
 }
 if(s>=22){
  g.fillStyle='#ffdf96';g.beginPath();g.moveTo(76,14);g.quadraticCurveTo(78,24,87,25);g.quadraticCurveTo(78,27,76,36);g.quadraticCurveTo(74,27,65,25);g.quadraticCurveTo(74,23,76,14);g.fill()
 }
 return c.toBuffer('image/png')
}
function ico(){
 const images=[256,128,64,48,32,24,16].map(s=>({s,b:drawLogo(s)}))
 const data=Buffer.alloc(6+images.length*16)
 data.writeUInt16LE(1,2);data.writeUInt16LE(images.length,4);let off=data.length
 images.forEach(({s,b},i)=>{let n=6+16*i;data[n]=data[n+1]=s%256;data.writeUInt16LE(1,n+4);data.writeUInt16LE(32,n+6);data.writeUInt32LE(b.length,n+8);data.writeUInt32LE(off,n+12);off+=b.length})
 put('voice.ico',Buffer.concat([data,...images.map(x=>x.b)]))
}
ico()
const names='Hand FolderOutput Minus Monitor AudioLines Activity Play Pause SkipForward SkipBack Square ChevronLeft ChevronRight ChevronDown Check CheckCheck Mic MicVocal MicOff Headphones FileText NotebookPen FolderOpen BookOpenText Upload ArrowUpFromLine Download Plus SlidersHorizontal Settings2 Settings RefreshCcw RotateCcw RotateCw PanelLeft Pin PinOff Maximize Minimize PictureInPicture2 Keyboard X CheckCircle2 CircleCheck CircleDot Circle FileAudio2 FilePlus2 FileInput Files FolderInput ListMusic ListOrdered ListChecks ReceiptText FileDown Split SquarePen Pencil Save Copy Link2 ArrowRight ArrowLeft ArrowUp ArrowDown Clock3 ScanText Timer Monitor MonitorUp FlipHorizontal2 ALargeSmall Sun Moon Type AlignLeft TextCursorInput AlignCenter Ellipsis MoreHorizontal Undo2 Redo2 UnfoldVertical MoveVertical LockKeyhole Info CircleHelp HelpCircle AudioWaveform Volume2 VolumeX Volume1 Radio Waves Music2 Trash2 BookOpen Bookmark BadgeCheck CirclePlay CirclePause FileCheck2 CircleAlert TriangleAlert RotateCcw Dot CornerDownLeft CheckSquare SquareCheckBig FolderClosed Scissors SlidersVertical Eye List Mic2 Gauge Send DotSquare Magnet BetweenHorizontalStart ArrowDownToLine Sparkles Text CursorText ScrollText ClipboardPaste FolderPlus Captions Layers2 ListFilter ListVideo BookOpen MoonStar SunMedium Files CloudSun CircleStop Disc3 FilePenLine RadioTower PanelLeftClose PanelLeftOpen LucideAudioLines ChevronUp BookmarkCheck Music WavesVertical MousePointer2 Repeat2 Repeat1 AudioWaveform ToggleLeft CircleHelp Undo2 WandSparkles ArrowLeftRight AudioLines'.split(' ')
function pack(){
 let map={}
 for(let n of new Set(names)){if(!icons[n])continue; map[n]=icons[n].map(([tag,attr])=>'<'+tag+' '+Object.entries(attr).map(([a,b])=>a+'="'+b+'"').join(' ')+' />').join('')}
 return map
}
const art=name=>'data:image/png;base64,'+fs.readFileSync('web/art/'+name+'.png').toString('base64')
const replacement={
 studio:art('studio'),scripts:art('scripts'),voice:art('voice'),
 css:get('style.css')+get('layout.css')+get('versions.css')+get('voice.css')+get('microphone.css')+get('recycle.css'),logo:'data:image/png;base64,'+drawLogo(128).toString('base64'),
 config:'const ICONS='+JSON.stringify(pack())+',PINS='+JSON.stringify(get('pin.txt'))+',EXAMPLE='+JSON.stringify(get('example.txt'))+';',
 logic:['align.js','script.js','store.js','audio.js','voice-presets.js','voice-dsp.js','voice-engine.js','voice-preview.js','voice-panel.js','capture-fx.js','mic-panel.js','source-tools.js','recycle.js','recycle-ui.js','reader.js','takes.js','review.js','versions.js','mix.js','ui.js','actions.js'].map(get).join('\n;\n')
}
const html=get('index.tpl').replace(/@@(\w+)@@/g,(m,k)=>replacement[k])
if(html.includes('@@'))throw Error('missing template data')
put('app.html',html)
fs.mkdirSync('../dist',{recursive:true})
fs.writeFileSync('../dist/shixuan-web.html',html)
console.log('bundled',Buffer.byteLength(html))
