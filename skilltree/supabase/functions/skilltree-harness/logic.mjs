/* Outside-agent harness for personal progress and learning goals.
   Skills, questions, and prerequisites stay on the static files named by
   /skilltree/harness.json and /skilltree/manifest.json. This function returns
   progress and goals when the request presents an active login code.
   The code is hashed in the database. This file does not store it.
   Optional env: TUTOR_SITE_ORIGIN (default https://elytraflight.com). */

export const DEFAULT_SITE_ORIGIN = 'https://elytraflight.com';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

export function siteOrigin(raw) {
  const value = raw == null || String(raw).trim() === '' ? DEFAULT_SITE_ORIGIN : String(raw).trim();
  if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(value)) return DEFAULT_SITE_ORIGIN;
  return value.replace(/\/$/, '');
}

export function bearerToken(header) {
  const value = header == null ? '' : String(header);
  const match = value.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : '';
}

export function loginCodeOk(code) {
  return typeof code === 'string' && /^ginkgo_[A-Za-z0-9_-]{43}$/.test(code);
}

function safeFile(name) {
  if (typeof name !== 'string') return '';
  if (!/^[A-Za-z0-9_./-]+$/.test(name) || name.includes('..') || name.startsWith('/')) return '';
  return name;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: Object.assign({ 'Content-Type': 'application/json' }, CORS)
  });
}

function compactNote(fields) {
  const order = ['where', 'progress', 'goals', 'skill', 'mode', 'q', 'choices', 'answered', 'weak', 'next'];
  const lines = [];
  order.forEach(key => {
    const value = fields && fields[key] != null ? String(fields[key]).replace(/\s+/g, ' ').trim() : '';
    if (value) lines.push(key + ': ' + value);
  });
  return lines.join('\n');
}

export function personalView(progress, catalog) {
  const skills = catalog && Array.isArray(catalog.skills) ? catalog.skills : [];
  const boxes = catalog && Array.isArray(catalog.boxes) ? catalog.boxes : [];
  const byId = Object.create(null);
  skills.forEach(skill => { if (skill && skill.id) byId[skill.id] = skill; });
  const boxTitle = Object.create(null);
  boxes.forEach(box => { if (box && box.id && box.title) boxTitle[box.id] = String(box.title); });
  const rec = progress && progress.skills && typeof progress.skills === 'object' ? progress.skills : {};
  const total = skills.length;
  let mastered = 0;
  skills.forEach(skill => {
    if (!skill || !skill.id) return;
    const row = rec[skill.id];
    if (row && Number(row.tier) >= 4) mastered += 1;
  });
  const goals = [];
  const scope = progress && progress.scope;
  const scopeBoxes = scope && Array.isArray(scope.boxes) ? scope.boxes : [];
  scopeBoxes.forEach(id => { if (boxTitle[id]) goals.push(boxTitle[id]); });
  const todo = progress && Array.isArray(progress.todo) ? progress.todo : [];
  todo.slice(0, 6).forEach(item => {
    const skill = item && byId[item.id];
    if (skill && skill.name) goals.push(String(skill.name));
  });
  const weak = [];
  skills.forEach(skill => {
    if (weak.length >= 4 || !skill || !skill.id) return;
    const row = rec[skill.id];
    const tier = row ? Number(row.tier) || 0 : 0;
    if (tier >= 1 && tier < 4 && skill.name) weak.push(String(skill.name));
  });
  let next = '';
  for (let i = 0; i < skills.length; i++) {
    const skill = skills[i];
    if (!skill || !skill.id) continue;
    const row = rec[skill.id];
    const tier = row ? Number(row.tier) || 0 : 0;
    if (tier > 0) continue;
    const prereqs = Array.isArray(skill.prereqs) ? skill.prereqs : [];
    const ready = prereqs.every(id => {
      const pre = rec[id];
      return pre && Number(pre.tier) >= 3;
    });
    if (ready && skill.name) { next = String(skill.name); break; }
  }
  const fields = {
    where: 'dashboard',
    progress: total ? (mastered + '/' + total + ' mastered') : '',
    goals: goals.join(', '),
    weak: weak.join(', '),
    next: next
  };
  return {
    note: compactNote(fields),
    progress: { mastered: mastered, total: total },
    goals: goals
  };
}

