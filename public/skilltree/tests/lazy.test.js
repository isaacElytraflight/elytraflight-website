/**
 * Lazy boot: vendor math, tutor, exam, calculator, music, and the code
 * runner stay off the first tree paint, then load from the real UI trigger.
 * Loaded by test.js. ctx is the shared harness.
 */

const LAZY_URL = /(?:jquery\.min\.js|mathquill\.min\.js|mathquill\.css|katex\.min\.(?:js|css)|tutor-core\.js|tutor\.js|exam-runner\.js|skilltree-exam\.js|skilltree-calc\.js|music\.js|skilltree-code-runner\.js|skilltree-profile\.js|skilltree-tour\.js|skilltree-feedback\.js|skilltree-io\.js|explainer-md\.js|skilltree-explainer\.js)/;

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
  } = ctx;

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
}

module.exports = { boot };
