'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {fixture,openBoard,startBrowser}=require('./support/browser.cjs');
const context=vm.createContext({URL,icons:{},crypto:require('node:crypto').webcrypto});
for(const name of ['model','sites','views','sync']){
  const filename=require('node:path').resolve(__dirname,'../docs/'+name+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}
const {Tracks,Views,SiteBook,mergeBoard}=vm.runInContext('({Tracks,Views,SiteBook,mergeBoard})',context);
const base={type:'my-tracks-v1',projects:[],weeks:{}};
const fields={title:' 테스트 ',kind:'service',access:'public',url:'https://sample.test',checked:'2027-01-01'};
const [site]=SiteBook.save([],'',fields);
const local={title:'작업본',kind:'tool',access:'local',folder:'C:\\Example\\test.html'};

test('pages remain optional and reject unsafe addresses and duplicate records in backups',()=>{
  assert.equal(Tracks.validate(base),base);
  assert.equal(site.title,'테스트');
  assert.equal(Tracks.validSite(site),true);
  for (const bad of [{url:'file:///x'},{admin:'https://user:pw@example.test'},{repo:'javascript:alert(1)'},
    {title:' '},{id:'" data-act="edit'},{checked:'2027-02-29'},{kind:'other'},{access:'local'},
    {pinned:'yes'},{projectId:'<x>'},{folder:'x'.repeat(301)},{note:'x'.repeat(401)}]) {
    assert.throws(()=>Tracks.validate({...base,sites:[{...site,...bad}]}));
  }
  assert.equal(Tracks.validSites([site,{...site,url:'https://other.test/'}]),false);
  assert.equal(Tracks.validSites([site,{...site,id:'second',url:fields.url+'/'}]),false);
  assert.equal(Tracks.validSites('invalid'),false);
  const [changed]=SiteBook.save([site],site.id,{...fields,archived:'on',pinned:'on'});
  assert.equal(changed.archived && changed.pinned,true);
  assert.equal(changed.checked,fields.checked);
  assert.equal(site.archived,false);
  assert.throws(()=>SiteBook.save([changed],'',{...fields,url:'https://SAMPLE.TEST/'}),/이미 등록/);
  assert.throws(()=>SiteBook.save([],site.id,fields),/다시 열어/);
  assert.throws(()=>SiteBook.save([],'',{...fields,url:''}),/주소를 입력/);
  assert.throws(()=>SiteBook.save([],'',{...fields,url:'data:text/html,test'}),/http/);
  assert.throws(()=>SiteBook.save([],'',{...local,folder:''}),/경로/);
  assert.throws(()=>SiteBook.save([],'',{...local,url:fields.url}),/비우고/);
  const [file]=SiteBook.save([],'',local);
  assert.throws(()=>SiteBook.save([file],'',{...local,folder:'c:/example/test.html'}),/이미 등록/);
  assert.equal(SiteBook.save([site],site.id,{...fields,url:fields.url+'/v2'})[0].checked,'');
  const full=Array.from({length:500},(_,i)=>({...site,id:'record-'+i,url:fields.url+'/'+i}));
  assert.throws(()=>SiteBook.save(full,'',local),/500개/);
});

test('site edits merge by id and preserve remote reports, projects and other devices',()=>{
  const [other]=SiteBook.save([],'',local);
  const start={...base,sites:[site,other]};
  const mine={...start,sites:[{...site,pinned:true},other]};
  const theirs={...start,sites:[site,{...other,note:'경로 변경'}],reports:{week:{trend:'keep'}},projects:[{id:'p'}]};
  const result=mergeBoard(start,mine,theirs);
  assert.equal(result.sites[0].pinned,true);
  assert.equal(result.sites[1].note,'경로 변경');
  assert.equal(result.reports.week.trend,'keep');
  assert.equal(result.projects[0].id,'p');
  assert.equal(mergeBoard(start,mine,{...start,sites:[other]}),null);
  assert.equal(mergeBoard(base,{...base,sites:[site]},{...base,sites:[{...site,id:'dup'}]}),null);
  assert.equal(mergeBoard(start,{...base,sites:[]},start).sites.length,0);
  assert.equal(mergeBoard(base,base,base).sites,undefined);
});

test('site directory and editor escape external titles, project names, paths and notes',()=>{
  const special={...site,title:'" <script>',note:'<img src=x>',projectId:'sample',folder:'<a bad>'};
  const projects=[{id:'sample',title:'</option><img src=y>'}];
  const html=Views.page({...base,sites:[special],projects},{page:'sites',track:'all'});
  assert.doesNotMatch(html+Views.siteEditor(special,projects),/<script>|<img|<a bad>/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/rel="noopener noreferrer"/);
  assert.match(html,/data-act="edit"/);
  assert.match(Views.siteEditor(undefined,projects),/페이지 추가/);
  assert.doesNotMatch(Views.page({...base,sites:[special]},{page:'sites',siteGroup:'archive'}),/site-row/);
});

test('YouTube collects channel URLs without including videos, other hosts or archived pages',()=>{
  const urls=['www.youtube.com/@테스트','youtube.com/channel/UCabc','m.youtube.com/@sample/shorts',
    'youtube.com/watch?v=123','youtube.com/shorts/123','youtube.com.example.org/@other','youtube.com/@archived'];
  const sites=urls.map((host,i)=>({...site,id:'row'+i,url:'https://'+host,archived:i===6,admin:'https://studio.youtube.com/'}));
  const html=Views.page({...base,sites},{page:'sites',siteGroup:'youtube'});
  assert.equal(html.match(/class="site-row /g).length,3);
  assert.match(html,/>Studio</);
  assert.doesNotMatch(html,/row[3456]/);
});

test('weekly channel history survives edits, validates numbers and compares only matching weeks',()=>{
  const history={'2027-01-03':{views:100,subscribers:0},'2027-01-10':{views:105,subscribers:3},
    '2027-01-17':{views:84,subscribers:3},'2027-01-31':{subscribers:1}};
  const s={...site,url:'https://www.youtube.com/@sample',youtube:{id:'UC'+'a'.repeat(22),history}};
  assert.ok(Tracks.validSite(s));
  const edited=SiteBook.save([s],s.id,{...s,title:'renamed'})[0];
  assert.deepEqual(edited.youtube,s.youtube);
  const html=Views.page({...base,sites:[edited]},{page:'sites',siteGroup:'youtube',now:'2027-02-12'});
  for(const label of ['+5회 (+5.0%)','+3명','-21회 (-20.0%)','전주 기록 없음','미확인','최근 기록 확인 필요','이전 기록 3건'])
    assert.ok(html.includes(label),label);
  assert.doesNotMatch(html,/Infinity|NaN|-2명/);
  for(const bad of [{views:-1},{subscribers:0.1},{views:'2K'},{other:3}])
    assert.equal(Tracks.validSite({...s,youtube:{...s.youtube,history:{'2027-01-10':bad}}}),false);
});

test('public channel collection skips rounded and unavailable counts and keeps same-day evidence',async()=>{
  const {collect,parseCounts}=require('../scripts/youtube.cjs');
  assert.deepEqual(parseCounts('1 subscriber\n  12,456 views\n7 videos'),{subscribers:1,views:12456});
  assert.deepEqual(parseCounts('1.2K views\nNo subscribers'),{subscribers:0});
  const s={...site,url:'https://www.youtube.com/@test'},id='UC'+'a'.repeat(22),date='2027-01-03';
  const doc={sites:[s,{...s,archived:true},site]};
  assert.deepEqual(await collect(doc,date,async()=>({id,counts:{views:100,subscribers:3}})),[]);
  assert.equal((await collect(doc,date,async()=>({id,counts:{views:101}}))).length,1);
  assert.equal((await collect(doc,date,async()=>({id:'UC'+'b'.repeat(22),counts:{views:5}}))).length,1);
  assert.equal((await collect(doc,date,async()=>{throw Error()})).length,1);
  assert.deepEqual(s.youtube.history,{[date]:{views:101,subscribers:3}});
});

test('search combines keywords and kind, counts results and handles an empty set',()=>{
  const rows=[{dataset:{kind:'tool',search:'Web 도구'}},{dataset:{kind:'work',search:'Web 영상'}}];
  const total={},empty={};
  const root={querySelectorAll:()=>rows,querySelector:q=>q==='#site-count'?total:empty};
  SiteBook.filter(root,{siteQuery:' w EB ',siteKind:'work'});
  assert.equal(total.textContent,'1개');
  assert.equal(rows[0].hidden && empty.hidden,true);
  SiteBook.filter(root,{siteQuery:'none'});
  assert.equal(empty.hidden,false);
  SiteBook.filter(root,{siteKind:'all'});
  assert.equal(total.textContent,'2개');
});

test('PIN-gated desktop and phone share page records, favorites, archive and removal',async t=>{
  const browser=await startBrowser(t);
  if(!browser) return;
  const server=await fixture(),errors=[];
  const desk=await openBoard(browser,server,1380,errors);
  const initial=await server.read();
  await desk.locator('#main [data-act=page][data-id=sites]').click();
  assert.match(desk.url(),/#sites$/);
  await desk.locator('#bar [data-act=siteEdit]').click();
  const fill=async(page,values)=>{
    for(const [name,value] of Object.entries(values)){
      const field=page.locator('#site-form [name='+name+']');
      if(['kind','access','projectId'].includes(name)) await field.selectOption(value);
      else await field.fill(value);
    }
  };
  const save=async page=>{
    await page.locator('#site-form [type=submit]').click();
    await page.locator('#site-form').waitFor({state:'hidden'});
  };
  const group=(page,id)=>page.locator('[data-act=siteGroup][data-id='+id+']').click();
  const fits=async page=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await fill(desk,{...fields,admin:fields.url+'/admin',repo:fields.url+'/repo',folder:local.folder,projectId:'sample',note:'관리 메모'});
  await save(desk);
  await desk.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:text=>{window.copied=text;}}}));
  await desk.locator('[data-act=siteCopy]').click();
  assert.equal(await desk.evaluate(()=>window.copied),fields.url);
  await desk.locator('[data-act=sitePath]').click();
  assert.equal(await desk.evaluate(()=>window.copied),local.folder);
  const star=desk.locator('.site-star');
  await star.click();
  await desk.locator('.site-star[aria-pressed=true]').waitFor();
  await fits(desk);
  const phone=await openBoard(browser,server,390,errors,'#sites/youtube');
  assert.equal(await phone.locator('[data-id=youtube][aria-pressed=true]').count(),1);
  await group(phone,'pinned');
  assert.match(phone.url(),/#sites$/);
  assert.equal(await phone.locator('.site-actions a').count(),3);
  assert.equal(await phone.locator('.site-actions [data-act=edit]').getAttribute('data-id'),'sample');
  await fits(phone);
  await phone.locator('#site-query').fill('관리메모');
  assert.equal(await phone.locator('#site-count').innerText(),'1개');
  await phone.locator('#site-kind').selectOption('tool');
  await phone.locator('[data-act=siteReset]').click();
  await phone.locator('.site-row [data-act=siteEdit]').click();
  await phone.locator('#site-form [name=archived]').check();
  await save(phone);
  await group(phone,'all');
  assert.equal(await phone.locator('.site-row').count(),0);
  await group(phone,'archive');
  await phone.locator('.site-row [data-act=siteEdit]').click();
  await phone.locator('#site-form [name=archived]').uncheck();
  await fill(phone,{access:'private'});
  await save(phone);
  await phone.locator('#bar [data-act=siteEdit]').click();
  await fill(phone,{...local,folder:'C:\\'+('long-folder\\'.repeat(16))+'test.html'});
  await save(phone);
  await phone.setViewportSize({width:320,height:720});
  await fits(phone);
  await group(phone,'local');
  assert.equal(await phone.locator('.site-actions a').count(),0);
  await desk.locator('#sync').click();
  await desk.locator('.site-access.local').waitFor();
  assert.equal(await desk.locator('.site-access.private').count(),1);
  await group(desk,'local');
  await desk.locator('.site-row [data-act=siteEdit]').click();
  desk.once('dialog',dialog=>dialog.accept());
  await desk.locator('[data-act=siteRemove]').click();
  await desk.locator('#site-form').waitFor({state:'hidden'});
  assert.equal(await desk.locator('.site-row').count(),0);
  await phone.locator('#sync').click();
  await phone.locator('#site-empty').waitFor();
  assert.deepEqual(await server.read(),initial);
  await group(phone,'all');
  await phone.locator('#bar [data-act=sidebar]').click();
  await phone.locator('#side [data-act=lock]').click();
  await phone.locator('#pin-pad .pinpad').waitFor();
  assert.equal(await phone.locator('.site-row').count(),0);
  assert.deepEqual(errors,[]);
});
