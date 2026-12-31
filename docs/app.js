'use strict';

(() => {
  const $ = selector => document.querySelector(selector);
  const { today, monday, add, suggestedStart, select, importData, change, validURL } = Tracks;
  const modal = $('#modal');
  let doc = null, revision = 0, pending = null;
  let state = '동기화 중', saving = false, checking = false;
  let weekDirty = false, editDirty = false, toastTimer;
  const narrow = matchMedia('(max-width: 900px)');
  const bookmark = ['opportunity','gains','applications','revenue','resume','priorities','sites'];

  function warn(text) {
    $('#warning').textContent = text;
    $('#warning').hidden = !text;
  }
  const now = today();
  const ui = { page: 'home', now, track: 'all', start: add(monday(now),-7), week: monday(now) };
  const find = id => doc.projects.find(p => p.id === id);
  function positionMarker() {
    const label = $('.marker span');
    if (!label) return;
    const rail = $('.chart-grid').getBoundingClientRect();
    const mid = $('.marker').getBoundingClientRect().left;
    const left = Math.min(rail.right - label.offsetWidth, Math.max(rail.left, mid - label.offsetWidth / 2));
    label.style.left = (left - mid) + 'px';
    document.querySelectorAll('.chart-cap time span').forEach(node => {
      const box = node.getBoundingClientRect();
      node.style.visibility = box.left < left + label.offsetWidth + 5 && left < box.right + 5 ? 'hidden' : 'visible';
    });
  }

  function toast(message) {
    const node = $('#toast');
    (modal.open ? modal : document.body).append(node);
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('visible'), 2600);
  }

  function filterOffers() {
    const normalize=s=>s.toLocaleLowerCase().replace(/[\s,]/g,'');
    const query=normalize(ui.offerQuery||'');
    let count=0;
    for (const row of document.querySelectorAll('#main .offer')) {
      const match=/^#?\d+$/.test(query) && (query.startsWith('#')||query.length<=2)
        ? Number(row.dataset.no)===Number(query.replace('#','')) : normalize(row.textContent).includes(query);
      row.hidden=!match;
      if (match) count++;
    }
    $('#offer-total').textContent=count+'건';
    $('#offer-empty').hidden=count!==0;
  }

  function filterPriorities() {
    const term=ui.priorityQuery.trim().toLocaleLowerCase();
    let count=0;
    for (const row of document.querySelectorAll('#main .priority-row')) {
      const match=row.textContent.toLocaleLowerCase().includes(term);
      row.hidden=!match;
      if (match) count++;
    }
    $('#priority-total').textContent=count+'개';
    $('#priority-empty').hidden=!!count;
  }

  function render() {
    const expanded = [...document.querySelectorAll('.agenda details[open]')].map(el=>el.dataset.section);
    ui.now = today();
    ui.time = Tracks.clock();
    $('#side').innerHTML = Views.side(doc.projects,ui);
    $('#bar').innerHTML = Views.header(ui);
    $('#main').innerHTML = Views.page(doc,ui);
    if (ui.page==='applications') filterOffers();
    if (ui.page==='priorities') filterPriorities();
    if (ui.page==='sites') {
      SiteBook.filter($('#main'),ui);
      const hash=ui.siteGroup==='youtube'?'#sites/youtube':'#sites';
      if(location.hash!==hash) history.replaceState(null,'',location.pathname+location.search+hash);
    }
    for (const el of document.querySelectorAll('.agenda details')) {
      if (expanded.includes(el.dataset.section)) el.open = true;
    }
    document.title = Views.pages[ui.page][0] + ' · My Tracks';
    if (ui.page === 'week') weekDirty = false;
    $('#bar [data-act=sidebar]').setAttribute('aria-expanded',
      narrow.matches ? document.body.classList.contains('open') : !document.body.classList.contains('folded'));
    positionMarker();
    indicator(state);
  }

  function close(force = false) {
    if (!force && editDirty && !confirm('저장하지 않은 수정을 버릴까요?')) return false;
    editDirty = false;
    pending = null;
    document.body.append($('#toast'));
    modal.close();
    modal.replaceChildren();
    if (!force) refresh();
    return true;
  }

  function show(content) {
    if (modal.open && !close()) return;
    modal.innerHTML = content;
    modal.showModal();
    modal.scrollTop = 0;
  }

  function indicator(value) {
    state = value;
    const status = $('#sync-label');
    if (status) {
      status.textContent = value;
      status.parentElement.title = value + ' · 지금 동기화';
      status.parentElement.dataset.status = value === '동기화됨' ? 'ok' : 'pending';
    }
  }

  let lastUse = Date.now();

  let screen;

  function clearBoard() {
    screen?.destroy();
    screen = null;
    Vault.clear();
    doc = pending = null;
    ui.offerQuery='';
    ui.siteQuery='';
    revision = 0;
    state = '잠김';
    editDirty = weekDirty = false;
    if (modal.open) close(true);
    document.body.classList.remove('open','folded');
    document.body.classList.add('locked');
    $('#side').replaceChildren();
    $('#bar').replaceChildren();
    $('#toast').textContent = '';
    warn('');
    window.scrollTo(0,0);
  }

  function loginAgain() {
    clearBoard();
    $('#main').innerHTML = '<div class="panel auth-prompt"><h1>서버에 연결할 수 없습니다</h1><a href="./" class="primary">다시 시도</a></div>';
  }

  function lock(message = '',change = false) {
    clearBoard();
    screen = PersonalLock.mount($('#main'),{
      change, message, onLogin:loginAgain,
      onOpen(result,hasPin) {
        screen = null;
        doc = result.doc;
        revision = result.revision;
        ui.hasPin = hasPin;
        ui.start = suggestedStart(doc.projects,today());
        lastUse = Date.now();
        document.body.classList.remove('locked');
        state = '동기화됨';
        if (location.hash==='#sites/youtube') return navigate('sites','all','youtube');
        const entry=location.hash.match(/^#opportunity(?:\/(platform|research|other))?$/);
        const view=bookmark.includes(location.hash.slice(1))?location.hash.slice(1):'home';
        navigate(entry?'opportunity':view,'all',entry?.[1]);
      }
    });
  }

  function expire() {
    if ((doc || screen) && !saving && Date.now() - lastUse >= 15 * 60 * 1000) {
      lastUse = Date.now();
      lock('15분간 활동이 없어 잠겼습니다.');
    }
  }

  function report(error) {
    if (error.message === 'login') return loginAgain();
    if (error.message === 'code') return lock();
    const reasons = {
      capacity: '암호화한 기록이 1.5MB를 넘었습니다. 긴 메모를 줄여 주세요.',
      invalid: '기록 형식이 올바르지 않습니다. 입력한 내용과 날짜를 확인해 주세요.',
      conflict: '다른 기기에서 같은 기록을 수정했습니다. 입력한 내용을 복사한 뒤 새로고침해 주세요.'
    };
    const text = reasons[error.message] || '서버에 저장하지 못했습니다. 연결을 확인한 뒤 다시 저장해 주세요.';
    indicator('저장 안 됨');
    warn(text);
    toast(text);
  }

  async function refresh(manual = false) {
    if (!doc || checking || saving || document.hidden) return;
    if (!modal.open && !weekDirty && !dragId) {
      const time=Tracks.clock();
      if (ui.now!==today() || (ui.page==='home' && ui.time!==time && doc.projects.some(p=>p.steps.some(s=>
        !s.done && s.kind==='due' && s.date===ui.now && s.time>=ui.time && s.time<time)))) render();
    }
    checking = true;
    if (manual) indicator('동기화 중');
    const before = revision;
    try {
      const result = await boardRequest(revision);
      if (saving || revision !== before) return;
      if (result && (modal.open || weekDirty || dragId)) {
        indicator('새 기록 있음');
        return;
      }
      if (result) {
        const first = !doc;
        doc = result.doc;
        revision = result.revision;
        if (first) ui.start = suggestedStart(doc.projects,today());
        render();
        if (!first) toast('다른 기기의 변경 사항을 반영했습니다.');
      }
      if (!modal.open && !weekDirty) {
        warn('');
        indicator('동기화됨');
        if (manual && !result) toast('이미 최신 상태입니다.');
      }
    } catch (error) {
      if (!doc) return;
      if (error.message === 'login') return loginAgain();
      if (error.message === 'code') return lock();
      indicator('연결 확인');
      warn('서버와 연결할 수 없습니다. 연결을 확인하고 다시 시도해 주세요.');

    } finally {
      checking = false;
    }
  }

  async function write(next, message, restoring = false) {
    if (saving || !doc) return false;
    saving = true;
    indicator('저장 중');
    $('.shell').inert = $('#side').inert = modal.inert = true;
    try {
      const saved = await putBoard({ revision, doc },next,restoring);
      revision = saved.revision;
      doc = saved.doc;
      warn('');
    } catch (err) {
      report(err);
      return false;
    } finally {
      saving = false;
      $('.shell').inert = $('#side').inert = modal.inert = false;
    }
    if (modal.open) close(true);
    indicator('동기화됨');
    render();
    toast(message);
    return true;
  }

  async function update(next, log = '') {
    const old = find(next.id);
    const issue = Tracks.orderError(doc.projects,old,next);
    if (issue) return toast(issue);
    const record = change(old, next, today(), log);
    const projects = old ? doc.projects.map(p => p === old ? record : p) : [record, ...doc.projects];
    const previous = { ...ui };
    if (ui.track !== 'all' && ui.track !== next.track) ui.track = next.track;
    if (ui.page === 'road' && !Tracks.windowBar(ui.start,28,next)) ui.start = add(monday(next.start), -7);
    if (!await write({ ...doc, projects }, '프로젝트를 저장했습니다.')) Object.assign(ui, previous);
  }

  function saveWeek() {
    const form = $('#week-form');
    if (!form) return true;
    const record = Object.fromEntries(new FormData(form));
    return write({ ...doc, weeks: { ...doc.weeks, [ui.week]: record } }, '회고를 저장했습니다.');
  }

  function navigate(page, track = 'all', area='all') {
    if (!Object.hasOwn(Views.pages,page)) return;
    if (page === 'home' && ui.page !== 'home') ui.start = suggestedStart(doc.projects,today());
    ui.page = page;
    ui.group = 'all';
    ui.offerQuery = '';
    ui.area = area;
    ui.revenueMonth = '';
    ui.revenueFilter = '';
    ui.resumeFilter='all';
    ui.priorityQuery='';
    ui.priorityGroup='all';
    ui.siteQuery='';
    ui.siteGroup=page==='sites' && area==='youtube'?'youtube':'all';
    ui.siteKind='all';
    if (bookmark.includes(page)||bookmark.includes(location.hash.slice(1).split('/')[0])) {
      const hash=bookmark.includes(page)?'#'+page+(page==='opportunity' && area!=='all'?'/'+area:''):'';
      history.replaceState(null,'',location.pathname+location.search+hash);
    }
    ui.track = track;
    document.body.classList.remove('open');
    render();
    window.scrollTo(0,0);
    $('#main').focus({ preventScroll: true });
  }

  function newItem(status) {
    const track = ui.track === 'life' ? 'life' : 'online';
    return {
      id: '', track, category: track === 'life' ? '자기계발' : '웹 개발',
      status: status || 'plan', title: '', focus: '', start: today(), end: add(today(),6),
      notes: '', url: '', tentative: false, steps: [], events: []
    };
  }

  function saveEditor(form) {
    const values = Object.fromEntries(new FormData(form));
    const old = find(form.dataset.id);
    const title = values.title.trim();
    const url = values.url.trim();
    if (!title) return toast('프로젝트 이름을 입력해 주세요.');
    if (!validURL(url)) return toast('http 또는 https로 시작하는 공개 링크를 입력해 주세요.');
    if (values.start > values.end) return toast('종료일은 시작일과 같거나 늦어야 합니다.');
    const readRow = row => ({
      text: row.querySelector('[type=text]').value.trim(),
      done: row.querySelector('[type=checkbox]').checked
    });
    const steps = [];
    for (const row of form.querySelectorAll('#steps .step')) {
      const step = readRow(row);
      const text = row.querySelector('[type=text]');
      const kind = row.querySelector('.step-schedule select').value;
      const date = row.querySelector('.step-schedule [type=date]');
      const time = row.querySelector('[type=time]').value;
      if (!step.text) {
        if (!text.value && !text.defaultValue && !kind && !date.value && !time && !step.done) continue;
        text.focus();
        return toast('할 일을 입력하거나 빈 항목을 삭제해 주세요.');
      }
      if (!date.value && (kind || time)) {
        date.focus();
        return toast('날짜를 지정하거나 ‘날짜 없음’을 선택해 주세요.');
      }
      if (date.value) {
        step.kind = kind || 'due';
        step.date = date.value;
        if (time) step.time = time;
      }
      const pause=row.querySelector('.resume-fields');
      const mode=pause.querySelector('select').value;
      if (mode) {
        const point=pause.querySelector('textarea').value.trim();
        if (!point) {
          pause.open=true;
          pause.querySelector('textarea').focus();
          return toast('마지막으로 진행한 내용을 적어 주세요.');
        }
        const date=pause.querySelector('input').value || today();
        step.resume={kind:mode,point,date};
        if (pause.dataset.priority) step.resume.priority=JSON.parse(pause.dataset.priority);
      }
      steps.push(step);
    }
    const p = {
      ...old, direction: values.direction || undefined,
      workType: values.workType || undefined,
      phase: Tracks.lane(values.status) === values.status ? undefined : values.status,
      id: old?.id || crypto.randomUUID(), track: values.track, category: values.category, title,
      status: Tracks.lane(values.status), start: values.start, end: values.end,
      focus: values.focus.trim() || title.slice(0,40), tentative: !!values.tentative,
      events: old?.events || [], notes: values.notes.trim(), url, steps,
      after: values.after || undefined, outputs: [...form.querySelectorAll('#outputs .step')].map(readRow).filter(s => s.text)
    };
    p.stage = Tracks.workType(p) === 'opportunity' ? values.stage || undefined : undefined;
    p.area = Tracks.workType(p) === 'opportunity' ? values.area || undefined : undefined;
    update(p, values.event);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)], {type: 'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'My-Tracks-' + today() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function readFile(input) {
    const file = input.files[0];
    if (!file) return;
    const preview = $('#fileReview');
    preview.textContent = '';
    pending = null;
    try {
      if (file.size > 12 * 1024 * 1024) throw Error();
      const data = JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      if (!preview.isConnected || input.files[0] !== file) return;
      const result = importData(doc, data);
      const pack = data.type === 'my-tracks-pack-v1';
      const count = result.projects.length - doc.projects.length;
      if (pack && !count) {
        preview.textContent = '모든 항목이 이미 추가되어 있습니다.';
        return;
      }
      preview.textContent = pack ? '새 프로젝트 ' + count + '개를 추가합니다.' :
        '전체 기록을 파일의 프로젝트 ' + result.projects.length + '개, 개발 페이지 ' + (result.sites?.length||0) + '개, 회고 ' + Object.keys(result.weeks).length + '주로 교체합니다.';
      const action = document.createElement('button');
      action.dataset.act = 'restore';
      action.className = 'primary';
      action.textContent = pack ? '기록 추가' : '전체 교체 및 복원';
      preview.append(action);
      pending = { result, pack };
    } catch {
      preview.textContent = '불러올 수 없습니다. My Tracks JSON 파일의 형식과 크기(12MB 이하)를 확인해 주세요.';
    } finally { input.value = ''; }
  }

  async function copySite(id,pathOnly=false) {
    const site=doc.sites.find(s=>s.id===id);
    const url=!pathOnly && site.url;
    try {
      await navigator.clipboard.writeText(url||site.folder);
      toast(url?'주소를 복사했습니다.':'PC 작업 경로를 복사했습니다.');
    } catch { toast('복사할 수 없습니다. 수정 화면에서 직접 복사해 주세요.'); }
  }

  const actions = {
    sync: () => refresh(true),
    lock: () => lock(),
    pin: () => lock('',true),
    page: id => navigate(id),
    track: id => navigate('board',id),
    filter: id => { ui.track = id; render(); },
    group: id => { ui.group=id; render(); },
    area: id => navigate('opportunity',ui.track,id),
    salesMonth: id => { ui.revenueMonth=id; render(); },
    priorityGroup: id => { ui.priorityGroup=id; render(); },
    siteGroup: id => { ui.siteGroup=id; render(); },
    siteReset: () => navigate('sites'),
    siteEdit: id => show(Views.siteEditor(doc.sites?.find(s=>s.id===id),doc.projects)),
    sitePin(id) {
      const sites=doc.sites.map(s=>s.id===id?{...s,pinned:!s.pinned}:s);
      write({...doc,sites},'즐겨찾기를 변경했습니다.');
    },
    siteRemove(id) {
      if (!confirm('목록에서 이 페이지를 삭제할까요? 실제 사이트와 프로젝트는 유지됩니다.')) return;
      write({...doc,sites:doc.sites.filter(s=>s.id!==id)},'페이지를 목록에서 삭제했습니다.');
    },
    siteCopy: id => copySite(id),
    sitePath: id => copySite(id,true),
    resumeFilter: id => { ui.resumeFilter=id; render(); },
    unpause(id,el) {
      const p=find(id), index=Number(el.dataset.index);
      if (!p?.steps[index]?.resume || !confirm('이 기록을 중단·보류에서 해제할까요? 기존 할 일은 유지됩니다.')) return;
      const steps=p.steps.slice();
      const {resume,...step}=steps[index];
      steps[index]=step;
      update({...p,steps}, '중단·보류 해제 · '+resume.point+' → '+step.text);
    },
    salesFilter: id => { ui.revenueFilter=ui.revenueFilter===id?'':id; render(); },
    salesEdit(id) {
      const p=find(id);
      if (p && !modal.open) show(Revenue.form(p,ui.revenueMonth||today().slice(0,7)));
    },
    metrics(id) {
      const p=find(id);
      if (!p || modal.open) return;
      show(MetricForm.render(p,today()));
      MetricForm.setup($('#metric-form'),p,today());
    },
    sidebar() {
      document.body.classList.toggle(narrow.matches ? 'open' : 'folded');
      $('#bar [data-act=sidebar]').setAttribute('aria-expanded',
        narrow.matches ? document.body.classList.contains('open') : !document.body.classList.contains('folded'));
      if (document.body.classList.contains('open')) $('#side button').focus();
    },
    add: id => show(Views.editor(newItem(id),doc.projects)),
    edit: id => show(Views.editor(find(id),doc.projects)),
    close: () => close(),
    delete(id) {
      if (doc.projects.some(p => p.after === id)) return toast('후속 프로젝트의 시작 순서에서 이 연결을 먼저 해제하세요.');
      if (!confirm('이 프로젝트와 해당 활동 기록을 삭제할까요?')) return;
      const next={ ...doc, projects: doc.projects.filter(p => p.id !== id) };
      if (doc.sites) next.sites=doc.sites.map(s=>s.projectId===id?{...s,projectId:''}:s);
      write(next, '프로젝트를 삭제했습니다.');
    },
    tomorrow(id, el) {
      const p=find(id), index=+el.dataset.index, s=p.steps[index];
      if (!s || s.done || s.kind!=='check' || s.date>today()) return;
      const date=add(today(),1);
      const steps=p.steps.map((entry,i)=>i===index?{...entry,date}:entry);
      update({...p,steps}, '확인일 변경 · '+date+' · '+s.text);
    },
    reopen(id, el) {
      const p=find(id), index=+el.dataset.index;
      const steps=p.steps.map((s,i)=>i===index?{...s,done:false}:s);
      update({...p,steps}, '완료 취소 · '+steps[index].text);
    },
    tick(id, el) {
      const p = find(id);
      const index = +el.dataset.index;
      const steps = p.steps.map((s,i) => i === index ? { ...s, done: true } : s);
      update({ ...p, steps }, '할 일 완료 · ' + steps[index].text);
    },
    step() {
      if ($('#steps').children.length >= 40) return toast('할 일은 40개까지 추가할 수 있습니다.');
      $('#steps').insertAdjacentHTML('beforeend', Views.step());
      $('#steps .step:last-child [type=text]').focus();
    },
    output() {
      if ($('#outputs').children.length >= 40) return toast('성과는 40개까지 추가할 수 있습니다.');
      $('#outputs').insertAdjacentHTML('beforeend', Views.step({},true));
      $('#outputs .step:last-child [type=text]').focus();
    },
    'remove-step'(id, el) { el.closest('.step').remove(); editDirty = true; },
    'clear-time'(id, el) {
      const time = el.closest('.step-time').querySelector('input');
      time.value = '';
      time.focus();
      editDirty = true;
    },
    search: () => show(Views.search(doc.projects)),
    backup: () => show(Views.backup(doc)),
    download, upload: () => $('#file').click(),
    async restore() {
      if (!pending) return;
      if (!pending.pack && !confirm('현재 기록 전체를 백업 파일로 바꿀까요?')) return;
      const { result, pack } = pending;
      if (await write(result, pack ? '개인 기록을 추가했습니다.' : '백업을 복원했습니다.', !pack)) {
        ui.start = suggestedStart(doc.projects,today());
        navigate('home');
      }
    }
  };

  document.addEventListener('click', async event => {
    if (event.target.closest('#signout')) {
      if (weekDirty && !confirm('미저장 회고를 버리고 로그아웃할까요?')) return event.preventDefault();
      weekDirty = false;
      return;
    }
    const el = event.target.closest('[data-act]');
    if (!el) return;
    const { act, id = '' } = el.dataset;
    if (saving || !doc) return;
    if (weekDirty && act !== 'sidebar' && !await saveWeek()) return;
    if (/^(road|week)-(prev|next|today)$/.test(act)) {
      const [mode, dir] = act.split('-');
      const field = mode === 'road' ? 'start' : 'week';
      ui[field] = dir === 'today' ? add(monday(today()), mode === 'road' ? -7 : 0) :
        add(ui[field], (dir === 'prev' ? -1 : 1) * (mode === 'road' ? 28 : 7));
      render();
      return;
    }
    actions[act]?.(id,el);
  });
  document.addEventListener('submit', async event => {
    event.preventDefault();
    if (event.target.id === 'site-form') {
      if (saving || !doc) return;
      const form=event.target, id=form.dataset.id;
      const before={siteGroup:ui.siteGroup,siteKind:ui.siteKind,siteQuery:ui.siteQuery};
      try {
        const values=Object.fromEntries(new FormData(form));
        const sites=SiteBook.save(doc.sites||[],id,values);
        if (!id || !!values.archived!==(before.siteGroup==='archive')) {
          ui.siteGroup=values.archived?'archive':'all';
          ui.siteKind='all';
          ui.siteQuery='';
        }
        if (!await write({...doc,sites},'페이지를 저장했습니다.')) Object.assign(ui,before);
      } catch(error) { toast(error.message); }
      return;
    }
    if (event.target.id === 'editor') saveEditor(event.target);
    if (event.target.id === 'sales-form') {
      const form=event.target, p=find(form.dataset.id);
      try {
        const next=Revenue.save(p,form.dataset.month,Object.fromEntries(new FormData(form)));
        if (JSON.stringify(p)===JSON.stringify(next)) return close(true);
        update(next,form.dataset.month+' 수익화 기록 수정');
      } catch(error) { toast(error.message); }
    }
    if (event.target.id === 'metric-form') {
      const p=find(event.target.dataset.id);
      try {
        const next=MetricForm.read(event.target,p);
        if (JSON.stringify(p.metrics)===JSON.stringify(next.metrics)) return close(true);
        update(next,'성과 수치 갱신');
      } catch(error) { toast(error.message); }
    }
    if (event.target.id === 'week-form') saveWeek();
  });
  document.addEventListener('input', event => {
    if (event.target.id==='site-query') {
      ui.siteQuery=event.target.value;
      SiteBook.filter($('#main'),ui);
    }
    if (event.target.id==='priority-query') {
      ui.priorityQuery=event.target.value;
      filterPriorities();
    }
    if (event.target.id==='sales-query') {
      const term=event.target.value.trim().toLowerCase();
      const entries=[...document.querySelectorAll('.rev-item')];
      for (const el of entries) el.hidden=!el.querySelector('summary strong').textContent.toLowerCase().includes(term);
      $('#sales-empty').hidden=entries.some(el=>!el.hidden);
    }
    if (event.target.id==='offer-query') {
      ui.offerQuery=event.target.value;
      filterOffers();
    }
    if (event.target.id === 'query') $('#results').innerHTML = Views.results(select(doc.projects,'all',event.target.value));
    if (event.target.closest('#editor, #metric-form, #sales-form, #site-form')) editDirty = true;
    if (event.target.closest('#week-form')) weekDirty = true;
  });
  document.addEventListener('input', event => {
    const form = event.target.form;
    if (form?.id !== 'editor' || !['title','focus','status','workType','area'].includes(event.target.name)) return;
    const { title, focus, status, workType, stage, area } = form.elements;
    const name = title.value.trim();
    const draft = {
      ...find(form.dataset.id), workType:undefined, stage:undefined, area:area.value||undefined,
      title: name, focus: focus.value.trim() || name.slice(0,40), status: Tracks.lane(status.value)
    };
    const autoType = Tracks.workType(draft);
    workType.options[0].textContent = '자동 분류 · ' + Tracks.workTypes[autoType];
    stage.closest('label').hidden = (workType.value || autoType) !== 'opportunity';
    area.closest('label').hidden = stage.closest('label').hidden;
    area.options[0].textContent = '자동 분류 · ' + Tracks.areas[Tracks.area({...draft,area:undefined})];
    const autoStage = Tracks.stage({...draft, workType:'opportunity'});
    stage.options[0].textContent = '자동 분류 · ' + Tracks.stages[autoStage];
  });
  document.addEventListener('change', e => { if (e.target.id === 'file') readFile(e.target); });
  document.addEventListener('change', e => {
    if (e.target.id==='site-kind') {
      ui.siteKind=e.target.value;
      SiteBook.filter($('#main'),ui);
    }
    if (!e.target.matches('#steps .step-schedule select')) return;
    const when = e.target.closest('.step-schedule').querySelector('.step-when');
    when.hidden = !e.target.value;
    if (when.hidden) when.querySelectorAll('input').forEach(input => { input.value = ''; });
    editDirty = true;
  });
  document.addEventListener('keydown', async e => {
    if (saving || !doc) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!modal.open && (!weekDirty || await saveWeek())) actions.search();
    }
    if (e.key === 'Escape' && !modal.open) document.body.classList.remove('open');
  });
  modal.addEventListener('cancel', e => { e.preventDefault(); if (!saving) close(); });
  modal.addEventListener('click', e => {
    if (e.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close();
  });
  window.addEventListener('beforeunload', event => {
    if (saving || weekDirty || editDirty) { event.preventDefault(); event.returnValue = true; }
  });
  window.addEventListener('focus', () => refresh());
  window.addEventListener('online', () => refresh());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { expire(); refresh(); } });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  window.addEventListener('pagehide', () => { document.documentElement.hidden = true; });
  window.addEventListener('resize', positionMarker);
  document.fonts.ready.then(positionMarker);
  let dragId;
  document.addEventListener('dragstart', e => {
    dragId = e.target.closest('[data-project]')?.dataset.project;
    if (dragId) e.dataTransfer.setData('text/plain',dragId);
  });
  document.addEventListener('dragover', e => {
    const target = e.target.closest('[data-drop]');
    if (!dragId || !target) return;
    e.preventDefault();
    document.querySelectorAll('.over').forEach(node => node.classList.remove('over'));
    target.classList.add('over');
  });
  document.addEventListener('drop', e => {
    const status = e.target.closest('[data-drop]')?.dataset.drop;
    const p = find(dragId);
    if (!p || !status) return;
    e.preventDefault();
    if (p.status !== status) update({ ...p, status, phase:undefined });
  });
  document.addEventListener('dragend', () => {
    dragId = null;
    document.querySelectorAll('.over').forEach(node => node.classList.remove('over'));
  });
  for (const name of ['pointerdown','keydown','scroll','input']) {
    document.addEventListener(name, () => { expire(); lastUse = Date.now(); }, { passive:true, capture:true });
  }
  setInterval(() => { expire(); if (doc) refresh(); }, 12000);
  lock();

})();
