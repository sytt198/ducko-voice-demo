/* Public lookups require a fresh tap. Never send the conversation, audio or internal notes. */
(() => {
  'use strict';
  const log=window.DuckoGapLog;
  function add(parent,tag,text,cls=''){
    const el=document.createElement(tag);
    el.className=cls;el.textContent=text;parent.append(el);return el;
  }
  function link(parent,title,url){
    const a=add(parent,'a',title+' ↗');a.href=url;a.target='_blank';a.rel='noreferrer noopener';
  }
  const options={cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'};
  async function gateway(){
    if(location.hostname!=='127.0.0.1'||location.protocol!=='http:'||location.pathname!=='/')return false;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1800);
    try{
      const response=await fetch('/api/search-status',{...options,signal:controller.signal});
      if(!response.ok)return false;
      const info=await response.json();
      return info.enabled===true?info:false;
    }catch{return false}finally{clearTimeout(timer)}
  }
  function terms(text,zh){
    const q=text.trim().replace(/[?？。!！]+$/,'').trim();
    return (zh?q.replace(/^(请问|请介绍一下|介绍一下|请解释一下|请介绍|请解释|你知道|我想了解|告诉我|你好[，,]?)\s*/,'')
      .replace(/^(什么是|什么叫做?|介绍下|请问)\s*/,'').replace(/(是什么东西|是什么|是什么意思|的定义|的意思|的原理是什么|是啥|有哪些|吗|呢)$/,''):
      q.replace(/^(?:(?:can|could) you |please )?(?:what is|what are|what's|who is|who was|tell me about|explain|define|describe)\s+(?:(?:an?|the)\s+)?/i,'')).trim()||q;
  }
  const school=/宁波诺丁汉|宁诺|诺丁鸭|unnc|nottingham|fablab|fab lab|本校|这所学校|咱们|实验室|这里|学校|校园|招生|奖学金|预约|学费|收费|开放时间|campus|tuition|admission|scholarship|opening hours|this lab/i;
  const timely=/今天|明天|本周|今年|天气|气温|即时|实时|当前|最新|票价|几点|多少钱|today|tomorrow|weather|currently|latest|right now|this year/i;
  async function encyclopedia(text,language,signal){
    const zh=language==='zh',query=terms(text,zh);
    const host='https://'+language+'.wikipedia.org';
    const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:query,gsrlimit:3,
      prop:'extracts|pageprops',ppprop:'disambiguation',exintro:1,explaintext:1,exchars:460,exlimit:3,
      redirects:1,format:'json',formatversion:2,origin:'*'});
    if(zh)params.set('variant','zh-cn');
    const res=await fetch(host+'/w/api.php?'+params,{...options,signal});
    if(!res.ok)throw new Error('network');
    const json=await res.json();
    if(json.error)throw new Error('upstream');
    // Encyclopedia abstracts cannot establish time-sensitive arrangements or local policy.
    if(school.test(text)||timely.test(text))return null;
    const pages=(json.query?.pages||[]).filter(p=>p.extract&&p.title&&p.pageid>0&&!('disambiguation' in (p.pageprops||{})));
    const simple=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\-，,.?？。]/g,'');
    const key=simple(query);
    for(const p of pages.sort((a,b)=>a.index-b.index)){
      const title=simple(p.title),extract=p.extract.replace(/\s+/g,' ').trim();
      const match=title===key||(key.length>=2&&title.startsWith(key))||
        (zh&&p.index===1&&simple(extract).includes(key)&&key.length>=2);
      if(!match||extract.length<14)continue;
      const sentences=extract.match(zh?/[^。！？]+[。！？]/g:/[^.!?]+[.!?](?=\s|$)/g);
      const answer=(sentences?.[0]||extract).trim();
      return {answer,sources:[{title:p.title,url:host+'/?curid='+Number(p.pageid)}]};
    }
    return null;
  }
  async function general(question,language,signal){
    const r=DuckoVoice.config()?await DuckoVoice.request('web-search',{question,language},signal):
      await fetch('/api/web-search',{...options,method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({question,language}),signal});
    if(!r.ok)throw new Error('network');
    const data=await r.json();
    if(data.status==='no_result')return null;
    if(data.status!=='web'||typeof data.answer!=='string'||!data.answer.trim()||!data.sources?.length)throw new Error('upstream');
    const sources=data.sources.slice(0,5).map(s=>{
      const u=new URL(s.url);
      if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^\d+\./.test(u.hostname))throw new Error('bad source');
      return {url:u.href,title:String(s.title||u.hostname).slice(0,180)};
    });
    return {answer:data.answer.slice(0,2600),sources,ticket:data.ticket};
  }

  function start({view,text,language,input,topic,L,button,goBack,resetIdle,pauseActivity,playWeb}){
    const id=log.newId(),at=new Date().toISOString();
    const live=DuckoVoice.config();
    const sensitive=log.sensitive(text),restricted=DuckoDialogueEngine.isRestricted(text);
    const base={id,at,question:text,language,input,topic};
    let active=true,status='',request=null,server=false,version=0;
    const head=add(view,'div','','gap-head');
    const heading=add(head,'h1','');
    const note=add(head,'span',L('正在保存…','Saving…'));
    const card=add(view,'section','','gap-body');
    card.setAttribute('aria-live','polite');
    const row=add(view,'div','','toolbar gap-controls');
    const copy={
      local_miss:L('本地知识库还没有这个问题的可靠答案。','Our local guide doesn’t have a verified answer to this question.'),
      restricted:L('本地没有可公开的答案。涉及设备操作、安全或内部资料，请直接咨询现场工作人员。','No public answer is available. Ask a member of staff about equipment, safety or internal information.'),
      sensitive:L('问题可能含有个人信息，已隐藏问题并停用联网。请删去敏感信息后重新提问。','This may contain personal details. The question is hidden and search is disabled. Please rephrase it.'),
      searching:L('正在搜索公开资料…','Searching public sources…'),
      declined:L('已选择不联网。请向现场工作人员核实。','No search requested. Please check with staff.'),
      offline:L('当前设备没有联网。你可以继续使用本地导览，恢复网络后再试。','You’re offline. You can still use the local guide. Reconnect to try again.'),
      error:L('未能完成互联网搜索。请检查网络或稍后重试。','The internet search could not be completed. Check the connection or try later.'),
      cancelled:L('已停止搜索，未提供联网答案。','Search stopped. No web answer was provided.'),
      no_result:school.test(text)?L('没有找到足以核实此问题的公开校方资料。请以学校发布的通知或现场工作人员答复为准。','No verified university answer was found. Check an official notice or ask staff.'):
        L('未查到能直接回答这个问题的可靠资料。请换个关键词，或向工作人员核实。','No reliable result answered this question. Try another keyword or ask staff.')
    };
    function save(state,answer=copy[state],sources=[]){
      status=state;
      const seq=++version;
      const done=ok=>{
        if(!active||version!==seq)return;
        note.textContent=ok?L('已在本机记录','Saved on this device'):L('无法持久保存，请及时导出','Temporary storage only');
      };
      log.save({...base,status,answer,sources,source:state==='web'?'web':'local'}).then(done,()=>done(false));
    }
    function action(label,click,code,cls=''){
      const b=add(row,'button',label,cls);b.type='button';b.dataset.search=code;b.onclick=click;return b;
    }
    function stop(){
      if(request){request.abort();request=null;save('cancelled')}
    }
    function draw(state,result){
      if(!active)return;
      const found=state==='web',busy=state==='searching',blocked=['restricted','sensitive'].includes(state);
      heading.textContent=found?L('基于互联网搜索','Based on internet search'):
        busy?L('互联网搜索','Internet search'):L('本地知识库未收录','Not in the local guide');
      row.replaceChildren();card.replaceChildren();
      add(card,'p',sensitive?L('问题已隐去','Question withheld'):text,'gap-query');
      const method=server?L('百炼联网搜索 · AI 整理','Bailian search · AI summary'):L('维基百科 · 词条摘录','Wikipedia · excerpt');
      if(found){
        add(card,'p',method+' · '+new Date().toLocaleString(language==='zh'?'zh-CN':'en')+' · '+L('未经实验室审核','Not reviewed by FabLab'),'gap-tag');
        if(live?.webVoice&&result.ticket){
          const control=add(card,'button',L('准备播报…','Preparing audio…'),'gap-readout');
          control.dataset.search='readout';
          playWeb(result.ticket,control);
        }
        add(card,'p',result.answer,'gap-answer');
        const refs=add(card,'div','','gap-refs');
        for(const [i,s] of result.sources.entries())link(refs,'['+(i+1)+'] '+s.title+' · '+new URL(s.url).hostname,s.url);
        if(!server)link(refs,L('维基百科贡献者 · 摘录授权 CC BY-SA 4.0','Wikipedia contributors · CC BY-SA 4.0'),'https://creativecommons.org/licenses/by-sa/4.0/');
      }else{
        add(card,'p',copy[state],'gap-answer');
        if(!blocked&&!busy&&state!=='offline'){
          if(live?.webVoice)add(card,'p',L('同意后将通过导览服务检索本题，并将有来源的回答发送给百炼，用孙老师的 AI 音色播报。','If you agree, the guide will search this question and send sourced results to Bailian for narration in the authorised Sun voice.'),'gap-tag');
          add(card,'p',server?L('同意后仅发送本题文字给百炼进行公开网页检索，按量计费，不发送录音。','Allow Bailian to search the web using this question only. Metered use. No audio is sent.'):
            L('同意后仅用本题关键词查询维基百科，不发送录音。百科无法核实校内安排和实时信息。','Allow a Wikipedia search using keywords from this question. No audio is sent. Campus arrangements and live information cannot be verified here.'),'gap-detail');
          if(state==='no_result'&&school.test(text))link(card,L('查看宁波诺丁汉大学官网','Visit the UNNC website'),'https://www.nottingham.edu.cn/');
        }
      }
      if(busy){
        action(L('停止搜索','Stop search'),()=>{stop();draw('cancelled')},'cancel','blue');
      }else{
        row.insertAdjacentHTML('beforeend',button('edit','type',L('修改问题','Edit question')));
        if(found||blocked){
          row.insertAdjacentHTML('beforeend',button('ask','chat',L('常见问题','FAQs'))+button('listen','mic',L('语音提问','Ask by voice'),'yellow'));
        }else{
          action(L('暂不联网','No thanks'),()=>{if(status==='local_miss')save('declined');goBack()},'decline');
          const b=action(state==='offline'?L('重查网络','Check connection'):live?.webVoice?L('同意搜索并播报','Search & speak'):L('同意联网搜索','Allow search'),
            ()=>{if(state==='offline'){prepare();return}search()},'allow','blue');
          if(server?.remaining===0){
            b.disabled=true;b.textContent=L('本次额度已用完','Limit reached');
            add(card,'p',L('请联系管理员或改用本地导览。','Please ask staff or use the local guide.'),'gap-detail');
          }
        }
      }
      card.scrollTop=0;
    }
    async function prepare(){
      if(!navigator.onLine){save('offline');draw('offline');return}
      row.replaceChildren();
      server=live?live.search==='qwen':await gateway();
      if(!active)return;
      if(status!=='local_miss')save('local_miss');
      draw('local_miss');
    }
    async function search(){
      if(!active||request||sensitive||restricted)return;
      pauseActivity();
      if(!navigator.onLine){save('offline');draw('offline');return}
      const controller=request=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),server||live?.webVoice?40000:12000);
      save('searching');draw('searching');
      try{
        const result=await (server||live?.webVoice?general:encyclopedia)(text,language,controller.signal);
        if(!active||request!==controller)return;
        if(result){save('web',result.answer,result.sources);draw('web',result)}
        else {save('no_result');draw('no_result')}
      }catch{
        if(!active||request!==controller)return;
        const state=navigator.onLine?'error':'offline';save(state);draw(state);
      }finally{
        clearTimeout(timeout);
        if(request===controller){request=null;resetIdle()}
      }
    }
    if(sensitive||restricted){
      const state=sensitive?'sensitive':'restricted';save(state);draw(state);
    }else{
      save('local_miss');heading.textContent=L('本地知识库未收录','Not in the local guide');
      add(card,'p',copy.local_miss);prepare();
    }
    return ()=>{active=false;stop()};
  }
  // Local UI lock only. Operators should use a dedicated browser profile.
  async function verifier(password,salt){
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  function review({L,showModal,toast}){
    const sheet=showModal(L('未收录问答管理','Missed Q&A'));
    const store='ducko-review-lock-v1';
    const pass=()=>{
      const p=add(sheet,'input','');
      p.type='password';p.autocomplete='off';p.maxLength=128;
      return p;
    };
    let previous;
    try{previous=JSON.parse(localStorage.getItem(store))}
    catch{add(sheet,'p',L('请先允许浏览器本地存储。','Enable browser storage first.'));return}
    add(sheet,'p',previous?L('输入本机管理口令。仅可导出此浏览器上的未收录问答。','Enter the device passphrase. Only missed questions on this browser are available.'):
      L('首次使用请设置本机管理口令，至少 8 位。由管理员保管，仅用于本机导出和清理。','Set a local passphrase of at least 8 characters. Keep it with the device administrator.'));
    const form=add(sheet,'form','','gap-unlock');
    const input=pass();input.placeholder=L('管理口令','Passphrase');form.append(input);
    const repeat=previous?null:pass();
    if(repeat){repeat.placeholder=L('再次输入','Repeat passphrase');form.append(repeat)}
    const submit=add(form,'button',previous?L('解锁','Unlock'):L('设置并打开','Set and open'),'blue');
    const msg=add(sheet,'p','','hint');
    form.onsubmit=async e=>{
      e.preventDefault();
      if(input.value.trim().length<8||repeat&&repeat.value!==input.value){msg.textContent=L('请检查口令长度与两次输入。','Check length and matching entries.');return}
      submit.disabled=true;
      try{
        const salt=previous?.salt||log.newId(),hash=await verifier(input.value,salt);
        if(!form.isConnected)return;
        if(previous&&hash!==previous.hash){msg.textContent=L('口令不正确。','Incorrect passphrase.');return}
        if(!previous){
          if(localStorage.getItem(store))throw new Error('lock was changed');
          localStorage.setItem(store,JSON.stringify({salt,hash}));
        }
        const records=await log.list();
        if(!form.isConnected)return;
        sheet.replaceChildren();
        add(sheet,'p',L('未收录问答共 '+records.length+' 条。请先导入内部知识库并核对，再清空本机记录。','Missed Q&A records on this device — '+records.length+'. Import and verify before clearing.'));
        const panel=add(sheet,'div','','gap-manage');
        const download=add(panel,'button',L('导出问答 JSON','Export JSON'),'blue');
        download.disabled=!records.length;
        download.onclick=()=>{
          const file=new Blob([JSON.stringify({schema:'ducko-gaps-v1',records},null,2)],{type:'application/json'});
          const a=document.createElement('a');a.download='ducko-gaps-'+Date.now()+'.json';
          a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
        };
        const clear=add(panel,'button',L('清空本机记录','Clear this device'));
        clear.disabled=!records.length;
        clear.onclick=async()=>{
          if(!confirm(L('已核对导出文件？确定清空这个浏览器的未收录问答吗？此操作无法撤销。','Export verified? Clearing all missed Q&A here cannot be undone.')))return;
          const ok=await log.clear();
          if(panel.isConnected)sheet.closest('dialog').close();
          toast(ok?L('已清空本机记录','Records cleared'):L('无法确认是否清空，请检查浏览器存储。','Could not verify removal. Check browser storage.'));
        };
        add(sheet,'p',L('最多保留最近 500 条，超过 30 天在读写时清理。仅供内部审核，不含录音。','Up to 500 entries. Records older than 30 days are removed on access. Internal use only. No audio.'),'hint');
      }catch{msg.textContent=L('无法解锁，请检查本机存储和安全连接。','Check local storage and the secure connection.')}
      finally{submit.disabled=false}
    };
  }
  window.DuckoWebHelp={start,review};
})();
