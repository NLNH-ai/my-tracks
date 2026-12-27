'use strict';

(() => {
  const get = id => document.getElementById(id);
  const status = get('status'), gate = get('gate'), viewer = get('viewer'), retry = get('retry');
  let pad, countdown, current, lastUse, hiddenAt;
  const idle = 15 * 60 * 1000;
  const background = 60 * 1000;

  async function read(path, signal) {
    const response = await fetch(path, {signal, credentials:'omit',redirect:'error',cache:'no-store'});
    if (!response.ok) throw Error('offline');
    return response;
  }

  async function decode(part,signal) {
    if (!/^[a-f0-9]{64}$/.test(part.id)) throw Error('format');
    const raw = Uint8Array.from(atob(part.key), c=>c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    raw.fill(0);
    const bytes = new Uint8Array(await (await read('store/'+part.id+'.bin',signal)).arrayBuffer());
    return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12));
  }

  async function send(session, name, token) {
    if (current!==session || !Object.hasOwn(session.files,name)) return;
    const kind=name.split(':')[0];
    session.jobs.get(kind)?.abort();
    const job=new AbortController();
    session.jobs.set(kind,job);
    const parts=session.files[name];
    let next=0;
    async function transfer() {
      while(next<parts.length) {
        const index=next++;
        const data=await decode(parts[index],job.signal);
        if (current!==session || job.signal.aborted) return;
        session.port.postMessage({type:'part',token,index,size:parts.length,data},[data]);
      }
    }
    const timer=setTimeout(()=>job.abort(),150000);
    try {
      await Promise.all([transfer(),transfer(),transfer()]);
    } catch {
      if (current===session && session.jobs.get(kind)===job) {
        job.abort();
        if (name==='gallery') return fail();
        session.port.postMessage({type:'failed',token});
      }
    } finally {
      clearTimeout(timer);
      if (session.jobs.get(kind)===job) session.jobs.delete(kind);
    }
  }

  function clear() {
    pad?.destroy();
    pad=null;
    clearInterval(countdown);
    if (current) {
      clearTimeout(current.deadline);
      current.jobs.forEach(job=>job.abort());
      current.port?.close();
      current.files=null;
      current=null;
    }
    Vault.clear();
    viewer.replaceChildren();
    viewer.hidden=true;
    gate.hidden=false;
    retry.hidden=true;
  }

  function fail(message='작업실을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.') {
    clear();
    status.textContent=message;
    retry.hidden=false;
  }

  function mount(session) {
    const frame=document.createElement('iframe');
    frame.title='개인 작업실';
    frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads');
    frame.allow='autoplay; fullscreen';
    frame.src='reader.html';
    frame.addEventListener('load',()=>{
      if (session!==current) return;
      if (session.port) return start();
      const {port1,port2}=new MessageChannel();
      session.port=port1;
      port1.onmessage=({data})=>{
        if (current!==session) return;
        if (expired()) return start('시간이 지나 다시 잠겼습니다.');
        if (data.type==='lock') return start('작업실을 잠갔습니다.');
        if (data.type==='activity') lastUse=Date.now();
        if (data.type==='error') return fail();
        if (data.type==='ready') {
          clearTimeout(session.deadline);
          lastUse=Date.now();
          gate.hidden=true;
          viewer.hidden=document.hidden;
          frame.focus();
        }
        if (data.type==='load' && /^[vd]:[\w-]+$/.test(data.name)) send(session,data.name,data.token);
        if (data.type==='stop') {
          session.jobs.get(data.kind)?.abort();
          session.jobs.delete(data.kind);
        }
      };
      // Opaque sandbox origin. Only the new frame receives this one-use port.
      frame.contentWindow.postMessage('connect','*',[port2]);
      send(session,'gallery',0);
    });
    viewer.replaceChildren(frame);
  }

  function expired(){
    return Date.now()-lastUse>=idle || (hiddenAt && Date.now()-hiddenAt>=background);
  }

  function wait(session,seconds) {
    const end=Date.now()+seconds*1000;
    pad?.destroy();
    pad=null;
    function tick(){
      const left=Math.ceil((end-Date.now())/1000);
      if (left<=0) return start();
      status.textContent=left+'초 후 다시 입력할 수 있습니다.';
    }
    if (session===current) {
      countdown=setInterval(tick,1000);
      tick();
    }
  }

  async function unlock(session,salt,pin) {
    status.textContent='PIN을 확인하고 있습니다.';
    try {
      await Vault.openPin(pin,salt,PersonalLock.verifyPin);
      if (session!==current) return;
      pad.destroy();
      pad=null;
      status.textContent='작품을 불러오고 있습니다.';
      const response=await read('collection.bin',AbortSignal.timeout(25000));
      if (session!==current) return;
      const box=await Vault.unpack(await response.text());
      if (session!==current) return;
      if (box.format!=='studio-1'||!box.resources?.gallery?.length) throw Error('format');
      session.files=box.resources;
      lastUse=Date.now();
      session.deadline=setTimeout(()=>{if(current===session)fail();},60000);
      mount(session);
    } catch(error) {
      if (session!==current) return;
      if (error.message==='changed') return start('변경된 PIN을 입력하세요.');
      if (error.message==='pin'&&pad) {
        if (error.wait>0) return wait(session,error.wait);
        pad.reset(true);
        status.textContent=error.left?'PIN이 맞지 않습니다. '+error.left+'회 남았습니다.':'PIN을 다시 확인해 주세요.';
      } else fail();
    } finally {
      Vault.clear();
    }
  }

  async function start(message='') {
    clear();
    const session={jobs:new Map()};
    current=session;
    status.textContent='잠금 설정을 확인하고 있습니다.';
    try {
      const info=await PersonalLock.pinStatus();
      if (session!==current) return;
      if (!info.salt) return fail('현황판에서 PIN을 먼저 설정해 주세요.');
      if (info.wait>0) return wait(session,info.wait);
      status.textContent=message;
      pad=PinPad.mount(get('pad'),pin=>unlock(session,info.salt,pin));
    } catch {
      if (session===current) fail('PIN 확인 서버에 연결하지 못했습니다.');
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {
      hiddenAt=Date.now();
      viewer.hidden=true;
    } else {
      if (current?.files && expired()) start('시간이 지나 다시 잠겼습니다.');
      else if (gate.hidden) viewer.hidden=false;
      hiddenAt=0;
    }
  });
  setInterval(()=>{if(current?.files&&expired())start('시간이 지나 다시 잠겼습니다.');},10000);
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',e=>{if(e.persisted)start();});
  retry.onclick=()=>start();
  start();
})();
