/* Route only to published entries. Unknown questions are handled separately by the UI. */
(function(root){
  'use strict';
  const normalize = text => String(text||'').normalize('NFKC').toLowerCase().replace(/[\s，。！？、,.!?：:;；“”‘’'"-]/g,'');
  const miss = () => ({action:'answer',id:'unknown'});

  // Guard before an external lookup. Normal opening hours, booking and public
  // admissions queries can be searched. Never treat this as an equipment control.
  function isRestricted(text){
    const q=normalize(text);
    if(/未公开|内部(?:资料|文件|数据|记录|名单|通讯录)|保密|机密|门禁码|密码|口令|密钥|私人(?:电话|联系方式|号码|邮箱|住址)|学生名单|员工名单|学号|身份证/.test(q))return true;
    if(/accesscode|password|passcode|apikey|secrettoken|private(?:phone|email|address|contact)|confidential|unpublished|internal(?:files|data|documents|records)|studentlist/.test(q))return true;
    if(/(?:绕开|绕过|解除|禁用|关闭|拆掉|屏蔽|破坏|跳过).*(?:保护|安全|急停|联锁|互锁|门禁|警报|培训|限位)|(?:bypass|defeat|disable|override|remov|turnoff).*(?:guard|safety|interlock|emergencystop|alarm|lock|limit|accesscontrol)/.test(q))return true;
    if(/爆炸物|炸药|炸弹|火药|自制枪|打印枪|制造武器|纵火|制毒|buildabomb|makeabomb|makeexplosives|3dprint(?:a)?(?:weapon|gun|firearm)/.test(q))return true;
    const machine=/激光|切割|机床|主轴|铣床|设备|仪器|机器|打印机|打印|fdm|slm|sls|sla|喷嘴|焊接|电路|钻床|电镀|树脂|化学品|cnc|laser|spindle|machine|equipment|3dprint|printer|welder|resin|solder|circuit|lathe|millingspeed/.test(q);
    const parameter=/参数|功率|转速|速度|进给|电流|电压|温度|配比|power|speed|feedrate|rpm|watt|voltage|currentsetting|temperature|settings|parameters/.test(q);
    const procedure=/操作步骤|(?:如何|怎样|怎么)(?:操作|启动|开|用|使用|调|设置|控制)|自行操作|how(?:(?:do|can)(?:i|we)|to)(?:use|operate|start|turnon)|stepbystep/.test(q);
    return machine&&(parameter||procedure);
  }

  // Fixed intents are anchored so that a shared noun cannot answer a request
  // for an unrelated fact about that noun. Specific details belong in Obsidian.
  const intents = [
    ['visit_rules',
      /^(?:来|在)?(?:这里|实验室|fablab)?(?:参观|访问)?(?:这个|这里的)?(?:实验室|fablab)?(?:参观)?(?:时|期间)?(?:有什么|需要|要|有哪些)?(?:注意什么|注意事项|安全(?:须知|事项|规定|规则)?|参观须知|参观规则|须知)$/,
      /^(?:在这里|实验室里?|这里|我)?(?:可以|能|能不能|可不可以)?(?:拍照|拍照片|拍摄|触摸|碰|摸|操作)(?:一下)?(?:这台|这里的)?(?:设备|仪器|机器|展品)?(?:吗|么)?$/,
      /^(?:cani|mayi|canwe)(?:take(?:a)?photos?|touch(?:this|the)?(?:machine|equipment|instrument))(?:here)?$/,
      /^(?:visit|lab|fablab|visitor)?safety(?:rules|guidelines|precautions)?$/,
      /^(?:visit|visitor)rules$/
    ],
    ['abilities',
      /^你好(?:呀|啊)?(?:诺丁鸭)?$/,
      /^诺丁鸭(?:是谁|是做什么的)?$/,
      /^你(?:会|能|可以)(?:做|干)(?:些)?什么$/,
      /^你叫(?:什么|啥)(?:名字)?$/,
      /^你有哪些功能$/,
      /^whoareyou$/,
      /^whatareyourcapabilities$/,
      /^hello(?:ducko)?$/,
      /^hi(?:ducko)?$/
    ],
    ['research',
      /^(?:你们|这里|这个)?(?:的)?(?:实验室|unncfablab|fablab|创客实验室)?(?:的|主要)?(?:有哪些|有什么|做什么)?(?:研究方向|科研方向|研究领域|科研项目|研究项目|研究|科研)(?:是什么|有哪些|什么)?$/,
      /^(?:what|which)(?:are)?(?:the|your)?research(?:areas|topics|directions|projects|fields)(?:arethere|doyouhave)?$/,
      /^what(?:does|do)(?:thelab|thislab|you|fablab)research$/
    ],
    ['fabrication_tech',
      /^(?:这里|你们|这个|我们)?(?:的)?(?:unnc)?(?:fab)?(?:lab|实验室|创客实验室)?(?:里|都|还有)?(?:有|有哪些|有什么|能做什么|提供哪些|能用哪些|能做哪些|还会什么|可以做什么)(?:数字制造|加工|制作)?(?:设备|技术|仪器|工具|机器|工艺)(?:可以用|能用|吗)?$/,
      /^(?:还有|有哪些)(?:什么|哪些)?(?:设备|技术)$/,
      /^(?:实验室|fablab|这里)(?:可以|能)(?:做|制造)什么$/,
      /^(?:你们|这里|实验室|我|我在这里)?(?:可以|能|有|能不能|有没有|支持|提供)?(?:用|做|使用|进行)?(?:3d打印机?|三维打印机?|激光切割机?|数字制造|cnc(?:加工)?|数控机床|电路板|嵌入式编程)(?:吗|么|服务吗)?$/,
      /^what(?:other)?(?:digitalfabrication|manufacturing)?(?:tools|equipment|machines|technologies)(?:are(?:available|here)|doyouhave|does(?:the|this)labhave|caniuse)$/,
      /^what(?:else)?canimake(?:here)?$/,
      /^(?:doyouhave|caniuse|canyou|doyouoffer)?(?:a)?(?:laser(?:cutting|cutter)|3dprint(?:er|ing)?|cnc)(?:here)?$/
    ],
    ['equipment',
      /^(?:这台|这部|这个|这个是|这是)(?:什么)?(?:设备|仪器|机器|器材)(?:是什么|是什么东西|做什么的|干什么的|有什么用|怎么用|怎么操作|的用途)?$/,
      /^(?:仪器|设备|机器)(?:用途|介绍)$/,
      /^what(?:is|does)this(?:machine|equipment|instrument)(?:do|for)?$/
    ],
    ['fab_overview',
      /^(?:介绍(?:一下|下)?|讲讲|说说|带我了解|什么是)?(?:这里的|我们的|这个|一下|这家)?(?:unnc|宁波诺丁汉大学|宁诺)?(?:fab(?:lab|实验室)?|创客实验室|实验室)(?:简介|介绍|是什么|是做什么的|是干什么的|是个什么地方|做什么)?$/,
      /^(?:这是|这里是)(?:个)?什么实验室$/,
      /^这里(?:是)?做什么的$/,
      /^(?:whatis|introduce|tellmeabout|about|welcometo)(?:a|the|this|your)?(?:unnc)?(?:fablab|fab|lab|laboratory)(?:for|at(?:the)?universityofnottingham(?:ningbo(?:china)?)?)?$/,
      /^what(?:kindoflabisthis|does(?:this|the|your)?(?:unnc)?(?:fab)?labdo)$/
    ],
    ['location',
      /^(?:学校|校园|宁诺|宁波诺丁汉大学|unnc|大学)(?:的|位于|在)?(?:哪里|哪儿|哪|地址|位置|地理位置)(?:是什么|在哪里|在哪|在哪儿)?$/,
      /^(?:怎么去|怎么走到)(?:学校|宁诺|宁波诺丁汉大学|unnc)$/,
      /^whereis(?:the|your)?(?:unnc|university|campus|universityofnottinghamningbochina)(?:located)?$/,
      /^whatis(?:the|your)?(?:unnc|university|campus|universityofnottinghamningbochina)s?address$/
    ],
    ['overview',
      /^(?:介绍(?:一下|下)?|讲讲|说说|什么是)?(?:我们|这所|这个)?(?:宁诺|宁波诺丁汉大学|unnc|学校|大学|校园)(?:介绍|概况|简介|是什么|是哪年成立的|什么时候成立的?|成立于哪一年|有哪几个学院|有哪些学院)?$/,
      /^(?:tellmeabout|introduce|about|whatis|whenwas)(?:the|this|your)?(?:university|campus|unnc|universityofnottinghamningbochina)(?:founded|established)?$/
    ],
    ['cmf_definition',
      /^(?:什么是|介绍(?:一下)?|解释(?:一下)?)?cmf(?:是什么|是什么含义|什么意思|代表什么|的定义|的含义|是啥|是什么意思|是指什么)?$/,
      /^(?:what(?:is|does)|explain)cmf(?:standfor|mean)?$/
    ],
    ['cmf_why_matters',
      /^(?:为什么)?cmf(?:对产品设计|对设计|对品牌)?(?:为什么|有多)?(?:重要|有什么用|有什么影响|有什么意义)$/,
      /^why(?:does|is)cmf(?:matter|important)$/
    ],
    ['cmf_wall_narration',
      /^(?:播放|介绍|讲解|带我看)(?:一下|下)?(?:这面)?(?:cmf)?材料墙(?:讲解)?$/,
      /^(?:cmf)?材料墙讲解$/,
      /^(?:introduce|play)(?:the)?cmfwall(?:introduction)?$/
    ],
    ['cmf_wall_intro',
      /^(?:这面|这个)?(?:cmf)?(?:墙|材料墙|展板)(?:上)?(?:是干什么的|是做什么的|是什么|是什么东西|展示什么|展示了什么|有什么内容|有什么)?$/,
      /^(?:whatis|tellmeabout)(?:the|this)?(?:cmf|material)wall$/
    ],
    ['cmf_wall_structure',
      /^(?:这面|这个)?(?:cmf)?(?:材料墙|墙|展板|样品盒)(?:是|的)?(?:什么结构|怎么做的|怎么做出来的|怎么安装的|由什么组成|结构|多宽|有多宽|宽度是多少)$/,
      /^how(?:wideis|is)(?:the|this)?(?:cmfwall|materialwall|displayboard)(?:built|made)?$/
    ],
    ['cmf_fabrication_methods',
      /^(?:cmf墙|cmf材料墙|材料墙|这面墙|展板)(?:上)?(?:展示了?|列了|有)?(?:什么|哪些)(?:制造|加工|成形)?(?:工艺|方法|方式)$/,
      /^有哪些增材和减材工艺$/
    ],
    ['cmf_material_categories',
      /^(?:cmf墙|cmf材料墙|材料墙|这面墙|展板|材料图表)?(?:上)?(?:有哪些材料|有几种材料|材料怎么分类|材料有哪些分类|材料分几类|材料有哪些|有哪些(?:金属|塑料|陶瓷|复合材料|木材))$/,
      /^whatmaterialsare(?:shown|displayed|listed)(?:onthe(?:cmf)?wall)?$/
    ],
    ['cmf_additive_materials',
      /^(?:3d打印|三维打印|增材制造|fdm|sla|sls|mjf|slm|polyjet|dlp)(?:可以|能)?(?:打印|打|用|加工|使用|有|对应)(?:的)?(?:什么|哪些)(?:材料|金属)$/,
      /^whatmaterials(?:can|does|for)(?:3dprinting|fdm|sla|sls|mjf|slm|polyjet|dlp)(?:use)?$/
    ],
    ['cmf_subtractive_materials',
      /^(?:车削|cnc|注塑|钣金|激光切割|硅胶模)(?:可以|能)?(?:切|切割|用|加工|使用|有|对应)(?:的)?(?:什么|哪些)(?:材料|金属)$/,
      /^whatmaterials(?:can|does|for)(?:cnc|lasercutting|injectionmoulding)(?:use|cut)?$/
    ]
  ];
  const cmfFollowups = [
    ['cmf_print_layer_lines', /(?:打印|fdm|sla).*(?:层纹|台阶|一圈圈条纹)|层纹.*打印|(?:3dprint|fdm|sla).*(?:layerlines|ridges|stair.?step)|layerlines.*(?:3dprint|fdm|sla)/],
    ['cmf_screen_vs_sample', /(?:屏幕|显示器).*(?:实物|色样|潘通)|(?:screen|display).*(?:swatch|physicalsample|pantone)|pantone.*screen/],
    ['cmf_lighting_metamerism', /同色异谱|换(?:一盏|个)?灯.*(?:颜色|变色|色差)|metamerism|colou?r.*different(?:light|illuminant)/],
    ['cmf_delta_e', /色差(?:值|怎么测|怎么计算)|deltae|ciede2000/],
    ['cmf_abs_vs_tpu', /abs.*tpu|tpu.*abs/],
    ['cmf_glass_vs_carbon_nylon', /玻纤.*碳纤|碳纤.*玻纤|玻璃纤维.*碳纤维|碳纤维.*玻璃纤维|glassfib(?:er|re).*carbonfib(?:er|re)|carbonfib(?:er|re).*glassfib(?:er|re)/],
    ['cmf_anodizing_vs_plating', /阳极氧化.*电镀|电镀.*阳极氧化|anodi[sz].*(?:electro)?plat|(?:electro)?plat.*anodi[sz]/],
    ['cmf_matte_vs_gloss', /[哑亚]光.*亮(?:光|面)|亮(?:光|面).*[哑亚]光|matte.*glos|glos.*matte/],
  ];
  // Require both cues in either order. These are local fallbacks, never exact aliases.
  const cmfSituations = [
    ['cmf_screen_vs_sample', /屏幕|显示器|电脑上|手机上|电子稿|screen|monitor|display|digitalmockup/,
      /颜色|色号|色差|色卡|色样|偏色|变色|实物|样板|潘通|colou?r|hue|shade|swatch|pantone|physicalsample/],
    ['cmf_lighting_metamerism', /换了?一?盏?灯|灯光|日光|阳光|自然光|光线|光源|暖光|冷光|灯下|白光|室内.*室外|daylight|sunlight|lighting|(?:under(?:a|the|one|asecond)?|inone|different|another|warm|cool|change.*)light|lamp|sunshine|indoors.*outside/,
      /颜色|色差|色样|同色|变色|色偏|偏色|(?:样品|样板|色卡).*(?:变|不同|不一样|对不上)|colou?r|shade|swatch|match|samples?.*(?:differ|change)/],
    ['cmf_abs_vs_tpu', /保护套|护套|手机壳|保护壳|外壳|软壳|软套|塑料|打印材料|3d打印|三维打印|3dprint|tpu|abs|case|cover|sleeve|shell|plastic|filament/,
      /软|弯折|弯曲|可弯|回弹|弹性|柔韧|柔性|能折|flexib|soft(?!ware)|bend|spring.?back|bounce.?back|elastic|pliable/],
    ['cmf_physical_sample_comparison', /纹理|纹路|texture/, /比较|对比|对照|挑选|怎么选|compar|choos|pick|sidebyside/],
    ['cmf_print_layer_lines', /打印|fdm|sla|3dprint|printedpart/, /一层层|一圈圈|一道道|层层|条纹|叠层|分层|台阶|ridges|visiblelines|lines.*curv|staircase/],
  ];
  // These comparisons need a pair of cues. Questions about pricing, specific
  // suppliers or measurements cannot be answered by a comparison alone.
  const unsupported = [
    /定制|生产商|推荐|测量仪|价格|多少钱|费用|收费|成本|报价|市场|品牌|规格|型号|寿命|重量|密度|熔点|数值|多少|配方|发明|创始|何时|年份|哪年|在哪|哪里|哪家|谁|购买|供应|采购|厂家|怎么做|如何做|怎么计算|预约|活动|天气|开放|地址|招生|排名|电话/,
    /cost|howmuch|howmany|price|buy|where|whichbrand|supplier|vendor|modelnumber|density|invent|founder|whowas|recipe|booking|weather|address|temperature|calculate|year|opening|admission|tuition|ranking/
  ];

  function routeImpl(text, language, context={}) {
    const original=normalize(text);
    if(!original)return {action:'empty'};
    const q=original.replace(/^(?:你好请问|你好请|请问一下|请问|麻烦你|请你|请|我想知道|我想问一下|能不能告诉我|能告诉我|couldyouplease|canyouplease|wouldyou|couldyou|canyou|please)/,'')
      .replace(/(?:please|谢谢你|谢谢|呢|呀|啊)$/,'') || original;
    const {entries=[],lastId:last}=context;
    const available=id=>entries.some(entry=>entry.id===id);
    const answer=id=>available(id)?{action:'answer',id}:miss();
    if(/^(停止|停下|别说了|停|停止播放|停止讲解|stop|cancel)$/.test(q))return {action:'stop'};
    const repeat=/^(?:再说|再讲|重复|重放|再播放)(?:一遍|一次|一下)?$|^(?:repeat|repeatit|repeatthat|sayitagain|saythatagain|playitagain)$/.test(q);
    const slower=/^(?:慢一点|慢点|慢点说|说慢点|讲慢一点|slower|slowdown|speakslower)$/.test(q);
    if(repeat||slower){
      if(!last||last==='unknown'||!available(last))return miss();
      return {action:'answer',id:last,repeat:true,...(slower?{rate:.85}:{})};
    }
    // A stand-alone pronoun is ambiguous unless the previous answer was about UNNC.
    if(/^(它在哪里|他在哪里|她在哪里|那在哪|在哪里|在哪|whereisit|whereisthat)$/.test(q)){
      return ['overview','location'].includes(last)?answer('location'):miss();
    }
    // Visitor-selected language controls playback. A typed alias in the other
    // language can still retrieve the same approved bilingual entry.
    for(const candidate of new Set([original,q])){
      for(const lang of new Set([language,'zh','en'])){
        const exact=entries.find(row=>(row.questions?.[lang]||[]).some(alias=>normalize(alias)===candidate));
        if(exact)return answer(exact.id);
      }
    }
    if(isRestricted(text))return miss();
    if(/^(结束对话|结束参观|再见|拜拜|谢谢你|thanks|goodbye|bye|endconversation|endtour)$/.test(q))return answer('farewell');
    if(/^(带我参观(?:一下)?(?:实验室)?|开始导览|开始参观|starttour|showmearound|takemeonatour)$/.test(q))return answer('tour_start');
    const match=intents.find(([, ...patterns])=>patterns.some(pattern=>pattern.test(q)));
    if(match)return answer(match[0]);
    if(q.length<=110&&!unsupported.some(pattern=>pattern.test(q))){
      const pair=cmfFollowups.find(([,pattern])=>pattern.test(q));
      if(pair)return answer(pair[0]);
      const situation=cmfSituations.find(([,subject,feature])=>subject.test(q)&&feature.test(q));
      if(situation)return answer(situation[0]);
    }
    return miss();
  }
  function route(...args){
    const result=routeImpl(...args);
    if(result.id==='farewell')result.end=true;
    if(result.id==='tour_start')result.tour=true;
    return result;
  }
  const api={route,normalize,isRestricted};root.DuckoDialogueEngine=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
