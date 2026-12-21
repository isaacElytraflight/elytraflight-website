/* Skill Tree — Grid view of the same skills.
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

/* ====================== grid view ====================== */
let gridReady = false;
let selectedSkillSet = null;
let selectedSkillKey = '';
let boxSkillCache = {};

/** Drop derived grid indexes after the catalog or skill map changes. */
function invalidateGridCaches() {
  selectedSkillSet = null;
  selectedSkillKey = '';
  boxSkillCache = {};
}

function getBoxSkills(boxId) {
  if (boxSkillCache[boxId]) return boxSkillCache[boxId];
  const box = app.boxById[boxId];
  if (!box) return [];
  const out = [];
  const skills = box.skills || [];
  for (let i = 0; i < skills.length; i++) {
    if (app.byId[skills[i]]) out.push(skills[i]);
  }
  boxSkillCache[boxId] = out;
  return out;
}

function getBoxDescendantSkills(boxId) {
  if (typeof app.cachedDescendantSkills === 'function') return app.cachedDescendantSkills(boxId);
  const box = app.boxById[boxId];
  if (!box) return [];
  const direct = getBoxSkills(boxId);
  const childSkills = (box.children || []).flatMap(cid => getBoxDescendantSkills(cid));
  return [...new Set([...direct, ...childSkills])];
}
function courseFullyPlayable(boxId) {
  const ids = getBoxDescendantSkills(boxId);
  if (!ids.length) return false;
  for (let i = 0; i < ids.length; i++) {
    if (!app.isPlayable(ids[i])) return false;
  }
  return true;
}

function skillInBox(skillId, boxId) {
  if (app.skillListedOnBox && app.skillListedOnBox(skillId, boxId)) return true;
  const box = app.boxById[boxId];
  if (box && box.children) {
    for (let i = 0; i < box.children.length; i++) {
      if (skillInBox(skillId, box.children[i])) return true;
    }
  }
  return false;
}

function selectionCacheKey() {
  if (!app.selectedBoxes) return '';
  return app.selectedBoxes.size + ':' + selectedInOrder().join(',');
}

/** Skill ids covered by the current box selection. */
function selectedSkills() {
  const key = selectionCacheKey();
  if (selectedSkillSet && selectedSkillKey === key) return selectedSkillSet;
  const set = new Set();
  if (app.selectedBoxes) {
    app.selectedBoxes.forEach(boxId => {
      const ids = getBoxDescendantSkills(boxId);
      for (let i = 0; i < ids.length; i++) set.add(ids[i]);
    });
  }
  selectedSkillSet = set;
  selectedSkillKey = key;
  return set;
}

function labelForTile(s, tile) {
  const boxId = tile && tile.dataset.box;
  if (boxId && app.boxById[boxId]) return app.boxById[boxId].title;
  return app.chapterLabel(s.id);
}

function buildTile(s, st, boxId) {
  const shimmerDelay = (Math.random() * 4 + 1).toFixed(2) + 's';
  const ci = (boxId && app.boxById[boxId] && app.boxById[boxId].color_index != null) ? app.boxById[boxId].color_index : app.getSkillColorIndex(s.id);
  const b = app.el('button', { class: 'tile' + (st ? ' st' : ''), 'data-id': s.id, style: app.colorVars(ci) + `;--shimmer-delay:${shimmerDelay}`, type: 'button', title: s.name },
    app.el('span', { class: 'fill' }), app.el('span', { class: 'nm name', text: s.name }),
    app.el('span', { class: 'meta sub' }, app.el('span', { class: 'pips', 'aria-hidden': 'true' }), app.el('span', { class: 'tl' }), app.el('span', { class: 'tag' })),
    app.el('span', { class: 'star', 'aria-hidden': 'true', text: '★' }),
    app.el('span', { class: 'extstar', 'aria-hidden': 'true', text: '☆' }));
  if (boxId) b.dataset.box = boxId;
  return b;
}

function allBoxIds() {
  return (app.COLLECTIONS && app.COLLECTIONS.boxes || []).map(b => b.id);
}
function selectionIsAll() {
  const ids = allBoxIds();
  return ids.length > 0 && ids.every(id => app.selectedBoxes.has(id));
}
function skillInSelection(id) {
  if (id === 'start-here' && app.byId[id] && app.selectedBoxes.size > 0) return true;
  if (selectionIsAll()) return true;
  return selectedSkills().has(id);
}
function tileInScope(tile) { return skillInSelection(tile.dataset.id); }
function selectedInOrder() { return allBoxIds().filter(id => app.selectedBoxes.has(id)); }
function scopeForPlan() {
  if (!app.COLLECTIONS || !app.COLLECTIONS.boxes || !app.COLLECTIONS.boxes.length) return null;
  if (app.selectedBoxes.size === 0) return [];
  if (selectionIsAll()) return null;
  return selectedInOrder();
}
function refreshTile(b) {
  const id = b.dataset.id, s = app.byId[id], t = app.tierOf(id), soon = !app.isPlayable(id), ready = app.isReady(id);
  const st = b.classList.contains('st');
  const boxDimmed = !tileInScope(b);
  b.className = 'tile' + (st ? ' st' : '') + ' t' + t + (soon ? ' soon' : '') + (ready ? ' ready' : '') + (app.selected === id ? ' sel' : '') + (boxDimmed ? ' boxdim' : '');
  b.style.setProperty('--fill', app.FILL[t] + '%');
  b.querySelector('.tl').textContent = soon ? '' : app.TIERS[t];
  const tag = b.querySelector('.tag'); tag.textContent = soon ? 'SOON' : (ready ? 'READY' : ''); tag.style.display = (soon || ready) ? '' : 'none';
  const gaps = (!soon && t === 0 && !ready) ? app.prereqGaps(id).length : 0;
  const label = labelForTile(s, b);
  const state = soon ? 'Coming soon, no questions yet' : app.TIERS[t] + (ready ? ', ready to learn' : '');
  b.title = `${s.name} · ${label}` + (soon ? ' · coming soon' : ready ? ' · ready to learn' : gaps ? ` · recommended once prerequisites reach ${app.TIERS[app.READY_TIER]}` : '');
  b.setAttribute('aria-label', `${s.name}. ${label}. ${state}`);
  b.setAttribute('aria-pressed', app.selected === id ? 'true' : 'false');
  if (app.filter.playable && soon && !st) b.classList.add('dim');
}

