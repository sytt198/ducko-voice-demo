const assert=require('node:assert/strict');
const {route}=require('./dialogue-engine.js');
const cases=[
 ['介绍宁诺','zh',{},'overview'],
 ['宁 波 诺 丁 汉 大 学','zh',{},'overview'],
 ['它在哪里','zh',{lastId:'overview'},'location'],
 ['他在哪里','zh',{lastId:'overview'},'location'],
 ['校园在哪里','zh',{},'location'],
 ['学校学费多少钱','zh',{},'unknown'],
 ['What is the tuition fee at UNNC?','en',{},'unknown'],
 ['Where is the campus?','en',{},'location'],
 ['它在哪里','zh',{lastId:'equipment'},'unknown'],
 ['再说一遍','zh',{lastId:'visit_rules'},'visit_rules'],
 ['再说一遍','zh',{},'unknown'],
 ['学校研究什么','zh',{},'research'],
 ['这个实验室做什么研究','zh',{},'research'],
 ['UNNC-FAB是什么','zh',{},'fab_overview'],
 ['这是个什么实验室','zh',{},'fab_overview'],
 ['What is UNNC-FAB','en',{},'fab_overview'],
 ['有哪些数字制造技术','zh',{},'fabrication_tech'],
 ['有激光切割吗','zh',{},'fabrication_tech'],
 ['Do you have laser cutting','en',{},'fabrication_tech'],
 ['这台设备是什么','zh',{},'equipment'],
 ['参观要注意什么','zh',{},'visit_rules'],
 ['你能做什么','zh',{},'abilities'],
 ['开始导览','zh',{},'tour_start'],
 ['结束参观','zh',{},'farewell'],
 ['What are the visit rules?','en',{},'visit_rules'],
 ['Where is it?','en',{lastId:'overview'},'location'],
 ['What can you do?','en',{},'abilities'],
 ['What is the tuition fee?','en',{},'unknown'],
 ['明天实验室几点开门','zh',{},'unknown'],
 ['CMF墙是什么','zh',{},'cmf_wall_intro'],
 ['这面墙展示什么','zh',{},'cmf_wall_intro'],
 ['CMF是什么意思','zh',{},'cmf_definition'],
 ['CMF三个字母代表什么','zh',{},'cmf_definition'],
 ['为什么CMF重要','zh',{},'cmf_why_matters'],
 ['展板上有哪些制造工艺','zh',{},'cmf_fabrication_methods'],
 ['增材工艺对应哪些材料','zh',{},'cmf_additive_materials'],
 ['减材与成形工艺对应材料','zh',{},'cmf_subtractive_materials'],
 ['墙上的材料怎么分类','zh',{},'cmf_material_categories'],
 ['这面墙是怎么做出来的','zh',{},'cmf_wall_structure'],
 ['CMF墙有多少毫米宽','zh',{},'cmf_wall_structure'],
 ['What does CMF stand for','en',{},'cmf_definition'],
 ['What is the CMF wall','en',{},'cmf_wall_intro']
];
for(const [q,l,ctx,id] of cases)assert.equal(route(q,l,ctx).id,id,q);
assert.equal(route('停止','zh').action,'stop');
assert.equal(route('慢一点','zh',{lastId:'overview'}).rate,.85);
assert.equal(route('结束对话','zh').end,true);
assert.equal(route('','zh').action,'empty');
assert.equal(route('谢谢','zh',{entries:[{id:'farewell',questions:{zh:['谢谢']}}]}).end,true);
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const scope = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'dialogue-data.js'), 'utf8'), scope);
const entries = scope.window.DUCKO_DIALOGUE.entries;
const expandedCases = [
  ['3D 打印件为什么有一圈圈条纹', 'zh', 'cmf_print_layer_lines'],
  ['Why do 3D prints have layer lines?', 'en', 'cmf_print_layer_lines'],
  ['激光切割能用什么材料', 'zh', 'fabrication_tech'],
  ['同色异谱是什么', 'zh', 'cmf_lighting_metamerism'],
  ['How do anodising and electroplating compare?', 'en', 'cmf_anodizing_vs_plating'],
  ['Start the CMF wall introduction', 'en', 'cmf_wall_narration'],
  ['教我拉小提琴', 'zh', 'unknown'],
];
let verified = cases.length + 5;
for (const [question, language, id] of expandedCases) {
  assert.equal(route(question, language, {entries}).id, id, question);
  assert.ok(entries.some(entry => entry.id === id), id);
  verified++;
}
for (const entry of entries.filter(entry => entry.id.startsWith('cmf_'))) {
  for (const language of ['zh', 'en']) {
    for (const question of entry.questions[language]) {
      assert.equal(route(question, language, {entries}).id, entry.id, question);
      verified++;
    }
  }
}
console.log(verified + ' dialogue routing checks passed');
const coverage = [
  ['介绍一下宁波诺丁汉大学创客实验室','zh','fab_overview'],
  ['实验室介绍','zh','fab_overview'],
  ['What does the Fab Lab research?','en','research'],
  ['Tell me about the lab','en','fab_overview'],
  ['这里能做三维打印吗','zh','fabrication_tech'],
  ['What equipment does the Fab Lab have?','en','fabrication_tech'],
  ['这个实验室几点开门','zh','unknown'],
  ['When does the Fab Lab open?','en','unknown'],
  ['Where is the Fab Lab?','en','unknown'],
  ['Where is it?','en','unknown','fab_overview'],
  ['How do I use this machine?','en','equipment']
];
for (const [question, language, id, lastId] of coverage) {
  assert.equal(route(question, language, {entries,lastId}).id,id,question);
}
for (const entry of entries) {
  for (const language of ['zh','en']) {
    for (const q of entry.questions[language]) {
      const lastId=entry.id==='location'?'overview':'';
      assert.equal(route(q,language,{entries,lastId}).id,entry.id,q);
    }
    const audio=entry.audio[language];
    assert.deepEqual(Object.keys(audio),['guide']);
    assert.ok(audio.guide.endsWith('/'+entry.id+'-'+language+'-warm.mp3'));
  }
}
console.log('All bilingual aliases, extra Fab Lab cases and dedicated guide tracks passed');
