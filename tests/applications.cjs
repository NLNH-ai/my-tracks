'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Tracks=vm.compileFunction(fs.readFileSync(__dirname+'/../docs/model.js','utf8')+'\nreturn Tracks;',['module'])();
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');
const date='2026-12-10';
const row={no:1,trackerId:71,eventId:123,date,kind:'research',title:'사용자 <연구>',
  source:'post',url:'https://example.org/survey?a=1&number=2',applyUrl:'https://example.org/form',linkIssue:'missing',
  reward:'선정 시 20,000원'};
const draw={no:2,trackerId:72,date,kind:'draw',title:'공공 만족도 조사',source:'form',
  url:'https://example.org/entry',reward:'추첨 30명 · 커피 쿠폰'};
const offline={no:3,trackerId:73,date,kind:'research',title:'현장 조사',source:'offline',url:'',reward:'금액 미확인'};
const project={id:'sample-study',title:'인터뷰 참여',track:'online',category:'대외활동',status:'wait',
  inferredType:'opportunity',inferredStage:'selected',start:date,end:date,tentative:false,
  url:row.url,notes:'',events:[],steps:[],focus:'일정 확인',applications:[row]};
const validate=projects=>Tracks.validate({type:'my-tracks-v1',weeks:{},projects});

test('application references stay unique across single and grouped projects',()=>{
  const parent={...project,id:'pool',applications:[draw,offline]};
  validate([project,parent]);
  assert.deepEqual(Tracks.select([project,parent],'all','커피 쿠폰'),[parent]);
  assert.deepEqual(Tracks.select([project,parent],'all','#1'),[project]);
  for(const diff of [{no:1},{eventId:123},{trackerId:71}])
    assert.throws(()=>validate([project,{...parent,applications:[{...draw,...diff}]}]));
  assert.throws(()=>validate([{...parent,applications:[draw,draw]}]));
  validate([{...project,applications:undefined}]);
});

test('announcement details require a safe link, an explicit offline exception and a text quote',()=>{
  for(const diff of [{no:0},{trackerId:-1},{date:'2026-02-29'},{kind:'missing'},{title:' '},
    {source:'other'},{url:''},{url:'javascript:alert(1)'},{url:'https://user:pw@example.org/'},
    {applyUrl:'data:text/html,no'},{linkIssue:'invalid'},{source:'offline'},{reward:0},{reward:' '}])
    assert.throws(()=>validate([{...project,applications:[{...row,...diff}]}]));
});

test('PIN list shows application links and rewards on both screens without inflating income',async t=>{
  const browser=await startBrowser(t);
  if(!browser)return;
  const errors=[];
  const server=await fixture([project,
    {...project,id:'log',title:'연구 기록',inferredType:'ongoing',applications:[draw],url:'',
      experiences:[{id:'receipt',trackerId:73,date,title:'현장 조사',type:'study',receipt:'received'}]},
    {...project,id:'offline',title:'대면 참여',applications:[offline],url:'',track:'life'}]);
  for (const width of [390,1360]) {
    const page=await openBoard(browser,server,width,errors,'#applications');
    const rows=page.locator('.offer:visible');
    const search=page.locator('#offer-query');
    assert.equal(await rows.count(),3);
    assert.match(await rows.first().innerText(),/수령 완료/);
    assert.equal(await rows.first().locator('a').count(),0);
    assert.equal(await rows.last().locator('a').first().getAttribute('href'),row.url);
    assert.equal(await rows.last().locator('a').last().getAttribute('href'),row.applyUrl);
    assert.equal(await rows.last().locator('a').last().getAttribute('rel'),'noopener noreferrer');
    assert.equal(await rows.last().locator('.source-issue').innerText(),'원문 404');
    assert.match(await rows.last().innerText(),/사용자 <연구>/);
    assert.ok(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await search.fill('20000');
    assert.equal(await rows.count(),1);
    await page.locator('.offers [data-id=draw]').click();
    assert.equal(await rows.count(),0);
    assert.ok(await page.locator('#offer-empty').isVisible());
    await search.fill('#2');
    assert.match(await rows.innerText(),/커피 쿠폰/);
    await page.locator('.offers [data-id=all]').click();
    await search.fill('사용자');
    await rows.locator('.work-title').click();
    assert.match(await page.locator('.offer-notes').innerText(),/20,000원/);
    await page.locator('#editor [type=submit]').click();
    await page.locator('#editor').waitFor({state:'detached'});
    assert.deepEqual((await server.read(project.id)).applications,[row]);
    await page.locator('.offer-caption [data-id=gains]').click();
    assert.deepEqual(await page.locator('.money-total>strong').allTextContents(),['금액 미확인','금액 미확인']);
    await page.locator('#side [data-id=opportunity]').evaluate(b=>b.click());
    assert.match(await page.locator('.quote').first().innerText(),/20,000원/);
    await page.locator('.offer-shortcut button').click();
    assert.equal(await rows.count(),3);
    assert.match(page.url(),/#applications$/);
    await page.locator('#side [data-act=lock]').evaluate(b=>b.click());
    assert.equal(await page.locator('.offer').count(),0);
  }
  assert.deepEqual(errors,[]);
});