async function lookupCode(env, code, fetchImpl) {
  const url = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const anon = env.SUPABASE_ANON_KEY || '';
  if (!url || !anon) return { ok: false, error: 'unavailable' };
  let res;
  try {
    res = await fetchImpl(url + '/rest/v1/rpc/tutor_agent_code_progress', {
      method: 'POST',
      headers: {
        apikey: anon,
        Authorization: 'Bearer ' + anon,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({ p_code: code })
    });
  } catch (e) { return { ok: false, error: 'unavailable' }; }
  if (!res || !res.ok) return { ok: false, error: 'unavailable' };
  let body = null;
  try { body = await res.json(); } catch (e) { return { ok: false, error: 'unavailable' }; }
  if (!body || body.ok !== true) {
    return { ok: false, error: body && body.error === 'unauthorized' ? 'unauthorized' : 'unavailable' };
  }
  const progress = body.progress && typeof body.progress === 'object' && !Array.isArray(body.progress)
    ? body.progress
    : { version: 1, skills: {} };
  return { ok: true, progress: progress };
}

async function loadCatalog(origin, fetchImpl) {
  let manifestRes;
  try { manifestRes = await fetchImpl(origin + '/skilltree/manifest.json'); } catch (e) { return null; }
  if (!manifestRes || !manifestRes.ok) return null;
  let manifest = null;
  try { manifest = await manifestRes.json(); } catch (e) { return null; }
  const skillsFile = safeFile(manifest && manifest.skills && manifest.skills.file);
  if (!skillsFile) return null;
  let skillsRes;
  try { skillsRes = await fetchImpl(origin + '/skilltree/' + skillsFile); } catch (e) { return null; }
  if (!skillsRes || !skillsRes.ok) return null;
  let skillsDoc = null;
  try { skillsDoc = await skillsRes.json(); } catch (e) { return null; }
  const skills = skillsDoc && Array.isArray(skillsDoc.skills) ? skillsDoc.skills : [];
  let boxes = [];
  const collectionsFile = safeFile(manifest && manifest.collections && manifest.collections.file);
  if (collectionsFile) {
    try {
      const colRes = await fetchImpl(origin + '/skilltree/' + collectionsFile);
      if (colRes && colRes.ok) {
        const col = await colRes.json();
        boxes = col && Array.isArray(col.boxes) ? col.boxes : [];
      }
    } catch (e) { boxes = []; }
  }
  return { skills: skills, boxes: boxes };
}

export async function handleHarness(req, deps) {
  const env = (deps && deps.env) || {};
  const fetchImpl = deps && deps.fetch;
  if (!fetchImpl) return json(500, { ok: false, error: 'config' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'GET' && req.method !== 'POST') return json(405, { ok: false, error: 'method' });

  const code = bearerToken(req.headers.get('Authorization') || req.headers.get('authorization'));
  if (!loginCodeOk(code)) return json(401, { ok: false, error: 'unauthorized' });

  const looked = await lookupCode(env, code, fetchImpl);
  if (!looked.ok && looked.error === 'unauthorized') return json(401, { ok: false, error: 'unauthorized' });
  if (!looked.ok) return json(503, { ok: false, error: 'unavailable' });

  const catalog = await loadCatalog(siteOrigin(env.TUTOR_SITE_ORIGIN), fetchImpl);
  if (!catalog) return json(502, { ok: false, error: 'catalog' });
  const view = personalView(looked.progress, catalog);
  return json(200, {
    ok: true,
    note: view.note,
    progress: view.progress,
    goals: view.goals
  });
}
