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
console.log((cases.length+5)+' dialogue routing checks passed');
