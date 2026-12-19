<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src blob: data:; worker-src blob:; base-uri 'none'; connect-src 'none'; object-src 'none'; form-action 'none'">
<title>是暄念稿器</title>
<link rel="icon" href="@@logo@@">
<style>@@css@@</style>
</head>
<body>
<div id="app">
<header>
 <div class="brand"><img draggable="false" alt="" src="@@logo@@"><b>是暄<span>念稿器</span></b><small id="appVersion">v1.5.0</small></div>
 <button class="textBtn projectSwitch" id="library" title="切换文稿" aria-haspopup="dialog"><i data-i="FileText"></i><strong id="title"></strong><i data-i="ChevronDown"></i></button>
 <button class="icon headerEdit" id="edit" aria-label="编辑文稿" title="编辑文稿"><i data-i="SquarePen"></i></button>
 <div class="flex"></div>
 <button class="outline" id="import" title="导入文稿  Ctrl + O"><i data-i="Upload"></i>导入文稿</button>
 <span class="vr topGap"></span>
 <button class="icon" id="help" aria-label="键盘快捷键" title="快捷键与使用说明"><i data-i="Keyboard"></i></button>
 <button class="icon" id="theme" aria-label="切换日夜模式"><i data-i="MoonStar"></i></button>
 <span class="vr"></span>
 <button class="icon desktop" id="pin" aria-label="置顶" title="窗口置顶"><i data-i="Pin"></i></button>
 <button class="icon desktop" id="compact" aria-label="悬浮提词" title="悬浮小窗"><i data-i="PictureInPicture2"></i></button>
 <button class="icon" id="fs" aria-label="全屏" title="进入专注全屏 F11"><i data-i="Maximize"></i></button>
