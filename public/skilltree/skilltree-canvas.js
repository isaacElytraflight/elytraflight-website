/* Skill Tree — Lights-mode canvas, night sky, and music controls.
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
  return Math.min(1, Math.max(0.5, s / (2 * app.MINS)));
}

function lightInvZoom(scale) {
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return Math.min(app.LIGHT_INV_MAX, Math.max(1, lightDotFactor(s) / s)).toFixed(3);
}

function applyLightInv(scale) {
  const inv = lightInvZoom(scale);
  if (syncLightInv.cur === inv || !app.tv) return;
  syncLightInv.cur = inv;
  app.tv.style.setProperty('--light-inv', inv);
}

/* Wheel zoom calls applyView every frame. Writing --light-inv in that same
   turn re-rasters the scaled world (the paint clip grows as 1/scale). A quiet
   change waits until the next task. A burst waits until the zoom settles. */
function syncLightInv(immediate) {
  if (!app.tv) return;
  const now = Date.now();
  const quiet = !syncLightInv.hold || now - syncLightInv.hold > 120;
  syncLightInv.hold = now;
  clearTimeout(syncLightInv.t);
  const target = lightInvZoom(app.view.s);
  /* Below twice min zoom the inverse is constant, so one write lets the
     world transform shrink the dots for the rest of the gesture. */
  const enterPlateau = target === (1 / (2 * app.MINS)).toFixed(3) && syncLightInv.cur !== target;
  const wait = (immediate || quiet || enterPlateau) ? 0 : 90;
  const step = () => {
    syncLightInv.t = null;
    if (app.view.s >= app.LIGHTS_THRESHOLD) return;
    // Fit and Home set the destination scale while the transform is still
    // easing. Sizing for that destination makes the dots balloon, then shrink.
    if (app.world.classList.contains('anim')) {
      syncLightInv.t = setTimeout(step, 80);
      return;
    }
    applyLightInv(app.view.s);
  };
  syncLightInv.t = setTimeout(step, wait);
}

function markInteracting(ms) {
  if (!app.tv) return;
  const hold = ms == null ? 180 : ms;
  if (!app.tv.classList.contains('interacting')) app.tv.classList.add('interacting');
  const until = Date.now() + hold;
  if (!markInteracting.until || until > markInteracting.until) markInteracting.until = until;
  clearTimeout(markInteracting.t);
  const end = () => {
    if (!app.tv) return;
    if (app.drag.on) { markInteracting.until = Date.now() + 180; markInteracting.t = setTimeout(end, 180); return; }
    const wait = markInteracting.until - Date.now();
    if (wait > 0) { markInteracting.t = setTimeout(end, wait); return; }
    app.tv.classList.remove('interacting');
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
    markInteracting(app.world && app.world.classList.contains('anim') ? 560 : 180);
  });
}

let treeCanvas = null;
let treeCanvasStats = { dots: 0, edges: 0, regions: 0, twinkle: false, paints: 0 };
let canvasGeom = null;
let canvasGeomGen = 0;
const TREE_CELL = 240;

