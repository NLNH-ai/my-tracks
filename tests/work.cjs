'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const filename=path.resolve(__dirname,'../docs/model.js');
const Tracks=vm.compileFunction(fs.readFileSync(filename,'utf8')+'\nreturn Tracks;',['module'],{filename})();
const Views=vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../docs/views.js'),'utf8')+'\n;Views',{Tracks,icons:{}});
const today='2026-12-29';
const p={id:'entry',track:'online',title:'이벤트 응모',category:'대외활동',focus:'기록',status:'active',start:'2026-12-01',end:today,tentative:false,notes:'',events:[],url:'',steps:[]};
const doc=(...projects)=>({type:'my-tracks-v1',projects,weeks:{}});
const spec={label:'참가',source:'대조한 목록',kind:'count',unit:'건'};
const snap=(item,d,n)=>Tracks.recordMetric(item,'entries',spec,d,n);
const render=(item,page)=>Views.page(doc(item),{page,track:'all',now:today,week:'2026-12-28',start:'2026-12-21'});
test('work type predicts new items while respecting explicit choices and review',()=>{
  for(const [type,titles] of Object.entries({
    ongoing:['이벤트 응모','영상 편집 연습','매주 독서 모임','유튜브 쇼츠 영상 만들기','인스타그램 게시물 제작','영어 공부','웹서비스 운영'],
    opportunity:['모집 지원','공모전 접수','동아리 면접','프리랜서 의뢰'],
    project:['이벤트 응모 앱 개발','공모전 영상 제작','독서 기록 앱 개발','공연 준비']
  }))for(const title of titles) assert.equal(Tracks.workType({...p,title}),type,title);
  assert.equal(Tracks.workType({...p,title:'카드 테스트',focus:'작업 배정 대기'}),'opportunity');
  assert.equal(Tracks.workType({...p,inferredType:'project'}),'project');
  assert.equal(Tracks.workType({...p,inferredType:'project',workType:'opportunity'}),'opportunity');
});
test('opportunity stages never assume an award or payment',()=>{
  for(const [focus,stage] of Object.entries({'지원 전':'preparing','미선정':'closed','심사 중':'review','접수 완료':'applied','예상 수익':'preparing'}))
    assert.equal(Tracks.stage({...p,focus}),stage);
  assert.equal(Tracks.stage({...p,status:'plan'}),'found');
  assert.equal(Tracks.stage({...p,status:'done'}),'closed');
  assert.equal(Tracks.stage({...p,status:'done',inferredStage:'paid'}),'paid');
  assert.equal(Tracks.stage({...p,inferredStage:'selected'}),'selected');
  assert.equal(Tracks.stage({...p,inferredStage:'selected',stage:'working'}),'working');
});
test('one absolute value per day, period deltas cross December and missing data remains unknown',()=>{
  const days={'2026-10-31':5,'2026-11-30':7,'2026-12-20':10,'2026-12-27':18,'2026-12-29':19,'2027-01-01':50};
  let item=p;
  for(const [d,n] of Object.entries(days))item=snap(item,d,n);
  const fixed=snap(item,today,21);
  assert.equal(item.metrics.entries.points[today],19);
  assert.deepEqual(snap(fixed,today,21),fixed);
  assert.equal(Tracks.validate(doc(fixed)).projects.length,1);
  const m=Tracks.metricSummary(fixed.metrics.entries,today);
  assert.equal(m.total,21);assert.equal(m.week,3);assert.equal(m.previousWeek,8);
  assert.equal(m.month,14);assert.equal(m.previousMonth,2);
  assert.deepEqual(m.peak,{date:'2026-12-01',value:14});
  assert.equal(Tracks.metricSummary(fixed.metrics.entries,'2027-01-01').month,29);
  const only=snap(p,today,0).metrics.entries;
  assert.equal(Tracks.metricSummary(only,today).week,null);
  assert.equal(Tracks.metricSummary(only,today).total,0);
  assert.equal(Tracks.metricSummary(only,'2026-01-01').total,undefined);
  assert.equal(Tracks.metricSummary({...only,points:{'2025-02-01':5,[today]:7}},today).month,null);
});
test('imports and entry corrections reject bad kinds, dates, prototype keys, amounts and currencies',()=>{
  for(const overrides of [{stage:'bogus'},{workType:'x'},{inferredType:'x'},{inferredStage:'x'},{metrics:[]},
    {metrics:{x:{...spec,points:{}}}},{metrics:{x:{...spec,points:{'2026-02-31':1}}}}])
    assert.throws(()=>Tracks.validate(doc({...p,...overrides})));
  for(const n of [-1,2.2,Number.MAX_SAFE_INTEGER+1,'12',null])assert.throws(()=>snap(p,today,n));
  for(const [key,s] of [['__proto__',spec],['id',{...spec,source:''}],['id',{...spec,kind:'income'}]])
    assert.throws(()=>Tracks.recordMetric(p,key,s,today,1));
  assert.throws(()=>snap(p,'2026-02-29',6));
  assert.throws(()=>Tracks.recordMetric(snap(p,today,1),'entries',{...spec,unit:'장'},today,1));
});
test('passive announcements fold while due dates stay visible, recurring work stays off the Gantt',()=>{
  const item={...p,steps:['due','check','result'].map(kind=>({text:'날짜 '+kind,kind,date:today,done:false}))};
  const home=render(item,'home');
  assert.match(home,/오늘 마감 .*1건/);
  assert.match(home,/today-ongoing"><summary>지속 활동 발표·확인 <em>2/);
  assert.doesNotMatch(render(item,'road'),/이벤트 응모/);
  assert.match(render(item,'board'),/이벤트 응모/);
  assert.match(render(item,'ongoing'),/날짜 result/);
  assert.doesNotMatch(render(item,'opportunity'),/이벤트 응모/);
});
test('money uses the latest verified figures separately, weekly view escapes untrusted text',()=>{
  const batch={...spec,label:'<test>',source:'<img>',unit:'원',kind:'income'};
  const item=Tracks.recordMetric(Tracks.recordMetric(p,'money',batch,'2026-12-27',1000),'money',batch,today,1500);
  const result=Tracks.recordMetric(item,'gift',{...batch,kind:'benefit',label:'상품권'},today,400);
  const html=render(result,'gains');
  assert.match(html,/1,500원/);assert.match(html,/400원/);
  assert.doesNotMatch(html,/2,500원|1,900원|<test>|<img>/);
  assert.match(html,/&lt;img&gt;/);
  assert.match(render(item,'week'),/주간 변화 \+500원/);
  assert.match(render(p,'gains'),/금액 미확인/);
});
test('concurrent unrelated edits keep metrics, conflicting changes never silently overwrite',()=>{
  const merge=vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../docs/sync.js'),'utf8')+'\n;mergeBoard',{Tracks});
  const x={...p,id:'b'};
  const base=doc(p,x),local=doc(p,{...x,notes:'user'}),remote=doc(snap(p,today,3),x);
  const merged=merge(base,local,remote);
  assert.equal(merged.projects[0].metrics.entries.points[today],3);
  assert.equal(merged.projects[1].notes,'user');
  assert.equal(merge(base,doc(snap(p,today,4),x),remote),null);
});
