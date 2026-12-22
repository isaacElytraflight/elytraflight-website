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
/** Mounted chapter sections, kept so filter and refresh skip a full DOM walk. */
let gridSections = [];
/** Watches unfilled chapter shells and builds tiles as they near the viewport. */
let gridObserver = null;
/** Bound scroll fallback when IntersectionObserver is missing. */
let gridScrollFill = null;
/** Rebuilds placeholder heights after the Grid viewport changes size. */
let gridResizeFill = null;
/** Child nodes created with each tile, so refresh does not query the tile again. */
const tileParts = new WeakMap();
/** Shared tile skeleton. Grid tiles clone this instead of rebuilding eight nodes. */
let tileTemplate = null;
/** Chapter color custom properties, keyed by color index. */
const colorVarCache = {};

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

/** Return the unattached grid-tile skeleton used by `buildTile`. */
function gridTileTemplate() {
  if (tileTemplate) return tileTemplate;
  tileTemplate = app.el('button', { class: 'tile st', type: 'button' },
    app.el('span', { class: 'fill' }), app.el('span', { class: 'nm name' }),
    app.el('span', { class: 'meta sub' }, app.el('span', { class: 'pips', 'aria-hidden': 'true' }), app.el('span', { class: 'tl' }), app.el('span', { class: 'tag' })),
    app.el('span', { class: 'star', 'aria-hidden': 'true', text: '★' }),
    app.el('span', { class: 'extstar', 'aria-hidden': 'true', text: '☆' }));
  return tileTemplate;
}

/** Cached `colorVars` string for one chapter color index. */
function cachedColorVars(ci) {
  const key = String(ci || 1);
  if (!colorVarCache[key]) colorVarCache[key] = app.colorVars(ci);
  return colorVarCache[key];
}

function buildTile(s, st, boxId) {
  const shimmerDelay = (Math.random() * 4 + 1).toFixed(2) + 's';
  const ci = (boxId && app.boxById[boxId] && app.boxById[boxId].color_index != null) ? app.boxById[boxId].color_index : app.getSkillColorIndex(s.id);
  const b = gridTileTemplate().cloneNode(true);
  if (!st) b.classList.remove('st');
  b.dataset.id = s.id;
  b.style.cssText = cachedColorVars(ci) + ';--shimmer-delay:' + shimmerDelay;
  b.title = s.name;
  b.querySelector('.nm').textContent = s.name;
  if (boxId) b.dataset.box = boxId;
  tileParts.set(b, {
    tl: b.querySelector('.tl'),
    tag: b.querySelector('.tag')
  });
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
  const parts = tileParts.get(b);
  const tl = parts && parts.tl ? parts.tl : b.querySelector('.tl');
  const tag = parts && parts.tag ? parts.tag : b.querySelector('.tag');
  tl.textContent = soon ? '' : app.TIERS[t];
  tag.textContent = soon ? 'SOON' : (ready ? 'READY' : ''); tag.style.display = (soon || ready) ? '' : 'none';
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
  const nodes = gridSections.length
    ? gridSections.map(section => section.countEl)
    : document.querySelectorAll('[data-ct]');
  for (let i = 0; i < nodes.length; i++) {
    const e = nodes[i];
    if (!e) continue;
    const box = app.boxById[e.dataset.ct];
    if (!box) continue;
    const l = getBoxSkills(box.id);
    let p = 0;
    let c = 0;
    for (let s = 0; s < l.length; s++) {
      if (app.isPlayable(l[s])) p += 1;
      if (app.tierOf(l[s]) > 0) c += 1;
    }
    e.textContent = `${c}/${l.length} colored in` + (p ? ` · ${p} playable` : '');
  }
}

function paintGridTiles() {
  if (gridSections.length) {
    for (let i = 0; i < gridSections.length; i++) {
      const tiles = gridSections[i].tiles;
      for (let t = 0; t < tiles.length; t++) refreshTile(tiles[t]);
    }
  } else {
    document.querySelectorAll('#gridView .tile[data-id]').forEach(app.refreshTile);
  }
  fillChapterCounts();
}

/** How many Grid tiles fit on one row at the current Grid width. */
function gridColumnCount() {
  const g = app.$('gridView');
  const width = Math.max(200, (g && g.clientWidth ? g.clientWidth : 800) - 80);
  return Math.max(1, Math.floor((width + 12) / 212));
}

/** True when a skill tile would be shown under the current course and playable filters. */
function gridSkillVisible(skillId, boxId) {
  if (!gridBoxInFocus(boxId)) return false;
  if (app.filter.playable && !app.isPlayable(skillId)) return false;
  return true;
}

