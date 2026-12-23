/* Skill Tree — On-demand script and stylesheet loader.
   Feature modules that are not needed for the first tree paint stay off the
   boot path. Concurrent callers share one in-flight promise. A failed tag is
   removed and the rejected promise is dropped so a later retry can succeed. */
(function (root, factory) {
  if (!Object.prototype.hasOwnProperty.call(root, 'SkillgroveApp')) {
    Object.defineProperty(root, 'SkillgroveApp', {
      value: Object.create(null),
      writable: true,
      configurable: true
    });
  }
  factory(root.SkillgroveApp, root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (app, root) {
  'use strict';

  const KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
  const KATEX_JS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
  const EXAM_KEY = 'skilltree.exam.v1';

  const inflight = Object.create(null);
  const loaded = Object.create(null);
  const impl = Object.create(null);
  const wrappers = Object.create(null);
  let mathQuillDisabled = false;
  let musicArmed = false;

  /** Resolve a lazy asset URL, including its ?v= token from #lazyAssets. */
  function assetUrl(file) {
    const tpl = document.getElementById('lazyAssets');
    const frag = tpl && tpl.content;
    if (frag) {
      const nodes = frag.querySelectorAll('[src],[href]');
      for (const node of nodes) {
        const raw = node.getAttribute('src') || node.getAttribute('href') || '';
        if (raw === file || raw.startsWith(file + '?')) return raw;
      }
    }
    return file;
  }

  function tagSelector(kind, url) {
    const attr = kind === 'css' ? 'href' : 'src';
    const tag = kind === 'css' ? 'link' : 'script';
    return tag + '[' + attr + '="' + url.replace(/"/g, '\\"') + '"]';
  }

  /**
   * Load one script or stylesheet. Concurrent calls share the same promise.
   * On failure the tag is removed and the cache entry is dropped.
   */
  function loadTag(kind, url) {
    if (loaded[url]) return Promise.resolve();
    if (inflight[url]) return inflight[url];
    const pending = new Promise(function (resolve, reject) {
      const existing = document.querySelector(tagSelector(kind, url));
      if (existing) {
        if (existing.dataset.lazyLoaded === '1' || (kind === 'js' && root.supabase && url.indexOf('supabase.min.js') !== -1) || (kind === 'js' && root.SkillgroveMigrate && url.indexOf('migrate.js') !== -1)) {
          loaded[url] = true;
          resolve();
          return;
        }
        if (existing.dataset.lazyFailed === '1') {
          if (existing.parentNode) existing.parentNode.removeChild(existing);
        } else {
          existing.addEventListener('load', function () {
            existing.dataset.lazyLoaded = '1';
            loaded[url] = true;
            resolve();
          });
          existing.addEventListener('error', function () {
            existing.dataset.lazyFailed = '1';
            delete inflight[url];
            if (existing.parentNode) existing.parentNode.removeChild(existing);
            reject(new Error('Failed to load ' + url));
          });
          return;
        }
      }
      const node = kind === 'css' ? document.createElement('link') : document.createElement('script');
      if (kind === 'css') {
        node.rel = 'stylesheet';
        node.href = url;
      } else {
        node.src = url;
        node.async = false;
      }
      if (/^https?:/i.test(url)) node.crossOrigin = 'anonymous';
      node.onload = function () {
        node.dataset.lazyLoaded = '1';
        loaded[url] = true;
        resolve();
      };
      node.onerror = function () {
        delete inflight[url];
        if (node.parentNode) node.parentNode.removeChild(node);
        reject(new Error('Failed to load ' + url));
      };
      (document.head || document.documentElement).appendChild(node);
    });
    inflight[url] = pending;
    pending.catch(function () { /* rejection is observed by the caller */ });
    return pending;
  }

  function loadScript(file) {
    return loadTag('js', assetUrl(file));
  }

  function loadCss(file) {
    return loadTag('css', assetUrl(file));
  }

  function loadScriptsInOrder(files) {
    return files.reduce(function (chain, file) {
      return chain.then(function () { return loadScript(file); });
    }, Promise.resolve());
  }

  /** Keep $ / jQuery from leaking after MathQuill boots. */
  function releaseJQuery() {
    if (root.jQuery && typeof root.jQuery.noConflict === 'function') {
      root.jQuery.noConflict(true);
    }
  }

  async function loadKatex() {
    if (typeof root.katex !== 'undefined' && root.katex && typeof root.katex.render === 'function') return;
    await Promise.all([loadCss(KATEX_CSS), loadScript(KATEX_JS)]);
  }

  async function loadMathQuill() {
    if (mathQuillDisabled) return;
    if (root.MathQuill && typeof root.MathQuill.getInterface === 'function') return;
    await loadScript('vendor/jquery.min.js');
    await Promise.all([
      loadCss('vendor/mathquill/mathquill.css'),
      loadScript('vendor/mathquill/mathquill.min.js')
    ]);
    releaseJQuery();
  }

  const FEATURES = {
    katex: { load: loadKatex },
    mathquill: { load: loadMathQuill },
    music: { scripts: ['music.js'] },
    tutor: { scripts: ['tutor-core.js', 'tutor.js'], needs: ['katex', 'mathquill'] },
    quiz: { scripts: [], needs: ['katex'] },
    calc: { scripts: ['skilltree-calc.js'], needs: ['mathquill', 'katex'] },
    code: { scripts: ['skilltree-code-runner.js'] },
    exam: { scripts: ['exam-runner.js', 'skilltree-exam.js'], needs: ['katex', 'mathquill'] },
    profile: { scripts: ['skilltree-profile.js'] },
    tour: { scripts: ['skilltree-tour.js'] },
    feedback: { scripts: ['skilltree-feedback.js'] },
    io: { scripts: ['skilltree-io.js'] },
    explainer: { scripts: ['explainer-md.js', 'skilltree-explainer.js'], needs: ['katex'] }
  };

  const FEATURE_EXPORTS = {
    music: [],
    tutor: [],
    calc: ['drawCalc', 'dropCalcFields', 'dropCalcFnFields', 'mountQuestionTools', 'quizSurface', 'renderCalcExprs', 'renderCalcRows', 'setCalcOpen', 'syncCalcWidthFromStore', 'tutorDashboard', 'tutorSnapshot', 'confetti'],
    code: ['registerRunner', 'getRunner', 'listRunners', 'disposeCodeRunner', 'runCodeQuestion', 'gradeCodeItems', 'mountCodeQuestion'],
    exam: ['bindExamGuards', 'examSnapshot', 'finishExam', 'installExamScope', 'installPracticeExams', 'installPracticeIndex', 'loadStoredExam', 'masterySnapshot', 'openExamReview', 'openExamSetup', 'renderExam', 'resetTimedExam', 'resumeSavedExam', 'resumeStoredExam', 'startCourseExam', 'startPracticeExam', 'syncExamCell', 'cancelExamLoad', 'applyLoadedExam', 'bindExamRemote', 'courseExamPools', 'beginNewExam'],
    profile: ['cleanProfileUrl', 'closeLeaderboard', 'closeProfilePage', 'createAgentCode', 'loadLeaderboard', 'loadOwnProfile', 'openRoutedProfile', 'refreshAccountNudge', 'refreshProfileStats', 'revokeAgentCode', 'saveProfile', 'skillsCompleted', 'syncEffortAttempt', 'syncLocalEffort', 'syncProfileLink', 'openProfileEditor'],
    tour: ['startTour', 'maybeAutoTour', 'finishTour', 'tourLayout'],
    feedback: ['openFeedback', 'submitFeedback', 'openContribute'],
    io: ['exportProgress', 'importFile', 'resetProgress'],
    explainer: ['openExplainer', 'renderExplainerVideo', 'mountExplainerVideo', 'tearDownExplainerVideo', 'openQueue', 'openHelp', 'fillExplainerBody']
  };

  function adoptExports(feature) {
    const names = FEATURE_EXPORTS[feature] || [];
    names.forEach(function (name) {
      if (typeof app[name] === 'function' && app[name] !== wrappers[name]) {
        impl[name] = app[name];
      }
      if (wrappers[name]) app[name] = wrappers[name];
    });
  }

  /**
   * Load a named feature once. Nested needs load first. A failed load is
   * forgotten so the next call retries from a clean tag.
   */
  function load(feature) {
    if (loaded['feature:' + feature]) return Promise.resolve();
    if (inflight['feature:' + feature]) return inflight['feature:' + feature];
    const spec = FEATURES[feature];
    if (!spec) return Promise.reject(new Error('Unknown lazy feature ' + feature));
    const pending = Promise.resolve()
      .then(function () {
        const needs = spec.needs || [];
        return needs.reduce(function (chain, name) {
          return chain.then(function () { return load(name); });
        }, Promise.resolve());
      })
      .then(function () {
        if (typeof spec.load === 'function') return spec.load();
        return loadScriptsInOrder(spec.scripts || []);
      })
      .then(function () {
        loaded['feature:' + feature] = true;
        adoptExports(feature);
        // Music starts from the gesture or Settings path after the gesture flag is set.
        if (feature === 'exam') {
          // The exam root used to exist from boot. Create it as soon as the module loads.
          if (typeof impl.bindExamGuards === 'function') impl.bindExamGuards();
          if (app._pendingPracticeIndex) {
            if (typeof impl.installPracticeIndex === 'function') impl.installPracticeIndex(app._pendingPracticeIndex);
            app._pendingPracticeIndex = null;
          }
        }
        if (feature === 'calc' && typeof impl.syncCalcWidthFromStore === 'function') {
          impl.syncCalcWidthFromStore();
        }
        if (feature === 'profile') {
          if (typeof impl.syncProfileLink === 'function') impl.syncProfileLink();
          if (typeof impl.refreshAccountNudge === 'function') impl.refreshAccountNudge();
          if (typeof impl.syncLocalEffort === 'function') impl.syncLocalEffort();
        }
      })
      .catch(function (err) {
        delete inflight['feature:' + feature];
        throw err;
      });
    inflight['feature:' + feature] = pending;
    pending.catch(function () {});
    return pending;
  }

  function wrap(feature, name, fallback) {
    const stub = function () {
      const args = arguments;
      if (typeof impl[name] === 'function') return impl[name].apply(app, args);
      return load(feature).then(function () {
        if (typeof impl[name] === 'function') return impl[name].apply(app, args);
        if (typeof fallback === 'function') return fallback.apply(app, args);
        return undefined;
      });
    };
    wrappers[name] = stub;
    app[name] = stub;
  }

  function questionsNeedCode(qs) {
    return !!(qs && qs.some(function (q) { return q && (q.type === 'code' || (q.q && q.q.type === 'code')); }));
  }

  /** Load KaTeX, MathQuill, and the calculator chrome a quiz surface needs. */
  async function ensureQuizRuntime(qs) {
    const mathQuillLoad = mathQuillDisabled
      ? Promise.resolve()
      : load('mathquill').catch(function () { mathQuillDisabled = true; });
    await Promise.all([load('katex'), mathQuillLoad]);
    await Promise.all([load('calc'), load('tutor')]);
    if (questionsNeedCode(qs)) await load('code');
  }

  function storedExamPresent() {
    try {
      const raw = localStorage.getItem(EXAM_KEY);
      return !!(raw && raw !== 'null');
    } catch (e) {
      return false;
    }
  }

  function keyUnlocksAudio(ev) {
    if (!ev || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    switch (ev.key) {
      case 'Shift':
      case 'Control':
      case 'Alt':
      case 'Meta':
      case 'CapsLock':
      case 'NumLock':
      case 'ScrollLock':
      case 'Escape':
      case 'Tab':
      case 'Fn':
      case 'FnLock':
      case 'Symbol':
      case 'SymbolLock':
      case 'Hyper':
      case 'Super':
        return false;
      default:
        return !!ev.key;
    }
  }

  /** First real gesture loads music.js, then spends that same gesture. */
  function armMusicGesture() {
    if (musicArmed || typeof document === 'undefined' || !document.addEventListener) return;
    musicArmed = true;
    const go = function (ev) {
      const t = ev && ev.target;
      if (t && t.closest && t.closest('.music-toggle')) return;
      if (ev && ev.type === 'keydown' && !keyUnlocksAudio(ev)) return;
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      musicArmed = false;
      /* Mouse pointerdown grants transient activation. pointerup does not
         renew it, so unlock the shared context on the gesture itself when
         sound is on. Quiz prime runs after the runtime await, and a later
         music start also resumes this context. Keep the music.js download
         plus graph build off the first pan frames. Muted sound skips the
         unlock so a first click does not open an unused AudioContext. */
      const soundOn = typeof app.soundPrefOn !== 'function' || app.soundPrefOn();
      if (soundOn && typeof app.ensureAudio === 'function') app.ensureAudio();
      const startMusic = function () {
        load('music').then(function () {
          if (root.SkillgroveMusic && typeof root.SkillgroveMusic.noteGesture === 'function') {
            root.SkillgroveMusic.noteGesture();
          }
          if (typeof app.installMusic === 'function') app.installMusic();
        }).catch(function () { armMusicGesture(); });
      };
      if (ev && ev.type === 'pointerdown') {
        let finished = false;
        const afterPointer = function () {
          if (finished) return;
          finished = true;
          document.removeEventListener('pointerup', afterPointer, true);
          document.removeEventListener('pointercancel', afterPointer, true);
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function () { requestAnimationFrame(startMusic); });
          } else {
            startMusic();
          }
        };
        document.addEventListener('pointerup', afterPointer, true);
        document.addEventListener('pointercancel', afterPointer, true);
        setTimeout(afterPointer, 8000);
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(startMusic);
      } else {
        startMusic();
      }
    };
    document.addEventListener('pointerdown', go, true);
    document.addEventListener('keydown', go, true);
  }

  function wireTutorButton() {
    const dash = document.getElementById('tutorDashBtn');
    if (!dash || dash.dataset.lazyWired) return;
    dash.dataset.lazyWired = '1';
    dash.addEventListener('click', function (ev) {
      if (root.ElytraTutor) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      load('tutor').then(function () {
        dash.click();
      }).catch(function () {
        if (typeof app.toast === 'function') app.toast('The tutor could not load.');
      });
    }, true);
  }

  function installPracticeIndexStub(listed) {
    app._pendingPracticeIndex = listed || {};
  }

  function installStubs() {
    if (typeof app.installPracticeIndex !== 'function') app.installPracticeIndex = installPracticeIndexStub;
    if (!app.calcState) {
      app.calcState = { open: false, rows: [''], rowColors: [0], exprs: [''], view: null, viewPinned: false, fitKey: null };
    }
    // Boot calls syncCalcWidthFromStore and may call drawCalc on resize.
    // Those stubs stay no-ops until a quiz actually loads the calculator.
    app.syncCalcWidthFromStore = function () {};
    app.drawCalc = function () {};
    app.quizSurface = function () { return app.quizEl; };
    app.mountQuestionTools = function () { return app.el ? app.el('div') : document.createElement('div'); };
    app.setCalcOpen = function () {};
    app.renderCalcRows = function () {};
    app.renderCalcExprs = function () {};
    app.dropCalcFields = function () {};
    app.dropCalcFnFields = function () {};
    app.syncProfileLink = function () {};
    app.cleanProfileUrl = function () {};
    app.refreshAccountNudge = function () {};
    app.syncLocalEffort = function () {};
    app.refreshProfileStats = function () {};
    app.skillsCompleted = function () {
      const map = app.progress && app.progress.skills;
      if (!map || typeof map !== 'object') return 0;
      let n = 0;
      for (const id in map) {
        const tier = map[id] && map[id].tier;
        if (typeof tier === 'number' && tier >= 4) n += 1;
      }
      return n;
    };

    [
      ['calc', 'tutorSnapshot'], ['calc', 'tutorDashboard'],
      ['exam', 'bindExamGuards'], ['exam', 'resumeSavedExam'], ['exam', 'startCourseExam'],
      ['exam', 'openExamSetup'], ['exam', 'renderExam'], ['exam', 'finishExam'],
      ['exam', 'resetTimedExam'], ['exam', 'resumeStoredExam'], ['exam', 'openExamReview'],
      ['exam', 'startPracticeExam'], ['exam', 'installExamScope'], ['exam', 'installPracticeExams'],
      ['exam', 'loadStoredExam'], ['exam', 'examSnapshot'], ['exam', 'masterySnapshot'],
      ['exam', 'syncExamCell'], ['exam', 'cancelExamLoad'], ['exam', 'applyLoadedExam'],
      ['exam', 'courseExamPools'], ['exam', 'beginNewExam'], ['exam', 'bindExamRemote'],
      ['profile', 'loadLeaderboard'], ['profile', 'openRoutedProfile'], ['profile', 'closeProfilePage'],
      ['profile', 'saveProfile'], ['profile', 'createAgentCode'], ['profile', 'revokeAgentCode'],
      ['profile', 'loadOwnProfile'], ['profile', 'syncEffortAttempt'],
      ['profile', 'closeLeaderboard'],
      ['profile', 'openProfileEditor'],
      ['tour', 'maybeAutoTour'], ['tour', 'startTour'], ['tour', 'finishTour'], ['tour', 'tourLayout'],
      ['feedback', 'openFeedback'], ['feedback', 'openContribute'], ['feedback', 'submitFeedback'],
      ['io', 'exportProgress'], ['io', 'importFile'], ['io', 'resetProgress'],
      ['explainer', 'openExplainer'], ['explainer', 'openQueue'], ['explainer', 'openHelp'],
      ['explainer', 'fillExplainerBody'],
      ['code', 'mountCodeQuestion'], ['code', 'runCodeQuestion'], ['code', 'gradeCodeItems'],
      ['code', 'disposeCodeRunner']
    ].forEach(function (row) { wrap(row[0], row[1], row[2]); });

    const realResume = wrappers.resumeSavedExam;
    app.resumeSavedExam = function () {
      if (!storedExamPresent()) return undefined;
      return realResume.apply(app, arguments);
    };
    wrappers.resumeSavedExam = app.resumeSavedExam;

    const realTour = wrappers.maybeAutoTour;
    app.maybeAutoTour = function () {
      if (root.__skillgroveSkipTour) return undefined;
      if (typeof app.profileStandalone === 'function' && app.profileStandalone()) return undefined;
      return realTour.apply(app, arguments);
    };
    wrappers.maybeAutoTour = app.maybeAutoTour;

    const realBind = wrappers.bindExamGuards;
    app.bindExamGuards = function () {
      if (!storedExamPresent()) return undefined;
      return realBind.apply(app, arguments);
    };
    wrappers.bindExamGuards = app.bindExamGuards;
  }

  function disableMathQuill() {
    mathQuillDisabled = true;
    try { root.MathQuill = undefined; } catch (e) { /* ignore */ }
  }

  /**
   * True when this visit already has a stored Supabase session, landed on an
   * OAuth callback, or opened a standalone profile page.
   */
  function storedSupabaseSession() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && /^sb-.*-auth-token$/.test(key) && localStorage.getItem(key)) return true;
      }
    } catch (e) { }
    return false;
  }

  /** Read a callback `type=` value from a hash or query blob. */
  function authTypeValue(blob) {
    const match = /(?:^|&)type=([^&]*)/.exec(blob);
    if (!match) return '';
    try { return decodeURIComponent(String(match[1] || '').replace(/\+/g, ' ')).toLowerCase(); }
    catch (e) { return String(match[1] || '').toLowerCase(); }
  }

  /** True only for Supabase auth callback types, not an unrelated `type=` query. */
  function realAuthType(blob) {
    const value = authTypeValue(blob);
    return value === 'signup' || value === 'invite' || value === 'magiclink'
      || value === 'recovery' || value === 'email_change' || value === 'email'
      || value === 'sms' || value === 'email_change_current' || value === 'email_change_new';
  }

  function oauthCallbackPresent() {
    const hash = String(root.location && root.location.hash || '').replace(/^#/, '');
    const query = String(root.location && root.location.search || '').replace(/^\?/, '');
    const blob = hash + '&' + query;
    return /(?:^|&)(access_token|refresh_token|provider_token|token_type|expires_in|expires_at|error|error_code|error_description|token_hash)=/.test(blob)
      || /(?:^|&)code=/.test(query)
      || realAuthType(blob);
  }

  function profileStandalonePage() {
    return !!(document.documentElement && document.documentElement.classList.contains('profile-standalone'));
  }

  function authNeededNow() {
    return storedSupabaseSession() || oauthCallbackPresent() || profileStandalonePage();
  }

  /** True when saved progress or scope needs migrate.js before the next paint. */
  function storedProgressPresent() {
    try {
      return !!(localStorage.getItem('skilltree.progress.v1') || localStorage.getItem('skilltree.planscope.v1'));
    } catch (e) {
      return false;
    }
  }

  function migrateNeededNow() {
    return authNeededNow() || storedProgressPresent();
  }

  let migrateReady = null;
  let supabaseReady = null;
  let authRuntimeReady = null;
  let anonymousBootWait = null;
  let anonymousBootRelease = null;
  let authEntryArmed = false;
  let progressNeedsMigrate = false;

  /** Load migrate.js once. Concurrent callers share the same promise. */
  function ensureMigrate() {
    if (root.SkillgroveMigrate) return Promise.resolve();
    if (migrateReady) return migrateReady;
    migrateReady = loadScript('migrate.js').catch(function (err) {
      migrateReady = null;
      throw err;
    });
    return migrateReady;
  }

  /** Load supabase.min.js once. Concurrent callers share the same promise. */
  function ensureSupabase() {
    if (root.supabase && typeof root.supabase.createClient === 'function') return Promise.resolve();
    if (supabaseReady) return supabaseReady;
    supabaseReady = loadScript('supabase.min.js').catch(function (err) {
      supabaseReady = null;
      throw err;
    });
    return supabaseReady;
  }

  /**
   * Load migrate.js and supabase.min.js, then leave SkillgroveAuth ready to init.
   * A failed load is forgotten so a later Sign In click can retry.
   */
  function ensureAuthRuntime() {
    if (authRuntimeReady) return authRuntimeReady;
    releaseAnonymousBootWait();
    authRuntimeReady = Promise.all([ensureMigrate(), ensureSupabase()]).then(function () {
      wrapAuthApi();
    }).catch(function (err) {
      authRuntimeReady = null;
      throw err;
    });
    return authRuntimeReady;
  }

  function releaseAnonymousBootWait() {
    if (typeof anonymousBootRelease === 'function') {
      const release = anonymousBootRelease;
      anonymousBootRelease = null;
      release();
    }
  }

  /**
   * After anonymous tour-ready, idle-load supabase.min.js and settle auth.
   * Sign In or another auth entry still loads it immediately.
   */
  function scheduleAnonymousSupabase() {
    if (authNeededNow()) return Promise.resolve();
    return new Promise(function (resolve) {
      const start = function () {
        ensureAuthRuntime().then(function () {
          if (root.SkillgroveAuth && typeof root.SkillgroveAuth.init === 'function') {
            return root.SkillgroveAuth.init();
          }
        }).catch(function () { }).then(resolve, resolve);
      };
      /* A timer, not requestIdleCallback: idle can fire between pan frames
         and the 218 KB vendor parse would land on the first interaction. */
      setTimeout(start, 4000);
    });
  }

  /**
   * Anonymous boots wait until two frames after tree-ready, then idle, before
   * downloading migrate.js and supabase.min.js. An auth click releases the wait.
   */
  function waitForAnonymousAuthBoot() {
    if (authNeededNow()) return Promise.resolve();
    if (anonymousBootWait) return anonymousBootWait;
    anonymousBootWait = new Promise(function (resolve) {
      anonymousBootRelease = resolve;
      const armIdle = function () {
        if (typeof root.requestIdleCallback === 'function') {
          root.requestIdleCallback(function () { releaseAnonymousBootWait(); }, { timeout: 800 });
        } else {
          setTimeout(releaseAnonymousBootWait, 1);
        }
      };
      if (typeof root.requestAnimationFrame === 'function') {
        root.requestAnimationFrame(function () {
          root.requestAnimationFrame(armIdle);
        });
      } else {
        setTimeout(armIdle, 0);
      }
      setTimeout(releaseAnonymousBootWait, 800);
    });
    return anonymousBootWait;
  }

  function authEntryTarget(node) {
    if (!node || !node.closest) return null;
    return node.closest('#btnSignIn, #profileSignIn, #btnProfile, #todoPlan, #authUI, #btnSignOut');
  }

  function armAuthEntryLoad() {
    if (authEntryArmed || typeof document === 'undefined' || !document.addEventListener) return;
    authEntryArmed = true;
    const kick = function (ev) {
      const hit = authEntryTarget(ev && ev.target);
      if (!hit) return;
      ensureAuthRuntime().then(function () {
        if (root.SkillgroveAuth && typeof root.SkillgroveAuth.init === 'function') {
          return root.SkillgroveAuth.init();
        }
      }).catch(function () { });
      if (hit.id === 'todoPlan') ensureMigrate().catch(function () { });
    };
    document.addEventListener('click', kick, true);
    document.addEventListener('pointerdown', kick, true);
  }

  function wrapAuthApi() {
    const auth = root.SkillgroveAuth;
    if (!auth || auth._lazyWrapped) return;
    auth._lazyWrapped = true;
    const realInit = auth.init;
    const realOpen = auth.openSignIn;
    const realClient = auth.client;
    auth.init = function () {
      if (!authNeededNow() && !(root.supabase && typeof root.supabase.createClient === 'function')) {
        return Promise.resolve(realInit());
      }
      return ensureAuthRuntime().then(function () { return realInit(); });
    };
    auth.openSignIn = function () {
      return ensureAuthRuntime().then(function () { return realInit(); }).then(function () {
        return realOpen();
      }).catch(function () {
        if (typeof app.toast === 'function') app.toast('Sign in could not load.');
      });
    };
    auth.client = function () {
      if (!root.supabase) return null;
      return realClient();
    };
  }

  function wrapPlanOpen() {
    if (typeof app.openPlan !== 'function' || app.openPlan._lazyMigrate) return;
    const real = app.openPlan;
    const wrapped = function () {
      const args = arguments;
      if (root.SkillgroveMigrate) return real.apply(app, args);
      return ensureMigrate().then(function () { return real.apply(app, args); });
    };
    wrapped._lazyMigrate = true;
    app.openPlan = wrapped;
  }

  function wrapTelemetryFlush() {
    const tel = root.SkillgroveTelemetry;
    if (!tel || tel._lazyWrapped || typeof tel.flush !== 'function') return;
    tel._lazyWrapped = true;
    const realFlush = tel.flush;
    tel.flush = function () {
      const args = arguments;
      const self = this;
      if (!authNeededNow()) return realFlush.apply(self, args);
      return ensureAuthRuntime().then(function () {
        return realFlush.apply(self, args);
      }, function () {
        return realFlush.apply(self, args);
      });
    };
  }

  /** Remember that progress loaded before migrate.js, so boot can reapply it. */
  function noteProgressNeedsMigrate() {
    progressNeedsMigrate = !root.SkillgroveMigrate;
  }

  function progressNeedsMigrateReload() {
    return progressNeedsMigrate && !!root.SkillgroveMigrate;
  }

  function clearProgressNeedsMigrate() {
    progressNeedsMigrate = false;
  }

  installStubs();
  wrapAuthApi();
  wrapPlanOpen();
  armAuthEntryLoad();
  if (authNeededNow()) {
    ensureAuthRuntime().catch(function () { });
  } else if (storedProgressPresent()) {
    /* Returning anonymous learners need migrate.js before progress is read.
       Start that download as soon as this loader runs; parse already began it. */
    ensureMigrate().catch(function () { });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      wireTutorButton();
      armMusicGesture();
      wrapTelemetryFlush();
    });
  } else {
    wireTutorButton();
    armMusicGesture();
    wrapTelemetryFlush();
  }

  root.SkillgroveLazy = {
    load: load,
    loadScript: loadScript,
    loadCss: loadCss,
    ensureQuizRuntime: ensureQuizRuntime,
    disableMathQuill: disableMathQuill,
    assetUrl: assetUrl,
    loaded: function (feature) { return !!loaded['feature:' + feature]; },
    authNeededNow: authNeededNow,
    migrateNeededNow: migrateNeededNow,
    ensureMigrate: ensureMigrate,
    ensureSupabase: ensureSupabase,
    ensureAuthRuntime: ensureAuthRuntime,
    waitForAnonymousAuthBoot: waitForAnonymousAuthBoot,
    noteProgressNeedsMigrate: noteProgressNeedsMigrate,
    progressNeedsMigrateReload: progressNeedsMigrateReload,
    clearProgressNeedsMigrate: clearProgressNeedsMigrate,
    wrapTelemetryFlush: wrapTelemetryFlush,
    scheduleAnonymousSupabase: scheduleAnonymousSupabase
  };
  app.ensureQuizRuntime = ensureQuizRuntime;
});
