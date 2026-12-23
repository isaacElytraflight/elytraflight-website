/* Skill Tree — Course scope picker, university choice, and the refresh pass.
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


/* ====================== stats / banner / refresh ====================== */
const UNIVERSITY_GENERIC = 'generic';

function courseKeyOf(box) {
  const key = box && typeof box.course_key === 'string' ? box.course_key.trim() : '';
  return key;
}
function universityOf(box) {
  const name = box && typeof box.university === 'string' ? box.university.trim() : '';
  return name;
}
function multiVersionGroups(boxes) {
  const groups = new Map();
  (boxes || []).forEach(box => {
    const key = courseKeyOf(box);
    if (!key) return;
    let list = groups.get(key);
    if (!list) groups.set(key, list = []);
    list.push(box);
  });
  const multi = [];
  groups.forEach(list => { if (list.length > 1) multi.push(list); });
  return multi;
}
function universitiesInBoxes(boxes) {
  const out = [];
  multiVersionGroups(boxes).forEach(group => {
    group.forEach(box => {
      const name = universityOf(box);
      if (name && out.indexOf(name) === -1) out.push(name);
    });
  });
  return out;
}
function preferredVersion(group, university) {
  if (university && university !== UNIVERSITY_GENERIC) {
    const match = group.find(box => universityOf(box) === university);
    if (match) return match;
  }
  return group.find(box => !universityOf(box)) || null;
}
function hiddenVersionIdSet(boxes, university) {
  const hidden = new Set();
  const parent = {};
  (boxes || []).forEach(box => (box.children || []).forEach(id => { parent[id] = box.id; }));
  const hiddenTops = new Set();
  multiVersionGroups(boxes).forEach(group => {
    const keep = preferredVersion(group, university);
    if (!keep) return;
    group.forEach(box => { if (box.id !== keep.id) hiddenTops.add(box.id); });
  });
  (boxes || []).forEach(box => {
    let id = box.id;
    const seen = new Set();
    while (id && !seen.has(id)) {
      if (hiddenTops.has(id)) { hidden.add(box.id); return; }
      seen.add(id);
      id = parent[id];
    }
  });
  return hidden;
}
function descendantIds(box, byId) {
  const out = [];
  const walk = id => {
    out.push(id);
    const child = byId[id];
    (child && child.children || []).forEach(walk);
  };
  (box.children || []).forEach(walk);
  return out;
}
function migrateVersionSelection(ids, boxes, university) {
  const selected = new Set(ids || []);
  const byId = {};
  (boxes || []).forEach(box => { byId[box.id] = box; });
  let changed = false;
  multiVersionGroups(boxes).forEach(group => {
    const picked = group.filter(box => selected.has(box.id) || descendantIds(box, byId).some(id => selected.has(id)));
    if (picked.length < 2) return;
    const keep = preferredVersion(group, university);
    if (!keep) return;
    group.forEach(box => {
      if (box.id === keep.id) return;
      if (selected.delete(box.id)) changed = true;
      descendantIds(box, byId).forEach(id => { if (selected.delete(id)) changed = true; });
    });
  });
  return { ids: (boxes || []).map(box => box.id).filter(id => selected.has(id)), changed };
}
function defaultUniversityFromSelection(ids, boxes) {
  const selected = new Set(ids || []);
  const byId = {};
  (boxes || []).forEach(box => { byId[box.id] = box; });
  const groups = multiVersionGroups(boxes);
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    for (let i = 0; i < group.length; i++) {
      const box = group[i];
      const on = selected.has(box.id) || descendantIds(box, byId).some(id => selected.has(id));
      if (!on) continue;
      const name = universityOf(box);
      if (name) return name;
    }
  }
  return UNIVERSITY_GENERIC;
}
function knownSavedUniversity() {
  const Mig = window.SkillgroveMigrate;
  if (Mig && Mig.knownUniversity) return Mig.knownUniversity(app.progress && app.progress.university);
  /* migrate.js can still be loading after an anonymous tree-ready. Trust a
     stored school string so version migration does not rewrite the scope. */
  const raw = app.progress && app.progress.university;
  return typeof raw === 'string' && raw ? raw : null;
}
function activeUniversity() {
  const saved = knownSavedUniversity();
  const unis = universitiesInBoxes(app.COLLECTIONS && app.COLLECTIONS.boxes);
  if (saved === UNIVERSITY_GENERIC || (saved && unis.indexOf(saved) !== -1)) return saved;
  // Everything, like an empty selection, is not a school choice.
  if (app.selectionIsAll() || app.selectedBoxes.size === 0) return UNIVERSITY_GENERIC;
  return defaultUniversityFromSelection(app.selectedInOrder(), (app.COLLECTIONS && app.COLLECTIONS.boxes) || []);
}
function canonicalUniversity(value) {
  const Mig = window.SkillgroveMigrate;
  let raw = Mig && Mig.knownUniversity ? Mig.knownUniversity(value) : null;
  /* Before migrate.js loads, keep a stored school string instead of
     rewriting the choice to generic. */
  if (!raw && !Mig && typeof value === 'string' && value.trim()) raw = value.trim();
  const unis = universitiesInBoxes(app.COLLECTIONS && app.COLLECTIONS.boxes);
  if (raw === UNIVERSITY_GENERIC || (raw && unis.indexOf(raw) !== -1)) return raw;
  if (!Mig && raw) return raw;
  return UNIVERSITY_GENERIC;
}
/* Two selected versions of one course keep the chosen school's version.
   One selected version, including a chapter chosen from the color legend,
   stays. focus=all stays. */
