'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');
const filename=path.resolve(__dirname,'../docs/model.js');
const Tracks=vm.compileFunction(fs.readFileSync(filename,'utf8')+'\nreturn Tracks;',['module'],{filename})();
const samples=[
  {id:'pool',title:'UX 리서치 패널 등록',focus:'등록 완료 · 매칭 대기'},
  {id:'remote',title:'원격 평가',inferredType:'opportunity',inferredArea:'platform',inferredStage:'review'},
  {id:'study',title:'사용자 인터뷰 참여',focus:'지원 완료'},
  {id:'other',title:'아이디어 공모전 지원',focus:'지원 준비'}
];
test('ongoing activity, tester enrolment and research applications remain distinct',()=>{
  assert.deepEqual(samples.map(Tracks.area),['platform','platform','research','other']);
  for(const p of samples)assert.equal(Tracks.workType(p),'opportunity');
  assert.deepEqual(samples.map(Tracks.stage),['registered','review','applied','preparing']);
  assert.equal(Tracks.stage({...samples[0],focus:'등록 완료 여부 미확인'}),'found');
  assert.equal(Tracks.area({...samples[1],area:'other'}),'other');
  assert.equal(Tracks.workType({title:'테스터 모집 앱 개발'}),'project');
  assert.equal(Tracks.workType({title:'매주 유료 테스트 패널 관리'}),'ongoing');
});
test('a bookmarked area opens only after PIN, filters combine and manual changes survive sync',async t=>{
  const browser=await startBrowser(t);
  if(!browser) return;
  const errors=[],server=await fixture(samples);
  const phone=await openBoard(browser,server,390,errors,'#opportunity/platform');
  const rows=page=>page.locator('#main .chance .work-title').allTextContents();
  const filter=(action,id)=>phone.locator('#main [data-act="'+action+'"][data-id="'+id+'"]');
  assert.deepEqual((await rows(phone)).sort(),[samples[0].title,samples[1].title].sort());
  await filter('group','registered').click();
  assert.deepEqual(await rows(phone),[samples[0].title]);
  await filter('area','research').click();
  assert.deepEqual(await rows(phone),[samples[2].title]);
  assert.match(phone.url(),/#opportunity\/research$/);
  await filter('edit','study').click();
  await phone.locator('#editor [name=area]').selectOption('platform');
  await phone.locator('#editor [type=submit]').click();
  await phone.locator('#editor').waitFor({state:'detached'});
  assert.equal((await server.read('study')).area,'platform');
  const pc=await openBoard(browser,server,1360,errors,'#opportunity/platform');
  assert.equal((await rows(pc)).length,3);
  assert.ok(await pc.locator('.area-tabs').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(await phone.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.deepEqual(errors,[]);
});
