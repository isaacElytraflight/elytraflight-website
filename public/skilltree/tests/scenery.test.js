/**
 * Ginkgo pan, the ground strip, and live day and night scenery.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function camera(ctx) {
  const {
    assert,
    sleep,
    showTree,
    newPage,
    showAll,
    test,
  } = ctx;

  async function gesturePointer(p, type, x, y) {
    await p.evaluate((type, x, y) => {
      const svg = document.getElementById('ginkgoTree');
      svg.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse',
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true
      }));
    }, type, x, y);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  await test('pan moves the Ginkgo camera and Fit restores it', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const start = await p.evaluate(() => window.GinkgoLive.camera());
    const box = await (await p.$('#ginkgoTree')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x + 80, y + 40);
    const panned = await p.evaluate(() => window.GinkgoLive.camera());
    assert.ok(Math.abs(panned.x - start.x) > 20 || Math.abs(panned.y - start.y) > 20, JSON.stringify({ start, panned }));
    await gesturePointer(p, 'pointerup', x + 80, y + 40);
    await p.evaluate(() => window.GinkgoLive.fit());
    const fitted = await p.evaluate(() => window.GinkgoLive.camera());
    await p.evaluate(() => window.GinkgoLive.fit());
    const again = await p.evaluate(() => window.GinkgoLive.camera());
    assert.ok(Math.abs(again.x - fitted.x) < 0.5 && Math.abs(again.y - fitted.y) < 0.5 && Math.abs(again.k - fitted.k) < 0.001, 'a second Fit keeps the camera');
    await p._ctx.close();
  });

  await test('ground strip stays inside the viewport', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('skyGround'));
    const sample = () => p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const el = document.getElementById('skyGround');
      const hidden = !!el.hidden;
      const line = window.GinkgoLive.groundLine();
      const transform = el.style.transform || '';
      const match = /translate3d\(0px,\s*([-0-9.]+)px/.exec(transform);
      const y = match ? parseFloat(match[1]) : (line != null && line <= 0 ? 0 : null);
      const aligned = hidden || (line != null && y != null && Math.abs(y - Math.max(0, line)) < 1.5);
      const sized = hidden || (Math.abs(el.clientWidth - tv.clientWidth) < 2 && Math.abs(el.clientHeight - tv.clientHeight) < 2);
      return {
        inside: aligned && sized,
        hidden,
        parent: el.parentNode && el.parentNode.id,
        w: el.clientWidth,
        h: el.clientHeight,
        hostW: tv.clientWidth,
        hostH: tv.clientHeight,
        line,
        y
      };
    });
    let s = await sample();
    assert.strictEqual(s.parent, 'treeView', JSON.stringify(s));
    assert.strictEqual(s.inside, true, JSON.stringify(s));
    const box = await (await p.$('#ginkgoTree')).boundingBox();
    const x = box.x + 30, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    for (const dy of [-80, 60, 140]) {
      await gesturePointer(p, 'pointermove', x, y + dy);
      s = await sample();
      assert.strictEqual(s.inside, true, 'dy ' + dy + ' ' + JSON.stringify(s));
    }
    await gesturePointer(p, 'pointerup', x, y + 140);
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

  await test('pan holds when hit twice and restores', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.camera);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const read = () => p.evaluate(() => window.GinkgoLive.camera());
    const start = await read();
    const box = await (await p.$('#ginkgoTree')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x, y - 40);
    const once = await read();
    await gesturePointer(p, 'pointermove', x, y - 80);
    const twice = await read();
    assert.ok(Math.abs(once.y - start.y) > 10, 'the first pan moves the camera');
    assert.ok(Math.abs(twice.y - once.y) > 10, 'a second pan keeps moving');
    await gesturePointer(p, 'pointermove', x, y);
    await gesturePointer(p, 'pointerup', x, y);
    const restored = await read();
    assert.ok(Math.abs(restored.x - start.x) < 1 && Math.abs(restored.y - start.y) < 1, 'pan back restores the camera');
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
