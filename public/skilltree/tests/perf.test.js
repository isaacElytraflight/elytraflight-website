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

  await test('ginkgo pan coalesces redraws and keeps hit testing', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.42;
      const y = rect.top + rect.height * 0.48;
      window.GinkgoRender.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      for (let i = 1; i <= 8; i++) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse', button: 0, buttons: 1,
          clientX: x + i * 7, clientY: y + i * 2
        }));
      }
      const mid = window.GinkgoRender.frameWork();
      const camera = document.getElementById('ginkgoCamera');
      const during = {
        draws: mid.draws,
        transform: camera && (camera.style.transform || camera.getAttribute('transform') || ''),
        willChange: camera ? camera.style.willChange : ''
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse', button: 0, buttons: 0,
        clientX: x + 56, clientY: y + 16
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const after = window.GinkgoRender.frameWork();
      const skill = (document.querySelector('#treeWorld .leaf[data-skill]') || {}).getAttribute
        ? document.querySelector('#treeWorld .leaf[data-skill]').getAttribute('data-skill')
        : '';
      let hit = null;
      if (skill && window.GinkgoLive.clientPoint) {
        const point = window.GinkgoLive.clientPoint(skill);
        if (point) {
          const leaf = window.GinkgoLive.leaf(skill);
          hit = !!(leaf && point.key);
        }
      }
      return {
        during: during,
        afterDraws: after.draws,
        camera: window.GinkgoLive.camera(),
        willChangeAfter: camera ? camera.style.willChange : '',
        hit: hit,
        skill: skill
      };
    });
    assert.ok(report.during.draws <= 1, 'a burst of pan moves does not redraw once per event: ' + JSON.stringify(report.during));
    assert.ok(/translate3d\(/.test(report.during.transform) || /translate\(/.test(report.during.transform), report.during.transform);
    assert.ok(report.afterDraws >= 1, 'pointerup flushes the coalesced paint');
    assert.strictEqual(report.willChangeAfter, '', 'will-change clears after the pan ends');
    if (report.skill) assert.strictEqual(report.hit, true, 'hit testing still finds a leaf after pan');
    await p._ctx.close();
  });

  await test('ginkgo scale pan keeps the world visible and fills newly exposed leaves', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.waitForFunction(() => {
      const svg = document.getElementById('ginkgoTree');
      return !!(svg && window.GinkgoRender && window.GinkgoRender.zoomBitmapReady && window.GinkgoRender.zoomBitmapReady(svg));
    }, { timeout: 4000 });
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.42;
      const y = rect.top + rect.height * 0.48;
      const before = window.GinkgoLive.camera();
      window.GinkgoRender.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      const pressWorld = document.getElementById('treeWorld');
      const press = {
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        worldVisibility: pressWorld ? pressWorld.style.visibility : 'missing'
      };
      for (let i = 1; i <= 10; i++) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse', button: 0, buttons: 1,
          clientX: x + i * 8, clientY: y + i * 3
        }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      const world = document.getElementById('treeWorld');
      const during = {
        draws: window.GinkgoRender.frameWork().draws,
        camera: window.GinkgoLive.camera(),
        transform: (document.getElementById('ginkgoCamera') || {}).style.transform || '',
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        worldVisibility: world ? world.style.visibility : 'missing',
        lod: window.GinkgoLive.stats().lod,
        leaves: document.querySelectorAll('#treeWorld .leaf').length
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse', button: 0, buttons: 0,
        clientX: x + 80, clientY: y + 30
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const afterFirst = {
        draws: window.GinkgoRender.frameWork().draws,
        camera: window.GinkgoLive.camera()
      };
      window.GinkgoRender.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 32, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 32, pointerType: 'mouse', button: 0, buttons: 1,
        clientX: x + 24, clientY: y + 10
      }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const secondDuring = window.GinkgoRender.frameWork().draws;
      svg.dispatchEvent(new PointerEvent('pointercancel', {
        bubbles: true, cancelable: true, pointerId: 32, pointerType: 'mouse', button: 0, buttons: 0,
        clientX: x + 24, clientY: y + 10
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const skillNode = document.querySelector('#treeWorld .leaf[data-skill]');
      const skill = skillNode ? skillNode.getAttribute('data-skill') : '';
      const point = skill && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skill) : null;
      return {
        before: before,
        press: press,
        during: during,
        afterFirst: afterFirst,
        secondDuring: secondDuring,
        secondAfter: window.GinkgoRender.frameWork().draws,
        hit: !!(point && point.key),
        bitmapAfter: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        sparkleHeld: false
      };
    });
    assert.strictEqual(report.press.bitmap, false, 'a pointer press leaves the snapshot hidden: ' + JSON.stringify(report.press));
    assert.strictEqual(report.press.worldVisibility, '', 'a pointer press keeps #treeWorld visible: ' + JSON.stringify(report.press));
    assert.strictEqual(report.during.draws, 0, 'a scale pan fills without a full redraw: ' + JSON.stringify(report.during));
    assert.ok(report.during.camera.x !== report.before.x || report.during.camera.y !== report.before.y, JSON.stringify(report));
    assert.ok(/translate3d\(/.test(report.during.transform), report.during.transform);
    assert.strictEqual(report.during.bitmap, false, 'a pan leaves the snapshot hidden: ' + JSON.stringify(report.during));
    assert.strictEqual(report.during.worldVisibility, '', 'a pan keeps #treeWorld visible: ' + JSON.stringify(report.during));
    assert.ok(report.during.leaves > 0, 'near pan keeps live leaves mounted: ' + JSON.stringify(report.during));
    assert.ok(report.afterFirst.draws >= 1, 'pointerup settles the scale pan: ' + JSON.stringify(report.afterFirst));
    assert.strictEqual(report.bitmapAfter, false, 'pan settle hides the snapshot');
    assert.strictEqual(report.secondDuring, 0, 'a second pan still skips a full mid-gesture draw');
    assert.ok(report.secondAfter >= 1, 'pointercancel settles the second pan');
    assert.strictEqual(report.hit, true, 'hit testing still finds a leaf after the settled pan');
    await p._ctx.close();
  });

  await test('a pinch cancels a queued pan fill and keeps the zoom snapshot', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.waitForFunction(() => {
      const svg = document.getElementById('ginkgoTree');
      return !!(svg && window.GinkgoRender && window.GinkgoRender.zoomBitmapReady && window.GinkgoRender.zoomBitmapReady(svg));
    }, { timeout: 4000 });
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.42;
      const y = rect.top + rect.height * 0.48;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', button: 0, buttons: 1,
        clientX: x + 28, clientY: y + 12
      }));
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 62, pointerType: 'touch', button: 0, buttons: 1, clientX: x + 80, clientY: y
      }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const heldWorld = document.getElementById('treeWorld');
      const held = {
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        worldVisibility: heldWorld ? heldWorld.style.visibility : 'missing',
        leaves: document.querySelectorAll('#treeWorld .leaf').length
      };
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', button: 0, buttons: 1,
        clientX: x + 10, clientY: y + 12
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 62, pointerType: 'touch', button: 0, buttons: 1,
        clientX: x + 120, clientY: y
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const world = document.getElementById('treeWorld');
      const during = {
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        worldVisibility: world ? world.style.visibility : 'missing',
        camera: window.GinkgoLive.camera()
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 61, pointerType: 'touch', button: 0, buttons: 0,
        clientX: x + 10, clientY: y + 12
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 62, pointerType: 'touch', button: 0, buttons: 0,
        clientX: x + 120, clientY: y
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        held: held,
        during: during,
        afterBitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg))
      };
    });
    assert.strictEqual(report.held.bitmap, false, 'a second finger before the pinch moves leaves the snapshot hidden: ' + JSON.stringify(report));
    assert.strictEqual(report.held.worldVisibility, '', 'a second finger before the pinch moves keeps #treeWorld visible: ' + JSON.stringify(report));
    assert.ok(report.held.leaves > 0, 'the queued pan fill still mounts near leaves after the second finger lands: ' + JSON.stringify(report));
    assert.strictEqual(report.during.bitmap, true, 'a pinch after a pan keeps the zoom snapshot: ' + JSON.stringify(report));
    assert.strictEqual(report.during.worldVisibility, 'hidden', 'the pinch snapshot covers the live world: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('held near and far pans fill newly exposed content while the pointer is down', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    async function holdPan(wantLod) {
      await p.evaluate(async (lod) => {
        const svg = document.getElementById('ginkgoTree');
        const cx = svg.clientWidth / 2;
        const cy = svg.clientHeight / 2;
        for (let i = 0; i < 36; i++) {
          if (window.GinkgoLive.stats().lod === lod) break;
          window.GinkgoLive.zoomAt(lod === 'near' ? 1.12 : 0.88, cx, cy);
        }
        window.GinkgoLive.flushPaint();
      }, wantLod);
      await p.waitForFunction((lod) => window.GinkgoLive.stats().lod === lod, { timeout: 4000 }, wantLod);
      return p.evaluate(async () => {
        const svg = document.getElementById('ginkgoTree');
        const rect = svg.getBoundingClientRect();
        const x = rect.left + rect.width * 0.5;
        const y = rect.top + rect.height * 0.5;
        const beforeCam = window.GinkgoLive.camera();
        const beforeLeaves = Array.from(document.querySelectorAll('#treeWorld .leaf')).map((node) => node.getAttribute('data-leaf'));
        svg.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 51, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
        }));
        for (let i = 1; i <= 14; i++) {
          svg.dispatchEvent(new PointerEvent('pointermove', {
            bubbles: true, cancelable: true, pointerId: 51, pointerType: 'mouse', button: 0, buttons: 1,
            clientX: x + i * 18, clientY: y + i * 8
          }));
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const world = document.getElementById('treeWorld');
        const cam = window.GinkgoLive.camera();
        const fo = document.getElementById('ginkgoLeafFo');
        const canvas = document.getElementById('ginkgoLeafCanvas');
        const afterLeaves = Array.from(document.querySelectorAll('#treeWorld .leaf')).map((node) => node.getAttribute('data-leaf'));
        const report = {
          lod: window.GinkgoLive.stats().lod,
          worldVisibility: world ? world.style.visibility : 'missing',
          bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
          cameraMoved: cam.x !== beforeCam.x || cam.y !== beforeCam.y,
          leaves: afterLeaves.length,
          leafSetChanged: afterLeaves.join('|') !== beforeLeaves.join('|'),
          painted: window.GinkgoLive.stats().painted,
          foX: fo ? fo.getAttribute('x') : '',
          foY: fo ? fo.getAttribute('y') : '',
          expectFoX: String((0 - cam.x) / cam.k),
          expectFoY: String((0 - cam.y) / cam.k),
          canvasDisplay: canvas ? canvas.style.display : ''
        };
        svg.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, cancelable: true, pointerId: 51, pointerType: 'mouse', button: 0, buttons: 0,
          clientX: x + 14 * 18, clientY: y + 14 * 8
        }));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        report.worldAfter = document.getElementById('treeWorld').style.visibility;
        return report;
      });
    }
    const near = await holdPan('near');
    assert.strictEqual(near.lod, 'near', JSON.stringify(near));
    assert.strictEqual(near.worldVisibility, '', JSON.stringify(near));
    assert.strictEqual(near.bitmap, false, JSON.stringify(near));
    assert.strictEqual(near.cameraMoved, true, JSON.stringify(near));
    assert.ok(near.leaves > 0, 'held near pan keeps leaves mounted: ' + JSON.stringify(near));
    const far = await holdPan('far');
    assert.strictEqual(far.lod, 'far', JSON.stringify(far));
    assert.strictEqual(far.worldVisibility, '', JSON.stringify(far));
    assert.strictEqual(far.bitmap, false, JSON.stringify(far));
    assert.strictEqual(far.cameraMoved, true, JSON.stringify(far));
    assert.ok(far.painted > 0, 'held far pan repaints the leaf canvas: ' + JSON.stringify(far));
    assert.strictEqual(far.foX, far.expectFoX, 'far pan canvas follows the live camera: ' + JSON.stringify(far));
    assert.strictEqual(far.foY, far.expectFoY, JSON.stringify(far));
    await p._ctx.close();
  });

  await test('a scale pan cancels a pending zoom settle', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoScale && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.waitForFunction(() => {
      const svg = document.getElementById('ginkgoTree');
      return !!(svg && window.GinkgoRender && window.GinkgoRender.zoomBitmapReady && window.GinkgoRender.zoomBitmapReady(svg));
    }, { timeout: 4000 });
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.42;
      const y = rect.top + rect.height * 0.48;
      window.GinkgoLive.zoomAt(1.08, x, y);
      window.GinkgoRender.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', button: 0, buttons: 1,
        clientX: x + 28, clientY: y + 12
      }));
      await new Promise((resolve) => setTimeout(resolve, 140));
      const during = {
        draws: window.GinkgoRender.frameWork().draws,
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg)),
        camera: window.GinkgoLive.camera()
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', button: 0, buttons: 0,
        clientX: x + 28, clientY: y + 12
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        during: during,
        after: window.GinkgoRender.frameWork().draws
      };
    });
    assert.strictEqual(report.during.draws, 0, 'a pending zoom settle does not redraw during the pan: ' + JSON.stringify(report));
    assert.ok(report.after >= 1, 'pointerup still settles after the cancelled zoom timer: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('ginkgo boot homes the camera and a reload restores a saved camera', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const first = await p.evaluate(() => window.GinkgoLive.camera());
    assert.ok(first && first.k > 0.2 && first.k < 0.5, 'first visit homes near the start-here zoom: ' + JSON.stringify(first));
    await p.evaluate(() => {
      window.GinkgoLive.fit();
      const cam = window.GinkgoLive.camera();
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {};
      ui.ginkgo = { x: cam.x + 40, y: cam.y - 24, k: cam.k };
      localStorage.setItem('skilltree.ui.v1', JSON.stringify(ui));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const restored = await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}') || {};
      return { camera: window.GinkgoLive.camera(), saved: ui.ginkgo || null };
    });
    assert.ok(restored.saved, JSON.stringify(restored));
    assert.ok(Math.abs(restored.camera.x - restored.saved.x) < 1.5, JSON.stringify(restored));
    assert.ok(Math.abs(restored.camera.y - restored.saved.y) < 1.5, JSON.stringify(restored));
    assert.ok(Math.abs(restored.camera.k - restored.saved.k) < 0.02, JSON.stringify(restored));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const second = await p.evaluate(() => window.GinkgoLive.camera());
    assert.ok(Math.abs(second.x - restored.camera.x) < 1.5, 'a second reload keeps the saved camera');
    await p._ctx.close();
  });

  await test('badge widths measure off the live tree and survive a resize', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(() => {
      const badge = document.querySelector('#labelLayers .label-badge text');
      const value = badge ? badge.textContent : '';
      const pageSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const pageText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      pageText.setAttribute('font-family', 'system-ui, sans-serif');
      pageText.setAttribute('font-size', '12');
      pageText.textContent = value;
      pageSvg.appendChild(pageText);
      document.body.appendChild(pageSvg);
      const pageWidth = pageText.getComputedTextLength();
      pageSvg.remove();
      const cached = window.__GinkgoRenderCore.measureBadgeText(value);
      const genBefore = window.__GinkgoRenderCore.measureGen;
      window.GinkgoRender.invalidateLabelLayout();
      const genAfterLayout = window.__GinkgoRenderCore.measureGen;
      const measurer = document.getElementById('ginkgoBadgeMeasure');
      return {
        value: value,
        pageWidth: pageWidth,
        cached: cached,
        genBefore: genBefore,
        genAfterLayout: genAfterLayout,
        svgMeasurer: !!(measurer && measurer.ownerDocument === document)
      };
    });
    assert.ok(report.value, JSON.stringify(report));
    assert.ok(Math.abs(report.cached - report.pageWidth) < 0.05, JSON.stringify(report));
    assert.strictEqual(report.genAfterLayout, report.genBefore, 'a layout invalidation keeps measured widths');
    assert.strictEqual(report.svgMeasurer, false, 'boot measurement does not mount the SVG fallback measurer');
    await p.setViewport({ width: 1100, height: 760 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const afterResize = await p.evaluate((value) => {
      return {
        gen: window.__GinkgoRenderCore.measureGen,
        cached: window.__GinkgoRenderCore.measureBadgeText(value),
        badges: document.querySelectorAll('#labelLayers .label-badge').length
      };
    }, report.value);
    assert.strictEqual(afterResize.gen, report.genBefore, 'a resize keeps the badge width cache');
    assert.ok(afterResize.badges > 0 && Math.abs(afterResize.cached - report.pageWidth) < 0.05, JSON.stringify(afterResize));
    await p.setViewport({ width: 1100, height: 760 });
    const second = await p.evaluate(() => window.__GinkgoRenderCore.measureGen);
    assert.strictEqual(second, report.genBefore, 'a second resize still keeps the badge width cache');
    await p._ctx.close();
  });

  await test('ginkgo university switch rebuilds leaf lookup maps', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const before = await p.evaluate(() => {
      const leaf = document.querySelector('#treeWorld .leaf[data-skill]');
      const id = leaf ? leaf.getAttribute('data-skill') : '';
      if (id) window.GinkgoLive.highlight(id, false);
      return {
        id: id,
        targets: document.querySelectorAll('.leaf-target').length,
        ident: (document.getElementById('treeWorld') || {}).dataset.ident || ''
      };
    });
    await p.select('#universitySelect', 'Berkeley');
    await p.waitForFunction(() => window.__skillgrove.university.choice() === 'Berkeley', { timeout: 8000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0, { timeout: 8000 });
    const after = await p.evaluate((skillId) => {
      if (skillId) window.GinkgoLive.highlight(skillId, false);
      const world = document.getElementById('treeWorld');
      return {
        ident: world ? world.dataset.ident : '',
        targets: document.querySelectorAll('.leaf-target').length,
        stale: !!(skillId && document.querySelector('.leaf-target') && !window.GinkgoLive.leaf(skillId))
      };
    }, before.id);
    assert.ok(after.ident, 'the rebuilt world keeps an identity stamp');
    assert.strictEqual(after.stale, false, 'highlight after a university switch does not keep a detached leaf');
    await p.select('#universitySelect', 'Berkeley');
    await p.evaluate(() => window.GinkgoLive.highlight('', false));
    const cleared = await p.evaluate(() => document.querySelectorAll('.leaf-target').length);
    assert.strictEqual(cleared, 0, 'a second highlight clear drops the target rings');
    await p._ctx.close();
  });

  await test('grid tiles unmount when the tree view returns', async () => {
    const p = await newPage(null, { virtual: true });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#gridView .tile').length), 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('gridView').hidden === true);
    const closed = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length
    }));
    assert.strictEqual(closed.tiles, 0, 'leaving Grid releases the tile DOM');
    assert.strictEqual(closed.sections, 0, 'leaving Grid releases the chapter sections');
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const again = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.ok(again > 0, 'a second Grid open rebuilds the same sections');
    await p._ctx.close();
  });

  await test('repeated open close cycles keep nodes and listeners bounded', async () => {
    const p = await newPage(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const cdp = await p.target().createCDPSession();
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    async function waitSel(selector) {
      const handle = await p.waitForSelector(selector);
      if (handle) await handle.dispose();
    }
    async function footprint() {
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const payload = await cdp.send('Performance.getMetrics');
      const metrics = {};
      (payload.metrics || []).forEach(row => { metrics[row.name] = row.value; });
      return {
        nodes: Math.round(metrics.Nodes || 0),
        listeners: Math.round(metrics.JSEventListeners || 0)
      };
    }
    async function cycle(kind) {
      if (kind === 'quiz' || kind === 'calculator') {
        await p.evaluate(async () => {
          const sg = window.__skillgrove;
          const id = sg.playableIds()[0];
          await sg.qa.fetchBank(id);
          const bank = sg.qa.bankCache()[id] || [];
          const qs = bank.filter(q => q && q.round === 1);
          await sg.qa.startQuiz(id, 1, 'practice', qs.length ? qs : bank.slice(0, 1));
        });
        await waitSel('#quiz.open');
      }
      if (kind === 'calculator') {
        await p.evaluate(() => document.getElementById('calcBtn').click());
        await waitSel('#calcPanel:not([hidden])');
        await p.evaluate(() => document.getElementById('calcClose').click());
        await waitSel('#calcPanel[hidden]');
      }
      if (kind === 'quiz' || kind === 'calculator') {
        await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
        await p.waitForFunction(() => !document.getElementById('quiz').classList.contains('open'));
      }
      if (kind === 'grid') {
        await p.evaluate(() => document.getElementById('vGrid').click());
        await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
        await p.evaluate(() => document.getElementById('vTree').click());
        await p.waitForFunction(() => document.getElementById('gridView').hidden === true);
      }
      if (kind === 'scope') {
        await p.evaluate(() => document.getElementById('treeScopeBtn').click());
        await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
        await p.evaluate(() => document.getElementById('treeScopeClose').click());
        await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
      }
      if (kind === 'search') {
        await p.evaluate(() => document.getElementById('ginkgoSearchBtn').click());
        await waitSel('#ginkgoSearch');
        await p.evaluate(() => document.getElementById('ginkgoSearchClose').click());
        await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
      }
      if (kind === 'settings') {
        await p.evaluate(() => document.getElementById('settingsBtn').click());
        await p.waitForFunction(() => !document.getElementById('settingsBack').hidden);
        await p.evaluate(() => document.getElementById('settingsClose').click());
        await p.waitForFunction(() => document.getElementById('settingsBack').hidden);
      }
      await sleep(20);
    }
    const kinds = ['quiz', 'grid', 'scope', 'search', 'calculator', 'settings'];
    for (let k = 0; k < kinds.length; k++) {
      const kind = kinds[k];
      await cycle(kind);
      const first = await footprint();
      for (let i = 0; i < 4; i++) await cycle(kind);
      const last = await footprint();
      assert.ok(last.nodes <= first.nodes + 40, kind + ' nodes grew from ' + first.nodes + ' to ' + last.nodes);
      assert.ok(last.listeners <= first.listeners + 8, kind + ' listeners grew from ' + first.listeners + ' to ' + last.listeners);
    }
    await cdp.detach();
    await p._ctx.close();
  });

  await test('idle tree omits per-leaf titles and defers the search index', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const idle = await p.evaluate(() => ({
      titles: document.querySelectorAll('#treeWorld .leaf title').length,
      twigTitles: document.querySelectorAll('#treeWorld [data-twig] title').length,
      twigNamed: document.querySelector('#treeWorld [data-twig]') && document.querySelector('#treeWorld [data-twig]').getAttribute('aria-label'),
      leaves: document.querySelectorAll('#treeWorld .leaf[data-skill]').length,
      uses: document.querySelectorAll('#treeWorld .leaf use').length,
      named: document.querySelector('#treeWorld .leaf[data-skill]') && document.querySelector('#treeWorld .leaf[data-skill]').getAttribute('aria-label'),
      searchReady: !!(window.__skillgrove.searchIndexReady && window.__skillgrove.searchIndexReady()),
      trunkPaths: document.querySelectorAll('#trunk path').length
    }));
    assert.ok(idle.leaves > 8, JSON.stringify(idle));
    assert.strictEqual(idle.titles, 0, 'mounted leaves use aria-label instead of SVG titles');
    assert.strictEqual(idle.twigTitles, 0, 'twigs use aria-label instead of SVG titles');
    assert.ok(idle.twigNamed, 'a twig keeps an accessible name');
    assert.ok(idle.uses > 8, JSON.stringify(idle));
    assert.ok(idle.named, 'a live leaf keeps an accessible name');
    assert.strictEqual(idle.searchReady, false, 'the search trigram index stays off the idle boot path');
    assert.ok(idle.trunkPaths >= 4, JSON.stringify(idle));
    await p.evaluate(() => document.getElementById('ginkgoSearchBtn').click());
    await p.waitForSelector('#ginkgoSearch');
    const opened = await p.evaluate(() => window.__skillgrove.searchIndexReady());
    assert.strictEqual(opened, true, 'the first Search open builds the index');
    await p.evaluate(() => document.getElementById('ginkgoSearchClose').click());
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await p.evaluate(() => document.getElementById('ginkgoSearchBtn').click());
    await p.waitForSelector('#ginkgoSearch');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.searchIndexReady()), true, 'a second Search open reuses the index');
    await p._ctx.close();
  });

  await test('zoom sweep keeps the camera on a transform and settles LOD', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const sweep = await p.evaluate(async () => {
      window.GinkgoRender.resetFrameWork();
      const svg = document.getElementById('ginkgoTree');
      const cx = svg.clientWidth / 2;
      const cy = svg.clientHeight / 2;
      const before = window.GinkgoLive.camera();
      for (let i = 0; i < 8; i++) window.GinkgoLive.zoomAt(1.08, cx, cy);
      const camera = document.getElementById('ginkgoCamera');
      const mid = {
        draws: window.GinkgoRender.frameWork().draws,
        transform: camera && (camera.style.transform || ''),
        k: window.GinkgoLive.camera().k,
        bitmap: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(svg))
      };
      await new Promise((resolve) => setTimeout(resolve, 120));
      window.GinkgoLive.flushPaint();
      const skill = (document.querySelector('#treeWorld .leaf[data-skill]') || {}).getAttribute
        ? document.querySelector('#treeWorld .leaf[data-skill]').getAttribute('data-skill')
        : '';
      const point = skill && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skill) : null;
      return {
        beforeK: before.k,
        mid: mid,
        afterDraws: window.GinkgoRender.frameWork().draws,
        lod: window.GinkgoLive.stats().lod,
        hit: !!(point && skill),
        bitmapAfter: !!(window.GinkgoRender.zoomBitmapVisible && window.GinkgoRender.zoomBitmapVisible(document.getElementById('ginkgoTree'))),
        worldHidden: document.getElementById('treeWorld').style.display === 'none',
        worldVisibility: document.getElementById('treeWorld').style.visibility
      };
    });
    assert.ok(sweep.mid.k > sweep.beforeK, JSON.stringify(sweep));
    assert.ok(/translate3d\(/.test(sweep.mid.transform), sweep.mid.transform);
    assert.ok(sweep.mid.draws <= 1, 'a same-band zoom sweep does not redraw once per step: ' + JSON.stringify(sweep.mid));
    assert.ok(sweep.afterDraws >= 1, 'zoom settle redraws labels and LOD');
    assert.strictEqual(sweep.bitmapAfter, false, 'zoom settle hides the snapshot');
    assert.strictEqual(sweep.worldHidden, false, 'zoom settle shows the vector tree');
    assert.notStrictEqual(sweep.worldVisibility, 'hidden', 'zoom settle restores vector visibility');
    assert.strictEqual(sweep.hit, true, 'hit testing still finds a leaf after the zoom settle');
    const again = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.05, svg.clientWidth / 2, svg.clientHeight / 2);
      window.GinkgoLive.zoomAt(1.05, svg.clientWidth / 2, svg.clientHeight / 2);
      await new Promise((resolve) => setTimeout(resolve, 120));
      return window.GinkgoLive.camera().k;
    });
    assert.ok(again > sweep.mid.k, 'a second zoom sweep still moves the camera');
    await p._ctx.close();
  });

  await test('course filter keeps the world identity and restores the camera', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const world = document.getElementById('treeWorld');
      const ident = world && world.dataset.ident;
      const collections = window.__skillgrove.collections;
      const selected = collections.selected();
      const one = selected && selected.length ? [selected[0]] : null;
      collections.setSelected(one);
      collections.setSelected(one);
      await new Promise((resolve) => setTimeout(resolve, 480));
      const filtered = {
        ident: document.getElementById('treeWorld').dataset.ident,
        k: window.GinkgoLive.camera().k,
        leaves: document.querySelectorAll('#treeWorld .leaf[data-skill]').length
      };
      collections.setSelected(null);
      await new Promise((resolve) => setTimeout(resolve, 480));
      const restoredStats = window.GinkgoLive.stats();
      const svg = document.getElementById('ginkgoTree');
      const cam = window.GinkgoLive.camera();
      const snapOpts = {
        camera: cam,
        anchor: cam,
        lod: restoredStats.lod,
        viewW: svg.clientWidth,
        viewH: svg.clientHeight
      };
      const started = performance.now();
      while (!window.GinkgoRender.zoomBitmapMatches(svg, snapOpts) && performance.now() - started < 4000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      return {
        ident: ident,
        filtered: filtered,
        restoredIdent: document.getElementById('treeWorld').dataset.ident,
        restoredLeaves: document.querySelectorAll('#treeWorld .leaf[data-skill]').length,
        restoredLod: restoredStats.lod,
        restoredCanvas: !!document.getElementById('ginkgoLeafCanvas'),
        restoredModelLeaves: restoredStats.leaves,
        snapshotMatched: window.GinkgoRender.zoomBitmapMatches(svg, snapOpts)
      };
    });
    assert.ok(report.ident, JSON.stringify(report));
    assert.strictEqual(report.filtered.ident, report.ident, 'a course filter reuses the cached world');
    assert.strictEqual(report.restoredIdent, report.ident, 'filter restore keeps the same world');
    assert.ok(report.filtered.leaves > 0, JSON.stringify(report));
    assert.ok(report.restoredModelLeaves > 8, JSON.stringify(report));
    assert.ok(report.restoredLod === 'near' ? report.restoredLeaves > 0 : report.restoredCanvas, JSON.stringify(report));
    assert.strictEqual(report.snapshotMatched, true, 'filter restore still captures a zoom snapshot: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('overview canvas uses the size passed by the tree draw', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoScale && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = { course: [{ id: 'ch', title: 'Chapter', skills: ['one', 'two'] }] };
      const shape = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Physics', base_t: 0.6, side: 'left', angle: 40, length: 400, bend: -12 }],
        shoots: [{ id: 'shoot', limb: 'limb', t: 0.55, angle: 0, length: 220, course: 'course' }]
      };
      const model = R.layout(shape, chapters, {});
      model.leafIndex = window.GinkgoScale.buildIndex(model);
      const NS = 'http://www.w3.org/2000/svg';
      const stage = document.createElement('div');
      stage.style.cssText = 'position:absolute;left:-4000px;top:0;width:800px;height:600px';
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'ginkgoTree';
      svg.setAttribute('width', '800');
      svg.setAttribute('height', '600');
      svg.style.cssText = 'width:800px;height:600px';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      svg.appendChild(world);
      stage.appendChild(svg);
      document.body.appendChild(stage);
      const zoom = 0.2;
      const cam = { x: 40, y: 30, k: zoom };
      const bounds = model.bounds || { minX: -200, minY: -200, maxX: 800, maxY: 800 };
      window.GinkgoScale.paintCanvas(stage, svg, model, {
        zoom: zoom,
        camera: cam,
        view: { minX: bounds.minX - 80, minY: bounds.minY - 80, maxX: bounds.maxX + 80, maxY: bounds.maxY + 80 },
        viewW: 640,
        viewH: 400,
        stateGen: 1
      });
      const canvas = stage.querySelector('#ginkgoLeafCanvas');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const sized = {
        width: canvas ? canvas.width : 0,
        height: canvas ? canvas.height : 0,
        expectW: Math.max(1, Math.round(640 * dpr)),
        expectH: Math.max(1, Math.round(400 * dpr)),
        painted: window.GinkgoScale.paintSnapshot().painted
      };
      stage.remove();
      window.GinkgoLive.fit();
      const live = document.getElementById('ginkgoTree');
      const liveCanvas = document.getElementById('ginkgoLeafCanvas');
      const liveDpr = Math.min(2, window.devicePixelRatio || 1);
      return {
        sized: sized,
        liveLod: window.GinkgoLive.stats().lod,
        liveW: liveCanvas ? liveCanvas.width : 0,
        liveH: liveCanvas ? liveCanvas.height : 0,
        liveExpectW: live ? Math.max(1, Math.round(live.clientWidth * liveDpr)) : 0,
        liveExpectH: live ? Math.max(1, Math.round(live.clientHeight * liveDpr)) : 0
      };
    });
    assert.strictEqual(report.sized.width, report.sized.expectW, JSON.stringify(report));
    assert.strictEqual(report.sized.height, report.sized.expectH, JSON.stringify(report));
    assert.ok(report.sized.painted > 0, JSON.stringify(report));
    if (report.liveLod !== 'near') {
      assert.strictEqual(report.liveW, report.liveExpectW, JSON.stringify(report));
      assert.strictEqual(report.liveH, report.liveExpectH, JSON.stringify(report));
    }
    await p._ctx.close();
  });

  await test('zoom snapshot recaptures after the camera settles elsewhere', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const ready = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const size = { w: svg.clientWidth, h: svg.clientHeight };
      const cam = window.GinkgoLive.camera();
      const opts = { camera: cam, lod: window.GinkgoLive.stats().lod, viewW: size.w, viewH: size.h };
      const started = performance.now();
      while (!window.GinkgoRender.zoomBitmapMatches(svg, opts) && performance.now() - started < 4000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      return window.GinkgoRender.zoomBitmapMatches(svg, opts);
    });
    assert.strictEqual(ready, true, 'the settled camera gets a matching snapshot');
    await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.35, svg.clientWidth / 2, svg.clientHeight / 2);
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
    });
    const stale = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      const svgBox = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.2, svgBox.clientWidth / 2, svgBox.clientHeight / 2);
      const cam = window.GinkgoLive.camera();
      return {
        visible: window.GinkgoRender.zoomBitmapVisible(svg),
        matches: window.GinkgoRender.zoomBitmapMatches(svg, {
          camera: cam,
          lod: window.GinkgoLive.stats().lod,
          viewW: svg.clientWidth,
          viewH: svg.clientHeight
        })
      };
    });
    assert.strictEqual(stale.visible, false, 'a zoom right after fit does not show the previous crop: ' + JSON.stringify(stale));
    const again = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      const cam = window.GinkgoLive.camera();
      const opts = { camera: cam, anchor: cam, lod: window.GinkgoLive.stats().lod, viewW: svg.clientWidth, viewH: svg.clientHeight };
      const started = performance.now();
      while (!window.GinkgoRender.zoomBitmapMatches(svg, opts) && performance.now() - started < 4000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      const matched = window.GinkgoRender.zoomBitmapMatches(svg, opts);
      window.GinkgoLive.zoomAt(1.08, svg.clientWidth / 2, svg.clientHeight / 2);
      return { matched: matched, visible: window.GinkgoRender.zoomBitmapVisible(svg) };
    });
    assert.strictEqual(again.matched, true, 'settle recaptures the new camera');
    assert.strictEqual(again.visible, true, 'a later zoom scales the recaptured snapshot');
    await p._ctx.close();
  });

  await test('a newer zoom capture wins over an older raster', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoRender.ensureZoomBitmap);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const cam = window.GinkgoLive.camera();
      const base = { lod: 'near', viewW: svg.clientWidth, viewH: svg.clientHeight };
      const first = window.GinkgoRender.ensureZoomBitmap(svg, Object.assign({ camera: cam }, base));
      const moved = { x: cam.x + 40, y: cam.y + 12, k: cam.k };
      const second = window.GinkgoRender.ensureZoomBitmap(svg, Object.assign({ camera: moved }, base));
      await first;
      await second;
      return {
        oldMatch: window.GinkgoRender.zoomBitmapMatches(svg, Object.assign({ camera: cam }, base)),
        newMatch: window.GinkgoRender.zoomBitmapMatches(svg, Object.assign({ camera: moved }, base))
      };
    });
    assert.strictEqual(report.newMatch, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('mid zoom leaves stay out of keyboard order and focus returns after settle', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const focused = await p.evaluate(async () => {
      const leaf = document.querySelector('#treeWorld .leaf[data-skill]');
      leaf.setAttribute('tabindex', '0');
      leaf.focus({ preventScroll: true });
      const key = leaf.getAttribute('data-leaf');
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.08, svg.clientWidth / 2, svg.clientHeight / 2);
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      const active = document.activeElement;
      return {
        key: key,
        active: active && active.getAttribute && active.getAttribute('data-leaf'),
        visibility: document.getElementById('treeWorld').style.visibility
      };
    });
    assert.strictEqual(focused.active, focused.key, 'zoom settle restores the focused leaf: ' + JSON.stringify(focused));
    assert.notStrictEqual(focused.visibility, 'hidden', 'zoom settle shows the vector tree again');
    const mid = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      for (let i = 0; i < 12 && window.GinkgoLive.stats().lod === 'near'; i++) {
        window.GinkgoLive.zoomAt(0.82, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      svg.setAttribute('tabindex', '0');
      svg.focus();
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const active = document.activeElement;
      const hidden = document.querySelector('#treeWorld .leaf[data-skill]:not([data-keep="1"])');
      return {
        lod: window.GinkgoLive.stats().lod,
        activeKeep: active && active.getAttribute && active.getAttribute('data-keep'),
        activeSkill: active && active.getAttribute && active.getAttribute('data-skill'),
        hiddenDisplay: hidden ? getComputedStyle(hidden).display : '',
        activeHidden: !!(hidden && active === hidden)
      };
    });
    assert.ok(mid.lod === 'mid' || mid.lod === 'far', JSON.stringify(mid));
    assert.strictEqual(mid.activeHidden, false, 'keyboard order skips leaves hidden at mid or far: ' + JSON.stringify(mid));
    if (mid.activeSkill) assert.strictEqual(mid.activeKeep, '1', JSON.stringify(mid));
    await p._ctx.close();
  });

  await test('opening the skill panel recenters a highlighted leaf on the live width', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      const leafNode = document.querySelector('#treeWorld .leaf[data-skill]');
      const id = leafNode && leafNode.getAttribute('data-skill');
      const panel = document.getElementById('panel') || document.createElement('div');
      if (!panel.id) {
        panel.id = 'panel';
        document.body.appendChild(panel);
      }
      panel.classList.add('open');
      window.GinkgoLive.highlight(id, true);
      const started = performance.now();
      let delta = Infinity;
      let screenX = 0;
      let expect = 0;
      while (performance.now() - started < 800) {
        const leaf = window.GinkgoLive.leaf(id);
        const cam = window.GinkgoLive.camera();
        screenX = cam.x + leaf.x * cam.k;
        expect = (svg.clientWidth - Math.min(372, svg.clientWidth * 0.94)) / 2;
        delta = Math.abs(screenX - expect);
        if (delta < 2) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return { id: id, delta: delta, width: svg.clientWidth, screenX: screenX, expect: expect };
    });
    assert.ok(report.width >= 700, JSON.stringify(report));
    assert.ok(report.delta < 2, 'panel open left the leaf on the cached width: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('fit after a resize ignores the zoom size cache', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.05, svg.clientWidth / 2, svg.clientHeight / 2);
    });
    await p.setViewport({ width: 1100, height: 760 });
    const fitted = await p.evaluate(() => {
      window.GinkgoLive.fit();
      const svg = document.getElementById('ginkgoTree');
      return { cam: window.GinkgoLive.camera(), w: svg.clientWidth, h: svg.clientHeight };
    });
    await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const again = await p.evaluate(() => {
      window.GinkgoLive.fit();
      return window.GinkgoLive.camera();
    });
    assert.ok(Math.abs(fitted.cam.k - again.k) < 0.001, JSON.stringify({ fitted: fitted, again: again }));
    assert.ok(Math.abs(fitted.cam.x - again.x) < 1 && Math.abs(fitted.cam.y - again.y) < 1, JSON.stringify({ fitted: fitted, again: again }));
    await p._ctx.close();
  });

  await test('wheel pan waits to capture the zoom snapshot until the gesture ends', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const render = window.GinkgoRender;
      const orig = render.ensureZoomBitmap;
      let calls = 0;
      render.ensureZoomBitmap = function () {
        calls += 1;
        return orig.apply(this, arguments);
      };
      const rect = svg.getBoundingClientRect();
      const before = window.GinkgoLive.camera();
      for (let i = 0; i < 5; i++) {
        svg.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: 16,
          clientX: rect.left + rect.width * 0.5,
          clientY: rect.top + rect.height * 0.5
        }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const during = calls;
      const moved = window.GinkgoLive.camera();
      await new Promise((resolve) => setTimeout(resolve, 220));
      window.GinkgoLive.flushPaint();
      const after = calls;
      render.ensureZoomBitmap = orig;
      return {
        during: during,
        after: after,
        scale: !!window.GinkgoScale,
        moved: moved.x !== before.x || moved.y !== before.y
      };
    });
    assert.strictEqual(report.scale, true, 'the wheel-pan capture skip is checked with the scale canvas loaded');
    assert.strictEqual(report.during, 0, 'wheel pan captured a snapshot during the gesture: ' + JSON.stringify(report));
    assert.strictEqual(report.moved, true, JSON.stringify(report));
    assert.ok(report.after >= 1, 'the snapshot is captured after the wheel pan ends: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('zoom settle leaves focus on the control the user moved to', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const leaf = document.querySelector('#treeWorld .leaf[data-skill]');
      if (leaf && leaf.focus) leaf.focus();
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.2, svg.clientWidth / 2, svg.clientHeight / 2);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const buttons = Array.prototype.slice.call(document.querySelectorAll('button, a[href]'));
      const button = buttons.find((node) => node.offsetParent !== null && !node.disabled);
      if (button && button.focus) button.focus();
      await new Promise((resolve) => setTimeout(resolve, 140));
      window.GinkgoLive.flushPaint();
      return {
        found: !!button,
        button: !!(button && document.activeElement === button),
        active: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : ''
      };
    });
    assert.strictEqual(report.button, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('pointer pan cancels a queued zoom snapshot capture', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const render = window.GinkgoRender;
      const orig = render.ensureZoomBitmap;
      let calls = 0;
      render.ensureZoomBitmap = function () {
        calls += 1;
        return orig.apply(this, arguments);
      };
      window.GinkgoLive.fit();
      const started = performance.now();
      while (!window.GinkgoRender.zoomBitmapMatches(svg, {
        camera: window.GinkgoLive.camera(),
        lod: window.GinkgoLive.stats().lod,
        viewW: svg.clientWidth,
        viewH: svg.clientHeight
      }) && performance.now() - started < 4000) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      window.GinkgoLive.zoomAt(1.12, svg.clientWidth / 2, svg.clientHeight / 2);
      calls = 0;
      const rect = svg.getBoundingClientRect();
      const x0 = rect.left + rect.width * 0.45;
      const y0 = rect.top + rect.height * 0.5;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0, clientY: y0
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0 + 24, clientY: y0 + 10
      }));
      await new Promise((resolve) => setTimeout(resolve, 30));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const during = calls;
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse',
        button: 0, buttons: 0, clientX: x0 + 24, clientY: y0 + 10
      }));
      window.GinkgoLive.flushPaint();
      await new Promise((resolve) => setTimeout(resolve, 40));
      const after = calls;
      render.ensureZoomBitmap = orig;
      return { during: during, after: after };
    });
    assert.strictEqual(report.during, 0, 'a pan captured a snapshot before the gesture ended: ' + JSON.stringify(report));
    assert.ok(report.after >= 1, 'the snapshot is captured after the pan ends: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('LOD settle restores focus only to a visible kept leaf', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod !== 'near'; i++) {
        window.GinkgoLive.zoomAt(1.15, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      const leaf = document.querySelector('#treeWorld .leaf[data-skill]:not([data-keep="1"])');
      if (leaf) {
        leaf.setAttribute('tabindex', '0');
        leaf.focus({ preventScroll: true });
      }
      const key = leaf && leaf.getAttribute('data-leaf');
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod === 'near'; i++) {
        window.GinkgoLive.zoomAt(0.82, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      /* Keep the previously focused leaf as the settle candidate even if the
         zoom hid it. The restore path must refuse a hidden leaf. */
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.GinkgoLive.flushPaint();
      const active = document.activeElement;
      const activeLeaf = active && active.classList && active.classList.contains('leaf') ? active : null;
      return {
        lod: window.GinkgoLive.stats().lod,
        key: key,
        hidden: !!(leaf && getComputedStyle(leaf).display === 'none'),
        activeKey: activeLeaf && activeLeaf.getAttribute('data-leaf'),
        activeDisplay: activeLeaf ? getComputedStyle(activeLeaf).display : '',
        activeKeep: activeLeaf && activeLeaf.getAttribute('data-keep'),
        focusedHiddenLeaf: !!(leaf && active === leaf && getComputedStyle(leaf).display === 'none')
      };
    });
    assert.ok(report.lod === 'mid' || report.lod === 'far', JSON.stringify(report));
    assert.strictEqual(report.focusedHiddenLeaf, false, 'settle refocused a leaf hidden by LOD: ' + JSON.stringify(report));
    if (report.activeKey) {
      assert.notStrictEqual(report.activeDisplay, 'none', 'settle focused a hidden leaf: ' + JSON.stringify(report));
      assert.strictEqual(report.activeKeep, '1', 'settle focused a leaf without data-keep: ' + JSON.stringify(report));
    }
    await p._ctx.close();
  });

  await test('mid zoom settle restores focus to the kept keyboard leaf', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod !== 'near'; i++) {
        window.GinkgoLive.zoomAt(1.15, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      const leaf = document.querySelector('#treeWorld .leaf[data-skill]');
      if (leaf) {
        leaf.setAttribute('tabindex', '0');
        leaf.focus({ preventScroll: true });
      }
      const key = leaf && leaf.getAttribute('data-leaf');
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod === 'near'; i++) {
        window.GinkgoLive.zoomAt(0.82, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.GinkgoLive.flushPaint();
      const seed = document.querySelector('#treeWorld .leaf[data-skill]');
      if (seed) window.GinkgoLive.highlight(seed.getAttribute('data-skill'), false);
      window.GinkgoLive.flushPaint();
      const kept = Array.prototype.find.call(
        document.querySelectorAll('#treeWorld .leaf[data-skill]'),
        (node) => getComputedStyle(node).display !== 'none'
      );
      if (kept) {
        kept.setAttribute('tabindex', '0');
        kept.focus({ preventScroll: true });
      }
      const keptKey = kept && kept.getAttribute('data-leaf');
      window.GinkgoLive.zoomAt(1.04, svg.clientWidth / 2, svg.clientHeight / 2);
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.GinkgoLive.flushPaint();
      const active = document.activeElement;
      return {
        lod: window.GinkgoLive.stats().lod,
        key: keptKey,
        keep: kept && kept.getAttribute('data-keep'),
        display: kept ? getComputedStyle(kept).display : '',
        active: active && active.getAttribute && active.getAttribute('data-leaf')
      };
    });
    assert.ok(report.lod === 'mid' || report.lod === 'far', JSON.stringify(report));
    assert.ok(report.key, JSON.stringify(report));
    assert.strictEqual(report.active, report.key, 'mid settle dropped keyboard focus: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('mid zoom settle keeps keyboard focus on a visible leaf', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod !== 'near'; i++) {
        window.GinkgoLive.zoomAt(1.15, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 160));
      window.GinkgoLive.flushPaint();
      svg.setAttribute('tabindex', '0');
      svg.focus();
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const focused = document.activeElement;
      const key = focused && focused.getAttribute && focused.getAttribute('data-leaf');
      for (let i = 0; i < 16 && window.GinkgoLive.stats().lod === 'near'; i++) {
        window.GinkgoLive.zoomAt(0.82, svg.clientWidth / 2, svg.clientHeight / 2);
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
      window.GinkgoLive.flushPaint();
      const active = document.activeElement;
      const leaf = key && document.querySelector('#treeWorld .leaf[data-leaf="' + key + '"]');
      return {
        lod: window.GinkgoLive.stats().lod,
        key: key,
        active: active && active.getAttribute && active.getAttribute('data-leaf'),
        keep: leaf && leaf.getAttribute('data-keep'),
        display: leaf ? getComputedStyle(leaf).display : '',
        activeHidden: !!(active && active.classList && active.classList.contains('leaf') && getComputedStyle(active).display === 'none')
      };
    });
    assert.ok(report.lod === 'mid' || report.lod === 'far', JSON.stringify(report));
    assert.ok(report.key, JSON.stringify(report));
    assert.strictEqual(report.activeHidden, false, 'settle focused a hidden leaf: ' + JSON.stringify(report));
    assert.strictEqual(report.active, report.key, 'mid settle dropped keyboard focus: ' + JSON.stringify(report));
    assert.strictEqual(report.keep, '1', JSON.stringify(report));
    assert.notStrictEqual(report.display, 'none', JSON.stringify(report));
    await p._ctx.close();
  });

  await test('mid snapshot copies leaves before raster and draws them under the SVG', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      window.GinkgoLive.fit();
      const svg = document.getElementById('ginkgoTree');
      const leaf = document.getElementById('ginkgoLeafCanvas');
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.drawImage;
      const calls = [];
      proto.drawImage = function (src) {
        if (src && src.id === 'ginkgoLeafCanvas' && this.canvas) this.canvas.__leafCopy = true;
        calls.push({
          fromLeaf: !!(src && src.id === 'ginkgoLeafCanvas'),
          fromCopy: !!(src && src.__leafCopy),
          dest: this.canvas
        });
        return orig.apply(this, arguments);
      };
      try {
        const cam = window.GinkgoLive.camera();
        const opts = {
          camera: cam,
          lod: window.GinkgoLive.stats().lod,
          viewW: svg.clientWidth,
          viewH: svg.clientHeight
        };
        await window.GinkgoRender.ensureZoomBitmap(svg, opts);
        const leafCopyAt = calls.findIndex((call) => call.fromLeaf);
        let stackOrder = [];
        let stackDest = null;
        calls.forEach((call) => {
          if (call.fromCopy) stackDest = call.dest;
        });
        calls.forEach((call) => {
          if (call.dest !== stackDest) return;
          if (call.fromCopy) stackOrder.push('leaf');
          else if (!call.fromLeaf) stackOrder.push('svg');
        });
        const leafAt = stackOrder.indexOf('leaf');
        const labelRedraw = leafAt >= 0 && stackOrder.slice(leafAt + 1).indexOf('svg') >= 0;
        return {
          lod: opts.lod,
          leafCopyAt: leafCopyAt,
          leafVisible: !!(leaf && leaf.style.display !== 'none' && leaf.width > 0),
          stackOrder: stackOrder.join(','),
          labelRedraw: labelRedraw,
          matched: window.GinkgoRender.zoomBitmapMatches(svg, opts)
        };
      } finally {
        proto.drawImage = orig;
      }
    });
    assert.strictEqual(report.lod, 'mid', JSON.stringify(report));
    assert.strictEqual(report.leafVisible, true, 'the overview keeps the live leaf canvas: ' + JSON.stringify(report));
    assert.ok(report.leafCopyAt >= 0, 'mid capture copies the live leaf canvas: ' + JSON.stringify(report));
    assert.ok(report.stackOrder.indexOf('svg,leaf') === 0, 'mid snapshot draws the SVG before the leaves: ' + JSON.stringify(report));
    assert.strictEqual(report.labelRedraw, true, 'mid snapshot redraws labels above the leaves: ' + JSON.stringify(report));
    assert.strictEqual(report.matched, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('snapshot keeps the leaf pixels from the capture camera', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      window.GinkgoLive.fit();
      const svg = document.getElementById('ginkgoTree');
      const leaf = document.getElementById('ginkgoLeafCanvas');
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.drawImage;
      let copiedBeforeMove = false;
      let moved = false;
      let copyCanvas = null;
      let stackedFromStartCopy = false;
      let liveCopyAfterMove = false;
      proto.drawImage = function (src) {
        if (src && src.id === 'ginkgoLeafCanvas') {
          if (!moved) {
            copiedBeforeMove = true;
            copyCanvas = this.canvas;
          } else {
            liveCopyAfterMove = true;
          }
        }
        if (moved && copyCanvas && src === copyCanvas) stackedFromStartCopy = true;
        return orig.apply(this, arguments);
      };
      try {
        const cam = window.GinkgoLive.camera();
        const opts = {
          camera: cam,
          lod: window.GinkgoLive.stats().lod,
          viewW: svg.clientWidth,
          viewH: svg.clientHeight
        };
        const pending = window.GinkgoRender.ensureZoomBitmap(svg, opts);
        const copiedAtStart = copiedBeforeMove;
        moved = true;
        window.GinkgoLive.zoomAt(1.2, svg.clientWidth / 2, svg.clientHeight / 2);
        window.GinkgoLive.flushPaint();
        const ok = await pending;
        return {
          copiedAtStart: copiedAtStart,
          stackedFromStartCopy: stackedFromStartCopy,
          liveCopyAfterMove: liveCopyAfterMove,
          ok: ok,
          lod: opts.lod,
          leaf: !!(leaf && leaf.width > 0)
        };
      } finally {
        proto.drawImage = orig;
      }
    });
    assert.strictEqual(report.lod, 'mid', JSON.stringify(report));
    assert.strictEqual(report.copiedAtStart, true, 'leaf pixels are copied before the camera can move: ' + JSON.stringify(report));
    assert.ok(report.ok === false || report.stackedFromStartCopy, 'a finished capture stacks the capture-time leaf copy: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('mid snapshot redraws selection rings above the leaves', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      window.GinkgoLive.fit();
      const svg = document.getElementById('ginkgoTree');
      const seed = document.querySelector('#treeWorld .leaf[data-skill]');
      if (seed) window.GinkgoLive.highlight(seed.getAttribute('data-skill'), false);
      window.GinkgoLive.flushPaint();
      const rings = document.querySelectorAll('#ginkgoTargets .leaf-target').length;
      const badges = document.querySelectorAll('#labelLayers .label-layer:not([data-fading="1"]) .label-badge').length;
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.drawImage;
      let patchCopies = 0;
      let stacked = false;
      proto.drawImage = function (src) {
        if (src && src.__leafCopy) stacked = true;
        if (!stacked && src && src.tagName === 'CANVAS' && this.canvas && this.canvas !== src && this.canvas.width < src.width) {
          patchCopies += 1;
        }
        return orig.apply(this, arguments);
      };
      try {
        const cam = window.GinkgoLive.camera();
        const opts = {
          camera: cam,
          lod: window.GinkgoLive.stats().lod,
          viewW: svg.clientWidth,
          viewH: svg.clientHeight
        };
        await window.GinkgoRender.ensureZoomBitmap(svg, opts);
        return {
          lod: opts.lod,
          rings: rings,
          badges: badges,
          patchCopies: patchCopies,
          matched: window.GinkgoRender.zoomBitmapMatches(svg, opts)
        };
      } finally {
        proto.drawImage = orig;
      }
    });
    assert.strictEqual(report.lod, 'mid', JSON.stringify(report));
    assert.ok(report.rings > 0, 'the selected skill keeps a selection ring: ' + JSON.stringify(report));
    assert.ok(report.patchCopies >= report.rings + report.badges, 'mid snapshot copies rings and labels before leaves cover them: ' + JSON.stringify(report));
    assert.strictEqual(report.matched, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('mid snapshot ignores fading label layers', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      window.GinkgoLive.fit();
      window.GinkgoLive.flushPaint();
      const layer = document.querySelector('#labelLayers .label-layer');
      if (layer && layer.parentNode) {
        const settled = layer.cloneNode(true);
        layer.setAttribute('data-fading', '1');
        layer.parentNode.appendChild(settled);
      }
      const fading = document.querySelectorAll('#labelLayers .label-layer[data-fading="1"] .label-badge').length;
      const visible = document.querySelectorAll('#labelLayers .label-layer:not([data-fading="1"]) .label-badge').length;
      const rings = document.querySelectorAll('#ginkgoTargets .leaf-target').length;
      const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      const layers = document.querySelectorAll('#labelLayers .label-layer').length;
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.drawImage;
      let patchCopies = 0;
      let stacked = false;
      proto.drawImage = function (src) {
        if (src && src.__leafCopy) stacked = true;
        if (!stacked && src && src.tagName === 'CANVAS' && this.canvas && this.canvas !== src && this.canvas.width < src.width) {
          patchCopies += 1;
        }
        return orig.apply(this, arguments);
      };
      try {
        const cam = window.GinkgoLive.camera();
        const opts = {
          camera: cam,
          lod: window.GinkgoLive.stats().lod,
          viewW: svg.clientWidth,
          viewH: svg.clientHeight
        };
        await window.GinkgoRender.ensureZoomBitmap(svg, opts);
        return { fading: fading, visible: visible, rings: rings, patchCopies: patchCopies, lod: opts.lod, reduced: reduced, layers: layers };
      } finally {
        proto.drawImage = orig;
      }
    });
    assert.ok(report.fading > 0, 'the capture starts while a label layer is fading: ' + JSON.stringify(report));
    assert.ok(report.patchCopies <= report.visible + report.rings, 'fading labels are not pasted over the leaves: ' + JSON.stringify(report));
    assert.ok(report.patchCopies >= report.visible, 'settled labels are still redrawn: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('idle tree does not schedule a sparkle rAF loop', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoLive.stats().leaves > 8);
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning());
    const report = await p.evaluate(async () => {
      let rafCount = 0;
      const orig = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = function (cb) {
        rafCount += 1;
        return orig(cb);
      };
      const sparkleBefore = document.querySelectorAll('.bud-sparkle').length;
      const running = window.GinkgoRender.sparkleRunning();
      await new Promise((resolve) => setTimeout(resolve, 2000));
      window.requestAnimationFrame = orig;
      return {
        rafCount: rafCount,
        sparkleBefore: sparkleBefore,
        sparkleAfter: document.querySelectorAll('.bud-sparkle').length,
        running: running,
        stillRunning: window.GinkgoRender.sparkleRunning()
      };
    });
    assert.ok(report.sparkleBefore > 0, JSON.stringify(report));
    assert.strictEqual(report.running, true, JSON.stringify(report));
    assert.strictEqual(report.stillRunning, true, JSON.stringify(report));
    assert.ok(report.rafCount < 8, 'idle tree scheduled rAF frames: ' + JSON.stringify(report));
    await p._ctx.close();
  });

  await test('hidden tab tears down live sparkles and visible tab restores them', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoRender && window.GinkgoRender.sparkleRunning());
    const report = await p.evaluate(() => {
      const proto = Document.prototype;
      const previous = Object.getOwnPropertyDescriptor(proto, 'hidden');
      let forced = true;
      Object.defineProperty(proto, 'hidden', { configurable: true, get() { return forced; } });
      const before = document.querySelectorAll('#ginkgoTree .bud-sparkle').length;
      document.dispatchEvent(new Event('visibilitychange'));
      const sparkleAnims = document.getAnimations().filter((anim) => {
        const target = anim.effect && anim.effect.target;
        return target && target.classList && (target.classList.contains('bud-sparkle') || target.classList.contains('bud-sparkle-sway'));
      });
      const torn = {
        hidden: document.hidden,
        running: window.GinkgoRender.sparkleRunning(),
        reason: window.GinkgoRender.sparkleReason(),
        dots: document.querySelectorAll('#ginkgoTree .bud-sparkle').length,
        runningAnims: sparkleAnims.filter((anim) => anim.playState === 'running').length
      };
      forced = false;
      document.dispatchEvent(new Event('visibilitychange'));
      const back = {
        hidden: document.hidden,
        running: window.GinkgoRender.sparkleRunning(),
        dots: document.querySelectorAll('#ginkgoTree .bud-sparkle').length
      };
      if (previous) Object.defineProperty(proto, 'hidden', previous);
      else delete proto.hidden;
      return { before, torn, back };
    });
    assert.ok(report.before > 0, JSON.stringify(report));
    assert.strictEqual(report.torn.hidden, true, JSON.stringify(report));
    assert.strictEqual(report.torn.running, false, JSON.stringify(report));
    assert.strictEqual(report.torn.reason, 'hidden', JSON.stringify(report));
    assert.strictEqual(report.torn.dots, 0, JSON.stringify(report));
    assert.strictEqual(report.torn.runningAnims, 0, JSON.stringify(report));
    assert.strictEqual(report.back.hidden, false, JSON.stringify(report));
    assert.strictEqual(report.back.running, true, JSON.stringify(report));
    assert.ok(report.back.dots > 0, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('sparkle CSS keeps side sway and a sine fade', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.sparkleRunning());
    const report = await p.evaluate(async () => {
      const style = document.getElementById('ginkgoSparkleStyle');
      const css = style ? style.textContent : '';
      const fade = css.match(/@keyframes ginkgo-bud-sparkle\{([^@]+)\}/);
      const wave = css.match(/@keyframes ginkgo-bud-wave\{([^@]+)\}/);
      const fadeText = fade ? fade[1] : '';
      const waveText = wave ? wave[1] : '';
      const quarter = fadeText.match(/25\.00%\{opacity:([0-9.]+)/);
      const mid = fadeText.match(/50\.00%\{opacity:([0-9.]+)/);
      const node = document.querySelector('#ginkgoTree .bud-sparkle');
      const sway = node && node.parentNode;
      const left0 = sway ? sway.getBoundingClientRect().left : 0;
      await new Promise((resolve) => setTimeout(resolve, 320));
      const left1 = sway ? sway.getBoundingClientRect().left : 0;
      return {
        css: !!style,
        quarter: quarter ? Number(quarter[1]) : null,
        mid: mid ? Number(mid[1]) : null,
        fadeStops: (fadeText.match(/%\{opacity:/g) || []).length,
        waveHasNeg: /--sparkle-wave:-/.test(waveText),
        waveHasPos: /--sparkle-wave:0\.[1-9]/.test(waveText),
        swayClass: !!(sway && sway.classList && sway.classList.contains('bud-sparkle-sway')),
        leftDelta: Math.abs(left1 - left0),
        running: window.GinkgoRender.sparkleRunning()
      };
    });
    assert.strictEqual(report.css, true, JSON.stringify(report));
    assert.ok(report.fadeStops >= 9, JSON.stringify(report));
    assert.ok(Math.abs(report.quarter - Math.sin(Math.PI / 4)) < 0.02, JSON.stringify(report));
    assert.ok(Math.abs(report.mid - 1) < 0.02, JSON.stringify(report));
    assert.strictEqual(report.waveHasNeg, true, JSON.stringify(report));
    assert.strictEqual(report.waveHasPos, true, JSON.stringify(report));
    assert.strictEqual(report.swayClass, true, JSON.stringify(report));
    assert.ok(report.leftDelta > 0.2, 'sparkle sway did not move sideways: ' + JSON.stringify(report));
    assert.strictEqual(report.running, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('pan and hover skip elementFromPoint and keep the leaf cursor', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      let efp = 0;
      const orig = Document.prototype.elementFromPoint;
      Document.prototype.elementFromPoint = function () {
        efp += 1;
        return orig.apply(this, arguments);
      };
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x0 = rect.left + rect.width * 0.45;
      const y0 = rect.top + rect.height * 0.5;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0, clientY: y0
      }));
      for (let i = 1; i <= 10; i++) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
          button: 0, buttons: 1, clientX: x0 + i * 6, clientY: y0 + i * 2
        }));
      }
      const panEfp = efp;
      const panCursor = svg.classList.contains('drag');
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
        button: 0, buttons: 0, clientX: x0 + 60, clientY: y0 + 20
      }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.GinkgoLive.fit();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const mounted = document.querySelector('#treeWorld .leaf[data-skill]');
      const skillId = mounted ? mounted.getAttribute('data-skill') : '';
      const point = skillId && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skillId) : null;
      efp = 0;
      if (point) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 32, pointerType: 'mouse',
          button: 0, buttons: 0, clientX: point.x, clientY: point.y
        }));
      }
      const hoverEfp = efp;
      Document.prototype.elementFromPoint = orig;
      return {
        panEfp: panEfp,
        panCursor: panCursor,
        hoverEfp: hoverEfp,
        hoverCursor: svg.classList.contains('hit'),
        skillId: skillId,
        point: point
      };
    });
    assert.strictEqual(report.panEfp, 0, JSON.stringify(report));
    assert.strictEqual(report.panCursor, true, JSON.stringify(report));
    assert.strictEqual(report.hoverEfp, 0, JSON.stringify(report));
    assert.ok(report.skillId && report.point, JSON.stringify(report));
    assert.strictEqual(report.hoverCursor, true, 'hovering a leaf still shows the pointer cursor: ' + JSON.stringify(report));
    const again = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const mounted = document.querySelector('#treeWorld .leaf[data-skill]');
      const skillId = mounted ? mounted.getAttribute('data-skill') : '';
      const point = skillId && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skillId) : null;
      if (point) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 33, pointerType: 'mouse',
          button: 0, buttons: 0, clientX: point.x, clientY: point.y
        }));
      }
      return svg.classList.contains('hit');
    });
    assert.strictEqual(again, true, 'a second hover sample still hits the leaf');
    await p._ctx.close();
  });

  await test('first pan does not open audio until the gesture ends', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.evaluateOnNewDocument(() => {
      const Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig || Orig.__counting) return;
      function CountingContext(...args) {
        window.__audioStarts = (window.__audioStarts || 0) + 1;
        return new Orig(...args);
      }
      CountingContext.prototype = Orig.prototype;
      CountingContext.__counting = true;
      window.AudioContext = CountingContext;
      window.webkitAudioContext = CountingContext;
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const during = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x0 = rect.left + rect.width * 0.45;
      const y0 = rect.top + rect.height * 0.5;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0, clientY: y0
      }));
      for (let i = 1; i <= 8; i++) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse',
          button: 0, buttons: 1, clientX: x0 + i * 6, clientY: y0 + i * 2
        }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return {
        audioStarts: window.__audioStarts || 0,
        playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing && window.SkillgroveMusic.playing()),
        musicLoaded: !!window.SkillgroveMusic
      };
    });
    assert.strictEqual(during.playing, false, JSON.stringify(during));
    assert.strictEqual(during.musicLoaded, false, 'music.js stays off the first pan frames: ' + JSON.stringify(during));
    await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse',
        button: 0, buttons: 0,
        clientX: rect.left + rect.width * 0.45 + 48,
        clientY: rect.top + rect.height * 0.5 + 16
      }));
    });
    await p.waitForFunction(() => window.SkillgroveMusic && window.SkillgroveMusic.playing(), { timeout: 8000 });
    const after = await p.evaluate(() => ({
      playing: window.SkillgroveMusic.playing(),
      audioStarts: window.__audioStarts || 0
    }));
    assert.strictEqual(after.playing, true);
    assert.ok(after.audioStarts >= 1, JSON.stringify(after));
    await p._ctx.close();
  });

  await test('muted first pan does not open an audio context', async () => {
    const p = await newPage({ version: 1, skills: {}, musicOn: false }, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 }, ui: { sound: false } });
    await p.evaluateOnNewDocument(() => {
      const Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig || Orig.__counting) return;
      function CountingContext(...args) {
        window.__audioStarts = (window.__audioStarts || 0) + 1;
        return new Orig(...args);
      }
      CountingContext.prototype = Orig.prototype;
      CountingContext.__counting = true;
      window.AudioContext = CountingContext;
      window.webkitAudioContext = CountingContext;
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x0 = rect.left + rect.width * 0.45;
      const y0 = rect.top + rect.height * 0.5;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 42, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0, clientY: y0
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 42, pointerType: 'mouse',
        button: 0, buttons: 0, clientX: x0, clientY: y0
      }));
      await new Promise((resolve) => setTimeout(resolve, 400));
      return {
        audioStarts: window.__audioStarts || 0,
        playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing && window.SkillgroveMusic.playing())
      };
    });
    assert.strictEqual(report.audioStarts, 0, JSON.stringify(report));
    assert.strictEqual(report.playing, false, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('music-off first pan unlocks audio without starting music', async () => {
    const p = await newPage({ version: 1, skills: {}, musicOn: false }, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.evaluateOnNewDocument(() => {
      const Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig || Orig.__counting) return;
      function CountingContext(...args) {
        window.__audioStarts = (window.__audioStarts || 0) + 1;
        return new Orig(...args);
      }
      CountingContext.prototype = Orig.prototype;
      CountingContext.__counting = true;
      window.AudioContext = CountingContext;
      window.webkitAudioContext = CountingContext;
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x0 = rect.left + rect.width * 0.45;
      const y0 = rect.top + rect.height * 0.5;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 43, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0, clientY: y0
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 43, pointerType: 'mouse',
        button: 0, buttons: 0, clientX: x0, clientY: y0
      }));
      await new Promise((resolve) => setTimeout(resolve, 400));
      return {
        audioStarts: window.__audioStarts || 0,
        playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing && window.SkillgroveMusic.playing())
      };
    });
    assert.ok(report.audioStarts >= 1, JSON.stringify(report));
    assert.strictEqual(report.playing, false, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('course filter apply and restore keep hover and skip elementFromPoint', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.GinkgoLive && window.GinkgoLive.stats().leaves > 8);
    const report = await p.evaluate(async () => {
      let efp = 0;
      const orig = Document.prototype.elementFromPoint;
      Document.prototype.elementFromPoint = function () {
        efp += 1;
        return orig.apply(this, arguments);
      };
      const collections = window.__skillgrove.collections;
      const selected = collections.selected();
      const one = selected && selected.length ? [selected[0]] : null;
      collections.setSelected(one);
      collections.setSelected(one);
      await new Promise((resolve) => setTimeout(resolve, 480));
      const filteredEfp = efp;
      collections.setSelected(null);
      await new Promise((resolve) => setTimeout(resolve, 480));
      const restoredEfp = efp;
      Document.prototype.elementFromPoint = orig;
      const svg = document.getElementById('ginkgoTree');
      const mounted = document.querySelector('#treeWorld .leaf[data-skill]');
      const skillId = mounted ? mounted.getAttribute('data-skill') : '';
      const point = skillId && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skillId) : null;
      if (point) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 51, pointerType: 'mouse',
          button: 0, buttons: 0, clientX: point.x, clientY: point.y
        }));
      }
      return {
        filteredEfp: filteredEfp,
        restoredEfp: restoredEfp,
        hoverCursor: svg.classList.contains('hit'),
        ident: document.getElementById('treeWorld').dataset.ident,
        leaves: window.GinkgoLive.stats().leaves
      };
    });
    assert.ok(report.filteredEfp <= 2, JSON.stringify(report));
    assert.ok(report.restoredEfp <= 4, JSON.stringify(report));
    assert.ok(report.ident, JSON.stringify(report));
    assert.ok(report.leaves > 8, JSON.stringify(report));
    assert.strictEqual(report.hoverCursor, true, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('grid and quiz close restore an unchanged tree and remount after progress', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const before = await p.evaluate(() => ({
      ident: document.getElementById('treeWorld').dataset.ident,
      leaves: window.GinkgoLive.stats().domLeaves,
      camera: window.GinkgoLive.camera()
    }));
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('treeView') && document.getElementById('treeView').hidden === false && document.querySelectorAll('#treeWorld .leaf').length > 0);
    const afterGrid = await p.evaluate(() => ({
      ident: document.getElementById('treeWorld').dataset.ident,
      leaves: document.querySelectorAll('#treeWorld .leaf').length,
      parked: window.__skillgrove.dom().parked,
      tiles: document.querySelectorAll('#gridView .tile').length
    }));
    assert.strictEqual(afterGrid.ident, before.ident, 'Grid close keeps the same world');
    assert.ok(afterGrid.leaves > 0, JSON.stringify(afterGrid));
    assert.strictEqual(afterGrid.parked, false);
    assert.strictEqual(afterGrid.tiles, 0);

    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const bank = sg.qa.bankCache()[id] || [];
      const qs = bank.filter(q => q && q.round === 1);
      await sg.qa.startQuiz(id, 1, 'practice', qs.length ? qs : bank.slice(0, 1));
    });
    await p.waitForSelector('#quiz.open');
    const quizOpen = await p.evaluate(() => ({
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      tree: document.getElementById('treeView')
    }));
    assert.strictEqual(quizOpen.parked, true, 'quiz unmounts the tree');
    assert.strictEqual(quizOpen.tree, null);
    assert.strictEqual(quizOpen.running, 0, 'quiz view has no running animation');
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => !document.getElementById('quiz').classList.contains('open') && document.querySelectorAll('#treeWorld .leaf').length > 0);
    const afterQuiz = await p.evaluate(() => ({
      ident: document.getElementById('treeWorld').dataset.ident,
      leaves: document.querySelectorAll('#treeWorld .leaf').length,
      parked: window.__skillgrove.dom().parked
    }));
    assert.strictEqual(afterQuiz.parked, false);
    assert.ok(afterQuiz.leaves > 0, JSON.stringify(afterQuiz));
    assert.strictEqual(afterQuiz.ident, before.ident, 'Quiz close keeps the same world');

    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const bank = sg.qa.bankCache()[id] || [];
      const qs = bank.filter(q => q && q.round === 1);
      await sg.qa.startQuiz(id, 1, 'practice', qs.length ? qs : bank.slice(0, 1));
    });
    await p.waitForSelector('#quiz.open');
    const beforeProgress = await p.evaluate(() => {
      const ids = window.__skillgrove.playableIds();
      const id = ids.find(skillId => window.GinkgoLive.leafCopies(skillId).some(copy => copy.state !== 'mastered')) || ids[0];
      return {
        id: id,
        copies: window.GinkgoLive.leafCopies(id).map(copy => copy.state)
      };
    });
    await p.evaluate((id) => {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"version":1,"skills":{}}');
      raw.version = 1;
      raw.skills = raw.skills || {};
      raw.skills[id] = { tier: 4, history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(raw));
      window.__skillgrove.reloadProgress();
    }, beforeProgress.id);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction((id) => {
      if (document.getElementById('quiz').classList.contains('open')) return false;
      const leaf = document.querySelector('#treeWorld .leaf[data-skill="' + id + '"]');
      return !!(leaf && leaf.getAttribute('data-state') === 'mastered');
    }, {}, beforeProgress.id);
    const afterProgress = await p.evaluate((id) => ({
      copies: window.GinkgoLive.leafCopies(id).map(copy => copy.state),
      leafState: (document.querySelector('#treeWorld .leaf[data-skill="' + id + '"]') || {}).getAttribute
        ? document.querySelector('#treeWorld .leaf[data-skill="' + id + '"]').getAttribute('data-state')
        : '',
      parked: window.__skillgrove.dom().parked
    }), beforeProgress.id);
    assert.strictEqual(afterProgress.parked, false);
    assert.ok(afterProgress.copies.length > 0, JSON.stringify(afterProgress));
    assert.ok(beforeProgress.copies.some(state => state !== 'mastered'), JSON.stringify(beforeProgress));
    afterProgress.copies.forEach(state => {
      assert.strictEqual(state, 'mastered', 'uncover paints the skill tier written while the quiz covered the tree');
    });
    assert.strictEqual(afterProgress.leafState, 'mastered', JSON.stringify(afterProgress));

    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    /* frameScope flies the camera. Opening Grid mid-flight cancels that
       flight, and uncover then paints the interrupted mid LOD, which
       mounts no DOM leaves. Wait until the framed near camera settles. */
    await p.waitForFunction(() => {
      const cam = window.GinkgoLive.camera();
      const key = cam ? [cam.x, cam.y, cam.k].join(',') : '';
      const prev = window.__scopeCamKey;
      window.__scopeCamKey = key;
      return !!(prev && prev === key
        && window.GinkgoLive.stats().lod === 'near'
        && document.querySelectorAll('#treeWorld .leaf').length > 0);
    });
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .gsec').length > 0);
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.querySelectorAll('#treeWorld .leaf').length > 0);
    const afterScope = await p.evaluate(() => ({
      leaves: document.querySelectorAll('#treeWorld .leaf').length,
      covered: window.GinkgoLive.covered()
    }));
    assert.ok(afterScope.leaves > 0, JSON.stringify(afterScope));
    assert.strictEqual(afterScope.covered, false);

    await p.evaluate(() => document.getElementById('btnProfile').click());
    await p.waitForFunction(() => {
      const profile = document.getElementById('profilePage');
      return !!(profile && profile.hidden === false);
    });
    const profileOpen = await p.evaluate(() => ({
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length
    }));
    assert.strictEqual(profileOpen.parked, true, 'profile unmounts the tree');
    assert.strictEqual(profileOpen.running, 0, 'profile view has no running animation');
    await p.evaluate(() => document.getElementById('profileClose').click());
    await p.waitForFunction(() => window.__skillgrove.dom().parked === false && window.GinkgoLive.stats().leaves > 8);

    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => window.GinkgoLive.rebuildLayout());
    const coveredRebuild = await p.evaluate(() => ({
      covered: window.GinkgoLive.covered(),
      world: !!document.getElementById('treeWorld'),
      leaves: document.querySelectorAll('#treeWorld .leaf').length
    }));
    assert.strictEqual(coveredRebuild.covered, true);
    assert.strictEqual(coveredRebuild.leaves, 0, JSON.stringify(coveredRebuild));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('treeWorld') && document.querySelectorAll('#treeWorld .leaf').length > 0);
    const afterRebuild = await p.evaluate(() => ({
      world: !!document.getElementById('treeWorld'),
      leaves: document.querySelectorAll('#treeWorld .leaf').length,
      covered: window.GinkgoLive.covered()
    }));
    assert.strictEqual(afterRebuild.world, true, JSON.stringify(afterRebuild));
    assert.ok(afterRebuild.leaves > 0, JSON.stringify(afterRebuild));
    assert.strictEqual(afterRebuild.covered, false);

    await p.evaluate(() => {
      const id = window.__skillgrove.playableIds()[0];
      window.SkillgroveApp.selectSkill(id, false);
    });
    await p.waitForFunction(() => document.getElementById('panel').classList.contains('open'));
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('treeWorld') && document.querySelectorAll('#treeWorld .leaf').length > 0);
    const afterPanel = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      return {
        leaves: document.querySelectorAll('#treeWorld .leaf').length,
        width: svg ? svg.clientWidth : 0,
        panel: document.getElementById('panel').classList.contains('open')
      };
    });
    assert.ok(afterPanel.leaves > 0, JSON.stringify(afterPanel));
    assert.ok(afterPanel.width > 0, JSON.stringify(afterPanel));
    await p._ctx.close();
  });

  await test('covered quiz profile and grid keep zero live leaves and low node counts', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const cdp = await p.target().createCDPSession();
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    async function coveredSample(treeView) {
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const payload = await cdp.send('Performance.getMetrics');
      const metrics = {};
      (payload.metrics || []).forEach(row => { metrics[row.name] = row.value; });
      const leaves = await p.evaluate((held) => {
        const parked = held || document.getElementById('treeView');
        return {
          documentLeaves: document.querySelectorAll('.leaf').length,
          parkedLeaves: parked ? parked.querySelectorAll('.leaf').length : 0,
          worldLeaves: document.querySelectorAll('#treeWorld .leaf').length
        };
      }, treeView);
      return {
        nodes: Math.round(metrics.Nodes || 0),
        documentLeaves: leaves.documentLeaves,
        parkedLeaves: leaves.parkedLeaves,
        worldLeaves: leaves.worldLeaves
      };
    }
    const treeHandle = await p.evaluateHandle(() => document.getElementById('treeView'));
    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const bank = sg.qa.bankCache()[id] || [];
      const qs = bank.filter(q => q && q.round === 1);
      await sg.qa.startQuiz(id, 1, 'practice', qs.length ? qs : bank.slice(0, 1));
    });
    await p.waitForSelector('#quiz.open');
    const quizCovered = await coveredSample(treeHandle);
    assert.strictEqual(quizCovered.documentLeaves, 0, JSON.stringify(quizCovered));
    assert.strictEqual(quizCovered.parkedLeaves, 0, JSON.stringify(quizCovered));
    assert.ok(quizCovered.nodes < 4000, 'quiz cover keeps CDP nodes near 1.5k: ' + quizCovered.nodes);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => document.querySelectorAll('#treeWorld .leaf').length > 0);

    await p.evaluate(() => document.getElementById('btnProfile').click());
    await p.waitForFunction(() => {
      const profile = document.getElementById('profilePage');
      return !!(profile && profile.hidden === false);
    });
    const profileCovered = await coveredSample(treeHandle);
    assert.strictEqual(profileCovered.documentLeaves, 0, JSON.stringify(profileCovered));
    assert.strictEqual(profileCovered.parkedLeaves, 0, JSON.stringify(profileCovered));
    assert.ok(profileCovered.nodes < 4000, 'profile cover keeps CDP nodes near 1.5k: ' + profileCovered.nodes);
    await p.evaluate(() => document.getElementById('profileClose').click());
    await p.waitForFunction(() => document.querySelectorAll('#treeWorld .leaf').length > 0);

    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    const gridCovered = await coveredSample(treeHandle);
    assert.strictEqual(gridCovered.documentLeaves, 0, JSON.stringify(gridCovered));
    assert.strictEqual(gridCovered.parkedLeaves, 0, JSON.stringify(gridCovered));
    assert.strictEqual(gridCovered.worldLeaves, 0, JSON.stringify(gridCovered));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.querySelectorAll('#treeWorld .leaf').length > 0);
    await treeHandle.dispose();
    await cdp.detach();
    await p._ctx.close();
  });

  await test('lazy grid open close cycles keep nodes and listeners bounded', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const cdp = await p.target().createCDPSession();
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    async function footprint() {
      await cdp.send('HeapProfiler.collectGarbage');
      await cdp.send('HeapProfiler.collectGarbage');
      const payload = await cdp.send('Performance.getMetrics');
      const metrics = {};
      (payload.metrics || []).forEach(row => { metrics[row.name] = row.value; });
      return {
        nodes: Math.round(metrics.Nodes || 0),
        listeners: Math.round(metrics.JSEventListeners || 0)
      };
    }
    async function cycle() {
      await p.evaluate(() => document.getElementById('vGrid').click());
      await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
      await p.evaluate(() => document.getElementById('vTree').click());
      await p.waitForFunction(() => document.getElementById('gridView').hidden === true);
    }
    await cycle();
    const first = await footprint();
    for (let i = 0; i < 4; i++) await cycle();
    const last = await footprint();
    assert.ok(last.nodes <= first.nodes + 40, 'grid nodes grew from ' + first.nodes + ' to ' + last.nodes);
    assert.ok(last.listeners <= first.listeners + 8, 'grid listeners grew from ' + first.listeners + ' to ' + last.listeners);
    await cdp.detach();
    await p._ctx.close();
  });
}

module.exports = { motion, virtual };
