'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');

const docs=path.resolve(__dirname,'../docs');
const origin='https://tracks.test';
const pin='123456';
const scheduled=[
  {text:'샘플 제출',kind:'due',date:'2026-12-29',time:'09:00',done:false},
  {text:'알림 점검',kind:'check',date:'2026-12-29',done:false},
  {text:'선정 결과',kind:'result',date:'2027-01-01',done:false},
  {text:'새해 모임',kind:'event',date:'2027-01-04',time:'19:30',done:false}
];

// Share only this in-memory board between two isolated browser contexts.
async function fixture(){
  const vault=vm.runInNewContext(fs.readFileSync(path.join(docs,'vault.js'),'utf8')+';Vault',
    {crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob,JSON});
  await vault.open('A'.repeat(24));
  const {salt,proof,wrapped}=await vault.protect(pin);
  const project={id:'sample',title:'연말 프로젝트',track:'online',category:'웹 개발',
    start:'2026-12-28',end:'2027-01-08',status:'active',tentative:false,focus:'제출 준비',
    steps:[],events:[],outputs:[{text:'소개 자료',done:true}],notes:'',url:''};
  let revision=1;
  let payload=await vault.pack({type:'my-tracks-v1',projects:[project],weeks:{}});
  async function handle(route){
    const req=route.request(), url=new URL(req.url()), method=req.method();
    if(url.origin!==origin) return route.abort();
    if(url.pathname==='/api/pin'){
      if(method==='GET') return route.fulfill({json:{salt,wait:0}});
      if(method==='POST' && req.postDataJSON().proof===proof) return route.fulfill({json:{wrapped}});
      return route.fulfill({status:403});
    }
    if(url.pathname==='/api/board'){
      if(req.headers()['x-tracks-access']!==vault.access()) return route.fulfill({status:403});
      if(method==='PUT'){
        const next=req.postDataJSON();
        if(next.revision!==revision) return route.fulfill({status:409});
        payload=next.payload;
        return route.fulfill({json:{revision:++revision}});
      }
      if(+url.searchParams.get('since')===revision) return route.fulfill({status:204});
      return route.fulfill({json:{revision,payload}});
    }
    const file=path.join(docs,url.pathname==='/'?'index.html':url.pathname);
    if(!file.startsWith(docs+path.sep) || !fs.existsSync(file)) return route.fulfill({status:404});
    return route.fulfill({path:file});
  }
  return {handle,read:async()=> (await vault.unpack(payload)).projects[0]};
}

async function openBoard(browser,server,width,errors){
  const context=await browser.newContext({viewport:{width,height:840},locale:'ko-KR',
    timezoneId:'America/Los_Angeles',serviceWorkers:'block'});
  await context.route('**/*',server.handle);
  // Rewrite fetch destinations before any app script runs. No request leaves the test.
  await context.addInitScript(()=>{
    const send=window.fetch.bind(window);
    window.fetch=(input,options)=>{
      const url=new URL(input,location.href);
      return send(url.pathname+url.search,options);
    };
  });
  const page=await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-28T16:00:00Z')); // Tuesday 01:00 KST
  await page.goto(origin);
  await page.locator('#pin-pad .pinpad').waitFor();
  assert.equal(await page.locator('#main').getByText('연말 프로젝트').count(),0);
  await page.keyboard.type(pin);
  await page.locator('#bar [data-act=search]').waitFor();
  return page;
}

test('PIN, four schedule types and synchronized agenda actions across desktop and mobile',async t=>{
  let chromium;
  try { ({chromium}=require('playwright')); }
  catch(error){
    if(error.code==='MODULE_NOT_FOUND') return t.skip('Install Playwright to run the agenda browser test.');
    throw error;
  }
  let browser;
  try { browser=await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}); }
  catch(error){
    if(/executable doesn't exist|not found at/i.test(error.message)) return t.skip('Install Chromium or Chrome.');
    throw error;
  }
  t.after(()=>browser.close());
  const server=await fixture(), errors=[];
  const pc=await openBoard(browser,server,1280,errors);
  await pc.locator('#bar [data-act=search]').click();
  await pc.locator('#results [data-id=sample]').click();
  const submit=pc.locator('#editor [type=submit]');
  const first=pc.locator('#steps .step').first();
  await first.locator('select').selectOption('due');
  await first.locator('[type=time]').fill('03:00');
  await submit.click();
  assert.match(await pc.locator('#toast').textContent(),/할 일/);
  await first.locator('[type=text]').fill('임시');
  await submit.click();
  assert.match(await pc.locator('#toast').textContent(),/날짜/);
  assert.deepEqual((await server.read()).steps,[]);
  await first.locator('select').selectOption('');
  assert.equal(await first.locator('[type=time]').inputValue(),'');
  for(const [index,item] of scheduled.entries()){
    if(index) await pc.locator('[data-act=step]').click();
    const row=pc.locator('#steps .step').nth(index);
    await row.locator('[type=text]').fill(item.text);
    await row.locator('select').selectOption(item.kind);
    await row.locator('[type=date]').fill(item.date);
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
