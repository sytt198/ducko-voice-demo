'use strict';
(async () => {
  await window.DuckoVoice.connect();
  const $ = id => document.getElementById(id);
  const entries = window.DUCKO_DIALOGUE.entries;
  const lookup = new Map(entries.map(x=>[x.id,x]));
  const mic = window.KioskMic;
  const Guide=window.KioskGuide,studio=window.KioskStudio;
  const prefs={volume:.9,rate:1,deviceId:''};
  const paths = {
    back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
    menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',
    wave:'<path stroke-width="2.3" d="M2 10v4m4-8v12m4-16v20m4-15v10m4-13v16m4-10v4"/>',
    campus:'<path d="m2 9 10-6 10 6M4 10h16M6 11v7m6-7v7m6-7v7M3 21h18"/>',
    map:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 4v14m8-11v14"/>',
    gear:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
    globe:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.4" ry="10"/><path d="M2 12h20M4 6.2Q12 8 20 6.2M4 17.8q8-1.8 16 0"/>',
    expand:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
    collapse:'<path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/>',
    speaker:'<path d="M2 10q0-2 2-2h2.4l4.8-4A1.1 1.1 0 0 1 13 5v14a1.1 1.1 0 0 1-1.8 1l-4.8-4H4q-2 0-2-2ZM16 9q2.7 3 0 6m2.5-9q5.3 6 0 12M21 3.5q7.5 8.5 0 17" transform="translate(.1 .9) scale(.91)"/>',
    mic:'<rect x="7.4" y="2" width="9.2" height="13.6" rx="4.6"/><path d="M4.5 11.3a7.5 7.5 0 0 0 15 0M12 19v3m-3.3 0h6.6"/>',
    layers:'<path d="M2.7 7a.7.7 0 0 1 0-1.3l8.4-4a2.2 2.2 0 0 1 1.8 0l8.4 4a.7.7 0 0 1 0 1.3l-8.4 4.3q-.9.4-1.8 0ZM2.4 11.5l8.7 4.5q.9.5 1.8 0l8.7-4.5M2.4 16.6l8.7 4.5q.9.5 1.8 0l8.7-4.5"/>',
    next:'<path d="m9 5 7 7-7 7"/>', close:'<path d="m5 5 14 14M5 19 19 5"/>',
    home:'<path d="M2 11 12 2l10 9m-17-1v11h5v-7h4v7h5V10"/>',
    play:'<path fill="currentColor" d="m6 4 13 8-13 8z"/>',
    pause:'<path stroke-width="4.5" d="M7.5 5v14m9-14v14"/>',
    stop:'<rect x="4.5" y="4.5" width="15" height="15" rx="2" fill="currentColor"/>',
    again:'<path d="M4 10a8.5 8.5 0 1 1 1.6 7M4 4v6h6"/>',
    chat:'<path d="M8 19l-5 3V8q0-5 5-5h8q5 0 5 5v6q0 5-5 5Z"/><path d="M8 9h8M8 13h5"/>',
    text:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 8h9m-9 4h9m-9 4h6"/>',
    type:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
    check:'<path d="m3 13 6 6L21 5"/>'
  };
  const icon = name=>name?'<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>':'';
  const button = (action,i,label,cls='')=>'<button data-action="'+action+'" class="'+cls+'">'+icon(i)+label+'</button>';
  const modal=$('modal'), view=$('view');
  let lang='zh', page='home', last='', group=0, recording='', audio=null, idle, generation=0, toastTimer;
  let autoUntil=0,autoTimer=0,relisten=0,lastQuestion='',zone=-1,topic=-1,tour=-1;
  const metrics=[];
  const trail=[];
  let closeGap;
  // Store destinations only. Resuming a screen must not reopen a mic or start a recording.
  function remember(viaMenu=false){
    if(page==='listen'||page==='retry'||page==='gap')return;
    trail.push({page,zone,topic,group,tour,last,lastQuestion,viaMenu});
    if(trail.length>22)trail.shift();
  }
  function goBack(){
    if(page==='studio'&&studio.back())return;
    if(!checkLeave())return;
    const previous=trail.pop();
    if(!previous)return home();
    endAuto();
    ({zone,topic,group,tour,last,lastQuestion}=previous);
    switch(previous.page){
      case 'welcome':welcome(false);break;
      case 'guide':case 'zone':showZones(zone,topic);break;
      case 'ask':questions();break;
      case 'player':player(last,prefs.rate,{question:lastQuestion,station:tour,autoplay:false});group=previous.group;break;
      default:home();
    }
    if(previous.viaMenu)menu();
  }
  const sessionEvent=(name,id='')=>{metrics.push({name,id,t:Math.round(performance.now())});if(metrics.length>300)metrics.shift()};
  const L=(cn,en)=>lang==='zh'?cn:en;
  const groups=[
    [
      ['fabrication_tech','这里能做什么？','What can I make here?'],
      ['research','实验室研究哪些方向？','What does the lab research?'],
      ['visit_rules','参观时要注意什么？','What should I know before visiting?']
    ],[
      ['cmf_definition','CMF 是什么意思？','What does CMF stand for?'],
      ['cmf_lighting_metamerism','为什么换盏灯，颜色就不一样了？','Why do colours change under different lights?'],
      ['cmf_abs_vs_tpu','做柔软的保护套，选 ABS 还是 TPU？','ABS or TPU for a flexible case?']
    ],[
      ['cmf_material_categories','墙上的材料分几类？','How are the materials grouped?'],
      ['cmf_fabrication_methods','展板上有哪些制造工艺？','Which processes are on the wall?'],
      ['cmf_print_layer_lines','3D 打印件为什么有层纹？','Why do 3D prints have layer lines?']
    ],[
      ['cmf_matte_vs_gloss','哑光和亮光有什么不同？','How do matte and gloss differ?'],
      ['cmf_screen_vs_sample','为什么屏幕和实物有色差？','Why do screen and sample colours differ?'],
      ['cmf_physical_sample_comparison','怎样比较两种表面纹理？','How do I compare two textures?']
    ],[
      ['overview','可以介绍一下宁诺吗？','Can you tell me about UNNC?'],
      ['location','校园在哪里？','Where is the campus?'],
      ['abilities','诺丁鸭会做什么？','What can DUCKO do?']
    ]
  ];
  function toast(s) {
    clearTimeout(toastTimer);
    $('notice').textContent=s; $('notice').hidden=false;
    toastTimer=setTimeout(()=>$('notice').hidden=true,3700);
  }
  function resetIdle() {
    clearTimeout(idle);
    if(page==='home'&&lang==='zh'&&!modal.open) return;
    idle=setTimeout(()=>{
      if((audio&&!audio.paused&&!audio.ended)||recording==='loading'||(page==='studio'&&studio.busy())) return resetIdle();
      lang='zh'; home();
    },60000);
  }
  function cleanup(){
    closeGap?.();closeGap=null;
    generation++;clearTimeout(relisten);testController?.abort();testController=null;
    if(page==='studio')studio.close();
    mic?.cancel();recording='';
    if(audio) {const a=audio;audio=null;if(a.live)a.destroy();else{a.pause();a.removeAttribute('src');a.load()}}
    if(modal.open) modal.close();
    $('notice').hidden=true;
  }
  function expandLabel(){
    const b=$('expand'),on=!!document.fullscreenElement;
    b.innerHTML=icon(on?'collapse':'expand');
    b.setAttribute('aria-label',on?L('退出全屏','Exit full screen'):L('全屏','Full screen'));
    b.hidden=!document.fullscreenEnabled;
  }
  function render(target,html){
    page=target;
    document.documentElement.lang=L('zh-CN','en');
    $('stage').dataset.page=page;
    $('wordmark').hidden=page!=='home';
    $('back').hidden=$('menu').hidden=page==='home';
    $('back').innerHTML=icon('back')+'<span>'+L('返回','Back')+'</span>';
    $('back').setAttribute('aria-label',L('返回','Back'));
    $('home').hidden=page==='home';
    $('home').innerHTML=icon('home')+'<span>'+L('首页','Home')+'</span>';
    $('home').setAttribute('aria-label',L('首页','Home'));
    $('language').innerHTML=icon('globe')+L('English','中文');
    $('menu').innerHTML=icon('menu')+'<span>'+L('更多','Menu')+'</span>';
    $('menu').setAttribute('aria-label',L('更多功能','More options'));
    expandLabel();
    view.innerHTML=html;
    resetIdle();
  }
  function home(){
    trail.length=0;
    endAuto();cleanup();last='';group=0;zone=topic=tour=-1;clearVisitor();
    render('home','<section class="welcome"><h1>'+L('你好，我是<strong>诺丁鸭</strong>！','Hi, I’m <strong>DUCKO</strong>!')+'</h1><p>'+
      L('欢迎来到宁波诺丁汉大学 FabLab','Welcome to UNNC FabLab')+'</p></section>'+
      '<div class="start">'+button('welcome','speaker',L('听欢迎词','Welcome'),'blue')+
      button('listen','mic',L('语音提问','Ask by voice'),'yellow')+button('menu','menu',L('更多','More'))+'</div>');
    view.querySelector('[data-action=menu]').setAttribute('aria-haspopup','dialog');
  }
  function welcome(autoplay=true){
    endAuto();cleanup();tour=-1;
    const greeting=L('欢迎来到<br>宁波诺丁汉大学 FabLab！','Welcome to<br>UNNC FabLab!');
    render('welcome','<section class="hello"><div class="helloCopy"><h1>'+greeting+'</h1><p>'+
      L('我是你的向导诺丁鸭。<br>点击「下一步」，选择参观区域。','I’m DUCKO, your guide. Tap “Next” and choose an area to explore with me.')+
      '</p></div><img alt="" src="ducko.png"></section>'+
      '<div class="welcomeBar"><button id="greetingAudio" data-action="greetingAudio"></button>'+
      '<button class="blue" data-action="guide">'+L('下一步','Next')+icon('next')+'</button></div>');
    const clip=audio=new Audio();
    const key='audio/welcome-'+lang+'.mp3';
    clip.src=window.KIOSK_FILES?.[key]||key;
    clip.volume=prefs.volume;clip.playbackRate=prefs.rate;
    function update(){
      if(audio!==clip)return;
      const playing=!clip.paused&&!clip.ended;
      $('greetingAudio').innerHTML=playing?icon('pause')+L('暂停','Pause'):
        clip.ended?icon('again')+L('重听欢迎词','Replay welcome'):icon('speaker')+L('听欢迎词','Play welcome');
      resetIdle();
    }
    for(const e of ['play','pause','ended','error'])clip.addEventListener(e,update);
    update();if(autoplay)playGreeting();
  }
  function playGreeting(){
    const clip=audio;
    if(!clip.paused&&!clip.ended){clip.pause();return}
    if(clip.ended)clip.currentTime=0;
    clip.play().catch(()=>{if(clip===audio)toast(L('请点播放，或直接点击「下一步」。','Tap Play or continue with Next.'))});
  }
  function questions(){
    endAuto();cleanup();tour=-1;
    const list=groups[group].map(([id,cn,en])=>'<button data-entry="'+id+'">'+L(cn,en)+icon('next')+'</button>').join('');
    render('ask','<div class="row"><h1>'+L('你想了解什么？','What would you like to know?')+
      '</h1><small>'+L('常见问题','FAQs')+'  '+(group+1)+' / '+groups.length+'</small></div>'+
      '<div class="questionSet">'+list+'</div><div class="toolbar">'+
      button('more','again',L('换一组','More questions'))+
      button('guide','map',L('分区导览','Explore'))+
      button('listen','mic',L('语音提问','Ask by voice'),'yellow')+'</div>');
  }
  function showModal(title){
    $('sheetBack').hidden=true;
    $('modalTitle').textContent=title;
    $('close').innerHTML=icon('close');$('close').setAttribute('aria-label',L('关闭','Close'));
    const sheet=$('sheet');sheet.replaceChildren();
    modal.showModal();resetIdle();
    return sheet;
  }
  function paragraph(parent,text,cls=''){
    const p=document.createElement('p');p.className=cls;p.textContent=text;parent.append(p);return p;
  }
  function typeQuestion(value=''){
    pauseActivity();
    const sheet=showModal(L('打字提问','Type a question'));
    sheet.innerHTML='<form><input required type="text" maxlength="200" enterkeyhint="send" autocomplete="off" aria-labelledby="modalTitle"><button class="blue">'+L('提问','Ask')+'</button></form>';
    const input=sheet.querySelector('input');
    input.value=value;
    input.placeholder=L('例如，材料墙上都有什么？','What does CMF stand for?');
    paragraph(sheet,L('先查本地知识库。未收录的问答留在本机供改进，最长 30 天。联网前会征求同意，请勿输入个人信息。','We check the local guide first. Unanswered questions and replies stay on this device for review for up to 30 days. We ask before searching online. Avoid personal details.'),'hint');
    sheet.querySelector('form').onsubmit=e=>{e.preventDefault();if(input.value.trim()){remember(!$('sheetBack').hidden);ask(input.value.trim())}};
    input.focus();
  }
  // Map short spoken variants to the original bilingual guide clips.
  const spokenForms={
    lab_team:[['实验室团队','介绍一下实验室团队','实验室负责人是谁','谁负责实验室','实验室有哪些老师','谁负责这个实验室','谁是实验室负责人','请介绍一下团队'],['The lab team','Who is in charge of the lab','Who runs this lab','Who leads the lab','Tell me about the lab team']],
    fab_overview:[['这里是干嘛的','能介绍一下这个实验室吗','带我了解一下实验室','这是什么地方','你们实验室是干嘛的'],['What is this place','What do you do in this lab']],
    fabrication_tech:[['有哪些设备可以用','这里能做点什么','有什么机器可以用','你们能做什么东西','这里都能做些什么'],['What machines are here','What can I build here']],
    visit_rules:[['参观要注意啥','我能自己操作吗','能不能碰这里的设备','能动手试试吗'],['Can I touch the machines','Can I use the equipment on my own']],
    cmf_wall_intro:[['这面材料墙是干嘛的','看看材料墙','带我看看材料墙','墙上展示的是什么','材料墙上都有什么'],['Tell me about this wall','Show me the materials wall']],
    cmf_definition:[['什么叫CMF','CMF是啥意思','CMF三个字母是什么意思','颜色材料和表面处理是什么意思'],['What do the letters CMF mean']],
    cmf_material_categories:[['墙上都有什么材料','墙上有哪些材料','展板上的材料分几类'],['Which materials are on the wall']],
    cmf_additive_materials:[['三维打印能用哪些材料','3D打印可以用什么材料','3D打印用什么材料'],['What materials can I print with']],
    cmf_abs_vs_tpu:[['ABS跟TPU有啥不一样','ABS和TPU哪个软'],['Which is softer ABS or TPU']],
    cmf_lighting_metamerism:[['怎么换个灯颜色就变了','为什么灯光变了颜色也变了'],['Why does the colour change under different lights']],
    cmf_print_layer_lines:[['打印出来为什么有一条一条的纹路','3D打印为什么会有层纹'],['Why are there lines on my print']],
    cmf_screen_vs_sample:[['为什么实物跟屏幕颜色不一样','实物和电脑上的颜色怎么不一样'],['Why does it look different on screen']],
    research:[['你们平时研究什么','这个实验室主要做什么研究'],['What are you researching']],
    abilities:[['诺丁鸭你会干什么','你能帮我什么忙'],['What can you help me with']]
  };
  for(const [id,pair] of Object.entries(spokenForms)){
    const row=lookup.get(id);
    if(!row)continue;
    for(const [i,key] of ['zh','en'].entries()){
      row.questions[key]=[...new Set([...row.questions[key],...pair[i]])];
    }
  }
  function spokenQuery(text){
    const q=DuckoDialogueEngine.normalize(text);
    return q.replace(/^(?:你好)?(?:诺丁鸭|诺丁呀|诺丁丫|小鸭子|heyducko)(?=.{3})/,'')
      .replace(/^(?:请问一下|麻烦你|我想问一下|你能不能|我想知道|请问|能不能帮我|canyoupleasetellme|couldyouplease)(?=.{3})/,'')
      .replace(/(?:西艾姆艾弗|西爱慕艾弗|西艾母艾弗|西恩艾弗|西m弗|c艾姆f|cmaf)/g,'cmf')
      .replace(/(?:三弟|三低|三地|三d|3滴)(?=打印)/g,'3d')
      .replace(/(?:发布实验室|法布实验室|fab拉布)/g,'fablab')
      .replace(/(?:理工学园|理工学苑)/g,'理工学院')
      .replace(/universityofnottinghamatningbochina$/,'universityofnottinghamningbochina')
      .replace(/(?:谢谢你|谢谢|呀|啊|呢)$/,'');
  }
  function guideMatch(text){
    const engine=DuckoDialogueEngine,ctx={entries,lastId:last};
    const original=engine.route(text,lang,ctx);
    if(original.id!=='unknown'||engine.isRestricted(text)||DuckoGapLog.sensitive(text))return original;
    const q=spokenQuery(text);
    const retry=engine.route(q,lang,ctx);
    if(retry.id!=='unknown')return retry;
    const follow=(id)=>lookup.has(id)?{action:'answer',id}:original;
    if(last.startsWith('cmf_')){
      if(/^(那|那么)?(它)?(有什么用|为什么重要|为什么这么重要|whydoesitmatter)$/.test(q))return follow('cmf_why_matters');
      if(/^(那|那么)?(按材料|材料|有哪些材料|材料怎么分|whataboutmaterials)$/.test(q))return follow('cmf_material_categories');
      if(/^(那|那么)?(按工艺|工艺|有哪些工艺|whataboutprocesses)$/.test(q))return follow('cmf_fabrication_methods');
    }
    if(['fab_overview','fabrication_tech','research'].includes(last)){
      if(/^(那)?(设备|机器|能做什么|能做些什么|whatabouttheequipment)$/.test(q))return follow('fabrication_tech');
      if(/^(那)?(材料墙|看看墙|thewall)$/.test(q))return follow('cmf_wall_intro');
    }
    return original;
  }
  let recentFaculty=null;

  // Faculty search stays on the device. Only cite records in the shipped snapshot.
  let facultyLoad;
  function loadFaculty(){
    if(window.KIOSK_FACULTY)return Promise.resolve(window.KIOSK_FACULTY);
    return facultyLoad ||= fetch('./faculty-data.json',{signal:AbortSignal.timeout?.(6000)})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .catch(()=>{facultyLoad=null;return []});
  }
  function facultyAnswer(text,rows){
    const clean=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    const q=clean(text).replace(/理工学苑|理工学园/g,'理工学院').replace(/宁波诺丁汉大学|宁诺|请问|能不能|可以|帮我|介绍一下|介绍下|讲讲|说说|我想了解|我想知道|告诉我|一下|呢$|吗$/g,'');
    if(!q||!rows.length||q.length>110)return;
    if(/学费|分数线|招生人数|录取率|报名时间|截止日期|实时|私人|联系电话|邮箱/.test(q))return;
    const find=t=>rows.find(r=>r.标题===t);
    const cite=(r,a)=>r&&a?{r,a}:null;
    const lines=r=>r.正文.split('\n').map(s=>s.trim()).filter(Boolean);
    const brief=(r,body=r?.正文)=>{
      if(!body)return;
      const parts=body.split(/[\n]|(?<=[。！？])/).map(x=>x.trim()).filter(x=>x.length>=12&&x!==r.标题&&!/https?:|@/.test(x));
      if(!parts.length)return;
      const a=parts[0]+(parts[0].length<52&&parts[1]?' '+parts[1]:'');
      return cite(r,a.length>165?a.slice(0,160)+'…':a);
    };
    const query=q.replace(/理工学院|本学院|学院的|贵院/g,'').replace(/^学院/,'').replace(/^的/,'').replace(/^(都|一共|总共)/,'').replace(/哪些个/g,'哪些');
    if(/^(理工学院|学院)(介绍|简介|概况|是什么)?$/.test(q)||q==='介绍理工学院')return brief(find('关于学院'));
    if(/^(谁是)?(理工学院|学院)?的?院长(是谁|叫什么名字|叫什么)?$/.test(q)){
      const r=find('师资力量');
      if(r&&lines(r)[0]==='院长')return cite(r,'根据学院师资页面，理工学院院长是'+lines(r)[1]+'。');
    }
    const list=(t,name)=>{const r=find(t);if(r)return cite(r,'学院资料中列出的'+name+'有'+lines(r).join('、')+'。')};
    if(/^(有|设有|开设了|包括)?(哪些|几个|多少个?)?(系|院系|部门|研究中心|科研中心)(有哪些|有几个|有多少个?)?$/.test(query))
      return /中心/.test(query)?list('研究中心','研究中心'):list('院系设置','院系');
    if(/^(科研实力|科研平台|科研情况|研究方向|科研方向|有哪些科研平台)$/.test(query))return brief(find(query.includes('平台')?'科研平台':'科研实力'));
    const masters=/硕士|研究生|硕博/.test(q);
    const courses=rows.filter(r=>r.类别===(masters?'硕士专业':'本科专业'));
    const course=courses.sort((a,b)=>b.标题.length-a.标题.length).find(r=>query.includes(r.标题));
    if(course&&!/新闻|活动|研究中心|系主任/.test(query)){
      const l=lines(course),field=k=>l.includes(k)?l[l.indexOf(k)+1]:'';
      const key=/几年|多久|时长/.test(q)?'学习时长':/入学/.test(q)?'入学时间':/哪个系|院系/.test(q)?'院系':/学制/.test(q)?'学制':'';
      if(key&&field(key))return cite(course,course.标题+course.类别+'的'+key+'为'+field(key)+'。');
      if(/学费|分数|录取|排名|奖学金|电话|邮箱|申请|工资|住宿|薪资|学分|毕业率|通过率|截止|负责人|老师|地址|学术要求|考试/.test(q))return;
      const rest=query.replace(course.标题,'').replace(/本科|硕士|研究生|专业|的|介绍|简介|学什么|怎么样|是什么|课程|有什么特色|有哪些|培养目标|主要|学习什么|主要学什么/g,'');
      if(rest && !query.includes(course.标题+'系'))return;
      if((!query.includes(course.标题+'系')&&course.标题.length>2) || query===course.标题 || query.includes(course.标题+'专业')){
        const desc=course.正文.split(/专业简介|关于课程/)[1];
        return desc?brief(course,desc):cite(course,course.标题+'，'+['学位','学习时长','入学时间','院系'].filter(field).map(k=>k+'为'+field(k)).join('，')+'。');
      }
    }
    if(/^(有|设有|开设了?|提供|都|的|哪些|什么|几个|多少个?|本科|研究生|授课型|硕士|专业|项目|课程|方向)+$/.test(query)&&/专业|本科|硕士|研究生/.test(query)){
      return cite(find(masters?'硕博项目':'本科专业'),'资料中收录了'+courses.length+'个'+(masters?'授课型硕士':'本科')+'专业，包括'+courses.map(r=>r.标题).join('、')+'。');
    }
    const topic=query.replace(/有哪些|有没有|最近|近期|最新|相关|关于|是什么|什么时候|有什么|怎么介绍|介绍|怎么样|情况|新闻|活动|的/g,'');
    const kind=query.includes('新闻')?'新闻':query.includes('活动')?'活动':'';
    if(kind){
      const r=rows.find(r=>r.类别===kind&&clean(r.标题+r.正文).includes(topic));
      if(r)return cite(r,'资料中收录的'+kind+'，'+r.日期+'，'+r.标题+'。');
      return;
    }
    if(topic.length<3||/多少钱|在哪|电话|邮箱|什么时候|排名|学费|录取|分数/.test(topic))return;
    const r=rows.find(x=>clean(x.标题)===topic)||rows.find(x=>clean(x.标题).includes(topic));
    if(r)return brief(r);
    if(topic.length>=4 && /学院|实验室|材料|设计|工程|研究|科学|计算机|新闻|活动/.test(q)){
      for(const x of rows){
        const line=x.正文.split(/[\n。！？]/).find(s=>s.length>=12&&s.length<160&&clean(s).includes(topic)&&!/@|https?:/.test(s));
        if(line)return cite(x,line+'。');
      }
    }
  }
  function showFacultyAnswer(text,{r,a},source,speed=prefs.rate){
    recentFaculty={text,result:{r,a},at:Date.now()};
    cleanup();last='';lastQuestion=text;
    render('gap','<div class="gap-head"><h1>'+L('理工学院资料','Faculty archive')+'</h1></div>'+
      '<section class="gap-body" aria-live="polite"></section><div class="toolbar">'+
      '<button id="readFaculty"></button>'+button('edit','type',L('修改问题','Edit'))+
      button('listen','mic',L('继续提问','Ask again'),'yellow')+'</div>');
    const body=view.querySelector('.gap-body'),read=$('readFaculty');
    paragraph(body,text,'gap-query');
    paragraph(body,a);
    const link=document.createElement('a');
    link.href=r.原文链接;link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='来源 · '+(r.日期||r.采集日期||'')+' '+r.标题+' ↗';body.append(link);
    const note=paragraph(body,'','gap-detail');
    read.disabled=true;
    read.textContent='准备语音…';
    const version=generation;
    const active=()=>generation===version&&read.isConnected;
    function textOnly(message='这条资料暂未配孙老师的音频，请阅读上方文字。'){
      if(!active())return;
      endAuto();read.disabled=true;read.textContent='仅文字';
      note.textContent=message;
    }
    async function prepare(){
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a));
      if(!active())return;
      const id=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
      const published=window.DUCKO_FACULTY_AUDIO?.[id];
      if(!published&&!DuckoVoice.config()?.voice)return textOnly();
      const track=audio=published?new Audio():DuckoVoice.track({faculty:id});
      if(published){
        const path='audio/faculty/'+id+'.mp3';
        track.src=window.KIOSK_FILES?.[path]||path;
      }
      track.volume=prefs.volume;track.playbackRate=speed;
      read.disabled=false;
      function update(){
        if(audio!==track||!active())return;
        if(track.error)return textOnly(track.httpStatus===429?'未找到孙老师的缓存或合成额度已用完，请看文字。':'孙老师的语音暂不可用，请看文字。');
        read.textContent=track.ended?'重听':track.paused?'播放':'暂停';
        note.textContent=track.live&&!track.paused&&!track.ended&&!track.bufferedSeconds?
          '正在准备孙老师的语音…':'孙老师授权的 AI 合成音色';
        resetIdle();
      }
      function start(){
        track.play().catch(()=>{if(active()&&audio===track&&!track.error){endAuto();update();note.textContent='请点播放，收听孙老师的讲解。'}});
        if(track.live)track.loadLive();
      }
      read.onclick=()=>{
        clearTimeout(relisten);
        if(track.paused||track.ended)start();else track.pause();
      };
      for(const event of ['playing','play','pause','ended','error'])track.addEventListener(event,update);
      track.addEventListener('ended',()=>{
        if(active()&&audio===track&&autoUntil>Date.now())
          relisten=setTimeout(()=>{if(active()&&!modal.open&&!document.hidden&&autoUntil>Date.now())listen()},480);
      });
      update();
      if(!modal.open&&!document.hidden)start();
    }
    prepare().catch(()=>textOnly());
  }
  async function ask(text,source='typed'){

    const q=spokenQuery(text);
    const previous=recentFaculty && Date.now()-recentFaculty.at<90000 && !last ? recentFaculty : null;
    if(previous && lang==='zh' && /^(再说一遍|再来一次|再讲一遍|重复一遍|重听|慢一点|慢点说)$/.test(q)){
      return showFacultyAnswer(previous.text,previous.result,'voice',q.startsWith('慢') ? 0.8 : prefs.rate);
    }
    const match=guideMatch(text);
    if(match.action==='stop'||match.action==='empty') return questions();
    if(match.end)endAuto();
    if(match.tour)return startTour(0);
    tour=-1;
    const id=match.id||'unknown';
    if(lang==='zh' && source!=='self-test' && !match.end && !match.repeat &&
       (id==='unknown'||/理工学院|理工学园|理工学苑/.test(text)) &&
       !DuckoGapLog.sensitive(text) && !DuckoDialogueEngine.isRestricted(text)){
      const token=generation;
      let answer;
      const data=await loadFaculty().catch(()=>[]);
      const course=previous?.result.r;
      let subject=q;
      if(course && /^(本科专业|硕士专业)$/.test(course.类别) &&
         /^(那|那么)?(它|这个专业)?(要|需要)?(读几年|学几年|几年|学多久|学制是什么|什么时候入学|属于哪个系|在哪个系)$/.test(q)){
        subject=course.类别+course.标题+q;
      }
      if(data.length)answer=facultyAnswer(subject,data);
      if(token!==generation||document.hidden)return;
      if(answer)return showFacultyAnswer(text,answer,source);
      recentFaculty=null;
    }
    if(source!=='self-test'&&(id==='unknown'||!lookup.has(id)||DuckoGapLog.sensitive(text))){
      const topic=lookup.get(last)?.title[lang]||'';
      endAuto();cleanup();last='';
      lastQuestion=DuckoGapLog.sensitive(text)?'':text;
      render('gap','');
      if(source==='voice'&&lookup.has('unknown')&&!lookup.get('unknown').audio[lang].live){
        const key=lookup.get('unknown').audio[lang].guide;
        const notice=audio=new Audio(window.KIOSK_FILES?.[key]||key);
        notice.volume=prefs.volume;notice.playbackRate=prefs.rate;
        notice.play().catch(()=>{});
      }
      closeGap=DuckoWebHelp.start({view,text,language:lang,input:source,topic,L,button,goBack,resetIdle,pauseActivity,playWeb});
      return;
    }
    lastQuestion=text;
    sessionEvent(source,id);
    player(id,match.rate||prefs.rate,{question:text,converse:source==='voice'&&!match.end});
  }
  function titleFor(entry){
    if(entry.id==='fab_overview')return L('实验室介绍','Lab introduction');
    if(entry.id==='cmf_wall_narration')return L('CMF 材料墙','CMF wall');
    return entry.title[lang];
  }
  function transcript(){
    pauseActivity();
    const entry=lookup.get(last);
    const sheet=showModal(titleFor(entry));
    if(lastQuestion)paragraph(sheet,L('提问　','Question  ')+lastQuestion,'hint');
    paragraph(sheet,entry.answer[lang]);
    const sources=entry.sources.map(x=>x.title).join(' · ');
    paragraph(sheet,L('本地知识库 · 参考资料','Local guide · Sources')+'  '+sources,'source');
    if(entry.duration?.[lang]||entry.audio[lang].live)
      paragraph(sheet,L('讲解采用经授权的 AI 合成音色。','Narration uses an authorised AI-generated voice.'),'hint');
  }
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function fitCaption(){
    const c=$('caption');if(!c) return;
    c.style.fontSize='';
    let size=parseFloat(getComputedStyle(c).fontSize);
    while(c.offsetHeight>c.parentElement.clientHeight-2 && size>18)c.style.fontSize=(--size)+'px';
  }
  function refreshPlayer(a){
    if(a!==audio)return;
    const entry=lookup.get(last);
    const t=a.currentTime,total=Number.isFinite(a.duration)?a.duration:entry.duration?.[lang];
    const cues=a.live?[{t:0,text:entry.answer[lang]}]:window.KIOSK_CAPTIONS[last][lang];
    let n=0;
    while(n+1<cues.length&&cues[n+1].t<=t)n++;
    if($('caption').textContent!==cues[n].text){$('caption').textContent=cues[n].text;fitCaption()}
    $('elapsed').style.width=(total?Math.min(100,100*t/total):0)+'%';
    $('clock').textContent=clock(t)+' / '+(total?clock(total):'–:––');
    const state=a.error?'error':a.ended?'ended':a.paused?'paused':a.live&&!a.bufferedSeconds?'loading':'playing';
    if($('playState').dataset.status===state)return;
    $('playState').dataset.status=state;
    $('playState').textContent={
      error:L('音频不可用','Audio unavailable'),ended:L('讲解结束','Finished'),
      paused:L('已暂停','Paused'),playing:autoUntil?L('连续对话中','Continuous'):L('本地知识库','Local guide')
    }[state];
    if(a.live){
      if(state==='error'){
        endAuto();a.pause();
        $('playState').textContent=a.httpStatus===429?L('合成额度已用完','Limit reached'):L('语音未完成，请看文字','Audio unavailable. Read the text.');
        $('play').disabled=true;$('play').innerHTML=icon('speaker')+L('暂无语音','No audio');
        return;
      }
      if(state==='loading')$('playState').textContent=L('正在准备声音…','Preparing audio…');
      if(state==='playing')$('playState').textContent=a.mode==='cache'?L('本地语音缓存','Cached voice'):L('实时合成 · 孙老师','Live AI voice');
    }
    $('play').innerHTML=['playing','loading'].includes(state)?icon('pause')+L('暂停','Pause'):
      state==='ended'?icon('again')+L('重播','Replay'):icon('play')+L('播放','Play');
    resetIdle();
  }
  function play(a){
    if(a.ended)a.currentTime=0;
    a.play().catch(()=>{if(a===audio){refreshPlayer(a);toast(L('请点播放，或查看讲解全文。','Tap Play or read the full text.'))}});
    if(a.live)a.loadLive();
  }
  function playWeb(ticket,button){
    if(audio){audio.pause();if(audio.live)audio.destroy()}
    const a=audio=DuckoVoice.track({ticket});
    a.volume=prefs.volume;a.playbackRate=prefs.rate;
    let previous;
    function update(){
      if(audio!==a)return;
      const state=a.error?'error':a.ended?'ended':a.paused?'paused':!a.bufferedSeconds?'loading':'playing';
      if(state===previous)return;
      previous=state;resetIdle();
      if(a.error){a.pause();button.disabled=true}
      button.dataset.status=state;
      button.textContent={
        error:a.httpStatus===429?L('合成额度已用完，请看文字','Limit reached · read below'):L('播报不可用，请看文字','Audio unavailable · read below'),
        ended:L('重听网页结果','Replay web result'),paused:L('播放网页结果','Play web result'),
        loading:L('正在准备声音…','Preparing audio…'),playing:L('暂停播报','Pause narration')
      }[state];
    }
    function start(){
      a.play().catch(update);
      a.loadLive();
    }
    button.onclick=()=>a.paused?start():a.pause();
    for(const e of ['timeupdate','playing','play','pause','ended','error'])a.addEventListener(e,update);
    start();
  }
  function player(id,rate=prefs.rate,{question='',converse=false,station=-1,autoplay=true}={}){
    if(!converse)endAuto();
    cleanup();recentFaculty=null;last=id;tour=station;lastQuestion=question;
    sessionEvent('play',id);
    const entry=lookup.get(id),cmf=id.startsWith('cmf_');
    const rev=entry.audio[lang].live;
    const textOnly=!rev&&!entry.duration?.[lang];
    if(textOnly)endAuto();
    if(cmf&&(group===0||group===4))group=1;
    if(!cmf&&group!==4)group=0;
    const supplementary=tour>=0?
      button(tour>0?'prev':'guide','',tour>0?L('上一站','Previous'):L('分区','Areas'))+
      button(tour===2?'end':'next','',tour===2?L('结束参观','End tour'):L('下一站','Next stop'),'yellow'):
      button('ask','chat',L('常见问题','FAQs'))+button('listen','mic',L('语音追问','Ask more'),'yellow');
    render('player','<div class="playerTop"><h1></h1>'+button('transcript','text',L('看全文','Full text'))+
      '</div><section class="media"><div class="speech"><div class="portrait"><img alt="" src="ducko.png"></div><p id="caption" aria-live="polite"></p></div>'+
      '<div class="meter"><span id="playState"></span><div class="rail"><i id="elapsed"></i></div><span id="clock"></span></div></section>'+
      '<div class="toolbar"><button data-action="play" id="play" class="blue"></button>'+
      button('stop','stop',L('停止','Stop'))+
      supplementary+'</div>');
    const heading=view.querySelector('h1');
    heading.textContent=tour>=0?(tour+1)+' / 3　'+L(...Guide.labels[tour]):titleFor(entry);
    if(question){
      const edit=document.createElement('button');
      edit.dataset.action='edit';edit.className='heard';
      const line=document.createElement('span');
      line.textContent=(converse?L('我听到的　','I heard  '):'')+question;
      edit.title=L('点击修正提问','Tap to correct the question');
      edit.append(line);
      heading.replaceWith(edit);
    }
    if(textOnly){
      view.querySelector('.speech').classList.add('live-answer');
      $('caption').textContent=entry.answer[lang];
      view.querySelector('.meter').textContent=L('本地知识库 · 暂无配音','Local guide · Text only');
      view.querySelector('.toolbar').innerHTML=button('guide','map',L('分区导览','Explore'))+
        button('type','edit',L('文字提问','Type'))+supplementary;
      fitCaption();
      return;
    }
    const a=audio=rev?DuckoVoice.track({id,language:lang,revision:rev}):new Audio();
    a.volume=prefs.volume;
    if(rev)view.querySelector('.speech').classList.add('live-answer');
    a.addEventListener('ended',()=>{
      if(a!==audio||!converse||!autoUntil)return;
      relisten=setTimeout(()=>{if(audio===a&&a.ended&&!document.hidden&&!modal.open&&autoUntil>Date.now())listen()},480);
    });
    a.preload='auto';
    for(const e of ['timeupdate','play','pause','playing','loadedmetadata','ended','error'])a.addEventListener(e,()=>refreshPlayer(a));
    const url=entry.audio[lang].guide;
    if(!rev)a.src=window.KIOSK_FILES?.[url]||url;
    a.playbackRate=rate;
    refreshPlayer(a);if(autoplay)play(a);
  }
  function clearVisitor(){
    recentFaculty=null;
    lastQuestion='';
  }
  function endAuto(){
    autoUntil=0;clearTimeout(relisten);clearInterval(autoTimer);
    updateLoop();
  }
  function updateLoop(){
    const b=$('autoBtn');if(!b)return;
    const active=autoUntil>Date.now();
    b.setAttribute('aria-pressed',String(active));
    b.textContent=active?L('结束连续','End loop')+' '+Math.ceil((autoUntil-Date.now())/1000)+'s':L('连续对话','Continuous');
  }
  function toggleLoop(){
    if(autoUntil){endAuto();return}
    autoUntil=Date.now()+120000;
    autoTimer=setInterval(()=>{
      if(Date.now()<autoUntil)return updateLoop();
      endAuto();if(page==='listen')questions();
      toast(L('两分钟连续对话已结束。','The two-minute conversation has ended.'));
    },500);
    updateLoop();
    toast(L('连续对话已开启，回答结束后自动收音。','The mic will reopen after each answer.'));
  }
  function pauseActivity(){
    endAuto();
    if(page==='listen')questions();
    if(audio&&!audio.paused)audio.pause();
  }
  function recover(e){
    endAuto();recording='';
    const messages={
      NotAllowedError:L('请在浏览器的站点权限里允许麦克风，再点重试。','Allow microphone access in your browser and try again.'),
      NotFoundError:L('未找到麦克风，请接上设备或检查输入设置。','Check the selected microphone or connect a device.'),
      NotReadableError:L('麦克风可能正被其他应用占用，请关闭后重试。','The microphone may be busy. Close other audio apps and retry.'),
      OverconstrainedError:L('选定的麦克风不可用，请改回系统默认。','Switch back to the default microphone.'),
      NotSupportedError:L('此窗口无法使用麦克风。请在 Chrome 或 Edge 打开「预览胸屏和麦克风」本机版或 HTTPS 版。','Open the local preview or HTTPS app in Chrome or Edge to use the microphone.'),
      NoSpeech:L('靠近麦克风，试着说“介绍一下实验室”。','Move closer and say “Tell me about the lab”.'),
      PrepareFailed:L('请检查本地模型文件是否齐全。网页首次加载需要联网，稍后可以重试。','Check the speech model files. A first web visit requires a connection. Try again.')
    };
    const name=/No speech|too short/i.test(e.message)?'NoSpeech':e.name;
    const title=name==='NoSpeech'?L('我没听清','I didn’t catch that'):L('语音暂时不可用','Speech unavailable');
    const hint=messages[name]||L('语音识别未完成。请重试或检查语音设置。','Try again or check the microphone settings.');
    sessionEvent('speech_error',name);
    render('retry','<section class="listen" role="status">'+icon('mic')+'<h1>'+title+'</h1><p>'+hint+'</p></section>'+
      '<div class="toolbar">'+button('settings','gear',L('语音设置','Settings'))+button('ask','chat',L('常见问题','FAQs'))+
      button('listen','mic',L('重试语音','Try again'),'yellow')+'</div>');
  }
  async function listen(){
    if(lang==='zh')loadFaculty().catch(()=>{});
    cleanup();tour=-1;const version=generation;
    const example=last.startsWith('cmf_')?L('试试说「按工艺」','Try “What about processes?”'):
      L('试试问「理工学院有哪些专业」','Try “Tell me about this wall”');
    const states={
      loading:[L('准备语音识别…','Preparing speech…'),L('正在启动本地识别，请稍候。','Starting local speech recognition…')],
      permission:[L('请允许使用麦克风','Allow microphone access'),L('请在浏览器提示中选择允许。','Choose Allow in the browser prompt.')],
      listening:[example,L('未收录问答留在本机最多 30 天。请勿透露个人信息。','Missed Q&A stays here for up to 30 days. Avoid personal details.')],
      recognizing:[L('正在识别问题…','Recognising speech…'),L('语音在设备上处理。','Processing speech on this device.')]
    };
    const onProgress=info=>{if(version===generation&&recording==='loading'&&$('micHint')&&info.message)$('micHint').textContent=info.message};
    const onLevel=(level,time)=>{
      if(version!==generation||!$('bars'))return;
      $('bars').style.setProperty('--level',level.toFixed(2));
      $('micTime').textContent=Math.max(0,15-Math.floor(time))+' s';
    };
    try{
      const result=await mic.start(lang,status=>{
        if(version!==generation)return;
        recording=status;
        const [title,hint]=states[status], active=status==='listening';
        const bars='<div class="levels"><span id="bars" aria-hidden="true">'+
          [4,9,6,14,23,18,30,19,28,15,8,12,5].map(h=>'<i style="--n:'+h+'"></i>').join('')+'</span><span id="micTime">15 s</span></div>';
        render('listen','<section class="listen '+(active?'active':'')+'" role="status">'+icon('mic')+'<h1>'+title+'</h1><p id="micHint">'+hint+'</p>'+(active?bars:'')+'</section>'+
          '<div class="toolbar">'+button('ask','chat',L('常见问题','FAQs'))+
          '<button id="autoBtn" data-action="auto"></button>'+
          (active?button('finish','check',L('说完了','Done'),'yellow'):button('end','close',L('取消','Cancel')))+
          '</div>');
        updateLoop();
      },{...prefs,onLevel,onProgress});
      if(version===generation)ask(result,'voice');
    }catch(e){
      if(version!==generation)return;
      if(e.name==='AbortError')return questions();
      recover(recording==='loading'?{name:'PrepareFailed'}:e);
    }
  }
  function startTour(index){
    if(index<0||index>=Guide.points.length)return home();
    player(Guide.points[index],prefs.rate,{station:index});
  }
  function showZones(index=-1,part=-1){
    endAuto();cleanup();tour=-1;zone=index;topic=part;
    Guide.panel({L,button,render,zone,topic});
  }
  function voices(){
    endAuto();cleanup();tour=-1;clearVisitor();
    render('studio','');
    studio.open({view,lang,toast,home,...prefs});
  }
  function checkLeave(){
    return page!=='studio'||!studio.hasDraft()||confirm(L('离开将清除当前录音草稿。确定离开吗？','Leaving clears your current recordings. Leave now?'));
  }
  function menu(){
    if(page==='studio'){if(!checkLeave())return;home()}
    pauseActivity();
    const sheet=showModal(L('更多功能','More options'));
    sheet.innerHTML='<div class="utility mainMenu">'+
      button('guide','map',L('分区导览','Explore'))+
      button('tour','play',L('三站讲解','Guided tour'))+
      button('cmf','layers',L('CMF 材料墙','CMF wall'))+
      button('ask','chat',L('常见问题','FAQs'))+
      button('type','type',L('文字提问','Type instead'))+
      button('settings','gear',L('语音设置','Settings'))+
      button('faculty','campus',L('理工学院资料','Faculty (ZH)'))+
      button('studio','wave',L('切换音色试听','Try voices'))+'</div>';
  }
  function settings(){
    pauseActivity();
    const sheet=showModal(L('语音设置','Voice settings'));
    sheet.innerHTML='<div class="preferences"><label>'+L('音量','Volume')+'<input type="range" id="volume" min="0" max="1" step=".05" value="'+prefs.volume+'"></label>'+
      '<label>'+L('语速','Speed')+'<select id="speed"><option value="0.85">0.85×</option><option value="1">1×</option><option value="1.15">1.15×</option></select></label>'+
      '<label>'+L('麦克风','Microphone')+'<select id="device"><option value="">'+L('系统默认','System default')+'</option></select></label></div>'+
      '<div class="utility">'+button('preload','mic',L('准备当前语音','Load speech'))+
      button('test','play',L('示例自检','Test speech'))+
      button('follow','chat',L('自检追问','Test follow-up'))+
      button('stats','text',L('导出统计','Export stats'))+
      button('measure','expand',L('尺寸检查','Screen size'))+'</div>';
    paragraph(sheet,DuckoVoice.config()?.webVoice?
      L('实时语音已开启。优先播放已有录音。联网结果经同意后先声明来源，再用孙老师的 AI 音色朗读。','Live voice is on. Existing clips are preferred. Online results are introduced as web content before narration.'):
      L('问答只使用孙老师授权的合成音色。未配音的资料显示文字。互联网搜索仅显示文字与来源。提问后停顿约 1.4 秒，或点「说完了」。自检使用中文示例，不开启麦克风。','Answers use only the authorised Sun voice. Unvoiced entries are text only. Web results are shown as text with sources. Pause for 1.4 seconds or tap Done. Tests use Chinese samples without microphone access.'),'hint');
    sheet.insertAdjacentHTML('beforeend','<p class="hint">'+L('校园摄影','Campus photo')+' · <a href="https://commons.wikimedia.org/wiki/File%3ATrent_Building_%28TRENT%29_of_the_University_of_Nottingham_Ningbo_China%2C_photographed_outside_the_campus_across_Nottingham_Lake.jpg" target="_blank" rel="noopener noreferrer">Trent Building, UNNC — 源義信</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a> · Wikimedia Commons</p>');
    const device=$('device');
    $('speed').value=String(prefs.rate);
    $('speed').onchange=e=>{prefs.rate=Number(e.target.value);if(audio)audio.playbackRate=prefs.rate};
    $('volume').oninput=e=>{prefs.volume=Number(e.target.value);if(audio)audio.volume=prefs.volume};
    device.onchange=()=>prefs.deviceId=device.value;
    navigator.mediaDevices?.enumerateDevices?.().then(list=>{
      if($('device')!==device)return;
      list.filter(x=>x.kind==='audioinput'&&x.deviceId).forEach((x,i)=>device.add(new Option(x.label||L('输入 ','Input ')+(i+1),x.deviceId)));
      if([...device.options].some(x=>x.value===prefs.deviceId))device.value=prefs.deviceId;
    }).catch(()=>{});
  }
  function exportStats(){
    const url=URL.createObjectURL(new Blob([JSON.stringify({events:metrics,contains_audio:false,contains_transcript:false})],{type:'application/json'}));
    const a=document.createElement('a');a.download='ducko-kiosk-stats.json';a.href=url;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  async function selfTest(kind){
    endAuto();cleanup();const v=generation;
    const target=kind==='preload'?lang:'zh';
    const controller=new AbortController();testController=controller;
    recording='loading';
    render('listen','<section class="listen">'+icon('mic')+'<h1>'+L('准备本机语音','Preparing speech')+'</h1><p id="micHint"></p></section>'+button('end','close',L('取消','Cancel')));
    try{
      const engine=window.DuckoBrowserASR;
      await engine.prepare(target,x=>{if(v===generation)$('micHint').textContent=x.message},controller.signal);
      if(v!==generation)return;
      if(kind==='preload'){
        home();toast(L('中文语音已就绪，点击语音提问即可。','English is ready. Tap Ask by voice.'));return;
      }
      const file='audio/check/'+(kind==='test'?'question':'followup')+'.wav';
      const data=await (await fetch(window.KIOSK_FILES?.[file]||file,{signal:controller.signal})).arrayBuffer();
      const ctx=new OfflineAudioContext(1,16000,16000);
      const sample=await ctx.decodeAudioData(data);
      const result=await engine.transcribe(sample.getChannelData(0),target,controller.signal);
      if(v!==generation)return;
      lang=target;
      if(!result.text)throw new Error('No speech');
      ask(result.text,'self-test');
    }catch(e){if(v===generation)recover(e)}
    finally{if(testController===controller)testController=null}
  }
  let testController=null;
  function measurements(){
    if(page!=='home')home();
    const sheet=showModal(L('横屏尺寸检查','Landscape check'));
    const read=()=>{
      if(!modal.open)return;
      const size=b=>Math.round(b.getBoundingClientRect().height);
      const hot=size(view.querySelector('button')),small=size($('language'));
      const mm=n=>(n*devicePixelRatio*8.7*25.4/Math.hypot(1340,800)).toFixed(1);
      sheet.replaceChildren();
      paragraph(sheet,L('当前页面','Viewport')+'  '+innerWidth+' × '+innerHeight+' CSS px · DPR '+devicePixelRatio);
      paragraph(sheet,L('首页按钮高度','Main button')+'  '+hot+' px ≈ '+mm(hot)+' mm\n'+L('语言按钮高度','Language button')+'  '+small+' px ≈ '+mm(small)+' mm');
      paragraph(sheet,L('按 8.7 英寸、1340 × 800 原生分辨率估算。请在平板默认缩放下用直尺复核。','Estimated for an 8.7-inch 1340 × 800 panel. Check with a ruler at default zoom.'),'hint');
      sheet.insertAdjacentHTML('beforeend',button('review','text',L('未收录问答管理','Review missed Q&A')));
    };
    read();window.addEventListener('resize',read);modal.addEventListener('close',()=>window.removeEventListener('resize',read),{once:true});
  }
  const actions={
    faculty:()=>{
      if(!window.KIOSK_FACULTY_PAGE)return location.assign('./faculty.html?lang='+lang);
      const sheet=showModal(L('理工学院资料','Faculty (ZH)'));
      const frame=document.createElement('iframe');
      frame.title=$('modalTitle').textContent;
      frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
      frame.style.cssText='width:100%;height:62vh;border:0';
      frame.srcdoc=window.KIOSK_FACULTY_PAGE.replace('id="returnDuck"','id="returnDuck" hidden');
      sheet.append(frame);
    },
    review:()=>DuckoWebHelp.review({L,showModal,toast}),
    welcome:()=>welcome(),greetingAudio:playGreeting,menu,cmf:()=>player('cmf_wall_narration'),
    play:()=>{if(audio.paused)play(audio);else{audio.pause();refreshPlayer(audio)}},stop:home,
    ask:questions,more:()=>{group=(group+1)%groups.length;questions()},
    type:()=>typeQuestion(),edit:()=>typeQuestion(lastQuestion),listen,
    finish:()=>{if(recording==='listening')mic.finish()},transcript,
    auto:toggleLoop,end:home,studio:voices,settings,
    measure:measurements,stats:exportStats,guide:()=>showZones(),tour:()=>startTour(0),
    prev:()=>startTour(tour-1),next:()=>startTour(tour+1),
    preload:()=>selfTest('preload'),test:()=>selfTest('test'),follow:()=>selfTest('follow')
  };
  function runAction(e){
    const b=e.target.closest('button[data-entry],button[data-action]'); if(!b)return;
    const fromMenu=!!b.closest('.mainMenu');
    const action=b.dataset.action;
    if(b.dataset.entry||/^(welcome|zone[0-4]|topic[0-4]|guide|tour|ask|listen|cmf|studio|test|follow)$/.test(action))remember(fromMenu);
    if(modal.open)modal.close();
    if(b.dataset.entry){
      if(b.dataset.entry==='tour_start')return startTour(0);
      const entry=lookup.get(b.dataset.entry);
      return player(entry.id);
    }
    if(/^zone[0-4]$/.test(action))return showZones(Number(action.slice(-1)));
    if(/^topic[0-4]$/.test(action))return showZones(2,Number(action.slice(-1)));
    actions[action]?.();
    if(fromMenu&&modal.open){
      $('sheetBack').hidden=false;
      $('sheetBack').innerHTML=icon('back');
      $('sheetBack').setAttribute('aria-label',L('返回','Back'));
    }
  }
  view.addEventListener('click',runAction);
  $('sheet').addEventListener('click',runAction);
  $('home').onclick=()=>{if(checkLeave())home()};
  $('back').onclick=goBack;
  $('sheetBack').onclick=()=>{modal.close();menu()};
  $('menu').onclick=menu;
  $('language').onclick=()=>{
    lang=L('en','zh');endAuto();
    if(page==='player')player(last,prefs.rate,{station:tour});
    else if(page==='welcome')welcome();
    else if(page==='home')home();
    else if(page==='studio'){
      document.documentElement.lang=L('zh-CN','en');
      $('language').innerHTML=icon('globe')+L('English','中文');
      $('menu').innerHTML=icon('menu')+'<span>'+L('更多','Menu')+'</span>';
      $('menu').setAttribute('aria-label',L('更多功能','More options'));
      $('home').innerHTML=icon('home')+'<span>'+L('首页','Home')+'</span>';
      $('home').setAttribute('aria-label',L('首页','Home'));
      $('back').innerHTML=icon('back')+'<span>'+L('返回','Back')+'</span>';
      $('back').setAttribute('aria-label',L('返回','Back'));
      expandLabel();studio.setLanguage(lang);
    }else if(page==='zone'||page==='guide')showZones(zone,topic);
    else if(page==='listen'||page==='retry')listen();
    else questions();
  };
  $('expand').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{toast(L('请使用浏览器的全屏模式。','Use your browser’s full screen mode.'))}
  };
  $('close').onclick=()=>modal.close();
  modal.addEventListener('close',()=>{if(!modal.open)$('sheet').replaceChildren();resetIdle()});
  document.addEventListener('fullscreenchange',expandLabel);
  document.addEventListener('pointerdown',resetIdle);
  document.addEventListener('keydown',resetIdle);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){endAuto();audio?.pause();if(page==='listen')questions();if(modal.open)modal.close()}
  });
  window.addEventListener('resize',fitCaption);
  let timer;
  $('wordmark').onpointerdown=()=>{timer=setTimeout(measurements,1500)};
  for(const e of ['pointerup','pointercancel','pointerleave'])$('wordmark').addEventListener(e,()=>clearTimeout(timer));
  window.addEventListener('pagehide',()=>{endAuto();clearVisitor();cleanup()});
  window.addEventListener('pageshow',e=>{if(e.persisted)home()});
  if(new URLSearchParams(location.search).get('lang')==='en')lang='en';
  home();
  if(location.search.includes('measure=1'))measurements();
  if(new URLSearchParams(location.search).get('review')==='1')actions.review();
  if(!DuckoVoice.config() && location.protocol!=='file:' && window.isSecureContext && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>toast(L('离线缓存不可用，请保持联网。','Offline cache unavailable. Stay connected.')));
})();