function ensureTreeCanvas() {
  if (treeCanvas || !app.tv) return treeCanvas;
  treeCanvas = document.createElement('canvas');
  treeCanvas.id = 'treeCanvas';
  treeCanvas.setAttribute('aria-hidden', 'true');
  app.tv.insertBefore(treeCanvas, app.world);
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
      x: n.x + (n.w || app.TW) / 2,
      y: n.y + (n.h || app.TH) / 2,
      tier: app.tierOf(p.skillId),
      dim: !app.skillInSelection(p.skillId)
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
  return '#' + app.hex2rgb(hex).map(v => Math.round(v + (255 - v) * 0.62).toString(16).padStart(2, '0')).join('');
}
function edgeColorVar(id) {
  const hex = app.chColor(app.getSkillColorIndex(id));
  return skyNightUI() ? lightenHex(hex) : hex;
}
function applyEdgeColors() {
  app.edgeEls.forEach(e => e.path.style.setProperty('--edge', edgeColorVar(e.to)));
}
function nightEdgeColor(id) {
  const c = app.hex2rgb(app.chColor(app.getSkillColorIndex(id)));
  return 'rgba(' + c.map(v => Math.round(v + (255 - v) * 0.62)).join(',') + ',.82)';
}
function syncSkyBodies() {
  // The classic tree shows the sun and moon only in the zoomed-out lights
  // view. Ginkgo shows them whenever its tree is on screen.
  const treeOn = app.filter.view === 'tree' && app.tv && app.tv.isConnected && !app.tv.hidden;
  const on = app.ginkgoOwnsTree() ? !!treeOn : !!(lightsMode && treeOn);
  document.documentElement.classList.toggle('sky-bodies', on);
}
function syncNightControl() {
  const mode = knownNightMode(app.progress.nightMode) || 'auto';
  const sel = app.$('nightMode');
  if (sel && sel.value !== mode) sel.value = mode;
  if (window.SkillgroveSky) window.SkillgroveSky.setPref(mode);
}
function setNightPref(mode) {
  const next = knownNightMode(mode) || 'auto';
  app.progress.nightMode = next;
  app.saveProgress();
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
  return app.progress.musicOn !== false;
}
function musicVolume() {
  const v = knownMusicVolume(app.progress.musicVolume);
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
  const place = typeof Sky.observer === 'function' ? Sky.observer(date) : {
    lat: Sky.LAT,
    lon: typeof Sky.longitudeFromOffset === 'function' ? Sky.longitudeFromOffset(date.getTimezoneOffset()) : 0
  };
  const sky = Sky.skyAt(date, place.lat, place.lon);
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
  Music.setMuted(!app.soundPrefOn());
  if (musicPrefOn()) Music.start(!!fromGesture);
  else Music.stop();
}
function installMusic() {
  const Music = window.SkillgroveMusic;
  if (!Music || installMusic.done) return;
  installMusic.done = true;
  Music.bind({
    context: () => app.ensureAudio(),
    master: () => app.ensureAudio.master,
    sky: musicSkyAmount
  });
  applyMusicTransport(false);
}
function setMusicPref(on) {
  app.progress.musicOn = !!on;
  app.saveProgress();
  syncMusicControls();
  applyMusicTransport(true);
}
function setMusicVolume(v) {
  const next = knownMusicVolume(v);
  if (next == null) return;
  app.progress.musicVolume = next;
  app.saveProgress();
  if (window.SkillgroveMusic) window.SkillgroveMusic.setVolume(next);
  syncMusicControls();
}
function musicControls(quiz) {
  const on = musicPrefOn();
  const btn = app.el('button', {
    type: 'button',
    class: 'btn small music-toggle',
    id: quiz ? 'quizMusicToggle' : 'musicToggle',
    'aria-pressed': String(on),
    title: musicLabel(on),
    onclick: () => setMusicPref(!musicPrefOn())
  }, musicLabel(on));
  const vol = app.el('input', {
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
  return app.el('span', { class: 'music-pref' }, btn, app.el('label', { class: 'sky-pref' }, 'Volume', vol));
}
function canvasDotColor(id, tier) {
  if (tier <= 0) return '#9ca3af';
  const base = app.chColor(app.getSkillColorIndex(id));
  if (tier >= 4) return base;
  const c = app.hex2rgb(base);
  const mix = tier === 1 ? 0.42 : tier === 2 ? 0.72 : 1;
  const g = [156, 163, 175];
  return 'rgb(' + Math.round(c[0] * mix + g[0] * (1 - mix)) + ',' + Math.round(c[1] * mix + g[1] * (1 - mix)) + ',' + Math.round(c[2] * mix + g[2] * (1 - mix)) + ')';
}

function canvasMotionOn() {
  if (document.hidden) return false;
  if (app.tv && app.tv.classList.contains('interacting')) return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function paintCanvas(scene) {
  const canvas = ensureTreeCanvas();
  if (!canvas || !app.tv) return { dots: 0, edges: 0, regions: 0 };
  const dpr = Math.min(window.devicePixelRatio || 1, app.CANVAS_DPR_CAP);
  const w = app.tv.clientWidth, h = app.tv.clientHeight;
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
  const L = app.curL();
  const night = skyNightUI();
  if (canvasGeom && canvasGeom.L === L && canvasGeom.night === night && canvasGeom.gen === canvasGeomGen) return canvasGeom;
  const blobs = [];
  const edges = [];
  if (L && L.blobs) {
    const ids = Object.keys(L.blobs);
    for (let i = 0; i < ids.length; i++) {
      const b = L.blobs[ids[i]];
      const box = app.regionBox(ids[i]);
      blobs.push({
        x: b.x, y: b.y, w: b.w, h: b.h, kind: b.kind,
        parts: b.parts && b.parts.length ? b.parts : [b.points],
        fill: app.boxFill(box), stroke: app.boxStroke(box)
      });
    }
  }
  const list = L ? (L.edges || []) : [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const A = L.nodes[e.fromKey || e.from], B = L.nodes[e.toKey || e.to];
    if (!A || !B) continue;
    edges.push({
      x0: A.x + (A.w || app.TW) / 2, y0: A.y + (A.h || app.TH) / 2,
      x1: B.x + (B.w || app.TW) / 2, y1: B.y + (B.h || app.TH) / 2,
      color: night ? nightEdgeColor(e.to) : app.rgba(app.chColor(app.getSkillColorIndex(e.to)), 0.35)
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
    show: true, s: app.view.s, tx: app.view.x, ty: app.view.y, twinkle,
    index: g.index, edges: g.edges, blobs: g.blobs
  };
}

function worldCameraMoving() {
  return !!(app.world && (app.world.classList.contains('anim') || app.world.classList.contains('preanim')));
}

function canvasPicture() {
  if (!lightsMode || !app.world || !app.tv || app.tv.hidden) return false;
  // Layout morphs move each card, which this canvas does not sample.
  // A Fit/Home camera move stays on the canvas: dropping canvas-on in the
  // same turn as the world transform restyles every tile and stalls it.
  if (app.world.classList.contains('morphing')) return false;
  return true;
}

function readWorldCamera() {
  if (worldCameraMoving()) {
    const raw = getComputedStyle(app.world).transform;
    if (raw && raw !== 'none') {
      const m = new DOMMatrix(raw);
      if (m.a > 0) return { s: m.a, tx: m.e, ty: m.f };
    }
  }
  return { s: app.view.s, tx: app.view.x, ty: app.view.y };
}

function syncCanvasPicture() {
  if (!app.tv) return;
  const on = canvasPicture();
  const was = app.tv.classList.contains('canvas-on');
  if (document.hidden && on) {
    scheduleTreeCanvas.deferred = true;
    return;
  }
  if (document.hidden) scheduleTreeCanvas.deferred = true;
  if (on) {
    paintCanvas(canvasScene(canvasMotionOn()));
    if (!was) app.tv.classList.add('canvas-on');
  } else if (was) {
    stopCanvasFollow();
    app.tv.classList.add('canvas-handoff');
    app.tv.classList.remove('canvas-on');
    if (treeCanvas) treeCanvas.style.display = 'none';
    requestAnimationFrame(() => { if (app.tv) app.tv.classList.remove('canvas-handoff'); });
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
    if (document.hidden || !app.tv || !app.tv.classList.contains('canvas-on') || !canvasPicture() || !worldCameraMoving()) {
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
  if (!app.tv) return;
  const on = canvasPicture();
  const was = app.tv.classList.contains('canvas-on');
  if (worldCameraMoving() && was && on) {
    followCanvasCamera();
    return;
  }
  if (on !== was) syncCanvasPicture();
  else scheduleTreeCanvas();
}

function scheduleTreeCanvas() {
  if (app.ginkgoOwnsTree()) return;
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
    if (worldCameraMoving() && app.tv && app.tv.classList.contains('canvas-on') && canvasPicture()) {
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
  if (app.tv && app.tv.classList.contains('canvas-handoff') && !canvasPicture()) {
    app.tv.classList.remove('canvas-handoff');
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
      const span = Math.max(worldW * 0.1 - (app.tv ? app.tv.clientWidth : 800), 200);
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
  if (app.world) app.world.querySelectorAll('.tile.offscreen').forEach(snapShowTile);
  if (app.edgesSvg) app.edgesSvg.querySelectorAll('.offscreen').forEach(el => el.classList.remove('offscreen'));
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
  if (app.world) void app.world.offsetWidth;
  snapTiles.forEach(el => { if (el.style.transition === 'none') el.style.transition = ''; });
  snapTiles.clear();
}

function ensureTileCullIndex() {
  if (tileCullIndex) return tileCullIndex;
  const cols = Object.create(null);
  const list = [];
  const tiles = app.world.querySelectorAll('.tile:not(.st):not(.bench-card)');
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const key = tile.dataset.place || tile.dataset.id;
    const p = key && app.curPos[key];
    const styledL = parseFloat(tile.style.left), styledT = parseFloat(tile.style.top);
    const left = isFinite(styledL) ? styledL : (p ? p.x : 0);
    const top = isFinite(styledT) ? styledT : (p ? p.y : 0);
    const w = app.TW, h = app.TH;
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
  if (app.world && (worldCameraMoving() || app.viewAnimating())) {
    const moving = parseCamera(getComputedStyle(app.world).transform);
    if (moving) return moving;
  }
  if (app.world) {
    const inline = parseCamera(app.world.style.transform);
    if (inline) return inline;
  }
  return { s: app.view.s, tx: app.view.x, ty: app.view.y };
}

app.TREE_CELL = TREE_CELL;
app.applyEdgeColors = applyEdgeColors;
app.applyLightInv = applyLightInv;
app.applyMusicTransport = applyMusicTransport;
app.benchCanvas = benchCanvas;
app.cameraNow = cameraNow;
Object.defineProperty(app, "canvasGeomGen", {
    get: function () { return canvasGeomGen; },
    set: function (v) { canvasGeomGen = v; },
    enumerable: true,
    configurable: true
  });
app.canvasMotionOn = canvasMotionOn;
app.canvasPicture = canvasPicture;
app.edgeBoxCache = edgeBoxCache;
app.edgeColorVar = edgeColorVar;
app.ensureTileCullIndex = ensureTileCullIndex;
app.flushSnapped = flushSnapped;
app.installMusic = installMusic;
app.invalidateTileCull = invalidateTileCull;
app.knownMusicOn = knownMusicOn;
app.knownMusicVolume = knownMusicVolume;
app.knownNightMode = knownNightMode;
app.lightDotFactor = lightDotFactor;
Object.defineProperty(app, "lightsHold", {
    get: function () { return lightsHold; },
    set: function (v) { lightsHold = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "lightsMode", {
    get: function () { return lightsMode; },
    set: function (v) { lightsMode = v; },
    enumerable: true,
    configurable: true
  });
app.musicControls = musicControls;
app.onCanvasVisibility = onCanvasVisibility;
app.presentCanvas = presentCanvas;
app.queryTreeCells = queryTreeCells;
app.revealCulled = revealCulled;
app.scheduleInteract = scheduleInteract;
app.scheduleTreeCanvas = scheduleTreeCanvas;
app.setNightPref = setNightPref;
app.snapShowTile = snapShowTile;
app.syncCanvasPicture = syncCanvasPicture;
app.syncLightInv = syncLightInv;
app.syncMusicControls = syncMusicControls;
app.syncNightControl = syncNightControl;
app.syncSkyBodies = syncSkyBodies;
Object.defineProperty(app, "treeCanvasStats", {
    get: function () { return treeCanvasStats; },
    set: function (v) { treeCanvasStats = v; },
    enumerable: true,
    configurable: true
  });
app.worldCameraMoving = worldCameraMoving;
});
