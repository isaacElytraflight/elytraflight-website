(function(){
'use strict';
/* Elytraflight's Skill Tree — a general STEM learning site
   Multi-file version: loads skills graph at startup, banks lazily on quiz open */

/* ====================== base URL detection ====================== */
const BASE_URL = (function() {
  const scripts = document.getElementsByTagName('script');
  for (let i = scripts.length - 1; i >= 0; i--) {
    const src = scripts[i].src;
    if (src && src.includes('skilltree.js')) {
      return src.replace(/skilltree\.js.*$/, '');
    }
  }
  const p = location.pathname;
  if (p.indexOf('/skilltree') === 0) {
    return location.origin + p.replace(/\/skilltree\/?.*/, '/skilltree/');
  }
  return '';
})();

/* ====================== data loading ====================== */
let DATA = null;       // loaded from skills.*.json
let COLLECTIONS = null; // loaded from collections.*.json
let bankCache = {};    // skill_id -> loaded bank questions
let bankMeta = {};     // skill_id -> {file, hash, questionCount, rounds}
let explainerCache = {};  // skill_id -> loaded explainer
let explainerMeta = {};   // skill_id -> {file, hash, sectionCount}
let boxById = {};      // box_id -> box object
let skillToBoxes = {}; // skill_id -> [box_ids] (all boxes containing this skill)
let parentOfBox = {};  // box_id -> parent box_id
let dataReady = false;
let loadError = null;

async function loadManifest() {
  try {
    const mRes = await fetch(BASE_URL + 'manifest.json');
    if (!mRes.ok) throw new Error(`manifest.json: ${mRes.status}`);
    const manifest = await mRes.json();
    
    const sRes = await fetch(BASE_URL + manifest.skills.file);
    if (!sRes.ok) throw new Error(`${manifest.skills.file}: ${sRes.status}`);
    DATA = await sRes.json();
    
    if (manifest.collections) {
      const cRes = await fetch(BASE_URL + manifest.collections.file);
      if (cRes.ok) {
        COLLECTIONS = await cRes.json();
        initCollections();
      }
    }
    
    bankMeta = DATA.banks || {};
    explainerMeta = DATA.explainers || {};
    installPracticeIndex(manifest.practiceExams || {});
    dataReady = true;
    return true;
  } catch (e) {
    loadError = e.message || String(e);
    console.error("Elytraflight's Skill Tree load error:", e);
    return false;
  }
}

function initCollections() {
  if (!COLLECTIONS || !COLLECTIONS.boxes) return;
  boxById = {};
  skillToBoxes = {};
  parentOfBox = {};
  
  for (const box of COLLECTIONS.boxes) {
    boxById[box.id] = box;
    for (const sid of (box.skills || [])) {
      if (!skillToBoxes[sid]) skillToBoxes[sid] = [];
      skillToBoxes[sid].push(box.id);
    }
    for (const cid of (box.children || [])) parentOfBox[cid] = box.id;
  }
}

function getSkillBox(skillId) {
  const boxIds = skillToBoxes[skillId];
  if (!boxIds || boxIds.length === 0) return null;
  return boxById[boxIds[0]];
}

function getSkillColorIndex(skillId) {
  const chapters = chaptersFor(skillId, null);
  const box = chapters.find(b => b.color_index != null) || getSkillBox(skillId);
  if (box && box.color_index != null) return box.color_index;
  const s = byId[skillId];
  return (s && s.chapter) || 1;
}

async function fetchBank(skillId) {
  if (bankCache[skillId]) return bankCache[skillId];
  const meta = bankMeta[skillId];
  if (!meta) return null;
  
  try {
    const res = await fetch(BASE_URL + meta.file);
    if (!res.ok) throw new Error(`${meta.file}: ${res.status}`);
    const data = await res.json();
    bankCache[skillId] = data.questions || [];
    return bankCache[skillId];
  } catch (e) {
    console.error(`Failed to load bank ${skillId}:`, e);
    throw e;
  }
}

async function fetchExplainer(skillId) {
  if (explainerCache[skillId]) return explainerCache[skillId];
  const meta = explainerMeta[skillId];
  if (!meta) return null;
  
  try {
    const res = await fetch(BASE_URL + meta.file);
    if (!res.ok) throw new Error(`${meta.file}: ${res.status}`);
    const data = await res.json();
    explainerCache[skillId] = data;
    return data;
  } catch (e) {
    console.error(`Failed to load explainer ${skillId}:`, e);
    throw e;
  }
}

/* ====================== constants & helpers ====================== */
const KEY='skilltree.progress.v1', UIKEY='skilltree.ui.v1';
function ginkgoFlag() {
  try { return new URLSearchParams(location.search).get('ui') === 'ginkgo'; }
  catch (e) { return false; }
}
function ginkgoOwnsTree() {
  return document.documentElement.dataset.ui === 'ginkgo';
}
const PLAN_SCOPE_KEY='skilltree.planscope.v1';
const OUTSIDE_KEY='skilltree.outsideprereqs.v1';
/* Short aliases for course boxes whose ids are longer than the link token.
   me132 and am08 are already short, so they round-trip as their box ids.
   Chapters keep their box ids (including ids that contain a slash). */
const FOCUS_SHORT_TO_ID = { ee105: 'ee105-ucb', nlo: 'nlo-tugraz' };
const TIERS=['Unpracticed','Practiced','Level 1','Level 2','Mastered'];
const FILL=[0,30,55,80,100];
const PALETTE=['#ff6b6b','#ff9f43','#f4b400','#8bc34a','#2ed47a','#14c1a8','#22b8e6','#4c8dff','#7c6cff','#b15cff','#e25ce0','#ff5c9d','#f2784b','#6fae2e','#1fa39a','#5a7bef','#9a63d9','#d9588a'];

let skills, byId, dependents, chNums;

function initData() {
  skills = DATA.skills;
  byId = {};
  skills.forEach(s => byId[s.id] = s);
  dependents = {};
  skills.forEach(s => { if (!s.prereqs) s.prereqs = []; dependents[s.id] = []; });
  skills.forEach(s => s.prereqs.forEach(p => { if (dependents[p]) dependents[p].push(s.id); }));
  chNums = Object.keys(DATA.chapters).map(Number).sort((a, b) => a - b);
}

const chColor = n => PALETTE[(n - 1) % PALETTE.length];
function hex2rgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)) }
const rgba = (h, a) => { const c = hex2rgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})` };
const textOn = h => { const c = hex2rgb(h); const l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; return l > 0.62 ? '#1d2433' : '#ffffff' };

const hasBank = id => !!(bankMeta[id] && bankMeta[id].questionCount > 0);
const hasRound = (id, r) => {
  const m = bankMeta[id];
  return m && m.rounds && m.rounds[r] > 0;
};
const roundQsCount = (id, r) => {
  const m = bankMeta[id];
  return (m && m.rounds && m.rounds[r]) || 0;
};
const isPlayable = id => hasRound(id, 1);
const hasExplainer = id => !!(explainerMeta[id] && explainerMeta[id].sectionCount > 0);
let playable = [];

/* ====================== storage ====================== */
let storageOK = true, memStore = null, progress = { version: 1, skills: {} };
let storedProgressAtLoad = false;
let leaderboardRows = null, leaderboardReady = false, leaderboardOpen = false, profileLoadGen = 0, profileRouteGen = 0, profileRouteInflight = 0, latestProfileRoute = null;

function probeStorage() { try { const k = 'skilltree.__probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true } catch (e) { return false } }

function normalizeSkill(o) {
  if (!o || typeof o !== 'object') return null;
  let t = Number(o.tier); if (!Number.isFinite(t)) return null; t = Math.max(0, Math.min(4, Math.round(t)));
  let lp = (o.lastPracticed == null) ? null : Number(o.lastPracticed); if (lp != null && !Number.isFinite(lp)) lp = null;
  const hist = Array.isArray(o.history) ? o.history.filter(h => h && typeof h === 'object' && Number.isFinite(Number(h.t))).slice(-60) : [];
  return { tier: t, lastPracticed: lp, history: hist };
}

function normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.skills || typeof raw.skills !== 'object' || Array.isArray(raw.skills)) return null;
  const out = { version: 1, skills: {} };
  for (const id of Object.keys(raw.skills)) { const n = normalizeSkill(raw.skills[id]); if (n) out.skills[id] = n; }
  if (Array.isArray(raw.todo)) out.todo = raw.todo;
  if (raw.scope != null) out.scope = raw.scope;
  if (raw.exams != null) out.exams = raw.exams;
  if (raw.outsidePrereqs === 'ignore' || raw.outsidePrereqs === 'level2' || raw.outsidePrereqs === 'master') out.outsidePrereqs = raw.outsidePrereqs;
  if (raw.nightMode === 'auto' || raw.nightMode === 'light' || raw.nightMode === 'dark') out.nightMode = raw.nightMode;
  if (window.SkillgroveMigrate && window.SkillgroveMigrate.knownUniversity) {
    const university = window.SkillgroveMigrate.knownUniversity(raw.university);
    if (university) out.university = university;
  }
  if (raw.musicOn === true || raw.musicOn === false) out.musicOn = raw.musicOn;
  if (raw.groupCourses === true || raw.groupCourses === false) out.groupCourses = raw.groupCourses;
  if (raw.playableOnly === true || raw.playableOnly === false) out.playableOnly = raw.playableOnly;
  if (knownMusicVolume(raw.musicVolume) != null) out.musicVolume = knownMusicVolume(raw.musicVolume);
  if (raw.savedPlan != null && window.SkillgroveMigrate && window.SkillgroveMigrate.normalizeSavedPlan) {
    const plan = window.SkillgroveMigrate.normalizeSavedPlan(raw.savedPlan);
    if (plan) out.savedPlan = plan;
  }
  if (raw.savedAt != null && Number.isFinite(Number(raw.savedAt))) out.savedAt = Number(raw.savedAt);
  if (window.PlacementNav) {
    const best = window.PlacementNav.normalizeBest(raw.bestAttempts);
    if (best) out.bestAttempts = best;
    const place = window.PlacementNav.normalizePlacement(raw.placement);
    if (place) out.placement = place;
  }
  return out;
}

function knownSkillIds() {
  return (Array.isArray(skills) && skills.length) ? skills.map(s => s.id) : null;
}

function applyRetirement(p) {
  if (!p || !window.SkillgroveMigrate) return { progress: p, changed: false };
  return window.SkillgroveMigrate.migrateRetiredProgress(p, (DATA && DATA.retired) || {}, knownSkillIds());
}

function loadProgress() {
  storageOK = probeStorage();
  if (!storageOK) { showWarn('Browser storage is unavailable here, so progress will be lost when you close this tab. Use Export on your profile to save a backup file.'); return }
  let raw = null;
  try { raw = localStorage.getItem(KEY) } catch (e) { storageOK = false }
  if (!raw) return;
  storedProgressAtLoad = true;
  try {
    const p = normalizeProgress(JSON.parse(raw));
    if (p) {
      const mig = applyRetirement(p);
      progress = mig.progress;
      if (mig.changed) saveProgress();
      return;
    }
  } catch (e) { }
  try { localStorage.setItem(KEY + '.backup-' + Date.now(), raw) } catch (e) { }
  setTimeout(() => toast('Saved progress could not be read; a backup copy was kept and you start fresh.'), 300);
}

function saveProgress() {
  progress.savedAt = Date.now();
  refreshProfileStats();
  if (storageOK) {
    try { localStorage.setItem(KEY, JSON.stringify(progress)); flashSaved(); return true } catch (e) { storageOK = false; showWarn('Could not save to browser storage. Progress is kept in memory only — open your profile and Export a backup now.') }
  }
  memStore = JSON.stringify(progress);
  return false;
}

function showWarn(msg) {
  const w = document.getElementById('warnbar');
  w.textContent = '⚠ ' + msg;
  w.style.display = 'block';
  if (panelOpen()) placePanel();
}
function flashSaved() { const s = document.getElementById('saveInd'); s.classList.add('on'); clearTimeout(flashSaved.t); flashSaved.t = setTimeout(() => s.classList.remove('on'), 1600) }
const sk = id => progress.skills[id] || (progress.skills[id] = { tier: 0, lastPracticed: null, history: [] });
const tierOf = id => progress.skills[id] ? progress.skills[id].tier : 0;
const lastOf = id => progress.skills[id] ? progress.skills[id].lastPracticed : null;

/* ====================== helpers ====================== */
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'math') setMath(e, v); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))) }
  return e;
}

window.__katexErrors = window.__katexErrors || [];
// Same source as MATH_RE in explainer-md.js. Explainers split with that copy
// so bold never runs inside these spans.
const MATH_RE = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;

function appendMathSpan(node, tex, disp) {
  const sp = document.createElement(disp ? 'div' : 'span'); sp.className = disp ? 'mathd' : 'mathi';
  try {
    if (typeof katex === 'undefined') throw new Error('KaTeX not loaded');
    katex.render(tex, sp, { displayMode: disp, throwOnError: true, strict: 'ignore', output: 'htmlAndMathml' });
  } catch (err) { window.__katexErrors.push(String(err && err.message || err) + ' :: ' + tex); sp.textContent = tex; sp.classList.add('matherr') }
  node.append(sp);
}

function setMath(node, text) {
  node.textContent = ''; text = text == null ? '' : String(text);
  let last = 0, m; MATH_RE.lastIndex = 0;
  while ((m = MATH_RE.exec(text))) {
    if (m.index > last) node.append(document.createTextNode(text.slice(last, m.index)));
    appendMathSpan(node, m[2] != null ? m[2] : m[1], m[2] != null);
    last = m.index + m[0].length;
  }
  if (last < text.length) node.append(document.createTextNode(text.slice(last)));
  return node;
}

const mathPlain = t => String(t == null ? '' : t).replace(MATH_RE, (_, a, b) => (a != null ? a : b).replace(/\\(mathrm|text|operatorname)\{([^}]*)\}/g, '$2').replace(/\\[a-zA-Z]+\s?/g, s => ({ '\\omega': 'ω', '\\tau': 'τ', '\\pi': 'π', '\\mu': 'µ', '\\Omega': 'Ω', '\\alpha': 'α', '\\beta': 'β', '\\angle': '∠', '\\circ': '°', '\\times': '×', '\\cdot': '·', '\\approx': '≈' })[s.trim()] || '').replace(/[{}]/g, '').replace(/\\[ ,;!]/g, ' '));

function shortMath(s, n) {
  if (s.length <= n) return s;
  let cut = s.slice(0, n - 1);
  const o = cut.lastIndexOf('\\('), c = cut.lastIndexOf('\\)');
  if (o > c) { const end = s.indexOf('\\)', o); cut = (end >= 0 && end + 2 <= n + 40) ? s.slice(0, end + 2) : cut.slice(0, o) }
  return cut.replace(/\s+$/, '') + '…';
}

const SVG_BAD = /^(script|foreignobject|image|iframe|object|embed|use|a|style|audio|video|animate|set|animatemotion|animatetransform)$/i;

function figureNode(q, extraClass) {
  if (!q || !q.figure) return null;
  let svg;
  try {
    const doc = new DOMParser().parseFromString(q.figure, 'image/svg+xml');
    svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('bad svg');
    for (const n of [...svg.querySelectorAll('*')]) { if (SVG_BAD.test(n.localName)) n.remove() }
    for (const n of [svg, ...svg.querySelectorAll('*')]) {
      for (const at of [...n.attributes]) {
        const k = at.name.toLowerCase(), v = at.value;
        if (k.startsWith('on') || k === 'href' || k === 'xlink:href' || k === 'style' || /(javascript:|data:|url\(|https?:)/i.test(v)) n.removeAttribute(at.name)
      }
    }
    svg = document.importNode(svg, true);
  } catch (e) { window.__katexErrors.push('figure: ' + e.message + ' :: ' + q.id); return null }
  const alt = q.figure_alt || 'Figure';
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', alt); svg.setAttribute('focusable', 'false');
  svg.removeAttribute('width'); svg.removeAttribute('height');
  let t = svg.querySelector(':scope > title');
  if (!t) { t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); svg.insertBefore(t, svg.firstChild) }
  t.textContent = alt;
  const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  const w = vb.length === 4 && vb[2] > 0 ? vb[2] : 360;
  const box = el('figure', { class: 'qfig' + (extraClass ? ' ' + extraClass : ''), 'data-qid': q.id });
  box.style.setProperty('--fw', Math.min(Math.round(w * 1.25), 560) + 'px');
  box.append(svg); return box;
}

const $ = id => document.getElementById(id);

function ago(ts) {
  if (!ts) return 'never';
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'; const d = Math.floor(s / 86400); return d + (d === 1 ? ' day ago' : ' days ago');
}

const fmtDate = ts => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200) }
function colorVars(ch) { const c = chColor(ch || 1); return `--c:${c};--cs:${rgba(c, .5)};--cs2:${rgba(c, .78)};--tc:${textOn(c)};--bg:${rgba(c, .1)};--cb:${rgba(c, .55)}` }
function colorOf(id) { return colorVars(getSkillColorIndex(id)); }

const READY_TIER = 3;
const prereqGaps = id => byId[id].prereqs.filter(p => isPlayable(p) && tierOf(p) < READY_TIER);
function isReady(id) { return isPlayable(id) && tierOf(id) === 0 && prereqGaps(id).length === 0 }
function examDueSkillIds() {
  const plan = savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions)) return [];
  const today = Sim.localISODate(new Date());
  const upcoming = (plan.exams || []).filter(e => e && typeof e.date === 'string' && e.date >= today);
  if (!upcoming.length) return [];
  upcoming.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const nearest = upcoming[0].id;
  const ids = [];
  planBlocks(plan).forEach(block => {
    if (!block || block.date !== today || block.session.examId !== nearest || blockComplete(block)) return;
    (block.items || []).forEach(it => {
      if (it && it.type === 'skill' && it.id && ids.indexOf(it.id) < 0) ids.push(it.id);
    });
  });
  return ids;
}
function readySkillsOrdered() {
  const ready = skills.filter(s => isReady(s.id));
  const ids = skills.map(s => s.id);
  const edges = [];
  skills.forEach(s => (s.prereqs || []).forEach(p => { if (byId[p]) edges.push([p, s.id]); }));
  const layers = assignRowLayers(ids, edges, rowMode);
  const ordered = ready.slice().sort((a, b) => (layers[a.id] || 0) - (layers[b.id] || 0) || skills.indexOf(a) - skills.indexOf(b));
  const due = examDueSkillIds();
  if (!due.length) return ordered;
  const dueSet = new Set(due);
  const front = [];
  due.forEach(id => { if (byId[id] && isReady(id)) front.push(byId[id]); });
  return front.concat(ordered.filter(s => !dueSet.has(s.id)));
}
function queue() {
  return skills.filter(s => { const t = tierOf(s.id); return t >= 1 && t <= 3 && hasRound(s.id, t + 1) })
    .sort((a, b) => (lastOf(a.id) || 0) - (lastOf(b.id) || 0) || skills.indexOf(a) - skills.indexOf(b));
}

/* ====================== layout engines ====================== */
const TW = 168, TH = 72, GX = 18, GYR = 46, PAD = 26, HDR = 48, DW = 14, DGAP = 12, BGAP = 46, RGAP = 76, ROWMAX = 3200, WPAD = 40, BMIN = 470;
const LAYKEY = 'skilltree.layout.v1';
const LANE_GAP_X = 48, LANE_GAP_Y = 20, NEST_PAD = 36;

function pav(targets, seps, weights) {
  const n = targets.length, off = [0]; for (let i = 1; i < n; i++) off[i] = off[i - 1] + seps[i - 1];
  const bl = [];
  for (let i = 0; i < n; i++) {
    bl.push({ s: weights[i] * (targets[i] - off[i]), W: weights[i], n: 1 });
    while (bl.length > 1 && bl[bl.length - 2].s / bl[bl.length - 2].W > bl[bl.length - 1].s / bl[bl.length - 1].W) {
      const b = bl.pop(), a = bl[bl.length - 1]; a.s += b.s; a.W += b.W; a.n += b.n;
    }
  }
  const out = []; bl.forEach(b => { const m = b.s / b.W; for (let k = 0; k < b.n; k++) out.push(m + off[out.length]) });
  return out;
}

function assignRowLayers(ids, edges, mode) {
  return Sim.assignRowLayers(ids, edges, mode);
}

function layeredLayout(ids, edges) {
  const layerOf = assignRowLayers(ids, edges, rowMode);
  const nl = Math.max(0, ...ids.map(i => layerOf[i] || 0)) + 1;
  const nodes = [], nid = {};
  const link = (a, b) => { nodes[a].down.push(b); nodes[b].up.push(a) };
  ids.forEach(id => { nid[id] = nodes.length; nodes.push({ id, real: true, layer: layerOf[id], up: [], down: [], w: TW, wt: 1 }) });
  const chains = [];
  edges.forEach(([p, c]) => {
    let prev = nid[p]; const mids = [];
    for (let l = layerOf[p] + 1; l < layerOf[c]; l++) { const k = nodes.length; nodes.push({ real: false, layer: l, up: [], down: [], w: DW, wt: 3 }); mids.push(k); link(prev, k); prev = k }
    link(prev, nid[c]); chains.push({ key: p + '>' + c, mids });
  });
  const pos = new Int32Array(nodes.length);
  let ord = Array.from({ length: nl }, () => []);
  const reindex = l => { const row = ord[l]; for (let i = 0; i < row.length; i++) pos[row[i]] = i; };
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function init(rev) {
    ord = Array.from({ length: nl }, () => []);
    const ks = nodes.map((_, k) => k).filter(k => nodes[k].real && nodes[k].layer === 0); if (rev) ks.reverse();
    ord[0] = ks; reindex(0);
    for (let l = 1; l < nl; l++) {
      const ks2 = nodes.map((_, k) => k).filter(k => nodes[k].layer === l);
      ord[l] = ks2; ks2.forEach((k, i) => pos[k] = i);
      const key = new Map(ks2.map(k => [k, mean(nodes[k].up.map(m => pos[m]))]));
      ord[l] = ks2.map((k, i) => [k, i]).sort((a, b) => key.get(a[0]) - key.get(b[0]) || a[1] - b[1]).map(a => a[0]); reindex(l);
    }
  }
  const gen = new Array(nl).fill(0);
  const nCross = Math.max(0, nl - 1);
  const crossCache = new Array(nCross).fill(-1);
  const crossStamp = new Array(nCross).fill(-1);
  const upOff = new Int32Array(nodes.length), upLen = new Int32Array(nodes.length);
  const downOff = new Int32Array(nodes.length), downLen = new Int32Array(nodes.length);
  let uc = 0, dc = 0;
  for (let k = 0; k < nodes.length; k++) { uc += nodes[k].up.length; dc += nodes[k].down.length; }
  const upNbr = new Int32Array(uc), downNbr = new Int32Array(dc);
  let uo = 0, ddo = 0;
  for (let k = 0; k < nodes.length; k++) {
    upOff[k] = uo; upLen[k] = nodes[k].up.length;
    for (let i = 0; i < nodes[k].up.length; i++) upNbr[uo++] = nodes[k].up[i];
    downOff[k] = ddo; downLen[k] = nodes[k].down.length;
    for (let i = 0; i < nodes[k].down.length; i++) downNbr[ddo++] = nodes[k].down[i];
  }
  function layerCross(l) {
    const row = ord[l];
    const pu = [], pv = [];
    for (let i = 0; i < row.length; i++) {
      const u = row[i], p = pos[u], o = downOff[u], n = o + downLen[u];
      for (let d = o; d < n; d++) { pu.push(p); pv.push(pos[downNbr[d]]); }
    }
    const n = pu.length;
    if (n < 2) return 0;
    const order = new Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((i, j) => pu[i] - pu[j] || pv[i] - pv[j]);
    let maxV = 0;
    for (let i = 0; i < n; i++) if (pv[i] > maxV) maxV = pv[i];
    const bit = new Int32Array(maxV + 2);
    let inv = 0;
    for (let i = 0; i < n; i++) {
      const v = pv[order[i]];
      let q = 0;
      for (let x = v + 1; x > 0; x -= x & -x) q += bit[x];
      inv += i - q;
      for (let x = v + 1; x < bit.length; x += x & -x) bit[x]++;
    }
    return inv;
  }
  function cachedCross(l) {
    const stamp = gen[l] * 1000003 + gen[l + 1];
    if (crossStamp[l] === stamp && crossCache[l] >= 0) return crossCache[l];
    const c = layerCross(l);
    crossStamp[l] = stamp;
    crossCache[l] = c;
    return c;
  }
  const total = () => { let c = 0; for (let l = 0; l < nCross; l++) c += cachedCross(l); return c; };
  function sweep(down) {
    for (let s = 0; s < nl - 1; s++) {
      const l = down ? s + 1 : nl - 2 - s, nb = down ? 'up' : 'down';
      const key = new Map(ord[l].map(k => [k, nodes[k][nb].length ? mean(nodes[k][nb].map(m => pos[m])) : pos[k]]));
      const next = ord[l].map((k, i) => [k, i]).sort((a, b) => key.get(a[0]) - key.get(b[0]) || a[1] - b[1]).map(a => a[0]);
      let same = next.length === ord[l].length;
      for (let i = 0; same && i < next.length; i++) if (next[i] !== ord[l][i]) same = false;
      ord[l] = next;
      if (!same) { reindex(l); gen[l]++; }
    }
  }
  function transpose() {
    let improved = true, guard = 0;
    const dirty = new Array(nl).fill(true);
    while (improved && guard++ < 12) {
      improved = false;
      const swapped = new Array(nl).fill(false);
      for (let l = 0; l < nl; l++) {
        if (!dirty[l]) continue;
        const row = ord[l];
        for (let i = 0; i < row.length - 1; i++) {
          const u = row[i], v = row[i + 1];
          let uv = 0, vu = 0;
          const u0 = upOff[u], ul = u0 + upLen[u], v0 = upOff[v], vl = v0 + upLen[v];
          for (let a = u0; a < ul; a++) {
            const pa = pos[upNbr[a]];
            for (let b = v0; b < vl; b++) {
              const d = pa - pos[upNbr[b]];
              if (d > 0) uv++; else if (d < 0) vu++;
            }
          }
          const d0 = downOff[u], dl = d0 + downLen[u], e0 = downOff[v], el = e0 + downLen[v];
          for (let a = d0; a < dl; a++) {
            const pa = pos[downNbr[a]];
            for (let b = e0; b < el; b++) {
              const d = pa - pos[downNbr[b]];
              if (d > 0) uv++; else if (d < 0) vu++;
            }
          }
          if (uv > vu) {
            row[i] = v; row[i + 1] = u; pos[v] = i; pos[u] = i + 1;
            improved = true; swapped[l] = true;
            // This pass still scans higher layers, and their parent positions just changed.
            if (l + 1 < nl) dirty[l + 1] = true;
          }
        }
      }
      for (let l = 0; l < nl; l++) dirty[l] = swapped[l] || (l > 0 && swapped[l - 1]) || (l + 1 < nl && swapped[l + 1]);
      for (let l = 0; l < nl; l++) if (swapped[l]) gen[l]++;
    }
  }
  let best = null, bestC = Infinity;
  const sameOrd = (a, b) => {
    if (!a || a.length !== b.length) return false;
    for (let l = 0; l < a.length; l++) {
      const A = a[l], B = b[l];
      if (A.length !== B.length) return false;
      for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) return false;
    }
    return true;
  };
  for (const rev of [false, true]) {
    init(rev);
    gen.fill(0); crossCache.fill(-1); crossStamp.fill(-1);
    let prev = null, still = 0;
    for (let it = 0; it < 30; it++) {
      sweep(it % 2 === 0); transpose();
      const c = total(); if (c < bestC) { bestC = c; best = ord.map(a => a.slice()); }
      still = sameOrd(prev, ord) ? still + 1 : 0;
      if (still >= 2) break;
      prev = ord.map(a => a.slice());
    }
  }
  ord = best; for (let l = 0; l < nl; l++) reindex(l);
  const cx = new Array(nodes.length).fill(0);
  const sepOf = (a, b) => (nodes[a].w + nodes[b].w) / 2 + (nodes[a].real && nodes[b].real ? GX : DGAP);
  ord.forEach(arr => { let x = 0; arr.forEach((k, i) => { if (i) x += sepOf(arr[i - 1], k); cx[k] = x }); const m = (cx[arr[arr.length - 1]] || 0) / 2; arr.forEach(k => cx[k] -= m) });
  const placeLayer = (l, nbOf) => {
    const arr = ord[l]; if (!arr.length) return;
    const t = arr.map(k => { const ns = nbOf(k); return ns.length ? mean(ns.map(m => cx[m])) : cx[k] });
    const seps = arr.slice(1).map((k, i) => sepOf(arr[i], k));
    const out = pav(t, seps, arr.map(k => nodes[k].wt)); arr.forEach((k, i) => cx[k] = out[i]);
  };
  for (let it = 0; it < 10; it++) {
    for (let l = 1; l < nl; l++) placeLayer(l, k => nodes[k].up);
    for (let l = nl - 2; l >= 0; l--) placeLayer(l, k => nodes[k].down);
    for (let l = 0; l < nl; l++) placeLayer(l, k => nodes[k].up.concat(nodes[k].down));
  }
  let minX = Infinity, maxX = -Infinity;
  nodes.forEach((n, k) => { minX = Math.min(minX, cx[k] - n.w / 2); maxX = Math.max(maxX, cx[k] + n.w / 2) });
  const rowY = l => l * (TH + GYR);
  const pp = {}, mids = {};
  ids.forEach(id => { const k = nid[id]; pp[id] = { x: cx[k] - TW / 2 - minX, y: rowY(layerOf[id]) } });
  chains.forEach(c => { if (c.mids.length) mids[c.key] = c.mids.map(k => [cx[k] - minX, rowY(nodes[k].layer) + TH / 2]) });
  return { pos: pp, mids, w: maxX - minX, h: nl * TH + (nl - 1) * GYR, nl, crossings: bestC, layerOf };
}

let allEdges = [];
const layout = { tree: null, grouped: null };

function topLevelBoxes() {
  if (!COLLECTIONS || !COLLECTIONS.boxes) return [];
  const childIds = new Set();
  COLLECTIONS.boxes.forEach(b => (b.children || []).forEach(id => childIds.add(id)));
  return COLLECTIONS.boxes.filter(b => !childIds.has(b.id));
}

function scopeRootId(boxId) {
  let cur = boxId;
  const seen = new Set();
  while (cur && parentOfBox[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = parentOfBox[cur];
  }
  return cur || boxId;
}

function isDescendantBox(boxId, ancestorId) {
  let cur = boxId;
  const seen = new Set();
  while (cur && !seen.has(cur)) {
    if (cur === ancestorId) return true;
    seen.add(cur);
    cur = parentOfBox[cur];
  }
  return false;
}

function isStrictDescendant(boxId, ancestorId) {
  return boxId !== ancestorId && isDescendantBox(boxId, ancestorId);
}

function chapterBoxesOf(container) {
  const out = [];
  (container.children || []).forEach(id => {
    const b = boxById[id];
    if (!b) return;
    if (b.kind === 'chapter') out.push(b);
    else chapterBoxesOf(b).forEach(ch => out.push(ch));
  });
  return out;
}

function allChapterBoxes() {
  const out = [];
  topLevelBoxes().forEach(t => chapterBoxesOf(t).forEach(ch => out.push(ch)));
  return out;
}

function chaptersFor(skillId, scopeBoxId) {
  const chapters = (skillToBoxes[skillId] || []).map(id => boxById[id]).filter(b => b && b.kind === 'chapter');
  if (!scopeBoxId) return chapters;
  const root = scopeRootId(scopeBoxId);
  const inRoot = chapters.filter(b => scopeRootId(b.id) === root);
  if (parentOfBox[scopeBoxId]) {
    const exact = inRoot.filter(b => b.id === scopeBoxId);
    if (exact.length) return exact;
  }
  return inRoot;
}

function chapterPillText(box) {
  const topic = ((box && box.title) || '').replace(/^Chapter\s+\d+:\s*/, '');
  const word = (topic.split(/[\s,/]+/).find(w => /[A-Za-z]/.test(w)) || topic || 'Topic');
  return word.length > 16 ? word.slice(0, 15) + '…' : word;
}

function chapterLabel(skillId) {
  let chs = chaptersFor(skillId, null);
  const chosen = chs.filter(b => selectedBoxes.has(b.id));
  if (chosen.length) chs = chosen;
  if (!chs.length) {
    const s = byId[skillId];
    if (s && s.chapter && DATA.chapters && DATA.chapters[s.chapter]) return DATA.chapters[s.chapter];
    return 'Skill';
  }
  if (chs.length === 1) return chs[0].title;
  return chs.map(b => b.title).join(' · ');
}

function visibleSkillIds() {
  if (!skills.length) return [];
  if (selectionIsAll()) return skills.map(s => s.id);
  if (!selectedBoxes.size) return [];
  return skills.map(s => s.id).filter(id => skillInSelection(id));
}

function placeKey(skillId, boxId) {
  return boxId ? skillId + '@' + boxId : skillId;
}

function skillIdOf(key) {
  const at = String(key).indexOf('@');
  return at < 0 ? key : key.slice(0, at);
}

function hiddenPrereqsOf(skillId, visible) {
  const s = byId[skillId];
  if (!s) return [];
  return (s.prereqs || []).filter(id => byId[id] && !visible.has(id));
}

let layoutBank = null;
let layoutSource = 'live';

function layoutCacheKey(ids, edges, mode) {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  const mix = (s) => {
    h1 ^= 124; h1 = Math.imul(h1, 0x01000193);
    h2 ^= 124; h2 = Math.imul(h2, 0x01000193);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193);
      h2 ^= c; h2 = Math.imul(h2, 0x01000193);
    }
  };
  mix(mode);
  mix(TW + ',' + TH + ',' + GX + ',' + GYR + ',' + DW + ',' + DGAP);
  for (let i = 0; i < ids.length; i++) mix(ids[i]);
  for (let i = 0; i < edges.length; i++) mix(edges[i][0] + '>' + edges[i][1]);
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function expandCachedLayout(raw) {
  const pos = {}, layerOf = {}, step = TH + GYR;
  for (const id in raw.pos) {
    const xy = raw.pos[id];
    pos[id] = { x: xy[0], y: xy[1] };
    layerOf[id] = Math.round(xy[1] / step);
  }
  return { pos, mids: raw.mids || {}, w: raw.w, h: raw.h, nl: raw.nl, crossings: raw.crossings, layerOf };
}

function adoptLayoutBank(raw) {
  layoutBank = null;
  if (!raw || !raw.modes) return;
  const bank = {};
  for (const mode of ['balanced', 'adventurous', 'methodical']) {
    const rec = raw.modes[mode];
    if (!rec || typeof rec.key !== 'string' || !rec.pos) continue;
    bank[mode] = { key: rec.key, layout: expandCachedLayout(rec) };
  }
  layoutBank = bank;
}

function lookupLayoutCache(ids, edges, mode) {
  const rec = layoutBank && layoutBank[mode];
  if (!rec || rec.key !== layoutCacheKey(ids, edges, mode)) return null;
  return rec.layout;
}

function installLayoutCache(mode, key, layout) {
  const name = knownRowMode(mode) || mode;
  if (!layoutBank) layoutBank = {};
  layoutBank[name] = { key, layout };
}

function layoutPositionsFor(ids, edges, mode) {
  const prev = rowMode;
  const next = knownRowMode(mode) || 'methodical';
  rowMode = next;
  try {
    const r = layeredLayout(ids, edges);
    return { pos: r.pos, mids: r.mids, w: r.w, h: r.h, nl: r.nl, crossings: r.crossings, layerOf: r.layerOf };
  } finally { rowMode = prev; }
}

function layoutPickFor(ids, edges, mode) {
  const prev = rowMode;
  const next = knownRowMode(mode) || 'methodical';
  rowMode = next;
  try {
    const hit = lookupLayoutCache(ids, edges, next);
    if (hit) return { source: 'cache', pos: hit.pos, mids: hit.mids, w: hit.w, h: hit.h, nl: hit.nl, crossings: hit.crossings, layerOf: hit.layerOf };
    const r = layeredLayout(ids, edges);
    return { source: 'live', pos: r.pos, mids: r.mids, w: r.w, h: r.h, nl: r.nl, crossings: r.crossings, layerOf: r.layerOf };
  } finally { rowMode = prev; }
}

function computeTreeLayout() {
  const ids = visibleSkillIds();
  const idset = new Set(ids);
  const edges = allEdges.filter(([p, c]) => idset.has(p) && idset.has(c));
  const cached = lookupLayoutCache(ids, edges, rowMode);
  layoutSource = cached ? 'cache' : 'live';
  const r = cached || (ids.length ? layeredLayout(ids, edges) : { pos: {}, mids: {}, w: 200, h: 120, nl: 0, crossings: 0, layerOf: {} });
  const nodes = {}, mids = {};
  for (const id in r.pos) nodes[id] = { x: r.pos[id].x + WPAD, y: (r.h - r.pos[id].y - TH) + WPAD };
  for (const k in r.mids) mids[k] = r.mids[k].map(pt => [pt[0] + WPAD, (r.h - pt[1]) + WPAD]);
  const places = ids.filter(id => nodes[id]).map(id => ({ key: id, skillId: id, boxId: null }));
  const stubs = [];
  places.forEach(p => {
    const hidden = hiddenPrereqsOf(p.skillId, idset);
    if (hidden.length) stubs.push({ key: p.key, skillId: p.skillId, boxId: null, hidden });
  });
  layout.tree = {
    nodes, mids, blobs: {}, places, stubs,
    w: Math.max((r.w || 0) + WPAD * 2, 200), h: Math.max((r.h || 0) + WPAD * 2, 120),
    layers: r.nl, crossings: r.crossings, layerOf: r.layerOf || {},
    edges: edges.map(([p, c]) => ({ from: p, to: c, fromKey: p, toKey: c })),
    useNested: false
  };
}

function boxPad(box) {
  if (box && (box.kind === 'course' || box.kind === 'textbook')) return 76;
  return 44;
}

function boxColorIndex(box) {
  if (box && box.color_index != null) return box.color_index;
  if (!box) return 1;
  if (box.id === 'ee105-ucb') return 41;
  if (box.id === 'me132') return 42;
  if (box.id === 'am08') return 43;
  let h = 0;
  for (let i = 0; i < box.id.length; i++) h = (h * 33 + box.id.charCodeAt(i)) >>> 0;
  return 44 + (h % 40);
}

function boxHue(box) { return Math.round((boxColorIndex(box) * 137.508) % 360); }
function boxStroke(box) { return 'hsl(' + boxHue(box) + ' 70% 36%)'; }
function boxFill(box) { return 'hsla(' + boxHue(box) + ' 85% 52% / 0.28)'; }

function isCourseLike(box) {
  return !!box && (box.kind === 'course' || box.kind === 'textbook');
}

function selectedCourseAncestor(boxId) {
  let cur = parentOfBox[boxId];
  const seen = new Set();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const box = boxById[cur];
    if (selectedBoxes.has(cur) && isCourseLike(box)) return cur;
    cur = parentOfBox[cur];
  }
  return null;
}

// The tile sits in the innermost selected band. A selected course that also
// has selected chapters is the container around those chapters, not a second tile.
function hostBandsFor(skillId) {
  if (!COLLECTIONS || !COLLECTIONS.boxes) return [];
  const ids = [];
  for (const box of COLLECTIONS.boxes) {
    if (!selectedBoxes.has(box.id) || !skillInBox(skillId, box.id)) continue;
    ids.push(box.id);
  }
  return ids.filter(id => !ids.some(other => isStrictDescendant(other, id)));
}

// Keep the ungrouped tree's row, and order each row to cut crossings.
function orderBandRows(ids) {
  const layerOf = (layout.tree && layout.tree.layerOf) || {};
  const treeNodes = (layout.tree && layout.tree.nodes) || {};
  const layer = id => layerOf[id] != null ? layerOf[id] : 0;
  const yOf = id => treeNodes[id] ? treeNodes[id].y : 0;
  const treeX = id => treeNodes[id] ? treeNodes[id].x : 0;
  if (!ids.length) return { nodes: {}, w: TW, minLayer: 0, maxLayer: 0, y0: 0, y1: TH };
  const idset = new Set(ids);
  const rows = new Map();
  ids.forEach(id => {
    const L = layer(id);
    if (!rows.has(L)) rows.set(L, []);
    rows.get(L).push(id);
  });
  const layers = [...rows.keys()].sort((a, b) => a - b);
  layers.forEach(L => rows.get(L).sort((a, b) => treeX(a) - treeX(b) || (a < b ? -1 : a > b ? 1 : 0)));
  const pos = {};
  const reindex = () => layers.forEach(L => rows.get(L).forEach((id, i) => { pos[id] = i; }));
  reindex();
  const preds = {}, succs = {};
  ids.forEach(id => { preds[id] = []; succs[id] = []; });
  allEdges.forEach(([p, c]) => {
    if (idset.has(p) && idset.has(c)) { preds[c].push(p); succs[p].push(c); }
  });
  const meanOf = list => {
    let n = 0, s = 0;
    list.forEach(id => { if (pos[id] != null) { s += pos[id]; n++; } });
    return n ? s / n : null;
  };
  const sortRow = (L, nb) => {
    const arr = rows.get(L);
    const keyed = arr.map((id, i) => {
      const m = meanOf(nb[id]);
      return { id, k: m == null ? pos[id] : m, i };
    });
    keyed.sort((a, b) => a.k - b.k || a.i - b.i);
    rows.set(L, keyed.map(e => e.id));
    reindex();
  };
  for (let it = 0; it < 8; it++) {
    const seq = it % 2 === 0 ? layers : [...layers].reverse();
    const nb = it % 2 === 0 ? preds : succs;
    seq.forEach(L => sortRow(L, nb));
  }
  const crosses = (a, b) => {
    let c = 0;
    [preds, succs].forEach(nb => {
      nb[a].forEach(pa => nb[b].forEach(pb => { if (pos[pa] > pos[pb]) c++; }));
    });
    return c;
  };
  for (let pass = 0; pass < 4; pass++) {
    layers.forEach(L => {
      const arr = rows.get(L);
      let moved = true, guard = 0;
      while (moved && guard++ < arr.length + 2) {
        moved = false;
        for (let i = 0; i < arr.length - 1; i++) {
          if (crosses(arr[i], arr[i + 1]) > crosses(arr[i + 1], arr[i])) {
            const tmp = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = tmp;
            pos[arr[i]] = i; pos[arr[i + 1]] = i + 1;
            moved = true;
          }
        }
      }
    });
  }
  const nodes = {};
  let width = 0, minY = Infinity, maxY = -Infinity;
  layers.forEach(L => {
    let x = 0;
    rows.get(L).forEach((id, i) => {
      if (i) x += GX;
      const y = yOf(id);
      nodes[id] = { x, y };
      if (y < minY) minY = y;
      if (y + TH > maxY) maxY = y + TH;
      x += TW;
    });
    if (x > width) width = x;
  });
  return { nodes, w: Math.max(width, TW), minLayer: layers[0], maxLayer: layers[layers.length - 1], y0: minY, y1: maxY };
}

// Sibling bands share a lane when their inclusive row spans are disjoint and
// the padded borders keep a gap. First-fit on the top edge minimizes width.
function spansClear(a, b) {
  const rowsDisjoint = a.maxLayer < b.minLayer || b.maxLayer < a.minLayer;
  const verticalGap = a.y1 + LANE_GAP_Y <= b.y0 || b.y1 + LANE_GAP_Y <= a.y0;
  return rowsDisjoint && verticalGap;
}

function packLanes(items) {
  const sorted = items.slice().sort((a, b) => a.y0 - b.y0 || a.y1 - b.y1 || a.seq - b.seq || String(a.key).localeCompare(String(b.key)));
  const lanes = [];
  sorted.forEach(item => {
    let lane = null;
    for (let i = 0; i < lanes.length; i++) {
      if (lanes[i].every(other => spansClear(other, item))) { lane = lanes[i]; break; }
    }
    if (!lane) { lane = []; lanes.push(lane); }
    lane.push(item);
    item.lane = lanes.indexOf(lane);
  });
  const laneW = lanes.map(lane => Math.max(...lane.map(it => it.w)));
  const laneX = [];
  laneW.forEach((w, i) => { laneX[i] = i ? laneX[i - 1] + laneW[i - 1] + LANE_GAP_X : 0; });
  items.forEach(it => { it.x = laneX[it.lane] || 0; });
}

function bandItem(key, leaf, pad, box, seq) {
  return {
    key, leaf, box, pad, seq,
    y0: leaf.y0 - pad, y1: leaf.y1 + pad, w: leaf.w + pad * 2,
    minLayer: leaf.minLayer, maxLayer: leaf.maxLayer
  };
}

function makeRegion(box, x, y, w, h, pad) {
  const points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  return {
    x, y, w, h, points, parts: [points.slice()],
    labelBox: { x, y, w, h },
    kind: box.kind || 'chapter', title: box.title || box.id, boxId: box.id,
    ch: boxColorIndex(box), pad
  };
}

// Courses sit side by side on the ungrouped rows. Selected chapters are
// sub-bands inside their course. A course with no selected chapter is one band.
function computeGroupedLayout() {
  const empty = { nodes: {}, mids: {}, blobs: {}, places: [], edges: [], stubs: [], w: 200, h: 120, useNested: false };
  const ids = visibleSkillIds();
  const visible = new Set(ids);
  if (!ids.length || !COLLECTIONS || !COLLECTIONS.boxes) { layout.grouped = empty; return; }
  const order = COLLECTIONS.boxes.map(b => b.id);
  const seqOf = id => {
    const i = order.indexOf(id);
    return i < 0 ? order.length + 1 : i;
  };
  const byHost = new Map();
  ids.forEach(sid => {
    hostBandsFor(sid).forEach(boxId => {
      if (!byHost.has(boxId)) byHost.set(boxId, []);
      const list = byHost.get(boxId);
      if (list.indexOf(sid) < 0) list.push(sid);
    });
  });
  const hosted = new Set();
  byHost.forEach(list => list.forEach(id => hosted.add(id)));
  const loose = ids.filter(id => !hosted.has(id));
  // Local only. A real collection id would be selectable by setScope, and the
  // empty-selection return above must not leave anything in boxById either.
  const OTHER = 'unboxed';
  const otherBox = { id: OTHER, title: 'Other skills', kind: 'chapter' };
  if (loose.length) byHost.set(OTHER, loose);
  if (!byHost.size) { layout.grouped = empty; return; }

  const chaptersOf = new Map();
  const topLeaves = [];
  [...byHost.keys()].sort((a, b) => seqOf(a) - seqOf(b) || a.localeCompare(b)).forEach(boxId => {
    if (boxId === OTHER) { topLeaves.push(boxId); return; }
    const box = boxById[boxId];
    const courseId = !isCourseLike(box) ? selectedCourseAncestor(boxId) : null;
    if (courseId) {
      if (!chaptersOf.has(courseId)) chaptersOf.set(courseId, []);
      chaptersOf.get(courseId).push(boxId);
      return;
    }
    topLeaves.push(boxId);
  });
  const directOf = new Map();
  const leafKeep = [];
  topLeaves.forEach(boxId => {
    if (chaptersOf.has(boxId)) directOf.set(boxId, byHost.get(boxId));
    else leafKeep.push(boxId);
  });

  const topItems = [];
  leafKeep.forEach(boxId => {
    const box = boxId === OTHER ? otherBox : boxById[boxId];
    const leaf = orderBandRows(byHost.get(boxId));
    topItems.push(bandItem(boxId, leaf, boxPad(box), box, seqOf(boxId)));
  });
  chaptersOf.forEach((chapterIds, courseId) => {
    const inner = [];
    chapterIds.forEach(chId => {
      const box = boxById[chId];
      inner.push(bandItem(chId, orderBandRows(byHost.get(chId)), boxPad(box), box, seqOf(chId)));
    });
    if (directOf.has(courseId)) {
      const pad = boxPad({ kind: 'chapter' });
      const item = bandItem(courseId + '\0skills', orderBandRows(directOf.get(courseId)), pad, null, seqOf(courseId));
      item.directCourse = courseId;
      inner.push(item);
    }
    packLanes(inner);
    let minY = Infinity, maxY = -Infinity, maxX = 0, minLayer = Infinity, maxLayer = -Infinity;
    inner.forEach(it => {
      if (it.y0 < minY) minY = it.y0;
      if (it.y1 > maxY) maxY = it.y1;
      if (it.x + it.w > maxX) maxX = it.x + it.w;
      if (it.minLayer < minLayer) minLayer = it.minLayer;
      if (it.maxLayer > maxLayer) maxLayer = it.maxLayer;
    });
    topItems.push({
      key: courseId, kind: 'container', box: boxById[courseId], inner,
      y0: minY - NEST_PAD, y1: maxY + NEST_PAD, w: maxX + NEST_PAD * 2,
      minLayer, maxLayer, seq: seqOf(courseId), outer: NEST_PAD
    });
  });
  packLanes(topItems);

  const nodes = {}, places = [], placesBySkill = {}, blobs = {};
  const placeLeaf = (item, blobLeft) => {
    if (item.box) {
      blobs[item.key] = makeRegion(item.box, blobLeft, item.y0, item.w, item.y1 - item.y0, item.pad);
    }
    const hostId = item.directCourse || item.box.id;
    const contentX = blobLeft + item.pad;
    Object.keys(item.leaf.nodes).forEach(sid => {
      const n = item.leaf.nodes[sid];
      const key = placeKey(sid, hostId);
      nodes[key] = { x: contentX + n.x, y: n.y };
      const place = { key, skillId: sid, boxId: hostId };
      places.push(place);
      (placesBySkill[sid] || (placesBySkill[sid] = [])).push(place);
    });
  };
  topItems.forEach(item => {
    if (item.kind === 'container') {
      blobs[item.key] = makeRegion(item.box, item.x, item.y0, item.w, item.y1 - item.y0, item.outer);
      item.inner.forEach(ch => placeLeaf(ch, item.x + item.outer + ch.x));
      return;
    }
    placeLeaf(item, item.x);
  });

  const follows = {};
  ids.forEach(sid => {
    if (!placesBySkill[sid]) return;
    (byId[sid].prereqs || []).forEach(pre => {
      if (!visible.has(pre)) return;
      (follows[pre] || (follows[pre] = [])).push(sid);
    });
  });
  // Display only, and only in this grouped layout. For a skill drawn in course
  // box C, a prerequisite is taken from a copy inside C when one exists. A copy
  // in another course is used only when C has no copy of that skill. Unlock,
  // planning, and the stored prerequisite list are left alone.
  const courseBoxOf = boxId => {
    if (!boxId || boxId === OTHER) return boxId || '';
    if (isCourseLike(boxById[boxId])) return boxId;
    return selectedCourseAncestor(boxId) || boxId;
  };
  const nearest = (skillId, boxId, fromKey) => {
    const list = placesBySkill[skillId] || [];
    if (!list.length) return null;
    const course = courseBoxOf(boxId);
    const local = list.filter(p => courseBoxOf(p.boxId) === course);
    const pool = local.length ? local : list;
    const same = pool.find(p => p.boxId === boxId);
    if (same) return same;
    const a = nodes[fromKey];
    if (!a) return pool[0];
    const ax = a.x + TW / 2, ay = a.y + TH / 2;
    let best = null, bestD = Infinity;
    pool.forEach(p => {
      const b = nodes[p.key];
      const d = (b.x + TW / 2 - ax) ** 2 + (b.y + TH / 2 - ay) ** 2;
      if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && (!best || p.key < best.key))) { bestD = d; best = p; }
    });
    return best;
  };
  const edges = [];
  const seen = new Set();
  const addEdge = (fromId, toId, fromKey, toKey) => {
    const mark = fromKey + '>' + toKey;
    if (seen.has(mark) || !nodes[fromKey] || !nodes[toKey]) return;
    seen.add(mark);
    edges.push({ from: fromId, to: toId, fromKey, toKey });
  };
  places.forEach(p => {
    (byId[p.skillId].prereqs || []).forEach(pre => {
      if (!visible.has(pre)) return;
      const src = nearest(pre, p.boxId, p.key);
      if (src) addEdge(pre, p.skillId, src.key, p.key);
    });
    (follows[p.skillId] || []).forEach(fid => {
      const dst = nearest(fid, p.boxId, p.key);
      if (!dst) return;
      const home = courseBoxOf(dst.boxId);
      const localCopy = (placesBySkill[p.skillId] || []).some(q => courseBoxOf(q.boxId) === home);
      if (localCopy && courseBoxOf(p.boxId) !== home) return;
      addEdge(p.skillId, fid, p.key, dst.key);
    });
  });

  const mids = {};
  const MARGIN = 40;

  const stubs = [];
  places.forEach(p => {
    const hidden = hiddenPrereqsOf(p.skillId, visible);
    if (hidden.length) stubs.push({ key: p.key, skillId: p.skillId, boxId: p.boxId, hidden });
  });

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (px, py, w, h) => {
    minX = Math.min(minX, px); minY = Math.min(minY, py);
    maxX = Math.max(maxX, px + w); maxY = Math.max(maxY, py + h);
  };
  Object.keys(nodes).forEach(k => { const n = nodes[k]; grow(n.x, n.y, TW, TH); });
  Object.keys(blobs).forEach(id => { const b = blobs[id]; grow(b.x, b.y, b.w, b.h); });
  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 200; maxY = 120; }
  const dx = MARGIN - minX, dy = MARGIN - minY;
  if (dx || dy) {
    Object.keys(nodes).forEach(k => { nodes[k].x += dx; nodes[k].y += dy; });
    Object.keys(blobs).forEach(id => {
      const b = blobs[id];
      const move = poly => poly.map(pt => [pt[0] + dx, pt[1] + dy]);
      b.x += dx; b.y += dy; b.points = move(b.points);
      if (b.parts) b.parts = b.parts.map(move);
      if (b.labelBox) { b.labelBox.x += dx; b.labelBox.y += dy; }
    });
    Object.keys(mids).forEach(k => { mids[k] = mids[k].map(pt => [pt[0] + dx, pt[1] + dy]); });
  }
  layout.grouped = {
    nodes, mids, blobs, places, edges, stubs,
    w: Math.max(maxX + dx + MARGIN, 200),
    h: Math.max(maxY + dy + MARGIN, 120),
    useNested: chaptersOf.size > 0
  };
}


function computeLayouts() { computeTreeLayout(); computeGroupedLayout() }

/* ====================== tree rendering ====================== */
let world, tv, edgesSvg, edgeHiSvg, edgeHiG, edgeHiMask, panel;
const panelOpen = () => panel && panel.classList.contains('open');
let view = { x: 20, y: 20, s: 1 }, selected = null, hoverId = null, quizOpen = false;
let quizEpoch = 0, treeDirty = false, treeFlushQueued = false, pendingPopId = null;
let layoutMode = 'tree', curPos = {}, morphRaf = 0;
const tileByKey = new Map();
let cloneHotKey = '';
const edgeByKey = new Map();
const parkedNodes = new Map();
let rowMode = 'methodical';
const filter = { playable: true, view: 'tree' };
let selectedBoxes = new Set();
let scopePanelOpen = false;
let regionsSvg = null;
let labelLayer = null;
let cloneLayer = null;
let stubLayer = null;
const edgeEls = [];
const drag = { on: false, moved: false, kind: '', sx: 0, sy: 0, vx: 0, vy: 0 };
const touchPts = new Map();
let pinch = null;
let treeOriginX = 0, treeOriginY = 0;
const curL = () => layout[layoutMode];
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

function getBoxSkills(boxId) {
  const box = boxById[boxId];
  if (!box) return [];
  return (box.skills || []).filter(id => byId[id]);
}

function getBoxDescendantSkills(boxId) {
  const box = boxById[boxId];
  if (!box) return [];
  const direct = (box.skills || []).filter(id => byId[id]);
  const childSkills = (box.children || []).flatMap(cid => getBoxDescendantSkills(cid));
  return [...new Set([...direct, ...childSkills])];
}
function courseFullyPlayable(boxId) {
  const ids = getBoxDescendantSkills(boxId);
  return ids.length > 0 && ids.every(isPlayable);
}

function skillInBox(skillId, boxId) {
  const boxes = skillToBoxes[skillId] || [];
  if (boxes.includes(boxId)) return true;
  const box = boxById[boxId];
  if (box && box.children) {
    return box.children.some(cid => skillInBox(skillId, cid));
  }
  return false;
}

function labelForTile(s, tile) {
  const boxId = tile && tile.dataset.box;
  if (boxId && boxById[boxId]) return boxById[boxId].title;
  return chapterLabel(s.id);
}

function tileTitle(s, tile) { return `${s.name} · ${labelForTile(s, tile)}` }

function buildTile(s, st, boxId) {
  const shimmerDelay = (Math.random() * 4 + 1).toFixed(2) + 's';
  const ci = (boxId && boxById[boxId] && boxById[boxId].color_index != null) ? boxById[boxId].color_index : getSkillColorIndex(s.id);
  const b = el('button', { class: 'tile' + (st ? ' st' : ''), 'data-id': s.id, style: colorVars(ci) + `;--shimmer-delay:${shimmerDelay}`, type: 'button', title: s.name },
    el('span', { class: 'fill' }), el('span', { class: 'nm name', text: s.name }),
    el('span', { class: 'meta sub' }, el('span', { class: 'pips', 'aria-hidden': 'true' }), el('span', { class: 'tl' }), el('span', { class: 'tag' })),
    el('span', { class: 'star', 'aria-hidden': 'true', text: '★' }),
    el('span', { class: 'extstar', 'aria-hidden': 'true', text: '☆' }),
    el('span', { class: 'light', 'aria-hidden': 'true' }, el('span', { class: 'light-dot' })));
  if (boxId) b.dataset.box = boxId;
  return b;
}

function allBoxIds() {
  return (COLLECTIONS && COLLECTIONS.boxes || []).map(b => b.id);
}
function selectionIsAll() {
  const ids = allBoxIds();
  return ids.length > 0 && ids.every(id => selectedBoxes.has(id));
}
function skillInSelection(id) {
  if (selectionIsAll()) return true;
  for (const boxId of selectedBoxes) if (skillInBox(id, boxId)) return true;
  return false;
}
function tileInScope(tile) { return skillInSelection(tile.dataset.id); }
function selectedInOrder() { return allBoxIds().filter(id => selectedBoxes.has(id)); }
function scopeForPlan() {
  if (!COLLECTIONS || !COLLECTIONS.boxes || !COLLECTIONS.boxes.length) return null;
  if (selectedBoxes.size === 0) return [];
  if (selectionIsAll()) return null;
  return selectedInOrder();
}
function refreshTile(b) {
  const id = b.dataset.id, s = byId[id], t = tierOf(id), soon = !isPlayable(id), ready = isReady(id);
  const st = b.classList.contains('st');
  const hot = cloneHotKey !== '' && (b.dataset.place || b.dataset.id) === cloneHotKey;
  const boxDimmed = !tileInScope(b);
  const lightMode = b.classList.contains('light-mode');
  const offscreen = b.classList.contains('offscreen');
  const benchCard = b.classList.contains('bench-card');
  b.className = 'tile' + (st ? ' st' : '') + ' t' + t + (soon ? ' soon' : '') + (ready ? ' ready' : '') + (selected === id ? ' sel' : '') + (boxDimmed ? ' boxdim' : '') + (lightMode ? ' light-mode' : '') + (hot ? ' clone-hot' : '') + (offscreen ? ' offscreen' : '') + (benchCard ? ' bench-card' : '');
  b.style.setProperty('--fill', FILL[t] + '%');
  b.querySelector('.tl').textContent = soon ? '' : TIERS[t];
  const tag = b.querySelector('.tag'); tag.textContent = soon ? 'SOON' : (ready ? 'READY' : ''); tag.style.display = (soon || ready) ? '' : 'none';
  const gaps = (!soon && t === 0 && !ready) ? prereqGaps(id).length : 0;
  const label = labelForTile(s, b);
  const state = soon ? 'Coming soon, no questions yet' : TIERS[t] + (ready ? ', ready to learn' : '');
  b.title = `${s.name} · ${label}` + (soon ? ' · coming soon' : ready ? ' · ready to learn' : gaps ? ` · recommended once prerequisites reach ${TIERS[READY_TIER]}` : '');
  b.setAttribute('aria-label', `${s.name}. ${label}. ${state}`);
  b.setAttribute('aria-pressed', selected === id ? 'true' : 'false');
  if (filter.playable && soon && !st) b.classList.add('dim');
}

function directD(A, B) {
  const ax = A.x + TW / 2, ay = A.y, bx = B.x + TW / 2, by = B.y + TH;
  if (by <= ay - 8) { const d = Math.max(30, (ay - by) * .5); return { d: `M${ax},${ay} C${ax},${ay - d} ${bx},${by + d} ${bx},${by}`, ex: bx, ey: by } }
  const right = B.x > A.x, sx = right ? A.x + TW : A.x, ex = right ? B.x : B.x + TW, sy = A.y + TH / 2, ey = B.y + TH / 2, d = Math.max(40, Math.abs(ex - sx) * .45);
  const dir = right ? 1 : -1;
  return { d: `M${sx},${sy} C${sx + dir * d},${sy} ${ex - dir * d},${ey} ${ex},${ey}`, ex, ey };
}

function routedD(e, L) {
  const fromKey = e.fromKey || e.from, toKey = e.toKey || e.to;
  const A = L.nodes[fromKey], B = L.nodes[toKey];
  if (!A || !B) return { d: '', ex: 0, ey: 0 };
  const mids = L.mids[fromKey + '>' + toKey];
  if (!mids) return directD(A, B);
  const pts = [[A.x + TW / 2, A.y], ...mids, [B.x + TW / 2, B.y + TH]];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], k = (b[1] - a[1]) * .5; d += ` C${a[0]},${a[1] + k} ${b[0]},${b[1] - k} ${b[0]},${b[1]}` }
  return { d, ex: B.x + TW / 2, ey: B.y + TH };
}

function setEdge(e, r) { e.path.setAttribute('d', r.d); e.dot.setAttribute('cx', r.ex); e.dot.setAttribute('cy', r.ey) }
function sizeWorld(L) {
  world.style.width = L.w + 'px'; world.style.height = L.h + 'px';
  edgesSvg.setAttribute('width', L.w); edgesSvg.setAttribute('height', L.h);
  if (regionsSvg) { regionsSvg.setAttribute('width', L.w); regionsSvg.setAttribute('height', L.h); }
}
function placeTiles(pos) {
  world.querySelectorAll('.tile').forEach(t => {
    const key = t.dataset.place || t.dataset.id;
    const p = pos[key];
    if (!p) return;
    t.style.left = p.x + 'px';
    t.style.top = p.y + 'px';
  });
  placeCloneChrome(pos);
}
function placeCloneChrome(pos) {
  world.querySelectorAll('.clone-tag, .need-stub').forEach(node => {
    const p = pos[node.dataset.place];
    if (!p) return;
    if (node.classList.contains('clone-tag')) {
      node.style.left = (p.x + TW - 28) + 'px';
      node.style.top = (p.y - 8) + 'px';
    } else {
      node.style.left = p.x + 'px';
      node.style.top = (p.y + TH + 4) + 'px';
    }
  });
  invalidateTileCull();
}

function stubLabel(hidden) {
  if (hidden.length === 1) {
    const name = (byId[hidden[0]] && byId[hidden[0]].name) || hidden[0];
    if (name.length <= 24) return 'needs ' + name;
    const cut = name.slice(0, 24);
    const sp = cut.lastIndexOf(' ');
    return 'needs ' + (sp > 10 ? cut.slice(0, sp) : cut.trim()) + '…';
  }
  return 'needs ' + hidden.length + ' more';
}

function closeCloneMenu() {
  if (!cloneLayer) return;
  const menu = cloneLayer.querySelector('.clone-menu');
  if (menu) menu.remove();
}

function openCloneMenu(skillId, fromKey) {
  if (!cloneLayer) return;
  const open = cloneLayer.querySelector('.clone-menu');
  if (open && open.dataset.from === fromKey) { open.remove(); return; }
  closeCloneMenu();
  const L = curL();
  const others = ((L && L.places) || []).filter(p => p.skillId === skillId && p.key !== fromKey);
  if (!others.length) return;
  const menu = el('div', { class: 'clone-menu', role: 'menu', 'data-from': fromKey });
  others.forEach(p => {
    const box = boxById[p.boxId];
    const label = (box && box.title) || p.boxId || 'Copy';
    const item = el('button', { type: 'button', class: 'clone-jump', role: 'menuitem', text: label });
    item.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      closeCloneMenu();
      focusPlace(p.key);
    });
    menu.append(item);
  });
  const n = (L.nodes && L.nodes[fromKey]) || curPos[fromKey];
  if (n) {
    menu.style.left = (n.x + TW - 8) + 'px';
    menu.style.top = (n.y + 16) + 'px';
  }
  cloneLayer.append(menu);
}

function syncCloneTags() {
  if (!cloneLayer) {
    cloneLayer = el('div', { id: 'cloneTags' });
    world.append(cloneLayer);
  }
  closeCloneMenu();
  cloneLayer.querySelectorAll('.clone-tag').forEach(n => n.remove());
  const L = curL();
  const places = (L && L.places) || [];
  const bySkill = {};
  places.forEach(p => { (bySkill[p.skillId] || (bySkill[p.skillId] = [])).push(p); });
  Object.keys(bySkill).forEach(sid => {
    const list = bySkill[sid];
    if (list.length < 2) return;
    const s = byId[sid];
    list.forEach(p => {
      const n = L.nodes[p.key];
      if (!n) return;
      if (!treeMountAll() && !(world && world.classList.contains('morphing')) && !tileByKey.has(p.key)) return;
      const btn = el('button', {
        type: 'button', class: 'clone-tag', 'data-place': p.key, 'data-id': sid,
        title: list.length + ' copies of this skill',
        'aria-label': (s ? s.name : sid) + ', ' + list.length + ' copies. Show the other copies.',
        text: '×' + list.length
      });
      btn.style.left = (n.x + TW - 28) + 'px';
      btn.style.top = (n.y - 8) + 'px';
      btn.addEventListener('pointerdown', e => e.stopPropagation());
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openCloneMenu(sid, p.key);
      });
      cloneLayer.append(btn);
    });
  });
}

function syncStubs() {
  if (!stubLayer) {
    stubLayer = el('div', { id: 'needStubs' });
    world.append(stubLayer);
  }
  stubLayer.innerHTML = '';
  const stubs = (curL() && curL().stubs) || [];
  stubs.forEach(st => {
    if (!treeMountAll() && !(world && world.classList.contains('morphing')) && !tileByKey.has(st.key)) return;
    const names = st.hidden.map(id => (byId[id] && byId[id].name) || id).join(', ');
    const n = curL().nodes[st.key];
    const node = el('div', {
      class: 'need-stub', 'data-place': st.key, 'data-id': st.skillId,
      text: stubLabel(st.hidden), title: 'Needs ' + names
    });
    if (n) {
      node.style.left = n.x + 'px';
      node.style.top = (n.y + TH + 4) + 'px';
    }
    stubLayer.append(node);
  });
}

function tilePos(tile) {
  const key = tile.dataset.place || tile.dataset.id;
  const p = curPos[key];
  if (p) return { x: p.x, y: p.y };
  const x = parseFloat(tile.style.left), y = parseFloat(tile.style.top);
  return { x: isFinite(x) ? x : 0, y: isFinite(y) ? y : 0 };
}

function applyTileColor(tile, skillId, boxId) {
  const box = boxId && boxById[boxId];
  const ci = (box && box.color_index != null) ? box.color_index : getSkillColorIndex(skillId);
  colorVars(ci).split(';').forEach(part => {
    const i = part.indexOf(':');
    if (i > 0) tile.style.setProperty(part.slice(0, i).trim(), part.slice(i + 1).trim());
  });
}

function retargetTile(tile, place, starts) {
  const oldKey = tile.dataset.place || tile.dataset.id;
  const pos = tilePos(tile);
  starts[place.key] = { x: pos.x, y: pos.y };
  tile.dataset.place = place.key;
  if (place.boxId) tile.dataset.box = place.boxId;
  else delete tile.dataset.box;
  if (oldKey !== place.key && tileByKey.get(oldKey) === tile) tileByKey.delete(oldKey);
  if (oldKey !== place.key && oldKey === cloneHotKey) tile.classList.remove('clone-hot');
  tileByKey.set(place.key, tile);
  if (oldKey !== place.key) applyTileColor(tile, place.skillId, place.boxId);
}

// Reuse one DOM tile per skill so a group toggle animates from the old
// position and keeps the focused or hovered node. Extra clones are new tiles
// that start at the nearest old position of that skill.
function syncTiles() {
  if (ginkgoOwnsTree()) return {};
  const places = (curL() && curL().places) || [];
  const L = curL();
  const existing = [...world.querySelectorAll('.tile:not(.st)')];
  const active = document.activeElement;
  const hovered = existing.filter(t => t.matches(':hover'));
  const bySkill = {};
  existing.forEach(t => { (bySkill[t.dataset.id] || (bySkill[t.dataset.id] = [])).push(t); });
  const groups = {};
  places.forEach(p => { (groups[p.skillId] || (groups[p.skillId] = [])).push(p); });
  const starts = {};
  const claimed = new Set();
  const placed = new Set();
  const destOf = key => (L && L.nodes && L.nodes[key]) || { x: 0, y: 0 };
  const claim = (tile, place) => {
    claimed.add(tile);
    placed.add(place.key);
    retargetTile(tile, place, starts);
  };
  Object.keys(groups).forEach(sid => {
    const need = groups[sid];
    const tiles = bySkill[sid] || [];
    const nearestPlace = tile => {
      const pos = tilePos(tile);
      let best = null, bestD = Infinity;
      need.forEach(p => {
        if (placed.has(p.key)) return;
        const dest = destOf(p.key);
        const d = (pos.x - dest.x) ** 2 + (pos.y - dest.y) ** 2;
        if (!best || d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && p.key < best.key)) { best = p; bestD = d; }
      });
      return best;
    };
    tiles.filter(t => t === active || hovered.indexOf(t) >= 0).forEach(t => {
      if (claimed.has(t)) return;
      const place = nearestPlace(t);
      if (place) claim(t, place);
    });
    need.forEach(p => {
      if (placed.has(p.key)) return;
      const tile = tiles.find(t => !claimed.has(t) && (t.dataset.place || t.dataset.id) === p.key);
      if (tile) claim(tile, p);
    });
    let guard = tiles.length + 1;
    while (guard-- > 0) {
      const left = need.filter(p => !placed.has(p.key));
      const free = tiles.filter(t => !claimed.has(t));
      if (!left.length || !free.length) break;
      let bestT = null, bestP = null, bestD = Infinity, bestK = '';
      free.forEach(t => {
        const pos = tilePos(t);
        const oldKey = t.dataset.place || t.dataset.id;
        left.forEach(p => {
          const dest = destOf(p.key);
          const d = (pos.x - dest.x) ** 2 + (pos.y - dest.y) ** 2;
          if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && (oldKey < bestK || (oldKey === bestK && (!bestP || p.key < bestP.key))))) {
            bestD = d; bestT = t; bestP = p; bestK = oldKey;
          }
        });
      });
      if (!bestT || !bestP) break;
      claim(bestT, bestP);
    }
  });
  existing.forEach(t => {
    if (claimed.has(t)) return;
    const key = t.dataset.place || t.dataset.id;
    if (tileByKey.get(key) === t) tileByKey.delete(key);
    t.remove();
  });
  places.forEach(p => {
    if (placed.has(p.key)) return;
    if (!treeMountAll()) return;
    const s = byId[p.skillId];
    if (!s) return;
    const tile = buildTile(s, false, p.boxId);
    tile.dataset.place = p.key;
    if (lightsMode) tile.classList.add('light-mode');
    world.append(tile);
    tileByKey.set(p.key, tile);
    const dest = destOf(p.key);
    let best = null, bestD = Infinity;
    Object.keys(starts).forEach(k => {
      if (skillIdOf(k) !== p.skillId) return;
      const pos = starts[k];
      const d = (pos.x - dest.x) ** 2 + (pos.y - dest.y) ** 2;
      if (!best || d < bestD) { best = pos; bestD = d; }
    });
    if (best) starts[p.key] = { x: best.x, y: best.y };
  });
  if (active && active.classList && active.classList.contains('tile') && !active.isConnected) {
    const hit = nodeFor(active.dataset.id);
    const tile = hit && [...world.querySelectorAll('#world .tile')].find(t => (t.dataset.place || t.dataset.id) === hit.key);
    if (tile) tile.focus({ preventScroll: true });
  }
  world.querySelectorAll('.tile:not(.st)').forEach(refreshTile);
  syncStubs();
  syncCloneTags();
  if (labelLayer) world.append(labelLayer);
  if (stubLayer) world.append(stubLayer);
  if (cloneLayer) world.append(cloneLayer);
  invalidateTileCull();
  return starts;
}

function syncEdges() {
  if (ginkgoOwnsTree()) { edgeEls.length = 0; return; }
  dropAllEdges();
  const list = (curL() && curL().edges) || [];
  if (treeMountAll()) list.forEach(e => mountEdgeRecord(e, curL()));
  else virtualizeEdges(cameraNow());
  edgeEls.length = 0;
  edgeByKey.forEach(rec => edgeEls.push(rec));
}

function rectsOverlap(a, b, gap) {
  gap = gap || 0;
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

function regionLabelText(box) {
  if (!box) return '';
  const title = box.title || box.id;
  return title.length > 42 ? title.slice(0, 41) + '…' : title;
}

function ensureRegionLayers() {
  const NS = 'http://www.w3.org/2000/svg';
  if (!regionsSvg) {
    regionsSvg = document.createElementNS(NS, 'svg');
    regionsSvg.id = 'regions';
    regionsSvg.setAttribute('aria-hidden', 'true');
    world.insertBefore(regionsSvg, edgesSvg);
  }
  if (!labelLayer) {
    labelLayer = el('div', { id: 'regionLabels' });
    world.append(labelLayer);
  }
}

function regionBox(id) {
  if (boxById[id]) return boxById[id];
  const b = layout.grouped && layout.grouped.blobs && layout.grouped.blobs[id];
  if (b && b.title) return { id: id, title: b.title, kind: b.kind || 'chapter' };
  return null;
}

function updateBlobsDOM() {
  ensureRegionLayers();
  while (regionsSvg.firstChild) regionsSvg.removeChild(regionsSvg.firstChild);
  labelLayer.innerHTML = '';
  const G = layout.grouped;
  if (!G) return;
  const NS = 'http://www.w3.org/2000/svg';
  regionsSvg.setAttribute('width', G.w);
  regionsSvg.setAttribute('height', G.h);
  const order = Object.keys(G.blobs).sort((a, b) => {
    const rank = k => (k === 'course' || k === 'textbook') ? 0 : 1;
    return rank(G.blobs[a].kind) - rank(G.blobs[b].kind) || (G.blobs[b].w * G.blobs[b].h) - (G.blobs[a].w * G.blobs[a].h);
  });
  const polyPoints = pts => pts.map(pt => pt[0].toFixed(1) + ',' + pt[1].toFixed(1)).join(' ');
  order.forEach(id => {
    const b = G.blobs[id];
    const box = regionBox(id);
    const parts = b.parts && b.parts.length ? b.parts : [b.points];
    parts.forEach(pts => {
      const poly = document.createElementNS(NS, 'polygon');
      poly.setAttribute('class', 'blob on ' + (b.kind || 'chapter'));
      poly.setAttribute('data-box', id);
      poly.setAttribute('points', polyPoints(pts));
      poly.setAttribute('fill', boxFill(box));
      poly.setAttribute('stroke', boxStroke(box));
      poly.setAttribute('stroke-width', (b.kind === 'course' || b.kind === 'textbook') ? '3.5' : '2.25');
      poly.setAttribute('stroke-linejoin', 'round');
      regionsSvg.append(poly);
    });
  });
  const tileRects = Object.values(G.nodes).map(n => ({ x: n.x, y: n.y, w: n.w || TW, h: n.h || TH }));
  const cloneCount = {};
  (G.places || []).forEach(p => { cloneCount[p.skillId] = (cloneCount[p.skillId] || 0) + 1; });
  (G.places || []).forEach(p => {
    if ((cloneCount[p.skillId] || 0) < 2) return;
    const n = G.nodes[p.key];
    if (n) tileRects.push({ x: n.x + TW - 30, y: n.y - 10, w: 34, h: 18 });
  });
  (G.stubs || []).forEach(st => {
    const n = G.nodes[st.key];
    if (n) tileRects.push({ x: n.x, y: n.y + TH + 2, w: 132, h: 16 });
  });
  const labels = order.map(id => {
    const box = regionBox(id);
    const node = el('div', { class: 'region-label', 'data-box': id, title: box ? box.title : id, text: regionLabelText(box) });
    node.style.position = 'absolute';
    node.style.whiteSpace = 'nowrap';
    node.style.color = boxStroke(box);
    node.style.borderColor = boxStroke(box);
    labelLayer.append(node);
    return { id, node, w: Math.max(node.offsetWidth, 8), h: Math.max(node.offsetHeight, 8), bbox: G.blobs[id] };
  });
  const placed = [];
  const fits = r => r.x >= 2 && r.y >= 2 && r.x + r.w < G.w + 240 && !tileRects.some(o => rectsOverlap(r, o, 4)) && !placed.some(o => rectsOverlap(r, o, 4));
  labels.sort((a, b) => (b.bbox.w * b.bbox.h) - (a.bbox.w * a.bbox.h));
  labels.forEach(lab => {
    const b = lab.bbox.labelBox || lab.bbox;
    const candidates = [
      { x: b.x + 8, y: b.y + 4 },
      { x: b.x + 8 + lab.w + 10, y: b.y + 4 },
      { x: b.x + Math.max(8, (b.w - lab.w) / 2), y: b.y + 4 },
      { x: Math.max(2, b.x + b.w - lab.w - 8), y: b.y + 4 },
      { x: b.x + 8, y: b.y + Math.max(4, b.h - lab.h - 6) },
      { x: b.x + b.w + 10, y: b.y + 4 },
      { x: b.x - lab.w - 10, y: b.y + 4 }
    ];
    let chosen = null;
    for (const c of candidates) {
      const r = { x: c.x, y: c.y, w: lab.w, h: lab.h };
      if (fits(r)) { chosen = r; break; }
    }
    if (!chosen) {
      const cx = b.x + 8, cy = b.y + 4;
      outer: for (let rad = 1; rad <= 120; rad++) {
        for (let k = 0; k < 18; k++) {
          const ang = (k / 18) * Math.PI * 2 + rad * 0.35;
          const r = { x: cx + Math.cos(ang) * rad * 18, y: cy + Math.sin(ang) * rad * 14, w: lab.w, h: lab.h };
          if (fits(r)) { chosen = r; break outer; }
        }
      }
    }
    if (!chosen) {
      const right = Math.max(G.w, ...tileRects.map(t => t.x + t.w), 0) + 24;
      let y = 8;
      placed.forEach(r => { if (r.x + r.w > right - 8) y = Math.max(y, r.y + r.h + 6); });
      chosen = { x: right, y, w: lab.w, h: lab.h };
    }
    lab.node.style.left = chosen.x + 'px';
    lab.node.style.top = chosen.y + 'px';
    placed.push(chosen);
  });
  let maxX = G.w, maxY = G.h, minX = 0, minY = 0;
  placed.forEach(r => { maxX = Math.max(maxX, r.x + r.w + 16); maxY = Math.max(maxY, r.y + r.h + 16); minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); });
  if (minX < 0 || minY < 0) {
    const dx = minX < 0 ? -minX + 8 : 0, dy = minY < 0 ? -minY + 8 : 0;
    Object.values(G.nodes).forEach(n => { n.x += dx; n.y += dy; });
    Object.values(G.blobs).forEach(b => {
      b.x += dx; b.y += dy;
      const move = poly => poly.map(pt => [pt[0] + dx, pt[1] + dy]);
      b.points = move(b.points);
      if (b.parts) b.parts = b.parts.map(move);
      if (b.labelBox) { b.labelBox.x += dx; b.labelBox.y += dy; }
    });
    if (G.mids) Object.keys(G.mids).forEach(k => { G.mids[k] = G.mids[k].map(pt => [pt[0] + dx, pt[1] + dy]); });
    placed.forEach(r => { r.x += dx; r.y += dy; });
    labels.forEach(lab => { lab.node.style.left = (parseFloat(lab.node.style.left) + dx) + 'px'; lab.node.style.top = (parseFloat(lab.node.style.top) + dy) + 'px'; });
    order.forEach(id => {
      const b = G.blobs[id];
      if (!b) return;
      const parts = b.parts && b.parts.length ? b.parts : [b.points];
      const polys = [...regionsSvg.querySelectorAll('[data-box="' + CSS.escape(id) + '"]')];
      polys.forEach((poly, i) => {
        const pts = parts[i] || b.points;
        if (pts) poly.setAttribute('points', pts.map(pt => pt[0].toFixed(1) + ',' + pt[1].toFixed(1)).join(' '));
      });
    });
    maxX += dx; maxY += dy;
  }
  if (maxX > G.w || maxY > G.h) { G.w = maxX; G.h = maxY; }
  regionsSvg.setAttribute('width', G.w);
  regionsSvg.setAttribute('height', G.h);
  world.append(labelLayer);
}

function buildTree() {
  computeLayouts();
  updateBlobsDOM();
}

/* Chapters whose skills are on the tree. A chapter outside the active scope
   stays out, including one that shares a skill with a highlighted course.
   Playable only drops a chapter when every visible skill in it is still coming soon. */
function legendTopicIds() {
  const visible = new Set(visibleSkillIds());
  const keep = new Set();
  if (!visible.size) return keep;
  allChapterBoxes().forEach(ch => {
    if (!gridBoxInFocus(ch.id)) return;
    const skills = ch.skills || [];
    for (let i = 0; i < skills.length; i++) {
      const id = skills[i];
      if (!visible.has(id)) continue;
      if (filter.playable && !isPlayable(id)) continue;
      keep.add(ch.id);
      break;
    }
  });
  return keep;
}
function legendBuild() {
  const lg = $('chLegend');
  if (!lg) return;
  const open = lg.open;
  const keep = legendTopicIds();
  lg.innerHTML = '';
  lg.append(el('summary', {}, 'Topic colors'));
  const box = el('div', { class: 'lgrid' });
  allChapterBoxes().forEach(ch => {
    if (!keep.has(ch.id)) return;
    box.append(el('button', {
      class: 'lg' + (selectedBoxes.has(ch.id) ? ' on' : ''), type: 'button', style: colorVars(ch.color_index || 1), title: ch.title, 'data-box': ch.id,
      onclick: () => {
        const next = new Set(selectedBoxes);
        if (next.has(ch.id)) next.delete(ch.id); else next.add(ch.id);
        setScope([...next]);
      }
    }, el('i'), el('span', { text: ch.title })));
  });
  lg.append(box);
  lg.open = open;
}

const MORPH_MS = 600;
function treeWorldBounds() {
  const L = curL();
  const nodes = (L && L.nodes) || {};
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, any = false;
  for (const key in nodes) {
    const n = nodes[key];
    if (!n || typeof n.x !== 'number' || !isFinite(n.x) || typeof n.y !== 'number' || !isFinite(n.y)) continue;
    const w = typeof n.w === 'number' && isFinite(n.w) ? n.w : TW;
    const h = typeof n.h === 'number' && isFinite(n.h) ? n.h : TH;
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + w > maxX) maxX = n.x + w;
    if (n.y + h > maxY) maxY = n.y + h;
    any = true;
  }
  return any ? { minX, minY, maxX, maxY } : null;
}

// The expanded tree box keeps intersecting the viewport. A second call is a no-op.
function clampPan() {
  if (!tv || tv.hidden) return;
  const b = treeWorldBounds();
  if (!b) return;
  const s = view.s > 0 && isFinite(view.s) ? view.s : 1;
  const vw = tv.clientWidth, vh = tv.clientHeight;
  if (vw < 2 || vh < 2) return;
  const left = b.minX - TW, right = b.maxX + TW, top = b.minY - TH, bottom = b.maxY + TH;
  const minX = -right * s, maxX = vw - left * s;
  const minY = -bottom * s, maxY = vh - top * s;
  if (view.x < minX) view.x = minX;
  else if (view.x > maxX) view.x = maxX;
  if (view.y < minY) view.y = minY;
  else if (view.y > maxY) view.y = maxY;
}

function groundCam() {
  if (worldCameraMoving() || viewAnimating()) {
    const cam = cameraNow();
    return { x: cam.tx, y: cam.ty, s: cam.s };
  }
  return view;
}

function placeGround() {
  if (!tv || !window.SkillgroveSky) return;
  // Ginkgo anchors the same strip to the trunk. The classic path below
  // stays on the lowest skill and must not inherit a camera transform.
  if (ginkgoOwnsTree()) {
    if (window.GinkgoLive && window.GinkgoLive.placeGround) window.GinkgoLive.placeGround();
    return;
  }
  let el = document.getElementById('skyGround');
  if (!el) {
    el = document.createElement('div');
    el.id = 'skyGround';
    el.setAttribute('aria-hidden', 'true');
  }
  if (el.parentNode !== tv) tv.insertBefore(el, tv.firstChild);
  else if (tv.firstChild !== el) tv.insertBefore(el, tv.firstChild);
  const L = curL();
  const box = window.SkillgroveSky.groundBox((L && L.nodes) || {}, TW, TH);
  const vh = tv.clientHeight;
  el.style.transform = '';
  if (!box || tv.hidden || vh < 2) { el.hidden = true; return; }
  const cam = groundCam();
  const screenY = window.SkillgroveSky.groundScreenY(box.top, cam.y, cam.s);
  const top = Math.max(0, Math.min(vh, screenY));
  const height = Math.max(0, vh - top);
  el.hidden = height < 1;
  el.style.left = '0px';
  el.style.width = '100%';
  el.style.top = top + 'px';
  el.style.height = height + 'px';
  // The old strip was 4 world px, scaled with the tree. 0 hides the line when the horizon is off screen.
  const line = screenY >= 0 && screenY < vh ? (4 * cam.s) : 0;
  el.style.setProperty('--ground-line-h', line + 'px');
}

function syncViewport() {
  const x = view.x, y = view.y;
  clampPan();
  if (world && (view.x !== x || view.y !== y)) {
    world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
  }
  placeGround();
}

function showLayout(mode, animated) {
  if (ginkgoOwnsTree()) {
    layoutMode = mode;
    if (tv) tv.dataset.mode = mode;
    return;
  }
  cancelAnimationFrame(morphRaf);
  layoutMode = mode;
  const starts = syncTiles() || {};
  const panX = view.x, panY = view.y;
  clampPan();
  if (world && (view.x !== panX || view.y !== panY)) {
    world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
  }
  placeGround();
  syncEdges();
  const L = layout[mode];
  const tiles = [...world.querySelectorAll('.tile:not(.st)')];
  const keys = tiles.map(t => t.dataset.place || t.dataset.id);
  const from = {};
  keys.forEach(key => { from[key] = starts[key] || L.nodes[key] || { x: 0, y: 0 }; });
  tv.dataset.mode = mode; world.dataset.layout = mode;
  sizeWorld(L);
  const btn = $('btnGroup'); btn.setAttribute('aria-pressed', String(mode === 'grouped'));
  btn.querySelector('.t').textContent = mode === 'grouped' ? 'Ungroup' : 'Group by course';
  btn.title = mode === 'grouped' ? 'Back to one prerequisite tree of the selected skills' : 'Draw courses side by side, with chapters nested inside';
  const drawEdges = (useRouted) => {
    edgeEls.forEach(e => {
      const fromKey = e.fromKey || e.from, toKey = e.toKey || e.to;
      const from = useRouted ? L.nodes[fromKey] : (curPos[fromKey] || L.nodes[fromKey]);
      const to = useRouted ? L.nodes[toKey] : (curPos[toKey] || L.nodes[toKey]);
      if (from && to) setEdge(e, useRouted ? routedD(e, L) : directD(from, to));
    });
  };
  const finish = () => {
    const nodes = L.nodes || {};
    Object.keys(nodes).forEach(key => {
      const pos = nodes[key];
      if (pos) curPos[key] = { x: pos.x, y: pos.y };
    });
    Object.keys(curPos).forEach(key => { if (!nodes[key]) delete curPos[key]; });
    placeTiles(curPos);
    drawEdges(true);
    edgesSvg.classList.remove('morph'); world.classList.remove('morphing'); world.dataset.morphing = '0';
    applyBoxFilter();
    placeGround();
    refreshEdgeHi();
    syncCanvasPicture();
    // Positions just changed. A card that was culled can now sit in the
    // viewport; drop the class in this turn so it is not invisible for a frame.
    revealCulled();
    scheduleTreeCull();
  };
  if (!animated || reducedMotion()) { finish(); return }
  // Tiles that will not animate must not keep the previous mode's coordinates.
  // Virtualization treats curPos as current and would cull the new spot.
  const moving = new Set(keys);
  const nodes = L.nodes || {};
  Object.keys(nodes).forEach(key => {
    if (moving.has(key)) return;
    const pos = nodes[key];
    if (pos) curPos[key] = { x: pos.x, y: pos.y };
  });
  Object.keys(curPos).forEach(key => { if (!nodes[key]) delete curPos[key]; });
  // Cards move on their own during a morph. Mount the whole graph for the
  // ease, then the settle cull drops everything outside the viewport again.
  if (!treeMountAll()) { mountAllTreeNodes(); syncStubs(); syncCloneTags(); }
  revealCulled();
  world.classList.add('morphing'); world.dataset.morphing = '1'; edgesSvg.classList.add('morph');
  syncCanvasPicture();
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / MORPH_MS), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    keys.forEach(key => {
      const a = from[key], b = L.nodes[key];
      if (a && b) curPos[key] = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    });
    placeTiles(curPos);
    drawEdges(false);
    refreshEdgeHi();
    if (k < 1) morphRaf = requestAnimationFrame(step); else finish();
  };
  morphRaf = requestAnimationFrame(step);
}

function applyBoxFilter() {
  document.querySelectorAll('#world .tile').forEach(t => t.classList.toggle('boxdim', !tileInScope(t)));
}

function knownGroupCourses(raw) {
  return raw === true || raw === false ? raw : null;
}
function knownPlayableOnly(raw) {
  return raw === true || raw === false ? raw : null;
}
function applyPlayablePref() {
  const synced = knownPlayableOnly(progress && progress.playableOnly);
  filter.playable = synced == null ? true : synced;
}
function syncPlayableControl() {
  const chk = $('onlyPlay');
  if (chk) chk.checked = !!filter.playable;
}
function setPlayablePref(on) {
  on = !!on;
  filter.playable = on;
  if (progress.playableOnly !== on) {
    progress.playableOnly = on;
    saveProgress();
  }
  syncPlayableControl();
  legendBuild();
  refreshAll();
}
function readLayoutMirror() {
  try {
    const saved = localStorage.getItem(LAYKEY);
    return saved === 'tree' || saved === 'grouped' ? saved : null;
  } catch (e) { return null; }
}
function writeLayoutMirror(mode) {
  try {
    if (localStorage.getItem(LAYKEY) !== mode) localStorage.setItem(LAYKEY, mode);
  } catch (e) { }
}
function resolvedLayoutMode() {
  // A synced true/false wins. The older layout key applies only when progress
  // has no flag. A fresh profile stays ungrouped, and that default is not saved.
  const synced = knownGroupCourses(progress && progress.groupCourses);
  if (synced === true) return 'grouped';
  if (synced === false) return 'tree';
  return readLayoutMirror() || 'tree';
}
function applySavedLayout(animated) {
  const mode = resolvedLayoutMode();
  if (knownGroupCourses(progress && progress.groupCourses) != null) writeLayoutMirror(mode);
  showLayout(mode, !!animated);
}
function toggleGroup() {
  const mode = layoutMode === 'tree' ? 'grouped' : 'tree';
  const on = mode === 'grouped';
  if (progress.groupCourses !== on) {
    progress.groupCourses = on;
    saveProgress();
  }
  writeLayoutMirror(mode);
  showLayout(mode, true);
  if (selected && nodeFor(selected)) focusTile(selected); else goFit();
}

function syncRowButtons() {
  const b = $('rowBalanced'), a = $('rowAdventurous'), m = $('rowMethodical');
  if (b) b.setAttribute('aria-pressed', String(rowMode === 'balanced'));
  if (a) a.setAttribute('aria-pressed', String(rowMode === 'adventurous'));
  if (m) m.setAttribute('aria-pressed', String(rowMode === 'methodical'));
}
function knownRowMode(mode) {
  if (mode === 'structured') return 'balanced';
  if (mode === 'balanced' || mode === 'adventurous' || mode === 'methodical') return mode;
  return '';
}
function setRowMode(mode, animated) {
  mode = knownRowMode(mode) || 'methodical';
  const changed = mode !== rowMode;
  rowMode = mode;
  writeUi({ rows: mode });
  syncRowButtons();
  if (!changed) return;
  buildTree();
  showLayout(layoutMode, !!animated);
}

function highlightId() { return lightsMode ? null : (hoverId || selected) }

let edgeHiFollow = 0;

// #world.anim eases style.transform for 450ms. The specified matrix jumps to the
// destination on the first frame, so the overlay has to be mapped from a card's
// on-screen box (the value the CSS transition is actually painting).
function worldView() {
  const origin = tv.getBoundingClientRect();
    const tiles = world.querySelectorAll('.tile');
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (tile.classList.contains('offscreen') || tile.matches(':hover')) continue;
    const wx = parseFloat(tile.style.left), wy = parseFloat(tile.style.top);
    const lw = tile.offsetWidth, lh = tile.offsetHeight;
    if (!isFinite(wx) || !isFinite(wy) || lw < 1 || lh < 1) continue;
    if (getComputedStyle(tile).transform !== 'none') continue;
    const r = tile.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const s = r.width / lw;
    return { s, x: (r.left - origin.left) - wx * s, y: (r.top - origin.top) - wy * s };
  }
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/.exec(world.style.transform || '');
  if (!m) return { x: view.x, y: view.y, s: view.s };
  return { x: parseFloat(m[1]), y: parseFloat(m[2]), s: parseFloat(m[3]) };
}

let worldAnimLive = false;

function worldTransformAnim() {
  // getAnimations walks every shimmer on the tree. Startup never starts the
  // world transform, so skip the walk until animateView arms one.
  if (!worldAnimLive || !world || typeof world.getAnimations !== 'function') return false;
  const anims = world.getAnimations();
  for (let i = 0; i < anims.length; i++) {
    const a = anims[i];
    if (!a.effect || a.effect.target !== world) continue;
    if (a.playState === 'finished' || a.playState === 'idle') continue;
    if (a.transitionProperty === 'transform') return true;
  }
  if (!world.classList.contains('anim')) worldAnimLive = false;
  return false;
}

function viewAnimating() {
  // Follow the transition itself. .anim is removed on a 500ms timer, which can
  // be before the transform ease has landed (and a paused transition outlives
  // the class), so the class alone is not the end of the move.
  if (worldTransformAnim()) return true;
  if (!world.classList.contains('anim')) return false;
  const d = getComputedStyle(world).transitionDuration || '';
  return d.split(',').some(part => parseFloat(part) > 0);
}

function followEdgeHi() {
  if (quizOpen) { treeDirty = true; return; }
  if (edgeHiFollow || !viewAnimating()) return;
  const step = () => {
    edgeHiFollow = 0;
    if (quizOpen) { treeDirty = true; return; }
    if (!viewAnimating()) { refreshEdgeHi(); return; }
    const id = highlightId();
    if (!id) {
      if (edgeHiG && (edgeHiG.childNodes.length || (edgeHiMask && edgeHiMask.childNodes.length))) drawEdgeHi(null);
    } else drawEdgeHi(id);
    if (viewAnimating()) edgeHiFollow = requestAnimationFrame(step);
  };
  edgeHiFollow = requestAnimationFrame(step);
}

function mapPath(d, s, tx, ty) {
  let i = 0;
  const nums = d.match(/-?\d*\.?\d+/g) || [];
  return d.replace(/-?\d*\.?\d+/g, () => {
    const n = parseFloat(nums[i]);
    const v = i % 2 === 0 ? n * s + tx : n * s + ty;
    i++;
    return (Math.round(v * 100) / 100).toString();
  });
}

// A <base href> makes url(#id) miss the mask, so the reference is this document's
// own URL. Focus links rewrite that URL with replaceState; a baked copy then
// points at the previous address and the mask stops punching out the cards.
function syncEdgeHiMask() {
  if (!edgeHiG) return;
  const maskUrl = new URL(location.href);
  maskUrl.hash = 'edgeHiMask';
  const next = 'url("' + maskUrl.href + '")';
  if (edgeHiG.getAttribute('mask') !== next) edgeHiG.setAttribute('mask', next);
}

function setupEdgeHi() {
  const NS = 'http://www.w3.org/2000/svg';
  edgeHiSvg = $('edgeHi');
  if (!edgeHiSvg) return;
  const defs = document.createElementNS(NS, 'defs');
  edgeHiMask = document.createElementNS(NS, 'mask');
  edgeHiMask.id = 'edgeHiMask';
  edgeHiMask.setAttribute('maskUnits', 'userSpaceOnUse');
  edgeHiMask.setAttribute('maskContentUnits', 'userSpaceOnUse');
  defs.append(edgeHiMask);
  edgeHiG = document.createElementNS(NS, 'g');
  syncEdgeHiMask();
  edgeHiSvg.append(defs, edgeHiG);
  if (!history.replaceState.edgeHiBound) {
    const orig = history.replaceState.bind(history);
    const wrapped = function() {
      const ret = orig.apply(this, arguments);
      syncEdgeHiMask();
      return ret;
    };
    wrapped.edgeHiBound = true;
    history.replaceState = wrapped;
  }
  window.addEventListener('popstate', syncEdgeHiMask);
  world.addEventListener('transitionend', e => {
    if (gestureHot()) { scheduleGestureView.edgeDirty = true; return; }
    if (e.target === world && e.propertyName === 'transform') { refreshEdgeHi(); return; }
    if (e.propertyName !== 'transform' && e.propertyName !== 'box-shadow') return;
    if (!e.target.classList || !e.target.classList.contains('tile')) return;
    if (e.target.classList.contains('offscreen')) return;
    if (highlightId()) drawEdgeHi(highlightId());
  });
}

function drawEdgeHi(id) {
  if (quizOpen) { treeDirty = true; return; }
  if (!edgeHiG) return;
  syncEdgeHiMask();
  const NS = 'http://www.w3.org/2000/svg';
  const w = tv.clientWidth, h = tv.clientHeight;
  edgeHiSvg.setAttribute('width', w);
  edgeHiSvg.setAttribute('height', h);
  edgeHiSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  edgeHiMask.replaceChildren();
  edgeHiG.replaceChildren();
  if (!id || w < 2 || h < 2) return;
  const sheet = document.createElementNS(NS, 'rect');
  sheet.setAttribute('x', '0'); sheet.setAttribute('y', '0');
  sheet.setAttribute('width', w); sheet.setAttribute('height', h);
  sheet.setAttribute('fill', 'white');
  edgeHiMask.append(sheet);
  const origin = tv.getBoundingClientRect();
  const holes = [];
  const measure = (el, pad) => {
    if (el.classList && el.classList.contains('offscreen') && !el.matches(':hover,:focus,:focus-visible')) return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    holes.push({ x: r.x - origin.x - pad, y: r.y - origin.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 });
  };
  world.querySelectorAll('.tile').forEach(t => measure(t, 1));
  if (labelLayer && getComputedStyle(labelLayer).visibility !== 'hidden')
    labelLayer.querySelectorAll('.region-label').forEach(el => measure(el, 1));
  for (let i = 0; i < holes.length; i++) {
    const h = holes[i];
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', h.x.toFixed(2));
    rect.setAttribute('y', h.y.toFixed(2));
    rect.setAttribute('width', h.w.toFixed(2));
    rect.setAttribute('height', h.h.toFixed(2));
    rect.setAttribute('fill', 'black');
    edgeHiMask.append(rect);
  }
  const v = worldView();
  const sw = (3 * v.s).toFixed(2);
  const rr = (3.2 * v.s).toFixed(2);
  edgeEls.forEach(e => {
    if (e.path.classList.contains('collapsed-hide')) return;
    const kind = e.to === id ? 'in' : e.from === id ? 'out' : '';
    if (!kind) return;
    const d = e.path.getAttribute('d');
    if (!d) return;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', mapPath(d, v.s, v.x, v.y));
    path.setAttribute('class', kind);
    path.setAttribute('stroke-width', sw);
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', (parseFloat(e.dot.getAttribute('cx')) * v.s + v.x).toFixed(2));
    dot.setAttribute('cy', (parseFloat(e.dot.getAttribute('cy')) * v.s + v.y).toFixed(2));
    dot.setAttribute('r', rr);
    dot.setAttribute('class', kind);
    edgeHiG.append(path, dot);
  });
}

function refreshEdgeHi() {
  if (quizOpen) { treeDirty = true; return; }
  const id = highlightId();
  if (!id) {
    if (edgeHiG && (edgeHiG.childNodes.length || (edgeHiMask && edgeHiMask.childNodes.length))) drawEdgeHi(null);
  } else drawEdgeHi(id);
  // Home, focus, and group-fit interpolate #world for 450ms. One snapshot leaves
  // the strokes at the destination and the mask holes on the old cards.
  followEdgeHi();
}

function applyEdgeHighlight() {
  if (quizOpen) { treeDirty = true; return; }
  if (gestureHot()) { scheduleGestureView.edgeDirty = true; return; }
  // #world is one scaled composited layer. Toggling #edges.active and painting
  // stroke / stroke-width / opacity on its paths invalidates that whole layer.
  // The paint clip is larger than the tree and grows as 1/scale, so Chrome
  // drops the layer and the tree flashes. Lights mode draws nothing. Zoomed in,
  // the connected edges go on #edgeHi (a screen-sized overlay) and the base
  // strokes stay as they are. Scope dimming still toggles .fdim, and only when
  // that bit actually changes.
  const id = highlightId();
  const scopeOn = selectedBoxes.size > 0 && !selectionIsAll();
  edgeEls.forEach(e => {
    const fd = scopeOn && !skillInSelection(e.from) && !skillInSelection(e.to);
    if (e.path.classList.contains('fdim') !== fd) e.path.classList.toggle('fdim', fd);
    if (e.dot.classList.contains('fdim') !== fd) e.dot.classList.toggle('fdim', fd);
  });
  drawEdgeHi(id);
  followEdgeHi();
}

const MINS = .1;
const LIGHTS_THRESHOLD = 0.38;
const CANVAS_DPR_CAP = 1.5;
/* Layout px per screen px. 12 is above 1/MINS so normal zoom is unclamped,
   and a scale below the minimum cannot inflate the dot without bound. */
const LIGHT_INV_MAX = 12;
let lightsMode = false;
/* Fit/Home start a transform transition and would also restyle every tile
   into lights mode in that same frame. Chrome then leaves the transition
   pending (currentTime stays 0), so the zoom never moves. Hold the class
   change until the transition ends. */
let lightsHold = false;

/* On-screen radius relative to the old constant 14px dot.
   Half at min zoom, full size at twice min zoom and above. */
function lightDotFactor(scale) {
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return Math.min(1, Math.max(0.5, s / (2 * MINS)));
}

function lightInvZoom(scale) {
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return Math.min(LIGHT_INV_MAX, Math.max(1, lightDotFactor(s) / s)).toFixed(3);
}

function applyLightInv(scale) {
  const inv = lightInvZoom(scale);
  if (syncLightInv.cur === inv || !tv) return;
  syncLightInv.cur = inv;
  tv.style.setProperty('--light-inv', inv);
}

/* Wheel zoom calls applyView every frame. Writing --light-inv in that same
   turn re-rasters the scaled world (the paint clip grows as 1/scale). A quiet
   change waits until the next task. A burst waits until the zoom settles. */
function syncLightInv(immediate) {
  if (!tv) return;
  const now = Date.now();
  const quiet = !syncLightInv.hold || now - syncLightInv.hold > 120;
  syncLightInv.hold = now;
  clearTimeout(syncLightInv.t);
  const target = lightInvZoom(view.s);
  /* Below twice min zoom the inverse is constant, so one write lets the
     world transform shrink the dots for the rest of the gesture. */
  const enterPlateau = target === (1 / (2 * MINS)).toFixed(3) && syncLightInv.cur !== target;
  const wait = (immediate || quiet || enterPlateau) ? 0 : 90;
  const step = () => {
    syncLightInv.t = null;
    if (view.s >= LIGHTS_THRESHOLD) return;
    // Fit and Home set the destination scale while the transform is still
    // easing. Sizing for that destination makes the dots balloon, then shrink.
    if (world.classList.contains('anim')) {
      syncLightInv.t = setTimeout(step, 80);
      return;
    }
    applyLightInv(view.s);
  };
  syncLightInv.t = setTimeout(step, wait);
}

function markInteracting(ms) {
  if (!tv) return;
  const hold = ms == null ? 180 : ms;
  if (!tv.classList.contains('interacting')) tv.classList.add('interacting');
  const until = Date.now() + hold;
  if (!markInteracting.until || until > markInteracting.until) markInteracting.until = until;
  clearTimeout(markInteracting.t);
  const end = () => {
    if (!tv) return;
    if (drag.on) { markInteracting.until = Date.now() + 180; markInteracting.t = setTimeout(end, 180); return; }
    const wait = markInteracting.until - Date.now();
    if (wait > 0) { markInteracting.t = setTimeout(end, wait); return; }
    tv.classList.remove('interacting');
    scheduleTreeCanvas();
  };
  markInteracting.t = setTimeout(end, Math.max(0, markInteracting.until - Date.now()));
}

function scheduleInteract() {
  if (scheduleInteract.queued) return;
  scheduleInteract.queued = true;
  requestAnimationFrame(() => {
    scheduleInteract.queued = false;
    // After the transform is committed, so the class change does not share a
    // style pass with the world transition and stall its first frame.
    markInteracting(world && world.classList.contains('anim') ? 560 : 180);
  });
}

let treeCanvas = null;
let treeCanvasStats = { dots: 0, edges: 0, regions: 0, twinkle: false, paints: 0 };
let canvasGeom = null;
let canvasGeomGen = 0;
const TREE_CELL = 240;

function ensureTreeCanvas() {
  if (treeCanvas || !tv) return treeCanvas;
  treeCanvas = document.createElement('canvas');
  treeCanvas.id = 'treeCanvas';
  treeCanvas.setAttribute('aria-hidden', 'true');
  tv.insertBefore(treeCanvas, world);
  return treeCanvas;
}

function treeItems(L) {
  const cell = TREE_CELL;
  const cols = Object.create(null);
  const places = (L && L.places) || [];
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const n = L.nodes[p.key];
    if (!n) continue;
    const item = {
      id: p.skillId,
      x: n.x + (n.w || TW) / 2,
      y: n.y + (n.h || TH) / 2,
      tier: tierOf(p.skillId),
      dim: !skillInSelection(p.skillId)
    };
    const k = Math.floor(item.x / cell) + ',' + Math.floor(item.y / cell);
    (cols[k] || (cols[k] = [])).push(item);
  }
  return { cell, cols };
}

function queryTreeCells(index, x0, y0, x1, y1) {
  const cell = index.cell;
  const out = [];
  const c0 = Math.floor(x0 / cell), c1 = Math.floor(x1 / cell);
  const r0 = Math.floor(y0 / cell), r1 = Math.floor(y1 / cell);
  for (let cy = r0; cy <= r1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      const bucket = index.cols[cx + ',' + cy];
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const it = bucket[i];
        if (it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1) out.push(it);
      }
    }
  }
  return out;
}

function knownNightMode(raw) {
  return raw === 'auto' || raw === 'light' || raw === 'dark' ? raw : null;
}
function skyNightUI() {
  return document.documentElement.classList.contains('night-ui');
}
function lightenHex(hex) {
  return '#' + hex2rgb(hex).map(v => Math.round(v + (255 - v) * 0.62).toString(16).padStart(2, '0')).join('');
}
function edgeColorVar(id) {
  const hex = chColor(getSkillColorIndex(id));
  return skyNightUI() ? lightenHex(hex) : hex;
}
function applyEdgeColors() {
  edgeEls.forEach(e => e.path.style.setProperty('--edge', edgeColorVar(e.to)));
}
function nightEdgeColor(id) {
  const c = hex2rgb(chColor(getSkillColorIndex(id)));
  return 'rgba(' + c.map(v => Math.round(v + (255 - v) * 0.62)).join(',') + ',.82)';
}
function syncSkyBodies() {
  // The classic tree shows the sun and moon only in the zoomed-out lights
  // view. Ginkgo shows them whenever its tree is on screen.
  const treeOn = filter.view === 'tree' && tv && tv.isConnected && !tv.hidden;
  const on = ginkgoOwnsTree() ? !!treeOn : !!(lightsMode && treeOn);
  document.documentElement.classList.toggle('sky-bodies', on);
}
function syncNightControl() {
  const mode = knownNightMode(progress.nightMode) || 'auto';
  const sel = $('nightMode');
  if (sel && sel.value !== mode) sel.value = mode;
  if (window.SkillgroveSky) window.SkillgroveSky.setPref(mode);
}
function setNightPref(mode) {
  const next = knownNightMode(mode) || 'auto';
  progress.nightMode = next;
  saveProgress();
  syncNightControl();
}
const MUSIC_VOLUME_DEFAULT = 0.7;
function knownMusicOn(raw) {
  return raw === true || raw === false ? raw : null;
}
function knownMusicVolume(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return Math.round(n * 1000) / 1000;
}
function musicPrefOn() {
  // A missing value means the student never chose. That defaults to on.
  // An explicit false stays off across reload and sync.
  return progress.musicOn !== false;
}
function musicVolume() {
  const v = knownMusicVolume(progress.musicVolume);
  return v == null ? MUSIC_VOLUME_DEFAULT : v;
}
function musicLabel(on) { return on ? 'Music on' : 'Music off'; }
function syncMusicControls() {
  const on = musicPrefOn();
  const label = musicLabel(on);
  document.querySelectorAll('.music-toggle').forEach(b => {
    b.textContent = label;
    b.setAttribute('aria-pressed', String(on));
    b.title = label;
  });
  const shown = String(Math.round(musicVolume() * 100));
  document.querySelectorAll('input.music-volume').forEach(input => {
    if (input !== document.activeElement) input.value = shown;
  });
}
function musicSkyAmount() {
  const Sky = window.SkillgroveSky;
  if (!Sky || typeof Sky.skyAt !== 'function' || typeof Sky.skyDecor !== 'function') return 0;
  const date = new Date();
  const lon = typeof Sky.longitudeFromOffset === 'function' ? Sky.longitudeFromOffset(date.getTimezoneOffset()) : 0;
  const sky = Sky.skyAt(date, Sky.LAT, lon);
  const decor = Sky.skyDecor(sky.phase, sky.alt);
  const full = Sky.skyDecor('night', -90);
  const top = full && full.starOpacity > 0 ? full.starOpacity : 1;
  const n = ((decor && decor.starOpacity) || 0) / top;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}
function applyMusicTransport(fromGesture) {
  const Music = window.SkillgroveMusic;
  if (!Music) return;
  Music.setVolume(musicVolume());
  Music.setMuted(!soundPrefOn());
  if (musicPrefOn()) Music.start(!!fromGesture);
  else Music.stop();
}
function installMusic() {
  const Music = window.SkillgroveMusic;
  if (!Music || installMusic.done) return;
  installMusic.done = true;
  Music.bind({
    context: () => ensureAudio(),
    master: () => ensureAudio.master,
    sky: musicSkyAmount
  });
  applyMusicTransport(false);
}
function setMusicPref(on) {
  progress.musicOn = !!on;
  saveProgress();
  syncMusicControls();
  applyMusicTransport(true);
}
function setMusicVolume(v) {
  const next = knownMusicVolume(v);
  if (next == null) return;
  progress.musicVolume = next;
  saveProgress();
  if (window.SkillgroveMusic) window.SkillgroveMusic.setVolume(next);
  syncMusicControls();
}
function musicControls(quiz) {
  const on = musicPrefOn();
  const btn = el('button', {
    type: 'button',
    class: 'btn small music-toggle',
    id: quiz ? 'quizMusicToggle' : 'musicToggle',
    'aria-pressed': String(on),
    title: musicLabel(on),
    onclick: () => setMusicPref(!musicPrefOn())
  }, musicLabel(on));
  const vol = el('input', {
    type: 'range',
    class: 'music-volume',
    id: quiz ? 'quizMusicVolume' : 'musicVolume',
    min: '0',
    max: '100',
    step: '1',
    value: String(Math.round(musicVolume() * 100)),
    'aria-label': 'Music volume'
  });
  vol.addEventListener('input', () => setMusicVolume(Number(vol.value) / 100));
  return el('span', { class: 'music-pref' }, btn, el('label', { class: 'sky-pref' }, 'Volume', vol));
}
function canvasDotColor(id, tier) {
  if (tier <= 0) return '#9ca3af';
  const base = chColor(getSkillColorIndex(id));
  if (tier >= 4) return base;
  const c = hex2rgb(base);
  const mix = tier === 1 ? 0.42 : tier === 2 ? 0.72 : 1;
  const g = [156, 163, 175];
  return 'rgb(' + Math.round(c[0] * mix + g[0] * (1 - mix)) + ',' + Math.round(c[1] * mix + g[1] * (1 - mix)) + ',' + Math.round(c[2] * mix + g[2] * (1 - mix)) + ')';
}

function canvasMotionOn() {
  if (document.hidden) return false;
  if (tv && tv.classList.contains('interacting')) return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function paintCanvas(scene) {
  const canvas = ensureTreeCanvas();
  if (!canvas || !tv) return { dots: 0, edges: 0, regions: 0 };
  const dpr = Math.min(window.devicePixelRatio || 1, CANVAS_DPR_CAP);
  const w = tv.clientWidth, h = tv.clientHeight;
  if (w < 2 || h < 2) return treeCanvasStats;
  const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  canvas.style.display = scene.show ? 'block' : 'none';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!scene.show) {
    treeCanvasStats = { dots: 0, edges: 0, regions: 0, twinkle: false, paints: (treeCanvasStats.paints || 0) + 1 };
    return treeCanvasStats;
  }
  const s = scene.s, tx = scene.tx, ty = scene.ty;
  const margin = 96 / Math.max(s, 0.02);
  const x0 = (0 - tx) / s - margin, y0 = (0 - ty) / s - margin;
  const x1 = (w - tx) / s + margin, y1 = (h - ty) / s + margin;
  let regions = 0;
  const blobs = scene.blobs || [];
  ctx.lineJoin = 'round';
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const bw = (b.x2 != null) ? b.x2 : (b.x + b.w);
    const bh = (b.y2 != null) ? b.y2 : (b.y + b.h);
    if (b.x > x1 || bw < x0 || b.y > y1 || bh < y0) continue;
    const parts = b.parts && b.parts.length ? b.parts : [b.points];
    ctx.beginPath();
    for (let p = 0; p < parts.length; p++) {
      const pts = parts[p];
      if (!pts || !pts.length) continue;
      ctx.moveTo(pts[0][0] * s + tx, pts[0][1] * s + ty);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0] * s + tx, pts[k][1] * s + ty);
      ctx.closePath();
    }
    ctx.fillStyle = b.fill || 'rgba(108,92,231,.18)';
    ctx.strokeStyle = b.stroke || 'rgba(70,60,160,.7)';
    ctx.lineWidth = (b.kind === 'course' || b.kind === 'textbook' ? 3.5 : 2.25) * s;
    ctx.fill();
    ctx.stroke();
    regions++;
  }
  let edges = 0;
  const edgeList = scene.edges || [];
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  for (let i = 0; i < edgeList.length; i++) {
    const e = edgeList[i];
    if (Math.max(e.x0, e.x1) < x0 || Math.min(e.x0, e.x1) > x1 || Math.max(e.y0, e.y1) < y0 || Math.min(e.y0, e.y1) > y1) continue;
    ctx.beginPath();
    ctx.moveTo(e.x0 * s + tx, e.y0 * s + ty);
    ctx.lineTo(e.x1 * s + tx, e.y1 * s + ty);
    ctx.strokeStyle = e.color || 'rgba(80,90,120,.35)';
    ctx.stroke();
    edges++;
  }
  const radius = 7 * lightDotFactor(s);
  const dots = scene.index ? queryTreeCells(scene.index, x0, y0, x1, y1) : [];
  const grouped = Object.create(null);
  // Full alpha. A sine pulse on mastered dots was an idle animation frame.
  const night = skyNightUI();
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i];
    const sx = d.x * s + tx, sy = d.y * s + ty;
    if (sx < -radius || sy < -radius || sx > w + radius || sy > h + radius) continue;
    let color = d.color || canvasDotColor(d.id, d.tier);
    if (d.dim) color = night ? '#d5dce8' : '#c5cad3';
    (grouped[color] || (grouped[color] = [])).push(sx, sy);
  }
  const keys = Object.keys(grouped);
  let drawn = 0;
  ctx.globalAlpha = 1;
  for (let k = 0; k < keys.length; k++) {
    const arr = grouped[keys[k]];
    ctx.fillStyle = keys[k];
    ctx.beginPath();
    for (let i = 0; i < arr.length; i += 2) {
      ctx.moveTo(arr[i] + radius, arr[i + 1]);
      ctx.arc(arr[i], arr[i + 1], radius, 0, 6.283185307179586);
      drawn++;
    }
    ctx.fill();
    ctx.lineWidth = Math.max(1, radius * 0.22);
    ctx.strokeStyle = night ? 'rgba(255,255,255,.92)' : 'rgba(20,24,36,.75)';
    ctx.stroke();
  }
  treeCanvasStats = { dots: drawn, edges, regions, twinkle: !!scene.twinkle && drawn > 0, paints: (treeCanvasStats.paints || 0) + 1 };
  return treeCanvasStats;
}

function canvasGeometry() {
  const L = curL();
  const night = skyNightUI();
  if (canvasGeom && canvasGeom.L === L && canvasGeom.night === night && canvasGeom.gen === canvasGeomGen) return canvasGeom;
  const blobs = [];
  const edges = [];
  if (L && L.blobs) {
    const ids = Object.keys(L.blobs);
    for (let i = 0; i < ids.length; i++) {
      const b = L.blobs[ids[i]];
      const box = regionBox(ids[i]);
      blobs.push({
        x: b.x, y: b.y, w: b.w, h: b.h, kind: b.kind,
        parts: b.parts && b.parts.length ? b.parts : [b.points],
        fill: boxFill(box), stroke: boxStroke(box)
      });
    }
  }
  const list = L ? (L.edges || []) : [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const A = L.nodes[e.fromKey || e.from], B = L.nodes[e.toKey || e.to];
    if (!A || !B) continue;
    edges.push({
      x0: A.x + (A.w || TW) / 2, y0: A.y + (A.h || TH) / 2,
      x1: B.x + (B.w || TW) / 2, y1: B.y + (B.h || TH) / 2,
      color: night ? nightEdgeColor(e.to) : rgba(chColor(getSkillColorIndex(e.to)), 0.35)
    });
  }
  canvasGeom = {
    L, night, gen: canvasGeomGen,
    index: L ? treeItems(L) : { cell: TREE_CELL, cols: {} },
    edges, blobs
  };
  return canvasGeom;
}
function canvasScene(twinkle) {
  const g = canvasGeometry();
  return {
    show: true, s: view.s, tx: view.x, ty: view.y, twinkle,
    index: g.index, edges: g.edges, blobs: g.blobs
  };
}

function worldCameraMoving() {
  return !!(world && (world.classList.contains('anim') || world.classList.contains('preanim')));
}

function canvasPicture() {
  if (!lightsMode || !world || !tv || tv.hidden) return false;
  // Layout morphs move each card, which this canvas does not sample.
  // A Fit/Home camera move stays on the canvas: dropping canvas-on in the
  // same turn as the world transform restyles every tile and stalls it.
  if (world.classList.contains('morphing')) return false;
  return true;
}

function readWorldCamera() {
  if (worldCameraMoving()) {
    const raw = getComputedStyle(world).transform;
    if (raw && raw !== 'none') {
      const m = new DOMMatrix(raw);
      if (m.a > 0) return { s: m.a, tx: m.e, ty: m.f };
    }
  }
  return { s: view.s, tx: view.x, ty: view.y };
}

function syncCanvasPicture() {
  if (!tv) return;
  const on = canvasPicture();
  const was = tv.classList.contains('canvas-on');
  if (document.hidden && on) {
    scheduleTreeCanvas.deferred = true;
    return;
  }
  if (document.hidden) scheduleTreeCanvas.deferred = true;
  if (on) {
    paintCanvas(canvasScene(canvasMotionOn()));
    if (!was) tv.classList.add('canvas-on');
  } else if (was) {
    stopCanvasFollow();
    tv.classList.add('canvas-handoff');
    tv.classList.remove('canvas-on');
    if (treeCanvas) treeCanvas.style.display = 'none';
    requestAnimationFrame(() => { if (tv) tv.classList.remove('canvas-handoff'); });
  }
}

function stopCanvasFollow() {
  if (followCanvasCamera.frame) cancelAnimationFrame(followCanvasCamera.frame);
  followCanvasCamera.frame = 0;
  followCanvasCamera.on = false;
}
function followCanvasCamera() {
  if (followCanvasCamera.on) return;
  if (document.hidden) {
    scheduleTreeCanvas.deferred = true;
    return;
  }
  followCanvasCamera.on = true;
  const step = () => {
    followCanvasCamera.frame = 0;
    if (document.hidden || !tv || !tv.classList.contains('canvas-on') || !canvasPicture() || !worldCameraMoving()) {
      followCanvasCamera.on = false;
      if (document.hidden) scheduleTreeCanvas.deferred = true;
      else if (canvasPicture()) scheduleTreeCanvas();
      return;
    }
    const cam = readWorldCamera();
    const scene = canvasScene(false);
    scene.s = cam.s;
    scene.tx = cam.tx;
    scene.ty = cam.ty;
    paintCanvas(scene);
    followCanvasCamera.frame = requestAnimationFrame(step);
  };
  followCanvasCamera.frame = requestAnimationFrame(step);
}

function presentCanvas() {
  if (!tv) return;
  const on = canvasPicture();
  const was = tv.classList.contains('canvas-on');
  if (worldCameraMoving() && was && on) {
    followCanvasCamera();
    return;
  }
  if (on !== was) syncCanvasPicture();
  else scheduleTreeCanvas();
}

function scheduleTreeCanvas() {
  if (ginkgoOwnsTree()) return;
  if (document.hidden) {
    scheduleTreeCanvas.deferred = true;
    return;
  }
  if (scheduleTreeCanvas.queued) return;
  scheduleTreeCanvas.queued = true;
  scheduleTreeCanvas.frame = requestAnimationFrame(() => {
    scheduleTreeCanvas.queued = false;
    scheduleTreeCanvas.frame = 0;
    if (document.hidden) {
      scheduleTreeCanvas.deferred = true;
      return;
    }
    if (worldCameraMoving() && tv && tv.classList.contains('canvas-on') && canvasPicture()) {
      followCanvasCamera();
      return;
    }
    syncCanvasPicture();
  });
}
function onCanvasVisibility() {
  if (document.hidden) {
    if (scheduleTreeCanvas.frame) cancelAnimationFrame(scheduleTreeCanvas.frame);
    scheduleTreeCanvas.frame = 0;
    scheduleTreeCanvas.queued = false;
    stopCanvasFollow();
    scheduleTreeCanvas.deferred = true;
    return;
  }
  if (tv && tv.classList.contains('canvas-handoff') && !canvasPicture()) {
    tv.classList.remove('canvas-handoff');
  }
  if (scheduleTreeCanvas.deferred || canvasPicture()) {
    scheduleTreeCanvas.deferred = false;
    scheduleTreeCanvas();
  }
}

function benchCanvas(count) {
  return new Promise(resolve => {
    ensureTreeCanvas();
    const colsN = Math.ceil(Math.sqrt(count));
    const gap = 560;
    const index = { cell: TREE_CELL, cols: Object.create(null) };
    const items = [];
    for (let i = 0; i < count; i++) {
      const item = {
        id: 'bench-' + i,
        x: (i % colsN) * gap + 24,
        y: Math.floor(i / colsN) * gap + 24,
        tier: i % 5,
        dim: false,
        color: i % 5 === 4 ? '#6c5ce7' : '#9ca3af'
      };
      items.push(item);
      const k = Math.floor(item.x / TREE_CELL) + ',' + Math.floor(item.y / TREE_CELL);
      (index.cols[k] || (index.cols[k] = [])).push(item);
    }
    const edges = [];
    for (let i = colsN; i < count; i++) {
      edges.push({ x0: items[i - colsN].x, y0: items[i - colsN].y, x1: items[i].x, y1: items[i].y, color: 'rgba(108,92,231,.35)' });
    }
    const worldW = colsN * gap, worldH = Math.ceil(count / colsN) * gap;
    const blobs = [{ x: 0, y: 0, w: worldW, h: worldH, kind: 'course', parts: [[[0, 0], [worldW, 0], [worldW, worldH], [0, worldH]]], fill: 'rgba(108,92,231,.18)', stroke: 'rgba(70,60,160,.7)' }];
    const frames = [];
    let step = 0;
    const steps = 24;
    let midDots = 0;
    let prev = performance.now();
    const tick = now => {
      const dt = now - prev;
      prev = now;
      if (step) frames.push(dt);
      const span = Math.max(worldW * 0.1 - (tv ? tv.clientWidth : 800), 200);
      const pan = (step / steps) * span;
      const stats = paintCanvas({
        show: true, s: 0.1, tx: 60 - pan, ty: 36, twinkle: false,
        index, edges, blobs
      });
      if (step === Math.floor(steps / 2)) midDots = stats.dots;
      step++;
      if (step <= steps) requestAnimationFrame(tick);
      else {
        frames.sort((a, b) => a - b);
        const median = frames.length ? frames[Math.floor(frames.length / 2)] : 0;
        scheduleTreeCanvas();
        resolve({
          count,
          median,
          p95: frames.length ? frames[Math.min(frames.length - 1, Math.floor(frames.length * 0.95))] : 0,
          max: frames.length ? frames[frames.length - 1] : 0,
          midDots
        });
      }
    };
    requestAnimationFrame(tick);
  });
}

let tileCullIndex = null;
const edgeBoxCache = new WeakMap();

function invalidateTileCull() { tileCullIndex = null; }

const snapTiles = new Set();

function revealCulled() {
  if (world) world.querySelectorAll('.tile.offscreen').forEach(snapShowTile);
  if (edgesSvg) edgesSvg.querySelectorAll('.offscreen').forEach(el => el.classList.remove('offscreen'));
  flushSnapped();
}

/* box-shadow is on the tile transition list. Removing .offscreen and the
   forced shadow in one style change animates every card that comes back,
   which keeps shadows moving across the cards that never left. Hold the
   transition off for one layout, then restore it in the same turn. */
function snapShowTile(el) {
  el.style.transition = 'none';
  el.classList.remove('offscreen');
  snapTiles.add(el);
}

function flushSnapped() {
  if (!snapTiles.size) return;
  if (world) void world.offsetWidth;
  snapTiles.forEach(el => { if (el.style.transition === 'none') el.style.transition = ''; });
  snapTiles.clear();
}

function ensureTileCullIndex() {
  if (tileCullIndex) return tileCullIndex;
  const cols = Object.create(null);
  const list = [];
  const tiles = world.querySelectorAll('.tile:not(.st):not(.bench-card)');
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const key = tile.dataset.place || tile.dataset.id;
    const p = key && curPos[key];
    const styledL = parseFloat(tile.style.left), styledT = parseFloat(tile.style.top);
    const left = isFinite(styledL) ? styledL : (p ? p.x : 0);
    const top = isFinite(styledT) ? styledT : (p ? p.y : 0);
    const w = TW, h = TH;
    const x = left + w / 2;
    const y = top + h / 2;
    const item = { el: tile, x, y, l: x - w / 2, t: y - h / 2, w, h };
    list.push(item);
    const k = Math.floor(x / TREE_CELL) + ',' + Math.floor(y / TREE_CELL);
    (cols[k] || (cols[k] = [])).push(item);
  }
  tileCullIndex = { cell: TREE_CELL, cols, list };
  return tileCullIndex;
}

function parseCamera(raw) {
  if (!raw || raw === 'none') return null;
  try {
    const m = new DOMMatrix(raw);
    if (m.a > 0 && isFinite(m.e) && isFinite(m.f)) return { s: m.a, tx: m.e, ty: m.f };
  } catch (e) { }
  const legacy = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/.exec(raw);
  if (legacy) return { s: parseFloat(legacy[3]), tx: parseFloat(legacy[1]), ty: parseFloat(legacy[2]) };
  return null;
}

function cameraNow() {
  if (world && (worldCameraMoving() || viewAnimating())) {
    const moving = parseCamera(getComputedStyle(world).transform);
    if (moving) return moving;
  }
  if (world) {
    const inline = parseCamera(world.style.transform);
    if (inline) return inline;
  }
  return { s: view.s, tx: view.x, ty: view.y };
}

function pathBounds(el) {
  const d = el.getAttribute('d');
  if (!d) {
    const cx = parseFloat(el.getAttribute('cx')), cy = parseFloat(el.getAttribute('cy'));
    if (!isFinite(cx) || !isFinite(cy)) return null;
    const r = parseFloat(el.getAttribute('r')) || 0;
    return { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
  }
  const prev = edgeBoxCache.get(el);
  if (prev && prev.d === d) return prev.box;
  const nums = d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  let box = null;
  if (nums && nums.length >= 2) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = parseFloat(nums[i]), y = parseFloat(nums[i + 1]);
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
    box = { x0, y0, x1, y1 };
  }
  edgeBoxCache.set(el, { d, box });
  return box;
}

function setOffscreen(el, off) {
  if (el.classList.contains('offscreen') === off) return;
  if (!off && el.classList.contains('tile')) snapShowTile(el);
  else el.classList.toggle('offscreen', off);
}

/* Zoomed-in cards and strokes outside the viewport (plus a margin) skip
   paint. The grid is the same 240px index the lights canvas uses. The work
   runs in one rAF per pan or zoom, not on the pointer event itself. */
function treeMountAll() {
  return window.__skillgroveMountAll === true;
}
function nodeById(id) {
  const live = document.getElementById(id);
  if (live) return live;
  for (const node of parkedNodes.keys()) if (node.id === id) return node;
  return null;
}
function fieldTyping(node) {
  if (!node || !node.tagName) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!node.isContentEditable;
}
function bindTileEvents() {
  if (bindTileEvents.done) return;
  bindTileEvents.done = true;
  const tileOf = e => e.target && e.target.closest && e.target.closest('.tile');
  document.addEventListener('click', e => {
    const b = tileOf(e);
    if (!b || b.classList.contains('bench-card')) return;
    if (drag.moved && b.closest('#world')) return;
    selectSkill(b.dataset.id);
  });
  document.addEventListener('pointerover', e => {
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    const from = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.tile');
    if (from === b) return;
    hoverId = b.dataset.id;
    if (b.classList.contains('offscreen')) b.classList.remove('offscreen');
    applyEdgeHighlight();
  });
  document.addEventListener('pointerout', e => {
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.tile');
    if (to === b) return;
    if (hoverId === b.dataset.id) { hoverId = null; applyEdgeHighlight(); }
  });
  document.addEventListener('focusin', e => {
    if (fieldTyping(e.target)) document.body.classList.add('field-focus');
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    hoverId = b.dataset.id;
    if (b.classList.contains('offscreen')) b.classList.remove('offscreen');
    applyEdgeHighlight();
  });
  document.addEventListener('focusout', e => {
    const b = e.target && e.target.closest && e.target.closest('.tile');
    if (b && !b.classList.contains('st') && !b.classList.contains('bench-card') && hoverId === b.dataset.id) {
      hoverId = null;
      applyEdgeHighlight();
    }
    requestAnimationFrame(() => {
      document.body.classList.toggle('field-focus', fieldTyping(document.activeElement));
    });
  });
}
function camRect(cam) {
  if (!tv || !tv.isConnected) return null;
  const s = cam && cam.s > 0 && isFinite(cam.s) ? cam.s : (view.s > 0 ? view.s : 1);
  const tx = cam && isFinite(cam.tx) ? cam.tx : view.x;
  const ty = cam && isFinite(cam.ty) ? cam.ty : view.y;
  const w = tv.clientWidth, h = tv.clientHeight;
  if (w < 2 || h < 2) return null;
  const margin = Math.max(TW * 2, TH * 2, (w * 0.5) / s, (h * 0.5) / s);
  return { x0: (0 - tx) / s - margin, y0: (0 - ty) / s - margin, x1: (w - tx) / s + margin, y1: (h - ty) / s + margin, margin };
}
function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), margin: Math.max(a.margin || 0, b.margin || 0) };
}
function rectHitsNode(n, rect) {
  const w = n.w || TW, h = n.h || TH;
  return n.x + w >= rect.x0 && n.x <= rect.x1 && n.y + h >= rect.y0 && n.y <= rect.y1;
}
function edgeKeyOf(e) {
  return (e.fromKey || e.from) + '>' + (e.toKey || e.to);
}
function edgeHits(e, L, rect) {
  const A = L.nodes[e.fromKey || e.from], B = L.nodes[e.toKey || e.to];
  if (!A || !B) return false;
  let x0 = Math.min(A.x, B.x), y0 = Math.min(A.y, B.y);
  let x1 = Math.max(A.x + (A.w || TW), B.x + (B.w || TW));
  let y1 = Math.max(A.y + (A.h || TH), B.y + (B.h || TH));
  const mids = L.mids && L.mids[edgeKeyOf(e)];
  if (mids) for (let i = 0; i < mids.length; i++) {
    x0 = Math.min(x0, mids[i][0]); y0 = Math.min(y0, mids[i][1]);
    x1 = Math.max(x1, mids[i][0]); y1 = Math.max(y1, mids[i][1]);
  }
  return x1 >= rect.x0 && x0 <= rect.x1 && y1 >= rect.y0 && y0 <= rect.y1;
}
function dropAllEdges() {
  edgeByKey.forEach(e => { e.path.remove(); e.dot.remove(); });
  edgeByKey.clear();
  edgeEls.length = 0;
}
function mountEdgeRecord(e, L) {
  const key = edgeKeyOf(e);
  let rec = edgeByKey.get(key);
  if (!rec) {
    const NS = 'http://www.w3.org/2000/svg';
    const path = document.createElementNS(NS, 'path');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '3.2');
    path.style.setProperty('--edge', edgeColorVar(e.to));
    const scopeOn = selectedBoxes.size > 0 && !selectionIsAll();
    if (scopeOn && !skillInSelection(e.from) && !skillInSelection(e.to)) {
      path.classList.add('fdim');
      dot.classList.add('fdim');
    }
    edgesSvg.append(path, dot);
    rec = { from: e.from, to: e.to, fromKey: e.fromKey || e.from, toKey: e.toKey || e.to, path, dot };
    edgeByKey.set(key, rec);
  }
  const layoutNow = L || curL();
  if (layoutNow) {
    const from = layoutNow.nodes[rec.fromKey], to = layoutNow.nodes[rec.toKey];
    if (from && to) setEdge(rec, routedD(rec, layoutNow));
  }
  return rec;
}
function refreshEdgeList() {
  edgeEls.length = 0;
  edgeByKey.forEach(rec => edgeEls.push(rec));
}
function mountTileFor(place, L) {
  if (!place || !world) return null;
  let tile = tileByKey.get(place.key);
  if (tile && !tile.isConnected) { tileByKey.delete(place.key); tile = null; }
  if (!tile) {
    const s = byId[place.skillId];
    if (!s) return null;
    tile = buildTile(s, false, place.boxId);
    tile.dataset.place = place.key;
    if (lightsMode) tile.classList.add('light-mode');
    world.append(tile);
    tileByKey.set(place.key, tile);
    if (place.key === cloneHotKey) tile.classList.add('clone-hot');
    refreshTile(tile);
  } else if (place.key === cloneHotKey) tile.classList.add('clone-hot');
  const dest = (curPos && curPos[place.key]) || (L && L.nodes && L.nodes[place.key]);
  if (dest) { tile.style.left = dest.x + 'px'; tile.style.top = dest.y + 'px'; }
  return tile;
}
function virtualizeEdges(cam, rect) {
  const L = curL();
  const list = (L && L.edges) || [];
  const box = rect === undefined ? camRect(cam || cameraNow()) : rect;
  const want = new Set();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!box || edgeHits(e, L, box)) want.add(edgeKeyOf(e));
  }
  edgeByKey.forEach((rec, key) => {
    if (want.has(key)) return;
    rec.path.remove();
    rec.dot.remove();
    edgeByKey.delete(key);
  });
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (want.has(edgeKeyOf(e))) mountEdgeRecord(e, L);
  }
  refreshEdgeList();
  return edgeEls.length;
}
function wantedPlaceKeys(rect) {
  const L = curL();
  const places = (L && L.places) || [];
  const keys = new Set();
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const n = (curPos && curPos[p.key]) || (L.nodes && L.nodes[p.key]);
    if (!rect || (n && rectHitsNode(n, rect))) keys.add(p.key);
  }
  const active = document.activeElement;
  if (active && active.classList && active.classList.contains('tile') && world && world.contains(active)) {
    keys.add(active.dataset.place || active.dataset.id);
  }
  return keys;
}
function mountPlacesInRect(rect) {
  if (ginkgoOwnsTree()) return;
  const L = curL();
  if (!L || !world || !world.isConnected) return;
  const want = wantedPlaceKeys(rect);
  const places = L.places || [];
  let added = 0;
  for (let i = 0; i < places.length; i++) {
    if (!want.has(places[i].key)) continue;
    const had = tileByKey.has(places[i].key);
    if (mountTileFor(places[i], L) && !had) added++;
  }
  virtualizeEdges(null, rect);
  if (added) {
    if ((L.stubs || []).length) syncStubs();
    if (layoutMode === 'grouped') syncCloneTags();
  }
  if (labelLayer) world.append(labelLayer);
  if (stubLayer) world.append(stubLayer);
  if (cloneLayer) world.append(cloneLayer);
}
function mountAllTreeNodes() {
  const L = curL();
  if (!L || !world) return;
  const places = L.places || [];
  for (let i = 0; i < places.length; i++) mountTileFor(places[i], L);
  const list = L.edges || [];
  for (let i = 0; i < list.length; i++) mountEdgeRecord(list[i], L);
  refreshEdgeList();
  if (labelLayer) world.append(labelLayer);
  if (stubLayer) world.append(stubLayer);
  if (cloneLayer) world.append(cloneLayer);
}
function virtualizeTree(cam) {
  if (ginkgoOwnsTree()) return { painted: 0, edges: 0 };
  if (!world || !tv || !world.isConnected || !tv.isConnected) return { painted: 0, edges: 0, parked: true };
  const L = curL();
  if (!L) return { painted: 0, edges: 0 };
  const rect = world.classList.contains('morphing') ? null : camRect(cam || cameraNow());
  const want = wantedPlaceKeys(rect);
  const drop = [];
  tileByKey.forEach((tile, key) => { if (!want.has(key)) drop.push(key); });
  for (let i = 0; i < drop.length; i++) {
    const tile = tileByKey.get(drop[i]);
    tileByKey.delete(drop[i]);
    if (tile) tile.remove();
  }
  const places = L.places || [];
  let painted = 0;
  let added = 0;
  for (let i = 0; i < places.length; i++) {
    if (!want.has(places[i].key)) continue;
    const had = tileByKey.has(places[i].key);
    if (mountTileFor(places[i], L)) painted++;
    if (!had) added++;
  }
  const edges = virtualizeEdges(null, rect);
  if (drop.length || added) {
    if ((L.stubs || []).length) syncStubs();
    if (layoutMode === 'grouped') syncCloneTags();
  }
  if (labelLayer) world.append(labelLayer);
  if (stubLayer) world.append(stubLayer);
  if (cloneLayer) world.append(cloneLayer);
  return { painted, edges, margin: rect && rect.margin };
}
function releaseTreeDom() {
  tileByKey.forEach(tile => tile.remove());
  tileByKey.clear();
  dropAllEdges();
  if (stubLayer) stubLayer.replaceChildren();
  if (cloneLayer) cloneLayer.querySelectorAll('.clone-tag').forEach(n => n.remove());
  const grid = nodeById('gridView');
  if (grid && grid.childNodes.length) grid.replaceChildren();
  gridReady = false;
}
function parkNode(node) {
  if (!node || !node.isConnected) return;
  parkedNodes.set(node, { parent: node.parentNode, next: node.nextSibling });
  node.remove();
}
function unparkNode(node) {
  const spot = parkedNodes.get(node);
  if (!node || node.isConnected) { if (node) parkedNodes.delete(node); return; }
  if (!spot || !spot.parent) return;
  const next = spot.next && spot.next.parentNode === spot.parent ? spot.next : null;
  spot.parent.insertBefore(node, next);
  parkedNodes.delete(node);
}
function treeCovered() {
  if (document.body.classList.contains('quiz-open')) return true;
  if (document.body.classList.contains('exam-on')) return true;
  if (quizEl && (quizEl.classList.contains('open') || quizEl.classList.contains('tutor-open'))) return true;
  const exam = document.getElementById('exam');
  if (exam && !exam.hidden && exam.childNodes.length) return true;
  const profile = document.getElementById('profilePage');
  if (profile && !profile.hidden) return true;
  const tutor = document.getElementById('tutorPanel');
  if (tutor && !tutor.hidden) return true;
  return false;
}
function syncTreeMount() {
  const cover = treeCovered();
  document.body.classList.toggle('static-view', cover);
  const sky = document.getElementById('sky');
  const grid = nodeById('gridView');
  if (cover) {
    if ((tv && tv.isConnected) || (grid && grid.isConnected)) releaseTreeDom();
    parkNode(tv);
    parkNode(grid);
    if (sky) sky.hidden = true;
    document.documentElement.classList.add('sky-paused');
    if (ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.setCovered(true);
    return;
  }
  const wasParked = !!(tv && !tv.isConnected);
  unparkNode(tv);
  unparkNode(grid);
  if (sky) sky.hidden = false;
  if (!document.hidden) document.documentElement.classList.remove('sky-paused');
  if (ginkgoOwnsTree()) {
    if (window.GinkgoLive) window.GinkgoLive.setCovered(!!(tv && tv.hidden));
    syncSkyBodies();
    return;
  }
  if (wasParked && tv && tv.isConnected) {
    if (filter.view === 'grid') ensureGrid();
    if (treeMountAll()) {
      syncTiles();
      syncEdges();
      const L = curL();
      placeTiles(Object.keys(curPos).length ? curPos : (L && L.nodes) || {});
    }
    applyView();
    scheduleTreeCull();
  }
}
function watchSurfaces() {
  if (watchSurfaces.done) return;
  watchSurfaces.done = true;
  const mo = new MutationObserver(() => syncTreeMount());
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const profile = document.getElementById('profilePage');
  if (profile) mo.observe(profile, { attributes: true, attributeFilter: ['hidden'] });
  if (quizEl) mo.observe(quizEl, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('skilltree-tutor-layout', syncTreeMount);
}
function cullZoomed(cam, scope) {
  if (!world || !tv) return { painted: 0, edges: 0 };
  if (!treeMountAll()) return virtualizeTree(cam);
  const active = !lightsMode && !world.classList.contains('morphing') && !(tv.classList.contains('canvas-on') && canvasPicture());
  if (!active && !(scope && scope.force)) {
    revealCulled();
    return { painted: world.querySelectorAll('.tile:not(.st)').length, edges: edgeEls.length, revealed: true };
  }
  const s = cam.s > 0 && isFinite(cam.s) ? cam.s : 1;
  const w = tv.clientWidth, h = tv.clientHeight;
  const margin = Math.max(TW, TH, (w * 0.5) / s, (h * 0.5) / s);
  const x0 = (0 - cam.tx) / s - margin, y0 = (0 - cam.ty) / s - margin;
  const x1 = (w - cam.tx) / s + margin, y1 = (h - cam.ty) / s + margin;
  const index = scope && scope.index ? scope.index : ensureTileCullIndex();
  const hits = queryTreeCells(index, x0, y0, x1, y1);
  const show = new Set();
  for (let i = 0; i < hits.length; i++) show.add(hits[i].el);
  const focused = document.activeElement;
  if (focused && focused.classList && focused.classList.contains('tile') && world.contains(focused)) show.add(focused);
  const hovered = world.querySelectorAll('.tile:hover');
  for (let i = 0; i < hovered.length; i++) show.add(hovered[i]);
  let painted = 0;
  for (let i = 0; i < index.list.length; i++) {
    const el = index.list[i].el;
    const on = show.has(el);
    if (on) painted++;
    setOffscreen(el, !on);
  }
  const edgeNodes = scope && scope.edges ? scope.edges : (edgesSvg ? edgesSvg.querySelectorAll('path:not(.bench-edge), circle') : []);
  let edges = 0;
  for (let i = 0; i < edgeNodes.length; i++) {
    const el = edgeNodes[i];
    const box = pathBounds(el);
    const on = !box || (box.x1 >= x0 && box.x0 <= x1 && box.y1 >= y0 && box.y0 <= y1);
    if (on) edges++;
    setOffscreen(el, !on);
  }
  flushSnapped();
  return { painted, edges, margin };
}

function scheduleTreeCull() {
  if (ginkgoOwnsTree()) return;
  if (scheduleTreeCull.suspend || scheduleTreeCull.queued) return;
  scheduleTreeCull.queued = true;
  requestAnimationFrame(() => {
    scheduleTreeCull.queued = false;
    if (scheduleTreeCull.suspend || !world) return;
    // Grouping animates the camera while the morph flag is set. Keep the
    // screen-space ground on that camera, and do not cull until the morph ends.
    if (world.classList.contains('morphing')) { placeGround(); scheduleTreeCull(); return; }
    // Fit and home move the camera with a CSS transition. Toggling the cull
    // class on that same frame, or on every frame of the ease, restyles the
    // tree and stalls the transition. Cards stay painted for the ease (they
    // were revealed on the pre-animation frame) and one cull runs once the
    // camera has settled.
    if (worldCameraMoving() || viewAnimating()) { placeGround(); scheduleTreeCull(); return; }
    cullZoomed(cameraNow());
  });
}

function watchWorldCamera() {
  if (watchWorldCamera.on || !world) return;
  watchWorldCamera.on = true;
  new MutationObserver(() => scheduleTreeCull()).observe(world, { attributes: true, attributeFilter: ['style', 'class'] });
}

function benchFrameStats(index, cam) {
  const vw = tv.clientWidth, vh = tv.clientHeight;
  let painted = 0, viewCards = 0, missing = 0;
  for (let i = 0; i < index.list.length; i++) {
    const it = index.list[i];
    const sx0 = it.l * cam.s + cam.tx, sy0 = it.t * cam.s + cam.ty;
    const sx1 = (it.l + it.w) * cam.s + cam.tx, sy1 = (it.t + it.h) * cam.s + cam.ty;
    const inView = sx1 > 0 && sx0 < vw && sy1 > 0 && sy0 < vh;
    const hidden = it.el.classList.contains('offscreen');
    if (!hidden) painted++;
    if (inView) {
      viewCards++;
      if (hidden) missing++;
    }
  }
  return { painted, viewCards, missing };
}

function benchZoomed(count) {
  return new Promise(resolve => {
    scheduleTreeCull.suspend = true;
    const lightsWas = lightsMode;
    const canvasWas = tv.classList.contains('canvas-on');
    if (lightsMode) {
      lightsMode = false;
      world.classList.remove('lights-view');
      world.querySelectorAll('.tile.light-mode').forEach(t => t.classList.remove('light-mode'));
    }
    tv.classList.remove('canvas-on');
    tv.classList.add('bench-on');
    const colsN = Math.ceil(Math.sqrt(count));
    const gap = 200;
    const host = document.createElement('div');
    host.id = 'benchCards';
    const cols = Object.create(null);
    const list = [];
    for (let i = 0; i < count; i++) {
      const left = (i % colsN) * gap, top = Math.floor(i / colsN) * gap;
      const tile = document.createElement('button');
      tile.className = 'tile bench-card';
      tile.type = 'button';
      tile.setAttribute('aria-label', 'Bench skill ' + i);
      tile.style.left = left + 'px';
      tile.style.top = top + 'px';
      tile.textContent = 'B' + i;
      host.append(tile);
      const item = { el: tile, x: left + TW / 2, y: top + TH / 2, l: left, t: top, w: TW, h: TH };
      list.push(item);
      const k = Math.floor(item.x / TREE_CELL) + ',' + Math.floor(item.y / TREE_CELL);
      (cols[k] || (cols[k] = [])).push(item);
    }
    world.append(host);
    const index = { cell: TREE_CELL, cols, list };
    const NS = 'http://www.w3.org/2000/svg';
    const made = [];
    for (let i = colsN; i < count; i++) {
      const path = document.createElementNS(NS, 'path');
      path.classList.add('bench-edge');
      const from = list[i - colsN], to = list[i];
      path.setAttribute('d', 'M' + from.x + ',' + from.y + ' L' + to.x + ',' + to.y);
      edgesSvg.append(path);
      made.push(path);
    }
    const steps = 24;
    const stepPx = 48;
    const frames = [];
    let step = 0;
    let warm = 4;
    let missing = 0;
    let mid = { painted: 0, viewCards: 0, edges: 0 };
    const saved = world.style.transform;
    let prev = performance.now();
    const place = n => {
      const cam = { s: 1, tx: 40 - n * stepPx, ty: 30 };
      world.style.transform = 'translate(' + cam.tx + 'px,30px) scale(1)';
      const culled = cullZoomed(cam, { force: true, index, edges: made });
      const stats = benchFrameStats(index, cam);
      return { cam, culled, stats };
    };
    const finish = () => {
      const far = list.find(it => it.el.classList.contains('offscreen'));
      let focus = !far;
      if (far) {
        far.el.focus({ preventScroll: true });
        focus = document.activeElement === far.el && !!far.el.getAttribute('aria-label');
      }
      host.remove();
      made.forEach(path => path.remove());
      tv.classList.remove('bench-on');
      world.style.transform = saved;
      if (lightsWas) {
        lightsMode = true;
        world.classList.add('lights-view');
        world.querySelectorAll('.tile:not(.bench-card)').forEach(t => t.classList.add('light-mode'));
      }
      if (canvasWas) tv.classList.add('canvas-on');
      scheduleTreeCull.suspend = false;
      invalidateTileCull();
      scheduleTreeCull();
      frames.sort((a, b) => a - b);
      resolve({
        count,
        median: frames.length ? frames[Math.floor(frames.length / 2)] : 0,
        p95: frames.length ? frames[Math.min(frames.length - 1, Math.floor(frames.length * 0.95))] : 0,
        max: frames.length ? frames[frames.length - 1] : 0,
        painted: mid.painted,
        viewCards: mid.viewCards,
        edges: mid.edges,
        missing,
        focus
      });
    };
    const tick = now => {
      const dt = now - prev;
      prev = now;
      if (warm > 0) {
        warm--;
        place(0);
        requestAnimationFrame(tick);
        return;
      }
      if (step) frames.push(dt);
      const moved = place(step);
      if (moved.stats.missing > missing) missing = moved.stats.missing;
      if (step === Math.floor(steps / 2)) mid = { painted: moved.stats.painted, viewCards: moved.stats.viewCards, edges: moved.culled.edges };
      step++;
      if (step <= steps) requestAnimationFrame(tick);
      else finish();
    };
    requestAnimationFrame(tick);
  });
}

function commitLightsMode(on) {
  if (lightsMode === on) return;
  lightsMode = on;
  world.classList.toggle('lights-view', lightsMode);
  world.querySelectorAll('.tile').forEach(t => t.classList.toggle('light-mode', lightsMode));
  applyEdgeHighlight();
  // Zoomed-out hit targets are the DOM cards (the canvas is pointer-events
  // none). A cull class would skip their paint and is not used there.
  if (on) revealCulled();
  else scheduleTreeCull();
  syncSkyBodies();
}

function releaseLightsHold() {
  const held = lightsHold;
  lightsHold = false;
  if (held) {
    const on = view.s < LIGHTS_THRESHOLD;
    if (on) applyLightInv(view.s);
    commitLightsMode(on);
  }
  presentCanvas();
}

function gestureHot() {
  return !!((drag.on && drag.moved) || pinch || scheduleGestureView.wheeling);
}
function scheduleGestureView() {
  if (scheduleGestureView.queued) return;
  scheduleGestureView.queued = true;
  requestAnimationFrame(() => {
    scheduleGestureView.queued = false;
    applyView(gestureHot() ? { gesture: true } : null);
  });
}
function markWheelGesture() {
  scheduleGestureView.wheeling = true;
  scheduleGestureView.edgeDirty = true;
  clearTimeout(scheduleGestureView.wheelT);
  scheduleGestureView.wheelT = setTimeout(() => {
    scheduleGestureView.wheeling = false;
    scheduleGestureView();
  }, 160);
}
function applyView(opts) {
  if (ginkgoOwnsTree()) return;
  clampPan();
  scheduleInteract();
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
  const shouldLights = view.s < LIGHTS_THRESHOLD;
  const animating = world.classList.contains('anim');
  const deferLights = shouldLights && !lightsMode && animating;
  if (deferLights) lightsHold = true;
  else if (!animating) lightsHold = false;
  if (shouldLights) syncLightInv(shouldLights !== lightsMode && !deferLights);
  else {
    if (syncLightInv.t) { clearTimeout(syncLightInv.t); syncLightInv.t = null; }
    if (tv && syncLightInv.cur !== '1.000') {
      syncLightInv.cur = '1.000';
      tv.style.setProperty('--light-inv', '1.000');
    }
  }
  const gesturing = !!(opts && opts.gesture);
  const canCull = !world.classList.contains('morphing') && !worldCameraMoving() && !viewAnimating();
  if (deferLights) refreshEdgeHi();
  else if (shouldLights !== lightsMode) commitLightsMode(shouldLights);
  else if (gesturing) scheduleGestureView.edgeDirty = true;
  else {
    // Cull before the mask. A card that just entered the viewport is still
    // marked offscreen until this runs, and drawEdgeHi skips those.
    scheduleGestureView.edgeDirty = false;
    if (canCull) cullZoomed(cameraNow());
    refreshEdgeHi();
  }
  presentCanvas();
  placeGround();
  if (gesturing && canCull) cullZoomed(cameraNow());
  else scheduleTreeCull();
  if (tourActive) tourLayout();
}
function animateView(fn) {
  // Flatten per-card layers before the transform changes. Doing both in one
  // frame leaves the transition pending and the zoom appears stuck.
  animateView.fn = fn;
  if (animateView.queued) return;
  animateView.queued = true;
  world.classList.add('preanim');
  const startCam = { s: view.s, tx: view.x, ty: view.y };
  // One frame before the transform, so the ease is not left pending.
  if (treeMountAll()) revealCulled();
  requestAnimationFrame(() => {
    animateView.queued = false;
    const run = animateView.fn;
    world.classList.remove('preanim');
    world.classList.add('anim');
    worldAnimLive = true;
    run();
    if (!treeMountAll()) mountPlacesInRect(unionRect(camRect(startCam), camRect({ s: view.s, tx: view.x, ty: view.y })));
    clearTimeout(animateView.t);
    animateView.t = setTimeout(() => {
      world.classList.remove('anim');
      releaseLightsHold();
    }, 500);
  });
}

function fitBox(x, y, w, h, maxS, minS) {
  const vw = tv.clientWidth - (panelOpen() ? 372 : 0), vh = tv.clientHeight, m = 30;
  const s = Math.max(minS || MINS, Math.min(maxS, (vw - m * 2) / w, (vh - m * 2) / h));
  view = { s, x: (vw - w * s) / 2 - x * s, y: Math.max(m - y * s, (vh - h * s) / 2 - y * s) };
}

function bboxOf(ids) {
  const P = curL().nodes; const ps = ids.map(i => P[i]).filter(Boolean);
  if (!ps.length) return null;
  const x0 = Math.min(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)), x1 = Math.max(...ps.map(p => p.x + (p.w || TW))), y1 = Math.max(...ps.map(p => p.y + (p.h || TH)));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function frameOn(ids) {
  const keys = [];
  (ids || []).forEach(id => {
    const n = nodeFor(id);
    if (n) keys.push(n.key);
  });
  const box = bboxOf(keys);
  if (!box) return false;
  world.classList.remove('anim');
  fitBox(box.x - 48, box.y - 48, box.w + 96, box.h + 96, 1.35);
  applyView();
  return true;
}

function nodeFor(id) {
  const L = curL();
  if (!L || !L.nodes) return null;
  if (L.nodes[id]) return { key: id, n: L.nodes[id] };
  const place = (L.places || []).find(p => p.skillId === id && L.nodes[p.key]);
  return place ? { key: place.key, n: L.nodes[place.key] } : null;
}

const HOME_BOTTOM = 84;

function groupedFrameBox() {
  const L = curL();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, w, h) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
  };
  Object.keys((L && L.blobs) || {}).forEach(id => {
    const b = L.blobs[id];
    if (b) grow(b.x, b.y, b.w, b.h);
  });
  Object.keys((L && L.nodes) || {}).forEach(id => {
    const n = L.nodes[id];
    if (n) grow(n.x, n.y, n.w || TW, n.h || TH);
  });
  if (!isFinite(x0)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function goHome(anim) {
  if (ginkgoOwnsTree() && window.GinkgoLive) {
    window.GinkgoLive.home(!anim);
    return;
  }
  let box; const L = curL();
  if (layoutMode === 'grouped') {
    box = groupedFrameBox();
    if (!box) { goFit(); return; }
  } else {
    const ids = (L.places || []).map(p => p.key);
    box = bboxOf(ids.length ? ids : []);
    if (box) { const bottom = L.h - WPAD; if (bottom > box.y + box.h) box.h = bottom - box.y; }
  }
  if (!box) { goFit(); return; }
  const f = () => {
    const vw = tv.clientWidth - (panelOpen() ? 372 : 0), vh = tv.clientHeight;
    view.s = Math.max(layoutMode === 'tree' ? .55 : MINS, Math.min(1, (vw - 60) / box.w, (vh - 30 - HOME_BOTTOM) / box.h));
    view.x = (vw - box.w * view.s) / 2 - box.x * view.s;
    view.y = vh - HOME_BOTTOM - (box.y + box.h) * view.s;
    if (layoutMode === 'tree') view.x = vw / 2 - (box.x + box.w / 2) * view.s;
    applyView();
  };
  anim ? animateView(f) : f();
}

function goFit() {
  if (ginkgoOwnsTree() && window.GinkgoLive) { window.GinkgoLive.fit(); return; }
  const L = curL(); animateView(() => { fitBox(0, 0, L.w, L.h, 1); applyView() });
}

function zoomAt(f, cx, cy, gesture) {
  if (ginkgoOwnsTree() && window.GinkgoLive) { window.GinkgoLive.zoomAt(f, cx, cy); return; }
  const ns = Math.max(MINS, Math.min(1.8, view.s * f)), k = ns / view.s;
  view.x = cx - (cx - view.x) * k; view.y = cy - (cy - view.y) * k; view.s = ns;
  if (gesture) scheduleGestureView();
  else applyView();
}

function panToKey(key) {
  const n = curL().nodes[key]; if (!n) return;
  animateView(() => {
    const vw = tv.clientWidth - (panelOpen() ? 372 : 0), vh = tv.clientHeight;
    view.s = Math.min(1.2, Math.max(view.s, .85)); view.x = vw / 2 - (n.x + TW / 2) * view.s; view.y = vh / 2 - (n.y + TH / 2) * view.s; applyView();
  });
}

function focusTile(id) {
  const hit = nodeFor(id); if (!hit) return;
  cloneHotKey = '';
  world.querySelectorAll('.tile.clone-hot').forEach(t => t.classList.remove('clone-hot'));
  panToKey(hit.key);
}

function focusPlace(key) {
  if (!curL().nodes[key]) return;
  cloneHotKey = key;
  world.querySelectorAll('.tile.clone-hot').forEach(t => t.classList.remove('clone-hot'));
  const tile = tileByKey.get(key);
  if (tile) tile.classList.add('clone-hot');
  panToKey(key);
}

function focusScope() {
  if (filter.view !== 'tree') return;
  if (selectionIsAll() || selectedBoxes.size === 0) { layoutMode === 'grouped' ? goHome(true) : goFit(); return }
  const L = curL();
  if (layoutMode === 'grouped' && L.blobs) {
    const box = groupedFrameBox();
    if (box) {
      animateView(() => { fitBox(box.x, box.y, box.w, box.h, 1); applyView() });
      return;
    }
  }
  const ids = (L.places || []).map(p => p.key).filter(k => L.nodes[k]);
  if (!ids.length) { goFit(); return }
  const box = bboxOf(ids);
  animateView(() => { fitBox(box.x, box.y, box.w, box.h, 1.1); applyView() });
}

function clearSelection() { try { const s = window.getSelection && window.getSelection(); s && s.removeAllRanges && s.removeAllRanges() } catch (e) { } }

const PHONE_CHROME_MQ = '(max-width: 768px), ((pointer: coarse) and (max-height: 520px))';
const TAP_PX = 8;

function phoneChrome() {
  try { return !!window.matchMedia && matchMedia(PHONE_CHROME_MQ).matches } catch (e) { return false }
}
function isMousePointer(e) { return !e.pointerType || e.pointerType === 'mouse' }
function rememberTreeOrigin() {
  const r = tv.getBoundingClientRect();
  treeOriginX = r.left; treeOriginY = r.top;
}
function pinchMetrics() {
  const pts = [];
  for (const p of touchPts.values()) { pts.push(p); if (pts.length === 2) break }
  const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  return {
    mx: (pts[0].x + pts[1].x) / 2 - treeOriginX,
    my: (pts[0].y + pts[1].y) / 2 - treeOriginY,
    dist: dist < 1 ? 1 : dist
  };
}
function beginPinch() {
  const g = pinchMetrics();
  pinch = { s: view.s, x: view.x, y: view.y, dist: g.dist, mx: g.mx, my: g.my };
  // Stay in the active drag so a pause keeps the interacting hold, same as a one-finger pan.
  drag.on = true; drag.kind = 'touch'; drag.moved = true;
  tv.classList.add('drag'); world.classList.remove('anim'); clearSelection();
}
function applyPinch() {
  if (!pinch || touchPts.size < 2) return;
  const g = pinchMetrics();
  const base = pinch.s > 0 && isFinite(pinch.s) ? pinch.s : MINS;
  const ns = Math.max(MINS, Math.min(1.8, base * (g.dist / pinch.dist)));
  const wx = (pinch.mx - pinch.x) / base, wy = (pinch.my - pinch.y) / base;
  view.s = ns; view.x = g.mx - wx * ns; view.y = g.my - wy * ns; scheduleGestureView();
}
function onTouchDown(e) {
  const t = e.target;
  if (!t || !t.closest || t.closest('.toggle,.clone-tag,.clone-menu,.zoomctl,#chLegend')) return;
  if (!touchPts.size) rememberTreeOrigin();
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size >= 2) beginPinch();
  else {
    pinch = null; drag.on = true; drag.kind = 'touch'; drag.moved = false;
    drag.sx = e.clientX; drag.sy = e.clientY; drag.vx = view.x; drag.vy = view.y;
  }
}
function onTouchMove(e) {
  const p = touchPts.get(e.pointerId); if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (touchPts.size >= 2) {
    if (!pinch) beginPinch();
    drag.moved = true; applyPinch(); clearSelection(); return;
  }
  if (!drag.on || drag.kind !== 'touch') return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) > TAP_PX) { drag.moved = true; tv.classList.add('drag'); world.classList.remove('anim'); clearSelection() }
  if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; scheduleGestureView(); clearSelection() }
}
function onTouchUp(e) {
  if (!touchPts.has(e.pointerId)) return;
  touchPts.delete(e.pointerId);
  if (touchPts.size >= 2) { beginPinch(); return }
  if (touchPts.size === 1) {
    const p = touchPts.values().next().value;
    pinch = null; drag.on = true; drag.kind = 'touch'; drag.moved = true;
    drag.sx = p.x; drag.sy = p.y; drag.vx = view.x; drag.vy = view.y; return;
  }
  pinch = null; drag.on = false; drag.kind = '';
  tv.classList.remove('drag');
  setTimeout(() => { drag.moved = false }, 0);
  if (scheduleGestureView.edgeDirty) scheduleGestureView();
}
function endMouseDrag() {
  if (!drag.on || drag.kind !== 'mouse') return;
  drag.on = false; drag.kind = '';
  tv.classList.remove('drag');
  setTimeout(() => { drag.moved = false }, 0);
  if (scheduleGestureView.edgeDirty) scheduleGestureView();
}
function applyChrome(collapsed) {
  document.documentElement.classList.toggle('chrome-collapsed', !!collapsed);
  const btn = $('chromeToggle'), label = $('chromeToggleLabel');
  if (!btn || !label) return;
  btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  label.textContent = collapsed ? 'Show toolbar' : 'Hide toolbar';
  if (tourActive) tourLayout();
}
function setupChrome() {
  const btn = $('chromeToggle');
  if (!btn || setupChrome.bound) return;
  setupChrome.bound = true;
  const saved = readUi();
  applyChrome(saved.chromeCollapsed == null ? phoneChrome() : !!saved.chromeCollapsed);
  btn.addEventListener('click', () => {
    const next = !document.documentElement.classList.contains('chrome-collapsed');
    applyChrome(next);
    writeUi({ chromeCollapsed: next });
    if (tourActive) tourChromeRestore = false;
    if (panelOpen()) placePanel();
    refreshEdgeHi();
    scheduleTreeCanvas();
    scheduleTreeCull();
  });
}

function setupPanZoom() {
  tv.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.zoomctl,#chLegend,.toggle')) e.preventDefault() });
  tv.addEventListener('selectstart', e => e.preventDefault());
  tv.addEventListener('dragstart', e => e.preventDefault());
  tv.addEventListener('pointerdown', e => {
    if (ginkgoOwnsTree()) return;
    if (examOpen) return;
    if (!isMousePointer(e)) { onTouchDown(e); return }
    if (touchPts.size || e.button !== 0 || e.target.closest('.toggle,.clone-tag,.clone-menu,#chLegend')) return;
    drag.on = true; drag.kind = 'mouse'; drag.moved = false; drag.sx = e.clientX; drag.sy = e.clientY; drag.vx = view.x; drag.vy = view.y;
  });
  window.addEventListener('pointermove', e => {
    if (examOpen) return;
    if (!isMousePointer(e)) { onTouchMove(e); return }
    if (!drag.on || drag.kind !== 'mouse') return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; tv.classList.add('drag'); world.classList.remove('anim'); clearSelection() }
    if (drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; scheduleGestureView(); clearSelection() }
  });
  window.addEventListener('pointerup', e => { if (!isMousePointer(e)) { onTouchUp(e); return } endMouseDrag() });
  window.addEventListener('pointercancel', e => { if (!isMousePointer(e)) { onTouchUp(e); return } endMouseDrag() });
  tv.addEventListener('touchmove', e => {
    const t = e.target;
    if (!t || !t.closest || t.closest('.zoomctl,#chLegend,.toggle,.clone-tag,.clone-menu')) return;
    if (touchPts.size >= 2 || drag.moved) e.preventDefault();
  }, { passive: false });
  tv.addEventListener('wheel', e => {
    if (ginkgoOwnsTree()) return;
    if (examOpen) return;
    const grid = e.target.closest && e.target.closest('#chLegend .lgrid');
    if (grid && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const room = grid.scrollHeight - grid.clientHeight;
      const down = e.deltaY > 0 && grid.scrollTop < room - 1;
      const up = e.deltaY < 0 && grid.scrollTop > 0;
      if (room > 1 && (down || up) && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) return;
    }
    e.preventDefault(); world.classList.remove('anim');
    markWheelGesture();
    if (e.ctrlKey || e.metaKey) { const r = tv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - r.left, e.clientY - r.top, true) }
    else if (e.shiftKey && !e.deltaX) { view.x -= e.deltaY; scheduleGestureView() }
    else { view.x -= e.deltaX; view.y -= e.deltaY; scheduleGestureView() }
  }, { passive: false });
  window.addEventListener('resize', () => { syncViewport(); scheduleTreeCanvas(); scheduleTreeCull(); placeScopePanel(); });
  $('zIn').onclick = () => zoomAt(1.2, tv.clientWidth / 2, tv.clientHeight / 2);
  $('zOut').onclick = () => zoomAt(1 / 1.2, tv.clientWidth / 2, tv.clientHeight / 2);
  $('zFit').onclick = goFit; $('zHome').onclick = () => goHome(true);
  $('btnGroup').onclick = toggleGroup;
}

/* ====================== grid view ====================== */
let gridReady = false;

function fillChapterCounts() {
  document.querySelectorAll('[data-ct]').forEach(e => {
    const box = boxById[e.dataset.ct];
    if (!box) return;
    const l = (box.skills || []).filter(id => byId[id]);
    const p = l.filter(id => isPlayable(id)).length;
    const c = l.filter(id => tierOf(id) > 0).length;
    e.textContent = `${c}/${l.length} colored in` + (p ? ` · ${p} playable` : '');
  });
}

function paintGridTiles() {
  document.querySelectorAll('#gridView .tile[data-id]').forEach(refreshTile);
  fillChapterCounts();
}

function buildGrid() {
  const g = $('gridView'); g.innerHTML = '';
  for (const ch of allChapterBoxes()) {
    const list = (ch.skills || []).filter(id => byId[id]).map(id => byId[id]);
    g.append(el('section', { class: 'gsec', 'data-box': ch.id, style: colorVars(ch.color_index || 1) },
      el('div', { class: 'hd' }, el('span', { class: 'cpill', text: chapterPillText(ch) }), el('b', { text: ch.title }), el('span', { class: 'ct', 'data-ct': ch.id })),
      el('div', { class: 'ggrid' }, list.map(s => buildTile(s, true, ch.id)))));
  }
  gridReady = true;
}

function ensureGrid() {
  if (gridReady) return;
  buildGrid();
  paintGridTiles();
}

function rebuildGridIfReady() {
  if (!gridReady) return;
  buildGrid();
  paintGridTiles();
}

/* A partial focus lists only chapters inside that selection (the same boxes the
   tree leaves undimmed). focus=all and an empty focus keep every chapter, matching
   the tree: everything, or everything dimmed. */
function gridShowsAll() {
  return selectedBoxes.size === 0 || selectionIsAll();
}
function gridBoxInFocus(boxId) {
  if (gridShowsAll()) return true;
  for (const id of selectedBoxes) if (isDescendantBox(boxId, id)) return true;
  return false;
}
function applyGridFilter() {
  document.querySelectorAll('#gridView .gsec').forEach(sec => {
    const inFocus = gridBoxInFocus(sec.dataset.box);
    let any = false;
    sec.querySelectorAll('.tile').forEach(t => {
      const hide = !inFocus || (filter.playable && !isPlayable(t.dataset.id));
      t.style.display = hide ? 'none' : '';
      if (!hide) any = true;
    });
    sec.style.display = any ? '' : 'none';
  });
  document.querySelectorAll('#chLegend .lg').forEach(b => {
    b.classList.toggle('on', selectedBoxes.has(b.dataset.box));
  });
}

/* ====================== stats / banner / refresh ====================== */
const UNIVERSITY_GENERIC = 'generic';

function courseKeyOf(box) {
  const key = box && typeof box.course_key === 'string' ? box.course_key.trim() : '';
  return key;
}
function universityOf(box) {
  const name = box && typeof box.university === 'string' ? box.university.trim() : '';
  return name;
}
function multiVersionGroups(boxes) {
  const groups = new Map();
  (boxes || []).forEach(box => {
    const key = courseKeyOf(box);
    if (!key) return;
    let list = groups.get(key);
    if (!list) groups.set(key, list = []);
    list.push(box);
  });
  const multi = [];
  groups.forEach(list => { if (list.length > 1) multi.push(list); });
  return multi;
}
function universitiesInBoxes(boxes) {
  const out = [];
  multiVersionGroups(boxes).forEach(group => {
    group.forEach(box => {
      const name = universityOf(box);
      if (name && out.indexOf(name) === -1) out.push(name);
    });
  });
  return out;
}
function preferredVersion(group, university) {
  if (university && university !== UNIVERSITY_GENERIC) {
    const match = group.find(box => universityOf(box) === university);
    if (match) return match;
  }
  return group.find(box => !universityOf(box)) || null;
}
function hiddenVersionIdSet(boxes, university) {
  const hidden = new Set();
  const parent = {};
  (boxes || []).forEach(box => (box.children || []).forEach(id => { parent[id] = box.id; }));
  const hiddenTops = new Set();
  multiVersionGroups(boxes).forEach(group => {
    const keep = preferredVersion(group, university);
    if (!keep) return;
    group.forEach(box => { if (box.id !== keep.id) hiddenTops.add(box.id); });
  });
  (boxes || []).forEach(box => {
    let id = box.id;
    const seen = new Set();
    while (id && !seen.has(id)) {
      if (hiddenTops.has(id)) { hidden.add(box.id); return; }
      seen.add(id);
      id = parent[id];
    }
  });
  return hidden;
}
function descendantIds(box, byId) {
  const out = [];
  const walk = id => {
    out.push(id);
    const child = byId[id];
    (child && child.children || []).forEach(walk);
  };
  (box.children || []).forEach(walk);
  return out;
}
function migrateVersionSelection(ids, boxes, university) {
  const selected = new Set(ids || []);
  const byId = {};
  (boxes || []).forEach(box => { byId[box.id] = box; });
  let changed = false;
  multiVersionGroups(boxes).forEach(group => {
    const picked = group.filter(box => selected.has(box.id) || descendantIds(box, byId).some(id => selected.has(id)));
    if (picked.length < 2) return;
    const keep = preferredVersion(group, university);
    if (!keep) return;
    group.forEach(box => {
      if (box.id === keep.id) return;
      if (selected.delete(box.id)) changed = true;
      descendantIds(box, byId).forEach(id => { if (selected.delete(id)) changed = true; });
    });
  });
  return { ids: (boxes || []).map(box => box.id).filter(id => selected.has(id)), changed };
}
function defaultUniversityFromSelection(ids, boxes) {
  const selected = new Set(ids || []);
  const byId = {};
  (boxes || []).forEach(box => { byId[box.id] = box; });
  const groups = multiVersionGroups(boxes);
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    for (let i = 0; i < group.length; i++) {
      const box = group[i];
      const on = selected.has(box.id) || descendantIds(box, byId).some(id => selected.has(id));
      if (!on) continue;
      const name = universityOf(box);
      if (name) return name;
    }
  }
  return UNIVERSITY_GENERIC;
}
function knownSavedUniversity() {
  const Mig = window.SkillgroveMigrate;
  return Mig && Mig.knownUniversity ? Mig.knownUniversity(progress && progress.university) : null;
}
function activeUniversity() {
  const saved = knownSavedUniversity();
  const unis = universitiesInBoxes(COLLECTIONS && COLLECTIONS.boxes);
  if (saved === UNIVERSITY_GENERIC || (saved && unis.indexOf(saved) !== -1)) return saved;
  // Everything, like an empty selection, is not a school choice.
  if (selectionIsAll() || selectedBoxes.size === 0) return UNIVERSITY_GENERIC;
  return defaultUniversityFromSelection(selectedInOrder(), (COLLECTIONS && COLLECTIONS.boxes) || []);
}
function canonicalUniversity(value) {
  const Mig = window.SkillgroveMigrate;
  const raw = Mig && Mig.knownUniversity ? Mig.knownUniversity(value) : null;
  const unis = universitiesInBoxes(COLLECTIONS && COLLECTIONS.boxes);
  if (raw === UNIVERSITY_GENERIC || (raw && unis.indexOf(raw) !== -1)) return raw;
  return UNIVERSITY_GENERIC;
}
/* Two selected versions of one course keep the chosen school's version.
   One selected version, including a chapter chosen from the color legend,
   stays. focus=all stays. */
function maybeMigrateVersions() {
  if (!COLLECTIONS || selectionIsAll()) return false;
  const mig = migrateVersionSelection(selectedInOrder(), COLLECTIONS.boxes, activeUniversity());
  if (!mig.changed) return false;
  selectedBoxes = new Set(mig.ids);
  return true;
}
function placeScopePanel() {
  const panel = $('scopePanel');
  if (!panel) return;
  // The course list scrolls inside the Tree scope dialog. Measuring it against
  // the window collapsed or stretched that list on a phone.
  panel.style.maxHeight = '';
}
function applyUniversityRowVisibility() {
  const hidden = hiddenVersionIdSet((COLLECTIONS && COLLECTIONS.boxes) || [], activeUniversity());
  document.querySelectorAll('#scopePicker .scope-row').forEach(row => {
    const input = row.querySelector('input');
    row.hidden = !!(input && hidden.has(input.value));
  });
}
function syncUniversityControl() {
  const sel = $('universitySelect');
  if (!sel) return;
  const mode = activeUniversity();
  if (sel.value !== mode) sel.value = mode;
}
function setUniversityPref(value) {
  const next = canonicalUniversity(value);
  if (progress.university !== next) {
    progress.university = next;
    saveProgress();
  }
  if (COLLECTIONS && !selectionIsAll()) {
    const hidden = hiddenVersionIdSet(COLLECTIONS.boxes, next);
    const kept = selectedInOrder().filter(id => !hidden.has(id));
    if (kept.length !== selectedBoxes.size) {
      setScope(kept);
      return;
    }
  }
  syncScopePicker();
}
function universityControl() {
  const sel = el('select', { id: 'universitySelect', 'aria-label': 'Select university' });
  const current = activeUniversity();
  const options = [[UNIVERSITY_GENERIC, 'Generic (textbook)']].concat(
    universitiesInBoxes(COLLECTIONS && COLLECTIONS.boxes).map(name => [name, name])
  );
  options.forEach(([value, text]) => {
    const opt = el('option', { value, text });
    if (value === current) opt.selected = true;
    sel.append(opt);
  });
  sel.onchange = () => setUniversityPref(sel.value);
  return el('label', { class: 'scope-university' }, 'Select university', sel);
}

function scopeOptionLabel(box, depth) {
  const title = (depth === 0 && box.tab_title) ? box.tab_title : (box.title || box.id);
  return (depth > 0 ? '└ ' : '') + title;
}

function scopeButtonText() {
  const n = selectedBoxes.size, all = allBoxIds().length;
  if (!all || n === all) return 'All boxes';
  if (n === 0) return 'Pick courses';
  const ids = selectedInOrder();
  if (n === 1) return (boxById[ids[0]] && boxById[ids[0]].title) || ids[0];
  if (n === 2) return ids.map(id => (boxById[id] && boxById[id].title) || id).join(' + ');
  return n + ' boxes';
}

function syncScopePicker() {
  const btn = $('scopeToggle');
  if (!btn) return;
  if (scopePanelOpen) closeLeaderboard(false);
  document.querySelectorAll('#scopePicker input[type=checkbox]').forEach(inp => { inp.checked = selectedBoxes.has(inp.value); });
  btn.textContent = scopeButtonText();
  if (selectedBoxes.size === 0) btn.title = 'Pick courses to focus the tree';
  else btn.removeAttribute('title');
  const panel = $('scopePanel');
  if (panel) panel.hidden = !scopePanelOpen;
  btn.setAttribute('aria-expanded', String(scopePanelOpen));
  syncUniversityControl();
  applyUniversityRowVisibility();
  document.documentElement.classList.toggle('scope-open', !!scopePanelOpen);
  placeScopePanel();
}

function syncFocusPrompt() {
  const note = $('focusPrompt');
  if (note) note.hidden = selectedBoxes.size > 0;
}

function nightModeControl() {
  const sel = el('select', { id: 'nightMode', 'aria-label': 'Night mode' });
  const current = knownNightMode(progress.nightMode) || 'auto';
  [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].forEach(([value, text]) => {
    const opt = el('option', { value, text });
    if (value === current) opt.selected = true;
    sel.append(opt);
  });
  sel.onchange = () => setNightPref(sel.value);
  return el('label', { class: 'sky-pref night-pref' }, 'Night', sel);
}
function buildControls() {
  const hc = $('hctl');
  const groupBtn = $('btnGroup');
  if (groupBtn && groupBtn.parentNode) groupBtn.remove();
  hc.innerHTML = '';
  const list = el('div', { class: 'scope-list', role: 'group', 'aria-label': 'Courses, select all that apply' });
  const childIds = new Set();
  (COLLECTIONS && COLLECTIONS.boxes || []).forEach(b => (b.children || []).forEach(id => childIds.add(id)));
  const appendBox = (box, depth, parentEl) => {
    const kids = (box.children || []).map(cid => boxById[cid]).filter(Boolean);
    const row = el('div', { class: 'scope-row' + (depth ? ' depth' : '') });
    let chapters = null;
    if (kids.length) {
      const cid = 'scopeChapters-' + String(box.id).replace(/[^A-Za-z0-9_-]/g, '-');
      chapters = el('div', { class: 'scope-chapters', id: cid, hidden: true });
      const title = box.title || box.id;
      const toggle = el('button', {
        type: 'button',
        class: 'scope-expand',
        'aria-expanded': 'false',
        'aria-controls': cid,
        'aria-label': 'Show chapters of ' + title,
        onclick: e => {
          e.preventDefault();
          e.stopPropagation();
          const open = !!chapters.hidden;
          chapters.hidden = !open;
          toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
          toggle.setAttribute('aria-label', (open ? 'Hide chapters of ' : 'Show chapters of ') + title);
          toggle.textContent = open ? '▾' : '▸';
        }
      }, '▸');
      row.append(toggle);
    }
    const input = el('input', { type: 'checkbox', value: box.id });
    input.checked = selectedBoxes.has(box.id);
    input.addEventListener('change', () => {
      const next = new Set(selectedBoxes);
      if (input.checked) next.add(box.id); else next.delete(box.id);
      setScope([...next]);
    });
    row.append(el('label', {}, input, el('span', { text: scopeOptionLabel(box, depth) })));
    if (depth === 0 && isCourseLike(box)) {
      row.append(el('button', {
        type: 'button', class: 'btn small scope-exam', 'data-exam-box': box.id,
        onclick: e => { e.preventDefault(); e.stopPropagation(); openExamSetup(box.id); }
      }, 'Exam'));
    }
    parentEl.append(row);
    if (chapters) {
      kids.forEach(child => appendBox(child, depth + 1, chapters));
      parentEl.append(chapters);
    }
  };
  const scopeTops = (COLLECTIONS && COLLECTIONS.boxes || []).filter(b => !childIds.has(b.id));
  const scopeDone = [];
  const scopeOpen = [];
  scopeTops.forEach(box => (courseFullyPlayable(box.id) ? scopeDone : scopeOpen).push(box));
  scopeDone.concat(scopeOpen).forEach(b => appendBox(b, 0, list));
  const panel = el('div', { class: 'scope-panel', id: 'scopePanel' });
  panel.hidden = true;
  panel.append(
    el('p', { id: 'focusPrompt', class: 'focus-prompt', hidden: selectedBoxes.size > 0, text: 'Pick the courses you want to study. Nothing is focused until you do.' }),
    el('div', { class: 'scope-quick' },
      el('button', { type: 'button', id: 'scopeAll', onclick: e => { e.preventDefault(); setScope(null); } }, 'All'),
      el('button', { type: 'button', id: 'scopeNone', onclick: e => { e.preventDefault(); setScope([]); } }, 'None')),
    list);
  const toggle = el('button', { type: 'button', id: 'scopeToggle', class: 'scope-toggle', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'scopePanel',
    onclick: e => { e.stopPropagation(); scopePanelOpen = !scopePanelOpen; syncScopePicker(); } }, scopeButtonText());
  const chk = el('input', { type: 'checkbox', id: 'onlyPlay' });
  chk.checked = filter.playable;
  chk.onchange = () => { setPlayablePref(chk.checked); };
  const head = [universityControl()];
  if (groupBtn) head.push(groupBtn);
  hc.append(
    ...head,
    el('div', { class: 'seg', role: 'group', 'aria-label': 'View' },
      el('button', { id: 'vTree', 'aria-pressed': String(filter.view === 'tree'), onclick: () => setView('tree') }, 'Tree'),
      el('button', { id: 'vGrid', 'aria-pressed': String(filter.view === 'grid'), onclick: () => setView('grid') }, 'Grid')),
    el('div', { class: 'seg', role: 'group', 'aria-label': 'Row placement' },
      el('button', { id: 'rowBalanced', 'aria-pressed': String(rowMode === 'balanced'), title: 'Keep each skill on the row just under its nearest follow-up', onclick: () => setRowMode('balanced', true) }, 'Balanced'),
      el('button', { id: 'rowAdventurous', 'aria-pressed': String(rowMode === 'adventurous'), title: 'Place each skill just above its deepest prerequisite', onclick: () => setRowMode('adventurous', true) }, 'Adventurous'),
      el('button', { id: 'rowMethodical', 'aria-pressed': String(rowMode === 'methodical'), title: 'Place each skill by its longest follow-up chain, with skills that have none on the top row', onclick: () => setRowMode('methodical', true) }, 'Methodical')),
    el('label', { class: 'chk' }, chk, 'Playable only'),
    el('span', { class: 'scope-label', id: 'scopeLabel', text: 'Courses' }),
    el('div', { class: 'scope-multi', id: 'scopePicker' }, toggle, panel));
  if (!buildControls.bound) {
    document.addEventListener('click', e => {
      if (scopePanelOpen && treeScopeOpen() && !(e.target.closest && e.target.closest('#scopePicker'))) { scopePanelOpen = false; syncScopePicker(); }
      if (!(e.target.closest && e.target.closest('.clone-tag,.clone-menu'))) closeCloneMenu();
    });
    buildControls.bound = true;
  }
  const row = document.querySelector('#appHeader .hright') || document.querySelector('#appHeader .hrow');
  document.querySelectorAll('#appHeader .pref-cluster').forEach(n => n.remove());
  if (row) row.append(el('span', { class: 'pref-cluster' }, nightModeControl(), musicControls(false)));
  syncScopePicker();
  syncFocusPrompt();
  if (tourActive) tourLayout();
}

function unionSkillIds(scope) {
  if (scope == null || scope === '') return null;
  const boxes = Array.isArray(scope) ? scope : [scope];
  const ids = new Set();
  boxes.forEach(id => { if (boxById[id]) getBoxDescendantSkills(id).forEach(s => ids.add(s)); });
  return ids;
}

function scopeName(scope) {
  if (scope == null || scope === '') return 'Everything';
  const boxes = (Array.isArray(scope) ? scope : [scope]).filter(Boolean);
  if (!boxes.length) return 'nothing selected';
  const names = boxes.map(id => (boxById[id] && boxById[id].title) || id);
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + ' + ' + names[1];
  return 'the union of ' + names.length + ' boxes';
}

function scopeNoteText() {
  const scope = scopeForPlan();
  if (Array.isArray(scope) && scope.length === 0) return 'No boxes selected. Choose one or more courses or chapters to build a learning plan.';
  if (scope == null) return `Planning for Everything: ${playable.length} playable skills. Coming-soon skills (${skills.length - playable.length}) are excluded.`;
  const ids = unionSkillIds(scope);
  const n = playable.filter(s => ids.has(s.id)).length;
  const name = scopeName(scope);
  const quoted = scope.length === 1 ? '"' + name + '"' : name;
  return `Planning for ${n} playable skill${n === 1 ? '' : 's'} in ${quoted}. Prerequisites outside this scope will be included to Level 2.`;
}

function refreshOpenPlan() {
  const results = $('planResults');
  if (!results) return;
  planState.open = null;
  planResults(results);
}

function setScope(ids, opts) {
  if (ids == null) selectedBoxes = new Set(allBoxIds());
  else {
    const list = typeof ids === 'string' ? (ids ? [ids] : []) : ids;
    const next = new Set();
    (list || []).forEach(id => { if (boxById[id]) next.add(id); });
    selectedBoxes = next;
  }
  savePlanScope();
  writeFocusUrl();
  computeLayouts();
  updateBlobsDOM();
  legendBuild();
  if (world) showLayout(layoutMode, false);
  rebuildGridIfReady();
  refreshAll();
  refreshOpenPlan();
  syncScopePicker();
  syncFocusPrompt();
  if (opts && opts.focus && filter.view === 'tree') focusScope();
  sgEmit('focus', { all: selectionIsAll(), boxes: selectionIsAll() ? [] : selectedInOrder() });
}

function scheduleTreeFlush() {
  if (treeFlushQueued) return;
  treeFlushQueued = true;
  queueMicrotask(() => {
    treeFlushQueued = false;
    if (quizOpen) return;
    const popId = pendingPopId;
    const dirty = treeDirty;
    if (!dirty && !popId) return;
    pendingPopId = null;
    treeDirty = false;
    if (dirty) refreshAll();
    if (!popId) return;
    document.querySelectorAll('.tile[data-id="' + popId + '"]').forEach(t => {
      t.classList.add('pop');
      setTimeout(() => t.classList.remove('pop'), 900);
    });
  });
}
function refreshAll() {
  canvasGeomGen++;
  if (quizOpen) { treeDirty = true; return; }
  document.querySelectorAll('.tile[data-id]').forEach(refreshTile);
  renderStats();
  $('qCount').textContent = queue().length;
  fillChapterCounts();
  applyBoxFilter(); applyGridFilter(); applyEdgeHighlight();
  syncScopePicker();
  renderTodo();
  scheduleTreeCanvas();
  scheduleTreeCull();
  syncPlaceButton();
  const planBox = $('planResults');
  if (planBox) {
    planResults(planBox);
    scrollPlanCurrent();
  }
  if (tourActive) tourLayout();
  if (ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.refresh();
}

function renderStats() {
  const counts = [0, 0, 0, 0, 0];
  skills.forEach(s => {
    const t = tierOf(s.id);
    if (t === 0 && !isPlayable(s.id)) return;
    counts[t]++;
  });
  const pct = skills.reduce((a, s) => a + tierOf(s.id), 0) / (4 * skills.length) * 100;
  const pp = playable.length ? playable.reduce((a, s) => a + tierOf(s.id), 0) / (4 * playable.length) * 100 : 0;
  const f = v => v < 10 ? v.toFixed(1) : String(Math.round(v));
  const st = $('stats'); st.innerHTML = '';
  const nReady = skills.filter(s => isReady(s.id)).length;
  const nSoon = skills.length - playable.length;
  st.append(el('div', { class: 'meter', title: 'Weighted by tier: Practiced = ¼, Level 1 = ½, Level 2 = ¾, Mastered = 1 per skill' },
    el('span', { text: 'Colored in' }), el('b', { id: 'pctTxt', text: f(pct) + '%' }),
    el('span', { class: 'bar' }, el('i', { style: `width:${pct}%` })), el('span', { style: 'font-size:12px;color:var(--ink2);white-space:nowrap', text: `${f(pp)}% of playable` })));
  st.append(el('span', { class: 'sep' }));
  TIERS.forEach((n, i) => st.append(el('span', { class: 'chip', 'data-tier': i, title: i === 0 ? 'Playable skills not started yet. Coming-soon skills have no round-1 questions and are counted separately.' : 'Skills at ' + n }, el('span', { class: 'sw t' + i, style: `--f:${FILL[i]}%` }), n, ' ', el('b', { text: counts[i] }))));
  st.append(el('span', { class: 'chip', title: 'Unpracticed skills whose prerequisites are all at Level 2 or Mastered (skills with no prerequisites are ready from the start; coming-soon prerequisites are ignored)' }, el('span', { class: 'sw ready' }), 'Ready to learn ', el('b', { text: nReady })));
  st.append(el('span', { class: 'chip', 'data-stat': 'soon', title: 'No round-1 questions yet' }, el('span', { class: 'sw soon' }), 'Coming soon ', el('b', { text: nSoon })));
}

function readUi() {
  try {
    const u = JSON.parse(localStorage.getItem(UIKEY) || 'null');
    return u && typeof u === 'object' ? u : {};
  } catch (e) { return {}; }
}
function writeUi(patch) {
  try { localStorage.setItem(UIKEY, JSON.stringify(Object.assign({}, readUi(), patch))); } catch (e) { }
}
function setView(v) {
  filter.view = v;
  const tree = tv || nodeById('treeView');
  const grid = nodeById('gridView');
  if (tree) tree.hidden = v !== 'tree';
  if (grid) grid.hidden = v !== 'grid';
  const groupBtn = $('btnGroup');
  if (groupBtn) groupBtn.hidden = v !== 'tree';
  placeGround();
  $('vTree').setAttribute('aria-pressed', String(v === 'tree')); $('vGrid').setAttribute('aria-pressed', String(v === 'grid'));
  writeUi({ view: v });
  if (ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.setCovered(v !== 'tree' || treeCovered());
  if (v === 'grid') ensureGrid();
  applyGridFilter();
  scheduleTreeCanvas();
  scheduleTreeCull();
  syncSkyBodies();
  if (tourActive) tourLayout();
}

function short(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s }

/* ====================== skill panel ====================== */
function selectSkill(id, focus) {
  const opened = selected !== id;
  selected = id;
  document.querySelectorAll('.tile[data-id]').forEach(refreshTile);
  placePanel(); panel.classList.add('open'); panel.setAttribute('aria-hidden', 'false');
  renderPanel(); applyEdgeHighlight();
  if (focus && filter.view === 'tree') focusTile(id);
  if (focus && filter.view === 'grid') {
    const t = [...document.querySelectorAll(`#gridView .tile[data-id="${id}"]`)].find(el => el.offsetParent);
    t && t.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (opened) sgEmit('skill_open', { skill_id: id });
  if (tourActive) tourLayout();
  if (ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.highlight(id, !!focus);
}

function placePanel() {
  const bar = document.getElementById('warnbar');
  const barH = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().height : 0;
  const mainTop = document.querySelector('main').getBoundingClientRect().top;
  const room = window.innerHeight - mainTop;
  panel.style.top = (quizOpen || room < 520) ? barH + 'px' : Math.max(mainTop, barH) + 'px';
}

function closePanel() {
  const was = selected;
  panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true');
  selected = null; document.querySelectorAll('.tile[data-id]').forEach(refreshTile); applyEdgeHighlight();
  if (was && !quizOpen) { const vis = [...document.querySelectorAll(`.tile[data-id="${was}"]`)].find(x => x.offsetParent); vis && vis.focus({ preventScroll: true }) }
  if (tourActive) tourLayout();
  if (ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.highlight('', false);
}

function tierPill(id) {
  const s = byId[id], t = tierOf(id);
  const outside = !skillInSelection(id) && !selectionIsAll() && selectedBoxes.size > 0;
  return el('button', { class: 'pill' + (outside ? ' ext' : ''), style: colorOf(id), onclick: () => selectSkill(id, true), title: TIERS[t] + (isPlayable(id) ? '' : ' · coming soon') + (outside ? ' · prerequisite outside this scope' : '') },
    el('span', { class: 'sw t' + t, style: `--f:${FILL[t]}%;width:14px;height:14px;border-color:${chColor(getSkillColorIndex(id))}` }), (outside ? '☆ ' : '') + short(s.name, 40))
}

const need = n => Math.ceil(n * 2 / 3);

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_WATCH = 'https://www.youtube.com/watch?v=';
const YT_THUMB = 'https://i.ytimg.com/vi/';

/* Optional skill.video: {url, title?, start?, endorsed?}. Returns a sidebar card, or null. */
function recommendedVideoCard(video) {
  if (!video || typeof video !== 'object' || Array.isArray(video)) return null;
  const keys = Object.keys(video);
  if (keys.some(k => k !== 'url' && k !== 'title' && k !== 'start' && k !== 'endorsed')) return null;
  if (typeof video.url !== 'string' || !video.url || /\s/.test(video.url)) return null;
  let u;
  try { u = new URL(video.url); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password || (u.port && u.port !== '80' && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  let id = '';
  if (host === 'youtube.com' || host === 'www.youtube.com') {
    if ((u.pathname.replace(/\/+$/, '') || '/') !== '/watch') return null;
    const vs = u.searchParams.getAll('v');
    if (vs.length !== 1) return null;
    id = vs[0];
  } else if (host === 'youtu.be' || host === 'www.youtu.be') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length !== 1) return null;
    id = parts[0];
  } else return null;
  if (!YT_ID.test(id)) return null;
  if (video.start != null && (typeof video.start !== 'number' || !Number.isInteger(video.start) || video.start < 0)) return null;
  if (video.title != null && (typeof video.title !== 'string' || !video.title.trim())) return null;
  if ('endorsed' in video && typeof video.endorsed !== 'boolean') return null;
  let href = YT_WATCH + id;
  if (video.start != null) href += '&t=' + video.start;
  const kicker = video.endorsed === true ? 'Recommended 3rd party video' : 'Relevant 3rd party video (not endorsed)';
  const copy = [el('span', { class: 'video-kicker', text: kicker })];
  if (video.title != null) copy.push(el('span', { class: 'video-title', text: video.title.trim() }));
  return el('a', {
    class: 'video-card', id: 'videoCard', href: href, target: '_blank', rel: 'noopener noreferrer'
  }, el('img', { class: 'video-thumb', src: YT_THUMB + id + '/mqdefault.jpg', alt: '' }), el('span', { class: 'video-copy' }, copy));
}

function togglePanelDetails() {
  const btn = $('panelDetailsToggle');
  const box = $('panelDetails');
  if (!btn || !box) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.setAttribute('aria-label', open ? 'Hide skill details' : 'Show skill details');
  btn.textContent = open ? '▾' : '▸';
  box.hidden = !open;
}
function renderPanel() {
  const id = selected; panel.innerHTML = ''; if (!id) return;
  const s = byId[id], t = tierOf(id), soon = !isPlayable(id), ready = isReady(id);
  const nextR = t + 1, kids = [];
  kids.push(el('button', { class: 'close', 'aria-label': 'Close panel', onclick: closePanel }, '×'));
  kids.push(el('div', { style: colorOf(id) }, el('span', { class: 'cpill', id: 'panelChapter', text: chapterLabel(id) })));
  kids.push(el('div', { class: 'panel-head' },
    el('h2', { text: s.name, id: 'panelTitle' }),
    el('button', {
      type: 'button', class: 'panel-details-toggle', id: 'panelDetailsToggle',
      'aria-expanded': 'false', 'aria-controls': 'panelDetails', 'aria-label': 'Show skill details',
      onclick: togglePanelDetails
    }, '▸')));
  const boxNames = (skillToBoxes[id] || []).map(bid => boxById[bid] && boxById[bid].title).filter(Boolean);
  kids.push(el('div', { id: 'panelDetails', hidden: true },
    el('div', { class: 'kv', id: 'panelSkillId', text: 'id: ' + s.id }),
    s.summary ? el('p', { class: 'kv', id: 'skillSummary', text: s.summary }) : null,
    boxNames.length ? el('div', { class: 'kv', id: 'boxList', text: 'Boxes: ' + boxNames.join(' · ') }) : null));
  if (soon) {
    kids.push(el('div', { class: 'note soon', role: 'note' }, el('b', { text: 'Coming soon. ' }), "This skill is in the tree, but its questions haven't been written yet, so it can't be practiced in this demo."));
    const soonCard = recommendedVideoCard(s.video);
    if (soonCard) kids.push(soonCard);
  } else {
    kids.push(el('div', { class: 'steps', style: colorOf(s.id), role: 'img', 'aria-label': 'Tier: ' + TIERS[t] },
      TIERS.map((n, i) => el('div', { class: 'step' + (i <= t && i > 0 ? ' done' : '') + (i === t ? ' cur' : '') }, el('div', { class: 'dot', text: i > 0 && i <= t ? '✓' : '' }), n))));
    kids.push(el('div', { class: 'kv', id: 'panelTier' }, el('b', { text: 'Tier: ' }), TIERS[t], ready ? ' · ready to learn' : ''));
    kids.push(el('div', { class: 'kv', id: 'panelLast', title: lastOf(id) ? fmtDate(lastOf(id)) : '' }, el('b', { text: 'Last practiced: ' }), lastOf(id) ? `${ago(lastOf(id))} (${fmtDate(lastOf(id))})` : 'never'));
    if (hasExplainer(id)) {
      kids.push(el('button', { class: 'btn explainer-btn', style: 'width:100%;justify-content:center;margin-top:10px', id: 'explainerBtn', onclick: () => openExplainer(id) }, el('span', { class: 'exp-icon', 'aria-hidden': 'true', text: '📖' }), t === 0 ? 'Read first' : 'Explainer'));
    }
    const videoCard = recommendedVideoCard(s.video);
    if (videoCard) kids.push(videoCard);
    const gaps = prereqGaps(id), soonP = s.prereqs.filter(p => !isPlayable(p));
    if (t === 0 && ready) kids.push(el('div', { class: 'note ok', id: 'readyNote' }, el('b', { text: 'Ready to learn: ' }), s.prereqs.length && s.prereqs.some(isPlayable) ? 'all its prerequisites are at Level 2 or Mastered.' : 'it has no prerequisites you can practice yet, so you can start right away.'));
    if (gaps.length && t === 0) kids.push(el('div', { class: 'note warn', id: 'prereqNote' }, el('b', { text: 'Gentle heads-up: ' }), `this skill is recommended once its prerequisites reach Level 2. Still to go: ${gaps.map(p => `${byId[p].name} (${TIERS[tierOf(p)]})`).join('; ')}. Nothing is locked, so start whenever you like.`));
    if (soonP.length) kids.push(el('div', { class: 'note info', id: 'soonNote' }, `${soonP.length} prerequisite${soonP.length > 1 ? 's are' : ' is'} coming soon (${soonP.map(p => byId[p].name).join('; ')}). ${soonP.length > 1 ? 'They have' : 'It has'} no questions yet, so ${soonP.length > 1 ? 'they are' : 'it is'} ignored when deciding whether this skill is ready.`));
    if (quizOpen) kids.push(el('div', { class: 'note info', text: 'Finish or leave the current quiz to start something new.' }));
    else if (t < 4) {
      const n = roundQsCount(id, nextR);
      if (!n) kids.push(el('div', { class: 'note soon', text: `Round ${nextR} questions aren't written yet for this skill.` }));
      else if (nextR === 1) {
        kids.push(el('button', { class: 'btn primary', style: 'width:100%;justify-content:center;margin-top:10px;padding:11px', id: 'startBtn', onclick: () => doStartQuiz(id, 1, 'practice') }, `Start Round 1 quiz · ${n} questions`));
        kids.push(el('div', { class: 'kv', style: 'margin-top:6px', text: 'A practice quiz, not a mastery challenge — available any time. Finish it to color the skill in as Practiced.' }));
      } else {
        kids.push(el('button', { class: 'btn hot', style: 'width:100%;justify-content:center;margin-top:10px;padding:11px', id: 'startBtn', onclick: () => doStartQuiz(id, nextR, 'challenge') }, `Start mastery challenge → ${TIERS[nextR]} · ${n} questions`));
        kids.push(el('div', { class: 'kv', style: 'margin-top:6px', text: `Get at least ${need(n)} of ${n} right to level up. If you miss, you keep your tier — no penalty, retry any time.` }));
      }
    } else {
      kids.push(el('div', { class: 'note ok', text: 'Mastered! This skill is fully colored in.' }));
      if (hasRound(id, 4)) kids.push(el('button', { class: 'btn', style: 'width:100%;justify-content:center', id: 'startBtn', onclick: () => doStartQuiz(id, 4, 'review') }, 'Review round 4 (no tier change)'));
    }
  }
  const task = nextTodoType(id);
  if (task) kids.push(todoAddButton(task, id));
  kids.push(el('h3', { text: 'Prerequisites' }));
  kids.push(s.prereqs.length ? el('div', { class: 'chips', id: 'prereqChips' }, s.prereqs.map(tierPill)) : el('div', { class: 'kv', text: 'None — a starting point.' }));
  const deps = dependents[id];
  kids.push(el('h3', { text: 'Leads to' }));
  kids.push(deps.length ? el('div', { class: 'chips' }, deps.map(tierPill)) : el('div', { class: 'kv', text: 'Nothing yet in this draft tree.' }));
  const hist = (progress.skills[id] && progress.skills[id].history || []).slice(-6).reverse();
  if (hist.length) {
    kids.push(el('h3', { text: 'Recent attempts' }));
    kids.push(el('div', { class: 'hist' }, hist.map(h => el('div', {}, `Round ${h.round}: ${h.correct}/${h.total} · `, el('span', { class: h.passed ? 'p' : 'f', text: h.round === 1 ? 'completed' : (h.passed ? 'passed' : 'not yet') }), ` · ${fmtDate(h.t)}`))));
  }
  panel.append(...kids);
  panel.scrollTop = 0;
}

/* Optional listener for usage measurement. Events before the listener attaches are kept and replayed once. */
const sgListeners = [];
const sgPending = [];
function sgEmit(type, detail) {
  const payload = detail || {};
  if (!sgListeners.length) {
    sgPending.push({ type: type, detail: payload });
    if (sgPending.length > 30) sgPending.shift();
    return;
  }
  for (let i = 0; i < sgListeners.length; i++) {
    try { sgListeners[i](type, payload); } catch (err) { }
  }
}

/* ====================== quiz (with lazy bank loading) ====================== */
let quizEl;
let quiz = null;
let quizToolKey = '';
let bankLoading = false;

/* Session-only calculator state. It is not a bank field and it is not saved. */
const CALC_COLORS = ['#6c5ce7', '#ff7a59', '#1fb26b', '#22b8e6', '#e5484d', '#f5a524'];
const calcState = {
  open: false,
  rows: [''],
  exprs: [''],
  view: null,
  viewPinned: false,
  fitKey: null
};
function resetQuizCalculator() {
  calcState.rows = [''];
  calcState.exprs = [''];
  calcState.view = null;
  calcState.viewPinned = false;
  calcState.fitKey = null;
  if ($('calcRows')) renderCalcRows();
  if ($('calcExprs')) renderCalcExprs();
  if (calcState.open) drawCalc();
}
let calcFields = [];
let calcFnFields = [];
let calcResize = null;
const CALC_WIDTH_KEY = 'skilltree.calcWidth.v1';
const CALC_EXPR_MAX = 12;

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a }
const POSITIONAL = /(all|none|both|neither) of the (above|these|options)|none of these|all of these/i;

function prepareQ(q) {
  const p = { q, chosen: null, text: '', correct: null, done: false, picks: [] };
  if (q.type === 'mc' || q.type === 'multi') {
    let perm = q.options.map((_, i) => i);
    if (!q.options.some(o => POSITIONAL.test(o))) perm = shuffle(perm);
    p.perm = perm; p.opts = perm.map(i => q.options[i]);
    if (q.type === 'mc') p.ci = perm.indexOf(q.correct_index);
  } else if (q.type === 'order') {
    const perm = shuffle(q.steps.map((_, i) => i));
    if (perm.length > 1 && perm.every((orig, i) => orig === i)) [perm[0], perm[1]] = [perm[1], perm[0]];
    p.perm = perm;
  } else if (q.type === 'error' && q.reasons && q.reasons.length) {
    p.reasonPerm = shuffle(q.reasons.map((_, i) => i));
    p.reason = null;
  }
  return p;
}

async function doStartQuiz(id, round, mode) {
  if (bankLoading) return;
  const epoch = quizEpoch;
  if (mode === 'practice' || mode === 'challenge') {
    stopQuizSounds();
    primeQuizSound();
  }

  const meta = bankMeta[id];
  if (!meta) { toast('No question bank for this skill.'); return; }
  
  if (!bankCache[id]) {
    bankLoading = true;
    renderPanel();
    const btn = $('startBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading questions…'; }
    
    try {
      await fetchBank(id);
    } catch (e) {
      bankLoading = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Retry loading'; }
      if (epoch !== quizEpoch) return;
      openModal({
        title: 'Failed to load questions',
        body: el('p', { text: `Could not load the question bank for this skill: ${e.message || e}. Check your network connection and try again.` }),
        actions: [{ label: 'OK' }]
      });
      return;
    }
    bankLoading = false;
  }
  
  if (epoch !== quizEpoch) return;
  const qs = bankCache[id].filter(q => q.round === round);
  if (!qs.length) { toast('No questions for this round.'); return; }
  startQuiz(id, round, mode, qs);
}

const DIAG_DOWN = 'I think I need to check my fundamental skills first before this';
const DIAG_PARALLEL = 'I feel good about the fundamentals but I want to learn more about this problem before moving on';
const DIAG_UP = "I feel confident about this problem, let's move forward";
const DIAG_DONE = "I'm done";
let diagBusy = false;
// Choice guide visibility. Not saved. A new question, the summary, and closing
// the quiz start it closed. Re-rendering the same question keeps it.
let diagInfoOpen = false;

function applyDiagInfo(open) {
  diagInfoOpen = !!open;
  const btn = document.getElementById('diagInfoToggle');
  const panel = document.getElementById('diagInfoPanel');
  if (!btn || !panel) return;
  btn.setAttribute('aria-expanded', diagInfoOpen ? 'true' : 'false');
  panel.hidden = !diagInfoOpen;
}

function toggleDiagInfo() {
  // A new question's bank loads while the previous button is still on screen.
  // Ignore clicks until that load finishes, or the next question can open the guide.
  if (diagBusy) return;
  applyDiagInfo(!diagInfoOpen);
}

function resetDiagInfo() {
  applyDiagInfo(false);
}

function sectionKey(id) {
  const chs = (skillToBoxes[id] || []).map(bid => boxById[bid]).filter(b => b && b.kind === 'chapter').map(b => b.id).sort();
  if (chs.length) return chs.join('\0');
  const s = byId[id];
  if (s && s.chapter != null) return 'chapter:' + s.chapter;
  return '';
}

function placementOpts() {
  const ids = skills.map(s => s.id);
  const prereqs = {};
  ids.forEach(id => { prereqs[id] = (byId[id].prereqs || []).slice(); });
  const sections = {};
  ids.forEach(id => { sections[id] = sectionKey(id); });
  const place = progress.placement || { visited: [] };
  return {
    ids: ids,
    prereqs: prereqs,
    depth: window.PlacementNav.depths(ids, prereqs),
    sections: sections,
    playable: isPlayable,
    tier: tierOf,
    visited: place.visited || [],
    name: id => byId[id] ? byId[id].name : id
  };
}

function syncPlaceButton() {
  const b = $('btnPlace');
  if (!b) return;
  const p = progress.placement;
  if (p && p.done) b.textContent = 'Placement summary';
  else if (p && (p.paused || p.current)) b.textContent = 'Continue placement';
  else b.textContent = 'Find my current skill level';
}

function showPlacementSummary() {
  resetDiagInfo();
  const place = progress.placement || {};
  quiz = { id: place.current, mode: 'diagnostic', items: [], i: 0, result: null, summary: true, t0: Date.now() };
  quizOpen = true;
  document.body.classList.add('quiz-open');
  if (quizEl) quizEl.classList.add('open');
  document.body.style.overflow = 'hidden';
  closeModal();
  if (panelOpen()) { panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true'); }
  try { renderQuiz(); }
  catch (e) { closeQuizUI(); throw e; }
}

async function openDiagnosticQuestion(id) {
  resetDiagInfo();
  const epoch = quizEpoch;
  const guide = document.getElementById('diagInfoToggle');
  if (guide) guide.disabled = true;
  if (!byId[id] || !window.PlacementNav) { showPlacementSummary(); return; }
  let bank;
  try { bank = await fetchBank(id); }
  catch (e) {
    if (epoch !== quizEpoch) return;
    toast('Could not load that question. You can come back later.');
    showPlacementSummary();
    return;
  }
  if (epoch !== quizEpoch) return;
  const qs = (bank || []).filter(q => q.round === 1);
  const place = progress.placement || { visited: [], current: null, paused: false, done: false };
  const visited = (place.visited || []).slice();
  if (!qs.length) {
    if (visited.indexOf(id) < 0) visited.push(id);
    const opts = placementOpts();
    opts.visited = visited;
    const next = window.PlacementNav.feed(id, opts);
    progress.placement = { current: next, visited: visited, paused: !next, done: !next };
    saveProgress();
    if (!next) { showPlacementSummary(); return; }
    return openDiagnosticQuestion(next);
  }
  progress.placement = { current: id, visited: visited, paused: false, done: false };
  saveProgress();
  syncPlaceButton();
  // Clear again after the bank load. A click during the wait must not stick.
  resetDiagInfo();
  if (epoch !== quizEpoch) return;
  startQuiz(id, 1, 'diagnostic', [qs[0]]);
}

async function startDiagnostic(force) {
  if (diagBusy || !window.PlacementNav) return;
  diagBusy = true;
  try {
    const place = progress.placement;
    const opts = placementOpts();
    // "I'm done" keeps the summary. Continue is the only way back in, including
    // when a skill becomes playable after the earlier pass was finished.
    if (place && place.done && !force) { showPlacementSummary(); return; }
    const resumeState = place && place.done ? Object.assign({}, place, { done: false }) : place;
    let id = resumeState ? window.PlacementNav.resumeTarget(resumeState, opts) : null;
    if (!id) id = window.PlacementNav.startingSkill(opts);
    if (!id) {
      progress.placement = { current: null, visited: (place && place.visited) || [], paused: false, done: true };
      saveProgress();
      showPlacementSummary();
      return;
    }
    await openDiagnosticQuestion(id);
  } finally { diagBusy = false; }
}

async function moveDiagnostic(dir) {
  if (diagBusy || !quiz || quiz.mode !== 'diagnostic' || quiz.summary || !window.PlacementNav) return;
  diagBusy = true;
  try {
    const opts = placementOpts();
    const state = progress.placement || { current: quiz.id, visited: [], paused: false, done: false };
    if (!state.current) state.current = quiz.id;
    const result = window.PlacementNav.applyMove(state, dir, opts);
    if (result.tier && byId[result.tier.id]) {
      const rec = sk(result.tier.id);
      if (rec.tier < 3) rec.tier = 3;
    }
    progress.placement = {
      current: result.current,
      visited: result.visited.slice(),
      paused: !!result.paused,
      done: !!result.done
    };
    saveProgress();
    refreshAll();
    if (dir === 'done' || result.paused || result.done || !result.current) {
      showPlacementSummary();
      return;
    }
    await openDiagnosticQuestion(result.current);
  } finally { diagBusy = false; }
}

function diagnosticInfo() {
  const open = diagInfoOpen;
  return el('div', { class: 'diag-info', id: 'diagInfo' },
    el('button', {
      type: 'button',
      class: 'btn diag-info-toggle',
      id: 'diagInfoToggle',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': 'diagInfoPanel',
      onclick: toggleDiagInfo
    },
      el('span', { class: 'diag-info-label', text: 'What these choices do' }),
      el('span', { class: 'diag-info-caret', 'aria-hidden': 'true' })),
    el('div', {
      class: 'diag-info-panel',
      id: 'diagInfoPanel',
      role: 'region',
      'aria-labelledby': 'diagInfoToggle',
      hidden: !open
    },
      el('ul', { class: 'diag-info-notes', id: 'diagInfoNotes' },
        el('li', { id: 'diagInfoAnswer', text: 'Answering this question right or wrong does not change your placement. Only the choice buttons do.' }),
        el('li', { id: 'diagInfoScore', text: 'A placement check earns no score, no points, and no mastery. Every skill still needs its mastery challenge to be mastered.' }),
        el('li', { id: 'diagInfoAsk', text: 'Only fully unpracticed skills are asked, and a skill you already finished in placement is not asked again.' })),
      el('h3', { id: 'diagInfoDownLabel', text: DIAG_DOWN }),
      el('p', { id: 'diagInfoDown', text: 'Your level on this skill does not change. The next question is the closest unpracticed prerequisite below this skill, preferring the same section. Practiced or already finished skills in between are skipped, so it can be more than one level lower. If there is none, the next question is another unpracticed skill, preferring the same section and a nearby depth. If no unpracticed skill is left, the placement summary opens.' }),
      el('h3', { id: 'diagInfoParallelLabel', text: DIAG_PARALLEL }),
      el('p', { id: 'diagInfoParallel', text: 'Your level on this skill does not change. The next question is another unpracticed skill at the same depth, preferring the same section. If there is none, the next question is another unpracticed skill. If no unpracticed skill is left, the placement summary opens.' }),
      el('h3', { id: 'diagInfoUpLabel', text: DIAG_UP }),
      el('p', { id: 'diagInfoUp', text: 'This skill is set to Level 2, and never to Mastered. Only this one skill is leveled up, not its prerequisites. The next question is the closest unpracticed skill that builds on this one, preferring the same section. Practiced or already finished skills in between are skipped, so it can be more than one level higher. If there is none, the next question is another unpracticed skill. If no unpracticed skill is left, the placement summary opens.' }),
      el('h3', { id: 'diagInfoDoneLabel', text: DIAG_DONE }),
      el('p', { id: 'diagInfoDone', text: 'Your level does not change. Your place is saved and the placement summary opens.' }),
      el('p', { id: 'diagInfoSummary', text: 'The summary lists the skills placed at Level 2, and "Where to start": unpracticed skills whose prerequisites are all at Level 2 or higher.' })));
}

function diagnosticActions() {
  return el('div', { class: 'diag-actions', id: 'diagActions' },
    el('button', { type: 'button', class: 'btn', id: 'diagDown', onclick: () => moveDiagnostic('down') }, DIAG_DOWN),
    el('button', { type: 'button', class: 'btn', id: 'diagParallel', onclick: () => moveDiagnostic('parallel') }, DIAG_PARALLEL),
    el('button', { type: 'button', class: 'btn', id: 'diagUp', onclick: () => moveDiagnostic('up') }, DIAG_UP),
    el('button', { type: 'button', class: 'btn', id: 'diagDone', onclick: () => moveDiagnostic('done') }, DIAG_DONE),
    el('div', { class: 'kv diag-note', id: 'diagNote', text: 'You can come back later. Your place is saved, and a skill you already finished is not asked again.' }));
}

function renderPlacementSummaryBody() {
  const surface = quizSurface();
  surface.replaceChildren();
  const wrap = el('div', { class: 'qwrap' });
  surface.append(wrap);
  const place = progress.placement || {};
  const opts = placementOpts();
  const sum = window.PlacementNav.summary(opts);
  const remaining = window.PlacementNav.showable(opts.ids, opts.playable, opts.tier, place.visited || []).length;
  wrap.append(el('div', { class: 'qtop' },
    el('button', { class: 'btn small', type: 'button', id: 'placeBack', onclick: () => closeQuizUI() }, '← Back to the tree'),
    el('h2', { text: 'Placement summary' })));
  const card = el('div', { class: 'qcard result', id: 'placeSummary' });
  card.append(el('p', { class: 'kv', id: 'placeNote', text: remaining
    ? 'You can come back later. Your place is saved, and a skill you already finished is not asked again.'
    : 'That covers every unpracticed skill. Mastery still needs a mastery challenge.' }));
  card.append(el('h3', { text: 'At Level 2' }));
  if (!sum.level2.length) card.append(el('p', { class: 'kv', id: 'placeLevel2Empty', text: 'No skill is at Level 2 yet.' }));
  else card.append(el('div', { class: 'diag-actions', id: 'placeLevel2' }, sum.level2.map(id => el('button', {
    type: 'button', class: 'btn', onclick: () => { closeQuizUI(); selectSkill(id, true); }
  }, byId[id] ? byId[id].name : id))));
  card.append(el('h3', { text: 'Where to start' }));
  if (!sum.start.length) card.append(el('p', { class: 'kv', id: 'placeStartEmpty', text: 'Nothing is ready to start yet.' }));
  else card.append(el('div', { class: 'diag-actions', id: 'placeStart' }, sum.start.map(id => el('button', {
    type: 'button', class: 'btn primary', onclick: () => { closeQuizUI(); selectSkill(id, true); }
  }, byId[id] ? byId[id].name : id))));
  if (remaining) card.append(el('button', { type: 'button', class: 'btn hot', id: 'placeContinue', onclick: () => startDiagnostic(true) }, 'Continue placement'));
  wrap.append(card);
  quizEl.scrollTop = 0;
}

function startQuiz(id, round, mode, qs) {
  quizEpoch++;
  quiz = { id, round, mode, items: qs.map(prepareQ), i: 0, result: null, t0: Date.now() };
  quizOpen = true;
  document.body.classList.add('quiz-open');
  quizEl.classList.add('open');
  syncTreeMount();
  document.body.style.overflow = 'hidden';
  try {
    closeModal(); renderPanel(); renderQuiz();
    if (panelOpen()) { panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true') }
    if (mode !== 'diagnostic') sgEmit('quiz_start', { skill_id: id, round: round, mode: mode, q_count: qs.length });
  } catch (e) {
    closeQuizUI();
    // renderPanel ran while the quiz was open, so it showed the in-quiz note
    // and left out the start button. Rebuild it now that the quiz is gone.
    renderPanel();
    throw e;
  }
}

function parseNum(s) {
  if (s == null) return NaN;
  s = String(s).trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/,/g, '').replace(/\s+/g, '').replace(/%$/, '');
  if (!s) return NaN;
  let m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eE]([+-]?\d+))?$/);
  if (m) return parseFloat(m[1] + (m[2] ? 'e' + m[2] : ''));
  m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))[x×*·]10\^?\(?([+-]?\d+)\)?$/i);
  if (m) return parseFloat(m[1] + 'e' + m[2]);
  m = s.match(/^([+-]?\d+\.?\d*)\/(\d+\.?\d*)$/);
  if (m && parseFloat(m[2]) !== 0) return parseFloat(m[1]) / parseFloat(m[2]);
  return NaN;
}

function checkNumeric(q, txt) {
  const x = parseNum(txt); if (!Number.isFinite(x)) return null;
  const a = q.answer, tol = (q.tolerance != null ? q.tolerance : 0.02);
  if (a === 0) return Math.abs(x) <= 1e-6;
  return Math.abs(x - a) <= tol * Math.abs(a) * (1 + 1e-9);
}

function fmtAns(a) {
  if (a === 0) return '0';
  const ab = Math.abs(a);
  if (ab >= 1e6 || ab < 1e-3) { const [m, e] = a.toExponential(3).split('e'); return m.replace(/\.?0+$/, '') + '×10^' + Number(e) }
  return String(Number(a.toPrecision(6)));
}

function hasUnit(u) {
  return u && u !== '(unitless)' && u.trim() !== '1';
}

function answerLine(it) {
  const q = it.q;
  if (q.type === 'mc') return `Answer: ${'ABCD'[it.ci]}. ${it.opts[it.ci]}`;
  if (q.type === 'numeric') return `Answer: ${fmtAns(q.answer)}${hasUnit(q.unit) ? ' ' + q.unit : ''}`;
  if (q.type === 'symbolic') {
    const alt = q.alternates && q.alternates.length ? ` (also ${q.alternates.join(' or ')})` : '';
    return `Answer: ${q.answer}${alt}`;
  }
  if (q.type === 'order') return 'Answer: ' + q.steps.map((s, i) => `${i + 1}. ${s}`).join('   ');
  if (q.type === 'error') {
    let line = `Answer: step ${q.flaw_index + 1}. ${q.steps[q.flaw_index]}`;
    if (q.reasons && q.correct_reason != null) line += ` — ${q.reasons[q.correct_reason]}`;
    return line;
  }
  if (q.type === 'multi') {
    const texts = q.correct_indices.slice().sort((a, b) => a - b).map(i => q.options[i]);
    return 'Answer: ' + texts.join('; ');
  }
  return 'Answer recorded.';
}

function quizToolKeyOf(Q) {
  if (!Q) return '';
  if (Q.summary) return 'summary:' + (Q.t0 || 0);
  if (Q.result) return 'finish:' + (Q.t0 || 0) + ':' + Q.id + ':' + Q.round;
  const it = Q.items && Q.items[Q.i];
  const qid = it && it.q && it.q.id != null ? String(it.q.id) : '';
  return 'q:' + (Q.t0 || 0) + ':' + Q.i + ':' + qid;
}
function noteQuizTools() {
  const key = quizToolKeyOf(quiz);
  if (!key || key === quizToolKey) return;
  quizToolKey = key;
  resetQuizCalculator();
  const tutor = window.ElytraTutor;
  if (tutor && typeof tutor.clearDiscussion === 'function') tutor.clearDiscussion();
}
function fillQuestionBody(card, it, hooks) {
  hooks = hooks || {};
  const q = it.q;
  const reveal = !!hooks.reveal;
  const showCheck = !!hooks.showCheck;
  const call = (name, ...args) => { if (typeof hooks[name] === 'function') hooks[name](...args); };
  if (q.type === 'mc') {
    const box = el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
    it.opts.forEach((o, i) => {
      let cls = 'opt';
      if (reveal) { if (i === it.ci) cls += ' right'; else if (i === it.chosen) cls += ' wrong' } else if (i === it.chosen) cls += ' sel';
      box.append(el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, 'data-o': it.perm ? it.perm[i] : i, onclick: () => call('onMC', i) }, el('span', { class: 'k', text: 'ABCD'[i] }), el('span', { class: 'ot', math: o })));
    });
    card.append(box);
  } else if (q.type === 'multi') {
    const box = el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
    it.opts.forEach((o, i) => {
      const orig = it.perm[i];
      const picked = it.picks.includes(i);
      const key = q.correct_indices.includes(orig);
      let cls = 'opt';
      if (reveal) { if (key && picked) cls += ' right'; else if (picked || key) cls += ' wrong'; }
      else if (picked) cls += ' sel';
      box.append(el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, 'aria-pressed': String(picked), onclick: () => call('onMulti', i) }, el('span', { class: 'tick', text: (picked || (reveal && key)) ? '✓' : '' }), el('span', { class: 'ot', math: o })));
    });
    card.append(box);
    if (!reveal) {
      if (showCheck) card.append(el('div', { class: 'numrow', style: 'margin-top:12px' }, el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onMultiCheck') }, 'Check selection')));
      card.append(el('div', { class: 'kv', style: 'margin-top:8px', text: 'Select every correct option. The question counts only when the set is exact.' }));
    }
  } else if (q.type === 'order') {
    const box = el('div', { class: 'ord', role: 'list', 'aria-labelledby': 'qPrompt' });
    it.perm.forEach((orig, i) => {
      box.append(el('div', { class: 'ordrow', role: 'listitem' },
        el('span', { class: 'n', text: String(i + 1) }),
        el('span', { class: 'tx', math: q.steps[orig] }),
        el('span', { class: 'mv' },
          el('button', { class: 'btn small', type: 'button', disabled: reveal || i === 0, 'aria-label': 'Move step up', onclick: () => call('onMove', i, -1) }, '↑'),
          el('button', { class: 'btn small', type: 'button', disabled: reveal || i === it.perm.length - 1, 'aria-label': 'Move step down', onclick: () => call('onMove', i, 1) }, '↓'))));
    });
    card.append(box);
    if (!reveal) {
      if (showCheck) card.append(el('div', { class: 'numrow', style: 'margin-top:12px' }, el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onOrderCheck') }, 'Check order')));
      card.append(el('div', { class: 'kv', style: 'margin-top:8px', text: 'Arrange the steps from first to last. The whole order has to be right.' }));
    }
  } else if (q.type === 'error') {
    const box = el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
    q.steps.forEach((step, i) => {
      let cls = 'opt';
      if (reveal) { if (i === q.flaw_index) cls += ' right'; else if (i === it.chosen) cls += ' wrong'; }
      else if (i === it.chosen) cls += ' sel';
      box.append(el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, onclick: () => call('onErrorStep', i) }, el('span', { class: 'k', text: String(i + 1) }), el('span', { class: 'ot', math: step })));
    });
    card.append(box);
    if (q.reasons && q.reasons.length) {
      card.append(el('div', { class: 'kv', style: 'margin:12px 0 8px', text: 'Why is that step wrong?' }));
      const reasons = el('div', { class: 'opts', role: 'group', 'aria-label': 'Reason' });
      it.reasonPerm.forEach((orig, i) => {
        let cls = 'opt';
        if (reveal) { if (orig === q.correct_reason) cls += ' right'; else if (i === it.reason) cls += ' wrong'; }
        else if (i === it.reason) cls += ' sel';
        reasons.append(el('button', { class: cls, type: 'button', disabled: reveal, onclick: () => { if (!reveal) call('onReason', i); } }, el('span', { class: 'k', text: 'ABCD'[i] || String(i + 1) }), el('span', { class: 'ot', math: q.reasons[orig] })));
      });
      card.append(reasons);
      if (showCheck) card.append(el('div', { class: 'numrow', style: 'margin-top:12px' }, el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onErrorCheck') }, 'Check')));
    }
  } else if (q.type === 'symbolic') {
    const inp = el('input', { type: 'text', id: 'exprIn', autocomplete: 'off', spellcheck: 'false', placeholder: 'Type an expression', disabled: reveal, 'aria-label': 'Your expression' });
    inp.value = it.text;
    inp.addEventListener('input', () => call('onText', inp.value));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (showCheck) call('onExprCheck'); } });
    const check = (showCheck || reveal) ? el('button', { class: 'btn primary', id: 'checkBtn', disabled: reveal, onclick: () => call('onExprCheck') }, 'Check') : null;
    card.append(el('div', { class: 'numrow exprrow' }, inp, check));
    if (!reveal) {
      const names = q.variables.map(v => v.name).join(', ');
      const ranges = q.variables.map(v => `${v.name} from ${v.min} to ${v.max}`).join('; ');
      card.append(el('div', { class: 'kv', style: 'margin-top:8px', text: `Use ${names}. + − * / ^ and parentheses. Functions: sqrt, abs, exp, ln, log, sin, cos, tan. pi and e are constants, log is the natural log, and 2e-3 is a number. Checked at random points (${ranges}).` }));
      if (hooks.focusInput) setTimeout(() => inp.focus(), 0);
    }
  } else if (q.type === 'numeric') {
    const inp = el('input', { type: 'text', id: 'numIn', autocomplete: 'off', spellcheck: 'false', placeholder: 'Type a number', disabled: reveal, 'aria-label': 'Your answer' + (hasUnit(q.unit) ? ' in ' + mathPlain(q.unit) : '') });
    inp.value = it.text;
    inp.addEventListener('input', () => call('onText', inp.value));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (showCheck) call('onNumCheck'); } });
    const check = (showCheck || reveal) ? el('button', { class: 'btn primary', id: 'checkBtn', disabled: reveal, onclick: () => call('onNumCheck') }, 'Check') : null;
    card.append(el('div', { class: 'numrow' }, inp, hasUnit(q.unit) ? el('span', { class: 'u', math: q.unit }) : null, check));
    if (!reveal) {
      card.append(el('div', { class: 'kv', style: 'margin-top:8px', text: `Plain numbers or scientific notation (like 2.5e-3) work. Accepted within ±${((q.tolerance != null ? q.tolerance : .02) * 100).toFixed(0)}%.` }));
      if (hooks.focusInput) setTimeout(() => inp.focus(), 0);
    }
  } else {
    card.append(el('div', { class: 'note warn', text: 'This question type cannot be graded in this build.' }));
  }
}

function renderQuiz() {
  const Q = quiz; if (!Q) return;
  noteQuizTools();
  if (Q.summary) { renderPlacementSummaryBody(); return; }
  const s = byId[Q.id]; quizEl.style.cssText = colorOf(s.id);
  const surface = quizSurface();
  surface.replaceChildren();
  const wrap = el('div', { class: 'qwrap' }); surface.append(wrap);
  const label = Q.round === 1 ? 'Round 1 · Practice quiz' : `Round ${Q.round} · Mastery challenge → ${TIERS[Q.round]}`;
  const qtop = el('div', { class: 'qtop' },
    el('button', { class: 'btn small', type: 'button', onclick: leaveQuiz, id: 'qLeave' }, Q.mode === 'diagnostic' ? "I'm done" : '← Leave'),
    el('h2', { text: s.name }),
    el('span', { class: 'rbadge', id: 'rbadge', text: Q.mode === 'review' ? 'Review · no tier change' : (Q.mode === 'diagnostic' ? 'Placement' : label) }));
  if (Q.mode === 'challenge') qtop.append(todoAddButton('challenge', Q.id, { id: 'addTodoQuiz', compact: true }));
  if (Q.mode === 'practice' || Q.mode === 'challenge') qtop.append(soundToggleButton());
  qtop.append(musicControls(true));
  wrap.append(qtop);
  if (Q.result) { wrap.append(mountQuestionTools(null)); renderResult(wrap); quizEl.scrollTop = 0; return }
  const n = Q.items.length;
  wrap.append(el('div', { class: 'prog', role: 'img', 'aria-label': `Question ${Q.i + 1} of ${n}` }, Q.items.map((it, i) => el('i', { class: it.done ? (it.correct ? 'ok' : 'no') : (i === Q.i ? 'cur' : '') }))));
  if (Q.mode === 'challenge') wrap.append(el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: `Mastery challenge: get at least ${need(n)} of ${n} right to reach ${TIERS[Q.round]}. Missing it never costs you a tier.` }));
  else if (Q.mode === 'practice') wrap.append(el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: 'Practice quiz (not a mastery challenge): finish all questions to color this skill in as Practiced.' }));
  else if (Q.mode === 'diagnostic') wrap.append(el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: 'Placement check: no score, no penalty, and no reward. You can answer, or skip straight to a choice.' }));
  const it = Q.items[Q.i], q = it.q;
  const card = el('div', { class: 'qcard' });
  const fig = figureNode(q);
  card.append(el('div', { class: 'qn', text: `Question ${Q.i + 1} of ${n}` }));
  if (window.SkillgroveTelemetry && window.SkillgroveTelemetry.flagControl) card.append(mountQuestionTools(window.SkillgroveTelemetry.flagControl(q.id, Q.id, true)));
  else card.append(mountQuestionTools(null));
  if (fig) card.append(fig);
  card.append(el('p', { class: 'qp', math: q.prompt, id: 'qPrompt', 'data-qid': q.id }));
  fillQuestionBody(card, it, {
    reveal: !!it.done,
    showCheck: !it.done,
    focusInput: !it.done,
    onMC: answerMC,
    onMulti: toggleMulti,
    onMultiCheck: answerMulti,
    onMove: moveStep,
    onOrderCheck: answerOrder,
    onErrorStep: chooseErrorStep,
    onErrorCheck: answerError,
    onReason: i => { if (!it.done) { it.reason = i; renderQuiz(); } },
    onText: value => { it.text = value; },
    onNumCheck: answerNum,
    onExprCheck: answerExpr
  });
  if (it.done) {
    const ok = it.correct;
    const fb = el('div', { class: 'fb ' + (ok ? 'ok' : 'no'), role: 'status', id: 'feedback' });
    fb.append(el('h4', { text: ok ? '✓ Correct!' : '✗ Not quite' }), el('div', { class: 'ans', math: answerLine(it) }), el('div', { class: 'ex', math: q.explanation || '' }));
    card.append(fb);
    if (Q.round === 4 && q.preview && q.preview.length) {
      card.append(el('div', { class: 'coming', id: 'coming' }, el('b', { text: 'Coming up: ' }), 'this skill feeds into ',
        q.preview.map((p, i) => [i ? ', ' : '', el('button', { class: 'pill', style: colorOf(p), onclick: () => selectSkill(p, false), title: 'Open this skill' }, byId[p].name)])));
    }
    if (Q.mode !== 'diagnostic') card.append(el('div', { class: 'qact' }, el('button', { class: 'btn primary', id: 'nextBtn', onclick: nextQ }, Q.i === n - 1 ? 'See results' : 'Next question →')));
  }
  wrap.append(card);
  if (Q.mode === 'diagnostic') {
    wrap.append(diagnosticInfo());
    wrap.append(diagnosticActions());
  }
  if (it.done) {
    const nb = $('nextBtn');
    if (nb) {
      const stamp = Q.i;
      const quizId = Q.id;
      requestAnimationFrame(() => {
        if (!quizOpen || !quiz || quiz.result || quiz.id !== quizId || quiz.i !== stamp) return;
        const btn = $('nextBtn');
        if (!btn || !btn.isConnected) return;
        btn.focus({ preventScroll: true });
      });
    }
    setTimeout(() => { const f = card.querySelector('.fb'); f && f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 50);
  }
}

/* Quiz sounds are synthesized here. No audio files and no remote host.
   A correct answer is a short rising chime. A passed round is a longer
   arpeggio. A wrong answer, a review, and a hidden tab stay silent.
   The mute flag lives in the local UI record (default on). Music reads it
   too, so a muted page stays silent. Music's own switch and volume live on
   the progress record, the same way night mode does. The progress blob
   drops unknown fields on load and rebuilds known fields on sync. */
const SOUND_CHIME = { wave: 'sine', peak: 0.36, notes: [[523.25, 0, 0.13], [659.25, 0.07, 0.16]] };
const SOUND_TADA = { wave: 'triangle', peak: 0.42, notes: [[523.25, 0, 0.34], [659.25, 0.12, 0.34], [783.99, 0.24, 0.34], [1046.5, 0.36, 0.42]] };

function soundPrefOn() { return readUi().sound !== false; }
function setSoundPref(on) { writeUi({ sound: !!on }); }
function soundAudible() {
  if (typeof document !== 'undefined' && document.hidden) return false;
  return soundPrefOn();
}
function quizSoundMode() {
  return !!(quiz && (quiz.mode === 'practice' || quiz.mode === 'challenge'));
}
function ensureAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  let ctx = ensureAudio.ctx;
  // Safari leaves a context interrupted after backgrounding. resume() does not
  // bring that state back, so the next answer click builds a fresh one.
  if (ctx && ctx.state === 'interrupted') {
    try { ctx.close(); } catch (e) { }
    ctx = null;
    ensureAudio.ctx = null;
    ensureAudio.nodes = [];
    ensureAudio.master = null;
  }
  if (!ctx || ctx.state === 'closed') {
    try { ctx = ensureAudio.ctx = new AC(); } catch (e) { return null; }
    ensureAudio.master = null;
  }
  // One bus for every tone: master gain, then a limiter, then the speakers.
  // Overlapping ta-da notes can sum past 1. The compressor's default
  // threshold is -24 dB, which would squash this level, so the threshold
  // sits just under full scale and only catches that overlap.
  if (!ensureAudio.master) {
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -2;
    comp.knee.value = 0;
    comp.ratio.value = 20;
    comp.attack.value = 0;
    comp.release.value = 0.2;
    master.connect(comp);
    comp.connect(ctx.destination);
    ensureAudio.master = master;
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    try {
      const pending = ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (e) { }
  }
  return ctx;
}
function scheduleTone(ctx, wave, freq, when, dur, peak) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(peak, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(gain);
  gain.connect(ensureAudio.master);
  osc.start(when);
  osc.stop(when + dur + 0.03);
  const nodes = ensureAudio.nodes || (ensureAudio.nodes = []);
  nodes.push(osc);
  osc.onended = () => {
    const list = ensureAudio.nodes;
    if (!list) return;
    const i = list.indexOf(osc);
    if (i >= 0) list.splice(i, 1);
  };
}
function playSound(kind) {
  if (!soundAudible() || !quizSoundMode()) return;
  const spec = kind === 'tada' ? SOUND_TADA : SOUND_CHIME;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const t = ctx.currentTime || 0;
    let end = 0;
    spec.notes.forEach(note => {
      scheduleTone(ctx, spec.wave, note[0], t + note[1], note[2], spec.peak);
      if (note[1] + note[2] > end) end = note[1] + note[2];
    });
    if (window.SkillgroveMusic) window.SkillgroveMusic.duck(end);
  } catch (e) { }
}
function playAnswerSound() { playSound('chime'); }
function playRoundSound() { playSound('tada'); }
function stopQuizSounds() {
  const list = ensureAudio.nodes || [];
  ensureAudio.nodes = [];
  list.forEach(node => { try { node.stop(); } catch (e) { } });
}
function primeQuizSound() {
  if (!soundPrefOn()) return;
  const ctx = ensureAudio();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
    src.connect(ctx.destination);
    src.start(ctx.currentTime || 0);
  } catch (e) { }
}
function soundToggleLabel(on) { return on ? 'Sound on' : 'Sound off'; }
function paintSoundToggle(b, on) {
  b.textContent = soundToggleLabel(on);
  b.setAttribute('aria-pressed', String(on));
  b.removeAttribute('aria-label');
  b.title = soundToggleLabel(on);
}
function soundToggleButton() {
  const on = soundPrefOn();
  return el('button', {
    type: 'button',
    class: 'btn small',
    id: 'soundToggle',
    'aria-pressed': String(on),
    title: soundToggleLabel(on),
    onclick: () => {
      const next = !soundPrefOn();
      setSoundPref(next);
      if (next) primeQuizSound();
      const b = $('soundToggle');
      if (b) paintSoundToggle(b, next);
      if (window.SkillgroveMusic) {
        window.SkillgroveMusic.noteGesture();
        window.SkillgroveMusic.setMuted(!next);
      }
    }
  }, soundToggleLabel(on));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopQuizSounds(); });

function gradedPayload(it) {
  const q = it.q;
  const detail = {
    skill_id: quiz.id,
    question_id: q.id,
    round: quiz.round,
    mode: quiz.mode,
    correct: !!it.correct,
    q_index: quiz.i,
    q_count: quiz.items.length
  };
  // choice is the multiple-choice option. An error step is not one: correct
  // also depends on the reason, so the step must not be stored as a key.
  if (q.type === 'mc' && it.chosen != null) detail.choice = it.perm ? it.perm[it.chosen] : it.chosen;
  else if (q.type === 'multi' && it.picks && it.picks.length && it.perm) detail.choices = it.picks.map(i => it.perm[i]);
  return detail;
}
function noteGraded(it) {
  if (quiz && quiz.mode === 'diagnostic') return;
  sgEmit('quiz_answer', gradedPayload(it));
  if (it.correct) playAnswerSound();
}

function gradePrepared(it) {
  const q = it && it.q;
  if (!q) return false;
  if (q.type === 'mc') return it.chosen != null && it.chosen === it.ci;
  if (q.type === 'numeric') return checkNumeric(q, it.text) === true;
  if (q.type === 'multi') {
    if (!it.picks || !it.picks.length || !it.perm) return false;
    const selected = new Set(it.picks.map(i => it.perm[i]));
    const key = new Set(q.correct_indices || []);
    return selected.size === key.size && [...selected].every(i => key.has(i));
  }
  if (q.type === 'order') return Array.isArray(it.perm) && it.perm.length > 0 && it.perm.every((orig, i) => orig === i);
  if (q.type === 'error') {
    if (q.reasons && q.reasons.length) {
      return it.chosen === q.flaw_index && it.reason != null && it.reasonPerm && it.reasonPerm[it.reason] === q.correct_reason;
    }
    return it.chosen === q.flaw_index;
  }
  if (q.type === 'symbolic') {
    if (typeof SkillExpr === 'undefined') return false;
    try {
      const r = SkillExpr.grade(q, it.text || '');
      return !!(r && r.ok && !r.invalid);
    } catch (e) { return false; }
  }
  return false;
}

function answerMC(i) {
  const it = quiz.items[quiz.i]; if (it.done) return;
  it.chosen = i; it.done = true; it.correct = gradePrepared(it); noteGraded(it); renderQuiz();
}

function answerNum() {
  const it = quiz.items[quiz.i]; if (it.done) return;
  const r = checkNumeric(it.q, it.text);
  if (r === null) { const inp = $('numIn'); inp.setAttribute('aria-invalid', 'true'); toast('Enter a number first (like 12.5 or 1e-3).'); inp.focus(); return }
  it.done = true; it.correct = r; noteGraded(it); renderQuiz();
}

function lockAnswer(correct) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  it.done = true; it.correct = !!correct; noteGraded(it); renderQuiz();
}

function toggleMulti(i) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  const k = it.picks.indexOf(i);
  if (k >= 0) it.picks.splice(k, 1); else it.picks.push(i);
  renderQuiz();
}

function answerMulti() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (!it.picks.length) { toast('Select at least one option.'); return; }
  lockAnswer(gradePrepared(it));
}

function moveStep(i, dir) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  const j = i + dir;
  if (j < 0 || j >= it.perm.length) return;
  const perm = it.perm.slice();
  [perm[i], perm[j]] = [perm[j], perm[i]];
  it.perm = perm;
  renderQuiz();
}

function answerOrder() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  lockAnswer(gradePrepared(it));
}

function chooseErrorStep(i) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  it.chosen = i;
  if (it.q.reasons && it.q.reasons.length) renderQuiz();
  else lockAnswer(i === it.q.flaw_index);
}

function answerError() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (it.chosen == null) { toast('Pick the flawed step.'); return; }
  if (it.reason == null) { toast('Pick a reason.'); return; }
  lockAnswer(gradePrepared(it));
}

function answerExpr() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (typeof SkillExpr === 'undefined') { toast('Expression grader failed to load.'); return; }
  const r = SkillExpr.grade(it.q, it.text);
  if (r.invalid) {
    const inp = $('exprIn');
    if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.focus(); }
    toast(r.message || 'Could not read that expression.');
    return;
  }
  lockAnswer(r.ok);
}

function nextQ() {
  if (!quiz || quiz.result) return;
  if (quiz.i < quiz.items.length - 1) { quiz.i++; renderQuiz(); quizEl.scrollTop = 0; return }
  finishQuiz();
}

function finishQuiz() {
  const Q = quiz;
  if (!Q || Q.result || Q.mode === 'diagnostic') return;
  const n = Q.items.length, correct = Q.items.filter(i => i.correct).length;
  const passed = Q.round === 1 ? true : correct >= need(n);
  sgEmit('quiz_finish', { skill_id: Q.id, round: Q.round, mode: Q.mode, score: correct, n_total: n, passed: !!passed });
  const before = tierOf(Q.id); let after = before;
  if (Q.mode !== 'review') {
    const rec = sk(Q.id), now = Date.now();
    rec.history.push({ t: now, round: Q.round, correct, total: n, passed }); if (rec.history.length > 60) rec.history.splice(0, rec.history.length - 60);
    rec.lastPracticed = now;
    if (passed && rec.tier < Q.round) rec.tier = Q.round;
    after = rec.tier;
    if ((Q.mode === 'practice' || Q.mode === 'challenge') && window.PlacementNav) {
      const best = window.PlacementNav.recordBest(progress.bestAttempts, Q.id, Q.round, correct);
      progress.bestAttempts = best.map;
      syncEffortAttempt(Q.id, Q.round, best.stored);
    }
    saveProgress();
    recordTiming(Q.round === 1 ? 'practice' : 'challenge', (Date.now() - Q.t0) / 1000);
  }
  Q.result = { correct, n, passed, before, after };
  refreshAll();
  if (after > before) {
    pendingPopId = Q.id;
    confetti();
  }
  if (passed) playRoundSound();
  renderQuiz();
}

function questionExplanation(it, i, label) {
  const block = el('details', { style: 'background:#fff;border-radius:14px;padding:10px 14px;margin:8px 0;border:2px solid var(--line)', open: it.correct ? null : true },
    el('summary', { style: 'cursor:pointer;font-weight:650' }, `${it.correct ? '✓' : '✗'} Q${i + 1}` + (label ? ' · ' + label : '')),
    figureNode(it.q, 'small'), el('p', { class: 'qp', style: 'font-size:14px;margin:8px 0', math: it.q.prompt }),
    el('div', { style: 'font-weight:700', math: answerLine(it) }),
    el('div', { class: 'ex', style: 'white-space:pre-wrap;font-size:13.5px', math: it.q.explanation || '' }));
  return block;
}

function renderResult(wrap) {
  const Q = quiz, R = Q.result;
  const up = R.after > R.before;
  const card = el('div', { class: 'qcard result' });
  const msg = Q.mode === 'review' ? 'Review done' : up ? (R.after === 4 ? 'Mastered! ★' : `Level up! You're now ${TIERS[R.after]}`) : (Q.round === 1 ? 'Done' : "Not this time — and that's fine");
  card.append(el('div', { class: 'qn', text: Q.mode === 'review' ? 'Review' : (Q.round === 1 ? 'Practice quiz complete' : 'Mastery challenge result') }));
  card.append(el('div', { class: 'big', id: 'score', text: `${R.correct} / ${R.n}` }));
  card.append(el('h3', { style: 'margin:0 0 6px;font-size:21px', id: 'resMsg', text: msg }));
  if (Q.mode === 'challenge' && !R.passed) card.append(el('div', { class: 'kv', id: 'failNote', text: `You needed ${need(R.n)} of ${R.n}. Your tier stays at ${TIERS[R.before]} — read the explanations below and try again whenever you are ready.` }));
  if (Q.mode === 'practice' && R.correct < need(R.n)) card.append(el('div', { class: 'kv', text: 'Practiced is about showing up — but the explanations below are worth another look before you try a mastery challenge.' }));
  if (Q.mode !== 'review') {
    card.append(el('div', { class: 'tu' }, el('span', { class: 'tierchip', text: TIERS[R.before] }), up ? [el('span', { text: '→' }), el('span', { class: 'tierchip', id: 'newTier', text: TIERS[R.after] })] : el('span', { style: 'font-weight:600;color:var(--ink2)', text: '(unchanged)' })));
    card.append(el('div', { class: 'kv', text: storageOK ? 'Progress saved on this device ✓' : 'Progress kept in memory only (storage unavailable) — open your profile and Export a backup.' }));
  }
  const recap = el('div', { class: 'recap' });
  Q.items.forEach((it, i) => recap.append(el('div', {}, el('span', { class: 'm ' + (it.correct ? 'ok' : 'no'), text: it.correct ? '✓' : '✗' }), el('span', { math: `Q${i + 1}: ` + shortMath(it.q.prompt, 150) }))));
  card.append(recap);
  const btns = el('div', { class: 'rbtns' });
  btns.append(el('button', { class: 'btn', id: 'resBack', onclick: () => exitQuiz(Q.id) }, 'Back to the tree'));
  if (Q.mode === 'review' || (Q.mode === 'challenge' && !R.passed) || (Q.mode === 'practice' && R.correct < need(R.n))) btns.append(el('button', { class: 'btn', id: 'resRetry', onclick: () => doStartQuiz(Q.id, Q.round, Q.mode) }, 'Try this round again'));
  const qn = queue().filter(x => x.id !== Q.id)[0];
  const rd = readySkillsOrdered()[0];
  if (qn) btns.append(el('button', { class: 'btn hot', id: 'resNextQ', onclick: () => doStartQuiz(qn.id, tierOf(qn.id) + 1, 'challenge') }, `Next in queue: ${short(qn.name, 30)}`));
  if (rd && up) btns.append(el('button', { class: 'btn primary', id: 'resLearn', onclick: () => exitQuiz(rd.id) }, `Learn something new: ${short(rd.name, 26)}`));
  const t = tierOf(Q.id);
  if (up && t < 4 && hasRound(Q.id, t + 1)) btns.append(el('button', { class: 'btn', id: 'resSame', onclick: () => doStartQuiz(Q.id, t + 1, 'challenge') }, 'Challenge this skill again now'));
  card.append(btns);
  if (up && Q.mode !== 'review') card.append(el('div', { class: 'kv', style: 'margin-top:12px', text: 'Tip: spaced practice works best. Go learn something new, and this skill will wait in your mastery queue.' }));
  wrap.append(card);
  const ex = el('div', { style: 'margin-top:18px' });
  ex.append(el('h3', { style: 'margin:0 0 8px;font-size:14px;color:var(--ink2)', text: 'Explanations' }));
  Q.items.forEach((it, i) => {
    const block = questionExplanation(it, i);
    if (window.SkillgroveTelemetry && window.SkillgroveTelemetry.flagControl) block.append(window.SkillgroveTelemetry.flagControl(it.q.id, Q.id, false));
    ex.append(block);
  });
  wrap.append(ex);
}

function closeQuizUI() {
  resetDiagInfo();
  stopQuizSounds();
  setCalcOpen(false, { restoreFocus: false });
  dropCalcFields();
  dropCalcFnFields();
  if (window.ElytraTutor && window.ElytraTutor.close) window.ElytraTutor.close(false);
  if (quizOpen) quizEpoch++;
  quiz = null; quizOpen = false;
  document.body.classList.remove('quiz-open');
  quizToolKey = '';
  quizEl.classList.remove('open', 'calc-open', 'tutor-open');
  quizEl.innerHTML = '';
  document.body.style.overflow = '';
  syncTreeMount();
  scheduleTreeFlush();
}
function exitQuiz(id) { closeQuizUI(); selectSkill(id, true) }

function leaveQuiz() {
  if (quiz && quiz.mode === 'diagnostic') {
    if (quiz.summary) { closeQuizUI(); return; }
    moveDiagnostic('done');
    return;
  }
  if (quiz && quiz.result) { exitQuiz(quiz.id); return }
  openModal({ title: 'Leave this quiz?', body: el('p', { text: "Your answers in this attempt won't be saved, and your tier stays as it is." }), actions: [{ label: 'Keep going' }, { label: 'Leave quiz', kind: 'danger', id: 'confirmLeave', onClick: () => {
    if (quiz && !quiz.result) sgEmit('quiz_leave', { skill_id: quiz.id, q_index: quiz.i, q_count: quiz.items.length, round: quiz.round, mode: quiz.mode });
    const id = quiz.id; closeQuizUI(); selectSkill(id, false);
  } }] });
}

/* In-house graphing calculator for every quiz question.
   Expressions go through SkillExpr (expr.js), the same language as symbolic
   answers. Graph functions and expression rows are edited with MathQuill
   (MPL-2.0). LaTeX is converted to SkillExpr and evaluated live.
   No Desmos embed, no network call, no API key. SkillExpr and this
   panel are project code under Apache-2.0 (see NOTICE). */
function mountQuestionTools(flagNode) {
  const row = el('div', { class: 'qtools', id: 'qTools' });
  if (flagNode) {
    const btn = flagNode.querySelector('.qflag-btn');
    if (btn) row.append(btn);
  }
  row.append(calcToggleButton());
  if (window.ElytraTutor && window.ElytraTutor.button) row.append(window.ElytraTutor.button());
  if (!flagNode) return row;
  flagNode.insertBefore(row, flagNode.firstChild);
  return flagNode;
}

function tutorDashboard() {
  const total = Array.isArray(skills) ? skills.length : 0;
  const mastered = total ? skills.filter(s => tierOf(s.id) >= 4).length : 0;
  const scope = scopeForPlan();
  const goals = [];
  if (Array.isArray(scope) && scope.length) goals.push(scopeName(scope));
  todoList().slice(0, 6).forEach(item => {
    const skill = byId[item.id];
    if (skill && skill.name) goals.push(skill.name);
  });
  const weak = queue().slice(0, 4).map(s => s.name);
  const next = readySkillsOrdered()[0];
  return {
    where: 'dashboard',
    progress: total ? (mastered + '/' + total + ' mastered') : '',
    goals: goals.join(', '),
    weak: weak.join(', '),
    next: next ? next.name : ''
  };
}

function tutorSnapshot() {
  if (!quiz || !byId[quiz.id]) return null;
  const skill = byId[quiz.id];
  const it = quiz.items && quiz.items[quiz.i];
  const q = it && it.q;
  let choiceText = '';
  if (it && it.done && q) {
    if ((q.type === 'mc' || q.type === 'multi') && it.opts) {
      const picks = q.type === 'mc' ? [it.chosen] : (it.picks || []);
      choiceText = picks.filter(i => i != null && it.opts[i]).map(i => it.opts[i]).join('; ');
    } else if (it.text) choiceText = String(it.text);
  }
  const meta = bankMeta[quiz.id];
  const version = q && Number.isInteger(Number(q.version)) ? Number(q.version) : (meta && Number.isInteger(Number(meta.version)) ? Number(meta.version) : null);
  const rec = progress.skills[quiz.id];
  return {
    mode: quiz.mode,
    round: quiz.round,
    skill: {
      id: skill.id,
      name: skill.name,
      summary: skill.summary || '',
      tier: tierOf(quiz.id),
      prereqs: (skill.prereqs || []).map(id => ({
        id: id,
        name: byId[id] ? byId[id].name : id,
        tier: tierOf(id)
      })),
      history: rec && rec.history ? rec.history.map(h => ({
        round: h.round,
        correct: h.correct,
        total: h.total,
        passed: h.passed
      })) : []
    },
    question: q ? {
      id: q.id,
      version: version,
      type: q.type,
      prompt: q.prompt || '',
      choices: (it.opts || q.options || q.steps || []).slice(),
      explanation: q.explanation || '',
      figure: !!q.figure,
      figureAlt: q.figure_alt || '',
      answerText: answerLine(it)
    } : null,
    attempt: it ? { done: !!it.done, correct: !!it.correct, choiceText: choiceText } : null,
    currentMisses: (quiz.items || []).filter(item => item.done && !item.correct && item.q).map(item => item.q.id),
    placement: progress.placement ? {
      done: !!progress.placement.done,
      paused: !!progress.placement.paused,
      visited: (progress.placement.visited || []).map(id => ({ id: id, name: byId[id] ? byId[id].name : id }))
    } : null
  };
}

function quizSurface() {
  let body = $('quizBody');
  if (!body || body.parentNode !== quizEl) {
    const keepCalc = $('calcPanel');
    quizEl.innerHTML = '';
    body = el('div', { id: 'quizBody' });
    quizEl.append(body);
    if (keepCalc) quizEl.append(keepCalc);
  }
  if (calcState.open) {
    if (!$('calcPanel')) mountCalcPanel();
    quizEl.classList.add('calc-open');
  }
  if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) {
    quizEl.classList.add('tutor-open');
  }
  return body;
}

function calcToggleButton() {
  const open = calcState.open;
  return el('button', {
    type: 'button',
    class: 'btn small',
    id: 'calcBtn',
    'aria-expanded': open ? 'true' : 'false',
    'aria-controls': 'calcPanel',
    'aria-label': open ? 'Close graphing calculator' : 'Open graphing calculator',
    onclick: () => {
      if (!$('calcPanel')) mountCalcPanel();
      setCalcOpen(!calcState.open, { restoreFocus: true });
    }
  }, 'Calculator');
}

function setCalcOpen(open, opts) {
  opts = opts || {};
  calcState.open = !!open;
  const panel = $('calcPanel');
  const btn = $('calcBtn');
  if (btn) {
    btn.setAttribute('aria-expanded', calcState.open ? 'true' : 'false');
    btn.setAttribute('aria-label', calcState.open ? 'Close graphing calculator' : 'Open graphing calculator');
  }
  if (!calcState.open) {
    clearCalcPointers();
    endCalcResize();
  }
  if (!quizEl) return;
  if (!calcState.open) {
    if (opts.restoreFocus && btn) btn.focus();
    if (panel) panel.hidden = true;
    quizEl.classList.remove('calc-open');
    return;
  }
  syncCalcWidthFromStore();
  if (!panel) mountCalcPanel();
  const shown = $('calcPanel');
  if (!shown) return;
  shown.hidden = false;
  quizEl.classList.add('calc-open');
  drawCalc();
  requestAnimationFrame(() => { if (calcState.open) drawCalc(); });
  reflowPendingCalcFields();
  if (opts.focus !== false) {
    const field = calcFnFields[0];
    if (field && field.focus) field.focus();
    else {
      const first = shown.querySelector('.calc-fn');
      if (first) first.focus();
    }
  }
}

function mountCalcPanel() {
  if ($('calcPanel') || !quizEl) return;
  const canvas = el('canvas', {
    id: 'calcCanvas',
    tabindex: '0',
    role: 'img',
    'aria-label': 'Empty graph. Enter a function of x. Arrow keys pan. Plus and minus zoom.'
  });
  canvas.addEventListener('pointerdown', calcPointerDown);
  canvas.addEventListener('pointermove', calcPointerMove);
  canvas.addEventListener('pointerup', calcPointerEnd);
  canvas.addEventListener('pointercancel', calcPointerEnd);
  canvas.addEventListener('lostpointercapture', calcPointerEnd);
  canvas.addEventListener('wheel', calcWheel, { passive: false });
  canvas.addEventListener('keydown', calcKey);
  canvas.addEventListener('dblclick', () => resetCalcView());
  const panel = el('aside', {
    id: 'calcPanel',
    class: 'calc-panel',
    hidden: !calcState.open,
    'aria-label': 'Graphing calculator'
  },
    el('div', {
      id: 'calcResize',
      class: 'calc-resize',
      role: 'separator',
      tabindex: '0',
      'aria-orientation': 'vertical',
      'aria-label': 'Resize calculator',
      'aria-valuemin': '280',
      'aria-valuemax': '680'
    }),
    el('div', { class: 'calc-grab', 'aria-hidden': 'true' }),
    el('div', { class: 'calc-bar' },
      el('h2', { id: 'calcTitle', text: 'Calculator' }),
      el('button', { type: 'button', class: 'calc-close', id: 'calcClose', 'aria-label': 'Close calculator', onclick: () => setCalcOpen(false, { restoreFocus: true }) }, '×')),
    el('div', { class: 'calc-body' },
      el('p', { class: 'calc-hint', text: 'Functions of x graph above. Each row below is one expression or a definition such as a = 3 or b = a^2. Later rows can use those names, and the result sits to the right. Drag the graph to pan. Drag the left edge to resize.' }),
      el('div', { id: 'calcRows' }),
      el('button', { type: 'button', class: 'btn small', id: 'calcAdd', onclick: calcAddRow }, 'Add function'),
      el('div', { class: 'calc-graph' },
        canvas,
        el('div', { class: 'calc-zoom' },
          el('button', { type: 'button', class: 'btn small', id: 'calcZoomIn', 'aria-label': 'Zoom in', onclick: () => zoomCalc(1.25) }, '+'),
          el('button', { type: 'button', class: 'btn small', id: 'calcZoomOut', 'aria-label': 'Zoom out', onclick: () => zoomCalc(1 / 1.25) }, '−'),
          el('button', { type: 'button', class: 'btn small', id: 'calcReset', 'aria-label': 'Reset graph view', onclick: () => resetCalcView() }, 'Reset'))),
      el('div', { id: 'calcExprs', class: 'calc-exprs' })));
  quizEl.append(panel);
  renderCalcRows();
  renderCalcExprs();
  bindCalcResize();
}

function renderCalcRows() {
  const host = $('calcRows');
  if (!host) return;
  dropCalcFnFields();
  host.replaceChildren();
  calcState.rows.forEach((src, i) => {
    const span = el('span', {
      id: 'calcFn' + i,
      class: 'calc-math',
      'aria-label': 'Function ' + (i + 1) + ' of x',
      'aria-describedby': 'calcErr' + i
    });
    const many = calcState.rows.length > 1;
    host.append(el('div', { class: 'calc-row' },
      el('span', { class: 'calc-swatch', style: 'background:' + CALC_COLORS[i % CALC_COLORS.length], 'aria-hidden': 'true' }),
      el('span', { class: 'calc-field' },
        el('span', { class: 'calc-ph', 'aria-hidden': 'true', text: i === 0 ? 'sin(x) or y = x^2' : 'another function of x' }),
        span),
      el('button', {
        type: 'button',
        class: 'btn small calc-remove',
        'aria-label': many ? 'Remove function ' + (i + 1) : 'Clear function 1',
        onclick: () => {
          if (calcState.rows.length > 1) calcState.rows.splice(i, 1);
          else calcState.rows[0] = '';
          renderCalcRows();
          drawCalc();
          const field = calcFnFields[Math.min(i, calcFnFields.length - 1)];
          if (field && field.focus) field.focus();
        }
      }, many ? '×' : 'Clear'),
      el('p', { id: 'calcErr' + i, class: 'calc-err' })));
    calcFnFields[i] = mountCalcMath(span, i, 'rows');
  });
  const add = $('calcAdd');
  if (add) add.disabled = calcState.rows.length >= CALC_COLORS.length;
}

function calcAddRow() {
  if (calcState.rows.length >= CALC_COLORS.length) return;
  calcState.rows.push('');
  renderCalcRows();
  const field = calcFnFields[calcState.rows.length - 1];
  if (field && field.focus) field.focus();
}

function calcView() {
  if (!calcState.view) calcState.view = { x0: -10, x1: 10, y0: -6, y1: 6 };
  return calcState.view;
}

function clampView(v) {
  let xSpan = v.x1 - v.x0;
  let ySpan = v.y1 - v.y0;
  if (!Number.isFinite(xSpan) || xSpan <= 0) { v.x0 = -10; v.x1 = 10; xSpan = 20; }
  if (!Number.isFinite(ySpan) || ySpan <= 0) { v.y0 = -6; v.y1 = 6; ySpan = 12; }
  const cx = (v.x0 + v.x1) / 2;
  const cy = (v.y0 + v.y1) / 2;
  xSpan = Math.min(1e6, Math.max(1e-4, xSpan));
  ySpan = Math.min(1e6, Math.max(1e-4, ySpan));
  v.x0 = cx - xSpan / 2;
  v.x1 = cx + xSpan / 2;
  v.y0 = cy - ySpan / 2;
  v.y1 = cy + ySpan / 2;
}

function calcParse(src) {
  const raw = String(src || '').trim();
  if (!raw) return { empty: true, text: '' };
  let text = raw;
  if (/[\\^_{}]/.test(raw)) {
    const skill = latexToSkill(raw);
    if (skill && skill.incomplete) return { empty: true, text: '' };
    if (skill == null) return { error: "Can't read that math.", text: raw };
    text = String(skill).trim();
  }
  text = text.replace(/^[yY]\s*=\s*/, '');
  if (!text) return { empty: true, text: '' };
  if (typeof SkillExpr === 'undefined') return { error: 'Calculator failed to load.', text };
  try {
    return { ast: SkillExpr.parse(text, ['x']), text };
  } catch (err) {
    return { error: (err && err.message) || 'Could not read that expression.', text };
  }
}

function sampleFn(ast, x0, x1, n) {
  const pts = new Array(n);
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i / denom);
    pts[i] = { x: x, y: SkillExpr.evaluate(ast, { x: x }) };
  }
  return pts;
}

function fitY(v, samples) {
  const ys = [];
  for (let r = 0; r < samples.length; r++) {
    const row = samples[r];
    if (!row) continue;
    for (let i = 0; i < row.length; i++) {
      const y = row[i].y;
      if (y == null || !Number.isFinite(y) || Math.abs(y) > 1e6) continue;
      ys.push(y);
    }
  }
  if (ys.length < 8) return;
  ys.sort((a, b) => a - b);
  let lo = ys[Math.floor((ys.length - 1) * 0.05)];
  let hi = ys[Math.ceil((ys.length - 1) * 0.95)];
  if (!(hi > lo)) { lo -= 1; hi += 1; }
  const span = hi - lo;
  const pad = span * 0.12;
  lo -= pad;
  hi += pad;
  if (lo > 0 && lo < span) lo = -pad;
  if (hi < 0 && -hi < span) hi = pad;
  v.y0 = lo;
  v.y1 = hi;
}

function niceStep(span) {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const rough = span / 6;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  if (!Number.isFinite(pow) || pow === 0) return 1;
  const err = rough / pow;
  const m = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  return m * pow;
}

function axisTicks(a, b, step) {
  const out = [];
  if (!(step > 0) || !Number.isFinite(a) || !Number.isFinite(b)) return out;
  let t = Math.ceil((a / step) - 1e-9) * step;
  for (let n = 0; t <= b + step * 1e-6 && n < 40; t += step, n++) out.push(t);
  return out;
}

function tickLabel(n, step) {
  if (!Number.isFinite(n)) return '';
  const gap = step > 0 && Number.isFinite(step) ? step : 0;
  const a = Math.abs(n);
  if (a <= 1e-15 || (gap > 0 && a < gap * 1e-6)) return '0';
  if (a >= 10000 || a < 0.001) {
    let digits = 0;
    if (gap > 0) {
      const exp = Math.floor(Math.log10(Math.max(a, gap)));
      const stepExp = Math.floor(Math.log10(gap));
      digits = Math.max(0, Math.min(8, exp - stepExp));
    }
    return n.toExponential(digits).replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e').replace(/e\+/, 'e');
  }
  const places = gap > 0 ? Math.max(0, Math.min(8, Math.ceil(-Math.log10(gap * 0.99)))) : 6;
  const scale = Math.pow(10, places);
  return String(Math.round(n * scale) / scale);
}

function sizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.max(1, Math.round(rect.width * dpr));
  const bh = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx: ctx, w: rect.width, h: rect.height };
}

function drawCalc(retry) {
  const canvas = $('calcCanvas');
  if (!canvas || !calcState.open) return;
  const parsed = calcState.rows.map(calcParse);
  parsed.forEach((p, i) => {
    const err = $('calcErr' + i);
    const input = $('calcFn' + i);
    if (err) err.textContent = p.error || '';
    if (input) input.setAttribute('aria-invalid', p.error ? 'true' : 'false');
  });
  const sized = sizeCanvas(canvas);
  if (sized.w < 2 || sized.h < 2) {
    if (!retry) requestAnimationFrame(() => { if (calcState.open) drawCalc(true); });
    return;
  }
  const v = calcView();
  const key = calcState.rows.map(s => String(s).trim()).join('\n');
  if (key !== calcState.fitKey) {
    calcState.fitKey = key;
    calcState.viewPinned = false;
  }
  const n = Math.max(180, Math.floor(sized.w));
  const samples = parsed.map(p => p.ast ? sampleFn(p.ast, v.x0, v.x1, n) : null);
  if (!calcState.viewPinned) fitY(v, samples);
  clampView(v);
  paintCalc(sized.ctx, sized.w, sized.h, v, parsed, samples);
}

function paintCalc(ctx, w, h, v, parsed, samples) {
  const canvas = $('calcCanvas');
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const xSpan = v.x1 - v.x0;
  const ySpan = v.y1 - v.y0;
  const X = x => (x - v.x0) / xSpan * w;
  const Y = y => (v.y1 - y) / ySpan * h;
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#8a93a7';
  const xStep = niceStep(xSpan);
  const yStep = niceStep(ySpan);
  const xTicks = axisTicks(v.x0, v.x1, xStep);
  const yTicks = axisTicks(v.y0, v.y1, yStep);
  ctx.strokeStyle = '#e7ebf3';
  ctx.beginPath();
  xTicks.forEach(t => { const px = X(t); ctx.moveTo(px, 0); ctx.lineTo(px, h); });
  yTicks.forEach(t => { const py = Y(t); ctx.moveTo(0, py); ctx.lineTo(w, py); });
  ctx.stroke();
  ctx.strokeStyle = '#1d2433';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (v.y0 < 0 && v.y1 > 0) { const py = Y(0); ctx.moveTo(0, py); ctx.lineTo(w, py); }
  if (v.x0 < 0 && v.x1 > 0) { const px = X(0); ctx.moveTo(px, 0); ctx.lineTo(px, h); }
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let prevX = '';
  xTicks.forEach(t => {
    if (Math.abs(t) < xSpan * 1e-6) return;
    const px = X(t);
    if (px < 16 || px > w - 16) return;
    const label = tickLabel(t, xStep);
    if (!label || label === prevX) return;
    prevX = label;
    ctx.fillText(label, px, Math.min(h - 16, Math.max(2, Y(0) + 3)));
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let prevY = '';
  yTicks.forEach(t => {
    if (Math.abs(t) < ySpan * 1e-6) return;
    const py = Y(t);
    if (py < 10 || py > h - 10) return;
    const label = tickLabel(t, yStep);
    if (!label || label === prevY) return;
    prevY = label;
    ctx.fillText(label, Math.min(w - 36, Math.max(4, X(0) + 4)), py);
  });
  let curves = 0;
  const names = [];
  samples.forEach((row, i) => {
    if (!row || !parsed[i].ast) return;
    names.push(parsed[i].text);
    ctx.beginPath();
    ctx.strokeStyle = CALC_COLORS[i % CALC_COLORS.length];
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let pen = false;
    let prev = null;
    let finite = 0;
    for (let k = 0; k < row.length; k++) {
      const p = row[k];
      if (p.y == null || !Number.isFinite(p.y)) { pen = false; prev = null; continue; }
      finite++;
      if (prev && Math.abs(p.y - prev.y) > ySpan * 1.25) pen = false;
      const px = X(p.x);
      const py = Y(p.y);
      if (!pen) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      pen = true;
      prev = p;
    }
    ctx.stroke();
    if (finite >= 2) curves++;
  });
  if (canvas) {
    canvas.dataset.curves = String(curves);
    canvas.setAttribute('aria-label', (names.length ? 'Graph of ' + names.join(' and ') : 'Empty graph') + '. Arrow keys pan. Plus and minus zoom.');
  }
}

function panCalc(dx, dy) {
  const v = calcView();
  v.x0 += dx; v.x1 += dx; v.y0 += dy; v.y1 += dy;
  calcState.viewPinned = true;
  clampView(v);
  drawCalc();
}

function panByPixels(dxPx, dyPx) {
  const canvas = $('calcCanvas');
  const v = calcView();
  const w = (canvas && canvas.clientWidth) || 1;
  const h = (canvas && canvas.clientHeight) || 1;
  panCalc(-(dxPx / w) * (v.x1 - v.x0), (dyPx / h) * (v.y1 - v.y0));
}

function zoomCalc(factor, px, py) {
  if (!Number.isFinite(factor) || factor <= 0) return;
  const canvas = $('calcCanvas');
  const v = calcView();
  const w = (canvas && canvas.clientWidth) || 1;
  const h = (canvas && canvas.clientHeight) || 1;
  const fx = px == null ? 0.5 : px / w;
  const fy = py == null ? 0.5 : py / h;
  const x = v.x0 + fx * (v.x1 - v.x0);
  const y = v.y1 - fy * (v.y1 - v.y0);
  const nx = (v.x1 - v.x0) / factor;
  const ny = (v.y1 - v.y0) / factor;
  v.x0 = x - fx * nx;
  v.x1 = v.x0 + nx;
  v.y1 = y + fy * ny;
  v.y0 = v.y1 - ny;
  calcState.viewPinned = true;
  clampView(v);
  drawCalc();
}

function resetCalcView() {
  calcState.view = { x0: -10, x1: 10, y0: -6, y1: 6 };
  calcState.viewPinned = true;
  calcState.fitKey = calcState.rows.map(s => String(s).trim()).join('\n');
  drawCalc();
}

const calcPointers = new Map();
let calcPinch = null;

function calcPointerDown(e) {
  if (e.button != null && e.button !== 0) return;
  const canvas = $('calcCanvas');
  if (!canvas) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
  calcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (calcPointers.size === 2) {
    const pts = [...calcPointers.values()];
    calcPinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1 };
  }
}

function calcPointerMove(e) {
  if (!calcPointers.has(e.pointerId)) return;
  const prev = calcPointers.get(e.pointerId);
  calcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (calcPointers.size >= 2 && calcPinch) {
    const pts = [...calcPointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
    const canvas = $('calcCanvas');
    const rect = canvas.getBoundingClientRect();
    const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
    const my = (pts[0].y + pts[1].y) / 2 - rect.top;
    const factor = dist / calcPinch.dist;
    calcPinch.dist = dist;
    if (factor > 0 && Number.isFinite(factor)) zoomCalc(factor, mx, my);
    return;
  }
  panByPixels(e.clientX - prev.x, e.clientY - prev.y);
}

function clearCalcPointers() {
  calcPointers.clear();
  calcPinch = null;
}

function calcPointerEnd(e) {
  calcPointers.delete(e.pointerId);
  if (calcPointers.size < 2) calcPinch = null;
}

function calcWheel(e) {
  e.preventDefault();
  const canvas = $('calcCanvas');
  const rect = canvas.getBoundingClientRect();
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  zoomCalc(factor, e.clientX - rect.left, e.clientY - rect.top);
}

function calcKey(e) {
  const v = calcView();
  const xSpan = v.x1 - v.x0;
  const ySpan = v.y1 - v.y0;
  let used = true;
  if (e.key === 'ArrowLeft') panCalc(xSpan * -0.12, 0);
  else if (e.key === 'ArrowRight') panCalc(xSpan * 0.12, 0);
  else if (e.key === 'ArrowUp') panCalc(0, ySpan * 0.12);
  else if (e.key === 'ArrowDown') panCalc(0, ySpan * -0.12);
  else if (e.key === '+' || e.key === '=') zoomCalc(1.25);
  else if (e.key === '-' || e.key === '_') zoomCalc(1 / 1.25);
  else if (e.key === '0' || e.key === 'Home') resetCalcView();
  else used = false;
  if (used) e.preventDefault();
}

function calcFmt(v) {
  if (!Number.isFinite(v)) return 'undefined';
  if (Object.is(v, -0) || v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-4) {
    return v.toExponential(6).replace(/\.?0+e/, 'e').replace(/e\+/, 'e');
  }
  return String(Number(v.toPrecision(8)));
}

function readStoredCalcWidth() {
  try {
    const n = parseFloat(localStorage.getItem(CALC_WIDTH_KEY));
    return Number.isFinite(n) ? n : null;
  } catch (e) { return null; }
}
function writeStoredCalcWidth(px) {
  try { localStorage.setItem(CALC_WIDTH_KEY, String(Math.round(px))); } catch (e) { }
}
function calcPreferredLimits() {
  const vw = document.documentElement.clientWidth || window.innerWidth || 400;
  const max = Math.min(680, Math.max(160, Math.floor(vw - 240)));
  const min = Math.min(280, max);
  return { min: min, max: max };
}

function calcWidthLimits() {
  const base = calcPreferredLimits();
  const vw = document.documentElement.clientWidth || window.innerWidth || 400;
  let beside = 240;
  const quiz = $('quiz');
  const tutor = $('tutorPanel');
  if (vw > 720 && quiz && quiz.classList.contains('tutor-open') && tutor && !tutor.hidden) {
    const tutorW = Math.ceil(tutor.getBoundingClientRect().width);
    if (tutorW > 0) beside += tutorW;
  }
  const room = Math.floor(vw - beside);
  const max = Math.min(base.max, Math.max(160, room));
  const min = Math.min(base.min, max);
  return { min: min, max: max };
}
function calcCurrentWidth() {
  const panel = $('calcPanel');
  if (panel) {
    const w = panel.getBoundingClientRect().width;
    if (w > 40) return w;
  }
  const custom = parseFloat(document.documentElement.style.getPropertyValue('--calc-w'));
  if (Number.isFinite(custom)) return custom;
  return Math.min(400, calcWidthLimits().max);
}
function applyCalcWidth(px, save) {
  const prefer = calcPreferredLimits();
  const preferred = Math.round(Math.min(prefer.max, Math.max(prefer.min, px)));
  const limits = calcWidthLimits();
  const width = Math.round(Math.min(limits.max, Math.max(limits.min, preferred)));
  const prev = document.documentElement.style.getPropertyValue('--calc-w');
  document.documentElement.style.setProperty('--calc-w', width + 'px');
  const handle = $('calcResize');
  if (handle) {
    handle.setAttribute('aria-valuemin', String(limits.min));
    handle.setAttribute('aria-valuemax', String(limits.max));
    handle.setAttribute('aria-valuenow', String(width));
  }
  if (save) writeStoredCalcWidth(width);
  if (prev !== width + 'px') drawCalc();
  return width;
}
let calcWidthListen = false;
function syncCalcWidthFromStore() {
  const stored = readStoredCalcWidth();
  if (stored != null) applyCalcWidth(stored, false);
  if (calcWidthListen) return;
  calcWidthListen = true;
  window.addEventListener('resize', reclampCalcWidth);
  document.addEventListener('skilltree-tutor-layout', reclampCalcWidth);
}

function reclampCalcWidth() {
  if (calcResize) return;
  if ((document.documentElement.clientWidth || window.innerWidth || 0) <= 720) return;
  const stored = readStoredCalcWidth();
  const custom = document.documentElement.style.getPropertyValue('--calc-w');
  if (stored == null && !custom) return;
  applyCalcWidth(stored != null ? stored : calcCurrentWidth(), false);
}
function endCalcResize(e) {
  if (!calcResize) return;
  const gesture = calcResize;
  calcResize = null;
  const handle = $('calcResize');
  if (handle) handle.classList.remove('dragging');
  let moved = !!gesture.moved;
  let target = gesture.last != null ? gesture.last : gesture.start;
  if (e && e.clientX != null && e.pointerId === gesture.id && e.type !== 'lostpointercapture') {
    const delta = gesture.x - e.clientX;
    if (Math.abs(delta) >= 12) moved = true;
    if (moved) target = gesture.start + delta;
  }
  if (!moved) return;
  const next = applyCalcWidth(target, false);
  // Pushing into the tutor clamp does not move the edge, so leave the saved width alone.
  if (Math.abs(next - gesture.start) >= 1) writeStoredCalcWidth(next);
}
function calcResizeDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.isPrimary === false) return;
  const handle = e.currentTarget;
  try { handle.setPointerCapture(e.pointerId); } catch (err) { }
  calcResize = { id: e.pointerId, x: e.clientX, start: calcCurrentWidth(), moved: false };
  handle.classList.add('dragging');
  e.preventDefault();
}
function calcResizeMove(e) {
  if (!calcResize || e.pointerId !== calcResize.id) return;
  const delta = calcResize.x - e.clientX;
  if (Math.abs(delta) >= 12) calcResize.moved = true;
  if (calcResize.moved) {
    calcResize.last = calcResize.start + delta;
    applyCalcWidth(calcResize.last, false);
  }
  e.preventDefault();
}
function calcResizeKey(e) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  const step = e.shiftKey ? 48 : 16;
  const from = calcCurrentWidth();
  const next = applyCalcWidth(from + (e.key === 'ArrowLeft' ? step : -step), false);
  if (Math.abs(next - from) >= 1) writeStoredCalcWidth(next);
}
function bindCalcResize() {
  const handle = $('calcResize');
  if (!handle || handle.dataset.bound) return;
  handle.dataset.bound = '1';
  handle.addEventListener('pointerdown', calcResizeDown);
  handle.addEventListener('pointermove', calcResizeMove);
  handle.addEventListener('pointerup', endCalcResize);
  handle.addEventListener('pointercancel', endCalcResize);
  handle.addEventListener('lostpointercapture', endCalcResize);
  handle.addEventListener('keydown', calcResizeKey);
}
function latexToSkill(src) {
  const s = String(src || '');
  let i = 0;
  let bad = false;
  let incomplete = false;
  const names = {
    pi: 'pi', theta: 'theta', alpha: 'alpha', beta: 'beta', gamma: 'gamma',
    delta: 'delta', epsilon: 'epsilon', varepsilon: 'epsilon', lambda: 'lambda',
    mu: 'mu', nu: 'nu', xi: 'xi', rho: 'rho', sigma: 'sigma', tau: 'tau',
    phi: 'phi', varphi: 'phi', chi: 'chi', psi: 'psi', omega: 'omega',
    Gamma: 'Gamma', Delta: 'Delta', Theta: 'Theta', Lambda: 'Lambda',
    Xi: 'Xi', Pi: 'Pi', Sigma: 'Sigma', Phi: 'Phi', Psi: 'Psi', Omega: 'Omega',
    sin: 'sin', cos: 'cos', tan: 'tan', ln: 'ln', log: 'log', exp: 'exp', abs: 'abs',
    cdot: '*', times: '*', div: '/'
  };
  function skip() { while (s[i] === ' ' || s[i] === '\t') i++; }
  function parseSeq(stop) {
    let out = '';
    while (i < s.length && s[i] !== stop) {
      const from = i;
      skip();
      const spaced = i > from;
      if (i >= s.length || s[i] === stop) break;
      // MathQuill writes a space after a command. That space separates tokens
      // (\pi r is pi times r), so keep it as multiplication instead of gluing names.
      if (spaced && out && /[A-Za-z0-9_)]$/.test(out) && /[A-Za-z0-9({\\]/.test(s[i])) out += '*';
      if (s[i] === '^') {
        i++;
        const exp = parseGroup();
        if (!exp) { incomplete = true; continue; }
        out += '^(' + exp + ')';
        continue;
      }
      if (s[i] === '_') {
        i++;
        const sub = parseGroup();
        if (!sub) { incomplete = true; continue; }
        if (/^[A-Za-z0-9]+$/.test(sub)) out += '_' + sub;
        else bad = true;
        continue;
      }
      const before = i;
      out += parseAtom();
      if (i === before) { bad = true; i++; }
    }
    return out;
  }
  function parseGroup() {
    skip();
    if (s[i] === '{') { i++; const inner = parseSeq('}'); if (s[i] === '}') i++; return inner; }
    return parseAtom();
  }
  function parseAtom() {
    skip();
    if (i >= s.length) return '';
    if (s[i] === '{') return parseGroup();
    if (s[i] === '\\') return parseCommand();
    if (s[i] === '^' || s[i] === '_') return '';
    if (s[i] === '}') { bad = true; i++; return ''; }
    return s[i++];
  }
  function parseCommand() {
    i++;
    if (s[i] === ' ' || s[i] === ',' || s[i] === ';' || s[i] === '!' || s[i] === ':') { i++; return ''; }
    if (s[i] === '\\') { i++; return ''; }
    if (s[i] && '\\{}()[]|%&'.includes(s[i])) return s[i++];
    let name = '';
    while (i < s.length && /[A-Za-z]/.test(s[i])) name += s[i++];
    if (!name) { bad = true; return ''; }
    if (name === 'left' || name === 'right') return '';
    if (name === 'frac' || name === 'dfrac' || name === 'cfrac' || name === 'tfrac') {
      const num = parseGroup();
      const den = parseGroup();
      if (!num || !den) { incomplete = true; return ''; }
      return '(' + num + ')/(' + den + ')';
    }
    if (name === 'sqrt') {
      let n = '';
      skip();
      if (s[i] === '[') { i++; n = parseSeq(']'); if (s[i] === ']') i++; }
      const body = parseGroup();
      if (!body) { incomplete = true; return ''; }
      if (String(n).trim()) return '(' + body + ')^(1/(' + n + '))';
      return 'sqrt(' + body + ')';
    }
    if (name === 'operatorname') return parseGroup();
    if (Object.prototype.hasOwnProperty.call(names, name)) return names[name];
    bad = true;
    return '';
  }
  const text = parseSeq('');
  if (bad) return null;
  if (incomplete) return { incomplete: true };
  return text.trim();
}
function splitCalcDef(text) {
  let depth = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '=' && depth === 0) {
      const name = text.slice(0, k).trim();
      const expr = text.slice(k + 1).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return { error: 'Use a name, then =.' };
      if (name === 'e' || name === 'E' || name === 'pi') return { error: name + ' is reserved.' };
      if (typeof SkillExpr !== 'undefined' && SkillExpr.FUNCS.indexOf(name) >= 0) return { error: name + ' is a function.' };
      if (!expr) return { incomplete: true };
      return { name: name, expr: expr };
    }
  }
  return { expr: text };
}
function calcExprResults() {
  const defined = [];
  const env = {};
  return calcState.exprs.map(latex => {
    const skill = latexToSkill(latex);
    if (skill && skill.incomplete) return { kind: 'quiet', text: 'incomplete' };
    if (skill == null) return { kind: 'bad', text: "Can't read that math." };
    if (!skill) return { kind: 'empty', text: '' };
    const split = splitCalcDef(skill);
    if (split.error) return { kind: 'bad', text: split.error };
    if (split.incomplete) return { kind: 'quiet', text: 'incomplete' };
    if (typeof SkillExpr === 'undefined') return { kind: 'bad', text: 'Calculator failed to load.' };
    let ast;
    try { ast = SkillExpr.parse(split.expr, defined.slice()); }
    catch (err) {
      const msg = (err && err.message) || 'Could not read that expression.';
      if (/ended early|expected|enter an expression/.test(msg)) return { kind: 'quiet', text: 'incomplete' };
      return { kind: 'bad', text: msg };
    }
    const val = SkillExpr.evaluate(ast, env);
    if (val == null) return { kind: 'bad', text: 'Not a finite number.' };
    if (split.name) {
      env[split.name] = val;
      if (defined.indexOf(split.name) < 0) defined.push(split.name);
    }
    return { kind: 'ok', text: calcFmt(val) };
  });
}
function refreshExprResults() {
  calcExprResults().forEach((row, i) => {
    const out = $('calcRes' + i);
    const field = $('calcExpr' + i);
    if (out) {
      out.classList.toggle('quiet', row.kind === 'quiet');
      out.classList.toggle('bad', row.kind === 'bad');
      out.textContent = row.text;
    }
    if (field) field.setAttribute('aria-invalid', row.kind === 'bad' ? 'true' : 'false');
  });
}
function calcMathQuill() {
  try { return window.MathQuill && window.MathQuill.getInterface && window.MathQuill.getInterface(2); }
  catch (e) { return null; }
}
/* KaTeX faces load after the first MathQuill layout. Delimiter and radical
   scales are measured once, so a field keeps fallback metrics until something
   reflows it. A hidden panel reports 0 height, including the mount that
   happens before setCalcOpen unhides it, so that reflow waits until open. */
let calcMathFontsDone = false;
let calcMathFontPromise = null;
function whenCalcMathFonts() {
  if (calcMathFontPromise) return calcMathFontPromise;
  if (!document.fonts || !document.fonts.load) {
    calcMathFontsDone = true;
    calcMathFontPromise = Promise.resolve();
    return calcMathFontPromise;
  }
  const sample = '√()αβπλ∑';
  calcMathFontPromise = Promise.all([
    document.fonts.load('16px KaTeX_Main', sample),
    document.fonts.load('italic 16px KaTeX_Math', sample),
    document.fonts.load('16px KaTeX_AMS', sample),
    document.fonts.load('16px KaTeX_Size1', sample)
  ]).then(() => { calcMathFontsDone = true; }, () => { calcMathFontsDone = true; });
  return calcMathFontPromise;
}
function reflowCalcFieldWhenShown(field) {
  const root = field && field.__controller && field.__controller.root;
  if (!root || !root.postOrder) return;
  const apply = () => {
    const panel = $('calcPanel');
    if (!calcMathFontsDone || !calcState.open || !panel || panel.hidden) return;
    field._katexReflow = false;
    try { root.postOrder('reflow'); } catch (e) {}
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(apply));
  else apply();
}
function reflowPendingCalcFields() {
  calcFnFields.concat(calcFields).forEach(field => { if (field && field._katexReflow) reflowCalcFieldWhenShown(field); });
}
function watchCalcMathFonts() {
  if (watchCalcMathFonts.armed) return;
  watchCalcMathFonts.armed = true;
  whenCalcMathFonts().then(() => reflowPendingCalcFields());
}
function mountCalcMath(span, index, bucket) {
  bucket = bucket === 'rows' ? 'rows' : 'exprs';
  const list = () => calcState[bucket];
  const MQ = calcMathQuill();
  if (!MQ) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'calc-fn';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = list()[index] || '';
    input.setAttribute('aria-label', span.getAttribute('aria-label') || 'Expression');
    input.addEventListener('input', () => {
      if (bucket === 'rows') {
        if (calcState.rows[index] === input.value) return;
        calcState.rows[index] = input.value;
        drawCalc();
      } else noteExprLatex(index, input.value);
    });
    span.append(input);
    return {
      latex: function (v) {
        if (arguments.length) { input.value = v; list()[index] = v; return this; }
        return input.value;
      },
      focus: function () { input.focus(); return this; },
      revert: function () { input.remove(); }
    };
  }
  let mute = true;
  const field = MQ.MathField(span, {
    spaceBehavesLikeTab: true,
    autoCommands: 'pi theta sqrt alpha beta gamma delta epsilon lambda mu nu sigma phi omega',
    handlers: {
      edit: function (mf) {
        if (mute || !mf || typeof mf.latex !== 'function') return;
        const latex = mf.latex();
        if (bucket === 'rows') {
          if (calcState.rows[index] === latex) return;
          calcState.rows[index] = latex;
          drawCalc();
          return;
        }
        noteExprLatex(index, latex);
      }
    }
  });
  const saved = list()[index];
  if (saved) {
    try { field.latex(saved); } catch (e) { list()[index] = ''; }
  }
  mute = false;
  const panel = $('calcPanel');
  if (!calcMathFontsDone || !calcState.open || !panel || panel.hidden) {
    field._katexReflow = true;
    if (!calcMathFontsDone) watchCalcMathFonts();
  }
  return field;
}
function dropCalcFields() {
  const fields = calcFields.splice(0, calcFields.length);
  fields.forEach(field => { try { if (field && field.revert) field.revert(); } catch (e) { } });
}
function dropCalcFnFields() {
  const fields = calcFnFields.splice(0, calcFnFields.length);
  fields.forEach(field => { try { if (field && field.revert) field.revert(); } catch (e) { } });
}
function exprBlank(latex) {
  return !String(latex || '').trim();
}
function ensureExprTail() {
  const rows = calcState.exprs;
  if (!rows.length) { calcState.exprs = ['']; return; }
  while (rows.length > 1 && exprBlank(rows[rows.length - 1]) && exprBlank(rows[rows.length - 2])) rows.pop();
  if (!exprBlank(rows[rows.length - 1]) && rows.length < CALC_EXPR_MAX) rows.push('');
}
function syncExprRowChrome() {
  const host = $('calcExprs');
  if (!host) return;
  const last = calcState.exprs.length - 1;
  const only = last === 0;
  [...host.children].forEach((row, i) => {
    const tail = i === last && exprBlank(calcState.exprs[i]);
    row.classList.toggle('calc-expr-tail', tail);
    const btn = row.querySelector('.calc-remove');
    if (!btn) return;
    btn.hidden = !only && tail;
    btn.textContent = only ? 'Clear' : '×';
    btn.setAttribute('aria-label', only ? 'Clear expression 1' : 'Delete expression ' + (i + 1));
  });
}
function appendExprRow(i) {
  const host = $('calcExprs');
  if (!host) return;
  const span = el('span', {
    id: 'calcExpr' + i,
    class: 'calc-math',
    'aria-label': 'Expression ' + (i + 1)
  });
  const row = el('div', { class: 'calc-expr' },
    el('span', { class: 'calc-field' },
      el('span', { class: 'calc-ph', 'aria-hidden': 'true', text: 'type an expression' }),
      span),
    el('output', { id: 'calcRes' + i, class: 'calc-result', for: 'calcExpr' + i }),
    el('button', {
      type: 'button',
      class: 'btn small calc-remove',
      id: 'calcExprDel' + i,
      onclick: () => calcDeleteExpr(i)
    }, '×'));
  host.append(row);
  span.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    // MathQuill commits a backslash command on Enter. Adding a row here drops it.
    if (span.querySelector('.mq-latex-command-input')) return;
    e.preventDefault();
    e.stopPropagation();
    const at = i;
    setTimeout(() => calcAddExpr(at), 0);
  }, true);
  calcFields[i] = mountCalcMath(span, i, 'exprs');
}
function dropLastExprField() {
  const field = calcFields.pop();
  try { if (field && field.revert) field.revert(); } catch (e) { }
  const host = $('calcExprs');
  if (host && host.lastElementChild) host.lastElementChild.remove();
}
function noteExprLatex(index, latex) {
  if (calcState.exprs[index] === latex) return;
  const wasBlank = exprBlank(calcState.exprs[index]);
  calcState.exprs[index] = latex;
  const last = calcState.exprs.length - 1;
  if (index === last && !exprBlank(latex) && calcState.exprs.length < CALC_EXPR_MAX) {
    calcState.exprs.push('');
    appendExprRow(calcState.exprs.length - 1);
  } else if (!wasBlank && exprBlank(latex) && index === last - 1 && exprBlank(calcState.exprs[last])) {
    calcState.exprs.pop();
    dropLastExprField();
  }
  syncExprRowChrome();
  refreshExprResults();
}
function renderCalcExprs() {
  const host = $('calcExprs');
  if (!host) return;
  dropCalcFields();
  ensureExprTail();
  host.replaceChildren();
  calcState.exprs.forEach((latex, i) => appendExprRow(i));
  syncExprRowChrome();
  refreshExprResults();
}
function calcAddExpr(after) {
  ensureExprTail();
  if (after == null) {
    const field = calcFields[calcState.exprs.length - 1];
    if (field && field.focus) field.focus();
    return;
  }
  const at = after + 1;
  const tail = calcState.exprs.length - 1;
  if (calcFields.length === calcState.exprs.length && ((at === tail && exprBlank(calcState.exprs[at])) || (at > tail && exprBlank(calcState.exprs[after])))) {
    const field = calcFields[Math.min(at, tail)];
    if (field && field.focus) field.focus();
    return;
  }
  if (calcState.exprs.length >= CALC_EXPR_MAX) return;
  calcState.exprs.splice(at, 0, '');
  ensureExprTail();
  renderCalcExprs();
  const field = calcFields[at];
  if (field && field.focus) field.focus();
}
function calcDeleteExpr(i) {
  if (calcState.exprs.length > 1) calcState.exprs.splice(i, 1);
  else calcState.exprs[0] = '';
  ensureExprTail();
  renderCalcExprs();
  const field = calcFields[Math.min(i, calcFields.length - 1)];
  if (field && field.focus) field.focus();
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  for (let i = 0; i < 46; i++) {
    const d = el('i', { class: 'conf', style: `left:${Math.random() * 100}vw;background:${PALETTE[i % PALETTE.length]};animation-duration:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s;border-radius:${Math.random() > .5 ? '50%' : '2px'}` });
    document.body.append(d); setTimeout(() => d.remove(), 4000);
  }
}

/* ====================== modal / queue ====================== */
let mb, mEl;
let modalFocusBack = null;
let treeScopeFocusBack = null;
/* The dialog stays in the page. Open and close only show or hide it, so the
   tree's camera, selection, morph timer, and the control nodes survive. */
function treeScopeOpen() {
  const back = $('treeScopeBack');
  return !!(back && !back.hidden);
}
function openTreeScope() {
  const back = $('treeScopeBack');
  if (!back || !back.hidden) return;
  treeScopeFocusBack = document.activeElement;
  back.hidden = false;
  const btn = $('treeScopeBtn');
  if (btn) btn.setAttribute('aria-expanded', 'true');
  const closeBtn = $('treeScopeClose');
  if (closeBtn) closeBtn.focus();
  placeScopePanel();
}
function closeTreeScope() {
  const back = $('treeScopeBack');
  if (!back || back.hidden) return;
  back.hidden = true;
  const btn = $('treeScopeBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
  const backTo = treeScopeFocusBack;
  treeScopeFocusBack = null;
  try { if (backTo && backTo.focus && document.contains(backTo)) backTo.focus(); } catch (e) { }
}

function openModal({ title, body, actions, wide }) {
  modalFocusBack = document.activeElement;
  mEl.innerHTML = ''; mEl.classList.toggle('wide', !!wide); mEl.removeAttribute('aria-labelledby'); mEl.append(el('h2', { text: title }), body);
  const acts = el('div', { class: 'acts' });
  (actions || [{ label: 'Close' }]).forEach(a => acts.append(el('button', { class: 'btn ' + (a.kind || ''), id: a.id || null, onclick: () => { closeModal(); a.onClick && a.onClick() } }, a.label)));
  mEl.append(acts); mb.classList.add('open');
  const f = mEl.querySelector('.acts .btn.primary,.acts .btn.hot') || mEl.querySelector('.acts .btn'); f && f.focus();
}

function closeModal() { if (!mb.classList.contains('open')) return; mb.classList.remove('open'); mEl.innerHTML = ''; mEl.removeAttribute('aria-labelledby'); try { modalFocusBack && modalFocusBack.focus && modalFocusBack.focus() } catch (e) { } }

/* ====================== explainer modal ====================== */
let explainerLoading = false;

function appendExplainerHtml(node, html) {
  const decode = window.SkilltreeExplainer.decodeHtml;
  const re = /<strong>([\s\S]*?)<\/strong>/g;
  let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last) node.append(document.createTextNode(decode(html.slice(last, m.index))));
    const strong = document.createElement('strong');
    strong.textContent = decode(m[1]);
    node.append(strong);
    last = m.index + m[0].length;
  }
  if (last < html.length) node.append(document.createTextNode(decode(html.slice(last))));
}

function fillExplainerBody(node, text) {
  node.textContent = '';
  for (const part of window.SkilltreeExplainer.pieces(text)) {
    if (part.type === 'math') appendMathSpan(node, part.tex, part.display);
    else if (part.html) appendExplainerHtml(node, part.html);
  }
  return node;
}

function renderExplainerSection(sec) {
  const div = el('div', { class: 'exp-section' });
  div.append(el('h3', { text: sec.heading }));
  
  const body = el('div', { class: 'exp-body' });
  fillExplainerBody(body, sec.body_md);
  div.append(body);
  
  if (sec.figure) {
    const fig = figureNode({ figure: sec.figure, figure_alt: sec.figure_alt, id: 'exp-fig' });
    if (fig) div.append(fig);
  }
  
  return div;
}

async function openExplainer(skillId) {
  if (explainerLoading) return;
  
  const s = byId[skillId];
  if (!s) return;
  
  if (!explainerCache[skillId]) {
    explainerLoading = true;
    const btn = $('explainerBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    
    try {
      await fetchExplainer(skillId);
    } catch (e) {
      explainerLoading = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Read first'; }
      openModal({
        title: 'Failed to load explainer',
        body: el('p', { text: `Could not load the explainer: ${e.message || e}` }),
        actions: [{ label: 'OK' }]
      });
      return;
    }
    explainerLoading = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Read first'; }
  }
  
  const exp = explainerCache[skillId];
  if (!exp || !exp.sections) return;
  
  const body = el('div', { class: 'explainer-body', id: 'explainerContent' });
  exp.sections.forEach(sec => body.append(renderExplainerSection(sec)));
  
  openModal({
    title: exp.title || s.name,
    body,
    actions: [{ label: 'Close', kind: 'primary' }],
    wide: true
  });
}

function openQueue() {
  const q = queue();
  const body = el('div', { id: 'queueBody' });
  body.append(el('p', { text: 'These skills are Practiced or higher but not yet Mastered. The one you practiced least recently comes first — spacing your reviews out is what makes learning stick. Missing a challenge never drops your tier.' }));
  if (!q.length) body.append(el('div', { class: 'note info', text: 'Nothing waiting yet. Finish a Round 1 quiz on any skill to start a queue.' }));
  q.forEach((s, i) => {
    const t = tierOf(s.id);
    body.append(el('div', { class: 'qrow' + (i === 0 ? ' top' : ''), 'data-id': s.id, style: colorOf(s.id) },
      el('span', { class: 'rk', text: i + 1 }), el('span', { class: 'dotc' }),
      el('span', { class: 'nm' }, s.name, el('div', { class: 'sm', text: `${TIERS[t]} → ${TIERS[t + 1]} · last practiced ${ago(lastOf(s.id))}` })),
      el('button', { class: 'btn small ' + (i === 0 ? 'hot' : ''), onclick: () => { closeModal(); doStartQuiz(s.id, t + 1, 'challenge') } }, i === 0 ? 'Start top challenge' : 'Start'),
      todoAddButton('challenge', s.id, { compact: true, queue: true })));
  });
  const ready = skills.filter(s => isReady(s.id));
  if (ready.length) body.append(el('div', { class: 'note info' }, el('b', { text: 'Breadth first: ' }), `${ready.length} new skill${ready.length > 1 ? 's are' : ' is'} ready to learn. Picking up a new one now gives your queued skills time to sink in.`));
  openModal({ title: 'Mastery challenges', body, actions: [{ label: 'Close' }] });
}

function openHelp() {
  const ul = el('ul', {},
    el('li', {}, el('b', { text: 'Five tiers: ' }), "Unpracticed → Practiced → Level 1 → Level 2 → Mastered. Tiles fill with their chapter's color as you climb."),
    el('li', {}, el('b', { text: 'Round 1 ' }), 'is a short practice quiz (not a mastery challenge). Finish it to become Practiced.'),
    el('li', {}, el('b', { text: 'Rounds 2–4 ' }), 'are mastery challenges: 3 questions, get at least 2 right to move up. Round 2 is harder, round 3 hunts for gotchas, round 4 applies the skill to what comes next. An expression, an ordering, a flawed step, or a select-all question is simply right or wrong.'),
    el('li', {}, 'Missing a challenge never costs a tier. Retry any time.'),
    el('li', {}, 'The mastery queue lists unmastered skills, least recently practiced first. Learn broadly first; come back for mastery.'),
    el('li', {}, el('b', { text: 'To-do list ' }), 'is the only list of what to do next. Add a skill yourself, or queue the next saved exam-plan session. A line from that plan is marked Plan. Each line shows the step that skill is on — 0 → P, P → 1, 1 → 2, or 2 → 👑 — and drops off once you finish that step. Lines stay until you remove them, including when you change which courses are highlighted. It is saved with your progress.'),
    el('li', {}, 'Prerequisites are guidance, not locks. A new skill glows "ready" once all its prerequisites are at Level 2 or Mastered (prerequisites that are still coming soon are ignored). Lines show what leads to what; click a tile to highlight them.'),
    el('li', {}, el('b', { text: 'The tree grows upward: ' }), 'a skill sits above the prerequisites it builds on.'),
    el('li', {}, el('b', { text: 'Balanced ' }), 'is the default. A skill with follow-ups sits on the row just under the nearest one. Adventurous places each skill just above its deepest prerequisite. Methodical places each skill by its longest follow-up chain, with skills that have none on the top row. The choice is remembered on this device with the other view settings. Calculate and save new plan follows the current rows: a ready skill joins a session only when its row is at most one above the lowest row that still has unfinished skills, and skills due today for the nearest exam still come first.'),
    el('li', {}, el('b', { text: 'Plan ' }), 'opens from the notebook. Exam dates sit at the top. Calculate and save new plan runs a learning plan for every upcoming exam, splits a session longer than an hour into parts at a skill boundary, spreads each exam\'s parts over the days before that exam, then interleaves them by date and locks the result. A skill that two exams need is kept once, on the earliest day. The graphs stay on that saved plan until you calculate again. An existing saved plan is not split later. Highlighted courses are visual only: there is no plan until an exam is added and calculated. The Planner shows sessions or parts behind, left today, all caught up, or ahead. The to-do list shows one block to finish today. Queue up learning session from exam plan adds the earliest saved session you have not finished.'),
    el('li', {}, el('b', { text: 'Courses ' }), 'is select-all-that-apply. The address bar focus parameter is that list (for example ?focus=me132,nlo). A link with focus uses that list, and a visit with no focus parameter restores your last choice. A new profile starts with nothing focused. The learning plan covers the union of the skills in the selected boxes. Skills outside that selection are hidden. Select all to see the whole tree. A hidden prerequisite shows as a small "needs" label on the skill that requires it. The grid lists only the chapters in that selection. With every course selected, or with nothing selected yet, the grid keeps every chapter. A skill can sit in several boxes, and progress is one record per skill. Prerequisites from outside the selection stay in the plan and are marked with a star.'),
    el('li', {}, el('b', { text: 'Group by course ' }), 'starts off until you choose a layout. Each selected course and chapter is its own box and lays out its own skills, with prerequisites below the skills that follow them. A skill in several selected boxes is drawn once in each box. Those copies share mastery, and a small ×N tag lists the other copies. Ungroup returns to one prerequisite tree of the selected skills. A layout you choose is remembered on this device.'),
    el('li', {}, el('b', { text: 'Flag a question ' }), 'if the answer seems wrong, the wording is unclear, there is a typo, or the figure is off. A comment is optional.'),
    el('li', {}, el('b', { text: 'Usage measurement ' }), 'counts which skills and courses you open and how quizzes go. It uses a random id on this device, not a third-party tracker. Turn it off in Profile. A browser Do Not Track signal turns it off too.'),
    el('li', {}, 'Progress autosaves in this browser after every quiz. Open Profile to Export a backup you can Import later, or on another device.'),
    el('li', {}, 'Skills are organized into courses and chapters. Some skills have questions; the rest say "coming soon".'));
  openModal({
    title: "How Elytraflight's Skill Tree works",
    body: ul,
    actions: [
      { label: 'Replay tour', id: 'tourReplay', onClick: () => startTour() },
      { label: 'Got it', kind: 'primary' }
    ]
  });
}

/* ====================== learning plan (course simulation) ====================== */
const TKEY = 'skilltree.timing.v1';
const Sim = window.SkillSim;
let timing;

function loadTiming() { timing = Sim.normalizeTiming(null); try { const r = localStorage.getItem(TKEY); if (r) timing = Sim.normalizeTiming(JSON.parse(r)) } catch (e) { } }
function saveTiming() { if (!storageOK) return; try { localStorage.setItem(TKEY, JSON.stringify(timing)) } catch (e) { } }

function recordTiming(kind, seconds) {
  const r = Sim.addSample(timing[kind], seconds, Date.now());
  if (r.added) { timing[kind] = r.list; saveTiming() }
  return r.added;
}

const planState = { scratch: false, open: null };

function scopePayloadFromSelection() {
  return (selectionIsAll() || !allBoxIds().length) ? { v: 2, all: true } : { v: 2, boxes: selectedInOrder() };
}
function applyFocusSelection(norm) {
  if (!norm) { selectedBoxes = new Set(); return; }
  if (norm.all) { selectedBoxes = new Set(allBoxIds()); return; }
  const next = new Set();
  (norm.boxes || []).forEach(id => { if (boxById[id]) next.add(id); });
  selectedBoxes = next;
}
function applyScopeValue(norm) {
  if (!norm) return false;
  applyFocusSelection(norm);
  return true;
}
function shortForBox(id) {
  for (const short in FOCUS_SHORT_TO_ID) if (FOCUS_SHORT_TO_ID[short] === id) return short;
  return id;
}
function resolveFocusToken(tok) {
  if (!tok) return null;
  if (boxById[tok]) return tok;
  const full = FOCUS_SHORT_TO_ID[tok];
  if (full && boxById[full]) return full;
  return null;
}
function resolveFocusParam(raw) {
  const tokens = String(raw == null ? '' : raw).split(',').map(s => s.trim()).filter(Boolean);
  if (tokens.indexOf('all') !== -1) return { v: 2, all: true };
  const boxes = [];
  tokens.forEach(tok => {
    const id = resolveFocusToken(tok);
    if (id && boxes.indexOf(id) === -1) boxes.push(id);
  });
  return { v: 2, boxes };
}
function focusQueryValue() {
  if (selectionIsAll()) return 'all';
  return selectedInOrder().map(shortForBox).join(',');
}
function encodeFocusToken(tok) {
  return encodeURIComponent(tok).replace(/%2F/gi, '/');
}
function scopePayloadEqual(a, b) {
  const Mig = window.SkillgroveMigrate;
  if (!Mig) return JSON.stringify(a) === JSON.stringify(b);
  return JSON.stringify(Mig.normalizeScope(a)) === JSON.stringify(Mig.normalizeScope(b));
}
/* Last focus lives in progress.scope (and the planscope mirror). Missing both,
   and no explicit ?focus=, means a new profile: every course is selected,
   matching {v:2, all:true}. That default is not written, so a later sign-in
   can still merge a remote scope. A saved value, including the older
   single-id string, is migrated into {v:2, all:true} or {v:2, boxes:[...]}. */
function readSavedScope() {
  const Mig = window.SkillgroveMigrate;
  if (progress && progress.scope != null && Mig) {
    const norm = Mig.normalizeScope(progress.scope);
    if (norm) return norm;
  }
  let raw = null;
  try { raw = localStorage.getItem(PLAN_SCOPE_KEY); } catch (e) { return null; }
  if (!raw) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  if (Mig) {
    const norm = Mig.normalizeScope(parsed != null ? parsed : raw);
    if (norm) return norm;
  }
  if (typeof raw === 'string' && raw) return { v: 2, boxes: [raw] };
  return null;
}
function writeFocusUrl() {
  if (profileStandalone()) {
    cleanProfileUrl();
    return;
  }
  const cur = new URLSearchParams(location.search);
  const value = focusQueryValue();
  const parts = ['focus=' + (value ? value.split(',').map(encodeFocusToken).join(',') : '')];
  if (cur.has('skill')) {
    const id = (cur.get('skill') || '').trim();
    if (byId && byId[id]) parts.push('skill=' + encodeURIComponent(id));
  }
  cur.delete('focus');
  cur.delete('skill');
  const rest = cur.toString();
  if (rest) parts.push(rest);
  const next = location.pathname + '?' + parts.join('&') + location.hash;
  const nowUrl = location.pathname + location.search + location.hash;
  if (next !== nowUrl) history.replaceState(history.state, '', next);
}
function bootFocus() {
  const params = new URLSearchParams(location.search);
  if (params.has('focus')) {
    applyFocusSelection(resolveFocusParam(params.get('focus') || ''));
    maybeMigrateVersions();
    savePlanScope();
    writeFocusUrl();
  } else {
    const saved = readSavedScope();
    if (saved) {
      applyFocusSelection(saved);
      maybeMigrateVersions();
      savePlanScope();
      writeFocusUrl();
    } else selectedBoxes = new Set(allBoxIds());
  }
  sgEmit('focus', { all: selectionIsAll(), boxes: selectionIsAll() ? [] : selectedInOrder() });
}
function openSkillFromUrl() {
  const params = new URLSearchParams(location.search);
  if (!params.has('skill')) return;
  const id = (params.get('skill') || '').trim();
  if (byId[id]) { selectSkill(id, true); return; }
  params.delete('skill');
  const parts = [];
  if (params.has('focus')) parts.push('focus=' + (params.get('focus') || '').split(',').map(s => encodeFocusToken(s.trim())).filter(Boolean).join(','));
  params.delete('focus');
  const rest = params.toString();
  if (rest) parts.push(rest);
  const next = location.pathname + (parts.length ? '?' + parts.join('&') : '') + location.hash;
  const nowUrl = location.pathname + location.search + location.hash;
  if (next !== nowUrl) history.replaceState(history.state, '', next);
}
function savePlanScope() {
  const payload = scopePayloadFromSelection();
  const changed = !scopePayloadEqual(progress.scope, payload);
  progress.scope = payload;
  let mirror = null;
  try { mirror = localStorage.getItem(PLAN_SCOPE_KEY); } catch (e) { }
  const mirrorText = JSON.stringify(payload);
  if (changed) saveProgress();
  if (mirror !== mirrorText && storageOK) {
    try { localStorage.setItem(PLAN_SCOPE_KEY, mirrorText); } catch (e) { }
  }
}
function reloadProgress() {
  loadProgress();
  applyPlayablePref();
  syncPlayableControl();
  syncNightControl();
  syncMusicControls();
  applyMusicTransport(false);
  const saved = readSavedScope();
  if (saved) {
    applyFocusSelection(saved);
    maybeMigrateVersions();
    savePlanScope();
    writeFocusUrl();
  }
  renderTodo();
  if (!world) return;
  computeLayouts();
  updateBlobsDOM();
  legendBuild();
  applySavedLayout(false);
  refreshAll();
  syncFocusPrompt();
  if (selected) { if (byId[selected]) renderPanel(); else closePanel(); }
}

function knownOutsidePrereqs(raw) {
  return raw === 'ignore' || raw === 'level2' || raw === 'master' ? raw : null;
}
function readOutsideMirror() {
  try { return knownOutsidePrereqs(localStorage.getItem(OUTSIDE_KEY)); } catch (e) { return null; }
}
function writeOutsideMirror(mode) {
  if (!storageOK) return;
  try {
    if (localStorage.getItem(OUTSIDE_KEY) !== mode) localStorage.setItem(OUTSIDE_KEY, mode);
  } catch (e) { }
}
function outsidePrereqsNow() {
  return knownOutsidePrereqs(progress && progress.outsidePrereqs) || readOutsideMirror() || 'level2';
}
function setOutsidePrereqs(mode) {
  const next = knownOutsidePrereqs(mode) || 'level2';
  if (progress.outsidePrereqs !== next) {
    progress.outsidePrereqs = next;
    saveProgress();
  }
  writeOutsideMirror(next);
  const sel = $('planOutside');
  if (sel && sel.value !== next) sel.value = next;
  return next;
}
function planLookup() {
  return {
    prereqs: id => (byId[id] && byId[id].prereqs) || [],
    playable: id => isPlayable(id),
    top: id => { let t = 0; while (hasRound(id, t + 1)) t++; return t; }
  };
}
function planGraph(scope) {
  const legacyAll = scope == null || scope === '' || (typeof scope === 'string' && !boxById[scope]);
  if (!legacyAll) {
    const inBox = unionSkillIds(scope) || new Set();
    const targetIds = playable.filter(s => inBox.has(s.id)).map(s => s.id);
    return Sim.planSkillGraph(targetIds, planLookup(), outsidePrereqsNow());
  }
  const ids = playable.map(s => s.id), prereqs = {}, maxTier = {};
  ids.forEach(id => {
    prereqs[id] = byId[id].prereqs.filter(p => ids.includes(p));
    let t = 0; while (hasRound(id, t + 1)) t++;
    maxTier[id] = t;
  });
  return { ids, prereqs, maxTier, extras: [] };
}

function planEstimates() {
  const out = {};
  [['practice', 'practice'], ['challenge', 'challenge']].forEach(([k]) => {
    const e = Sim.estimate(timing[k]), ov = timing.override[k];
    out[k] = { measured: e, used: ov != null ? ov : e.minutes, overridden: ov != null };
  });
  return out;
}

function planEdges(graph) {
  const edges = [];
  graph.ids.forEach(id => (graph.prereqs[id] || []).forEach(p => edges.push([p, id])));
  return edges;
}
function simulateOpts(graph) {
  const est = planEstimates();
  return {
    practiceMin: est.practice.used,
    challengeMin: est.challenge.used,
    rowLayers: assignRowLayers(graph.ids, planEdges(graph), rowMode)
  };
}
function runPlan(scratch, scope) {
  const use = scope === undefined ? scopeForPlan() : scope;
  const g = planGraph(use), start = {};
  if (!scratch) g.ids.forEach(id => start[id] = tierOf(id));
  const result = Sim.simulate(g, start, simulateOpts(g));
  result.extras = g.extras || [];
  result.scopeBoxId = use;
  return result;
}

function renderPlanBadge() {
  const b = $('planCount');
  const btn = $('todoPlan');
  if (!b || !btn) return;
  const plan = savedPlanNow();
  if (!plan) {
    b.textContent = '–';
    btn.title = 'Plan';
    btn.setAttribute('aria-label', 'Plan');
    return;
  }
  const left = plan.sessions.filter(s => !sessionComplete(s)).length;
  b.textContent = left ? String(left) : '✓';
  const detail = left
    ? left + ' saved exam-plan session' + (left === 1 ? '' : 's') + ' left'
    : 'Saved exam plan is complete';
  btn.title = detail;
  btn.setAttribute('aria-label', 'Plan. ' + detail);
}

const TIER_COL = ['#d5dae6', '#ffd36b', '#8bd36b', '#3cb6c9', '#7c6cff'];
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs, ...kids) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); kids.flat().forEach(c => { if (c != null) e.append(typeof c === 'string' ? document.createTextNode(c) : c) }); return e }
function fmtMin(m) { return Sim.fmtDuration(m) }

function planHereText(value) {
  return value == null || value === '' ? 'You are here' : 'You are here · ' + value;
}
function addPlanHere(svg, x, top, bottom, value, sessionN, plotRight) {
  const label = planHereText(value);
  const nearRight = x > plotRight - 8 - label.length * 5.4;
  const g = sv('g', { class: 'plan-here', 'data-n': String(sessionN) });
  if (value != null && value !== '') g.setAttribute('data-value', String(value));
  g.append(sv('line', {
    class: 'plan-here-line',
    x1: x, x2: x, y1: top, y2: bottom,
    stroke: '#6c5ce7', 'stroke-width': 2
  }));
  g.append(sv('text', {
    class: 'plan-here-label',
    x: nearRight ? x - 5 : x + 5,
    y: top + 12,
    'text-anchor': nearRight ? 'end' : 'start',
    'font-size': 10,
    'font-weight': 700,
    fill: '#3d2f9e',
    stroke: '#fff',
    'stroke-width': 3,
    'paint-order': 'stroke'
  }, label));
  svg.append(g);
  const aria = svg.getAttribute('aria-label') || '';
  svg.setAttribute('aria-label', aria + '. You are here at session ' + sessionN + (value != null && value !== '' ? ', ' + value : ''));
}
function minuteChart(r, hereN) {
  const W = 660, H = 210, L = 44, R = 48, T = 14, B = 34, n = r.rows.length;
  const nice = m => 4 * ([5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000].find(v => v * 4 >= m) || 2000);
  const maxM = Math.max(10, ...r.rows.map(x => x.minutes)), maxC = nice(Math.max(1, r.totalMinutes));
  const niceMax = nice(maxM), bw = Math.min(34, (W - L - R) / n * .72), step = (W - L - R) / n;
  const y = v => T + (H - T - B) * (1 - v / niceMax), yc = v => T + (H - T - B) * (1 - v / maxC);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', id: 'minChart', 'aria-label': `Minutes per session across ${n} sessions, total ${fmtMin(r.totalMinutes)}`, style: 'max-width:' + W + 'px;display:block' });
  for (let g = 0; g <= 4; g++) {
    const v = niceMax * g / 4; svg.append(sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#e6eaf2' }), sv('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: '#8a93a7' }, String(Math.round(v))));
    const c = maxC * g / 4; svg.append(sv('text', { x: W - R + 6, y: yc(c) + 4, 'font-size': 10, fill: '#c2542f' }, String(Math.round(c))))
  }
  svg.append(sv('text', { x: L - 6, y: 8, 'text-anchor': 'end', 'font-size': 9.5, fill: '#8a93a7' }, 'min'), sv('text', { x: W - R + 6, y: 8, 'font-size': 9.5, fill: '#c2542f' }, 'total'));
  const pts = [];
  r.rows.forEach((row, i) => {
    const cx = L + step * (i + .5), pm = row.practiced.length * r.practiceMin, cm = row.challenges.length * r.challengeMin;
    svg.append(sv('rect', { x: cx - bw / 2, y: y(pm + cm), width: bw, height: Math.max(0, y(0) - y(pm + cm)), fill: '#ff9f43', rx: 3 }, sv('title', {}, `Session ${row.n}: ${fmtMin(row.minutes)} (${row.practiced.length} new × ${r.practiceMin} min + ${row.challenges.length} challenges × ${r.challengeMin} min)`)));
    if (pm > 0) svg.append(sv('rect', { x: cx - bw / 2, y: y(pm), width: bw, height: y(0) - y(pm), fill: '#7c6cff', rx: 3 }));
    if (n <= 26 || row.n % 2 === 1) svg.append(sv('text', { x: cx, y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: '#4b566b' }, String(row.n)));
    pts.push([cx, yc(row.cumulative)]);
  });
  svg.append(sv('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: '#c2542f', 'stroke-width': 2, 'stroke-dasharray': '5 3' }));
  pts.forEach(p => svg.append(sv('circle', { cx: p[0], cy: p[1], r: 2.6, fill: '#c2542f' })));
  svg.append(sv('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#4b566b' }, 'Session number'));
  if (hereN != null) {
    const i = r.rows.findIndex(row => row.n === hereN);
    if (i >= 0) addPlanHere(svg, L + step * (i + .5), T, H - B, fmtMin(r.rows[i].cumulative), hereN, W - R);
  }
  return svg;
}

function tierChart(r, outsideNote, hereN) {
  const W = 660, H = 200, L = 44, R = 14, T = 12, B = 34, cols = [{ n: 0, tiers: r.startCounts }].concat(r.rows.map(x => ({ n: x.n, tiers: x.tiers }))), k = cols.length;
  const step = (W - L - R) / k, bw = Math.min(30, step * .74), tot = r.scope || 1;
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', id: 'tierChart', 'aria-label': 'Number of skills at each tier after each session' + (outsideNote ? '. Final bar: ' + outsideNote : ''), style: 'max-width:' + W + 'px;display:block' });
  const y = v => T + (H - T - B) * (1 - v / tot);
  for (let g = 0; g <= 4; g++) { const v = Math.round(tot * g / 4); svg.append(sv('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#e6eaf2' }), sv('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 10, fill: '#8a93a7' }, String(v))) }
  cols.forEach((c, i) => {
    const cx = L + step * (i + .5); let acc = 0;
    for (let t = 4; t >= 0; t--) {
      const v = c.tiers[t]; if (!v) continue;
      const barNote = i === k - 1 && t === READY_TIER && outsideNote ? ' ' + outsideNote : '';
      svg.append(sv('rect', { x: cx - bw / 2, y: y(acc + v), width: bw, height: y(acc) - y(acc + v), fill: TIER_COL[t], stroke: '#fff', 'stroke-width': .6 }, sv('title', {}, `${i === 0 ? 'Start' : 'After session ' + c.n}: ${v} skill${v === 1 ? '' : 's'} at ${TIERS[t]}${barNote}`))); acc += v
    }
    if (k <= 27 || i % 2 === 0) svg.append(sv('text', { x: cx, y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: '#4b566b' }, i === 0 ? 'start' : String(c.n)));
  });
  svg.append(sv('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 10.5, fill: '#4b566b' }, 'After session'));
  if (hereN != null) {
    const i = cols.findIndex(c => c.n === hereN);
    if (i >= 0) addPlanHere(svg, L + step * (i + .5), T, H - B, (cols[i].tiers || []).join(' · '), hereN, W - R);
  }
  return svg;
}

function savedPlanNow() {
  const Mig = window.SkillgroveMigrate;
  const raw = progress && progress.savedPlan;
  if (!raw || !Mig || !Mig.normalizeSavedPlan) return null;
  return Mig.normalizeSavedPlan(raw);
}
function planItemPending(it) {
  if (!it || (it.type !== 'skill' && it.type !== 'challenge') || typeof it.id !== 'string') return false;
  if (!byId[it.id]) return false;
  const tier = tierOf(it.id);
  if (it.type === 'skill') return tier < 1;
  const from = todoStartLevel(it);
  if (from == null) return tier < 1;
  return tier <= from;
}
function sessionComplete(session) {
  const items = session && Array.isArray(session.items) ? session.items : [];
  return items.every(it => !planItemPending(it));
}
function sessionHasParts(session) {
  return !!(session && Array.isArray(session.parts) && session.parts.length);
}
function planBlocks(plan) {
  const sessions = plan && Array.isArray(plan.sessions) ? plan.sessions : [];
  const blocks = [];
  sessions.forEach(session => {
    if (!session) return;
    if (sessionHasParts(session)) {
      session.parts.forEach(part => {
        blocks.push({
          id: session.n + '.' + part.n,
          session,
          part,
          date: part.date || session.date,
          items: part.items || [],
          label: 'Session ' + session.n + ', Part ' + part.n + ' of ' + session.parts.length
        });
      });
    } else {
      blocks.push({
        id: String(session.n),
        session,
        part: null,
        date: session.date,
        items: session.items || [],
        label: String(session.n)
      });
    }
  });
  return blocks;
}
function blockComplete(block) {
  const items = block && Array.isArray(block.items) ? block.items : [];
  return items.every(it => !planItemPending(it));
}
function currentPlanBlock(plan) {
  const blocks = planBlocks(plan || savedPlanNow());
  for (let i = 0; i < blocks.length; i++) if (!blockComplete(blocks[i])) return blocks[i];
  return null;
}
function savedPlanSessions(plan) {
  plan = plan || savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions)) return null;
  return plan.sessions.map(s => ({
    session: s,
    date: s && s.date,
    complete: sessionComplete(s)
  }));
}
function planPaceView(today) {
  const plan = savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions)) return null;
  today = today || Sim.localISODate(new Date());
  const blocks = planBlocks(plan);
  const hasParts = plan.sessions.some(sessionHasParts);
  return Sim.planPaceStatus(blocks.map(b => ({ date: b.date, complete: blockComplete(b) })), today, hasParts ? 'part' : 'session');
}
function dailyGoalText(count) {
  const n = count | 0;
  if (n <= 0) return 'You can do it! Lock in 🔥';
  if (n === 1) return 'great effort today! 🎉';
  return "You're on fire today!! 🤯";
}
function syncPlanDailyNow() {
  const plan = progress && progress.savedPlan;
  if (!plan || !Array.isArray(plan.sessions)) return;
  const today = Sim.localISODate(new Date());
  const completeIds = planBlocks(plan).filter(blockComplete).map(b => b.id);
  const prev = plan.dailyDone;
  const sameDay = prev && prev.date === today && Array.isArray(prev.seen) && Array.isArray(prev.ids);
  if (!sameDay) {
    // A previous day already listed what was complete then. A block that is
    // complete now and missing from that list finished after it, including one
    // saved before this first render of the new day.
    const carried = prev && prev.date && prev.date !== today && Array.isArray(prev.seen) ? prev.seen : null;
    const ids = carried ? completeIds.filter(id => carried.indexOf(id) === -1) : [];
    plan.dailyDone = { date: today, ids: ids, seen: completeIds.slice() };
    saveProgress();
    return;
  }
  const seen = new Set(prev.seen);
  const ids = new Set(prev.ids);
  let changed = false;
  completeIds.forEach(id => {
    if (!seen.has(id)) {
      seen.add(id);
      ids.add(id);
      changed = true;
    }
  });
  seen.forEach(id => {
    if (completeIds.indexOf(id) === -1) {
      seen.delete(id);
      ids.delete(id);
      changed = true;
    }
  });
  if (!changed) return;
  plan.dailyDone = { date: today, ids: [...ids], seen: [...seen] };
  saveProgress();
}
function todoDailyGoalNode() {
  const plan = savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions) || !plan.sessions.length) return null;
  const today = Sim.localISODate(new Date());
  const done = plan.dailyDone;
  const count = done && done.date === today && Array.isArray(done.ids) ? done.ids.length : 0;
  const text = dailyGoalText(count);
  return el('div', {
    class: 'plan-status todo-daily',
    id: 'todoDailyGoal',
    'aria-label': "Today's goal, " + text
  }, el('span', { class: 'plan-status-k', text: 'TODAY' }), el('span', { class: 'todo-daily-v', text }));
}
function attachSessionParts(sessions, practiceMin, challengeMin, today, upcoming) {
  const examDate = {};
  (upcoming || []).forEach(({ exam }) => {
    if (exam && exam.id) examDate[exam.id] = exam.date;
  });
  const groups = new Map();
  sessions.forEach(session => {
    const key = session.examId || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(session);
  });
  groups.forEach((group, examId) => {
    const flat = [];
    group.forEach(session => {
      const pieces = Sim.splitSessionItems(session.items, practiceMin, challengeMin);
      session.parts = pieces.map(items => {
        const minutes = Math.round(items.reduce((sum, it) => sum + (it && it.type === 'challenge' ? challengeMin : practiceMin), 0) * 100) / 100;
        const part = {
          n: 0,
          items: items.map(it => ({ type: it.type, id: it.id, from: it.from })),
          minutes
        };
        flat.push(part);
        return part;
      });
      session.parts.forEach((part, i) => { part.n = i + 1; });
    });
    const dates = Sim.datesForExamSessions(flat.length, today, examDate[examId] || today);
    flat.forEach((part, i) => { part.date = dates[i] || today; });
  });
}
function currentPlanSession(plan) {
  const rows = savedPlanSessions(plan);
  if (!rows) return null;
  const hit = rows.find(row => !row.complete);
  return hit ? hit.session : null;
}
function planStatusNode(id) {
  const view = planPaceView();
  if (!view) return null;
  return el('div', {
    class: 'plan-status plan-status-' + view.kind,
    id,
    'aria-label': 'TODAY, ' + view.text
  }, el('span', { class: 'plan-status-k', text: 'TODAY' }), el('span', { class: 'plan-status-v', text: view.text }));
}
function upcomingExamEntries(today) {
  today = today || Sim.localISODate(new Date());
  const list = [];
  examsNow().forEach((exam, index) => {
    const days = Sim.daysBetween(today, exam.date);
    if (!Number.isFinite(days) || days < 0) return;
    list.push({ exam, index });
  });
  return list;
}
function examPlanSnapshot(exam) {
  const snap = { id: exam.id, date: exam.date };
  if (exam.label) snap.label = exam.label;
  if (exam.box) snap.box = exam.box;
  else if (Array.isArray(exam.skills) && exam.skills.length) snap.skills = exam.skills.slice();
  return snap;
}
function savedPlanIsStale(today) {
  const plan = savedPlanNow();
  if (!plan) return false;
  today = today || Sim.localISODate(new Date());
  const current = examsNow().map(examPlanSnapshot);
  return Sim.savedExamPlanStale(plan.exams, current, today);
}
function examSkillGraph(exam) {
  if (exam.box) {
    if (!boxById[exam.box]) return { ids: [], extras: [] };
    return planGraph(exam.box);
  }
  const ids = (exam.skills || []).filter(id => byId[id] && isPlayable(id));
  return graphForSkillIds(ids);
}
function calculateAndSavePlan() {
  const today = Sim.localISODate(new Date());
  const upcoming = upcomingExamEntries(today);
  if (!upcoming.length) {
    toast('Add an exam, then calculate and save a plan.');
    return null;
  }
  const outsideMode = outsidePrereqsNow();
  progress.outsidePrereqs = outsideMode;
  writeOutsideMirror(outsideMode);
  const est = planEstimates();
  const plans = [];
  const graphs = [];
  const scopeIds = [];
  const seenScope = new Set();
  upcoming.forEach(({ exam, index }) => {
    const result = examPlan(exam);
    const graph = examSkillGraph(exam);
    graphs.push(graph);
    (graph.ids || []).forEach(id => {
      if (!seenScope.has(id)) { seenScope.add(id); scopeIds.push(id); }
    });
    plans.push({
      examId: exam.id,
      examDate: exam.date,
      savedIndex: index,
      today,
      rows: (result && result.rows) || []
    });
  });
  const extraList = Sim.untargetedExtras(graphs);
  const merged = Sim.mergeExamSessionPlans(plans);
  const tier = {};
  scopeIds.forEach(id => { tier[id] = tierOf(id); });
  const counts = () => {
    const c = [0, 0, 0, 0, 0];
    scopeIds.forEach(id => c[Math.max(0, Math.min(4, tier[id] || 0))]++);
    return c;
  };
  const startCounts = counts();
  let cum = 0, practiceCount = 0, challengeCount = 0;
  merged.forEach(session => {
    let practicedN = 0, challengeN = 0;
    session.items.forEach(it => {
      if (it.type === 'skill') {
        practicedN++;
        tier[it.id] = Math.max(tier[it.id] || 0, 1);
      } else {
        challengeN++;
        tier[it.id] = Math.max(tier[it.id] || 0, (it.from || 0) + 1);
      }
    });
    const minutes = practicedN * est.practice.used + challengeN * est.challenge.used;
    cum += minutes;
    practiceCount += practicedN;
    challengeCount += challengeN;
    session.minutes = Math.round(minutes * 100) / 100;
    session.cumulative = Math.round(cum * 100) / 100;
    session.tiers = counts();
  });
  attachSessionParts(merged, est.practice.used, est.challenge.used, today, upcoming);
  let outsideLevel2 = 0;
  extraList.forEach(id => { if ((tier[id] || 0) === READY_TIER) outsideLevel2++; });
  const saved = {
    createdAt: Date.now(),
    exams: upcoming.map(({ exam }) => examPlanSnapshot(exam)),
    sessions: merged,
    practiceMin: est.practice.used,
    challengeMin: est.challenge.used,
    startCounts,
    scope: scopeIds.length,
    totals: {
      sessions: merged.length,
      totalMinutes: Math.round(cum * 100) / 100,
      practiceCount,
      challengeCount
    }
  };
  if (extraList.length) saved.extras = extraList;
  saved.outsidePrereqs = outsideMode;
  if (outsideMode === 'level2') saved.outsideLevel2 = outsideLevel2;
  progress.savedPlan = window.SkillgroveMigrate.normalizeSavedPlan(saved) || saved;
  saveProgress();
  renderTodo();
  if ($('planResults')) planResults($('planResults'));
  renderPlanBadge();
  toast(merged.length ? 'Saved the exam plan.' : 'Saved the exam plan. Nothing is left to schedule.');
  return progress.savedPlan;
}
function savedOutsideMode(plan) {
  return knownOutsidePrereqs(plan && plan.outsidePrereqs) || 'level2';
}
function outsideLevel2Note(n) {
  if (!n) return '';
  return n + ' at Level 2 ' + (n === 1 ? 'is an outside prerequisite' : 'are outside prerequisites') + ' ★';
}
function planResults(box) {
  box.innerHTML = '';
  const status = planStatusNode('planTodayStatus');
  if (status) box.append(status);
  const plan = savedPlanNow();
  if (!plan) {
    box.append(el('p', { class: 'pintro', id: 'planEmpty', text: 'Add an exam, then Calculate and save new plan.' }));
    return;
  }
  if (savedPlanIsStale()) {
    box.append(el('div', { class: 'note warn', id: 'planStale', text: 'This plan is out of date because the exams changed. Calculate and save new plan.' }));
  }
  const sessions = plan.sessions || [];
  if (!sessions.length) {
    box.append(el('div', { class: 'note ok', id: 'planDone' }, el('b', { text: '0 sessions. ' }), 'The saved plan has nothing left to schedule for these exams.'));
    return;
  }
  const r = {
    ok: true,
    rows: sessions.map(s => ({
      n: s.n,
      date: s.date,
      practiced: (s.items || []).filter(it => it.type === 'skill').map(it => it.id),
      challenges: (s.items || []).filter(it => it.type === 'challenge').map(it => ({ id: it.id, from: it.from, to: (it.from || 0) + 1 })),
      minutes: s.minutes || 0,
      cumulative: s.cumulative || 0,
      tiers: s.tiers || plan.startCounts || [0, 0, 0, 0, 0]
    })),
    sessions: sessions.length,
    totalMinutes: plan.totals && plan.totals.totalMinutes != null ? plan.totals.totalMinutes : sessions.reduce((a, s) => a + (s.minutes || 0), 0),
    practiceCount: plan.totals && plan.totals.practiceCount != null ? plan.totals.practiceCount : sessions.reduce((a, s) => a + (s.items || []).filter(it => it.type === 'skill').length, 0),
    challengeCount: plan.totals && plan.totals.challengeCount != null ? plan.totals.challengeCount : sessions.reduce((a, s) => a + (s.items || []).filter(it => it.type === 'challenge').length, 0),
    practiceMin: plan.practiceMin != null ? plan.practiceMin : planEstimates().practice.used,
    challengeMin: plan.challengeMin != null ? plan.challengeMin : planEstimates().challenge.used,
    startCounts: plan.startCounts || [0, 0, 0, 0, 0],
    scope: plan.scope || (plan.startCounts ? plan.startCounts.reduce((a, n) => a + n, 0) : 1) || 1,
    extras: plan.extras || [],
    critical: { chain: [] }
  };
  const extraSet = new Set(r.extras || []);
  const outsideMode = savedOutsideMode(plan);
  // extras.length is not a leftover count: some of those skills are already past Level 2.
  const level2Outside = outsideMode === 'level2' && typeof plan.outsideLevel2 === 'number' && plan.outsideLevel2 >= 0
    ? plan.outsideLevel2
    : 0;
  const level2Note = outsideLevel2Note(level2Outside);
  const included = outsideMode === 'master' ? 'included to Mastered' : 'included to Level 2';
  if (outsideMode === 'ignore') {
    box.append(el('div', { class: 'note info', id: 'planIgnoredOutside', text: 'Outside prerequisites are not in this plan. Exam skills are scheduled as if those prerequisites are already known.' }));
  } else if (r.extras.length) {
    box.append(el('div', { class: 'note info', id: 'planExtras' },
      el('b', { text: 'Prerequisites outside the exams: ' }),
      `${r.extras.length} skill${r.extras.length === 1 ? '' : 's'} ${r.extras.length === 1 ? 'is' : 'are'} ${included} so an exam skill can become ready: ${r.extras.map(id => byId[id] ? byId[id].name : id).join(', ')}.`));
  }
  box.append(el('p', { class: 'pintro', id: 'planLockedNote', text: 'These graphs are the saved plan. They stay put until you calculate again.' }));
  box.append(el('div', { class: 'pcards', id: 'planCards' },
    el('div', { class: 'pc' }, el('div', { class: 'pn', id: 'planSessions', text: r.sessions }), el('div', { class: 'pl', text: r.sessions === 1 ? 'learning session' : 'learning sessions' })),
    el('div', { class: 'pc' }, el('div', { class: 'pn', id: 'planTotal', text: fmtMin(r.totalMinutes) }), el('div', { class: 'pl', text: 'total study time' })),
    el('div', { class: 'pc' }, el('div', { class: 'pn sm', id: 'planWork', text: `${r.practiceCount} + ${r.challengeCount}` }), el('div', { class: 'pl', text: 'practice quizzes + mastery challenges' }))));
  const current = currentPlanSession(plan);
  const currentN = current && current.n != null ? current.n : null;
  const currentBlock = currentPlanBlock(plan);
  box.append(el('h3', { class: 'ph', text: 'Minutes per session' }), minuteChart(r, currentN),
    el('div', { class: 'lgd' }, el('span', {}, el('i', { style: 'background:#7c6cff' }), 'new-skill practice'), el('span', {}, el('i', { style: 'background:#ff9f43' }), 'mastery challenges'), el('span', {}, el('i', { style: 'background:#c2542f;height:3px;border-radius:2px' }), 'cumulative total (right axis)')));
  box.append(el('h3', { class: 'ph', text: 'Skills at each tier after each session' }), tierChart(r, level2Note, currentN),
    level2Note ? el('p', { class: 'kv', id: 'planTierNote', text: level2Note }) : null,
    el('div', { class: 'lgd' }, TIERS.map((n, t) => el('span', {}, el('i', { style: `background:${TIER_COL[t]}` }), n))));
  box.append(el('h3', { class: 'ph', text: 'Session by session' }));
  const tb = el('table', { class: 'ptab', id: 'planTable' }, el('thead', {}, el('tr', {}, ['#', 'Date', 'New skills practiced', 'Challenges', 'Session', 'Total so far', 'Tiers after (Unp · Pra · L1 · L2 · Mas)'].map(h => el('th', { text: h })))));
  const body = el('tbody');
  const fmtSkillName = id => (byId[id] ? byId[id].name : id) + (extraSet.has(id) ? ' ★' : '');
  const blocks = planBlocks(plan);
  blocks.forEach((block, blockIndex) => {
    const session = block.session;
    const practiced = (block.items || []).filter(it => it.type === 'skill').map(it => it.id);
    const challenges = (block.items || []).filter(it => it.type === 'challenge').map(it => ({ id: it.id, from: it.from, to: (it.from || 0) + 1 }));
    const minutes = block.part ? (block.part.minutes || 0) : (session.minutes || 0);
    const tiers = session.tiers || plan.startCounts || [0, 0, 0, 0, 0];
    const openKey = block.part ? block.id : session.n;
    const open = planState.open === openKey;
    const here = !!(currentBlock && currentBlock.id === block.id);
    const last = blockIndex === blocks.length - 1;
    const sums = tiers.map((v, t) => v ? el('span', { style: `flex:${v};background:${TIER_COL[t]}`, title: `${v} at ${TIERS[t]}` }) : null);
    const rowProps = { class: 'prow' + (open ? ' open' : '') + (here ? ' plan-next' : ''), 'data-n': session.n, 'data-label': block.label, tabindex: '0', role: 'button', 'aria-expanded': String(open), title: 'Click to list the skills', onclick: () => { planState.open = planState.open === openKey ? null : openKey; planResults(box) }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } } };
    if (block.part) rowProps['data-part'] = String(block.part.n);
    if (here) rowProps['aria-current'] = 'step';
    const nameCell = block.part
      ? el('td', { class: 'plan-label' }, el('span', { class: 'plan-part-label', text: block.label }), here ? el('span', { class: 'plan-next-label', text: 'Up next' }) : null)
      : el('td', {}, String(session.n), here ? el('span', { class: 'plan-next-label', text: 'Up next' }) : null);
    body.append(el('tr', rowProps,
      nameCell, el('td', { text: formatExamDate(block.date) }), el('td', { text: practiced.length ? String(practiced.length) : '–' }), el('td', { text: challenges.length ? String(challenges.length) : '–' }), el('td', { text: fmtMin(minutes) }), el('td', { text: fmtMin(session.cumulative || 0) }),
      el('td', {}, el('div', { class: 'mini' }, sums), el('span', { class: 'mt', text: tiers.join(' · ') }),
        last && level2Note ? el('div', { class: 'kv', id: 'planLastTierNote', text: level2Note }) : null)));
    if (open) {
      body.append(el('tr', { class: 'pdet' }, el('td', { colspan: 7 },
        practiced.length ? el('div', {}, el('b', { text: 'Practice (Round 1): ' }), practiced.map(fmtSkillName).join('; ')) : null,
        challenges.length ? el('div', {}, el('b', { text: 'Mastery challenges: ' }), challenges.map(c => `${fmtSkillName(c.id)} (${TIERS[c.from]} → ${TIERS[c.to]})`).join('; ')) : null,
        r.extras.length && (practiced.some(id => extraSet.has(id)) || challenges.some(c => extraSet.has(c.id))) ? el('div', { class: 'kv', style: 'margin-top:4px;font-size:11px' }, '★ = prerequisite outside the exams, ' + included) : null)));
    }
  });
  tb.append(body); box.append(el('div', { class: 'ptabwrap' }, tb));
}
function scrollPlanCurrent() {
  const row = document.querySelector('#planTable tr[aria-current="step"]');
  if (!row) return;
  const wrap = row.closest('.ptabwrap');
  if (wrap) {
    const header = wrap.querySelector('thead');
    const headerH = header ? header.getBoundingClientRect().height : 0;
    const rowRect = row.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    if (rowRect.top < wrapRect.top + headerH) wrap.scrollTop -= wrapRect.top + headerH - rowRect.top;
    else if (rowRect.bottom > wrapRect.bottom) wrap.scrollTop += rowRect.bottom - wrapRect.bottom;
  }
  const modal = $('modal');
  if (!modal) return;
  const rowRect = row.getBoundingClientRect();
  const modalRect = modal.getBoundingClientRect();
  if (rowRect.top < modalRect.top) modal.scrollTop -= modalRect.top - rowRect.top;
  else if (rowRect.bottom > modalRect.bottom) modal.scrollTop += rowRect.bottom - modalRect.bottom;
}

function estimateCaption(k, label) {
  const e = planEstimates()[k], m = e.measured;
  const unit = k === 'practice' ? 'new-skill practice quiz' : 'mastery challenge';
  if (e.overridden) return `Using your typed value: ${e.used} min per ${unit}. (${m.source === 'measured' ? `Your measured average is ${m.minutes} min from ${m.n} sample${m.n === 1 ? '' : 's'}` : `No measured average yet — ${m.n} of ${m.need} timed quizzes so far, default ${Sim.DEFAULT_MIN} min`}.)`;
  if (m.source === 'measured') return `Using your average: ${m.minutes} min per ${unit} (${m.n} samples).`;
  return `Using default ${Sim.DEFAULT_MIN} min per ${unit}. Your own average replaces it after ${m.need} timed quizzes (${m.n} so far).`;
}

function openPlan(opts) {
  const body = el('div', { id: 'planBody' });
  const results = el('div', { id: 'planResults' });
  const refreshNotes = () => {
    $('estNoteP').textContent = estimateCaption('practice'); $('estNoteC').textContent = estimateCaption('challenge');
    $('estResetP').hidden = !timing.override.practice; $('estResetC').hidden = !timing.override.challenge;
  };
  body.append(el('section', { id: 'planExams', 'aria-labelledby': 'planExamsHead' },
    el('h3', { class: 'ph', id: 'planExamsHead', text: 'Exam dates' }),
    el('p', { class: 'pintro', id: 'planExamNote', text: 'Add every exam you are studying for. Calculate and save new plan runs each upcoming exam on its own. A session longer than an hour is split into parts at skill boundaries, and those parts are spread across the days before the exam. It then interleaves the exams by date. A saved plan is not split again when time estimates change. A skill needed by two exams is scheduled once. The graphs below stay on the saved plan until you calculate again. Highlighted courses do not change this plan.' }),
    el('div', { id: 'planExamList' }),
    el('button', { type: 'button', class: 'btn', id: 'planAddExam', 'aria-controls': 'planExamEditor', 'aria-expanded': 'false', onclick: () => showExamEditor(null) }, 'Add exam date'),
    el('div', { id: 'planExamEditor', hidden: true })));
  const outsideNow = outsidePrereqsNow();
  const outsideSel = el('select', {
    id: 'planOutside',
    style: 'max-width:100%;width:100%',
    'aria-label': 'What do you want to do with prerequisite skills outside of the courses?'
  });
  [
    ['ignore', 'Ignore them and start from this course.'],
    ['level2', 'Get them all to level 2 before moving on'],
    ['master', 'Master everything leading up to the course skills.']
  ].forEach(([value, text]) => {
    const opt = el('option', { value, text });
    if (value === outsideNow) opt.selected = true;
    outsideSel.append(opt);
  });
  outsideSel.onchange = () => setOutsidePrereqs(outsideSel.value);
  body.append(el('div', { class: 'est', id: 'planOutsideWrap', style: 'margin:2px 0 10px' },
    el('label', { for: 'planOutside', text: 'What do you want to do with prerequisite skills outside of the courses?' }),
    outsideSel));
  body.append(el('button', {
    type: 'button', class: 'btn primary', id: 'planSavePlan',
    onclick: () => calculateAndSavePlan()
  }, 'Calculate and save new plan'));
  body.append(results);
  const mkInp = (k, idIn, idNote, idReset, label) => {
    const inp = el('input', { type: 'number', id: idIn, min: '0.5', max: '600', step: '0.5', 'aria-label': label });
    const e = planEstimates()[k]; inp.value = String(e.used);
    inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (isFinite(v) && v > 0 && v <= 600) { timing.override[k] = v; saveTiming(); refreshNotes(); planResults(results); renderPlanBadge() } });
    const reset = el('button', { class: 'btn small', id: idReset, type: 'button', onclick: () => { timing.override[k] = null; saveTiming(); inp.value = String(planEstimates()[k].used); refreshNotes(); planResults(results); renderPlanBadge() } }, 'Use my average / default');
    return el('div', { class: 'est' }, el('label', { for: idIn, text: label }), el('div', { class: 'er' }, inp, el('span', { text: 'min' }), reset), el('div', { class: 'kv', id: idNote, style: 'margin:2px 0 0' }));
  };
  body.append(el('div', { class: 'ests' }, mkInp('practice', 'estPractice', 'estNoteP', 'estResetP', 'Minutes for the next plan: new-skill practice quiz'), mkInp('challenge', 'estChallenge', 'estNoteC', 'estResetC', 'Minutes for the next plan: mastery challenge')));
  openModal({ title: 'Plan', body, actions: [{ label: 'Close', kind: 'primary' }], wide: true });
  refreshNotes();
  planResults(results);
  refreshPlanExams();
  scrollPlanCurrent();
  if (opts && Object.prototype.hasOwnProperty.call(opts, 'exam')) showExamEditor(opts.exam);
}

/* ====================== export / import / reset ====================== */
function exportProgress() {
  const out = {
    version: 1, app: 'skillgrove', exportedAt: new Date().toISOString(),
    skills: progress.skills,
    todo: Array.isArray(progress.todo) ? progress.todo : [],
    scope: progress.scope || { v: 2, all: true },
    exams: examsNow(),
    timing: { practice: timing.practice, challenge: timing.challenge }
  };
  if (knownOutsidePrereqs(progress.outsidePrereqs)) out.outsidePrereqs = progress.outsidePrereqs;
  if (knownNightMode(progress.nightMode)) out.nightMode = progress.nightMode;
  if (knownSavedUniversity()) out.university = knownSavedUniversity();
  if (knownMusicOn(progress.musicOn) != null) out.musicOn = progress.musicOn;
  if (knownGroupCourses(progress.groupCourses) != null) out.groupCourses = progress.groupCourses;
  if (knownPlayableOnly(progress.playableOnly) != null) out.playableOnly = progress.playableOnly;
  if (knownMusicVolume(progress.musicVolume) != null) out.musicVolume = knownMusicVolume(progress.musicVolume);
  if (progress.savedPlan) out.savedPlan = progress.savedPlan;
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `skill-tree-progress-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 500);
  toast('Progress exported.');
}

function importFile(file) {
  const r = new FileReader();
  r.onerror = () => toast('Could not read that file.');
  r.onload = () => {
    let raw; try { raw = JSON.parse(r.result) } catch (e) { openModal({ title: 'Import failed', body: el('p', { id: 'impErr', text: "That file isn't valid JSON." }), actions: [{ label: 'OK' }] }); return }
    const normalized = normalizeProgress(raw);
    if (!normalized) { openModal({ title: 'Import failed', body: el('p', { id: 'impErr', text: "That doesn't look like a progress file from Elytraflight's Skill Tree (expected version 1 with a \"skills\" object)." }), actions: [{ label: 'OK' }] }); return }
    const p = applyRetirement(normalized).progress;
    if (!Array.isArray(p.todo)) p.todo = Array.isArray(normalized.todo) ? normalized.todo : [];
    if (raw.savedAt == null && raw.exportedAt) {
      const t = Date.parse(raw.exportedAt);
      if (Number.isFinite(t)) p.savedAt = t;
    }
    const ids = Object.keys(p.skills), known = ids.filter(i => byId[i]), unknown = ids.length - known.length;
    const impT = (raw.timing && typeof raw.timing === 'object') ? Sim.normalizeTiming(raw.timing) : null;
    const nT = impT ? impT.practice.length + impT.challenge.length : 0;
    const body = el('div', {}, el('p', { text: `The file has progress for ${known.length} skill${known.length === 1 ? '' : 's'}` + (unknown ? ` (${unknown} unknown skill id${unknown > 1 ? 's' : ''} will be kept but not shown)` : '') + (nT ? ` and ${nT} quiz-timing sample${nT === 1 ? '' : 's'}` : '') + '.' }),
      el('p', {}, el('b', { text: 'Merge' }), ' keeps the higher tier and latest practice time for each skill. ', el('b', { text: 'Replace' }), " discards what's on this device."));
    openModal({
      title: 'Import progress', body, actions: [{ label: 'Cancel' },
      { label: 'Replace', kind: 'danger', id: 'impReplace', onClick: () => {
        progress = p;
        if (!Array.isArray(progress.todo)) progress.todo = [];
        if (progress.scope && window.SkillgroveMigrate) {
          const norm = window.SkillgroveMigrate.normalizeScope(progress.scope);
          if (norm) { progress.scope = norm; applyScopeValue(norm); }
        }
        if (impT) { timing.practice = impT.practice; timing.challenge = impT.challenge; saveTiming() }
        afterImport('Progress replaced.');
      } },
      {
        label: 'Merge', kind: 'primary', id: 'impMerge', onClick: () => {
          const merged = window.SkillgroveMigrate.mergeProgress(progress, p);
          progress.skills = merged.skills;
          if (Array.isArray(merged.todo)) progress.todo = merged.todo;
          if (Array.isArray(merged.exams)) progress.exams = merged.exams;
          else delete progress.exams;
          if (merged.savedPlan) progress.savedPlan = merged.savedPlan;
          else delete progress.savedPlan;
          if (merged.outsidePrereqs) progress.outsidePrereqs = merged.outsidePrereqs;
          else delete progress.outsidePrereqs;
          if (merged.nightMode) progress.nightMode = merged.nightMode;
          else delete progress.nightMode;
          if (merged.university) progress.university = merged.university;
          else delete progress.university;
          if (merged.musicOn === true || merged.musicOn === false) progress.musicOn = merged.musicOn;
          else delete progress.musicOn;
          if (merged.groupCourses === true || merged.groupCourses === false) progress.groupCourses = merged.groupCourses;
          else delete progress.groupCourses;
          if (merged.playableOnly === true || merged.playableOnly === false) progress.playableOnly = merged.playableOnly;
          else delete progress.playableOnly;
          if (typeof merged.musicVolume === 'number') progress.musicVolume = merged.musicVolume;
          else delete progress.musicVolume;
          if (merged.scope) {
            progress.scope = merged.scope;
            applyScopeValue(merged.scope);
          }
          if (impT) { timing.practice = Sim.mergeSamples(timing.practice, impT.practice); timing.challenge = Sim.mergeSamples(timing.challenge, impT.challenge); saveTiming() }
          afterImport('Progress merged.');
        }
      }]
    });
  };
  r.readAsText(file);
}

function afterImport(msg) {
  saveProgress();
  applyPlayablePref();
  syncPlayableControl();
  syncNightControl();
  syncMusicControls();
  applyMusicTransport(false);
  const outside = knownOutsidePrereqs(progress.outsidePrereqs);
  if (outside) writeOutsideMirror(outside);
  else if (storageOK) {
    try { localStorage.removeItem(OUTSIDE_KEY); } catch (e) { }
  }
  if (maybeMigrateVersions()) savePlanScope();
  if (progress.scope) {
    try { localStorage.setItem(PLAN_SCOPE_KEY, JSON.stringify(scopePayloadFromSelection())); } catch (e) { }
    writeFocusUrl();
  }
  if (world) { computeLayouts(); updateBlobsDOM(); legendBuild(); applySavedLayout(false); }
  rebuildGridIfReady();
  refreshAll();
  syncFocusPrompt();
  // The import button's click is still bubbling. Opening the checklist in this
  // turn lets the outside-click listener close it again, which hides the prompt.
  if (selectedBoxes.size === 0) {
    setTimeout(() => {
      if (selectedBoxes.size !== 0) return;
      scopePanelOpen = true;
      syncScopePicker();
    }, 0);
  }
  if (selected) renderPanel();
  toast(msg);
}

function resetProgress() {
  openModal({
    title: 'Reset all progress?', body: el('p', { text: 'This erases every tier and any exam dates on this device. Tip: Export first if you might want them back.' }),
    actions: [{ label: 'Cancel' }, { label: 'Export first', onClick: exportProgress }, { label: 'Reset everything', kind: 'danger', id: 'confirmReset', onClick: () => {
      const scope = progress.scope;
      const outsidePrereqs = knownOutsidePrereqs(progress.outsidePrereqs);
      const nightMode = knownNightMode(progress.nightMode);
      const university = knownSavedUniversity();
      const musicOn = knownMusicOn(progress.musicOn);
      const musicVol = knownMusicVolume(progress.musicVolume);
      const groupCourses = knownGroupCourses(progress.groupCourses);
      const playableOnly = knownPlayableOnly(progress.playableOnly);
      progress = { version: 1, skills: {}, todo: [] };
      if (scope) progress.scope = scope;
      if (outsidePrereqs) progress.outsidePrereqs = outsidePrereqs;
      if (nightMode) progress.nightMode = nightMode;
      if (university) progress.university = university;
      if (musicOn != null) progress.musicOn = musicOn;
      if (musicVol != null) progress.musicVolume = musicVol;
      if (groupCourses != null) progress.groupCourses = groupCourses;
      if (playableOnly != null) progress.playableOnly = playableOnly;
      applyPlayablePref();
      syncPlayableControl();
      saveProgress(); legendBuild(); rebuildGridIfReady(); refreshAll(); if (selected) renderPanel(); toast('Progress reset.');
    } }]
  });
}

/* ====================== to-do list ====================== */
/* Marks follow the five tiers: 0 Unpracticed, P Practiced, 1 Level 1, 2 Level 2, crown Mastered.
   A line shows the step up from the skill's current tier. `from` is that tier when the line
   was added (older lines pick up the current tier). The line leaves once the skill climbs past it. */
let todoCollapsed = !!(window.matchMedia && matchMedia('(max-width: 720px)').matches);
let todoEditing = false;
let todoDrag = null;
const TIER_MARK = ['0', 'P', '1', '2'];

function todoStartLevel(item) {
  const n = item && item.from;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 4) return null;
  return n;
}
function settleTodos() {
  if (!Array.isArray(progress.todo) || !byId) return false;
  let changed = false;
  const next = [];
  for (const it of progress.todo) {
    if (!it || !byId[it.id]) { next.push(it); continue; }
    let from = todoStartLevel(it);
    if (from == null) { from = tierOf(it.id); it.from = from; changed = true; }
    if (tierOf(it.id) > from) { changed = true; continue; }
    next.push(it);
  }
  if (!changed) return false;
  progress.todo = next;
  saveProgress();
  if (panelOpen()) renderPanel();
  return true;
}
function todoTransition(id) {
  const tier = byId[id] ? tierOf(id) : 0;
  if (tier >= 4) return { mark: '👑', label: 'Mastered', crownOnly: true };
  const from = TIER_MARK[tier];
  const toCrown = tier === 3;
  const to = toCrown ? '👑' : TIER_MARK[tier + 1];
  const labels = ['unpracticed to practiced', 'practiced to level 1', 'level 1 to level 2', 'level 2 to mastered'];
  return { mark: from + ' → ' + to, label: labels[tier], from, to, toCrown };
}
function todoMarkNode(tr) {
  const mark = el('span', {
    class: 'todo-mark' + (tr.crownOnly || tr.toCrown ? ' crown' : ''),
    'aria-hidden': 'true',
    'data-mark': tr.mark
  });
  mark.append(document.createTextNode(tr.crownOnly ? '👑' : (tr.from + (tr.toCrown ? ' → 👑' : ' → ' + tr.to))));
  return mark;
}
function nextTodoType(id) {
  if (!byId[id]) return null;
  const t = tierOf(id);
  if (t <= 0) return 'skill';
  if (t >= 4 || !roundQsCount(id, t + 1)) return null;
  return 'challenge';
}

function todoList() {
  return (Array.isArray(progress.todo) ? progress.todo : []).map(it => {
    const out = { type: it.type, id: it.id };
    const from = todoStartLevel(it);
    if (from != null) out.from = from;
    if (it && it.source === 'plan') out.source = 'plan';
    return out;
  });
}
function todoHas(type, id) {
  return Array.isArray(progress.todo) && progress.todo.some(it => it.type === type && it.id === id);
}
function addTodo(type, id) {
  if (!byId[id] || (type !== 'skill' && type !== 'challenge') || todoHas(type, id)) return false;
  if (!Array.isArray(progress.todo)) progress.todo = [];
  progress.todo.push({ type, id, from: tierOf(id) });
  saveProgress();
  renderTodo();
  if (panelOpen()) renderPanel();
  const quizBtn = $('addTodoQuiz');
  if (quizBtn && type === 'challenge' && quiz && quiz.id === id) {
    quizBtn.disabled = true;
    quizBtn.textContent = 'On to-do list';
  }
  toast('Added to your to-do list.');
  return true;
}
function removeTodo(type, id) {
  if (!Array.isArray(progress.todo)) return false;
  const next = progress.todo.filter(it => !(it.type === type && it.id === id));
  if (next.length === progress.todo.length) return false;
  progress.todo = next;
  saveProgress();
  renderTodo();
  if (panelOpen()) renderPanel();
  return true;
}
function moveTodo(from, to) {
  if (!Array.isArray(progress.todo)) return false;
  if (from === to || from < 0 || to < 0 || from >= progress.todo.length || to >= progress.todo.length) return false;
  const next = progress.todo.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  progress.todo = next;
  saveProgress();
  renderTodo();
  return true;
}
function openTodoItem(item) {
  if (!item || !byId[item.id]) { toast('That item is no longer in the tree.'); return; }
  if (quizOpen && quiz && !quiz.result) {
    selectSkill(item.id, true);
    toast('Finish or leave the current quiz first.');
    return;
  }
  if (quizOpen) closeQuizUI();
  selectSkill(item.id, true);
}
/* Queue the next incomplete part of a split session, or, for a session with
   no parts, the earliest incomplete session that is not already fully on the
   to-do list. A second click does not pull the following part. Course
   highlights are not a fallback. */
function queueNextSession() {
  const plan = savedPlanNow();
  if (!plan) {
    toast('Add an exam, then calculate and save a plan.');
    return 0;
  }
  const blocks = planBlocks(plan);
  let pending = null;
  for (const block of blocks) {
    if (blockComplete(block)) continue;
    const left = (block.items || []).filter(planItemPending);
    if (block.part) {
      pending = left;
      break;
    }
    if (!left.length || left.every(it => todoHas(it.type, it.id))) continue;
    pending = left;
    break;
  }
  if (!pending || !pending.length) {
    const anyLeft = blocks.some(block => !blockComplete(block));
    toast(anyLeft ? 'Those items are already on your to-do list.' : 'Nothing left to queue in this learning plan.');
    return 0;
  }
  const items = pending.filter(it => byId[it.id]).map(it => ({ type: it.type, id: it.id, from: it.from, source: 'plan' }));
  if (!items.length) {
    toast('Nothing left to queue in this learning plan.');
    return 0;
  }
  const before = window.SkillgroveMigrate.appendTodo(progress.todo, []).todo;
  const res = window.SkillgroveMigrate.appendTodo(progress.todo, items);
  if (JSON.stringify(before) !== JSON.stringify(res.todo)) {
    progress.todo = res.todo;
    saveProgress();
    renderTodo();
    if (panelOpen()) renderPanel();
  }
  if (!res.added) {
    toast('Those items are already on your to-do list.');
    return 0;
  }
  const noun = res.added === 1 ? 'item' : 'items';
  toast('Added ' + res.added + ' ' + noun + ' from the exam plan.');
  return res.added;
}
function todoAddButton(type, id, opts) {
  opts = opts || {};
  const on = todoHas(type, id);
  const label = opts.compact
    ? (on ? (opts.id === 'addTodoQuiz' ? 'On to-do list' : 'Added') : (opts.queue ? 'Add' : 'Add to to-do list'))
    : (on ? 'Already on your to-do list' : 'Add to to-do list');
  const props = {
    type: 'button',
    class: 'btn todo-add' + (opts.compact ? ' small' : ''),
    disabled: on,
    title: label,
    onclick: e => {
      if (!addTodo(type, id)) return;
      if (opts.compact && e.currentTarget) { e.currentTarget.disabled = true; e.currentTarget.textContent = opts.id === 'addTodoQuiz' ? 'On to-do list' : 'Added'; }
    }
  };
  if (!opts.compact) props.id = 'addTodoSkill';
  else if (opts.id) props.id = opts.id;
  if (!opts.compact) props.style = 'width:100%;justify-content:center;margin-top:8px';
  return el('button', props, label);
}
function bindTodoGrip(grip, from) {
  grip.addEventListener('pointerdown', e => {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const line = grip.closest('.todo-line');
    if (line) line.classList.add('dragging');
    todoDrag = { from, over: from };
    const move = ev => {
      const lines = [...document.querySelectorAll('#todoPaper .todo-line')];
      let over = lines.length;
      for (let i = 0; i < lines.length; i++) {
        const r = lines[i].getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) { over = i; break; }
      }
      todoDrag.over = over;
      lines.forEach((ln, i) => ln.classList.toggle('drop-target', i === over));
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      const over = todoDrag ? todoDrag.over : from;
      todoDrag = null;
      let to = over;
      if (from < to) to -= 1;
      to = Math.max(0, Math.min(to, (progress.todo || []).length - 1));
      if (to !== from) moveTodo(from, to);
      else if (line) line.classList.remove('dragging');
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}
/* Exam dates stay on progress.exams and are edited in the plan. Notebook cards
   (#todoExams) are a read-only summary that opens the plan. They are computed,
   not written into the to-do list, so a focus change cannot clear them. */
function newExamId() {
  return 'ex-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function examsNow() {
  const Mig = window.SkillgroveMigrate;
  const list = Mig && Mig.normalizeExams ? Mig.normalizeExams(progress.exams) : null;
  return list || [];
}
function saveExam(exam) {
  const list = examsNow();
  const i = list.findIndex(e => e.id === exam.id);
  if (i >= 0) list[i] = exam;
  else list.push(exam);
  progress.exams = list;
  saveProgress();
  renderTodo();
  refreshPlanExams();
  if ($('planResults')) planResults($('planResults'));
}
function addExamRecord(spec) {
  const exam = window.SkillgroveMigrate.normalizeExam(Object.assign({ id: newExamId() }, spec || {}));
  if (!exam) return null;
  saveExam(exam);
  return exam.id;
}
function updateExamRecord(id, spec) {
  const cur = examsNow().find(e => e.id === id);
  if (!cur) return false;
  const exam = window.SkillgroveMigrate.normalizeExam(Object.assign({}, cur, spec || {}, { id }));
  if (!exam) return false;
  saveExam(exam);
  return true;
}
function removeExam(id) {
  const next = examsNow().filter(e => e.id !== id);
  if (next.length === examsNow().length) return false;
  progress.exams = next;
  saveProgress();
  const editor = $('planExamEditor');
  if (editor && editor.dataset.examId === id) hideExamEditor();
  renderTodo();
  refreshPlanExams();
  if ($('planResults')) planResults($('planResults'));
  toast('Exam date removed.');
  return true;
}
function examTitle(exam) {
  if (exam.label) return exam.label;
  if (exam.box) {
    const box = boxById[exam.box];
    return (box && box.title) || exam.box;
  }
  const n = (exam.skills || []).length;
  return n === 1 ? '1 skill' : n + ' skills';
}
function formatExamDate(iso) {
  const dt = Sim.parseISODate(iso);
  if (!dt) return iso || '';
  const opts = { month: 'short', day: 'numeric' };
  if (dt.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString([], opts);
}
function soonIdSet() {
  const out = new Set();
  skills.forEach(s => { if (!isPlayable(s.id)) out.add(s.id); });
  return out;
}
function graphForSkillIds(targetIds) {
  const ids = (targetIds || []).filter(id => byId[id] && isPlayable(id));
  return Sim.planSkillGraph(ids, planLookup(), outsidePrereqsNow());
}
function examPlan(exam) {
  if (exam.box) {
    if (!boxById[exam.box]) return { ok: true, rows: [], sessions: 0, missing: true, extras: [] };
    const result = runPlan(false, exam.box);
    result.missing = false;
    return result;
  }
  const ids = (exam.skills || []).filter(id => byId[id] && isPlayable(id));
  const g = graphForSkillIds(ids);
  const start = {};
  g.ids.forEach(id => { start[id] = tierOf(id); });
  const result = Sim.simulate(g, start, simulateOpts(g));
  result.extras = g.extras || [];
  result.missing = false;
  return result;
}
function dedupeTodoItems(items) {
  const seen = new Set();
  const out = [];
  items.forEach(it => {
    const key = it.type + '\0' + it.id;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(it);
  });
  return out;
}
function examView(exam, today) {
  today = today || Sim.localISODate(new Date());
  const plan = examPlan(exam);
  const rows = (plan && plan.rows) || [];
  const dayCount = Sim.studyDayCount(today, exam.date);
  const count = Sim.examCountdown(today, exam.date);
  const lastMap = {};
  skills.forEach(s => { lastMap[s.id] = lastOf(s.id) || 0; });
  const soon = soonIdSet();
  const itemsFor = indexes => {
    const items = [];
    indexes.forEach(i => {
      const raw = window.SkillgroveMigrate.sessionTodoItems(rows[i], soon);
      Sim.orderSessionItems(raw, lastMap).forEach(it => { if (byId[it.id]) items.push(it); });
    });
    return dedupeTodoItems(items);
  };
  const todayItems = dayCount ? itemsFor(Sim.sessionsOnDay(rows.length, dayCount, 0)) : [];
  const nextDay = Sim.nextSessionDay(rows.length, dayCount, 0);
  let next = null;
  if (nextDay > 0) {
    const nextItems = itemsFor(Sim.sessionsOnDay(rows.length, dayCount, nextDay));
    if (nextItems.length) next = { date: Sim.addISODays(today, nextDay), items: nextItems };
  }
  return {
    id: exam.id,
    label: examTitle(exam),
    date: exam.date,
    box: exam.box || null,
    countdown: count.text,
    days: count.days,
    sessions: rows.length,
    today: todayItems,
    next,
    missing: !!(plan && plan.missing),
    ok: !!(plan && plan.ok)
  };
}
function examSessionsLeft(examId) {
  const plan = savedPlanNow();
  if (!plan) return null;
  const known = (plan.exams || []).some(e => e.id === examId);
  const mine = plan.sessions.filter(s => s.examId === examId);
  if (!known && !mine.length) return null;
  return mine.filter(s => !sessionComplete(s)).length;
}
function renderExamCard(exam, opts) {
  opts = opts || {};
  const today = Sim.localISODate(new Date());
  const count = Sim.examCountdown(today, exam.date);
  const label = examTitle(exam);
  const card = el('div', { class: 'todo-exam', 'data-exam': exam.id, 'data-days': String(count.days) });
  const nameEl = el('span', { class: 'todo-exam-name', text: label, title: label });
  const countEl = el('span', { class: 'todo-exam-count', text: count.text });
  if (opts.summary) {
    card.append(el('button', {
      type: 'button',
      class: 'todo-exam-open',
      'aria-label': label + ', ' + count.text + '. Open the plan',
      onclick: () => openPlan()
    }, nameEl, countEl));
  } else {
    card.append(el('div', { class: 'todo-exam-top' }, nameEl, countEl));
  }
  const when = formatExamDate(exam.date);
  const leftN = examSessionsLeft(exam.id);
  let left = 'no saved plan';
  if (leftN != null) left = leftN ? leftN + ' session' + (leftN === 1 ? '' : 's') + ' left' : 'nothing left';
  card.append(el('div', { class: 'todo-exam-meta', text: (when ? when + ' · ' : '') + left }));
  if (!opts.summary) {
    card.append(el('div', { class: 'todo-exam-actions' },
      el('button', { type: 'button', class: 'todo-exam-edit', onclick: () => showExamEditor(exam) }, 'Edit'),
      el('button', { type: 'button', class: 'todo-exam-remove', 'aria-label': 'Remove ' + label, onclick: () => removeExam(exam.id) }, 'Remove')));
  }
  return card;
}
function refreshPlanExams() {
  const list = $('planExamList');
  if (!list) return;
  list.innerHTML = '';
  const exams = examsNow();
  if (!exams.length) {
    list.append(el('p', { class: 'kv', id: 'planExamEmpty', text: 'No exam dates yet.' }));
    return;
  }
  exams.forEach(exam => list.append(renderExamCard(exam)));
}
function syncExamEditorOpen() {
  const btn = $('planAddExam');
  const editor = $('planExamEditor');
  if (btn && editor) btn.setAttribute('aria-expanded', editor.hidden ? 'false' : 'true');
}
function hideExamEditor() {
  const editor = $('planExamEditor');
  if (!editor) return;
  editor.hidden = true;
  editor.innerHTML = '';
  delete editor.dataset.examId;
  syncExamEditorOpen();
}
function showExamEditor(existing) {
  if (!$('planExamEditor')) {
    openPlan({ exam: existing || null });
    return;
  }
  const id = existing ? existing.id : newExamId();
  const skillsMode = !!(existing && !existing.box && existing.skills && existing.skills.length);
  const boxWrap = el('label', { class: 'exam-field', id: 'examBoxWrap', hidden: skillsMode }, 'Course');
  const boxSel = el('select', { id: 'examBox', 'aria-label': 'Course' }, el('option', { value: '', text: 'Choose a course' }));
  const seenBox = new Set();
  topLevelBoxes().forEach(box => {
    seenBox.add(box.id);
    const opt = el('option', { value: box.id, text: box.title || box.id });
    if (existing && existing.box === box.id) opt.selected = true;
    boxSel.append(opt);
  });
  if (existing && existing.box && !seenBox.has(existing.box)) {
    const box = boxById[existing.box];
    const opt = el('option', { value: existing.box, text: (box && box.title) || existing.box, selected: true });
    boxSel.append(opt);
  }
  boxWrap.append(boxSel);
  const picked = new Set((existing && existing.skills) || []);
  const skillWrap = el('div', { id: 'examSkillsWrap', hidden: !skillsMode });
  const filter = el('input', { type: 'text', id: 'examSkillFilter', placeholder: 'Filter skills', 'aria-label': 'Filter skills' });
  const skillList = el('div', { class: 'exam-skills', id: 'examSkillList' });
  const rows = playable.slice().sort((a, b) => a.name.localeCompare(b.name));
  (existing && existing.skills || []).forEach(sid => {
    if (!rows.some(s => s.id === sid) && byId[sid]) rows.push(byId[sid]);
  });
  rows.forEach(s => {
    const input = el('input', { type: 'checkbox', value: s.id });
    if (picked.has(s.id)) input.checked = true;
    const lab = el('label', { 'data-name': s.name.toLowerCase() }, input, el('span', { text: s.name }));
    skillList.append(lab);
  });
  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    skillList.querySelectorAll('label').forEach(lab => {
      const on = lab.querySelector('input').checked;
      lab.hidden = !!(q && !on && (lab.dataset.name || '').indexOf(q) === -1);
    });
  });
  skillWrap.append(el('label', { class: 'exam-field', for: 'examSkillFilter', text: 'Skills' }), filter, skillList);
  const modeBox = el('input', { type: 'radio', name: 'examMode', id: 'examModeBox', value: 'box' });
  const modeSkills = el('input', { type: 'radio', name: 'examMode', id: 'examModeSkills', value: 'skills' });
  modeBox.checked = !skillsMode;
  modeSkills.checked = skillsMode;
  const syncMode = () => {
    const on = modeSkills.checked;
    boxWrap.hidden = on;
    skillWrap.hidden = !on;
  };
  modeBox.addEventListener('change', syncMode);
  modeSkills.addEventListener('change', syncMode);
  const err = el('p', { id: 'examError', class: 'auth-msg error', hidden: true });
  const save = el('button', { type: 'button', class: 'btn primary', id: 'examSave', onclick: () => commitExam(id) }, 'Save exam date');
  const cancel = el('button', { type: 'button', class: 'btn', id: 'examCancel', onclick: () => hideExamEditor() }, 'Cancel');
  const body = el('div', { class: 'exam-form' },
    el('p', { class: 'pintro', text: 'Pick a course, or the skills you want ready for the exam. Calculate and save new plan locks those sessions into the plan. The notebook keeps the countdown and how many saved sessions are left.' }),
    el('label', { class: 'exam-field', text: 'Name (optional)' }, el('input', { type: 'text', id: 'examLabel', maxlength: '80', value: (existing && existing.label) || '' })),
    el('div', { class: 'exam-modes', role: 'radiogroup', 'aria-label': 'What the exam covers' },
      el('label', {}, modeBox, 'A course'),
      el('label', {}, modeSkills, 'Chosen skills')),
    boxWrap,
    skillWrap,
    el('label', { class: 'exam-field', text: 'Exam date' }, el('input', { type: 'date', id: 'examDate', value: (existing && existing.date) || '', required: true })),
    err,
    el('div', { class: 'exam-actions' }, save, cancel));
  const host = $('planExamEditor');
  host.hidden = false;
  host.innerHTML = '';
  host.dataset.examId = id;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', existing ? 'Edit exam date' : 'Add exam date');
  host.append(body);
  syncExamEditorOpen();
  const name = $('examLabel');
  if (name) {
    name.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    name.focus();
  }
  host.scrollIntoView({ block: 'nearest' });
}
function commitExam(id) {
  const skillsMode = $('examModeSkills').checked;
  const spec = { id, date: $('examDate').value, label: $('examLabel').value };
  if (skillsMode) spec.skills = [...document.querySelectorAll('#examSkillList input:checked')].map(inp => inp.value);
  else spec.box = $('examBox').value;
  const exam = window.SkillgroveMigrate.normalizeExam(spec);
  const err = $('examError');
  if (!exam) {
    err.hidden = false;
    err.textContent = skillsMode ? 'Enter a date and pick at least one skill.' : 'Enter a date and pick a course.';
    return;
  }
  saveExam(exam);
  hideExamEditor();
  toast('Exam date saved.');
}
function renderTodo() {
  const host = $('todoBook');
  if (!host || !host.isConnected) return;
  settleTodos();
  host.classList.toggle('collapsed', todoCollapsed);
  const items = Array.isArray(progress.todo) ? progress.todo : [];
  host.innerHTML = '';
  const toggle = el('button', {
    type: 'button', class: 'todo-collapse', id: 'todoToggle',
    'aria-expanded': String(!todoCollapsed),
    'aria-controls': 'todoPaper',
    'aria-label': todoCollapsed ? 'Expand to-do list' : 'Collapse to-do list',
    onclick: () => { todoCollapsed = !todoCollapsed; renderTodo(); }
  }, todoCollapsed ? '▸' : '▾');
  const edit = el('button', {
    type: 'button', class: 'todo-edit', id: 'todoEdit',
    'aria-pressed': String(todoEditing),
    onclick: () => { todoEditing = !todoEditing; renderTodo(); }
  }, todoEditing ? 'Done' : 'Edit');
  const head = el('div', { class: 'todo-head' },
    toggle,
    el('span', { class: 'todo-title', text: 'To-do list' }),
    el('span', { class: 'todo-count', id: 'todoCount', text: String(items.length) }),
    edit);
  const spiral = el('div', { class: 'todo-spiral', 'aria-hidden': 'true' });
  for (let i = 0; i < 12; i++) spiral.append(el('i'));
  const paper = el('div', { class: 'todo-paper' + (todoEditing ? ' editing' : ''), id: 'todoPaper', role: 'list' });
  if (!items.length) paper.append(el('div', { class: 'todo-empty', text: 'Nothing here yet.' }));
  items.forEach((item, index) => {
    const skill = byId[item.id];
    const name = skill ? skill.name : item.id;
    const kind = item.type === 'challenge' ? 'Mastery challenge' : 'Skill';
    const tr = todoTransition(item.id);
    const line = el('div', {
      class: 'todo-line ' + (item.type === 'challenge' ? 'challenge' : 'skill'),
      role: 'listitem',
      'data-type': item.type,
      'data-id': item.id,
      'data-index': String(index)
    });
    if (todoEditing) {
      const grip = el('button', { type: 'button', class: 'todo-grip', 'aria-label': 'Drag to reorder ' + name, title: 'Drag to reorder' }, '⋮⋮');
      line.append(grip);
      bindTodoGrip(grip, index);
    }
    const hitKids = [todoMarkNode(tr), el('span', { class: 'todo-name', text: name })];
    if (item.source === 'plan') {
      hitKids.push(el('span', { class: 'todo-plan-tag' },
        el('span', { 'aria-hidden': 'true', text: 'Plan' }),
        el('span', { class: 'sr', text: 'From exam plan' })));
    }
    line.append(el('button', {
      type: 'button', class: 'todo-hit', title: kind + ': ' + name + ' · ' + tr.mark,
      'aria-label': name + ', ' + tr.label + (item.source === 'plan' ? ', from exam plan' : ''),
      onclick: () => { if (!todoEditing && !todoDrag) openTodoItem(item); }
    }, hitKids));
    if (todoEditing) {
      line.append(el('button', {
        type: 'button', class: 'todo-remove', 'aria-label': 'Remove ' + name,
        onclick: () => removeTodo(item.type, item.id)
      }, '×'));
    }
    paper.append(line);
  });
  const blanks = Math.max(0, 4 - Math.max(items.length, 1));
  for (let i = 0; i < blanks; i++) paper.append(el('div', { class: 'todo-blank', 'aria-hidden': 'true' }));
  const examList = examsNow();
  let examsEl = null;
  if (examList.length) {
    examsEl = el('div', { class: 'todo-exams', id: 'todoExams' });
    examList.forEach(exam => examsEl.append(renderExamCard(exam, { summary: true })));
  }
  const actions = el('div', { class: 'todo-actions' },
    el('button', {
      type: 'button', class: 'btn todo-queue', id: 'todoPlan', title: 'Plan',
      'aria-haspopup': 'dialog', onclick: () => openPlan()
    }, 'Plan ', el('span', { class: 'badge pl', id: 'planCount', text: '–' })),
    el('button', {
      type: 'button', class: 'btn todo-queue', id: 'todoQueueSession',
      'aria-label': 'Queue up learning session from exam plan',
      onclick: queueNextSession
    }, 'Queue up learning session from exam plan'));
  syncPlanDailyNow();
  const dailyGoal = todoDailyGoalNode();
  const body = el('div', { class: 'todo-body' });
  if (dailyGoal) body.append(dailyGoal);
  if (examsEl) body.append(examsEl);
  body.append(paper, actions);
  host.append(head, spiral, body);
  renderPlanBadge();
}

/* ====================== profile ====================== */
const PROFILE_KEY = 'skilltree.profile.v1';
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])$/;
const RESERVED_USERNAMES = { admin: 1, api: 1, me: 1, null: 1, profile: 1, profiles: 1, settings: 1, skilltree: 1, undefined: 1 };

function sanitizeUsername(raw) {
  return String(raw == null ? '' : raw).trim().toLowerCase().replace(/[\u0000-\u001f\u007f]/g, '');
}
function usernameError(name) {
  if (!name) return 'Choose a username.';
  if (!USERNAME_RE.test(name)) return 'Use 3–32 letters, numbers, underscores, or hyphens. Start and end with a letter or number.';
  if (RESERVED_USERNAMES[name]) return 'That username is reserved.';
  return '';
}
function sanitizeBio(raw) {
  let s = String(raw == null ? '' : raw).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\r\n?/g, '\n').trim();
  return s.length > 500 ? s.slice(0, 500) : s;
}
function skillsCompleted() {
  const map = progress && progress.skills;
  if (!map || typeof map !== 'object') return 0;
  let n = 0;
  for (const id in map) {
    const tier = map[id] && map[id].tier;
    if (typeof tier === 'number' && tier >= 4) n += 1;
  }
  return n;
}
function refreshProfileStats() {
  const el = $('profileSkills');
  if (el) el.textContent = String(skillsCompleted());
}
function formatJoinDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
function currentUser() {
  const auth = window.SkillgroveAuth;
  return auth && auth.getUser ? auth.getUser() : null;
}
function profileStorageKey() {
  const user = currentUser();
  return user && user.id ? PROFILE_KEY + '.' + user.id : PROFILE_KEY;
}
let profileOmitPublic = false;
let profileLoadBlocked = false;
function explicitPublic(value) {
  return value === true;
}

function allowProfileVisibility(on) {
  profileOmitPublic = !on;
  const box = $('profilePublic');
  if (box) box.disabled = !on;
}

function profilePublicFromForm() {
  const box = $('profilePublic');
  return !!(box && box.checked);
}

function readStoredProfile(key) {
  const blank = { username: '', bio: '', isPublic: false };
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (!raw || typeof raw !== 'object') return blank;
    const username = sanitizeUsername(raw.username);
    return {
      username: usernameError(username) ? '' : username,
      bio: sanitizeBio(raw.bio),
      isPublic: explicitPublic(raw.isPublic)
    };
  } catch (e) {
    return blank;
  }
}
function profileHasDraft(profile) {
  return !!(profile && (profile.username || profile.bio));
}
function readLocalProfile() {
  return readStoredProfile(profileStorageKey());
}
function currentFormDraft() {
  const username = sanitizeUsername($('profileUsername') && $('profileUsername').value);
  return {
    username: usernameError(username) ? '' : username,
    bio: sanitizeBio($('profileBio') && $('profileBio').value),
    isPublic: profilePublicFromForm()
  };
}
function writeLocalProfile(profile) {
  if (!storageOK) return;
  try {
    localStorage.setItem(profileStorageKey(), JSON.stringify({
      v: 1,
      username: profile.username,
      bio: profile.bio,
      isPublic: explicitPublic(profile.isPublic)
    }));
  } catch (e) { }
}
function publicProfileHref(username) {
  return '/profile/' + encodeURIComponent(username);
}
function profileStandalone() {
  const path = location.pathname || '/';
  return /\/profile\/?$/.test(path) || /\/profile\/[^/]+\/?$/.test(path);
}
function cleanProfileUrl() {
  if (!profileStandalone()) return;
  const params = new URLSearchParams(location.search);
  if (!params.has('focus') && !params.has('skill')) return;
  params.delete('focus');
  params.delete('skill');
  const rest = params.toString();
  const next = location.pathname + (rest ? '?' + rest : '') + location.hash;
  const nowUrl = location.pathname + location.search + location.hash;
  if (next !== nowUrl) history.replaceState(history.state, '', next);
}
function ownProfilePath() {
  return '/profile/me';
}
function syncProfileLink() {
  const link = $('btnProfile');
  if (link) link.setAttribute('href', ownProfilePath());
}
let accountNudgeGen = 0, accountNudgeUser = null, accountProfile = 'unknown';
function accountAuthResolved() {
  const auth = window.SkillgroveAuth;
  return !!(auth && auth.authResolved && auth.authResolved());
}
function syncAccountNudge() {
  const resolved = accountAuthResolved();
  const user = resolved ? currentUser() : null;
  const signIn = $('btnSignIn');
  const profileBtn = $('btnProfile');
  if (signIn) signIn.classList.toggle('ready', !!(resolved && !user));
  if (profileBtn) profileBtn.classList.toggle('ready', !!(user && accountNudgeUser === user.id && accountProfile === 'no'));
}
function accountProfileCreated(row) {
  const username = sanitizeUsername(row && row.username);
  return !!username && !usernameError(username);
}
async function refreshAccountNudge() {
  const gen = ++accountNudgeGen;
  const user = accountAuthResolved() ? currentUser() : null;
  const userId = user && user.id || '';
  if (!userId) {
    accountNudgeUser = null;
    accountProfile = 'unknown';
    syncAccountNudge();
    return;
  }
  if (accountNudgeUser !== userId) {
    accountNudgeUser = userId;
    accountProfile = 'unknown';
    syncAccountNudge();
  }
  const result = await fetchOwnProfile(userId);
  if (gen !== accountNudgeGen) return;
  const now = currentUser();
  if (!accountAuthResolved() || !now || now.id !== userId) return;
  if (result && result.ok) {
    accountProfile = accountProfileCreated(result.row) ? 'yes' : 'no';
    syncAccountNudge();
  }
}
function markAccountProfileCreated() {
  const user = currentUser();
  if (!user || !user.id) return;
  accountNudgeGen++;
  accountNudgeUser = user.id;
  accountProfile = 'yes';
  syncAccountNudge();
}
async function usernameClaimsEditor(name) {
  const clean = sanitizeUsername(name);
  if (!clean || usernameError(clean)) return false;
  const user = currentUser();
  if (user && isUuid(user.id)) {
    const own = await fetchOwnProfile(user.id);
    if (own.ok && own.row) {
      const published = sanitizeUsername(own.row.username);
      if (published && !usernameError(published)) return published === clean;
    } else if (!own.missing && !(own.ok && !own.row)) {
      return false;
    }
  }
  if (readLocalProfile().username !== clean) return false;
  const looked = await lookupProfile(clean);
  if (looked.missing) return true;
  return !!(looked.ok && looked.profile && looked.profile.status === 'missing');
}
async function publishProfileUrl(username) {
  if (!profileStandalone()) return;
  const name = sanitizeUsername(username);
  if (!name || usernameError(name)) return;
  if (!(await usernameClaimsEditor(name))) return;
  const next = publicProfileHref(name);
  if (location.pathname === next && !new URLSearchParams(location.search).has('focus') && !new URLSearchParams(location.search).has('skill')) return;
  history.replaceState(history.state, '', next);
}
function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}
function readRouteProfile() {
  const path = location.pathname || '/';
  const match = path.match(/\/profile\/([^/]+)\/?$/);
  if (match) {
    const seg = safeDecode(match[1]);
    if (seg && seg.toLowerCase() !== 'index.html') return seg;
  }
  if (/\/profile\/?$/.test(path)) {
    const q = new URLSearchParams(location.search).get('u');
    if (q) return q;
  }
  return null;
}
function isUuid(s) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));
}
function profileSchemaMissing(status, body) {
  const code = String((body && body.code) || '');
  const message = String((body && body.message) || '').toLowerCase();
  return status === 404 || code === 'PGRST202' || code === 'PGRST205' || code === 'PGRST204' || code === '42P01' || code === '42883'
    || message.includes('schema cache') || message.includes('does not exist') || message.includes('could not find');
}
function profileNameTaken(status, body) {
  const code = String((body && body.code) || '');
  const message = String((body && body.message) || '').toLowerCase();
  return status === 409 || code === '23505' || message.includes('duplicate key') || message.includes('unique constraint');
}
async function profileRequest(path, options) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey) return { ok: false, missing: true };
  let token = cfg.anonKey;
  try {
    const sb = window.SkillgroveAuth && window.SkillgroveAuth.client && window.SkillgroveAuth.client();
    if (sb) {
      const session = await sb.auth.getSession();
      const access = session && session.data && session.data.session && session.data.session.access_token;
      if (access) token = access;
    }
  } catch (e) { }
  const headers = {
    apikey: cfg.anonKey,
    Authorization: 'Bearer ' + token,
    Accept: 'application/json'
  };
  if (options && options.headers) {
    for (const key in options.headers) headers[key] = options.headers[key];
  }
  let res;
  try {
    res = await fetch(String(cfg.url).replace(/\/$/, '') + path, {
      method: (options && options.method) || 'GET',
      headers,
      body: options && options.body
    });
  } catch (e) {
    return { ok: false, network: true };
  }
  const text = await res.text();
  let body = null;
  if (text) { try { body = JSON.parse(text); } catch (e) { body = null; } }
  if (profileSchemaMissing(res.status, body || {})) return { ok: false, missing: true, status: res.status, body };
  return { ok: res.ok, status: res.status, body };
}
function syncEffortAttempt(skillId, level, best) {
  const user = currentUser();
  if (!user || !isUuid(user.id) || !progress.bestAttempts) return;
  profileRequest('/rest/v1/effort_best_attempts?on_conflict=user_id,skill_id,level', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ user_id: user.id, skill_id: skillId, level: level, best_correct: best })
  }).catch(() => {});
}

async function syncLocalEffort() {
  const user = currentUser();
  if (!user || !isUuid(user.id) || !progress.bestAttempts) return;
  const rows = [];
  Object.keys(progress.bestAttempts).forEach(skill => {
    const levels = progress.bestAttempts[skill] || {};
    Object.keys(levels).forEach(level => {
      rows.push({ user_id: user.id, skill_id: skill, level: Number(level), best_correct: levels[level] });
    });
  });
  if (!rows.length) return;
  await profileRequest('/rest/v1/effort_best_attempts?on_conflict=user_id,skill_id,level', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify(rows)
  });
}

async function fetchLeaderboard() {
  const result = await profileRequest('/rest/v1/rpc/public_leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_limit: 5 })
  });
  if (!result.ok) return { ok: false, missing: !!result.missing, network: !!result.network };
  return { ok: true, rows: Array.isArray(result.body) ? result.body : [] };
}
async function fetchOwnProfile(userId) {
  if (!isUuid(userId)) return { ok: false };
  const result = await profileRequest('/rest/v1/profiles?user_id=eq.' + encodeURIComponent(userId) + '&select=username,bio,is_public,created_at', { method: 'GET' });
  if (!result.ok) return { ok: false, missing: !!result.missing, network: !!result.network };
  const rows = Array.isArray(result.body) ? result.body : [];
  return { ok: true, row: rows[0] || null };
}
async function upsertProfile(row) {
  const result = await profileRequest('/rest/v1/profiles?on_conflict=user_id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row)
  });
  if (result.missing) return { ok: false, missing: true };
  if (result.network) return { ok: false, network: true };
  if (profileNameTaken(result.status, result.body)) return { ok: false, taken: true };
  if (!result.ok) return { ok: false };
  const returned = Array.isArray(result.body) ? result.body[0] : result.body;
  return { ok: true, row: returned && typeof returned === 'object' ? returned : null };
}
async function lookupProfile(username) {
  const result = await profileRequest('/rest/v1/rpc/profile_lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_username: username })
  });
  if (result.missing) return { ok: false, missing: true };
  if (result.network) return { ok: false, network: true };
  if (!result.ok || !result.body || typeof result.body !== 'object' || Array.isArray(result.body)) return { ok: false };
  return { ok: true, profile: result.body };
}
function setProfileNote(text) {
  const el = $('profileNote');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
function setUsernameError(text) {
  const el = $('profileUsernameError');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
let agentCodeRaw = '';
let agentCodeUser = '';
let agentCodeBusy = false;
function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function randomLoginCode() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return 'ginkgo_' + bytesToBase64Url(bytes);
}
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}
function showAgentCode(raw) {
  const once = $('agentCodeOnce');
  const value = $('agentCodeValue');
  if (value) value.textContent = raw || '';
  if (once) once.hidden = !raw;
}
function setAgentCodeStatus(text) {
  const el = $('agentCodeStatus');
  if (el) el.textContent = text || '';
}
async function loadAgentCode() {
  const create = $('agentCodeCreate');
  const revoke = $('agentCodeRevoke');
  const user = currentUser();
  const userId = user && isUuid(user.id) ? user.id : '';
  if (agentCodeUser !== userId) {
    agentCodeRaw = '';
    agentCodeUser = userId;
    showAgentCode('');
  }
  if (!userId) {
    if (create) create.hidden = true;
    if (revoke) revoke.hidden = true;
    setAgentCodeStatus('Sign in to create a login code.');
    return;
  }
  if (create) create.hidden = false;
  const result = await profileRequest(
    '/rest/v1/tutor_agent_code?user_id=eq.' + encodeURIComponent(userId) + '&revoked_at=is.null&select=id,created_at',
    { method: 'GET' }
  );
  if (result.missing) {
    if (revoke) revoke.hidden = true;
    setAgentCodeStatus("Login codes aren't on the server yet.");
    return;
  }
  if (!result.ok) {
    if (revoke) revoke.hidden = !agentCodeRaw;
    setAgentCodeStatus("Couldn't check the login code. Try again.");
    return;
  }
  const rows = Array.isArray(result.body) ? result.body : [];
  const active = rows.length > 0 || !!agentCodeRaw;
  if (revoke) revoke.hidden = !active;
  if (agentCodeRaw) setAgentCodeStatus('This login code is active.');
  else if (rows.length) setAgentCodeStatus('A login code is active. It was shown once, when you created it.');
  else setAgentCodeStatus('No login code yet.');
}
async function createAgentCode() {
  if (agentCodeBusy) return;
  const user = currentUser();
  if (!user || !isUuid(user.id)) {
    setAgentCodeStatus('Sign in to create a login code.');
    return;
  }
  const raw = randomLoginCode();
  let codeHash = '';
  try { codeHash = await sha256Hex(raw); } catch (e) { codeHash = ''; }
  if (!/^[0-9a-f]{64}$/.test(codeHash)) {
    setAgentCodeStatus('The login code was not saved. Nothing was shared.');
    return;
  }
  agentCodeBusy = true;
  const btn = $('agentCodeCreate');
  if (btn) btn.disabled = true;
  try {
    const result = await profileRequest('/rest/v1/tutor_agent_code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: user.id, code_hash: codeHash })
    });
    if (!result.ok) {
      showAgentCode('');
      agentCodeRaw = '';
      setAgentCodeStatus(result.missing
        ? "Login codes aren't on the server yet."
        : 'The login code was not saved. Nothing was shared.');
      return;
    }
    agentCodeUser = user.id;
    agentCodeRaw = raw;
    showAgentCode(raw);
    const revoke = $('agentCodeRevoke');
    if (revoke) revoke.hidden = false;
    setAgentCodeStatus('This login code is active.');
  } finally {
    agentCodeBusy = false;
    if (btn) btn.disabled = false;
  }
}
async function revokeAgentCode() {
  if (agentCodeBusy) return;
  const user = currentUser();
  if (!user || !isUuid(user.id)) return;
  agentCodeBusy = true;
  const btn = $('agentCodeRevoke');
  if (btn) btn.disabled = true;
  try {
    const result = await profileRequest(
      '/rest/v1/tutor_agent_code?user_id=eq.' + encodeURIComponent(user.id) + '&revoked_at=is.null',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ revoked_at: new Date().toISOString() })
      }
    );
    if (!result.ok) {
      setAgentCodeStatus('The login code was not revoked. It can still be used.');
      return;
    }
    agentCodeRaw = '';
    showAgentCode('');
    if (btn) btn.hidden = true;
    setAgentCodeStatus('Revoked. That agent can no longer read your progress and learning goals.');
  } finally {
    agentCodeBusy = false;
    if (btn) btn.disabled = false;
  }
}
function syncProfileAuthChrome() {
  const user = currentUser();
  const signedOut = $('profileSignedOut');
  const signedIn = $('profileSignedIn');
  const btn = $('profileSignIn');
  if (signedOut) signedOut.hidden = !!user;
  if (signedIn) signedIn.hidden = !user;
  if (btn) btn.hidden = !!user;
}
async function fillProfileForm(profile, joined) {
  const username = $('profileUsername');
  const bio = $('profileBio');
  const pub = $('profilePublic');
  if (username) username.value = profile.username || '';
  if (bio) bio.value = profile.bio || '';
  if (pub) pub.checked = explicitPublic(profile.isPublic);
  const joinedEl = $('profileJoined');
  if (joinedEl) joinedEl.textContent = formatJoinDate(joined);
  refreshProfileStats();
  setUsernameError('');
  await publishProfileUrl(profile.username);
}
async function loadOwnProfile() {
  const gen = ++profileLoadGen;
  const btn = $('profileSave');
  if (btn) btn.disabled = true;
  try {
    const user = currentUser();
    syncProfileAuthChrome();
    if (!user) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      await fillProfileForm(readLocalProfile(), null);
      setProfileNote('');
      return;
    }
    allowProfileVisibility(false);
    const result = await fetchOwnProfile(user.id);
    if (gen !== profileLoadGen) return;
    if (result.ok && result.row) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      const profile = {
        username: sanitizeUsername(result.row.username),
        bio: sanitizeBio(result.row.bio),
        isPublic: explicitPublic(result.row.is_public)
      };
      if (usernameError(profile.username)) profile.username = '';
      writeLocalProfile(profile);
      await fillProfileForm(profile, result.row.created_at || user.created_at || null);
      setProfileNote('');
      return;
    }
    if (result.ok || result.missing) {
      profileLoadBlocked = false;
      allowProfileVisibility(true);
      const typed = currentFormDraft();
      const guest = readStoredProfile(PROFILE_KEY);
      const draft = profileHasDraft(typed) ? typed : guest;
      if (profileHasDraft(draft)) writeLocalProfile(draft);
      await fillProfileForm(profileHasDraft(draft) ? draft : readLocalProfile(), user.created_at || null);
      setProfileNote('');
      return;
    }
    profileLoadBlocked = true;
    allowProfileVisibility(false);
    setProfileNote("Couldn't load your profile from the server. Saving stays off so a public profile is not changed.");
  } finally {
    if (gen === profileLoadGen && btn && !profileLoadBlocked) btn.disabled = false;
    if (gen === profileLoadGen) await loadAgentCode();
  }
}
async function saveProfile() {
  const gen = ++profileLoadGen;
  const btn = $('profileSave');
  const username = sanitizeUsername($('profileUsername') && $('profileUsername').value);
  const bio = sanitizeBio($('profileBio') && $('profileBio').value);
  const isPublic = profilePublicFromForm();
  const err = usernameError(username);
  if ($('profileUsername')) $('profileUsername').value = username;
  if ($('profileBio')) $('profileBio').value = bio;
  if (err) { setUsernameError(err); setProfileNote(''); if (btn) btn.disabled = false; return; }
  setUsernameError('');
  const profile = { username, bio, isPublic };
  const user = currentUser();
  if (!user) {
    writeLocalProfile(profile);
    await publishProfileUrl(profile.username);
    setProfileNote('Saved on this device. Sign in to publish it.');
    toast('Profile saved on this device.');
    return;
  }
  if (!isUuid(user.id)) {
    setProfileNote('Saved on this device. Sign in again to publish it.');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    // A failed load does not know whether a row exists. Omitting is_public
    // would insert as public while the live default is still true, and
    // sending false would hide an existing public profile.
    if (profileOmitPublic) {
      setProfileNote("Couldn't load your profile from the server. Saving stays off so a public profile is not changed.");
      return;
    }
    const result = await upsertProfile({ user_id: user.id, username, bio, is_public: isPublic });
    if (gen !== profileLoadGen) return;
    if (result.missing) {
      writeLocalProfile(profile);
      setProfileNote("Profiles aren't on the server yet. This copy stays on this device.");
      toast('Profile saved on this device.');
      return;
    }
    if (result.network) {
      writeLocalProfile(profile);
      setProfileNote("Couldn't reach the server. This copy stays on this device.");
      return;
    }
    if (result.taken) {
      setUsernameError('That username is taken.');
      setProfileNote('');
      return;
    }
    if (!result.ok) {
      writeLocalProfile(profile);
      setProfileNote("Couldn't save to the server. This copy stays on this device.");
      return;
    }
    if (result.row && typeof result.row.is_public === 'boolean') profile.isPublic = result.row.is_public === true;
    profileLoadBlocked = false;
    writeLocalProfile(profile);
    markAccountProfileCreated();
    const joined = result.row && result.row.created_at ? result.row.created_at : (user.created_at || null);
    await fillProfileForm(profile, joined);
    allowProfileVisibility(true);
    setProfileNote(profile.isPublic ? 'Public profile saved.' : 'Private profile saved.');
    toast('Profile saved.');
    loadLeaderboard();
  } finally {
    if (gen === profileLoadGen && btn && !profileLoadBlocked) btn.disabled = false;
  }
}
function showProfileLayer(mode) {
  const page = $('profilePage');
  if (!page) return;
  page.hidden = false;
  if (!profileStandalone()) document.body.style.overflow = 'hidden';
  const editor = $('profileEditor');
  const view = $('profilePublicView');
  if (editor) editor.hidden = mode !== 'edit';
  if (view) view.hidden = mode !== 'public';
  const title = mode === 'edit' ? "Profile — Elytraflight's Skill Tree" : "Elytraflight's Skill Tree";
  if (profileStandalone() && mode === 'edit') document.title = title;
  syncTreeMount();
}
function clearPublicView() {
  const priv = $('profilePrivateOnly');
  const body = $('profilePublicBody');
  const missing = $('profileMissing');
  const title = $('profilePublicTitle');
  if (priv) priv.hidden = true;
  if (body) body.hidden = true;
  if (missing) { missing.hidden = true; missing.textContent = ''; }
  if (title) title.hidden = false;
  ['profilePublicName', 'profilePublicBio', 'profilePublicJoined', 'profilePublicSkills'].forEach(id => {
    const el = $(id);
    if (el) el.textContent = '';
  });
}
async function openProfileEditor(gen) {
  if (gen != null && gen !== profileRouteGen) return;
  const save = $('profileSave');
  if (save) save.disabled = true;
  showProfileLayer('edit');
  syncProfileAuthChrome();
  const user = currentUser();
  await fillProfileForm(readLocalProfile(), user && user.created_at);
  if (gen != null && gen !== profileRouteGen) return;
  await loadOwnProfile();
  if (gen != null && gen !== profileRouteGen) return;
  const box = $('profileUsername');
  if (box) box.focus();
}
function closeProfilePage() {
  location.assign('/skilltree/');
}
async function openPublicProfile(username, gen) {
  if (gen != null && gen !== profileRouteGen) return;
  showProfileLayer('public');
  clearPublicView();
  const clean = sanitizeUsername(username);
  const missing = $('profileMissing');
  if (usernameError(clean)) {
    if (missing) { missing.hidden = false; missing.textContent = 'No profile with that username.'; }
    return;
  }
  const result = await lookupProfile(clean);
  if (gen != null && gen !== profileRouteGen) return;
  if (result.missing) {
    if (missing) { missing.hidden = false; missing.textContent = "Profiles aren't available yet."; }
    return;
  }
  if (result.network || !result.ok || !result.profile || result.profile.status === 'missing') {
    if (missing) { missing.hidden = false; missing.textContent = result.network ? "Couldn't open that profile. Please try again." : 'No profile with that username.'; }
    return;
  }
  if (result.profile.status === 'private') {
    const title = $('profilePublicTitle');
    const priv = $('profilePrivateOnly');
    if (title) title.hidden = true;
    if (priv) priv.hidden = false;
    return;
  }
  if (result.profile.status !== 'public') {
    if (missing) { missing.hidden = false; missing.textContent = 'No profile with that username.'; }
    return;
  }
  const name = sanitizeUsername(result.profile.username) || clean;
  const nameEl = $('profilePublicName');
  const bioEl = $('profilePublicBio');
  const joinedEl = $('profilePublicJoined');
  const skillsEl = $('profilePublicSkills');
  const body = $('profilePublicBody');
  if (nameEl) nameEl.textContent = name;
  if (profileStandalone()) document.title = name + " — Elytraflight's Skill Tree";
  if (bioEl) bioEl.textContent = sanitizeBio(result.profile.bio);
  if (joinedEl) joinedEl.textContent = formatJoinDate(result.profile.joined_at);
  if (skillsEl) skillsEl.textContent = String(Math.max(0, Math.round(Number(result.profile.skills_completed) || 0)));
  if (body) body.hidden = false;
}
function bindLeaderboardDismiss() {
  if (bindLeaderboardDismiss.done) return;
  bindLeaderboardDismiss.done = true;
  document.addEventListener('click', e => {
    if (!leaderboardOpen) return;
    if (e.target && e.target.closest && e.target.closest('#lbDock')) return;
    closeLeaderboard(false);
  });
}
function closeLeaderboard(restoreFocus) {
  const was = leaderboardOpen;
  leaderboardOpen = false;
  const board = $('todoBoard');
  const btn = $('lbToggle');
  if (board) board.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  if (restoreFocus && was && btn) btn.focus();
}
function focusLeaderboard() {
  const board = $('todoBoard');
  if (!board) return;
  const link = board.querySelector('a');
  if (link) { link.focus(); return; }
  board.tabIndex = -1;
  board.focus();
}
function openLeaderboard(fromKeyboard) {
  leaderboardOpen = true;
  if (scopePanelOpen) {
    scopePanelOpen = false;
    syncScopePicker();
  }
  const board = $('todoBoard');
  const btn = $('lbToggle');
  if (board) board.hidden = false;
  if (btn) btn.setAttribute('aria-expanded', 'true');
  if (fromKeyboard) focusLeaderboard();
}
function leaderboardUsesEffort(rows) {
  return Array.isArray(rows) && rows.some(row => row && row.effort_points != null && row.effort_points !== '');
}

function renderLeaderboard() {
  bindLeaderboardDismiss();
  const anchor = $('appHeader');
  if (!anchor || !anchor.parentNode) return;
  let host = $('lbDock');
  if (!leaderboardRows) {
    leaderboardOpen = false;
    if (host) host.remove();
    return;
  }
  const open = leaderboardOpen;
  const effort = leaderboardUsesEffort(leaderboardRows);
  const label = effort ? 'Leaderboard (Effort points)' : 'Leaderboard';
  if (!host) {
    host = el('div', { id: 'lbDock', class: 'lb-dock' });
    anchor.parentNode.insertBefore(host, anchor.nextSibling);
  }
  const toggle = el('button', {
    type: 'button',
    id: 'lbToggle',
    class: 'lb-toggle',
    'aria-expanded': open ? 'true' : 'false',
    'aria-controls': 'todoBoard',
    'aria-haspopup': 'true',
    'aria-label': label,
    onclick: e => {
      e.stopPropagation();
      if (leaderboardOpen) closeLeaderboard(false);
      else openLeaderboard(e.detail === 0);
    }
  }, label);
  const board = el('section', {
    class: 'todo-board',
    id: 'todoBoard',
    'aria-label': label,
    hidden: !open
  });
  const title = el('div', { class: 'todo-board-title lb-title-row', id: 'todoBoardTitle' });
  title.append(el('span', { text: label }));
  if (effort) {
    const tip = el('p', {
      class: 'lb-tip',
      id: 'lbTip',
      role: 'tooltip',
      text: 'Each correct answer is worth 1 plus the length of the longest chain of mastered prerequisites below that skill. Only the best attempt at each level of a skill counts. Placement checks earn nothing. Mastering a prerequisite later raises points from earlier quizzes.'
    });
    const info = el('button', {
      type: 'button',
      class: 'lb-info',
      id: 'lbInfo',
      'aria-label': 'How effort points work',
      'aria-describedby': 'lbTip'
    }, 'i');
    const showTip = on => { tip.classList.toggle('show', !!on); };
    info.addEventListener('focus', () => showTip(true));
    info.addEventListener('blur', () => showTip(false));
    info.addEventListener('mouseenter', () => showTip(true));
    info.addEventListener('mouseleave', () => showTip(false));
    title.append(info);
    board.append(title, tip);
  } else board.append(title);
  const list = el('ol', { class: 'todo-board-list' });
  leaderboardRows.slice(0, 5).forEach((row, i) => {
    const name = sanitizeUsername(row && row.username);
    if (usernameError(name)) return;
    const score = Math.max(0, Math.round(Number(effort ? row.effort_points : row.skills_completed) || 0));
    const link = el('a', { class: 'todo-board-link', href: publicProfileHref(name) });
    link.append(
      el('span', { class: 'todo-board-rank', text: String(i + 1) }),
      el('span', { class: 'todo-board-name', text: name }),
      el('span', { class: 'todo-board-score', text: String(score) })
    );
    link.setAttribute('aria-label', name + ', ' + score + (effort ? ' effort points' : ' skills completed'));
    list.append(el('li', {}, link));
  });
  if (!list.childNodes.length) board.append(el('p', { class: 'todo-board-empty', text: 'No public profiles yet.' }));
  else board.append(list);
  host.replaceChildren(el('div', { class: 'lb-pop' }, toggle, board));
}
async function loadLeaderboard() {
  const result = await fetchLeaderboard();
  leaderboardReady = true;
  if (!result.ok) {
    leaderboardRows = null;
    renderLeaderboard();
    return;
  }
  leaderboardRows = result.rows.slice(0, 5);
  renderLeaderboard();
}
function routeProfileName() {
  const path = location.pathname || '/';
  const match = path.match(/\/profile\/([^/]+)\/?$/);
  if (!match) return null;
  const seg = safeDecode(match[1]);
  if (!seg || seg.toLowerCase() === 'index.html') return null;
  return seg;
}
async function openRoutedProfile() {
  if (!profileStandalone()) return null;
  const gen = ++profileRouteGen;
  profileRouteInflight++;
  const run = (async () => {
    try {
      cleanProfileUrl();
      const segment = routeProfileName();
      let mode = 'edit';
      let publicName = null;
      if (segment) {
        const name = sanitizeUsername(segment);
        if (name === 'me') mode = 'edit';
        else if (name && !usernameError(name) && await usernameClaimsEditor(name)) mode = 'edit';
        else { mode = 'public'; publicName = segment; }
      } else {
        publicName = readRouteProfile();
        mode = publicName ? 'public' : 'edit';
      }
      if (gen !== profileRouteGen) return null;
      if (mode === 'edit') return await openProfileEditor(gen);
      return await openPublicProfile(publicName, gen);
    } finally {
      profileRouteInflight--;
    }
  })();
  latestProfileRoute = run;
  return run;
}

/* ====================== feedback ====================== */
const APP_VERSION = (window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.app && window.SKILLTREE_CONFIG.app.version) || '1';
const FEEDBACK_MAX = 4000;

function feedbackPage() {
  return (location.pathname || '/') + (location.search || '');
}

function feedbackContext() {
  const id = selected && byId[selected] ? selected : null;
  let agent = '';
  try { agent = navigator.userAgent || ''; } catch (e) { agent = ''; }
  if (agent.length > 400) agent = agent.slice(0, 400);
  return {
    skill_id: id,
    skill_name: id ? byId[id].name : null,
    user_agent: agent,
    view: filter.view,
    layout: layoutMode
  };
}

function feedbackFailureMessage(kind) {
  if (kind === 'missing') return "Feedback isn't set up on the server yet, so this note wasn't saved. Please try again later.";
  if (kind === 'network') return "Couldn't reach the server. Please try again.";
  if (kind === 'unavailable') return "Feedback isn't available in this session.";
  return "Couldn't send that just now. Please try again.";
}

async function postFeedback(row) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey) return { ok: false, kind: 'unavailable' };
  let token = cfg.anonKey;
  try {
    const sb = window.SkillgroveAuth && window.SkillgroveAuth.client && window.SkillgroveAuth.client();
    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data && data.session && data.session.access_token) token = data.session.access_token;
    }
  } catch (e) { }
  let res;
  try {
    res = await fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: 'Bearer ' + token,
        Prefer: 'return=minimal'
      },
      body: JSON.stringify(row)
    });
  } catch (e) {
    return { ok: false, kind: 'network' };
  }
  if (res.ok) return { ok: true };
  let body = {};
  try { body = await res.json(); } catch (e) { body = {}; }
  const code = String(body.code || '');
  const message = String(body.message || '').toLowerCase();
  const missing = res.status === 404 || code === 'PGRST205' || code === '42P01' || code === 'PGRST204'
    || message.includes('schema cache') || message.includes('does not exist') || message.includes('could not find the table');
  return { ok: false, kind: missing ? 'missing' : 'error' };
}

function showFeedbackError(text) {
  const err = $('fbError');
  if (!err) return;
  err.hidden = false;
  err.textContent = text;
}

async function submitFeedback() {
  const ta = $('fbMessage');
  const cat = $('fbCategory');
  const btn = $('fbSubmit');
  if (!ta || !btn) return;
  const message = ta.value.trim();
  if (!message) { showFeedbackError('Write a short message before submitting.'); ta.focus(); return; }
  if (message.length > FEEDBACK_MAX) { showFeedbackError('That note is too long. Please keep it under 4,000 characters.'); return; }
  const category = cat && (cat.value === 'bug' || cat.value === 'suggestion') ? cat.value : null;
  const user = window.SkillgroveAuth && window.SkillgroveAuth.getUser && window.SkillgroveAuth.getUser();
  const row = {
    user_id: user && user.id ? user.id : null,
    message,
    category,
    page: feedbackPage().slice(0, 2000),
    context: feedbackContext(),
    app_version: APP_VERSION
  };
  btn.disabled = true;
  const prev = btn.textContent;
  btn.textContent = 'Sending…';
  const result = await postFeedback(row);
  if (result.ok) {
    closeModal();
    toast('Thanks — your feedback was sent.');
    return;
  }
  btn.disabled = false;
  btn.textContent = prev;
  showFeedbackError(feedbackFailureMessage(result.kind));
}

function openFeedback() {
  const ta = el('textarea', { id: 'fbMessage', rows: '5', maxlength: String(FEEDBACK_MAX), placeholder: 'What happened, or what would help?' });
  const cat = el('select', { id: 'fbCategory', 'aria-label': 'Category, optional' },
    el('option', { value: '', text: 'No category' }),
    el('option', { value: 'bug', text: 'Bug' }),
    el('option', { value: 'suggestion', text: 'Suggestion' }));
  const err = el('p', { id: 'fbError', class: 'auth-msg error', hidden: true });
  const submit = el('button', { class: 'btn primary', id: 'fbSubmit', type: 'button', onclick: () => { submitFeedback(); } }, 'Submit');
  const body = el('div', { class: 'fb-form' },
    el('p', { class: 'pintro', text: "Guests can send this too. It goes to the feedback box for Elytraflight's Skill Tree with the skill you have open, this page, and your browser." }),
    el('label', { for: 'fbMessage', text: 'Message' }),
    ta,
    el('label', { for: 'fbCategory', text: 'Category (optional)' }),
    cat,
    err,
    el('div', { class: 'fb-submit' }, submit));
  openModal({ title: 'Report a bug / give feedback', body, actions: [{ label: 'Cancel' }] });
  const box = $('fbMessage');
  if (box) box.focus();
}
function openContribute() {
  const body = el('div', { class: 'contrib-note' },
    el('p', { text: 'The skill tree grows when people add skills, questions, and explainers. Start from the project repository.' }),
    el('p', {},
      el('a', {
        id: 'contribLink',
        href: 'https://github.com/isaacElytraflight/elytraflight-website',
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'github.com/isaacElytraflight/elytraflight-website'
      })));
  openModal({
    title: 'Please help contribute to skill tree!',
    body,
    actions: [{ label: 'Close', id: 'contribClose' }]
  });
  const heading = mEl.querySelector('h2');
  if (heading) {
    heading.id = 'contribTitle';
    mEl.setAttribute('aria-labelledby', 'contribTitle');
  }
}

/* ====================== first-visit tour ====================== */
let tourActive = false, tourIndex = 0, tourStepsNow = [], tourChromeRestore = false;

function tourSeen() {
  const v = readUi().tour;
  return v === 'done' || v === 'skipped';
}
function tourShown(node) {
  if (!node || !node.isConnected) return false;
  if (node.closest('[hidden]')) return false;
  const st = getComputedStyle(node);
  if (st.display === 'none' || st.visibility === 'hidden') return false;
  const r = node.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return false;
  if (panelCoversTarget(node, r)) return false;
  return true;
}
function panelCoversTarget(node, r) {
  if (!panelOpen() || !panel || node.matches('header, #chromeBar')) return false;
  if (!node.closest('header, #chromeBar')) return false;
  const p = panel.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return cx >= p.left && cx <= p.right && cy >= p.top && cy <= p.bottom;
}
function tourBox(node) {
  const r = node.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

// The skill panel slides in over 280ms. Its transformed rect is still off-screen
// on the frame the tour lays out, so measure the settled dock instead.
function tourDockBox(node) {
  const width = Math.min(node.offsetWidth || 0, window.innerWidth);
  const left = window.innerWidth - width;
  return { left, top: 0, right: left + width, bottom: window.innerHeight, width, height: window.innerHeight };
}

function tourWatchPanel() {
  if (tourWatchPanel.on || !panel) return;
  tourWatchPanel.on = true;
  panel.addEventListener('transitionend', ev => {
    if (ev.target !== panel || ev.propertyName !== 'transform' || !tourActive) return;
    tourLayout();
  });
}
function tourHits(a, b) {
  const iw = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const ih = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return iw > 4 && ih > 4;
}
function tourEls(sels) {
  const out = [];
  sels.forEach(sel => {
    const node = document.querySelector(sel);
    if (tourShown(node)) out.push(node);
  });
  return out;
}
function tourPickTile() {
  const tiles = document.querySelectorAll('#world .tile');
  let best = null;
  const ax = window.innerWidth / 2, ay = window.innerHeight / 2;
  const docks = ['#todoBook', '#chLegend', '#chromeBar', 'header', '.zoomctl'];
  for (const tile of tiles) {
    if (!tourShown(tile)) continue;
    const r = tourBox(tile);
    let covered = false;
    for (const sel of docks) {
      const dock = document.querySelector(sel);
      if (dock && tourShown(dock) && tourHits(r, tourBox(dock))) { covered = true; break; }
    }
    if (covered) continue;
    const d = (r.left + r.width / 2 - ax) ** 2 + (r.top + r.height / 2 - ay) ** 2;
    if (!best || d < best.d) best = { d, el: tile };
  }
  return best && best.el;
}
function tourStepDefs() {
  return [
    {
      id: 'tree',
      title: 'Skill tree',
      body: 'Pan and zoom the tree. Click any skill to read its explainer or take its mastery quiz.',
      els() {
        const out = [];
        const tile = tourPickTile();
        if (tile) out.push(tile);
        const zoom = document.querySelector('.zoomctl');
        if (tourShown(zoom)) out.push(zoom);
        const tree = $('treeView');
        if (tourShown(tree)) out.push(tree);
        return out;
      }
    },
    {
      id: 'scope',
      title: 'Tree scope',
      body: 'Choose your university, courses, or filter what is shown on the tree.',
      els() { return tourEls(['#treeScopeBtn']); }
    },
    {
      id: 'place',
      title: 'Find my current skill level',
      body: 'Find your current skill level, or continue where you left off, to place out of skills you already know.',
      els() { return tourEls(['#btnPlace']); }
    },
    {
      id: 'plan',
      title: 'Profile and to-do',
      body: 'Plan study sessions for exams, track your daily goal, and sign in to sync progress.',
      els() { return tourEls(['#todoBook', '#btnProfile', '#todoPlan']); }
    },
    {
      id: 'prefs',
      title: 'Night, music, and help',
      body: 'Customize visuals and sound, open Tutorial to replay this tour, or report an issue.',
      els() { return tourEls(['#nightMode', '#musicToggle', '#btnHelp', '#btnFeedback']); }
    }
  ];
}
function tourCollect() {
  const out = [];
  tourStepDefs().forEach(step => {
    const nodes = step.els().filter(tourShown);
    if (!nodes.length) return;
    out.push({ id: step.id, title: step.title, body: step.body, rects: nodes.map(tourBox) });
  });
  return out;
}
function tourSpot(root, card, r, ring) {
  const pad = ring ? 4 : 6;
  const m = 2;
  const left = Math.max(m, r.left - pad);
  const top = Math.max(m, r.top - pad);
  const right = Math.min(window.innerWidth - m, r.right + pad);
  const bottom = Math.min(window.innerHeight - m, r.bottom + pad);
  const spot = el('div', { class: 'tour-spot' + (ring ? ' ring' : '') });
  spot.style.left = left + 'px';
  spot.style.top = top + 'px';
  spot.style.width = Math.max(8, right - left) + 'px';
  spot.style.height = Math.max(8, bottom - top) + 'px';
  root.insertBefore(spot, card);
}
function tourAnchor(rects) {
  const small = rects.find(r => r.width < window.innerWidth * 0.7 && r.height < window.innerHeight * 0.7);
  const r = small || rects[0];
  if (!r) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}
function tourPlaceCard(card, avoid, anchor) {
  const margin = 8;
  const vw = window.innerWidth, vh = window.innerHeight;
  const tight = tourTight();
  const width = tight ? Math.min(160, vw - margin * 2) : Math.min(300, Math.max(160, vw - margin * 2));
  const stride = tight ? 4 : Math.max(12, Math.round(Math.min(vw, vh) / 30));
  card.style.width = width + 'px';
  card.style.maxHeight = 'none';
  const acts = card.querySelector('.tour-acts');
  const actsFloor = (acts ? acts.offsetHeight : 36) + 32;
  let maxH = vh - margin * 2;
  if (tight) {
    const shownBottom = node => {
      if (!node || getComputedStyle(node).display === 'none') return 0;
      return node.getBoundingClientRect().bottom;
    };
    const topLimit = Math.max(margin, shownBottom(document.querySelector('header')), shownBottom($('chromeBar')));
    maxH = Math.min(220, Math.max(actsFloor, vh - margin - topLimit - stride));
  }
  card.style.maxHeight = maxH + 'px';
  const height = card.offsetHeight;
  const gap = 6;
  let best = null;
  for (let top = margin; top <= vh - margin - height + 0.5; top += stride) {
    for (let left = margin; left <= vw - margin - width + 0.5; left += stride) {
      const box = { left, top, right: left + width, bottom: top + height };
      let area = 0;
      for (const r of avoid) {
        const iw = Math.min(box.right, r.right + gap) - Math.max(box.left, r.left - gap);
        const ih = Math.min(box.bottom, r.bottom + gap) - Math.max(box.top, r.top - gap);
        if (iw > 0 && ih > 0) area += iw * ih;
      }
      const dist = (left + width / 2 - anchor.x) ** 2 + (top + height / 2 - anchor.y) ** 2;
      const score = area * 1000 + dist;
      if (!best || score < best.score) best = { left, top, score };
    }
  }
  if (!best) {
    card.style.left = margin + 'px';
    card.style.top = Math.max(margin, vh - margin - height) + 'px';
    return;
  }
  card.style.left = Math.round(best.left) + 'px';
  card.style.top = Math.round(best.top) + 'px';
}
function tourPaint(rects) {
  const root = $('tourRoot');
  const card = $('tourCard');
  if (!root || !card) return;
  root.querySelectorAll('.tour-spot').forEach(n => n.remove());
  if (rects.length) {
    const union = rects.reduce((u, r) => ({
      left: Math.min(u.left, r.left),
      top: Math.min(u.top, r.top),
      right: Math.max(u.right, r.right),
      bottom: Math.max(u.bottom, r.bottom)
    }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
    union.width = union.right - union.left;
    union.height = union.bottom - union.top;
    tourSpot(root, card, union, false);
    rects.forEach(r => {
      if (r.width > union.width * 0.92 && r.height > union.height * 0.92) return;
      tourSpot(root, card, r, true);
    });
  }
  const avoid = [];
  const tightTour = tourTight();
  rects.forEach(r => {
    const wideBackdrop = tightTour && r.width >= window.innerWidth * 0.7 && r.height >= 80;
    if (wideBackdrop) return;
    if (r.width < window.innerWidth * 0.7 || r.height < window.innerHeight * 0.7) avoid.push(r);
  });
  ['#todoBook', '.zoomctl', '#chLegend', '#chromeBar', 'header', '.hint', '#panel'].forEach(sel => {
    const node = document.querySelector(sel);
    if (node && node.id === 'panel' && node.classList.contains('open')) {
      avoid.push(tourDockBox(node));
      return;
    }
    if (tourShown(node)) avoid.push(tourBox(node));
  });
  tourPlaceCard(card, avoid, tourAnchor(rects));
}
function tourPaintStep() {
  const step = tourStepsNow[tourIndex];
  const card = $('tourCard');
  if (!step || !card) return;
  const fresh = tourCollect().find(s => s.id === step.id);
  const last = tourIndex >= tourStepsNow.length - 1;
  $('tourStep').textContent = (tourIndex + 1) + ' / ' + tourStepsNow.length;
  $('tourTitle').textContent = step.title;
  $('tourBody').textContent = step.body;
  $('tourBack').disabled = tourIndex === 0;
  $('tourNext').textContent = last ? 'Done' : 'Next';
  tourPaint(fresh ? fresh.rects : step.rects);
}
function tourSync() {
  if (!tourActive) return;
  const steps = tourCollect();
  if (!steps.length) { teardownTour(); return; }
  const id = tourStepsNow[tourIndex] && tourStepsNow[tourIndex].id;
  let idx = id ? steps.findIndex(s => s.id === id) : 0;
  if (idx < 0) idx = Math.min(Math.max(tourIndex, 0), steps.length - 1);
  tourStepsNow = steps;
  tourIndex = idx;
  tourPaintStep();
}
function tourLayout() {
  if (!tourActive || tourLayout.frame) return;
  tourLayout.frame = requestAnimationFrame(() => {
    tourLayout.frame = 0;
    if (tourActive) tourSync();
  });
}
function tourAdvance() {
  if (!tourActive) return;
  if (tourIndex >= tourStepsNow.length - 1) { finishTour('done'); return; }
  tourIndex += 1;
  tourPaintStep();
}
function tourBack() {
  if (!tourActive || tourIndex <= 0) return;
  tourIndex -= 1;
  tourPaintStep();
}
function tourLayerOpen() {
  if (cloneLayer && cloneLayer.querySelector('.clone-menu')) return true;
  if (mb && mb.classList.contains('open')) return true;
  if (treeScopeOpen()) return true;
  if (document.querySelector('.qflag-form:not([hidden])')) return true;
  if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) return true;
  if (calcState.open) return true;
  if (quizOpen) return true;
  if (leaderboardOpen) return true;
  if (panelOpen()) return true;
  return false;
}
function tourKey(e) {
  if (!tourActive || e.key !== 'Escape') return;
  if (tourLayerOpen()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  finishTour('skipped');
}
function tourTight() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w <= 768 && h <= 700) return true;
  try { return !!window.matchMedia && matchMedia('(pointer: coarse) and (max-height: 520px)').matches } catch (e) { return false }
}
function tourChromeRefresh() {
  if (panelOpen()) placePanel();
  refreshEdgeHi();
  scheduleTreeCanvas();
  scheduleTreeCull();
  if (tourActive) tourLayout();
}
function tourHoldChrome() {
  tourChromeRestore = false;
  if (!document.documentElement.classList.contains('chrome-collapsed')) return;
  tourChromeRestore = true;
  applyChrome(false);
  tourChromeRefresh();
}
function tourReleaseChrome() {
  if (!tourChromeRestore) return;
  tourChromeRestore = false;
  applyChrome(true);
  tourChromeRefresh();
}
function teardownTour() {
  const releaseChrome = tourChromeRestore;
  tourChromeRestore = false;
  tourActive = false;
  tourStepsNow = [];
  tourIndex = 0;
  if (tourLayout.frame) { cancelAnimationFrame(tourLayout.frame); tourLayout.frame = 0; }
  document.removeEventListener('keydown', tourKey, true);
  window.removeEventListener('resize', tourLayout);
  const root = $('tourRoot');
  if (root) root.remove();
  document.body.style.pointerEvents = '';
  document.documentElement.style.pointerEvents = '';
  const hadTourClass = document.documentElement.classList.contains('tour-active');
  if (releaseChrome) applyChrome(true);
  document.documentElement.classList.remove('tour-active');
  if (releaseChrome || (hadTourClass && !document.documentElement.classList.contains('chrome-collapsed'))) tourChromeRefresh();
}
function finishTour(state) {
  if (state === 'done' || state === 'skipped') writeUi({ tour: state });
  teardownTour();
}
function startTour() {
  teardownTour();
  document.documentElement.classList.add('tour-active');
  tourHoldChrome();
  if (!tourChromeRestore && tourTight()) tourChromeRefresh();
  if (!tourCollect().length) {
    tourReleaseChrome();
    document.documentElement.classList.remove('tour-active');
    return;
  }
  writeUi({ tour: 'started' });
  tourActive = true;
  tourIndex = 0;
  tourStepsNow = [];
  const root = el('div', { id: 'tourRoot' });
  const card = el('div', {
    id: 'tourCard', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'tourTitle'
  });
  card.append(
    el('div', { class: 'tour-scroll' },
      el('p', { id: 'tourStep' }),
      el('h2', { id: 'tourTitle' }),
      el('p', { id: 'tourBody' })),
    el('div', { class: 'tour-acts' },
      el('button', { type: 'button', class: 'btn', id: 'tourBack', onclick: tourBack }, 'Back'),
      el('button', { type: 'button', class: 'btn', id: 'tourSkip', onclick: () => finishTour('skipped') }, 'Skip'),
      el('button', { type: 'button', class: 'btn primary', id: 'tourNext', onclick: tourAdvance }, 'Next')));
  root.append(card);
  document.body.append(root);
  document.addEventListener('keydown', tourKey, true);
  window.addEventListener('resize', tourLayout);
  tourWatchPanel();
  tourSync();
  const next = $('tourNext');
  if (next) next.focus({ preventScroll: true });
  if (tourChromeRestore) tourLayout();
}
function maybeAutoTour() {
  if (window.__skillgroveSkipTour) return;
  if (profileStandalone()) return;
  if (!storageOK || tourSeen()) return;
  // A focus link saves scope during boot. An unfinished tour is marked started
  // so that reload still shows it; any other saved progress stays a returning visit.
  if (readUi().tour !== 'started' && storedProgressAtLoad) return;
  startTour();
}

/* ====================== timed exam ====================== */
let examSession = null;
let examOpen = false;
let examGen = 0;
let examTimerHidden = false;
let examResumed = false;
let examLaunch = null;
let examBankFetch = null;
let examFetchActive = 0;
let examFetchPeak = 0;
let practiceExamMeta = {};
let practiceFetch = null;
let reviewGen = 0;
let reviewHoldCatalog = false;
let reviewGate = null;
const EXAM_FETCH_LIMIT = 6;

function formatExamDuration(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return h + ':' + String(m % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  return m + ':' + String(s % 60).padStart(2, '0');
}

function examMinutesPerQuestion(value) {
  let minutes = Number(value);
  if (!Number.isFinite(minutes)) minutes = 1.5;
  return Math.min(10, Math.max(0.5, minutes));
}

function examNotice(msg) {
  let n = $('examNotice');
  if (!n) {
    n = el('div', { id: 'examNotice', class: 'exam-notice', role: 'status' });
    n.append(el('span', { id: 'examNoticeText' }), el('button', { type: 'button', class: 'btn small', onclick: () => { n.hidden = true; } }, 'Dismiss'));
    document.body.append(n);
  }
  const text = $('examNoticeText');
  if (!msg) { n.hidden = true; if (text) text.textContent = ''; return; }
  if (text) text.textContent = msg;
  n.hidden = false;
}

function haltTreeGesture() {
  drag.on = false;
  drag.kind = '';
  pinch = null;
  if (touchPts && touchPts.clear) touchPts.clear();
  if (tv) tv.classList.remove('drag');
}

function syncExamChrome() {
  document.body.classList.toggle('exam-on', !!examOpen);
  const dash = $('tutorDashBtn');
  if (dash) dash.hidden = !!examOpen;
  if (examOpen && window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) {
    try { window.ElytraTutor.close(true); } catch (e) { }
  }
  if (examOpen) haltTreeGesture();
  syncTreeMount();
}

function ensureExamRoot() {
  let root = $('exam');
  if (root) return root;
  root = el('div', { id: 'exam', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Timed exam' });
  document.body.append(root);
  return root;
}

function examStep(dir) {
  if (!examSession || examSession.status !== 'running') return;
  if (dir < 0) examSession.prev(); else examSession.next();
  renderExam();
}

function examKeyCapture(e) {
  if (!examOpen) return;
  const tag = e.target && e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  if (e.key === 'Escape') {
    e.stopPropagation();
    if (mb && mb.classList.contains('open')) closeModal();
    return;
  }
  if (mb && mb.classList.contains('open')) { e.stopPropagation(); return; }
  if (typing) { e.stopPropagation(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); examStep(1); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); examStep(-1); return; }
  if (examSession && examSession.status === 'running' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const it = examSession.items[examSession.index];
    if (it && it.q && it.q.type === 'mc' && /^[1-4a-dA-D]$/.test(e.key)) {
      const i = '1234'.includes(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase());
      if (it.opts && i >= 0 && i < it.opts.length) {
        e.preventDefault();
        e.stopPropagation();
        examSession.answer(examSession.index, { chosen: i });
        renderExam();
        return;
      }
    }
  }
  e.stopPropagation();
}

function bindExamGuards() {
  if (bindExamGuards.done) return;
  bindExamGuards.done = true;
  document.addEventListener('keydown', examKeyCapture, true);
  const root = ensureExamRoot();
  const stop = e => { if (examOpen) e.stopPropagation(); };
  root.addEventListener('pointerdown', stop);
  root.addEventListener('pointermove', stop);
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('wheel', stop, { passive: true });
}

function markExamResultsSeen() {
  const session = examSession;
  if (!session || session.status !== 'finished' || session.resultsSeen === true) return;
  const key = session.storageKey || (window.SkillgroveExam && window.SkillgroveExam.STORAGE_KEY) || 'skilltree.exam.v1';
  let raw = null;
  try { raw = localStorage.getItem(key); }
  catch (e) { return; }
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; }
  catch (e) { return; }
  if (!data || data.sessionId !== session.id || data.status !== 'finished') return;
  if (data.resultsSeen === true) {
    session.resultsSeen = true;
    return;
  }
  data.resultsSeen = true;
  try {
    if (localStorage.getItem(key) !== raw) return;
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) { return; }
  session.resultsSeen = true;
}

function closeExamSurface() {
  const showingResults = examOpen && examSession && examSession.status === 'finished' && !!$('examScore');
  examOpen = false;
  const root = $('exam');
  if (root) root.classList.remove('open');
  syncExamChrome();
  if (showingResults) markExamResultsSeen();
}

function installPracticeIndex(listed) {
  practiceExamMeta = {};
  Object.keys(listed || {}).forEach(id => {
    const row = listed[id] || {};
    practiceExamMeta[id] = {
      id: id,
      title: row.title || id,
      courseId: row.courseId || row.course_id || '',
      file: row.file || '',
      questionCount: row.questionCount || 0,
      doc: null
    };
  });
}

function installExamScope(spec) {
  const boxId = spec && spec.boxId;
  if (!boxId) return;
  const skills = Array.isArray(spec.skills) ? spec.skills : [];
  boxById[boxId] = { id: boxId, title: spec.title || boxId, skills: skills.map(skill => skill.id), children: [] };
  skills.forEach(skill => {
    if (!skill || !skill.id) return;
    byId[skill.id] = { id: skill.id, name: skill.name || skill.id, prereqs: [] };
    const count = Math.max(0, Math.round(Number(skill.questionCount) || 0));
    bankMeta[skill.id] = { file: 'banks/' + skill.id + '.json', questionCount: count, rounds: { 1: count } };
    delete bankCache[skill.id];
  });
}

function installPracticeExams(list) {
  (list || []).forEach(row => {
    if (!row || !row.id) return;
    const doc = row.doc || null;
    practiceExamMeta[row.id] = {
      id: row.id,
      title: row.title || doc && doc.title || row.id,
      courseId: row.courseId || row.course_id || (doc && doc.course_id) || '',
      file: row.file || '',
      questionCount: row.questionCount || practicePartCount(doc),
      doc: doc
    };
  });
}

function practicePartCount(doc) {
  if (!doc || !Array.isArray(doc.questions)) return 0;
  let n = 0;
  doc.questions.forEach(q => {
    if (!q) return;
    if (q.type === 'super') n += Array.isArray(q.parts) ? q.parts.length : 0;
    else n += 1;
  });
  return n;
}

function practiceRows(doc) {
  const rows = [];
  (doc && doc.questions || []).forEach((q, index) => {
    if (!q) return;
    if (q.type === 'super') {
      (q.parts || []).forEach(part => rows.push(practiceRow(part, q, rows.length)));
    } else rows.push(practiceRow(q, null, index));
  });
  return rows;
}

function practiceRow(q, shared, index) {
  const ids = Array.isArray(q.skills) ? q.skills.map(id => String(id)) : [];
  const skills = ids.filter(Boolean).map(id => ({
    skillId: id,
    skillName: (byId[id] && byId[id].name) || id
  }));
  const skillId = skills.length ? skills[0].skillId : 'practice';
  const skillName = skills.length ? skills.map(skill => skill.skillName).join(', ') : skillId;
  const prompt = shared && shared.prompt ? shared.prompt + '\n\n' + (q.prompt || '') : (q.prompt || '');
  const question = Object.assign({}, q, { prompt: prompt });
  delete question.skills;
  delete question.parts;
  if (shared && shared.figure && !question.figure) {
    question.figure = shared.figure;
    question.figure_alt = shared.figure_alt || '';
  }
  const key = (shared && shared.id ? shared.id + ':' : '') + (q.id || index);
  return { skillId: skillId, skillName: skillName, skills: skills, question: question, key: key };
}

function examsForCourse(boxId) {
  return Object.keys(practiceExamMeta).map(id => practiceExamMeta[id]).filter(row => row && row.courseId === boxId);
}

function paintExamProgress(loaded, total) {
  const node = $('examLoading');
  if (!node) return;
  node.textContent = 'Loading questions ' + loaded + '/' + total;
}

function showExamLoading(loaded, total) {
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'loading';
  const wrap = el('div', { class: 'qwrap' });
  wrap.append(el('p', { id: 'examLoading', text: 'Loading questions ' + (loaded || 0) + '/' + (total || 0) }));
  wrap.append(el('div', { class: 'exam-actions' },
    el('button', { type: 'button', class: 'btn', id: 'examLoadCancel', onclick: () => cancelExamLoad() }, 'Cancel')));
  root.replaceChildren(wrap);
  syncExamChrome();
}

function showExamLoadError(text) {
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'error';
  const wrap = el('div', { class: 'qwrap' });
  wrap.append(el('p', { id: 'examLoadError', text: text }));
  wrap.append(el('div', { class: 'exam-actions' },
    el('button', { type: 'button', class: 'btn primary', id: 'examRetry', onclick: () => retryExamLoad() }, 'Retry'),
    el('button', { type: 'button', class: 'btn', id: 'examLoadCancel', onclick: () => cancelExamLoad() }, 'Back')));
  root.replaceChildren(wrap);
  syncExamChrome();
}

function cancelExamLoad() {
  examGen += 1;
  reviewGen += 1;
  examLaunch = null;
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) restoreExamSurface();
  else closeExamSurface();
}

function retryExamLoad() {
  const job = examLaunch;
  if (!job) { closeExamSurface(); return; }
  if (job.kind === 'practice') startPracticeExam(job.examId);
  else startCourseExam(job.boxId, job.opts || {});
}

function failExamLoad(gen, detail, lead) {
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  const text = (lead || 'The exam did not start. A question bank failed to load.') + (detail ? ' ' + detail : '');
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    examNotice(text);
    restoreExamSurface();
    return { ok: false, reason: 'load' };
  }
  examNotice('');
  showExamLoadError(text);
  return { ok: false, reason: 'load' };
}

async function readExamBank(skillId) {
  if (bankCache[skillId] && bankCache[skillId].length) return bankCache[skillId];
  if (examBankFetch) return examBankFetch(skillId);
  return fetchBank(skillId);
}

async function fetchExamBanks(ids, gen, onStep) {
  const loaded = new Map();
  const failed = [];
  let cursor = 0;
  const limit = Math.min(EXAM_FETCH_LIMIT, ids.length);
  async function one(id) {
    examFetchActive += 1;
    if (examFetchActive > examFetchPeak) examFetchPeak = examFetchActive;
    try {
      const bank = await readExamBank(id);
      if (gen !== examGen) return;
      if (!Array.isArray(bank) || !bank.length) failed.push(id);
      else loaded.set(id, bank);
    } catch (e) {
      if (gen !== examGen) return;
      failed.push(id);
    } finally {
      examFetchActive = Math.max(0, examFetchActive - 1);
    }
    if (gen === examGen && onStep) onStep();
  }
  async function worker() {
    while (gen === examGen) {
      const i = cursor;
      cursor += 1;
      if (i >= ids.length) return;
      await one(ids[i]);
    }
  }
  if (limit > 0) await Promise.all(Array.from({ length: limit }, () => worker()));
  return { loaded: loaded, failed: failed };
}

function restoreExamSurface() {
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    examOpen = true;
    renderExam();
  } else closeExamSurface();
}

function paintExamTimer() {
  const node = $('examTime');
  if (!node || !examSession) return;
  node.textContent = formatExamDuration(examSession.remainingMs());
}

function examCallbacks() {
  return {
    grade: gradePrepared,
    onTick() {
      if (!examSession || examSession.status !== 'running' || !examOpen) return;
      paintExamTimer();
    },
    onExpire() {
      finishExam('timeout');
    }
  };
}

function courseExamPools(boxId) {
  return getBoxDescendantSkills(boxId).filter(isPlayable).map(id => {
    const questions = bankCache[id];
    if (!questions || !questions.length) return null;
    const skill = byId[id];
    return { skillId: id, skillName: skill ? skill.name : id, questions: questions.slice() };
  }).filter(Boolean);
}

function prepareExamItem(row, i) {
  const prepared = prepareQ(row.question);
  const item = {
    key: (row.key || row.skillId || 'q') + '#' + i,
    skillId: row.skillId,
    skillName: row.skillName || row.skillId,
    q: prepared.q,
    perm: prepared.perm || null,
    opts: prepared.opts || null,
    ci: prepared.ci == null ? null : prepared.ci,
    reasonPerm: prepared.reasonPerm || null,
    chosen: null,
    picks: [],
    text: '',
    reason: null,
    flagged: false,
    touched: false
  };
  if (row.skills && row.skills.length) item.skills = row.skills.map(skill => ({
    skillId: String(skill.skillId),
    skillName: skill.skillName || String(skill.skillId)
  }));
  return item;
}

function examEntries(skillIds, failedIds) {
  return skillIds.map(id => ({
    skillId: id,
    skillName: (byId[id] && byId[id].name) || id,
    questionCount: failedIds.has(id) ? 0 : ((bankMeta[id] && bankMeta[id].questionCount) || 0)
  }));
}

async function startCourseExam(boxId, opts) {
  opts = opts || {};
  if (!window.SkillgroveExam) {
    examNotice('The exam runner did not load, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  if (!dataReady || !boxById[boxId]) {
    examNotice('That course is not available, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  const skillIds = getBoxDescendantSkills(boxId).filter(isPlayable);
  if (!skillIds.length) {
    examNotice('This scope has no playable skills yet, so the exam did not start.');
    return { ok: false, reason: 'empty' };
  }
  if (examLocked()) {
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  const gen = ++examGen;
  examFetchPeak = 0;
  const requested = Math.max(1, Math.round(Number(opts.count) || 20));
  examLaunch = { kind: 'course', boxId: boxId, opts: Object.assign({ count: requested }, opts) };
  await Promise.resolve();
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  closeModal();
  const failedIds = new Set();
  const readyBanks = new Map();
  skillIds.forEach(id => {
    if (bankCache[id] && bankCache[id].length) readyBanks.set(id, bankCache[id]);
  });
  const catalogTotal = examEntries(skillIds, failedIds).reduce((sum, row) => sum + row.questionCount, 0);
  const target = Math.min(requested, catalogTotal);
  showExamLoading(0, target);
  const paint = () => {
    if (gen !== examGen || !window.SkillgroveExam) return;
    const plan = window.SkillgroveExam.planEvenly(examEntries(skillIds, failedIds), requested);
    let ready = 0;
    plan.rows.forEach(row => { if (row.take > 0 && readyBanks.has(row.skillId)) ready += row.take; });
    paintExamProgress(ready, plan.total || target);
  };
  let guard = 0;
  let sampled = [];
  while (gen === examGen && guard < skillIds.length + 2) {
    guard += 1;
    const plan = window.SkillgroveExam.planEvenly(examEntries(skillIds, failedIds), requested);
    const need = [];
    plan.rows.forEach(row => {
      if (row.take > 0 && !readyBanks.has(row.skillId)) need.push(row.skillId);
    });
    paint();
    if (!need.length) {
      if (failedIds.size && plan.total < target) return failExamLoad(gen, '');
      const pools = plan.rows.filter(row => row.take > 0).map(row => ({
        skillId: row.skillId,
        skillName: row.skillName,
        questions: readyBanks.get(row.skillId).slice()
      }));
      sampled = window.SkillgroveExam.sampleEvenly(pools, requested);
      if (failedIds.size && sampled.length < target) return failExamLoad(gen, '');
      break;
    }
    const batch = await fetchExamBanks(need, gen, paint);
    if (gen !== examGen) return { ok: false, reason: 'stale' };
    let progressed = false;
    batch.failed.forEach(id => {
      if (!failedIds.has(id)) { failedIds.add(id); progressed = true; }
    });
    batch.loaded.forEach((bank, id) => {
      readyBanks.set(id, bank);
      progressed = true;
    });
    if (!progressed) return failExamLoad(gen, '');
  }
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  if (examLocked()) {
    examNotice(examLockMessage());
    restoreExamSurface();
    return { ok: false, reason: 'locked' };
  }
  if (!sampled.length) {
    examNotice('This scope has no questions to sample, so the exam did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'empty' };
  }
  const items = sampled.map(prepareExamItem);
  let timeLimitMs = Number(opts.timeLimitMs);
  if (!Number.isFinite(timeLimitMs) || timeLimitMs <= 0) {
    const minutes = examMinutesPerQuestion(opts.minutesPerQuestion);
    timeLimitMs = Math.round(minutes * 60 * 1000 * items.length);
  }
  const box = boxById[boxId];
  const session = window.SkillgroveExam.create(items, Object.assign({
    title: ((box && box.title) || 'Course') + ' exam',
    source: { kind: 'course', boxId: boxId },
    timeLimitMs: timeLimitMs
  }, examCallbacks()));
  examSession = session;
  examTimerHidden = false;
  if (!session.start()) {
    if (typeof session.dispose === 'function') session.dispose();
    examSession = null;
    closeExamSurface();
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  examOpen = true;
  renderExam();
  if (items.length < requested) examNotice('Only ' + items.length + ' questions were available in this scope.');
  else examNotice('');
  return { ok: true, count: items.length, reason: '' };
}

function catalogReadyForReview() {
  return !!dataReady && !reviewHoldCatalog;
}

async function fetchPracticeDoc(examId) {
  const meta = practiceExamMeta[examId];
  if (!meta) throw new Error('missing practice exam');
  if (practiceFetch) return practiceFetch(examId, meta);
  if (meta.doc) return meta.doc;
  if (!meta.file) throw new Error('missing practice exam');
  const res = await fetch(BASE_URL + meta.file);
  if (!res.ok) throw new Error(meta.file + ': ' + res.status);
  const doc = await res.json();
  meta.doc = doc;
  return doc;
}

async function startPracticeExam(examId) {
  if (!window.SkillgroveExam) {
    examNotice('The exam runner did not load, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  const meta = practiceExamMeta[examId];
  if (!meta) {
    examNotice('That practice exam is not available, so the exam did not start.');
    return { ok: false, reason: 'missing' };
  }
  if (examLocked()) {
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  const gen = ++examGen;
  examLaunch = { kind: 'practice', examId: examId };
  await Promise.resolve();
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  closeModal();
  const total = meta.questionCount || practicePartCount(meta.doc) || 1;
  showExamLoading(0, total);
  let doc = null;
  try {
    doc = await fetchPracticeDoc(examId);
  } catch (e) {
    if (gen !== examGen) return { ok: false, reason: 'stale' };
    return failExamLoad(gen, '', 'The practice exam did not load.');
  }
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  if (!dataReady) {
    examNotice('The course catalog is not ready, so the exam did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'early' };
  }
  const rows = practiceRows(doc);
  if (!rows.length) {
    examNotice('This practice exam has no questions, so it did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'empty' };
  }
  paintExamProgress(rows.length, rows.length);
  const items = rows.map(prepareExamItem);
  const minutes = examMinutesPerQuestion(1.5);
  const session = window.SkillgroveExam.create(items, Object.assign({
    title: (doc && doc.title) || meta.title || 'Practice exam',
    source: { kind: 'practice', examId: examId, courseId: meta.courseId || (doc && doc.course_id) || '' },
    timeLimitMs: Math.round(minutes * 60 * 1000 * items.length)
  }, examCallbacks()));
  examSession = session;
  examTimerHidden = false;
  if (!session.start()) {
    if (typeof session.dispose === 'function') session.dispose();
    examSession = null;
    closeExamSurface();
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  examOpen = true;
  renderExam();
  examNotice('');
  return { ok: true, count: items.length, reason: '' };
}

function practicePartKey(key) {
  const text = key == null ? '' : String(key);
  const cut = text.lastIndexOf('#');
  if (cut <= 0) return text;
  return /^\d+$/.test(text.slice(cut + 1)) ? text.slice(0, cut) : text;
}

function applyPracticeTags(session, doc) {
  if (!session || !doc || !catalogReadyForReview()) return;
  const byKey = new Map();
  practiceRows(doc).forEach(row => { if (row && row.key) byKey.set(row.key, row); });
  session.items.forEach(item => {
    const row = byKey.get(practicePartKey(item && item.key));
    if (!row || !row.skills || !row.skills.length) return;
    item.skills = row.skills.map(skill => ({
      skillId: skill.skillId,
      skillName: (byId[skill.skillId] && byId[skill.skillId].name) || skill.skillName
    }));
    item.skillId = item.skills[0].skillId;
    item.skillName = item.skills.map(skill => skill.skillName).join(', ');
  });
}

async function commitReviewLabels(session, gen) {
  if (gen !== reviewGen || !catalogReadyForReview() || !session || !session.id || !window.SkillgroveExam) return false;
  const key = window.SkillgroveExam.STORAGE_KEY;
  let raw = '';
  try { raw = localStorage.getItem(key) || ''; } catch (e) { return false; }
  if (!raw) return false;
  let data = null;
  try { data = JSON.parse(raw); } catch (e) { return false; }
  const fill = (record) => {
    if (!record || record.version !== 1 || record.sessionId !== session.id || record.status !== 'finished') return false;
    let changed = false;
    (record.questions || []).forEach(q => {
      if (!q || !q.skillId || q.skillName) return;
      const name = byId[q.skillId] && byId[q.skillId].name;
      if (!name || name === q.skillId) return;
      q.skillName = name;
      changed = true;
    });
    return changed;
  };
  if (!fill(data)) return false;
  if (reviewGate) await reviewGate;
  if (gen !== reviewGen || !catalogReadyForReview()) return false;
  let again = '';
  try { again = localStorage.getItem(key) || ''; } catch (e) { return false; }
  let current = null;
  try { current = again ? JSON.parse(again) : null; } catch (e) { return false; }
  if (!fill(current)) return false;
  try { localStorage.setItem(key, JSON.stringify(current)); } catch (e) { return false; }
  return true;
}

function reviewStorage() {
  try { return localStorage.getItem(window.SkillgroveExam.STORAGE_KEY) || ''; }
  catch (e) { return ''; }
}

function dismissReview() {
  reviewGen += 1;
  closeExamSurface();
}

async function openExamReview() {
  const gen = ++reviewGen;
  const before = reviewStorage();
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'review-loading';
  root.replaceChildren(el('div', { class: 'qwrap', id: 'examReviewPage' },
    el('p', { id: 'examReviewStatus', text: 'Loading review…' }),
    el('button', { type: 'button', class: 'btn', id: 'examReviewCancel', onclick: () => dismissReview() }, 'Back')));
  syncExamChrome();
  const loaded = loadStoredExam();
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
  const session = loaded && loaded.session;
  if (session && session.status === 'running') {
    if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: false };
    examSession = session;
    renderExam();
    return { ok: true, reason: 'running', saved: reviewStorage() !== before };
  }
  if (!session || session.status !== 'finished') {
    if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: false };
    root.dataset.state = 'review';
    root.replaceChildren(el('div', { class: 'qwrap', id: 'examReviewPage' },
      el('p', { id: 'examReviewEmpty', text: 'No saved exam to review.' }),
      el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => dismissReview() }, 'Back to the tree')));
    return { ok: false, reason: 'empty', saved: reviewStorage() !== before };
  }
  examSession = session;
  const source = session.source || {};
  if (source.kind === 'practice' && source.examId) {
    try {
      const doc = await fetchPracticeDoc(source.examId);
      if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
      applyPracticeTags(session, doc);
    } catch (e) {
      if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
      root.dataset.state = 'review';
      root.replaceChildren(el('div', { class: 'qwrap', id: 'examReviewPage' },
        el('p', { id: 'examReviewError', text: 'The review did not load. Nothing was saved.' }),
        el('button', { type: 'button', class: 'btn primary', id: 'examReviewRetry', onclick: () => openExamReview() }, 'Retry'),
        el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => dismissReview() }, 'Back to the tree')));
      return { ok: false, reason: 'load', saved: reviewStorage() !== before };
    }
  }
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
  const wrote = await commitReviewLabels(session, gen);
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: wrote };
  renderExam();
  const page = $('exam');
  if (page) page.dataset.state = 'review';
  return { ok: true, reason: catalogReadyForReview() ? '' : 'early', saved: !!wrote };
}

function examLockMessage() {
  return (window.SkillgroveExam && window.SkillgroveExam.LOCK_MESSAGE) || 'This exam is open in another tab. Close it there to continue here.';
}

function examLocked() {
  return !!(window.SkillgroveExam && window.SkillgroveExam.lockHeldByOther && window.SkillgroveExam.lockHeldByOther());
}

function loadStoredExam() {
  if (!window.SkillgroveExam || !window.SkillgroveExam.loadExam) {
    return { ok: false, discarded: false, reason: 'empty', session: null, expired: false };
  }
  return window.SkillgroveExam.loadExam(examCallbacks());
}

function applyLoadedExam(loaded) {
  if (!loaded) return null;
  if (loaded.reason === 'locked') {
    examNotice(examLockMessage());
    return null;
  }
  if (loaded.discarded) {
    examNotice('The saved exam was discarded (' + loaded.reason + ').');
    if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) return examSession;
    examSession = null;
    return null;
  }
  if (loaded.reason === 'empty' && examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    if (examSession.status === 'running' && examSession.remainingMs() <= 0 && typeof examSession.finish === 'function') examSession.finish('timeout');
    return examSession;
  }
  if (examSession && loaded.session && examSession.id === loaded.session.id && (examSession.status === 'running' || examSession.status === 'finished')) {
    return examSession;
  }
  examSession = loaded.session || null;
  return examSession;
}

function showLiveExam() {
  if (!examSession || (examSession.status !== 'running' && examSession.status !== 'finished')) return false;
  examTimerHidden = false;
  examOpen = true;
  renderExam();
  return true;
}

function resumeStoredExam() {
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  if (showLiveExam()) return;
  const session = applyLoadedExam(loadStoredExam());
  if (!session) {
    if (examOpen) closeExamSurface();
    return;
  }
  showLiveExam();
}

function beginNewExam(boxId) {
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  examGen += 1;
  closeExamSurface();
  if (examSession && typeof examSession.dispose === 'function') examSession.dispose();
  examSession = null;
  if (window.SkillgroveExam && window.SkillgroveExam.clearExam) window.SkillgroveExam.clearExam();
  openExamSetupForm(boxId || (mEl && mEl.dataset.examCourse) || '');
}

function openExamSetup(boxId) {
  closeTreeScope();
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  const session = applyLoadedExam(loadStoredExam());
  if (!session) {
    openExamSetupForm(boxId);
    return;
  }
  if (session.status === 'running') {
    openModal({
      title: 'Exam in progress',
      body: el('p', { text: 'A timed exam is still running on this device. The timer keeps going while you are away from it.' }),
      actions: [
        { label: 'Resume', kind: 'primary', id: 'examResume', onClick: () => resumeStoredExam() },
        { label: 'Replace', id: 'examReplace', onClick: () => beginNewExam(boxId) }
      ]
    });
    mEl.dataset.examCourse = boxId;
    return;
  }
  const timedOut = session.result && session.result.reason === 'timeout';
  openModal({
    title: timedOut ? 'Time ran out' : 'Submitted',
    body: el('p', { id: 'examEntryState', text: timedOut ? 'Time ran out' : 'Submitted' }),
    actions: [
      { label: 'Review results', kind: 'primary', id: 'examReviewResults', onClick: () => openExamReview() },
      { label: 'Start new exam', id: 'examStartNew', onClick: () => beginNewExam(boxId) }
    ]
  });
  mEl.dataset.examCourse = boxId;
}

function openExamSetupForm(boxId) {
  const box = boxById[boxId];
  if (!box) { examNotice('That course is not available.'); return; }
  const units = (box.children || []).map(id => boxById[id]).filter(Boolean);
  const body = el('div', { id: 'examSetup' });
  body.append(el('p', { text: 'Questions are sampled across the playable skills in the scope you pick. Coming-soon skills are skipped. This does not change mastery.' }));
  const scope = el('fieldset', { class: 'exam-field' });
  scope.append(el('legend', { text: 'Scope' }));
  const full = el('input', { type: 'radio', name: 'examScope', value: 'full' });
  full.checked = true;
  scope.append(el('label', {}, full, ' Full course'));
  units.forEach(unit => {
    scope.append(el('label', {}, el('input', { type: 'radio', name: 'examScope', value: unit.id }), ' ' + (unit.title || unit.id)));
  });
  const counts = el('fieldset', { class: 'exam-field' });
  counts.append(el('legend', { text: 'Questions' }));
  [10, 20, 30].forEach(n => {
    const input = el('input', { type: 'radio', name: 'examCount', value: String(n) });
    if (n === 20) input.checked = true;
    counts.append(el('label', {}, input, ' ' + n));
  });
  const minutes = el('input', { id: 'examMinutes', type: 'number', min: '0.5', max: '10', step: '0.5', value: '1.5', 'aria-label': 'Minutes per question' });
  const preview = el('p', { class: 'kv', id: 'examTimePreview' });
  const paint = () => {
    const countEl = body.querySelector('input[name="examCount"]:checked');
    const count = countEl ? Number(countEl.value) : 20;
    const per = examMinutesPerQuestion(minutes.value);
    const total = Math.round(count * per * 10) / 10;
    preview.textContent = count + ' questions · ' + total + ' minutes at ' + per + ' min each';
  };
  minutes.addEventListener('input', paint);
  counts.addEventListener('change', paint);
  body.append(scope, counts, el('label', { class: 'exam-minutes', for: 'examMinutes' }, 'Minutes per question'), minutes, preview);
  paint();
  appendPracticeChoices(body, boxId);
  body.append(el('button', { type: 'button', class: 'btn primary', id: 'examStart', onclick: () => beginFromSetup(boxId) }, 'Start exam'));
  openModal({ title: (box.title || 'Course') + ' exam', body, wide: true, actions: [{ label: 'Cancel', id: 'examCancel' }] });
}

function appendPracticeChoices(body, boxId) {
  const rows = examsForCourse(boxId);
  if (!rows.length) return;
  const list = el('fieldset', { class: 'exam-field', id: 'examPracticeList' });
  list.append(el('legend', { text: 'Practice exams' }));
  rows.forEach(row => {
    list.append(el('button', {
      type: 'button', class: 'btn exam-practice', 'data-practice': row.id,
      onclick: () => { startPracticeExam(row.id); }
    }, row.title || row.id));
  });
  body.append(list);
}

function beginFromSetup(boxId) {
  const setup = $('examSetup');
  let scopeId = boxId;
  let opts = null;
  if (setup) {
    const scopeEl = setup.querySelector('input[name="examScope"]:checked');
    const countEl = setup.querySelector('input[name="examCount"]:checked');
    const minutesEl = $('examMinutes');
    scopeId = scopeEl && scopeEl.value && scopeEl.value !== 'full' ? scopeEl.value : boxId;
    const count = countEl ? Number(countEl.value) : 20;
    opts = { count: count || 20, minutesPerQuestion: examMinutesPerQuestion(minutesEl ? minutesEl.value : 1.5) };
  } else if (examLaunch && examLaunch.kind === 'course') {
    scopeId = examLaunch.boxId;
    opts = examLaunch.opts;
  } else return;
  return startCourseExam(scopeId, opts || {});
}

function leaveExam() {
  closeExamSurface();
  if (examSession && examSession.status === 'running') toast('The exam timer keeps running. Open Exam on the course to resume.');
}

function confirmSubmitExam() {
  if (!examSession || examSession.status !== 'running') return;
  const items = examSession.items;
  const unanswered = items.filter(it => !window.SkillgroveExam.itemAnswered(it)).length;
  const flagged = items.filter(it => it.flagged).length;
  const flagText = flagged === 1 ? '1 is flagged.' : flagged + ' are flagged.';
  openModal({
    title: 'Submit exam?',
    body: el('p', { id: 'examConfirm', text: unanswered + ' of ' + items.length + ' questions are unanswered. ' + flagText }),
    actions: [
      { label: 'Submit', kind: 'primary', id: 'examConfirmSubmit', onClick: () => finishExam('submit') },
      { label: 'Keep working', id: 'examConfirmCancel' }
    ]
  });
}

function finishExam(reason) {
  if ($('examLoading') || finishExam.running) return;
  finishExam.running = true;
  try {
    const why = reason === 'timeout' ? 'timeout' : 'submit';
    if (examSession && examSession.status === 'running' && typeof examSession.finish === 'function') {
      examSession.finish(why);
    }
    if ($('examConfirm') && mb && mb.classList.contains('open')) closeModal();
    if (why === 'timeout' && !examOpen) return;
    if (examOpen && examSession) renderExam();
  } finally {
    finishExam.running = false;
  }
}

function renderExamQuestion(wrap, session) {
  const n = session.items.length;
  const index = session.index;
  const it = session.items[index];
  const bar = el('div', { class: 'exam-bar' });
  bar.append(el('button', { type: 'button', class: 'btn small', id: 'examLeave', onclick: leaveExam }, 'Leave'));
  bar.append(el('h2', { id: 'examTitle', text: session.title }));
  const time = el('span', { id: 'examTime', class: 'exam-time' + (examTimerHidden ? ' sr' : ''), role: 'timer' });
  time.textContent = formatExamDuration(session.remainingMs());
  bar.append(time);
  bar.append(el('button', {
    type: 'button', class: 'btn small', id: 'examTimerToggle', 'aria-pressed': examTimerHidden ? 'true' : 'false',
    onclick: () => { examTimerHidden = !examTimerHidden; renderExam(); }
  }, examTimerHidden ? 'Show timer' : 'Hide timer'));
  bar.append(el('button', {
    type: 'button', class: 'btn small' + (it.flagged ? ' hot' : ''), id: 'examFlag', 'aria-pressed': it.flagged ? 'true' : 'false',
    onclick: () => { session.flag(index); renderExam(); }
  }, it.flagged ? 'Flagged' : 'Flag'));
  bar.append(el('button', { type: 'button', class: 'btn primary', id: 'examSubmit', onclick: confirmSubmitExam }, 'Submit'));
  wrap.append(bar);
  const grid = el('div', { class: 'exam-grid', id: 'examGrid', role: 'navigation', 'aria-label': 'Questions' });
  session.items.forEach((item, i) => {
    const answered = window.SkillgroveExam.itemAnswered(item);
    let cls = 'exam-cell';
    if (i === index) cls += ' cur';
    if (answered) cls += ' answered';
    if (item.flagged) cls += ' flagged';
    const label = 'Question ' + (i + 1) + (item.flagged ? ', flagged' : '') + (answered ? ', answered' : ', unanswered');
    grid.append(el('button', {
      type: 'button', class: cls, 'data-i': String(i), 'aria-label': label, 'aria-current': i === index ? 'true' : 'false',
      onclick: () => { session.go(i); renderExam(); }
    }, String(i + 1)));
  });
  wrap.append(grid);
  wrap.append(el('div', { class: 'exam-actions' },
    el('button', { type: 'button', class: 'btn', id: 'examPrev', disabled: index === 0, onclick: () => { session.prev(); renderExam(); } }, 'Previous'),
    el('button', { type: 'button', class: 'btn', id: 'examNext', disabled: index === n - 1, onclick: () => { session.next(); renderExam(); } }, 'Next')));
  const card = el('div', { class: 'qcard' });
  card.append(el('div', { class: 'qn', id: 'examQn', tabindex: '-1', text: 'Question ' + (index + 1) + ' of ' + n }));
  const fig = figureNode(it.q);
  if (fig) card.append(fig);
  card.append(el('p', { class: 'qp', math: it.q.prompt, id: 'qPrompt', 'data-qid': it.q.id || '' }));
  try {
    fillQuestionBody(card, it, {
      reveal: false,
      showCheck: false,
      focusInput: false,
      onMC: i => { session.answer(index, { chosen: i }); renderExam(); },
      onMulti: i => {
        const picks = it.picks.slice();
        const at = picks.indexOf(i);
        if (at >= 0) picks.splice(at, 1); else picks.push(i);
        session.answer(index, { picks: picks });
        renderExam();
      },
      onMove: (i, dir) => {
        const perm = it.perm.slice();
        const j = i + dir;
        if (j < 0 || j >= perm.length) return;
        const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
        session.answer(index, { perm: perm, touched: true });
        renderExam();
      },
      onErrorStep: i => { session.answer(index, { chosen: i }); renderExam(); },
      onReason: i => { session.answer(index, { reason: i }); renderExam(); },
      onText: value => { session.answer(index, { text: value }); syncExamCell(index); }
    });
  } catch (e) {
    card.append(el('div', { class: 'note warn', text: 'This question could not be shown.' }));
  }
  wrap.append(card);
}

function renderExamResults(wrap, session) {
  const result = session.result;
  const card = el('div', { class: 'qcard result' });
  card.append(el('div', { class: 'qn', text: 'Exam results' }));
  card.append(el('h2', { id: 'examTitle', text: session.title }));
  if (result.reason === 'timeout') card.append(el('div', { class: 'note warn', id: 'examTimeout', text: 'Time is up. The exam was submitted.' }));
  const pct = result.total ? Math.round(100 * result.correct / result.total) : 0;
  card.append(el('div', { class: 'big', id: 'examScore', text: result.correct + ' / ' + result.total }));
  card.append(el('p', { id: 'examPercent', text: pct + '%' }));
  card.append(el('p', { id: 'examTimeUsed', text: 'Time used: ' + formatExamDuration(result.timeUsedMs) + ' of ' + formatExamDuration(result.timeLimitMs) }));
  card.append(el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => closeExamSurface() }, 'Back to the tree'));
  wrap.append(card);
  const missed = el('div', { class: 'qcard', id: 'examMissed' });
  missed.append(el('h3', { text: 'Missed skills' }));
  if (!result.missedSkills.length) missed.append(el('p', { text: 'No missed skills.' }));
  else {
    const list = el('div', { class: 'exam-miss' });
    result.missedSkills.forEach(row => {
      list.append(el('button', {
        type: 'button', class: 'btn small exam-skill-link', 'data-skill': row.skillId,
        onclick: () => openSkillFromExam(row.skillId)
      }, row.skillName + ' · ' + row.missed + ' missed'));
    });
    missed.append(list);
  }
  wrap.append(missed);
  const review = el('div', { id: 'examReview' });
  review.append(el('h3', { style: 'margin:18px 0 8px;font-size:14px;color:var(--ink2)', text: 'Explanations' }));
  result.items.forEach((it, i) => {
    const names = it.skills && it.skills.length
      ? it.skills.map(skill => skill.skillName || skill.skillId).join(', ')
      : (it.skillName || it.skillId);
    const label = names + (it.flagged ? ' · flagged' : '');
    review.append(questionExplanation(it, i, label));
    if (it.skills && it.skills.length) {
      const links = el('div', { class: 'exam-miss' });
      it.skills.forEach(skill => {
        links.append(el('button', {
          type: 'button', class: 'btn small exam-skill-link', 'data-skill': skill.skillId,
          onclick: () => openSkillFromExam(skill.skillId)
        }, skill.skillName || skill.skillId));
      });
      review.append(links);
    }
  });
  wrap.append(review);
}

function renderExam() {
  const session = examSession;
  const root = ensureExamRoot();
  if (!session) { closeExamSurface(); return; }
  bindExamGuards();
  root.classList.toggle('open', !!examOpen);
  root.dataset.state = session.result ? 'results' : 'running';
  root.setAttribute('aria-label', session.result ? 'Exam results' : 'Timed exam');
  const marker = session.result ? -2 : session.index;
  const wrap = el('div', { class: 'qwrap', id: session.result ? 'examReviewPage' : 'examRun' });
  if (session.result) renderExamResults(wrap, session);
  else renderExamQuestion(wrap, session);
  root.replaceChildren(wrap);
  if (renderExam.marker !== marker) root.scrollTop = 0;
  renderExam.marker = marker;
  syncExamChrome();
  if (!session.result) paintExamTimer();
  if (examOpen && session.status === 'finished') markExamResultsSeen();
}

function openSkillFromExam(id) {
  closeExamSurface();
  if (!byId[id]) { toast('That skill is no longer in the tree.'); return; }
  if (!selectionIsAll() && !skillInSelection(id)) {
    const next = new Set(selectedBoxes);
    (skillToBoxes[id] || []).forEach(boxId => {
      let cur = boxId;
      const seen = new Set();
      while (cur && !seen.has(cur)) { seen.add(cur); next.add(cur); cur = parentOfBox[cur]; }
    });
    if (next.size) setScope([...next]);
  }
  selectSkill(id, true);
}

function resumeSavedExam() {
  if (examResumed || profileStandalone()) return;
  examResumed = true;
  if (!window.SkillgroveExam) return;
  let loaded;
  try { loaded = loadStoredExam(); }
  catch (e) {
    examNotice('The saved exam could not be read, so it was discarded.');
    return;
  }
  const session = applyLoadedExam(loaded);
  if (examLocked()) {
    examNotice(examLockMessage());
    if (examSession && examSession.status === 'running') {
      if (window.SkillgroveExam.releaseLock) window.SkillgroveExam.releaseLock({ storageKey: examSession.storageKey });
      if (typeof examSession.dispose === 'function') examSession.dispose();
      examSession = null;
    }
    if (examOpen) closeExamSurface();
    return;
  }
  if (!session) return;
  const showFinished = session.status === 'finished' && !(loaded && loaded.expired) && session.resultsSeen !== true;
  if (session.status === 'running' || showFinished) showLiveExam();
}

function syncExamCell(index) {
  const session = examSession;
  if (!session || !session.items[index] || !window.SkillgroveExam) return;
  const cell = document.querySelector('#examGrid button[data-i="' + index + '"]');
  if (!cell) return;
  const item = session.items[index];
  const answered = window.SkillgroveExam.itemAnswered(item);
  cell.classList.toggle('answered', answered);
  cell.setAttribute('aria-label', 'Question ' + (index + 1) + (item.flagged ? ', flagged' : '') + (answered ? ', answered' : ', unanswered'));
}

function bindExamRemote() {
  if (bindExamRemote.done || !window.SkillgroveExam) return;
  bindExamRemote.done = true;
  window.SkillgroveExam.onRemote = function (info) {
    if (!info) return;
    if (info.locked) {
      if (!examSession || examSession.status !== 'running') return;
      if (info.key && examSession.storageKey && info.key !== examSession.storageKey) return;
      examNotice(examLockMessage());
      if (window.SkillgroveExam.releaseLock) window.SkillgroveExam.releaseLock({ storageKey: examSession.storageKey });
      if (typeof examSession.dispose === 'function') examSession.dispose();
      examSession = null;
      if (examOpen) closeExamSurface();
      return;
    }
    if (!info.finished || !examSession || examSession.status !== 'running') return;
    if (info.finished.sessionId !== examSession.id) return;
    if (typeof examSession.adoptFinished === 'function') examSession.adoptFinished(info.finished);
    if (examOpen) renderExam();
  };
}
bindExamRemote();

function resetTimedExam() {
  examGen += 1;
  reviewGen += 1;
  if (examSession && typeof examSession.dispose === 'function') examSession.dispose();
  examSession = null;
  closeExamSurface();
  if (window.SkillgroveExam && window.SkillgroveExam.clearExam) window.SkillgroveExam.clearExam();
  if (mb && mb.classList.contains('open')) closeModal();
  examNotice('');
}

function examSnapshot() {
  const session = examSession;
  if (!session) return null;
  return {
    open: examOpen,
    status: session.status,
    index: session.index,
    title: session.title,
    remainingMs: session.remainingMs(),
    endsAt: session.endsAt,
    startedAt: session.startedAt,
    flagged: session.items.map(it => !!it.flagged),
    answered: session.items.map(it => window.SkillgroveExam.itemAnswered(it)),
    chosen: session.items.map(it => it.chosen),
    skillIds: session.items.map(it => it.skillId),
    source: session.source,
    timers: window.SkillgroveExam.timerCount(),
    result: session.result ? {
      correct: session.result.correct,
      total: session.result.total,
      reason: session.result.reason,
      missed: session.result.missedSkills.map(row => row.skillId)
    } : null
  };
}

function masterySnapshot() {
  return JSON.stringify({
    skills: progress.skills,
    bestAttempts: progress.bestAttempts || null,
    todo: progress.todo || null,
    timing: timing
  });
}


/* ====================== keyboard ====================== */
function setupKeyboard() {
  document.addEventListener('keydown', e => {
    if (examOpen) {
      if (e.key === 'Escape' && mb && mb.classList.contains('open')) closeModal();
      return;
    }
    if (e.key === 'Escape') {
      if (cloneLayer && cloneLayer.querySelector('.clone-menu')) { closeCloneMenu(); return; }
      const openFlag = document.querySelector('.qflag-form:not([hidden])');
      if (mb.classList.contains('open')) closeModal();
      else if (treeScopeOpen()) closeTreeScope();
      else if (openFlag && window.SkillgroveTelemetry && window.SkillgroveTelemetry.dismissFlag) window.SkillgroveTelemetry.dismissFlag(openFlag);
      else if (openFlag) openFlag.hidden = true;
      else if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) window.ElytraTutor.close(true);
      else if (calcState.open) setCalcOpen(false, { restoreFocus: true });
      else if (quizOpen) leaveQuiz();
      else if (leaderboardOpen) closeLeaderboard(true);
      else if (panelOpen()) closePanel();
      return;
    }
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (quiz && !quiz.result && !mb.classList.contains('open')) {
      const it = quiz.items[quiz.i];
      if (it.q.type === 'mc' && !it.done && /^[1-4a-dA-D]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = '1234'.includes(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase()); if (i < it.opts.length) answerMC(i) }
    }
  });
}

/* ====================== ginkgo (?ui=ginkgo) ====================== */
let ginkgoReady = null;

function ginkgoAsset(file) {
  const tpl = document.getElementById('ginkgoAssets');
  const frag = tpl && tpl.content;
  if (!frag) return file + '?v=0';
  const nodes = frag.querySelectorAll('[src],[href]');
  for (const node of nodes) {
    const raw = node.getAttribute('src') || node.getAttribute('href') || '';
    if (raw === file || raw.startsWith(file + '?')) return raw;
  }
  return file + '?v=0';
}

function loadGinkgoScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(src));
    document.body.appendChild(script);
  });
}

function loadGinkgoAssets() {
  const shapeUrl = ginkgoAsset('tree-shape.json');
  const scripts = loadGinkgoScript(ginkgoAsset('ginkgo-icons.js'))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live.js')));
  const shapePromise = fetch(BASE_URL + shapeUrl).then(res => {
    if (!res.ok) throw new Error('tree-shape ' + res.status);
    return res.json();
  });
  return Promise.all([scripts, shapePromise]).then(pair => pair[1]);
}

function ginkgoChapters() {
  const courses = {};
  const boxes = (COLLECTIONS && COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!box || box.kind !== 'course') continue;
    const chapters = [];
    for (const childId of box.children || []) {
      const child = boxById[childId];
      if (!child || child.kind !== 'chapter') continue;
      const ids = [];
      for (const skillId of child.skills || []) {
        if (typeof skillId === 'string' && skillId) ids.push(skillId);
      }
      chapters.push({ id: child.id, title: child.title || child.id, skills: ids });
    }
    courses[box.id] = chapters;
  }
  return courses;
}

function ginkgoLabels() {
  const labels = {};
  const boxes = (COLLECTIONS && COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!box || box.kind !== 'course') continue;
    labels[box.id] = box.tab_title || box.title || box.id;
  }
  if (byId) {
    for (const id in byId) {
      const skill = byId[id];
      if (skill && skill.name && !labels[id]) labels[id] = skill.name;
    }
  }
  return labels;
}

function ginkgoState(id) {
  if (!byId[id] || !isPlayable(id)) return 'soon';
  const tier = tierOf(id);
  if (tier >= 4) return 'mastered';
  if (tier === 3) return 'level2';
  if (tier === 2) return 'level1';
  if (tier === 1) return 'practiced';
  if (isReady(id)) return 'ready';
  return 'unpracticed';
}

function ginkgoCamera() {
  const saved = readUi().ginkgo;
  if (!saved || typeof saved !== 'object') return null;
  if (!Number.isFinite(saved.x) || !Number.isFinite(saved.y) || !Number.isFinite(saved.k)) return null;
  return { x: saved.x, y: saved.y, k: saved.k };
}

function ginkgoHooks() {
  return {
    ready: () => !!(dataReady && byId),
    chapters: ginkgoChapters,
    labels: ginkgoLabels,
    stateOf: ginkgoState,
    prereqs: id => (byId[id] && byId[id].prereqs) || [],
    dependents: id => dependents[id] || [],
    select: id => selectSkill(id, false),
    writeCamera: cam => writeUi({ ginkgo: cam }),
    readCamera: ginkgoCamera,
    host: () => tv
  };
}

/* ====================== init ====================== */
async function init() {
  const wantGinkgo = ginkgoFlag() && !profileStandalone();
  if (wantGinkgo) {
    document.documentElement.dataset.ui = 'ginkgo';
    ginkgoReady = loadGinkgoAssets();
  }
  syncCalcWidthFromStore();
  document.addEventListener('skillgrove-sky', ev => {
    if (ev.detail && ev.detail.nightChanged) {
      applyEdgeColors();
      scheduleTreeCanvas();
    }
  });
  document.addEventListener('visibilitychange', onCanvasVisibility);
  setupChrome();
  const loading = $('loadingOverlay');
  const layoutPromise = fetch(BASE_URL + 'layout-precompute.json').then(r => r.ok ? r.json() : null).catch(() => null);
  const ok = await loadManifest();
  
  if (!ok) {
    if (wantGinkgo) delete document.documentElement.dataset.ui;
    loading.innerHTML = `<div style="text-align:center;padding:40px"><h2 style="color:#e5484d">Failed to load</h2><p>${loadError}</p><button class="btn primary" onclick="location.reload()">Retry</button></div>`;
    return;
  }
  
  const keepLoading = !profileStandalone();
  
  initData();
  playable = skills.filter(s => isPlayable(s.id));
  allEdges = []; skills.forEach(s => s.prereqs.forEach(p => allEdges.push([p, s.id])));
  
  world = $('world');
  tv = $('treeView');
  edgesSvg = $('edges');
  setupEdgeHi();
  panel = $('panel');
  quizEl = $('quiz');
  mb = $('modalBack');
  mEl = $('modal');
  
  loadProgress();
  applyPlayablePref();
  syncNightControl();
  installMusic();
  loadTiming();
  const placeBtn = $('btnPlace');
  if (placeBtn) placeBtn.addEventListener('click', () => startDiagnostic());
  syncPlaceButton();
  if (profileStandalone()) cleanProfileUrl();
  else bootFocus();
  $('playableNote').textContent = `${playable.length} of ${skills.length} skills ready`;
  const savedUi = readUi();
  if (savedUi.view === 'grid') filter.view = 'grid';
  if (Object.prototype.hasOwnProperty.call(savedUi, 'rows')) {
    const savedRows = knownRowMode(savedUi.rows);
    if (savedRows) rowMode = savedRows;
    if (savedUi.rows !== rowMode) writeUi({ rows: rowMode });
  }
  adoptLayoutBank(await layoutPromise);
  buildTree(); legendBuild(); buildControls();
  if (selectedBoxes.size === 0) scopePanelOpen = true;
  syncScopePicker();
  syncFocusPrompt();
  // The loading cover is still up. Yield so placing the tree and homing the
  // camera are separate turns, each under the long-task budget.
  await new Promise(r => setTimeout(r, 0));
  applySavedLayout(false);
  if (wantGinkgo) {
    try {
      const shape = await ginkgoReady;
      if (!window.GinkgoLive || !shape) throw new Error('ginkgo');
      window.GinkgoLive.start(ginkgoHooks(), shape);
      syncSkyBodies();
    } catch (e) {
      delete document.documentElement.dataset.ui;
      showLayout(layoutMode, false);
    }
  }
  await new Promise(r => setTimeout(r, 0));
  refreshAll(); setView(filter.view);
  goHome(false);
  if (keepLoading) loading.remove();
  openSkillFromUrl();
  
  setupPanZoom();
  bindTileEvents();
  watchSurfaces();
  setupKeyboard();
  bindExamGuards();
  
  const profileLink = $('btnProfile');
  if (profileLink) profileLink.addEventListener('click', e => {
    const href = ownProfilePath();
    profileLink.setAttribute('href', href);
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    location.assign(href);
  });
  $('profileClose').onclick = () => closeProfilePage();
  $('profileSignIn').onclick = () => { if (window.SkillgroveAuth) window.SkillgroveAuth.openSignIn(); };
  $('profileSave').onclick = () => { saveProfile(); };
  const agentCreate = $('agentCodeCreate');
  const agentRevoke = $('agentCodeRevoke');
  if (agentCreate) agentCreate.onclick = () => { createAgentCode(); };
  if (agentRevoke) agentRevoke.onclick = () => { revokeAgentCode(); };
  $('btnExport').onclick = () => exportProgress();
  $('btnImport').onclick = () => $('fileIn').click();
  $('fileIn').onchange = e => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = '' };
  $('btnReset').onclick = () => resetProgress();
  $('btnQueue').onclick = openQueue;
  $('btnHelp').onclick = openHelp;
  $('btnFeedback').onclick = openFeedback;
  $('btnContribute').onclick = openContribute;
  mb.addEventListener('mousedown', e => { if (e.target === mb) closeModal() });
  const scopeBack = $('treeScopeBack');
  if (scopeBack) scopeBack.addEventListener('click', e => { if (e.target === scopeBack) closeTreeScope(); });
  const scopeBtn = $('treeScopeBtn');
  if (scopeBtn) scopeBtn.addEventListener('click', e => { e.stopPropagation(); if (treeScopeOpen()) closeTreeScope(); else openTreeScope(); });
  const scopeClose = $('treeScopeClose');
  if (scopeClose) scopeClose.addEventListener('click', () => closeTreeScope());
  window.addEventListener('resize', () => { syncViewport(); if (panelOpen()) placePanel(); refreshEdgeHi(); scheduleTreeCull(); if (calcState.open) drawCalc(); });
  watchWorldCamera();
  
  window.__skillgrove = {
    version: APP_VERSION, storageOK: () => storageOK, layout: () => layout, mode: () => layoutMode,
    rows: () => rowMode,
    dom: () => ({
      tiles: document.querySelectorAll('#world .tile').length,
      edges: document.querySelectorAll('#edges *').length,
      places: ((curL() && curL().places) || []).length,
      parked: !!(tv && !tv.isConnected),
      scope: document.querySelectorAll('#treeScopeBack *').length
    }),
    setRows: mode => { setRowMode(mode, false); return rowMode; },
    layoutSource: () => layoutSource,
    layoutKey: (ids, edges, mode) => layoutCacheKey(ids, edges, knownRowMode(mode) || 'methodical'),
    layoutPositions: (ids, edges, mode) => layoutPositionsFor(ids, edges, mode),
    layoutPick: (ids, edges, mode) => layoutPickFor(ids, edges, mode),
    installLayoutCache: (mode, key, layout) => installLayoutCache(mode, key, layout),
    readyOrder: () => readySkillsOrdered().map(s => s.id),
    planLayers: scope => {
      const g = planGraph(scope === undefined ? null : scope);
      return assignRowLayers(g.ids, planEdges(g), rowMode);
    },
    frame: ids => frameOn(ids),
    timing: () => timing,
    plan: (scratch, scope) => runPlan(!!scratch, scope), planState: () => planState,
    ready: () => skills.filter(s => isReady(s.id)).map(s => s.id), playableIds: () => playable.map(s => s.id),
    retired: () => (DATA && DATA.retired) || {},
    qa: { bankMeta: () => bankMeta, bankCache: () => bankCache, fetchBank, prepareQ, renderQuiz, setQuiz: q => { quiz = q }, startQuiz, closeQuizUI, openQuiz: () => quizEl.classList.add('open'), figureNode, katexErrors: () => window.__katexErrors },
    explainers: { meta: () => explainerMeta, cache: () => explainerCache, fetch: fetchExplainer, has: hasExplainer, open: openExplainer, fill: fillExplainerBody },
    lights: { mode: () => lightsMode, threshold: LIGHTS_THRESHOLD, minZoom: MINS, dotFactor: lightDotFactor, setScale: s => { view.s = s; applyView(); } },
    camera: () => ({ x: view.x, y: view.y, s: view.s }),
    focus: id => { focusTile(id); return id; },
    canvas: {
      stats: () => treeCanvasStats,
      twinkle: () => ({ on: !!(lightsMode && canvasMotionOn()), lower: false }),
      bench: benchCanvas,
      benchZoomed: benchZoomed
    },
    collections: { 
      data: () => COLLECTIONS, boxById: () => boxById, skillToBoxes: () => skillToBoxes, getSkillBox, getSkillColorIndex,
      selected: () => selectedInOrder(), setSelected: (ids, opts) => setScope(ids, opts),
      filter: () => scopeForPlan(), setFilter: ids => setScope(ids), scope: () => scopeForPlan(),
      focus: () => focusQueryValue(), aliases: () => Object.assign({}, FOCUS_SHORT_TO_ID),
      getBoxSkills, getBoxDescendantSkills, skillInBox
    },
    university: {
      choice: () => activeUniversity(),
      visibleIds: (boxes, university) => {
        const hidden = hiddenVersionIdSet(boxes, university);
        return (boxes || []).filter(box => box && !hidden.has(box.id)).map(box => box.id);
      },
      migrate: (ids, boxes, university) => migrateVersionSelection(ids, boxes, university)
    },
    queue,
    calculator: {
      reset: resetQuizCalculator,
      snapshot: () => ({
        open: !!calcState.open,
        rows: calcState.rows.slice(),
        exprs: calcState.exprs.slice(),
        view: calcState.view ? { x0: calcState.view.x0, x1: calcState.view.x1, y0: calcState.view.y0, y1: calcState.view.y1 } : null,
        viewPinned: !!calcState.viewPinned,
        fitKey: calcState.fitKey
      })
    },
    tutorSnapshot: tutorSnapshot,
    tutorDashboard: tutorDashboard,
    todo: { list: todoList, add: addTodo, remove: removeTodo, move: moveTodo, queueSession: queueNextSession },
    savedPlan: () => savedPlanNow(),
    currentSession: () => currentPlanSession(),
    outsidePrereqs: () => outsidePrereqsNow(),
    setOutsidePrereqs: mode => setOutsidePrereqs(mode),
    calculatePlan: () => calculateAndSavePlan(),
    telemetry: {
      on: fn => {
        if (typeof fn !== 'function') return;
        const first = !sgListeners.length;
        sgListeners.push(fn);
        if (!first || !sgPending.length) return;
        const queued = sgPending.splice(0, sgPending.length);
        queued.forEach(item => { try { fn(item.type, item.detail); } catch (err) { } });
      },
      quiz: () => (quiz && !quiz.result) ? { skill_id: quiz.id, round: quiz.round, mode: quiz.mode, q_index: quiz.i, q_count: quiz.items.length } : null
    },
    exams: { list: examsNow, add: addExamRecord, update: updateExamRecord, remove: removeExam, view: (id, today) => { const exam = examsNow().find(e => e.id === id); return exam ? examView(exam, today) : null } },
    timedExam: {
      launch: startCourseExam,
      pools: courseExamPools,
      sample: (pools, count, rng) => window.SkillgroveExam && window.SkillgroveExam.sampleEvenly(pools, count, rng),
      plan: (entries, count) => window.SkillgroveExam && window.SkillgroveExam.planEvenly(entries, count),
      fetchPeak: () => examFetchPeak,
      resetFetchPeak: () => { examFetchPeak = 0; examFetchActive = 0; },
      setBankFetch: fn => { examBankFetch = typeof fn === 'function' ? fn : null; },
      installScope: installExamScope,
      installPractice: installPracticeExams,
      startPractice: startPracticeExam,
      openReview: openExamReview,
      holdCatalog: on => { reviewHoldCatalog = !!on; },
      holdReviewSave: gate => { reviewGate = gate || null; },
      setPracticeFetch: fn => { practiceFetch = typeof fn === 'function' ? fn : null; },
      cancelLoad: cancelExamLoad,
      snapshot: examSnapshot,
      mastery: masterySnapshot,
      storageKey: () => (window.SkillgroveExam && window.SkillgroveExam.STORAGE_KEY) || 'skilltree.exam.v1',
      submit: () => finishExam('submit'),
      entry: boxId => openExamSetup(boxId),
      resume: () => resumeStoredExam(),
      replace: boxId => beginNewExam(boxId),
      boot: () => { examResumed = false; resumeSavedExam(); },
      expire: () => {
        if (!examSession || (examSession.status !== 'running' && examSession.status !== 'finished')) {
          applyLoadedExam(loadStoredExam());
        }
        finishExam('timeout');
      },
      reset: () => resetTimedExam(),
      fillText: (index, text) => {
        if (!examSession || !examSession.items[index] || examSession.status !== 'running') return;
        const item = examSession.items[index];
        item.q = Object.assign({}, item.q, { type: 'numeric' });
        examSession.answer(index, { text: text });
        syncExamCell(index);
      },
      setPrompt: (index, text) => {
        if (!examSession || !examSession.items[index] || !examSession.items[index].q) return;
        examSession.items[index].q = Object.assign({}, examSession.items[index].q, { prompt: text });
        renderExam();
      }
    },
    openModal, toast, reloadProgress, reloadTiming: loadTiming, refreshAll, toggleGroup,
    onAuthChange: () => {
      syncProfileLink();
      refreshAccountNudge();
      syncLocalEffort();
      const page = $('profilePage');
      const editor = $('profileEditor');
      if (profileStandalone() && profileRouteInflight > 0) {
        openRoutedProfile();
        return;
      }
      if (!page || page.hidden) return;
      if (editor && !editor.hidden) {
        loadOwnProfile();
        return;
      }
      if (profileStandalone()) openRoutedProfile();
    },
    profile: {
      ready: () => leaderboardReady,
      skillsCompleted,
      href: publicProfileHref
    }
  };
  
  const authReady = window.SkillgroveAuth ? window.SkillgroveAuth.init() : null;
  syncProfileLink();
  try { window.SkillgroveTelemetry && window.SkillgroveTelemetry.start(); } catch (e) { }
  await loadLeaderboard();
  if (authReady) await authReady;
  if (profileStandalone()) {
    try {
      await openRoutedProfile();
      while (latestProfileRoute) {
        const pending = latestProfileRoute;
        try { await pending; } catch (e) { }
        if (pending === latestProfileRoute) break;
      }
    } finally {
      if (loading.parentNode) loading.remove();
    }
  }
  resumeSavedExam();
  syncTreeMount();
  maybeAutoTour();
  if (window.__skillgrove) window.__skillgrove.tourReady = true;
}

init();
})();
