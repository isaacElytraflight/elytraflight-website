/* Skill Tree — Learning-plan simulation and the plan dialog.
   Shares live state through the non-enumerable globalThis.SkillgroveApp object.
   Other modules reach its bindings through the factory parameter. */
(function (root, factory) {
  if (!Object.prototype.hasOwnProperty.call(root, 'SkillgroveApp')) {
    Object.defineProperty(root, 'SkillgroveApp', {
      value: Object.create(null),
      writable: true,
      configurable: true
    });
  }
  factory(root.SkillgroveApp);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (app) {
  'use strict';


/* ====================== learning plan (course simulation) ====================== */
const TKEY = 'skilltree.timing.v1';
const Sim = window.SkillSim;
let timing;

function loadTiming() { timing = Sim.normalizeTiming(null); try { const r = localStorage.getItem(TKEY); if (r) timing = Sim.normalizeTiming(JSON.parse(r)) } catch (e) { } }
function saveTiming() { if (!app.storageOK) return; try { localStorage.setItem(TKEY, JSON.stringify(timing)) } catch (e) { } }

function recordTiming(kind, seconds) {
  const r = Sim.addSample(timing[kind], seconds, Date.now());
  if (r.added) { timing[kind] = r.list; saveTiming() }
  return r.added;
}

const planState = { scratch: false, open: null };

function scopePayloadFromSelection() {
  return (app.selectionIsAll() || !app.allBoxIds().length) ? { v: 2, all: true } : { v: 2, boxes: app.selectedInOrder() };
}
function applyFocusSelection(norm) {
  if (!norm) { app.selectedBoxes = new Set(); return; }
  if (norm.all) { app.selectedBoxes = new Set(app.allBoxIds()); return; }
  const next = new Set();
  (norm.boxes || []).forEach(id => { if (app.boxById[id]) next.add(id); });
  app.selectedBoxes = next;
}
function applyScopeValue(norm) {
  if (!norm) return false;
  applyFocusSelection(norm);
  return true;
}
function shortForBox(id) {
  for (const short in app.FOCUS_SHORT_TO_ID) if (app.FOCUS_SHORT_TO_ID[short] === id) return short;
  return id;
}
function resolveFocusToken(tok) {
  if (!tok) return null;
  if (app.boxById[tok]) return tok;
  const full = app.FOCUS_SHORT_TO_ID[tok];
  if (full && app.boxById[full]) return full;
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
  if (app.selectionIsAll()) return 'all';
  return app.selectedInOrder().map(shortForBox).join(',');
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
  if (app.progress && app.progress.scope != null && Mig) {
    const norm = Mig.normalizeScope(app.progress.scope);
    if (norm) return norm;
  }
  /* Before migrate.js loads, keep a v2 scope object instead of treating the
     JSON mirror as a single legacy box id. */
  if (!Mig && app.progress && app.progress.scope && typeof app.progress.scope === 'object' && app.progress.scope.v === 2) {
    return app.progress.scope;
  }
  if (!Mig && app.progress && Array.isArray(app.progress.scope)) {
    return { v: 2, boxes: app.progress.scope.filter(id => typeof id === 'string' && id) };
  }
  if (!Mig && app.progress && app.progress.scope && typeof app.progress.scope === 'object'
      && Array.isArray(app.progress.scope.boxes)) {
    return { v: 2, boxes: app.progress.scope.boxes.filter(id => typeof id === 'string' && id) };
  }
  let raw = null;
  try { raw = localStorage.getItem(app.PLAN_SCOPE_KEY); } catch (e) { return null; }
  if (!raw) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  if (Mig) {
    const norm = Mig.normalizeScope(parsed != null ? parsed : raw);
    if (norm) return norm;
  }
  if (!Mig && parsed && typeof parsed === 'object' && parsed.v === 2) return parsed;
  /* A failed migrate load must not treat a legacy array or {boxes} object as
     one box id. That rewrite used to save an empty scope over the real one. */
  if (!Mig && Array.isArray(parsed)) {
    return { v: 2, boxes: parsed.filter(id => typeof id === 'string' && id) };
  }
  if (!Mig && parsed && typeof parsed === 'object' && Array.isArray(parsed.boxes)) {
    return { v: 2, boxes: parsed.boxes.filter(id => typeof id === 'string' && id) };
  }
  if (typeof raw === 'string' && raw && raw.charAt(0) !== '{' && raw.charAt(0) !== '[') {
    return { v: 2, boxes: [raw] };
  }
  return null;
}
function writeFocusUrl() {
  if (app.profileStandalone()) {
    app.cleanProfileUrl();
    return;
  }
  const cur = new URLSearchParams(location.search);
  const value = focusQueryValue();
  const parts = ['focus=' + (value ? value.split(',').map(encodeFocusToken).join(',') : '')];
  if (cur.has('skill')) {
    const id = (cur.get('skill') || '').trim();
    if (app.byId && app.byId[id]) parts.push('skill=' + encodeURIComponent(id));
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
    app.maybeMigrateVersions();
    savePlanScope();
    writeFocusUrl();
  } else {
    const saved = readSavedScope();
    if (saved) {
      applyFocusSelection(saved);
      app.maybeMigrateVersions();
      /* Do not rewrite storage until migrate.js has normalized a legacy scope. */
      if (window.SkillgroveMigrate) savePlanScope();
      writeFocusUrl();
    } else app.selectedBoxes = new Set(app.allBoxIds());
  }
  app.sgEmit('focus', { all: app.selectionIsAll(), boxes: app.selectionIsAll() ? [] : app.selectedInOrder() });
}
function openSkillFromUrl() {
  const params = new URLSearchParams(location.search);
  if (!params.has('skill')) return;
  const id = (params.get('skill') || '').trim();
  if (app.byId[id]) { app.selectSkill(id, true); return; }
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
  const changed = !scopePayloadEqual(app.progress.scope, payload);
  app.progress.scope = payload;
  let mirror = null;
  try { mirror = localStorage.getItem(app.PLAN_SCOPE_KEY); } catch (e) { }
  const mirrorText = JSON.stringify(payload);
  if (changed) app.saveProgress();
  if (mirror !== mirrorText && app.storageOK) {
    try { localStorage.setItem(app.PLAN_SCOPE_KEY, mirrorText); } catch (e) { }
  }
}
function reloadProgress() {
  app.loadProgress();
  app.applyPlayablePref();
  app.syncPlayableControl();
  app.syncNightControl();
  app.syncMusicControls();
  app.applyMusicTransport(false);
  const saved = readSavedScope();
  if (saved) {
    applyFocusSelection(saved);
    app.maybeMigrateVersions();
    if (window.SkillgroveMigrate) savePlanScope();
    writeFocusUrl();
  }
  app.renderTodo();
  app.refreshAll();
  app.syncFocusPrompt();
  if (app.selected) { if (app.byId[app.selected]) app.renderPanel(); else app.closePanel(); }
}

function knownOutsidePrereqs(raw) {
  return raw === 'ignore' || raw === 'level2' || raw === 'master' ? raw : null;
}
function readOutsideMirror() {
  try { return knownOutsidePrereqs(localStorage.getItem(app.OUTSIDE_KEY)); } catch (e) { return null; }
}
function writeOutsideMirror(mode) {
  if (!app.storageOK) return;
  try {
    if (localStorage.getItem(app.OUTSIDE_KEY) !== mode) localStorage.setItem(app.OUTSIDE_KEY, mode);
  } catch (e) { }
}
function outsidePrereqsNow() {
  return knownOutsidePrereqs(app.progress && app.progress.outsidePrereqs) || readOutsideMirror() || 'level2';
}
function setOutsidePrereqs(mode) {
  const next = knownOutsidePrereqs(mode) || 'level2';
  if (app.progress.outsidePrereqs !== next) {
    app.progress.outsidePrereqs = next;
    app.saveProgress();
  }
  writeOutsideMirror(next);
  const sel = app.$('planOutside');
  if (sel && sel.value !== next) sel.value = next;
  return next;
}
function planLookup() {
  return {
    prereqs: id => (app.byId[id] && app.byId[id].prereqs) || [],
    playable: id => app.isPlayable(id),
    top: id => { let t = 0; while (app.hasRound(id, t + 1)) t++; return t; }
  };
}
function planGraph(scope) {
  const legacyAll = scope == null || scope === '' || (typeof scope === 'string' && !app.boxById[scope]);
  if (!legacyAll) {
    const inBox = app.unionSkillIds(scope) || new Set();
    const targetIds = app.playable.filter(s => s.id !== 'start-here' && inBox.has(s.id)).map(s => s.id);
    return Sim.planSkillGraph(targetIds, planLookup(), outsidePrereqsNow());
  }
  const ids = app.playable.map(s => s.id).filter(id => id !== 'start-here'), prereqs = {}, maxTier = {};
  ids.forEach(id => {
    prereqs[id] = app.byId[id].prereqs.filter(p => p !== 'start-here' && ids.includes(p));
    let t = 0; while (app.hasRound(id, t + 1)) t++;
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
    rowLayers: app.assignRowLayers(graph.ids, planEdges(graph), app.rowMode)
  };
}
function runPlan(scratch, scope) {
  const use = scope === undefined ? app.scopeForPlan() : scope;
  const g = planGraph(use), start = {};
  if (!scratch) g.ids.forEach(id => start[id] = app.tierOf(id));
  const result = Sim.simulate(g, start, simulateOpts(g));
  result.extras = g.extras || [];
  result.scopeBoxId = use;
  return result;
}

function renderPlanBadge() {
  const b = app.$('planCount');
  const btn = app.$('todoPlan');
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
      const barNote = i === k - 1 && t === app.READY_TIER && outsideNote ? ' ' + outsideNote : '';
      svg.append(sv('rect', { x: cx - bw / 2, y: y(acc + v), width: bw, height: y(acc) - y(acc + v), fill: TIER_COL[t], stroke: '#fff', 'stroke-width': .6 }, sv('title', {}, `${i === 0 ? 'Start' : 'After session ' + c.n}: ${v} skill${v === 1 ? '' : 's'} at ${app.TIERS[t]}${barNote}`))); acc += v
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
  const raw = app.progress && app.progress.savedPlan;
  if (!raw || !Mig || !Mig.normalizeSavedPlan) return null;
  return Mig.normalizeSavedPlan(raw);
}
function planItemPending(it) {
  if (!it || (it.type !== 'skill' && it.type !== 'challenge') || typeof it.id !== 'string') return false;
  if (!app.byId[it.id]) return false;
  const tier = app.tierOf(it.id);
  if (it.type === 'skill') return tier < 1;
  const from = app.todoStartLevel(it);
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
  const plan = app.progress && app.progress.savedPlan;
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
    app.saveProgress();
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
  app.saveProgress();
}
function todoDailyGoalNode() {
  const plan = savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions) || !plan.sessions.length) return null;
  const today = Sim.localISODate(new Date());
  const done = plan.dailyDone;
  const count = done && done.date === today && Array.isArray(done.ids) ? done.ids.length : 0;
  const text = dailyGoalText(count);
  return app.el('div', {
    class: 'plan-status todo-daily',
    id: 'todoDailyGoal',
    'aria-label': "Today's goal, " + text
  }, app.el('span', { class: 'plan-status-k', text: 'TODAY' }), app.el('span', { class: 'todo-daily-v', text }));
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
  return app.el('div', {
    class: 'plan-status plan-status-' + view.kind,
    id,
    'aria-label': 'TODAY, ' + view.text
  }, app.el('span', { class: 'plan-status-k', text: 'TODAY' }), app.el('span', { class: 'plan-status-v', text: view.text }));
}
function upcomingExamEntries(today) {
  today = today || Sim.localISODate(new Date());
  const list = [];
  app.examsNow().forEach((exam, index) => {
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
  const current = app.examsNow().map(examPlanSnapshot);
  return Sim.savedExamPlanStale(plan.exams, current, today);
}
function examSkillGraph(exam) {
  if (exam.box) {
    if (!app.boxById[exam.box]) return { ids: [], extras: [] };
    return planGraph(exam.box);
  }
  const ids = (exam.skills || []).filter(id => app.byId[id] && app.isPlayable(id));
  return app.graphForSkillIds(ids);
}
function calculateAndSavePlan() {
  const today = Sim.localISODate(new Date());
  const upcoming = upcomingExamEntries(today);
  if (!upcoming.length) {
    app.toast('Add an exam, then calculate and save a plan.');
    return null;
  }
  const outsideMode = outsidePrereqsNow();
  app.progress.outsidePrereqs = outsideMode;
  writeOutsideMirror(outsideMode);
  const est = planEstimates();
  const plans = [];
  const graphs = [];
  const scopeIds = [];
  const seenScope = new Set();
  upcoming.forEach(({ exam, index }) => {
    const result = app.examPlan(exam);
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
  scopeIds.forEach(id => { tier[id] = app.tierOf(id); });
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
  extraList.forEach(id => { if ((tier[id] || 0) === app.READY_TIER) outsideLevel2++; });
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
  app.progress.savedPlan = window.SkillgroveMigrate.normalizeSavedPlan(saved) || saved;
  app.saveProgress();
  app.renderTodo();
  if (app.$('planResults')) planResults(app.$('planResults'));
  renderPlanBadge();
  app.toast(merged.length ? 'Saved the exam plan.' : 'Saved the exam plan. Nothing is left to schedule.');
  return app.progress.savedPlan;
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
    box.append(app.el('p', { class: 'pintro', id: 'planEmpty', text: 'Add an exam, then Calculate and save new plan.' }));
    return;
  }
  if (savedPlanIsStale()) {
    box.append(app.el('div', { class: 'note warn', id: 'planStale', text: 'This plan is out of date because the exams changed. Calculate and save new plan.' }));
  }
  const sessions = plan.sessions || [];
  if (!sessions.length) {
    box.append(app.el('div', { class: 'note ok', id: 'planDone' }, app.el('b', { text: '0 sessions. ' }), 'The saved plan has nothing left to schedule for these exams.'));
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
    box.append(app.el('div', { class: 'note info', id: 'planIgnoredOutside', text: 'Outside prerequisites are not in this plan. Exam skills are scheduled as if those prerequisites are already known.' }));
  } else if (r.extras.length) {
    box.append(app.el('div', { class: 'note info', id: 'planExtras' },
      app.el('b', { text: 'Prerequisites outside the exams: ' }),
      `${r.extras.length} skill${r.extras.length === 1 ? '' : 's'} ${r.extras.length === 1 ? 'is' : 'are'} ${included} so an exam skill can become ready: ${r.extras.map(id => app.byId[id] ? app.byId[id].name : id).join(', ')}.`));
  }
  box.append(app.el('p', { class: 'pintro', id: 'planLockedNote', text: 'These graphs are the saved plan. They stay put until you calculate again.' }));
  box.append(app.el('div', { class: 'pcards', id: 'planCards' },
    app.el('div', { class: 'pc' }, app.el('div', { class: 'pn', id: 'planSessions', text: r.sessions }), app.el('div', { class: 'pl', text: r.sessions === 1 ? 'learning session' : 'learning sessions' })),
    app.el('div', { class: 'pc' }, app.el('div', { class: 'pn', id: 'planTotal', text: fmtMin(r.totalMinutes) }), app.el('div', { class: 'pl', text: 'total study time' })),
    app.el('div', { class: 'pc' }, app.el('div', { class: 'pn sm', id: 'planWork', text: `${r.practiceCount} + ${r.challengeCount}` }), app.el('div', { class: 'pl', text: 'practice quizzes + mastery challenges' }))));
  const current = currentPlanSession(plan);
  const currentN = current && current.n != null ? current.n : null;
  const currentBlock = currentPlanBlock(plan);
  box.append(app.el('h3', { class: 'ph', text: 'Minutes per session' }), minuteChart(r, currentN),
    app.el('div', { class: 'lgd' }, app.el('span', {}, app.el('i', { style: 'background:#7c6cff' }), 'new-skill practice'), app.el('span', {}, app.el('i', { style: 'background:#ff9f43' }), 'mastery challenges'), app.el('span', {}, app.el('i', { style: 'background:#c2542f;height:3px;border-radius:2px' }), 'cumulative total (right axis)')));
  box.append(app.el('h3', { class: 'ph', text: 'Skills at each tier after each session' }), tierChart(r, level2Note, currentN),
    level2Note ? app.el('p', { class: 'kv', id: 'planTierNote', text: level2Note }) : null,
    app.el('div', { class: 'lgd' }, app.TIERS.map((n, t) => app.el('span', {}, app.el('i', { style: `background:${TIER_COL[t]}` }), n))));
  box.append(app.el('h3', { class: 'ph', text: 'Session by session' }));
  const tb = app.el('table', { class: 'ptab', id: 'planTable' }, app.el('thead', {}, app.el('tr', {}, ['#', 'Date', 'New skills practiced', 'Challenges', 'Session', 'Total so far', 'Tiers after (Unp · Pra · L1 · L2 · Mas)'].map(h => app.el('th', { text: h })))));
  const body = app.el('tbody');
  const fmtSkillName = id => (app.byId[id] ? app.byId[id].name : id) + (extraSet.has(id) ? ' ★' : '');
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
    const sums = tiers.map((v, t) => v ? app.el('span', { style: `flex:${v};background:${TIER_COL[t]}`, title: `${v} at ${app.TIERS[t]}` }) : null);
    const rowProps = { class: 'prow' + (open ? ' open' : '') + (here ? ' plan-next' : ''), 'data-n': session.n, 'data-label': block.label, tabindex: '0', role: 'button', 'aria-expanded': String(open), title: 'Click to list the skills', onclick: () => { planState.open = planState.open === openKey ? null : openKey; planResults(box) }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } } };
    if (block.part) rowProps['data-part'] = String(block.part.n);
    if (here) rowProps['aria-current'] = 'step';
    const nameCell = block.part
      ? app.el('td', { class: 'plan-label' }, app.el('span', { class: 'plan-part-label', text: block.label }), here ? app.el('span', { class: 'plan-next-label', text: 'Up next' }) : null)
      : app.el('td', {}, String(session.n), here ? app.el('span', { class: 'plan-next-label', text: 'Up next' }) : null);
    body.append(app.el('tr', rowProps,
      nameCell, app.el('td', { text: app.formatExamDate(block.date) }), app.el('td', { text: practiced.length ? String(practiced.length) : '–' }), app.el('td', { text: challenges.length ? String(challenges.length) : '–' }), app.el('td', { text: fmtMin(minutes) }), app.el('td', { text: fmtMin(session.cumulative || 0) }),
      app.el('td', {}, app.el('div', { class: 'mini' }, sums), app.el('span', { class: 'mt', text: tiers.join(' · ') }),
        last && level2Note ? app.el('div', { class: 'kv', id: 'planLastTierNote', text: level2Note }) : null)));
    if (open) {
      body.append(app.el('tr', { class: 'pdet' }, app.el('td', { colspan: 7 },
        practiced.length ? app.el('div', {}, app.el('b', { text: 'Practice (Round 1): ' }), practiced.map(fmtSkillName).join('; ')) : null,
        challenges.length ? app.el('div', {}, app.el('b', { text: 'Mastery challenges: ' }), challenges.map(c => `${fmtSkillName(c.id)} (${app.TIERS[c.from]} → ${app.TIERS[c.to]})`).join('; ')) : null,
        r.extras.length && (practiced.some(id => extraSet.has(id)) || challenges.some(c => extraSet.has(c.id))) ? app.el('div', { class: 'kv', style: 'margin-top:4px;font-size:11px' }, '★ = prerequisite outside the exams, ' + included) : null)));
    }
  });
  tb.append(body); box.append(app.el('div', { class: 'ptabwrap' }, tb));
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
  const modal = app.$('modal');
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
  const body = app.el('div', { id: 'planBody' });
  const results = app.el('div', { id: 'planResults' });
  const refreshNotes = () => {
    app.$('estNoteP').textContent = estimateCaption('practice'); app.$('estNoteC').textContent = estimateCaption('challenge');
    app.$('estResetP').hidden = !timing.override.practice; app.$('estResetC').hidden = !timing.override.challenge;
  };
  body.append(app.el('section', { id: 'planExams', 'aria-labelledby': 'planExamsHead' },
    app.el('h3', { class: 'ph', id: 'planExamsHead', text: 'Exam dates' }),
    app.el('p', { class: 'pintro', id: 'planExamNote', text: 'Add every exam you are studying for. Calculate and save new plan runs each upcoming exam on its own. A session longer than an hour is split into parts at skill boundaries, and those parts are spread across the days before the exam. It then interleaves the exams by date. A saved plan is not split again when time estimates change. A skill needed by two exams is scheduled once. The graphs below stay on the saved plan until you calculate again. Highlighted courses do not change this plan.' }),
    app.el('div', { id: 'planExamList' }),
    app.el('button', { type: 'button', class: 'btn', id: 'planAddExam', 'aria-controls': 'planExamEditor', 'aria-expanded': 'false', onclick: () => app.showExamEditor(null) }, 'Add exam date'),
    app.el('div', { id: 'planExamEditor', hidden: true })));
  const outsideNow = outsidePrereqsNow();
  const outsideSel = app.el('select', {
    id: 'planOutside',
    style: 'max-width:100%;width:100%',
    'aria-label': 'What do you want to do with prerequisite skills outside of the courses?'
  });
  [
    ['ignore', 'Ignore them and start from this course.'],
    ['level2', 'Get them all to level 2 before moving on'],
    ['master', 'Master everything leading up to the course skills.']
  ].forEach(([value, text]) => {
    const opt = app.el('option', { value, text });
    if (value === outsideNow) opt.selected = true;
    outsideSel.append(opt);
  });
  outsideSel.onchange = () => setOutsidePrereqs(outsideSel.value);
  body.append(app.el('div', { class: 'est', id: 'planOutsideWrap', style: 'margin:2px 0 10px' },
    app.el('label', { for: 'planOutside', text: 'What do you want to do with prerequisite skills outside of the courses?' }),
    outsideSel));
  body.append(app.el('button', {
    type: 'button', class: 'btn primary', id: 'planSavePlan',
    onclick: () => calculateAndSavePlan()
  }, 'Calculate and save new plan'));
  body.append(results);
  const mkInp = (k, idIn, idNote, idReset, label) => {
    const inp = app.el('input', { type: 'number', id: idIn, min: '0.5', max: '600', step: '0.5', 'aria-label': label });
    const e = planEstimates()[k]; inp.value = String(e.used);
    inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (isFinite(v) && v > 0 && v <= 600) { timing.override[k] = v; saveTiming(); refreshNotes(); planResults(results); renderPlanBadge() } });
    const reset = app.el('button', { class: 'btn small', id: idReset, type: 'button', onclick: () => { timing.override[k] = null; saveTiming(); inp.value = String(planEstimates()[k].used); refreshNotes(); planResults(results); renderPlanBadge() } }, 'Use my average / default');
    return app.el('div', { class: 'est' }, app.el('label', { for: idIn, text: label }), app.el('div', { class: 'er' }, inp, app.el('span', { text: 'min' }), reset), app.el('div', { class: 'kv', id: idNote, style: 'margin:2px 0 0' }));
  };
  body.append(app.el('div', { class: 'ests' }, mkInp('practice', 'estPractice', 'estNoteP', 'estResetP', 'Minutes for the next plan: new-skill practice quiz'), mkInp('challenge', 'estChallenge', 'estNoteC', 'estResetC', 'Minutes for the next plan: mastery challenge')));
  app.openModal({ title: 'Plan', body, actions: [{ label: 'Close', kind: 'primary' }], wide: true });
  refreshNotes();
  planResults(results);
  app.refreshPlanExams();
  scrollPlanCurrent();
  if (opts && Object.prototype.hasOwnProperty.call(opts, 'exam')) app.showExamEditor(opts.exam);
}

