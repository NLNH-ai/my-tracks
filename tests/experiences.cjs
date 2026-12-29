'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const filename=path.resolve(__dirname,'../docs/model.js');
const Tracks=vm.compileFunction(fs.readFileSync(filename,'utf8')+'\nreturn Tracks;',['module'],{filename})();
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');
const date='2026-12-29';
const row={id:'experience-1',date,title:'인터뷰 <예시>',type:'interview',receipt:'pending',reward:'상품권 <3,000원>'};
const project={id:'activities',title:'참여한 활동',track:'online',focus:'참여 기록',category:'대외활동',
  start:date,end:date,status:'active',tentative:false,notes:'',steps:[],url:'',events:[]};
const validate=experiences=>Tracks.validate({type:'my-tracks-v1',weeks:{},projects:[{...project,experiences}]});

test('activity details cannot turn expected compensation into money or duplicate a record',()=>{
  validate([row]);validate([{...row,receipt:'received',kind:'income',amount:30000,paidDate:date}]);
  assert.throws(()=>validate([row,row]));
  for(const diff of [{id:'bad id'},{date:'2026-02-29'},{title:''},{amount:10,kind:'income'},
    {type:'other'},{paidDate:date},{receipt:'received',amount:-1,kind:'income'},
    {receipt:'received',amount:3000},{receipt:'other'},{reward:500},{confirmedOn:'no'}])
    assert.throws(()=>validate([{...row,...diff}]));
});

test('PIN-protected gains view separates participation, cash, benefits and pending amounts',async t=>{
  const browser=await startBrowser(t);
  if(!browser)return;
  const errors=[];
  const experiences=[row,{...row,id:'paid',title:'사용성 조사',type:'testing',receipt:'received',
    kind:'benefit',amount:5000,paidDate:date},{...row,id:'future',date:'2027-01-01',title:'예정 활동'},
    ...Array.from({length:4},(_,i)=>({...row,id:'r'+i,receipt:'received',title:'연구 '+i,type:'study'}))];
  const metrics={benefits:{source:'수령 기록',label:'받은 쿠폰',kind:'benefit',unit:'원',points:{[date]:5000}}};
  const server=await fixture([{...project,experiences,metrics}]);
  for(const width of [390,1360]){
    const page=await openBoard(browser,server,width,errors,'#gains');
    const view=page.locator('.experience');
    assert.match(await view.innerText(),/참여 경험\s+6건/);
    assert.match(await view.innerText(),/수령 대기\s+상품권 <3,000원>/);
    assert.match(await view.innerText(),/혜택 5,000원/);
    assert.doesNotMatch(await view.innerText(),/예정 활동/);
    assert.equal(await view.locator('li:visible').count(),5);
    await view.locator('summary').click();
    assert.equal(await view.locator('li:visible').count(),6);
    assert.deepEqual(await page.locator('.money-total>strong').allTextContents(),['금액 미확인','5,000원']);
    assert.ok(await view.evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  assert.deepEqual(errors,[]);
});
