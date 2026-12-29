/* The static site has no paid endpoint by default. Never accept an API URL from the query string. */
(() => {
  'use strict';
  const endpoint=''; // optional, reviewed HTTPS origin only; no path or trailing slash
  let secret='';
  function config(){return window.DUCKO_DIALOGUE.live}
  function request(route,data,signal){
    const remote=!!secret;
    if(!remote&&(location.protocol!=='http:'||location.hostname!=='127.0.0.1'||!config()))
      throw new Error('No private guide service');
    const headers={'Content-Type':'application/json'};
    if(remote)headers.Authorization='Bearer '+secret;
    return fetch((remote?endpoint:'')+'/api/'+route,{method:'POST',credentials:'omit',
      referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',headers,body:JSON.stringify(data),signal});
  }
  async function connect(){
    if(!endpoint||new URLSearchParams(location.search).get('live')!=='1'||location.protocol!=='https:')return;
    const en=new URLSearchParams(location.search).get('lang')==='en';
    const dialog=document.getElementById('modal'),panel=document.getElementById('sheet');
    const controller=new AbortController();
    try{
      if(new URL(endpoint).origin!==endpoint||!endpoint.startsWith('https://'))throw new Error();
      document.getElementById('modalTitle').textContent=en?'Staff access':'实时语音 · 设备授权';
      panel.innerHTML='<form><input type="password" required maxlength="256" autocomplete="off"><button class="blue"></button></form>';
      const input=panel.querySelector('input'),form=panel.querySelector('form');
      input.placeholder=en?'Device passphrase, not an API key':'输入设备口令，切勿输入百炼密钥';
      form.querySelector('button').textContent=en?'Connect':'连接';
      const close=document.getElementById('close');close.textContent='×';close.onclick=()=>dialog.close();
      dialog.showModal();input.focus();
      const value=await new Promise(resolve=>{
        form.onsubmit=e=>{e.preventDefault();resolve(input.value.trim());dialog.close()};
        dialog.addEventListener('close',()=>resolve(''),{once:true});
      });
      input.value='';
      if(!value||value.startsWith('sk-'))return;
      secret=value;
      const deadline=setTimeout(()=>controller.abort(),14000);
      try{
        const result=await request('catalog',{},controller.signal);
        if(!result.ok)throw new Error();
        const data=await result.json();
        if(!data.live?.voice||!data.entries?.length)throw new Error();
        const current=new Map(window.DUCKO_DIALOGUE.entries.map(row=>[row.id,row]));
        const incoming=new Set(data.entries.map(row=>row.id));
        if(incoming.size!==data.entries.length||[...current.keys()].some(id=>!incoming.has(id)))throw new Error();
        for(const row of data.entries){
          for(const lang of ['zh','en']){
            const before=current.get(row.id);
            if(!row.audio[lang].live&&(!before||before.answer[lang]!==row.answer[lang]||
                before.audio[lang].guide!==row.audio[lang].guide))throw new Error();
          }
        }
        window.DUCKO_DIALOGUE=data;
      }finally{clearTimeout(deadline)}
    }catch{
      secret='';
      window.alert(en?'Could not connect. Using the static guide.':'实时服务未连接，继续使用静态导览。');
    }finally{
      panel.replaceChildren();
    }
  }
  function track(params){
    const a=new window.DuckoLiveAudio();
    const controller=new AbortController();
    let started=false,timer;
    a.live=true;
    a.loadLive=async()=>{
      if(started)return;
      started=true;
      timer=setTimeout(()=>controller.abort(),100000);
      try{
        const response=await request('voice',params,controller.signal);
        if(!response.ok){a.httpStatus=response.status;throw new Error('Voice unavailable')}
        a.mode=response.headers.get('X-Ducko-Audio');
        await a.open(response);
      }catch{
        if(!a.closed&&!a.error){
          a.error=new Error('Voice unavailable');
          a.dispatchEvent(new Event('error'));
        }
      }finally{clearTimeout(timer)}
    };
    a.destroy=()=>{a.closed=true;clearTimeout(timer);controller.abort();a.dispose()};
    return a;
  }
  window.DuckoVoice={config,request,connect,track};
})();
