/* Skill Tree — Shared constants, color helpers, and bank probes.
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


/* ====================== constants & helpers ====================== */
const KEY='skilltree.progress.v1', UIKEY='skilltree.ui.v1';
/** True on every Skill Tree page. Callers still skip Ginkgo on a standalone profile page. */
function ginkgoFlag() {
  return true;
}
function ginkgoOwnsTree() {
  return document.documentElement.dataset.ui === 'ginkgo';
}
/** True on /profile and /profile/<name>, including the short /profile routes. */
function profileStandalone() {
  const path = location.pathname || '/';
  return /\/profile\/?$/.test(path) || /\/profile\/[^/]+\/?$/.test(path);
}
/** Own-profile path. Kept on the boot path so the Profile button can navigate before profile.js loads. */
function ownProfilePath() {
  return '/profile/me';
}
/** Public profile path for a username. */
function publicProfileHref(username) {
  return '/profile/' + encodeURIComponent(username);
}
const PLAN_SCOPE_KEY='skilltree.planscope.v1';
const OUTSIDE_KEY='skilltree.outsideprereqs.v1';
/* Short aliases for course boxes whose ids are longer than the link token.
   me132 and am08 are already short, so they round-trip as their box ids.
   Chapters keep their box ids (including ids that contain a slash). */
const FOCUS_SHORT_TO_ID = { ee105: 'ee105-ucb', nlo: 'nlo-tugraz' };
const TIERS=['Unpracticed','Practiced','Level 1','Level 2','Mastered'];
const FILL=[0,30,55,80,100];
const PALETTE=['#ff6b6b','#ff9f43','#f4b400','#8bc34a','#2ed47a','#14c1a8','#22b8e6','#4c8dff','#7c6cff','#b15cff','#e25ce0','#ff5c9d','#f2784b','#6fae2e','#1fa39a','#5a7bef','#9a63d9','#d9588a'];

let skills, byId, dependents, chNums;

/* Default prerequisite for every stored root. In memory only: the catalog
   file and saved progress stay unchanged. A second call does not add it twice. */
function linkStartHere() {
  if (!byId['start-here']) return;
  skills.forEach(s => {
    if (s.id === 'start-here') return;
    if (!s.prereqs.length) s.prereqs = ['start-here'];
  });
}

function initData() {
  skills = app.DATA.skills;
  byId = {};
  skills.forEach(s => byId[s.id] = s);
  skills.forEach(s => { if (!s.prereqs) s.prereqs = []; });
  linkStartHere();
  dependents = {};
  skills.forEach(s => { dependents[s.id] = []; });
  skills.forEach(s => s.prereqs.forEach(p => { if (dependents[p]) dependents[p].push(s.id); }));
  chNums = Object.keys(app.DATA.chapters).map(Number).sort((a, b) => a - b);
  playableSet = null;
  playableSetSource = null;
  if (typeof app.invalidateDescendantSkills === 'function') app.invalidateDescendantSkills();
  if (typeof app.invalidateGridCaches === 'function') app.invalidateGridCaches();
  if (typeof app.invalidateSearchIndex === 'function') app.invalidateSearchIndex();
}

const chColor = n => PALETTE[(n - 1) % PALETTE.length];
function hex2rgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)) }
const rgba = (h, a) => { const c = hex2rgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})` };
const textOn = h => { const c = hex2rgb(h); const l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; return l > 0.62 ? '#1d2433' : '#ffffff' };

const hasBank = id => !!(app.bankMeta[id] && app.bankMeta[id].questionCount > 0);
const hasRound = (id, r) => {
  const m = app.bankMeta[id];
  return m && m.rounds && m.rounds[r] > 0;
};
const roundQsCount = (id, r) => {
  const m = app.bankMeta[id];
  return (m && m.rounds && m.rounds[r]) || 0;
};
let playableSet = null;
let playableSetSource = null;
/** Drop the playable-id set after bank metadata is added or replaced in place. */
function invalidatePlayable() {
  playableSet = null;
  playableSetSource = null;
}
/** O(1) playable lookup. Rebuilds when the bank metadata object changes. */
function playableLookup() {
  if (playableSet && playableSetSource === app.bankMeta) return playableSet;
  playableSet = new Set();
  const meta = app.bankMeta || {};
  const ids = Object.keys(meta);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const row = meta[id];
    if (row && row.rounds && row.rounds[1] > 0) playableSet.add(id);
  }
  playableSetSource = app.bankMeta;
  return playableSet;
}
const isPlayable = id => playableLookup().has(id);
const hasExplainer = id => !!(app.explainerMeta[id] && app.explainerMeta[id].sectionCount > 0);
let playable = [];

app.FILL = FILL;
app.FOCUS_SHORT_TO_ID = FOCUS_SHORT_TO_ID;
app.KEY = KEY;
app.OUTSIDE_KEY = OUTSIDE_KEY;
app.PALETTE = PALETTE;
app.PLAN_SCOPE_KEY = PLAN_SCOPE_KEY;
app.TIERS = TIERS;
app.UIKEY = UIKEY;
Object.defineProperty(app, "byId", {
    get: function () { return byId; },
    set: function (v) { byId = v; },
    enumerable: true,
    configurable: true
  });
app.chColor = chColor;
Object.defineProperty(app, "dependents", {
    get: function () { return dependents; },
    set: function (v) { dependents = v; },
    enumerable: true,
    configurable: true
  });
app.ginkgoFlag = ginkgoFlag;
app.ginkgoOwnsTree = ginkgoOwnsTree;
app.profileStandalone = profileStandalone;
app.ownProfilePath = ownProfilePath;
app.publicProfileHref = publicProfileHref;
app.hasExplainer = hasExplainer;
app.hasRound = hasRound;
app.hex2rgb = hex2rgb;
app.initData = initData;
app.isPlayable = isPlayable;
app.invalidatePlayable = invalidatePlayable;
Object.defineProperty(app, "playable", {
    get: function () { return playable; },
    set: function (v) { playable = v; },
    enumerable: true,
    configurable: true
  });
app.rgba = rgba;
app.roundQsCount = roundQsCount;
Object.defineProperty(app, "skills", {
    get: function () { return skills; },
    set: function (v) { skills = v; },
    enumerable: true,
    configurable: true
  });
app.textOn = textOn;
});
