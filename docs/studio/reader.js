'use strict';

const StudioBridge=(()=>{
  let channel,seq=0,videoUrl,notice,demo,activeVideo;
  const tasks=new Map(), images=new Map();
  function scriptUrl(code) {
    const utf8=new TextEncoder().encode(code);
    let bytes='';
    for(let i=0;i<utf8.length;i+=8192)bytes+=String.fromCharCode(...utf8.subarray(i,i+8192));
    return 'data:text/javascript;charset=utf-8;base64,'+btoa(bytes);
  }
  const post=message=>channel.postMessage(message);
  const asset=file=>images.get(file);

  function request(name,done,failed,progress) {
    const kind=name.split(':')[0];
    cancel(kind);
    const token=++seq;
    tasks.set(token,{kind,done,failed,progress,parts:[],loaded:0});
    post({type:'load',name,token});
  }
  function cancel(kind) {
    for(const [token,task] of tasks) if (task.kind===kind) {
      tasks.delete(token);
      post({type:'stop',kind});
    }
  }

  function stop(){
    cancel('v');
    notice?.remove();
    if(activeVideo){
      activeVideo.onerror=null;
      activeVideo.onloadedmetadata=null;
      activeVideo.onloadeddata=null;
      activeVideo.pause();
      if(activeVideo.srcObject)activeVideo.srcObject=null;
    }
    activeVideo=null;
    if(videoUrl)URL.revokeObjectURL(videoUrl);
    videoUrl=null;
  }

  function play(video,id,autoplay){
    stop();
    video.pause();
    video.removeAttribute('src');
    video.load();
    activeVideo=video;
    notice=document.createElement('button');
    notice.type='button';
    notice.className='load-status';
    notice.disabled=true;
    notice.setAttribute('aria-live','polite');
    notice.textContent='영상 여는 중…';
    video.after(notice);
    function retry(){
      if (activeVideo!==video) return;
      notice.hidden=false;
      notice.textContent='다시 불러오기';
      notice.disabled=false;
      notice.onclick=()=>play(video,id,true);
    }
    request('v:'+id,parts=>{
      const file=new Blob(parts,{type:'video/mp4'});
      function viaUrl(){
        video.onerror=retry;
        videoUrl=URL.createObjectURL(file);
        video.src=videoUrl;
        video.load();
        if(autoplay)video.play().catch(()=>{});
      }
      video.onloadeddata=()=>{if(activeVideo===video)notice.hidden=true;};
      video.onloadedmetadata=()=>{
        if(activeVideo!==video)return;
        video.classList.toggle('vertical',video.videoHeight>video.videoWidth);
        notice.hidden=true;
      };
      // Safari supports a Blob as a media source. Other browsers use the object URL.
      video.preload='auto';
      try {
        if(!('srcObject' in video))return viaUrl();
        video.onerror=()=>{
          if(activeVideo!==video)return;
          video.srcObject=null;
          viaUrl();
        };
        video.srcObject=file;
        if(autoplay)video.play().catch(()=>{});
      } catch {viaUrl();}
    },retry,(n,total)=>{notice.textContent='영상 여는 중 · '+Math.round(n*100/total)+'%';});
  }

  async function showDemo(link) {
    const id=link.getAttribute('href').slice(6);
    const panel=document.createElement('dialog');
    panel.className='demo-panel';
    panel.innerHTML='<button type="button">작품으로 돌아가기</button><p role="status">시연 화면 여는 중…</p>';
    panel.querySelector('button').onclick=()=>panel.close();
    document.body.append(panel);
    panel.showModal();
    panel.onclose=()=>{
      cancel('d');
      panel.remove();
      demo=null;
    };
    const failed=()=>{panel.querySelector('p').textContent='화면을 불러오지 못했습니다. 닫고 다시 시도하세요.';};
    request('d:'+id,async parts=>{
      try{
        const {html,code}=JSON.parse(await new Blob(parts).text());
        if(!panel.open)return;
        demo=document.createElement('iframe');
        demo.title=link.textContent;
        demo.srcdoc=html.replace('</body>','<script src="'+scriptUrl(code)+'"></script></body>');
        panel.querySelector('p').replaceWith(demo);
      }catch{failed();}
    },failed);
  }

  async function init(parts){
    try {
      const bundle=JSON.parse(await new Blob(parts).text());
      for(const [file,base64] of Object.entries(bundle.art)){
        const mime=file.endsWith('.svg')?'image/svg+xml':'image/webp';
        images.set(file,'data:'+mime+';base64,'+base64);
      }
      const style=document.createElement('style');
      style.textContent=bundle.css.replace('__font__','../assets/PretendardVariable.woff2');
      document.head.append(style);
      const sheet=document.createElement('link');
      sheet.rel='stylesheet';
      sheet.href='reader.css';
      document.head.append(sheet);
      document.body.innerHTML=bundle.body;
      document.querySelectorAll('img[data-art]').forEach(img=>img.src=asset(img.dataset.art));
      document.getElementById('lock-now').onclick=()=>post({type:'lock'});
      document.addEventListener('click',e=>{
        const link=e.target.closest('a[href^="#demo-"]');
        if(link){e.preventDefault();showDemo(link);}
      },true);
      let last=0;
      function activity(){
        if (Date.now()-last>2000) {
          post({type:'activity'});
          last=Date.now();
        }
      }
      for(const type of ['pointerdown','keydown','touchstart','wheel','playing','timeupdate']){
        document.addEventListener(type,activity,{capture:true,passive:true});
      }
      const script=document.createElement('script');
      script.src=scriptUrl(bundle.code);
      script.onload=()=>{
        script.remove();
        post({type:document.querySelectorAll('#collection .item').length===bundle.count?'ready':'error'});
      };
      script.onerror=()=>post({type:'error'});
      document.body.append(script);
    } catch {post({type:'error'});}
  }

  function receive({data}){
    const task=tasks.get(data.token);
    if (!task) return;
    if (data.type==='failed') {
      tasks.delete(data.token);
      task.failed();
    } else if (data.type==='part'){
      task.parts[data.index]=data.data;
      task.loaded++;
      task.progress?.(task.loaded,data.size);
      if(task.loaded===data.size){
        tasks.delete(data.token);
        task.done(task.parts);
      }
    }
  }
  window.addEventListener('message',event=>{
    if (event.source!==parent||event.data!=='connect'||channel||!event.ports[0]) return;
    tasks.set(0,{kind:'gallery',done:init,parts:[],loaded:0});
    channel=event.ports[0];
    channel.onmessage=receive;
  });
  window.addEventListener('pagehide',()=>{
    if (!channel) return;
    stop();
    images.clear();
    tasks.clear();
    channel.close();
  });
  return {asset,play,stop};
})();
