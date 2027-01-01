'use strict';
const fs=require('node:fs');

// Only full counts in the channel's public About panel. Never sum video cards.
function parseCounts(text) {
  const result={};
  for(const line of text.split('\n').map(x=>x.trim())){
    const m=line.match(/^(No|\d{1,3}(?:,\d{3})+|\d+) (subscriber|view)s?$/i);
    if(!m) continue;
    const value=/^no$/i.test(m[1])?0:Number(m[1].replaceAll(',',''));
    if(Number.isSafeInteger(value)) result[m[2].toLowerCase()+'s']=value;
  }
  return result;
}

async function readChannel(browser,url) {
  const page=await browser.newPage({locale:'en-US',serviceWorkers:'block'});
  try {
    page.setDefaultTimeout(16000);
    await page.route('**/*',r=>['media','image','font'].includes(r.request().resourceType())?r.abort():r.continue());
    await page.goto(url+'?hl=en',{waitUntil:'domcontentloaded'});
    const canonical=await page.locator('link[rel=canonical]').first().getAttribute('href');
    const id=canonical?.match(/^https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})$/)?.[1];
    if(!id) throw Error('channel');
    await page.waitForLoadState('load',{timeout:5000}).catch(()=>{});
    const more=page.locator('yt-page-header-view-model button:visible').filter({hasText:/more/i}).first();
    await more.click();
    const panel=page.locator('ytd-about-channel-renderer:visible').first();
    try { await panel.waitFor({timeout:4500}); }
    catch { await more.click(); await panel.waitFor(); }
    await panel.getByText(/Joined|www\.youtube\.com\//).first().waitFor({state:'attached'});
    return {id,counts:parseCounts(await panel.innerText())};
  } finally { await page.close(); }
}

async function collect(doc,date,read) {
  const warnings=[];
  for(const site of doc.sites||[]){
    if(site.archived || !/^https:\/\/(?:(?:www|m)\.)?youtube\.com\//i.test(site.url)) continue;
    const path=new URL(site.url).pathname.match(/^\/(@[^/]+|(?:channel|user|c)\/[^/]+)(?:\/(?:shorts|videos|featured))?\/?$/)?.[1];
    if(!path) continue;
    try {
      const expected=site.youtube?.id||site.admin?.match(/studio\.youtube\.com\/channel\/(UC[\w-]{22})/)?.[1];
      const {id,counts}=await read('https://www.youtube.com/'+(expected?'channel/'+expected:path));
      if(!/^UC[\w-]{22}$/.test(id)||expected&&expected!==id) throw Error('channel');
      const stats=site.youtube??={id,history:{}};
      const row=stats.history[date]??={};
      for(const key of ['subscribers','views']){
        if(Number.isSafeInteger(counts[key])&&counts[key]>=0) row[key]=counts[key];
        else warnings.push([site.id,key]);
      }
    } catch { warnings.push([site.id,'channel']); }
  }
  return warnings;
}

async function refreshYoutube(doc,date) {
  const {chromium}=require('playwright');
  const browser=await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'});
  try {
    return await collect(doc,date,async url=>{
      try { return await readChannel(browser,url); }
      catch { return readChannel(browser,url); }
    });
  }
  finally { await browser.close(); }
}

module.exports={refreshYoutube,collect,parseCounts};