function maybeMigrateVersions() {
  /* Version migration needs migrate.js. Anonymous first paint can run first. */
  if (!window.SkillgroveMigrate) return false;
  if (!app.COLLECTIONS || app.selectionIsAll()) return false;
  const mig = migrateVersionSelection(app.selectedInOrder(), app.COLLECTIONS.boxes, activeUniversity());
  if (!mig.changed) return false;
  app.selectedBoxes = new Set(mig.ids);
  return true;
}
function placeScopePanel() {
  const panel = app.$('scopePanel');
  if (!panel) return;
  // The course list scrolls inside the Tree scope dialog. Measuring it against
  // the window collapsed or stretched that list on a phone.
  panel.style.maxHeight = '';
}
/* One in-memory snapshot of picker metadata. The collections array and the
   active university are the only inputs, so a new catalog or school choice
   rebuilds it. The snapshot holds no DOM. */
let scopePickerMeta = null;

function scopeChapterDomId(boxId) {
  return 'scopeChapters-' + String(boxId).replace(/[^A-Za-z0-9_-]/g, '-');
}

function cachedScopePickerMeta() {
  const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
  const university = activeUniversity();
  if (scopePickerMeta && scopePickerMeta.boxes === boxes && scopePickerMeta.university === university) {
    return scopePickerMeta;
  }
  const childIds = new Set();
  const byId = {};
  const kids = {};
  const labels = {};
  boxes.forEach(box => {
    byId[box.id] = box;
    (box.children || []).forEach(id => childIds.add(id));
  });
  boxes.forEach(box => {
    kids[box.id] = (box.children || []).map(cid => byId[cid] || app.boxById[cid]).filter(Boolean);
    labels[box.id] = {
      0: scopeOptionLabel(box, 0),
      1: scopeOptionLabel(box, 1)
    };
  });
  scopePickerMeta = {
    boxes,
    university,
    childIds,
    kids,
    labels,
    tops: boxes.filter(box => !childIds.has(box.id)),
    groups: multiVersionGroups(boxes),
    universities: universitiesInBoxes(boxes),
    hidden: hiddenVersionIdSet(boxes, university)
  };
  return scopePickerMeta;
}

function cachedScopeLabel(box, depth) {
  const row = cachedScopePickerMeta().labels[box.id];
  if (row && Object.prototype.hasOwnProperty.call(row, depth)) return row[depth];
  return scopeOptionLabel(box, depth);
}

function scopeCourseList() {
  const picker = app.$('scopePicker');
  return picker ? picker.querySelector('.scope-list') : null;
}

function applyUniversityRowVisibility() {
  const hidden = cachedScopePickerMeta().hidden;
  document.querySelectorAll('#scopePicker .scope-row').forEach(row => {
    const input = row.querySelector('input');
    row.hidden = !!(input && hidden.has(input.value));
  });
}

