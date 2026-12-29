'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');

const docs=path.resolve(__dirname,'../../docs');
const origin='https://tracks.test';
const pin='123456';

// Share only this in-memory board between two isolated browser contexts.
async function fixture(extras=[]){
  const vault=vm.runInNewContext(fs.readFileSync(path.join(docs,'vault.js'),'utf8')+';Vault',
    {crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob,JSON});
  await vault.open('A'.repeat(24));
  const {salt,proof,wrapped}=await vault.protect(pin);
  const project={id:'sample',title:'연말 프로젝트',track:'online',category:'웹 개발',
    start:'2026-12-28',end:'2027-01-08',status:'active',tentative:false,focus:'제출 준비',
    steps:[],events:[],outputs:[{text:'소개 자료',done:true}],notes:'',url:''};
  let revision=1;
  let payload=await vault.pack({type:'my-tracks-v1',projects:[project,...extras.map(item=>({...project,...item}))],weeks:{}});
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
  return {handle,read:async(id='sample')=>(await vault.unpack(payload)).projects.find(p=>p.id===id)};
}

async function openBoard(browser,server,width,errors,hash=''){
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
  await page.goto(origin+hash);
  await page.locator('#pin-pad .pinpad').waitFor();
  assert.equal(await page.locator('#main').getByText('연말 프로젝트').count(),0);
  await page.keyboard.type(pin);
  await page.locator('#bar [data-act=search]').waitFor();
  return page;
}

async function startBrowser(t){
  let chromium;
  try { ({chromium}=require('playwright')); }
  catch(error){
    if(error.code==='MODULE_NOT_FOUND') return t.skip('Install Playwright to run the browser tests.');
    throw error;
  }
  let browser;
  try { browser=await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}); }
  catch(error){
    if(/executable doesn't exist|not found at/i.test(error.message)) return t.skip('Install Chromium or Chrome.');
    throw error;
  }
  t.after(()=>browser.close());
  return browser;
}

module.exports={startBrowser,fixture,openBoard,origin};