/** Count of tiles a chapter would show after the current filters. */
function visibleSkillCount(section) {
  const ids = section.ids;
  let n = 0;
  for (let i = 0; i < ids.length; i++) {
    if (gridSkillVisible(ids[i], section.boxId)) n += 1;
  }
  return n;
}

/**
 * Keep an unfilled chapter tall enough that later chapters stay off-screen.
 * Inputs: one gridSections record. Result: undefined.
 */
function setSectionPlaceholder(section) {
  if (!section || section.filled || !section.gridEl) return;
  const visible = visibleSkillCount(section);
  if (!visible) {
    section.gridEl.style.minHeight = '';
    return;
  }
  const cols = gridColumnCount();
  const rows = Math.ceil(visible / cols);
  section.gridEl.style.minHeight = (rows * 86 + Math.max(0, rows - 1) * 12) + 'px';
}

/** Disconnect lazy Grid watchers so a closed Grid leaves no listeners. */
function stopGridLazy() {
  if (gridObserver) {
    gridObserver.disconnect();
    gridObserver = null;
  }
  const g = app.$('gridView');
  if (g && gridScrollFill) g.removeEventListener('scroll', gridScrollFill);
  if (g) g.removeEventListener('keydown', onGridTab);
  if (gridResizeFill) window.removeEventListener('resize', gridResizeFill);
  gridScrollFill = null;
  gridResizeFill = null;
}

/**
 * Build one chapter's tiles if they are not mounted yet.
 * Inputs: a gridSections record. Result: undefined.
 */
function fillGridSection(section) {
  if (!section || section.filled) return;
  const tiles = [];
  const frag = document.createDocumentFragment();
  const ids = section.ids;
  for (let s = 0; s < ids.length; s++) {
    const skill = app.byId[ids[s]];
    if (!skill) continue;
    const tile = app.buildTile(skill, true, section.boxId);
    /* Paint before the tile is mounted so the fill starts at its tier
       instead of transitioning up from the default 0%. */
    refreshTile(tile);
    const hide = !gridSkillVisible(ids[s], section.boxId);
    tile.style.display = hide ? 'none' : '';
    tiles.push(tile);
    frag.append(tile);
  }
  section.gridEl.append(frag);
  section.gridEl.style.minHeight = '';
  section.gridEl.removeAttribute('data-pending');
  section.tiles = tiles;
  section.filled = true;
  if (gridObserver) gridObserver.unobserve(section.sec);
}

/** Fill every chapter whose shell is in or near the Grid viewport. */
function fillVisibleGridSections() {
  if (!gridReady) return;
  const g = app.$('gridView');
  if (!g || g.hidden) return;
  const margin = 480;
  const top = g.scrollTop - margin;
  const bottom = g.scrollTop + g.clientHeight + margin;
  const pending = [];
  /* offsetTop stays in Grid coordinates, so this pass does not mix
     viewport rect reads with later tile mounts. */
  for (let i = 0; i < gridSections.length; i++) {
    const section = gridSections[i];
    if (section.filled || section.sec.style.display === 'none') continue;
    const secTop = section.sec.offsetTop;
    /* Later chapters sit below this one, so the first shell past the
       preload band ends the open-time fill. */
    if (secTop > bottom) break;
    const secBottom = secTop + section.sec.offsetHeight;
    if (secBottom >= top) pending.push(section);
  }
  for (let i = 0; i < pending.length; i++) fillGridSection(pending[i]);
}

/**
 * Mount every remaining chapter. Tests and jump-to-skill use this when they
 * need a tile that has not scrolled into view yet.
 * Result: undefined.
 */
function fillAllGridSections() {
  if (!gridReady) return;
  for (let i = 0; i < gridSections.length; i++) fillGridSection(gridSections[i]);
}

/**
 * Mount the chapter tiles that contain one skill so Grid can scroll to it.
 * Inputs: skill id. Result: the first visible tile, or null.
 */
function ensureGridSkill(id) {
  if (!id) return null;
  ensureGrid();
  for (let i = 0; i < gridSections.length; i++) {
    const section = gridSections[i];
    if (section.ids.indexOf(id) === -1) continue;
    fillGridSection(section);
  }
  applyGridFilter();
  const tiles = [];
  for (let i = 0; i < gridSections.length; i++) {
    const sectionTiles = gridSections[i].tiles;
    for (let t = 0; t < sectionTiles.length; t++) {
      if (sectionTiles[t].dataset.id === id) tiles.push(sectionTiles[t]);
    }
  }
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].offsetParent) return tiles[i];
  }
  return tiles[0] || null;
}

/** Fill the next unfilled in-focus chapter so Tab can keep moving through tiles. */
function fillNextGridSection(fromSection, reverse) {
  if (!gridReady) return;
  let start = -1;
  for (let i = 0; i < gridSections.length; i++) {
    if (gridSections[i].sec === fromSection) { start = i; break; }
  }
  if (start < 0) return;
  const step = reverse ? -1 : 1;
  for (let i = start + step; i >= 0 && i < gridSections.length; i += step) {
    const section = gridSections[i];
    if (section.sec.style.display === 'none') continue;
    fillGridSection(section);
    return;
  }
}

