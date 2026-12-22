/* Skill Tree — Ginkgo view loader and the hooks the live tree uses.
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


/* ====================== ginkgo (default live tree) ====================== */
let ginkgoReady = null;
let ginkgoBaseShape = null;
let ginkgoShapeGen = 0;
const ginkgoOverrideCache = Object.create(null);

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

/* Execution order matches the live tree's module dependencies. Preload
   starts the downloads together; the sequential script chain still runs
   each file only after the previous file has executed. */
const GINKGO_SCRIPT_FILES = [
  'ginkgo-override.js',
  'ginkgo-icons.js',
  'ginkgo-render-layout.js',
  'ginkgo-render-draw.js',
  'ginkgo-render-labels.js',
  'ginkgo-render-decor.js',
  'ginkgo-render-snap.js',
  'ginkgo-render.js',
  'ginkgo-scale.js',
  'ginkgo-live-core.js',
  'ginkgo-live-camera.js',
  'ginkgo-live-snap.js',
  'ginkgo-live-input.js',
  'ginkgo-live.js'
];

/**
 * Insert preload links for the Ginkgo scripts. Each href is the same
 * cache-busted URL the later `<script src>` uses, so the browser reuses
 * one download. Skips a URL that is already preloaded.
 * Inputs: ordered file names from `#ginkgoAssets`.
 */
function preloadGinkgoScripts(files) {
  for (let i = 0; i < files.length; i++) {
    const href = ginkgoAsset(files[i]);
    if (document.querySelector('link[rel="preload"][as="script"][href="' + href + '"]')) continue;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'script';
    link.href = href;
    document.head.appendChild(link);
  }
}

/**
 * Load one Ginkgo script from its original cache-busted URL.
 * Inputs: relative `file?v=` URL from `#ginkgoAssets`.
 * Result: a promise that settles after the script executes, or rejects on error.
 */
function loadGinkgoScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(src));
    document.body.appendChild(script);
  });
}

/**
 * Load the Ginkgo scripts and `tree-shape.json`.
 * Preload links start at this lazy boot point, after the stylesheet has
 * already loaded. Scripts still execute in the current module order from
 * the original sequential chain. A failed script rejects and later files
 * are never inserted.
 * Result: a promise for the parsed base tree shape.
 */
function loadGinkgoAssets() {
  preloadGinkgoScripts(GINKGO_SCRIPT_FILES);
  const shapeUrl = ginkgoAsset('tree-shape.json');
  const scripts = loadGinkgoScript(ginkgoAsset('ginkgo-override.js'))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-icons.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render-layout.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render-draw.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render-labels.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render-decor.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render-snap.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-render.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-scale.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live-core.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live-camera.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live-snap.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live-input.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live.js')));
  const boot = window.__skillgroveBoot;
  const shapePromise = (boot && boot.treeShape)
    ? boot.treeShape.catch(() => fetch(app.BASE_URL + shapeUrl).then(res => {
      if (!res.ok) throw new Error('tree-shape ' + res.status);
      return res.json();
    }))
    : fetch(app.BASE_URL + shapeUrl).then(res => {
      if (!res.ok) throw new Error('tree-shape ' + res.status);
      return res.json();
    });
  return Promise.all([scripts, shapePromise]).then(pair => pair[1]);
}

function courseKeyOfBox(box) {
  return box && typeof box.course_key === 'string' ? box.course_key.trim() : '';
}

function universityOfBox(box) {
  return box && typeof box.university === 'string' ? box.university.trim() : '';
}

function isGinkgoCourseBox(box) {
  return !!(box && (box.kind === 'course' || box.kind === 'textbook'));
}

function chaptersOfBox(box) {
  const chapters = [];
  for (const childId of box.children || []) {
    const child = app.boxById[childId];
    if (!child || child.kind !== 'chapter') continue;
    const ids = [];
    for (const skillId of child.skills || []) {
      if (typeof skillId === 'string' && skillId) ids.push(skillId);
    }
    chapters.push({ id: child.id, title: child.title || child.id, skills: ids });
  }
  return chapters;
}

