/* Skill Tree — Tree virtualization, culling, and pan/zoom gestures.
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


function pathBounds(el) {
  const d = el.getAttribute('d');
  if (!d) {
    const cx = parseFloat(el.getAttribute('cx')), cy = parseFloat(el.getAttribute('cy'));
    if (!isFinite(cx) || !isFinite(cy)) return null;
    const r = parseFloat(el.getAttribute('r')) || 0;
    return { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
  }
  const prev = app.edgeBoxCache.get(el);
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
  app.edgeBoxCache.set(el, { d, box });
  return box;
}

function setOffscreen(el, off) {
  if (el.classList.contains('offscreen') === off) return;
  if (!off && el.classList.contains('tile')) app.snapShowTile(el);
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
  for (const node of app.parkedNodes.keys()) if (node.id === id) return node;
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
    if (app.drag.moved && b.closest('#world')) return;
    app.selectSkill(b.dataset.id);
  });
  document.addEventListener('pointerover', e => {
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    const from = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.tile');
    if (from === b) return;
    app.hoverId = b.dataset.id;
    if (b.classList.contains('offscreen')) b.classList.remove('offscreen');
    app.applyEdgeHighlight();
  });
  document.addEventListener('pointerout', e => {
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.tile');
    if (to === b) return;
    if (app.hoverId === b.dataset.id) { app.hoverId = null; app.applyEdgeHighlight(); }
  });
  document.addEventListener('focusin', e => {
    if (fieldTyping(e.target)) document.body.classList.add('field-focus');
    const b = tileOf(e);
    if (!b || b.classList.contains('st') || b.classList.contains('bench-card')) return;
    app.hoverId = b.dataset.id;
    if (b.classList.contains('offscreen')) b.classList.remove('offscreen');
    app.applyEdgeHighlight();
  });
  document.addEventListener('focusout', e => {
    const b = e.target && e.target.closest && e.target.closest('.tile');
    if (b && !b.classList.contains('st') && !b.classList.contains('bench-card') && app.hoverId === b.dataset.id) {
      app.hoverId = null;
      app.applyEdgeHighlight();
    }
    requestAnimationFrame(() => {
      document.body.classList.toggle('field-focus', fieldTyping(document.activeElement));
    });
  });
}
function camRect(cam) {
  if (!app.tv || !app.tv.isConnected) return null;
  const s = cam && cam.s > 0 && isFinite(cam.s) ? cam.s : (app.view.s > 0 ? app.view.s : 1);
  const tx = cam && isFinite(cam.tx) ? cam.tx : app.view.x;
  const ty = cam && isFinite(cam.ty) ? cam.ty : app.view.y;
  const w = app.tv.clientWidth, h = app.tv.clientHeight;
  if (w < 2 || h < 2) return null;
  const margin = Math.max(app.TW * 2, app.TH * 2, (w * 0.5) / s, (h * 0.5) / s);
  return { x0: (0 - tx) / s - margin, y0: (0 - ty) / s - margin, x1: (w - tx) / s + margin, y1: (h - ty) / s + margin, margin };
}
function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), margin: Math.max(a.margin || 0, b.margin || 0) };
}
function rectHitsNode(n, rect) {
  const w = n.w || app.TW, h = n.h || app.TH;
  return n.x + w >= rect.x0 && n.x <= rect.x1 && n.y + h >= rect.y0 && n.y <= rect.y1;
}
function edgeKeyOf(e) {
  return (e.fromKey || e.from) + '>' + (e.toKey || e.to);
}
function edgeHits(e, L, rect) {
  const A = L.nodes[e.fromKey || e.from], B = L.nodes[e.toKey || e.to];
  if (!A || !B) return false;
  let x0 = Math.min(A.x, B.x), y0 = Math.min(A.y, B.y);
  let x1 = Math.max(A.x + (A.w || app.TW), B.x + (B.w || app.TW));
  let y1 = Math.max(A.y + (A.h || app.TH), B.y + (B.h || app.TH));
  const mids = L.mids && L.mids[edgeKeyOf(e)];
  if (mids) for (let i = 0; i < mids.length; i++) {
    x0 = Math.min(x0, mids[i][0]); y0 = Math.min(y0, mids[i][1]);
    x1 = Math.max(x1, mids[i][0]); y1 = Math.max(y1, mids[i][1]);
  }
  return x1 >= rect.x0 && x0 <= rect.x1 && y1 >= rect.y0 && y0 <= rect.y1;
}
function dropAllEdges() {
  app.edgeByKey.forEach(e => { e.path.remove(); e.dot.remove(); });
  app.edgeByKey.clear();
  app.edgeEls.length = 0;
}
function mountEdgeRecord(e, L) {
  const key = edgeKeyOf(e);
  let rec = app.edgeByKey.get(key);
  if (!rec) {
    const NS = 'http://www.w3.org/2000/svg';
    const path = document.createElementNS(NS, 'path');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '3.2');
    path.style.setProperty('--edge', app.edgeColorVar(e.to));
    const scopeOn = app.selectedBoxes.size > 0 && !app.selectionIsAll();
    if (scopeOn && !app.skillInSelection(e.from) && !app.skillInSelection(e.to)) {
      path.classList.add('fdim');
      dot.classList.add('fdim');
    }
    app.edgesSvg.append(path, dot);
    rec = { from: e.from, to: e.to, fromKey: e.fromKey || e.from, toKey: e.toKey || e.to, path, dot };
    app.edgeByKey.set(key, rec);
  }
  const layoutNow = L || app.curL();
  if (layoutNow) {
    const from = layoutNow.nodes[rec.fromKey], to = layoutNow.nodes[rec.toKey];
    if (from && to) app.setEdge(rec, app.routedD(rec, layoutNow));
  }
  return rec;
}
function refreshEdgeList() {
  app.edgeEls.length = 0;
  app.edgeByKey.forEach(rec => app.edgeEls.push(rec));
}
function mountTileFor(place, L) {
  if (!place || !app.world) return null;
  let tile = app.tileByKey.get(place.key);
  if (tile && !tile.isConnected) { app.tileByKey.delete(place.key); tile = null; }
  if (!tile) {
    const s = app.byId[place.skillId];
    if (!s) return null;
    tile = app.buildTile(s, false, place.boxId);
    tile.dataset.place = place.key;
    if (app.lightsMode) tile.classList.add('light-mode');
    app.world.append(tile);
    app.tileByKey.set(place.key, tile);
    if (place.key === app.cloneHotKey) tile.classList.add('clone-hot');
    app.refreshTile(tile);
  } else if (place.key === app.cloneHotKey) tile.classList.add('clone-hot');
  const dest = (app.curPos && app.curPos[place.key]) || (L && L.nodes && L.nodes[place.key]);
  if (dest) { tile.style.left = dest.x + 'px'; tile.style.top = dest.y + 'px'; }
  return tile;
}
function virtualizeEdges(cam, rect) {
  const L = app.curL();
  const list = (L && L.edges) || [];
  const box = rect === undefined ? camRect(cam || app.cameraNow()) : rect;
  const want = new Set();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!box || edgeHits(e, L, box)) want.add(edgeKeyOf(e));
  }
  app.edgeByKey.forEach((rec, key) => {
    if (want.has(key)) return;
    rec.path.remove();
    rec.dot.remove();
    app.edgeByKey.delete(key);
  });
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (want.has(edgeKeyOf(e))) mountEdgeRecord(e, L);
  }
  refreshEdgeList();
  return app.edgeEls.length;
}
function wantedPlaceKeys(rect) {
  const L = app.curL();
  const places = (L && L.places) || [];
  const keys = new Set();
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const n = (app.curPos && app.curPos[p.key]) || (L.nodes && L.nodes[p.key]);
    if (!rect || (n && rectHitsNode(n, rect))) keys.add(p.key);
  }
  const active = document.activeElement;
  if (active && active.classList && active.classList.contains('tile') && app.world && app.world.contains(active)) {
    keys.add(active.dataset.place || active.dataset.id);
  }
  return keys;
}
function mountPlacesInRect(rect) {
  if (app.ginkgoOwnsTree()) return;
  const L = app.curL();
  if (!L || !app.world || !app.world.isConnected) return;
  const want = wantedPlaceKeys(rect);
  const places = L.places || [];
  let added = 0;
  for (let i = 0; i < places.length; i++) {
    if (!want.has(places[i].key)) continue;
    const had = app.tileByKey.has(places[i].key);
    if (mountTileFor(places[i], L) && !had) added++;
  }
  virtualizeEdges(null, rect);
  if (added) {
    if ((L.stubs || []).length) app.syncStubs();
    if (app.layoutMode === 'grouped') app.syncCloneTags();
  }
  if (app.labelLayer) app.world.append(app.labelLayer);
  if (app.stubLayer) app.world.append(app.stubLayer);
  if (app.cloneLayer) app.world.append(app.cloneLayer);
}
function mountAllTreeNodes() {
  const L = app.curL();
  if (!L || !app.world) return;
  const places = L.places || [];
  for (let i = 0; i < places.length; i++) mountTileFor(places[i], L);
  const list = L.edges || [];
  for (let i = 0; i < list.length; i++) mountEdgeRecord(list[i], L);
  refreshEdgeList();
  if (app.labelLayer) app.world.append(app.labelLayer);
  if (app.stubLayer) app.world.append(app.stubLayer);
  if (app.cloneLayer) app.world.append(app.cloneLayer);
}
function virtualizeTree(cam) {
  if (app.ginkgoOwnsTree()) return { painted: 0, edges: 0 };
  if (!app.world || !app.tv || !app.world.isConnected || !app.tv.isConnected) return { painted: 0, edges: 0, parked: true };
  const L = app.curL();
  if (!L) return { painted: 0, edges: 0 };
  const rect = app.world.classList.contains('morphing') ? null : camRect(cam || app.cameraNow());
  const want = wantedPlaceKeys(rect);
  const drop = [];
  app.tileByKey.forEach((tile, key) => { if (!want.has(key)) drop.push(key); });
  for (let i = 0; i < drop.length; i++) {
    const tile = app.tileByKey.get(drop[i]);
    app.tileByKey.delete(drop[i]);
    if (tile) tile.remove();
  }
  const places = L.places || [];
  let painted = 0;
  let added = 0;
  for (let i = 0; i < places.length; i++) {
    if (!want.has(places[i].key)) continue;
    const had = app.tileByKey.has(places[i].key);
    if (mountTileFor(places[i], L)) painted++;
    if (!had) added++;
  }
  const edges = virtualizeEdges(null, rect);
  if (drop.length || added) {
    if ((L.stubs || []).length) app.syncStubs();
    if (app.layoutMode === 'grouped') app.syncCloneTags();
  }
  if (app.labelLayer) app.world.append(app.labelLayer);
  if (app.stubLayer) app.world.append(app.stubLayer);
  if (app.cloneLayer) app.world.append(app.cloneLayer);
  return { painted, edges, margin: rect && rect.margin };
}
function releaseTreeDom() {
  app.tileByKey.forEach(tile => tile.remove());
  app.tileByKey.clear();
  dropAllEdges();
  if (app.stubLayer) app.stubLayer.replaceChildren();
  if (app.cloneLayer) app.cloneLayer.querySelectorAll('.clone-tag').forEach(n => n.remove());
  const grid = nodeById('gridView');
  if (grid && grid.childNodes.length) grid.replaceChildren();
  app.gridReady = false;
}
function parkNode(node) {
  if (!node || !node.isConnected) return;
  app.parkedNodes.set(node, { parent: node.parentNode, next: node.nextSibling });
  node.remove();
}
function unparkNode(node) {
  const spot = app.parkedNodes.get(node);
  if (!node || node.isConnected) { if (node) app.parkedNodes.delete(node); return; }
  if (!spot || !spot.parent) return;
  const next = spot.next && spot.next.parentNode === spot.parent ? spot.next : null;
  spot.parent.insertBefore(node, next);
  app.parkedNodes.delete(node);
}
function treeCovered() {
  if (document.body.classList.contains('quiz-open')) return true;
  if (document.body.classList.contains('exam-on')) return true;
  if (app.quizEl && (app.quizEl.classList.contains('open') || app.quizEl.classList.contains('tutor-open'))) return true;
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
    if ((app.tv && app.tv.isConnected) || (grid && grid.isConnected)) releaseTreeDom();
    parkNode(app.tv);
    parkNode(grid);
    if (sky) sky.hidden = true;
    document.documentElement.classList.add('sky-paused');
    if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.setCovered(true);
    return;
  }
  const wasParked = !!(app.tv && !app.tv.isConnected);
  unparkNode(app.tv);
  unparkNode(grid);
  if (sky) sky.hidden = false;
  if (!document.hidden) document.documentElement.classList.remove('sky-paused');
  if (app.ginkgoOwnsTree()) {
    if (window.GinkgoLive) window.GinkgoLive.setCovered(!!(app.tv && app.tv.hidden));
    app.syncSkyBodies();
    return;
  }
  if (wasParked && app.tv && app.tv.isConnected) {
    if (app.filter.view === 'grid') app.ensureGrid();
    if (treeMountAll()) {
      app.syncTiles();
      app.syncEdges();
      const L = app.curL();
      app.placeTiles(Object.keys(app.curPos).length ? app.curPos : (L && L.nodes) || {});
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
  if (app.quizEl) mo.observe(app.quizEl, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('skilltree-tutor-layout', syncTreeMount);
}
function cullZoomed(cam, scope) {
  if (!app.world || !app.tv) return { painted: 0, edges: 0 };
  if (!treeMountAll()) return virtualizeTree(cam);
  const active = !app.lightsMode && !app.world.classList.contains('morphing') && !(app.tv.classList.contains('canvas-on') && app.canvasPicture());
  if (!active && !(scope && scope.force)) {
    app.revealCulled();
    return { painted: app.world.querySelectorAll('.tile:not(.st)').length, edges: app.edgeEls.length, revealed: true };
  }
  const s = cam.s > 0 && isFinite(cam.s) ? cam.s : 1;
  const w = app.tv.clientWidth, h = app.tv.clientHeight;
  const margin = Math.max(app.TW, app.TH, (w * 0.5) / s, (h * 0.5) / s);
  const x0 = (0 - cam.tx) / s - margin, y0 = (0 - cam.ty) / s - margin;
  const x1 = (w - cam.tx) / s + margin, y1 = (h - cam.ty) / s + margin;
  const index = scope && scope.index ? scope.index : app.ensureTileCullIndex();
  const hits = app.queryTreeCells(index, x0, y0, x1, y1);
  const show = new Set();
  for (let i = 0; i < hits.length; i++) show.add(hits[i].el);
  const focused = document.activeElement;
  if (focused && focused.classList && focused.classList.contains('tile') && app.world.contains(focused)) show.add(focused);
  const hovered = app.world.querySelectorAll('.tile:hover');
  for (let i = 0; i < hovered.length; i++) show.add(hovered[i]);
  let painted = 0;
  for (let i = 0; i < index.list.length; i++) {
    const el = index.list[i].el;
    const on = show.has(el);
    if (on) painted++;
    setOffscreen(el, !on);
  }
  const edgeNodes = scope && scope.edges ? scope.edges : (app.edgesSvg ? app.edgesSvg.querySelectorAll('path:not(.bench-edge), circle') : []);
  let edges = 0;
  for (let i = 0; i < edgeNodes.length; i++) {
    const el = edgeNodes[i];
    const box = pathBounds(el);
    const on = !box || (box.x1 >= x0 && box.x0 <= x1 && box.y1 >= y0 && box.y0 <= y1);
    if (on) edges++;
    setOffscreen(el, !on);
  }
  app.flushSnapped();
  return { painted, edges, margin };
}

function scheduleTreeCull() {
  if (app.ginkgoOwnsTree()) return;
  if (scheduleTreeCull.suspend || scheduleTreeCull.queued) return;
  scheduleTreeCull.queued = true;
  requestAnimationFrame(() => {
    scheduleTreeCull.queued = false;
    if (scheduleTreeCull.suspend || !app.world) return;
    // Grouping animates the camera while the morph flag is set. Keep the
    // screen-space ground on that camera, and do not cull until the morph ends.
    if (app.world.classList.contains('morphing')) { app.placeGround(); scheduleTreeCull(); return; }
    // Fit and home move the camera with a CSS transition. Toggling the cull
    // class on that same frame, or on every frame of the ease, restyles the
    // tree and stalls the transition. Cards stay painted for the ease (they
    // were revealed on the pre-animation frame) and one cull runs once the
    // camera has settled.
    if (app.worldCameraMoving() || app.viewAnimating()) { app.placeGround(); scheduleTreeCull(); return; }
    cullZoomed(app.cameraNow());
  });
}

function watchWorldCamera() {
  if (watchWorldCamera.on || !app.world) return;
  watchWorldCamera.on = true;
  new MutationObserver(() => scheduleTreeCull()).observe(app.world, { attributes: true, attributeFilter: ['style', 'class'] });
}

function benchFrameStats(index, cam) {
  const vw = app.tv.clientWidth, vh = app.tv.clientHeight;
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
    const lightsWas = app.lightsMode;
    const canvasWas = app.tv.classList.contains('canvas-on');
    if (app.lightsMode) {
      app.lightsMode = false;
      app.world.classList.remove('lights-view');
      app.world.querySelectorAll('.tile.light-mode').forEach(t => t.classList.remove('light-mode'));
    }
    app.tv.classList.remove('canvas-on');
    app.tv.classList.add('bench-on');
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
      const item = { el: tile, x: left + app.TW / 2, y: top + app.TH / 2, l: left, t: top, w: app.TW, h: app.TH };
      list.push(item);
      const k = Math.floor(item.x / app.TREE_CELL) + ',' + Math.floor(item.y / app.TREE_CELL);
      (cols[k] || (cols[k] = [])).push(item);
    }
    app.world.append(host);
    const index = { cell: app.TREE_CELL, cols, list };
    const NS = 'http://www.w3.org/2000/svg';
    const made = [];
    for (let i = colsN; i < count; i++) {
      const path = document.createElementNS(NS, 'path');
      path.classList.add('bench-edge');
      const from = list[i - colsN], to = list[i];
      path.setAttribute('d', 'M' + from.x + ',' + from.y + ' L' + to.x + ',' + to.y);
      app.edgesSvg.append(path);
      made.push(path);
    }
    const steps = 24;
    const stepPx = 48;
    const frames = [];
    let step = 0;
    let warm = 4;
    let missing = 0;
    let mid = { painted: 0, viewCards: 0, edges: 0 };
    const saved = app.world.style.transform;
    let prev = performance.now();
    const place = n => {
      const cam = { s: 1, tx: 40 - n * stepPx, ty: 30 };
      app.world.style.transform = 'translate(' + cam.tx + 'px,30px) scale(1)';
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
      app.tv.classList.remove('bench-on');
      app.world.style.transform = saved;
      if (lightsWas) {
        app.lightsMode = true;
        app.world.classList.add('lights-view');
        app.world.querySelectorAll('.tile:not(.bench-card)').forEach(t => t.classList.add('light-mode'));
      }
      if (canvasWas) app.tv.classList.add('canvas-on');
      scheduleTreeCull.suspend = false;
      app.invalidateTileCull();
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
  if (app.lightsMode === on) return;
  app.lightsMode = on;
  app.world.classList.toggle('lights-view', app.lightsMode);
  app.world.querySelectorAll('.tile').forEach(t => t.classList.toggle('light-mode', app.lightsMode));
  app.applyEdgeHighlight();
  // Zoomed-out hit targets are the DOM cards (the canvas is pointer-events
  // none). A cull class would skip their paint and is not used there.
  if (on) app.revealCulled();
  else scheduleTreeCull();
  app.syncSkyBodies();
}

function releaseLightsHold() {
  const held = app.lightsHold;
  app.lightsHold = false;
  if (held) {
    const on = app.view.s < app.LIGHTS_THRESHOLD;
    if (on) app.applyLightInv(app.view.s);
    commitLightsMode(on);
  }
  app.presentCanvas();
}

function gestureHot() {
  return !!((app.drag.on && app.drag.moved) || app.pinch || scheduleGestureView.wheeling);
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
  if (app.ginkgoOwnsTree()) return;
  app.clampPan();
  app.scheduleInteract();
  app.world.style.transform = `translate(${app.view.x}px,${app.view.y}px) scale(${app.view.s})`;
  const shouldLights = app.view.s < app.LIGHTS_THRESHOLD;
  const animating = app.world.classList.contains('anim');
  const deferLights = shouldLights && !app.lightsMode && animating;
  if (deferLights) app.lightsHold = true;
  else if (!animating) app.lightsHold = false;
  if (shouldLights) app.syncLightInv(shouldLights !== app.lightsMode && !deferLights);
  else {
    if (app.syncLightInv.t) { clearTimeout(app.syncLightInv.t); app.syncLightInv.t = null; }
    if (app.tv && app.syncLightInv.cur !== '1.000') {
      app.syncLightInv.cur = '1.000';
      app.tv.style.setProperty('--light-inv', '1.000');
    }
  }
  const gesturing = !!(opts && opts.gesture);
  const canCull = !app.world.classList.contains('morphing') && !app.worldCameraMoving() && !app.viewAnimating();
  if (deferLights) app.refreshEdgeHi();
  else if (shouldLights !== app.lightsMode) commitLightsMode(shouldLights);
  else if (gesturing) scheduleGestureView.edgeDirty = true;
  else {
    // Cull before the mask. A card that just entered the viewport is still
    // marked offscreen until this runs, and drawEdgeHi skips those.
    scheduleGestureView.edgeDirty = false;
    if (canCull) cullZoomed(app.cameraNow());
    app.refreshEdgeHi();
  }
  app.presentCanvas();
  app.placeGround();
  if (gesturing && canCull) cullZoomed(app.cameraNow());
  else scheduleTreeCull();
  if (app.tourActive) app.tourLayout();
}
function animateView(fn) {
  // Flatten per-card layers before the transform changes. Doing both in one
  // frame leaves the transition pending and the zoom appears stuck.
  animateView.fn = fn;
  if (animateView.queued) return;
  animateView.queued = true;
  app.world.classList.add('preanim');
  const startCam = { s: app.view.s, tx: app.view.x, ty: app.view.y };
  // One frame before the transform, so the ease is not left pending.
  if (treeMountAll()) app.revealCulled();
  requestAnimationFrame(() => {
    animateView.queued = false;
    const run = animateView.fn;
    app.world.classList.remove('preanim');
    app.world.classList.add('anim');
    app.worldAnimLive = true;
    run();
    if (!treeMountAll()) mountPlacesInRect(unionRect(camRect(startCam), camRect({ s: app.view.s, tx: app.view.x, ty: app.view.y })));
    clearTimeout(animateView.t);
    animateView.t = setTimeout(() => {
      app.world.classList.remove('anim');
      releaseLightsHold();
    }, 500);
  });
}

function fitBox(x, y, w, h, maxS, minS) {
  const vw = app.tv.clientWidth - (app.panelOpen() ? 372 : 0), vh = app.tv.clientHeight, m = 30;
  const s = Math.max(minS || app.MINS, Math.min(maxS, (vw - m * 2) / w, (vh - m * 2) / h));
  app.view = { s, x: (vw - w * s) / 2 - x * s, y: Math.max(m - y * s, (vh - h * s) / 2 - y * s) };
}

function bboxOf(ids) {
  const P = app.curL().nodes; const ps = ids.map(i => P[i]).filter(Boolean);
  if (!ps.length) return null;
  const x0 = Math.min(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)), x1 = Math.max(...ps.map(p => p.x + (p.w || app.TW))), y1 = Math.max(...ps.map(p => p.y + (p.h || app.TH)));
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
  app.world.classList.remove('anim');
  fitBox(box.x - 48, box.y - 48, box.w + 96, box.h + 96, 1.35);
  applyView();
  return true;
}

function nodeFor(id) {
  const L = app.curL();
  if (!L || !L.nodes) return null;
  if (L.nodes[id]) return { key: id, n: L.nodes[id] };
  const place = (L.places || []).find(p => p.skillId === id && L.nodes[p.key]);
  return place ? { key: place.key, n: L.nodes[place.key] } : null;
}

const HOME_BOTTOM = 84;

function groupedFrameBox() {
  const L = app.curL();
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
    if (n) grow(n.x, n.y, n.w || app.TW, n.h || app.TH);
  });
  if (!isFinite(x0)) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function goHome(anim) {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) {
    window.GinkgoLive.home(!anim);
    return;
  }
  let box; const L = app.curL();
  if (app.layoutMode === 'grouped') {
    box = groupedFrameBox();
    if (!box) { goFit(); return; }
  } else {
    const ids = (L.places || []).map(p => p.key);
    box = bboxOf(ids.length ? ids : []);
    if (box) { const bottom = L.h - app.WPAD; if (bottom > box.y + box.h) box.h = bottom - box.y; }
  }
  if (!box) { goFit(); return; }
  const f = () => {
    const vw = app.tv.clientWidth - (app.panelOpen() ? 372 : 0), vh = app.tv.clientHeight;
    app.view.s = Math.max(app.layoutMode === 'tree' ? .55 : app.MINS, Math.min(1, (vw - 60) / box.w, (vh - 30 - HOME_BOTTOM) / box.h));
    app.view.x = (vw - box.w * app.view.s) / 2 - box.x * app.view.s;
    app.view.y = vh - HOME_BOTTOM - (box.y + box.h) * app.view.s;
    if (app.layoutMode === 'tree') app.view.x = vw / 2 - (box.x + box.w / 2) * app.view.s;
    applyView();
  };
  anim ? animateView(f) : f();
}

function goFit() {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) { window.GinkgoLive.fit(); return; }
  const L = app.curL(); animateView(() => { fitBox(0, 0, L.w, L.h, 1); applyView() });
}

function zoomAt(f, cx, cy, gesture) {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) { window.GinkgoLive.zoomAt(f, cx, cy); return; }
  const ns = Math.max(app.MINS, Math.min(1.8, app.view.s * f)), k = ns / app.view.s;
  app.view.x = cx - (cx - app.view.x) * k; app.view.y = cy - (cy - app.view.y) * k; app.view.s = ns;
  if (gesture) scheduleGestureView();
  else applyView();
}

function panToKey(key) {
  const n = app.curL().nodes[key]; if (!n) return;
  animateView(() => {
    const vw = app.tv.clientWidth - (app.panelOpen() ? 372 : 0), vh = app.tv.clientHeight;
    app.view.s = Math.min(1.2, Math.max(app.view.s, .85)); app.view.x = vw / 2 - (n.x + app.TW / 2) * app.view.s; app.view.y = vh / 2 - (n.y + app.TH / 2) * app.view.s; applyView();
  });
}

function focusTile(id) {
  const hit = nodeFor(id); if (!hit) return;
  app.cloneHotKey = '';
  app.world.querySelectorAll('.tile.clone-hot').forEach(t => t.classList.remove('clone-hot'));
  panToKey(hit.key);
}

function focusPlace(key) {
  if (!app.curL().nodes[key]) return;
  app.cloneHotKey = key;
  app.world.querySelectorAll('.tile.clone-hot').forEach(t => t.classList.remove('clone-hot'));
  const tile = app.tileByKey.get(key);
  if (tile) tile.classList.add('clone-hot');
  panToKey(key);
}

function focusScope() {
  if (app.filter.view !== 'tree') return;
  if (app.ginkgoOwnsTree() && window.GinkgoLive && window.GinkgoLive.frameScope) {
    const ids = app.selectionIsAll() || app.selectedBoxes.size === 0 ? null : app.selectedInOrder();
    window.GinkgoLive.frameScope(ids);
    return;
  }
  if (app.selectionIsAll() || app.selectedBoxes.size === 0) { app.layoutMode === 'grouped' ? goHome(true) : goFit(); return }
  const L = app.curL();
  if (app.layoutMode === 'grouped' && L.blobs) {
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
  const r = app.tv.getBoundingClientRect();
  app.treeOriginX = r.left; app.treeOriginY = r.top;
}
function pinchMetrics() {
  const pts = [];
  for (const p of app.touchPts.values()) { pts.push(p); if (pts.length === 2) break }
  const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  return {
    mx: (pts[0].x + pts[1].x) / 2 - app.treeOriginX,
    my: (pts[0].y + pts[1].y) / 2 - app.treeOriginY,
    dist: dist < 1 ? 1 : dist
  };
}
function beginPinch() {
  const g = pinchMetrics();
  app.pinch = { s: app.view.s, x: app.view.x, y: app.view.y, dist: g.dist, mx: g.mx, my: g.my };
  // Stay in the active drag so a pause keeps the interacting hold, same as a one-finger pan.
  app.drag.on = true; app.drag.kind = 'touch'; app.drag.moved = true;
  app.tv.classList.add('drag'); app.world.classList.remove('anim'); clearSelection();
}
function applyPinch() {
  if (!app.pinch || app.touchPts.size < 2) return;
  const g = pinchMetrics();
  const base = app.pinch.s > 0 && isFinite(app.pinch.s) ? app.pinch.s : app.MINS;
  const ns = Math.max(app.MINS, Math.min(1.8, base * (g.dist / app.pinch.dist)));
  const wx = (app.pinch.mx - app.pinch.x) / base, wy = (app.pinch.my - app.pinch.y) / base;
  app.view.s = ns; app.view.x = g.mx - wx * ns; app.view.y = g.my - wy * ns; scheduleGestureView();
}
function onTouchDown(e) {
  const t = e.target;
  if (!t || !t.closest || t.closest('.toggle,.clone-tag,.clone-menu,.zoomctl,#chLegend')) return;
  if (!app.touchPts.size) rememberTreeOrigin();
  app.touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (app.touchPts.size >= 2) beginPinch();
  else {
    app.pinch = null; app.drag.on = true; app.drag.kind = 'touch'; app.drag.moved = false;
    app.drag.sx = e.clientX; app.drag.sy = e.clientY; app.drag.vx = app.view.x; app.drag.vy = app.view.y;
  }
}
function onTouchMove(e) {
  const p = app.touchPts.get(e.pointerId); if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (app.touchPts.size >= 2) {
    if (!app.pinch) beginPinch();
    app.drag.moved = true; applyPinch(); clearSelection(); return;
  }
  if (!app.drag.on || app.drag.kind !== 'touch') return;
  const dx = e.clientX - app.drag.sx, dy = e.clientY - app.drag.sy;
  if (!app.drag.moved && Math.hypot(dx, dy) > TAP_PX) { app.drag.moved = true; app.tv.classList.add('drag'); app.world.classList.remove('anim'); clearSelection() }
  if (app.drag.moved) { app.view.x = app.drag.vx + dx; app.view.y = app.drag.vy + dy; scheduleGestureView(); clearSelection() }
}
function onTouchUp(e) {
  if (!app.touchPts.has(e.pointerId)) return;
  app.touchPts.delete(e.pointerId);
  if (app.touchPts.size >= 2) { beginPinch(); return }
  if (app.touchPts.size === 1) {
    const p = app.touchPts.values().next().value;
    app.pinch = null; app.drag.on = true; app.drag.kind = 'touch'; app.drag.moved = true;
    app.drag.sx = p.x; app.drag.sy = p.y; app.drag.vx = app.view.x; app.drag.vy = app.view.y; return;
  }
  app.pinch = null; app.drag.on = false; app.drag.kind = '';
  app.tv.classList.remove('drag');
  setTimeout(() => { app.drag.moved = false }, 0);
  if (scheduleGestureView.edgeDirty) scheduleGestureView();
}
function endMouseDrag() {
  if (!app.drag.on || app.drag.kind !== 'mouse') return;
  app.drag.on = false; app.drag.kind = '';
  app.tv.classList.remove('drag');
  setTimeout(() => { app.drag.moved = false }, 0);
  if (scheduleGestureView.edgeDirty) scheduleGestureView();
}
function applyChrome(collapsed) {
  document.documentElement.classList.toggle('chrome-collapsed', !!collapsed);
  const btn = app.$('chromeToggle'), label = app.$('chromeToggleLabel');
  if (!btn || !label) return;
  btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  label.textContent = collapsed ? 'Show toolbar' : 'Hide toolbar';
  if (app.tourActive) app.tourLayout();
}
function setupChrome() {
  const btn = app.$('chromeToggle');
  if (!btn || setupChrome.bound) return;
  setupChrome.bound = true;
  const saved = app.readUi();
  applyChrome(saved.chromeCollapsed == null ? phoneChrome() : !!saved.chromeCollapsed);
  btn.addEventListener('click', () => {
    const next = !document.documentElement.classList.contains('chrome-collapsed');
    applyChrome(next);
    app.writeUi({ chromeCollapsed: next });
    if (app.tourActive) app.tourChromeRestore = false;
    if (app.panelOpen()) app.placePanel();
    app.refreshEdgeHi();
    app.scheduleTreeCanvas();
    scheduleTreeCull();
  });
}

function setupPanZoom() {
  app.tv.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.zoomctl,#chLegend,.toggle')) e.preventDefault() });
  app.tv.addEventListener('selectstart', e => e.preventDefault());
  app.tv.addEventListener('dragstart', e => e.preventDefault());
  app.tv.addEventListener('pointerdown', e => {
    if (app.ginkgoOwnsTree()) return;
    if (app.examOpen) return;
    if (!isMousePointer(e)) { onTouchDown(e); return }
    if (app.touchPts.size || e.button !== 0 || e.target.closest('.toggle,.clone-tag,.clone-menu,#chLegend')) return;
    app.drag.on = true; app.drag.kind = 'mouse'; app.drag.moved = false; app.drag.sx = e.clientX; app.drag.sy = e.clientY; app.drag.vx = app.view.x; app.drag.vy = app.view.y;
  });
  window.addEventListener('pointermove', e => {
    if (app.examOpen) return;
    if (!isMousePointer(e)) { onTouchMove(e); return }
    if (!app.drag.on || app.drag.kind !== 'mouse') return;
    const dx = e.clientX - app.drag.sx, dy = e.clientY - app.drag.sy;
    if (!app.drag.moved && Math.hypot(dx, dy) > 5) { app.drag.moved = true; app.tv.classList.add('drag'); app.world.classList.remove('anim'); clearSelection() }
    if (app.drag.moved) { app.view.x = app.drag.vx + dx; app.view.y = app.drag.vy + dy; scheduleGestureView(); clearSelection() }
  });
  window.addEventListener('pointerup', e => { if (!isMousePointer(e)) { onTouchUp(e); return } endMouseDrag() });
  window.addEventListener('pointercancel', e => { if (!isMousePointer(e)) { onTouchUp(e); return } endMouseDrag() });
  app.tv.addEventListener('touchmove', e => {
    const t = e.target;
    if (!t || !t.closest || t.closest('.zoomctl,#chLegend,.toggle,.clone-tag,.clone-menu')) return;
    if (app.touchPts.size >= 2 || app.drag.moved) e.preventDefault();
  }, { passive: false });
  app.tv.addEventListener('wheel', e => {
    if (app.ginkgoOwnsTree()) return;
    if (app.examOpen) return;
    const grid = e.target.closest && e.target.closest('#chLegend .lgrid');
    if (grid && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const room = grid.scrollHeight - grid.clientHeight;
      const down = e.deltaY > 0 && grid.scrollTop < room - 1;
      const up = e.deltaY < 0 && grid.scrollTop > 0;
      if (room > 1 && (down || up) && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) return;
    }
    e.preventDefault(); app.world.classList.remove('anim');
    markWheelGesture();
    if (e.ctrlKey || e.metaKey) { const r = app.tv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - r.left, e.clientY - r.top, true) }
    else if (e.shiftKey && !e.deltaX) { app.view.x -= e.deltaY; scheduleGestureView() }
    else { app.view.x -= e.deltaX; app.view.y -= e.deltaY; scheduleGestureView() }
  }, { passive: false });
  window.addEventListener('resize', () => { app.syncViewport(); app.scheduleTreeCanvas(); scheduleTreeCull(); app.placeScopePanel(); });
  app.$('zIn').onclick = () => zoomAt(1.2, app.tv.clientWidth / 2, app.tv.clientHeight / 2);
  app.$('zOut').onclick = () => zoomAt(1 / 1.2, app.tv.clientWidth / 2, app.tv.clientHeight / 2);
  app.$('zFit').onclick = goFit; app.$('zHome').onclick = () => goHome(true);
  app.$('btnGroup').onclick = app.toggleGroup;
}

app.applyChrome = applyChrome;
app.applyView = applyView;
app.benchZoomed = benchZoomed;
app.bindTileEvents = bindTileEvents;
app.dropAllEdges = dropAllEdges;
app.focusPlace = focusPlace;
app.focusScope = focusScope;
app.focusTile = focusTile;
app.frameOn = frameOn;
app.gestureHot = gestureHot;
app.goFit = goFit;
app.goHome = goHome;
app.mountAllTreeNodes = mountAllTreeNodes;
app.mountEdgeRecord = mountEdgeRecord;
app.nodeById = nodeById;
app.nodeFor = nodeFor;
app.scheduleGestureView = scheduleGestureView;
app.scheduleTreeCull = scheduleTreeCull;
app.setupChrome = setupChrome;
app.setupPanZoom = setupPanZoom;
app.syncTreeMount = syncTreeMount;
app.treeCovered = treeCovered;
app.treeMountAll = treeMountAll;
app.virtualizeEdges = virtualizeEdges;
app.watchSurfaces = watchSurfaces;
app.watchWorldCamera = watchWorldCamera;
});
