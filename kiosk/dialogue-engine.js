/* Small, explicit FAQ routing. This is not a generative language model. */
(function(root){
  'use strict';
  const normalize = text => String(text||'').toLowerCase().replace(/[\s，。！？、,.!?：:;；“”‘’'"-]/g,'');
  function cmfRoute(q, last){
    if(/结构|怎么做出|组成|多少毫米|多宽|宽.*mm|how.*built|madeof|mounted/.test(q))return 'cmf_wall_structure';
    if(/重要|为什么|有什么用|影响|价值|matter|important|why/.test(q))return 'cmf_why_matters';
    if(/分别|什么意思|是什么意思|代表|三个字母|定义|standfor|standsfor|explaincmf|whatiscmf/.test(q))return 'cmf_definition';
    if(/增材|3d打印|fdm|sla|mjf|sls|slm|polyjet|dlp|材料.*对应|additive/.test(q))return 'cmf_additive_materials';
    if(/减材|车削|钣金|硅胶模|注塑|激光切割对应|subtractive/.test(q))return 'cmf_subtractive_materials';
    if(/分类|哪些材料|材料.*类| categorize|categories/.test(q))return 'cmf_material_categories';
    if(/工艺|制造方法|有哪些.*工艺|fabricationmethod|process/.test(q))return 'cmf_fabrication_methods';
    return 'cmf_wall_intro';
  }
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
  function routeImpl(text, language, context={}) {
    const q=normalize(text), last=context.lastId;
    if(!q)return {action:'empty'};
    if(/^(停止|停下|别说了|停|stop|cancel)$/.test(q))return {action:'stop'};
    if(/再说|再讲|重复|repeat|sayitagain/.test(q))return last?{action:'answer',id:last,repeat:true}:{action:'answer',id:'unknown'};
    if(/慢一点|慢点|slower|slowdown/.test(q))return last?{action:'answer',id:last,repeat:true,rate:.85}:{action:'answer',id:'unknown',rate:.85};
    if(/结束对话|结束参观|再见|拜拜|goodbye|bye|endconversation|endtour/.test(q))return {action:'answer',id:'farewell',end:true};
    if(/带.*参观|开始导览|开始参观|starttour|showmearound|takemeonatour/.test(q))return {action:'answer',id:'tour_start',tour:true};
    if(/安全|注意|须知|规则|拍照|能碰|操作设备|safety|rules|careful|takephotos|touch.*equipment/.test(q))return {action:'answer',id:'visit_rules'};
    const entries=context.entries||[];
    // Resolve references before aliases such as "Where is it?".
    if(/^(它在哪里|他在哪里|她在哪里|那在哪|在哪里|在哪|whereisit|whereisthat)$/.test(q)){
      if(context.knowledge&&last==='knowledge')return {action:'answer',id:'unknown',ask:true};
      return {action:'answer',id:['overview','location'].includes(last)?'location':'unknown'};
    }
    const exact=entries.find(entry=>(entry.questions?.[language]||[]).some(p=>normalize(p)===q));
    if(exact)return {action:'answer',id:exact.id};
    // A broad keyword match is only a fallback when the knowledge service is on.
    const match=keywordRoute(q,last,entries);
    if(context.knowledge&&match.id!=='cmf_wall_narration')match.ask=true;
    return match;
  }
  function keywordRoute(q,last,entries){
    const followup=cmfFollowups.find(([id,pattern])=>pattern.test(q)&&entries.some(entry=>entry.id===id));
    if(followup)return {action:'answer',id:followup[0]};
    const situation=cmfSituations.find(([id,subject,feature])=>subject.test(q)&&feature.test(q)&&entries.some(entry=>entry.id===id));
    if(situation)return {action:'answer',id:situation[0]};
    if(/(?:颜色|色彩|材料|表面处理)分别.*什么|whatdoescmfmean/.test(q))return {action:'answer',id:'cmf_definition'};
    if(/(?:材料墙|cmfwall).*(?:讲解|介绍|introduction)|(?:介绍|带我看).*材料墙/.test(q))return {action:'answer',id:'cmf_wall_narration'};
    if(/cmf墙|这面墙|材料墙|这面材料墙|展板|样品盒|墙上的材料|cmf.*(是什么|什么|意思|展示|重要|定义|分类)|什么是cmf|为什么cmf|cmf.*standfor|what.*cmf|cmfwall|thewall|displayboard|materialwall|增材|减材|成形工艺|材料怎么分类|工艺对应.*材料|additive|subtractive/.test(q))return {action:'answer',id:cmfRoute(q,last)};
    if(/开放|开门|关门|预约|几点|收费|费用|学费|招生|录取|奖学金|排名|tuition|admission|scholarship|ranking|open(?:ing|hours|today|$)|is.*labopen|book.*(?:lab|visit)|booking|howmuch|reserv|when.*open|where.*(?:lab|fab)|(?:实验室|fablab|unncfab).*(?:地址|在哪|位置|怎么走|怎么去)|怎么去.*(?:实验室|fablab)/.test(q))return {action:'answer',id:'unknown'};
    if(/研究|科研|research/.test(q))return {action:'answer',id:'research'};
    if(/这台|这个设备|这部机器|thismachine|thisinstrument|thisequipment/.test(q))return {action:'answer',id:'equipment'};
    if(/三维打印|三d打印|有哪些设备|设备有哪些|什么工具|what.*(?:tools|machines)|whatcanimake|whatelsecanimake|what.*lab.*offer|what.*(?:3dprint|lasercut)/.test(q))return {action:'answer',id:'fabrication_tech'};
    if(/(?:fablab|unncfab|实验室|这里).*(?:能做什么|能做哪些|有什么技术)|还有哪些技术|还有什么设备/.test(q))return {action:'answer',id:'fabrication_tech'};
    if(/3d打印|激光切割|数字制造|cnc|数控机床|电路板|嵌入式|有哪些.*技术|有什么设备|哪些设备|什么设备|能做.*制作|fabrication|3dprint|lasercut|what.*equipment|what.*technolog/.test(q))return {action:'answer',id:'fabrication_tech'};
    if(/fablab|fab实验室|unncfab|什么实验室|whatisfab|whatkindoflab|介绍.*实验室|实验室.*(?:做什么|是什么|介绍)|这里.*做什么|about(?:this|the|your)lab|introduce.*lab|what.*labdo|whatisthelab/.test(q))return {action:'answer',id:'fab_overview'};
    if(/仪器|设备|器材|equipment|instrument|machine/.test(q))return {action:'answer',id:'equipment'};
    if(/地址|校园.*哪|学校.*哪|宁诺.*哪|诺丁汉.*哪|university.*where|where.*university|where.*campus|campus.*located|address/.test(q))return {action:'answer',id:'location'};
    if(/你.*(能|会|做|是谁)|功能|你叫什么|whoareyou|whatcanyoudo|yourname|capabilities/.test(q))return {action:'answer',id:'abilities'};
    if(/介绍.*(宁诺|诺丁汉|大学|校园|学校|unnc)|^(宁诺|宁波诺丁汉大学|unnc|学校|校园)$|about.*(unnc|university)|introduce.*(university|unnc)|学校.*成立|大学.*成立/.test(q))return {action:'answer',id:'overview'};
    return {action:'answer',id:'unknown'};
  }
  function route(...args){const result=routeImpl(...args);if(result.id==='farewell')result.end=true;if(result.id==='tour_start')result.tour=true;return result;}
  const api={route,normalize};root.DuckoDialogueEngine=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
