/* Voice previews and consented local reference clips. No clone calls, no network writes. */
(() => {
  'use strict';
  const Context = window.AudioContext || window.webkitAudioContext;
  const LIMIT = 25;
  const scripts = {
    zh: '你好，欢迎来到宁波诺丁汉大学的创客实验室。在这里，我们把设计变成看得见、摸得着的作品。你想先试试三维打印，还是去看看材料墙？',
    en: 'Welcome to the Fab Lab at the University of Nottingham Ningbo China. Here, we turn ideas into working prototypes. Would you like to explore 3D printing or visit our material wall?'
  };
  const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  const shapes = {
    play: '<path fill="currentColor" d="M6 4v16l13-8z"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor"/>',
    mic: '<rect x="8" y="2" width="8" height="14" rx="4"/><path d="M4.5 11a7.5 7.5 0 0 0 15 0M12 19v3m-3 0h6"/>',
    save: '<path d="M12 3v12M7 10l5 5 5-5M4 16v5h16v-5"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    sound: '<path d="M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"/>',
    checked: '<path d="M4 12l5 5L20 6"/>'
  };
  const icon = i => i ? '<svg viewBox="0 0 24 24" aria-hidden="true">'+shapes[i]+'</svg>' : '';
  const button = (action,label,i='',cls='',extra='') =>
    '<button type="button" data-studio="'+action+'" class="'+cls+'" '+extra+'>'+icon(i)+label+'</button>';

  // PCM16 mono at the device's actual rate. Interleaving, gain and time remain independent of preview controls.
  function wave(samples, rate) {
    const buffer = new ArrayBuffer(44 + 2*samples.length), v = new DataView(buffer);
    const put = (offset,s) => [...s].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)));
    put(0,'RIFF'); v.setUint32(4,buffer.byteLength-8,true); put(8,'WAVEfmt ');
    v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
    v.setUint32(24,rate,true); v.setUint32(28,rate*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true);
    put(36,'data'); v.setUint32(40,buffer.byteLength-44,true);
    let peak=0,clipped=0;
    for(let i=0;i<samples.length;i++){
      const value=Math.max(-1,Math.min(1,samples[i]));
      peak=Math.max(peak,Math.abs(value));
      if(Math.abs(value)>.999)clipped++;
      v.setInt16(44+2*i,Math.round(value*(value<0?32768:32767)),true);
    }
    const blob=new Blob([buffer],{type:'audio/wav'});
    return {blob,url:URL.createObjectURL(blob),duration:samples.length/rate,rate,peak,hot:clipped>samples.length*.002};
  }

  let active;
  function open({view,lang='zh',toast=()=>{},volume=.9,rate=1,deviceId=''}) {
    active?.close();
    const root=document.createElement('section');
    root.className='voiceWorkshop';
    view.replaceChildren(root);
    const find = selector=>root.querySelector(selector);
    const L = (cn,en)=>lang==='en'?en:cn;
    let mode='preview', chosen='sun', sampleLang=lang, consent=false, current=null, audio=null, disposed=false, picking=false;
    let speed=[.85,1,1.15].includes(Number(rate))?Number(rate):1;
    const drafts={};
    const isLive = r=>!disposed && current===r;
    function release(r){
      if(!r)return;
      clearInterval(r.timer);
      if(r.node)r.node.onaudioprocess=null;
      for(const node of [r.source,r.node,r.mute])node?.disconnect();
      r.stream?.getTracks().forEach(t=>t.stop());
      r.ctx?.close().catch(()=>{});
      if(current===r)current=null;
    }
    function silence(){
      if(!audio)return;
      const old=audio;audio=null;old.pause();old.removeAttribute('src');old.load();
    }
    function remove(code){
      if(drafts[code]) URL.revokeObjectURL(drafts[code].url);
      delete drafts[code];
    }
    function clear(){
      release(current);silence();remove('zh');remove('en');consent=false;
    }
    function selected(){
      if(mode==='record')return drafts[sampleLang];
      if(chosen!=='sun')return window.DUCKO_SAMPLES[lang][chosen];
      const entry=window.DUCKO_DIALOGUE.entries.find(item=>item.id==='fab_overview');
      return {src:entry.audio[lang].guide,text:entry.answer[lang],duration:entry.duration[lang]};
    }
    const playing=()=>!!audio&&!audio.paused&&!audio.ended;
    function position(){
      const seek=find('.vsSeek'),clip=selected();
      if(!seek||!clip)return;
      const dur=Number.isFinite(audio?.duration)?audio.duration:clip.duration,t=audio?.currentTime||0;
      seek.max=dur;seek.value=t;
      find('.vsClock').textContent=clock(t)+' / '+clock(dur);
      const label=find('[data-studio=play]'),state=playing()?'playing':'idle';
      if(label.dataset.state!==state){
        label.dataset.state=state;
        label.innerHTML=playing()?icon('pause')+L('暂停','Pause'):
          icon('play')+(mode==='record'?L('回听','Listen'):L('播放','Play'));
      }
    }
    function prepare(){
      if(audio)return audio;
      const clip=selected();
      if(!clip)return;
      const a=audio=new Audio();
      a.volume=Number.isFinite(+volume)?Math.max(0,Math.min(1,+volume)):.9;
      a.src=clip.url||window.KIOSK_FILES?.[clip.src]||clip.src;
      a.playbackRate=mode==='record'?1:speed;
      for(const event of ['loadedmetadata','timeupdate','pause','play','ended'])a.addEventListener(event,()=>{if(a===audio)position()});
      return a;
    }
    function play(){
      if(playing()){audio.pause();position();return}
      const a=prepare();if(!a)return;
      if(a.ended)a.currentTime=0;
      a.play().catch(()=>{if(audio===a){silence();position();toast(L('无法播放，请重试。','Unable to play. Please try again.'))}});
      position();
    }
    function timeline(){
      return '<div class="vsTimeline"><input class="vsSeek" type="range" min="0" max="100" step="0.1" value="0" aria-label="'+
        L('播放进度','Playback position')+'"><span class="vsClock"></span></div>';
    }
    const speedText=()=>L('语速 ','Speed ')+speed+'×';
    function preview(){
      const names=[
        ['sun',L('孙老师','Sun')],
        ['warm',L('亲切女声','Warm female')],
        ['happy',L('轻快女声','Lively female')],
        ['calm',L('沉稳男声','Calm male')]
      ];
      root.innerHTML='<div class="vsTop"><h1>'+L('切换音色试听','Voice preview')+'</h1><small>'+
        L('讲解和问答始终使用孙老师的 AI 音色','Tours and Q&A always use Sun’s AI voice.')+'</small></div>'+
        '<div class="vsVoices" role="group" aria-label="'+L('选择音色','Select a voice')+'">'+
        names.map(([id,label])=>button('voice',label,id===chosen?'sound':'',id===chosen?'blue':'','data-voice="'+id+'" aria-pressed="'+(id===chosen)+'"')).join('')+
        '</div><div class="vsPaper"><p class="vsCopy"></p>'+timeline()+'</div>'+
        '<div class="vsActions">'+button('play',L('播放','Play'),'play','blue')+button('stop',L('停止','Stop'),'stop')+
        button('speed',speedText())+button('record',L('录制我的声音','Record voice'),'mic','yellow')+'</div>';
      find('.vsCopy').textContent=selected().text;
      position();
    }
    function record(){
      const r=current, draft=drafts[sampleLang], working=!!r;
      const which=sampleLang==='zh'?L('中文','Chinese'):L('英文','English');
      const toggle=sampleLang==='zh'?L('换英文稿','English script'):L('换中文稿','Chinese script');
      const title=r?.type==='recording'?L('录音中','Recording'):r?.type==='permission'?L('请允许麦克风','Allow microphone access'):
        r?.type==='decoding'?L('正在读取音频','Reading audio'):draft?L('回听与保存','Review and save'):L('录制声音样本','Record a sample');
      const top='<div class="vsTop">'+(working?'':button('back',L('返回','Back'),'back'))+'<h1>'+title+'</h1>'+
        (working?'<span class="vsTimer" role="timer"></span>':button('language',toggle))+'</div>';
      const note=L('请先保存 WAV，切到后台会清除草稿。共用设备上请转存后移除文件。','Save WAV before leaving. Drafts clear in the background. Remove downloads from shared devices.');
      if(draft&&!working){
        const checks=draft.peak<.015?L('音量偏小，建议重录。','Very quiet. Try recording again.'):
          draft.hot?L('录音可能失真，建议离麦克风远一些。','Possible clipping. Move away from the microphone.'):
          draft.duration<10||draft.duration>20?L('推荐录制 10–20 秒。','Aim for 10–20 seconds.'):'';
        root.innerHTML=top+'<div class="vsPaper"><div class="vsSpec">'+which+' · '+draft.duration.toFixed(1)+' s · WAV · '+(draft.rate/1000)+' kHz</div>'+
        '<p class="vsHint" role="status"></p>'+timeline()+'</div><div class="vsActions">'+
        button('play',L('回听','Listen'),'play','blue')+button('redo',L('重录','Retake'))+button('discard',L('丢弃','Discard'))+
        button('save',L('保存 WAV','Save WAV'),'save','yellow')+'</div>';
        find('.vsHint').textContent=draft.hint||[checks,note].filter(Boolean).join(' ');
        position();return;
      }
      const read=L('安静处单人录 10–20 秒，可自由介绍 FabLab。','In a quiet place, speak alone about FabLab for 10–20 seconds.');
      const form=working?
        '<div class="vsLevel"><i></i></div><div class="vsActions vsWorking">'+button('cancel',L('取消','Cancel'))+
        (r.type==='recording'?button('finish',L('停止并回听','Stop and review'),'stop','blue'):'')+'</div>':
        '<label class="vsConsent"><input type="checkbox" '+(consent?'checked':'')+'><span>'+
        L('使用本人或已授权的声音。仅本机处理，不自动上传。','I have permission to use this voice. Audio stays on this device.')+'</span></label>'+
        '<div class="vsActions vsPair">'+button('import',L('导入音频','Import audio'))+
        button('start',L('开始录音','Start recording'),'mic','yellow')+'</div>'+
        '<input type="file" class="vsFile" hidden accept=".wav,.mp3,.m4a,audio/wav,audio/x-wav,audio/mpeg,audio/mp4">';
      root.innerHTML=top+'<div class="vsPaper"><small>'+read+'</small><p class="vsScript" lang="'+sampleLang+'"></p></div>'+form;
      find('.vsScript').textContent=scripts[sampleLang];
      if(r?.type==='recording')level(r);
    }
    function render(){if(!disposed)(mode==='preview'?preview:record)()}
    function level(r){
      if(!isLive(r))return;
      const timer=find('.vsTimer'),bar=find('.vsLevel i');
      if(timer)timer.textContent=clock(r.count/r.ctx.sampleRate)+' / '+clock(LIMIT);
      if(bar)bar.style.width=Math.min(100,r.peak*180)+'%';
      r.peak=0;
    }
    function done(r,samples,rate){
      if(!isLive(r))return;
      release(r);
      if(samples.length<rate*.5){
        record();toast(L('录音过短，请重新录制。','Clip too short. Please try again.'));return;
      }
      const clip=wave(samples,rate);
      remove(sampleLang);drafts[sampleLang]=clip;record();
    }
    function finish(r){
      if(!r||!isLive(r)||r.type!=='recording')return;
      done(r,r.samples.subarray(0,r.count),r.ctx.sampleRate);
    }
    async function start(){
      if(!Context||!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
        toast(L('请用 HTTPS 或本机预览录音，也能直接导入音频。','Open via HTTPS or localhost, or import audio.'));return;
      }
      silence();
      const r=current={type:'permission'};record();
      try{
        const ctx=r.ctx=new Context();
        await ctx.resume();if(!isLive(r))return;
        const stream=await navigator.mediaDevices.getUserMedia({audio:{
          ...(deviceId?{deviceId:{exact:deviceId}}:{}),channelCount:1,
          echoCancellation:false,noiseSuppression:false,autoGainControl:false
        }});
        if(!isLive(r)||document.hidden){stream.getTracks().forEach(t=>t.stop());release(r);return}
        r.stream=stream;
        r.samples=new Float32Array(ctx.sampleRate*LIMIT);r.count=0;r.peak=0;
        r.source=ctx.createMediaStreamSource(stream);
        r.node=ctx.createScriptProcessor(2048,1,1);
        r.mute=ctx.createGain();r.mute.gain.value=0;
        r.type='recording';r.started=performance.now();
        r.node.onaudioprocess=e=>{
          if(!isLive(r))return;
          const data=e.inputBuffer.getChannelData(0).subarray(0,r.samples.length-r.count);
          r.samples.set(data,r.count);r.count+=data.length;
          for(const value of data)r.peak=Math.max(r.peak,Math.abs(value));
          if(r.count>=r.samples.length)finish(r);
        };
        r.source.connect(r.node);r.node.connect(r.mute);r.mute.connect(ctx.destination);
        stream.getAudioTracks()[0]?.addEventListener('ended',()=>finish(r),{once:true});
        r.timer=setInterval(()=>{level(r);if(performance.now()-r.started>LIMIT*1000+250)finish(r)},100);
        record();
      }catch(e){
        if(!isLive(r))return;
        release(r);record();toast(e.name==='NotAllowedError'?L('麦克风未获授权，可导入已有录音。','Microphone denied. Import a clip instead.'):
          L('无法录音，请检查麦克风或导入音频。','Check your microphone or import a clip.'));
      }
    }
    async function load(file){
      if(!file||disposed||mode!=='record'||current||!consent)return;
      if(!Context||!file.size||file.size>20*1024*1024){
        toast(L('请选择不超过 20 MB 的 WAV、MP3 或 M4A。','Choose a WAV, MP3 or M4A under 20 MB.'));return;
      }
      const r=current={type:'decoding'};record();
      try{
        const ctx=r.ctx=new Context();
        const bytes=await file.arrayBuffer();if(!isLive(r))return;
        const decoded=await ctx.decodeAudioData(bytes);if(!isLive(r))return;
        if(decoded.duration>120){release(r);record();toast(L('请先裁剪到两分钟以内。','Trim the clip to two minutes or less.'));return}
        const pcm=new Float32Array(decoded.length);
        for(let channel=0;channel<decoded.numberOfChannels;channel++){
          const data=decoded.getChannelData(channel);
          for(let i=0;i<pcm.length;i++)pcm[i]+=data[i]/decoded.numberOfChannels;
        }
        done(r,pcm,decoded.sampleRate);
      }catch{
        if(!isLive(r))return;
        release(r);record();toast(L('无法解码，请改用 WAV 或 MP3。','Cannot decode this clip. Try WAV or MP3.'));
      }
    }
    function save(){
      const draft=drafts[sampleLang];
      if(!draft)return;
      const a=document.createElement('a');
      try{
        if(!('download' in a))throw Error();
        a.href=draft.url;a.download='DUCKO-'+sampleLang+'-'+Date.now()+'.wav';
        a.hidden=true;root.append(a);a.click();
        draft.hint=L('已请求下载。请检查「下载」文件夹。未找到文件时，保留此页并重试。','Check Downloads. If the WAV is missing, keep this page open and try again.');
      }catch{
        draft.hint=L('此浏览器无法下载，请勿离开此页。建议使用 Chrome。','Download unavailable. Keep this page open. Try Chrome.');
      }finally{a.remove()}
      find('.vsHint').textContent=draft.hint;
    }
    function discard(){
      if(!confirm(L('清除当前语言的录音草稿？已下载的文件会保留。','Clear this draft? Downloaded files will remain.')))return;
      silence();remove(sampleLang);record();
    }
    function onAction(e){
      const b=e.target.closest('[data-studio]');if(!b||disposed)return;
      const action=b.dataset.studio;
      if(['start','import'].includes(action)&&!consent){
        find('.vsConsent input')?.focus();
        toast(L('请先勾选声音授权确认。','Confirm permission to use the voice first.'));return;
      }
      switch(action){
        case 'voice':silence();chosen=b.dataset.voice;preview();play();break;
        case 'play':play();break;
        case 'speed':speed=speed===1 ? 1.15 : speed===1.15 ? .85 : 1;b.textContent=speedText();if(audio)audio.playbackRate=speed;break;
        case 'stop':silence();position();break;
        case 'record':silence();mode='record';sampleLang=lang;record();break;
        case 'back':
          if(Object.keys(drafts).length&&!confirm(L('返回会清除本次所有录音草稿。已保存到本机了吗？','Returning clears both drafts. Have you saved the files you need?')))break;
          clear();mode='preview';preview();break;
        case 'language':silence();sampleLang=sampleLang==='zh'?'en':'zh';record();break;
        case 'discard':discard();break;
        case 'redo':silence();start();break;
        case 'import':{
          const input=find('.vsFile');
          // Android's system picker can hide the page while it is in front.
          picking=true;
          input.oncancel=()=>{picking=false};
          try{input.click()}catch{picking=false;toast(L('无法打开文件选择器。','Unable to open the file picker.'))}
          break;
        }
        case 'start':start();break;
        case 'cancel':release(current);record();break;
        case 'finish':finish(current);break;
        case 'save':save();break;
      }
    }
    function reset(){
      clear();mode='preview';picking=false;preview();
    }
    function hide(){
      if(!document.hidden){picking=false;return}
      if(!picking)reset();
    }
    root.addEventListener('click',onAction);
    root.addEventListener('change',e=>{
      if(e.target.matches('.vsConsent input'))consent=e.target.checked;
      else if(e.target.matches('.vsFile')){picking=false;load(e.target.files[0])}
    });
    root.addEventListener('input',e=>{
      if(e.target.matches('.vsSeek')){const a=prepare();if(a){a.currentTime=Number(e.target.value);position()}}
    });
    document.addEventListener('visibilitychange',hide);
    window.addEventListener('pagehide',reset);
    active={
      back(){
        if(mode!=='record')return false;
        const b=find('[data-studio="back"]');
        if(!b)return false;
        b.click();return true;
      },
      close(){
        disposed=true;clear();document.removeEventListener('visibilitychange',hide);
        window.removeEventListener('pagehide',reset);
        root.removeEventListener('click',onAction);root.remove();active=null;
      },
      setLanguage(next){
        if(mode==='preview')silence();
        lang=next==='en'?'en':'zh';render();
      },
      busy:()=>playing()||current?.type==='recording'||current?.type==='decoding',
      hasDraft:()=>!!current||!!Object.keys(drafts).length
    };
    preview();
  }
  window.KioskStudio=Object.freeze({
    open,back:()=>active?.back(),close:()=>active?.close(),setLanguage:lang=>active?.setLanguage(lang),
    busy:()=>!!active?.busy(),hasDraft:()=>!!active?.hasDraft()
  });
})();
