/* Skill Tree — Course-box helpers and the row-layer scan used by ready order.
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

let allEdges = [];
let rowMode = 'methodical';

/** Forward the row-layer scan to simcore. readySkillsOrdered still uses this. */
function assignRowLayers(ids, edges, mode) {
  return app.Sim.assignRowLayers(ids, edges, mode);
}

function knownRowMode(mode) {
  if (mode === 'structured') return 'balanced';
  if (mode === 'balanced' || mode === 'adventurous' || mode === 'methodical') return mode;
  return '';
}

function topLevelBoxes() {
  if (!app.COLLECTIONS || !app.COLLECTIONS.boxes) return [];
  const childIds = new Set();
  app.COLLECTIONS.boxes.forEach(b => (b.children || []).forEach(id => childIds.add(id)));
  return app.COLLECTIONS.boxes.filter(b => !childIds.has(b.id));
}

/** True when the box is a course or a textbook, which can host an exam. */
function isCourseLike(box) {
  return !!box && (box.kind === 'course' || box.kind === 'textbook');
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

app.allChapterBoxes = allChapterBoxes;
Object.defineProperty(app, "allEdges", {
    get: function () { return allEdges; },
    set: function (v) { allEdges = v; },
    enumerable: true,
    configurable: true
  });
app.assignRowLayers = assignRowLayers;
app.chapterLabel = chapterLabel;
app.chapterPillText = chapterPillText;
app.chaptersFor = chaptersFor;
app.isCourseLike = isCourseLike;
app.isDescendantBox = isDescendantBox;
app.knownRowMode = knownRowMode;
Object.defineProperty(app, "rowMode", {
    get: function () { return rowMode; },
    set: function (v) { rowMode = v; },
    enumerable: true,
    configurable: true
  });
app.topLevelBoxes = topLevelBoxes;
});
