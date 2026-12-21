/**
 * Ginkgo overview, zoom, Phase 7 scale LOD, and Phase 5 start-here at the trunk base.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function overview(ctx) {
  const {
    path,
    assert,
    BASE_URL,
    clickReady,
    newPage,
    test,
    sleep,
  } = ctx;

  await test('ginkgo zoomed-out labels sit inside the overview bitmap', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      return window.GinkgoLive && window.GinkgoRender
        && window.GinkgoLive.stats().leaves > 20;
    }, { timeout: 20000 });
    await p.evaluate(() => window.GinkgoLive.fit());
    await p.waitForFunction(() => window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 8000 });
    const contain = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const world = document.getElementById('treeWorld');
      const canvas = document.getElementById('ginkgoLeafCanvas') || svg;
      const hidden = world.style.display;
      world.style.display = '';
      const cam = window.GinkgoLive.camera();
      const svgRect = svg.getBoundingClientRect();
      const crect = canvas.getBoundingClientRect();
      let treeMinX = Infinity;
      let treeMinY = Infinity;
      let treeMaxX = -Infinity;
      let treeMaxY = -Infinity;
      for (let i = 0; i < world.children.length; i++) {
        const child = world.children[i];
        if (child.id === 'labelLayers' || child.id === 'ginkgoLeafFo') continue;
        const bb = child.getBBox();
        if (!(bb.width > 0) && !(bb.height > 0)) continue;
        treeMinX = Math.min(treeMinX, bb.x);
        treeMinY = Math.min(treeMinY, bb.y);
        treeMaxX = Math.max(treeMaxX, bb.x + bb.width);
        treeMaxY = Math.max(treeMaxY, bb.y + bb.height);
      }
      const pad = 16;
      const old = {
        left: svgRect.left + cam.x + (treeMinX - pad) * cam.k,
        top: svgRect.top + cam.y + (treeMinY - pad) * cam.k,
        right: svgRect.left + cam.x + (treeMaxX + pad) * cam.k,
        bottom: svgRect.top + cam.y + (treeMaxY + pad) * cam.k
      };
      const badges = [...document.querySelectorAll('#labelLayers .label-layer:not([data-fading="1"]) .label-badge')];
      let outsideOld = 0;
      let clipped = 0;
      const names = [];
      badges.forEach(node => {
        const bb = node.getBBox();
        if (!(bb.width > 0) || !(bb.height > 0)) return;
        const x0 = svgRect.left + cam.x + bb.x * cam.k;
        const y0 = svgRect.top + cam.y + bb.y * cam.k;
        const x1 = svgRect.left + cam.x + (bb.x + bb.width) * cam.k;
        const y1 = svgRect.top + cam.y + (bb.y + bb.height) * cam.k;
        const slack = 1.5;
        if (x0 < old.left - slack || y0 < old.top - slack || x1 > old.right + slack || y1 > old.bottom + slack) outsideOld += 1;
        if (x0 < crect.left - slack || y0 < crect.top - slack || x1 > crect.right + slack || y1 > crect.bottom + slack) {
          clipped += 1;
          if (names.length < 4) names.push(node.getAttribute('aria-label'));
        }
      });
      world.style.display = hidden;
      return { badges: badges.length, outsideOld: outsideOld, clipped: clipped, names: names };
    });
    assert.ok(contain.badges > 4, JSON.stringify(contain));
    assert.ok(contain.outsideOld > 0, 'labels should extend past the tree ' + JSON.stringify(contain));
    assert.strictEqual(contain.clipped, 0, JSON.stringify(contain));
    await p._ctx.close();
  });

  await test('ginkgo trunk flanks sit in the grass', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      return window.GinkgoLive && window.GinkgoRender && document.querySelector('#trunk path')
        && window.GinkgoLive.stats().leaves > 20;
    }, { timeout: 20000 });
    const read = () => p.evaluate(() => {
      const d = document.querySelector('#trunk path').getAttribute('d').trim().split(/[\s,]+/);
      const corner = parseFloat(d[2]);
      const cam = window.GinkgoLive.camera();
      const cornerScreen = cam.y + corner * cam.k;
      const line = window.GinkgoLive.groundLine();
      return {
        corner: corner,
        line: line,
        cornerScreen: cornerScreen,
        planted: line != null && line <= cornerScreen + 0.5,
        k: cam.k
      };
    });
    await p.evaluate(() => window.GinkgoLive.fit());
    let ground = await read();
    assert.strictEqual(ground.planted, true, JSON.stringify(ground));
    await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(3, svg.clientWidth / 2, svg.clientHeight * 0.72);
    });
    ground = await read();
    assert.strictEqual(ground.planted, true, JSON.stringify(ground));
    assert.ok(ground.k > 0.5, JSON.stringify(ground));
    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    ground = await read();
    assert.strictEqual(ground.planted, true, JSON.stringify(ground));
    await p.evaluate(() => window.SkillgroveSky.setPref('light'));
    await p._ctx.close();
  });

  await test('ginkgo zoomed-in zoom stays under 50ms and settles crisp', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      return window.GinkgoLive && window.GinkgoLive.stats().leaves > 20;
    }, { timeout: 20000 });
    const heavy = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const skills = [];
      for (let i = 0; i < 800; i++) skills.push('skill-' + i);
      const chapters = { course: [{ id: 'ch', title: 'Chapter', skills: skills }] };
      const shape = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Fixture', base_t: 0.6, side: 'left', angle: 40, length: 220, bend: -12 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.5, angle: 0, length: 1400, course: 'course' }]
      };
      const model = R.layout(shape, chapters, {});
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.style.cssText = 'position:absolute;left:-4000px;top:0;width:800px;height:600px';
      const camera = document.createElementNS(NS, 'g');
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const leaf = model.shoots[0].leaves[40];
      const view = { minX: leaf.x - 50, minY: leaf.y - 50, maxX: leaf.x + 50, maxY: leaf.y + 50 };
      const opts = { view: view, labelLayers: true, reducedMotion: true, labels: {} };
      R.draw(svg, model, Object.assign({ zoom: 4 }, opts));
      const t0 = performance.now();
      R.draw(svg, model, Object.assign({ zoom: 4.6 }, opts));
      const ms = performance.now() - t0;
      const badges = svg.querySelectorAll('.label-badge').length;
      svg.remove();
      return { ms: ms, badges: badges, leaves: model.shoots[0].leaves.length };
    });
    assert.ok(heavy.leaves >= 800, JSON.stringify(heavy));
    assert.ok(heavy.badges > 0, JSON.stringify(heavy));
    assert.ok(heavy.ms < 400, 'close zoom redraw ' + heavy.ms.toFixed(1) + 'ms ' + JSON.stringify(heavy));
    const warmed = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const leaf = svg.querySelector('.leaf');
      const before = window.GinkgoLive.camera();
      const placed = window.GinkgoLive.leaf('lti-def') || window.GinkgoLive.leaf(Object.keys(window.__skillgrove.collections.data() ? {} : {})[0]);
      const wx = leaf ? parseFloat(leaf.getAttribute('data-wx')) : (placed && placed.x) || 0;
      const wy = leaf ? parseFloat(leaf.getAttribute('data-wy')) : (placed && placed.y) || 0;
      const sx = before.x + wx * before.k;
      const sy = before.y + wy * before.k;
      window.GinkgoLive.zoomAt(4 / before.k, sx, sy);
      await new Promise(resolve => setTimeout(resolve, 400));
      const text = document.querySelector('#labelLayers .label-layer:not([data-fading="1"]) .badge-text');
      const k = window.GinkgoLive.camera().k;
      const font = text ? parseFloat(text.getAttribute('font-size')) : null;
      return {
        k: k,
        font: font,
        expect: 12 / k,
        text: text ? text.textContent : '',
        use: !!svg.querySelector('.leaf use, .leaf-art use') || window.GinkgoLive.stats().lod !== 'far'
      };
    });
    assert.ok(warmed.k > 2 && warmed.use && warmed.text && Math.abs(warmed.font - warmed.expect) < 0.25, JSON.stringify(warmed));
    const timed = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const leaf = svg.querySelector('.leaf');
      const cam = window.GinkgoLive.camera();
      const placed = window.GinkgoLive.leaf('lti-def');
      const cx = cam.x + (leaf ? parseFloat(leaf.getAttribute('data-wx')) : (placed && placed.x) || 0) * cam.k;
      const cy = cam.y + (leaf ? parseFloat(leaf.getAttribute('data-wy')) : (placed && placed.y) || 0) * cam.k;
      const rows = [];
      async function step(kind, run) {
        const t0 = performance.now();
        run();
        const js = performance.now() - t0;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        rows.push({ kind: kind, js: js, total: performance.now() - t0 });
      }
      for (let i = 0; i < 6; i++) {
        const factor = i % 2 ? 1.2 : 1 / 1.2;
        await step('api', () => window.GinkgoLive.zoomAt(factor, cx, cy));
      }
      for (let i = 0; i < 4; i++) {
        const delta = i % 2 ? 24 : -24;
        await step('wheel', () => svg.dispatchEvent(new WheelEvent('wheel', {
          deltaY: delta, ctrlKey: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true
        })));
      }
      await step('button', () => document.getElementById('zIn').click());
      await step('button', () => document.getElementById('zOut').click());
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, pointerId: 4, button: 0, buttons: 1, clientX: cx, clientY: cy
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, pointerId: 4, button: 0, buttons: 1, clientX: cx + 80, clientY: cy + 30
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, pointerId: 4, button: 0, buttons: 0, clientX: cx + 80, clientY: cy + 30
      }));
      return rows;
    });
    timed.forEach(row => {
      assert.ok(row.js < 50, row.kind + ' js ' + row.js.toFixed(1));
      assert.ok(row.total < 50, row.kind + ' total ' + row.total.toFixed(1));
    });
    await p.waitForFunction(() => {
      const layer = document.querySelector('#labelLayers .label-layer:not([data-fading="1"])');
      const text = layer && layer.querySelector('.badge-text');
      const badge = text && text.closest('.label-badge');
      const world = document.getElementById('treeWorld');
      const img = document.getElementById('ginkgoPanBitmap');
      const k = window.GinkgoLive.camera().k;
      if (!text || !badge || !world || world.style.display === 'none') return false;
      if (img && img.style.display !== 'none') return false;
      if (!world.querySelector('.leaf use, .leaf-art use') && window.GinkgoLive.stats().lod === 'near') return false;
      const font = parseFloat(text.getAttribute('font-size'));
      if (!(Math.abs(font - 12 / k) < 0.25)) return false;
      return text.textContent === badge.getAttribute('aria-label') && text.textContent.length > 0;
    }, { timeout: 4000 });
    const again = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const t0 = performance.now();
      window.GinkgoLive.zoomAt(1 / 1.2, svg.clientWidth / 2, svg.clientHeight / 2);
      const first = performance.now() - t0;
      const t1 = performance.now();
      window.GinkgoLive.zoomAt(1.2, svg.clientWidth / 2, svg.clientHeight / 2);
      return { first: first, second: performance.now() - t1 };
    });
    assert.ok(again.first < 50 && again.second < 50, JSON.stringify(again));
    await p._ctx.close();
  });

  await test('ginkgo overview keeps every course label and rebuilds after remeasure', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.layout, { timeout: 20000 });
    const report = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const chapters = {
        course: [{ id: 'ch', title: 'Chapter', skills: ['one', 'two'] }]
      };
      const shape = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Physics', base_t: 0.6, side: 'left', angle: 40, length: 400, bend: -12 }],
        shoots: [{ id: 'shoot', limb: 'limb', t: 0.55, angle: 0, length: 220, course: 'course' }]
      };
      const model = R.layout(shape, chapters, {});
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '800');
      svg.setAttribute('height', '600');
      svg.style.cssText = 'position:absolute;left:-4000px;top:0;width:800px;height:600px';
      const camera = document.createElementNS(NS, 'g');
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const zoom = 0.55;
      const far = { minX: 8000, minY: 8000, maxX: 8200, maxY: 8200 };
      R.draw(svg, model, {
        zoom: zoom,
        view: far,
        labelLayers: true,
        reducedMotion: true,
        labels: { course: 'Physics for Scientists and Engineers: Electromagnetism' }
      });
      const course = svg.querySelector('[data-kind="course"]');
      const level = (svg.querySelector('.label-layer') || {}).getAttribute
        ? svg.querySelector('.label-layer').getAttribute('data-level') : '';
      const opts = { zoom: zoom, dpr: 1, viewW: 800, viewH: 600, reducedMotion: true };
      const built = await R.ensurePanBitmap(svg, model, opts);
      const matched = R.panBitmapMatches(svg, zoom, opts);
      const builds = R.panBitmapBuilds(svg);
      R.invalidateLabelCache();
      const stale = R.panBitmapMatches(svg, zoom, opts);
      svg.remove();
      return {
        course: course ? course.getAttribute('aria-label') || course.textContent : '',
        level: level,
        built: built,
        matched: matched,
        builds: builds,
        stale: stale
      };
    });
    assert.strictEqual(report.level, '1', JSON.stringify(report));
    assert.ok(report.course.indexOf('Electromagnetism') >= 0, JSON.stringify(report));
    assert.strictEqual(report.built, true, JSON.stringify(report));
    assert.strictEqual(report.matched, true, JSON.stringify(report));
    assert.strictEqual(report.stale, false, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo phase 7 spatial grid culls and hit-tests the viewport', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const report = await p.evaluate(() => {
      const Scale = window.GinkgoScale;
      const live = window.GinkgoLive;
      live.fit();
      const stats = live.stats();
      const leaf = live.leaf('lti-def');
      const point = live.clientPoint('lti-def');
      live.loadStress(10000);
      const pack = Scale.stressCatalog(10000);
      const laid = window.GinkgoRender.layout(pack.shape, pack.chapters, {});
      const index = laid.leafIndex || Scale.buildIndex(laid);
      const sample = index.list[0];
      const small = {
        minX: sample.x - 20,
        minY: sample.y - 20,
        maxX: sample.x + 20,
        maxY: sample.y + 20
      };
      const queried = Scale.queryLeaves(index, small, Scale.VIEW_PAD);
      const hit = Scale.queryPoint(index, sample.x, sample.y, 48);
      return {
        cell: Scale.LEAF_CELL,
        leaves: stats.leaves,
        queried: queried.length,
        hit: hit.length,
        lod: stats.lod,
        hasLeaf: !!leaf,
        point: !!point,
        stressLeaves: index.count,
        bySkill: !!(index.bySkill && index.bySkill[sample.skillId])
      };
    });
    assert.strictEqual(report.cell, 120);
    assert.ok(report.leaves > 20, JSON.stringify(report));
    assert.ok(report.hasLeaf && report.point, JSON.stringify(report));
    assert.strictEqual(report.stressLeaves, 10000, JSON.stringify(report));
    assert.ok(report.bySkill, JSON.stringify(report));
    assert.ok(report.queried > 0 && report.queried < 10000, 'viewport query stays off a full leaf scan ' + JSON.stringify(report));
    assert.ok(report.hit > 0 && report.hit < 10000, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo phase 7 lod atlas and viewport dom stay bounded', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const far = await p.evaluate(() => {
      window.GinkgoLive.fit();
      window.GinkgoLive.zoomAt(0.2, 400, 300);
      return {
        stats: window.GinkgoLive.stats(),
        canvas: !!document.getElementById('ginkgoLeafCanvas')
      };
    });
    const near = await p.evaluate(() => {
      const live = window.GinkgoLive;
      live.fit();
      const leaf = live.leaf('lti-def');
      const cam = live.camera();
      live.zoomAt(8 / cam.k, cam.x + leaf.x * cam.k, cam.y + leaf.y * cam.k);
      live.highlight('lti-def', true);
      return live.stats();
    });
    assert.ok(far.stats.lod === 'far' || far.stats.lod === 'mid', JSON.stringify(far));
    assert.ok(far.stats.domLeaves < far.stats.leaves, JSON.stringify(far));
    assert.strictEqual(far.canvas, true, JSON.stringify(far));
    const atlasMax = await p.evaluate(() => window.GinkgoScale.ATLAS_MAX);
    assert.ok(near.atlasEntries <= atlasMax, JSON.stringify(near));
    assert.strictEqual(near.lod, 'near', JSON.stringify(near));
    assert.ok(near.domLeaves > 0 && near.domLeaves <= near.leaves, JSON.stringify(near));
    await p.evaluate(() => {
      window.GinkgoLive.setCovered(true);
      window.GinkgoLive.setCovered(true);
    });
    const parked = await p.evaluate(() => ({
      covered: window.GinkgoLive.covered(),
      sparkle: window.GinkgoRender.sparkleRunning(),
      anims: document.getAnimations().filter(a => a.playState === 'running').length,
      domLeaves: document.querySelectorAll('#treeWorld .leaf[data-skill]').length
    }));
    assert.strictEqual(parked.covered, true);
    assert.strictEqual(parked.sparkle, false);
    assert.strictEqual(parked.domLeaves, 0, JSON.stringify(parked));
    await p.evaluate(() => window.GinkgoLive.setCovered(false));
    await p._ctx.close();
  });

  await test('ginkgo phase 7 incremental refresh updates one skill', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const before = await p.evaluate(() => ({
      copies: window.GinkgoLive.leafCopies('lti-def'),
      ident: document.getElementById('treeWorld').dataset.ident
    }));
    await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      raw.skills = raw.skills || {};
      raw.skills['lti-def'] = { tier: 4, history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(raw));
      window.GinkgoRender.resetFrameWork();
      window.GinkgoLive.refresh('lti-def');
      window.GinkgoLive.refresh('lti-def');
    });
    const after = await p.evaluate(() => ({
      copies: window.GinkgoLive.leafCopies('lti-def'),
      draws: window.GinkgoRender.frameWork().draws,
      ident: document.getElementById('treeWorld').dataset.ident,
      stats: window.GinkgoLive.stats()
    }));
    assert.ok(before.copies.length >= 1, JSON.stringify(before));
    assert.ok(after.copies.length >= 1, JSON.stringify(after));
    assert.strictEqual(after.ident, before.ident, 'a one-skill refresh keeps the same world');
    assert.ok(after.stats.leaves > 20, JSON.stringify(after.stats));
    const covered = await p.evaluate(() => {
      window.GinkgoLive.setCovered(true);
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      raw.skills = raw.skills || {};
      raw.skills['sinusoid-resp'] = { tier: 4, history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(raw));
      window.GinkgoLive.refresh('sinusoid-resp');
      window.GinkgoLive.setCovered(false);
      return window.GinkgoLive.leafCopies('sinusoid-resp');
    });
    assert.ok(covered.length >= 1, JSON.stringify(covered));
    await p._ctx.close();
  });

  await test('ginkgo phase 7 keyboard can enter a near leaf from the tree', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => {
      const live = window.GinkgoLive;
      const leaf = live.leaf('lti-def');
      const cam = live.camera();
      live.zoomAt(8 / cam.k, cam.x + leaf.x * cam.k, cam.y + leaf.y * cam.k);
    });
    await p.waitForFunction(() => window.GinkgoLive.stats().lod === 'near' && window.GinkgoLive.stats().domLeaves > 0, { timeout: 3000 });
    const report = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      svg.focus();
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const active = document.activeElement;
      const stops = document.querySelectorAll('#treeWorld .leaf[data-skill][tabindex="0"]').length;
      const cam = window.GinkgoLive.camera();
      const key = active && active.getAttribute && active.getAttribute('data-leaf');
      const placed = key && window.GinkgoLive.leaf(active.getAttribute('data-skill'));
      const sx = placed ? cam.x + placed.x * cam.k : -999;
      const sy = placed ? cam.y + placed.y * cam.k : -999;
      return {
        lod: window.GinkgoLive.stats().lod,
        tab: stops,
        dom: window.GinkgoLive.stats().domLeaves,
        onLeaf: !!(active && active.getAttribute && active.getAttribute('data-skill')),
        onScreen: sx > -24 && sy > -24 && sx < svg.clientWidth + 24 && sy < svg.clientHeight + 24
      };
    });
    assert.strictEqual(report.lod, 'near', JSON.stringify(report));
    assert.ok(report.dom > 0, JSON.stringify(report));
    assert.strictEqual(report.tab, 1, JSON.stringify(report));
    assert.strictEqual(report.onLeaf, true, JSON.stringify(report));
    assert.strictEqual(report.onScreen, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo phase 7 stress 10k and 100k leaves stay bounded', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.loadStress, { timeout: 20000 });
    const ten = await p.evaluate(() => {
      const stats = window.GinkgoLive.loadStress(10000);
      const bench = window.GinkgoLive.benchPanZoom();
      return { stats: stats, bench: bench, again: window.GinkgoLive.loadStress(10000) };
    });
    assert.strictEqual(ten.stats.leaves, 10000, JSON.stringify(ten.stats));
    assert.ok(ten.stats.domLeaves < 2000, '10k dom ' + ten.stats.domLeaves);
    assert.ok(ten.again.leaves === 10000, 'second stress load stays at 10k');
    const hundred = await p.evaluate(() => {
      const stats = window.GinkgoLive.loadStress(100000);
      const bench = window.GinkgoLive.benchPanZoom();
      return { stats: stats, bench: bench };
    });
    assert.strictEqual(hundred.stats.leaves, 100000, JSON.stringify(hundred.stats));
    assert.ok(hundred.stats.domLeaves < 4000, '100k dom ' + hundred.stats.domLeaves);
    assert.ok(hundred.bench.panP95 < 400, JSON.stringify(hundred.bench));
    console.log('phase7-10k', JSON.stringify(ten.bench));
    console.log('phase7-100k', JSON.stringify(hundred.bench));
    await p._ctx.close();
  });

  await test('start-here is always a satisfied prerequisite and the study plan skips it', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.playableIds);
    const before = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      const plan = window.__skillgrove.planLayers(null);
      const ids = Object.keys((plan && plan.layerOf) || plan || {});
      return {
        playable: window.__skillgrove.playableIds().includes('start-here'),
        readyRoot: window.__skillgrove.ready().includes('lti-def'),
        startProgress: saved.skills['start-here'] || null,
        planHasStart: ids.includes('start-here'),
        planIds: ids.length
      };
    });
    assert.strictEqual(before.playable, true);
    assert.strictEqual(before.readyRoot, true, 'a root stays ready while start-here is unpracticed');
    assert.strictEqual(before.startProgress, null, 'gating writes no fake start-here tier');
    assert.strictEqual(before.planHasStart, false, 'the everything plan skips start-here');
    assert.ok(before.planIds > 0);
    const scoped = await p.evaluate(() => {
      const plan = window.__skillgrove.planLayers('ee105-ucb');
      return Object.keys((plan && plan.layerOf) || plan || {});
    });
    assert.strictEqual(scoped.includes('start-here'), false, 'a course plan skips start-here');
    const again = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      return {
        readyRoot: window.__skillgrove.ready().includes('lti-def'),
        startProgress: saved.skills['start-here'] || null
      };
    });
    assert.strictEqual(again.readyRoot, true);
    assert.strictEqual(again.startProgress, null);
    await p._ctx.close();
  });

  await test('ginkgo start-here sits at the trunk base and goHome frames it', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.leaf && window.GinkgoLive.leaf('start-here'), { timeout: 20000 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const framed = await p.evaluate(() => {
      const leaf = window.GinkgoLive.leaf('start-here');
      const cam = window.GinkgoLive.camera();
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const point = window.GinkgoLive.clientPoint('start-here');
      const ground = window.GinkgoLive.groundLine();
      return {
        leaf: leaf,
        copies: window.GinkgoLive.leafCopies('start-here').length,
        onScreen: !!(point && point.x > rect.left + 8 && point.x < rect.right - 8 && point.y > rect.top + 8 && point.y < rect.bottom - 8),
        nearBase: !!(leaf && ground != null && Math.abs((cam.y + leaf.y * cam.k) - ground) < 80),
        point: point
      };
    });
    assert.ok(framed.leaf, 'start-here leaf is laid out');
    assert.strictEqual(framed.copies, 1);
    assert.ok(framed.leaf.y > 0, 'trunk base is below the origin');
    assert.ok(Math.abs(framed.leaf.x) < 1, 'start-here sits on the trunk axis');
    assert.strictEqual(framed.onScreen, true, JSON.stringify(framed.point));
    await p.evaluate(() => window.GinkgoLive.home(false));
    const again = await p.evaluate(() => window.GinkgoLive.clientPoint('start-here'));
    assert.ok(again && again.x > 0 && again.y > 0, 'a second goHome still frames start-here');
    await p._ctx.close();
  });

  await test('ginkgo start-here click opens the panel and quiz, and hover highlights follow-up links', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.leaf && window.GinkgoLive.leaf('start-here'), { timeout: 20000 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('start-here'));
    assert.ok(point, 'start-here has a click point');
    await p.mouse.move(point.x, point.y);
    await p.waitForFunction(() => document.querySelectorAll('#ginkgoLinks .leaf-hot').length >= 1, { timeout: 4000 });
    const hover = await p.evaluate(() => ({
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      out: [...document.querySelectorAll('#ginkgoLinks line')].filter(el => el.getAttribute('stroke') === '#ff7a59').length
    }));
    assert.ok(hover.hot >= 1, 'hover rings start-here');
    assert.ok(hover.out >= 1, 'hover draws follow-up links');
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open #panelTitle');
    const opened = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      selected: window.__skillgrove && document.getElementById('panelTitle').textContent,
      out: [...document.querySelectorAll('#ginkgoLinks line')].filter(el => el.getAttribute('stroke') === '#ff7a59').length,
      startProgress: (JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}').skills || {})['start-here'] || null
    }));
    assert.strictEqual(opened.title, 'Start here!');
    assert.ok(opened.out >= 1, 'selection keeps follow-up links');
    assert.strictEqual(opened.startProgress, null);
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open #panelTitle');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open, #qPrompt');
    const quiz = await p.evaluate(() => ({
      open: document.getElementById('quiz').classList.contains('open'),
      prompt: (document.getElementById('qPrompt') || {}).textContent || ''
    }));
    assert.strictEqual(quiz.open, true);
    assert.ok(quiz.prompt.length > 0, quiz.prompt);
    await p._ctx.close();
  });
  await test('ginkgo far lod clusters stay inside the twig at small zoom', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 844 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoScale && window.GinkgoRender, { timeout: 20000 });
    const report = await p.evaluate(() => {
      const Scale = window.GinkgoScale;
      const leaves = [];
      for (let i = 0; i < 4; i++) {
        leaves.push({
          x: 10 + i * 6,
          y: -4 + (i % 2) * 3,
          rot: 20 + i * 15,
          scale: 0.4,
          radius: 8,
          key: 'far-' + i,
          skillId: 'far-skill-' + i,
          index: i
        });
      }
      const rSmall = Scale.farClusterRadius(leaves, 0.02);
      const rAgain = Scale.farClusterRadius(leaves, 0.02);
      const rLarger = Scale.farClusterRadius(leaves, 0.4);
      let sx = 0;
      let sy = 0;
      leaves.forEach(leaf => { sx += leaf.x; sy += leaf.y; });
      const cx = sx / leaves.length;
      const cy = sy / leaves.length;
      const fan = Math.hypot(53, 54) * 0.4;
      let envelope = 0;
      leaves.forEach(leaf => {
        envelope = Math.max(envelope, Math.hypot(leaf.x - cx, leaf.y - cy) + fan);
      });
      const model = {
        shoots: [{
          id: 'shoot',
          leaves: leaves,
          twigs: [{ id: 'twig', base: { x: 0, y: 0 }, tip: { x: 40, y: 0 }, leaves: leaves }]
        }]
      };
      model.leafIndex = Scale.buildIndex(model);
      const NS = 'http://www.w3.org/2000/svg';
      const stage = document.createElement('div');
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'ginkgoTree';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      svg.appendChild(world);
      stage.appendChild(svg);
      document.body.appendChild(stage);
      const k = 0.08;
      const viewW = 320;
      const viewH = 480;
      const cam = { x: viewW / 2, y: viewH / 2, k: k };
      const view = { minX: -400, minY: -400, maxX: 400, maxY: 400 };
      const paint = Scale.paintCanvas(stage, svg, model, {
        view: view, viewW: viewW, viewH: viewH, zoom: k, camera: cam, stateGen: 'far-a'
      });
      const second = Scale.paintCanvas(stage, svg, model, {
        view: view, viewW: viewW, viewH: viewH, zoom: k, camera: cam, stateGen: 'far-a'
      });
      const canvas = document.getElementById('ginkgoLeafCanvas');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      function alphaAt(wx, wy) {
        const px = Math.round((cam.x + wx * k) * dpr);
        const py = Math.round((cam.y + wy * k) * dpr);
        return canvas.getContext('2d').getImageData(px, py, 1, 1).data[3];
      }
      const center = alphaAt(cx, cy);
      const outside = alphaAt(cx + rSmall * 3, cy);
      stage.remove();
      return {
        rSmall: rSmall,
        rAgain: rAgain,
        rLarger: rLarger,
        envelope: envelope,
        center: center,
        outside: outside,
        lod: paint.lod,
        clusters: paint.clusters,
        second: second.clusters,
        oldBlow: 9 / 0.02
      };
    });
    assert.strictEqual(report.lod, 'far', JSON.stringify(report));
    assert.strictEqual(report.clusters, 1, JSON.stringify(report));
    assert.strictEqual(report.second, 1, JSON.stringify(report));
    assert.strictEqual(report.rSmall, report.rAgain);
    assert.strictEqual(report.rSmall, report.rLarger, JSON.stringify(report));
    assert.ok(report.rSmall > 0 && report.rSmall <= report.envelope + 0.05, JSON.stringify(report));
    assert.ok(report.rSmall * 3 < report.oldBlow, JSON.stringify(report));
    assert.ok(report.center > 200, JSON.stringify(report));
    assert.strictEqual(report.outside, 0, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo mid lod sprites match near leaf anchors', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 844 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoScale && window.GinkgoRender && window.GinkgoRender.leafUserPoint, { timeout: 20000 });
    const report = await p.evaluate(() => {
      const Scale = window.GinkgoScale;
      const R = window.GinkgoRender;
      const leaf = { x: 30, y: -12, rot: 37, scale: 0.25, radius: 6, key: 'mid', skillId: 'mid-skill', index: 0 };
      const fanNear = R.leafUserPoint(leaf, 0, -41);
      const fanMid = Scale.midSymbolPoint(leaf, 0, -41);
      const petiole = Scale.midSymbolPoint(leaf, 0, 0);
      const place = Scale.midLeafPlacement(leaf);
      const again = Scale.midLeafPlacement(leaf);
      const rots = [0, 90, 180, -25];
      let drift = 0;
      rots.forEach(rot => {
        const sample = { x: leaf.x, y: leaf.y, rot: rot, scale: leaf.scale };
        const near = R.leafUserPoint(sample, 12, -50);
        const mid = Scale.midSymbolPoint(sample, 12, -50);
        drift = Math.max(drift, Math.hypot(near.x - mid.x, near.y - mid.y));
      });
      const zoom = 0.3;
      const oldSize = Math.max(6, Scale.leafPx(leaf, zoom) * 0.55) / zoom;
      const model = {
        shoots: [{
          id: 'shoot',
          leaves: [leaf],
          twigs: [{ id: 'twig', base: { x: 20, y: -12 }, tip: { x: 40, y: -12 }, leaves: [leaf] }]
        }]
      };
      model.leafIndex = Scale.buildIndex(model);
      const NS = 'http://www.w3.org/2000/svg';
      const stage = document.createElement('div');
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'ginkgoTree';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      svg.appendChild(world);
      stage.appendChild(svg);
      document.body.appendChild(stage);
      const viewW = 360;
      const viewH = 480;
      const cam = { x: viewW / 2 - leaf.x * zoom, y: viewH / 2 - leaf.y * zoom, k: zoom };
      const view = { minX: -80, minY: -80, maxX: 80, maxY: 80 };
      const paint = Scale.paintCanvas(stage, svg, model, {
        view: view, viewW: viewW, viewH: viewH, zoom: zoom, camera: cam, stateGen: 'mid-a'
      });
      const second = Scale.paintCanvas(stage, svg, model, {
        view: view, viewW: viewW, viewH: viewH, zoom: zoom, camera: cam, stateGen: 'mid-a'
      });
      const canvas = document.getElementById('ginkgoLeafCanvas');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      function alphaAt(wx, wy) {
        const px = Math.round((cam.x + wx * zoom) * dpr);
        const py = Math.round((cam.y + wy * zoom) * dpr);
        if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return -1;
        return canvas.getContext('2d').getImageData(px, py, 1, 1).data[3];
      }
      const fanAlpha = alphaAt(fanMid.x, fanMid.y);
      const outsidePoint = Scale.midSymbolPoint(leaf, 0, -90);
      const outside = alphaAt(outsidePoint.x, outsidePoint.y);
      stage.remove();
      return {
        fanDx: fanNear.x - fanMid.x,
        fanDy: fanNear.y - fanMid.y,
        petioleDx: petiole.x - leaf.x,
        petioleDy: petiole.y - leaf.y,
        width: place.width,
        height: place.height,
        rot: place.rot,
        sameWidth: place.width === again.width && place.rot === again.rot,
        drift: drift,
        oldSize: oldSize,
        lod: paint.lod,
        painted: paint.painted,
        second: second.painted,
        fanAlpha: fanAlpha,
        outside: outside
      };
    });
    assert.ok(Math.abs(report.fanDx) < 0.001 && Math.abs(report.fanDy) < 0.001, JSON.stringify(report));
    assert.ok(Math.abs(report.petioleDx) < 0.001 && Math.abs(report.petioleDy) < 0.001, JSON.stringify(report));
    assert.strictEqual(report.width, 128 * 0.25, JSON.stringify(report));
    assert.strictEqual(report.height, 76 * 0.25, JSON.stringify(report));
    assert.strictEqual(report.rot, 37);
    assert.strictEqual(report.sameWidth, true);
    assert.ok(report.drift < 0.001, JSON.stringify(report));
    assert.ok(report.width > report.oldSize, JSON.stringify(report));
    assert.strictEqual(report.lod, 'mid', JSON.stringify(report));
    assert.strictEqual(report.painted, 1, JSON.stringify(report));
    assert.strictEqual(report.second, 1, JSON.stringify(report));
    assert.ok(report.fanAlpha > 200, JSON.stringify(report));
    assert.strictEqual(report.outside, 0, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo phase 6 search finds start-here', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.type('#ginkgoSearchInput', 'Start here');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-kind="skill"][data-id="start-here"]');
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-id="start-here"] .ginkgo-search-pick');
    await p.waitForSelector('#panel.open #panelTitle');
    assert.strictEqual(await p.$eval('#panelTitle', el => el.textContent), 'Start here!');
    await p._ctx.close();
  });

  await test('start-here stays playable, ready roots stay ready, and the plan skips start-here', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const live = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      const plan = window.__skillgrove.planLayers(null);
      const ids = Object.keys((plan && plan.layerOf) || plan || {});
      return {
        ui: document.documentElement.dataset.ui || '',
        playable: window.__skillgrove.playableIds().includes('start-here'),
        readyRoot: window.__skillgrove.ready().includes('lti-def'),
        startProgress: saved.skills['start-here'] || null,
        planHasStart: ids.includes('start-here'),
        leaves: window.GinkgoLive.stats().leaves
      };
    });
    assert.strictEqual(live.ui, 'ginkgo');
    assert.strictEqual(live.playable, true);
    assert.strictEqual(live.readyRoot, true);
    assert.strictEqual(live.startProgress, null);
    assert.strictEqual(live.planHasStart, false);
    assert.ok(live.leaves > 20);
    await p._ctx.close();
  });
}

module.exports = { overview };
