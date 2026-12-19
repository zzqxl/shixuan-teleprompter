// Presets contain filter parameters, never a voice recording or a reference to one.
const VOICE_BASE=Object.freeze({preset:'natural',strength:68,hp:64,noise:33,gate:47,plosive:32,deess:24,breath:0,body:12,warm:9,mud:36,near:20,clear:45,bright:44,air:18,comp:true,threshold:-20,ratio:1.85,match:true,target:-19,trim:0,limit:true,ceiling:-1.8})
const VOICE_STYLES={
 raw:['原声直出','保持录音原貌，旁路全部美化。',{}],
 natural:['是暄·自然口播','保留低声和尾音，轻收浑浊，突出咬字。',{}],
  bright:['是暄·明亮口播','提亮咬字，收住突出的齿音，适合快节奏讲解。',{strength:74,body:9,warm:4,mud:42,near:28,clear:52,bright:55,air:26,deess:43,noise:29,ratio:1.75,target:-18.5}],
 lively:['活力搞笑','人声靠前，保留吐槽与反转的力度。',{strength:74,hp:70,body:14,warm:8,mud:35,near:39,clear:54,bright:47,air:18,deess:37,threshold:-19,ratio:1.65,target:-18}],
 warm:['温暖磁性','中低频更饱满，收敛高频锐感。',{hp:58,body:48,warm:34,mud:28,near:22,clear:24,bright:9,air:5,deess:37}],
 clear:['清晰解说','降低低频干扰，让连续讲解更清楚。',{strength:73,hp:78,noise:35,body:8,warm:0,mud:50,near:32,clear:55,bright:29,air:12,deess:38,threshold:-22,ratio:2.25}],
 radio:['深夜电台','柔和、近耳，减轻齿音与突出的气声。',{hp:55,body:37,warm:28,mud:31,near:38,clear:20,bright:-10,air:0,breath:15,deess:45,ratio:2.4,threshold:-23,target:-20}]
}
function voicePreset(name='natural'){
 if(!Object.hasOwn(VOICE_STYLES,name))name='natural'
 return {...VOICE_BASE,...VOICE_STYLES[name][2],preset:name}
}
