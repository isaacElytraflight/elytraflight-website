/* Skill Tree — Bootstrap: BASE_URL, init, and the debug handle. Loads last.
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

/* Elytraflight's Skill Tree — a general STEM learning site
   Multi-file version: loads skills graph at startup, banks lazily on quiz open */

/* ====================== base URL detection ====================== */
const BASE_URL = (function() {
  const scripts = document.getElementsByTagName('script');
  for (let i = scripts.length - 1; i >= 0; i--) {
    const src = scripts[i].src;
    if (src && src.includes('skilltree.js')) {
      return src.replace(/skilltree\.js.*$/, '');
    }
  }
  const p = location.pathname;
  if (p.indexOf('/skilltree') === 0) {
    return location.origin + p.replace(/\/skilltree\/?.*/, '/skilltree/');
  }
  return '';
})();

/* ====================== init ====================== */
/** Start the Ginkgo asset load when the live tree is the default view. */
function beginGinkgoBoot() {
  app.profileBootCold = app.profileStandalone();
  const wantGinkgo = app.ginkgoFlag() && !app.profileStandalone();
  if (wantGinkgo) {
    document.documentElement.dataset.ui = 'ginkgo';
    app.ginkgoReady = app.loadGinkgoAssets();
    // A fast 404 can reject before init awaits this promise. Mark it handled
    // here so the later catch can fall back to Grid without a page error.
    app.ginkgoReady.catch(() => {});
  }
  return wantGinkgo;
}

/** Cache the tree, panel, quiz, and modal nodes used after the catalog loads. */
function cacheInitDom() {
  app.tv = app.$('treeView');
  app.panel = app.$('panel');
  app.quizEl = app.$('quiz');
  app.mb = app.$('modalBack');
  app.mEl = app.$('modal');
}

/** Restore the saved Grid view and row mode from `skilltree.ui.v1`. */
function restoreSavedUi() {
  const savedUi = app.readUi();
  if (savedUi.view === 'grid') app.filter.view = 'grid';
  if (Object.prototype.hasOwnProperty.call(savedUi, 'rows')) {
    const savedRows = app.knownRowMode(savedUi.rows);
    if (savedRows) app.rowMode = savedRows;
    if (savedUi.rows !== app.rowMode) app.writeUi({ rows: app.rowMode });
  }
}

/** Start GinkgoLive from the loaded shape, or fall back to Grid for this visit. */
async function startGinkgoTree(wantGinkgo) {
  if (!wantGinkgo) return;
  try {
    const baseShape = await app.ginkgoReady;
    if (!window.GinkgoLive || !baseShape) throw new Error('ginkgo');
    const shape = app.prepareGinkgoShape ? await app.prepareGinkgoShape(baseShape) : baseShape;
    if (!shape) throw new Error('ginkgo');
    window.GinkgoLive.start(app.ginkgoHooks(), shape);
    app.syncSkyBodies();
    if (app.bindGinkgoSearch) app.bindGinkgoSearch();
  } catch (e) {
    delete document.documentElement.dataset.ui;
    app.ginkgoFailed = true;
    app.buildControls();
    app.filter.view = 'grid';
  }
}

