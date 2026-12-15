const {chromium}=require('playwright'),{pathToFileURL}=require('url'),path=require('path')
const ok=(v,m)=>{if(!v)throw Error(m)}
;(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.argv[2]||undefined,args:['--disable-extensions','--disable-background-networking','--no-first-run','--mute-audio','--autoplay-policy=no-user-gesture-required']})
 try{
 const url=pathToFileURL(process.argv[3]||path.resolve(__dirname,'../dist/shixuan-web.html')).href
 const p=await b.newPage({viewport:{width:1280,height:790}})
 p.setDefaultTimeout(3800)
 const errors=[]
 const orig=p.waitForFunction.bind(p)
 p.waitForFunction=async f=>{try{return await orig(f)}catch(e){console.log(f.toString(),await p.evaluate(()=>[testData,$('micTip')?.textContent,prefs.mic,$('micSelect')?.value,!!testInput,!!meterLevel]));throw e}}
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  window.testData={mode:'hidden',devices:['micA','micB'],requests:[],stops:0}
  const m=testData
  Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{value:async()=>m.mode==='hidden'?[{kind:'audioinput',label:'',deviceId:''}]:[{kind:'audioinput',label:'默认 - A',deviceId:'default'},{kind:'audiooutput',label:'输出',deviceId:'out'},...m.devices.map((d,i)=>({kind:'audioinput',deviceId:d,label:'输入 '+d}))]})
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async c=>{
    const id=c.audio.deviceId?.exact||'default';m.requests.push(id)
    if(m.mode==='reject')throw new DOMException('blocked','NotAllowedError')
    m.mode='visible'
    if(id!=='default'&&!m.devices.includes(id))throw new DOMException('gone','OverconstrainedError')
    const ctx=new AudioContext({sampleRate:48000});await ctx.resume()
    const osc=ctx.createOscillator(),out=ctx.createMediaStreamDestination(),gain=ctx.createGain()
    gain.gain.value=.17;osc.connect(gain);gain.connect(out);osc.start()
    const track=out.stream.getTracks()[0],stop=track.stop.bind(track)
    Object.defineProperty(track,'label',{value:'输入 '+id})
    Object.defineProperty(track,'getSettings',{value:()=>({deviceId:m.wrong?'wrongDevice':id})})
    Object.defineProperty(track,'stop',{value:()=>{m.stops++;stop();ctx.close()}})
    return out.stream
  }})
 })
 await p.goto(url);await p.waitForSelector('html[data-ready=true]');await p.locator('#device').click()
 await p.waitForSelector('#listMics:visible')
 ok(await p.evaluate(()=>testData.requests.length===0),'early getUserMedia')
 await p.locator('#listMics').click();await p.waitForSelector('#micSelect:enabled')
 ok(await p.locator('#micSelect option').count()===3,'wrong list count')
 ok(await p.evaluate(()=>testData.stops===1),'did not release permission probe')
 await p.selectOption('#micSelect','micB');await p.locator('#testMic').click()
 await p.waitForFunction(()=>testInput?.label==='输入 micB'&&meterLevel>.1)
 await p.selectOption('#micSelect','micA');await p.waitForFunction(()=>testInput?.label==='输入 micA'&&meterLevel>.1)
 await p.locator('#micOK').click();await p.waitForTimeout(110)
 ok(await p.evaluate(()=>testData.requests.join(',')==='default,micB,micA'&&testData.stops===3),'incorrect streams')
 await p.reload();await p.waitForSelector('html[data-ready=true]');await p.locator('#device').click()
 await p.waitForFunction(()=>$('micSelect').value==='micA')
 await p.evaluate(()=>{testData.mode='visible';testData.devices.push('micC');navigator.mediaDevices.dispatchEvent(new Event('devicechange'))})
 await p.waitForFunction(()=>!![...$('micSelect').options].find(x=>x.value==='micC'))
 await p.evaluate(()=>{testData.devices=['micB','micC'];navigator.mediaDevices.dispatchEvent(new Event('devicechange'))})
 await p.waitForFunction(()=>$('micSelect').selectedOptions[0].text.includes('已断开'))
 await p.locator('#testMic').click()
 await p.waitForFunction(()=>$('micTip').classList.contains('micError'))
 ok(await p.evaluate(()=>!testInput&&testData.requests.at(-1)==='micA'),'fallback to default')
 await p.selectOption('#micSelect','micB')
 await p.evaluate(()=>testData.mode='reject')
 await p.locator('#testMic').click();await p.waitForFunction(()=>$('micTip').textContent.includes('权限'))
 await p.evaluate(()=>{testData.mode='visible';testData.wrong=true});await p.locator('#testMic').click()
 await p.waitForFunction(()=>$('micTip').textContent.includes('不一致')&&!testInput)
 await p.evaluate(()=>testData.wrong=false);await p.locator('#testMic').click()
 await p.waitForFunction(()=>testInput?.label==='输入 micB')
 await p.keyboard.press('Escape');await p.waitForFunction(()=>!testInput&&!$('modal').open)
 for(const [width,height] of [[1152,725],[800,500],[500,400],[390,844]]){
   await p.setViewportSize({width,height});await p.locator('#device').click();await p.waitForSelector('#micSelect:enabled')
   const chk=await p.evaluate(()=>{const e=$('micSelect').getBoundingClientRect();return [e.left,e.right,innerWidth,$('content').scrollWidth-$('content').clientWidth]})
   ok(chk[0]>=0&&chk[1]<=chk[2]&&chk[3]<2,JSON.stringify(chk))
   await p.locator('#micOK').click()
 }
 ok(!errors.length,errors.join(','))
 console.log('PASS web: pregrant, permission release, device change, restart, selected unplug, deny/retry, stop, four viewport sizes')
 }finally{await b.close()}
})().catch(e=>{console.error(e.stack.slice(0,460));process.exitCode=1})
