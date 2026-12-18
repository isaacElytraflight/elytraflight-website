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
  document.querySelectorAll('#chLegend .lg').forEach(b => {
    b.classList.toggle('on', app.selectedBoxes.has(b.dataset.box));
  });
}

app.applyGridFilter = applyGridFilter;
app.ensureGrid = ensureGrid;
app.fillChapterCounts = fillChapterCounts;
app.gridBoxInFocus = gridBoxInFocus;
Object.defineProperty(app, "gridReady", {
    get: function () { return gridReady; },
    set: function (v) { gridReady = v; },
    enumerable: true,
    configurable: true
  });
app.rebuildGridIfReady = rebuildGridIfReady;
});
