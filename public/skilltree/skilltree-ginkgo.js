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
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-scale.js')))
    .then(() => loadGinkgoScript(ginkgoAsset('ginkgo-live.js')));
  const shapePromise = fetch(app.BASE_URL + shapeUrl).then(res => {
    if (!res.ok) throw new Error('tree-shape ' + res.status);
    return res.json();
  });
  return Promise.all([scripts, shapePromise]).then(pair => pair[1]);
}

function ginkgoChapters() {
  const courses = {};
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!box || box.kind !== 'course') continue;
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
    courses[box.id] = chapters;
  }
  return courses;
}

function ginkgoLabels() {
  const labels = {};
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  for (const box of boxes) {
    if (!box || box.kind !== 'course') continue;
    labels[box.id] = box.tab_title || box.title || box.id;
  }
  if (app.byId) {
    for (const id in app.byId) {
      const skill = app.byId[id];
      if (skill && skill.name && !labels[id]) labels[id] = skill.name;
    }
  }
  return labels;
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
});