function fillScopeChapters(box, chapters) {
  if (!chapters || chapters.dataset.built === '1') return;
  const kids = cachedScopePickerMeta().kids[box.id] || [];
  const frag = document.createDocumentFragment();
  kids.forEach(child => appendScopeBox(child, 1, frag));
  chapters.append(frag);
  chapters.dataset.built = '1';
  applyUniversityRowVisibility();
  chapters.querySelectorAll('input[type=checkbox]').forEach(inp => {
    inp.checked = app.selectedBoxes.has(inp.value);
  });
}

function setScopeChaptersOpen(box, chapters, toggle, open) {
  const title = box.title || box.id;
  if (open) fillScopeChapters(box, chapters);
  else {
    chapters.replaceChildren();
    delete chapters.dataset.built;
  }
  chapters.hidden = !open;
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  toggle.setAttribute('aria-label', (open ? 'Hide chapters of ' : 'Show chapters of ') + title);
  toggle.textContent = open ? '▾' : '▸';
}

function appendScopeBox(box, depth, parentEl) {
  const kids = cachedScopePickerMeta().kids[box.id] || [];
  const row = app.el('div', { class: 'scope-row' + (depth ? ' depth' : '') });
  let chapters = null;
  if (kids.length) {
    const cid = scopeChapterDomId(box.id);
    chapters = app.el('div', { class: 'scope-chapters', id: cid, hidden: true });
    const title = box.title || box.id;
    const toggle = app.el('button', {
      type: 'button',
      class: 'scope-expand',
      'aria-expanded': 'false',
      'aria-controls': cid,
      'aria-label': 'Show chapters of ' + title,
      onclick: e => {
        e.preventDefault();
        e.stopPropagation();
        setScopeChaptersOpen(box, chapters, toggle, !!chapters.hidden);
      }
    }, '▸');
    row.append(toggle);
  }
  const input = app.el('input', { type: 'checkbox', value: box.id });
  input.checked = app.selectedBoxes.has(box.id);
  input.addEventListener('change', () => {
    const next = new Set(app.selectedBoxes);
    if (input.checked) next.add(box.id); else next.delete(box.id);
    setScope([...next]);
  });
  row.append(app.el('label', {}, input, app.el('span', { text: cachedScopeLabel(box, depth) })));
  if (depth === 0 && app.isCourseLike(box)) {
    row.append(app.el('button', {
      type: 'button', class: 'btn small scope-exam', 'data-exam-box': box.id,
      onclick: e => { e.preventDefault(); e.stopPropagation(); app.openExamSetup(box.id); }
    }, 'Exam'));
  }
  parentEl.append(row);
  if (chapters) parentEl.append(chapters);
}

function fillScopeCourseRows(list) {
  if (!list || list.dataset.built === '1') return;
  const meta = cachedScopePickerMeta();
  const done = [];
  const open = [];
  meta.tops.forEach(box => (app.courseFullyPlayable(box.id) ? done : open).push(box));
  const frag = document.createDocumentFragment();
  done.concat(open).forEach(box => appendScopeBox(box, 0, frag));
  list.replaceChildren(frag);
  list.dataset.built = '1';
}

/* Builds the top-level course rows. Chapter rows wait until that course expands. */
function ensureScopeCourseRows() {
  if (!app.treeScopeOpen || !app.treeScopeOpen()) return;
  fillScopeCourseRows(scopeCourseList());
  applyUniversityRowVisibility();
}

/* Drops the course and chapter nodes. Cached metadata stays in memory. */
function releaseScopePickerRows() {
  const list = scopeCourseList();
  if (!list) return;
  list.replaceChildren();
  delete list.dataset.built;
}
function syncUniversityControl() {
  const sel = app.$('universitySelect');
  if (!sel) return;
  const mode = activeUniversity();
  if (sel.value !== mode) sel.value = mode;
}
function setUniversityPref(value) {
  const next = canonicalUniversity(value);
  if (app.progress.university !== next) {
    app.progress.university = next;
    app.saveProgress();
  }
  if (app.COLLECTIONS && !app.selectionIsAll()) {
    const hidden = hiddenVersionIdSet(app.COLLECTIONS.boxes, next);
    const kept = app.selectedInOrder().filter(id => !hidden.has(id));
    if (kept.length !== app.selectedBoxes.size) {
      if (app.invalidateSearchIndex) app.invalidateSearchIndex();
      setScope(kept);
      if (app.refreshGinkgoUniversity) app.refreshGinkgoUniversity();
      return;
    }
  }
  if (app.invalidateSearchIndex) app.invalidateSearchIndex();
  syncScopePicker();
  refreshAll();
  if (app.refreshGinkgoUniversity) app.refreshGinkgoUniversity();
}
function universityControl() {
  const sel = app.el('select', { id: 'universitySelect', 'aria-label': 'Select university' });
  const current = activeUniversity();
  const options = [[UNIVERSITY_GENERIC, 'Generic (textbook)']].concat(
    cachedScopePickerMeta().universities.map(name => [name, name])
  );
  options.forEach(([value, text]) => {
    const opt = app.el('option', { value, text });
    if (value === current) opt.selected = true;
    sel.append(opt);
  });
  sel.onchange = () => setUniversityPref(sel.value);
  return app.el('label', { class: 'scope-university' }, 'Select university', sel);
}

