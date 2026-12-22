/**
 * Ginkgo leaf stage: shape maps, sparkle loop, scaled hits, and legacy preview.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { editorHelpers } = require('./ginkgo-editor-helpers');

async function leafStage(ctx) {
  const {
    fs,
    path,
    assert,
    BASE_URL,
    errs,
    test,
    browser,
  } = ctx;
  const {
    openGinkgoEditor,
    loadEditorShape,
    smallGinkgoShape,
    labelClientPoint,
    dragLabelBy,
    editorLabel,
    coursesOn,
    setGinkgoLeafScale,
  } = editorHelpers(ctx);

  await test('ginkgo leaf stage maps shapes', async () => {
    const p = await openGinkgoEditor();
    const mapped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const names = ['unpracticed', 'not-ready', 'ready', 'practiced', 'level1', 'level2', 'green', 'mastered', 'gold', 'soon', 'pending', 'coming-soon'];
      const rows = {};
      names.forEach(name => {
        const geom = R.stageGeometry(name);
        rows[name] = {
          key: geom.key,
          art: geom.art,
          symbol: geom.symbol,
          hit: geom.hit,
          fill: geom.fill || '',
          floatSparkle: !!geom.floatSparkle,
          staticSparkle: !!geom.staticSparkle,
          glow: !!geom.glow,
          w: geom.bounds.w,
          legacy: !!geom.legacyRadius
        };
      });
      const demoA = R.demoStage('function-families');
      const demoB = R.demoStage('function-families');
      const limits = R.STYLE_LIMITS.tree_size;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      const chapters = editor.chapters();
      const shoot = shape.shoots[0];
      const count = (chapters[shoot.course] || []).reduce((sum, chapter) => sum + ((chapter.skills || []).length), 0);
      const states = {};
      states[shoot.id] = Array(count).fill('soon');
      const laid = R.layout(shape, chapters, { states: states });
      const soonLeaf = laid.shoots.find(row => row.id === shoot.id).leaves[0];
      const fanLeaf = laid.shoots.find(row => row.id !== shoot.id && (row.leaves || []).length).leaves[0];
      return {
        rows,
        demoA,
        demoB,
        demoKnown: ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'].indexOf(demoA) >= 0,
        buckets: {
          base: R.scaleBucket(R.METRICS.leafScale, 1, 1),
          small: R.scaleBucket(R.METRICS.leafScale, 1, limits[0]),
          max: R.scaleBucket(R.METRICS.leafScale, 1, limits[1]),
          dpr: R.scaleBucket(R.METRICS.leafScale, 2, 1),
          leaf: R.scaleBucket(R.METRICS.leafScale * 30, 1, 1)
        },
        radiusRatio: R.leafRadiusOf(R.METRICS.leafScale * 30, 'level2') / R.leafRadiusOf(R.METRICS.leafScale, 'level2'),
        budSmaller: R.leafRadiusOf(soonLeaf.scale, 'soon') < R.leafRadiusOf(soonLeaf.scale, 'level2'),
        soonRadius: soonLeaf.radius,
        expectedSoon: R.leafRadiusOf(soonLeaf.scale, 'soon'),
        fanRadius: fanLeaf.radius,
        expectedFan: R.leafRadiusOf(fanLeaf.scale, 'green'),
        sameScale: soonLeaf.scale === fanLeaf.scale,
        covers: ['soon', 'unpracticed', 'practiced', 'level1'].every(name => {
          const box = R.stageGeometry(name).bounds;
          const reach = Math.max(
            Math.hypot(box.x, box.y),
            Math.hypot(box.x + box.w, box.y),
            Math.hypot(box.x, box.y + box.h),
            Math.hypot(box.x + box.w, box.y + box.h)
          );
          return R.leafRadiusOf(R.METRICS.leafScale, name) + 1e-9 >= reach * R.METRICS.leafScale;
        })
      };
    });
    const rows = mapped.rows;
    assert.strictEqual(rows.unpracticed.key, 'unpracticed');
    assert.strictEqual(rows['not-ready'].art, rows.unpracticed.art);
    assert.strictEqual(rows.unpracticed.floatSparkle, false);
    assert.strictEqual(rows.ready.art, 'closed');
    assert.strictEqual(rows.ready.floatSparkle, true);
    assert.notStrictEqual(rows.practiced.art, rows.unpracticed.art);
    assert.strictEqual(rows.practiced.hit, 'burst');
    assert.strictEqual(rows.level1.art, 'half');
    assert.ok(rows.level1.w < rows.level2.w, 'half fan is narrower');
    assert.strictEqual(rows.level2.key, 'level2');
    assert.strictEqual(rows.green.key, 'level2');
    assert.strictEqual(rows.green.fill, '#2f9a45');
    assert.strictEqual(rows.mastered.key, 'mastered');
    assert.strictEqual(rows.gold.key, 'mastered');
    assert.strictEqual(rows.mastered.fill, '#f0c14b');
    assert.strictEqual(rows.mastered.staticSparkle, true);
    assert.strictEqual(rows.mastered.glow, true);
    assert.strictEqual(rows.soon.art, 'winter');
    assert.strictEqual(rows.pending.symbol, '#ginkgo-bud');
    assert.strictEqual(rows['coming-soon'].art, 'winter');
    assert.notStrictEqual(rows.soon.art, rows.unpracticed.art);
    assert.ok(rows.soon.w < rows.unpracticed.w, 'winter bud is narrower than the green bud');
    assert.strictEqual(mapped.demoA, mapped.demoB);
    assert.strictEqual(mapped.demoKnown, true);
    assert.notStrictEqual(mapped.buckets.small, mapped.buckets.max);
    assert.notStrictEqual(mapped.buckets.dpr, mapped.buckets.base);
    assert.notStrictEqual(mapped.buckets.leaf, mapped.buckets.base);
    assert.ok(Math.abs(mapped.radiusRatio - 30) < 0.02, 'radius ratio ' + mapped.radiusRatio);
    assert.strictEqual(mapped.budSmaller, true);
    assert.ok(Math.abs(mapped.soonRadius - mapped.expectedSoon) < 1e-6, 'soon cull radius');
    assert.ok(Math.abs(mapped.fanRadius - mapped.expectedFan) < 1e-6, 'fan cull radius');
    assert.strictEqual(mapped.sameScale, true);
    assert.strictEqual(mapped.covers, true);

    const clip = await p.evaluate(() => {
      const svgNS = 'http://www.w3.org/2000/svg';
      const host = document.getElementById('tree');
      const strip = document.createElementNS(svgNS, 'svg');
      strip.id = 'stage-strip';
      strip.setAttribute('width', '1080');
      strip.setAttribute('height', '250');
      strip.style.position = 'fixed';
      strip.style.left = '16px';
      strip.style.top = '88px';
      strip.style.zIndex = '20';
      strip.style.background = '#10192b';
      strip.style.borderRadius = '12px';
      strip.appendChild(host.querySelector('defs').cloneNode(true));
      const stages = [
        ['Unpracticed', '#ginkgo-closed', ''],
        ['Practiced', '#ginkgo-burst', ''],
        ['Level 1', '#ginkgo-half', '#5eae52'],
        ['Level 2', '#ginkgo-filled', '#2f9a45'],
        ['Mastered', '#ginkgo-filled', '#f0c14b'],
        ['Coming soon', '#ginkgo-bud', '']
      ];
      stages.forEach((stage, index) => {
        const x = 24 + index * 176;
        const use = document.createElementNS(svgNS, 'use');
        use.setAttribute('href', stage[1]);
        use.setAttribute('x', String(x));
        use.setAttribute('y', '36');
        use.setAttribute('width', '140');
        use.setAttribute('height', '84');
        if (stage[2]) use.setAttribute('fill', stage[2]);
        strip.appendChild(use);
        if (stage[0] === 'Mastered') {
          [[78, 58], [104, 48], [96, 74]].forEach(dot => {
            const spark = document.createElementNS(svgNS, 'circle');
            spark.setAttribute('cx', String(x + dot[0]));
            spark.setAttribute('cy', String(dot[1]));
            spark.setAttribute('r', '3');
            spark.setAttribute('fill', '#fff6d0');
            strip.appendChild(spark);
          });
        }
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', String(x + 70));
        label.setAttribute('y', '168');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#f4ecd8');
        label.setAttribute('font-family', 'system-ui, sans-serif');
        label.setAttribute('font-size', '16');
        label.textContent = stage[0];
        strip.appendChild(label);
      });
      document.body.appendChild(strip);
      const rect = strip.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-leaf-stages.png', clip: clip });
    await p.evaluate(() => {
      const strip = document.getElementById('stage-strip');
      if (strip) strip.remove();
    });
    await p._ctx.close();
  });

  await test('ginkgo leaf stage sparkle loop', async () => {
    const p = await openGinkgoEditor();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.select('#leafStage', 'ready');
    await p.waitForFunction(() => document.querySelector('.bud-sparkle'));
    const paused = await p.evaluate(() => {
      const dots = [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'));
      return {
        running: window.GinkgoRender.sparkleRunning(),
        paused: window.GinkgoRender.sparklePaused(),
        dots
      };
    });
    await new Promise(resolve => setTimeout(resolve, 250));
    const pausedLater = await p.evaluate(() => ({
      running: window.GinkgoRender.sparkleRunning(),
      dots: [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'))
    }));
    assert.strictEqual(paused.running, false);
    assert.strictEqual(paused.paused, true);
    assert.deepStrictEqual(pausedLater.dots, paused.dots);
    assert.strictEqual(pausedLater.running, false);

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning());
    const moving = await p.evaluate(() => {
      const node = document.querySelector('.bud-sparkle');
      const box = node.getBoundingClientRect();
      return box.top + ',' + box.left + ',' + getComputedStyle(node).opacity;
    });
    await new Promise(resolve => setTimeout(resolve, 280));
    const moved = await p.evaluate(() => {
      const node = document.querySelector('.bud-sparkle');
      const box = node.getBoundingClientRect();
      return box.top + ',' + box.left + ',' + getComputedStyle(node).opacity;
    });
    assert.notStrictEqual(moved, moving);

    const stopped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      R.cull(document.getElementById('tree'), {
        view: { minX: 1e7, minY: 1e7, maxX: 1e7 + 20, maxY: 1e7 + 20 },
        zoom: 1
      });
      return {
        running: R.sparkleRunning(),
        visible: document.querySelectorAll('.leaf[data-sparkle="float"]:not([data-culled="1"])').length
      };
    });
    assert.strictEqual(stopped.visible, 0);
    assert.strictEqual(stopped.running, false);

    const restarted = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      R.cull(document.getElementById('tree'), {
        view: { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 },
        zoom: 1
      });
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(restarted.running, true);
    assert.ok(restarted.after === restarted.before + 1, 'starts ' + restarted.before + ' -> ' + restarted.after);

    const second = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      const svg = document.getElementById('tree');
      R.syncSparkles(svg);
      R.syncSparkles(svg);
      const select = document.getElementById('leafStage');
      select.value = 'ready';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(second.after, second.before);
    assert.strictEqual(second.running, true);

    const hidden = await p.evaluate(() => {
      const proto = Document.prototype;
      const previous = Object.getOwnPropertyDescriptor(proto, 'hidden');
      let forced = true;
      Object.defineProperty(proto, 'hidden', { configurable: true, get() { return forced; } });
      document.dispatchEvent(new Event('visibilitychange'));
      const torn = {
        running: window.GinkgoRender.sparkleRunning(),
        reason: window.GinkgoRender.sparkleReason(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      forced = false;
      document.dispatchEvent(new Event('visibilitychange'));
      const back = {
        running: window.GinkgoRender.sparkleRunning(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      if (previous) Object.defineProperty(proto, 'hidden', previous);
      else delete proto.hidden;
      return { torn, back };
    });
    assert.strictEqual(hidden.torn.running, false);
    assert.strictEqual(hidden.torn.reason, 'hidden');
    assert.strictEqual(hidden.torn.dots, 0);
    assert.strictEqual(hidden.back.running, true);
    assert.ok(hidden.back.dots > 0);

    const starts = await p.evaluate(() => window.GinkgoRender.sparkleStarts());
    const boot = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, boot);
    const afterInit = await p.evaluate(() => ({
      starts: window.GinkgoRender.sparkleStarts(),
      running: window.GinkgoRender.sparkleRunning(),
      stage: document.getElementById('leafStage').value
    }));
    assert.strictEqual(afterInit.starts, starts);
    assert.strictEqual(afterInit.running, true);
    assert.strictEqual(afterInit.stage, 'ready');
    await p._ctx.close();
  });

  await test('ginkgo leaf stage scaled hit', async () => {
    const p = await openGinkgoEditor();
    const hit = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      shape.leaf_scale = 12;
      const model = R.layout(shape, editor.chapters());
      let leaf = null;
      let later = null;
      for (let s = model.shoots.length - 1; s >= 0 && !later; s--) {
        const twigs = model.shoots[s].twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !later; t--) {
          const leaves = twigs[t].leaves || [];
          if (leaves.length >= 2) {
            later = leaves[leaves.length - 1];
            leaf = leaves[leaves.length - 2];
          }
        }
      }
      const onFan = R.leafUserPoint(leaf, 20, -36);
      const outsidePath = R.leafUserPoint(leaf, 0, 8);
      const wide = R.leafUserPoint(leaf, 60, -10);
      const shifted = Object.assign({}, leaf);
      let top = -1;
      const pair = [leaf, shifted];
      for (let i = pair.length - 1; i >= 0; i--) {
        if (R.leafContains(pair[i], onFan.x, onFan.y, 'green', 1)) {
          top = i;
          break;
        }
      }
      let winner = top;
      return {
        scale: leaf.scale,
        onFan: R.leafContains(leaf, onFan.x, onFan.y, 'level2', 1),
        outsidePath: R.leafContains(leaf, outsidePath.x, outsidePath.y, 'level2', 1),
        wide: R.leafContains(leaf, wide.x, wide.y, 'level2', 1),
        insideCull: Math.hypot(outsidePath.x - leaf.x, outsidePath.y - leaf.y) < leaf.radius,
        fanNotBud: R.leafContains(leaf, onFan.x, onFan.y, 'soon', 1) === false,
        winner,
        top,
        tinyTree: R.leafContains(leaf, onFan.x, onFan.y, 'green', 1)
      };
    });
    assert.ok(hit.scale > 0.4, 'scale ' + hit.scale);
    assert.strictEqual(hit.onFan, true);
    assert.strictEqual(hit.outsidePath, false);
    assert.strictEqual(hit.wide, false);
    assert.strictEqual(hit.insideCull, true);
    assert.strictEqual(hit.fanNotBud, true);
    assert.strictEqual(hit.winner, 1);
    assert.strictEqual(hit.top, 1);
    assert.strictEqual(hit.tinyTree, true);
    await p._ctx.close();
  });

  await test('ginkgo leaf stage legacy preview', async () => {
    const p = await openGinkgoEditor();
    const key = await p.evaluate(() => window.__ginkgoEditor.stageKey());
    await p.evaluateOnNewDocument(storageKey => {
      const proto = Storage.prototype.setItem;
      window.__stageWrites = [];
      Storage.prototype.setItem = function (name, value) {
        if (name === storageKey) {
          window.__stageWrites.push({
            ready: document.documentElement.dataset.ginkgoReady || '0',
            value: value
          });
        }
        return proto.call(this, name, value);
      };
    }, key);
    const future = JSON.stringify({ stage: 'future-leaf' });
    await p.evaluate((storageKey, value) => localStorage.setItem(storageKey, value), key, future);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const legacy = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value,
      writes: window.__stageWrites || []
    }), key);
    assert.strictEqual(legacy.stored, future);
    assert.strictEqual(legacy.stage, 'auto');
    assert.deepStrictEqual(legacy.writes, []);

    await p.evaluate(storageKey => localStorage.removeItem(storageKey), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const missing = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value
    }), key);
    assert.strictEqual(missing.stored, null);
    assert.strictEqual(missing.stage, 'auto');

    await p.select('#leafStage', 'demo');
    const beforeMix = await p.evaluate(() => {
      const sample = [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state'));
      return { sample, stored: localStorage.getItem(window.__ginkgoEditor.stageKey()) };
    });
    assert.strictEqual(beforeMix.stored, JSON.stringify({ stage: 'demo' }));
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1' && document.getElementById('leafStage').value === 'demo');
    const afterMix = await p.evaluate(() => [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state')));
    assert.deepStrictEqual(afterMix, beforeMix.sample);

    const failed = await p.evaluate(() => {
      const storageKey = window.__ginkgoEditor.stageKey();
      const before = localStorage.getItem(storageKey);
      const proto = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        const select = document.getElementById('leafStage');
        select.value = 'mastered';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return {
          stage: window.__ginkgoEditor.leafStage(),
          shown: select.value,
          status: document.getElementById('status').textContent,
          stored: localStorage.getItem(storageKey) === before
        };
      } finally {
        Storage.prototype.setItem = proto;
      }
    });
    assert.strictEqual(failed.stage, 'mastered');
    assert.strictEqual(failed.shown, 'mastered');
    assert.ok(failed.status.includes('leaf stage'), failed.status);
    assert.strictEqual(failed.stored, true);

    const blocked = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const gen = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        applied: editor.loadLeafStage(gen),
        stage: editor.leafStage(),
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(blocked.applied, false);
    assert.strictEqual(blocked.stage, 'mastered');
    assert.strictEqual(blocked.stored, JSON.stringify({ stage: 'level1' }));

    await p.select('#leafStage', 'practiced');
    const raced = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const first = editor.beginStageLoad();
      const second = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        stale: editor.loadLeafStage(first),
        during: editor.leafStage(),
        applied: editor.loadLeafStage(second),
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(raced.stale, false);
    assert.notStrictEqual(raced.during, 'level1');
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.stage, 'level1');
    assert.strictEqual(raced.shown, 'level1');
    assert.strictEqual(raced.stored, JSON.stringify({ stage: 'level1' }));

    const other = await p._ctx.newPage();
    await other.setViewport({ width: 1280, height: 800 });
    await other.goto(p.url(), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await other.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    await p.select('#leafStage', 'level2');
    await other.waitForFunction(() => document.getElementById('leafStage').value === 'level2');
    const secondTab = await other.evaluate(() => ({
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(window.__ginkgoEditor.stageKey())
    }));
    assert.strictEqual(secondTab.stage, 'level2');
    assert.strictEqual(secondTab.stored, JSON.stringify({ stage: 'level2' }));
    await other.close();

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return new Promise(resolve => { window.__releaseSeed = resolve; });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => typeof window.__releaseSeed === 'function');
    const won = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const saved = localStorage.getItem('skilltree.ginkgo-editor.v1');
      const applied = editor.finishLoad(editor.beginLoad(), saved);
      const sample = document.querySelector('.leaf');
      return {
        applied,
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        state: sample ? sample.getAttribute('data-state') : ''
      };
    });
    assert.strictEqual(won.applied, true);
    assert.strictEqual(won.stage, 'level2');
    assert.strictEqual(won.shown, 'level2');
    assert.strictEqual(won.state, 'level2');
    await p.select('#leafStage', 'practiced');
    const savedAfterWin = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterWin, JSON.stringify({ stage: 'practiced' }));
    await p.evaluate(() => {
      if (typeof window.__releaseSeed === 'function') {
        window.__releaseSeed({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
      }
    });

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const failedBoot = await p.evaluate(storageKey => ({
      shown: document.getElementById('leafStage').value,
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(storageKey)
    }), key);
    assert.strictEqual(failedBoot.shown, 'level2');
    assert.strictEqual(failedBoot.stage, 'level2');
    assert.strictEqual(failedBoot.stored, JSON.stringify({ stage: 'level2' }));
    await p.select('#leafStage', 'mastered');
    const savedAfterFailure = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterFailure, JSON.stringify({ stage: 'mastered' }));
    await p._ctx.close();
  });
}

module.exports = { leafStage };