</header>
<div class="layout">
 <aside id="sidebar">
  <div class="navHead">
   <div class="tabBar">
    <button id="chapTab" class="navtab sel"><i data-i="Layers2"></i>章节</button>
    <button id="lineTab" class="navtab"><i data-i="ListOrdered"></i>逐句</button>
   </div>
   <small id="navCount" class="a11y"></small>
   <button id="closeNav" class="icon" aria-label="收起"><i data-i="X"></i></button>
  </div>
  <nav id="nav" aria-label="文稿目录"></nav>
  <div class="studioArt" aria-hidden="true"><img src="@@studio@@" alt="" draggable="false"></div>
  <div class="navFoot">
   <button id="browse" class="trackBtn" title="对比每句版本、批量换版或回听原声"><span class="soundIco"><i data-i="AudioWaveform"></i></span><span><b>录音与选版</b><small id="chosenInfo"></small></span><i data-i="ChevronRight"></i></button>
   <button id="export" class="export"><i data-i="FolderOutput"></i>导出配音</button>
  </div>
 </aside>
 <main>
  <div class="paper">
   <div class="bar">
    <button class="icon" id="collapse" aria-label="章节列表" title="显示或收起章节"><i data-i="PanelLeft"></i></button>
    <div id="switch" class="seg">
     <button id="speech" data-mode="speech" title="本机识别中文，读到哪里翻到哪里"><i data-i="AudioLines"></i>语音跟随</button>
     <button id="manual" data-mode="manual" title="按方向键或点句子翻页"><i data-i="Hand"></i>手动翻句</button>
    </div>
    <span class="flex"></span>
    <div class="fontGroup">
     <button class="icon fontBtn" id="smaller" aria-label="减小字号" title="减小字号">A<span>−</span></button><span id="fontVal"></span>
     <button class="icon fontBtn" id="larger" aria-label="增大字号" title="增大字号">A<span>+</span></button>
    </div>
    <span class="vr"></span>
    <button id="mirror" class="icon" title="水平镜像，适配反射提词器" aria-label="镜像"><i data-i="FlipHorizontal2"></i></button>
    <button id="settings" class="icon" title="提词与录音设置" aria-label="设置"><i data-i="SlidersHorizontal"></i></button>
   </div>
   <section id="readArea" aria-label="提词区">
     <div class="readMeta">
      <span class="chapterMark"><i data-i="BookOpen"></i><span id="chapter"></span></span>
      <span id="counter"></span>
      <span class="flex"></span>
      <button class="small" id="fxProgress" aria-live="polite" hidden></button>
      <button id="sourceLegend" title="查看全部录音和批量换版" aria-label="按底色查看全部录音和批量换版" aria-haspopup="dialog" hidden></button>
      <button id="flag" class="small" title="记下需要补录的句子 M"><i data-i="Bookmark"></i><span>标记</span></button>
     </div>
     <div id="window"><div id="script"></div></div>
     <div class="session" id="sessionRow">
      <div id="notice" role="status" aria-live="polite" hidden></div>
      <div class="followStatus"><span id="signal"></span><span id="liveState">待机</span><span id="heard"></span></div>
      <div id="reviewButtons" role="group" aria-label="播放录音">
       <button class="small" id="playLine" aria-label="播放本句" disabled><i data-i="Play"></i><span><span class="playWord">播放</span>本句</span></button>
       <button class="small" id="playAll" aria-label="播放全部" disabled><i data-i="ListMusic"></i><span><span class="playWord">播放</span>全部</span></button>
       <button class="small" id="playRaw" aria-label="播放最近一条连录原声" hidden><i data-i="Headphones"></i><span><span class="playWord">整条</span>原声</span></button>
      </div>
      <div id="reviewBar" role="group" aria-label="录音回听" hidden>
       <button class="small" id="pauseReview" title="暂停或继续播放（空格）" aria-label="暂停播放"><i data-i="Pause"></i><span>暂停</span></button>
       <span id="reviewInfo"><b id="reviewLabel"></b><span id="reviewDetail"></span></span>
       <span id="reviewElapsed" class="reviewTime">00:00</span>
       <input type="range" id="reviewSeek" min="0" max="1" step="0.01" value="0" aria-label="回听进度">
       <span id="reviewDuration" class="reviewTime">00:00</span>
       <button class="small" id="stopReview" title="停止播放（Esc）" aria-label="停止播放"><i data-i="Square"></i><span>停止</span></button>
      </div>
      <button class="small" id="currentTake" title="全部录音、批量换版与单句选版" aria-haspopup="dialog"><i data-i="Layers2"></i><span>选版</span></button>
      <button class="small" id="take" title="单录或重录当前一句 R"><i data-i="RotateCcw"></i><span>单句录音</span></button>
     </div>
     <div id="countdown" hidden><div><span id="countKind"></span><b id="count"></b><button id="cancelCount">取消</button></div></div>
   </section>
   <div class="lineProgress"><div id="progress"></div><div id="splits"></div></div>
  </div>
  <div class="transport">
   <div class="micGroup">
    <button id="device" class="device" title="选择或测试麦克风"><span class="micTile"><i data-i="Mic"></i></span><span class="deviceName"><small>麦克风</small><b id="micName">系统默认</b><span class="meter"></span></span><i data-i="ChevronDown"></i></button>
    <button id="voiceQuick" class="voiceQuick" aria-haspopup="dialog" title="麦克风效果"><i data-i="Sparkles"></i><span>麦克风效果</span></button>
   </div>
   <div class="transportCtr">
     <button class="icon prevNext" id="prev" aria-label="上一句" title="上一句 ↑"><i data-i="SkipBack"></i></button>
     <button id="record" class="record" title="开始或结束录音  Ctrl + Enter"><span class="recMark"></span><span>开始录音</span></button>
     <button class="icon prevNext" id="next" aria-label="下一句" title="下一句 ↓"><i data-i="SkipForward"></i></button>
   </div>
   <div class="rightCtr"><div class="timer" id="recClock" hidden>00:00</div>
     <button id="rehearse" title="试念不保存音频  空格" class="outline"><i data-i="Play"></i><span>试念</span></button>
     <button id="pause" class="outline" title="暂停或继续  空格" hidden><i data-i="Pause"></i><span>暂停</span></button>
   </div>
  </div>
 </main>
</div>
</div>
<button id="shade" aria-label="关闭章节" hidden></button>
<dialog id="modal" aria-labelledby="dialogName"><div class="dialogTitle"><span id="dialogIcon"></span><h2 id="dialogName"></h2><button id="close" class="icon" title="关闭" aria-label="关闭"><i data-i="X"></i></button></div><div id="content"></div></dialog>
<div id="drop" hidden><i data-i="Upload"></i>松开文件，导入文稿</div>
<input id="file" type="file" hidden accept=".docx,.txt,.md,.srt,.vtt,text/plain">
<template id="scriptArt"><img draggable="false" alt="" src="@@scripts@@"></template>
<template id="voiceArt"><img draggable="false" alt="" src="@@voice@@"></template>
<audio id="player" preload="metadata"></audio>
<script>
'use strict'
@@config@@
@@logic@@
</script>
</body>
</html>