function scopeOptionLabel(box, depth) {
  const title = (depth === 0 && box.tab_title) ? box.tab_title : (box.title || box.id);
  return (depth > 0 ? '└ ' : '') + title;
}

function scopeButtonText() {
  const n = app.selectedBoxes.size, all = app.allBoxIds().length;
  if (!all || n === all) return 'All boxes';
  if (n === 0) return 'Pick courses';
  const ids = app.selectedInOrder();
  if (n === 1) return (app.boxById[ids[0]] && app.boxById[ids[0]].title) || ids[0];
  if (n === 2) return ids.map(id => (app.boxById[id] && app.boxById[id].title) || id).join(' + ');
  return n + ' boxes';
}

function syncScopePicker() {
  const btn = app.$('scopeToggle');
  if (!btn) return;
  if (app.scopePanelOpen) app.closeLeaderboard(false);
  document.querySelectorAll('#scopePicker input[type=checkbox]').forEach(inp => { inp.checked = app.selectedBoxes.has(inp.value); });
  btn.textContent = scopeButtonText();
  if (app.selectedBoxes.size === 0) btn.title = 'Pick courses to focus the tree';
  else btn.removeAttribute('title');
  const panel = app.$('scopePanel');
  if (panel) panel.hidden = !app.scopePanelOpen;
  btn.setAttribute('aria-expanded', String(app.scopePanelOpen));
  syncUniversityControl();
  applyUniversityRowVisibility();
  document.documentElement.classList.toggle('scope-open', !!app.scopePanelOpen);
  placeScopePanel();
}

function syncFocusPrompt() {
  const note = app.$('focusPrompt');
  if (note) note.hidden = app.selectedBoxes.size > 0;
}

