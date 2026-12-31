'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startBrowser,fixture,openBoard}=require('./support/browser.cjs');

test('resume view isolates unfinished steps, filters, preserves edits and releases without completing',async t=>{
  const browser=await startBrowser(t);
  if(!browser) return;
  const row=(kind,done=false)=>({text:'다음 행동 '+kind,done,resume:{kind,date:'2026-12-07',point:'초안 <검토>'}});
  const hold=row('hold');
  hold.resume.priority={rank:1,action:'start',why:'첫 "계약" <확인>'};
  const server=await fixture([{id:'paused',title:'중단 테스트',steps:[row('stop'),hold,row('hold',true)]}]);
  const errors=[];
  for(const width of [1280,390]){
    const page=await openBoard(browser,server,width,errors,'#resume');
    const cards=page.locator('.resume-card');
    await cards.first().waitFor();
    assert.equal(await cards.count(),2);
    assert.match(await cards.first().innerText(),/1순위 · 우선 재개/);
    await page.locator('[data-act=resumeFilter][data-id=start]').click();
    assert.equal(await cards.count(),1);
    assert.match(await cards.first().innerText(),/초안 <검토>/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-act=resumeFilter][data-id=hold]').click();
    assert.equal(await cards.count(),1);
    if(width===390){
      await cards.locator('[data-act=edit]').click();
      await page.locator('.resume-fields textarea').nth(1).fill('수정한 지점');
      await page.locator('#editor [type=submit]').click();
      await page.getByText('수정한 지점',{exact:true}).waitFor();
      assert.match(await cards.innerText(),/첫 "계약" <확인>/);
      page.once('dialog',d=>d.accept());
      await cards.locator('[data-act=unpause]').click();
      await cards.waitFor({state:'detached'});
      await page.locator('[data-act=resumeFilter][data-id=all]').click();
      await cards.locator('[data-act=edit]').click();
      assert.equal(await page.locator('#steps [type=checkbox]').nth(1).isChecked(),false);
    }
    await page.context().close();
  }
  assert.deepEqual(errors,[]);
});
