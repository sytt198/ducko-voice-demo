'use strict';
(() => {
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

  const points=['fab_overview','fabrication_tech','cmf_wall_narration'];
  const labels=[['实验室介绍','Lab introduction'],['数字制造技术','Digital fabrication'],['CMF 材料墙','CMF wall']];
  const photos=['lab.png','campus.jpg','cmf.png','welcome.png','ducko.png'];
  function tile(z,i,L){
    const file=photos[i],src=window.KIOSK_FILES?.[file]||file;
    return '<button class="destination '+z.id+'" data-action="zone'+i+'">'+
      '<picture><img alt="" draggable="false" src="'+src+'"></picture><span>'+L(...z.name)+
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></span></button>';
  }
  function panel({L,button,render,zone,topic}){
    const current=ZONES[zone];
    if(!current){
      render('guide','<div class="row"><h1>'+L('分区导览','Explore the lab')+'</h1>'+
        button('tour','play',L('三站讲解','Three-stop tour'),'blue')+'</div>'+
        '<div class="destinations">'+ZONES.map((z,i)=>tile(z,i,L)).join('')+
        button('listen','mic',L('语音提问','Ask by voice'),'yellow')+'</div>');
      return;
    }
    const part=current.topics?.[topic], isCmf=current.id==='cmf';
    const narration=zone===0?'fab_overview':isCmf?'cmf_wall_narration':'';
    const options=(part||current).picks;
    const list=options?options.map(([id,cn,en])=>'<button data-entry="'+id+'">'+L(cn,en)+'</button>').join(''):
      current.topics.map((t,i)=>button('topic'+i,'',L(...t.name))).join('');
    const back=part?button('zone2','',L('材料墙主题','Wall topics')):button('guide','',L('全部区域','All areas'));
    const next=zone===4?button('end','check',L('结束参观','End tour')):button('zone'+(zone+1),'next',L('下一区域','Next area'));
    render('zone','<div class="row"><h1>'+(zone+1)+' / 5　'+L(...(part||current).name)+'</h1>'+
      (narration?'<button class="blue" data-entry="'+narration+'">'+L('听本站讲解','Play introduction')+'</button>':'')+'</div>'+
      '<div class="zone-list">'+list+'</div>'+
      '<div class="toolbar">'+back+next+button('listen','mic',L('语音提问','Ask by voice'),'yellow')+'</div>');
  }
  function wavURL(samples){
    const buf=new DataView(new ArrayBuffer(44+samples.length*2));
    function ascii(pos,s){for(let i=0;i<s.length;i++)buf.setUint8(pos+i,s.charCodeAt(i))}
    ascii(0,'RIFF');buf.setUint32(4,buf.byteLength-8,true);ascii(8,'WAVEfmt ');
    buf.setUint32(16,16,true);buf.setUint16(20,1,true);buf.setUint16(22,1,true);
    buf.setUint32(24,16000,true);buf.setUint32(28,32000,true);buf.setUint16(32,2,true);buf.setUint16(34,16,true);
    ascii(36,'data');buf.setUint32(40,buf.byteLength-44,true);
    samples.forEach((x,i)=>buf.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,x))*32767),true));
    return URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
  }
  window.KioskGuide={points,labels,panel,wavURL};
})();