/** Bind profile, import, help, scope, settings, and resize chrome. */
function bindInitChrome() {
  app.setupPanZoom();
  app.bindTileEvents();
  app.watchSurfaces();
  app.setupKeyboard();
  app.bindExamGuards();

  const profileLink = app.$('btnProfile');
  if (profileLink) profileLink.addEventListener('click', e => {
    const href = app.ownProfilePath();
    profileLink.setAttribute('href', href);
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (app.profileBootCold || !window.SkillgroveLazy) {
      location.assign(href);
      return;
    }
    const authLoad = typeof window.SkillgroveLazy.ensureAuthRuntime === 'function'
      ? window.SkillgroveLazy.ensureAuthRuntime()
      : Promise.resolve();
    Promise.all([window.SkillgroveLazy.load('profile'), authLoad]).then(() => {
      if (typeof app.openProfileInPage === 'function') return app.openProfileInPage(href);
      location.assign(href);
    }).catch(() => { location.assign(href); });
  });
  app.$('profileClose').onclick = () => app.closeProfilePage();
  app.$('profileSignIn').onclick = () => { if (window.SkillgroveAuth) window.SkillgroveAuth.openSignIn(); };
  app.$('profileSave').onclick = () => { app.saveProfile(); };
  const agentCreate = app.$('agentCodeCreate');
  const agentRevoke = app.$('agentCodeRevoke');
  if (agentCreate) agentCreate.onclick = () => { app.createAgentCode(); };
  if (agentRevoke) agentRevoke.onclick = () => { app.revokeAgentCode(); };
  app.$('btnExport').onclick = () => app.exportProgress();
  app.$('btnImport').onclick = () => app.$('fileIn').click();
  app.$('fileIn').onchange = e => { const f = e.target.files[0]; if (f) app.importFile(f); e.target.value = '' };
  app.$('btnReset').onclick = () => app.resetProgress();
  app.$('btnQueue').onclick = app.openQueue;
  app.$('btnHelp').onclick = app.openHelp;
  app.$('btnFeedback').onclick = app.openFeedback;
  app.$('btnContribute').onclick = app.openContribute;
  app.mb.addEventListener('mousedown', e => { if (e.target === app.mb) app.closeModal() });
  const scopeBack = app.$('treeScopeBack');
  if (scopeBack) scopeBack.addEventListener('click', e => { if (e.target === scopeBack) app.closeTreeScope(); });
  const scopeBtn = app.$('treeScopeBtn');
  if (scopeBtn) scopeBtn.addEventListener('click', e => { e.stopPropagation(); if (app.treeScopeOpen()) app.closeTreeScope(); else app.openTreeScope(); });
  const scopeClose = app.$('treeScopeClose');
  if (scopeClose) scopeClose.addEventListener('click', () => app.closeTreeScope());
  if (app.bindSettings) app.bindSettings();
  window.addEventListener('resize', () => { app.syncViewport(); if (app.panelOpen()) app.placePanel(); if (app.calcState.open) app.drawCalc(); });
}

