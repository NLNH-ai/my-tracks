'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startBrowser,fixture,openBoard,origin}=require('./support/browser.cjs');
const scheduled=[
  {text:'샘플 제출',kind:'due',date:'2026-12-29',time:'09:00',done:false},
  {text:'알림 점검',kind:'check',date:'2026-12-29',done:false},
  {text:'선정 결과',kind:'result',date:'2027-01-01',done:false},
  {text:'새해 모임',kind:'event',date:'2027-01-04',time:'19:30',done:false}
];

test('PIN, four schedule types and synchronized agenda actions across desktop and mobile',async t=>{
  const browser=await startBrowser(t);
  if(!browser) return;
  const server=await fixture(), errors=[];
  const pc=await openBoard(browser,server,1280,errors);
  await pc.locator('#bar [data-act=search]').click();
  await pc.locator('#results [data-id=sample]').click();
  const submit=pc.locator('#editor [type=submit]');
  const first=pc.locator('#steps .step').first();
  await first.getByLabel('일정 종류').selectOption('due');
  await first.locator('[type=time]').fill('03:00');
  await submit.click();
  assert.match(await pc.locator('#toast').textContent(),/할 일/);
  await first.locator('[type=text]').fill('임시');
  await submit.click();
  assert.match(await pc.locator('#toast').textContent(),/날짜/);
  assert.deepEqual((await server.read()).steps,[]);
  await first.getByLabel('일정 종류').selectOption('');
  assert.equal(await first.locator('[type=time]').inputValue(),'');
  for(const [index,item] of scheduled.entries()){
    if(index) await pc.locator('[data-act=step]').click();
    const row=pc.locator('#steps .step').nth(index);
    await row.locator('[type=text]').fill(item.text);
    await row.getByLabel('일정 종류').selectOption(item.kind);
    await row.getByLabel('할 일 날짜').fill(item.date);
    if(item.time) await row.locator('[type=time]').fill(item.time);
  }
  await submit.click();
  await pc.locator('#editor').waitFor({state:'detached'});
  assert.deepEqual((await server.read()).steps,scheduled);
  assert.deepEqual((await server.read()).outputs,[{text:'소개 자료',done:true}]);

  const phone=await openBoard(browser,server,390,errors);
  for(const page of [pc,phone]){
    const agenda=page.locator('.agenda');
    assert.equal(await agenda.locator('.agenda-head strong').textContent(),'1건');
    for(const [i,item] of scheduled.entries()){
      const column=agenda.locator('.agenda-column').nth([0,0,1,2][i]);
      const row=column.locator('.agenda-row.'+item.kind).filter({hasText:item.text});
      await row.waitFor();
      if(item.time) assert.ok((await row.locator('time').textContent()).includes(item.time));
    }
    assert.equal(await agenda.locator('[data-act=tomorrow]').count(),1);
    assert.ok(await agenda.evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  const action=(page,name)=>page.locator(`.agenda [data-act="${name}"][data-index="1"]`);
  const save=async (page,name)=>{
    const done=page.waitForResponse(r=>r.url()===origin+'/api/board' && r.request().method()==='PUT');
    await action(page,name).click();
    assert.equal((await done).status(),200);
  };
  await save(phone,'tomorrow');
  const moved={...scheduled[1],date:'2026-12-30'};
  assert.deepEqual((await server.read()).steps[1],moved);
  await phone.locator('.agenda-column').nth(1).locator('.agenda-row.check').waitFor();
  await save(phone,'tick');
  assert.deepEqual((await server.read()).steps[1],{...moved,done:true});
  await action(phone,'reopen').waitFor({state:'attached'});
  await pc.locator('#sync').click();
  await pc.locator('.agenda details[data-section=finished] summary').click();
  await save(pc,'reopen');
  assert.deepEqual((await server.read()).steps[1],moved);
  await action(pc,'tick').waitFor();
  await phone.locator('#sync').click();
  await action(phone,'tick').waitFor();
  assert.deepEqual(errors,[]);
});
