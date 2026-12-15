const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const vm = require('node:vm')
const root = path.resolve(__dirname,'..')
const read = name => fs.readFileSync(path.join(root,'src/web',name),'utf8')
const align = require('../src/web/align.js')(read('pin.txt'))
const example = read('example.txt')
const sandbox = {window:{}, PINS:read('pin.txt'), voiceAlignerFactory:()=>align, TextDecoder, Blob, File}
const {parseScript,readScript} = vm.runInNewContext(read('script.js') + '\n;({parseScript, readScript})', sandbox)

test('示例文稿保留章节与各句顺序', () => {
  const doc = parseScript(example)
  assert.equal(doc.chapters.length,6)
  assert.equal(doc.lines.length,15)
  assert.equal(doc.lines[0].text,'今天，给明天的自己留一段声音。')
  assert.equal(doc.lines.at(-1).text,'我们明天见。')
  assert.equal(parseScript('第一句。第二句。',true).lines.length,1)
})

test('字幕的旧时间码不会进入朗读稿', async () => {
  for (const [ext,body] of [
    ['srt','1\n00:00:01,230 --> 00:00:02,310\n第一句。\n\n2\n00:00:02,400 --> 00:00:03,630\n第二句。'],
    ['vtt','WEBVTT\n\n00:01.230 --> 00:02.310\n第一句。\n\n00:02.400 --> 00:03.630\n第二句。']
  ]) {
    const data = await readScript(new File([body],'sub.'+ext))
    assert.equal(data.raw,'第一句。\n第二句。')
  }
})

test('逐字输入按文稿顺序翻到最后一句', () => {
  const lines = parseScript(example).lines
  const follower = new align.Follower(lines)
  let text='',t=0
  for (const line of lines) {
    for (const c of line.text) {
      text+=c;t+=.15
      follower.consume({text,t,segment:0})
    }
  }
  assert.equal(follower.final,true)
  assert.deepEqual(follower.changes.map(x=>x.ix),Array.from({length:lines.length-1},(_,i)=>i+1))
})

test('单句录音不会因多读一句而跳走', () => {
  const lines = ['早上好。','请慢慢读这一句。','这里是下一句。']
  const one = new align.Follower(lines,1,true)
  let text=''
  for (const letter of lines[1]+lines[2]) { text+=letter;one.consume({text,segment:0,t:1}) }
  assert.equal(one.idx,1)
  assert.equal(one.final,true)
  assert.equal(one.changes.length,0)
})

test('自动切点靠近停顿，避开相邻声音', () => {
  const samples = new Int16Array(48000).fill(16000)
  samples.fill(0,22000,26400)
  const cut = align.lowCut(samples,48000,.4)
  assert.ok(cut*48000 >= 22000 && cut*48000 <26400)
})

test('模型清单和运行时使用相同的四个文件摘要', () => {
  const model=require('../scripts/model.json')
  const cs = fs.readFileSync(path.join(root,'src/Engine.cs'),'utf8')
  assert.equal(new Set(model.files.map(x=>x.name)).size,4)
  for(const file of model.files)assert.ok(cs.includes(file.sha256.toUpperCase()))
})
