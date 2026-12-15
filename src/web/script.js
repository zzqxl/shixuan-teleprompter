const $=id=>document.getElementById(id), $$=(q,parent=document)=>Array.from(parent.querySelectorAll(q))
const make=(name,c='',text)=>{const el=document.createElement(name);if(c)el.className=c;if(text!==undefined)el.textContent=text;return el}
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n)),pad=n=>String(n).padStart(2,'0')
const time=v=>{v=Math.max(0,Math.floor(v||0));return (v>=3600?pad(Math.floor(v/3600))+':':'')+pad(Math.floor(v/60)%60)+':'+pad(v%60)}
const safe=s=>String(s).replace(/[<>&"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const ico=k=>'<i data-i="'+k+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+(ICONS[k]||ICONS.AudioLines)+'</svg></i>'
function icons(){for(const i of $$('i[data-i]:empty'))i.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(ICONS[i.dataset.i]||ICONS.AudioLines)+'</svg>'}
function btn(id,icon,label){const el=$(id);el.innerHTML=(icon?ico(icon):'')+(label?'<span>'+safe(label)+'</span>':'')}
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),x=>x.toString(16).padStart(2,'0')).join('')
const align=voiceAlignerFactory(PINS),engine=window.chrome?.webview||null,isNative=!!engine
function parseScript(source,manualBreaks=false){
 let chapters=[],lines=[],heading='',force=true,explicit=/^#{1,5}\s/m.test(source)
 for(let part of source.replace(/\r/g,'').split('\n')){
  let s=part.trim();if(!s){if(!explicit)force=true;continue}
  if(/^#{1,6}\s+/.test(s)){heading=s.replace(/^#{1,6}\s+/,'').replace(/^\d{1,3}[\s.、]+(?=\D)/,'');force=true;continue}
  if(!s.replace(/[\s#~…—\-_*]/g,''))continue
  let phrases=manualBreaks?[s]:s.replace(/([。！？!?]+[”’」』）】"']*|[.](?=\s+[A-Z]))\s*/g,'$1\n').split('\n').filter(Boolean)
  for(const ph of phrases){
   let rest=ph.trim()
   while(rest){
    let stop=rest.length
    if(stop>100&&!manualBreaks){
      const test=rest.slice(0,85),p=Math.max(...['、','，',',','；',';','：',' '].map(k=>test.lastIndexOf(k)));stop=p>25?p+1:75
    }else if(stop>360)stop=340
    let text=rest.slice(0,stop).trim();rest=rest.slice(stop).trim()
    if(!align.key(text))continue
    if(force||!chapters.length){
      const label=heading||(!chapters.length?'正文':'第 '+(chapters.length+1)+' 节')
      chapters.push({name:label,start:lines.length});force=false;heading=''
    }
    lines.push({text,ch:chapters.length-1})
   }
  }
 }
 if(!explicit&&chapters.length>5&&chapters.length===lines.length){chapters=[{name:'正文',start:0}];for(const q of lines)q.ch=0}
 return {chapters,lines}
}
function project(title,raw,manualBreaks=false){
 let s=parseScript(raw,manualBreaks)
 return {id:uid(),title:title.trim()||'未命名文稿',raw,manualBreaks,...s,index:0,versions:{},chosen:{},flags:[],sources:[],last:Date.now()}
}
function subText(src){
 let items=[]
 for(const b of src.replace(/\r/g,'').split(/\n\s*\n/)){
  const ls=b.split('\n'),i=ls.findIndex(x=>x.includes('-->'));if(i<0)continue
  let s=ls.slice(i+1).join('').replace(/<[^>]{0,90}>/g,'').replace(/\{\\[^}]*\}/g,'').trim()
  if(s)items.push(s)
 }
 return items.join('\n')
}
async function docxText(blob){
 const bytes=new Uint8Array(await blob.arrayBuffer()),v=new DataView(bytes.buffer)
 const int=o=>v.getUint32(o,true),short=o=>v.getUint16(o,true)
 let e=bytes.length-22
 while(e>=Math.max(0,bytes.length-65557)&&int(e)!==0x06054b50)e--
 if(e<0||int(e)!==0x06054b50)throw Error('无法打开这个 Word 文件，请另存为 .docx')
 let c=int(e+16),n=short(e+10),text=''
 for(let i=0;i<n;i++){
  if(int(c)!==0x02014b50)break
  let pos=int(c+42),namelen=short(c+28),name=new TextDecoder().decode(bytes.slice(c+46,c+46+namelen))
  if(name==='word/document.xml'){
    let method=short(c+10),compressed=int(c+20),uncompressed=int(c+24)
    if(uncompressed>24*1024*1024)throw Error('文稿正文过长，请先按章节拆开')
    if((short(c+8)&1)!==0||int(pos)!==0x04034b50)throw Error('无法读取加密文档，请先另存为未加密的副本')
    const start=pos+30+short(pos+26)+short(pos+28),data=bytes.slice(start,start+compressed)
    if(method===0)text=new TextDecoder().decode(data)
    else if(method===8){
     const r=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
     let sum=0,decoder=new TextDecoder()
     for(;;){let x=await r.read();if(x.done)break;sum+=x.value.length;if(sum>24*1024*1024){await r.cancel();throw Error('文档内容过大')}text+=decoder.decode(x.value,{stream:true})}
     text+=decoder.decode()
    }
    break
  }
  c+=46+namelen+short(c+30)+short(c+32)
 }
 if(!text||/<!DOCTYPE/i.test(text))throw Error('Word 正文未读取成功，请复制粘贴文字')
 const xml=new DOMParser().parseFromString(text,'application/xml')
 if(xml.getElementsByTagName('parsererror').length)throw Error('Word 正文格式无法解析')
 const nodes=(p,k)=>Array.from(p.getElementsByTagNameNS('*',k))
 const parts=[];let title='',aside=0
 for(const p of nodes(xml,'p')){
   let s=nodes(p,'t').filter(t=>!t.closest('del')).map(n=>n.textContent).join('').trim()
   if(!s)continue
   const style=nodes(p,'pStyle')[0],sty=style?.getAttribute('w:val')||style?.getAttribute('val')||''
   if(/^(Series|Continuation|Stage|ScriptNote)$/i.test(sty)){aside++;continue}
   if(/^(ScriptTitle|Title|标题)$/.test(sty)&&!title){title=s;continue}
   if(/^(ScriptSection|Heading[1-6]|标题[1-6])$/i.test(sty))s='# '+s.replace(/^\d+\s+/,'')
   parts.push(s)
 }
 if(!parts.length)throw Error('没有找到可读的正文')
 return {title,raw:parts.join('\n'),aside}
}
async function readScript(file){
 const ext=file.name.split('.').pop().toLowerCase(),title=file.name.replace(/\.[^.]+$/,'')
 if(file.size>80*1024*1024)throw Error('请导入小于 80 MB 的文稿')
 if(ext==='docx'){let r=await docxText(file);return {...r,title:r.title||title}}
 if(!['txt','md','srt','vtt'].includes(ext))throw Error('请导入 DOCX、TXT、MD、SRT 或 VTT 文件')
 let b=await file.arrayBuffer()
 let u=new Uint8Array(b),enc=u[0]===255&&u[1]===254?'utf-16le':u[0]===254&&u[1]===255?'utf-16be':'utf-8'
 let raw=new TextDecoder(enc).decode(b)
 if(raw.includes('\ufffd'))raw=new TextDecoder('gb18030').decode(b)
 let sub=['srt','vtt'].includes(ext)
 return {title,raw:sub?subText(raw):raw,sub}
}
