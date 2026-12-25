/* DUCKO static-site ASR adapter. Vosk Browser 0.0.8, local Worker/WASM only. */
(()=>{
  'use strict';
  const base=new URL('.',document.currentScript?.src||location.href);
  const localResource=name=>document.getElementById('ducko-asr-'+name);
  const embedded=!!localResource('manifest')&&!!localResource('library');
  const models=Object.freeze({zh:'vosk-model-small-cn-0.22-browser-v2.tar.gz',en:'vosk-model-small-en-us-0.15-browser-v2.tar.gz'});
  let libraryPromise=null,current=null,active=null,epoch=0,embeddedWorkerSource=null;
  const aborted=()=>new DOMException('识别已取消。','AbortError');
  const supported=()=>(embedded||['http:','https:'].includes(location.protocol))&&!!window.isSecureContext&&typeof WebAssembly==='object'&&typeof Worker==='function'&&typeof fetch==='function'&&!!window.crypto?.subtle&&!!navigator.mediaDevices?.getUserMedia;
  const info=language=>({language,engine:'vosk-browser',offline:true});
  function report(fn,phase,language,message){try{fn?.({phase,language,message})}catch(_){}}
  function forceFree(record){
    if(!record)return;
    try{record.model?.terminate()}catch(_){}
    // The pinned 0.0.8 Model.terminate() posts to the worker. A busy WASM turn
    // cannot process that message yet; hard termination also stops that work.
    try{record.model?.worker?.terminate()}catch(_){}
    for(const url of record.urls||[]){try{URL.revokeObjectURL(url)}catch(_){}}
    record.urls=[];
    record.ready=false;
    if(current===record)current=null;
  }
  // Opt-in constrained vocabulary: append ?grammar=1 to restrict recognition to
  // the demo's known questions (better accuracy, but no free-form questions).
  // Built from the already-loaded dialogue data, so it stays in sync with the
  // corpus and also works in the single-file build. Off by default.
  function getGrammar(language){
    try{
      if(new URLSearchParams(location.search).get('grammar')!=='1')return undefined;
      const entries=window.DUCKO_DIALOGUE?.entries||[],phrases=[];
      for(const entry of entries){
        const list=entry?.questions?.[language];
        if(!Array.isArray(list))continue;
        for(const phrase of list){
          const text=String(phrase||'').trim();
          if(text&&!phrases.includes(text))phrases.push(text);
        }
      }
      return phrases.length?JSON.stringify(phrases):undefined;
    }catch(_){return undefined}
  }
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  // The single-file build carries inactive, bounded Base64 blocks. Decode just
  // one language directly into the final buffer, without a second array of parts.
  async function embeddedArchive(config,stableURL,check,onProgress){
    const {language}=config;
    const bytes=new Uint8Array(config.bytes);
    let offset=0;
    for(let i=0;i<config.parts.length;i++){
      check();
      const part=config.parts[i],begin=offset;
      if(!Number.isInteger(part.blocks)||part.blocks<1||part.blocks>32)throw new Error('内嵌语音模型记录错误。');
      for(let n=0;n<part.blocks;n++){
        const encoded=localResource(language+'-'+i+'-'+n)?.textContent;
        if(!encoded||encoded.length>524288)throw new Error('内嵌语音模型分片缺失。');
        if(bytes.setFromBase64){
          const {read,written}=bytes.subarray(offset).setFromBase64(encoded);
          if(read!==encoded.length)throw new Error('语音模型分片长度不符。');
          offset+=written;
        }else{
          const raw=atob(encoded);
          for(let j=0;j<raw.length;j++)bytes[offset++]=raw.charCodeAt(j);
        }
      }
      if(offset-begin!==part.bytes||await digest(bytes.subarray(begin,offset))!==part.sha256)throw new Error('内嵌语音模型分片校验失败。');
      check();
      try{onProgress?.({phase:'reading-model',language,received:offset,total:config.bytes,
        verifiedParts:i+1,totalParts:config.parts.length,message:language==='zh'?'正在读取中文语音模型…':'Reading the English speech model…'})}catch(_){}
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    check();
    if(offset!==config.bytes||await digest(bytes)!==config.sha256)throw new Error('内嵌语音模型校验失败。');
    check();
    return {stableURL,blob:new Blob([bytes],{type:'application/gzip'})};
  }
  async function loadArchive(language,record,onProgress){
    const signal=record.downloadController.signal;
    const check=()=>{if(record.cancelled||signal.aborted)throw signal.reason||aborted()};
    const timeout=setTimeout(()=>record.downloadController.abort(new DOMException('模型下载超过十分钟。请重试，已校验的分片会从缓存继续使用。','TimeoutError')),600000);
    let cache=null;
    try{
      let list;
      if(embedded)list=JSON.parse(localResource('manifest').textContent);
      else{
        const response=await fetch(new URL('models-browser/manifest.json?delivery=browser-v2',base).href,{signal,cache:'no-cache'});
        if(!response.ok)throw new Error('模型清单加载失败，请检查 models-browser/manifest.json。');
        list=await response.json();
      }
      const config=Array.isArray(list)&&list.find(item=>item.language===language);
      if(!config||config.file!==models[language]||!Number.isSafeInteger(config.bytes)||config.bytes<1||config.bytes>128*1024*1024||!/^[0-9a-f]{64}$/.test(config.sha256)||!Array.isArray(config.parts)||config.parts.length<1||config.parts.length>32)throw new Error('模型分片清单无效。');
      let declared=0;
      for(const part of config.parts){if(!/^[A-Za-z0-9._-]+$/.test(part.file)||!part.file.startsWith(config.file+'.part')||!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>8*1024*1024||!/^[0-9a-f]{64}$/.test(part.sha256))throw new Error('模型分片记录无效。');declared+=part.bytes}
      if(declared!==config.bytes)throw new Error('模型分片总长度与清单不符。');
      const stableURL=new URL('models-browser/'+config.file,base).href;
      if(embedded)return await embeddedArchive(config,stableURL,check,onProgress);
      try{if(window.caches)cache=await caches.open('ducko-vosk-archives-v1-'+base.pathname)}catch(_){}
      if(cache){
        try{
          const cached=await cache.match(stableURL);
          if(cached&&cached.headers.get('x-ducko-sha256')===config.sha256){
            report(onProgress,'verifying-model',language,language==='zh'?'正在校验已缓存的中文模型…':'Checking the cached English model…');
            const bytes=await cached.arrayBuffer();check();
            if(bytes.byteLength===config.bytes&&await digest(bytes)===config.sha256){check();return {blob:new Blob([bytes],{type:'application/gzip'}),stableURL}}
            await cache.delete(stableURL);
          }
        }catch(error){check();cache=null}
      }
      const chunks=new Array(config.parts.length);let next=0,received=0,verifiedParts=0,cachedBytes=0,cachedParts=0;
      const loadPart=async i=>{
        check();const part=config.parts[i],partURL=new URL('models-browser/'+part.file,base).href;
        let bytes=null,fromCache=false;
        if(cache){
          try{
            const cached=await cache.match(partURL);check();
            if(cached&&cached.headers.get('x-ducko-sha256')===part.sha256){
              const candidate=await cached.arrayBuffer();check();
              if(candidate.byteLength===part.bytes&&await digest(candidate)===part.sha256){bytes=candidate;fromCache=true}
              else await cache.delete(partURL);
            }
          }catch(error){check()}
        }
        check();
        if(!bytes){
          const chunkResponse=await fetch(partURL,{signal});
          if(!chunkResponse.ok)throw new Error(`模型分片 ${i+1}/${config.parts.length} 下载失败。请重试，已校验分片会保留。`);
          bytes=await chunkResponse.arrayBuffer();check();
          if(bytes.byteLength!==part.bytes||await digest(bytes)!==part.sha256)throw new Error(`模型分片 ${i+1} 校验失败，请重试。`);
          check();
          if(cache){try{await cache.put(partURL,new Response(bytes,{headers:{'content-type':'application/octet-stream','x-ducko-sha256':part.sha256}}))}catch(_){}}
        }
        check();chunks[i]=new Uint8Array(bytes);received+=bytes.byteLength;verifiedParts++;
        if(fromCache){cachedBytes+=bytes.byteLength;cachedParts++}
        const progress={phase:'downloading-model',language,received,total:config.bytes,verifiedParts,totalParts:config.parts.length,cachedBytes,cachedParts,message:language==='zh'?`正在准备中文模型 ${(received/1048576).toFixed(1)} / ${(config.bytes/1048576).toFixed(1)} MB（已校验 ${verifiedParts}/${config.parts.length} 片）`:`Preparing English model ${(received/1048576).toFixed(1)} / ${(config.bytes/1048576).toFixed(1)} MB (${verifiedParts}/${config.parts.length} parts verified)`};
        try{onProgress?.(progress)}catch(_){}
      };
      const worker=async()=>{
        try{while(next<config.parts.length){check();await loadPart(next++)}}
        catch(error){if(!signal.aborted)record.downloadController.abort(error);throw error}
      };
      // Abort sibling fetches on the first failure, then wait until all settle.
      // Each record owns its controller, so a failed load cannot stop a ready model.
      const results=await Promise.allSettled(Array.from({length:Math.min(3,config.parts.length)},worker));
      const failure=results.find(result=>result.status==='rejected');
      if(failure)throw signal.reason||failure.reason;
      check();
      report(onProgress,'verifying-model',language,language==='zh'?'正在校验完整模型…':'Verifying the complete model…');
      const combined=new Uint8Array(config.bytes);let offset=0;for(const chunk of chunks){combined.set(chunk,offset);offset+=chunk.length}
      if(await digest(combined)!==config.sha256)throw new Error('模型整体校验失败，请重新加载。');
      check();const blob=new Blob([combined],{type:'application/gzip'});
      if(cache){try{await cache.put(stableURL,new Response(blob,{headers:{'content-type':'application/gzip','x-ducko-sha256':config.sha256}}))}catch(_){}}
      check();return {blob,stableURL};
    }catch(error){if(!signal.aborted)record.downloadController.abort(error);throw error}
    finally{clearTimeout(timeout)}
  }
  function modelFromArchive(stableURL,blob,record){
    const archiveURL=embedded?null:URL.createObjectURL(blob);
    if(archiveURL)record.urls.push(archiveURL);
    const NativeWorker=window.Worker;
    const nativeObjectURL=URL.createObjectURL;
    // Vosk derives its persistent IDB path from modelUrl. Keep that URL stable,
    // and route only its model fetch to the verified in-memory archive.
    function ArchiveWorker(originalURL,options){
      if(options?.type==='module')throw new Error('该 Vosk 版本需要 classic Worker。');
      const original=String(originalURL);
      if(!original.startsWith('blob:'))throw new Error('识别 Worker 来源不符合已固定版本。');
      // A file: page and its worker have opaque origins. Pass the verified model
      // by structured clone and construct one self-contained classic worker.
      // Keep Vosk's source unchanged, with no secondary blob imports or fetches.
      if(embedded){
        if(!embeddedWorkerSource||embeddedWorkerSource.url!==original)throw new Error('本地语音识别线程初始化失败。');
        const setup=`
          // Vosk 0.0.8 passes a stripped blob:null URL as the second argument.
          // Here the model URL is already absolute and needs no base.
          const URL=class extends self.URL {
            constructor(input,base) {
              if(input===${JSON.stringify(stableURL)})super(input);
              else super(input,base);
            }
          };
          const __duckoArchive = new Promise(resolve=>{
            self.addEventListener('message',function archive(event){
              if(!(event.data?.duckoArchive instanceof Blob))return;
              event.stopImmediatePropagation();
              self.removeEventListener('message',archive);
              resolve(event.data.duckoArchive);
            });
          });
          const __duckoFetch=self.fetch.bind(self);
          self.fetch=(input,init)=>{
            const raw=typeof input==='string'?input:(input&&input.url)||String(input);
            if(raw===${JSON.stringify(stableURL)})return __duckoArchive.then(data=>new Response(data));
            return __duckoFetch(input,init);
          };
        `;
        const workerURL=nativeObjectURL.call(URL,new Blob([setup,embeddedWorkerSource.blob],{type:'application/javascript'}));
        record.urls.push(workerURL);
        const worker=new NativeWorker(workerURL,options);
        worker.postMessage({duckoArchive:blob});
        return worker;
      }
      const code=`const __duckoFetch=self.fetch.bind(self);self.fetch=function(input,init){const raw=typeof input==='string'?input:(input&&input.url)||String(input);let requested=raw;try{requested=new URL(raw,self.location.href).href}catch(_){}return __duckoFetch(requested===${JSON.stringify(stableURL)}?${JSON.stringify(archiveURL)}:input,init)};importScripts(${JSON.stringify(original)});`;
      const workerURL=URL.createObjectURL(new Blob([code],{type:'application/javascript'}));record.urls.push(workerURL);
      return new NativeWorker(workerURL,options);
    }
    ArchiveWorker.prototype=NativeWorker.prototype;
    Object.setPrototypeOf(ArchiveWorker,NativeWorker);
    // The pinned Vosk constructor synchronously creates exactly one Worker.
    // Restore the global immediately; no unrelated later Workers are routed.
    window.Worker=ArchiveWorker;
    try{
      // 0.0.8 creates its inline worker Blob once and reuses its URL.
      if(embedded&&!embeddedWorkerSource)URL.createObjectURL=function(source){
        const url=nativeObjectURL.call(URL,source);
        if(source instanceof Blob&&source.type==='application/javascript')embeddedWorkerSource={url,blob:source};
        return url;
      };
      return new window.Vosk.Model(stableURL,-1);
    }finally{
      window.Worker=NativeWorker;
      if(embedded)URL.createObjectURL=nativeObjectURL;
    }
  }
  function loadLibrary(){
    if(window.Vosk?.Model)return Promise.resolve();
    if(libraryPromise)return libraryPromise;
    libraryPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const inline=embedded?URL.createObjectURL(new Blob([localResource('library').textContent],{type:'application/javascript'})):null;
      script.src=inline||new URL('vendor/vosk-browser/dist/vosk.js',base).href;
      script.async=true;
      const finish=error=>{clearTimeout(timer);if(inline)URL.revokeObjectURL(inline);script.onload=script.onerror=null;if(error){script.remove();reject(error)}else resolve()};
      const timer=setTimeout(()=>finish(new Error('浏览器识别库加载超时，请检查网站文件是否完整。')),45000);
      script.onload=()=>finish(window.Vosk?.Model?null:new Error('浏览器识别库没有正确初始化。'));
      script.onerror=()=>finish(new Error('无法加载浏览器识别库，请确认 vendor/vosk-browser 已部署。'));
      document.head.append(script);
    }).catch(error=>{libraryPromise=null;throw error});
    return libraryPromise;
  }
  function cancel(){
    epoch++;
    if(active){active.abort();return}
    if(current&&!current.ready)current.abort();
  }
  function dispose(){cancel();forceFree(current)}
  async function prepare(language='zh',onProgress,signal){
    if(signal?.aborted)throw aborted();
    if(!Object.hasOwn(models,language))throw new Error('不支持该识别语言。');
    if(!supported())throw new Error('当前环境不支持设备语音，请使用支持麦克风的 Chrome 或 Edge 打开完整版，或在本机预览。');
    if(current?.ready&&current.language===language){report(onProgress,'ready',language,language==='zh'?'中文离线识别已就绪。':'Offline English recognition is ready.');return info(language)}
    if(current?.language===language&&current.promise){
      const owner=current;
      const onAbort=()=>owner.abort();signal?.addEventListener('abort',onAbort,{once:true});
      try{const result=await owner.promise;if(signal?.aborted)throw aborted();return result}
      finally{signal?.removeEventListener('abort',onAbort)}
    }
    dispose();
    const token=epoch,record={language,ready:false,model:null,promise:null,cancelled:false,abort:null,urls:[],downloadController:new AbortController()};
    current=record;
    let cancelReject;
    const cancelled=new Promise((_,reject)=>cancelReject=reject);
    record.abort=()=>{if(record.cancelled)return;record.cancelled=true;record.downloadController.abort();cancelReject(aborted());record.rejectLoad?.(aborted());forceFree(record)};
    const onAbort=()=>record.abort();
    signal?.addEventListener('abort',onAbort,{once:true});
    const work=(async()=>{
      report(onProgress,'loading-library',language,language==='zh'?'正在加载本地语音识别程序…':'Loading the local speech engine…');
      await loadLibrary();
      if(record.cancelled||token!==epoch||signal?.aborted)throw aborted();
      const archive=await loadArchive(language,record,onProgress);
      if(record.cancelled||token!==epoch||signal?.aborted)throw aborted();
      report(onProgress,'loading-model',language,language==='zh'?'模型校验完成，正在初始化中文识别…':'Model verified. Initializing English recognition…');
      const model=record.model=modelFromArchive(archive.stableURL,archive.blob,record);
      await new Promise((resolve,reject)=>{
        let finished=false;
        const complete=error=>{if(finished)return;finished=true;clearTimeout(timer);model.removeEventListener('load',onLoad);model.removeEventListener('error',onError);model.worker?.removeEventListener('error',onWorkerError);record.rejectLoad=null;error?reject(error):resolve()};
        const onLoad=e=>complete(e.detail?.result?null:new Error('识别模型加载失败。'));
        const onError=e=>complete(new Error('识别模型加载失败：'+(e.detail?.error||'请刷新页面后重试。')));
        const onWorkerError=()=>complete(new Error('语音识别线程启动失败，请检查浏览器内存和网站资源。'));
        const timer=setTimeout(()=>complete(new Error('模型加载超过三分钟，请检查网络、模型文件或设备内存。')),180000);
        record.rejectLoad=complete;
        model.addEventListener('load',onLoad);model.addEventListener('error',onError);model.worker?.addEventListener('error',onWorkerError);
      });
      if(record.cancelled||token!==epoch||signal?.aborted){forceFree(record);throw aborted()}
      for(const url of record.urls)URL.revokeObjectURL(url);record.urls=[];
      record.ready=true;
      report(onProgress,'ready',language,language==='zh'?'中文离线识别已就绪，录音不会上传。':'Offline English recognition is ready. Audio will not be uploaded.');
      return info(language);
    })();
    record.promise=Promise.race([work,cancelled]).catch(error=>{forceFree(record);throw error}).finally(()=>signal?.removeEventListener('abort',onAbort));
    return record.promise;
  }
  async function transcribe(samples,language='zh',signal){
    if(signal?.aborted)throw aborted();
    if(!(samples instanceof Float32Array)||samples.length<4000||samples.length>320000)throw new Error('识别输入须为 16 kHz 单声道 Float32Array，时长 0.25–20 秒。');
    if(active)throw new Error('已有语音正在识别，请先停止。');
    await prepare(language,undefined,signal);
    if(signal?.aborted)throw aborted();
    if(active)throw new Error('已有语音正在识别，请先停止。');
    const owner=current,started=performance.now();
    const grammar=getGrammar(language);
    // Preserve the caller's buffer; the vendor maps values and transfers its copy.
    const data=Float32Array.from(samples,value=>Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0);
    return new Promise((resolve,reject)=>{
      let recognizer,phase='audio',finished=false,timer;
      const parts=[];
      const task={abort:()=>finish(aborted(),true)};
      const finish=(error,terminate=false)=>{
        if(finished)return;finished=true;clearTimeout(timer);
        signal?.removeEventListener('abort',onAbort);
        if(recognizer){recognizer.removeEventListener('result',onResult);recognizer.removeEventListener('partialresult',onPartial);recognizer.removeEventListener('error',onError);try{recognizer.remove()}catch(_){}}
        owner.model?.removeEventListener('error',onModelError);
        owner.model?.worker?.removeEventListener('error',onWorkerError);
        if(active===task)active=null;
        if(terminate)forceFree(owner);
        if(error){reject(error);return}
        const text=parts.join(' ').replace(/\s+/g,' ').trim();
        resolve({...info(language),text:language==='zh'?text.replace(/\s+/g,'').replace(/宁波诺丁汉郡大学/g,'宁波诺丁汉大学'):text,duration_ms:Math.round(performance.now()-started)});
      };
      const onAbort=()=>finish(aborted(),true);
      const onError=e=>finish(new Error('语音识别失败：'+(e.detail?.error||'未知错误')),true);
      const onModelError=e=>onError(e);
      const onWorkerError=()=>finish(new Error('语音识别线程已中止，请重试或输入文字。'),true);
      const requestFinal=()=>{if(phase!=='audio')return;phase='final';try{recognizer.retrieveFinalResult()}catch(e){finish(e,true)}};
      const onResult=e=>{const text=e.detail?.result?.text;if(text)parts.push(String(text).trim());if(phase==='final')finish();else requestFinal()};
      const onPartial=()=>requestFinal();
      try{
        if(!owner?.ready)throw new Error('识别模型已关闭，请重试。');
        try{recognizer=new owner.model.KaldiRecognizer(16000,grammar)}
        catch(e){
          if(grammar)recognizer=new owner.model.KaldiRecognizer(16000);
          else throw e;
        }
        active=task;
        recognizer.addEventListener('result',onResult);recognizer.addEventListener('partialresult',onPartial);recognizer.addEventListener('error',onError);
        owner.model.addEventListener('error',onModelError);owner.model.worker?.addEventListener('error',onWorkerError);
        signal?.addEventListener('abort',onAbort,{once:true});
        timer=setTimeout(()=>finish(new Error('本机识别超时，请缩短提问或使用文字输入。'),true),45000);
        if(signal?.aborted){onAbort();return}
        recognizer.acceptWaveformFloat(data,16000);
      }catch(error){finish(error,true)}
    });
  }
  window.DuckoBrowserASR=Object.freeze({supported,prepare,transcribe,cancel,dispose,languages:Object.freeze(Object.keys(models)),getStatus:()=>({supported:supported(),ready:!!current?.ready,language:current?.language||null,preparing:!!current&&!current.ready,busy:!!active,engine:'vosk-browser'})});
  window.addEventListener('pagehide',dispose);
})();