/** Publish the test and debug handle used by the UI suite. */
function publishDebugHandle() {
  window.__skillgrove = {
    version: app.APP_VERSION, storageOK: () => app.storageOK,
    rows: () => app.rowMode,
    dom: () => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      leaves: (window.GinkgoLive && window.GinkgoLive.stats) ? window.GinkgoLive.stats().leaves : 0,
      parked: !!(app.tv && !app.tv.isConnected),
      scope: document.querySelectorAll('#treeScopeBack *').length
    }),
    setRows: mode => { const next = app.knownRowMode(mode) || 'methodical'; app.rowMode = next; app.writeUi({ rows: next }); return app.rowMode; },
    readyOrder: () => app.readySkillsOrdered().map(s => s.id),
    planLayers: scope => {
      const g = app.planGraph(scope === undefined ? null : scope);
      return app.assignRowLayers(g.ids, app.planEdges(g), app.rowMode);
    },
    frame: ids => app.focusScope(),
    timing: () => app.timing,
    plan: (scratch, scope) => app.runPlan(!!scratch, scope), planState: () => app.planState,
    ready: () => app.skills.filter(s => app.isReady(s.id)).map(s => s.id), playableIds: () => app.playable.map(s => s.id),
    retired: () => (app.DATA && app.DATA.retired) || {},
    qa: { bankMeta: () => app.bankMeta, bankCache: () => app.bankCache, fetchBank: app.fetchBank, prepareQ: app.prepareQ, renderQuiz: app.renderQuiz, setQuiz: q => { app.quiz = q }, startQuiz: app.startQuiz, closeQuizUI: app.closeQuizUI, openQuiz: () => app.quizEl.classList.add('open'), figureNode: app.figureNode, katexErrors: () => window.__katexErrors, mathCache: () => app.mathCacheStats ? app.mathCacheStats() : null, appendMath: (tex, disp) => { const host = document.createElement('div'); app.appendMathSpan(host, tex, !!disp); return host.innerHTML; } },
    explainers: { meta: () => app.explainerMeta, cache: () => app.explainerCache, fetch: app.fetchExplainer, has: app.hasExplainer, open: app.openExplainer, fill: app.fillExplainerBody },
    camera: () => ({ x: app.view.x, y: app.view.y, s: app.view.s }),
    zoomAt: (f, cx, cy) => app.zoomAt(f, cx, cy),
    focus: id => { app.focusTile(id); return id; },
    collections: { 
      data: () => app.COLLECTIONS, boxById: () => app.boxById, skillToBoxes: () => app.skillToBoxes, getSkillBox: app.getSkillBox, getSkillColorIndex: app.getSkillColorIndex,
      selected: () => app.selectedInOrder(), setSelected: (ids, opts) => app.setScope(ids, opts),
      filter: () => app.scopeForPlan(), setFilter: ids => app.setScope(ids), scope: () => app.scopeForPlan(),
      focus: () => app.focusQueryValue(), aliases: () => Object.assign({}, app.FOCUS_SHORT_TO_ID),
      getBoxSkills: app.getBoxSkills, getBoxDescendantSkills: app.getBoxDescendantSkills, skillInBox: app.skillInBox
    },
    university: {
      choice: () => app.activeUniversity(),
      visibleIds: (boxes, university) => {
        const hidden = app.hiddenVersionIdSet(boxes, university);
        return (boxes || []).filter(box => box && !hidden.has(box.id)).map(box => box.id);
      },
      migrate: (ids, boxes, university) => app.migrateVersionSelection(ids, boxes, university)
    },
    queue: app.queue,
    calculator: {
      reset: app.resetQuizCalculator,
      snapshot: () => ({
        open: !!app.calcState.open,
        rows: app.calcState.rows.slice(),
        exprs: app.calcState.exprs.slice(),
        view: app.calcState.view ? { x0: app.calcState.view.x0, x1: app.calcState.view.x1, y0: app.calcState.view.y0, y1: app.calcState.view.y1 } : null,
        viewPinned: !!app.calcState.viewPinned,
        fitKey: app.calcState.fitKey
      })
    },
    tutorSnapshot: app.tutorSnapshot,
    tutorDashboard: app.tutorDashboard,
    todo: { list: app.todoList, add: app.addTodo, remove: app.removeTodo, move: app.moveTodo, queueSession: app.queueNextSession },
    savedPlan: () => app.savedPlanNow(),
    currentSession: () => app.currentPlanSession(),
    outsidePrereqs: () => app.outsidePrereqsNow(),
    setOutsidePrereqs: mode => app.setOutsidePrereqs(mode),
    calculatePlan: () => app.calculateAndSavePlan(),
    telemetry: {
      on: fn => {
        if (typeof fn !== 'function') return;
        const first = !app.sgListeners.length;
        app.sgListeners.push(fn);
        if (!first || !app.sgPending.length) return;
        const queued = app.sgPending.splice(0, app.sgPending.length);
        queued.forEach(item => { try { fn(item.type, item.detail); } catch (err) { } });
      },
      quiz: () => (app.quiz && !app.quiz.result) ? { skill_id: app.quiz.id, round: app.quiz.round, mode: app.quiz.mode, q_index: app.quiz.i, q_count: app.quiz.items.length } : null
    },
    exams: { list: app.examsNow, add: app.addExamRecord, update: app.updateExamRecord, remove: app.removeExam, view: (id, today) => { const exam = app.examsNow().find(e => e.id === id); return exam ? app.examView(exam, today) : null } },
    timedExam: {
      launch: app.startCourseExam,
      pools: app.courseExamPools,
      sample: (pools, count, rng) => window.SkillgroveExam && window.SkillgroveExam.sampleEvenly(pools, count, rng),
      plan: (entries, count) => window.SkillgroveExam && window.SkillgroveExam.planEvenly(entries, count),
      fetchPeak: () => app.examFetchPeak,
      resetFetchPeak: () => { app.examFetchPeak = 0; app.examFetchActive = 0; },
      setBankFetch: fn => { app.examBankFetch = typeof fn === 'function' ? fn : null; },
      installScope: app.installExamScope,
      installPractice: app.installPracticeExams,
      startPractice: app.startPracticeExam,
      openReview: app.openExamReview,
      holdCatalog: on => { app.reviewHoldCatalog = !!on; },
      holdReviewSave: gate => { app.reviewGate = gate || null; },
      setPracticeFetch: fn => { app.practiceFetch = typeof fn === 'function' ? fn : null; },
      cancelLoad: app.cancelExamLoad,
      snapshot: app.examSnapshot,
      mastery: app.masterySnapshot,
      storageKey: () => (window.SkillgroveExam && window.SkillgroveExam.STORAGE_KEY) || 'skilltree.exam.v1',
      submit: () => app.finishExam('submit'),
      entry: boxId => app.openExamSetup(boxId),
      resume: () => app.resumeStoredExam(),
      replace: boxId => app.beginNewExam(boxId),
      boot: () => { app.examResumed = false; app.resumeSavedExam(); },
      expire: () => {
        if (!app.examSession || (app.examSession.status !== 'running' && app.examSession.status !== 'finished')) {
          app.applyLoadedExam(app.loadStoredExam());
        }
        app.finishExam('timeout');
      },
      reset: () => app.resetTimedExam(),
      fillText: (index, text) => {
        if (!app.examSession || !app.examSession.items[index] || app.examSession.status !== 'running') return;
        const item = app.examSession.items[index];
        item.q = Object.assign({}, item.q, { type: 'numeric' });
        app.examSession.answer(index, { text: text });
        app.syncExamCell(index);
      },
      setPrompt: (index, text) => {
        if (!app.examSession || !app.examSession.items[index] || !app.examSession.items[index].q) return;
        app.examSession.items[index].q = Object.assign({}, app.examSession.items[index].q, { prompt: text });
        app.renderExam();
      }
    },
    openModal: app.openModal, toast: app.toast, reloadProgress: app.reloadProgress, reloadTiming: app.loadTiming, refreshAll: app.refreshAll,
    searchIndexReady: () => !!(app.searchIndexReady && app.searchIndexReady()),
    onAuthChange: () => {
      app.syncProfileLink();
      app.refreshAccountNudge();
      app.syncLocalEffort();
      const page = app.$('profilePage');
      const editor = app.$('profileEditor');
      if (app.profileStandalone() && app.profileRouteInflight > 0) {
        app.openRoutedProfile();
        return;
      }
      if (!page || page.hidden) return;
      if (editor && !editor.hidden) {
        app.loadOwnProfile();
        return;
      }
      if (app.profileStandalone()) app.openRoutedProfile();
    },
    profile: {
      ready: () => app.leaderboardReady,
      skillsCompleted: () => app.skillsCompleted(),
      href: username => app.publicProfileHref(username)
    }
  };
}

