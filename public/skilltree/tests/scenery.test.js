/**
 * Pan clamp, the ground strip, and live day and night scenery.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function camera(ctx) {
  const {
    assert,
    sleep,
    openTreeScope,
    closeTreeScope,
    showGrouped,
    showTree,
    pickBoxes,
    newPage,
    showAll,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('grouping again keeps the same grouped prerequisite edges', async () => {
    const p = await openClassic();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    const edgesOf = () => p.evaluate(() => (window.__skillgrove.layout().grouped.edges || [])
      .map(e => e.fromKey + '>' + e.toKey).sort());
    await showGrouped(p);
    const first = await edgesOf();
    assert(first.length > 0, 'grouped view has edges');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(800);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    await p.click('#btnGroup');
    await sleep(800);
    await closeTreeScope(p);
    const second = await edgesOf();
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.deepStrictEqual(second, first);
    await p._ctx.close();
  });

  async function gesturePointer(p, type, x, y) {
    await p.evaluate((type, x, y) => {
      const tv = document.getElementById('treeView');
      const target = type === 'pointerdown' ? tv : window;
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse',
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true
      }));
    }, type, x, y);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  function treeIntersectsViewport() {
    const cam = window.__skillgrove.camera();
    const tv = document.getElementById('treeView').getBoundingClientRect();
    const TW = 168, TH = 72;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    document.querySelectorAll('#world .tile:not(.st)').forEach(t => {
      const x = parseFloat(t.style.left), y = parseFloat(t.style.top);
      if (!isFinite(x) || !isFinite(y)) return;
      const sx = tv.left + cam.x + x * cam.s;
      const sy = tv.top + cam.y + y * cam.s;
      minX = Math.min(minX, sx);
      minY = Math.min(minY, sy);
      maxX = Math.max(maxX, sx + TW * cam.s);
      maxY = Math.max(maxY, sy + TH * cam.s);
    });
    minX -= TW * cam.s; minY -= TH * cam.s; maxX += TW * cam.s; maxY += TH * cam.s;
    return minX < tv.right + 0.5 && maxX > tv.left - 0.5 && minY < tv.bottom + 0.5 && maxY > tv.top - 0.5;
  }

  await test('pan clamp keeps the tree box in view', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    for (const [dx, dy] of [[4000, 0], [-8000, 0], [0, 6000], [0, -9000], [7000, -7000]]) {
      await gesturePointer(p, 'pointermove', x + dx, y + dy);
      assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'pan ' + dx + ',' + dy);
    }
    await p.evaluate(() => {
      document.getElementById('treeView').dispatchEvent(new WheelEvent('wheel', {
        deltaX: 4000, deltaY: -4000, bubbles: true, cancelable: true
      }));
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'wheel pan stays in view');
    await gesturePointer(p, 'pointerup', x, y);
    await p._ctx.close();
  });

  await test('ground strip stays inside the viewport', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    const sample = () => p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const el = document.getElementById('skyGround');
      const vr = tv.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const hidden = !!el.hidden;
      const inside = hidden || (
        r.top >= vr.top - 1 && r.bottom <= vr.bottom + 1 &&
        r.left >= vr.left - 1 && r.right <= vr.right + 1 &&
        r.width <= vr.width + 1 && r.height <= vr.height + 1 &&
        r.height < 4000 && r.width < 4000
      );
      return { inside, hidden, parent: el.parentNode && el.parentNode.id, w: Math.round(r.width), h: Math.round(r.height) };
    });
    let s = await sample();
    assert.strictEqual(s.parent, 'treeView', JSON.stringify(s));
    assert.strictEqual(s.inside, true, JSON.stringify(s));
    let sawGround = !s.hidden && s.h > 8;
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + 30, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    for (const dy of [-800, -8000, 600, 4000]) {
      await gesturePointer(p, 'pointermove', x, y + dy);
      s = await sample();
      assert.strictEqual(s.inside, true, 'dy ' + dy + ' ' + JSON.stringify(s));
      assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'ground pan keeps the tree ' + dy);
      if (!s.hidden && s.h > 8) sawGround = true;
    }
    assert.strictEqual(sawGround, true, 'the ground strip is on screen at the upward clamp ' + JSON.stringify(s));
    await gesturePointer(p, 'pointerup', x, y);
    await p.evaluate(() => document.getElementById('vGrid').click());
    s = await sample();
    assert.strictEqual(s.hidden, true, 'grid hides the ground ' + JSON.stringify(s));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    s = await sample();
    assert.strictEqual(s.parent, 'treeView', JSON.stringify(s));
    assert.strictEqual(s.inside, true, JSON.stringify(s));
    await p._ctx.close();
  });

  await test('pan clamp holds when hit twice and restores', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const read = () => p.evaluate(() => document.getElementById('world').style.transform);
    const start = await read();
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x, y - 20000);
    const once = await read();
    await gesturePointer(p, 'pointermove', x, y - 40000);
    const twice = await read();
    assert.notStrictEqual(once, start, 'the first pan reaches the clamp');
    assert.strictEqual(twice, once, 'a second pan into the clamp stays put');
    await gesturePointer(p, 'pointermove', x, y);
    await gesturePointer(p, 'pointerup', x, y);
    assert.strictEqual(await read(), start, 'pan back restores the transform');
    await p._ctx.close();
  });

  await test('ground follows the camera after grouping', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => document.getElementById('btnGroup').click());
    await sleep(900);
    const report = await p.evaluate(() => {
      const world = document.getElementById('world');
      const el = document.getElementById('skyGround');
      const Sky = window.SkillgroveSky;
      const cam = window.__skillgrove.camera();
      const nodes = window.__skillgrove.layout().grouped.nodes;
      const box = Sky.groundBox(nodes, 168, 72);
      const screenY = Sky.groundScreenY(box.top, cam.y, cam.s);
      const vh = document.getElementById('treeView').clientHeight;
      const top = Math.max(0, Math.min(vh, screenY));
      const actual = el.hidden ? null : parseFloat(el.style.top);
      return {
        moving: world.classList.contains('anim') || world.classList.contains('morphing'),
        layout: world.dataset.layout,
        hidden: el.hidden,
        delta: actual == null ? null : Math.abs(actual - top)
      };
    });
    assert.strictEqual(report.moving, false, JSON.stringify(report));
    assert.strictEqual(report.layout, 'grouped');
    assert.strictEqual(report.hidden, false, JSON.stringify(report));
    assert.ok(report.delta < 1.5, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('edge highlight mask covers cards that enter with the pan', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => document.querySelector('#world .tile').click());
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x + 420, y + 260);
    await gesturePointer(p, 'pointerup', x + 420, y + 260);
    const missed = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const holes = [...document.querySelectorAll('#edgeHiMask rect')].map(r => ({
        x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
        w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height'))
      }));
      let seen = 0, missed = 0;
      document.querySelectorAll('#world .tile:not(.offscreen)').forEach(t => {
        const r = t.getBoundingClientRect();
        if (r.width < 8 || r.bottom < tv.top + 4 || r.top > tv.bottom - 4 || r.right < tv.left + 4 || r.left > tv.right - 4) return;
        seen++;
        const cx = r.left - tv.left + r.width / 2, cy = r.top - tv.top + r.height / 2;
        if (!holes.some(h => cx >= h.x && cx <= h.x + h.w && cy >= h.y && cy <= h.y + h.h)) missed++;
      });
      return { seen, missed, holes: holes.length };
    });
    assert.ok(missed.seen > 0, JSON.stringify(missed));
    assert.strictEqual(missed.missed, 0, JSON.stringify(missed));
    await p._ctx.close();
  });
}

async function dayNight(ctx) {
  const {
    path,
    assert,
    BASE_URL,
    sleep,
    newPage,
    test,
  } = ctx;
  await test('ginkgo scenery follows the trunk in day and night', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => {
      return window.GinkgoLive && window.GinkgoRender && window.SkillgroveSky
        && document.getElementById('ginkgoTree')
        && document.querySelectorAll('#ginkgoTree .leaf').length > 20
        && document.getElementById('skySun');
    }, { timeout: 20000 });

    const clocks = await p.evaluate(() => {
      const Sky = window.SkillgroveSky;
      const start = Date.UTC(2026, 5, 21, 0, 0, 0);
      let day = '';
      let night = '';
      for (let h = 0; h < 36; h++) {
        const date = new Date(start + h * 3600000);
        const lon = Sky.longitudeFromOffset(date.getTimezoneOffset());
        const sky = Sky.skyAt(date, Sky.LAT, lon);
        const moon = Sky.moonAltAz(date, Sky.LAT, lon);
        const decor = Sky.skyDecor(sky.phase, sky.alt);
        if (!day && sky.phase === 'day' && sky.alt > 15 && decor.cloudOpacity > 0.5) day = date.toISOString();
        if (!night && sky.phase === 'night' && moon.alt > 15 && Sky.moonShown(moon.elongation) && moon.illuminated > 0.2 && moon.illuminated < 0.8 && decor.starOpacity > 0.5) {
          night = date.toISOString();
        }
      }
      return { day: day, night: night };
    });
    assert.ok(clocks.day && clocks.night, JSON.stringify(clocks));

    const readGround = () => p.evaluate(() => {
      const live = window.GinkgoLive;
      const el = document.getElementById('skyGround');
      const host = document.getElementById('treeView');
      const line = live.groundLine();
      const vh = host ? host.clientHeight : 0;
      const transform = el ? el.style.transform : '';
      const match = /translate3d\(0px,\s*([-0-9.]+)px/.exec(transform);
      const y = match ? parseFloat(match[1]) : null;
      const onScreen = line != null && line > 0 && line < vh;
      const aligned = !el ? false : el.hidden ? !onScreen : (onScreen && y != null && Math.abs(y - line) < 0.75);
      return {
        hidden: !el || el.hidden,
        line: line,
        y: y,
        aligned: aligned,
        parent: el && el.parentNode ? el.parentNode.id : '',
        vh: vh
      };
    });

    await p.evaluate(iso => {
      window.SkillgroveSky.setPref('light');
      window.SkillgroveSky.setClock(iso);
    }, clocks.day);
    const day = await p.evaluate(() => {
      const html = document.documentElement;
      const stars = document.querySelector('#skyStars canvas');
      return {
        phase: html.classList.contains('sky-day'),
        bodies: html.classList.contains('sky-bodies'),
        sun: document.getElementById('skySun').classList.contains('on'),
        clouds: document.querySelectorAll('#skyClouds .cloud').length,
        cloudOpacity: parseFloat(document.getElementById('skyClouds').style.opacity),
        starOpacity: parseFloat(document.getElementById('skyStars').style.opacity),
        skyHidden: document.getElementById('sky').hidden,
        ground: html.style.getPropertyValue('--ground').trim(),
        line: html.style.getPropertyValue('--ground-line').trim(),
        starPixels: stars ? stars.width : 0,
        anim: getComputedStyle(document.querySelector('#skyClouds .cloud')).animationName
      };
    });
    assert.strictEqual(day.phase, true, JSON.stringify(day));
    assert.strictEqual(day.bodies, true, JSON.stringify(day));
    assert.strictEqual(day.sun, true, JSON.stringify(day));
    assert.strictEqual(day.clouds, 5, JSON.stringify(day));
    assert.ok(day.cloudOpacity > 0.5, JSON.stringify(day));
    assert.ok(day.starOpacity < 0.05, JSON.stringify(day));
    assert.strictEqual(day.skyHidden, false);
    assert.strictEqual(day.ground, '#3eae58', JSON.stringify(day));
    assert.strictEqual(day.line, '#2f8a42', JSON.stringify(day));
    assert.ok(day.starPixels >= 640, JSON.stringify(day));
    assert.ok(day.anim.indexOf('sky-cloud') >= 0, day.anim);

    const fixture = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const Sky = window.SkillgroveSky;
      const wide = { height: 180, base_half_width: 40, top_half_width: 10, yScale: 2 };
      return {
        wide: R.trunkHorizonY(wide),
        plain: R.trunkHorizonY({ height: 100, base_half_width: 12, top_half_width: 4 }),
        screen: Sky.groundScreenY(R.trunkHorizonY(wide), 16, 0.5)
      };
    });
    assert.strictEqual(fixture.wide, 14);
    assert.strictEqual(fixture.plain, 7);
    assert.strictEqual(fixture.screen, 23);

    await p.evaluate(() => window.GinkgoLive.fit());
    let ground = await readGround();
    assert.strictEqual(ground.parent, 'treeView', JSON.stringify(ground));
    assert.strictEqual(ground.hidden, false, JSON.stringify(ground));
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-scenery-day.png' });
    const fitted = ground.line;
    await p.evaluate(() => {
      const size = document.getElementById('ginkgoTree');
      window.GinkgoLive.zoomAt(1.45, size.clientWidth / 2, size.clientHeight / 2);
    });
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));
    assert.ok(Math.abs(ground.line - fitted) > 1, JSON.stringify(ground));
    const twice = await p.evaluate(() => {
      const el = document.getElementById('skyGround');
      const first = el.style.transform;
      window.GinkgoLive.placeGround();
      window.GinkgoLive.placeGround();
      return first === el.style.transform && document.querySelectorAll('#skyGround').length === 1;
    });
    assert.strictEqual(twice, true, 'a second place keeps the one grass strip');

    const panned = await p.evaluate(() => {
      const before = window.GinkgoLive.groundLine();
      const svg = document.getElementById('ginkgoTree');
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 4, button: 0, buttons: 1, clientX: 240, clientY: 280 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 4, button: 0, buttons: 1, clientX: 240, clientY: 420 }));
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 4, button: 0, buttons: 0, clientX: 240, clientY: 420 }));
      const after = window.GinkgoLive.groundLine();
      return { before: before, after: after };
    });
    assert.ok(Math.abs(panned.after - panned.before) > 20, JSON.stringify(panned));
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));

    await p.evaluate(iso => {
      window.SkillgroveSky.setPref('dark');
      window.SkillgroveSky.setClock(iso);
    }, clocks.night);
    const night = await p.evaluate(() => {
      const html = document.documentElement;
      const canvas = document.querySelector('#skyMoon canvas');
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let lit = 0;
      let dim = 0;
      for (let i = 3; i < data.length; i += 16) {
        const lum = data[i - 3] + data[i - 2] + data[i - 1];
        if (data[i] > 180 && lum > 500) lit += 1;
        else if (data[i] > 20 && data[i] < 140) dim += 1;
      }
      return {
        phase: html.classList.contains('sky-night'),
        bodies: html.classList.contains('sky-bodies'),
        moon: document.getElementById('skyMoon').classList.contains('on'),
        sun: document.getElementById('skySun').classList.contains('on'),
        stars: parseFloat(document.getElementById('skyStars').style.opacity),
        clouds: parseFloat(document.getElementById('skyClouds').style.opacity),
        ground: html.style.getPropertyValue('--ground').trim(),
        line: html.style.getPropertyValue('--ground-line').trim(),
        lit: lit,
        dim: dim
      };
    });
    assert.strictEqual(night.phase, true, JSON.stringify(night));
    assert.strictEqual(night.bodies, true, JSON.stringify(night));
    assert.strictEqual(night.moon, true, JSON.stringify(night));
    assert.strictEqual(night.sun, false, JSON.stringify(night));
    assert.ok(night.stars > 0.5, JSON.stringify(night));
    assert.ok(night.clouds < 0.05, JSON.stringify(night));
    assert.strictEqual(night.ground, '#10281c', JSON.stringify(night));
    assert.strictEqual(night.line, '#1e5c3e', JSON.stringify(night));
    assert.ok(night.lit > 8 && night.dim > 8, JSON.stringify(night));
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));
    await p.evaluate(() => window.GinkgoLive.fit());
    await sleep(1400);
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-scenery-night.png' });

    await p.evaluate(iso => {
      window.SkillgroveSky.setPref('light');
      window.SkillgroveSky.setClock(iso);
    }, clocks.day);
    const parked = async () => {
      await p.waitForFunction(() => {
        const tree = document.getElementById('ginkgoTree');
        const sky = document.getElementById('sky');
        return (!tree || !tree.isConnected) && sky && sky.hidden;
      });
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName || 'transition'));
    };
    await p.evaluate(() => { document.getElementById('profilePage').hidden = false; });
    let running = await parked();
    assert.deepStrictEqual(running, [], running.join(','));
    await p.evaluate(() => window.GinkgoLive.setCovered(true));
    running = await parked();
    assert.deepStrictEqual(running, [], 'second cover ' + running.join(','));
    await p.evaluate(() => { document.getElementById('profilePage').hidden = true; });
    await p.waitForFunction(() => {
      const tree = document.getElementById('ginkgoTree');
      const sky = document.getElementById('sky');
      const sun = document.getElementById('skySun');
      return tree && tree.isConnected && sky && !sky.hidden && sun && sun.classList.contains('on');
    });
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));
    assert.strictEqual(ground.parent, 'treeView');

    await p.evaluate(() => document.getElementById('quiz').classList.add('open'));
    running = await parked();
    assert.deepStrictEqual(running, [], 'quiz ' + running.join(','));
    await p.evaluate(() => document.getElementById('quiz').classList.remove('open'));
    await p.waitForFunction(() => {
      const tree = document.getElementById('ginkgoTree');
      return tree && tree.isConnected && !document.getElementById('sky').hidden;
    });
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const reduced = await p.evaluate(() => {
      const cloud = document.querySelector('#skyClouds .cloud');
      const runningClouds = [...document.querySelectorAll('#skyClouds .cloud')].filter(el => {
        return el.getAnimations().some(a => a.playState === 'running');
      }).length;
      return {
        name: getComputedStyle(cloud).animationName,
        running: runningClouds,
        sun: document.getElementById('skySun').classList.contains('on')
      };
    });
    assert.strictEqual(reduced.name, 'none', JSON.stringify(reduced));
    assert.strictEqual(reduced.running, 0, JSON.stringify(reduced));
    assert.strictEqual(reduced.sun, true, JSON.stringify(reduced));

    await p.setViewport({ width: 390, height: 600 });
    await p.waitForFunction(() => {
      const stage = document.getElementById('ginkgoStage');
      if (!stage) return false;
      const w = stage.getBoundingClientRect().width;
      return w > 300 && w <= 390;
    });
    await p.evaluate(() => window.GinkgoLive.fit());
    ground = await readGround();
    assert.strictEqual(ground.aligned, true, JSON.stringify(ground));
    assert.ok(ground.vh > 40 && ground.vh < 600, JSON.stringify(ground));
    await p._ctx.close();
  });
}

module.exports = { camera, dayNight };
