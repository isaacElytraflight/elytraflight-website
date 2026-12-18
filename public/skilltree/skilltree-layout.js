/* Skill Tree — Classic and grouped layout engines, including the row-layer scan.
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
  return app.Sim.assignRowLayers(ids, edges, mode);
}

function layeredLayout(ids, edges) {
  const layerOf = assignRowLayers(ids, edges, app.rowMode);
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
  if (!app.COLLECTIONS || !app.COLLECTIONS.boxes) return [];
  const childIds = new Set();
  app.COLLECTIONS.boxes.forEach(b => (b.children || []).forEach(id => childIds.add(id)));
  return app.COLLECTIONS.boxes.filter(b => !childIds.has(b.id));
}

function scopeRootId(boxId) {
  let cur = boxId;
  const seen = new Set();
  while (cur && app.parentOfBox[cur] && !seen.has(cur)) {
    seen.add(cur);
    cur = app.parentOfBox[cur];
  }
  return cur || boxId;
}

function isDescendantBox(boxId, ancestorId) {
  let cur = boxId;
  const seen = new Set();
  while (cur && !seen.has(cur)) {
    if (cur === ancestorId) return true;
    seen.add(cur);
    cur = app.parentOfBox[cur];
  }
  return false;
}

function isStrictDescendant(boxId, ancestorId) {
  return boxId !== ancestorId && isDescendantBox(boxId, ancestorId);
}

function chapterBoxesOf(container) {
  const out = [];
  (container.children || []).forEach(id => {
    const b = app.boxById[id];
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
  const chapters = (app.skillToBoxes[skillId] || []).map(id => app.boxById[id]).filter(b => b && b.kind === 'chapter');
  if (!scopeBoxId) return chapters;
  const root = scopeRootId(scopeBoxId);
  const inRoot = chapters.filter(b => scopeRootId(b.id) === root);
  if (app.parentOfBox[scopeBoxId]) {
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
  const chosen = chs.filter(b => app.selectedBoxes.has(b.id));
  if (chosen.length) chs = chosen;
  if (!chs.length) {
    const s = app.byId[skillId];
    if (s && s.chapter && app.DATA.chapters && app.DATA.chapters[s.chapter]) return app.DATA.chapters[s.chapter];
    return 'Skill';
  }
  if (chs.length === 1) return chs[0].title;
  return chs.map(b => b.title).join(' · ');
}

function visibleSkillIds() {
  if (!app.skills.length) return [];
  if (app.selectionIsAll()) return app.skills.map(s => s.id);
  if (!app.selectedBoxes.size) return [];
  return app.skills.map(s => s.id).filter(id => app.skillInSelection(id));
}

function placeKey(skillId, boxId) {
  return boxId ? skillId + '@' + boxId : skillId;
}

function skillIdOf(key) {
  const at = String(key).indexOf('@');
  return at < 0 ? key : key.slice(0, at);
}

function hiddenPrereqsOf(skillId, visible) {
  const s = app.byId[skillId];
  if (!s) return [];
  return (s.prereqs || []).filter(id => app.byId[id] && !visible.has(id));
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
  const name = app.knownRowMode(mode) || mode;
  if (!layoutBank) layoutBank = {};
  layoutBank[name] = { key, layout };
}

function layoutPositionsFor(ids, edges, mode) {
  const prev = app.rowMode;
  const next = app.knownRowMode(mode) || 'methodical';
  app.rowMode = next;
  try {
    const r = layeredLayout(ids, edges);
    return { pos: r.pos, mids: r.mids, w: r.w, h: r.h, nl: r.nl, crossings: r.crossings, layerOf: r.layerOf };
  } finally { app.rowMode = prev; }
}

function layoutPickFor(ids, edges, mode) {
  const prev = app.rowMode;
  const next = app.knownRowMode(mode) || 'methodical';
  app.rowMode = next;
  try {
    const hit = lookupLayoutCache(ids, edges, next);
    if (hit) return { source: 'cache', pos: hit.pos, mids: hit.mids, w: hit.w, h: hit.h, nl: hit.nl, crossings: hit.crossings, layerOf: hit.layerOf };
    const r = layeredLayout(ids, edges);
    return { source: 'live', pos: r.pos, mids: r.mids, w: r.w, h: r.h, nl: r.nl, crossings: r.crossings, layerOf: r.layerOf };
  } finally { app.rowMode = prev; }
}

function computeTreeLayout() {
  const ids = visibleSkillIds();
  const idset = new Set(ids);
  const edges = allEdges.filter(([p, c]) => idset.has(p) && idset.has(c));
  const cached = lookupLayoutCache(ids, edges, app.rowMode);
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
  let cur = app.parentOfBox[boxId];
  const seen = new Set();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const box = app.boxById[cur];
    if (app.selectedBoxes.has(cur) && isCourseLike(box)) return cur;
    cur = app.parentOfBox[cur];
  }
  return null;
}

// The tile sits in the innermost selected band. A selected course that also
// has selected chapters is the container around those chapters, not a second tile.
function hostBandsFor(skillId) {
  if (!app.COLLECTIONS || !app.COLLECTIONS.boxes) return [];
  const ids = [];
  for (const box of app.COLLECTIONS.boxes) {
    if (!app.selectedBoxes.has(box.id) || !app.skillInBox(skillId, box.id)) continue;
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
  if (!ids.length || !app.COLLECTIONS || !app.COLLECTIONS.boxes) { layout.grouped = empty; return; }
  const order = app.COLLECTIONS.boxes.map(b => b.id);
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
    const box = app.boxById[boxId];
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
    const box = boxId === OTHER ? otherBox : app.boxById[boxId];
    const leaf = orderBandRows(byHost.get(boxId));
    topItems.push(bandItem(boxId, leaf, boxPad(box), box, seqOf(boxId)));
  });
  chaptersOf.forEach((chapterIds, courseId) => {
    const inner = [];
    chapterIds.forEach(chId => {
      const box = app.boxById[chId];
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
      key: courseId, kind: 'container', box: app.boxById[courseId], inner,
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
    (app.byId[sid].prereqs || []).forEach(pre => {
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
    if (isCourseLike(app.boxById[boxId])) return boxId;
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
    (app.byId[p.skillId].prereqs || []).forEach(pre => {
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

app.LAYKEY = LAYKEY;
app.TH = TH;
app.TW = TW;
app.WPAD = WPAD;
app.adoptLayoutBank = adoptLayoutBank;
app.allChapterBoxes = allChapterBoxes;
Object.defineProperty(app, "allEdges", {
    get: function () { return allEdges; },
    set: function (v) { allEdges = v; },
    enumerable: true,
    configurable: true
  });
app.assignRowLayers = assignRowLayers;
app.boxFill = boxFill;
app.boxStroke = boxStroke;
app.chapterLabel = chapterLabel;
app.chapterPillText = chapterPillText;
app.chaptersFor = chaptersFor;
app.computeLayouts = computeLayouts;
app.installLayoutCache = installLayoutCache;
app.isCourseLike = isCourseLike;
app.isDescendantBox = isDescendantBox;
app.layout = layout;
app.layoutCacheKey = layoutCacheKey;
app.layoutPickFor = layoutPickFor;
app.layoutPositionsFor = layoutPositionsFor;
Object.defineProperty(app, "layoutSource", {
    get: function () { return layoutSource; },
    set: function (v) { layoutSource = v; },
    enumerable: true,
    configurable: true
  });
app.skillIdOf = skillIdOf;
app.topLevelBoxes = topLevelBoxes;
app.visibleSkillIds = visibleSkillIds;
});
