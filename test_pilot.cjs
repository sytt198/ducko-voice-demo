// Exercise the actual Pages entry point without a network, microphone or credentials.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {route}=require('./dialogue-engine.js');
const pages='https://sytt198.github.io/ducko-voice-demo/';
const endpoint='https://ducko-fablab-pilot-demo.cn-beijing.fcapp.run/api/ask';
const pass='a'.repeat(43);
const wav=Buffer.concat([Buffer.from('RIFF0000WAVE'),Buffer.alloc(48)]).toString('base64');
const question='我想 3D 打印一个能弯折回弹的保护套，选哪种材料？';
function create(url,{frame=false,service=null}={}){
  const ids={},calls=[],listeners={},played=[];
  function node(){
    const handlers={};
    return {value:'',textContent:'',dataset:{},children:[],options:[{},{},{}],
      classList:{toggle(){}},setAttribute(){},focus(){},before(el){ids[el.id]=el},
      addEventListener(name,fn){handlers[name]=fn},showModal(){this.open=true},
      close(){this.open=false;handlers.close?.()},append(...children){this.children.push(...children)},
      replaceChildren(...children){this.children=children}};
  }
  const $=id=>ids[id]??=node();
  $('pilotTemplate').content={cloneNode:node};
  $('chatState').parentElement={style:{}};
  $('rate').value=$('volume').value='1';
  const window={addEventListener(name,fn){(listeners[name]??=[]).push(fn)}};
  window.top=frame?{}:window;
  const ctx={window,document:{createElement:node,addEventListener(){},body:node()},location:new URL(url),
    $, $$:()=>[],service,lang:'zh',DuckoDialogueEngine:{route},stop(){},say(){},setupAudio(){},renderService(){},
    player:{...node(),async play(){played.push(this.src)}},activeClip:'',performance,AbortController,atob,
    URLSearchParams,clearTimeout,clearInterval,setTimeout:()=>0,
    async fetch(url,options){calls.push({url,options});return ctx.reply}};
  ctx.reply={ok:true,async json(){return {answer:'云端回答',answer_id:'a'.repeat(32),
    sources:[{title:'Fab Lab'}],audio_base64:wav,audio_url:'/api/audio/demo.wav'}}};
  vm.createContext(ctx);
  for(const name of ['dialogue-data.js','interaction.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),ctx);
  }
  return {ctx,$,calls,played,active:window.DuckoChat.pilotActive,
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
})().catch(error=>{console.error(error);process.exitCode=1});
