/**
 * Reduced motion, Ginkgo park/unpark, and static views with no running animation.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function motion(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    newPage,
    store,
    showAll,
    test,
    BASE_URL,
  } = ctx;
    await test('reduced motion disables decorative tree animations', async () => {
    const p = await newPage();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const reduced = await p.evaluate(() => {
      const cloud = document.querySelector('#skyClouds .cloud');
      const sw = document.querySelector('.sw.ready');
      return {
        sparkle: !!(window.GinkgoLive.stats && window.GinkgoLive.stats().sparkle),
        cloud: cloud ? getComputedStyle(cloud).animationName : 'missing',
        swatch: sw ? getComputedStyle(sw, '::after').animationName : 'missing'
      };
    });
    assert.strictEqual(reduced.sparkle, false, 'reduced motion stops Ginkgo sparkle');
    assert.strictEqual(reduced.cloud, 'none', reduced.cloud);
    assert.strictEqual(reduced.swatch, 'none', reduced.swatch);
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.select('#nightMode', 'light');
    await sleep(200);
    const motion = await p.evaluate(() => {
      const cloud = document.querySelector('#skyClouds .cloud');
      return { cloud: cloud ? getComputedStyle(cloud).animationName : 'missing' };
    });
    assert.ok(motion.cloud.indexOf('sky-cloud') >= 0, motion.cloud);
    await p._ctx.close();
  });


  await test('ginkgo decorative bitmap reuses a zoom bucket', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.ensureDecor, { timeout: 20000 });
    const timed = await p.evaluate(async () => {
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
      const view = { minX: leaf.x - 80, minY: leaf.y - 80, maxX: leaf.x + 80, maxY: leaf.y + 80 };
      const plainOpts = { view: view, zoom: 4, reducedMotion: true, labelLayers: false, labels: {} };
      R.resetFrameWork();
      const plainStart = performance.now();
      R.draw(svg, model, plainOpts);
      const plainMs = performance.now() - plainStart;
      const plainVisits = R.frameWork().leafVisits;
      const decorOpts = Object.assign({}, plainOpts, { decor: true, learner: 'ada' });
      R.resetFrameWork();
      const decorStart = performance.now();
      R.draw(svg, model, decorOpts);
      const decorMs = performance.now() - decorStart;
      const decorVisits = R.frameWork().leafVisits;
      await R.ensureDecor(svg, model, decorOpts);
      const built = R.decorStats(svg).builds;
      const snap = R.decorSnapshot(svg);
      R.resetFrameWork();
      const againStart = performance.now();
      R.draw(svg, model, Object.assign({}, decorOpts, { zoom: 4.6 }));
      const againMs = performance.now() - againStart;
      await R.ensureDecor(svg, model, Object.assign({}, decorOpts, { zoom: 4.6 }));
      const stayed = R.decorStats(svg).builds;
      for (let z = 0; z < 5; z++) {
        await R.ensureDecor(svg, model, Object.assign({}, decorOpts, { zoom: Math.pow(2, z - 2) }));
      }
      const entries = R.decorStats(svg).entries;
      const host = svg.querySelector('#decorLayer');
      const running = document.getAnimations().filter(anim => {
        const node = anim.effect && anim.effect.target;
        return anim.playState === 'running' && node && node.closest && node.closest('#decorLayer') && svg.contains(node);
      }).length;
      svg.remove();
      return {
        plainMs: plainMs,
        decorMs: decorMs,
        againMs: againMs,
        plainVisits: plainVisits,
        decorVisits: decorVisits,
        built: built,
        stayed: stayed,
        entries: entries,
        sparkles: snap.sparkles,
        leaves: snap.leaves.length,
        running: running,
        real: model.shoots[0].leaves.length
      };
    });
    assert.ok(timed.real >= 800, JSON.stringify(timed));
    assert.strictEqual(timed.decorVisits, timed.plainVisits, JSON.stringify(timed));
    assert.ok(timed.decorMs < timed.plainMs + 40, JSON.stringify(timed));
    assert.ok(timed.againMs < timed.plainMs + 40, JSON.stringify(timed));
    assert.strictEqual(timed.stayed, timed.built, JSON.stringify(timed));
    assert.ok(timed.entries <= 3, JSON.stringify(timed));
    assert.strictEqual(timed.sparkles, 0);
    assert.strictEqual(timed.running, 0);
    assert.ok(timed.leaves > 0, JSON.stringify(timed));
    await p._ctx.close();
  });
}

async function virtual(ctx) {
  const {
    assert,
    sleep,
    newPage,
    test,
  } = ctx;
    await test('virtual tiles stay in the viewport and focus mounts a far skill', async () => {
    const p = await newPage(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 100);
    const home = await p.evaluate(() => {
      const stats = window.GinkgoLive.stats();
      return {
        leaves: stats.leaves,
        domLeaves: stats.domLeaves,
        lod: stats.lod
      };
    });
    assert.ok(home.leaves > 100, 'the live tree lists every skill');
    assert.ok(home.domLeaves > 0, 'the viewport paints leaves');
    const cam = await p.evaluate(() => window.GinkgoLive.camera());
    const far = await p.evaluate(() => {
      const ids = window.__skillgrove.playableIds();
      let best = ids[0], bestX = -Infinity;
      ids.forEach(id => {
        const copies = window.GinkgoLive.leafCopies(id);
        copies.forEach(copy => {
          if (copy.x > bestX) { bestX = copy.x; best = id; }
        });
      });
      window.__skillgrove.focus(best);
      return best;
    });
    await sleep(700);
    const brought = await p.evaluate(id => {
      window.SkillgroveApp.selectSkill(id, true);
      const panel = document.getElementById('panel');
      return {
        mounted: window.GinkgoLive.leafCopies(id).length > 0,
        open: !!(panel && panel.classList.contains('open')),
        title: (document.getElementById('panelTitle') || {}).textContent || ''
      };
    }, far);
    assert.strictEqual(brought.mounted, true, 'focus keeps ' + far);
    assert.strictEqual(brought.open, true, 'selecting the far skill opens the panel');
    assert.ok(brought.title.length > 0, brought.title);
    const back = await p.evaluate(() => window.GinkgoLive.camera());
    assert.ok(Math.abs(back.x - cam.x) > 20 || Math.abs(back.k - cam.k) > 0.01, 'focus moves the camera');
    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const qs = sg.qa.bankCache()[id].filter(q => q && q.round === 1).slice(0, 1);
      await sg.qa.startQuiz(id, qs[0] && qs[0].round || 1, 'practice', qs);
    });
    await sleep(50);
    const parked = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(parked.parked, true, 'a second surface parks the tree');
    assert.strictEqual(parked.tiles, 0);
    await p.setViewport({ width: 900, height: 700 });
    await sleep(50);
    const still = await p.evaluate(() => window.__skillgrove.dom().parked);
    assert.strictEqual(still, true, 'resize while parked leaves the tree unmounted');
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await sleep(50);
    const restored = await p.evaluate(() => ({
      parked: window.__skillgrove.dom().parked,
      leaves: window.GinkgoLive.stats().leaves
    }));
    assert.strictEqual(restored.parked, false, 'close mounts the tree again');
    assert.ok(restored.leaves > 0, 'leaves return after close');
    await p._ctx.close();
  });

  await test('static views run zero animations and a focused field pauses the tree', async () => {
    const p = await newPage(null, { virtual: true });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const live = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.ok(live > 0, 'the open tree still animates');
    await p.focus('#nightMode');
    const typing = await p.evaluate(() => {
      const cloud = document.querySelector('#skyClouds .cloud');
      return {
        focus: document.body.classList.contains('field-focus'),
        cloud: cloud ? getComputedStyle(cloud).animationPlayState : 'none'
      };
    });
    assert.strictEqual(typing.focus, true, 'a focused select pauses tree motion');
    if (typing.cloud !== 'none') assert.strictEqual(typing.cloud, 'paused', typing.cloud);
    await p.evaluate(() => document.getElementById('nightMode').blur());
    await sleep(30);
    await p.evaluate(() => { document.body.classList.add('exam-on'); });
    await sleep(30);
    const exam = await p.evaluate(() => ({
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      sky: document.getElementById('sky').hidden
    }));
    assert.strictEqual(exam.parked, true);
    assert.strictEqual(exam.sky, true, 'the sky is hidden while the exam is open');
    assert.strictEqual(exam.running, 0, 'exam view has no running animation');
    await p.evaluate(() => { document.body.classList.remove('exam-on'); });
    await sleep(30);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.dom().parked), false, 'clearing the exam mounts the tree');
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorInput');
    const tutor = await p.evaluate(() => ({
      spellcheck: document.getElementById('tutorInput').spellcheck,
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').map(a => {
        const el = a.effect && a.effect.target;
        const id = el && el.id ? '#' + el.id : '';
        const cls = el && el.className && el.className.baseVal === undefined ? '.' + String(el.className).trim().replace(/\s+/g, '.') : '';
        return (id + cls).slice(0, 60) + ' ' + (a.animationName || a.transitionProperty || a.constructor.name);
      })
    }));
    assert.strictEqual(tutor.spellcheck, false);
    assert.strictEqual(tutor.parked, true, 'the tutor unmounts the tree');
    assert.deepStrictEqual(tutor.running, [], 'the tutor view has no running animation');
    await p.type('#tutorInput', 'hello');
    const plain = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(plain, true, 'plain text does not open the math preview');
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '\\(x\\)';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const immediate = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(immediate, true, 'math preview waits for the debounce');
    await sleep(220);
    const later = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(later, false, 'math preview renders after the debounce');
    await p.click('#tutorClose');
    await sleep(30);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.dom().parked), false, 'closing the tutor restores the tree');
    await p._ctx.close();
  });

  await test('quiz-open before the catalog arrives still parks the tree', async () => {
    const p = await newPage(null, { virtual: true, quizEarly: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom && window.__skillgrove.dom().parked);
    const early = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(early.parked, true, 'a quiz flag set before init parks the tree');
    assert.strictEqual(early.tiles, 0);
    const running = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.strictEqual(running, 0, 'the early quiz has no running animation');
    await p.evaluate(() => { document.body.classList.remove('quiz-open'); });
    await p.waitForFunction(() => !window.__skillgrove.dom().parked);
    assert.ok(await p.evaluate(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves) > 0, 'clearing the early flag rebuilds the viewport');
    await p._ctx.close();
  });
}

module.exports = { motion, virtual };
