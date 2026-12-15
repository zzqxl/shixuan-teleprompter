const {test} = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const {readFileSync} = require('node:fs')
const path = require('node:path')
const audio = readFileSync(path.join(__dirname,'../src/web/audio.js'),'utf8')

// Deliberately invert the order returned by the two APIs.
function setup() {
  const m = {
    endpoints: [
      {deviceId:'win:A',label:'麦克风 (内置)',isDefault:true},
      {deviceId:'win:B',label:'麦克风 (USB Audio)',isCommunications:true}
    ],
    inputs: [
      {kind:'audioinput',deviceId:'usb',label:'麦克风 (USB Audio) (1234:abcd)'},
      {kind:'audioinput',deviceId:'int',label:'麦克风 (内置)'},
      {kind:'audiooutput',deviceId:'output',label:'扬声器'}
    ],
    calls:[], stops:[], hidden:true, prefs:{mic:'win:B',micLabel:'麦克风 (USB Audio)'}
  }
  const mediaDevices = {
    enumerateDevices:async()=>m.hidden?[{kind:'audioinput',deviceId:'',label:''}]:m.inputs,
    getUserMedia:async({audio})=>{
      const id=audio.deviceId?.exact||'default'
      m.calls.push(id)
      if (m.deny) throw Object.assign(new Error('blocked'),{name:'NotAllowedError'})
      m.hidden=false
      if(m.onRequest) m.onRequest(id)
      const track={readyState:'live',getSettings:()=>({deviceId:m.actual||id}),stop:()=>m.stops.push(id)}
      return {getTracks:()=>[track],getAudioTracks:()=>[track]}
    }
  }
  const context = {prefs:m.prefs,session:null,isNative:true,call:async cmd=>{
    assert.equal(cmd,'microphones')
    return m.endpoints
  },navigator:{mediaDevices},$:()=>({}),persist:()=>{}}
  const api=vm.runInNewContext(audio+'\n;({deviceList,selectedStream,endStream})',context)
  m.select=(valid=()=>true)=>api.selectedStream({},valid)
  return Object.assign(m,api)
}

test('首次打开列出 Windows 设备，授权后按名称匹配 USB 输入并释放临时流', async()=>{
  const m=setup()
  assert.deepEqual(Array.from(await m.deviceList(),d=>d.deviceId),['communications','win:A','win:B'])
  assert.deepEqual(m.calls,[])
  const stream=await m.select()
  assert.deepEqual(m.calls,['default','usb'])
  assert.deepEqual(m.stops,['default'])
  assert.equal((await m.deviceList()).length,3)
  m.endStream(stream)
  assert.deepEqual(m.stops,['default','usb'])
})

test('拒绝后可重试，系统通信输入保留独立选择',async()=>{
  const m=setup()
  m.deny=true
  await assert.rejects(m.select(),{name:'NotAllowedError'})
  m.deny=false
  m.endStream(await m.select())
  m.prefs.mic='communications'
  await m.deviceList()
  m.endStream(await m.select())
  assert.equal(m.prefs.mic,'communications')
  assert.deepEqual(m.calls,['default','default','usb','communications'])
})

test('拔出或遇到同名设备时，不自动改用其他输入',async()=>{
  const m=setup()
  const b=m.endpoints.pop()
  await assert.rejects(m.select(),/已断开/)
  m.endpoints.push(b,{...b,deviceId:'win:C'})
  await assert.rejects(m.select(),/同名/)
  assert.deepEqual(m.calls,[])
  m.hidden=false
  m.inputs.push({...m.inputs[0],deviceId:'usb2'})
  const ids=Array.from(await m.deviceList(),d=>d.deviceId)
  assert.deepEqual(ids,['communications','win:A','usb','usb2'])
})

test('权限弹窗未关时取消测试，迟到的音频流会被释放',async()=>{
  const m=setup()
  let active=true
  m.onRequest=()=>{active=false}
  await assert.rejects(m.select(()=>active),/已取消/)
  assert.deepEqual(m.calls,['default'])
  assert.deepEqual(m.stops,['default'])
})

test('实际音轨与选择不符时拦截，原网页选择能迁移为稳定的 Windows 设备',async()=>{
  const m=setup()
  m.hidden=false
  m.prefs.mic='usb'
  await m.deviceList()
  assert.equal(m.prefs.mic,'win:B')
  m.actual='int'
  await assert.rejects(m.select(),/不一致/)
  assert.deepEqual(m.stops,['usb'])
})
