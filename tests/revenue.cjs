'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Tracks=vm.runInNewContext(fs.readFileSync(__dirname+'/../docs/model.js','utf8')+';Tracks',{URL});
const filename=require('node:path').resolve(__dirname,'../docs/revenue.js');
const R=vm.runInNewContext(fs.readFileSync(filename,'utf8')+';Revenue',{Tracks},{filename});
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');
const p={id:'product',title:'테스트 <제품>',category:'AI 서비스',focus:'검증',track:'online',notes:'',status:'active',steps:[],events:[],start:'2026-12-01',end:'2027-01-01',tentative:false,url:''};
const month='2026-12';
const input={...R.plan(p),amount:'1200000',cost:'50000',source:'판매 내역'};
const doc=item=>({type:'my-tracks-v1',projects:[item],weeks:{}});
const ranked=(id,rank,group,track='online')=>({...p,id,track,title:'항목 '+id,
  business:{...R.infer(p),reviewed:'2026-12-27',reason:'가격 <비교>',next:'고객 문의 확인'},
  salesPriority:{group,rank,label:'제안 <샘플>'}});

test('sales priorities use the full board order independently of work status and paused steps',()=>{
  const a={...ranked('one',1,'focus'),status:'done'},b=ranked('two',2,'test');
  for(const patch of [{rank:0},{rank:1.5},{rank:501},{group:'constructor'},{label:' '},{label:'x'.repeat(51)}]){
    assert.throws(()=>Tracks.validate(doc({...b,salesPriority:{...b.salesPriority,...patch}})));
  }
  const paused={...a,steps:[{done:false,text:'할 일',resume:{kind:'hold',point:'대기',date:'2026-12-26',priority:{rank:9,action:'later',why:'별도 기준'}}}]};
  const saved=R.save(paused,month,{...input,next:'새로운 행동'});
  Tracks.validate(doc(saved));
  assert.deepEqual(saved.salesPriority,a.salesPriority);
  assert.deepEqual(saved.steps,paused.steps);
  const list=[p,b,saved],helpers={esc:s=>String(s??'').replaceAll('<','&lt;'),button:()=>'',empty:()=>''};
  const html=R.priorities(list,{},helpers);
  assert.match(html,/새로운 행동/);
  assert.match(html,/검토 전/);
  assert.doesNotMatch(html,/<샘플>|<비교>/);
  assert.ok(html.indexOf('항목 one')<html.indexOf('항목 two'));
  assert.equal(list[0],p);
  const filtered=R.priorities([b],{priorityGroup:'test'},helpers);
  assert.match(filtered,/priority-number">2</);
  assert.doesNotMatch(filtered,/항목 one/);
  assert.match(R.priorities([],{priorityGroup:'pending'},helpers),/priority-empty/);
});

test('176 activities on phone and PC show global ranks, searchable groups and unranked additions behind PIN',async t=>{
  const browser=await startBrowser(t); if(!browser)return;
  const groups=['focus','test','keep','hold','outside'];
  const extras=Array.from({length:175},(_,i)=>ranked('row-'+(i+1),i+1,groups[i<2?0:1+(i%4)],i%2?'life':'online'));
  const server=await fixture(extras.reverse()),errors=[];
  for (const width of [1280,360]){
    const page=await openBoard(browser,server,width,errors,'#priorities');
    await page.locator('.priority-plan').waitFor();
    assert.equal(await page.locator('.priority-row').count(),176);
    assert.equal(await page.locator('.priority-focus article').count(),2);
    assert.equal(await page.locator('.priority-row .priority-number').first().innerText(),'1');
    const group=key=>page.locator('[data-act=priorityGroup][data-id="'+key+'"]');
    await group('focus').click();
    assert.equal(await page.locator('.priority-row').count(),2);
    await page.locator('#priority-query').fill('ROW-2');
    assert.equal(await page.locator('.priority-row:visible').count(),1);
    await page.locator('[data-act=filter][data-id=online]').click();
    assert.ok(await page.locator('#priority-empty').isVisible());
    await page.locator('[data-act=filter][data-id=life]').click();
    await page.locator('.priority-row summary').click();
    assert.equal(await page.locator('.priority-number').innerText(),'2');
    assert.match(await page.locator('.priority-row').innerText(),/가격 <비교>/);
    assert.ok(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('.priority-plan [data-id=revenue]').click();
    await page.locator('.rev-goal').waitFor();
    assert.match(await page.locator('.rev-item summary').first().innerText(),/1순위/);
    await page.locator('#main [data-id=priorities]').click();
    await group('pending').click();
    assert.equal(await page.locator('.priority-row').count(),1);
    await page.context().close();
  }
  assert.deepEqual(errors,[]);
});
test('new projects, non-sales and indirect work get separate plans',()=>{
  for (const [title,key] of [['시범 SaaS','product'],['입사 지원','other'],['외주 제작','service'],['AI 공모전','support'],['설문 참여','other']]){
    const b=R.infer({...p,title});
    assert.equal(b.path,key);
    assert.ok(Tracks.validBusiness(b));
  }
  assert.equal(R.infer({...p,category:'영상 제작'}).path,'media');
  assert.equal(R.infer({...p,category:'기타'}).path,'other');
});
test('confirmed monthly snapshots replace totals, retain overrides and ignore rewards',()=>{
  const one=R.save({...p,metrics:{first:{kind:'level',points:{'2026-12-29':70000}}}},month,input);
  assert.equal(one.manualBusiness,undefined);
  const two=R.save(one,month,{...input,risk:'2',price:'10000',units:'300'});
  assert.equal(R.plan(two).risk,2);
  assert.equal(R.summary([two],month).amount,1200000);
  assert.equal(R.summary([two],month).cost,50000);
  assert.equal(R.summary([two],month).remaining,8800000);
  const jan=R.save(two,'2027-01',{...input,amount:'0',cost:'',reset:'on'});
  assert.equal(R.plan(jan).risk,3);
  assert.equal(R.summary([jan],'2027-01').count,1);
  assert.equal(R.summary([jan],'2027-01').cost,null);
  assert.equal(R.summary([jan],'2027-02').count,0);
  const cleared=R.save(jan,month,{...input,amount:'',cost:'',source:'',clear:'on'});
  assert.equal(R.summary([cleared],month).count,0);
  assert.equal(cleared.sales['2027-01'].amount,0);
  assert.ok(R.form(two,month).includes('&lt;제품&gt;'));
});
test('reject invalid estimates, negative sales, missing sources, malformed backup and accidental deletion',()=>{
  for (const v of [{price:'1'},{risk:'0'},{amount:'-1'},{source:''},{amount:''},{cost:'1.5'}])assert.throws(()=>R.save(p,month,{...input,...v}));
  const one=R.save(p,month,input);
  assert.throws(()=>R.save(one,month,{...input,amount:'',cost:'',source:''}));
  Tracks.validate(doc(one));
  assert.throws(()=>Tracks.validate(doc({...p,sales:{'2026-13':one.sales[month]}})));
  assert.throws(()=>Tracks.validate(doc({...p,business:{...input,path:'constructor'}})));
});
test('Sunday analysis is escaped, month scoped and preserved by validation',()=>{
  const reports={'2026-12-27':{trend:'a',results:'b',care:'c',reuse:'d',revenue:'<review>'}};
  Tracks.validate({...doc(p),reports});
  const ui={now:'2026-12-30'};
  const helpers={esc:s=>s.replaceAll('<','&lt;'),button:()=>'',empty:()=>''};
  const html=R.page([p],[p],ui,helpers,reports);
  assert.ok(html.includes('&lt;review>'));
  assert.ok(!R.page([p],[p],{...ui,revenueMonth:'2026-11'},helpers,reports).includes('&lt;review>'));
  reports['2026-12-27'].revenue=5;
  assert.throws(()=>Tracks.validate({...doc(p),reports}));
});
test('PIN-only desktop to phone sync, targets, filters and month history',async t=>{
  const browser=await startBrowser(t); if(!browser)return;
  const server=await fixture([{...p,business:{...R.plan(p),price:50000,units:200,reviewed:'2026-12-27'}}]),errors=[];
  const desk=await openBoard(browser,server,1280,errors,'#revenue');
  await desk.locator('.rev-goal').waitFor();
  assert.ok((await desk.locator('.rev-goal').innerText()).includes('매출 미확인'));
  await desk.locator('.rev-case').click();
  const form=desk.locator('#sales-form');
  await form.locator('[name=amount]').fill('1200000');
  await form.locator('[name=cost]').fill('50000');
  await form.locator('[name=source]').fill('판매 내역');
  await form.locator('[name=risk]').selectOption('2');
  await form.locator('[type=submit]').click();
  await form.waitFor({state:'detached'});
  assert.equal((await server.read('product')).manualBusiness.risk,2);
  const phone=await openBoard(browser,server,375,errors,'#revenue');
  await phone.locator('.rev-goal').waitFor();
  assert.match(await phone.locator('.rev-goal').innerText(),/1,200,000원/);
  await phone.locator('[data-id="2-3"]').click();
  assert.equal(await phone.locator('.rev-item').count(),1);
  await phone.locator('#sales-query').fill('없는 내용');
  assert.ok(await phone.locator('#sales-empty').isVisible());
  await phone.locator('[aria-label="이전 달"]').click();
  assert.match(await phone.locator('.rev-goal').innerText(),/매출 미확인/);
  await phone.locator('[aria-label="다음 달"]').click();
  await phone.locator('.rev-item summary').click();
  await phone.locator('[data-act=salesEdit].primary').click();
  for (const selector of ['#main','#modal'])assert.ok(await phone.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector);
  assert.deepEqual(errors,[]);
});
