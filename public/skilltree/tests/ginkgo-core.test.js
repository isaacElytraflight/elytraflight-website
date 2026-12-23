/**
 * Ginkgo live tree: default flag, Grid fallback, progress, overview bitmap, decorative leaves, hover, and highlight links.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function live(ctx) {
  const {
    path,
    assert,
    BASE_URL,
    waitForAppReady,
    clickReady,
    newPage,
    T,
    test,
    sleep,
    openTreeScope,
    closeTreeScope,
    pickBoxes,
  } = ctx;

  await test('plain URL boots Ginkgo on desktop and a 390x600 phone', async () => {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 600 }]) {
      const p = await newPage(null, { virtual: true, viewport });
      await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8, { timeout: 20000 });
      const boot = await p.evaluate(() => ({
        ui: document.documentElement.dataset.ui || '',
        stage: !!document.getElementById('ginkgoTree'),
        world: !!document.getElementById('world'),
        search: location.search
      }));
      assert.strictEqual(boot.ui, 'ginkgo', JSON.stringify(viewport));
      assert.strictEqual(boot.stage, true, 'the live Ginkgo stage is mounted');
      assert.strictEqual(boot.world, false, 'the classic tree stays unmounted');
      await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitForAppReady(p);
      await p.waitForFunction(() => document.documentElement.dataset.ui === 'ginkgo' && window.GinkgoLive && document.getElementById('ginkgoTree'), { timeout: 20000 });
      await p._ctx.close();
    }
  });

  await test('ui=ginkgo still boots Ginkgo', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 }, query: 'ui=ginkgo' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8, { timeout: 20000 });
    const boot = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      stage: !!document.getElementById('ginkgoTree'),
      alias: new URLSearchParams(location.search).get('ui')
    }));
    assert.strictEqual(boot.ui, 'ginkgo');
    assert.strictEqual(boot.stage, true);
    assert.strictEqual(boot.alias, 'ginkgo');
    await p._ctx.close();
  });

  await test('skill deep link on the default URL opens Ginkgo', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?skill=bode', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoTree'), { timeout: 20000 });
    await p.waitForSelector('#panel.open #panelTitle');
    const linked = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      skill: new URLSearchParams(location.search).get('skill'),
      title: document.getElementById('panelTitle').textContent
    }));
    assert.strictEqual(linked.ui, 'ginkgo');
    assert.strictEqual(linked.skill, 'bode');
    assert.ok(linked.title, linked.title);
    await p._ctx.close();
  });

  await test('standalone profile does not boot Ginkgo', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    const origin = new URL(BASE_URL).origin;
    await p.goto(origin + '/profile/me', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove);
    const stand = await p.evaluate(() => {
      const names = performance.getEntriesByType('resource').map(entry => entry.name);
      return {
        path: location.pathname,
        ui: document.documentElement.dataset.ui || '',
        live: typeof window.GinkgoLive,
        requested: names.filter(name => /ginkgo-|tree-shape\.json/.test(name))
      };
    });
    assert.strictEqual(stand.path, '/profile/me');
    assert.strictEqual(stand.ui, '');
    assert.strictEqual(stand.live, 'undefined');
    assert.deepStrictEqual(stand.requested, []);
    await p._ctx.close();
  });

  await test('plain URL falls back to Grid when Ginkgo assets fail', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 }, failGinkgo: true, ui: { view: 'tree' } });
    await p.waitForFunction(() => window.__skillgrove && document.getElementById('gridView') && !document.getElementById('gridView').hidden, { timeout: 20000 });
    const fallback = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      live: typeof window.GinkgoLive,
      stage: !!document.getElementById('ginkgoTree'),
      gridOn: document.getElementById('gridView').hidden === false,
      treeHidden: document.getElementById('treeView').hidden,
      tiles: document.querySelectorAll('#gridView .tile').length,
      world: !!document.getElementById('world'),
      treeBtnHidden: !!(document.getElementById('vTree') && document.getElementById('vTree').hidden),
      savedView: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {}).view
    }));
    assert.strictEqual(fallback.ui, '');
    assert.strictEqual(fallback.live, 'undefined');
    assert.strictEqual(fallback.stage, false);
    assert.strictEqual(fallback.gridOn, true, 'Grid mounts after the Ginkgo asset failure');
    assert.strictEqual(fallback.treeHidden, true, 'Tree stays hidden after the Ginkgo asset failure');
    assert.ok(fallback.tiles > 0, 'Grid tiles mount after the Ginkgo asset failure');
    assert.strictEqual(fallback.world, false);
    assert.strictEqual(fallback.treeBtnHidden, true, 'Tree control hides after the Ginkgo asset failure');
    assert.strictEqual(fallback.savedView, 'tree', 'asset failure does not overwrite the saved Tree preference');
    await p.evaluate(() => {
      const treeBtn = document.getElementById('vTree');
      const gridBtn = document.getElementById('vGrid');
      if (treeBtn) { treeBtn.click(); treeBtn.click(); }
      if (gridBtn) { gridBtn.click(); gridBtn.click(); }
    });
    const afterTreeClick = await p.evaluate(() => ({
      gridOn: document.getElementById('gridView').hidden === false,
      treeHidden: document.getElementById('treeView').hidden,
      savedView: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {}).view
    }));
    assert.strictEqual(afterTreeClick.gridOn, true);
    assert.strictEqual(afterTreeClick.treeHidden, true);
    assert.strictEqual(afterTreeClick.savedView, 'tree');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && document.getElementById('gridView') && !document.getElementById('gridView').hidden, { timeout: 20000 });
    assert.strictEqual(await p.evaluate(() => document.documentElement.dataset.ui || ''), '');
    assert.strictEqual(await p.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {}).view), 'tree');
    await p._ctx.close();

    const restored = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 }, ui: { view: 'tree' } });
    await restored.waitForFunction(() => window.__skillgrove && document.documentElement.dataset.ui === 'ginkgo' && window.GinkgoLive, { timeout: 20000 });
    const live = await restored.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      treeHidden: document.getElementById('treeView').hidden,
      gridHidden: document.getElementById('gridView').hidden,
      savedView: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {}).view
    }));
    assert.strictEqual(live.ui, 'ginkgo');
    assert.strictEqual(live.treeHidden, false, 'a later load that gets Ginkgo restores the saved Tree view');
    assert.strictEqual(live.gridHidden, true);
    assert.strictEqual(live.savedView, 'tree');
    await restored._ctx.close();
  });

  await test('one failed Ginkgo script still falls back to Grid', async () => {
    const p = await newPage(null, {
      virtual: true,
      viewport: { width: 1280, height: 800 },
      failGinkgoFile: 'ginkgo-render-layout.js',
      ui: { view: 'tree' }
    });
    await p.waitForFunction(() => window.__skillgrove && document.getElementById('gridView') && !document.getElementById('gridView').hidden, { timeout: 20000 });
    const fallback = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      live: typeof window.GinkgoLive,
      render: typeof window.GinkgoRender,
      executed: Array.from(document.scripts).map((node) => {
        const src = node.getAttribute('src') || '';
        const match = src.match(/ginkgo-[^/?#]+\.js/);
        return match ? match[0] : '';
      }).filter(Boolean),
      stage: !!document.getElementById('ginkgoTree'),
      gridOn: document.getElementById('gridView').hidden === false,
      treeHidden: document.getElementById('treeView').hidden,
      tiles: document.querySelectorAll('#gridView .tile').length,
      savedView: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {}).view
    }));
    assert.strictEqual(fallback.ui, '');
    assert.strictEqual(fallback.live, 'undefined');
    assert.strictEqual(fallback.render, 'undefined');
    assert.deepStrictEqual(fallback.executed, ['ginkgo-override.js', 'ginkgo-icons.js', 'ginkgo-render-layout.js']);
    assert.strictEqual(fallback.stage, false);
    assert.strictEqual(fallback.gridOn, true, 'Grid mounts after one Ginkgo script fails');
    assert.strictEqual(fallback.treeHidden, true);
    assert.ok(fallback.tiles > 0, 'Grid tiles mount after one Ginkgo script fails');
    assert.strictEqual(fallback.savedView, 'tree', 'one failed script does not overwrite the saved Tree preference');
    await p._ctx.close();
  });

  await test('ginkgo live tree draws saved progress and parks for a quiz', async () => {
    const seed = T({
      'lti-def': { tier: 4, history: [] },
      'sinusoid-resp': { tier: 2, history: [] },
      'rc-lpf': { tier: 1, history: [] }
    });
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.evaluateOnNewDocument(payload => {
      localStorage.setItem('skilltree.progress.v1', payload);
      if (sessionStorage.getItem('ginkgoCatalogReleased')) return;
      const orig = window.fetch.bind(window);
      let release;
      window.__ginkgoHold = new Promise(resolve => { release = resolve; });
      window.__releaseCatalog = () => {
        sessionStorage.setItem('ginkgoCatalogReleased', '1');
        if (release) release();
        release = null;
      };
      window.fetch = function (url, opts) {
        const name = String(url);
        if (name.includes('skills.')) return window.__ginkgoHold.then(() => orig(url, opts));
        return orig(url, opts);
      };
    }, JSON.stringify(seed));
    const nav = p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive, { timeout: 15000 });
    const early = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
      ready: !!(window.__skillgrove && window.__skillgrove.dom)
    }));
    assert.strictEqual(early.ui, 'ginkgo', 'the flag is set before the catalog is ready');
    assert.strictEqual(early.leaves, 0, 'no leaves draw before the catalog is ready');
    assert.strictEqual(early.ready, false);
    const earlySkills = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills).sort());
    assert.deepStrictEqual(earlySkills, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.evaluate(() => window.__releaseCatalog());
    await nav;
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const drawn = await p.evaluate(() => {
      const states = id => window.GinkgoLive.leafCopies(id).map(el => el.state + ':' + el.art);
      const allowed = ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'];
      const bad = [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => allowed.indexOf(el.getAttribute('data-state')) < 0).length;
      const skills = JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills;
      return {
        bad,
        world: !!document.getElementById('world'),
        lti: states('lti-def'),
        sinusoid: states('sinusoid-resp'),
        rc: states('rc-lpf'),
        circuits: states('lti-circuits'),
        ready: states('cx-exp'),
        soon: states('soon-skill'),
        copies: (() => {
          const boxes = window.__skillgrove.collections.data().boxes;
          const by = {};
          boxes.forEach(box => { by[box.id] = box; });
          const placed = new Set([...document.querySelectorAll('#ginkgoTree [data-course]')].map(el => el.getAttribute('data-course')));
          let n = 0;
          boxes.forEach(box => {
            if (box.kind !== 'course' || !placed.has(box.id)) return;
            (box.children || []).forEach(id => {
              const child = by[id];
              if (child && (child.skills || []).includes('lti-def')) n += 1;
            });
          });
          return n;
        })(),
        tiers: {
          lti: skills['lti-def'].tier,
          sinusoid: skills['sinusoid-resp'].tier,
          rc: skills['rc-lpf'].tier
        },
        skillKeys: Object.keys(skills).sort()
      };
    });
    assert.strictEqual(drawn.bad, 0, 'every leaf uses a real state');
    assert.strictEqual(drawn.world, false, 'the classic tree stays unmounted');
    assert.ok(drawn.copies >= 2, 'shared skills are placed on more than one course');
    assert.strictEqual(drawn.lti.length, drawn.copies, 'each course copy is its own leaf');
    assert.ok(drawn.lti.every(s => s === 'mastered:fan'), drawn.lti.join(','));
    assert.ok(drawn.sinusoid.length > 0 && drawn.sinusoid.every(s => s === 'level1:half'), drawn.sinusoid.join(','));
    assert.ok(drawn.rc.length > 0 && drawn.rc.every(s => s === 'practiced:burst'), drawn.rc.join(','));
    assert.ok(drawn.circuits.length > 0 && drawn.circuits.every(s => s === 'unpracticed:closed'), drawn.circuits.join(','));
    assert.ok(drawn.ready.length > 0 && drawn.ready.every(s => s === 'ready:closed'), drawn.ready.join(','));
    assert.ok(drawn.soon.length > 0 && drawn.soon.every(s => s === 'soon:winter'), drawn.soon.join(','));
    assert.deepStrictEqual(drawn.tiers, { lti: 4, sinusoid: 2, rc: 1 });
    assert.deepStrictEqual(drawn.skillKeys, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const phone = await p.evaluate(() => {
      const stage = document.getElementById('ginkgoStage').getBoundingClientRect();
      const zoom = document.querySelector('.zoomctl').getBoundingClientRect();
      const view = document.getElementById('treeView').getBoundingClientRect();
      return {
        leaves: window.GinkgoLive.stats().leaves,
        w: stage.width,
        h: stage.height,
        viewH: view.height,
        zoom: zoom.width > 0 && zoom.bottom <= window.innerHeight + 1
      };
    });
    assert.ok(phone.leaves > 20, 'phone width still draws the tree');
    assert.ok(phone.w > 300 && phone.w <= 390, String(phone.w));
    assert.ok(phone.h > 40 && Math.abs(phone.h - phone.viewH) < 2, JSON.stringify(phone));
    assert.strictEqual(phone.zoom, true, 'zoom controls stay on screen at 390×600');
    await p.setViewport({ width: 1280, height: 800 });
    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', true));
    await p.waitForFunction(() => {
      const live = window.GinkgoLive;
      const leaf = live.leaf('sinusoid-resp');
      const cam = live.camera();
      const svg = document.getElementById('ginkgoTree');
      if (!leaf || !svg) return false;
      const sx = cam.x + leaf.x * cam.k;
      const sy = cam.y + leaf.y * cam.k;
      return Math.abs(sx - svg.clientWidth / 2) < 4 && Math.abs(sy - svg.clientHeight / 2) < 4;
    }, { timeout: 2000 });
    const gesture = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const before = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new WheelEvent('wheel', { deltaY: 80, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
      window.GinkgoLive.setCovered(true);
      const saved = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      window.GinkgoLive.setCovered(false);
      const point = window.GinkgoLive.clientPoint('sinusoid-resp');
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true }));
      const parked = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 80, clientY: 80, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      const cancelled = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      return {
        moved: saved !== before,
        panel: document.getElementById('panel').classList.contains('open'),
        cancelSaved: cancelled !== parked
      };
    });
    assert.strictEqual(gesture.moved, true, 'covering the tree keeps the latest pan');
    assert.strictEqual(gesture.panel, false, 'a cancelled press does not open the panel');
    assert.strictEqual(gesture.cancelSaved, true, 'a cancelled pan is saved');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(point && point.x > 0 && point.y > 0, JSON.stringify(point));
    await p.mouse.click(point.x, point.y);
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open #panelTitle');
    const opened = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      trees: document.querySelectorAll('#ginkgoTree').length,
      strokes: [...document.querySelectorAll('#ginkgoLinks line')].map(el => el.getAttribute('stroke'))
    }));
    assert.strictEqual(opened.trees, 1, 'a second tap does not build a second tree');
    assert.ok(opened.title.includes('Sinusoidal steady state'), opened.title);
    assert.ok(opened.strokes.includes('#2f7bff'), 'prerequisite lines are blue');
    assert.ok(opened.strokes.includes('#ff7a59'), 'follow-up lines are orange');
    const beforeQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open');
    const parked = await p.evaluate(() => ({
      connected: !!(document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected),
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      spark: window.GinkgoRender.sparkleRunning()
    }));
    assert.strictEqual(parked.connected, false, 'the quiz unmounts the ginkgo stage');
    assert.strictEqual(parked.parked, true);
    assert.strictEqual(parked.running, 0, 'a quiz runs no animations');
    assert.strictEqual(parked.spark, false);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected);
    const afterQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    assert.deepStrictEqual(afterQuiz, beforeQuiz);
    await p.evaluate(() => window.GinkgoLive.highlight('cx-exp', true));
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning(), { timeout: 3000 });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.evaluate(() => window.GinkgoLive.refresh());
    const reduced = await p.evaluate(() => ({
      paused: window.GinkgoRender.sparklePaused(),
      running: window.GinkgoRender.sparkleRunning(),
      reason: window.GinkgoRender.sparkleReason()
    }));
    assert.strictEqual(reduced.running, false);
    assert.strictEqual(reduced.paused, true);
    assert.strictEqual(reduced.reason, 'reduced-motion');
    await p.evaluate(() => window.GinkgoLive.zoomAt(1.2, 200, 200));
    const cam = await p.evaluate(() => window.GinkgoLive.camera());
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const restored = await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return {
        cam: window.GinkgoLive.camera(),
        ui: !!(ui.ginkgo && typeof ui.ginkgo.k === 'number'),
        extra: localStorage.getItem('skilltree.ginkgo.v1'),
        flag: document.documentElement.dataset.ui || ''
      };
    });
    assert.strictEqual(restored.flag, 'ginkgo');
    assert.strictEqual(restored.ui, true);
    assert.strictEqual(restored.extra, null);
    assert.ok(Math.abs(restored.cam.k - cam.k) < 0.02, restored.cam.k + ' vs ' + cam.k);
    await p.goto(BASE_URL + '?ui=ginkgo&skill=sinusoid-resp', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#panel.open #panelTitle');
    const linked = await p.evaluate(() => document.getElementById('panelTitle').textContent);
    assert.ok(linked.includes('Sinusoidal steady state'), linked);
    await p._ctx.close();
  });

  await test('ginkgo overview pan blits a bounded bitmap and zoom returns to vectors', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoLive && document.getElementById('ginkgoTree'), { timeout: 20000 });
    const fixture = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const NS = 'http://www.w3.org/2000/svg';
      const skills = [];
      for (let i = 0; i < 36; i++) skills.push('fixture-skill-' + i);
      const shape = {
        version: 1,
        trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Fixture', base_t: 0.62, side: 'left', angle: 42, length: 280, bend: -20 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 8, length: 640, course: 'fixture-course' }]
      };
      const chapters = { 'fixture-course': [{ id: 'ch', title: 'Chapter', skills: skills }] };
      const model = R.layout(shape, chapters, {});
      const bw = model.bounds.maxX - model.bounds.minX;
      const bh = model.bounds.maxY - model.bounds.minY;
      const zoom = Math.min(700 / bw, 500 / bh);
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '800');
      svg.setAttribute('height', '600');
      svg.style.cssText = 'position:absolute;left:-4000px;top:0;width:800px;height:600px';
      const camera = document.createElementNS(NS, 'g');
      camera.id = 'ginkgoCamera';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const view = { minX: -1e7, minY: -1e7, maxX: 1e7, maxY: 1e7 };
      const opts = { zoom: zoom, reducedMotion: true, dpr: 1, viewW: 800, viewH: 600 };
      R.draw(svg, model, { zoom: zoom, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const leaves = svg.querySelectorAll('.leaf').length;
      R.resetFrameWork();
      R.draw(svg, model, { zoom: zoom, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const full = R.frameWork();
      const eligible = R.panBitmapEligible(model, zoom, 1);
      const zoomedOut = R.panBitmapEligible(model, 80, 1);
      R.invalidatePanBitmap(svg);
      const first = R.ensurePanBitmap(svg, model, opts);
      const second = R.ensurePanBitmap(svg, model, opts);
      const samePromise = first === second;
      const built = await first;
      const builds = R.panBitmapBuilds(svg);
      const again = await R.ensurePanBitmap(svg, model, opts);
      const buildsAfter = R.panBitmapBuilds(svg);
      const builtNodes = document.querySelectorAll('canvas.ginkgo-pan-bitmap').length;
      R.resetFrameWork();
      let shown = 0;
      for (let i = 0; i < 8; i++) {
        if (R.usePanBitmap(svg, model, zoom, true, opts)) shown += 1;
      }
      const pan = R.frameWork();
      const nodes = document.querySelectorAll('canvas.ginkgo-pan-bitmap').length;
      const pixels = R.panBitmapPixels(svg);
      R.usePanBitmap(svg, model, zoom, false, opts);
      R.resetFrameWork();
      const missed = R.usePanBitmap(svg, model, 80, true, Object.assign({}, opts, { zoom: 80 }));
      R.draw(svg, model, { zoom: 4, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const crisp = R.frameWork();
      const img = document.querySelector('canvas.ginkgo-pan-bitmap');
      const layer = svg.querySelector('.label-layer');
      let labelRestored = true;
      if (layer) {
        layer.style.opacity = '0';
        await R.ensurePanBitmap(svg, model, opts);
        labelRestored = layer.style.opacity === '0';
      }
      R.invalidatePanBitmap(svg);
      const older = R.ensurePanBitmap(svg, model, opts);
      const newerOpts = Object.assign({}, opts, { viewW: 801 });
      const newer = R.ensurePanBitmap(svg, model, newerOpts);
      await older;
      const newerOk = await newer;
      const newerMatches = R.panBitmapMatches(svg, zoom, newerOpts);
      const olderShown = R.usePanBitmap(svg, model, zoom, true, opts);
      R.invalidatePanBitmap(svg);
      const latePromise = R.ensurePanBitmap(svg, model, opts);
      R.invalidatePanBitmap(svg);
      const late = await latePromise;
      svg.remove();
      return {
        leaves: leaves,
        full: full,
        eligible: eligible,
        zoomedOut: zoomedOut,
        samePromise: samePromise,
        built: built,
        again: again,
        builds: builds,
        buildsAfter: buildsAfter,
        builtNodes: builtNodes,
        shown: shown,
        pan: pan,
        nodes: nodes,
        pixels: pixels,
        missed: missed,
        crisp: crisp,
        imgHidden: !img || img.style.display === 'none',
        labelRestored: labelRestored,
        newerOk: newerOk,
        newerMatches: newerMatches,
        olderShown: olderShown,
        late: late,
        maxEdge: R.PAN_BITMAP_MAX_EDGE,
        maxPixels: R.PAN_BITMAP_MAX_PIXELS
      };
    });
    assert.ok(fixture.leaves >= 36, 'fixture leaves ' + fixture.leaves);
    assert.strictEqual(fixture.eligible, true);
    assert.strictEqual(fixture.zoomedOut, false, 'a close zoom is not an overview bitmap');
    assert.ok(fixture.full.leafVisits >= fixture.leaves, 'a full draw visits every leaf');
    assert.strictEqual(fixture.full.draws, 1);
    assert.ok(fixture.full.badgeWrites > 0);
    assert.strictEqual(fixture.samePromise, true, 'a second capture joins the one in flight');
    assert.strictEqual(fixture.built, true);
    assert.strictEqual(fixture.again, true);
    assert.strictEqual(fixture.buildsAfter, fixture.builds, 'a ready bitmap is not built again');
    assert.strictEqual(fixture.shown, 8);
    assert.strictEqual(fixture.pan.draws, 0);
    assert.strictEqual(fixture.pan.leafVisits, 0);
    assert.strictEqual(fixture.pan.badgeWrites, 0);
    assert.strictEqual(fixture.pan.panBlits, 8);
    assert.ok(fixture.builtNodes >= 1);
    assert.strictEqual(fixture.nodes, fixture.builtNodes, 'repeated blits reuse one canvas');
    assert.ok(fixture.pixels > 0 && fixture.pixels <= fixture.maxPixels, 'pixels ' + fixture.pixels);
    assert.ok(fixture.pixels <= fixture.maxEdge * fixture.maxEdge);
    assert.strictEqual(fixture.missed, false);
    assert.ok(fixture.crisp.leafVisits >= fixture.leaves, 'zooming back draws the vectors');
    assert.strictEqual(fixture.imgHidden, true);
    assert.strictEqual(fixture.late, false, 'a capture that finishes after invalidation is dropped');
    assert.strictEqual(fixture.labelRestored, true, 'a capture restores live label opacity');
    assert.strictEqual(fixture.newerOk, true);
    assert.strictEqual(fixture.newerMatches, true, 'a newer capture replaces an older one');
    assert.strictEqual(fixture.olderShown, false);

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.waitForFunction(() => window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 8000 });
    const levelBefore = await p.evaluate(() => {
      const layer = document.querySelector('#labelLayers .label-layer');
      return layer ? layer.getAttribute('data-level') : '';
    });
    const pan = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.4;
      const y = rect.top + rect.height * 0.45;
      const before = window.GinkgoLive.camera();
      R.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x + 48, clientY: y + 6
      }));
      const after = window.GinkgoLive.camera();
      const stats = window.GinkgoLive.stats();
      const mid = {
        work: R.frameWork(),
        dx: after.x - before.x,
        stats: stats,
        canvas: !!document.getElementById('ginkgoLeafCanvas'),
        level: (document.querySelector('#labelLayers .label-layer') || {}).getAttribute
          ? document.querySelector('#labelLayers .label-layer').getAttribute('data-level') : ''
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 0, clientX: x + 48, clientY: y + 6
      }));
      return mid;
    });
    assert.ok(pan.stats.lod === 'near' ? pan.stats.domLeaves <= pan.stats.leaves : pan.stats.domLeaves < pan.stats.leaves, JSON.stringify(pan.stats));
    assert.ok(pan.stats.lod === 'near' || pan.work.leafVisits < pan.stats.leaves, 'overview pan stays off a full leaf scan');
    assert.ok(pan.dx > 30 && pan.dx < 70, 'pan delta ' + pan.dx);
    assert.strictEqual(pan.level, levelBefore);
    assert.ok(pan.stats.lod === 'near' ? pan.stats.domLeaves > 0 : pan.canvas, JSON.stringify(pan));

    const zoomed = await p.evaluate(async () => {
      window.GinkgoLive.zoomAt(5, 500, 400);
      const deadline = performance.now() + 2500;
      let snap = null;
      while (performance.now() < deadline) {
        const world = document.getElementById('treeWorld');
        snap = {
          hidden: world.style.display === 'none',
          lod: window.GinkgoLive.stats().lod,
          domLeaves: window.GinkgoLive.stats().domLeaves,
          use: !!world.querySelector('.leaf-art use, .leaf use')
        };
        if (!snap.hidden && (snap.lod !== 'near' || snap.use)) break;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      return snap;
    });
    assert.strictEqual(zoomed.hidden, false, 'zoom shows the vector tree');
    assert.ok(zoomed.lod !== 'near' || zoomed.use, JSON.stringify(zoomed));

    await p.evaluate(() => window.GinkgoLive.fit());
    const hiddenDoc = await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      const sparkle = window.GinkgoRender.sparkleRunning();
      delete document.hidden;
      return sparkle;
    });
    assert.strictEqual(hiddenDoc, false, 'hiding the document stops sparkles');

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.setViewport({ width: 1100, height: 760 });
    await p.waitForFunction(() => window.GinkgoLive.stats().leaves > 20, { timeout: 3000 });

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.evaluate(() => {
      const html = document.documentElement;
      html.classList.add('sky-day');
      html.classList.remove('night-ui', 'sky-night');
    });
    await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const cancelled = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + 180;
      const y = rect.top + 220;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: x + 36, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointercancel', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 0, clientX: x + 36, clientY: y
      }));
      document.documentElement.classList.add('night-ui');
      await new Promise((resolve) => requestAnimationFrame(resolve));
      return window.GinkgoRender.sparkleReason();
    });
    assert.notStrictEqual(cancelled, 'pan', 'a cancelled pan does not keep sparkles held');
    await p.evaluate(() => {
      const html = document.documentElement;
      html.classList.add('sky-day');
      html.classList.remove('night-ui', 'sky-night');
    });
    await p.evaluate(() => { document.documentElement.classList.add('night-ui'); });
    const night = await p.evaluate(() => window.GinkgoLive.stats().leaves > 20);
    assert.strictEqual(night, true, 'night mode keeps the live tree');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.evaluate(() => {
      window.GinkgoLive.zoomAt(8, 500, 400);
      window.GinkgoLive.refresh();
    });
    const reduced = await p.evaluate(() => ({
      running: window.GinkgoRender.sparkleRunning(),
      paused: window.GinkgoRender.sparklePaused()
    }));
    assert.strictEqual(reduced.running, false);
    assert.strictEqual(reduced.paused, true);
    await p._ctx.close();
  });

  await test('ginkgo decorative crown stays visible on a dense fixture', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.decorativePlan, { timeout: 20000 });
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const shape = {
        version: 1,
        leaf_scale: 8,
        style: { tree_size: 1, twig_length: 2.2, leaf_spacing: 2.4, twig_spacing: 1.6 },
        trunk: { height: 420, base_half_width: 28, top_half_width: 10 },
        limbs: [
          { id: 'L', discipline: 'Limb', base_t: 0.5, side: 'right', angle: 52, length: 300, bend: -24 },
          { id: 'R', discipline: 'Other', base_t: 0.72, side: 'left', angle: 48, length: 280, bend: 18 }
        ],
        shoots: [0, 1, 2, 3].map(i => ({
          id: 's' + i,
          limb: i < 2 ? 'L' : 'R',
          t: 0.28 + (i % 2) * 0.35,
          angle: i % 2 ? 18 : -16,
          length: 220,
          course: 'c' + i
        }))
      };
      const chapters = {};
      shape.shoots.forEach(shoot => {
        chapters[shoot.course] = [0, 1, 2, 3, 4].map(n => ({
          id: shoot.course + '-ch' + n,
          title: 'C' + n,
          skills: [0, 1, 2, 3, 4, 5].map(k => shoot.course + '-s' + n + '-' + k)
        }));
      });
      const model = R.layout(shape, chapters, {});
      const plan = R.decorativePlan(model, { learner: 'ada' });
      const again = R.decorativePlan(model, { learner: 'ada' });
      const scale = Math.abs(model.shoots[0].leaves[0].scale);
      /* 55 symbol units reaches the blade tip from the fan centroid. */
      const fanReach = scale * 55;
      const fans = [];
      model.shoots.forEach(shoot => shoot.leaves.forEach(leaf => fans.push(R.leafFanPoint(leaf))));
      let overlaps = 0;
      plan.leaves.forEach(leaf => {
        const decorFan = R.leafFanPoint(leaf);
        const decorTip = Math.abs(leaf.scale) * 55;
        fans.forEach(fan => {
          if (Math.hypot(decorFan.x - fan.x, decorFan.y - fan.y) < fanReach + decorTip) overlaps += 1;
        });
      });
      function labelPad(clear, chars) {
        if (!clear) return null;
        const span = 24 + chars * 16;
        return {
          x0: clear.ox < 0 ? clear.x - span : clear.x - 6,
          y0: clear.y - 22,
          x1: clear.ox < 0 ? clear.x + 6 : clear.x + span,
          y1: clear.y + 18
        };
      }
      const pads = [];
      model.limbs.forEach(limb => {
        const pad = labelPad(limb.labelClear, String(limb.discipline || limb.id).length);
        if (pad) pads.push(pad);
      });
      model.shoots.forEach(shoot => {
        const pad = labelPad(shoot.labelClear, String(shoot.course || '').length + 2);
        if (pad) pads.push(pad);
      });
      let labelHits = 0;
      plan.leaves.forEach(leaf => {
        pads.forEach(pad => {
          if (leaf.fanX >= pad.x0 && leaf.fanX <= pad.x1 && leaf.fanY >= pad.y0 && leaf.fanY <= pad.y1) labelHits += 1;
        });
      });
      const same = plan.leaves.length === again.leaves.length && plan.leaves.every((leaf, i) => {
        return leaf.x === again.leaves[i].x && leaf.y === again.leaves[i].y && leaf.scale === again.leaves[i].scale;
      });
      let real = 0;
      model.shoots.forEach(shoot => { real += shoot.leaves.length; });
      return {
        real: real,
        leaves: plan.leaves.length,
        twigs: plan.twigs.length,
        overlaps: overlaps,
        labelHits: labelHits,
        opacity: plan.opacity,
        same: same
      };
    });
    assert.ok(report.real > 80, JSON.stringify(report));
    assert.ok(report.leaves >= 12 && report.leaves <= 180, JSON.stringify(report));
    assert.ok(report.twigs >= 4, JSON.stringify(report));
    assert.strictEqual(report.overlaps, 0, JSON.stringify(report));
    assert.strictEqual(report.labelHits, 0, JSON.stringify(report));
    assert.strictEqual(report.opacity, 0.55);
    assert.strictEqual(report.same, true, 'a second plan moved the dense crown');
    await p._ctx.close();
  });

  await test('every decorative twig starts on a real shoot, limb, or twig', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.decorativePlan, { timeout: 20000 });
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const shape = {
        version: 1,
        leaf_scale: 8,
        style: { tree_size: 1, twig_length: 2.2, leaf_spacing: 2.4, twig_spacing: 1.6 },
        trunk: { height: 420, base_half_width: 28, top_half_width: 10 },
        limbs: [
          { id: 'L', discipline: 'Limb', base_t: 0.5, side: 'right', angle: 52, length: 300, bend: -24 },
          { id: 'R', discipline: 'Other', base_t: 0.72, side: 'left', angle: 48, length: 280, bend: 18 }
        ],
        shoots: [0, 1, 2, 3].map(i => ({
          id: 's' + i,
          limb: i < 2 ? 'L' : 'R',
          t: 0.28 + (i % 2) * 0.35,
          angle: i % 2 ? 18 : -16,
          length: 220,
          course: 'c' + i
        }))
      };
      const chapters = {};
      shape.shoots.forEach(shoot => {
        chapters[shoot.course] = [0, 1, 2, 3, 4].map(n => ({
          id: shoot.course + '-ch' + n,
          title: 'C' + n,
          skills: [0, 1, 2, 3, 4, 5].map(k => shoot.course + '-s' + n + '-' + k)
        }));
      });
      const model = R.layout(shape, chapters, {});
      const plan = R.decorativePlan(model, { learner: 'ada' });
      const again = R.decorativePlan(model, { learner: 'ada' });
      function distToSeg(px, py, ax, ay, bx, by) {
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
      }
      function distToWood(x, y) {
        let best = Infinity;
        (model.limbs || []).forEach(limb => {
          const samples = limb.samples || [];
          for (let i = 1; i < samples.length; i++) {
            best = Math.min(best, distToSeg(x, y, samples[i - 1].x, samples[i - 1].y, samples[i].x, samples[i].y));
          }
        });
        (model.shoots || []).forEach(shoot => {
          if (shoot.base && shoot.tip) best = Math.min(best, distToSeg(x, y, shoot.base.x, shoot.base.y, shoot.tip.x, shoot.tip.y));
          (shoot.twigs || []).forEach(twig => {
            if (twig.base && twig.tip) best = Math.min(best, distToSeg(x, y, twig.base.x, twig.base.y, twig.tip.x, twig.tip.y));
          });
        });
        return best;
      }
      const gaps = plan.twigs.map(twig => distToWood(twig.x0, twig.y0));
      const worst = gaps.length ? Math.max.apply(null, gaps) : Infinity;
      const same = plan.twigs.length === again.twigs.length && plan.twigs.every((twig, i) => {
        return twig.x0 === again.twigs[i].x0 && twig.y0 === again.twigs[i].y0 && twig.x1 === again.twigs[i].x1 && twig.y1 === again.twigs[i].y1;
      });
      return {
        twigs: plan.twigs.length,
        leaves: plan.leaves.length,
        worst: worst,
        opacity: plan.opacity,
        same: same
      };
    });
    assert.ok(report.twigs >= 4, JSON.stringify(report));
    assert.ok(report.leaves >= 12 && report.leaves <= 180, JSON.stringify(report));
    assert.ok(report.worst <= 1.5, 'a decorative twig floated off the wood: ' + JSON.stringify(report));
    assert.strictEqual(report.opacity, 0.55);
    assert.strictEqual(report.same, true, 'a second plan moved attached decorative twigs');
    await p._ctx.close();
  });

  await test('ginkgo decorative leaves follow the learner mix and stay click-through', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.decorativePlan && window.GinkgoLive, { timeout: 20000 });
    const mix = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const order = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
      const mixRow = ['soon', 'soon', 'soon', 'soon', 'unpracticed', 'practiced', 'practiced', 'level1', 'level2', 'mastered'];
      const chapters = {};
      const states = {};
      ['c1', 'c2'].forEach((course, index) => {
        chapters[course] = mixRow.map((state, i) => ({ id: course + '-ch' + i, title: 'Ch ' + i, skills: [course + '-s' + i] }));
        states['s' + index] = mixRow.slice();
      });
      const shape = {
        version: 1,
        trunk: { height: 520, base_half_width: 34, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Math', base_t: 0.72, side: 'right', angle: 48, length: 340, bend: -36 }],
        shoots: [
          { id: 's0', limb: 'limb', t: 0.32, angle: -18, length: 260, course: 'c1' },
          { id: 's1', limb: 'limb', t: 0.7, angle: 22, length: 240, course: 'c2' }
        ]
      };
      const model = R.layout(shape, chapters, {});
      const plan = R.decorativePlan(model, { states: states, learner: 'ada' });
      const again = R.decorativePlan(model, { states: states, learner: 'ada' });
      const soon = { s0: Array(10).fill('soon'), s1: Array(10).fill('soon') };
      const shifted = R.decorativePlan(model, { states: soon, learner: 'ada' });
      const stageShape = {
        version: 1,
        leaf_scale: 6,
        trunk: { height: 40, base_half_width: 6, top_half_width: 3 },
        limbs: [{ id: 'limb', discipline: 'M', base_t: 1, side: 'right', angle: 0, length: 10, bend: 0 }],
        shoots: [{ id: 's0', limb: 'limb', t: 1, angle: 0, length: 90, course: 'c1' }]
      };
      const stageChapters = { c1: [0, 1, 2, 3].map(i => ({ id: 'ch' + i, title: 'C', skills: ['s' + i] })) };
      const grown = R.layout(stageShape, stageChapters, { states: { s0: Array(4).fill('level2') } });
      const buds = R.layout(stageShape, stageChapters, { states: { s0: Array(4).fill('soon') } });
      const grownPlan = R.decorativePlan(grown, { states: states, learner: 'ada' });
      const budPlan = R.decorativePlan(buds, { states: soon, learner: 'ada' });
      const boundsMoved = grown.bounds.minX !== buds.bounds.minX
        || grown.bounds.maxX !== buds.bounds.maxX
        || grown.bounds.minY !== buds.bounds.minY
        || grown.bounds.maxY !== buds.bounds.maxY;
      const stageStable = grownPlan.leaves.length > 0
        && grownPlan.layoutStamp === budPlan.layoutStamp
        && grownPlan.leaves.length === budPlan.leaves.length
        && grownPlan.leaves.every((leaf, i) => leaf.x === budPlan.leaves[i].x && leaf.y === budPlan.leaves[i].y && leaf.rot === budPlan.leaves[i].rot);
      const other = R.decorativePlan(model, { states: states, learner: 'bea' });
      const signedOut = R.decorativePlan(model, { states: states, learner: '' });
      const signedOutAgain = R.decorativePlan(model, { states: states, learner: '' });
      const total = order.reduce((sum, key) => sum + plan.source[key], 0);
      const ratioOk = order.every(key => Math.abs(plan.counts[key] - plan.leaves.length * plan.source[key] / total) < 1.01);
      const samePos = plan.leaves.every((leaf, i) => leaf.x === again.leaves[i].x && leaf.y === again.leaves[i].y && leaf.rot === again.leaves[i].rot && leaf.scale === again.leaves[i].scale);
      let overlaps = 0;
      const reals = [];
      model.shoots.forEach(shoot => shoot.leaves.forEach(leaf => {
        reals.push({ fan: R.leafUserPoint(leaf, 0, -34), r: leaf.clearRadius > 0 ? leaf.clearRadius * 0.72 : Math.abs(leaf.scale) * 48 });
      }));
      plan.leaves.forEach(leaf => {
        reals.forEach(real => {
          if (Math.hypot(leaf.fanX - real.fan.x, leaf.fanY - real.fan.y) < real.r * 0.9) overlaps += 1;
        });
      });
      function labelPad(clear, chars) {
        if (!clear) return null;
        const span = 24 + chars * 16;
        const x0 = clear.ox < 0 ? clear.x - span : clear.x - 6;
        const x1 = clear.ox < 0 ? clear.x + 6 : clear.x + span;
        return { x0: x0, y0: clear.y - 22, x1: x1, y1: clear.y + 18 };
      }
      let labelHits = 0;
      const pads = [];
      model.limbs.forEach(limb => {
        const pad = labelPad(limb.labelClear, String(limb.discipline || limb.id).length);
        if (pad) pads.push(pad);
      });
      model.shoots.forEach(shoot => {
        const pad = labelPad(shoot.labelClear, String(shoot.course || '').length + 2);
        if (pad) pads.push(pad);
      });
      plan.leaves.forEach(leaf => {
        pads.forEach(pad => {
          if (leaf.fanX >= pad.x0 && leaf.fanX <= pad.x1 && leaf.fanY >= pad.y0 && leaf.fanY <= pad.y1) labelHits += 1;
        });
      });
      document.documentElement.classList.add('sky-day');
      document.documentElement.classList.remove('night-ui', 'sky-night');
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'decorFixture';
      svg.setAttribute('width', '900');
      svg.setAttribute('height', '700');
      svg.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px;z-index:40;background:#102033';
      const camera = document.createElementNS(NS, 'g');
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const bounds = model.bounds;
      const tx = 20 - bounds.minX;
      const ty = 20 - bounds.minY;
      camera.setAttribute('transform', 'translate(' + tx + ' ' + ty + ')');
      const opts = {
        states: states,
        learner: 'ada',
        decor: true,
        zoom: 1,
        dpr: 1,
        reducedMotion: true,
        labelLayers: true,
        labels: { c1: 'One', c2: 'Two' },
        view: { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY },
        viewW: 900,
        viewH: 700
      };
      R.draw(svg, model, opts);
      const beforeBuild = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, opts);
      await R.ensureDecor(svg, model, opts);
      const snap = R.decorSnapshot(svg);
      const host = svg.querySelector('#decorLayer');
      const canvas = host.querySelector('canvas');
      const fo = host.querySelector('foreignObject');
      const fx = +fo.getAttribute('x');
      const fy = +fo.getAttribute('y');
      const fw = +fo.getAttribute('width');
      const fh = +fo.getAttribute('height');
      let alpha = 0;
      const ctx = canvas.getContext('2d');
      for (let i = 0; i < snap.leaves.length; i++) {
        const leaf = snap.leaves[i];
        const px = Math.round((leaf.fanX - fx) / fw * (canvas.width - 1));
        const py = Math.round((leaf.fanY - fy) / fh * (canvas.height - 1));
        if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue;
        /* Small attached leaves can put the fan centroid on a translucent
           edge. Read a 3 px neighborhood so day opacity is the leaf fill. */
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const sx = px + dx;
            const sy = py + dy;
            if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) continue;
            alpha = Math.max(alpha, ctx.getImageData(sx, sy, 1, 1).data[3]);
          }
        }
      }
      const rect = svg.getBoundingClientRect();
      function clientOf(x, y) {
        return { x: rect.left + tx + x, y: rect.top + ty + y };
      }
      let decorPass = 0;
      let decorHitLeaf = 0;
      snap.leaves.forEach(leaf => {
        const at = clientOf(leaf.fanX, leaf.fanY);
        const el = document.elementFromPoint(at.x, at.y);
        const leafNode = el && el.closest && el.closest('.leaf');
        const badge = el && el.closest && el.closest('.label-badge');
        if (!leafNode && !badge) decorPass += 1;
        else decorHitLeaf += 1;
      });
      const real = model.shoots[0].leaves[0];
      const realFan = R.leafUserPoint(real, 0, -28);
      const realAt = clientOf(realFan.x, realFan.y);
      const realEl = document.elementFromPoint(realAt.x, realAt.y);
      const realLeaf = !!(realEl && realEl.closest && realEl.closest('.leaf'));
      const badgeNode = svg.querySelector('#labelLayers .label-badge');
      let badgeHit = false;
      if (badgeNode) {
        const bx = (+badgeNode.getAttribute('data-x0') + +badgeNode.getAttribute('data-x1')) / 2;
        const by = (+badgeNode.getAttribute('data-y0') + +badgeNode.getAttribute('data-y1')) / 2;
        const at = clientOf(bx, by);
        const el = document.elementFromPoint(at.x, at.y);
        badgeHit = !!(el && el.closest && el.closest('.label-badge'));
      }
      const far = R.decorSnapshot(svg);
      R.draw(svg, model, Object.assign({}, opts, { view: { minX: 1e6, minY: 1e6, maxX: 1e6 + 10, maxY: 1e6 + 10 } }));
      const culled = svg.querySelector('#decorLayer').getAttribute('data-culled') === '1';
      R.draw(svg, model, opts);
      const shown = svg.querySelector('#decorLayer').getAttribute('data-culled') !== '1';
      document.documentElement.classList.remove('sky-day');
      document.documentElement.classList.add('night-ui');
      const dayBuilds = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, opts);
      const nightSnap = R.decorSnapshot(svg);
      await new Promise(resolve => setTimeout(resolve, 40));
      const afterLate = R.decorStats(svg).builds;
      const bucketSame = R.decorZoomBucket(4) === R.decorZoomBucket(4.6);
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 4 }));
      const zoomBuilds = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 4.6 }));
      const stayed = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 0.35 }));
      const entries = R.decorStats(svg).entries;
      const panOpts = Object.assign({}, opts, { zoom: 0.35, dpr: 1, viewW: 900, viewH: 700 });
      R.draw(svg, model, panOpts);
      const panOk = await R.ensurePanBitmap(svg, model, panOpts);
      const showing = panOk && R.usePanBitmap(svg, model, 0.35, true, panOpts);
      const composited = R.decorComposited(svg);
      let panAlpha = 0;
      if (panOk) {
        nightSnap.leaves.forEach(leaf => {
          const pixel = R.panPixel(svg, leaf.fanX, leaf.fanY);
          if (pixel) panAlpha = Math.max(panAlpha, pixel.a);
        });
      }
      const panHidden = svg.querySelector('#decorLayer').getAttribute('data-pan') === '1';
      R.usePanBitmap(svg, model, 0.35, false, panOpts);
      const panReleased = svg.querySelector('#decorLayer').getAttribute('data-pan') !== '1';
      const anims = document.getAnimations().filter(anim => {
        const node = anim.effect && anim.effect.target;
        return node && node.closest && node.closest('#decorFixture #decorLayer');
      }).length;
      svg.remove();
      return {
        leaves: plan.leaves.length,
        twigs: plan.twigs.length,
        ratioOk,
        samePos,
        layoutStable: plan.layoutStamp === shifted.layoutStamp,
        boundsMoved,
        stageStable,
        signedOutStable: signedOut.layoutStamp === signedOutAgain.layoutStamp,
        statesShift: plan.stateStamp !== shifted.stateStamp,
        learnerDiff: plan.layoutStamp !== other.layoutStamp,
        signedOut: signedOut.learner === '',
        overlaps,
        labelHits,
        ready: snap.ready,
        pointer: snap.pointerEvents,
        opacity: snap.opacity,
        alpha,
        leafNodes: snap.leafNodes,
        sparkles: snap.sparkles,
        buildsOnce: R.decorStats(svg).builds >= 0 && snap.builds === beforeBuild + 1,
        decorPass,
        decorHitLeaf,
        realLeaf,
        badgeHit: badgeNode ? badgeHit : true,
        hadBadge: !!badgeNode,
        culled,
        shown,
        night: nightSnap.night,
        nightOpacity: nightSnap.opacity,
        dayBuilds,
        afterLate,
        nightBuilds: nightSnap.builds,
        bucketSame,
        zoomBuilds,
        stayed,
        entries,
        cacheMax: R.DECOR_CACHE_MAX,
        panOk,
        showing,
        composited,
        panAlpha,
        panHidden,
        panReleased,
        anims,
        farLeaves: far.leaves.length
      };
    });
    assert.ok(mix.leaves >= 8 && mix.twigs >= 2, JSON.stringify(mix));
    assert.strictEqual(mix.ratioOk, true, JSON.stringify(mix));
    assert.strictEqual(mix.samePos, true, 'a second plan moved the leaves');
    assert.strictEqual(mix.layoutStable, true, 'progress changed decorative positions');
    assert.strictEqual(mix.boundsMoved, true, 'the fixture did not change stage bounds');
    assert.strictEqual(mix.stageStable, true, 'a relayout at a new stage moved decorative leaves');
    assert.strictEqual(mix.signedOutStable, true, 'the signed-out crown moved');
    assert.strictEqual(mix.statesShift, true, 'a new ratio kept the old states');
    assert.strictEqual(mix.learnerDiff, true, 'a second learner reused the first placement');
    assert.strictEqual(mix.signedOut, true);
    assert.strictEqual(mix.overlaps, 0, 'decorative fans sit on real leaves');
    assert.strictEqual(mix.labelHits, 0, 'decorative fans sit on course labels');
    assert.strictEqual(mix.ready, '1');
    assert.strictEqual(mix.pointer, 'none');
    assert.strictEqual(mix.opacity, '0.55');
    assert.ok(mix.alpha > 100 && mix.alpha < 180, 'day alpha ' + mix.alpha);
    assert.strictEqual(mix.leafNodes, 0);
    assert.strictEqual(mix.sparkles, 0);
    assert.strictEqual(mix.buildsOnce, true, JSON.stringify(mix));
    assert.ok(mix.decorPass > 0, 'no decorative point was click-through ' + JSON.stringify(mix));
    assert.strictEqual(mix.realLeaf, true, 'a real leaf was not the hit');
    assert.strictEqual(mix.badgeHit, true, 'a label badge was not the hit');
    assert.strictEqual(mix.culled, true);
    assert.strictEqual(mix.shown, true);
    assert.strictEqual(mix.night, '1');
    assert.strictEqual(mix.nightOpacity, '0.64');
    assert.ok(mix.nightBuilds > mix.dayBuilds, JSON.stringify(mix));
    assert.strictEqual(mix.afterLate, mix.nightBuilds, 'a stale bitmap build mounted');
    assert.strictEqual(mix.bucketSame, true);
    assert.strictEqual(mix.stayed, mix.zoomBuilds, 'a 1.2 zoom rebuilt the bitmap');
    assert.ok(mix.entries <= mix.cacheMax, JSON.stringify(mix));
    assert.strictEqual(mix.panOk, true, JSON.stringify(mix));
    assert.strictEqual(mix.showing, true, JSON.stringify(mix));
    assert.strictEqual(mix.composited, true);
    assert.ok(mix.panAlpha > 10, 'overview bitmap missed the decorative layer ' + mix.panAlpha);
    assert.strictEqual(mix.panHidden, true);
    assert.strictEqual(mix.panReleased, true);
    assert.strictEqual(mix.anims, 0);

    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return host && host.getAttribute('data-ready') === '1' && window.GinkgoLive.stats().leaves > 20;
    }, { timeout: 20000 });
    const signed = await p.evaluate(() => {
      const order = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
      const dom = { soon: 0, unpracticed: 0, practiced: 0, level1: 0, level2: 0, mastered: 0 };
      const counts = window.GinkgoLive.stateCounts();
      order.forEach(key => { dom[key] = counts[key] || 0; });
      dom.unpracticed += counts.ready || 0;
      const snap = window.GinkgoRender.decorSnapshot(document.getElementById('ginkgoTree'));
      return {
        dom: dom,
        source: snap.source,
        stamp: snap.layoutStamp,
        pointer: snap.pointerEvents,
        sparkles: snap.sparkles,
        leafNodes: snap.leafNodes
      };
    });
    assert.deepStrictEqual(signed.source, signed.dom, JSON.stringify(signed));
    assert.strictEqual(signed.pointer, 'none');
    assert.strictEqual(signed.sparkles, 0);
    assert.strictEqual(signed.leafNodes, 0);
    const decorClick = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const snap = window.GinkgoRender.decorSnapshot(svg);
      const cam = window.GinkgoLive.camera();
      const rect = svg.getBoundingClientRect();
      for (let i = 0; i < snap.leaves.length; i++) {
        const leaf = snap.leaves[i];
        const x = rect.left + cam.x + leaf.fanX * cam.k;
        const y = rect.top + cam.y + leaf.fanY * cam.k;
        if (x < rect.left || y < rect.top || x > rect.right || y > rect.bottom) continue;
        const el = document.elementFromPoint(x, y);
        if (!el || (el.closest && (el.closest('.leaf') || el.closest('.label-badge')))) continue;
        return { x: x, y: y };
      }
      return null;
    });
    assert.ok(decorClick, 'no on-screen decorative leaf was free of a real hit target');
    await p.mouse.click(decorClick.x, decorClick.y);
    const quiet = await p.evaluate(() => document.getElementById('panel').classList.contains('open'));
    assert.strictEqual(quiet, false, 'a decorative leaf opened the panel');
    const skill = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(skill && skill.x > 0, JSON.stringify(skill));
    await p.mouse.click(skill.x, skill.y);
    await p.waitForSelector('#panel.open #panelTitle', { timeout: 4000 });
    const opened = await p.evaluate(() => document.getElementById('panelTitle').textContent);
    assert.ok(opened && opened.length > 0, opened);
    const stamp = signed.stamp;
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const reloaded = await p.evaluate(() => {
      const snap = window.GinkgoRender.decorSnapshot(document.getElementById('ginkgoTree'));
      return snap.layoutStamp;
    });
    assert.strictEqual(reloaded, stamp, 'reload moved the decorative crown');
    await p._ctx.close();
  });

  await test('ginkgo hover cursor follows clickable leaves and badges', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return window.GinkgoLive && window.GinkgoRender
        && window.GinkgoLive.stats().leaves > 20
        && host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const cursorOf = () => p.evaluate(() => getComputedStyle(document.getElementById('ginkgoTree')).cursor);
    const hover = async (pt) => {
      await p.mouse.move(pt.x, pt.y);
      return cursorOf();
    };
    const spots = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      function clientOf(x, y) {
        return { x: rect.left + cam.x + x * cam.k, y: rect.top + cam.y + y * cam.k };
      }
      function inside(pt) {
        return pt && pt.x >= rect.left + 6 && pt.x <= rect.right - 6
          && pt.y >= rect.top + 6 && pt.y <= rect.bottom - 6;
      }
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      let sky = null;
      [[10, 10], [rect.width - 10, 10], [10, rect.height - 10], [rect.width * 0.5, 10]].forEach(pair => {
        if (sky) return;
        const pt = { x: rect.left + pair[0], y: rect.top + pair[1] };
        const el = document.elementFromPoint(pt.x, pt.y);
        if (!el || !el.closest || !el.closest('#ginkgoTree')) return;
        if (el.closest('.leaf') || el.closest('.label-badge') || el.closest('#trunk')) return;
        sky = pt;
      });
      const trunkNode = document.querySelector('#trunk');
      const trunkBox = trunkNode.getBoundingClientRect();
      let trunk = null;
      [0.35, 0.5, 0.65, 0.8].forEach(t => {
        if (trunk) return;
        const pt = { x: trunkBox.left + trunkBox.width / 2, y: trunkBox.top + trunkBox.height * t };
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf') || el.closest('.label-badge'))) return;
        trunk = pt;
      });
      const snap = window.GinkgoRender.decorSnapshot(svg);
      let decor = null;
      ((snap && snap.leaves) || []).forEach(item => {
        if (decor) return;
        const pt = clientOf(item.fanX, item.fanY);
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf[data-skill]') || el.closest('.label-badge'))) return;
        decor = pt;
      });
      return { leaf: leaf, sky: sky, trunk: trunk, decor: decor, k: cam.k };
    });
    assert.ok(spots.leaf && spots.leaf.x > 0, JSON.stringify(spots));
    assert.ok(spots.sky, 'no empty sky point on the tree');
    assert.ok(spots.trunk, 'no trunk point free of a clickable target');
    assert.ok(spots.decor, 'no decorative leaf free of a clickable target');
    assert.strictEqual(await hover(spots.leaf), 'pointer', 'hovering a playable leaf sets pointer');
    assert.strictEqual(await hover(spots.leaf), 'pointer', 'a second hover on the same leaf keeps pointer');
    assert.strictEqual(await hover(spots.sky), 'grab', 'hovering sky keeps grab');
    assert.strictEqual(await hover(spots.trunk), 'grab', 'hovering the trunk keeps grab');
    assert.strictEqual(await hover(spots.decor), 'grab', 'hovering a decorative leaf keeps grab');
    assert.strictEqual(await hover(spots.leaf), 'pointer');
    assert.strictEqual(await hover(spots.sky), 'grab', 'leaving the clickable target restores grab');
    await p.mouse.move(2, 2);
    assert.strictEqual(await cursorOf(), 'grab', 'leaving the tree restores grab');

    await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      const rect = svg.getBoundingClientRect();
      window.GinkgoLive.zoomAt(4, leaf.x - rect.left, leaf.y - rect.top);
    });
    await p.waitForFunction(() => document.querySelector('#ginkgoTree .label-badge[data-x0]'), { timeout: 4000 });
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 120)));
    const zoomed = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      const badge = [...svg.querySelectorAll('#labelLayers .label-badge[data-x0]')].find(node => {
        const box = node.getBoundingClientRect();
        const pt = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        if (!(box.width > 4 && box.height > 4
          && pt.x >= rect.left + 8 && pt.x <= rect.right - 8
          && pt.y >= rect.top + 8 && pt.y <= rect.bottom - 8)) return false;
        const top = document.elementFromPoint(pt.x, pt.y);
        return !!(top && (top === svg || svg.contains(top)));
      });
      if (!badge) return { leaf: window.GinkgoLive.clientPoint('sinusoid-resp'), badge: null, k: cam.k };
      const box = badge.getBoundingClientRect();
      return {
        leaf: window.GinkgoLive.clientPoint('sinusoid-resp'),
        badge: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        k: cam.k
      };
    });
    assert.ok(zoomed.k > spots.k, JSON.stringify(zoomed));
    assert.ok(zoomed.badge, 'no on-screen label badge after zoom');
    assert.strictEqual(await hover(zoomed.leaf), 'pointer', 'zoomed-in leaf hover sets pointer');
    assert.strictEqual(await hover(zoomed.badge), 'pointer', 'hovering a clickable label badge sets pointer');

    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    assert.strictEqual(await hover(zoomed.leaf), 'pointer', 'night mode keeps the leaf pointer cursor');
    await p.evaluate(() => window.SkillgroveSky.setPref('light'));

    await p.evaluate(pt => {
      document.getElementById('ginkgoTree').dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 9, clientX: pt.x, clientY: pt.y, pointerType: 'touch', bubbles: true
      }));
    }, zoomed.leaf);
    assert.strictEqual(await cursorOf(), 'grab', 'a touch pointer does not stick the pointer cursor');
    assert.strictEqual(await hover(zoomed.leaf), 'pointer');
    await p.evaluate(() => {
      document.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 11, clientX: 8, clientY: 8, pointerType: 'touch', bubbles: true
      }));
    });
    assert.strictEqual(await cursorOf(), 'pointer', 'a touch elsewhere does not clear the mouse hover cursor');

    await p.evaluate(() => window.GinkgoLive.setCovered(true));
    assert.strictEqual(await cursorOf(), 'grab', 'covering the tree restores grab');
    await p.evaluate(() => window.GinkgoLive.setCovered(false));
    /* Uncover reads the latest document pointer sample, not the pre-cover hit. */
    assert.strictEqual(await cursorOf(), 'pointer', 'uncovering restores the hover cursor under a stationary pointer');
    const afterCover = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.strictEqual(await hover(afterCover), 'pointer');
    await p.evaluate(() => window.GinkgoLive.fit());
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
    const afterFit = await p.evaluate(pt => {
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      return {
        cursor: getComputedStyle(document.getElementById('ginkgoTree')).cursor,
        stillOnLeaf: !!(leaf && Math.hypot(leaf.x - pt.x, leaf.y - pt.y) < 8)
      };
    }, afterCover);
    assert.strictEqual(afterFit.stillOnLeaf, false, JSON.stringify(afterFit));
    assert.strictEqual(afterFit.cursor, 'grab', 'fit under a stationary pointer restores grab ' + JSON.stringify(afterFit));

    const dragSky = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const samples = [
        [rect.left + rect.width * 0.55, rect.top + 24],
        [rect.left + rect.width * 0.7, rect.top + rect.height * 0.2],
        [rect.left + rect.width * 0.5, rect.top + rect.height * 0.15]
      ];
      for (let i = 0; i < samples.length; i++) {
        const pt = { x: samples[i][0], y: samples[i][1] };
        const top = document.elementFromPoint(pt.x, pt.y);
        if (top && (top === svg || svg.contains(top))) return pt;
      }
      return null;
    });
    assert.ok(dragSky, 'no on-tree point to start a drag');
    await p.mouse.move(dragSky.x, dragSky.y);
    await p.mouse.down();
    await p.mouse.move(dragSky.x + 48, dragSky.y + 28);
    assert.strictEqual(await cursorOf(), 'grabbing', 'dragging keeps grabbing');
    await p.mouse.up();
    assert.strictEqual(await cursorOf(), 'grab', 'release over sky restores grab');
    const leafAfter = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.move(leafAfter.x, leafAfter.y);
    await p.mouse.down();
    await p.mouse.move(leafAfter.x + 36, leafAfter.y + 20);
    assert.strictEqual(await cursorOf(), 'grabbing', 'dragging from a leaf keeps grabbing');
    await p.mouse.up();
    const leafRelease = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.move(leafRelease.x, leafRelease.y);
    assert.strictEqual(await cursorOf(), 'pointer', 'release then hover a leaf restores pointer');
    await p._ctx.close();
  });

  await test('ginkgo shared skill draws duplicate cross-links', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const drawn = await p.evaluate(() => {
      const copies = window.GinkgoLive.leafCopies('lti-def').length;
      const hot = document.querySelectorAll('#ginkgoLinks .leaf-hot').length;
      const dups = [...document.querySelectorAll('#ginkgoLinks .dup')];
      return {
        copies,
        hot,
        dups: dups.length,
        dash: dups.every(el => (el.getAttribute('stroke-dasharray') || '').length > 0),
        gold: dups.every(el => el.getAttribute('stroke') === '#c9a227'),
        lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length
      };
    });
    assert.ok(drawn.copies >= 2, JSON.stringify(drawn));
    assert.strictEqual(drawn.hot, drawn.copies, 'every copy of the shared skill keeps a ring');
    assert.ok(drawn.dups >= 1, 'shared copies are joined by duplicate cross-links');
    assert.strictEqual(drawn.dash, true, 'duplicate links are dashed');
    assert.strictEqual(drawn.gold, true, 'duplicate links use the gold accent');
    await p._ctx.close();
  });

  await test('ginkgo hover previews highlight links', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return window.GinkgoLive && window.GinkgoLive.stats().leaves > 20
        && host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const linkSnap = () => p.evaluate(() => ({
      inn: document.querySelectorAll('#ginkgoLinks line.in').length,
      out: document.querySelectorAll('#ginkgoLinks line.out').length,
      dup: document.querySelectorAll('#ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      strokes: [...document.querySelectorAll('#ginkgoLinks line')].map(el => el.getAttribute('stroke'))
    }));
    const spots = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      function clientOf(x, y) {
        return { x: rect.left + cam.x + x * cam.k, y: rect.top + cam.y + y * cam.k };
      }
      function inside(pt) {
        return pt && pt.x >= rect.left + 6 && pt.x <= rect.right - 6
          && pt.y >= rect.top + 6 && pt.y <= rect.bottom - 6;
      }
      let sky = null;
      [[10, 10], [rect.width - 10, 10], [10, rect.height - 10], [rect.width * 0.5, 10]].forEach(pair => {
        if (sky) return;
        const pt = { x: rect.left + pair[0], y: rect.top + pair[1] };
        const el = document.elementFromPoint(pt.x, pt.y);
        if (!el || !el.closest || !el.closest('#ginkgoTree')) return;
        if (el.closest('.leaf') || el.closest('.label-badge') || el.closest('#trunk')) return;
        sky = pt;
      });
      const snap = window.GinkgoRender.decorSnapshot(svg);
      let decor = null;
      ((snap && snap.leaves) || []).forEach(item => {
        if (decor) return;
        const pt = clientOf(item.fanX, item.fanY);
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf[data-skill]') || el.closest('.label-badge'))) return;
        decor = pt;
      });
      return {
        a: window.GinkgoLive.clientPoint('sinusoid-resp'),
        b: window.GinkgoLive.clientPoint('cx-exp'),
        shared: window.GinkgoLive.clientPoint('lti-def'),
        sky,
        decor
      };
    });
    assert.ok(spots.a && spots.b && spots.shared, JSON.stringify(spots));
    assert.ok(spots.sky, 'no empty sky point on the tree');
    assert.ok(spots.decor, 'no decorative leaf free of a clickable target');

    await p.mouse.move(spots.a.x, spots.a.y);
    const hoverA = await linkSnap();
    assert.ok(hoverA.inn + hoverA.out + hoverA.dup > 0, 'hovering a playable leaf previews its links');
    assert.ok(hoverA.strokes.includes('#2f7bff') || hoverA.inn === 0, hoverA.strokes.join(','));
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const skyClear = await linkSnap();
    assert.strictEqual(skyClear.inn + skyClear.out + skyClear.dup, 0, 'moving onto sky clears hover links');
    await p.mouse.move(spots.decor.x, spots.decor.y);
    const decorClear = await linkSnap();
    assert.strictEqual(decorClear.inn + decorClear.out + decorClear.dup, 0, 'a decorative leaf shows no links');

    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', false));
    const selected = await linkSnap();
    assert.ok(selected.inn + selected.out > 0, 'the selected skill keeps its links');
    await p.mouse.move(spots.b.x, spots.b.y);
    const hoverB = await linkSnap();
    assert.ok(hoverB.hot >= selected.hot, 'hover keeps the selected rings and may add the hovered rings');
    assert.ok(
      hoverB.inn !== selected.inn || hoverB.out !== selected.out || hoverB.dup !== selected.dup || hoverB.hot !== selected.hot,
      'hovering a different leaf changes the preview links'
    );
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const restored = await linkSnap();
    assert.strictEqual(restored.inn, selected.inn, 'moving off restores the selected prerequisite links');
    assert.strictEqual(restored.out, selected.out, 'moving off restores the selected follow-up links');

    await p.mouse.move(spots.shared.x, spots.shared.y);
    const hoverShared = await linkSnap();
    assert.ok(hoverShared.dup >= 1, 'hovering a shared skill previews duplicate cross-links');
    await p.mouse.move(spots.sky.x, spots.sky.y);

    await p.mouse.move(spots.a.x, spots.a.y);
    await p.mouse.down();
    await p.mouse.move(spots.a.x + 40, spots.a.y + 24);
    const dragged = await linkSnap();
    assert.strictEqual(dragged.inn, selected.inn, 'dragging does not leave stale hover prerequisite links');
    assert.strictEqual(dragged.out, selected.out, 'dragging does not leave stale hover follow-up links');
    await p.mouse.up();
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const afterDrag = await linkSnap();
    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', false));
    const afterDragSelected = await linkSnap();
    assert.strictEqual(afterDrag.inn, afterDragSelected.inn, 'dragging does not leave hover links from another leaf');
    assert.strictEqual(afterDrag.out, afterDragSelected.out, 'dragging restores the selected follow-up links');
    await p.mouse.move(2, 2);
    const left = await linkSnap();
    assert.strictEqual(left.inn, afterDragSelected.inn, 'leaving the tree restores the selected links');
    await p._ctx.close();
  });

  await test('ginkgo highlight links toggle persists', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const beforeProgress = await p.evaluate(() => localStorage.getItem('skilltree.progress.v1'));
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const on = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      toggles: document.querySelectorAll('#ginkgoLinksToggle').length
    }));
    assert.strictEqual(on.pressed, 'true', 'highlight links default on');
    assert.ok(on.lines > 0, 'selected shared skill draws lines while the toggle is on');
    assert.ok(on.hot >= 2, 'selected copies keep rings');
    assert.strictEqual(on.toggles, 1);
    await p.click('#ginkgoLinksToggle');
    const off = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks,
      progress: localStorage.getItem('skilltree.progress.v1')
    }));
    assert.strictEqual(off.pressed, 'false');
    assert.strictEqual(off.lines, 0, 'toggling off hides in, out, and duplicate lines');
    assert.strictEqual(off.hot, on.hot, 'toggling off keeps the selected rings');
    assert.strictEqual(off.ui, false);
    assert.strictEqual(off.progress, beforeProgress, 'the toggle does not write progress');
    await p.click('#ginkgoLinksToggle');
    await p.click('#ginkgoLinksToggle');
    const offAgain = await p.evaluate(() => document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length);
    assert.strictEqual(offAgain, 0, 'a second off toggle stays off');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const reloaded = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks
    }));
    assert.strictEqual(reloaded.pressed, 'false');
    assert.strictEqual(reloaded.ui, false);
    assert.strictEqual(reloaded.lines, 0, 'the off state survives reload');
    assert.ok(reloaded.hot >= 2, 'reload still rings the selected copies');
    await p.click('#ginkgoLinksToggle');
    const restored = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks
    }));
    assert.strictEqual(restored.pressed, 'true');
    assert.strictEqual(restored.ui, true);
    assert.ok(restored.lines > 0, 'toggling back on restores the lines immediately');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open');
    const uncovered = await p.evaluate(() => {
      const toggle = document.getElementById('ginkgoLinksToggle').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const hit = document.elementFromPoint(toggle.left + toggle.width / 2, toggle.top + toggle.height / 2);
      return {
        clearOfPanel: toggle.right <= panel.left + 1 || toggle.left >= panel.right - 1
          || toggle.bottom <= panel.top + 1 || toggle.top >= panel.bottom - 1,
        hitsToggle: !!(hit && hit.closest && hit.closest('#ginkgoLinksToggle'))
      };
    });
    assert.strictEqual(uncovered.clearOfPanel, true, 'the links toggle stays clear of the open skill panel');
    assert.strictEqual(uncovered.hitsToggle, true, 'the links toggle stays clickable while the panel is open');
    await p.click('#ginkgoLinksToggle');
    const hiddenWhileOpen = await p.evaluate(() => document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length);
    assert.strictEqual(hiddenWhileOpen, 0, 'the toggle still hides lines while the panel is open');
    await p._ctx.close();
  });

  await test('ginkgo mobile tap highlights without stuck hover', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 600 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const phone = await p.evaluate(() => {
      const toggle = document.getElementById('ginkgoLinksToggle').getBoundingClientRect();
      const zoom = document.querySelector('.zoomctl').getBoundingClientRect();
      const view = document.getElementById('treeView').getBoundingClientRect();
      return {
        toggleOnScreen: toggle.width > 0 && toggle.bottom <= window.innerHeight + 1
          && toggle.right <= window.innerWidth + 1 && toggle.left >= 0,
        zoomOnScreen: zoom.width > 0 && zoom.bottom <= window.innerHeight + 1,
        overlap: !(toggle.right < zoom.left || toggle.left > zoom.right || toggle.bottom < zoom.top || toggle.top > zoom.bottom),
        aboveZoom: toggle.bottom <= zoom.top + 1,
        viewH: view.height
      };
    });
    assert.strictEqual(phone.toggleOnScreen, true, 'the links toggle stays on screen at 390×600');
    assert.strictEqual(phone.zoomOnScreen, true, 'zoom controls stay on screen at 390×600');
    assert.strictEqual(phone.overlap, false, 'the links toggle does not cover the zoom controls');
    assert.strictEqual(phone.aboveZoom, true, 'the links toggle sits above the zoom controls at 390×600');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(point && point.x > 0 && point.y > 0, JSON.stringify(point));
    await p.evaluate(pt => {
      const svg = document.getElementById('ginkgoTree');
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 21, pointerType: 'touch', clientX: pt.x, clientY: pt.y, bubbles: true, button: 0
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 21, pointerType: 'touch', clientX: pt.x, clientY: pt.y, bubbles: true, button: 0
      }));
    }, point);
    await p.waitForSelector('#panel.open #panelTitle', { timeout: 4000 });
    const tapped = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length,
      hoverDup: document.querySelectorAll('#ginkgoLinks .dup').length
    }));
    assert.ok(tapped.title.includes('Sinusoidal steady state'), tapped.title);
    assert.ok(tapped.hot >= 1, 'a touch tap still rings the selected leaf');
    assert.ok(tapped.lines > 0, 'a touch tap still draws the selected skill links');
    await p.evaluate(() => {
      document.getElementById('ginkgoTree').dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 22, pointerType: 'touch', clientX: 20, clientY: 20, bubbles: true
      }));
    });
    const afterTouch = await p.evaluate(() => ({
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length
    }));
    assert.strictEqual(afterTouch.hot, tapped.hot, 'a later touch move does not stick a hover ring set');
    assert.strictEqual(afterTouch.lines, tapped.lines, 'a later touch move does not stick hover links');
    await p._ctx.close();
  });

  function fixtureUniversityShape() {
    return {
      version: 1,
      leaf_scale: 8,
      trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
      limbs: [{ id: 'mech', discipline: 'Mechanical Eng.', base_t: 0.4, side: 'right', angle: 50, length: 240, bend: -20 }],
      shoots: [
        { id: 'shoot-feedback', limb: 'mech', t: 0.7, angle: -20, length: 120, course: 'me132' },
        { id: 'shoot-ee', limb: 'mech', t: 0.4, angle: 15, length: 90, course: 'ee105-ucb' }
      ]
    };
  }

  function fixtureBerkeleyOverride() {
    return {
      version: 1,
      shoots: {
        'shoot-feedback': { t: 0.55, length: 160 },
        'shoot-ee': { hidden: true }
      },
      addShoots: [
        { id: 'shoot-nlo', limb: 'mech', t: 0.25, angle: 30, length: 80, course: 'nlo-tugraz' }
      ]
    };
  }

  async function openGinkgoWithShape(opts) {
    const viewport = (opts && opts.viewport) || { width: 1280, height: 800 };
    const seed = opts && opts.seed ? opts.seed : null;
    const p = await newPage(seed, { virtual: true, viewport });
    await p.evaluateOnNewDocument((shape, override, mode, delay) => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, init) {
        const name = String(url);
        if (name.indexOf('tree-shape.berkeley.json') !== -1) {
          const send = () => {
            if (mode === '404') return Promise.resolve(new Response('missing', { status: 404 }));
            return Promise.resolve(new Response(JSON.stringify(override), {
              status: 200,
              headers: { 'Content-Type': 'application/json' }
            }));
          };
          if (delay) return new Promise(resolve => setTimeout(resolve, delay)).then(send);
          return send();
        }
        if (/tree-shape\.json(?:\?|$)/.test(name) && name.indexOf('tree-shape.') === name.lastIndexOf('tree-shape.')) {
          return Promise.resolve(new Response(JSON.stringify(shape), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        }
        return orig(url, init);
      };
    }, fixtureUniversityShape(), fixtureBerkeleyOverride(), (opts && opts.overrideMode) || 'ok', (opts && opts.delay) || 0);
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoTree'), { timeout: 20000 });
    return p;
  }

  async function liveCourses(p) {
    return p.evaluate(() => ({
      university: window.__skillgrove.university.choice(),
      feedback: window.GinkgoLive.courseForShoot('shoot-feedback'),
      ee: window.GinkgoLive.courseForShoot('shoot-ee'),
      nlo: window.GinkgoLive.courseForShoot('shoot-nlo'),
      am08Leaf: !!window.GinkgoLive.leaf('discrete-time'),
      meLeaf: !!window.GinkgoLive.leaf('me-m01'),
      nloLeaf: !!window.GinkgoLive.leaf('optimization-problem-formulation'),
      eeLeaf: !!window.GinkgoLive.leaf('rc-lpf'),
      warn: (document.getElementById('warnbar') || {}).style.display || '',
      warnText: (document.getElementById('warnbar') || {}).textContent || ''
    }));
  }

  await test('ginkgo generic view resolves the feedback shoot to am08', async () => {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 600 }]) {
      const p = await openGinkgoWithShape({ viewport });
      const generic = await liveCourses(p);
      assert.strictEqual(generic.university, 'generic', JSON.stringify(viewport));
      assert.strictEqual(generic.feedback, 'am08', JSON.stringify(generic));
      assert.strictEqual(generic.am08Leaf, true, 'generic view draws the textbook skill on the feedback shoot');
      assert.strictEqual(generic.meLeaf, false, 'generic view does not keep the Berkeley-only skill');
      assert.strictEqual(await p.evaluate(() => window.GinkgoLive.fitSearchTarget('course', 'am08')), true);
      await p._ctx.close();
    }
  });

  await test('ginkgo missing university override falls back with no error banner', async () => {
    const p = await openGinkgoWithShape({ overrideMode: '404' });
    await openTreeScope(p);
    await p.select('#universitySelect', 'Berkeley');
    await p.waitForFunction(() => window.__skillgrove.university.choice() === 'Berkeley');
    await sleep(200);
    const missing = await liveCourses(p);
    assert.strictEqual(missing.feedback, 'me132');
    assert.strictEqual(missing.meLeaf, true);
    assert.strictEqual(missing.ee, 'ee105-ucb');
    assert.ok(!missing.warnText, missing.warnText);
    assert.notStrictEqual(missing.warn, 'block');
    await p._ctx.close();
  });

  await test('ginkgo university override moves hides and adds shoots', async () => {
    const seed = T({ 'lti-def': { tier: 4, history: [] } });
    const p = await openGinkgoWithShape({ seed });
    const before = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    await openTreeScope(p);
    await p.select('#universitySelect', 'Berkeley');
    await p.waitForFunction(() => window.GinkgoLive.courseForShoot('shoot-nlo') === 'nlo-tugraz', { timeout: 8000 });
    const applied = await liveCourses(p);
    assert.strictEqual(applied.feedback, 'me132');
    assert.strictEqual(applied.ee, '');
    assert.strictEqual(applied.nlo, 'nlo-tugraz');
    assert.strictEqual(applied.nloLeaf, true);
    assert.strictEqual(applied.eeLeaf, false);
    const after = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    assert.strictEqual(after.skills['lti-def'].tier, before.skills['lti-def'].tier);
    await p.select('#universitySelect', 'Berkeley');
    await sleep(150);
    assert.strictEqual(await p.evaluate(() => window.GinkgoLive.courseForShoot('shoot-nlo')), 'nlo-tugraz');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.courseForShoot('shoot-nlo') === 'nlo-tugraz', { timeout: 20000 });
    await p._ctx.close();
  });

  await test('ginkgo rapid university switch keeps the latest shape', async () => {
    const p = await openGinkgoWithShape({ delay: 700 });
    await openTreeScope(p);
    await p.select('#universitySelect', 'Berkeley');
    await p.select('#universitySelect', 'generic');
    await sleep(1000);
    const latest = await liveCourses(p);
    assert.strictEqual(latest.university, 'generic');
    assert.strictEqual(latest.feedback, 'am08');
    assert.strictEqual(latest.nlo, '');
    assert.strictEqual(latest.ee, 'ee105-ucb');
    await p.evaluate(() => window.__skillgrove && document.getElementById('ginkgoTree'));
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('bode'));
    if (point) {
      await p.mouse.click(point.x, point.y);
      await sleep(200);
    }
    await p._ctx.close();
  });
}

module.exports = { live };