/** Finish auth, profile routing, exam resume, tour, and the delayed leaderboard. */
async function finishInitBoot(loading) {
  const lazy = window.SkillgroveLazy;
  if (lazy && typeof lazy.wrapTelemetryFlush === 'function') lazy.wrapTelemetryFlush();
  app.syncProfileLink();
  try { window.SkillgroveTelemetry && window.SkillgroveTelemetry.start(); } catch (e) { }
  const anonymous = lazy && typeof lazy.authNeededNow === 'function' && !lazy.authNeededNow();
  const storedProgress = lazy && typeof lazy.migrateNeededNow === 'function' && lazy.migrateNeededNow();
  /* Paint Sign In as soon as the tree is interactive. Migration can finish later. */
  if (anonymous && window.SkillgroveAuth) {
    try { await window.SkillgroveAuth.init(); } catch (e) { }
  }
  /* Saved progress needs migrate.js as soon as the tree is ready, so the
     first idle wait cannot leave university or scope unrestored. Two frames
     keep that download off the tree-ready measurement itself. */
  if (anonymous && storedProgress && typeof lazy.ensureMigrate === 'function') {
    await new Promise(resolve => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      } else setTimeout(resolve, 0);
    });
    try { await lazy.ensureMigrate(); } catch (e) { }
    if (typeof lazy.progressNeedsMigrateReload === 'function' && lazy.progressNeedsMigrateReload()
        && typeof app.reloadProgress === 'function') {
      app.reloadProgress();
      if (typeof lazy.clearProgressNeedsMigrate === 'function') lazy.clearProgressNeedsMigrate();
    }
  }
  if (anonymous && typeof lazy.waitForAnonymousAuthBoot === 'function') {
    await lazy.waitForAnonymousAuthBoot();
  }
  if (lazy && typeof lazy.ensureMigrate === 'function') {
    try { await lazy.ensureMigrate(); } catch (e) { }
    /* Empty visits have nothing to re-normalize. Reloading progress would
       refresh the tree under the first pan. */
    if (storedProgress && typeof lazy.progressNeedsMigrateReload === 'function' && lazy.progressNeedsMigrateReload()
        && typeof app.reloadProgress === 'function') {
      app.reloadProgress();
      if (typeof lazy.clearProgressNeedsMigrate === 'function') lazy.clearProgressNeedsMigrate();
    } else if (typeof lazy.clearProgressNeedsMigrate === 'function') {
      lazy.clearProgressNeedsMigrate();
    }
  }
  if (lazy && typeof lazy.authNeededNow === 'function' && lazy.authNeededNow()
      && typeof lazy.ensureAuthRuntime === 'function') {
    try { await lazy.ensureAuthRuntime(); } catch (e) { }
  }
  const authReady = window.SkillgroveAuth ? window.SkillgroveAuth.init() : null;
  if (app.profileStandalone()) await app.loadLeaderboard();
  if (authReady) await authReady;
  if (app.profileStandalone()) {
    try {
      await app.openRoutedProfile();
      while (app.latestProfileRoute) {
        const pending = app.latestProfileRoute;
        try { await pending; } catch (e) { }
        if (pending === app.latestProfileRoute) break;
      }
    } finally {
      if (loading.parentNode) loading.remove();
    }
  }
  await Promise.resolve(app.resumeSavedExam());
  app.syncTreeMount();
  try { await Promise.resolve(app.maybeAutoTour()); }
  catch (e) { /* a failed tour load must not block tourReady or the leaderboard */ }
  if (window.__skillgrove) window.__skillgrove.tourReady = true;
  if (anonymous && lazy && typeof lazy.scheduleAnonymousSupabase === 'function') {
    lazy.scheduleAnonymousSupabase();
  }
  if (!app.profileStandalone()) {
    const kickLeaderboard = () => { Promise.resolve(app.loadLeaderboard()).catch(() => {}); };
    setTimeout(kickLeaderboard, 1200);
  }
}

