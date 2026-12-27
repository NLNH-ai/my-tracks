'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const chunkSize = 6 * 1024 * 1024;
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(JSON.stringify(value));
const text = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g,'\n');

function readStudio(root) {
  const read = name => text(path.join(root,name));
  const html = read(fs.existsSync(path.join(root,'gallery.template'))?'gallery.template':'index.html');
  const scripts = [...html.matchAll(/<script defer src="([\w-]+\.js)"><\/script>/g)].map(m=>m[1]);
  if (scripts.pop() !== 'studio.js') throw Error('Unexpected gallery template');
  const model = vm.runInNewContext(scripts.map(read).join('\n')+
    '\n;({kinds,pieces,reel,chapters,edition})', {}, {timeout:3000});
  const {pieces,edition,reel}=model;
  const clips = Object.keys(edition.clips);
  const entries = [...pieces,reel];
  const refs = new Set(entries.flatMap(p=>(p.clips||[]).map(([id])=>id)));
  if (!pieces.length || new Set(entries.map(p=>p.id)).size!==entries.length ||
      refs.size!==clips.length || clips.some(id=>!refs.has(id)||!/^[a-zA-Z0-9_-]+$/.test(id))) {
    throw Error('Check project IDs and clip references');
  }
  const resources = new Map();
  for (const id of clips) {
    const name=edition.clips[id];
    if (!/^media\/[\w-]+\.mp4$/.test(name)) throw Error('Invalid video reference');
    resources.set('v:'+id, path.join(root,name));
    edition.clips[id]=true;
  }
  for (const item of pieces) {
    delete item.source;
    for (const link of (item.links||[])) {
      if (/^https:\/\//.test(link[1])) continue;
      if (!/^(?:[\w-]+\/)?[\w-]+\.html$/.test(link[1])) throw Error('Invalid demo link');
      const key='d:'+item.id;
      if (resources.has(key)) throw Error('Duplicate demo key');
      resources.set(key,json(demo(path.join(root,link[1]))));
      link[1]='#demo-'+item.id;
    }
  }
  const body=html.match(/<body[^>]*>([\s\S]+?)<\/body>/)?.[1]
    .replace(/<a id="pdf"[^>]*>[\s\S]*?<\/a>/,'')
    .replace(/<a class="github"[\s\S]*?<\/a>/,'<button id="lock-now" type="button">잠그기</button>')
    .replace(/src="assets\/([\w.-]+)"/g,'data-art="$1"');
  const app=read('studio.js');
  if (!body?.includes('id="lock-now"') || /\.pdf\b/i.test(body) || !app.includes('viewer.play(')) throw Error('Check private viewer integration');
  const art = {};
  const dir=path.join(root,'assets');
  for (const file of fs.readdirSync(dir).sort()) {
    if (!/^[\w-]+\.(webp|svg)$/.test(file)) continue;
    const id = path.parse(file).name;
    if (!['duo','kj','studio','ink','night'].includes(id) && !pieces.some(p=>p.id===id)) continue;
    art[file]=fs.readFileSync(path.join(dir,file)).toString('base64');
  }
  const css=read('style.css').replace('url(assets/PretendardVariable.woff2)','url("__font__")');
  const code='const {pieces,kinds,reel,chapters,edition}='+JSON.stringify(model)+';\nedition.viewer=StudioBridge;\n'+app;
  resources.set('gallery',json({body,css,code,art,count:pieces.length}));
  return {resources, count:pieces.length, videos:clips.length};
}

function demo(file) {
  const dir=path.dirname(file);
  const read=name=>text(path.join(dir,name));
  let html=text(file).replace(/<link rel="icon"[^>]+>/g,'')
    .replace(/<link rel="stylesheet" href="([\w.-]+)"[^>]*>/g,(_,name)=>'<style>'+read(name)+'</style>')
    .replace(/src="(assets\/[\w.-]+\.png)"/g,(_,name)=>
      'src="data:image/png;base64,'+fs.readFileSync(path.join(dir,name)).toString('base64')+'"');
  const scripts=[];
  html=html.replace(/<script(?: defer src="([\w.-]+)")?>([\s\S]*?)<\/script>/g,(_,name,code)=>{
    scripts.push(name?read(name):code);
    return '';
  });
  if (!scripts.length || /<script\b/i.test(html)) throw Error('Check demo scripts');
  return {html,code:scripts.join('\n')};
}

async function seal(bytes, folder, prior) {
  const digest=sha(bytes);
  if (prior?.digest===digest) {
    const file=path.join(folder,prior.id+'.bin');
    if (fs.existsSync(file) && sha(fs.readFileSync(file))===prior.id) return prior;
  }
  const raw=crypto.randomBytes(32);
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const iv=crypto.randomBytes(12);
  const payload=Buffer.concat([iv,Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes))]);
  const id=sha(payload);
  fs.writeFileSync(path.join(folder,id+'.bin'),payload);
  return {id,key:raw.toString('base64'),digest};
}

async function pack(studio, target, vault) {
  const index=path.join(target,'collection.bin');
  const dir=path.join(target,'store');
  fs.mkdirSync(dir,{recursive:true});
  const previous=fs.existsSync(index)?await vault.unpack(text(index)):{};
  if (previous.format && previous.format!=='studio-1') throw Error('Unknown collection format');
  const resources={};
  for (const [name,input] of studio.resources) {
    const data=typeof input==='string'?fs.readFileSync(input):input;
    if (!data.length) throw Error('Empty file');
    const chunks=[];
    for(let offset=0;offset<data.length;offset+=chunkSize){
      const prior=previous.resources?.[name]?.[chunks.length];
      chunks.push(await seal(data.subarray(offset,offset+chunkSize),dir,prior));
    }
    resources[name]=chunks;
  }
  if (JSON.stringify(previous.resources)!==JSON.stringify(resources)) {
    const content=await vault.pack({format:'studio-1',resources});
    const check=await vault.unpack(content);
    if (JSON.stringify(check.resources)!==JSON.stringify(resources)) throw Error('Envelope verification failed');
    fs.writeFileSync(index+'.next',content);
    fs.renameSync(index+'.next',index);
  }
  // Remove only superseded encrypted chunks from the previously authenticated inventory.
  const current=new Set(Object.values(resources).flat().map(a=>a.id));
  for (const {id} of Object.values(previous.resources||{}).flat()) {
    if (!current.has(id)&&/^[a-f0-9]{64}$/.test(id)) fs.rmSync(path.join(dir,id+'.bin'),{force:true});
  }
  return current.size;
}

if (require.main===module) {
  (async()=>{
    const [source,codeFile]=process.argv.slice(2);
    if (!source || !codeFile) throw Error('Provide studio directory and local recovery file path');
    const docs=path.resolve(__dirname,'../docs');
    const vault=vm.runInNewContext(text(path.join(docs,'vault.js'))+'\n;Vault',
      {crypto:crypto.webcrypto,TextEncoder,TextDecoder,atob,btoa});
    await vault.open(text(codeFile));
    try {
      const studio=readStudio(path.resolve(source));
      const chunks=await pack(studio,path.join(docs,'studio'),vault);
      console.log({projects:studio.count,videos:studio.videos,chunks});
    } finally {vault.clear();}
  })().catch(err=>{
    console.error('Studio build failed',err.code||err.name,err.name==='Error'?err.message.slice(0,65):'');
    process.exitCode=1;
  });
}
module.exports={readStudio,pack};
