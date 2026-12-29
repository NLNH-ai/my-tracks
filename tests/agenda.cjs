'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const filename = path.resolve(__dirname,'../docs/model.js');
const Tracks = require('node:vm').compileFunction(fs.readFileSync(filename,'utf8')+'\nreturn Tracks;', ['module'], {filename})();
const Views = require('node:vm').runInNewContext(fs.readFileSync(__dirname+'/../docs/views.js','utf8')+'\n;Views',{Tracks,icons:{}});
const now='2026-12-29';
const project={id:'one',title:'<project>',focus:'검토',track:'online',status:'active',category:'웹 개발',
  steps:[],events:[],start:'2026-12-25',end:now,tentative:false,notes:'',url:''};
const step=(date,kind='due',time)=>({date,kind,text:'<task>',done:false,...(time?{time}:{})});
const doc=steps=>({type:'my-tracks-v1',projects:[{...project,steps}],weeks:{}});
test('date and clock use Korean time across a year boundary',()=>{
  const d=new Date('2026-12-31T15:00:01Z');
  assert.equal(Tracks.today(d),'2027-01-01');
  assert.equal(Tracks.clock(d),'00:00');
});
test('scheduled actions must have a valid kind, local date and optional time',()=>{
  const action=step(now);
  for (const invalid of [{date:'2026-02-29'},{kind:'toString'},{time:'24:00'},{time:'12:60'},
    {time:'9:00'},{time:null},{kind:undefined},{date:undefined},{date:undefined,kind:undefined,time:'00:01'}]){
    assert.throws(()=>Tracks.validate(doc([{...action,...invalid}])));
  }
  Tracks.validate(doc([{text:'old',done:false},step(now,'result','00:00'),step(now,'due','23:59')]));
});
test('deadlines lead, elapsed timed actions, this Sunday and next Sunday do not overlap',()=>{
  const steps=[step(now,'check','08:00'),step(now,'due','08:59'),step(now,'due','09:00'),step(now),
    step('2027-01-03','event'),step('2027-01-04','result'),step('2027-01-10'),step('2027-01-11'),
    {...step(now),done:true},step('2026-12-26','check'),{...step('2026-12-27'),done:true}];
  const a=Tracks.agenda(doc(steps).projects,now,'09:00');
  assert.deepEqual(a.today.map(r=>r.index),[2,3,0]);
  assert.deepEqual(a.past.map(r=>r.index),[1,9]);
  assert.deepEqual(a.week.map(r=>r.index),[4]);
  assert.deepEqual(a.next.map(r=>r.index),[6,5]);
  assert.deepEqual(a.finished.map(r=>r.index),[8]);
  assert.equal(a.sunday,'2027-01-03');
  assert.equal(a.until,'2027-01-10');
  assert.equal(Tracks.agenda(doc(steps).projects,'2027-01-03').week.length,0);
  assert.equal(Tracks.agenda(doc(steps).projects,'2027-01-04').today[0].index,5);
});
test('roadmap estimates never become deadlines, completed and paused projects stay off the list',()=>{
  const paused={...project,phase:'pause',steps:[step(now)]};
  const completed={...project,status:'done',steps:[step(now)]};
  const future={...project,start:'2027-01-04',end:'2027-01-08',status:'plan'};
  const a=Tracks.agenda([project,paused,completed,future,{...project,end:'2026-12-27'}],now);
  assert.deepEqual(a.progress,[project]);
  assert.deepEqual(a.planned,[future]);
  assert.equal(a.today.length+a.next.length+a.week.length+a.past.length,0);
});
test('follow-ups stay in sight ahead of batched results and below hard deadlines',()=>{
  const steps=[step(now,'result','09:00'),step(now,'check'),step(now),step(now,'event','11:00')];
  const a=Tracks.agenda(doc(steps).projects,now,'13:00');
  assert.deepEqual(a.today.map(r=>r.s.kind),['due','check','result','event']);
});
test('agenda escapes content, shows all urgent deadlines and only defers checks',()=>{
  const data=doc([step(now,'check'),step(now,'result'),step(now,'event'),...Array(5).fill(step(now))]);
  const panel=Views.page(data,{now,time:'12:00',page:'home',track:'all'}).split('</footer>')[0];
  assert.match(panel,/오늘 마감 .*5건/);
  assert.match(panel,/&lt;project&gt;/);
  assert.doesNotMatch(panel,/<task>|<project>/);
  assert.equal(panel.match(/data-act="tomorrow"/g).length,1);
  assert.equal(panel.split('<details')[0].match(/data-act="tick"/g).length,5);
});
test('imports, project edits and roadmap navigation retain independent action dates',()=>{
  const old=doc([step(now)]).projects[0];
  const edited=Tracks.change(old,{...old,start:'2026-12-01',end:'2026-12-02'},now);
  const imported=Tracks.importData(doc([]),{type:'my-tracks-pack-v1',projects:[{...edited,id:'new',url:'https://example.org/'}]});
  assert.equal(Tracks.agenda(imported.projects,now).today[0].p.id,'new');
  assert.equal(Tracks.suggestedStart(imported.projects,now),'2026-12-21');
  assert.equal(Tracks.windowBar('2026-12-21',28,edited),null);
  assert.equal(Tracks.windowBar('2026-12-01',28,edited).left,0);
  assert.equal(Tracks.validate(imported).projects[1].events[0].date,now);
});
