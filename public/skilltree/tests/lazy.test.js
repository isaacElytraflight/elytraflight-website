/**
 * Lazy boot: vendor math, tutor, exam, calculator, music, and the code
 * runner stay off the first tree paint, then load from the real UI trigger.
 * Loaded by test.js. ctx is the shared harness.
 */

const LAZY_URL = /(?:jquery\.min\.js|mathquill\.min\.js|mathquill\.css|katex\.min\.(?:js|css)|tutor-core\.js|tutor\.js|exam-runner\.js|skilltree-exam\.js|skilltree-calc\.js|music\.js|skilltree-code-runner\.js|skilltree-profile\.js|skilltree-tour\.js|skilltree-feedback\.js|skilltree-io\.js|explainer-md\.js|skilltree-explainer\.js|leaflet\.(?:js|css)|land-110m\.json)/;

function trackRequests(p) {
  const urls = [];
  p.on('request', req => { urls.push(req.url()); });
  return urls;
}

function matching(urls, pattern) {
  return urls.filter(url => pattern.test(url));
}

async function boot(ctx) {
  const {
    assert,
    newPage,
    waitForAppReady,
    openSkill,
    test,
    BASE_URL,
    store,
    T,
    now,
    DAY,
    flushMeasure,
  } = ctx;

  async function waitForTreeReady(p) {
    await p.waitForFunction(() => {
      const overlay = document.getElementById('loadingOverlay');
      if (overlay && overlay.isConnected) return false;
      return window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0;
    }, { timeout: 20000 });
  }

  function authAssetHits(urls) {
    return urls.filter(url => /supabase\.min\.js|\/migrate\.js/.test(url));
  }

  await test('lazy modules stay off the first tree paint', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => {
      const overlay = document.getElementById('loadingOverlay');
      if (overlay && overlay.isConnected) return false;
      return window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0;
    }, { timeout: 20000 });
    const early = await p.evaluate((pattern) => {
      const re = new RegExp(pattern);
      return performance.getEntriesByType('resource').map(entry => entry.name).filter(url => re.test(url));
    }, LAZY_URL.source);
    assert.deepStrictEqual(early, [], 'lazy assets requested before tree-ready: ' + early.join(', '));
    const catalog = urls.filter(url => /manifest\.json|tree-shape\.json|skills\.[^/?]+\.json|collections\.[^/?]+\.json|\/skills\.json|\/collections\.json/.test(url));
    const counts = {};
    catalog.forEach(url => {
      const key = url.replace(/\?.*$/, '').split('/').pop();
      counts[key] = (counts[key] || 0) + 1;
    });
    Object.keys(counts).forEach(key => {
      assert.strictEqual(counts[key], 1, key + ' fetched ' + counts[key] + ' times');
    });
    await p._ctx.close();
  });

  await test('tutor button loads tutor scripts once and opens the panel', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.click('#tutorDashBtn');
    await p.waitForFunction(() => window.ElytraTutor && document.getElementById('tutorPanel'), { timeout: 10000 });
    const tutorHits = matching(urls, /tutor-core\.js|\/tutor\.js/);
    const core = tutorHits.filter(url => url.includes('tutor-core.js'));
    const ui = tutorHits.filter(url => /\/tutor\.js/.test(url));
    assert.strictEqual(core.length, 1, 'tutor-core requests: ' + core.length);
    assert.strictEqual(ui.length, 1, 'tutor.js requests: ' + ui.length);
    await p._ctx.close();
  });

  await test('opening a quiz loads calculator chrome and math assets', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await waitForAppReady(p);
    await p.evaluate(() => window.__skillgrove.qa.startQuiz('fix-c01', 1, 'practice', [{
      id: 'lazy-mc',
      round: 1,
      type: 'mc',
      prompt: 'Pick one.',
      options: ['a', 'b', 'c', 'd'],
      correct_index: 0
    }]));
    await p.waitForSelector('#quiz.open', { timeout: 10000 });
    assert.ok(matching(urls, /skilltree-calc\.js/).length >= 1, 'calculator script should load with the quiz');
    assert.ok(matching(urls, /katex\.min\.js/).length >= 1, 'KaTeX should load with the quiz');
    await p._ctx.close();
  });

  await test('a code question loads the code runner only when that question opens', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await waitForAppReady(p);
    assert.strictEqual(matching(urls, /skilltree-code-runner\.js/).length, 0);
    await p.evaluate(() => window.__skillgrove.qa.startQuiz('bode', 1, 'practice', [{
      id: 'lazy-code',
      round: 1,
      type: 'code',
      prompt: 'Write add.',
      language: 'python',
      starter_code: 'def add(a, b):\n    pass\n',
      tests: [{ name: 'adds', code: 'assert add(2, 3) == 5' }]
    }]));
    await p.waitForSelector('#codeEditor', { timeout: 10000 });
    assert.strictEqual(matching(urls, /skilltree-code-runner\.js/).length, 1);
    await p._ctx.close();
  });

  await test('the first music gesture loads music.js and a failed lazy tag can retry', async () => {
    const p = await newPage();
    await waitForAppReady(p);
    await p.keyboard.press('End');
    await p.waitForFunction(() => window.SkillgroveMusic, { timeout: 8000 });
    const missing = [];
    p.on('request', req => { if (req.url().includes('missing-lazy-asset.js')) missing.push(req.url()); });
    const retry = await p.evaluate(async () => {
      const first = window.SkillgroveLazy.loadScript('missing-lazy-asset.js').then(() => 'ok', () => 'fail');
      const second = window.SkillgroveLazy.loadScript('missing-lazy-asset.js').then(() => 'ok', () => 'fail');
      const results = await Promise.all([first, second]);
      const leftover = document.querySelector('script[src*="missing-lazy-asset.js"]');
      const again = await window.SkillgroveLazy.loadScript('missing-lazy-asset.js').then(() => 'ok', () => 'fail');
      return { results, leftover: !!leftover, again };
    });
    assert.deepStrictEqual(retry.results, ['fail', 'fail']);
    assert.strictEqual(retry.leftover, false, 'failed script tag should be removed');
    assert.strictEqual(retry.again, 'fail');
    assert.strictEqual(missing.length, 2, 'concurrent failure shares one request, and retry fetches again');
    await p._ctx.close();
  });

  await test('a failed music load can retry on the next gesture', async () => {
    const p = await newPage();
    await waitForAppReady(p);
    await p.evaluate(() => {
      const head = document.head;
      const append = head.appendChild.bind(head);
      window.__restoreAppend = () => { head.appendChild = append; };
      head.appendChild = function (node) {
        if (node && node.tagName === 'SCRIPT' && String(node.src || '').includes('music.js')) {
          node.src = 'missing-music.js';
          window.__restoreAppend();
        }
        return append(node);
      };
    });
    await p.keyboard.press('End');
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.strictEqual(await p.evaluate(() => !!window.SkillgroveMusic), false);
    await p.keyboard.press('End');
    await p.waitForFunction(() => window.SkillgroveMusic, { timeout: 8000 });
    await p._ctx.close();
  });

  await test('a second quiz start during the runtime load does not open twice', async () => {
    const p = await newPage();
    await waitForAppReady(p);
    await openSkill(p, 'bode');
    const report = await p.evaluate(async () => {
      const app = window.SkillgroveApp;
      const real = app.ensureQuizRuntime;
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      let calls = 0;
      app.ensureQuizRuntime = function () {
        calls += 1;
        return gate.then(() => real());
      };
      const first = app.doStartQuiz('bode', 1, 'practice');
      const second = app.doStartQuiz('bode', 1, 'practice');
      release();
      await Promise.all([first, second]);
      return {
        calls: calls,
        open: document.getElementById('quiz').classList.contains('open'),
        epoch: app.quizEpoch
      };
    });
    assert.strictEqual(report.calls, 1, 'the second start should wait out the first runtime load');
    assert.strictEqual(report.open, true);
    assert.strictEqual(report.epoch, 1);
    await p._ctx.close();
  });

  await test('ginkgo scripts execute in template order', async () => {
    const names = [
      'ginkgo-override.js',
      'ginkgo-icons.js',
      'ginkgo-render-layout.js',
      'ginkgo-render-draw.js',
      'ginkgo-render-labels.js',
      'ginkgo-render-decor.js',
      'ginkgo-render-snap.js',
      'ginkgo-render.js',
      'ginkgo-scale.js',
      'ginkgo-live-core.js',
      'ginkgo-live-camera.js',
      'ginkgo-live-snap.js',
      'ginkgo-live-input.js',
      'ginkgo-live.js'
    ];
    const p = await newPage(null, { virtual: true, realTree: true });
    await p.evaluateOnNewDocument((scriptNames) => {
      window.__ginkgoExecOrder = [];
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (!node || node.tagName !== 'SCRIPT') continue;
            const src = node.getAttribute('src') || '';
            const file = scriptNames.find((name) => src.indexOf(name) !== -1);
            if (file) window.__ginkgoExecOrder.push(file);
          }
        }
      });
      observer.observe(document, { childList: true, subtree: true });
    }, names);
    const requested = [];
    p.on('request', (req) => {
      const url = req.url();
      const hit = names.find((name) => url.indexOf(name) !== -1);
      if (hit) requested.push(hit);
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoScale);
    const report = await p.evaluate((scriptNames) => {
      const resources = performance.getEntriesByType('resource').filter((item) =>
        scriptNames.some((name) => item.name.indexOf(name) !== -1)
      );
      const starts = resources.map((item) => item.startTime);
      const preloads = Array.from(document.querySelectorAll('link[rel="preload"][as="script"]'))
        .map((node) => node.getAttribute('href') || '');
      const scripts = Array.from(document.scripts)
        .map((node) => node.getAttribute('src') || '')
        .filter((src) => scriptNames.some((name) => src.indexOf(name) !== -1));
      return {
        execOrder: window.__ginkgoExecOrder || [],
        scriptCount: resources.length,
        startSpanMs: starts.length ? Math.max.apply(null, starts) - Math.min.apply(null, starts) : 0,
        preloadCount: preloads.length,
        preloadHrefs: preloads,
        scriptSrcs: scripts
      };
    }, names);
    const uniqueRequested = Array.from(new Set(requested));
    report.requestCount = requested.length;
    report.uniqueRequestCount = uniqueRequested.length;
    assert.deepStrictEqual(report.execOrder, names, 'ginkgo scripts execute in template order');
    assert.strictEqual(report.scriptCount, names.length, 'every ginkgo script is requested');
    assert.strictEqual(report.uniqueRequestCount, names.length, 'every ginkgo script starts one download');
    assert.strictEqual(report.requestCount, names.length, 'preload reuse does not start a second download');
    assert.strictEqual(report.preloadCount, names.length, 'every ginkgo script is preloaded');
    names.forEach((name, index) => {
      assert.ok(report.preloadHrefs[index] && report.preloadHrefs[index].indexOf(name) !== -1, 'preload href matches ' + name);
      assert.strictEqual(report.preloadHrefs[index], report.scriptSrcs[index], 'preload href matches later script src for ' + name);
    });
    /* Sequential inserts wait for each load, so 14 local round-trips spread
       starts far apart. Preload starts the whole set together. */
    assert.ok(report.startSpanMs < 50, 'ginkgo scripts download in parallel ' + JSON.stringify(report));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const again = await p.evaluate(() => !!(window.GinkgoRender && window.GinkgoScale && window.GinkgoLive.stats().leaves > 8));
    assert.strictEqual(again, true, 'a second boot still loads the ginkgo modules in order');
    await p._ctx.close();
  });

  await test('anonymous boot keeps supabase and migrate off the pre-tree-ready path', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await p.evaluateOnNewDocument(() => {
      window.__treeReadyAuthAssets = null;
      const snap = () => {
        const overlay = document.getElementById('loadingOverlay');
        const leaves = window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0;
        if ((!overlay || !overlay.isConnected) && leaves) {
          window.__treeReadyAuthAssets = performance.getEntriesByType('resource').map(entry => entry.name)
            .filter(url => /supabase\.min\.js|\/migrate\.js/.test(url));
          return;
        }
        requestAnimationFrame(snap);
      };
      requestAnimationFrame(snap);
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    const early = await p.evaluate(() => window.__treeReadyAuthAssets);
    assert.deepStrictEqual(early, [], 'auth assets requested before tree-ready: ' + (early || []).join(', '));
    await p.waitForSelector('#btnSignIn', { timeout: 5000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.SkillgroveMigrate && window.SkillgroveAuth && window.SkillgroveAuth.authResolved(), { timeout: 10000 });
    assert.ok(authAssetHits(urls).some(url => url.includes('migrate.js')), 'idle boot loads migrate.js after tree-ready');
    await p.waitForFunction(() => window.supabase, { timeout: 10000 });
    assert.ok(authAssetHits(urls).some(url => url.includes('supabase.min.js')), 'idle boot loads supabase.min.js after tree-ready');
    await p.evaluate(() => window.SkillgroveAuth.openSignIn());
    await p.waitForFunction(() => window.supabase && document.getElementById('authEmail'), { timeout: 10000 });
    const supabaseOnce = urls.filter(url => url.includes('supabase.min.js'));
    await p.evaluate(() => window.SkillgroveLazy.ensureAuthRuntime());
    await p.evaluate(() => window.SkillgroveLazy.ensureAuthRuntime());
    const supabaseAfter = urls.filter(url => url.includes('supabase.min.js'));
    assert.strictEqual(supabaseAfter.length, supabaseOnce.length, 'a second auth runtime call does not download supabase again');
    const listenersBefore = await p.evaluate(() => (window.__authListeners || []).length);
    await p.evaluate(() => window.SkillgroveAuth.init());
    await p.evaluate(() => window.SkillgroveAuth.init());
    const listenersAfter = await p.evaluate(() => (window.__authListeners || []).length);
    assert.strictEqual(listenersAfter, listenersBefore, 'a second auth init does not subscribe again');
    assert.ok(listenersAfter > 0, 'auth listeners are installed once supabase is loaded');
    await p._ctx.close();
  });

  await test('Sign In, stored session, and OAuth callback load auth on demand', async () => {
    const signIn = await newPage();
    const signInUrls = trackRequests(signIn);
    await signIn.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(signIn);
    assert.deepStrictEqual(authAssetHits(signInUrls), [], 'anonymous tree-ready still has no auth download');
    await signIn.evaluate(() => window.SkillgroveAuth.openSignIn());
    await signIn.waitForFunction(() => window.supabase && document.getElementById('authEmail'), { timeout: 10000 });
    assert.ok(authAssetHits(signInUrls).some(url => url.includes('supabase.min.js')), 'Sign In loads supabase.min.js');
    assert.ok(await signIn.$('#btnGoogleSignIn'), 'Sign In modal renders after the on-demand load');
    await signIn._ctx.close();

    const sessionPage = await newPage();
    await sessionPage.evaluate(() => {
      localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 'stored-session', token_type: 'bearer' }));
    });
    const sessionUrls = trackRequests(sessionPage);
    await sessionPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(sessionPage);
    assert.ok(authAssetHits(sessionUrls).some(url => url.includes('supabase.min.js')), 'stored session loads supabase before tree-ready');
    assert.ok(authAssetHits(sessionUrls).some(url => url.includes('migrate.js')), 'stored session loads migrate before tree-ready');
    await waitForAppReady(sessionPage);
    await sessionPage.waitForFunction(() => window.SkillgroveAuth && window.SkillgroveAuth.authResolved(), { timeout: 10000 });
    await sessionPage._ctx.close();

    const oauth = await newPage();
    const oauthUrls = trackRequests(oauth);
    await oauth.goto('about:blank');
    await oauth.goto(BASE_URL + '#access_token=callback-token&token_type=bearer', { waitUntil: 'domcontentloaded' });
    await waitForTreeReady(oauth);
    assert.ok(authAssetHits(oauthUrls).some(url => url.includes('supabase.min.js')), 'hash access_token loads supabase before tree-ready');
    await oauth.goto('about:blank');
    await oauth.goto(BASE_URL + '?code=pkce-code', { waitUntil: 'domcontentloaded' });
    await waitForTreeReady(oauth);
    assert.ok(oauthUrls.some(url => url.includes('supabase.min.js')), 'query code loads supabase');
    await waitForAppReady(oauth);
    await oauth.waitForFunction(() => window.SkillgroveAuth && window.SkillgroveAuth.authResolved(), { timeout: 10000 });
    await oauth._ctx.close();
  });

  await test('analytics and migration still work after deferred auth loads', async () => {
    const p = await newPage(T({
      saturation: { tier: 2, lastPracticed: now - 5 * DAY, history: [{ t: now - 5 * DAY, round: 2, correct: 2, total: 3, passed: true }] }
    }));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    const earlyFlush = await p.evaluate(async () => {
      try {
        if (window.SkillgroveTelemetry && window.SkillgroveTelemetry.flush) {
          await window.SkillgroveTelemetry.flush();
        }
        return { threw: false, supabase: !!window.supabase };
      } catch (e) {
        return { threw: true, message: String(e && e.message || e) };
      }
    });
    assert.strictEqual(earlyFlush.threw, false, 'early analytics flush does not throw: ' + (earlyFlush.message || ''));
    await waitForAppReady(p);
    await p.waitForFunction(() => window.SkillgroveMigrate, { timeout: 10000 });
    await p.waitForFunction(() => window.supabase, { timeout: 10000 });
    const saved = await store(p);
    assert.strictEqual(saved.skills.saturation, undefined, 'retired progress migrates once migrate.js loads');
    assert.ok(saved.skills['square-law'] && saved.skills['square-law'].tier === 2, 'survivor keeps the retired tier');
    await flushMeasure(p);
    await p.evaluate(() => window.SkillgroveLazy.ensureAuthRuntime());
    const merged = await p.evaluate(() => {
      const merge = window.SkillgroveAuth.mergeProgress;
      return typeof merge === 'function' && !!window.SkillgroveMigrate.combineMigratedProgress && !!window.supabase;
    });
    assert.strictEqual(merged, true, 'auth merge helpers work after the deferred load');
    await p._ctx.close();
  });

  await test('anonymous saved progress migrates university and scope before tree-ready', async () => {
    const p = await newPage();
    await waitForAppReady(p);
    const boxId = await p.evaluate(() => window.__skillgrove.collections.data().boxes[0].id);
    await p.evaluate((id) => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1,
        university: 'Berkeley',
        scope: { v: 2, boxes: [id] },
        skills: { bode: { tier: 2, lastPracticed: 10, history: [] } }
      }));
      localStorage.setItem('skilltree.planscope.v1', JSON.stringify({ v: 2, boxes: [id] }));
    }, boxId);
    await p.evaluateOnNewDocument(() => {
      window.__treeReadyAuthAssets = null;
      const snap = () => {
        const overlay = document.getElementById('loadingOverlay');
        const leaves = window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0;
        if ((!overlay || !overlay.isConnected) && leaves) {
          window.__treeReadyAuthAssets = performance.getEntriesByType('resource').map(entry => entry.name)
            .filter(url => /supabase\.min\.js|\/migrate\.js/.test(url));
          return;
        }
        requestAnimationFrame(snap);
      };
      requestAnimationFrame(snap);
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    const earlyAssets = await p.evaluate(() => window.__treeReadyAuthAssets);
    assert.ok((earlyAssets || []).some(url => url.includes('migrate.js')), 'saved anonymous progress loads migrate.js before tree-ready');
    assert.ok(!(earlyAssets || []).some(url => url.includes('supabase.min.js')), 'saved anonymous progress still keeps supabase off tree-ready: ' + (earlyAssets || []).join(', '));
    const earlyProgress = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    assert.strictEqual(earlyProgress.university, 'Berkeley', 'tree-ready keeps a stored university after migrate.js');
    const selected = await p.evaluate(() => window.__skillgrove.collections.selected());
    assert.deepStrictEqual(selected, [boxId], 'saved scope is restored at tree-ready');
    await p._ctx.close();
  });

  await test('legacy planscope and progress scopes restore at tree-ready', async () => {
    async function bootWithStorage(seed) {
      const p = await newPage();
      await p.evaluate(seed);
      await p.reload({ waitUntil: 'domcontentloaded' });
      await waitForTreeReady(p);
      return p;
    }
    function scopeState() {
      return {
        selected: window.__skillgrove.collections.selected(),
        planscope: localStorage.getItem('skilltree.planscope.v1'),
        progress: localStorage.getItem('skilltree.progress.v1'),
        migrate: !!window.SkillgroveMigrate,
        supabase: !!window.supabase
      };
    }

    const onlyMirror = await bootWithStorage(() => {
      localStorage.setItem('skilltree.planscope.v1', JSON.stringify(['ee105-ucb', 'ee105-ch1']));
    });
    const onlyMirrorState = await onlyMirror.evaluate(scopeState);
    assert.strictEqual(onlyMirrorState.migrate, true, 'legacy planscope loads migrate.js before tree-ready');
    assert.strictEqual(onlyMirrorState.supabase, false, 'legacy planscope does not load supabase before tree-ready');
    assert.deepStrictEqual(onlyMirrorState.selected, ['ee105-ucb', 'ee105-ch1'], 'legacy planscope array restores at tree-ready');
    assert.notStrictEqual(onlyMirrorState.planscope, JSON.stringify({ v: 2, boxes: [] }), 'legacy planscope is not wiped to an empty scope');
    await onlyMirror._ctx.close();

    const progressNoScope = await bootWithStorage(() => {
      localStorage.setItem('skilltree.planscope.v1', JSON.stringify(['ee105-ucb', 'ee105-ch1']));
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1,
        skills: { bode: { tier: 2, lastPracticed: 10, history: [] } }
      }));
    });
    const progressNoScopeState = await progressNoScope.evaluate(scopeState);
    assert.deepStrictEqual(progressNoScopeState.selected, ['ee105-ucb', 'ee105-ch1'], 'planscope restores when progress has no scope of its own');
    const progressScope = JSON.parse(progressNoScopeState.progress).scope;
    assert.ok(progressScope && Array.isArray(progressScope.boxes) && progressScope.boxes.length === 2, 'progress scope is not overwritten with an empty selection');
    await progressNoScope._ctx.close();

    const progressArray = await bootWithStorage(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1,
        scope: ['ee105-ucb', 'ee105-ch1'],
        skills: { bode: { tier: 1, lastPracticed: 10, history: [] } }
      }));
    });
    const progressArrayState = await progressArray.evaluate(scopeState);
    assert.deepStrictEqual(progressArrayState.selected, ['ee105-ucb', 'ee105-ch1'], 'legacy progress.scope array restores at tree-ready');
    await progressArray._ctx.close();

    const boxesOnly = await bootWithStorage(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1,
        scope: { boxes: ['ee105-ucb', 'ee105-ch1'] },
        skills: { bode: { tier: 1, lastPracticed: 10, history: [] } }
      }));
    });
    const boxesOnlyState = await boxesOnly.evaluate(scopeState);
    assert.deepStrictEqual(boxesOnlyState.selected, ['ee105-ucb', 'ee105-ch1'], 'a boxes object without v:2 restores at tree-ready');
    await boxesOnly._ctx.close();
  });

  await test('retired saturation ids migrate before tree-ready', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1,
        skills: { saturation: { tier: 2, lastPracticed: 10, history: [] } },
        todo: [{ type: 'skill', id: 'saturation' }]
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    assert.strictEqual(saved.skills.saturation, undefined, 'saturation is already rewritten at tree-ready');
    assert.ok(saved.skills['square-law'] && saved.skills['square-law'].tier === 2, 'square-law keeps the retired tier at tree-ready');
    assert.strictEqual((saved.todo || []).some(item => item.id === 'saturation'), false, 'todo saturation is rewritten at tree-ready');
    assert.ok((saved.todo || []).some(item => item.id === 'square-law'), 'todo survivor is present at tree-ready');
    await p._ctx.close();
  });

  await test('unrelated type query does not eager-load auth scripts', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await p.goto('about:blank');
    await p.goto(BASE_URL + '?type=foo', { waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    assert.deepStrictEqual(authAssetHits(urls), [], '?type=foo does not load supabase or migrate before tree-ready');
    await p.goto('about:blank');
    urls.length = 0;
    await p.goto(BASE_URL + '?type=magiclink', { waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    assert.ok(authAssetHits(urls).some(url => url.includes('supabase.min.js')), 'type=magiclink loads supabase during parse');
    assert.ok(authAssetHits(urls).some(url => url.includes('migrate.js')), 'type=magiclink loads migrate during parse');
    await p._ctx.close();
  });

  await test('settings map loads Leaflet and land only after Settings opens', async () => {
    const p = await newPage();
    const urls = trackRequests(p);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForTreeReady(p);
    const before = matching(urls, /leaflet\.(?:js|css)|land-110m\.json/);
    assert.deepStrictEqual(before, [], 'map assets requested before Settings: ' + before.join(', '));
    const early = await p.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name).filter(url => /leaflet\.(?:js|css)|land-110m\.json/.test(url)));
    assert.deepStrictEqual(early, [], 'map assets on the boot timeline: ' + early.join(', '));
    await p.click('#settingsBtn');
    await p.waitForSelector('#settingsMap[data-map-ready="leaflet"]', { timeout: 10000 });
    const after = matching(urls, /leaflet\.(?:js|css)|land-110m\.json/);
    assert.ok(after.some(url => url.includes('leaflet.js')), 'leaflet.js loads on first Settings open');
    assert.ok(after.some(url => url.includes('leaflet.css')), 'leaflet.css loads on first Settings open');
    assert.ok(after.some(url => url.includes('land-110m.json')), 'land-110m.json loads on first Settings open');
    const thirdParty = urls.filter(url => /^https?:/i.test(url) && !url.startsWith(BASE_URL.replace(/\/skilltree\/?$/, '')) && /leaflet|land-110m|tile|openstreetmap|unpkg|jsdelivr|naturalearth/i.test(url));
    assert.deepStrictEqual(thirdParty, [], 'map must not request third-party tiles or CDNs: ' + thirdParty.join(', '));
    const continents = await p.evaluate(() => {
      const land = document.querySelector('#settingsMap .leaflet-overlay-pane path, #settingsMap svg path');
      return {
        ready: document.getElementById('settingsMap').getAttribute('data-map-ready'),
        paths: document.querySelectorAll('#settingsMap .leaflet-overlay-pane path').length,
        d: land ? (land.getAttribute('d') || '').length : 0
      };
    });
    assert.strictEqual(continents.ready, 'leaflet');
    assert.ok(continents.paths >= 1 && continents.d > 1000, JSON.stringify(continents));
    await p.click('#settingsClose');
    await p.click('#settingsBtn');
    await p.waitForSelector('#settingsMap[data-map-ready="leaflet"]', { timeout: 10000 });
    const again = matching(urls, /leaflet\.js|land-110m\.json/);
    assert.strictEqual(again.filter(url => url.includes('leaflet.js')).length, 1, 'Leaflet JS stays cached across reopen');
    assert.strictEqual(again.filter(url => url.includes('land-110m.json')).length, 1, 'land data stays cached across reopen');
    await p._ctx.close();
  });
}

module.exports = { boot };
