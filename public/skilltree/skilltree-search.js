/* Skill Tree — Ginkgo search box for courses, skills, chapters, and disciplines.
   Loaded on every page, but it builds DOM and binds shortcuts only while
   Ginkgo owns the tree.
   Shares live state through the non-enumerable globalThis.SkillgroveApp object. */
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

  const RESULT_CAP = 36;
  const SEARCH_BACK_ID = 'ginkgoSearchBack';
  const SEARCH_INPUT_ID = 'ginkgoSearchInput';
  const SEARCH_LIST_ID = 'ginkgoSearchList';
  const SEARCH_BTN_ID = 'ginkgoSearchBtn';

  let searchOpen = false;
  let searchBack = null;
  let searchIndex = null;
  let searchIndexKey = '';
  let emptyCourseRows = null;
  let activeIndex = 0;
  let lastFocus = null;

  /** True when the Ginkgo search overlay is on screen. */
  function ginkgoSearchOpen() {
    return !!(searchOpen && searchBack && !searchBack.hidden);
  }

  /** Fold a string for matching: lowercase and strip combining accents. */
  function foldSearchText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  /** Split folded text into alphanumeric words. */
  function searchWords(value) {
    return foldSearchText(value).split(/[^a-z0-9]+/).filter(Boolean);
  }

  /** Levenshtein distance, stopped early once it exceeds `limit`. */
  function editDistance(a, b, limit) {
    if (a === b) return 0;
    const al = a.length;
    const bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    if (Math.abs(al - bl) > limit) return limit + 1;
    let prev = new Array(bl + 1);
    let cur = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      cur[0] = i;
      let rowMin = cur[0];
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= bl; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        const next = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        cur[j] = next;
        if (next < rowMin) rowMin = next;
      }
      if (rowMin > limit) return limit + 1;
      const swap = prev;
      prev = cur;
      cur = swap;
    }
    return prev[bl];
  }

  /** Trigram set for a folded string, padded so short tokens still match. */
  function trigramSet(value) {
    const text = '  ' + value + '  ';
    const set = new Set();
    for (let i = 0; i < text.length - 2; i++) set.add(text.slice(i, i + 3));
    return set;
  }

  /** Jaccard overlap of two trigram sets, or 0 when either side is empty. */
  function trigramOverlap(a, b) {
    if (!a.size || !b.size) return 0;
    let hit = 0;
    a.forEach(gram => { if (b.has(gram)) hit += 1; });
    return hit / (a.size + b.size - hit);
  }

  /**
   * Rank one indexed item against a folded query.
   * Order: exact short code, name prefix, whole-word, then fuzzy.
   * Returns 0 when the item does not match.
   */
  /** Precompute folded words and trigrams so typing does not rebuild them. */
  function prepareSearchItem(item) {
    const names = item.names || [];
    const words = [];
    const grams = [];
    for (let n = 0; n < names.length; n++) {
      const name = names[n];
      if (!name) {
        grams.push(new Set());
        continue;
      }
      const split = searchWords(name);
      for (let w = 0; w < split.length; w++) words.push(split[w]);
      grams.push(trigramSet(name));
    }
    item.words = words;
    item.grams = grams;
    return item;
  }

  function scoreSearchItem(query, item) {
    if (!query) return 0;
    const codes = item.codes || [];
    for (let i = 0; i < codes.length; i++) {
      if (codes[i] === query) return 1000;
    }
    const names = item.names || [];
    let best = 0;
    const queryGrams = trigramSet(query);
    const fuzzyLimit = query.length >= 6 ? 2 : query.length >= 4 ? 1 : 0;
    const words = item.words || [];
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      if (word === query) best = Math.max(best, 700);
      else if (word.startsWith(query) && query.length >= 2) best = Math.max(best, 640);
      else if (fuzzyLimit && editDistance(query, word, fuzzyLimit) <= fuzzyLimit) {
        best = Math.max(best, 420 - editDistance(query, word, fuzzyLimit) * 20);
      }
    }
    for (let n = 0; n < names.length; n++) {
      const name = names[n];
      if (!name) continue;
      if (name === query) best = Math.max(best, 920);
      else if (name.startsWith(query)) best = Math.max(best, 800);
      if (fuzzyLimit && name.length <= 48 && editDistance(query, name, fuzzyLimit) <= fuzzyLimit) {
        best = Math.max(best, 400);
      }
      const overlap = trigramOverlap(queryGrams, (item.grams && item.grams[n]) || trigramSet(name));
      if (overlap >= 0.42) best = Math.max(best, 280 + Math.round(overlap * 80));
    }
    return best;
  }

  /** Hidden box ids for the current university choice. */
  function hiddenBoxes() {
    const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
    if (!app.hiddenVersionIdSet) return new Set();
    return app.hiddenVersionIdSet(boxes, app.activeUniversity ? app.activeUniversity() : '');
  }

  /** Top-level course boxes that the current university choice leaves visible. */
  function visibleCourseBoxes(hidden) {
    const boxes = (app.COLLECTIONS && app.COLLECTIONS.boxes) || [];
    hidden = hidden || hiddenBoxes();
    const out = [];
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box || box.kind !== 'course') continue;
      if (app.parentOfBox && app.parentOfBox[box.id]) continue;
      if (hidden.has(box.id)) continue;
      out.push(box);
    }
    return out;
  }

  /** True when a chapter's parent box is still visible under the university filter. */
  function chapterVisible(chapter, hidden) {
    if (!chapter) return false;
    const parentId = app.parentOfBox && app.parentOfBox[chapter.id];
    if (!parentId) return true;
    return !hidden.has(parentId) && !hidden.has(chapter.id);
  }

  /** Short codes that point at a course id, including the id itself. */
  function courseCodes(courseId) {
    const codes = [foldSearchText(courseId)];
    const map = app.FOCUS_SHORT_TO_ID || {};
    for (const short in map) {
      if (map[short] === courseId) codes.push(foldSearchText(short));
    }
    return codes;
  }

  /** Course title used in result rows. */
  function courseLabel(box) {
    return (box && (box.tab_title || box.title || box.id)) || '';
  }

  /** Parent course box for a chapter, or null. */
  function courseForChapter(chapterId) {
    const parentId = app.parentOfBox && app.parentOfBox[chapterId];
    return parentId && app.boxById ? app.boxById[parentId] : null;
  }

  /**
   * Build the in-memory search index for the current catalog and university.
   * Skills include coming-soon entries. Shared skills keep every visible chapter.
   */
  function buildSearchIndex() {
    const hidden = hiddenBoxes();
    const courses = visibleCourseBoxes(hidden);
    const items = [];
    courses.forEach(box => {
      const title = box.title || box.id;
      const tab = box.tab_title || title;
      items.push(prepareSearchItem({
        kind: 'course',
        id: box.id,
        title: courseLabel(box),
        detail: 'Course',
        exam: !!(app.courseHasExam && app.courseHasExam(box.id)),
        codes: courseCodes(box.id),
        names: [foldSearchText(title), foldSearchText(tab), foldSearchText(box.id)]
      }));
      (box.children || []).forEach(chapterId => {
        const chapter = app.boxById && app.boxById[chapterId];
        if (!chapter || chapter.kind !== 'chapter') return;
        items.push(prepareSearchItem({
          kind: 'chapter',
          id: chapter.id,
          title: chapter.title || chapter.id,
          detail: courseLabel(box),
          codes: [foldSearchText(chapter.id)],
          names: [foldSearchText(chapter.title || ''), foldSearchText(chapter.id)]
        }));
      });
    });
    const skills = app.skills || [];
    for (let i = 0; i < skills.length; i++) {
      const skill = skills[i];
      if (!skill || !skill.id) continue;
      if (skill.id === 'start-here') {
        items.push(prepareSearchItem({
          kind: 'skill',
          id: skill.id,
          title: skill.name || skill.id,
          detail: 'Trunk base',
          also: '',
          codes: [foldSearchText(skill.id)],
          names: [foldSearchText(skill.name || ''), foldSearchText(skill.id)]
        }));
        continue;
      }
      const chapters = app.chaptersFor ? app.chaptersFor(skill.id, null) : [];
      const visibleChapters = chapters.filter(chapter => chapterVisible(chapter, hidden));
      if (!visibleChapters.length) continue;
      const home = visibleChapters[0];
      const homeCourse = courseForChapter(home.id);
      const extras = visibleChapters.slice(1).map(chapter => {
        const course = courseForChapter(chapter.id);
        return (course ? courseLabel(course) + ' · ' : '') + (chapter.title || chapter.id);
      });
      const soon = app.isPlayable && !app.isPlayable(skill.id);
      items.push(prepareSearchItem({
        kind: 'skill',
        id: skill.id,
        title: skill.name || skill.id,
        detail: (homeCourse ? courseLabel(homeCourse) + ' · ' : '') + (home.title || home.id) + (soon ? ' · coming soon' : ''),
        also: extras.length ? 'also in ' + extras.join('; ') : '',
        codes: [foldSearchText(skill.id)],
        names: [foldSearchText(skill.name || ''), foldSearchText(skill.id)]
      }));
    }
    const limbs = window.GinkgoLive && window.GinkgoLive.limbs ? window.GinkgoLive.limbs() : [];
    limbs.forEach(limb => {
      const discipline = limb && (limb.discipline || limb.id);
      if (!discipline) return;
      items.push(prepareSearchItem({
        kind: 'discipline',
        id: discipline,
        title: discipline,
        detail: 'Discipline',
        codes: [foldSearchText(limb.id || '')],
        names: [foldSearchText(discipline), foldSearchText(limb.id || '')]
      }));
    });
    return items;
  }

  /** Cache key: catalog identity plus the active university. */
  function currentIndexKey() {
    const uni = app.activeUniversity ? app.activeUniversity() : '';
    const skills = app.skills ? app.skills.length : 0;
    const boxes = app.COLLECTIONS && app.COLLECTIONS.boxes ? app.COLLECTIONS.boxes.length : 0;
    const dataVer = app.DATA && (app.DATA.version || app.DATA.built) || '';
    const colVer = app.COLLECTIONS && (app.COLLECTIONS.version || '') || '';
    return uni + '|' + skills + '|' + boxes + '|' + dataVer + '|' + colVer;
  }

  /** Return the cached index, rebuilding it when data or university changed. */
  function ensureSearchIndex() {
    const key = currentIndexKey();
    if (searchIndex && searchIndexKey === key) return searchIndex;
    searchIndex = buildSearchIndex();
    searchIndexKey = key;
    emptyCourseRows = null;
    return searchIndex;
  }

  /** Drop the cached index so the next open rebuilds it. */
  function invalidateSearchIndex() {
    searchIndex = null;
    emptyCourseRows = null;
    searchIndexKey = '';
  }

  /** Rank and cap matches for a non-empty query. */
  function rankedSearchResults(query) {
    const folded = foldSearchText(query);
    const scored = [];
    const index = ensureSearchIndex();
    for (let i = 0; i < index.length; i++) {
      const score = scoreSearchItem(folded, index[i]);
      if (score > 0) scored.push({ item: index[i], score: score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    return scored.slice(0, RESULT_CAP).map(row => row.item);
  }

  /** Empty-query rows: visible courses, each with an optional Exam action. */
  function emptyQueryCourses() {
    const index = ensureSearchIndex();
    if (emptyCourseRows) return emptyCourseRows;
    emptyCourseRows = index.filter(item => item.kind === 'course').slice(0, RESULT_CAP);
    return emptyCourseRows;
  }

  /** True when a quiz, exam, or profile surface should swallow search shortcuts. */
  function searchSurfaceBlocked() {
    if (app.quizOpen || app.examOpen || app.leaderboardOpen) return true;
    if (app.profileStandalone && app.profileStandalone()) return true;
    const profile = document.getElementById('profilePage');
    if (profile && !profile.hidden) return true;
    if (app.mb && app.mb.classList.contains('open')) return true;
    if (app.settingsOpen && app.settingsOpen()) return true;
    if (app.treeScopeOpen && app.treeScopeOpen()) return true;
    if (app.calcState && app.calcState.open) return true;
    return false;
  }

  /** True when the event target is a typing field, including MathQuill. */
  function searchTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    if (target.closest && target.closest('[contenteditable]')) return true;
    return false;
  }

  /** Create the overlay shell once. Result rows are filled later, on each open. */
  function ensureSearchDom() {
    if (searchBack) return searchBack;
    const back = app.el('div', {
      id: SEARCH_BACK_ID,
      class: 'ginkgo-search-back',
      hidden: true,
      'aria-hidden': 'true'
    });
    const dialog = app.el('div', {
      id: 'ginkgoSearch',
      class: 'ginkgo-search',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'ginkgoSearchTitle'
    });
    const title = app.el('h2', { id: 'ginkgoSearchTitle', class: 'ginkgo-search-title' }, 'Search');
    const close = app.el('button', {
      type: 'button',
      id: 'ginkgoSearchClose',
      class: 'ginkgo-search-close',
      'aria-label': 'Close search',
      onclick: e => { e.preventDefault(); closeGinkgoSearch(); }
    }, '×');
    const input = app.el('input', {
      type: 'search',
      id: SEARCH_INPUT_ID,
      class: 'ginkgo-search-input',
      placeholder: 'Courses, skills, chapters, disciplines',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-autocomplete': 'list',
      'aria-controls': SEARCH_LIST_ID
    });
    const list = app.el('div', {
      id: SEARCH_LIST_ID,
      class: 'ginkgo-search-list',
      role: 'listbox',
      'aria-label': 'Search results'
    });
    input.addEventListener('input', () => renderSearchResults());
    input.addEventListener('keydown', onSearchKey);
    dialog.append(title, close, input, list);
    back.append(dialog);
    back.addEventListener('pointerdown', e => {
      if (e.target === back) closeGinkgoSearch();
    });
    document.body.append(back);
    searchBack = back;
    return back;
  }

  /** Remove result rows. The empty shell may stay hidden; rows never linger detached. */
  function releaseSearchRows() {
    const list = document.getElementById(SEARCH_LIST_ID);
    if (list) list.replaceChildren();
    activeIndex = 0;
  }

  /** Highlight the active result row and keep it in view. */
  function syncActiveRow() {
    const list = document.getElementById(SEARCH_LIST_ID);
    if (!list) return;
    const rows = list.querySelectorAll('.ginkgo-search-row');
    rows.forEach((row, i) => {
      const on = i === activeIndex;
      row.classList.toggle('is-active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Paint the current query into the result list. */
  function renderSearchResults() {
    const input = document.getElementById(SEARCH_INPUT_ID);
    const list = document.getElementById(SEARCH_LIST_ID);
    if (!input || !list) return;
    const query = input.value || '';
    const rows = foldSearchText(query) ? rankedSearchResults(query) : emptyQueryCourses();
    const frag = document.createDocumentFragment();
    activeIndex = 0;
    if (!rows.length) {
      frag.append(app.el('p', { class: 'ginkgo-search-empty' }, query ? 'No matches' : 'No courses in this university'));
      list.replaceChildren(frag);
      return;
    }
    rows.forEach((item, i) => {
      const row = app.el('div', {
        class: 'ginkgo-search-row' + (i === activeIndex ? ' is-active' : ''),
        role: 'option',
        'data-kind': item.kind,
        'data-id': item.id,
        'aria-selected': i === activeIndex ? 'true' : 'false'
      });
      const main = app.el('button', {
        type: 'button',
        class: 'ginkgo-search-pick',
        onclick: e => {
          e.preventDefault();
          activateSearchItem(item);
        }
      });
      main.append(
        app.el('span', { class: 'ginkgo-search-kind', text: item.kind }),
        app.el('span', { class: 'ginkgo-search-name', text: item.title }),
        app.el('span', { class: 'ginkgo-search-detail', text: item.detail || '' })
      );
      if (item.also) main.append(app.el('span', { class: 'ginkgo-search-also', text: item.also }));
      row.append(main);
      if (item.kind === 'course' && item.exam) {
        row.append(app.el('button', {
          type: 'button',
          class: 'btn small ginkgo-search-exam',
          'data-exam': item.id,
          onclick: e => {
            e.preventDefault();
            e.stopPropagation();
            closeGinkgoSearch();
            if (app.openExamSetup) app.openExamSetup(item.id);
          }
        }, 'Take exam'));
      }
      frag.append(row);
    });
    list.replaceChildren(frag);
    syncActiveRow();
  }

  /** Fly the Ginkgo camera to a course, chapter, or discipline. */
  function fitSearchBox(kind, id) {
    if (window.GinkgoLive && window.GinkgoLive.fitSearchTarget) {
      window.GinkgoLive.fitSearchTarget(kind, id);
    }
  }

  /** Write ?skill= while keeping ui, focus, and the rest of the query. */
  function writeSkillQuery(id) {
    const url = new URL(location.href);
    url.searchParams.set('skill', id);
    const next = url.pathname + url.search + url.hash;
    const now = location.pathname + location.search + location.hash;
    if (next !== now) history.replaceState(history.state, '', next);
  }

  /** Run the action for one result, then close search. */
  function activateSearchItem(item) {
    if (!item) return;
    closeGinkgoSearch();
    if (item.kind === 'skill') {
      writeSkillQuery(item.id);
      if (app.selectSkill) app.selectSkill(item.id, true);
      return;
    }
    if (item.kind === 'course' || item.kind === 'chapter' || item.kind === 'discipline') {
      if (app.filter && app.filter.view !== 'tree' && app.setView) app.setView('tree');
      fitSearchBox(item.kind, item.id);
    }
  }

  /** Move the active row by `delta`, wrapping at the ends. */
  function moveGinkgoSearch(delta) {
    const list = document.getElementById(SEARCH_LIST_ID);
    if (!list) return;
    const rows = list.querySelectorAll('.ginkgo-search-row');
    if (!rows.length) return;
    activeIndex = (activeIndex + delta + rows.length) % rows.length;
    syncActiveRow();
  }

  /** Keyboard handling while the search input is focused. */
  function onSearchKey(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveGinkgoSearch(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveGinkgoSearch(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const list = document.getElementById(SEARCH_LIST_ID);
      const row = list && list.querySelectorAll('.ginkgo-search-row')[activeIndex];
      if (!row) return;
      const kind = row.getAttribute('data-kind');
      const id = row.getAttribute('data-id');
      const index = ensureSearchIndex();
      const item = index.find(entry => entry.kind === kind && entry.id === id)
        || emptyQueryCourses().find(entry => entry.id === id);
      if (item) activateSearchItem(item);
    }
  }

  /**
   * Open the Ginkgo search overlay. Builds the index and the modal on first
   * open, then fills result rows. A second call while open just refocuses.
   */
  function openGinkgoSearch() {
    if (!app.ginkgoOwnsTree || !app.ginkgoOwnsTree()) return;
    if (searchSurfaceBlocked()) return;
    if (app.closeGinkgoCourse) app.closeGinkgoCourse();
    ensureSearchIndex();
    const back = ensureSearchDom();
    lastFocus = document.activeElement;
    searchOpen = true;
    document.body.classList.add('ginkgo-search-open');
    back.hidden = false;
    back.setAttribute('aria-hidden', 'false');
    const input = document.getElementById(SEARCH_INPUT_ID);
    if (input) {
      input.value = '';
      renderSearchResults();
      input.focus();
    }
    const btn = document.getElementById(SEARCH_BTN_ID);
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  /**
   * Close search, drop result rows, and restore focus.
   * A second call is a no-op. Reload starts with no overlay.
   */
  function closeGinkgoSearch() {
    if (!searchOpen && !(searchBack && !searchBack.hidden)) {
      releaseSearchRows();
      return;
    }
    searchOpen = false;
    document.body.classList.remove('ginkgo-search-open');
    releaseSearchRows();
    if (searchBack) {
      searchBack.hidden = true;
      searchBack.setAttribute('aria-hidden', 'true');
    }
    const input = document.getElementById(SEARCH_INPUT_ID);
    if (input) input.value = '';
    const btn = document.getElementById(SEARCH_BTN_ID);
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus();
    lastFocus = null;
  }

  /**
   * Handle `/` and Ctrl/Cmd+K. Returns true when the event was consumed.
   * Ignores typing targets and blocked surfaces.
   */
  function ginkgoSearchShortcut(e) {
    if (!app.ginkgoOwnsTree || !app.ginkgoOwnsTree()) return false;
    if (searchSurfaceBlocked()) return false;
    if (searchTypingTarget(e.target)) return false;
    const key = e.key;
    const slash = key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
    const chord = (e.ctrlKey || e.metaKey) && !e.altKey && (key === 'k' || key === 'K');
    if (!slash && !chord) return false;
    e.preventDefault();
    if (ginkgoSearchOpen()) closeGinkgoSearch();
    else openGinkgoSearch();
    return true;
  }

  /** Insert or remove the toolbar Search button to match the Ginkgo flag. */
  function syncGinkgoSearchButton() {
    const existing = document.getElementById(SEARCH_BTN_ID);
    const owns = app.ginkgoOwnsTree && app.ginkgoOwnsTree();
    if (!owns) {
      if (existing) existing.remove();
      if (ginkgoSearchOpen()) closeGinkgoSearch();
      return;
    }
    if (existing) return;
    const row = document.querySelector('#appHeader .hright');
    if (!row) return;
    const btn = app.el('button', {
      type: 'button',
      id: SEARCH_BTN_ID,
      class: 'btn',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      'aria-controls': 'ginkgoSearch',
      title: 'Search courses, skills, chapters, and disciplines (/ or Ctrl+K)',
      onclick: e => {
        e.preventDefault();
        if (ginkgoSearchOpen()) closeGinkgoSearch();
        else openGinkgoSearch();
      }
    }, 'Search');
    const help = document.getElementById('btnHelp');
    if (help && help.parentNode === row) row.insertBefore(btn, help);
    else row.append(btn);
  }

  /** True when the trigram index matches the current catalog and university. */
  function searchIndexReady() {
    return !!(searchIndex && searchIndexKey === currentIndexKey());
  }

  /**
   * Bind Ginkgo search once the live tree owns the page.
   * Safe to call again: it only syncs the toolbar button. The trigram index
   * stays unbuilt until the first Search open or search call.
   */
  function bindGinkgoSearch() {
    syncGinkgoSearchButton();
  }

  app.ginkgoSearchOpen = ginkgoSearchOpen;
  app.openGinkgoSearch = openGinkgoSearch;
  app.closeGinkgoSearch = closeGinkgoSearch;
  app.ginkgoSearchShortcut = ginkgoSearchShortcut;
  app.bindGinkgoSearch = bindGinkgoSearch;
  app.syncGinkgoSearchButton = syncGinkgoSearchButton;
  app.moveGinkgoSearch = moveGinkgoSearch;
  app.invalidateSearchIndex = invalidateSearchIndex;
  app.searchIndexReady = searchIndexReady;
});
