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
  for (const boxId of app.selectedBoxes) if (skillInBox(id, boxId)) return true;
  return false;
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
    const l = (box.skills || []).filter(id => app.byId[id]);
    const p = l.filter(id => app.isPlayable(id)).length;
    const c = l.filter(id => app.tierOf(id) > 0).length;
    e.textContent = `${c}/${l.length} colored in` + (p ? ` · ${p} playable` : '');
  });
}

function paintGridTiles() {
  document.querySelectorAll('#gridView .tile[data-id]').forEach(app.refreshTile);
  fillChapterCounts();
}

function buildGrid() {
  const g = app.$('gridView'); g.innerHTML = '';
  for (const ch of app.allChapterBoxes()) {
    const list = (ch.skills || []).filter(id => app.byId[id]).map(id => app.byId[id]);
    g.append(app.el('section', { class: 'gsec', 'data-box': ch.id, style: app.colorVars(ch.color_index || 1) },
      app.el('div', { class: 'hd' }, app.el('span', { class: 'cpill', text: app.chapterPillText(ch) }), app.el('b', { text: ch.title }), app.el('span', { class: 'ct', 'data-ct': ch.id })),
      app.el('div', { class: 'ggrid' }, list.map(s => app.buildTile(s, true, ch.id)))));
  }
  gridReady = true;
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
