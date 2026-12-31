'use strict';

// Projects, sites and weekly reviews are separate editing units. Never overwrite a
// concurrently changed unit just because the other device saved first.
function mergeBoard(base, local, remote) {
  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    return Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(k => Object.hasOwn(b,k) && equal(a[k],b[k]));
  }
  function merge(before, mine, theirs) {
    const result = new Map(theirs);
    for (const id of new Set([...before.keys(), ...mine.keys()])) {
      const original = before.get(id), value = mine.get(id), current = theirs.get(id);
      if (equal(original,value)) continue;
      if (!equal(original,current) && !equal(value,current)) return null;
      if (value === undefined) result.delete(id);
      else result.set(id,value);
    }
    return result;
  }
  const projects = d => new Map(d.projects.map(p => [p.id,p]));
  const weeks = d => new Map(Object.entries(d.weeks));
  const records = merge(projects(base),projects(local),projects(remote));
  const reviews = merge(weeks(base),weeks(local),weeks(remote));
  if (!records || !reviews) return null;
  const ids = new Set(remote.projects.map(p => p.id));
  const list = [...local.projects.filter(p => !ids.has(p.id)), ...remote.projects]
    .filter(p => records.has(p.id)).map(p => records.get(p.id));
  const reports = d => new Map(Object.entries(d.reports || {}));
  const history = merge(reports(base),reports(local),reports(remote));
  if (!history) return null;
  const sites=d=>new Map((d.sites||[]).map(s=>[s.id,s]));
  const pages=merge(sites(base),sites(local),sites(remote));
  if (!pages || !Tracks.validSites([...pages.values()])) return null;
  return { ...remote, projects: list, weeks: Object.fromEntries(reviews),
    ...(pages.size||local.sites||remote.sites ? {sites:[...pages.values()]} : {}),
    ...(history.size ? {reports:Object.fromEntries(history)} : {}) };
}

async function boardRequest(since, update) {
  const access = Vault.access();
  if (!access) throw Error('code');
  const body = update ? JSON.stringify({ revision: update.revision, payload: await Vault.pack(update.doc) }) : undefined;
  const response = await fetch('https://my-tracks-kj.nlnh123.chatgpt.site/api/board' + (since ? '?since=' + since : ''), {
    method: update ? 'PUT' : 'GET',
    cache: 'no-store', credentials:'omit', redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Tracks-Access': access },
    body
  });
  if (response.status === 204) return null;
  if (response.type === 'opaqueredirect' || response.status === 401) throw Error('login');
  if (response.status === 403) throw Error('code');
  if (response.status === 409) throw Error('conflict');
  if (response.status === 413) throw Error('capacity');
  if (response.status === 400) throw Error('invalid');
  if (!response.ok) throw Error('offline');
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('login');
  const result = await response.json();
  if (!Number.isSafeInteger(result.revision) || result.revision < 1) throw Error('invalid');
  if (!update) result.doc = Tracks.validate(await Vault.unpack(result.payload));
  return result;
}

async function putBoard(base, next, replace) {
  let revision = base.revision;
  let doc = Tracks.validate(next);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await boardRequest(null, { revision, doc });
      return { revision: result.revision, doc };
    } catch (error) {
      if (error.message !== 'conflict' || replace || attempt) throw error;
      const remote = await boardRequest();
      doc = mergeBoard(base.doc,next,remote.doc);
      if (!doc) throw Error('conflict');
      revision = remote.revision;
    }
  }
}