app.Sim = Sim;
app.applyScopeValue = applyScopeValue;
app.blockComplete = blockComplete;
app.bootFocus = bootFocus;
app.calculateAndSavePlan = calculateAndSavePlan;
app.currentPlanSession = currentPlanSession;
app.focusQueryValue = focusQueryValue;
app.knownOutsidePrereqs = knownOutsidePrereqs;
app.loadTiming = loadTiming;
app.openPlan = openPlan;
app.openSkillFromUrl = openSkillFromUrl;
app.outsidePrereqsNow = outsidePrereqsNow;
app.planBlocks = planBlocks;
app.planEdges = planEdges;
app.planGraph = planGraph;
app.planItemPending = planItemPending;
app.planLookup = planLookup;
app.planResults = planResults;
app.planState = planState;
app.recordTiming = recordTiming;
app.reloadProgress = reloadProgress;
app.renderPlanBadge = renderPlanBadge;
app.runPlan = runPlan;
app.savePlanScope = savePlanScope;
app.saveTiming = saveTiming;
app.savedPlanNow = savedPlanNow;
app.scopePayloadFromSelection = scopePayloadFromSelection;
app.scrollPlanCurrent = scrollPlanCurrent;
app.sessionComplete = sessionComplete;
app.setOutsidePrereqs = setOutsidePrereqs;
app.simulateOpts = simulateOpts;
app.syncPlanDailyNow = syncPlanDailyNow;
Object.defineProperty(app, "timing", {
    get: function () { return timing; },
    set: function (v) { timing = v; },
    enumerable: true,
    configurable: true
  });
app.todoDailyGoalNode = todoDailyGoalNode;
app.writeFocusUrl = writeFocusUrl;
app.writeOutsideMirror = writeOutsideMirror;
});
