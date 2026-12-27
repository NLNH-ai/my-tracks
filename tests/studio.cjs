'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {readStudio,pack}=require('../scripts/studio.cjs');

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'assets'));
  fs.mkdirSync(path.join(root,'media'));
  const write=(name,value)=>fs.writeFileSync(path.join(root,name),value);
  write('index.html','<script defer src="items.js"></script><script defer src="studio.js"></script><body><a class="github">git</a><a id="pdf" hidden href="resume.pdf">test</a><img src="assets/ink.svg"></body>');
  write('items.js',`const edition={clips:{clip:'media/clip.mp4'}},reel={id:'reel'},kinds={},chapters=[];
    const pieces=[{id:'project',title:'sample card',source:'local-source',clips:[['clip','video']],links:[['demo','example.html']]}];`);
  write('studio.js','viewer.play()');
  write('style.css','body{}');
  write('example.html','<body><script>const ok=true</script></body>');
  write('assets/ink.svg','<svg/>');
  write('assets/unused.svg','unused');
  write('media/clip.mp4',Buffer.alloc(6*1024*1024+5,42));
  return {root,write,read:name=>fs.readFileSync(path.join(root,name),'utf8')};
}

function makeVault(){
  return vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../docs/vault.js'),'utf8')+';Vault',
    {crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob});
}

test('build packages only referenced media, the gallery and linked demos',t=>{
  const {root,read,write}=fixture(t);
  const studio=readStudio(root);
  assert.equal(studio.count,1);
  assert.equal(studio.videos,1);
  assert.equal(studio.resources.size,3);
  const gallery=studio.resources.get('gallery').toString();
  assert.doesNotMatch(gallery,/resume\.pdf|local-source|unused|media\/clip/);
  assert.match(gallery,/#demo-project/);
  assert.match(gallery,/data-art/);
  const model=read('items.js');
  write('items.js',model.replace('example.html','../secret.html'));
  assert.throws(()=>readStudio(root),/demo link/);
  write('items.js',model.replace('media/clip.mp4','secret.txt'));
  assert.throws(()=>readStudio(root),/video reference/);
  write('items.js',model.replace("id:'project'","id:'reel'"));
  assert.throws(()=>readStudio(root),/IDs/);
});

test('chunk confidentiality, integrity, incremental replacement and PIN rotation',async t=>{
  const {root,read,write}=fixture(t);
  const vault=makeVault();
  await vault.open('A'.repeat(24));
  const studio=readStudio(root);
  assert.equal(await pack(studio,root,vault),4);
  const envelope=read('collection.bin');
  assert.doesNotMatch(envelope,/sample card|clip\.mp4|gallery/);
  await pack(studio,root,vault);
  assert.equal(read('collection.bin'),envelope);
  const wrapped=await vault.protect('123456');
  vault.clear();
  await assert.rejects(vault.unpack(envelope));
  await assert.rejects(vault.openPin('654321',wrapped.salt,()=>({wrapped:wrapped.wrapped})));
  await vault.openPin('123456',wrapped.salt,proof=>{
    assert.equal(proof.proof,wrapped.proof);
    return {wrapped:wrapped.wrapped};
  });
  const first=await vault.unpack(envelope);
  assert.equal(first.resources['v:clip'].length,2);
  const part=first.resources.gallery[0];
  const raw=fs.readFileSync(path.join(root,'store',part.id+'.bin'));
  const key=await webcrypto.subtle.importKey('raw',Buffer.from(part.key,'base64'),'AES-GCM',false,['decrypt']);
  const decode=()=>webcrypto.subtle.decrypt({name:'AES-GCM',iv:raw.subarray(0,12)},key,raw.subarray(12));
  assert.deepEqual(Buffer.from(await decode()),studio.resources.get('gallery'));
  raw[15]^=1;
  await assert.rejects(decode());
  write('media/clip.mp4',Buffer.from('changed'));
  assert.equal(await pack(readStudio(root),root,vault),3);
  const second=await vault.unpack(read('collection.bin'));
  assert.equal(second.resources.gallery[0].id,part.id);
  assert.equal(fs.readdirSync(path.join(root,'store')).length,3);
  write('media/clip.mp4','');
  await assert.rejects(pack(readStudio(root),root,vault),/Empty file/);
});
