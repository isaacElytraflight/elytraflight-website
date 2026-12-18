/* Skill Tree — Classic tree DOM: tiles, edges, region blobs, legend, and layout-mode controls.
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
const curL = () => app.layout[layoutMode];
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

function getBoxSkills(boxId) {
  const box = app.boxById[boxId];
  if (!box) return [];
  return (box.skills || []).filter(id => app.byId[id]);
}

function getBoxDescendantSkills(boxId) {
  const box = app.boxById[boxId];
  if (!box) return [];
  const direct = (box.skills || []).filter(id => app.byId[id]);
  const childSkills = (box.children || []).flatMap(cid => getBoxDescendantSkills(cid));
  return [...new Set([...direct, ...childSkills])];
}
function courseFullyPlayable(boxId) {
  const ids = getBoxDescendantSkills(boxId);
  return ids.length > 0 && ids.every(app.isPlayable);
}

function skillInBox(skillId, boxId) {
  const boxes = app.skillToBoxes[skillId] || [];
  if (boxes.includes(boxId)) return true;
  const box = app.boxById[boxId];
  if (box && box.children) {
    return box.children.some(cid => skillInBox(skillId, cid));
  }
  return false;
}

function labelForTile(s, tile) {
  const boxId = tile && tile.dataset.box;
  if (boxId && app.boxById[boxId]) return app.boxById[boxId].title;
  return app.chapterLabel(s.id);
}

function tileTitle(s, tile) { return `${s.name} · ${labelForTile(s, tile)}` }

function buildTile(s, st, boxId) {
  const shimmerDelay = (Math.random() * 4 + 1).toFixed(2) + 's';
  const ci = (boxId && app.boxById[boxId] && app.boxById[boxId].color_index != null) ? app.boxById[boxId].color_index : app.getSkillColorIndex(s.id);
  const b = app.el('button', { class: 'tile' + (st ? ' st' : ''), 'data-id': s.id, style: app.colorVars(ci) + `;--shimmer-delay:${shimmerDelay}`, type: 'button', title: s.name },
    app.el('span', { class: 'fill' }), app.el('span', { class: 'nm name', text: s.name }),
    app.el('span', { class: 'meta sub' }, app.el('span', { class: 'pips', 'aria-hidden': 'true' }), app.el('span', { class: 'tl' }), app.el('span', { class: 'tag' })),
    app.el('span', { class: 'star', 'aria-hidden': 'true', text: '★' }),
    app.el('span', { class: 'extstar', 'aria-hidden': 'true', text: '☆' }),
    app.el('span', { class: 'light', 'aria-hidden': 'true' }, app.el('span', { class: 'light-dot' })));
  if (boxId) b.dataset.box = boxId;
  return b;
}

function allBoxIds() {
  return (app.COLLECTIONS && app.COLLECTIONS.boxes || []).map(b => b.id);
}
function selectionIsAll() {
  const ids = allBoxIds();
  return ids.length > 0 && ids.every(id => selectedBoxes.has(id));
}
function skillInSelection(id) {
  if (id === 'start-here' && app.byId[id] && selectedBoxes.size > 0) return true;
  if (selectionIsAll()) return true;
  for (const boxId of selectedBoxes) if (skillInBox(id, boxId)) return true;
  return false;
}
function tileInScope(tile) { return skillInSelection(tile.dataset.id); }
function selectedInOrder() { return allBoxIds().filter(id => selectedBoxes.has(id)); }
function scopeForPlan() {
  if (!app.COLLECTIONS || !app.COLLECTIONS.boxes || !app.COLLECTIONS.boxes.length) return null;
  if (selectedBoxes.size === 0) return [];
  if (selectionIsAll()) return null;
  return selectedInOrder();
}
function refreshTile(b) {
  const id = b.dataset.id, s = app.byId[id], t = app.tierOf(id), soon = !app.isPlayable(id), ready = app.isReady(id);
  const st = b.classList.contains('st');
  const hot = cloneHotKey !== '' && (b.dataset.place || b.dataset.id) === cloneHotKey;
  const boxDimmed = !tileInScope(b);
  const lightMode = b.classList.contains('light-mode');
  const offscreen = b.classList.contains('offscreen');
  const benchCard = b.classList.contains('bench-card');
  b.className = 'tile' + (st ? ' st' : '') + ' t' + t + (soon ? ' soon' : '') + (ready ? ' ready' : '') + (selected === id ? ' sel' : '') + (boxDimmed ? ' boxdim' : '') + (lightMode ? ' light-mode' : '') + (hot ? ' clone-hot' : '') + (offscreen ? ' offscreen' : '') + (benchCard ? ' bench-card' : '');
  b.style.setProperty('--fill', app.FILL[t] + '%');
  b.querySelector('.tl').textContent = soon ? '' : app.TIERS[t];
  const tag = b.querySelector('.tag'); tag.textContent = soon ? 'SOON' : (ready ? 'READY' : ''); tag.style.display = (soon || ready) ? '' : 'none';
  const gaps = (!soon && t === 0 && !ready) ? app.prereqGaps(id).length : 0;
  const label = labelForTile(s, b);
  const state = soon ? 'Coming soon, no questions yet' : app.TIERS[t] + (ready ? ', ready to learn' : '');
  b.title = `${s.name} · ${label}` + (soon ? ' · coming soon' : ready ? ' · ready to learn' : gaps ? ` · recommended once prerequisites reach ${app.TIERS[app.READY_TIER]}` : '');
  b.setAttribute('aria-label', `${s.name}. ${label}. ${state}`);
  b.setAttribute('aria-pressed', selected === id ? 'true' : 'false');
  if (filter.playable && soon && !st) b.classList.add('dim');
}

function directD(A, B) {
  const ax = A.x + app.TW / 2, ay = A.y, bx = B.x + app.TW / 2, by = B.y + app.TH;
  if (by <= ay - 8) { const d = Math.max(30, (ay - by) * .5); return { d: `M${ax},${ay} C${ax},${ay - d} ${bx},${by + d} ${bx},${by}`, ex: bx, ey: by } }
  const right = B.x > A.x, sx = right ? A.x + app.TW : A.x, ex = right ? B.x : B.x + app.TW, sy = A.y + app.TH / 2, ey = B.y + app.TH / 2, d = Math.max(40, Math.abs(ex - sx) * .45);
  const dir = right ? 1 : -1;
  return { d: `M${sx},${sy} C${sx + dir * d},${sy} ${ex - dir * d},${ey} ${ex},${ey}`, ex, ey };
}

function routedD(e, L) {
  const fromKey = e.fromKey || e.from, toKey = e.toKey || e.to;
  const A = L.nodes[fromKey], B = L.nodes[toKey];
  if (!A || !B) return { d: '', ex: 0, ey: 0 };
  const mids = L.mids[fromKey + '>' + toKey];
  if (!mids) return directD(A, B);
  const pts = [[A.x + app.TW / 2, A.y], ...mids, [B.x + app.TW / 2, B.y + app.TH]];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], k = (b[1] - a[1]) * .5; d += ` C${a[0]},${a[1] + k} ${b[0]},${b[1] - k} ${b[0]},${b[1]}` }
  return { d, ex: B.x + app.TW / 2, ey: B.y + app.TH };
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
      node.style.left = (p.x + app.TW - 28) + 'px';
      node.style.top = (p.y - 8) + 'px';
    } else {
      node.style.left = p.x + 'px';
      node.style.top = (p.y + app.TH + 4) + 'px';
    }
  });
  app.invalidateTileCull();
}

function stubLabel(hidden) {
  if (hidden.length === 1) {
    const name = (app.byId[hidden[0]] && app.byId[hidden[0]].name) || hidden[0];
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
  const menu = app.el('div', { class: 'clone-menu', role: 'menu', 'data-from': fromKey });
  others.forEach(p => {
    const box = app.boxById[p.boxId];
    const label = (box && box.title) || p.boxId || 'Copy';
    const item = app.el('button', { type: 'button', class: 'clone-jump', role: 'menuitem', text: label });
    item.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      closeCloneMenu();
      app.focusPlace(p.key);
    });
    menu.append(item);
  });
  const n = (L.nodes && L.nodes[fromKey]) || curPos[fromKey];
  if (n) {
    menu.style.left = (n.x + app.TW - 8) + 'px';
    menu.style.top = (n.y + 16) + 'px';
  }
  cloneLayer.append(menu);
}

function syncCloneTags() {
  if (!cloneLayer) {
    cloneLayer = app.el('div', { id: 'cloneTags' });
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
    const s = app.byId[sid];
    list.forEach(p => {
      const n = L.nodes[p.key];
      if (!n) return;
      if (!app.treeMountAll() && !(world && world.classList.contains('morphing')) && !tileByKey.has(p.key)) return;
      const btn = app.el('button', {
        type: 'button', class: 'clone-tag', 'data-place': p.key, 'data-id': sid,
        title: list.length + ' copies of this skill',
        'aria-label': (s ? s.name : sid) + ', ' + list.length + ' copies. Show the other copies.',
        text: '×' + list.length
      });
      btn.style.left = (n.x + app.TW - 28) + 'px';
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
    stubLayer = app.el('div', { id: 'needStubs' });
    world.append(stubLayer);
  }
  stubLayer.innerHTML = '';
  const stubs = (curL() && curL().stubs) || [];
  stubs.forEach(st => {
    if (!app.treeMountAll() && !(world && world.classList.contains('morphing')) && !tileByKey.has(st.key)) return;
    const names = st.hidden.map(id => (app.byId[id] && app.byId[id].name) || id).join(', ');
    const n = curL().nodes[st.key];
    const node = app.el('div', {
      class: 'need-stub', 'data-place': st.key, 'data-id': st.skillId,
      text: stubLabel(st.hidden), title: 'Needs ' + names
    });
    if (n) {
      node.style.left = n.x + 'px';
      node.style.top = (n.y + app.TH + 4) + 'px';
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
  const box = boxId && app.boxById[boxId];
  const ci = (box && box.color_index != null) ? box.color_index : app.getSkillColorIndex(skillId);
  app.colorVars(ci).split(';').forEach(part => {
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
  if (app.ginkgoOwnsTree()) return {};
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
    if (!app.treeMountAll()) return;
    const s = app.byId[p.skillId];
    if (!s) return;
    const tile = buildTile(s, false, p.boxId);
    tile.dataset.place = p.key;
    if (app.lightsMode) tile.classList.add('light-mode');
    world.append(tile);
    tileByKey.set(p.key, tile);
    const dest = destOf(p.key);
    let best = null, bestD = Infinity;
    Object.keys(starts).forEach(k => {
      if (app.skillIdOf(k) !== p.skillId) return;
      const pos = starts[k];
      const d = (pos.x - dest.x) ** 2 + (pos.y - dest.y) ** 2;
      if (!best || d < bestD) { best = pos; bestD = d; }
    });
    if (best) starts[p.key] = { x: best.x, y: best.y };
  });
  if (active && active.classList && active.classList.contains('tile') && !active.isConnected) {
    const hit = app.nodeFor(active.dataset.id);
    const tile = hit && [...world.querySelectorAll('#world .tile')].find(t => (t.dataset.place || t.dataset.id) === hit.key);
    if (tile) tile.focus({ preventScroll: true });
  }
  world.querySelectorAll('.tile:not(.st)').forEach(refreshTile);
  syncStubs();
  syncCloneTags();
  if (labelLayer) world.append(labelLayer);
  if (stubLayer) world.append(stubLayer);
  if (cloneLayer) world.append(cloneLayer);
  app.invalidateTileCull();
  return starts;
}

function syncEdges() {
  if (app.ginkgoOwnsTree()) { edgeEls.length = 0; return; }
  app.dropAllEdges();
  const list = (curL() && curL().edges) || [];
  if (app.treeMountAll()) list.forEach(e => app.mountEdgeRecord(e, curL()));
  else app.virtualizeEdges(app.cameraNow());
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
    labelLayer = app.el('div', { id: 'regionLabels' });
    world.append(labelLayer);
  }
}

function regionBox(id) {
  if (app.boxById[id]) return app.boxById[id];
  const b = app.layout.grouped && app.layout.grouped.blobs && app.layout.grouped.blobs[id];
  if (b && b.title) return { id: id, title: b.title, kind: b.kind || 'chapter' };
  return null;
}

function updateBlobsDOM() {
  ensureRegionLayers();
  while (regionsSvg.firstChild) regionsSvg.removeChild(regionsSvg.firstChild);
  labelLayer.innerHTML = '';
  const G = app.layout.grouped;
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
      poly.setAttribute('fill', app.boxFill(box));
      poly.setAttribute('stroke', app.boxStroke(box));
      poly.setAttribute('stroke-width', (b.kind === 'course' || b.kind === 'textbook') ? '3.5' : '2.25');
      poly.setAttribute('stroke-linejoin', 'round');
      regionsSvg.append(poly);
    });
  });
  const tileRects = Object.values(G.nodes).map(n => ({ x: n.x, y: n.y, w: n.w || app.TW, h: n.h || app.TH }));
  const cloneCount = {};
  (G.places || []).forEach(p => { cloneCount[p.skillId] = (cloneCount[p.skillId] || 0) + 1; });
  (G.places || []).forEach(p => {
    if ((cloneCount[p.skillId] || 0) < 2) return;
    const n = G.nodes[p.key];
    if (n) tileRects.push({ x: n.x + app.TW - 30, y: n.y - 10, w: 34, h: 18 });
  });
  (G.stubs || []).forEach(st => {
    const n = G.nodes[st.key];
    if (n) tileRects.push({ x: n.x, y: n.y + app.TH + 2, w: 132, h: 16 });
  });
  const labels = order.map(id => {
    const box = regionBox(id);
    const node = app.el('div', { class: 'region-label', 'data-box': id, title: box ? box.title : id, text: regionLabelText(box) });
    node.style.position = 'absolute';
    node.style.whiteSpace = 'nowrap';
    node.style.color = app.boxStroke(box);
    node.style.borderColor = app.boxStroke(box);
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
  app.computeLayouts();
  updateBlobsDOM();
}

/* Chapters whose skills are on the tree. A chapter outside the active scope
   stays out, including one that shares a skill with a highlighted course.
   Playable only drops a chapter when every visible skill in it is still coming soon. */
