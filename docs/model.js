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
  const workTypes = {project:'프로젝트',ongoing:'지속 활동',opportunity:'기회 추적'};
  const stages = {found:'발견',preparing:'준비',registered:'등록',applied:'지원',review:'심사',selected:'선발',working:'활동',paid:'수익',closed:'종료'};
  const areas = {platform:'일거리·패널',research:'인터뷰·연구',other:'기타'};
  const applicationKinds = {platform:areas.platform,research:areas.research,survey:'실험·설문',draw:'이벤트 응모'};
  const sourceLabels = {post:'공고 원문',form:'신청 폼',offline:'원문 미확인'};
  function area(p) {
    if (p.area || p.inferredArea) return p.area || p.inferredArea;
    const name=p.title||'';
    if (/테스터|패널|베타\s*테스트|프리랜서|유료\s*테스트|작업자 등록|AI 트레이너/i.test(name)) return 'platform';
    if (/좌담회|연구 참여|실험 참가|인터뷰 참여|사용자 인터뷰/.test(name)) return 'research';
    return 'other';
  }

  // Explicit choices survive reclassification. Tasks and their calendar dates are independent.
  function workType(p) {
    if (p.workType || p.inferredType) return p.workType || p.inferredType;
    const name=(p.title||'').trim();
    if (/^(인스타(그램)?|유튜브|블로그|쇼츠|SNS).*(게시물|영상|콘텐츠|쇼츠)\s*(제작|발행|만들기)$/i.test(name) &&
        !/\d+\s*(편|화)|공모전/.test(name)) return 'ongoing';
    if (/(개발|만들기|구축|제작|개편|리뉴얼|업데이트|배포|설계|출시)$/.test(name) &&
        !/매일|매주|매월|정기|루틴/.test(name)) return 'project';
    if (/매일|매주|매월|정기|주기적|루틴|꾸준히|반복|지속 활동|구직 활동|채널 운영|응모 관리|서비스 운영/.test(name) ||
        /^(이벤트|공모전|경품|이벤트·공모전)\s*(응모|참가|참여)$/.test(name) ||
        /^(보컬|노래|피아노|영상 편집)\s*연습$/.test(name)) return 'ongoing';
    if ((area(p)!=='other' && /가입|등록|매칭|의뢰|인터뷰|모집|테스터|좌담회|참여|참가/.test(name)) ||
        /지원서|지원($|\s|·)|입사|지원하기|면접|입상|결과 대기|심사|출품|선발|응모|공모전|모집|체험단|서포터즈|프리랜서 의뢰/.test(name) ||
        /지원 완료|지원 준비|접수 완료|심사 중|선정 대기|작업 배정|출품 완료|지원서 심사|재무 승인/.test(p.focus||'')) return 'opportunity';
    if (/운영|연습|학습|공부|습관|훈련|활동|모니터링|관리$/.test(name)) return 'ongoing';
    return 'project';
  }
  function stage(p) {
    if (p.stage) return p.stage;
    if (p.status==='done') return p.inferredStage==='paid'?'paid':'closed';
    if (p.inferredStage) return p.inferredStage;
    const description=[p.title,p.focus].join(' ');
    if (/미선정|탈락|불합격|지원 취소/.test(description)) return 'closed';
    if (/미제출|접수 전|지원 전|준비 중|지원 준비|면접 준비/.test(description)) return 'preparing';
    if (/심사 중|심사중|검토 중/.test(description)) return 'review';
    if (/접수 완료|지원 완료|제출 완료|출품 완료/.test(description)) return 'applied';
    if (area(p)==='platform' && /가입 완료|등록 완료/.test(description) && !/미확인|확인 필요/.test(description)) return 'registered';
    return p.status==='active'?'preparing':'found';
  }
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
  const metricKinds={count:'누적',level:'현재 수치',income:'실수령',benefit:'받은 혜택'};
  const experienceTypes={interview:'인터뷰·좌담회',survey:'설문',study:'연구·실험',testing:'테스트',work:'작업'};
  const receipts={received:'수령 완료',pending:'수령 대기',unknown:'수령 미확인',none:'무보수'};
  function validExperience(x) {
    return x && nonempty(x.id,80) && /^[\w-]+$/.test(x.id) && nonempty(x.title,120) &&
      validDate(x.date) && keys(experienceTypes).includes(x.type) && keys(receipts).includes(x.receipt) &&
      (x.confirmedOn===undefined || typeof x.confirmedOn==='boolean') &&
      (x.reward===undefined || isText(x.reward,100)) &&
      (x.paidDate===undefined || (x.receipt==='received' && validDate(x.paidDate))) &&
      (x.kind===undefined || ['income','benefit'].includes(x.kind)) &&
      (x.amount===undefined || (x.receipt==='received' && x.kind!==undefined &&
        Number.isSafeInteger(x.amount) && x.amount>0));
  }
  const record=obj=>obj && typeof obj==='object' && !Array.isArray(obj);
  function validMetric(key,m) {
    return /^[a-zA-Z0-9_-]{1,50}$/.test(key) && !Object.hasOwn(Object.prototype,key) && record(m) &&
      nonempty(m.label,32) && nonempty(m.source,100) && nonempty(m.unit,10) &&
      keys(metricKinds).includes(m.kind) && (!['income','benefit'].includes(m.kind) || m.unit==='원') &&
      record(m.points) && keys(m.points).length>0 &&
      Object.entries(m.points).every(([date,n])=>validDate(date) && Number.isSafeInteger(n) && n>=0);
  }
  // Save absolute snapshots by date, never add the same source total twice.
  function recordMetric(p,key,spec,date,value) {
    if (!isText(key,50) || !validDate(date) || !record(spec)) throw Error('지표 이름과 기준일을 확인해 주세요.');
    const old=p.metrics?.[key];
    const {label,unit,kind,source}=spec;
    const m={label,unit,kind,source,points:{...old?.points,[date]:value}};
    if (!validMetric(key,m) || (old && (old.unit!==unit || old.kind!==kind))) {
      throw Error('지표의 종류와 단위, 누적값을 확인해 주세요.');
    }
    return {...p,metrics:{...p.metrics,[key]:m}};
  }
  function metricSummary(m,now=today()) {
    const points=Object.entries(m.points).filter(([d])=>d<=now).sort(([a],[b])=>a.localeCompare(b));
    const [date,total]=points.at(-1)||[];
    const month=d=>d.slice(0,7)+'-01';
    const start=monday(now), first=month(now);
    // A missing baseline is unknown. Do not attribute all past activity to the first week.
    const changeIn=(from,to,baseline)=>{
      const before=points.filter(([d])=>d>=baseline && d<from).at(-1);
      const last=points.filter(([d])=>d>=from && d<=to).at(-1);
      return before && last ? last[1]-before[1] : null;
    };
    const monthly=new Map();
    for (const [d,n] of points) monthly.set(month(d),n);
    let peak=null, previous;
    for (const [d,n] of monthly) {
      if (previous && previous[0]===month(add(d,-1))) {
        const delta=n-previous[1];
        if (delta>=0 && (!peak || delta>peak.value)) peak={date:d,value:delta};
      }
      previous=[d,n];
    }
    const lastMonth=month(add(first,-1));
    return {date,total,points,peak,week:changeIn(start,now,add(start,-7)),
      previousWeek:changeIn(add(start,-7),add(start,-1),add(start,-14)),
      month:changeIn(first,now,lastMonth),previousMonth:changeIn(lastMonth,add(first,-1),month(add(lastMonth,-1)))};
  }
  function validURL(s) {
    if (s === '') return true;
    if (!isText(s, 1000) || !/^https?:\/\/[^\s]+$/i.test(s)) return false;
    try {
      const u = new URL(s);
      return !!u.hostname && !u.username && !u.password;
    } catch { return false; }
  }
  // A quoted reward describes the offer only. Receipts and experiences have their own records.
  function validApplication(a) {
    const positive=n=>Number.isSafeInteger(n)&&n>0;
    return record(a) && positive(a.no) && positive(a.trackerId) &&
      (a.eventId===undefined || positive(a.eventId)) && validDate(a.date) &&
      nonempty(a.title,150) && nonempty(a.reward,200) && keys(applicationKinds).includes(a.kind) &&
      keys(sourceLabels).includes(a.source) && validURL(a.url) && (a.source==='offline')===(a.url==='') &&
      (a.linkIssue===undefined || (!!a.url && ['missing','unverified'].includes(a.linkIssue))) &&
      (a.applyUrl===undefined || (a.source==='post' && !!a.applyUrl && validURL(a.applyUrl) && a.applyUrl!==a.url));
  }
  function uniqueApplications(projects) {
    const rows=projects.flatMap(p=>p.applications||[]);
    return ['no','trackerId','eventId'].every(key=>{
      const ids=rows.map(a=>a[key]).filter(n=>n!==undefined);
      return new Set(ids).size===ids.length;
    });
  }
  const businessPaths = {product:'서비스·제품',service:'외주·유료 작업',media:'콘텐츠·광고',support:'간접 기회',other:'매출 외 활동'};
  const siteKinds={service:'웹 서비스',tool:'도구·관리',studio:'소개·지원',work:'작품 페이지',demo:'게임·실험'};
  const siteAccess={public:'공개',private:'접근 제한',local:'로컬',check:'확인 필요'};
  function validYoutube(y) {
    return record(y) && isText(y.id,24) && /^UC[\w-]{22}$/.test(y.id) && record(y.history) &&
      Object.entries(y.history).every(([date,row])=>validDate(date) && record(row) &&
        Object.entries(row).every(([key,n])=>['subscribers','views'].includes(key) && Number.isSafeInteger(n) && n>=0));
  }
  function validSite(s) {
    return record(s) && nonempty(s.id,60) && /^[\w-]+$/.test(s.id) && nonempty(s.title,80) &&
      (s.youtube===undefined || validYoutube(s.youtube)) &&
      keys(siteKinds).includes(s.kind) && keys(siteAccess).includes(s.access) &&
      [s.url,s.admin,s.repo].every(validURL) && isText(s.folder,300) && isText(s.note,400) &&
      (s.access==='local' ? !s.url && !!s.folder.trim() : !!s.url) &&
      (!s.checked || validDate(s.checked)) && isText(s.checked,10) &&
      isText(s.projectId,50) && /^[\w-]*$/.test(s.projectId) &&
      typeof s.pinned==='boolean' && typeof s.archived==='boolean';
  }
  function siteKey(s) {
    return s.url ? new URL(s.url).href.replace(/\/$/,'') :
      s.folder.replace(/\\/g,'/').replace(/\/$/,'').toLowerCase();
  }
  function validSites(items) {
    return Array.isArray(items) && items.length<=500 && items.every(validSite) &&
      new Set(items.map(s=>s.id)).size===items.length && new Set(items.map(siteKey)).size===items.length;
  }
  const salesGroups = {focus:'지금 집중',test:'조건부 검증',keep:'유지·재사용',hold:'추가 투자 보류',outside:'매출 외'};
  function validSalesPriority(v) {
    return record(v) && Number.isSafeInteger(v.rank) && v.rank>0 && v.rank<=500 &&
      typeof v.group==='string' && Object.hasOwn(salesGroups,v.group) &&
      (v.label===undefined || nonempty(v.label,50));
  }
  const moneyValue = n => Number.isSafeInteger(n) && n>=0 && n<=1e12;
  function validBusiness(b) {
    return record(b) && typeof b.path==='string' && Object.hasOwn(businessPaths,b.path) &&
      [b.risk,b.upside].every(n=>[1,2,3].includes(n)) && nonempty(b.reason,180) && nonempty(b.next,180) &&
      (b.reviewed===undefined || validDate(b.reviewed)) &&
      (b.price===undefined && b.units===undefined ||
        moneyValue(b.price) && b.price>0 && Number.isInteger(b.units) && b.units>0 && moneyValue(b.price*b.units));
  }
  function validSales(sales) {
    return record(sales) && Object.entries(sales).every(([month,m])=>
      validDate(month+'-01') && record(m) && moneyValue(m.amount) &&
      (m.cost===undefined || moneyValue(m.cost)) && nonempty(m.source,100) && typeof m.manual==='boolean');
  }
  function validProject(p) {
    return p && isText(p.id, 50) && /^[\w-]+$/.test(p.id) &&
      keys(names).includes(p.track) && keys(states).includes(p.status) &&
      keys(groups).includes(p.category) && nonempty(p.title, 70) && nonempty(p.focus, 40) &&
      validDate(p.start) && validDate(p.end) && p.start <= p.end && typeof p.tentative === 'boolean' &&
      validURL(p.url) && isText(p.notes, 6000) &&
      [p.business,p.manualBusiness].every(b=>b===undefined || validBusiness(b)) &&
      (p.salesPriority===undefined || validSalesPriority(p.salesPriority)) &&
      (p.sales===undefined || validSales(p.sales)) &&
      [p.direction,p.inferred].every(k => k === undefined || keys(directions).includes(k)) &&
      [p.workType,p.inferredType].every(k=>k===undefined || keys(workTypes).includes(k)) &&
      [p.stage,p.inferredStage].every(k=>k===undefined || keys(stages).includes(k)) &&
      [p.area,p.inferredArea].every(k=>k===undefined || keys(areas).includes(k)) &&
      (p.applications===undefined || (Array.isArray(p.applications) && p.applications.every(validApplication))) &&
      (p.experiences===undefined || (Array.isArray(p.experiences) && p.experiences.every(validExperience) &&
        new Set(p.experiences.map(x=>x.id)).size===p.experiences.length)) &&
      (p.metrics===undefined || (record(p.metrics) && Object.entries(p.metrics).every(([k,m])=>validMetric(k,m)))) &&
      (p.phase === undefined || keys(phases).includes(p.phase)) &&
      (p.after === undefined || (isText(p.after,50) && /^[\w-]*$/.test(p.after))) &&
      (p.outputs === undefined || (Array.isArray(p.outputs) && p.outputs.length <= 40 &&
        p.outputs.every(s => s && nonempty(s.text,150) && typeof s.done === 'boolean'))) &&
      Array.isArray(p.steps) && p.steps.length <= 40 &&
      p.steps.every(s => s && nonempty(s.text, 150) && typeof s.done === 'boolean' && validSchedule(s) &&
        (s.resume===undefined || (record(s.resume) && ['stop','hold'].includes(s.resume.kind) &&
          nonempty(s.resume.point,300) && validDate(s.resume.date) &&
          (s.resume.priority===undefined || validPriority(s.resume.priority))))) &&
      Array.isArray(p.events) && p.events.length <= 500 &&
      p.events.every(e => e && validDate(e.date) && nonempty(e.text, 500));
  }
  function validPriority(value) {
    return record(value) && Number.isSafeInteger(value.rank) && value.rank>0 &&
      ['start','check','later'].includes(value.action) && nonempty(value.why,240);
  }
  function validate(doc) {
    if (!doc || doc.type !== 'my-tracks-v1' ||
        !Array.isArray(doc.projects) || doc.projects.length > 500 ||
        !doc.projects.every(validProject) ||
        new Set(doc.projects.map(p => p.id)).size !== doc.projects.length ||
        !uniqueApplications(doc.projects) ||
        (doc.sites!==undefined && !validSites(doc.sites)) ||
        (doc.reports !== undefined && (!doc.reports || typeof doc.reports !== 'object' || Array.isArray(doc.reports) ||
          !Object.entries(doc.reports).every(([date,r]) => validDate(date) && r &&
            (r.revenue===undefined || nonempty(r.revenue,800)) &&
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
      if (scheduled || workType(p)!=='project' || p.start>until || !['plan','active'].includes(p.status)) continue;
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
      (!q || [p.title, p.focus, p.category, p.notes, ...(p.applications||[]).flatMap(a=>[a.title,a.reward,'#'+a.no]),
        ...(p.outputs || []).map(s => s.text), ...p.steps.map(s => s.text), ...p.events.map(e => e.text)]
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
    businessPaths,salesGroups,validBusiness,validSales,siteKinds,siteAccess,siteKey,validSite,validSites,
    directions, phases, direction, phase, lane, overview, clock, dateKinds, agenda,
    workTypes, workType, stages, stage, areas, area, applicationKinds, sourceLabels,
    metricKinds, recordMetric, metricSummary, experienceTypes, receipts,
    validate, select, activity, change, windowBar, suggestedStart, importData, orderError };
})();
if (typeof module !== 'undefined') module.exports = Tracks;
