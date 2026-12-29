'use strict';

const Tracks = (() => {
  const names = { online: '온라인 속 나', life: '현실 속 나' };
  const directions = { money:'경제적 독립', career:'커리어 성장', creative:'창작', life:'현실 경험', study:'지적 성장' };
  const phases = { active:'진행 중', run:'운영 중', explore:'탐색 중', pause:'숙성 중', wait:'확인 대기', result:'결과 대기', asset:'자산화', end:'종료', done:'완료', plan:'예정' };
  function direction(p) {
    return p.direction || p.inferred || ({
      '취미':'life','생활':'life','영상 제작':'creative','콘텐츠':'creative','학업':'study',
      '자기계발':'study','기획':'money','대외활동':'creative'
    })[p.category] || 'career';
  }
  const phase = p => p.phase || p.status;
  const lane = key => ({run:'active',explore:'active',pause:'plan',result:'wait',asset:'done',end:'done'})[key] || key;
  function overview(items, now) {
    const span = (start,end) => items.filter(p => p.events.some(e => e.date >= start && e.date <= end));
    const recent = span(add(now,-29),now);
    const earlier = span(add(now,-59),add(now,-30));
    return Object.entries(directions).map(([key,name]) => {
      const matches = p => direction(p) === key;
      return {key,name,all:items.filter(matches),recent:recent.filter(matches),previous:earlier.filter(matches).length};
    });
  }
  const states = { plan: '예정', active: '진행 중', wait: '확인 대기', done: '완료' };
  const groups = {
    '웹 개발': 'CodeXml', 'AI 서비스': 'Sparkles', '영상 제작': 'Clapperboard',
    '콘텐츠': 'Images', '대외활동': 'Trophy', '기획': 'Lightbulb',
    '학업': 'GraduationCap', '커리어': 'BriefcaseBusiness', '자기계발': 'BookOpen',
    '취미': 'Headphones', '생활': 'Coffee', '기타': 'Folder'
  };
  const keys = Object.keys;
  const isText = (s, max = 100) => typeof s === 'string' && s.length <= max;
  const nonempty = (s, max) => isText(s, max) && !!s.trim();
  const iso = date => date.toISOString().slice(0, 10);
  const koreanTime = (d=new Date()) => new Date(+d+9*3600000).toISOString();
  const today = d => koreanTime(d).slice(0,10);
  const clock = d => koreanTime(d).slice(11,16);
  const dateKinds = {due:'마감', check:'확인', result:'발표', event:'일정'};
  function validSchedule(s) {
    if (s.date===undefined) return s.kind===undefined && s.time===undefined;
    return validDate(s.date) && keys(dateKinds).includes(s.kind) &&
      (s.time===undefined || (isText(s.time,5) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)));
  }
  const parse = d => new Date(d + 'T00:00:00Z');
  const add = (d, n) => iso(new Date(+parse(d) + n * 86400000));
  const days = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const monday = d => add(d, -((parse(d).getUTCDay() + 6) % 7));
  const md = d => d.slice(5).replace('-', '.');
  function dateLabel(d) {
    const [y, m, day] = d.split('-').map(Number);
    return y + '년 ' + m + '월 ' + day + '일 ' + '일월화수목금토'[parse(d).getUTCDay()] + '요일';
  }
  function validDate(d) {
    return isText(d, 10) && /^(19|20|21)\d\d-\d\d-\d\d$/.test(d) &&
      Number.isFinite(+parse(d)) && add(d, 0) === d;
  }
  function validURL(s) {
    if (s === '') return true;
    if (!isText(s, 1000) || !/^https?:\/\/[^\s]+$/i.test(s)) return false;
    try {
      const u = new URL(s);
      return !!u.hostname && !u.username && !u.password;
    } catch { return false; }
  }
  function validProject(p) {
    return p && isText(p.id, 50) && /^[\w-]+$/.test(p.id) &&
      keys(names).includes(p.track) && keys(states).includes(p.status) &&
      keys(groups).includes(p.category) && nonempty(p.title, 70) && nonempty(p.focus, 40) &&
      validDate(p.start) && validDate(p.end) && p.start <= p.end && typeof p.tentative === 'boolean' &&
      validURL(p.url) && isText(p.notes, 6000) &&
      [p.direction,p.inferred].every(k => k === undefined || keys(directions).includes(k)) &&
      (p.phase === undefined || keys(phases).includes(p.phase)) &&
      (p.after === undefined || (isText(p.after,50) && /^[\w-]*$/.test(p.after))) &&
      (p.outputs === undefined || (Array.isArray(p.outputs) && p.outputs.length <= 40 &&
        p.outputs.every(s => s && nonempty(s.text,150) && typeof s.done === 'boolean'))) &&
      Array.isArray(p.steps) && p.steps.length <= 40 &&
      p.steps.every(s => s && nonempty(s.text, 150) && typeof s.done === 'boolean' && validSchedule(s)) &&
      Array.isArray(p.events) && p.events.length <= 500 &&
      p.events.every(e => e && validDate(e.date) && nonempty(e.text, 500));
  }
  function validate(doc) {
    if (!doc || doc.type !== 'my-tracks-v1' ||
        !Array.isArray(doc.projects) || doc.projects.length > 500 ||
        !doc.projects.every(validProject) ||
        new Set(doc.projects.map(p => p.id)).size !== doc.projects.length ||
        (doc.reports !== undefined && (!doc.reports || typeof doc.reports !== 'object' || Array.isArray(doc.reports) ||
          !Object.entries(doc.reports).every(([date,r]) => validDate(date) && r &&
            ['trend','results','care','reuse'].every(k => nonempty(r[k],800))))) ||
        !doc.weeks || typeof doc.weeks !== 'object' || Array.isArray(doc.weeks) ||
        !Object.entries(doc.weeks).every(([d, w]) => validDate(d) && d === monday(d) &&
          w && ['online', 'life', 'next'].every(k => isText(w[k], 6000)))) {
      throw Error('My Tracks 형식과 날짜, 링크, 중복 항목을 확인해 주세요.');
    }
    return doc;
  }
  // Project spans are roadmap estimates. Only explicit action dates can become deadlines.
  function agenda(projects, now=today(), time=clock()) {
    const start=monday(now), sunday=add(start,6), until=add(sunday,7);
    const rows={today:[], week:[], next:[], past:[], progress:[], planned:[], finished:[]};
    for (const p of projects) {
      if (p.status==='done'||phase(p)==='pause') continue;
      const scheduled=p.steps.some(s=>s.date);
      p.steps.forEach((s,index)=>{
        if (!s.date || s.date>until) return;
        const row={p,s,index};
        if (s.done) {
          if (s.date>=start) rows.finished.push(row);
          return;
        }
        const elapsed=s.date<now || (s.date===now&&s.time&&s.time<time&&s.kind==='due');
        const group=elapsed?'past':s.date===now?'today':s.date<=sunday?'week':'next';
        rows[group].push(row);
      });
      if (scheduled || p.start>until || !['plan','active'].includes(p.status)) continue;
      const running=p.status==='active' && p.events.some(e=>e.date>=start && e.date<=now);
      if (p.end<start && !running) continue;
      (p.start<=sunday?rows.progress:rows.planned).push(p);
    }
    const byDate=(a,b)=>a.s.date.localeCompare(b.s.date) ||
      (a.s.time||'24:00').localeCompare(b.s.time||'24:00') || a.p.title.localeCompare(b.p.title,'ko');
    const priority={due:0,check:1,event:2,result:2};
    const byDeadline=(a,b)=>priority[a.s.kind]-priority[b.s.kind] || byDate(a,b);
    for(const key of ['today','week','next']) rows[key].sort(byDeadline);
    rows.past.sort((a,b)=>Number(b.s.kind==='due')-Number(a.s.kind==='due') || byDate(b,a));
    rows.finished.sort((a,b)=>byDate(b,a));
    return {...rows,start,sunday,until};
  }
  function select(projects, track = 'all', term = '') {
    const q = term.trim().toLocaleLowerCase();
    return projects.filter(p => (track === 'all' || p.track === track) &&
      (!q || [p.title, p.focus, p.category, p.notes, ...(p.outputs || []).map(s => s.text), ...p.steps.map(s => s.text), ...p.events.map(e => e.text)]
        .join(' ').toLocaleLowerCase().includes(q)));
  }
  function orderError(projects, old, next) {
    const seen = new Set([next.id]);
    let key = next.after;
    while (key) {
      if (seen.has(key)) return '시작 순서가 서로 겹칩니다. 다른 프로젝트를 선택하세요.';
      seen.add(key);
      key = projects.find(p => p.id === key)?.after;
    }
    if (next.status !== 'active' || (old?.status === 'active' && old.after === next.after)) return '';
    if (next.after && !projects.some(p => p.id === next.after && p.status === 'done'))
      return '먼저 연결한 프로젝트를 완료하세요. 지금은 예정으로 저장할 수 있습니다.';
    return '';
  }
  function activity(projects) {
    return projects.flatMap(project => project.events.map(e => ({ ...e, project })))
      .sort((a, b) => b.date.localeCompare(a.date));
  }
  function change(old, next, date, note = '') {
    const changes = [];
    if (!old) changes.push('프로젝트 추가');
    else {
      if (old.status !== next.status) changes.push(states[old.status] + ' → ' + states[next.status]);
      if (old.track !== next.track) changes.push(names[next.track] + '로 이동');
      if (old.start !== next.start || old.end !== next.end || old.tentative !== next.tentative) {
        changes.push('일정 변경');
      }
      if (!changes.length && !note.trim() && JSON.stringify(old) !== JSON.stringify(next)) changes.push('프로젝트 수정');
    }
    const message = [changes.join(' · '), note.trim()].filter(Boolean).join(' · ');
    const events = old ? old.events : [];
    return { ...next, events: message ? [{ date, text: message }, ...events].slice(0, 500) : events };
  }
  function windowBar(start, length, p) {
    const a = days(start, p.start), b = days(start, p.end) + 1;
    if (a >= length || b <= 0) return null;
    const left = Math.max(a, 0);
    return { left: left * 100 / length, width: (Math.min(b, length) - left) * 100 / length };
  }
  function suggestedStart(list, now) {
    if (!list.length || list.some(p => windowBar(add(monday(now), -7), 28, p))) return add(monday(now), -7);
    const dates = list.flatMap(p => [p.start, p.end]);
    dates.sort((a,b) => Math.abs(days(now,a)) - Math.abs(days(now,b)));
    return add(monday(dates[0]), -7);
  }
  function importData(current, incoming) {
    if (incoming?.type !== 'my-tracks-pack-v1') return validate(incoming);
    validate({ type: 'my-tracks-v1', projects: incoming.projects, weeks: {} });
    const ids = new Set(current.projects.map(p => p.id));
    const extras = incoming.projects.filter(p => !ids.has(p.id));
    return validate({ ...current, projects: [...current.projects, ...extras] });
  }
  return { names, states, groups, today, add, days, monday, md, dateLabel, validURL,
    directions, phases, direction, phase, lane, overview, clock, dateKinds, agenda,
    validate, select, activity, change, windowBar, suggestedStart, importData, orderError };
})();
if (typeof module !== 'undefined') module.exports = Tracks;
