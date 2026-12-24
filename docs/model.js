'use strict';

const Tracks = (() => {
  const names = { online: '온라인 속 나', life: '현실 속 나' };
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
  function today(d = new Date()) {
    return iso(new Date(d.getTime() - d.getTimezoneOffset() * 60000));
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
      (p.after === undefined || (isText(p.after,50) && /^[\w-]*$/.test(p.after))) &&
      (p.outputs === undefined || (Array.isArray(p.outputs) && p.outputs.length <= 40 &&
        p.outputs.every(s => s && nonempty(s.text,150) && typeof s.done === 'boolean'))) &&
      Array.isArray(p.steps) && p.steps.length <= 40 &&
      p.steps.every(s => s && nonempty(s.text, 150) && typeof s.done === 'boolean') &&
      Array.isArray(p.events) && p.events.length <= 500 &&
      p.events.every(e => e && validDate(e.date) && nonempty(e.text, 500));
  }
  function validate(doc) {
    if (!doc || doc.type !== 'my-tracks-v1' ||
        !Array.isArray(doc.projects) || doc.projects.length > 500 ||
        !doc.projects.every(validProject) ||
        new Set(doc.projects.map(p => p.id)).size !== doc.projects.length ||
        !doc.weeks || typeof doc.weeks !== 'object' || Array.isArray(doc.weeks) ||
        !Object.entries(doc.weeks).every(([d, w]) => validDate(d) && d === monday(d) &&
          w && ['online', 'life', 'next'].every(k => isText(w[k], 6000)))) {
      throw Error('My Tracks 형식과 날짜, 링크, 중복 항목을 확인해 주세요.');
    }
    return doc;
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
    if (!next.after && (!old || old.status === 'plan') && projects.some(p => p.status === 'active'))
      return '상세 화면에서 먼저 마친 프로젝트를 선택하거나 예정으로 저장하세요.';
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
    validate, select, activity, change, windowBar, suggestedStart, importData, orderError };
})();
if (typeof module !== 'undefined') module.exports = Tracks;
