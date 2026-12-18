// Exercise the actual Pages entry point without a network, microphone or credentials.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {webcrypto,createHash}=require('node:crypto');
const {route}=require('./dialogue-engine.js');
const pages='https://sytt198.github.io/ducko-voice-demo/';
const endpoint='https://ducko-fablab-pilot-demo.cn-beijing.fcapp.run/api/ask';
const pass='a'.repeat(43);
const wav=Buffer.concat([Buffer.from('RIFF0000WAVE'),Buffer.alloc(48)]).toString('base64');
const question='我想 3D 打印一个能弯折回弹的保护套，选哪种材料？';
function create(url,{frame=false,service=null}={}){
  const ids={},calls=[],listeners={},played=[],timers=new Map();
  function node(){
    const handlers={};
    return {value:'',textContent:'',dataset:{},children:[],options:[{},{},{}],
      classList:{toggle(){}},setAttribute(){},focus(){},before(el){ids[el.id]=el},
      remove(){this.removed=true},click(){if(!this.disabled)return this.onclick?.()},
      addEventListener(name,fn){handlers[name]=fn},showModal(){this.open=true},
      close(){this.open=false;handlers.close?.()},append(...children){this.children.push(...children)},
      replaceChildren(...children){this.children=children}};
  }
  const $=id=>ids[id]??=node();
  $('pilotTemplate').content={cloneNode:node};
  $('chatState').parentElement={style:{}};
  $('rate').value=$('volume').value='1';
  const window={crypto:webcrypto,addEventListener(name,fn){(listeners[name]??=[]).push(fn)}};
  window.top=frame?{}:window;
  const languages=['zh','en'].map(lang=>({...node(),dataset:{lang},onclick:()=>{ctx.lang=lang}}));
  const ctx={window,document:{createElement:node,addEventListener(){},body:node()},location:new URL(url),
    $, $$:s=>s==='[data-lang]'?languages:[],service,lang:'zh',DuckoDialogueEngine:{route},stop(){},say(){},setupAudio(){},renderService(){},
    player:{...node(),async play(){played.push(this.src)}},activeClip:'',performance,AbortController,atob,
    URLSearchParams,TextEncoder,crypto:webcrypto,DOMException,clearInterval,
    setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout(fn){timers.delete(fn)},
    async fetch(url,options){calls.push({url,options});return ctx.reply}};
  ctx.reply={ok:true,async json(){return {answer:'云端回答',answer_id:'a'.repeat(32),
    sources:[{title:'Fab Lab'}],audio_base64:wav,audio_url:'/api/audio/demo.wav'}}};
  vm.createContext(ctx);
  for(const name of ['dialogue-data.js','interaction.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),ctx);
  }
  return {ctx,$,calls,played,active:window.DuckoChat.pilotActive,
    elapseHour(){for(const [fn,ms] of timers)if(ms<=3600000){timers.delete(fn);fn()}},
    invite(code,enter=false){
      $('pilotToken').value=code;
      if(enter)return $('pilotToken').onkeydown({key:'Enter',preventDefault(){}});
      return $('pilotEnable').click();
    },
    hide:()=>listeners.pagehide.forEach(fn=>fn()),
    enable(address=endpoint,token=pass){
      $('pilotAddress').value=address;$('pilotToken').value=token;$('pilotEnable').onclick();
      assert.equal($('pilotToken').value,'');
    },
    async ask(text=question){
      $('questionInput').value=text;$('questionForm').onsubmit({preventDefault(){}});
      await new Promise(resolve=>setImmediate(resolve));
    }};
}
(async()=>{
  const url=pages+'?pilot=1';
  for(const [where,frame] of [[pages],[url,true],['https://sytt198.github.io/other/?pilot=1'],['file:///index.html?pilot=1'],['https://other.github.io/ducko-voice-demo/?pilot=1']]){
    const app=create(where,{frame});
    assert(!app.$('pilotDialog').open);await app.ask();assert.equal(app.calls.length,0);
  }
  const local=create('http://127.0.0.1:8786/?pilot=1',{service:{rag_available:true}});
  await local.ask();assert.equal(local.calls[0].url,'/api/ask');
  assert.equal(local.calls[0].options.headers.Authorization,undefined);
  assert.equal(local.calls[0].options.headers['X-Ducko-Access'],undefined);
  assert.equal(local.played[0],'/api/audio/demo.wav');
  const app=create(url+'&token='+pass);
  assert(app.$('pilotDialog').open);assert(!app.active());assert.equal(app.$('pilotToken').value,'');
  for(const bad of [endpoint+'?x',endpoint+'#x',endpoint+'/',endpoint.replace('https','http'),
    endpoint.replace('https://','https://user@'),endpoint.replace('cn-beijing','cn-shanghai'),
    endpoint.replace('.run/','.run.evil.example/'),endpoint.replace('.run/','.run:443/')]){
    app.enable(bad);assert(!app.active());
  }
  for(const bad of ['sk-'+'a'.repeat(40),'st-'+'a'.repeat(40),pass+'b',pass.slice(1)]){
    app.enable(endpoint,bad);assert(!app.active());
  }
  app.enable();assert(app.active());assert.equal(app.calls.length,0);
  await app.ask();const {url:target,options:o}=app.calls[0];
  assert.equal(target,endpoint);assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');
  assert.equal(o.referrerPolicy,'no-referrer');assert.equal(o.headers['X-Ducko-Access'],pass);
  assert.equal(o.headers.Authorization,'Bearer '+pass);
  assert.deepEqual(JSON.parse(o.body),{language:'zh',question});
  assert.equal(app.played[0],'data:audio/wav;base64,'+wav);
  assert.match(app.$('transcript').children.at(-1).children[0].textContent,/云端/);
  await app.ask('再说一遍');assert.equal(app.calls.length,1);assert.equal(app.played[1],app.played[0]);
  app.ctx.reply={ok:false,status:403};await app.ask();assert(!app.active());
  assert.match(app.played.at(-1),/\.mp3$/);await app.ask();assert.equal(app.calls.length,2);
  const english=create(url);english.ctx.lang='en';english.enable();
  english.ctx.reply={ok:true,async json(){return {answer:'TPU',sources:[{title:'Guide'}],
    audio_base64:'not audio',audio_url:'https://example.org/audio.wav'}}};
  await english.ask('Which material is best for a cover that bends?');
  assert.equal(JSON.parse(english.calls[0].options.body).language,'en');assert.equal(english.played.length,0);
  english.hide();assert(!english.active());
  const wrapper=(statusCode,body)=>({statusCode,body,isBase64Encoded:false});
  const fc=create(url);fc.enable();
  const valid=JSON.stringify(await fc.ctx.reply.json());
  fc.ctx.reply={ok:true,json:async()=>wrapper(200,valid)};
  await fc.ask();assert.equal(fc.played[0],'data:audio/wav;base64,'+wav);
  for(const [reply,pattern,active=true] of [
    [{ok:false,status:502},/HTTP 502/],
    [{ok:false,status:429},/HTTP 429/],
    [{ok:true,json:()=>wrapper(403,pass)},/HTTP 403/,false],
    [{ok:true,json:()=>wrapper(200,pass)},/JSON/],
    [{ok:true,json:()=>({...wrapper(200,valid),isBase64Encoded:true})},/JSON/],
    [{ok:true,json:()=>wrapper(pass,valid)},/JSON/],
    [{ok:true,json:()=>wrapper(200,JSON.stringify({answer:pass,sources:[]}))},/来源/],
    [{ok:true,json:()=>({fallback:true})},/来源/],
    [{ok:true,json(){throw new SyntaxError(pass)}},/JSON/],
    [new TypeError(pass),/网络/],
    [Object.assign(new Error(pass),{name:'AbortError'}),/请求超时/]
  ]){
    const trial=create(url);trial.enable();
    if(reply instanceof Error)trial.ctx.fetch=async()=>{throw reply};
    else trial.ctx.reply=reply;
    await trial.ask();
    const note=trial.$('transcript').children.at(-2).children[1].textContent;
    assert.match(note,pattern);assert(!note.includes(pass));
    assert.equal(trial.active(),active);assert.match(trial.played[0],/\.mp3$/);
  }
  console.log('Private pilot gating, local fallback, request isolation, playback and expiry passed');
  const invitation=pages+'?invite=1';
  const inviteUrl='https://ducko-fab-pilot-gkolhcpfgr.cn-beijing.fcapp.run/api/ask';
  const code='ABCD-EFGH-JKLM-NPQR-2345';
  const derived=createHash('sha256').update('DUCKO-invite-v1:ABCDEFGHJKLMNPQR2345').digest('hex').slice(0,43);
  const ok={ok:true,mode:'invite',ready:true};
  const ready={ok:true,status:200,json:async()=>ok};
  for(const [where,frame] of [[invitation,true],[pages+'other/?invite=1'],[invitation.replace('https','http')],['https://other.github.io/ducko-voice-demo/?invite=1']]){
    const app=create(where,{frame});
    assert(!app.$('pilotDialog').open);await app.ask();assert.equal(app.calls.length,0);
  }
  const guest=create(invitation+'&pilot=1&token='+code+'&address='+endpoint);
  assert(guest.$('pilotDialog').open&&guest.$('pilotAddressField').removed);
  assert(!guest.active());assert.equal(guest.calls.length,0);
  assert.equal(guest.$('pilotToken').value,'');
  guest.$('pilotAddress').value=endpoint;
  guest.$('inviteLanguage').click();
  assert.equal(guest.ctx.lang,'en');
  assert.match(guest.$('pilotTitle').textContent,/Guest/);
  for(const bad of ['','sk-'+code,'sk-'+code.replaceAll('-','').slice(2),pass,code.replace('A','0'),code.replace('B','I'),code.slice(1)]){
    await guest.invite(bad);assert.equal(guest.calls.length,0);assert(!guest.active());
    assert.equal(guest.$('pilotToken').value,'');
  }
  const answerReply=guest.ctx.reply;
  guest.ctx.reply=ready;
  await guest.invite(' abcd efgh-jklm\nNPQR 2345 ',true);
  assert(guest.active());assert(!guest.$('pilotDialog').open);
  assert.equal(guest.calls.length,1);
  assert.deepEqual(JSON.parse(guest.calls[0].options.body),{action:'check_invite'});
  assert.equal(guest.$('pilotToken').value,'');
  guest.elapseHour();assert(guest.active());
  guest.ctx.reply=answerReply;
  await guest.ask('Which material is best for a cover that bends?');
  assert.equal(guest.calls.length,2);
  assert.equal(JSON.parse(guest.calls[1].options.body).language,'en');
  assert.equal(guest.played[0],'data:audio/wav;base64,'+wav);
  for(const {url,options} of guest.calls){
    assert.equal(url,inviteUrl);assert.equal(options.method,'POST');
    assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.headers.Authorization,'Bearer '+derived);
    assert.equal(options.headers['X-Ducko-Access'],derived);
    assert(!JSON.stringify(options).includes(code.replaceAll('-','')));
    assert(!options.body.includes(derived));
  }
  guest.$('pilotButton').click();assert(!guest.active());
  await guest.ask();assert.equal(guest.calls.length,2);
  const short=create(url);short.enable();short.elapseHour();assert(!short.active());
  for(const [reply,pattern] of [
    [{ok:false,status:403,json:async()=>({message:code})},/403/],
    [{ok:false,status:429},/429/],
    [{ok:false,status:502,json:async()=>({code:'qa_auth',details:derived})},/502/],
    [{ok:true,json:async()=>({...ok,ready:false})},/未就绪/],
    [{ok:true,json:async()=>({...ok,ready:'false'})},/JSON/],
    [{ok:true,json:async()=>({...ok,mode:'pilot'})},/JSON/],
    [{ok:true,json:async()=>wrapper(403,code)},/403/],
    [new TypeError(derived),/网络/],
  ]){
    const app=create(invitation);
    if(reply instanceof Error)app.ctx.fetch=async()=>{throw reply};
    else app.ctx.reply=reply;
    await app.invite(code);
    assert(!app.active());assert(app.$('pilotDialog').open);
    const message=app.$('pilotMessage').textContent;
    assert.match(message,pattern);assert(!message.includes(code));assert(!message.includes(derived));
    assert(!app.$('pilotEnable').disabled);assert.equal(app.$('pilotToken').value,'');
  }
  for(const close of [a=>a.$('pilotSkip').click(),a=>a.hide()]){
    const app=create(invitation);
    let release,started;
    const start=new Promise(resolve=>started=resolve);
    app.ctx.fetch=async(url,options)=>{started(options.signal);return new Promise(resolve=>release=resolve)};
    const pending=app.invite(code);const signal=await start;
    close(app);assert(signal.aborted);release(ready);await pending;
    assert(!app.active());
  }
  const wrapperGuest=create(pages+'index.html?invite=1');
  wrapperGuest.ctx.reply={ok:true,json:async()=>wrapper(200,JSON.stringify(ok))};
  await wrapperGuest.invite(code.replaceAll('-',''));assert(wrapperGuest.active());
  wrapperGuest.ctx.reply={ok:false,status:403};await wrapperGuest.ask();
  assert(!wrapperGuest.active());
  console.log('Guest access, token derivation, authentication, cancellation, session lifetime and sign-out passed');
})().catch(error=>{console.error(error);process.exitCode=1});
