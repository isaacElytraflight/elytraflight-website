/**
 * Reduced motion, an idle canvas, virtual tiles, and static views with no running animation.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function motion(ctx) {
  const {
    assert,
    sleep,
    newPage,
    store,
    showAll,
    test,
    BASE_URL,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('reduced motion disables decorative tree animations', async () => {
    const p = await openClassic();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    const reduced = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile.ready') || document.querySelector('#world .tile');
      if (tile) tile.classList.remove('offscreen');
      const cloud = document.querySelector('#skyClouds .cloud');
      const sw = document.querySelector('.sw.ready');
      return {
        ring: tile ? getComputedStyle(tile, '::after').animationName : 'missing',
        cloud: cloud ? getComputedStyle(cloud).animationName : 'missing',
        swatch: sw ? getComputedStyle(sw, '::after').animationName : 'missing'
      };
    });
    assert.strictEqual(reduced.ring, 'none', reduced.ring);
    assert.strictEqual(reduced.cloud, 'none', reduced.cloud);
    assert.strictEqual(reduced.swatch, 'none', reduced.swatch);
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.select('#nightMode', 'dark');
    const motion = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      document.getElementById('treeView').classList.remove('interacting');
      const tile = document.querySelector('#world .tile.ready') || document.querySelector('#world .tile');
      if (!tile) return { ring: 'missing', off: 'missing', cloud: 'missing' };
      tile.classList.remove('offscreen');
      const on = getComputedStyle(tile, '::after').animationName;
      tile.classList.add('offscreen');
      const off = getComputedStyle(tile, '::after').animationName;
      const cloud = document.querySelector('#skyClouds .cloud');
      return { ring: on, off, cloud: cloud ? getComputedStyle(cloud).animationName : 'missing' };
    });
    assert.strictEqual(motion.ring, 'ready-ring', motion.ring);
    assert.strictEqual(motion.off, 'none', motion.off);
    assert.strictEqual(motion.cloud, 'sky-cloud', motion.cloud);
    await p._ctx.close();
  });

  await test('zoomed-out canvas paints on change and idles', async () => {
    const p = await openClassic();
    await showAll(p);
    const paints = () => p.evaluate(() => window.__skillgrove.canvas.stats().paints);
    const countRaf = ms => p.evaluate(ms => new Promise(resolve => {
      let n = 0;
      const orig = window.requestAnimationFrame;
      window.requestAnimationFrame = function (fn) {
        n++;
        return orig.call(window, fn);
      };
      setTimeout(() => {
        window.requestAnimationFrame = orig;
        resolve(n);
      }, ms);
    }), ms);

    await p.evaluate(() => window.__skillgrove.lights.setScale(0.2));
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.lights.mode()), true, 'scale 0.2 is zoomed out');
    assert.strictEqual(await p.evaluate(() => document.getElementById('treeView').classList.contains('canvas-on')), true, 'zoomed-out tree is on the canvas');
    const idle = await countRaf(2000);
    assert.strictEqual(idle, 0, 'idle zoomed-out canvas scheduled ' + idle + ' frames');
    const held = await paints();
    await sleep(200);
    assert.strictEqual(await paints(), held, 'idle canvas kept painting');

    const beforePan = await paints();
    const spot = await p.$eval('#treeView', el => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(140, r.height / 2) };
    });
    await p.mouse.move(spot.x, spot.y);
    await p.mouse.down();
    await p.mouse.move(spot.x + 70, spot.y + 46, { steps: 6 });
    await p.mouse.up();
    await sleep(400);
    const afterPan = await paints();
    assert(afterPan > beforePan, 'pan did not repaint (' + beforePan + ' -> ' + afterPan + ')');

    await p.evaluate(() => window.__skillgrove.lights.setScale(1));
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.lights.mode()), false, 'scale 1 leaves zoomed-out mode');
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.2));
    await sleep(500);
    const again = await countRaf(2000);
    assert.strictEqual(again, 0, 're-entering zoomed-out mode scheduled ' + again + ' frames');

    const hiddenBefore = await paints();
    await p.evaluate(() => {
      window.__tabHidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__tabHidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__tabHidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.__skillgrove.lights.setScale(0.16);
    });
    await sleep(400);
    assert.strictEqual(await paints(), hiddenBefore, 'a hidden tab painted the canvas');
    await p.evaluate(() => {
      window.__tabHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(400);
    assert(await paints() > hiddenBefore, 'showing the tab did not paint');

    await p.evaluate(() => {
      window.__tabHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      window.__skillgrove.lights.setScale(1);
      const tv = document.getElementById('treeView');
      const tile = document.querySelector('#world .tile:not(.dim):not(.boxdim)') || document.querySelector('#world .tile');
      window.__hiddenExit = {
        on: tv.classList.contains('canvas-on'),
        handoff: tv.classList.contains('canvas-handoff'),
        opacity: getComputedStyle(tile).opacity,
        transition: getComputedStyle(tile).transitionProperty
      };
    });
    const hiddenExit = await p.evaluate(() => window.__hiddenExit);
    assert.strictEqual(hiddenExit.on, false, 'hidden zoom-in left the canvas up');
    assert.strictEqual(hiddenExit.handoff, true, 'hidden zoom-in skipped the handoff guard');
    assert.strictEqual(hiddenExit.opacity, '1', 'tiles stayed transparent without a snap, opacity ' + hiddenExit.opacity);
    await p.evaluate(() => {
      window.__tabHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(50);
    const shown = await p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const tile = document.querySelector('#world .tile:not(.dim):not(.boxdim)') || document.querySelector('#world .tile');
      return {
        on: tv.classList.contains('canvas-on'),
        handoff: tv.classList.contains('canvas-handoff'),
        opacity: getComputedStyle(tile).opacity,
        lights: window.__skillgrove.lights.mode()
      };
    });
    assert.strictEqual(shown.lights, false, 'scale 1 is not lights mode');
    assert.strictEqual(shown.on, false, 'canvas stayed on after the tab returned');
    assert.strictEqual(shown.handoff, false, 'handoff stayed after the tab returned');
    assert.strictEqual(shown.opacity, '1', 'tiles faded instead of showing, opacity ' + shown.opacity);

    await p.evaluate(() => {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
      const book = document.getElementById('todoBook');
      if (book) book.style.visibility = 'hidden';
      window.__skillgrove.lights.setScale(0.2);
    });
    await sleep(400);
    const store = await p.evaluate(() => {
      const canvas = document.getElementById('treeCanvas');
      const tv = document.getElementById('treeView');
      return { dpr: window.devicePixelRatio, canvasW: canvas.width, cssW: tv.clientWidth, ratio: canvas.width / tv.clientWidth };
    });
    assert.strictEqual(store.dpr, 2, 'DPR override did not stick');
    assert(Math.abs(store.ratio - 1.5) < 0.02, 'backing store DPR is ' + store.ratio + ' (canvas ' + store.canvasW + ', css ' + store.cssW + ')');
    const aim = await p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const vr = tv.getBoundingClientRect();
      const tiles = [...document.querySelectorAll('#world .tile')];
      tiles.sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left));
      const tile = tiles[Math.floor(tiles.length * 0.45)];
      const r = tile.getBoundingClientRect();
      return {
        id: tile.dataset.id,
        dx: (vr.left + vr.width / 2) - (r.left + r.width / 2),
        dy: (vr.top + vr.height / 2) - (r.top + r.height / 2),
        sx: vr.left + vr.width / 2,
        sy: vr.top + vr.height / 2
      };
    });
    await p.mouse.move(aim.sx, aim.sy);
    await p.mouse.down();
    await p.mouse.move(aim.sx + aim.dx, aim.sy + aim.dy, { steps: 4 });
    await p.mouse.up();
    await sleep(300);
    const hit = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const x = tv.left + tv.width / 2, y = tv.top + tv.height / 2;
      const el = document.elementFromPoint(x, y);
      const tile = el && el.closest ? el.closest('.tile') : null;
      return { id: tile ? tile.dataset.id : '', x, y, top: el ? (el.id || el.className || el.tagName) : 'none' };
    });
    assert.strictEqual(hit.id, aim.id, 'center hit ' + hit.top + ' instead of ' + aim.id);
    await p.mouse.click(hit.x, hit.y);
    await sleep(150);
    const selected = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile.sel');
      return tile ? tile.dataset.id : '';
    });
    assert.strictEqual(selected, aim.id, 'click selected ' + selected);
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
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('virtual tiles stay in the viewport and focus mounts a far skill', async () => {
    const p = await openClassic(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom && window.__skillgrove.dom().places > 100 && window.__skillgrove.dom().tiles > 0);
    const home = await p.evaluate(() => {
      const dom = window.__skillgrove.dom();
      const tiles = [...document.querySelectorAll('#world .tile')];
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const margin = 8;
      const outside = tiles.filter(t => {
        const r = t.getBoundingClientRect();
        return r.right < tv.left - 900 || r.left > tv.right + 900 || r.bottom < tv.top - 900 || r.top > tv.bottom + 900;
      }).length;
      const sample = tiles[0];
      return {
        tiles: dom.tiles,
        places: dom.places,
        edges: dom.edges,
        outside,
        pips: sample ? sample.querySelectorAll('.pips i').length : -1,
        kids: sample ? sample.querySelectorAll('*').length : -1
      };
    });
    assert.ok(home.places > 500, 'layout still lists every skill');
    assert.ok(home.tiles < home.places / 2, 'viewport mounts ' + home.tiles + ' of ' + home.places);
    assert.ok(home.edges < 2000, 'svg edges are virtualized, ' + home.edges);
    assert.strictEqual(home.outside, 0, 'mounted cards stay inside the cull margin');
    assert.strictEqual(home.pips, 0, 'pips are one element');
    assert.ok(home.kids < 14, 'tile markup is slimmer, ' + home.kids);
    const cam = await p.evaluate(() => window.__skillgrove.camera());
    const far = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const nodes = sg.layout().tree.nodes;
      const ids = Object.keys(nodes);
      let best = ids[0], bestX = -Infinity;
      ids.forEach(id => { if (nodes[id].x > bestX) { bestX = nodes[id].x; best = id; } });
      sg.focus(best);
      return best;
    });
    await sleep(700);
    const brought = await p.evaluate(id => {
      const tile = document.querySelector('#world .tile[data-id="' + id + '"]');
      if (tile) tile.click();
      const panel = document.getElementById('panel');
      return {
        mounted: !!tile,
        open: !!(panel && panel.classList.contains('open')),
        title: (document.getElementById('panelTitle') || {}).textContent || ''
      };
    }, far);
    assert.strictEqual(brought.mounted, true, 'focus mounts ' + far);
    assert.strictEqual(brought.open, true, 'clicking the mounted tile opens the panel');
    assert.ok(brought.title.length > 0, brought.title);
    const back = await p.evaluate(() => window.__skillgrove.camera());
    assert.ok(Math.abs(back.x - cam.x) > 50 || Math.abs(back.s - cam.s) > 0.01, 'focus moves the camera');
    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const qs = sg.qa.bankCache()[id].filter(q => q && q.round === 1).slice(0, 1);
      sg.qa.startQuiz(id, qs[0] && qs[0].round || 1, 'practice', qs);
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
    const restored = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(restored.parked, false, 'close mounts the tree again');
    assert.ok(restored.tiles > 0, 'tiles return after close');
    await p._ctx.close();
  });

  await test('static views run zero animations and a focused field pauses the tree', async () => {
    const p = await openClassic(null, { virtual: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().tiles > 0);
    const live = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.ok(live > 0, 'the open tree still animates');
    await p.focus('#nightMode');
    const typing = await p.evaluate(() => {
      const ring = document.querySelector('#world .tile.ready');
      return {
        focus: document.body.classList.contains('field-focus'),
        ring: ring ? getComputedStyle(ring, '::after').animationPlayState : 'none'
      };
    });
    assert.strictEqual(typing.focus, true, 'a focused select pauses tree motion');
    if (typing.ring !== 'none') assert.strictEqual(typing.ring, 'paused', typing.ring);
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
    const p = await openClassic(null, { virtual: true, quizEarly: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom && window.__skillgrove.dom().parked);
    const early = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(early.parked, true, 'a quiz flag set before init parks the tree');
    assert.strictEqual(early.tiles, 0);
    const running = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.strictEqual(running, 0, 'the early quiz has no running animation');
    await p.evaluate(() => { document.body.classList.remove('quiz-open'); });
    await p.waitForFunction(() => !window.__skillgrove.dom().parked);
    assert.ok(await p.evaluate(() => window.__skillgrove.dom().tiles) > 0, 'clearing the early flag rebuilds the viewport');
    await p._ctx.close();
  });
}

async function rows(ctx) {
  const {
    assert,
    newPage,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('a virtual row change keeps mounted tiles on the new nodes', async () => {
    const p = await openClassic(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().tiles > 0);
    const out = await p.evaluate(() => {
      const sg = window.__skillgrove;
      sg.setRows('adventurous');
      const nodes = sg.layout().tree.nodes;
      const tiles = [...document.querySelectorAll('#world .tile')];
      const stale = tiles.filter(t => {
        const n = nodes[t.dataset.place || t.dataset.id];
        if (!n) return true;
        return Math.abs(parseFloat(t.style.left) - n.x) > 1 || Math.abs(parseFloat(t.style.top) - n.y) > 1;
      }).map(t => t.dataset.id);
      return { tiles: tiles.length, stale, rows: sg.rows() };
    });
    assert.strictEqual(out.rows, 'adventurous');
    assert.ok(out.tiles > 0, 'the row change leaves a viewport of tiles');
    assert.deepStrictEqual(out.stale, [], 'mounted tiles sit on the new layout');
    await p._ctx.close();
  });

  await test('b1 a second row-mode call keeps the tree', async () => {
    const p = await openClassic(null);
    const out = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const source = sg.layoutSource();
      sg.setRows('adventurous');
      const width = sg.layout().tree.w;
      sg.setRows('adventurous');
      return { source, rows: sg.rows(), width, again: sg.layout().tree.w, grid: document.querySelectorAll('#gridView .tile').length };
    });
    assert.strictEqual(out.source, 'live');
    assert.strictEqual(out.rows, 'adventurous');
    assert.strictEqual(out.again, out.width);
    assert.strictEqual(out.grid, 0);
    await p._ctx.close();
  });
}

module.exports = { motion, virtual, rows };
