/* Skill Tree — Ginkgo view loader and the hooks the classic tree hands it.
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

function ginkgoHooks() {
  return {
    ready: () => !!(app.dataReady && app.byId),
    chapters: ginkgoChapters,
    labels: ginkgoLabels,
    stateOf: ginkgoState,
    learner: () => {
      const auth = window.SkillgroveAuth;
      const user = auth && auth.getUser ? auth.getUser() : null;
      return user && user.id ? String(user.id) : '';
    },
    prereqs: id => (app.byId[id] && app.byId[id].prereqs) || [],
    dependents: id => app.dependents[id] || [],
    select: id => app.selectSkill(id, false),
    writeCamera: cam => app.writeUi({ ginkgo: cam }),
    readCamera: ginkgoCamera,
    readLinksOn: () => app.readUi().ginkgoLinks !== false,
    writeLinksOn: on => app.writeUi({ ginkgoLinks: !!on }),
    host: () => app.tv
  };
}

app.ginkgoHooks = ginkgoHooks;
Object.defineProperty(app, "ginkgoReady", {
    get: function () { return ginkgoReady; },
    set: function (v) { ginkgoReady = v; },
    enumerable: true,
    configurable: true
  });
app.loadGinkgoAssets = loadGinkgoAssets;
});