function knownGroupCourses(raw) {
  return raw === true || raw === false ? raw : null;
}
function knownPlayableOnly(raw) {
  return raw === true || raw === false ? raw : null;
}
function applyPlayablePref() {
  const synced = knownPlayableOnly(app.progress && app.progress.playableOnly);
  app.filter.playable = synced == null ? true : synced;
}
function syncPlayableControl() {
  const chk = app.$('onlyPlay');
  if (chk) chk.checked = !!app.filter.playable;
}
function setPlayablePref(on) {
  on = !!on;
  app.filter.playable = on;
  if (app.progress.playableOnly !== on) {
    app.progress.playableOnly = on;
    app.saveProgress();
  }
  syncPlayableControl();
  app.refreshAll();
}

function fillChapterCounts() {
  document.querySelectorAll('[data-ct]').forEach(e => {
    const box = app.boxById[e.dataset.ct];
    if (!box) return;
    const l = getBoxSkills(box.id);
    let p = 0;
    let c = 0;
    for (let i = 0; i < l.length; i++) {
      if (app.isPlayable(l[i])) p += 1;
      if (app.tierOf(l[i]) > 0) c += 1;
    }
    e.textContent = `${c}/${l.length} colored in` + (p ? ` · ${p} playable` : '');
  });
}

function paintGridTiles() {
  document.querySelectorAll('#gridView .tile[data-id]').forEach(app.refreshTile);
  fillChapterCounts();
}

function buildGrid() {
  const g = app.$('gridView');
  const frag = document.createDocumentFragment();
  const chapters = app.allChapterBoxes();
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const ids = getBoxSkills(ch.id);
    const tiles = [];
    for (let s = 0; s < ids.length; s++) tiles.push(app.buildTile(app.byId[ids[s]], true, ch.id));
    frag.append(app.el('section', { class: 'gsec', 'data-box': ch.id, style: app.colorVars(ch.color_index || 1) },
      app.el('div', { class: 'hd' }, app.el('span', { class: 'cpill', text: app.chapterPillText(ch) }), app.el('b', { text: ch.title }), app.el('span', { class: 'ct', 'data-ct': ch.id })),
      app.el('div', { class: 'ggrid' }, tiles)));
  }
  g.replaceChildren(frag);
  gridReady = true;
}

/** Drop the heavy grid DOM while the tree is showing. */
function releaseGrid() {
  const g = app.$('gridView');
  if (g) g.replaceChildren();
  gridReady = false;
}

function ensureGrid() {
  if (gridReady) return;
  buildGrid();
  paintGridTiles();
}

function rebuildGridIfReady() {
  if (!gridReady) return;
  buildGrid();
  paintGridTiles();
}

/* A partial focus lists only chapters inside that selection (the same boxes the
   tree leaves undimmed). focus=all and an empty focus keep every chapter, matching
   the tree: everything, or everything dimmed. */
function gridShowsAll() {
  return app.selectedBoxes.size === 0 || app.selectionIsAll();
}
function gridBoxInFocus(boxId) {
  if (gridShowsAll()) return true;
  for (const id of app.selectedBoxes) if (app.isDescendantBox(boxId, id)) return true;
  return false;
}
function applyGridFilter() {
  document.querySelectorAll('#gridView .gsec').forEach(sec => {
    const inFocus = gridBoxInFocus(sec.dataset.box);
    let any = false;
    sec.querySelectorAll('.tile').forEach(t => {
      const hide = !inFocus || (app.filter.playable && !app.isPlayable(t.dataset.id));
      t.style.display = hide ? 'none' : '';
      if (!hide) any = true;
    });
    sec.style.display = any ? '' : 'none';
  });
}

app.allBoxIds = allBoxIds;
app.applyGridFilter = applyGridFilter;
app.applyPlayablePref = applyPlayablePref;
app.buildTile = buildTile;
app.courseFullyPlayable = courseFullyPlayable;
app.ensureGrid = ensureGrid;
app.invalidateGridCaches = invalidateGridCaches;
app.releaseGrid = releaseGrid;
app.fillChapterCounts = fillChapterCounts;
app.getBoxDescendantSkills = getBoxDescendantSkills;
app.getBoxSkills = getBoxSkills;
app.gridBoxInFocus = gridBoxInFocus;
Object.defineProperty(app, "gridReady", {
    get: function () { return gridReady; },
    set: function (v) { gridReady = v; },
    enumerable: true,
    configurable: true
  });
app.knownGroupCourses = knownGroupCourses;
app.knownPlayableOnly = knownPlayableOnly;
app.rebuildGridIfReady = rebuildGridIfReady;
app.refreshTile = refreshTile;
app.scopeForPlan = scopeForPlan;
app.selectedInOrder = selectedInOrder;
app.selectionIsAll = selectionIsAll;
app.setPlayablePref = setPlayablePref;
app.skillInBox = skillInBox;
app.skillInSelection = skillInSelection;
app.syncPlayableControl = syncPlayableControl;
});
