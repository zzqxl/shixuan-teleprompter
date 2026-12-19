const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const code = ['store', 'voice-presets', 'voice-engine', 'voice-dsp', 'capture-fx', 'versions', 'recycle']
  .map(name => fs.readFileSync(path.resolve(__dirname, '../src/web', name + '.js'), 'utf8')).join('\n')
function studio(native = false) {
  const context = vm.createContext({
    SR:48000, engine:null, isNative:native, structuredClone, Int16Array, Float32Array,
    document:{addEventListener(){}}, window:{addEventListener(){}},
    clamp:(v,a,b)=>Math.min(b,Math.max(v,a)), pad:v=>String(v).padStart(2,'0'),
    uid:()=>require('node:crypto').randomUUID().replaceAll('-',''),
    nav(){}, paint(){}, showSession(){}, stopPlay(){}, lastHighlight:0
  })
  vm.runInContext(code, context)
  vm.runInContext(`
    prefs={}
    flush=async()=>{}
    readSamples=async()=>new Int16Array(1)
    pr={id:'example',lines:['one','two'],sources:[{id:'a',length:100},{id:'b',length:100}],
      versions:{0:[{key:'a0',src:'a',start:0,end:50},{key:'b0',src:'b',start:2,end:51}],
                1:[{key:'a1',src:'a',start:50,end:100},{key:'b1',src:'b',start:52,end:99}]},
      chosen:{0:'a0',1:'a1'}}
    state={projects:[pr]}
  `, context)
  return expr=>vm.runInContext(expr, context)
}

test('快速模式保持录音时长和原声，限制峰值且不会放大静音', () => {
  const run = studio()
  const dsp = run('createVoiceDSP()')
  const cfg = run('captureParams(currentMic())')
  const x = Int16Array.from({length:48073},(_,i)=>Math.round(30000*Math.sin(i*.065)))
  const original = x.slice()
  const {pcm} = dsp.render(x,cfg)
  assert.deepEqual(x,original)
  assert.equal(pcm.length,x.length)
  assert.notDeepEqual(pcm,x)
  assert.ok(pcm.every(v=>Math.abs(v)<=Math.ceil(32768*10**(cfg.ceiling/20))))
  assert.ok(dsp.render(new Int16Array(8000),cfg).pcm.every(v=>v===0))
})

test('网页和没有安装 AI 的桌面都可以沿用预设，安装后恢复高质量', () => {
  for (const native of [false,true]) {
    const run=studio(native)
    run("prefs.micFx={...micPreset(),quality:'high'}")
    assert.equal(run('currentMic().quality'),'fast')
    assert.equal(run('shouldFilter(currentMic())'),false)
    assert.equal(run('prefs.micFx.quality'),'high')
    run('hasLocalAI=true')
    assert.equal(run('shouldFilter(currentMic())'),native)
    run('prefs.micFx.modules.noise=false')
    assert.equal(run('shouldFilter(currentMic())'),false)
  }
})

test('批量选版跳过不完整的句子，撤销遇到新选择时整批停止', () => {
  const run=studio()
  run('pr.versions[1][1].partial=true')
  assert.equal(run("batchPlan([1,0],'source:1').skipped"),1)
  assert.equal(run("batchPlan([1,0],'version:1').changes[0].i"),0)
  run('pr.versions[1][1].partial=false')
  run("const edit={changes:batchPlan([0,1],'latest').changes.map(r=>choiceChange(r.i,r.v))}")
  assert.equal(run('applyChoiceEdit(edit)'),true)
  assert.equal(run('pick(0).key'),'b0')
  run("pr.chosen[1]='a1'")
  assert.equal(run('applyChoiceEdit(edit,true)'),false)
  assert.equal(run('pick(0).key'),'b0')
})

test('回收站保护已选内容，还原保留版号、切点和后来的选择', async () => {
  const run=studio()
  await assert.rejects(run('trashPlans([deletionPlan(pr.sources[0])])'),/重新核对/)
  await run('trashPlans([deletionPlan(pr.sources[0])],true)')
  assert.equal(run('pr.sources.length'),1)
  assert.equal(run('versionTag(0,options(0)[0])'),'V2')
  assert.equal(run('pick(0)'),null)
  run("pr.chosen[0]='b0'")
  assert.equal(await run('restoreTrash(pr.trash[0])'),1)
  assert.equal(run('pr.sources.length'),2)
  assert.equal(run('pick(0).key'),'b0')
  assert.equal(run('pick(1).start'),50)
  assert.equal(run('versionTag(1,pick(1))'),'V1')
  assert.equal(run('trashCount()'),0)
})

test('保存失败撤回删除，其他文稿有引用时禁止清除音频', async () => {
  const run=studio()
  run('writeFail=true')
  await assert.rejects(run('trashPlans([deletionPlan(pr.sources[1])])'),/无法保存/)
  assert.equal(run('options(0).length'),2)
  assert.equal(run('pr.sources.length'),2)
  run('writeFail=false')
  await run('trashPlans([deletionPlan(pr.sources[1])])')
  assert.equal(run('canRemoveSource(pr.trash[0].source)'),true)
  run("state.projects.push({sources:[{id:'b'}],versions:{}})")
  await assert.rejects(run('purgeTrash([...pr.trash])'),/引用录音/)
  assert.equal(run('trashCount()'),1)
})
