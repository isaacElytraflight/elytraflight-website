/* Skill Tree — DOM, math, toast, and readiness helpers.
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

/* Repeated quiz and explainer stems share the same TeX. Keep the rendered
   fragment, not a live node, and cap the map so a long session cannot grow it. */
const MATH_CACHE_MAX = 256;
const mathCache = new Map();
let mathHits = 0;
let mathMisses = 0;

function mathCacheKey(tex, disp) {
  return (disp ? '1\n' : '0\n') + tex;
}

function rememberMath(key, entry) {
  if (mathCache.has(key)) mathCache.delete(key);
  mathCache.set(key, entry);
  while (mathCache.size > MATH_CACHE_MAX) {
    const oldest = mathCache.keys().next().value;
    mathCache.delete(oldest);
  }
}

/**
 * Append one KaTeX span. `tex` is the source inside \( \) or \[ \], and `disp`
 * selects display mode. A repeated expression clones the cached fragment.
 * Result: the span appended to `node`.
 */
function appendMathSpan(node, tex, disp) {
  const sp = document.createElement(disp ? 'div' : 'span');
  sp.className = disp ? 'mathd' : 'mathi';
  const key = mathCacheKey(tex, !!disp);
  const cached = mathCache.get(key);
  if (cached) {
    mathHits++;
    mathCache.delete(key);
    mathCache.set(key, cached);
    if (cached.err) {
      sp.textContent = tex;
      sp.classList.add('matherr');
    } else sp.append(cached.tpl.content.cloneNode(true));
    node.append(sp);
    return sp;
  }
  mathMisses++;
  try {
    if (typeof katex === 'undefined') throw new Error('KaTeX not loaded');
    katex.render(tex, sp, { displayMode: !!disp, throwOnError: true, strict: 'ignore', output: 'htmlAndMathml' });
    const tpl = document.createElement('template');
    while (sp.firstChild) tpl.content.append(sp.firstChild);
    sp.append(tpl.content.cloneNode(true));
    rememberMath(key, { tpl: tpl });
  } catch (err) {
    window.__katexErrors.push(String(err && err.message || err) + ' :: ' + tex);
    sp.textContent = tex;
    sp.classList.add('matherr');
    if (typeof katex !== 'undefined') rememberMath(key, { err: true });
  }
  node.append(sp);
  return sp;
}

/** Hit, miss, and size counters for the bounded KaTeX fragment cache. */
function mathCacheStats() {
  return { size: mathCache.size, hits: mathHits, misses: mathMisses, max: MATH_CACHE_MAX };
}

/**
 * Replace `node` with the text and math runs in `text`. Math uses \( \) and \[ \].
 * The pieces are built on a fragment and inserted once.
 * Result: `node`.
 */
function setMath(node, text) {
  const frag = document.createDocumentFragment();
  text = text == null ? '' : String(text);
  let last = 0, m;
  MATH_RE.lastIndex = 0;
  while ((m = MATH_RE.exec(text))) {
    if (m.index > last) frag.append(document.createTextNode(text.slice(last, m.index)));
    appendMathSpan(frag, m[2] != null ? m[2] : m[1], m[2] != null);
    last = m.index + m[0].length;
  }
  if (last < text.length) frag.append(document.createTextNode(text.slice(last)));
  node.replaceChildren(frag);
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
function colorVars(ch) { const c = app.chColor(ch || 1); return `--c:${c};--cs:${app.rgba(c, .5)};--cs2:${app.rgba(c, .78)};--tc:${app.textOn(c)};--bg:${app.rgba(c, .1)};--cb:${app.rgba(c, .55)}` }
function colorOf(id) { return colorVars(app.getSkillColorIndex(id)); }

const READY_TIER = 3;
/* start-here always counts as satisfied. No fake tier is written into progress. */
const prereqGaps = id => app.byId[id].prereqs.filter(p => p !== 'start-here' && app.isPlayable(p) && app.tierOf(p) < READY_TIER);
function isReady(id) { return app.isPlayable(id) && app.tierOf(id) === 0 && prereqGaps(id).length === 0 }
function examDueSkillIds() {
  const plan = app.savedPlanNow();
  if (!plan || !Array.isArray(plan.sessions)) return [];
  const today = app.Sim.localISODate(new Date());
  const upcoming = (plan.exams || []).filter(e => e && typeof e.date === 'string' && e.date >= today);
  if (!upcoming.length) return [];
  upcoming.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const nearest = upcoming[0].id;
  const ids = [];
  app.planBlocks(plan).forEach(block => {
    if (!block || block.date !== today || block.session.examId !== nearest || app.blockComplete(block)) return;
    (block.items || []).forEach(it => {
      if (it && it.type === 'skill' && it.id && ids.indexOf(it.id) < 0) ids.push(it.id);
    });
  });
  return ids;
}
let catalogLayerCache = null;
let catalogLayerStamp = '';

/** Row layers for the full catalog. The scan depends on the graph and row mode, not progress. */
function catalogRowLayers() {
  const skills = app.skills || [];
  const stamp = String(app.rowMode || '') + '|' + ((app.DATA && (app.DATA.version || app.DATA.built)) || '') + '|' + skills.length + '|' + (skills[0] && skills[0].id || '') + '|' + (skills.length ? skills[skills.length - 1].id : '');
  if (catalogLayerCache && catalogLayerStamp === stamp) return catalogLayerCache;
  const ids = app.skills.map(s => s.id);
  const edges = [];
  app.skills.forEach(s => (s.prereqs || []).forEach(p => { if (app.byId[p]) edges.push([p, s.id]); }));
  catalogLayerCache = app.assignRowLayers(ids, edges, app.rowMode);
  catalogLayerStamp = stamp;
  return catalogLayerCache;
}

function readySkillsOrdered() {
  const ready = app.skills.filter(s => isReady(s.id));
  const layers = catalogRowLayers();
  const ordered = ready.slice().sort((a, b) => (layers[a.id] || 0) - (layers[b.id] || 0) || app.skills.indexOf(a) - app.skills.indexOf(b));
  const due = examDueSkillIds();
  if (!due.length) return ordered;
  const dueSet = new Set(due);
  const front = [];
  due.forEach(id => { if (app.byId[id] && isReady(id)) front.push(app.byId[id]); });
  return front.concat(ordered.filter(s => !dueSet.has(s.id)));
}
function queue() {
  return app.skills.filter(s => { const t = app.tierOf(s.id); return t >= 1 && t <= 3 && app.hasRound(s.id, t + 1) })
    .sort((a, b) => (app.lastOf(a.id) || 0) - (app.lastOf(b.id) || 0) || app.skills.indexOf(a) - app.skills.indexOf(b));
}

app.$ = $;
app.READY_TIER = READY_TIER;
app.ago = ago;
app.appendMathSpan = appendMathSpan;
app.mathCacheStats = mathCacheStats;
app.colorOf = colorOf;
app.colorVars = colorVars;
app.el = el;
app.figureNode = figureNode;
app.fmtDate = fmtDate;
app.isReady = isReady;
app.mathPlain = mathPlain;
app.prereqGaps = prereqGaps;
app.queue = queue;
app.readySkillsOrdered = readySkillsOrdered;
app.shortMath = shortMath;
app.toast = toast;
});
