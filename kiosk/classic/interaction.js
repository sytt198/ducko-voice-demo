'use strict';
/* Local voice turns, explicit FAQ routing, and a manual tour. No hidden cloud ASR. */
(()=>{
  const entries=window.DUCKO_DIALOGUE?.entries||[], find=id=>entries.find(x=>x.id===id);
  let view='chat',state='idle',sequence=0,controller=null,mic=null,micPending=false,lastId='',autoUntil=0,autoTimer=0,relisten=0,emptyTurns=0,point=0,endedTour=false,playingAnswer=false,lastQuestionURL='',webRec=null;
  const events=[],points=['fab_overview','fabrication_tech','cmf_wall_narration'];
  const L=(zh,en)=>lang==='zh'?zh:en;
  const labels={idle:['等待提问','Ready'],preparing:['准备语音模型','Preparing speech'],permission:['等待麦克风授权','Allow microphone'],listening:['正在听','Listening'],transcribing:['正在识别','Transcribing'],thinking:['正在查找回答','Finding an answer'],speaking:['正在回答','Speaking'],interrupted:['已停止','Stopped'],error:['需要处理','Needs attention']};
  const CMF_NARRATION='cmf_wall_narration';
  const ZONES=[
    {id:'lab',name:['走进实验室','Fab Lab'],desc:['从设计到原型，看看这里能做什么。','Discover how ideas become working prototypes.'],picks:[['fabrication_tech','有哪些制造技术？','What can I make here?'],['research','研究哪些方向？','Research areas'],['visit_rules','参观要注意什么？','Visit tips']]},
    {id:'campus',name:['认识校园','Campus'],desc:['先认识学校：成立时间、学院设置，校园在哪里。','Start with the university: founding, schools and campus location.'],picks:[['overview','介绍宁诺','About UNNC'],['location','学校在哪里','Campus location']]},
    {
      id:'cmf',
      name:['CMF 材料墙','CMF wall'],
      desc:['先听本站讲解，再选一个主题。你也可以用麦克风或打字提问。','Listen to the introduction, then pick a topic or ask by voice or text.'],
      topics:[
        {
          id:'board',name:['认识展板','The display'],
          example:['CMF 是什么意思？','What does CMF stand for?'],
          picks:[
            ['cmf_wall_intro','这面墙展示什么？','What does the wall show?'],
            ['cmf_definition','CMF 是什么意思？','What does CMF stand for?'],
            ['cmf_why_matters','CMF 为什么重要？','Why does CMF matter?'],
            ['cmf_material_categories','材料怎么分类？','How are materials grouped?'],
            ['cmf_wall_structure','展板怎么做的？','How is the board built?']
          ]
        },
        {
          id:'colour',name:['颜色','Colour'],
          example:['为什么换灯后颜色对不上？','Why do colours stop matching under another light?'],
          picks:[
            ['cmf_lighting_metamerism','为什么换灯后颜色对不上？','Why do colours stop matching under another light?'],
            ['cmf_delta_e','色差值怎么读？','What does Delta E tell us?'],
            ['cmf_screen_vs_sample','屏幕颜色为什么跟实物不同？','Why do screen and sample colours differ?']
          ]
        },
        {
          id:'material',name:['材料','Materials'],
          example:['ABS 和 TPU 有什么区别？','How do ABS and TPU differ?'],
          picks:[
            ['cmf_abs_vs_tpu','ABS 和 TPU 有什么区别？','How do ABS and TPU differ?'],
            ['cmf_glass_vs_carbon_nylon','玻纤尼龙和碳纤尼龙怎么选？','Glass-filled or carbon-filled nylon?'],
            ['cmf_additive_materials','哪些材料可以做增材制造？','Materials for additive manufacturing'],
            ['cmf_subtractive_materials','减材和成形用什么材料？','Materials for machining and forming']
          ]
        },
        {
          id:'finish',name:['工艺与表面','Processes & finishes'],
          example:['亮光和哑光有什么区别？','What makes a surface glossy or matte?'],
          picks:[
            ['cmf_anodizing_vs_plating','阳极氧化和电镀有什么区别？','How do anodizing and plating differ?'],
            ['cmf_matte_vs_gloss','亮光和哑光有什么区别？','What makes a surface glossy or matte?'],
            ['cmf_print_layer_lines','为什么打印件会有层纹？','Why do printed parts show layer lines?'],
            ['cmf_fabrication_methods','展板上有哪些制造工艺？','Which processes does the board show?']
          ]
        },
        {
          id:'examples',name:['打样与应用','Samples & examples'],
          example:['怎样比较两种表面纹理？','How can I compare two textures?'],
          picks:[
            ['cmf_physical_sample_comparison','怎样比较两种表面纹理？','How can I compare two textures?'],
            ['cmf_feeding_product_example','奶瓶为什么要选不同材料？','Why does a baby bottle use different materials?']
          ]
        }
      ]
    },
    {id:'visit',name:['参观导览','Visiting'],desc:['参观前先看须知，也可以开启一段分步导览。本演示不会控制机器人移动。','Check the visit reminders, or start a step-by-step tour. This demo does not move the robot.'],picks:[['visit_rules','参观须知','Visit reminders'],['tour_start','开始导览','Start the tour']]},
    {id:'ducko',name:['关于诺丁鸭','About DUCKO'],desc:['了解我能做什么，结束交流，或去音色体验试听其他声音。','See what I can do, end the chat, or preview other voices in the Voices tab.'],picks:[['abilities','你能做什么','What you can do'],['farewell','结束对话','End conversation']]}
  ];
  let activeZone=0,activeTopic=0,guided=false;
  function renderZones(){
    const nav=$('zoneNav');
    const focusedZone=document.activeElement?.dataset.zone;
    const focusedTopic=document.activeElement?.dataset.topic;
    nav.setAttribute('aria-label',L('探索区域','Explore areas'));
    nav.replaceChildren(...ZONES.map((zone,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='zone-chip'+(index===activeZone?' active':'');
      button.dataset.zone=zone.id;
      button.setAttribute('aria-controls','guideCard');
      button.setAttribute('aria-pressed',String(index===activeZone));
      button.textContent=L(...zone.name);
      button.onclick=()=>selectZone(index);
      return button;
    }));
    const zone=ZONES[activeZone];
    const narration=zone.id==='lab'?find('fab_overview'):zone.id==='cmf'?find(CMF_NARRATION):null;
    const nextLabel=activeZone===ZONES.length-1?L('完成引导','Finish walk'):L('下一区域 →','Next area →');
    $('guideCard').dataset.zone=zone.id;
    $('guideBadge').textContent=guided?L(`引导 ${activeZone+1} / ${ZONES.length}`,`Stop ${activeZone+1} / ${ZONES.length}`):L(`区域 ${activeZone+1} / ${ZONES.length}`,`Area ${activeZone+1} / ${ZONES.length}`);
    $('guideTitle').textContent=L(...zone.name);
    $('guideDesc').textContent=L(...zone.desc);
    $('guideStart').classList.toggle('active',guided);
    $('guideStart').setAttribute('aria-pressed',String(guided));
    $('guideStart').textContent=guided?L('退出引导','Exit walk'):L('按区域引导','Guided walk');
    $('guideFoot').classList.toggle('hidden',!guided);
    $('guideNext').textContent=nextLabel;
    $('guideListen').classList.toggle('hidden',!narration);
    $('guideListenText').textContent=zone.id==='lab'?L('听实验室简介','Play lab intro'):L('听本站讲解','Play introduction');
    $('guideListenTime').textContent=narration?.duration?.[lang]?Math.round(narration.duration[lang]/Number($('rate').value))+L(' 秒',' s'):'';

    const topicGroup=$('guideTopics');
    const topic=zone.topics?.[activeTopic];
    topicGroup.classList.toggle('hidden',!topic);
    topicGroup.setAttribute('aria-label',L('CMF 问答主题','CMF question topics'));
    topicGroup.replaceChildren(...(zone.topics||[]).map((item,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='guide-topic';
      button.dataset.topic=item.id;
      button.setAttribute('aria-controls','guideQuestions');
      button.setAttribute('aria-pressed',String(index===activeTopic));
      button.textContent=L(...item.name);
      button.onclick=()=>{
        activeTopic=index;
        renderZones();
      };
      return button;
    }));
    const questionBox=$('guideQuestions');
    questionBox.setAttribute('aria-label',L('推荐问题','Suggested questions'));
    questionBox.replaceChildren(...(topic?.picks||zone.picks).filter(([id])=>find(id)).map(([id,zh,en])=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='guide-q';
      button.dataset.entry=id;
      button.textContent=L(zh,en);
      button.onclick=()=>answer(L(zh,en),{entryId:id,source:'zone'});
      return button;
    }));
    $('questionInput').placeholder=topic?L(`例如：${topic.example[0]}`,`Try: ${topic.example[1]}`):L('输入问题，或修改识别结果','Type a question or edit the transcript');
    if(focusedZone) Array.from(nav.children).find(button=>button.dataset.zone===focusedZone)?.focus({preventScroll:true});
    if(focusedTopic) Array.from(topicGroup.children).find(button=>button.dataset.topic===focusedTopic)?.focus({preventScroll:true});
  }
  function selectZone(index){
    if(index===activeZone&&!guided)return;
    cancel({quiet:true});
    resetContext();
    guided=false;
    activeZone=index;
    renderZones();
    const zone=ZONES[index];
    if(zone.id!=='cmf')addTurn('answer',L(...zone.desc),null,'guide-note');
    setState('idle',L('选择推荐问题，或用麦克风和键盘提问。','Pick a question, or use the microphone or keyboard.'));
    emit('zone_select',{zone:zone.id});
  }
  function stopGuide(){
    cancel({quiet:true});
    resetContext();
    guided=false;
    renderZones();
    setState('idle');
  }
  function playNarration(source){
    const entry=find(ZONES[activeZone].id==='lab'?'fab_overview':CMF_NARRATION);
    if(entry)answer(entry.title[lang],{entryId:entry.id,source,recordQuestion:false});
  }
  function playGuideStep(){
    const zone=ZONES[activeZone];
    if(zone.id==='cmf'||zone.id==='lab'){
      playNarration('guide');
    }else{
      const first=(zone.topics?.[0].picks||zone.picks).find(([id])=>find(id));
      if(first)answer(L(first[1],first[2]),{entryId:first[0],source:'guide'});
    }
    emit('guide_step',{zone:zone.id,step:activeZone+1});
  }
  function startGuide(){
    if(view!=='chat')showView('chat');
    cancel({quiet:true});
    guided=true;
    activeZone=0;
    activeTopic=0;
    renderZones();
    emit('guide_start',{zone:ZONES[0].id});
    playGuideStep();
  }
  function nextGuide(){
    if(!guided)return;
    if(activeZone===ZONES.length-1){
      stopGuide();
      $('guideStart').focus();
      addTurn('answer',L('引导结束。你可以挑一个区域继续了解，或者直接提问。','Walk complete. Choose an area to keep exploring, or ask a question.'),null,'guide-note');
      emit('guide_end');
      return;
    }
    activeZone++;
    renderZones();
    playGuideStep();
  }
  const emit=(type,extra={})=>{events.push({type,time:new Date().toISOString(),...extra});if(events.length>300)events.shift()};
  function setState(next,message){state=next;$('chatState').dataset.state=next;$('chatState').textContent=L(...labels[next]);$('micBtn').classList.toggle('recording',next==='listening');$('micText').textContent=next==='preparing'?L('准备语音中…','Preparing speech…'):next==='listening'?L('结束并发送','Finish & send'):L('点击说话','Tap to speak');$('micBtn').disabled=micPending;if(message)say(message);$('characterState').textContent=next==='listening'?L('我在听，请说吧','I’m listening'):next==='speaking'?L('正在为你讲解','Speaking to you'):L('有问题，随时问我','Ask me about your visit');}
  function closeMic(){if(!mic)return null;const r=mic;mic=null;clearInterval(r.timer);r.node.disconnect();r.input.disconnect();r.mute.disconnect();r.stream.getTracks().forEach(t=>t.stop());r.ctx.close();$$('#inputMeter i').forEach(b=>b.style.height='3px');return r;}
  function endAuto(){autoUntil=0;clearTimeout(relisten);clearInterval(autoTimer);$('continuous').checked=false;$('autoTime').textContent='';}
  function stopWebSpeech(){if(!webRec)return;const r=webRec;webRec=null;try{r.onresult=r.onerror=r.onend=null;r.abort()}catch(_){}}
  function cancel({keepAuto=false,quiet=false}={}){sequence++;stopWebSpeech();window.DuckoBrowserASR?.cancel();controller?.abort();controller=null;closeMic();clearTimeout(relisten);if(!keepAuto)endAuto();playingAnswer=false;stop();if(!quiet)setState('interrupted',L('已停止。再次点击说话可重新提问。','Stopped. Tap to speak again.'));}
  function showView(next){cancel({quiet:true});if(next==='tour')resetContext();view=next;$$('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==next));$$('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===next);b.setAttribute('aria-selected',String(b.dataset.view===next))});setState('idle',next==='chat'?L('可以说话、输入文字，或点击下面的常用问题。','Speak, type, or choose a question.'):next==='tour'?L('手动切换演示点位，不控制机器人移动。','Manual tour demo. No robot motion.'):tr('intro'));renderTour();}
  function addTurn(role,text,entry,kind){
    const wrap=document.createElement('div');
    wrap.className='turn '+role+(kind?' '+kind:'');
    const speaker=document.createElement('span');
    speaker.className='speaker';
    speaker.textContent=role==='user'?L('你','You'):L('诺丁鸭','DUCKO');
    if(pilot&&entry?.id==='knowledge')speaker.textContent+=L(' · 云端',' · Cloud');
    const content=document.createElement('div');
    content.textContent=text;
    wrap.append(speaker,content);
    if(entry?.sources?.length){
      const source=document.createElement('div');
      source.className='answer-source';
      source.append(L('来源：','Source: '));
      entry.sources.forEach(({title,url,kind},index)=>{
        if(index)source.append(' · ');
        const label=(lang==='en'&&title?.includes('Fab介绍')?'UNNC Fab Lab introduction':title)||(kind==='pending'?L('资料待补','Awaiting information'):L('讲解资料','Guide reference'));
        if(/^https:\/\//.test(url)){
          const link=document.createElement('a');
          link.href=url;
          link.target='_blank';
          link.rel='noopener noreferrer';
          link.textContent=label;
          source.append(link);
        }else{
          source.append(label);
        }
      });
      wrap.append(source);
    }
    const transcript=$('transcript');
    transcript.append(wrap);
    while(transcript.children.length>20)transcript.firstElementChild.remove();
    transcript.scrollTop=transcript.scrollHeight;
  }
  function clearChat(){cancel({quiet:true});resetContext();emptyTurns=0;$('questionInput').value='';$('transcript').replaceChildren();addTurn('answer',L('你好，我是诺丁鸭。点「听实验室简介」，或问我「这里能做三维打印吗？」','Hi, I’m Ducko. Play the lab intro or ask me, “Can I 3D print here?”'));setState('idle',L('新会话已开始。','New conversation.'));emit('session_reset')}
  const inviteEndpoint='https://ducko-fab-pilot-gkolhcpfgr.cn-beijing.fcapp.run/api/ask';
  let pilot=null,pilotButton=null,pilotTimer=0,invited=false;
  const knowledgeEnabled=()=>service?.rag_available===true||!!pilot;
  function disablePilot(){
    clearTimeout(pilotTimer);
    pilot=null;
    resetContext();
    refresh();
    renderService();
  }
  async function inviteToken(code){
    const data=new TextEncoder().encode('DUCKO-invite-v1:'+code);
    const hash=await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('').slice(0,43);
  }
  function setupPilot(){
    if(location.origin!=='https://sytt198.github.io'||!['/ducko-voice-demo/','/ducko-voice-demo/index.html'].includes(location.pathname)||
      window.top!==window)return;
    const query=new URLSearchParams(location.search);
    invited=query.get('invite')==='1';
    if(!invited&&query.get('pilot')!=='1')return;
    document.body.append($('pilotTemplate').content.cloneNode(true));
    const dialog=$('pilotDialog'),address=$('pilotAddress'),token=$('pilotToken'),message=$('pilotMessage');
    const enable=$('pilotEnable'),language=$('inviteLanguage');
    pilotButton=document.createElement('button');
    pilotButton.type='button';
    pilotButton.className='guide-start';
    pilotButton.id='pilotButton';
    $('chatState').before(pilotButton);
    $('chatState').parentElement.style.flexWrap='wrap';
    function labelDialog(){
      $('pilotClose').setAttribute('aria-label',L('关闭','Close'));
      $('pilotSkip').textContent=L('只用内置问答','Use built-in Q&A');
      if(invited){
        $('pilotTitle').textContent=L('受邀访客问答','Guest Q&A');
        language.textContent=L('English','中文');
        $('pilotNotice').textContent=L(
          '自由提问会以文字发送至阿里云百炼，由 AI 回答并合成语音，费用由项目方承担。请勿转发口令或输入个人信息。刷新后需重新输入口令。',
          'Free-form questions go to Alibaba Cloud Model Studio as text for AI answers and speech. The host pays for usage. Keep the code private and avoid personal details. Enter the code again after a reload.');
        $('pilotTokenLabel').textContent=L('20 位邀请口令，请勿输入 API Key','20-character invitation code. Never enter an API key.');
        token.placeholder='XXXX-XXXX-XXXX-XXXX-XXXX';
        enable.textContent=L('验证口令','Verify code');
        return;
      }
      $('pilotTitle').textContent=L('北京云端问答私测','Private Q&A test');
      $('pilotNotice').textContent=L('请核对项目负责人提供的地址。启用后，自由提问文字会经该函数发给百炼，按量计费。口令仅本页有效，刷新即清除。','Verify the endpoint with the project owner. Free-form questions will go through this function to Bailian as text and may incur charges. Reloading clears the passcode.');
      $('pilotAddressLabel').textContent=L('北京函数计算完整地址','Beijing Function Compute endpoint');
      $('pilotTokenLabel').textContent=L('43 位临时口令，请勿输入 API Key','43-character test passcode. Never enter an API key.');
      enable.textContent=L('启用私测','Enable test');
    }
    function openPilot(){
      labelDialog();
      message.classList.toggle('error',false);
      message.textContent=token.value=address.value='';
      dialog.showModal();
      (invited?token:address).focus();
    }
    let checking=null;
    function finishCheck(){
      checking?.abort();
      checking=null;
      token.disabled=enable.disabled=language.disabled=false;
    }
    function dismiss(){
      finishCheck();
      token.value=address.value='';
    }
    function showError(text){
      message.textContent=text;
      message.classList.toggle('error',true);
      token.focus();
    }
    async function verifyInvite(){
      if(checking||!dialog.open)return;
      const raw=token.value.trim(),code=raw.replace(/[\s-]/g,'').toUpperCase();
      token.value='';
      if(/^(sk|st)[-_]/i.test(raw)||!/^[a-zA-Z2-9\s-]+$/.test(raw)||!/^[A-HJ-NP-Z2-9]{20}$/.test(code)){
        showError(L('请检查邀请口令，共 20 位字母和数字。','Check the invitation code. It contains 20 letters and digits.'));
        return;
      }
      if(!window.crypto?.subtle){
        showError(L('当前浏览器无法验证口令，请使用新版浏览器。','Use an up-to-date browser to verify this code.'));
        return;
      }
      token.disabled=enable.disabled=language.disabled=true;
      message.classList.toggle('error',false);
      message.textContent=L('正在验证口令…','Checking code…');
      const request=checking=new AbortController();
      const timer=setTimeout(()=>request.abort(),20000);
      try{
        // Only the derived token goes to the fixed project endpoint. Never store it.
        const target={url:inviteEndpoint,pass:await inviteToken(code)};
        if(checking!==request||!dialog.open)return;
        const data=await postKnowledge(target,{action:'check_invite'},request.signal);
        if(checking!==request||!dialog.open)return;
        if(request.signal.aborted)throw new DOMException('','AbortError');
        if(data?.ok!==true||data.mode!=='invite'||typeof data.ready!=='boolean')throw new SyntaxError();
        if(!data.ready)throw Object.assign(new Error(),{code:'qa_config'});
        cancel({quiet:true});resetContext();
        pilot=target;
        dialog.close();refresh();renderService();
        setState('idle',L('口令验证通过。可以自由提问。','Code verified. Ask a question.'));
      }catch(error){
        if(checking!==request||!dialog.open)return;
        finishCheck();
        showError(cloudFailure(error));
      }finally{
        clearTimeout(timer);
        if(checking===request)finishCheck();
      }
    }
    dialog.addEventListener('close',dismiss);
    $('pilotClose').onclick=$('pilotSkip').onclick=()=>{dismiss();dialog.close()};
    if(invited){
      $('pilotAddressField').remove();
      language.classList.toggle('hidden',false);
      language.onclick=()=>{
        if(checking)return;
        $$('[data-lang]').find(b=>b.dataset.lang!==lang)?.click();
        message.textContent='';
        labelDialog();
        token.focus();
      };
    }
    token.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();return enable.click()}
    };
    enable.onclick=()=>{
      if(invited)return verifyInvite();
      const url=address.value.trim(),pass=token.value.trim();
      token.value='';
      if(!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cn-beijing\.fcapp\.run\/api\/ask$/.test(url)){
        message.textContent=L('请核对北京函数 HTTPS 地址，末尾应为 /api/ask。','Use a Beijing FC HTTPS endpoint ending in /api/ask.');
        address.focus();return;
      }
      if(!/^[a-zA-Z0-9_-]{43}$/.test(pass)||/^(?:sk|st)[-_]/i.test(pass)){
        message.textContent=L('请输入有效的临时口令，不接受 API Key。','Enter the test passcode. API keys are not accepted.');
        token.focus();return;
      }
      cancel({quiet:true});resetContext();
      pilot={url,pass};
      pilotTimer=setTimeout(()=>{cancel({quiet:true});disablePilot();setState('idle',L('私测已到期，已切回内置问答。','Test expired. Built-in Q&A is active.'))},3600000);
      dialog.close();refresh();renderService();
      setState('idle',L('已启用私测。请自由提问以验证云端连接。','Test enabled. Ask a free-form question to verify the connection.'));
    };
    pilotButton.onclick=()=>{
      cancel({quiet:true});
      if(!pilot)return openPilot();
      disablePilot();setState('idle',L('已切回内置问答。','Built-in Q&A is active.'));
    };
    window.addEventListener('pagehide',()=>{dismiss();disablePilot()});
    refresh();openPilot();
  }
  function refresh(){renderZones();const online=knowledgeEnabled();
    if(pilotButton)pilotButton.textContent=invited
      ?(pilot?L('退出云端问答','Sign out'):L('输入口令','Guest access'))
      :(pilot?L('断开私测','End test'):L('云端私测','Private test'));
    $('voiceTag').classList.toggle('knowledge-on',online);
    $('voiceTag').textContent=online?L('AI 讲解 · 自由提问以文字发送至百炼','AI guide · Free-form questions sent as text to Bailian'):L('授权 AI 讲解','AI narration');
    const dict={navChat:L('语音问答','Ask DUCKO'),navStudio:L('音色体验','Voices'),navTour:L('导览演示','Tour demo'),chatTitle:L('UNNC FabLab 导览','UNNC FabLab tour'),sendQuestion:L('发送','Send'),talkStop:L('停止','Stop'),quickOverview:L('介绍宁诺','About UNNC'),quickRules:L('参观须知','Visit tips'),quickTour:L('开始导览','Start tour'),continuousText:L('连续对话','Keep talking'),clearChat:L('新对话','New chat'),tourTitle:L('跟我逛一逛','Explore with me'),tourBadge:L('导览演示','Demo'),tourPlay:L('播放本站讲解','Play this stop'),tourStop:L('停止讲解','Stop audio'),tourPrev:L('上一站','Previous'),tourEnd:L('结束参观','End tour'),tourWarning:L('当前为手动流程演示，不会控制机器人移动。','Manual demonstration. The robot does not move.'),asrTitle:L('语音识别','Speech recognition'),exportStats:L('导出本次测试统计','Export session stats'),helpTitle:L('如何开启语音问答','Enable voice questions'),chatHelp:L('语音使用说明','Voice setup')};Object.entries(dict).forEach(([id,t])=>$(id).textContent=t);$('questionInput').setAttribute('aria-label',L('提问或修改识别结果','Question or corrected transcript'));const local=useLocal(), browser=window.DuckoBrowserASR?.supported();
    const ready=useWebSpeech()?webSpeechReady():local||(browser&&DuckoBrowserASR.getStatus().ready&&DuckoBrowserASR.getStatus().language===lang);
    $('asrInfo').textContent=useWebSpeech()?L('当前使用在线识别，准确率高，但提问音频会发送到浏览器厂商的语音服务（需联网，中国大陆可能不可用）。注重隐私请切回浏览器本地识别。','Using online recognition: more accurate, but your question audio is sent to the browser vendor speech service (needs internet; may be unavailable in mainland China). For privacy, switch back to browser-local.'):local?L('当前使用本机 Python 识别。提问录音只发送到这台电脑。','Using the local Python recognizer. Audio stays on this computer.'):browser?L('当前使用浏览器本地识别，无需 Python 或账号。首次点击说话需下载模型（中文约 44 MB、英文约 41 MB），录音不会上传。','Using browser-local recognition, without Python or an account. First use downloads a model (44 MB Chinese / 41 MB English). Audio is not uploaded.'):L('请从本机启动入口或 HTTPS 网站打开。直接双击文件仍可文字问答和听回答。','Open the local launcher or the HTTPS website. A directly opened file supports text and playback.');
    if(online)$('asrInfo').textContent+=L(' 知识问答已开启。自由提问的文字（含语音识别结果）会发给阿里云百炼，请勿输入敏感信息。',' Knowledge Q&A is on. Free-form questions, including speech transcripts, are sent to Alibaba Cloud Model Studio. Please avoid sensitive information.');
    $('asrBadge').textContent=ready?L('语音识别已就绪','Speech recognition ready'):browser?L('点击说话，首次准备模型','Tap to speak to prepare the model'):L('文字问答可用','Text questions ready');
    $('helpBody').textContent=L('推荐使用正常的 Edge、Chrome 或 Firefox 窗口。在线网站会在首次说话时加载浏览器识别模型，无需安装 Python。Windows 本机也可以双击 start_demo.cmd。允许麦克风后说“介绍一下实验室”，再问“这里有哪些设备？”。','Use a normal Edge, Chrome or Firefox window. The website loads a browser speech model on first use; Python is not required. Allow the microphone, ask about the Fab Lab, then ask about equipment.');
    $('helpCommands').textContent=L('Windows：双击 start_demo.cmd\nLinux：sh start.sh（未安装 Vosk 时自动使用浏览器识别）','Windows: start_demo.cmd\nLinux: sh start.sh (browser recognition is used if Vosk is not installed)');
    $('asrEngineLabel').textContent=L('识别方式','Recognition engine');
    $('asrEngine').options[0].textContent=L('自动选择（本机优先）','Automatic (local server first)');
    $('asrEngine').options[1].textContent=L('浏览器本地识别','Browser-local recognition');
    $('asrEngine').options[2].textContent=L('在线识别（需联网）','Online recognition (needs internet)');
    $('selfTestQuestion').textContent=L('识别示例提问','Test Chinese question');$('selfTestFollowup').textContent=L('识别示例追问','Test Chinese follow-up');
    $('selfTestQuestion').disabled=$('selfTestFollowup').disabled=lang!=='zh';
    $('selfTestNote').textContent=L('自检使用预录中文问题，经过真实识别后回答；不会开启麦克风。','The checks transcribe prerecorded Chinese questions, without opening the microphone.');
    $('micDeviceLabel').textContent=L('麦克风输入','Microphone input');$('refreshMics').textContent=L('查看可用麦克风','List microphones');$('lastQuestionLabel').textContent=L('回听刚才的提问（只留在当前页面）','Listen to your last question (this page only)');$('metricsNote').textContent=L('统计只含事件类型、命中条目和耗时，不含提问原文或录音；刷新后清空。','Stats contain event types, entry IDs and timings, not question text or audio. Cleared on refresh.');setState(state);renderTour();}
  function renderTour(){const current=find(points[point]);if(!current)return;$$('[data-point]').forEach((b,i)=>{b.classList.toggle('active',i===point&&!endedTour);b.classList.toggle('done',i<point||endedTour);b.querySelector('span').textContent=[L('实验室','Fab Lab'),L('数字制造','Fabrication'),L('材料墙','CMF wall')][i]});$('tourPointTitle').textContent=endedTour?L('参观已结束','Tour complete'):current.title[lang];$('tourPointText').textContent=endedTour?find('farewell').answer[lang]:current.answer[lang];$('tourPrev').disabled=point===0||endedTour;$('tourNext').textContent=endedTour?L('重新开始','Start again'):point===points.length-1?L('完成参观','Finish tour'):L('下一站','Next stop');$('tourProgress').textContent=endedTour?L('已完成','Completed'):`${point+1} / ${points.length}`;$('tourPlay').disabled=endedTour;}
  function scheduleNext(){if(!$('continuous').checked||!autoUntil||view!=='chat')return;if(Date.now()>=autoUntil){endAuto();setState('idle',L('连续对话已达到两分钟，点击说话可重新开始。','The two-minute session ended. Tap to speak to start again.'));return}clearTimeout(relisten);relisten=setTimeout(()=>startMic(true),350);}
  async function speak(entry,turn){const start=performance.now();try{const src=entry.audio?.[lang]?.guide;if(turn!==sequence)return;if(!src)throw new Error(L('该回答没有音频，请检查完整演示包。','The answer audio is missing.'));setupAudio();player.src=src;activeClip='answer:'+entry.id;player.volume=Number($('volume').value);player.playbackRate=Number($('rate').value);playingAnswer=true;await player.play();if(turn!==sequence)return;setState('speaking',L('正在回答，可点击停止或提出新问题。','Speaking. Stop or ask a new question at any time.'));emit('answer_play',{entryId:entry.id,latency_ms:Math.round(performance.now()-start)});}catch(e){if(turn!==sequence)return;playingAnswer=false;endAuto();setState('error',L('文字回答已显示，但音频未播放：','The answer is shown, but audio failed: ')+e.message);emit('playback_error')}
  }
  let lastDynamic=null;
  function resetContext(){lastId='';lastDynamic=null;}
  function cloudFailure(error){
    // Only display fixed labels and verified status codes, never raw error text or response bodies.
    const status=error.status;
    const http=Number.isInteger(status)&&status>=100&&status<=599?'HTTP '+status:'';
    if(status===403||status===401)return http+L('，请核对口令或向项目方索取新口令','. Check the code or request a new one from the host');
    if(status===429)return http+L('，问答繁忙，请稍后再试','. Too many requests. Try again later');
    if(error.code==='qa_config'||error.code==='qa_auth')return (http?http+' · ':'')+
      L('云端问答尚未就绪，请联系项目方','Cloud Q&A is not ready. Contact the host');
    if(error.code==='qa_timeout'||status===504)return (http?http+' · ':'')+L('云端请求超时','Cloud request timed out');
    if(error.code==='qa_invalid_response'||error.name==='SyntaxError')return (http?http+' · ':'')+
      L('云端 JSON 格式无效或内容不完整','Invalid or incomplete cloud JSON');
    if(http)return http+L('，云端暂不可用，请稍后再试','. Cloud Q&A is unavailable. Try again later');
    if(error.name==='AbortError'||error.name==='TimeoutError')return L('请求超时','Request timed out');
    if(error.code==='no_sources')return L('云端未提供可核验的来源','No verifiable cloud sources');
    return L('网络或跨域请求失败','Network or cross-origin request failed');
  }
  function pilotFailure(error){
    const reason=cloudFailure(error);
    if(error.status===403||error.status===401)return L(reason+'。已切回内置问答。',reason+'. Built-in Q&A is active.');
    return L(reason+'。以下为本地回答。',reason+'. Showing a local answer.');
  }
  async function postKnowledge(target,payload,signal){
    const headers={'Content-Type':'application/json'};
    if(target){
      headers['X-Ducko-Access']=target.pass;
      headers.Authorization='Bearer '+target.pass;
    }
    const response=await fetch(target?.url||'/api/ask',{
      method:'POST',headers,signal,
      ...(target?{mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'}:{}),
      body:JSON.stringify(payload)
    });
    let data;
    try{data=await response.json()}catch(error){if(response.ok)throw error}
    let status=response.status;
    if(response.ok&&target&&data&&typeof data==='object'&&'statusCode' in data){
      const {statusCode,body,isBase64Encoded}=data;
      if(!Number.isInteger(statusCode)||statusCode<100||statusCode>599)throw new SyntaxError();
      status=statusCode;
      if(typeof body!=='string'||isBase64Encoded!==false)throw new SyntaxError();
      try{data=JSON.parse(body)}catch(error){if(status>=200&&status<300)throw error;data=null}
    }
    if(!response.ok||status<200||status>=300)throw Object.assign(new Error(),{status,code:data?.code});
    return data;
  }
  async function askKnowledge(question,language){
    const request=controller=new AbortController();
    const timer=setTimeout(()=>request.abort(),90000);
    try{
      const target=pilot;
      const data=await postKnowledge(target,{question,language,previous_id:lastDynamic?.answerId},request.signal);
      if(data?.fallback===true)return find('unknown');
      if(typeof data?.answer!=='string'||!data.answer.trim())throw new SyntaxError();
      // Never follow URLs returned by the pilot. Only play its inline WAV.
      const sources=Array.isArray(data.sources)?data.sources
        .filter(s=>typeof s?.title==='string'&&s.title.trim())
        .slice(0,4).map(s=>({title:s.title.trim().slice(0,160)})):[];
      if(target&&!sources.length)throw Object.assign(new Error(),{code:'no_sources'});
      let guide='';
      if(target){
        const wav=data.audio_base64;
        if(typeof wav==='string'&&wav.length>60&&wav.length<=4194304&&wav.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(wav)&&/^RIFF[\s\S]{4}WAVE/.test(atob(wav.slice(0,16))))
          guide='data:audio/wav;base64,'+wav;
      }else if(typeof data.audio_url==='string'&&/^\/api\/audio\/[A-Za-z0-9_-]+\.wav$/.test(data.audio_url))guide=data.audio_url;
      return {
        id:'knowledge',answerId:typeof data.answer_id==='string'?data.answer_id:undefined,
        answer:{[language]:data.answer.trim()},sources,audio:{[language]:{guide}}
      };
    }finally{
      clearTimeout(timer);
      if(controller===request)controller=null;
    }
  }
  async function answer(text,{entryId=null,source='typed',recordQuestion=true}={}){
    text=text.trim();
    if(!text)return;
    const keep=$('continuous').checked&&autoUntil>Date.now();
    cancel({keepAuto:keep,quiet:true});
    const turn=sequence;
    setState('thinking');
    if(recordQuestion){$('questionInput').value=text;addTurn('user',text)}
    const knowledge=knowledgeEnabled()&&(source==='typed'||source==='voice');
    const result=entryId?{action:'answer',id:entryId}:DuckoDialogueEngine.route(text,lang,{lastId,entries,knowledge});
    emit('question',{input:source,entryId:result.ask?'knowledge':result.id||result.action});
    if(result.action==='stop'){endAuto();setState('interrupted',L('已停止。','Stopped.'));return}
    if(result.action==='empty'){setState('idle');return}
    if(result.rate){$('rate').value=String(result.rate);player.playbackRate=result.rate}
    let entry=(result.repeat&&lastDynamic)||find(result.id)||find('unknown');
    if(result.ask){
      setState('thinking',L('正在查询百炼知识库并准备语音…','Checking the knowledge base and preparing audio…'));
      try{
        entry=await askKnowledge(text,lang);
        if(turn===sequence&&pilot){
          if(entry?.id==='knowledge')emit('pilot_answer');
          else if(entry?.id==='unknown')addTurn('answer',pilotFailure({code:'no_sources'}),null,'guide-note');
        }
      }catch(error){
        if(turn!==sequence)return;
        emit('knowledge_unavailable');
        let note=L('知识库暂时无法连接，以下为本地回答。','The knowledge service is unavailable. Showing a local answer.');
        if(pilot){
          endAuto();
          if(error.code==='no_sources')entry=find('unknown');
          if(error.status===403||error.status===401)disablePilot();
          note=pilotFailure(error);
        }
        addTurn('answer',note,null,'guide-note');
      }
      if(turn!==sequence)return;
    }
    if(!entry){setState('error','Question data is missing');return}
    lastId=entry.id;
    lastDynamic=entry.id==='knowledge'?entry:null;
    addTurn('answer',entry.answer[lang],entry);
    if(lastDynamic&&!entry.audio[lang].guide){
      endAuto();
      setState('idle',L('语音暂不可用，请阅读文字回答。','Audio is unavailable. The text answer is shown.'));
      emit('knowledge_text_only');
      return;
    }
    if(result.end){endAuto();resetContext();endedTour=true;renderTour()}
    if(result.tour){view='tour';endAuto();point=0;endedTour=false;$$('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!=='tour'));$$('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view==='tour');b.setAttribute('aria-selected',String(b.dataset.view==='tour'))});renderTour();$('tourPointText').textContent=entry.answer[lang]}
    await speak(entry,turn);
  }
  function resample(chunks,rate){const n=chunks.reduce((a,b)=>a+b.length,0),all=new Float32Array(n);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length}if(rate===16000)return all;const out=new Float32Array(Math.floor(n*16000/rate)),ratio=rate/16000;for(let i=0;i<out.length;i++){const from=Math.floor(i*ratio),to=Math.min(n,Math.floor((i+1)*ratio));let sum=0;for(let j=from;j<to;j++)sum+=all[j];out[i]=sum/Math.max(1,to-from)}return out;}
  const toBase64=blob=>new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(String(f.result).split(',')[1]);f.onerror=reject;f.readAsDataURL(blob)});
  function useLocal(){return $('asrEngine').value==='auto'&&!!service?.asr_languages?.includes(lang)}
  function useWebSpeech(){return $('asrEngine').value==='webspeech'}
  function webSpeechReady(){const C=window.SpeechRecognition||window.webkitSpeechRecognition;return !!C}
  async function prepareSpeech(turn){
    if(useLocal()||useWebSpeech())return;
    if(!window.DuckoBrowserASR?.supported())throw new Error(L('请通过 HTTPS 网站或本机启动入口打开语音演示。','Open the HTTPS website or local launcher to use speech.'));
    const already= DuckoBrowserASR.getStatus().ready&&DuckoBrowserASR.getStatus().language===lang;
    if(already)return;
    const started=Date.now(),preparer=controller=new AbortController();
    setState('preparing');
    await DuckoBrowserASR.prepare(lang,progress=>{if(turn===sequence){say(progress.message);$('asrInfo').textContent=progress.message}},preparer.signal);
    if(turn!==sequence)throw new DOMException('Cancelled','AbortError');
    if(autoUntil)autoUntil+=Date.now()-started;
    refresh();
  }
  async function transcribeSamples(samples,turn){
    const localController=controller=new AbortController(), language=lang;
    if(!useLocal())return DuckoBrowserASR.transcribe(samples,language,localController.signal);
    const audioBase64=await toBase64(wav([samples],16000));
    if(turn!==sequence)throw new DOMException('Cancelled','AbortError');
    const timer=setTimeout(()=>localController.abort(),45000);
    try{const response=await fetch('/api/asr',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({audio_base64:audioBase64,mime_type:'audio/wav',language}),signal:localController.signal});
      const data=await response.json();if(!response.ok)throw new Error(data.error||L('识别服务失败','Recognition failed'));return data;
    }finally{clearTimeout(timer)}
  }
  async function recognizeAndAnswer(samples,turn,source='voice'){
    const elapsed=performance.now();
    const data=await transcribeSamples(samples,turn);
    if(turn!==sequence)return;
    const text=String(data.text||'').trim();emit('recognition',{duration_ms:Math.round(performance.now()-elapsed),empty:!text,engine:data.engine});
    if(!text){emptyTurns++;setState('idle',L('没有听清，请靠近麦克风，或输入文字。','No speech recognized. Try closer to the microphone or type.'));if(emptyTurns>=2){endAuto();say(L('连续两次没有听到有效语句，已结束收音。','Two empty turns. Listening has ended.'))}else scheduleNext();return}
    emptyTurns=0;$('questionInput').value=text;await answer(text,{source});
  }
  async function finishMic(submit=true){
    const r=closeMic();if(!r||!submit)return;const turn=sequence;
    setState('transcribing',L('正在识别，麦克风已关闭。','Transcribing. The microphone is off.'));
    try{const samples=resample(r.chunks,r.rate);if(lastQuestionURL)URL.revokeObjectURL(lastQuestionURL);lastQuestionURL=URL.createObjectURL(wav([samples],16000));$('lastQuestionAudio').src=lastQuestionURL;$('lastQuestionBox').classList.remove('hidden');if(samples.length<4000){setState('idle',L('录音太短，请再说一次。','That was too short. Please try again.'));scheduleNext();return}await recognizeAndAnswer(samples,turn);}
    catch(e){if(turn!==sequence)return;endAuto();setState('error',e.name==='AbortError'?L('识别超时或已取消，可重试。','Recognition timed out or was cancelled.'):e.message);emit('recognition_error')}
  }
  async function selfTest(followup){
    cancel({quiet:true});const turn=sequence;micPending=true;setupAudio();$('settingsDialog').close();
    view='chat';$$('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!=='chat'));$$('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view==='chat');b.setAttribute('aria-selected',String(b.dataset.view==='chat'))});
    try{await prepareSpeech(turn);if(turn!==sequence)return;setState('transcribing',L('正在识别预录示例；麦克风未开启。','Transcribing the sample. The microphone is off.'));
      const response=await fetch(new URL(followup?'audio/check/followup.wav':'audio/check/question.wav',document.baseURI));if(!response.ok)throw new Error('示例音频缺失，请使用完整目录或在线网站。');
      const decoded=await audioContext.decodeAudioData(await response.arrayBuffer());if(turn!==sequence)return;
      await recognizeAndAnswer(resample([decoded.getChannelData(0)],decoded.sampleRate),turn,'self-test');
    }catch(e){if(turn===sequence)setState('error',e.message)}finally{micPending=false;if(turn===sequence)setState(state);else $('micBtn').disabled=false;}
  }
  function startWebSpeech(automatic=false){
    const Ctor=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Ctor){cancel({quiet:true});setState('error',L('当前浏览器不支持在线识别，请用 Edge 或 Chrome，或切回本地识别。','Online recognition is unsupported here. Use Edge/Chrome or switch to local recognition.'));emit('asr_unavailable');return}
    if(webRec){stopWebSpeech();return}
    const keep=$('continuous').checked&&autoUntil>Date.now();cancel({keepAuto:keep,quiet:true});const turn=sequence;
    const rec=new Ctor();webRec=rec;let got=false;const started=performance.now();
    rec.lang=lang==='zh'?'zh-CN':'en-US';rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
    rec.onresult=e=>{if(turn!==sequence)return;const text=String(e.results?.[0]?.[0]?.transcript||'').trim();got=true;emit('recognition',{duration_ms:Math.round(performance.now()-started),empty:!text,engine:'webspeech'});const r=webRec;webRec=null;try{r.onresult=r.onerror=r.onend=null;r.abort()}catch(_){}if(!text){emptyTurns++;setState('idle',L('没有听清，请靠近麦克风或输入文字。','No speech recognized. Try closer or type.'));if(emptyTurns>=2){endAuto();say(L('连续两次没有听到有效语句，已结束收音。','Two empty turns. Listening has ended.'))}else scheduleNext();return}emptyTurns=0;$('questionInput').value=text;answer(text,{source:'voice'})};
    rec.onerror=e=>{if(turn!==sequence)return;const err=e?.error||'';emit('recognition_error',{engine:'webspeech',error:err});const r=webRec;webRec=null;try{r.onresult=r.onerror=r.onend=null}catch(_){};const netErr=err==='network'||err==='service-not-allowed';setState('error',netErr?L('在线识别连接失败（可能网络受限）。请在识别方式里切回「浏览器本地识别」。','Online recognition failed to connect. Switch the recognition option back to browser-local.'):err==='not-allowed'||err==='audio-capture'?L('麦克风未授权或不可用，请检查浏览器权限。','Microphone blocked or unavailable. Check browser permissions.'):err==='no-speech'?L('没有听到声音，请再试一次。','No speech heard. Please try again.'):L('在线识别出错：','Online recognition error: ')+err)};
    rec.onend=()=>{if(turn!==sequence)return;if(webRec===rec)webRec=null;if(!got&&state==='listening'){setState('idle',L('已结束收音，没有听清。','Stopped with no result.'));scheduleNext()}};
    try{rec.start();setState('listening',L('在线识别中，请直接说话（说完自动识别）。','Listening online. Just speak; it detects the end.'));emit('listen_start',{automatic,engine:'webspeech'})}catch(e){if(webRec===rec)webRec=null;setState('error',e.message||L('无法开始在线识别。','Could not start online recognition.'));emit('recognition_error',{engine:'webspeech'})}
  }
  async function startMic(automatic=false){if(micPending)return;if(useWebSpeech())return startWebSpeech(automatic);if(mic)return finishMic();if(!useLocal()&&!window.DuckoBrowserASR?.supported()){cancel({quiet:true});setState('error',L('请从网站或本机启动入口开启语音。','Open the website or local launcher for speech.'));$('voiceHelp').showModal();emit('asr_unavailable');return}setupAudio();$('lastQuestionAudio').pause();if(!navigator.mediaDevices?.getUserMedia){endAuto();setState('error',L('浏览器无法录音，请通过本机网址打开并检查麦克风。','Microphone unavailable. Open the local server address.'));return}
    const keep=$('continuous').checked&&autoUntil>Date.now();cancel({keepAuto:keep,quiet:true});if(recording)finishRecord();const turn=sequence;micPending=true;setState('permission',L('请允许麦克风，然后直接说出问题。','Allow the microphone, then ask your question.'));let stream,ctx;try{await prepareSpeech(turn);if(turn!==sequence)return;setState('permission',L('请允许麦克风，然后说出问题。','Allow the microphone, then ask a question.'));stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true,...($('micDevice').value?{deviceId:{exact:$('micDevice').value}}:{})}});if(turn!==sequence||document.hidden){stream.getTracks().forEach(t=>t.stop());return}ctx=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();if(turn!==sequence){stream.getTracks().forEach(t=>t.stop());ctx.close();return}const input=ctx.createMediaStreamSource(stream),node=ctx.createScriptProcessor(4096,1,1),mute=ctx.createGain();mute.gain.value=0;const chunks=[];mic={ctx,input,node,mute,stream,chunks,rate:ctx.sampleRate,start:performance.now(),lastSpeech:0,heard:false};node.onaudioprocess=e=>{if(!mic||turn!==sequence)return;const chunk=new Float32Array(e.inputBuffer.getChannelData(0));chunks.push(chunk);let sq=0;for(const v of chunk)sq+=v*v;const rms=Math.sqrt(sq/chunk.length);if(rms>.012){mic.heard=true;mic.lastSpeech=performance.now()}$$('#inputMeter i').forEach((b,i)=>b.style.height=`${3+Math.min(1,rms*18)*(10+(i%3)*4)}px`)};input.connect(node);node.connect(mute);mute.connect(ctx.destination);mic.timer=setInterval(()=>{if(!mic)return;const now=performance.now(),sec=(now-mic.start)/1000;say(L(`正在听 ${Math.floor(sec)} / 15 秒。说完点结束并发送，随后显示文字。`,`Listening ${Math.floor(sec)} / 15 s. Tap Finish to see the transcript.`));if(sec>=15||(mic.heard&&now-mic.lastSpeech>1400&&sec>1.8))finishMic()},180);setState('listening',L('正在听，请说出你的问题。','Listening. Ask your question.'));emit('listen_start',{automatic});}catch(e){stream?.getTracks().forEach(t=>t.stop());ctx?.close();if(turn!==sequence)return;endAuto();setState('error',e.name==='NotAllowedError'?L('麦克风未获授权。请点地址栏左侧权限图标允许麦克风；若在应用内预览，请改用 Edge 或 Chrome。','Allow the microphone in the address bar. If using an in-app preview, open Edge or Chrome.'):e.name==='NotFoundError'?L('没有找到麦克风，请接入或选择输入设备。','No microphone was found. Connect an input device.'):(e.message||L('无法使用麦克风，请检查输入设备。','Microphone unavailable.')));emit('microphone_error')}finally{micPending=false;if(turn===sequence)setState(state);else $('micBtn').disabled=false;}
  }
  $('asrEngine').onchange=()=>{cancel({quiet:true});refresh();setState('idle')};$('selfTestQuestion').onclick=()=>selfTest(false);$('selfTestFollowup').onclick=()=>selfTest(true);$('micBtn').onclick=()=>startMic(false);$('talkStop').onclick=()=>{cancel();emit('stop')};$('questionForm').onsubmit=e=>{e.preventDefault();answer($('questionInput').value)};$$('[data-quick]').forEach(b=>b.onclick=()=>answer(b.dataset.quick==='overview'?L('介绍宁诺','Tell me about UNNC'):b.dataset.quick==='visit_rules'?L('参观需要注意什么','What are the visit rules?'):L('开始导览','Start tour'),{entryId:b.dataset.quick==='tour_start'?null:b.dataset.quick,source:'button'}));
  $('guideStart').onclick=()=>guided?stopGuide():startGuide();$('guideNext').onclick=nextGuide;
  $('guideListen').onclick=()=>playNarration('zone');
  $$('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));$('clearChat').onclick=clearChat;$('chatHelp').onclick=()=>$('voiceHelp').showModal();$('closeHelp').onclick=()=>$('voiceHelp').close();$('continuous').onchange=()=>{if(!$('continuous').checked){cancel();return}autoUntil=Date.now()+120000;emptyTurns=0;autoTimer=setInterval(()=>{if(state==='preparing'){$('autoTime').textContent=L('准备中','Preparing');return}const remaining=Math.max(0,Math.ceil((autoUntil-Date.now())/1000));$('autoTime').textContent=remaining+'s';if(!remaining)cancel()},500);emit('continuous_start');startMic(false)};
  player.addEventListener('ended',()=>{if(!playingAnswer)return;playingAnswer=false;setState('idle',L('回答结束，可以继续提问。','Finished. Ask another question.'));scheduleNext()});player.addEventListener('error',()=>{if(!playingAnswer)return;playingAnswer=false;endAuto();setState('error',L('回答音频无法播放，可先阅读文字。','Answer audio failed. You can read the text.'))});
  $$('[data-lang]').forEach(b=>{const previous=b.onclick;b.onclick=e=>{cancel({quiet:true});previous(e);resetContext();$('transcript').replaceChildren();$('questionInput').value='';refresh();addTurn('answer',L('已切换中文。试试问我「实验室研究什么？」','Try asking “What does the Fab Lab research?”'));setState('idle')}});
  $$('[data-mood]').forEach(b=>{const previous=b.onclick;b.onclick=e=>{cancel({quiet:true});previous(e);refresh()}});
  ['voiceBtn','settingsBtn'].forEach(id=>{const previous=$(id).onclick;$(id).onclick=e=>{cancel({quiet:true});previous(e);setState('idle')}});
  const oldCheck=$('refreshService').onclick;$('refreshService').onclick=async()=>{await oldCheck();refresh()};
  $('tourStop').onclick=()=>cancel();$('tourNext').onclick=()=>{cancel({quiet:true});if(endedTour){point=0;endedTour=false}else if(point<points.length-1)point++;else endedTour=true;renderTour();setState('idle');emit('tour_step',{point:endedTour?'complete':points[point]})};$('tourPrev').onclick=()=>{cancel({quiet:true});point=Math.max(0,point-1);endedTour=false;renderTour();setState('idle')};$$('[data-point]').forEach(b=>b.onclick=()=>{cancel({quiet:true});point=Number(b.dataset.point);endedTour=false;renderTour();setState('idle')});$('tourPlay').onclick=()=>{const entry=find(points[point]);renderTour();answer(entry.title[lang],{entryId:entry.id,source:'tour'})};$('tourEnd').onclick=()=>answer(L('结束参观','End tour'));
  $('exportStats').onclick=()=>{const blob=new Blob([JSON.stringify({version:'0.2',created_at:new Date().toISOString(),contains_audio:false,contains_transcript:false,events},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ducko-session-stats.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
  $('refreshMics').onclick=async()=>{try{if(!navigator.mediaDevices?.enumerateDevices)throw new Error(L('此浏览器无法列出麦克风。','This browser cannot list microphones.'));const chosen=$('micDevice').value,devices=await navigator.mediaDevices.enumerateDevices();$('micDevice').replaceChildren(new Option(L('系统默认麦克风','System default'),'',true,false));devices.filter(d=>d.kind==='audioinput').forEach((d,i)=>$('micDevice').append(new Option(d.label||L('麦克风 ','Microphone ')+(i+1),d.deviceId)));if(Array.from($('micDevice').options).some(o=>o.value===chosen))$('micDevice').value=chosen;$('settingsMessage').textContent=L('选择设备后关闭设置，再点击说话测试。','Choose a device, close settings, then tap to speak.')}catch(e){$('settingsMessage').textContent=e.message}};$('micDevice').onchange=()=>cancel({quiet:true});$('settingsDialog').addEventListener('close',()=>$('lastQuestionAudio').pause());window.addEventListener('pagehide',()=>{if(lastQuestionURL)URL.revokeObjectURL(lastQuestionURL)});document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});window.addEventListener('pagehide',()=>cancel());$('rate').addEventListener('input',renderZones);window.DuckoChat={refresh};clearChat();refresh();
  window.DuckoChat.pilotActive=()=>!!pilot;
  setupPilot();
})();
