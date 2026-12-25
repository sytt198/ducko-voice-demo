// Small shell around DUCKO's unmodified public scripts. Never forward secrets or remote destinations.
(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const params = new URLSearchParams(location.search);
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const remote = 'https://sytt198.github.io/ducko-voice-demo/';
  const menu = document.createElement('details');
  menu.className = 'launchers';
  id('settingsDialog').append(menu);
  function labels() {
    const en = document.documentElement.lang === 'en';
    const L = (zh, eng) => en ? eng : zh;
    id('returnText').textContent = L('返回胸屏','Home');
    id('kioskReturn').href = (location.protocol==='file:'&&params.get('single')==='1'?'../../DUCKO-横屏体验.html':'../index.html')+'?lang='+(en?'en':'zh');
    const summary = document.createElement('summary');
    summary.textContent = L('原站与已配置的服务','Original site and configured services');
    const note = document.createElement('p');
    note.textContent = L('仅在原站输入邀请口令。复刻与实时问答需要已启用的服务，可能产生费用。','Use an invitation code only on the original site. Cloning and live Q&A require a configured service and may incur charges.');
    menu.replaceChildren(summary,note);
    function link(url,label) {
      const anchor = document.createElement('a');
      anchor.rel='noopener noreferrer';
      anchor.href=url;
      anchor.textContent=label;
      anchor.target='_blank';
      menu.append(anchor);
    }
    link(remote,L('原版演示站','Original demo'));
    link(remote+'?invite=1',L('受邀问答','Guest Q&A'));
    link(remote+'?pilot=1',L('限时私测','Private test'));
    if (local) {
      const note = document.createElement('p');
      note.textContent = L('以下入口需先在本机启动相应服务。','Start the corresponding service on this computer first.');
      menu.append(note);
      link('http://127.0.0.1:8765/',L('本机语音服务','Local voice service'));
      link('http://127.0.0.1:8786/',L('本机知识问答','Local knowledge service'));
    }
  }
  if(params.get('lang')==='en')document.querySelector('[data-lang=en]').click();
  labels();
  document.querySelectorAll('[data-lang]').forEach(el=>el.addEventListener('click',labels));
  const start = new Map([['tour','navTour'],['studio','navStudio'],['settings','settingsBtn']]).get(params.get('view'));
  if(start)id(start).click();
  // Do not restore the last visitor's audio buffers from the back/forward cache.
  window.addEventListener('pageshow', e => {if(e.persisted)location.reload()});
})();