function nightModeControl() {
  const sel = app.el('select', { id: 'nightMode', 'aria-label': 'Night mode' });
  const current = app.knownNightMode(app.progress.nightMode) || 'auto';
  [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].forEach(([value, text]) => {
    const opt = app.el('option', { value, text });
    if (value === current) opt.selected = true;
    sel.append(opt);
  });
  sel.onchange = () => app.setNightPref(sel.value);
  return app.el('label', { class: 'sky-pref night-pref' }, 'Night', sel);
}
function buildControls() {
  const hc = app.$('hctl');
  hc.innerHTML = '';
  const list = app.el('div', { class: 'scope-list', role: 'group', 'aria-label': 'Courses, select all that apply' });
  const panel = app.el('div', { class: 'scope-panel', id: 'scopePanel' });
  panel.hidden = true;
  panel.append(
    app.el('p', { id: 'focusPrompt', class: 'focus-prompt', hidden: app.selectedBoxes.size > 0, text: 'Pick the courses you want to study. Nothing is focused until you do.' }),
    app.el('div', { class: 'scope-quick' },
      app.el('button', { type: 'button', id: 'scopeAll', onclick: e => { e.preventDefault(); setScope(null); } }, 'All'),
      app.el('button', { type: 'button', id: 'scopeNone', onclick: e => { e.preventDefault(); setScope([]); } }, 'None')),
    list);
  const toggle = app.el('button', { type: 'button', id: 'scopeToggle', class: 'scope-toggle', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'scopePanel',
    onclick: e => { e.stopPropagation(); app.scopePanelOpen = !app.scopePanelOpen; syncScopePicker(); } }, scopeButtonText());
  const chk = app.el('input', { type: 'checkbox', id: 'onlyPlay' });
  chk.checked = app.filter.playable;
  chk.onchange = () => { app.setPlayablePref(chk.checked); };
  const head = [universityControl()];
  const playableLabel = app.el('label', { class: 'chk quiet' }, chk, 'Playable only');
  hc.append(
    ...head,
    app.el('div', { class: 'seg', role: 'group', 'aria-label': 'View' },
      app.el('button', { id: 'vTree', 'aria-pressed': String(app.filter.view === 'tree'), hidden: !!app.ginkgoFailed, onclick: () => setView('tree') }, 'Tree'),
      app.el('button', { id: 'vGrid', 'aria-pressed': String(app.filter.view === 'grid'), onclick: () => setView('grid') }, 'Grid')),
    playableLabel,
    app.el('span', { class: 'scope-label', id: 'scopeLabel', text: 'Courses' }),
    app.el('div', { class: 'scope-multi', id: 'scopePicker' }, toggle, panel));
  if (!buildControls.bound) {
    document.addEventListener('click', e => {
      if (app.scopePanelOpen && app.treeScopeOpen() && !(e.target.closest && e.target.closest('#scopePicker'))) { app.scopePanelOpen = false; syncScopePicker(); }
    });
    buildControls.bound = true;
  }
  const row = document.querySelector('#appHeader .hright') || document.querySelector('#appHeader .hrow');
  document.querySelectorAll('#appHeader .pref-cluster').forEach(n => n.remove());
  if (row) row.append(app.el('span', { class: 'pref-cluster' }, nightModeControl()));
  if (app.treeScopeOpen && app.treeScopeOpen()) ensureScopeCourseRows();
  syncScopePicker();
  syncFocusPrompt();
  if (app.tourActive) app.tourLayout();
  if (app.syncGinkgoSearchButton) app.syncGinkgoSearchButton();
}

function unionSkillIds(scope) {
  if (scope == null || scope === '') return null;
  const boxes = Array.isArray(scope) ? scope : [scope];
  const ids = new Set();
  boxes.forEach(id => { if (app.boxById[id]) app.getBoxDescendantSkills(id).forEach(s => ids.add(s)); });
  return ids;
}

function scopeName(scope) {
  if (scope == null || scope === '') return 'Everything';
  const boxes = (Array.isArray(scope) ? scope : [scope]).filter(Boolean);
  if (!boxes.length) return 'nothing selected';
  const names = boxes.map(id => (app.boxById[id] && app.boxById[id].title) || id);
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + ' + ' + names[1];
  return 'the union of ' + names.length + ' boxes';
}

function scopeNoteText() {
  const scope = app.scopeForPlan();
  if (Array.isArray(scope) && scope.length === 0) return 'No boxes selected. Choose one or more courses or chapters to build a learning plan.';
  if (scope == null) return `Planning for Everything: ${app.playable.length} playable skills. Coming-soon skills (${app.skills.length - app.playable.length}) are excluded.`;
  const ids = unionSkillIds(scope);
  const n = app.playable.filter(s => ids.has(s.id)).length;
  const name = scopeName(scope);
  const quoted = scope.length === 1 ? '"' + name + '"' : name;
  return `Planning for ${n} playable skill${n === 1 ? '' : 's'} in ${quoted}. Prerequisites outside this scope will be included to Level 2.`;
}

function refreshOpenPlan() {
  const results = app.$('planResults');
  if (!results) return;
  app.planState.open = null;
  app.planResults(results);
}

function setScope(ids, opts) {
  if (ids == null) app.selectedBoxes = new Set(app.allBoxIds());
  else {
    const list = typeof ids === 'string' ? (ids ? [ids] : []) : ids;
    const next = new Set();
    (list || []).forEach(id => { if (app.boxById[id]) next.add(id); });
    app.selectedBoxes = next;
  }
  app.savePlanScope();
  app.writeFocusUrl();
  app.rebuildGridIfReady();
  /* Scope only moves the camera. refreshAll would paint the old camera, then
     frameScope would paint again. Skip the tree paint here and let the frame
     own the one redraw. */
  refreshAll({ skipTree: true });
  refreshOpenPlan();
  syncScopePicker();
  syncFocusPrompt();
  if (app.filter.view === 'tree') {
    if (app.ginkgoOwnsTree() && window.GinkgoLive && window.GinkgoLive.frameScope) {
      const ids = app.selectionIsAll() || app.selectedBoxes.size === 0 ? null : app.selectedInOrder();
      /* Read the SVG box once, after the chrome writes above, then hand it
         to the flight so cameraForBox does not invalidate and measure again. */
      const svg = document.getElementById('ginkgoTree');
      const size = svg ? {
        w: Math.max(1, svg.clientWidth || 1),
        h: Math.max(1, svg.clientHeight || 1)
      } : null;
      window.GinkgoLive.frameScope(ids, size);
    } else if (opts && opts.focus) app.focusScope();
  }
  app.sgEmit('focus', { all: app.selectionIsAll(), boxes: app.selectionIsAll() ? [] : app.selectedInOrder() });
}

