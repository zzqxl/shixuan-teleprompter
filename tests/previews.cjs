// Render the documentation with a fake native bridge. Never request a real device.
const { chromium }=require('playwright')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const fs=require('node:fs')
const assert=require('node:assert/strict')
async function render(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-background-networking','--mute-audio']})
  try{
    const page=await browser.newPage({viewport:{width:1366,height:856},reducedMotion:'reduce'})
    const log=[]
    page.on('pageerror',e=>log.push(e.message))
    page.on('request',req=>{if(/^https?:/.test(req.url()))log.push('Unexpected remote request')})
    await page.addInitScript(()=>{
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>{throw Error('Screenshots never need audio')}})
      const listeners=[]
      window.chrome=window.chrome||{}
      window.chrome.webview={
        addEventListener:(type,fn)=>listeners.push(fn),
        postMessage:({rid,op})=>queueMicrotask(()=>{
          let value=null
          if(op==='info')value={hasModel:true,modelReady:true,state:'',root:'录音'}
          if(op==='scripts')value=[]
          for(const fn of listeners)fn({data:{rid,ok:true,value}})
        })
      }
    })
    const out=path.resolve(__dirname,'../docs/images')
    fs.mkdirSync(out,{recursive:true})
    const snap=async(name)=>{
      await page.mouse.move(1,1)
      await page.evaluate(async()=>{
        await document.fonts.ready
        await Promise.all([...document.images].map(img=>img.decode()))
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
      })
      await page.screenshot({path:path.join(out,name+'.png')})
    }
    await page.goto(pathToFileURL(path.resolve(__dirname,'../src/web/app.html')).href)
    await page.waitForSelector('html[data-ready=true]')
    assert.equal(await page.locator('.cue').count(),15)
    await snap('day')
    await page.click('#theme')
    await page.evaluate(()=>{move(4);paint(false,11)})
    await snap('night')
    await page.click('#theme')
    await page.click('#import')
    await snap('import')
    await page.keyboard.press('Escape')
    await page.click('#settings')
    await page.click('[data-tone=night]')
    await page.click('#okPrefs')
    await page.evaluate(()=>document.body.classList.add('miniMode'))
    await page.setViewportSize({width:775,height:439})
    await snap('compact')
    assert.deepEqual(log,[])
  }finally{await browser.close()}
}
render().catch(e=>{console.error(e);process.exitCode=1})