function courseKeyGroups(boxes) {
  const groups = new Map();
  (boxes || []).forEach(box => {
    const key = courseKeyOfBox(box);
    if (!key || !isGinkgoCourseBox(box)) return;
    let list = groups.get(key);
    if (!list) groups.set(key, list = []);
    list.push(box);
  });
  return groups;
}

/**
 * Resolve a shoot course id to the version the current university shows.
 * A shoot stored as me132 still maps to am08 in the generic view.
 */
function resolveGinkgoCourse(courseId) {
  if (!courseId || !app.boxById) return courseId || '';
  const box = app.boxById[courseId];
  const key = courseKeyOfBox(box);
  if (!key) return courseId;
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  const group = [];
  boxes.forEach(item => {
    if (courseKeyOfBox(item) === key && isGinkgoCourseBox(item)) group.push(item);
  });
  if (group.length < 2) return courseId;
  const university = app.activeUniversity ? app.activeUniversity() : '';
  let preferred = null;
  if (university && university !== 'generic') {
    preferred = group.find(item => universityOfBox(item) === university) || null;
  }
  if (!preferred) preferred = group.find(item => !universityOfBox(item)) || null;
  return preferred ? preferred.id : courseId;
}

function aliasCourseKeyMap(map, pick) {
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  courseKeyGroups(boxes).forEach(group => {
    if (group.length < 2) return;
    const preferredId = resolveGinkgoCourse(group[0].id);
    const value = pick(preferredId);
    if (value == null) return;
    group.forEach(box => { map[box.id] = value; });
  });
}

function ginkgoChapters() {
  const courses = {};
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!isGinkgoCourseBox(box)) continue;
    courses[box.id] = chaptersOfBox(box);
  }
  aliasCourseKeyMap(courses, id => courses[id]);
  return courses;
}

function ginkgoLabels() {
  const labels = {};
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!isGinkgoCourseBox(box)) continue;
    labels[box.id] = box.tab_title || box.title || box.id;
  }
  aliasCourseKeyMap(labels, id => labels[id]);
  if (app.byId) {
    for (const id in app.byId) {
      const skill = app.byId[id];
      if (skill && skill.name && !labels[id]) labels[id] = skill.name;
    }
  }
  return labels;
}

function cloneShape(shape) {
  return JSON.parse(JSON.stringify(shape));
}

function overrideApi() {
  return window.GinkgoOverride || null;
}

/**
 * Fetch tree-shape.<slug>.json for a university.
 * A 404, a network error, or malformed JSON returns null so the base shape stays.
 */
function loadUniversityOverride(university) {
  const Override = overrideApi();
  const slug = Override && Override.universitySlug ? Override.universitySlug(university) : '';
  if (!slug || slug === 'generic') return Promise.resolve(null);
  if (Object.prototype.hasOwnProperty.call(ginkgoOverrideCache, slug)) {
    return Promise.resolve(ginkgoOverrideCache[slug]);
  }
  const file = 'tree-shape.' + slug + '.json';
  const url = ginkgoAsset(file);
  return fetch(app.BASE_URL + url).then(res => {
    if (res.status === 404) {
      ginkgoOverrideCache[slug] = null;
      return null;
    }
    if (!res.ok) return null;
    return res.json().then(data => {
      ginkgoOverrideCache[slug] = data && typeof data === 'object' ? data : null;
      return ginkgoOverrideCache[slug];
    }).catch(() => null);
  }).catch(() => null);
}

/**
 * Remember the generic base shape and apply the active university override.
 * A stale call after a later university switch returns null.
 */