function onGridTab(e) {
  if (e.key !== 'Tab' || !gridReady) return;
  const tile = e.target && e.target.closest && e.target.closest('#gridView .tile');
  if (!tile) return;
  const sec = tile.closest('.gsec');
  if (!sec) return;
  const tiles = [...sec.querySelectorAll('.tile')].filter(node => node.style.display !== 'none');
  if (!tiles.length) return;
  if (!e.shiftKey && tile === tiles[tiles.length - 1]) fillNextGridSection(sec, false);
  if (e.shiftKey && tile === tiles[0]) fillNextGridSection(sec, true);
}

/** Watch unfilled chapters and fill the ones near the viewport. */
function startGridLazy() {
  stopGridLazy();
  const g = app.$('gridView');
  if (!g) return;
  gridScrollFill = function () { fillVisibleGridSections(); };
  gridResizeFill = function () {
    if (!gridReady) return;
    for (let i = 0; i < gridSections.length; i++) setSectionPlaceholder(gridSections[i]);
    fillVisibleGridSections();
  };
  g.addEventListener('scroll', gridScrollFill, { passive: true });
  window.addEventListener('resize', gridResizeFill);
  g.removeEventListener('keydown', onGridTab);
  g.addEventListener('keydown', onGridTab);
  if (typeof IntersectionObserver === 'function') {
    gridObserver = new IntersectionObserver(function (entries) {
      for (let i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        const boxId = entries[i].target && entries[i].target.dataset.box;
        for (let s = 0; s < gridSections.length; s++) {
          if (gridSections[s].boxId === boxId) fillGridSection(gridSections[s]);
        }
      }
    }, { root: g, rootMargin: '480px 0px', threshold: 0 });
    for (let i = 0; i < gridSections.length; i++) {
      if (!gridSections[i].filled) gridObserver.observe(gridSections[i].sec);
    }
  }
}

function buildGrid() {
  stopGridLazy();
  const g = app.$('gridView');
  const frag = document.createDocumentFragment();
  const chapters = app.allChapterBoxes();
  const sections = [];
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const ids = getBoxSkills(ch.id);
    const countEl = app.el('span', { class: 'ct', 'data-ct': ch.id });
    const gridEl = app.el('div', { class: 'ggrid', 'data-pending': '1' });
    const sec = app.el('section', { class: 'gsec', 'data-box': ch.id, style: cachedColorVars(ch.color_index || 1) },
      app.el('div', { class: 'hd' }, app.el('span', { class: 'cpill', text: app.chapterPillText(ch) }), app.el('b', { text: ch.title }), countEl),
      gridEl);
    const section = { sec: sec, gridEl: gridEl, tiles: [], ids: ids, boxId: ch.id, countEl: countEl, filled: false };
    setSectionPlaceholder(section);
    sections.push(section);
    frag.append(sec);
  }
  g.replaceChildren(frag);
  gridSections = sections;
  gridReady = true;
  applyGridFilter();
  startGridLazy();
}

/** Drop the heavy grid DOM while the tree is showing. */
function releaseGrid() {
  stopGridLazy();
  const g = app.$('gridView');
  if (g) g.replaceChildren();
  gridSections = [];
  gridReady = false;
}

function ensureGrid() {
  if (gridReady) return;
  buildGrid();
  fillChapterCounts();
}

function rebuildGridIfReady() {
  if (!gridReady) return;
  buildGrid();
  fillChapterCounts();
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
  if (!gridReady) return;
  const sections = gridSections.length ? gridSections : null;
  if (sections) {
    for (let i = 0; i < sections.length; i++) {
      const section = sections[i];
      const sec = section.sec;
      const inFocus = gridBoxInFocus(sec.dataset.box);
      let any = false;
      if (!section.filled) {
        any = inFocus && visibleSkillCount(section) > 0;
        const hide = any ? '' : 'none';
        if (sec.style.display !== hide) sec.style.display = hide;
        setSectionPlaceholder(section);
        continue;
      }
      const tiles = section.tiles;
      for (let t = 0; t < tiles.length; t++) {
        const tile = tiles[t];
        const hide = !inFocus || (app.filter.playable && !app.isPlayable(tile.dataset.id));
        tile.style.display = hide ? 'none' : '';
        if (!hide) any = true;
      }
      sec.style.display = any ? '' : 'none';
    }
    fillVisibleGridSections();
    return;
  }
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
app.ensureGridSkill = ensureGridSkill;
app.fillAllGridSections = fillAllGridSections;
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
