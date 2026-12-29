'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');

async function navigate(page,id){
  if(!await page.locator('#side').isVisible()) await page.locator('#bar [data-act=sidebar]').click();
  const link=page.locator('#side nav [data-act=page][data-id="'+id+'"]');
  await link.click();
  assert.equal(await link.getAttribute('aria-current'),'page');
  assert.ok(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth),id+' exceeds viewport');
}

async function save(page){
  await page.locator('#editor [type=submit]').click();
  await page.locator('#editor').waitFor({state:'detached'});
}

const item=(page,id)=>page.locator('#main [data-act=edit][data-id="'+id+'"]').first();

test('automatic types, stage overrides and cumulative results survive desktop and phone edits',async t=>{
  const browser=await startBrowser(t);
  if(!browser) return;
  const metrics={
    entries:{label:'응모',unit:'건',kind:'count',source:'확인된 내역',points:{'2026-12-26':5,'2026-12-29':7}},
    earned:{label:'입금',unit:'원',kind:'income',source:'확인된 내역',points:{'2026-12-29':12000}}
  };
  const server=await fixture([
    {id:'entries',title:'이벤트 응모',metrics},
    {id:'book',title:'독서 기록 앱 개발',status:'done'}
  ]);
  const errors=[];
  const pc=await openBoard(browser,server,1280,errors);
  await pc.locator('#bar [data-act=add]').click();
  const form=pc.locator('#editor');
  for(const [title,label] of [['이벤트 응모','지속 활동'],['독서 기록 앱 개발','프로젝트'],['디자인 공모전 지원','기회 추적']]){
    await form.locator('[name=title]').fill(title);
    assert.ok((await form.locator('[name=workType] option:checked').textContent()).includes(label));
    assert.equal(await form.locator('[name=stage]').isVisible(),label==='기회 추적');
  }
  await form.locator('[name=stage]').selectOption('review');
  await save(pc);
  const phone=await openBoard(browser,server,390,errors);
  for(const page of [pc,phone]){
    await navigate(page,'ongoing');
    await item(page,'entries').waitFor();
    assert.match(await page.locator('#main').innerText(),/7\s*건/);
    assert.equal(await item(page,'book').count(),0);
    await navigate(page,'gains');
    assert.match(await page.locator('#main').innerText(),/12,000\s*원/);
    await navigate(page,'archive');
    await item(page,'book').waitFor();
    await navigate(page,'opportunity');
    await page.locator('#main').getByText('디자인 공모전 지원',{exact:true}).first().waitFor();
    assert.equal(await item(page,'entries').count(),0);
  }
  await navigate(phone,'ongoing');
  await item(phone,'entries').click();
  const editor=phone.locator('#editor');
  await editor.locator('[name=workType]').selectOption('opportunity');
  await editor.locator('[name=stage]').selectOption('selected');
  await save(phone);
  const saved=await server.read('entries');
  assert.equal(saved.workType,'opportunity');
  assert.equal(saved.stage,'selected');
  assert.deepEqual(saved.metrics,metrics);
  await pc.locator('#sync').click();
  await item(pc,'entries').click();
  assert.equal(await form.locator('[name=stage]').inputValue(),'selected');
  await form.locator('[name=workType]').selectOption('');
  assert.equal(await form.locator('[name=stage]').isVisible(),false);
  await save(pc);
  const restored=await server.read('entries');
  assert.equal(restored.workType,undefined);
  assert.equal(restored.stage,undefined);
  assert.deepEqual(restored.metrics,metrics);
  await phone.locator('#sync').click();
  await item(phone,'entries').waitFor();
  const value=phone.locator('#metric-form [name=metricValue]');
  const record=phone.locator('[data-act=metrics][data-id=entries]');
  for(const n of [9,10]){
    await record.click();
    await phone.locator('#metric-form [name=metricKey]').selectOption('entries');
    await value.fill(String(n));
    await phone.locator('#metric-form [type=submit]').click();
    await phone.locator('#metric-form').waitFor({state:'detached'});
  }
  assert.deepEqual((await server.read('entries')).metrics.entries.points,{'2026-12-26':5,'2026-12-29':10});
  await pc.locator('#sync').click();
  await navigate(pc,'ongoing');
  await pc.locator('.metric-line').filter({hasText:'10건'}).waitFor();
  assert.deepEqual(errors,[]);
});
