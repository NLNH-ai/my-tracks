'use strict';

const Views = (() => {
  const { names, states, groups, add, days, md, dateLabel, windowBar, select, activity } = Tracks;
  const pages = {
    home: ['현황판', 'LayoutDashboard'], road: ['프로젝트 로드맵', 'ChartNoAxesGantt'],
    sites: ['개발 페이지 관리','PanelsTopLeft'],
    ongoing: ['지속 활동','Footprints'], opportunity: ['기회 추적','Compass'],
    resume: ['중단·보류','Clock3'],
    applications: ['지원·응모 내역','BookOpenText'],
    priorities: ['매출 우선순위','ListTodo'], revenue: ['수익화 로드맵','Flag'],
    gains: ['수익과 성과','Trophy'], week: ['주간 회고','NotebookPen'],
    board: ['전체 보드','Kanban'], archive: ['완료 보관함','Archive'], log: ['활동 기록','History']
  };
  const trackIcon = { online: 'Globe', life: 'Mountain' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const icon = (name, size = 18) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
  const button = (act, label, symbol, cls = '', id = '', size = 18) =>
    `<button type="button" class="${cls}" data-act="${act}" data-id="${id}">${symbol ? icon(symbol, size) : ''}${label}</button>`;
  const tool = (act, label, symbol, id = '', size = 18) =>
    `<button class="tool" type="button" title="${label}" aria-label="${label}" data-act="${act}" data-id="${id}">${icon(symbol, size)}</button>`;
  const badge = p => `<span class="pill ${p.status}"><i></i>${states[p.status]}</span>`;
  const category = p => `<span class="category ${p.track}">${icon(groups[p.category], 16)}</span>`;
  const empty = label => `<div class="empty">${icon('FolderOpen', 24)}${label}</div>`;
  const options = (map, value) => Object.entries(map).map(([k,v]) =>
    `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const title = (text, extra = '') => `<div class="heading"><h1>${text}</h1>${extra}</div>`;
  const sectionLink = (label, view) => button('page', label, null, 'more', view);
  const trackSelect = track => `<div class="switch">${Object.entries({ all: '전체', ...names }).map(([id,name]) =>
    `<button data-act="filter" data-id="${id}" class="${id}" aria-pressed="${track === id}">${name}</button>`).join('')}</div>`;

  function side(projects, { page, track, hasPin }) {
    const menu = Object.entries(pages).map(([id, [name, symbol]]) =>
      `<button data-act="page" data-id="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(symbol, 20)}${name}</button>`).join('');
    const shortcuts = Object.entries(names).map(([id, name]) =>
      `<button data-act="track" data-id="${id}" class="${id} ${page === 'board' && id === track ? 'picked' : ''}">
        <span class="dot"></span>${name}<small>${select(projects,id).length}</small></button>`).join('');
    return `<div class="brand"><button data-act="page" data-id="home"><img src="./assets/mark.svg" width="33" height="33" alt="">My Tracks</button>
        ${tool('sidebar','메뉴 닫기','X')}</div>
      <nav>${menu}<a href="./studio/" title="같은 PIN으로 열기">${icon('Images',20)}개인 작업실</a></nav>
      <div class="tracks"><h2>내 트랙</h2>${shortcuts}</div>
      <div class="side-end">${button('backup','백업 및 복원','Database','', '',19)}
        ${button('pin',hasPin ? 'PIN 변경' : 'PIN 설정','Settings2')}
        ${button('lock','지금 잠그기','LockKeyhole')}
      </div>`;
  }

  function header({ page }) {
    return `<div class="crumb">${tool('sidebar','메뉴 열기 또는 접기','PanelLeft', '', 19)}
        <span>개인 공간</span>${icon('ChevronRight',15)}<b>${pages[page][0]}</b></div>
      <div class="tools"><button id="sync" data-act="sync" aria-label="지금 동기화">${icon('CloudCheck',18)}<span id="sync-label" aria-live="polite">동기화 중</span></button><button data-act="search" class="search" aria-label="프로젝트 검색">${icon('Search')}<span>프로젝트 검색</span><kbd>Ctrl K</kbd></button>
        <button data-act="${page==='sites'?'siteEdit':'add'}" class="primary">${icon('Plus',19)}<span>${page==='sites'?'페이지':'프로젝트'} 추가</span><b>추가</b></button></div>`;
  }

  function landscape(projects, id) {
    const list = select(projects, id);
    const count = status => list.filter(p => p.status === status).length;
    return `<button class="landscape ${id}" data-act="track" data-id="${id}" aria-label="${names[id]} 프로젝트 ${list.length}개 열기">
      <span class="land-title">${icon(trackIcon[id],26)}${names[id]}</span>
      <span class="land-stat">전체 <b>${list.length}</b><i></i>진행 중 <b>${count('active')}</b><i></i>완료 <b>${count('done')}</b></span>
      <span class="land-go">프로젝트 보기</span>
    </button>`;
  }

  function rangeTools(start, length, mode) {
    const end = add(start, length - 1);
    const label = md(start) + ' – ' + md(end);
    return `<div class="range">${button(mode + '-today',mode === 'road' ? '오늘' : '이번 주',null,'outline small')}
      ${tool(mode + '-prev','이전 기간','ChevronLeft', '', 17)}
      <strong title="${start} ~ ${end}">${label}</strong>${tool(mode + '-next','다음 기간','ChevronRight','',17)}</div>`;
  }

  function links(p, projects) {
    const before = projects.find(item => item.id === p.after);
    const parts = p.phase ? [Tracks.phases[p.phase]] : [];
    if (p.after && p.status !== 'done') {
      const ready = before?.status === 'done' && p.status === 'plan';
      parts.push(before ? (ready ? '시작 가능 · ' : '') + before.title + (before.status === 'done' ? ' 완료' : ' 완료 후') : '연결 확인 필요');
    }
    if (p.outputs?.length) parts.unshift('성과 ' + p.outputs.filter(o => o.done).length + '/' + p.outputs.length);
    return esc(parts.join(' · '));
  }
  function timeline(list, ui, compact, projects = list) {
    const { start, now } = ui;
    const length = 28;
    const pct = (days(start, now) + .5) * 100 / length;
    const period = [0,7,14,21].map(d => `<time><span>${md(add(start,d))}</span></time>`).join('');
    const today = pct > 0 && pct < 100 ? `<div class="marker" style="left:${pct}%"><span>오늘 ${+now.slice(-2)}일</span></div>` : '';
    const rows = Object.keys(names).flatMap(track => {
      const all = select(list, track).filter(p => windowBar(start, length, p));
      if (!compact) return all;
      const open = all.filter(p => p.status !== 'done');
      return [...open, ...all.filter(p => p.status === 'done')].slice(0,3);
    });
    const body = rows.map(p => {
      const { left, width } = windowBar(start, length, p);
      const label = esc(p.focus);
      const detail = links(p,projects) || label;
      const hint = `${esc(p.title)} · ${md(p.start)} ~ ${md(p.end)} · ${p.tentative ? '제안 일정' : states[p.status]} · ${label}`;
      return `<button class="lane ${p.track}" data-act="edit" data-id="${p.id}" title="${hint}" aria-label="${hint}">
        <span class="lane-name">${category(p)}<span class="lane-text"><b>${esc(p.title)}</b><small>${detail}</small></span></span>
        <span class="rail"><time>${md(p.start)} – ${md(p.end)}</time><span class="strip ${p.tentative ? 'forecast' : 'actual'} ${p.status}" style="left:${left}%;width:${width}%">
          <span class="${width < 24 ? (left > 48 ? 'before' : 'after') : ''}">${label}</span></span></span>
      </button>`;
    }).join('');
    return `<section class="panel timeline">
      <div class="panel-head"><h2>${compact ? '프로젝트 로드맵' : start.slice(0,4) + '년 일정'}</h2>
        <div class="tools">${rangeTools(start,length,'road')}${compact ? tool('page','전체 로드맵','Maximize2','road',16) : ''}</div>
      </div>
      ${rows.length ? `<div class="chart-wrap"><div class="chart">
        <div class="chart-cap"><span>프로젝트</span><div>${period}</div></div>
        <div class="chart-grid">${today}</div>${body}</div></div>` : empty('이 기간에 겹치는 일정이 없습니다.')}
      <div class="legend"><span class="online"><i class="dot"></i>온라인 속 나</span><span class="life"><i class="dot"></i>현실 속 나</span>
        <span class="dash">점선은 제안 일정</span>${compact ? sectionLink('전체 보기','road') : ''}</div>
    </section>`;
  }

  function upcoming(projects, compact) {
    const items = projects.filter(p => p.status !== 'done' && p.phase !== 'pause' && p.steps.some(s => !s.done))
      .sort((a,b) => a.end.localeCompare(b.end));
    const rows = items.slice(0, compact ? 5 : undefined).map(p => {
      const n = p.steps.findIndex(s => !s.done);
      return `<div class="next-row ${p.track}">
        <button class="tick" data-act="tick" data-id="${p.id}" data-index="${n}" aria-label="${esc(p.steps[n].text)} 완료">${icon('Check',13)}</button>
        <button class="row" data-act="edit" data-id="${p.id}">
          <span class="row-text"><b>${esc(p.steps[n].text)}</b><small>${esc(p.title)} · ${p.steps[n].date ? Tracks.dateKinds[p.steps[n].kind]+' '+md(p.steps[n].date) : (p.tentative ? '제안 기간 ' : '로드맵 ')+md(p.start)+' – '+md(p.end)}</small></span>
          ${badge(p)}</button></div>`;
    }).join('');
    return `<section class="panel list"><div class="panel-head"><h2>다음 할 일 <em>${items.length}</em></h2>${sectionLink('보드 보기','board')}</div>
      ${rows || empty('남은 할 일이 없습니다.')}</section>`;
  }

  function history(list, compact) {
    const events = activity(list);
    let date = '';
    const rows = events.slice(0, compact ? 5 : undefined).map(({ date:d, text, project:p }) => {
      const heading = !compact && d !== date ? `<h3>${dateLabel(d)}</h3>` : '';
      date = d;
      return `${heading}<button class="row ${p.track}" data-act="edit" data-id="${p.id}">
        ${category(p)}<span class="row-text"><b>${esc(text)}</b><small>${esc(p.title)} · ${names[p.track]}</small></span>
        <time>${md(d)}</time></button>`;
    }).join('');
    return `<section class="panel list history ${compact ? 'recent' : ''}">
      ${compact ? `<div class="panel-head"><h2>최근 활동</h2>${sectionLink('전체 기록','log')}</div>` : ''}
      ${rows || empty('저장된 활동이 없습니다.')}</section>`;
  }

  function card(p, projects) {
    const detail = links(p,projects);
    const done = p.steps.filter(s => s.done).length;
    const next = p.steps.find(s => !s.done);
    return `<article class="card ${p.track}" draggable="true" data-project="${p.id}">
      <button data-act="edit" data-id="${p.id}">
        <small><span class="dot"></span>${names[p.track]}<span>${Tracks.workTypes[Tracks.workType(p)]}</span></small>
        <strong>${esc(p.title)}</strong><span class="summary">${esc(p.status !== 'done' && next ? next.text : p.focus)}</span>
        ${detail ? `<small>${detail}</small>` : ''}
        <span class="meta">${icon('CalendarDays',14)}${Tracks.workType(p)==='project'? (p.tentative?'제안 ':'')+md(p.start)+' – '+md(p.end) : Tracks.workType(p)==='opportunity'?Tracks.stages[Tracks.stage(p)]:'지속 활동'}
          ${p.steps.length ? `<span>${icon('ListTodo',15)}${done}/${p.steps.length}</span>` : ''}</span>
      </button></article>`;
  }

  function board(list, projects) {
    const lanes = Object.entries(states).map(([status,label]) => {
      const rows = list.filter(p => p.status === status);
      return `<section class="column" data-drop="${status}">
        <h2><span class="pill ${status}"><i></i>${label}</span><em>${rows.length}</em>${tool('add', label + ' 프로젝트 추가', 'Plus', status, 17)}</h2>
        ${rows.map(p => card(p,projects)).join('') || `<button class="new-card" data-act="add" data-id="${status}">${icon('Plus',16)}추가</button>`}</section>`;
    }).join('');
    return `<div class="columns">${lanes}</div>`;
  }

  function weekly(doc, ui) {
    const week = ui.week;
    const values = doc.weeks[week] || {};
    const summaries = Object.keys(names).map(id => {
      const records = activity(select(doc.projects,id)).filter(e => e.date >= week && e.date <= add(week,6));
      return `<section class="panel ${id}"><h2>${icon(trackIcon[id],22)}${names[id]} <em>${records.length}</em></h2>
        <div class="digest">${records.map(({date,text,project:p}) =>
          `<button type="button" data-act="edit" data-id="${p.id}"><time>${md(date)}</time><span><b>${esc(p.title)}</b>${esc(text)}</span></button>`
        ).join('') || empty('이 주의 활동이 없습니다.')}</div>
        <label>이번 주에 배운 점<textarea name="${id}" rows="4" maxlength="6000" placeholder="잘된 점이나 아쉬웠던 점을 남겨 보세요.">${esc(values[id])}</textarea></label></section>`;
    }).join('');
    return `<form id="week-form"><div class="pair">${summaries}</div><section class="panel">
      <label>다음 주에 집중할 일<textarea name="next" rows="3" maxlength="6000">${esc(values.next)}</textarea></label>
      <div class="actions"><button class="primary" type="submit">${icon('Check')}회고 저장</button></div></section></form>`;
  }

  function agendaPanel(projects, {now,time}) {
    const a=Tracks.agenda(projects,now,time);
    const due=row=>row.s.kind==='due';
    const count=a.today.filter(due).length;
    const closest=[...a.today,...a.week,...a.next].find(due);
    const date=s=>md(s.date)+' ('+'월화수목금토일'[days(Tracks.monday(s.date),s.date)]+')'+(s.time?' '+s.time:'');
    const row=({p,s,index})=>{
      const attrs=`data-id="${p.id}" data-index="${index}"`;
      const canMove=!s.done && s.kind==='check' && s.date<=now;
      const link=p.url?`<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.title)} 링크 열기">${icon('ExternalLink',16)}</a>`:'';
      return `<div class="agenda-row ${s.kind}${s.done?' checked':''}">
        <button class="mark" data-act="${s.done?'reopen':'tick'}" ${attrs} aria-label="${esc(s.text)} ${s.done?'완료 취소':'완료'}">${icon('Check',15)}</button>
        <div class="agenda-item"><div class="agenda-meta">
          <span>${Tracks.dateKinds[s.kind]}</span><time>${date(s)}</time>
          ${canMove?`<button data-act="tomorrow" ${attrs} aria-label="${esc(p.title)} 내일 다시 확인">내일로</button>`:''}${link}
        </div>
        <button class="agenda-task" data-act="edit" data-id="${p.id}"><b>${esc(p.title)}</b>${esc(s.text)}</button></div>
      </div>`;
    };
    const fold=(key,label,list,format,open=false)=>list.length?
      `<details data-section="${key}"${open?' open':''}><summary>${label} <em>${list.length}</em></summary>${list.map(format).join('')}</details>`:'';
    const project=p=>`<button class="agenda-project" data-act="edit" data-id="${p.id}">
      <b>${esc(p.title)}</b><span>${esc(p.steps.find(s=>!s.done)?.text||p.focus)}</span></button>`;
    const column=(key,label,range,extra='')=>{
      const passive=({p,s})=>Tracks.workType(p)==='ongoing' && ['result','check'].includes(s.kind);
      const list=a[key].filter(r=>!passive(r)), grouped=a[key].filter(passive);
      const limit=Math.max(key==='today'?5:4,list.filter(due).length);
      return `<section class="agenda-column">
        <h3>${label} <em>${list.length}</em><small>${range}</small></h3>
        ${list.length?list.slice(0,limit).map(row).join(''):grouped.length?'':'<p>남은 일정이 없습니다.</p>'}
        ${fold(key,'일정 더 보기',list.slice(limit),row)}
        ${fold(key+'-ongoing','지속 활동 발표·확인',grouped,row)}${extra}</section>`;
    };
    const expired=a.past.filter(due).length;
    const nearest=closest?button('edit',`<span>${closest.s.date===now?'가장 빠른 마감':'다음 마감'}</span> ${esc(closest.p.title)} · ${date(closest.s)}`,null,'nearest',closest.p.id):'';
    return `<section class="panel agenda" aria-label="오늘부터 다음 주까지">
      <div class="agenda-head"><h2>오늘 마감 <strong class="${count?'urgent':''}">${count}건</strong></h2>${nearest}</div>
      ${fold('past',expired?`마감 경과 ${expired}건 포함 · 지난 일정`:'지난 일정 확인',a.past,row,!!expired)}
      <div class="agenda-grid">
        ${column('today','오늘',md(now))}
        ${column('week','이번 주',now===a.sunday?'오늘까지':md(add(now,1))+' – '+md(a.sunday),fold('progress','이번 주 진행·예정 프로젝트',a.progress,project))}
        ${column('next','다음 주',md(add(a.sunday,1))+' – '+md(a.until),fold('planned','시작 예정',a.planned,project))}
      </div>
      ${fold('finished','완료한 일정',a.finished,row)}
      <footer>한국 시간 기준 · 확인은 다시 살펴볼 날입니다. 프로젝트를 누르면 날짜와 시간을 바꿀 수 있어요.</footer>
    </section>`;
  }

  function directionPanel(doc, now) {
    const rows = Tracks.overview(doc.projects,now);
    const total = rows.reduce((n,r) => n + r.recent.length,0);
    const projects = items => items.map(p => `<button data-act="edit" data-id="${p.id}">
      <span>${esc(p.title)}</span><small>${Tracks.phases[Tracks.phase(p)]}</small></button>`).join('');
    const distribution = rows.map(r => `<details class="axis ${r.key}">
      <summary><b>${r.name}</b><span class="meter"><i style="width:${100*r.recent.length/(total || 1)}%"></i></span>
      <strong>${r.recent.length}</strong><small>이전 ${r.previous}</small></summary>
      <div class="axis-list">${projects([...r.recent,...r.all.filter(p => !r.recent.includes(p))]) || '등록된 프로젝트가 없습니다.'}</div></details>`).join('');
    const reports = Object.entries(doc.reports || {}).sort(([a],[b]) => b.localeCompare(a));
    const report = r => Object.entries({trend:'방향',results:'남은 성과',care:'유지 부담',reuse:'다음 연결'}).map(([key,title]) =>
      `<p><b>${title}</b><span>${esc(r[key])}</span></p>`).join('');
    const last = reports[0];
    const history = reports.slice(1).map(([date,r]) => `<details><summary>${date} 분석</summary>${report(r)}</details>`).join('');
    const buckets = [['운영 중',['run']],['탐색 중',['explore']],['숙성 중',['pause']],['결과 대기',['result']],['재사용할 자산',['asset']]];
    const groups = buckets.map(([label,keys]) => {
      const items = doc.projects.filter(p => keys.includes(Tracks.phase(p)) ||
        (keys.includes('asset') && p.outputs?.some(o => o.done)));
      return items.length ? `<details><summary>${label} <b>${items.length}</b></summary><div class="axis-list">${projects(items)}</div></details>` : '';
    }).join('');
    return `<div class="pair insight">
      <section class="panel"><h2>활동 방향 <small>최근 30일</small></h2>
        <div class="axes">${distribution}</div>
        <small>활동 기록이 있는 항목 ${total}개 · 직전 30일과 비교<br>방향을 펼치면 기록이 없는 항목도 볼 수 있어요.</small>
      </section>
      <section class="panel briefing"><h2>주간 분석 <small>${last?.[0] || ''}</small></h2>
        ${last ? report(last[1]) : '<p>일요일 점검 후 여기에 분석이 표시됩니다.</p>'}
        ${history ? `<details><summary>지난 분석 보기</summary>${history}</details>` : ''}
      </section></div>
      ${groups ? `<section class="panel shelf">${groups}</section>` : ''}`;
  }

  const isType=key=>p=>Tracks.workType(p)===key;
  const amount=(n,unit,delta=false)=>n==null?'—':(delta&&n>0?'+':'')+n.toLocaleString('ko-KR')+esc(unit);
  const metrics=(p,now)=>Object.values(p.metrics||{}).map(m=>({...m,...Tracks.metricSummary(m,now)}))
    .filter(m=>m.date);
  const metricButton=p=>button('metrics','수치 기록','Pencil','more',p.id,14);
  const openItem=p=>button('edit',esc(p.title),null,'work-title',p.id);
  const latest=p=>p.events.map(e=>e.date).sort().at(-1)||'';
  function filters(labels,list,group,resolve,action='group') {
    return `<div class="work-tabs ${action}-tabs">${Object.entries({all:'전체',...labels}).map(([key,name])=>{
      const count=key==='all'?list.length:list.filter(p=>resolve(p)===key).length;
      return `<button data-act="${action}" data-id="${key}" aria-pressed="${(group||'all')===key}">${name} <span>${count}</span></button>`;
    }).join('')}</div>`;
  }
  function metricRow(m) {
    const recent=m.points.slice(-12);
    const values=recent.map(([,n])=>n), min=Math.min(...values), span=Math.max(...values)-min;
    const graph=span?`<svg class="sparkline" viewBox="0 0 104 32" aria-hidden="true">
      <polyline points="${values.map((n,i)=>`${2+100*i/(values.length-1)},${30-28*(n-min)/span}`).join(' ')}"/></svg>`:'';
    const stat=(label,n,delta=true)=>`<span><small>${label}</small><strong>${amount(n,m.unit,delta)}</strong></span>`;
    const history=m.points.slice().reverse().map(([d,n])=>`<li><time>${d}</time> ${amount(n,m.unit)}</li>`).join('');
    return `<details class="metric-line"><summary><b>${esc(m.label)}<small>${md(m.date)} 기준</small></b>${graph}
      ${stat(Tracks.metricKinds[m.kind],m.total,false)}${stat('이번 주',m.week)}${stat('이번 달',m.month)}</summary>
      <div class="metric-history"><p>${esc(m.source)}</p><div>${stat('지난주',m.previousWeek)}${stat('지난달',m.previousMonth)}
        ${stat('월 최고 증가'+(m.peak?' · '+m.peak.date.slice(0,7):''),m.peak?.value)}</div>
        <ul>${history}</ul></div></details>`;
  }
  function ongoing(list,now) {
    const items=list.filter(isType('ongoing')).sort((a,b)=>Number(a.status==='done')-Number(b.status==='done') ||
      Number(!!b.metrics)-Number(!!a.metrics) || latest(b).localeCompare(latest(a)));
    const rows=items.map(p=>{
      const figures=metrics(p,now);
      const dated=p.steps.filter(s=>s.date&&!s.done).sort((a,b)=>a.date.localeCompare(b.date));
      const scheduled=dated.map(s=>`<li><time>${md(s.date)} ${s.time||''}</time><b>${Tracks.dateKinds[s.kind]}</b>${esc(s.text)}</li>`).join('');
      return `<section class="panel work-item ${p.track}"><div class="panel-head"><h2><i class="dot"></i>${openItem(p)}</h2>${metricButton(p)}</div>
        <p>${names[p.track]} · ${Tracks.phases[Tracks.phase(p)]} · ${esc(p.focus)}</p>
        ${figures.map(metricRow).join('')||`<p class="work-muted">${esc(p.events[0]?.text||'확인된 성과가 생기면 이곳에 누적됩니다.')}</p>`}
        ${scheduled?`<details class="work-schedule"><summary>예정·미확인 일정 <em>${dated.length}</em></summary><ul>${scheduled}</ul></details>`:''}
        </section>`;
    }).join('');
    return `<p class="work-note">기준일별 누적값을 비교합니다. 이번 주는 월요일부터, 이번 달은 1일부터의 변화입니다. 비교 기록이 없으면 —로 표시합니다. 수치를 누르면 이전 기록과 출처가 열립니다.</p>${rows||empty('등록된 지속 활동이 없습니다.')}`;
  }
  function sourceLinks(a) {
    const link=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(a.title)} ${label}">${label}${icon('ExternalLink',14)}</a>`;
    const label=Tracks.sourceLabels[a.source];
    const issue=a.linkIssue==='missing'?'원문 404':a.linkIssue==='unverified'?'접속 미확인':'';
    return `<div class="source-links">${a.url?link(a.url,label):`<span>${label}</span>`}
      ${issue?`<span class="source-issue">${issue}</span>`:''}
      ${a.applyUrl?link(a.applyUrl,'신청 페이지'):''}</div>`;
  }
  function applicationNotes(p) {
    if (!p.applications?.length) return '';
    const single=p.applications.length===1;
    const rows=p.applications.map(a=>`<div><strong>#${a.no} ${esc(a.title)}</strong>
      <p>예상 보상 · ${esc(a.reward)}</p>${sourceLinks(a)}</div>`).join('');
    return `<details class="offer-notes" ${single?'open':''}><summary>지원·응모 내역 ${p.applications.length}건</summary>${rows}</details>`;
  }
  function applications(list,ui,projects) {
    const receipts=new Map(projects.flatMap(p=>p.experiences||[]).filter(x=>x.trackerId && x.date<=ui.now)
      .map(x=>[x.trackerId,x]));
    const all=list.flatMap(p=>(p.applications||[]).map(a=>({a,p}))).sort((x,y)=>y.a.no-x.a.no);
    const visible=all.filter(({a})=>!ui.group||ui.group==='all'||a.kind===ui.group);
    const rows=visible.map(({a,p})=>{
      const direct=Tracks.workType(p)==='opportunity';
      const receipt=receipts.get(a.trackerId);
      const paid=receipt?.receipt==='received' && (!receipt.paidDate||receipt.paidDate<=ui.now);
      const stage=paid?'paid':receipt?'working':direct?Tracks.stage(p):'applied';
      const status=stage==='paid'?'수령 완료':receipt?'참여 완료':a.kind==='draw'?'응모':Tracks.stages[stage];
      const title=direct?button('edit',esc(a.title),null,'work-title',p.id):`<b>${esc(a.title)}</b>`;
      return `<li class="offer" data-no="${a.no}">
        <div class="offer-ref">#${a.no}<time datetime="${a.date}">${a.date.replaceAll('-','.')}</time></div>
        <div class="offer-name">${title}<small>${Tracks.applicationKinds[a.kind]}</small></div>
        <span class="stage ${stage}">${status}</span>
        <div class="offer-reward"><small>예상 보상</small>${esc(a.reward)}</div>${sourceLinks(a)}</li>`;
    }).join('');
    return `<section class="panel offers">
      <div class="offer-tools">${filters(Tracks.applicationKinds,all,ui.group,x=>x.a.kind)}
        <input type="search" id="offer-query" aria-label="지원·응모 내역 검색" placeholder="번호, 공고명, 보상 검색" value="${esc(ui.offerQuery)}"></div>
      <div class="offer-caption"><b>지원 일지 <span id="offer-total" aria-live="polite">${visible.length}건</span></b>
        <span>실제 받은 금액은 ${sectionLink('수익과 성과','gains')}에서 확인하세요.</span></div>
      <div class="offer-head" aria-hidden="true"><span>번호 / 기록일</span><span>공고명</span><span>상태</span><span>예상 보상과 조건</span><span>출처</span></div>
      <ul>${rows}</ul><div id="offer-empty" ${rows?'hidden':''}>${empty('조건에 맞는 내역이 없습니다.')}</div></section>`;
  }
  function opportunity(list,ui,compact=false) {
    const all=list.filter(isType('opportunity'));
    const area=compact?'all':ui.area||'all';
    const items=all.filter(p=>area==='all'||Tracks.area(p)===area);
    const rank=p=>Object.keys(Tracks.stages).indexOf(Tracks.stage(p));
    const open=items.filter(p=>Tracks.stage(p)!=='closed' && p.status!=='done');
    const group=compact?'all':ui.group||'all';
    const visible=(compact?open:items).filter(p=>group==='all'||Tracks.stage(p)===group);
    const next=p=>p.steps.filter(s=>!s.done && s.date).sort((a,b)=>a.date.localeCompare(b.date))[0];
    const rows=visible.sort((a,b)=>(next(a)?.date||'9999').localeCompare(next(b)?.date||'9999')||rank(b)-rank(a))
      .slice(0,compact?4:undefined).map(p=>{
        const s=next(p), stage=Tracks.stage(p);
        return `<div class="chance"><span class="stage ${stage}">${Tracks.stages[stage]}</span>
          <div>${openItem(p)}<small>${esc(p.focus)}</small>
          ${!compact && p.applications?.length===1?`<small class="quote">예상 보상 · ${esc(p.applications[0].reward)}</small>`:''}
          ${compact?'':`<p>${esc(s?.text||p.steps.find(item=>!item.done)?.text||p.events[0]?.text||'')}</p>`}</div>
          <div class="when">${s?`<time>${md(s.date)} ${s.time||''} ${Tracks.dateKinds[s.kind]}</time>`:''}
          ${p.url?`<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.title)} 바로가기">${icon('ExternalLink',16)}</a>`:''}
          ${compact?'':metricButton(p)}</div></div>`;
      }).join('');
    return `<section class="panel chances">${compact?
      `<div class="panel-head"><h2>기회 추적 <em>${open.length}</em></h2>${sectionLink('전체 보기','opportunity')}</div>`:
      filters(Tracks.areas,all,area,Tracks.area,'area')+
      filters(Tracks.stages,items,group,Tracks.stage)}${rows||empty('해당 단계의 기회가 없습니다.')}</section>`;
  }
  function experiences(list,now) {
    const items=list.flatMap(p=>p.experiences||[]).filter(x=>x.date<=now)
      .sort((a,b)=>b.date.localeCompare(a.date));
    if (!items.length) return '';
    const counts=Object.entries(Tracks.experienceTypes).map(([key,label])=>{
      const n=items.filter(x=>x.type===key).length;
      return n?`<span>${label} <b>${n}</b></span>`:'';
    }).join('');
    const rows=items.map(x=>{
      const received=x.receipt==='received' && (!x.paidDate||x.paidDate<=now);
      const state=received?'received':x.receipt==='received'?'pending':x.receipt;
      const detail=received?(x.amount?`${x.kind==='income'?'현금':'혜택'} ${amount(x.amount,'원')}`:'금액 미확인')
        :state==='pending'?esc(x.reward||''):'';
      return `<li><time datetime="${x.date}">${x.date.replaceAll('-','.')}${x.confirmedOn?' 확인':''}</time>
        <span>${Tracks.experienceTypes[x.type]}</span><b>${esc(x.title)}</b>
        <div><span class="${state}">${Tracks.receipts[state]}</span> ${detail}</div></li>`;
    });
    return `<section class="panel experience"><div class="experience-head"><h2>참여 경험 <em>${items.length}건</em></h2>
      <div>${counts}</div></div><ul>${rows.slice(0,5).join('')}</ul>
      ${rows.length>5?`<details><summary>이전 경험 ${rows.length-5}건</summary><ul>${rows.slice(5).join('')}</ul></details>`:''}
      <p>참여는 한 번만 세고, 보상은 받았을 때 더합니다.</p></section>`;
  }
  function gains(list,now) {
    const all=list.flatMap(p=>metrics(p,now).map(m=>({p,m})));
    const totals=['income','benefit'].map(kind=>{
      const entries=all.filter(x=>x.m.kind===kind);
      const total=entries.length?amount(entries.reduce((n,x)=>n+x.m.total,0),'원'):'금액 미확인';
      return `<section class="panel money-total"><h2>${kind==='income'?'누적 실수령액':'받은 혜택'}</h2><strong>${total}</strong>
        ${entries.map(({p,m})=>`<div>${openItem(p)}<b>${amount(m.total,m.unit)}</b></div>`).join('')}</section>`;
    }).join('');
    const ledger=list.filter(p=>p.metrics).map(p=>`<section class="panel work-item">
      <div class="panel-head"><h2>${openItem(p)}</h2>${metricButton(p)}</div>${metrics(p,now).map(metricRow).join('')}</section>`).join('');
    return `${experiences(list,now)}<div class="pair">${totals}</div><p class="work-note">확인된 원화 수령액과 혜택을 따로 집계합니다. 예상 보상과 공고 단가는 제외합니다. 각 지표를 펼치면 출처와 기준일을 볼 수 있습니다.</p>
      <details class="panel metric-picker"><summary>항목별 수치 기록하기</summary>
        <div class="axis-list">${list.map(p=>button('metrics',esc(p.title),null,'',p.id)).join('')}</div></details>
      ${ledger||empty('확인된 수치가 없습니다.')}`;
  }
  function pausedSteps(items) {
    return items.flatMap(p=>p.steps.flatMap((s,index)=>
      s.resume && !s.done ? [{p,s,index,...s.resume}] : []
    )).sort((a,b)=>(a.priority?.rank??Infinity)-(b.priority?.rank??Infinity)||b.date.localeCompare(a.date));
  }
  function resumePage(list,filter) {
    const rows=pausedSteps(list);
    const labels={all:'전체',stop:'중단',hold:'보류'};
    const actions={start:'우선 재개',check:'조건 확인',later:'계속 보류'};
    const ranked=rows.some(r=>r.priority);
    if (ranked) Object.assign(labels,actions);
    if (!(filter in labels)) filter='all';
    const matches=(r,key)=>key==='all'||r.kind===key||r.priority?.action===key;
    const tabs=Object.entries(labels).map(([key,label])=>{
      const count=rows.filter(r=>matches(r,key)).length;
      return `<button data-act="resumeFilter" data-id="${key}" aria-pressed="${key===filter}">${label} ${count}</button>`;
    }).join('');
    const cards=rows.filter(r=>matches(r,filter)).map(({p,s,index,date,point,kind,priority})=>
      `<article class="panel resume-card">
        <header><span class="${kind}">${labels[kind]}</span><h2>${esc(p.title)}</h2>
          <small>${names[p.track]} · 마지막 진행 ${date}</small></header>
        ${priority?`<div class="resume-rank ${priority.action}"><b>${priority.rank}순위 · ${actions[priority.action]}</b><span>${esc(priority.why)}</span></div>`:''}
        <div class="resume-pair"><div><b>여기까지 했어요</b><p>${esc(point)}</p></div>
          <div><b>다시 시작할 때</b><p>${esc(s.text)}</p>
          ${s.kind==='due' ? `<strong>마감 ${s.date} ${s.time||''}</strong>` : ''}</div></div>
        <footer>${button('edit','기록 수정',null,'more',p.id)}
          <button class="more" data-act="unpause" data-id="${p.id}" data-index="${index}">목록에서 해제</button></footer>
      </article>`).join('');
    return `${ranked?`<div class="rev-line"><h2>중단·보류 안에서의 재개 순서</h2>${sectionLink('전체 매출 우선순위','priorities')}</div>`:''}<div class="resume-tabs">${tabs}</div>
      <p class="resume-note">할 일에 중단·보류를 표시하면 여기에 모입니다. 목록에서 해제해도 할 일은 남아요.</p>
      ${cards||empty('표시할 중단·보류 기록이 없습니다.')}`;
  }
  function overviewLinks(items,sites=[]) {
    const links=Object.entries(Tracks.workTypes).map(([key,label])=>{
      const count=items.filter(isType(key)).length;
      const page=key==='project'?'road':key;
      return button('page',`<span>${label}</span><b>${count}</b>${icon('ChevronRight',15)}`,pages[page][1],key,page);
    }).join('');
    const count=pausedSteps(items).length;
    return `<nav class="work-links" aria-label="관리 방식">${links}</nav>`+
      `<div class="resume-jump">${sectionLink('개발 페이지 · '+sites.filter(s=>!s.archived).length+'개','sites')}
        ${sectionLink('매출 우선순위 · '+items.length+'개','priorities')}
        ${count?sectionLink('중단·보류 '+count+'건 · 재개 방법 보기','resume'):''}</div>`;
  }
  function highlights(data,ui) {
    const entries=data.filter(isType('ongoing')).flatMap(p=>metrics(p,ui.now).slice(0,1).map(m=>({p,m})))
      .sort((a,b)=>Number(b.m.week!=null)-Number(a.m.week!=null)||Number(b.m.kind==='count')-Number(a.m.kind==='count'));
    const preview=entries.slice(0,5).map(({p,m})=>`<button data-act="edit" data-id="${p.id}">
      <span>${esc(p.title)}<small>${esc(m.label)} · ${md(m.date)} 기준</small></span>
      <b>${amount(m.total,m.unit)}<small>${m.week==null?'':'이번 주 '+amount(m.week,m.unit,true)}</small></b></button>`).join('');
    return `<div class="pair work-pair"><section class="panel work-highlights"><div class="panel-head">
      <h2>지속 활동 성과</h2>${sectionLink('전체 기록','ongoing')}</div>${preview||empty('확인된 수치가 없습니다.')}
      ${sectionLink('수익과 성과 보기','gains')}</section>${opportunity(data,ui,true)}</div>`;
  }
  function archive(list) {
    const done=list.filter(p=>p.status==='done').sort((a,b)=>latest(b).localeCompare(latest(a)));
    return `<section class="panel list"><div class="panel-head"><h2>완료한 항목 <em>${done.length}</em></h2>
      <a class="more" href="./studio/">개인 작업실 ${icon('ArrowUpRight',15)}</a></div>${results(done)}</section>`;
  }
  function weeklyMetrics(items,ui) {
    const end=add(ui.week,6);
    if (ui.week>ui.now) return '';
    const figures=items.flatMap(p=>metrics(p,end<ui.now?end:ui.now).filter(m=>m.date>=ui.week)
      .map(m=>`<button data-act="edit" data-id="${p.id}">
        <span>${esc(p.title)}<small>${esc(m.label)} · ${md(m.date)} 기준</small></span>
        <b>${amount(m.total,m.unit)}<small>주간 변화 ${amount(m.week,m.unit,true)}</small></b></button>`));
    return figures.length?`<section class="panel work-highlights"><details><summary>이 주의 누적 성과 <em>${figures.length}</em></summary>${figures.join('')}</details></section>`:'';
  }
  function page(doc, ui) {
    const data = doc.projects;
    const list = select(data, ui.track);
    if (ui.page === 'home') {
      return title('나의 현황판', `<span class="date">${icon('CalendarDays',17)}${dateLabel(ui.now)}</span>`) +
          overviewLinks(data,doc.sites) + agendaPanel(data,ui) + highlights(data,ui) + directionPanel(doc,ui.now) +
          `<div class="pair">${Object.keys(names).map(id => landscape(data,id)).join('')}</div>` +
        history(data,true);
    }
    if (ui.page === 'sites') return SiteBook.page(doc,ui,{title,esc,icon,button,options,empty});
    if (ui.page === 'week') return title('주간 회고', rangeTools(ui.week,7,'week')) + weeklyMetrics(data,ui) + weekly(doc,ui);
    const heading = title(pages[ui.page][0], trackSelect(ui.track));
    if (ui.page === 'resume') return heading + resumePage(list,ui.resumeFilter||'all');
    if (ui.page === 'priorities') return heading + Revenue.priorities(list,ui,{esc,button,empty});
    if (ui.page === 'revenue') return heading + Revenue.page(data,list,ui,{esc,button,empty},doc.reports);
    if (ui.page === 'road') {
      const projects=list.filter(isType('project'));
      return heading + timeline(projects,ui,false,data) + upcoming(projects,false);
    }
    if (ui.page === 'ongoing') return heading + ongoing(list,ui.now);
    if (ui.page === 'applications') return heading + applications(list,ui,data);
    if (ui.page === 'opportunity') return heading + `<div class="offer-shortcut">${sectionLink('지원·응모 내역과 예상 보상 보기','applications')}</div>` + opportunity(list,ui);
    if (ui.page === 'gains') return heading + `<div class="offer-shortcut">${sectionLink('월매출 목표와 수익화 로드맵 보기','revenue')}</div>` + gains(list,ui.now);
    if (ui.page === 'archive') return heading + archive(list);
    if (ui.page === 'log') return heading + history(list,false);
    const visible=ui.group && ui.group!=='all'?list.filter(isType(ui.group)):list;
    return heading + filters(Tracks.workTypes,list,ui.group,Tracks.workType) + board(visible,data);
  }

  const dialog = (caption, contents) => `<div class="dialog-head"><h2 id="dialogTitle">${caption}</h2>${tool('close','닫기','X', '', 21)}</div>${contents}`;
  const field = (label, name, value, extra = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${extra}></label>`;
  function step(s = {}, output = false) {
    const name = output ? '성과' : '할 일';
    const schedule = output ? '' : `<div class="step-schedule">
      <select aria-label="일정 종류">${options({'':'날짜 없음',...Tracks.dateKinds},s.kind)}</select>
      <div class="step-when" ${s.kind ? '' : 'hidden'}>
        <input type="date" aria-label="할 일 날짜" min="1900-01-01" max="2199-12-31" value="${esc(s.date)}">
        <div class="step-time">
          <input type="time" aria-label="시각 선택 (한국 시간)" value="${esc(s.time)}">
          ${tool('clear-time','시각 지우기','X','',14)}
        </div>
      </div>
    </div>`;
    return `<div class="step"><input type="checkbox" aria-label="완료" ${s.done ? 'checked' : ''}>
      <input type="text" aria-label="${name}" maxlength="150" placeholder="${output ? '예) 포트폴리오 사례, 시연 영상' : '할 일을 입력하세요'}" value="${esc(s.text)}">
      ${tool('remove-step',name + ' 삭제','X','',16)}${schedule}
      ${output?'':`<details class="resume-fields" data-priority="${s.resume?.priority?esc(JSON.stringify(s.resume.priority)):''}" ${s.resume?'open':''}>
        <summary>중단·보류 기록</summary>
        <select aria-label="중단·보류 구분">${options({'':'표시 안 함',stop:'중단',hold:'보류'},s.resume?.kind)}</select>
        <input aria-label="마지막 진행일" type="date" min="1900-01-01" max="2199-12-31" value="${esc(s.resume?.date)}">
        <textarea aria-label="마지막 진행 내용" maxlength="300" placeholder="어디까지 했고 왜 멈췄나요? 위 할 일에는 재개할 첫 행동을 적어 주세요.">${esc(s.resume?.point)}</textarea>
      </details>`}</div>`;
  }
  function editor(p, projects) {
    const autoType = Tracks.workType({...p, workType:undefined});
    const opportunity = Tracks.workType(p) === 'opportunity';
    const autoStage = Tracks.stage({...p, workType:'opportunity', stage:undefined});
    const prior = projects.filter(item => item.id !== p.id).map(item =>
      [item.id, states[item.status] + ' · ' + item.title]);
    const link = p.url ? `<a class="out" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">관련 링크 열기 ${icon('ExternalLink',14)}</a>` : '';
    const log = p.events.map(e => `<p><time>${e.date}</time>${esc(e.text)}</p>`).join('');
    return dialog(p.id ? '프로젝트 상세' : '프로젝트 추가', `<form id="editor" data-id="${p.id}">
      <div class="fields">
        ${field('프로젝트 이름', 'title', p.title, 'maxlength="70" placeholder="프로젝트 이름" required')}
        ${applicationNotes(p)}
        <label>관리 방식<select name="workType">
          <option value="">자동 분류 · ${Tracks.workTypes[autoType]}</option>
          ${options(Tracks.workTypes,p.workType)}</select></label>
        <label ${opportunity ? '' : 'hidden'}>기회 단계<select name="stage">
          <option value="">자동 분류 · ${Tracks.stages[autoStage]}</option>
          ${options(Tracks.stages,p.stage)}</select></label>
        <label ${opportunity ? '' : 'hidden'}>기회 분야<select name="area">
          <option value="">자동 분류 · ${Tracks.areas[Tracks.area({...p,area:undefined})]}</option>
          ${options(Tracks.areas,p.area)}</select></label>
        <div class="two"><label>트랙<select name="track">${options(names,p.track)}</select></label>
          <label>상태<select name="status">${options(Tracks.phases,Tracks.phase(p))}</select></label></div>
        <label>장기 방향<select name="direction">
          <option value="">자동 분류 · ${Tracks.directions[Tracks.direction({...p,direction:undefined})]}</option>
          ${options(Tracks.directions,p.direction)}</select></label>
        <label>먼저 끝낼 프로젝트<select name="after">
          <option value="">연결 안 함</option>${options(Object.fromEntries(prior),p.after)}
        </select><small>선택한 일이 끝나면 예정 프로젝트에 ‘시작 가능’이 표시됩니다.</small></label>
        <div class="two"><label>분야<select name="category">${options(Object.fromEntries(Object.keys(groups).map(k => [k,k])),p.category)}</select></label>
          ${field('로드맵에 표시할 작업', 'focus', p.focus, 'maxlength="40" placeholder="비워 두면 프로젝트 이름 표시"')}</div>
        <div class="two">${field('시작일', 'start',p.start,'type="date" min="1900-01-01" max="2199-12-31" required')}
          ${field('종료일', 'end',p.end,'type="date" min="1900-01-01" max="2199-12-31" required')}</div>
        <label class="check"><input type="checkbox" name="tentative" ${p.tentative ? 'checked' : ''}>제안 일정으로 표시</label>
        <div><div class="sub-head">할 일 ${button('step','할 일 추가','Plus','more','',15)}</div>
          <small class="step-hint">마감·확인·발표·일정을 선택해 날짜를 지정하세요. 시각은 선택 사항이며 한국 시간 기준입니다.</small>
          <div id="steps">${(p.steps.length ? p.steps : [{}]).map(s => step(s)).join('')}</div></div>
        <div><div class="sub-head">프로젝트 성과 ${button('output','성과 추가','Plus','more','',15)}</div>
          <div id="outputs">${(p.outputs?.length ? p.outputs : [{}]).map(s => step(s,true)).join('')}</div></div>
        <label>메모<textarea name="notes" rows="3" maxlength="6000" placeholder="참고할 내용이나 결정 사항">${esc(p.notes)}</textarea></label>
        <div>${field('관련 링크', 'url',p.url,'type="url" maxlength="1000" placeholder="https://"')}${link}</div>
        ${field('오늘의 활동 기록', 'event','', 'maxlength="400" placeholder="저장하면 활동 기록에도 남습니다"')}
        ${log ? `<div class="events"><strong>활동 기록</strong>${log}</div>` : ''}
      </div>
      <div class="actions">${p.id ? button('delete','삭제','Trash2','danger',p.id,16) : ''}
        ${button('close','취소',null,'outline')}<button class="primary" type="submit">저장</button></div>
    </form>`);
  }
  function results(list) {
    return list.map(p => `<button class="row" data-act="edit" data-id="${p.id}">${category(p)}
      <span class="row-text"><b>${esc(p.title)}</b><small>${names[p.track]} · ${esc(p.focus)}</small></span>${badge(p)}</button>`
    ).join('') || empty('검색 결과가 없습니다.');
  }
  function search(list) {
    return dialog('프로젝트 검색', `<div class="fields"><input id="query" aria-label="검색어" placeholder="이름, 분야, 할 일, 활동, 메모 검색" autofocus>
      <div id="results">${results(list)}</div></div>`);
  }
  function backup(doc) {
    return dialog('백업 및 복원', `<div class="fields storage-info">
      <h3>${icon('Database',19)}프로젝트 ${doc.projects.length}개 · 개발 페이지 ${doc.sites?.length||0}개 · 주간 회고 ${Object.keys(doc.weeks).length}주</h3>
      <p>같은 PIN으로 잠금을 풀면 PC와 휴대폰에서 같은 기록을 볼 수 있습니다. 저장한 변경 사항은 다른 기기에서 화면을 열거나 동기화 버튼을 누르면 바로 반영됩니다.</p>
      ${button('download','전체 백업 다운로드','Download','primary')}
      <h3>기록 불러오기</h3>
      <p>개인 기록 추가 파일은 기존 항목을 유지하고 새 프로젝트만 더합니다. 전체 백업 파일은 확인 후 모든 기기의 기록을 교체합니다.</p>
      <input type="file" id="file" accept=".json,application/json" hidden>
      ${button('upload','JSON 파일 선택','Upload','outline')}
      <div id="fileReview" role="status"></div>
      <small>백업 파일은 로그인 없이 열 수 있습니다. 개인 기기에만 보관하세요.</small>
    </div>`);
  }
  const siteEditor=(s,projects)=>SiteBook.editor(s,projects,{dialog,esc,options,button});
  return { side, header, page, pages, editor, siteEditor, search, results, backup, step };
})();