/** Load the catalog, start the tree, bind chrome, and publish the debug handle. */
async function init() {
  const wantGinkgo = beginGinkgoBoot();
  app.syncCalcWidthFromStore();
  app.setupChrome();
  const loading = app.$('loadingOverlay');
  const ok = await app.loadManifest();

  if (!ok) {
    if (wantGinkgo) delete document.documentElement.dataset.ui;
    loading.innerHTML = `<div style="text-align:center;padding:40px"><h2 style="color:#e5484d">Failed to load</h2><p>${app.loadError}</p><button class="btn primary" onclick="location.reload()">Retry</button></div>`;
    return;
  }

  const keepLoading = !app.profileStandalone();

  app.initData();
  app.playable = app.skills.filter(s => app.isPlayable(s.id));
  app.allEdges = []; app.skills.forEach(s => s.prereqs.forEach(p => app.allEdges.push([p, s.id])));

  cacheInitDom();

  if (window.SkillgroveLazy && typeof window.SkillgroveLazy.authNeededNow === 'function'
      && window.SkillgroveLazy.authNeededNow()
      && typeof window.SkillgroveLazy.ensureMigrate === 'function') {
    try { await window.SkillgroveLazy.ensureMigrate(); } catch (e) { }
  }
  if (window.SkillgroveLazy && typeof window.SkillgroveLazy.noteProgressNeedsMigrate === 'function') {
    window.SkillgroveLazy.noteProgressNeedsMigrate();
  }
  app.loadProgress();
  app.applyPlayablePref();
  app.syncNightControl();
  app.installMusic();
  app.loadTiming();
  const placeBtn = app.$('btnPlace');
  if (placeBtn) placeBtn.addEventListener('click', () => app.startDiagnostic());
  app.syncPlaceButton();
  if (app.profileStandalone()) {
    if (window.SkillgroveLazy) {
      await window.SkillgroveLazy.load('profile');
      // Export, import, and reset live on the profile page and stay synchronous.
      await window.SkillgroveLazy.load('io');
    }
    app.cleanProfileUrl();
  } else app.bootFocus();
  app.$('playableNote').textContent = `${app.playable.length} of ${app.skills.length} skills ready`;
  restoreSavedUi();
  app.buildControls();
  if (app.selectedBoxes.size === 0) app.scopePanelOpen = true;
  app.syncScopePicker();
  app.syncFocusPrompt();
  // The loading cover is still up. Yield so placing the tree and homing the
  // camera are separate turns, each under the long-task budget.
  await new Promise(r => setTimeout(r, 0));
  await startGinkgoTree(wantGinkgo);
  await new Promise(r => setTimeout(r, 0));
  /* start() already laid out and painted the live tree with current progress.
     Refresh the chrome, then keep that first camera. setView must not paint
     again while the tree is already uncovered, and goHome would paint home
     over a restored camera. */
  const ginkgoPainted = !!(wantGinkgo && window.GinkgoLive && !app.ginkgoFailed);
  app.refreshAll(ginkgoPainted ? { skipTree: true } : undefined);
  app.setView(app.filter.view, app.ginkgoFailed ? { persist: false } : undefined);
  if (!ginkgoPainted) app.goHome(false);
  if (keepLoading) loading.remove();
  app.openSkillFromUrl();

  bindInitChrome();
  publishDebugHandle();
  await finishInitBoot(loading);
}

app.BASE_URL = BASE_URL;

init();
});