function scheduleTreeFlush() {
  if (app.treeFlushQueued) return;
  app.treeFlushQueued = true;
  queueMicrotask(() => {
    app.treeFlushQueued = false;
    if (app.quizOpen) return;
    const popId = app.pendingPopId;
    const dirty = app.treeDirty;
    if (!dirty && !popId) return;
    app.pendingPopId = null;
    app.treeDirty = false;
    if (dirty) refreshAll();
    if (!popId) return;
    document.querySelectorAll('.tile[data-id="' + popId + '"]').forEach(t => {
      t.classList.add('pop');
      setTimeout(() => t.classList.remove('pop'), 900);
    });
  });
}
function refreshAll(opts) {
  if (app.quizOpen) { app.treeDirty = true; return; }
  if (app.gridReady) document.querySelectorAll('.tile[data-id]').forEach(app.refreshTile);
  renderStats();
  app.$('qCount').textContent = app.queue().length;
  app.fillChapterCounts();
  app.applyGridFilter();
  syncScopePicker();
  app.renderTodo();
  app.syncPlaceButton();
  const planBox = app.$('planResults');
  if (planBox) {
    app.planResults(planBox);
    app.scrollPlanCurrent();
  }
  if (app.tourActive) app.tourLayout();
  if (!(opts && opts.skipTree) && app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.refresh();
}

let statsStamp = '';
function renderStats() {
  const counts = [0, 0, 0, 0, 0];
  app.skills.forEach(s => {
    const t = app.tierOf(s.id);
    if (t === 0 && !app.isPlayable(s.id)) return;
    counts[t]++;
  });
  const pct = app.skills.reduce((a, s) => a + app.tierOf(s.id), 0) / (4 * app.skills.length) * 100;
  const pp = app.playable.length ? app.playable.reduce((a, s) => a + app.tierOf(s.id), 0) / (4 * app.playable.length) * 100 : 0;
  const f = v => v < 10 ? v.toFixed(1) : String(Math.round(v));
  const nReady = app.skills.filter(s => app.isReady(s.id)).length;
  const nSoon = app.skills.length - app.playable.length;
  const stamp = counts.join(',') + '|' + f(pct) + '|' + f(pp) + '|' + nReady + '|' + nSoon;
  const st = app.$('stats');
  /* A course filter does not change tier counts. Rewriting the meter would
     dirty layout and force the camera measure that follows to flush it. */
  if (stamp === statsStamp && st && st.childNodes.length) return;
  statsStamp = stamp;
  st.innerHTML = '';
  st.append(app.el('div', { class: 'meter', title: 'Weighted by tier: Practiced = ¼, Level 1 = ½, Level 2 = ¾, Mastered = 1 per skill' },
    app.el('span', { text: 'Colored in' }), app.el('b', { id: 'pctTxt', text: f(pct) + '%' }),
    app.el('span', { class: 'bar' }, app.el('i', { style: `width:${pct}%` })), app.el('span', { style: 'font-size:12px;color:var(--ink2);white-space:nowrap', text: `${f(pp)}% of playable` })));
  st.append(app.el('span', { class: 'sep' }));
  app.TIERS.forEach((n, i) => st.append(app.el('span', { class: 'chip', 'data-tier': i, title: i === 0 ? 'Playable skills not started yet. Coming-soon skills have no round-1 questions and are counted separately.' : 'Skills at ' + n }, app.el('span', { class: 'sw t' + i, style: `--f:${app.FILL[i]}%` }), n, ' ', app.el('b', { text: counts[i] }))));
  st.append(app.el('span', { class: 'chip', title: 'Unpracticed skills whose prerequisites are all at Level 2 or Mastered (skills with no prerequisites are ready from the start; coming-soon prerequisites are ignored)' }, app.el('span', { class: 'sw ready' }), 'Ready to learn ', app.el('b', { text: nReady })));
  st.append(app.el('span', { class: 'chip', 'data-stat': 'soon', title: 'No round-1 questions yet' }, app.el('span', { class: 'sw soon' }), 'Coming soon ', app.el('b', { text: nSoon })));
}

let uiCache = null;
/** Drop the in-memory `skilltree.ui.v1` cache so the next `readUi` reloads storage. */
function invalidateUiCache() {
  uiCache = null;
}
function readUi() {
  if (uiCache) return uiCache;
  try {
    const u = JSON.parse(localStorage.getItem(app.UIKEY) || 'null');
    uiCache = u && typeof u === 'object' ? u : {};
    return uiCache;
  } catch (e) { return {}; }
}
function writeUi(patch) {
  try {
    const next = Object.assign({}, readUi(), patch);
    localStorage.setItem(app.UIKEY, JSON.stringify(next));
    uiCache = next;
  } catch (e) { }
}
if (!readUi.storageBound) {
  readUi.storageBound = true;
  window.addEventListener('storage', event => {
    if (!event) return;
    if (event.key === app.UIKEY || event.key === null) invalidateUiCache();
    if (event.key === app.KEY || event.key === null) {
      if (typeof app.reloadProgress === 'function') app.reloadProgress();
    }
  });
}
/**
 * Switch Tree or Grid. Tree stays blocked when Ginkgo failed to start, so the
 * learner cannot open an empty canvas. `opts.persist === false` leaves
 * `skilltree.ui.v1` unchanged, which keeps a saved Tree preference across a
 * temporary asset failure.
 */
function setView(v, opts) {
  let persist = !opts || opts.persist !== false;
  const standalone = app.profileStandalone && app.profileStandalone();
  if (v === 'tree' && !standalone && !(app.ginkgoOwnsTree() && window.GinkgoLive)) {
    v = 'grid';
    persist = false;
  }
  // A failed Ginkgo load leaves Grid as the only view. Clicks on that
  // control must not rewrite a saved Tree preference.
  if (app.ginkgoFailed) persist = false;
  app.filter.view = v;
  const tree = app.tv || app.nodeById('treeView');
  const grid = app.nodeById('gridView');
  if (tree) tree.hidden = v !== 'tree';
  if (grid) grid.hidden = v !== 'grid';
  const treeBtn = app.$('vTree');
  const gridBtn = app.$('vGrid');
  if (treeBtn) treeBtn.setAttribute('aria-pressed', String(v === 'tree'));
  if (gridBtn) gridBtn.setAttribute('aria-pressed', String(v === 'grid'));
  if (persist) writeUi({ view: v });
  if (app.closeGinkgoCourse) app.closeGinkgoCourse();
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.setCovered(v !== 'tree' || app.treeCovered());
  if (v === 'tree') app.placeGround();
  if (v === 'grid') app.ensureGrid();
  else if (typeof app.releaseGrid === 'function') app.releaseGrid();
  if (v === 'grid') app.applyGridFilter();
  app.syncSkyBodies();
  if (app.tourActive) app.tourLayout();
}

function short(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s }

app.activeUniversity = activeUniversity;
app.buildControls = buildControls;
app.ensureScopeCourseRows = ensureScopeCourseRows;
app.hiddenVersionIdSet = hiddenVersionIdSet;
app.releaseScopePickerRows = releaseScopePickerRows;
app.knownSavedUniversity = knownSavedUniversity;
app.maybeMigrateVersions = maybeMigrateVersions;
app.migrateVersionSelection = migrateVersionSelection;
app.placeScopePanel = placeScopePanel;
app.invalidateUiCache = invalidateUiCache;
app.readUi = readUi;
app.refreshAll = refreshAll;
app.scheduleTreeFlush = scheduleTreeFlush;
app.scopeName = scopeName;
app.setScope = setScope;
app.setView = setView;
app.short = short;
app.syncFocusPrompt = syncFocusPrompt;
app.syncScopePicker = syncScopePicker;
app.unionSkillIds = unionSkillIds;
app.writeUi = writeUi;
});