function legendTopicIds() {
  const visible = new Set(app.visibleSkillIds());
  const keep = new Set();
  if (!visible.size) return keep;
  app.allChapterBoxes().forEach(ch => {
    if (!app.gridBoxInFocus(ch.id)) return;
    const skills = ch.skills || [];
    for (let i = 0; i < skills.length; i++) {
      const id = skills[i];
      if (!visible.has(id)) continue;
      if (filter.playable && !app.isPlayable(id)) continue;
      keep.add(ch.id);
      break;
    }
  });
  return keep;
}
function legendBuild() {
  const lg = app.$('chLegend');
  if (!lg) return;
  const open = lg.open;
  const keep = legendTopicIds();
  lg.innerHTML = '';
  lg.append(app.el('summary', {}, 'Topic colors'));
  const box = app.el('div', { class: 'lgrid' });
  app.allChapterBoxes().forEach(ch => {
    if (!keep.has(ch.id)) return;
    box.append(app.el('button', {
      class: 'lg' + (selectedBoxes.has(ch.id) ? ' on' : ''), type: 'button', style: app.colorVars(ch.color_index || 1), title: ch.title, 'data-box': ch.id,
      onclick: () => {
        const next = new Set(selectedBoxes);
        if (next.has(ch.id)) next.delete(ch.id); else next.add(ch.id);
        app.setScope([...next]);
      }
    }, app.el('i'), app.el('span', { text: ch.title })));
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
    const w = typeof n.w === 'number' && isFinite(n.w) ? n.w : app.TW;
    const h = typeof n.h === 'number' && isFinite(n.h) ? n.h : app.TH;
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
  const left = b.minX - app.TW, right = b.maxX + app.TW, top = b.minY - app.TH, bottom = b.maxY + app.TH;
  const minX = -right * s, maxX = vw - left * s;
  const minY = -bottom * s, maxY = vh - top * s;
  if (view.x < minX) view.x = minX;
  else if (view.x > maxX) view.x = maxX;
  if (view.y < minY) view.y = minY;
  else if (view.y > maxY) view.y = maxY;
}

function groundCam() {
  if (app.worldCameraMoving() || viewAnimating()) {
    const cam = app.cameraNow();
    return { x: cam.tx, y: cam.ty, s: cam.s };
  }
  return view;
}

function placeGround() {
  if (!tv || !window.SkillgroveSky) return;
  // Ginkgo anchors the same strip to the trunk. The classic path below
  // stays on the lowest skill and must not inherit a camera transform.
  if (app.ginkgoOwnsTree()) {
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
  const box = window.SkillgroveSky.groundBox((L && L.nodes) || {}, app.TW, app.TH);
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
  if (app.ginkgoOwnsTree()) {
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
  const L = app.layout[mode];
  const tiles = [...world.querySelectorAll('.tile:not(.st)')];
  const keys = tiles.map(t => t.dataset.place || t.dataset.id);
  const from = {};
  keys.forEach(key => { from[key] = starts[key] || L.nodes[key] || { x: 0, y: 0 }; });
  tv.dataset.mode = mode; world.dataset.layout = mode;
  sizeWorld(L);
  const btn = app.$('btnGroup'); btn.setAttribute('aria-pressed', String(mode === 'grouped'));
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
    app.syncCanvasPicture();
    // Positions just changed. A card that was culled can now sit in the
    // viewport; drop the class in this turn so it is not invisible for a frame.
    app.revealCulled();
    app.scheduleTreeCull();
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
  if (!app.treeMountAll()) { app.mountAllTreeNodes(); syncStubs(); syncCloneTags(); }
  app.revealCulled();
  world.classList.add('morphing'); world.dataset.morphing = '1'; edgesSvg.classList.add('morph');
  app.syncCanvasPicture();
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
  const synced = knownPlayableOnly(app.progress && app.progress.playableOnly);
  filter.playable = synced == null ? true : synced;
}
function syncPlayableControl() {
  const chk = app.$('onlyPlay');
  if (chk) chk.checked = !!filter.playable;
}
function setPlayablePref(on) {
  on = !!on;
  filter.playable = on;
  if (app.progress.playableOnly !== on) {
    app.progress.playableOnly = on;
    app.saveProgress();
  }
  syncPlayableControl();
  legendBuild();
  app.refreshAll();
}
function readLayoutMirror() {
  try {
    const saved = localStorage.getItem(app.LAYKEY);
    return saved === 'tree' || saved === 'grouped' ? saved : null;
  } catch (e) { return null; }
}
function writeLayoutMirror(mode) {
  try {
    if (localStorage.getItem(app.LAYKEY) !== mode) localStorage.setItem(app.LAYKEY, mode);
  } catch (e) { }
}
function resolvedLayoutMode() {
  // A synced true/false wins. The older layout key applies only when progress
  // has no flag. A fresh profile stays ungrouped, and that default is not saved.
  const synced = knownGroupCourses(app.progress && app.progress.groupCourses);
  if (synced === true) return 'grouped';
  if (synced === false) return 'tree';
  return readLayoutMirror() || 'tree';
}
function applySavedLayout(animated) {
  const mode = resolvedLayoutMode();
  if (knownGroupCourses(app.progress && app.progress.groupCourses) != null) writeLayoutMirror(mode);
  showLayout(mode, !!animated);
}
function toggleGroup() {
  const mode = layoutMode === 'tree' ? 'grouped' : 'tree';
  const on = mode === 'grouped';
  if (app.progress.groupCourses !== on) {
    app.progress.groupCourses = on;
    app.saveProgress();
  }
  writeLayoutMirror(mode);
  showLayout(mode, true);
  if (selected && app.nodeFor(selected)) app.focusTile(selected); else app.goFit();
}

function syncRowButtons() {
  const b = app.$('rowBalanced'), a = app.$('rowAdventurous'), m = app.$('rowMethodical');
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
  app.writeUi({ rows: mode });
  syncRowButtons();
  if (!changed) return;
  buildTree();
  showLayout(layoutMode, !!animated);
}

function highlightId() { return app.lightsMode ? null : (hoverId || selected) }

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
  edgeHiSvg = app.$('edgeHi');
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
    if (app.gestureHot()) { app.scheduleGestureView.edgeDirty = true; return; }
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
  if (app.gestureHot()) { app.scheduleGestureView.edgeDirty = true; return; }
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

app.CANVAS_DPR_CAP = CANVAS_DPR_CAP;
app.LIGHTS_THRESHOLD = LIGHTS_THRESHOLD;
app.LIGHT_INV_MAX = LIGHT_INV_MAX;
app.MINS = MINS;
app.allBoxIds = allBoxIds;
app.applyBoxFilter = applyBoxFilter;
app.applyEdgeHighlight = applyEdgeHighlight;
app.applyPlayablePref = applyPlayablePref;
app.applySavedLayout = applySavedLayout;
app.buildTile = buildTile;
app.buildTree = buildTree;
app.clampPan = clampPan;
Object.defineProperty(app, "cloneHotKey", {
    get: function () { return cloneHotKey; },
    set: function (v) { cloneHotKey = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "cloneLayer", {
    get: function () { return cloneLayer; },
    set: function (v) { cloneLayer = v; },
    enumerable: true,
    configurable: true
  });
app.closeCloneMenu = closeCloneMenu;
app.courseFullyPlayable = courseFullyPlayable;
app.curL = curL;
Object.defineProperty(app, "curPos", {
    get: function () { return curPos; },
    set: function (v) { curPos = v; },
    enumerable: true,
    configurable: true
  });
app.drag = drag;
app.edgeByKey = edgeByKey;
app.edgeEls = edgeEls;
Object.defineProperty(app, "edgesSvg", {
    get: function () { return edgesSvg; },
    set: function (v) { edgesSvg = v; },
    enumerable: true,
    configurable: true
  });
app.filter = filter;
app.getBoxDescendantSkills = getBoxDescendantSkills;
app.getBoxSkills = getBoxSkills;
Object.defineProperty(app, "hoverId", {
    get: function () { return hoverId; },
    set: function (v) { hoverId = v; },
    enumerable: true,
    configurable: true
  });
app.knownGroupCourses = knownGroupCourses;
app.knownPlayableOnly = knownPlayableOnly;
app.knownRowMode = knownRowMode;
Object.defineProperty(app, "labelLayer", {
    get: function () { return labelLayer; },
    set: function (v) { labelLayer = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "layoutMode", {
    get: function () { return layoutMode; },
    set: function (v) { layoutMode = v; },
    enumerable: true,
    configurable: true
  });
app.legendBuild = legendBuild;
Object.defineProperty(app, "panel", {
    get: function () { return panel; },
    set: function (v) { panel = v; },
    enumerable: true,
    configurable: true
  });
app.panelOpen = panelOpen;
app.parkedNodes = parkedNodes;
Object.defineProperty(app, "pendingPopId", {
    get: function () { return pendingPopId; },
    set: function (v) { pendingPopId = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "pinch", {
    get: function () { return pinch; },
    set: function (v) { pinch = v; },
    enumerable: true,
    configurable: true
  });
app.placeGround = placeGround;
app.placeTiles = placeTiles;
Object.defineProperty(app, "quizEpoch", {
    get: function () { return quizEpoch; },
    set: function (v) { quizEpoch = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "quizOpen", {
    get: function () { return quizOpen; },
    set: function (v) { quizOpen = v; },
    enumerable: true,
    configurable: true
  });
app.refreshEdgeHi = refreshEdgeHi;
app.refreshTile = refreshTile;
app.regionBox = regionBox;
app.routedD = routedD;
Object.defineProperty(app, "rowMode", {
    get: function () { return rowMode; },
    set: function (v) { rowMode = v; },
    enumerable: true,
    configurable: true
  });
app.scopeForPlan = scopeForPlan;
Object.defineProperty(app, "scopePanelOpen", {
    get: function () { return scopePanelOpen; },
    set: function (v) { scopePanelOpen = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "selected", {
    get: function () { return selected; },
    set: function (v) { selected = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "selectedBoxes", {
    get: function () { return selectedBoxes; },
    set: function (v) { selectedBoxes = v; },
    enumerable: true,
    configurable: true
  });
app.selectedInOrder = selectedInOrder;
app.selectionIsAll = selectionIsAll;
app.setEdge = setEdge;
app.setPlayablePref = setPlayablePref;
app.setRowMode = setRowMode;
app.setupEdgeHi = setupEdgeHi;
app.showLayout = showLayout;
app.skillInBox = skillInBox;
app.skillInSelection = skillInSelection;
Object.defineProperty(app, "stubLayer", {
    get: function () { return stubLayer; },
    set: function (v) { stubLayer = v; },
    enumerable: true,
    configurable: true
  });
app.syncCloneTags = syncCloneTags;
app.syncEdges = syncEdges;
app.syncPlayableControl = syncPlayableControl;
app.syncStubs = syncStubs;
app.syncTiles = syncTiles;
app.syncViewport = syncViewport;
app.tileByKey = tileByKey;
app.toggleGroup = toggleGroup;
app.touchPts = touchPts;
Object.defineProperty(app, "treeDirty", {
    get: function () { return treeDirty; },
    set: function (v) { treeDirty = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "treeFlushQueued", {
    get: function () { return treeFlushQueued; },
    set: function (v) { treeFlushQueued = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "treeOriginX", {
    get: function () { return treeOriginX; },
    set: function (v) { treeOriginX = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "treeOriginY", {
    get: function () { return treeOriginY; },
    set: function (v) { treeOriginY = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "tv", {
    get: function () { return tv; },
    set: function (v) { tv = v; },
    enumerable: true,
    configurable: true
  });
app.updateBlobsDOM = updateBlobsDOM;
Object.defineProperty(app, "view", {
    get: function () { return view; },
    set: function (v) { view = v; },
    enumerable: true,
    configurable: true
  });
app.viewAnimating = viewAnimating;
Object.defineProperty(app, "world", {
    get: function () { return world; },
    set: function (v) { world = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "worldAnimLive", {
    get: function () { return worldAnimLive; },
    set: function (v) { worldAnimLive = v; },
    enumerable: true,
    configurable: true
  });
});