async function prepareGinkgoShape(baseShape) {
  if (baseShape) ginkgoBaseShape = cloneShape(baseShape);
  if (!ginkgoBaseShape) return null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const gen = ginkgoShapeGen;
    const university = app.activeUniversity ? app.activeUniversity() : 'generic';
    let override = null;
    if (university && university !== 'generic') {
      override = await loadUniversityOverride(university);
    }
    if (gen !== ginkgoShapeGen) continue;
    const current = app.activeUniversity ? app.activeUniversity() : 'generic';
    if (current !== university) continue;
    const Override = overrideApi();
    if (!Override || !Override.applyShapeOverride) return cloneShape(ginkgoBaseShape);
    return Override.applyShapeOverride(ginkgoBaseShape, override);
  }
  const Override = overrideApi();
  if (!Override || !Override.applyShapeOverride) return cloneShape(ginkgoBaseShape);
  return Override.applyShapeOverride(ginkgoBaseShape, null);
}

/**
 * Re-apply the active university shape on the live tree.
 * Learner progress is not read or written. A later call wins over an older fetch.
 */
async function refreshGinkgoUniversity() {
  if (!app.ginkgoOwnsTree || !app.ginkgoOwnsTree()) return;
  ginkgoShapeGen++;
  if (!window.GinkgoLive || !ginkgoBaseShape) return;
  if (window.GinkgoLive.rebuildLayout) window.GinkgoLive.rebuildLayout();
  const shape = await prepareGinkgoShape();
  if (!shape || !window.GinkgoLive) return;
  if (window.GinkgoLive.setShape) window.GinkgoLive.setShape(shape);
  else if (window.GinkgoLive.refresh) window.GinkgoLive.refresh();
}

function ginkgoState(id) {
  if (!app.byId[id] || !app.isPlayable(id)) return 'soon';
  const tier = app.tierOf(id);
  if (tier >= 4) return 'mastered';
  if (tier === 3) return 'level2';
  if (tier === 2) return 'level1';
  if (tier === 1) return 'practiced';
  if (app.isReady(id)) return 'ready';
  return 'unpracticed';
}

function ginkgoCamera() {
  const saved = app.readUi().ginkgo;
  if (!saved || typeof saved !== 'object') return null;
  if (!Number.isFinite(saved.x) || !Number.isFinite(saved.y) || !Number.isFinite(saved.k)) return null;
  return { x: saved.x, y: saved.y, k: saved.k };
}

let ginkgoCourseId = '';
let ginkgoCoursePanel = null;

/** True when the compact Ginkgo course panel is on screen. */
function ginkgoCourseOpen() {
  return !!(ginkgoCoursePanel && !ginkgoCoursePanel.hidden && ginkgoCourseId);
}

/** Hide the compact course panel and clear its course id. */
function closeGinkgoCourse() {
  ginkgoCourseId = '';
  if (!ginkgoCoursePanel) return;
  ginkgoCoursePanel.hidden = true;
  ginkgoCoursePanel.setAttribute('aria-hidden', 'true');
}

/** True when the course has at least one playable skill an exam can draw from. */
function courseHasExam(boxId) {
  const ids = app.getBoxDescendantSkills ? app.getBoxDescendantSkills(boxId) : [];
  return ids.some(id => app.isPlayable(id));
}

/** Build the compact course panel once, on first open. */
function ensureGinkgoCoursePanel() {
  const host = app.tv || document.getElementById('treeView');
  if (ginkgoCoursePanel) {
    if (host && ginkgoCoursePanel.parentNode !== host) host.append(ginkgoCoursePanel);
    return ginkgoCoursePanel;
  }
  if (!host) return null;
  const panel = app.el('aside', {
    id: 'ginkgoCoursePanel',
    class: 'ginkgo-course-panel',
    role: 'dialog',
    'aria-modal': 'false',
    'aria-labelledby': 'ginkgoCourseTitle',
    hidden: true,
    'aria-hidden': 'true'
  });
  const close = app.el('button', {
    type: 'button',
    id: 'ginkgoCourseClose',
    class: 'ginkgo-course-close',
    'aria-label': 'Close course panel',
    onclick: e => { e.preventDefault(); e.stopPropagation(); closeGinkgoCourse(); }
  }, '×');
  panel.append(
    close,
    app.el('h2', { id: 'ginkgoCourseTitle' }),
    app.el('p', { id: 'ginkgoCourseProgress', class: 'ginkgo-course-progress' }),
    app.el('button', {
      type: 'button',
      id: 'ginkgoCourseExam',
      class: 'btn primary',
      onclick: e => {
        e.preventDefault();
        e.stopPropagation();
        const boxId = ginkgoCourseId;
        closeGinkgoCourse();
        if (boxId && app.openExamSetup) app.openExamSetup(boxId);
      }
    }, 'Take exam'));
  host.append(panel);
  ginkgoCoursePanel = panel;
  if (!ensureGinkgoCoursePanel.bound) {
    document.addEventListener('pointerdown', e => {
      if (!ginkgoCourseOpen()) return;
      if (e.target.closest && e.target.closest('#ginkgoCoursePanel')) return;
      closeGinkgoCourse();
    });
    ensureGinkgoCoursePanel.bound = true;
  }
  return panel;
}

