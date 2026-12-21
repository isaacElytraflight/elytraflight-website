/* Skill Tree — Shared tree-view state, park/unpark, chrome, and Ginkgo zoom.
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

let tv, panel;
const panelOpen = () => panel && panel.classList.contains('open');
let view = { x: 20, y: 20, s: 1 }, selected = null, hoverId = null, quizOpen = false;
let quizEpoch = 0, treeDirty = false, treeFlushQueued = false, pendingPopId = null;
const parkedNodes = new Map();
const filter = { playable: true, view: 'tree' };
let selectedBoxes = new Set();
let scopePanelOpen = false;
const drag = { on: false, moved: false, kind: '', sx: 0, sy: 0, vx: 0, vy: 0 };
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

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
    app.selectSkill(b.dataset.id);
  });
  document.addEventListener('focusin', e => {
    if (fieldTyping(e.target)) document.body.classList.add('field-focus');
  });
  document.addEventListener('focusout', () => {
    requestAnimationFrame(() => {
      document.body.classList.toggle('field-focus', fieldTyping(document.activeElement));
    });
  });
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
  if (app.quizEl && (app.quizEl.classList.contains('open') || app.quizEl.classList.contains('tutor-open'))) return true;
  const exam = document.getElementById('exam');
  if (exam && !exam.hidden && exam.childNodes.length) return true;
  const profile = document.getElementById('profilePage');
  if (profile && !profile.hidden) return true;
  const tutor = document.getElementById('tutorPanel');
  if (tutor && !tutor.hidden) return true;
  return false;
}
function releaseTreeDom() {
  const grid = nodeById('gridView');
  if (grid && grid.childNodes.length) grid.replaceChildren();
  app.gridReady = false;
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
    if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.setCovered(true);
    return;
  }
  unparkNode(tv);
  unparkNode(grid);
  if (sky) sky.hidden = false;
  if (!document.hidden) document.documentElement.classList.remove('sky-paused');
  if (app.ginkgoOwnsTree()) {
    if (window.GinkgoLive) window.GinkgoLive.setCovered(!!(tv && tv.hidden));
    app.syncSkyBodies();
    return;
  }
  if (filter.view === 'grid') app.ensureGrid();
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

/** Classic cull is gone. Callers still invoke this after a view change. */
function scheduleTreeCull() {}
function watchWorldCamera() {}

function goHome(anim) {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) {
    window.GinkgoLive.home(!anim);
  }
}
function goFit() {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.fit();
}
function zoomAt(f, cx, cy) {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.zoomAt(f, cx, cy);
}
function focusTile(id) {
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.highlight(id, true);
}
function focusScope() {
  if (filter.view !== 'tree') return;
  if (app.ginkgoOwnsTree() && window.GinkgoLive && window.GinkgoLive.frameScope) {
    const ids = app.selectionIsAll() || selectedBoxes.size === 0 ? null : app.selectedInOrder();
    window.GinkgoLive.frameScope(ids);
  }
}

function placeGround() {
  if (window.GinkgoLive && window.GinkgoLive.placeGround) window.GinkgoLive.placeGround();
}
function syncViewport() {
  placeGround();
}

const PHONE_CHROME_MQ = '(max-width: 768px), ((pointer: coarse) and (max-height: 520px))';
function phoneChrome() {
  try { return !!window.matchMedia && matchMedia(PHONE_CHROME_MQ).matches } catch (e) { return false }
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
  });
}

function setupPanZoom() {
  if (!tv) return;
  tv.addEventListener('selectstart', e => e.preventDefault());
  tv.addEventListener('dragstart', e => e.preventDefault());
  window.addEventListener('resize', () => { syncViewport(); app.placeScopePanel(); });
  const zIn = app.$('zIn'), zOut = app.$('zOut'), zFit = app.$('zFit'), zHome = app.$('zHome');
  if (zIn) zIn.onclick = () => zoomAt(1.2, tv.clientWidth / 2, tv.clientHeight / 2);
  if (zOut) zOut.onclick = () => zoomAt(1 / 1.2, tv.clientWidth / 2, tv.clientHeight / 2);
  if (zFit) zFit.onclick = goFit;
  if (zHome) zHome.onclick = () => goHome(true);
}

app.applyChrome = applyChrome;
app.bindTileEvents = bindTileEvents;
app.drag = drag;
Object.defineProperty(app, "filter", {
    get: function () { return filter; },
    set: function (v) { filter.playable = v.playable; filter.view = v.view; },
    enumerable: true,
    configurable: true
  });
app.focusScope = focusScope;
app.focusTile = focusTile;
app.goFit = goFit;
app.goHome = goHome;
Object.defineProperty(app, "hoverId", {
    get: function () { return hoverId; },
    set: function (v) { hoverId = v; },
    enumerable: true,
    configurable: true
  });
app.nodeById = nodeById;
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
app.placeGround = placeGround;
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
app.reducedMotion = reducedMotion;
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
app.scheduleTreeCull = scheduleTreeCull;
app.setupChrome = setupChrome;
app.setupPanZoom = setupPanZoom;
app.syncTreeMount = syncTreeMount;
app.syncViewport = syncViewport;
app.treeCovered = treeCovered;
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
Object.defineProperty(app, "tv", {
    get: function () { return tv; },
    set: function (v) { tv = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "view", {
    get: function () { return view; },
    set: function (v) { view = v; },
    enumerable: true,
    configurable: true
  });
app.watchSurfaces = watchSurfaces;
app.watchWorldCamera = watchWorldCamera;
app.zoomAt = zoomAt;
});
