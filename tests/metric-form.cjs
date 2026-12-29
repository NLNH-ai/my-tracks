'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const docs = name => fs.readFileSync(__dirname+'/../docs/'+name,'utf8');
const MetricForm = vm.runInNewContext(docs('model.js')+'\n'+docs('metric-form.js')+'\n;MetricForm',{crypto:require('node:crypto')});
const now = '2026-12-29';
const project = {id:'one',title:'<team>',metrics:{entries:{
  kind:'count',label:'<응모>',unit:'건',source:'<기록>',points:{'2026-12-27':8,[now]:9}
}}};
function read(values) {
  const data = {metricKey:'',metricLabel:'입금',metricKind:'income',metricUnit:'건',metricSource:'직접 입력',
    metricDate:now,metricValue:'12,000',...values};
  const elements = Object.fromEntries(Object.entries(data).map(([key,value])=>[key,{value}]));
  elements.metricDate.max = now;
  return MetricForm.read({elements},project);
}

test('escapes labels, preserves metric keys and replaces only the selected date',()=>{
  const html = MetricForm.render(project,now);
  assert.match(html,/&lt;team&gt;/);
  assert.match(html,/&lt;응모&gt;/);
  assert.doesNotMatch(html,/<team>|<응모>|<기록>/);
  const p = read({metricKey:'entries',metricValue:'0'});
  assert.equal(Object.keys(p.metrics).length,1);
  assert.equal(p.metrics.entries.points[now],0);
  assert.equal(p.metrics.entries.points['2026-12-27'],8);
  assert.equal(p.metrics.entries.source,'<기록>');
  assert.equal(project.metrics.entries.points[now],9);
});
test('income and benefits are absolute won totals, levels retain custom units',()=>{
  for (const metricKind of ['income','benefit','level','count']) {
    const p = read({metricKind});
    const [key] = Object.keys(p.metrics).filter(k=>k!=='entries');
    assert.equal(p.metrics[key].points[now],12000);
    assert.equal(p.metrics[key].unit,['income','benefit'].includes(metricKind)?'원':'건');
  }
});
test('refuses invalid amounts, dates, duplicate labels and unknown keys',()=>{
  for (const metricValue of ['', ' ', '-1', '12,34', '1e2', '1.3', '9007199254740992']) {
    assert.throws(()=>read({metricValue}),/정수/);
  }
  for (const metricDate of ['2026-02-30','2026-12-30','']) assert.throws(()=>read({metricDate}),/기준일/);
  for (const invalid of [{metricLabel:' <응모> '},{metricLabel:' '},{metricSource:''},
      {metricKind:'level',metricUnit:''},{metricKey:'missing'},{metricKind:'bad'}]) {
    assert.throws(()=>read(invalid),/지표/);
  }
});

test('date correction, source display and new metric controls fit a narrow dialog',async t=>{
  let chromium;
  try { ({chromium} = require('playwright')); }
  catch(error){
    if(error.code==='MODULE_NOT_FOUND') return t.skip('Install Playwright to run the dialog test.');
    throw error;
  }
  let browser;
  try { browser = await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}); }
  catch(error) {
    if(/executable doesn't exist|not found at/i.test(error.message)) return t.skip('Install Chromium or Chrome.');
    throw error;
  }
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:320,height:700}});
  await page.route('**/*',route=>route.abort());
  await page.setContent('<dialog id="modal"></dialog>');
  await page.addStyleTag({content:docs('style.css')+'\n'+docs('metric-form.css')});
  await page.addScriptTag({content:docs('model.js')+'\n'+docs('metric-form.js')});
  await page.evaluate(({project,now})=>{
    const modal = document.querySelector('dialog');
    modal.innerHTML = MetricForm.render(project,now);
    MetricForm.setup(modal.querySelector('form'),project,now);
    modal.showModal();
  },{project,now});
  const field = name=>page.locator('[name=metric'+name+']');
  assert.match(await page.locator('.metric-last').textContent(),/<기록>/);
  assert.equal(await page.locator('.metric-spec').isVisible(),false);
  assert.equal(await field('Value').inputValue(),'9');
  await field('Date').fill('2026-12-27');
  assert.equal(await field('Value').inputValue(),'8');
  await field('Date').fill('2026-12-28');
  assert.equal(await field('Value').inputValue(),'');
  await field('Key').selectOption('');
  assert.equal(await page.locator('.metric-spec').isVisible(),true);
  await field('Unit').fill('명');
  await field('Kind').selectOption('income');
  assert.equal(await field('Unit').inputValue(),'원');
  assert.equal(await field('Unit').isEditable(),false);
  await field('Kind').selectOption('level');
  assert.equal(await field('Unit').inputValue(),'명');
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
});
