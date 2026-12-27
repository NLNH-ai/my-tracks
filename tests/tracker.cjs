const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Tracks = require('node:vm').runInNewContext(fs.readFileSync(__dirname+'/../docs/model.js','utf8')+'\n;Tracks',{URL});
const Views = require('node:vm').runInNewContext(fs.readFileSync(__dirname+'/../docs/views.js','utf8')+'\n;Views',{Tracks,icons:{}});
const a = {id:'a',track:'online',category:'웹 개발',title:'A <site>',status:'active',start:'2026-12-23',end:'2026-12-27',focus:'테스트',tentative:false,events:[],notes:'',url:'',steps:[]};
const b = {...a,id:'b',track:'life',title:'B',status:'plan',after:'a',outputs:[{text:'영상',done:true},{text:'소개글',done:false}]};
const doc = {type:'my-tracks-v1',projects:[a,b],weeks:{}};
test('sidebar opens the private studio in the same tab without parameters',()=>{
  for (const page of Object.keys(Views.pages)) {
    const html = Views.side(doc.projects,{page,track:'all',hasPin:true});
    const links = html.match(/<a\b[^>]*>.*?개인 작업실<\/a>/g);
    assert.equal(links?.length,1);
    assert.match(links[0],/href="\.\/studio\/"/);
    assert.match(links[0],/title="같은 PIN으로 열기"/);
    assert.doesNotMatch(links[0],/target=/);
  }
});
test('rolling comparison deduplicates, ignores future events and respects overrides',()=>{
  const events = ['2026-12-23','2026-12-23','2026-11-24'].map(date=>({date,text:'record'}));
  const items = [{...a,inferred:'career',direction:'money',events},{...b,events:[{date:'2027-01-01'}]}];
  const stats = Tracks.overview(items,'2026-12-24');
  assert.equal(stats[0].recent.length,1);
  assert.equal(stats[0].previous,1);
  assert.equal(stats[1].recent.length,0);
  assert.equal(Tracks.lane('pause'),'plan');
  assert.equal(Tracks.lane('asset'),'done');
  assert.equal(Tracks.lane('run'),'active');
});
test('weekly reports survive concurrent edits and display safely',()=>{
  const merge = require('node:vm').runInNewContext(fs.readFileSync(__dirname+'/../docs/sync.js','utf8')+'\n;mergeBoard',{Tracks});
  const report = {trend:'<test>',results:'result',care:'care',reuse:'reuse'};
  const remote = {...doc,reports:{'2026-12-24':report}};
  const result = merge(doc,{...doc,projects:[{...a,title:'changed'},b]},remote);
  assert.equal(result.projects[0].title,'changed');
  const html = Views.page(Tracks.validate(result),{page:'home',start:'2026-12-21',now:'2026-12-24'});
  assert.match(html,/&lt;test&gt;/);
  assert.throws(()=>Tracks.validate({...doc,reports:{bad:report}}));
  assert.equal(merge(doc,{...doc,reports:{'2026-12-24':{...report,care:'other'}}},remote),null);
});
test('legacy data, multiple outcomes and search',()=>{
  assert.equal(Tracks.validate(doc),doc);
  assert.equal(Tracks.select(doc.projects,'all','영상')[0],b);
  assert.throws(()=>Tracks.validate({...doc,projects:[{...b,outputs:[{}]}]}));
  assert.throws(()=>Tracks.validate({...doc,projects:[{...b,after:'<script>'}]}));
});
test('start after completion, prevent cycles and allow existing work',()=>{
  const start = {...b,status:'active'};
  assert.ok(Tracks.orderError(doc.projects,b,start));
  assert.equal(Tracks.orderError(doc.projects,null,{...start,after:''}),'');
  assert.ok(Tracks.orderError(doc.projects,a,{...a,after:'b'}));
  assert.equal(Tracks.orderError(doc.projects,a,a),'');
  assert.equal(Tracks.orderError([{...a,status:'done'},b],b,start),'');
});
test('links across tracks and checked outcomes on both views',()=>{
  const ready = {...doc,projects:[{...a,status:'done'},b]};
  for (const page of ['road','board']) {
    const html = Views.page(ready,{page,track:'life',start:'2026-12-21',now:'2026-12-24'});
    assert.match(html,/시작 가능/);
    assert.match(html,/성과 1\/2/);
    assert.match(html,/A &lt;site&gt;/);
  }
  const editor = Views.editor(b,ready.projects);
  assert.match(editor,/value="a" selected/);
  assert.equal(editor.match(/aria-label="성과"/g).length,2);
});
