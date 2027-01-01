'use strict';

const SiteBook = (() => {
  const {siteKinds:kinds,siteAccess:access}=Tracks;
  const groups={all:'전체',pinned:'즐겨찾기',youtube:'유튜브 채널',...access,archive:'보관'};
  function isChannel(s) {
    if (!s.url) return false;
    const {hostname,pathname}=new URL(s.url);
    return /^(?:(?:www|m)\.)?youtube\.com$/.test(hostname) &&
      /^\/(?:@[^/]+|(?:channel|user|c)\/[^/]+)(?:\/(?:shorts|videos|featured))?\/?$/.test(pathname);
  }
  const symbols={service:'Globe',tool:'CodeXml',studio:'PanelsTopLeft',work:'Clapperboard',demo:'Lightbulb'};
  const order={public:0,private:1,check:2,local:3};
  const matches=(s,key)=>key==='archive'?s.archived:
    !s.archived && (key==='all'||(key==='pinned'?s.pinned:key==='youtube'?isChannel(s):s.access===key));

  function save(sites,id,values) {
    const prior=sites.find(s=>s.id===id);
    if (id && !prior) throw Error('페이지 기록이 바뀌었습니다. 다시 열어 주세요.');
    const site={id:id||crypto.randomUUID(),pinned:!!values.pinned,archived:!!values.archived};
    for(const key of ['title','kind','access','url','admin','repo','projectId','folder','note','checked'])
      site[key]=(values[key]||'').trim();
    if (site.access==='local' && (site.url || !site.folder)) throw Error('로컬은 페이지 주소를 비우고 PC 작업 경로를 입력해 주세요.');
    if (site.access!=='local' && !site.url) throw Error('페이지 주소를 입력해 주세요.');
    if (prior?.youtube) site.youtube=prior.youtube;
    if (!Tracks.validSite(site)) throw Error('페이지 이름과 날짜, http 또는 https 주소를 확인해 주세요.');
    if (sites.some(s=>s.id!==id && Tracks.siteKey(s)===Tracks.siteKey(site)))
      throw Error('보관함을 포함해 이미 등록된 페이지입니다.');
    if (prior && Tracks.siteKey(prior)!==Tracks.siteKey(site) && prior.checked===site.checked) site.checked='';
    const result=prior?sites.map(s=>s.id===id?site:s):[site,...sites];
    if (!Tracks.validSites(result)) throw Error('페이지는 500개까지 등록할 수 있습니다.');
    return result;
  }

  function growth(site,now) {
    const history=site.youtube?.history||{};
    const dates=Object.keys(history).sort().reverse();
    const latest=dates[0];
    if(!latest) return '<div class="yt-stats">채널 통계 확인 대기</div>';
    const fmt=n=>n.toLocaleString('ko-KR');
    const cell=(date,key,unit)=>{
      const n=history[date][key], prev=history[Tracks.add(date,-7)]?.[key];
      if(n===undefined) return '<span>미확인</span>';
      const total='<strong>'+fmt(n)+unit+'</strong>';
      if(prev===undefined) return total+'<small>'+(date===dates.at(-1)?'첫 기록':'전주 기록 없음')+'</small>';
      const diff=n-prev,sign=diff>0?'+':'';
      const rate=prev?' ('+sign+(100*diff/prev).toFixed(1)+'%)':'';
      const cls=diff>0?'up':diff<0?'down':'';
      return total+'<small class="'+cls+'">전주 대비 '+sign+fmt(diff)+unit+rate+'</small>';
    };
    const row=date=>`<div class="yt-row"><time>${date}</time>
      <div>구독자 ${cell(date,'subscribers','명')}</div>
      <div>누적 조회수 ${cell(date,'views','회')}</div></div>`;
    const old=now && Tracks.add(latest,7)<now?' · 최근 기록 확인 필요':'';
    return `<div class="yt-stats">${row(latest)}
      ${dates.length>1?`<details><summary>이전 기록 ${dates.length-1}건${old}</summary>${dates.slice(1).map(row).join('')}</details>`:old}</div>`;
  }

  function page(doc,ui,{title,esc,icon,button,options,empty}) {
    const sites=doc.sites||[],group=ui.siteGroup||'all';
    const projects=new Map(doc.projects.map(p=>[p.id,p]));
    const tabs=Object.entries(groups).map(([key,label])=>
      `<button data-act="siteGroup" data-id="${key}" aria-pressed="${key===group}">${label} <b>${sites.filter(s=>matches(s,key)).length}</b></button>`).join('');
    const link=(url,label,cls='')=>url?`<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${label}</a>`:'';
    const rows=sites.filter(s=>matches(s,group)).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||
      order[a.access]-order[b.access]||a.title.localeCompare(b.title,'ko')).map(s=>{
      const p=projects.get(s.projectId);
      const channel=isChannel(s);
      const address=s.url?s.url.replace(/^https?:\/\//i,'').replace(/\/$/,''):
        s.folder.split(/[\\/]/).slice(-3).join('/');
      const keywords=[s.title,s.url,s.folder,s.admin,s.repo,s.note,kinds[s.kind],access[s.access],p?.title].join(' ');
      const copy=s.url?'주소 복사':'경로 복사';
      return `<article class="site-row ${s.pinned?'favorite':''}" data-kind="${s.kind}" data-search="${esc(keywords)}">
        <div class="site-main">
          <span class="site-icon ${s.kind}">${icon(symbols[s.kind],21)}</span>
          <div><h3>${link(s.url,esc(s.title))||esc(s.title)}</h3>
          <div class="site-address"><span title="${esc(s.url||s.folder)}">${esc(address)}</span>
            <button data-act="siteCopy" data-id="${s.id}" title="${copy}" aria-label="${esc(s.title)} ${copy}">복사</button>
            ${s.url && s.folder?button('sitePath','PC 경로 복사',null,'',s.id):''}
          </div></div>
        </div>
        <div class="site-meta"><span class="site-access ${s.access}">${access[s.access]}</span>
          <span>${channel?'유튜브 채널':kinds[s.kind]}</span>${s.checked?`<span>확인 ${s.checked}</span>`:''}</div>
        <div class="site-actions">
          ${link(s.url,channel?'채널 열기':'열기','site-open')}${link(s.admin,channel?'Studio':'관리 화면')}${link(s.repo,'저장소')}
          ${p?button('edit','프로젝트',null,'',p.id):''}
          ${button('siteEdit','수정',null,'',s.id)}
        </div>
        <button class="site-star" data-act="sitePin" data-id="${s.id}" aria-label="${esc(s.title)} 즐겨찾기" aria-pressed="${s.pinned}">${s.pinned?'★':'☆'}</button>
        ${s.note?`<p>${esc(s.note)}</p>`:''}
        ${channel&&group==='youtube'?growth(s,ui.now):''}
      </article>`;
    }).join('');
    return `<div class="site-book">${title('개발 페이지 관리')}
      <div class="panel site-directory">
        <div class="site-tools"><h2>내 페이지 <em id="site-count" aria-live="polite"></em></h2>
          <input type="search" id="site-query" placeholder="이름·주소·메모 검색" aria-label="페이지 검색" value="${esc(ui.siteQuery)}">
          <select id="site-kind" aria-label="페이지 유형별 보기">${options({all:'모든 유형',...kinds},ui.siteKind)}</select>
        </div>
        <div class="site-tabs">${tabs}</div>
        <small>${group==='youtube'?'일요일마다 채널 전체 누적 수치를 7일 전과 비교합니다. 공개 정보에서 확인할 수 없는 값은 미확인으로 표시합니다.':'별표로 자주 쓰는 페이지를 고정하세요. 상태는 마지막 확인일 기준입니다.'}</small>
        ${rows}<div id="site-empty" ${rows?'hidden':''}>${empty('표시할 페이지가 없습니다.')}
        ${button('siteReset','전체 보기',null,'outline')}</div>
      </div></div>`;
  }

  function filter(root,ui) {
    const normalize=s=>s.toLocaleLowerCase().replace(/\s+/g,'');
    const term=normalize(ui.siteQuery||'');
    let count=0;
    for(const row of root.querySelectorAll('.site-row')) {
      row.hidden=(ui.siteKind && ui.siteKind!=='all' && ui.siteKind!==row.dataset.kind)||!normalize(row.dataset.search).includes(term);
      if(!row.hidden) count++;
    }
    root.querySelector('#site-count').textContent=count+'개';
    root.querySelector('#site-empty').hidden=!!count;
  }

  function editor(s={},projects,{dialog,esc,options,button}) {
    const choices=Object.fromEntries([...projects].sort((a,b)=>a.title.localeCompare(b.title,'ko')).map(p=>[p.id,p.title]));
    const url=(key,label)=>`<label>${label}<input type="url" name="${key}" placeholder="https://" maxlength="1000" value="${esc(s[key])}"></label>`;
    return dialog(s.id?'페이지 수정':'페이지 추가',`<form id="site-form" data-id="${s.id||''}" autocomplete="off">
      <div class="fields">
        <label>페이지 이름<input name="title" maxlength="80" required value="${esc(s.title)}"></label>
        <div class="two"><label>유형<select name="kind">${options(kinds,s.kind)}</select></label>
          <label>접근 상태<select name="access">${options(access,s.access||'public')}</select></label></div>
        <small>현황판에만 반영됩니다. 사이트의 실제 공개 범위는 바뀌지 않아요.</small>
        ${url('url','페이지 주소')}${url('admin','관리 화면 주소')}${url('repo','저장소 주소')}
        <small>로그인 정보나 인증 코드가 포함된 링크는 저장하지 마세요.</small>
        <label>PC 작업 경로<input name="folder" maxlength="300" placeholder="로컬 페이지는 경로를 입력해 주세요" value="${esc(s.folder)}"></label>
        <label>연결 프로젝트<select name="projectId">${options({'':'연결 안 함',...choices},s.projectId)}</select></label>
        <label>운영 메모<textarea name="note" maxlength="400" rows="3" placeholder="관리할 내용과 다음 점검 사항">${esc(s.note)}</textarea></label>
        <label>마지막 확인일<input type="date" name="checked" min="1900-01-01" max="2199-12-31" value="${esc(s.checked)}"></label>
        <div class="two"><label class="check"><input type="checkbox" name="pinned" ${s.pinned?'checked':''}>즐겨찾기</label>
          <label class="check"><input type="checkbox" name="archived" ${s.archived?'checked':''}>보관함에 넣기</label></div>
      </div>
      <div class="actions">${s.id?button('siteRemove','목록에서 삭제',null,'danger',s.id):''}
        ${button('close','취소',null,'outline')}<button type="submit" class="primary">저장</button></div></form>`);
  }

  return {page,filter,editor,save};
})();