/**
 * Open the compact course panel for a Ginkgo course badge.
 * Shows the course title, progress, and Take exam when the course has exams.
 */
function openGinkgoCourse(courseId) {
  if (!app.ginkgoOwnsTree() || !courseId || !app.boxById[courseId]) return;
  if (app.panelOpen && app.panelOpen()) app.closePanel();
  const panel = ensureGinkgoCoursePanel();
  if (!panel) return;
  const box = app.boxById[courseId];
  const ids = app.getBoxDescendantSkills(courseId);
  const playable = ids.filter(id => app.isPlayable(id));
  const mastered = playable.filter(id => app.tierOf(id) >= 4).length;
  ginkgoCourseId = courseId;
  panel.hidden = false;
  panel.setAttribute('aria-hidden', 'false');
  panel.querySelector('#ginkgoCourseTitle').textContent = box.tab_title || box.title || courseId;
  panel.querySelector('#ginkgoCourseProgress').textContent = playable.length
    ? mastered + ' of ' + playable.length + ' playable skills mastered'
    : 'No playable skills in this course yet';
  const examBtn = panel.querySelector('#ginkgoCourseExam');
  examBtn.hidden = !courseHasExam(courseId);
}

function ginkgoHooks() {
  return {
    ready: () => !!(app.dataReady && app.byId),
    chapters: ginkgoChapters,
    labels: ginkgoLabels,
    resolveCourse: resolveGinkgoCourse,
    stateOf: ginkgoState,
    startHere: () => !!(app.byId && app.byId['start-here']),
    learner: () => {
      const auth = window.SkillgroveAuth;
      const user = auth && auth.getUser ? auth.getUser() : null;
      return user && user.id ? String(user.id) : '';
    },
    prereqs: id => (app.byId[id] && app.byId[id].prereqs) || [],
    dependents: id => app.dependents[id] || [],
    select: id => app.selectSkill(id, id === 'start-here'),
    openCourse: courseId => openGinkgoCourse(courseId),
    closeCourse: closeGinkgoCourse,
    writeCamera: cam => {
      app.writeUi({ ginkgo: cam });
      if (app.tourActive && app.tourLayout) app.tourLayout();
    },
    readCamera: ginkgoCamera,
    readLinksOn: () => app.readUi().ginkgoLinks !== false,
    writeLinksOn: on => app.writeUi({ ginkgoLinks: !!on }),
    host: () => app.tv
  };
}

app.ginkgoHooks = ginkgoHooks;
app.openGinkgoCourse = openGinkgoCourse;
app.closeGinkgoCourse = closeGinkgoCourse;
app.ginkgoCourseOpen = ginkgoCourseOpen;
app.courseHasExam = courseHasExam;
Object.defineProperty(app, "ginkgoReady", {
    get: function () { return ginkgoReady; },
    set: function (v) { ginkgoReady = v; },
    enumerable: true,
    configurable: true
  });
app.loadGinkgoAssets = loadGinkgoAssets;
app.prepareGinkgoShape = prepareGinkgoShape;
app.refreshGinkgoUniversity = refreshGinkgoUniversity;
app.resolveGinkgoCourse = resolveGinkgoCourse;
});
