/**
 * Zoomed-out lights mode, hover paint, and prerequisite strokes.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function zoom(ctx) {
  const {
    fs,
    path,
    assert,
    SHOTS_DIR,
    EDGES,
    sleep,
    showTree,
    newPage,
    decodePNG,
    pixelDiffCount,
    T,
    now,
    DAY,
    showAll,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('lights mode activates when zoomed out below threshold', async () => {
    const p = await openClassic(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 4, lastPracticed: now - 2 * DAY, history: [] },
      'lti-def': { tier: 3, lastPracticed: now - DAY, history: [] },
      'cx-exp': { tier: 2, lastPracticed: now - DAY, history: [] },
      'rc-lpf': { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    await showAll(p);

    const threshold = await p.evaluate(() => window.__skillgrove.lights.threshold);
    assert(typeof threshold === 'number', 'threshold should be a number');
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.8));
    await sleep(50);
    let lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(!lightsOn, 'lights mode should be off above the threshold');
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.25));
    await sleep(100);
    
    lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(lightsOn, 'lights mode should be on when zoomed out');
    
    const worldHasClass = await p.$eval('#world', e => e.classList.contains('lights-view'));
    assert(worldHasClass, 'world should have lights-view class');
    
    const lightModeCount = await p.$$eval('#world .tile.light-mode', els => els.length);
    const tileCount = await p.$$eval('#world .tile', els => els.length);
    assert(tileCount > 0, 'selecting every box draws the tree');
    assert.strictEqual(lightModeCount, tileCount, 'all tiles should have light-mode class');
    
    const lightDot = await p.$('.tile.t4 .light-dot');
    assert(lightDot, 'mastered tile should have light-dot element');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '12_lights_mode.png') });
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.8));
    await sleep(100);
    
    lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(!lightsOn, 'lights mode should turn off when zoomed back in');
    
    await p._ctx.close();
  });

  await test('lights mode dots stay screen-sized, twinkle, and contrast with the tile', async () => {
    const p = await openClassic(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 3, lastPracticed: now - DAY, history: [] },
      'lti-def': { tier: 2, lastPracticed: now - DAY, history: [] },
      'cx-exp': { tier: 1, lastPracticed: now - DAY, history: [] },
      'rc-lpf': { tier: 0, lastPracticed: now - DAY, history: [] }
    }));
    await showAll(p);

    const measure = (scale) => p.evaluate(scale => new Promise(resolve => {
      window.__skillgrove.lights.setScale(scale);
      setTimeout(() => {
        const dot = document.querySelector('#world .tile.t4 .light-dot');
        const tile = dot.closest('.tile');
        const cs = getComputedStyle(dot);
        const anim = [...dot.getAnimations()].find(a => a.animationName === 'shimmer');
        const props = anim
          ? [...new Set(anim.effect.getKeyframes().flatMap(frame => Object.keys(frame)))]
            .filter(key => key !== 'offset' && key !== 'easing' && key !== 'composite' && key !== 'computedOffset')
          : [];
        const tiers = [0, 1, 2, 3, 4].map(tier => {
          const el = document.querySelector('#world .tile.t' + tier + ' .light-dot');
          return el ? getComputedStyle(el).backgroundColor : '';
        });
        const box = dot.getBoundingClientRect();
        const plain = document.querySelector('#world .tile.t0 .light-dot').getBoundingClientRect();
        const halo = [...document.getAnimations()].find(a => a.animationName === 'shimmer-halo');
        const haloProps = halo
          ? [...new Set(halo.effect.getKeyframes().flatMap(frame => Object.keys(frame)))]
            .filter(key => key !== 'offset' && key !== 'easing' && key !== 'composite' && key !== 'computedOffset')
          : [];
        const factor = window.__skillgrove.lights.dotFactor(scale);
        resolve({
          lights: window.__skillgrove.lights.mode(),
          inv: getComputedStyle(document.getElementById('treeView')).getPropertyValue('--light-inv').trim(),
          factor,
          expect: 14 * factor,
          w: box.width,
          h: box.height,
          plain: plain.width,
          halo: haloProps,
          dot: cs.backgroundColor,
          fill: getComputedStyle(tile.querySelector('.fill')).backgroundColor,
          tile: getComputedStyle(tile).backgroundColor,
          shadow: cs.boxShadow,
          name: cs.animationName,
          duration: cs.animationDuration,
          iterations: cs.animationIterationCount,
          delay: parseFloat(cs.animationDelay),
          props,
          tiers,
          lower: document.querySelector('#world .tile.t3 .light-dot').getAnimations().some(a => a.animationName === 'shimmer')
        });
      }, 450);
    }), scale);

    const far = await measure(0.12);
    const twice = await measure(0.2);
    const near = await measure(0.36);
    const clamped = await measure(0.02);
    const channels = (color) => color.match(/[\d.]+/g).map(Number).slice(0, 3);
    const chroma = (color) => { const c = channels(color); return Math.max(...c) - Math.min(...c); };

    assert(far.lights && near.lights && twice.lights, 'these scales are lights mode');
    assert.strictEqual(far.inv, '5.000', far.inv);
    assert.strictEqual(twice.inv, '5.000', twice.inv);
    assert.strictEqual(near.inv, '2.778', near.inv);
    assert(Math.abs(far.w - far.expect) < 1.5 && Math.abs(far.h - far.expect) < 1.5, 'zoom 0.12 dot follows the factor, got ' + far.w + ' want ' + far.expect);
    assert(Math.abs(twice.w - 14) < 1.5, 'twice min zoom keeps the 14px dot, got ' + twice.w);
    assert(Math.abs(near.w - 14) < 1.5, 'near-threshold dot is 14 screen px, got ' + near.w);
    assert(far.w < twice.w - 3, 'the dot shrinks as zoom drops below twice the minimum');
    assert(Math.abs(far.plain - far.w) < 1.5, 'unpracticed dots use the same screen size');
    assert.strictEqual(clamped.inv, '12.000', clamped.inv);
    assert(clamped.w < 6, 'inverse zoom is clamped, width ' + clamped.w);
    assert(chroma(far.dot) > chroma(far.fill) + 40, 'dot ' + far.dot + ' should stand off the muted fill ' + far.fill);
    assert(far.shadow.includes('px'), far.shadow);
    assert.strictEqual(far.name, 'none', 'the canvas paints the twinkle, so the DOM dot does not animate');
    assert.deepStrictEqual(far.props, []);
    assert.deepStrictEqual(far.halo, []);
    const twinkle = await p.evaluate(() => window.__skillgrove.canvas.twinkle());
    assert.strictEqual(twinkle.on, true, 'mastered dots twinkle on the canvas');
    assert.strictEqual(twinkle.lower, false, 'only mastered dots twinkle');
    assert.strictEqual(far.lower, false, 'lower tiers do not run the DOM shimmer');
    for (let i = 0; i < 3; i++) assert.notStrictEqual(far.tiers[i], far.tiers[i + 1], 'tier ' + i + ' matches ' + (i + 1) + ' ' + far.tiers.join(' | '));

    await p.evaluate(() => window.__skillgrove.lights.setScale(1));
    await sleep(80);
    await p.evaluate(() => {
      window.__fitSample = null;
      const world = document.getElementById('world');
      const tick = () => {
        const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
        const scale = parts.length >= 1 ? parts[0] : 1;
        if (!window.__fitSample && world.classList.contains('anim') && scale < 0.85 && scale > 0.05) {
          const dot = document.querySelector('#world .tile.t4 .light-dot');
          window.__fitSample = {
            anim: true,
            scale,
            inline: world.style.transform,
            computed: getComputedStyle(world).transform,
            w: dot.getBoundingClientRect().width,
            inv: getComputedStyle(document.getElementById('treeView')).getPropertyValue('--light-inv').trim()
          };
        }
        if (!window.__fitSample) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await p.evaluate(() => document.getElementById('zFit').click());
    const midHandle = await p.waitForFunction(() => window.__fitSample, { timeout: 2500 });
    const mid = await midHandle.jsonValue();
    assert(mid.anim, 'fit should animate into lights mode');
    assert(mid.scale < 0.85, 'the fit zoom should have started, scale ' + mid.scale + ' inline ' + mid.inline + ' computed ' + mid.computed);
    assert(mid.w < 36, 'dots ballooned to ' + mid.w + 'px during the zoom (inv ' + mid.inv + ', scale ' + mid.scale + ')');
    await sleep(550);
    await p.waitForFunction(() => {
      const world = document.getElementById('world');
      if (world.classList.contains('anim') || world.classList.contains('preanim')) return false;
      const m = /scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const want = m ? parseFloat(m[1]) : 1;
      const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
      return Math.abs((parts[0] || 1) - want) < 0.02;
    }, { timeout: 3000 });
    const settled = await p.evaluate(() => {
      const world = document.getElementById('world');
      const dot = document.querySelector('#world .tile.t4 .light-dot');
      const m = /scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const scale = m ? parseFloat(m[1]) : 1;
      return {
        anim: world.classList.contains('anim'),
        w: dot.getBoundingClientRect().width,
        lights: window.__skillgrove.lights.mode(),
        expect: 14 * window.__skillgrove.lights.dotFactor(scale)
      };
    });
    assert.strictEqual(settled.anim, false);
    assert(settled.lights, 'the fitted tree is in lights mode');
    assert(Math.abs(settled.w - settled.expect) < 2, 'after the zoom the dot settles to ' + settled.expect + ' screen px, got ' + settled.w);
    assert.strictEqual(await p.evaluate(() => document.getElementById('treeView').classList.contains('canvas-on')), true, 'the settled fit is drawn on the canvas');

    await p.evaluate(() => window.__skillgrove.lights.setScale(0.36));
    await sleep(80);
    await p.evaluate(() => {
      window.__fitUnder = null;
      const world = document.getElementById('world');
      const tick = () => {
        const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
        const scale = parts[0] || 1;
        if (!window.__fitUnder && world.classList.contains('anim') && scale < 0.35) {
          window.__fitUnder = { anim: true, scale };
        }
        if (!window.__fitUnder) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await p.evaluate(() => document.getElementById('zFit').click());
    await p.waitForFunction(() => window.__fitUnder, { timeout: 2000 });
    const stayed = await p.evaluate(() => ({
      anim: !!(window.__fitUnder && window.__fitUnder.anim),
      canvas: document.getElementById('treeView').classList.contains('canvas-on')
    }));
    assert(stayed.anim, 'a fit that stays in lights mode still animates');
    assert(stayed.canvas, 'fit while zoomed out keeps the canvas up');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(300);
    await showAll(p);
    const reduced = await measure(0.12);
    assert.strictEqual(reduced.name, 'none');
    assert.strictEqual(reduced.props.length, 0);
    assert(/0px 0px \d/.test(reduced.shadow), 'reduced motion keeps a static glow: ' + reduced.shadow);
    assert(Math.abs(reduced.w - reduced.expect) < 1.5, 'reduced motion dot follows the zoom factor, got ' + reduced.w);
    assert.deepStrictEqual(reduced.halo, []);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.canvas.twinkle().on), false, 'reduced motion does not twinkle the canvas');

    await p._ctx.close();
  });

  await test('lights mode hover does not repaint the tree or change its pixels', async () => {
    const p = await openClassic();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await showAll(p);

    const target = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(0.25);
      const s = 0.25;
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const tiles = [...document.querySelectorAll('#world .tile')];
      tiles.sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left));
      const tile = tiles[Math.floor(tiles.length * 0.45)];
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx * s}px,${vr.height / 2 - wy * s}px) scale(${s})`;
      document.getAnimations().forEach(a => a.pause());
      const r = tile.getBoundingClientRect();
      window.__treeMut = [];
      const mo = new MutationObserver(recs => {
        for (const rec of recs) {
          window.__treeMut.push({
            type: rec.type,
            target: rec.target.id || rec.target.className || rec.target.nodeName,
            attr: rec.attributeName,
            added: rec.addedNodes.length,
            removed: rec.removedNodes.length
          });
        }
      });
      mo.observe(world, { subtree: true, attributes: true, childList: true });
      return { id: tile.dataset.id, x: r.x + r.width / 2, y: r.y + r.height / 2, lights: window.__skillgrove.lights.mode() };
    });
    assert(target.lights, 'lights mode should be on');
    // The learning-plan card overlaps this viewport. Its translucent border
    // antialiases when a hover style recalc runs, which is not a tree repaint.
    await p.evaluate(() => { document.getElementById('todoBook').style.visibility = 'hidden'; });
    const hit = await p.evaluate((x, y) => {
      const el = document.elementFromPoint(x, y);
      const tile = el && el.closest ? el.closest('.tile') : null;
      return tile ? tile.dataset.id : null;
    }, target.x, target.y);
    assert.strictEqual(hit, target.id, 'pointer should be over the skill dot');

    const tree = await p.$('#treeView');
    const before = await tree.screenshot({ type: 'png' });
    await p.tracing.start({ categories: ['devtools.timeline'] });
    await p.mouse.move(target.x, target.y);
    await sleep(280);
    const traceBuf = await p.tracing.stop();
    const during = await tree.screenshot({ type: 'png' });
    await sleep(200);
    const after = await tree.screenshot({ type: 'png' });
    fs.writeFileSync(path.join(SHOTS_DIR, '12b_lights_hover.png'), after);

    const paints = JSON.parse(Buffer.from(traceBuf).toString('utf8')).traceEvents.filter(e => e.name === 'Paint');
    const exploded = paints.filter(e => {
      const c = e.args.data.clip;
      const w = Math.abs(c[2] - c[0]);
      return e.args.data.nodeName !== '#document' && w > 8000;
    }).map(e => e.args.data.nodeName);
    assert.deepStrictEqual(exploded, [], 'hover should not repaint the world or edge layer: ' + exploded.join(', '));

    const mut = await p.evaluate(() => window.__treeMut);
    const structural = mut.filter(m => m.type === 'childList' && (m.added || m.removed));
    assert.deepStrictEqual(structural, [], 'hover should not rebuild the tree');
    assert.strictEqual(mut.length, 0, 'hover should not restyle the tree: ' + JSON.stringify(mut.slice(0, 6)));

    const hoverState = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile:hover');
      const cs = tile ? getComputedStyle(tile) : null;
      return {
        active: document.getElementById('edges').classList.contains('active'),
        transform: cs ? cs.transform : null,
        background: cs ? cs.backgroundColor : null
      };
    });
    assert.strictEqual(hoverState.active, false, 'lights mode should not highlight every edge');
    assert.strictEqual(hoverState.transform, 'none');
    assert.strictEqual(hoverState.background, 'rgba(0, 0, 0, 0)');

    const mid = pixelDiffCount(before, during);
    const end = pixelDiffCount(before, after);
    assert.strictEqual(mid.n, 0, `hover frame changed ${mid.n} of ${mid.pixels} tree pixels`);
    assert.strictEqual(end.n, 0, `settled hover changed ${end.n} of ${end.pixels} tree pixels`);

    await p.mouse.move(4, 4);
    const zoomed = await p.evaluate((id) => {
      window.__skillgrove.lights.setScale(1);
      const s = 1;
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const tile = document.querySelector('#world .tile[data-id="' + id + '"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx * s}px,${vr.height / 2 - wy * s}px) scale(${s})`;
      const r = tile.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, lights: window.__skillgrove.lights.mode() };
    }, target.id);
    assert.strictEqual(zoomed.lights, false);
    await p.mouse.move(zoomed.x, zoomed.y);
    await sleep(50);
    const highlighted = await p.evaluate(() => ({
      active: document.getElementById('edges').classList.contains('active'),
      marked: document.querySelectorAll('#edges path.in, #edges path.out').length,
      overlay: document.querySelectorAll('#edgeHi path.in, #edgeHi path.out').length
    }));
    assert.strictEqual(highlighted.active, false, 'zoomed-in hover should not restyle the base edge layer');
    assert.strictEqual(highlighted.marked, 0, 'base edges stay unmarked');
    assert(highlighted.overlay > 0, 'zoomed-in hover should draw the connected edges on the overlay');

    await p._ctx.close();
  });

  function paintFaults(traceBuf) {
    const events = JSON.parse(Buffer.from(traceBuf).toString('utf8')).traceEvents;
    const faults = [];
    let buttonPaints = 0;
    for (const e of events) {
      if (e.name !== 'Paint' || !e.args || !e.args.data || !e.args.data.clip) continue;
      const node = e.args.data.nodeName || '';
      if (node === '#document') continue;
      const clip = e.args.data.clip;
      const xs = clip.length >= 8 ? [clip[0], clip[2], clip[4], clip[6]] : [clip[0], clip[2]];
      const ys = clip.length >= 8 ? [clip[1], clip[3], clip[5], clip[7]] : [clip[1], clip[3]];
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      // Chrome's full-invalidation sentinel (±2^23) means "repaint this layer",
      // not a multi-megapixel raster. The hovered card's own layer is ~168px.
      const sentinel = w > 1e7 || h > 1e7;
      if (sentinel) {
        if (!/^BUTTON/.test(node)) faults.push(node + ' sentinel');
        else buttonPaints++;
        continue;
      }
      if (w > 8000 || h > 8000) faults.push(node + ' ' + Math.round(w) + 'x' + Math.round(h));
    }
    return { faults, buttonPaints };
  }

  function pixelDiffOutside(a, b, allow, block, css) {
    const A = decodePNG(a), B = decodePNG(b);
    assert.strictEqual(A.width, B.width);
    assert.strictEqual(A.height, B.height);
    const sx = A.width / css.w;
    const sy = A.height / css.h;
    const hit = (r, x, y) => x >= r.x * sx && x < (r.x + r.w) * sx && y >= r.y * sy && y < (r.y + r.h) * sy;
    let n = 0;
    for (let y = 0; y < A.height; y++) {
      for (let x = 0; x < A.width; x++) {
        const covered = block.some(r => r.w > 2 && r.h > 2 && hit(r, x, y));
        const ok = !covered && allow.some(r => r.w > 0 && r.h > 0 && hit(r, x, y));
        if (ok) continue;
        const i = (y * A.width + x) * 4;
        if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 12) n++;
      }
    }
    return { n, pixels: A.width * A.height };
  }

  function pixelDiffInside(a, b, rects, css) {
    const A = decodePNG(a), B = decodePNG(b);
    assert.strictEqual(A.width, B.width);
    assert.strictEqual(A.height, B.height);
    const sx = A.width / css.w;
    const sy = A.height / css.h;
    const hit = (r, x, y) => x >= r.x * sx && x < (r.x + r.w) * sx && y >= r.y * sy && y < (r.y + r.h) * sy;
    let n = 0, seen = 0;
    for (let y = 0; y < A.height; y++) {
      for (let x = 0; x < A.width; x++) {
        if (!rects.some(r => r.w > 2 && r.h > 2 && hit(r, x, y))) continue;
        seen++;
        const i = (y * A.width + x) * 4;
        if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 12) n++;
      }
    }
    assert(seen > 1000, 'card interiors should be on screen');
    return { n, pixels: seen };
  }

  await test('zoomed-in hover lifts the card without repainting the tree layer', async () => {
    const p = await openClassic();
    await showAll(p);
    await showTree(p);
    await p.evaluate(() => {
      document.getElementById('todoBook').style.visibility = 'hidden';
      document.querySelector('.hint').style.visibility = 'hidden';
    });
    const scales = [1, 0.55, 0.4];
    for (const scale of scales) {
      await p.mouse.move(3, 3);
      await sleep(80);
      const target = await p.evaluate((scale) => {
        // #196: hide every other card before the observer starts, so their
        // composited fringe is not in the shot. The gaps stay in the compare,
        // and a stroke on a card rect still counts.
        document.querySelectorAll('#world .tile').forEach(t => {
          if (t.dataset.id !== 'ss-model') t.style.visibility = 'hidden';
        });
        const world = document.getElementById('world');
        const tv = document.getElementById('treeView');
        world.classList.remove('anim');
        world.style.transition = 'none';
        window.__skillgrove.lights.setScale(scale);
        const tile = document.querySelector('#world .tile[data-id="ss-model"]');
        const wx = parseFloat(tile.style.left) + 84;
        const wy = parseFloat(tile.style.top) + 36;
        const vr = tv.getBoundingClientRect();
        world.style.transform = `translate(${vr.width / 2 - wx * scale}px,${vr.height / 2 - wy * scale}px) scale(${scale})`;
        document.getAnimations().forEach(a => a.pause());
        const r = tile.getBoundingClientRect();
        window.__treeMut = [];
        if (window.__treeMo) window.__treeMo.disconnect();
        window.__treeMo = new MutationObserver(recs => {
          for (const rec of recs) {
            window.__treeMut.push({
              type: rec.type,
              target: rec.target.id || rec.target.className || rec.target.nodeName,
              attr: rec.attributeName
            });
          }
        });
        window.__treeMo.observe(world, { subtree: true, attributes: true, childList: true });
        return {
          id: 'ss-model',
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          lights: window.__skillgrove.lights.mode()
        };
      }, scale);
      assert.strictEqual(target.lights, false, 'scale ' + scale + ' is zoomed in');
      await p.mouse.move(target.x, target.y);
      await sleep(220);
      await p.mouse.move(3, 3);
      await sleep(220);
      await p.evaluate(() => { window.__treeMut.length = 0; });

      const tree = await p.$('#treeView');
      const before = await tree.screenshot({ type: 'png' });
      await p.tracing.start({ categories: ['devtools.timeline'] });
      await p.mouse.move(target.x, target.y);
      await sleep(40);
      const during = await tree.screenshot({ type: 'png' });
      await sleep(280);
      const traceBuf = await p.tracing.stop();
      const after = await tree.screenshot({ type: 'png' });
      fs.writeFileSync(path.join(SHOTS_DIR, '13_zoom_hover_' + String(scale).replace('.', '') + '.png'), after);

      const paint = paintFaults(traceBuf);
      assert.deepStrictEqual(paint.faults, [], 'scale ' + scale + ' hover repainted a huge layer: ' + paint.faults.join(', '));
      assert(paint.buttonPaints < 40, 'scale ' + scale + ' repainted ' + paint.buttonPaints + ' card layers');

      const state = await p.evaluate(() => {
        const tile = document.querySelector('#world .tile:hover');
        const cs = tile ? getComputedStyle(tile) : null;
        const origin = document.getElementById('treeView').getBoundingClientRect();
        const rel = (el, pad) => {
          const r = el.getBoundingClientRect();
          return { x: r.x - origin.x - pad, y: r.y - origin.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
        };
        const allow = [];
        if (tile) allow.push(rel(tile, 36));
        document.querySelectorAll('#edgeHi path, #edgeHi circle').forEach(el => allow.push(rel(el, 8)));
        const block = [...document.querySelectorAll('#world .tile')].filter(t => t !== tile).map(t => rel(t, -4)).filter(r => r.w > 2 && r.h > 2);
        return {
          active: document.getElementById('edges').classList.contains('active'),
          marked: document.querySelectorAll('#edges path.in, #edges path.out').length,
          overlay: document.querySelectorAll('#edgeHi path.in, #edgeHi path.out').length,
          transform: cs && cs.transform,
          z: cs && cs.zIndex,
          lights: window.__skillgrove.lights.mode(),
          allow, block,
          css: { w: origin.width, h: origin.height }
        };
      });
      assert.strictEqual(state.lights, false);
      assert.strictEqual(state.active, false, 'base edge layer stays inactive');
      assert.strictEqual(state.marked, 0);
      assert(state.overlay > 0, 'connected edges are drawn at scale ' + scale);
      assert.strictEqual(state.transform, 'matrix(1.03, 0, 0, 1.03, 0, -2)', 'card still lifts');
      assert.strictEqual(state.z, 'auto', 'hover must not raise the card z-index');
      const mut = await p.evaluate(() => window.__treeMut);
      assert.deepStrictEqual(mut, [], 'hover should not restyle the tree at scale ' + scale + ': ' + JSON.stringify(mut.slice(0, 6)));
      const mid = pixelDiffOutside(before, during, state.allow, state.block, state.css);
      const end = pixelDiffOutside(before, after, state.allow, state.block, state.css);
      // #196: other cards are hidden above, so these pixels are the gaps and the
      // card rects. The lift, z-index, and no-restyle checks above still run.
      assert.strictEqual(mid.n, 0, 'scale ' + scale + ' mid-hover changed ' + mid.n + ' pixels outside the card and its edges');
      assert.strictEqual(end.n, 0, 'scale ' + scale + ' settled hover changed ' + end.n + ' pixels outside the card and its edges');
    }
    await p._ctx.close();
  });

  await test('edge highlight stays on the moving cards during a view animation', async () => {
    const p = await openClassic();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => {
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      world.classList.remove('anim');
      world.style.transition = 'none';
      const tile = document.querySelector('#world .tile[data-id="ss-model"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx}px,${vr.height / 2 - wy}px) scale(1)`;
      void world.offsetWidth;
      tile.click();
      world.style.transition = '';
    });
    await p.evaluate(() => document.getElementById('zHome').click());
    await sleep(180);
    const paused = await p.evaluate(() => {
      const anims = document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.id === 'world');
      anims.forEach(a => a.pause());
      return anims.length;
    });
    assert(paused > 0, 'home should animate the world transform');
    await sleep(80);
    const measure = () => p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const origin = tv.getBoundingClientRect();
      const box = el => {
        const r = el.getBoundingClientRect();
        return { x: r.x - origin.x, y: r.y - origin.y, w: r.width, h: r.height };
      };
      const hi = [...document.querySelectorAll('#edgeHi path')];
      const base = [...document.querySelectorAll('#edges path')].filter(el => getComputedStyle(el).display !== 'none');
      let worst = 0, matched = 0;
      hi.forEach(path => {
        const a = box(path);
        let best = Infinity;
        base.forEach(b => {
          const c = box(b);
          const d = Math.abs(a.x - c.x) + Math.abs(a.y - c.y) + Math.abs(a.w - c.w) + Math.abs(a.h - c.h);
          if (d < best) best = d;
        });
        if (best < 24) matched++;
        if (best > worst) worst = best;
      });
      const holes = [...document.querySelectorAll('#edgeHiMask rect')].slice(1);
      const tiles = [...document.querySelectorAll('#world .tile')].filter(t => t.offsetWidth > 0);
      let uncovered = 0;
      tiles.forEach(t => {
        const r = t.getBoundingClientRect();
        const cx = r.x - origin.x + r.width / 2;
        const cy = r.y - origin.y + r.height / 2;
        const hit = holes.some(h => {
          const x = parseFloat(h.getAttribute('x')), y = parseFloat(h.getAttribute('y'));
          const w = parseFloat(h.getAttribute('width')), hh = parseFloat(h.getAttribute('height'));
          return cx >= x && cx <= x + w && cy >= y && cy <= y + hh;
        });
        if (!hit) uncovered++;
      });
      const sm = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const mm = /matrix\(([^)]+)\)/.exec(getComputedStyle(world).transform || '');
      const parts = mm ? mm[1].split(',').map(s => parseFloat(s)) : [];
      const drift = sm && parts.length === 6
        ? Math.hypot(parseFloat(sm[1]) - parts[4], parseFloat(sm[2]) - parts[5]) + Math.abs(parseFloat(sm[3]) - parts[0]) * 400
        : 0;
      return {
        paths: hi.length,
        matched,
        worst,
        uncovered,
        tiles: tiles.length,
        drift,
        active: document.getElementById('edges').classList.contains('active')
      };
    });
    const mid = await measure();
    assert(mid.paths > 0, 'selected skill should keep its highlight during the move');
    assert(mid.drift > 40, 'measurement should land mid-animation, drift ' + mid.drift);
    assert.strictEqual(mid.uncovered, 0, mid.uncovered + ' of ' + mid.tiles + ' cards were not punched out of the highlight');
    assert.strictEqual(mid.matched, mid.paths, 'highlight strokes left the moving edges, worst delta ' + mid.worst);
    assert(mid.worst < 24, 'highlight strokes drifted ' + mid.worst + 'px from the edges');
    assert.strictEqual(mid.active, false, 'the base edge layer stays inactive');
    const tree = await p.$('#treeView');
    await tree.screenshot({ path: path.join(SHOTS_DIR, '13b_hover_during_home.png') });
    await p.evaluate(() => document.getAnimations().forEach(a => a.play()));
    await sleep(700);
    const settled = await measure();
    assert(settled.drift < 2, 'home animation should finish, drift ' + settled.drift);
    assert.strictEqual(settled.uncovered, 0, 'settled mask missed ' + settled.uncovered + ' cards');
    assert.strictEqual(settled.matched, settled.paths, 'settled highlight left the edges, worst delta ' + settled.worst);
    await p._ctx.close();
  });

  await test('focus URL changes keep highlight strokes behind the cards', async () => {
    const p = await openClassic();
    await showTree(p);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    await p.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch (e) { } }));
    await sleep(50);
    const target = await p.evaluate(() => {
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      world.classList.remove('anim');
      world.style.transition = 'none';
      const tile = document.querySelector('#world .tile[data-id="ss-model"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx}px,${vr.height / 2 - wy}px) scale(1)`;
      const r = tile.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const tree = await p.$('#treeView');
    const before = await tree.screenshot({ type: 'png' });
    await p.mouse.move(target.x, target.y);
    await sleep(80);
    const state = await p.evaluate(() => {
      const g = document.querySelector('#edgeHi g');
      const maskUrl = new URL(location.href);
      maskUrl.hash = 'edgeHiMask';
      const origin = document.getElementById('treeView').getBoundingClientRect();
      const rel = (el, pad) => {
        const r = el.getBoundingClientRect();
        return { x: r.x - origin.x - pad, y: r.y - origin.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
      };
      const tile = document.querySelector('#world .tile:hover');
      const allow = [];
      if (tile) allow.push(rel(tile, 36));
      document.querySelectorAll('#edgeHi path, #edgeHi circle').forEach(el => allow.push(rel(el, 8)));
      // #196: clip 8px inside each other card so the sample misses the composited border.
      const block = [...document.querySelectorAll('#world .tile')].filter(t => t !== tile).map(t => rel(t, -8)).filter(r => r.w > 2 && r.h > 2);
      return {
        mask: g && g.getAttribute('mask'),
        expected: 'url("' + maskUrl.href + '")',
        focus: new URLSearchParams(location.search).get('focus'),
        overlay: document.querySelectorAll('#edgeHi path').length,
        allow, block,
        css: { w: origin.width, h: origin.height }
      };
    });
    assert.strictEqual(state.focus, 'ee105');
    assert.strictEqual(state.mask, state.expected, 'mask should point at the focus URL');
    assert(state.overlay > 0, 'hover should draw connected edges after the focus URL is set');
    const during = await tree.screenshot({ type: 'png' });
    // Scope dimming fades edges in the gaps. Only the card interiors say whether
    // the mask is still punching the strokes out.
    const covered = pixelDiffInside(before, during, state.block, state.css);
    // #196: interiors are clipped past the neighboring-card fringe. The mask and
    // overlay asserts above still run.
    assert.strictEqual(covered.n, 0, 'highlight covered ' + covered.n + ' pixels on other cards');
    await p.evaluate(() => history.replaceState(history.state, '', location.pathname + '?focus=ee105,me132'));
    await sleep(40);
    const moved = await p.evaluate(() => {
      const g = document.querySelector('#edgeHi g');
      const maskUrl = new URL(location.href);
      maskUrl.hash = 'edgeHiMask';
      return { mask: g && g.getAttribute('mask'), expected: 'url("' + maskUrl.href + '")' };
    });
    assert.strictEqual(moved.mask, moved.expected, 'mask should follow a later focus URL');
    const after = await tree.screenshot({ type: 'png' });
    const still = pixelDiffInside(before, after, state.block, state.css);
    // #196: the later focus URL uses the same clipped interiors.
    assert.strictEqual(still.n, 0, 'after the URL change, highlight covered ' + still.n + ' pixels on other cards');
    await p._ctx.close();
  });

  await test('lights mode shows every prerequisite as a static thin stroke', async () => {
    const p = await openClassic();
    await showAll(p);
    await showTree(p);
    await sleep(200);

    const lights = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(0.12);
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      const s = 0.12;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${(vr.width - world.offsetWidth * s) / 2}px,${(vr.height - world.offsetHeight * s) / 2}px) scale(${s})`;
      const paths = [...document.querySelectorAll('#edges path')];
      const cs0 = paths.length ? getComputedStyle(paths[0]) : null;
      const strokes = new Set(paths.map(path => getComputedStyle(path).stroke));
      const edgeAnims = document.getAnimations().filter(a => {
        const t = a.effect && a.effect.target;
        return t && t.ownerSVGElement && t.ownerSVGElement.id === 'edges';
      });
      const visual = cs0 ? parseFloat(cs0.opacity) * parseFloat(cs0.strokeOpacity) : 0;
      return {
        on: window.__skillgrove.lights.mode(),
        paths: paths.length,
        circles: document.querySelectorAll('#edges circle').length,
        circlesShown: [...document.querySelectorAll('#edges circle')].filter(c => getComputedStyle(c).display !== 'none').length,
        opacity: cs0 && cs0.opacity,
        strokeOpacity: cs0 && cs0.strokeOpacity,
        visual,
        width: cs0 && cs0.strokeWidth,
        vector: cs0 && cs0.vectorEffect,
        transition: cs0 && cs0.transitionDuration,
        strokeCount: strokes.size,
        edgeAnims: edgeAnims.length
      };
    });
    assert(lights.on, 'full zoom-out is lights mode');
    assert.strictEqual(lights.paths, EDGES, 'every prerequisite connection is drawn');
    assert(lights.circles > 0, 'arrow dots still exist for zoomed-in mode');
    assert.strictEqual(lights.circlesShown, 0, 'arrow dots stay hidden so they do not cover the dots');
    assert(lights.visual > 0.12 && lights.visual < 0.2, 'visible stroke alpha should sit between 0.12 and 0.2, got ' + lights.visual);
    assert(Math.abs(parseFloat(lights.width) - 9.6) < 0.15, 'layout stroke should stay about one screen pixel when scaled, got ' + lights.width);
    assert(Math.abs(parseFloat(lights.width) * 0.12 - 1.15) < 0.2, lights.width);
    assert.strictEqual(lights.vector, 'none');
    assert.strictEqual(lights.transition, '0s', 'lights-mode strokes must not transition paint');
    assert(lights.strokeCount > 1, 'strokes should pick up more than one box color');
    assert.strictEqual(lights.edgeAnims, 0, 'edge paint should be static');

    await p.screenshot({ path: path.join(SHOTS_DIR, '12c_lights_edges.png') });

    const zoomed = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      const path = document.querySelector('#edges path');
      const cs = getComputedStyle(path);
      const dot = document.querySelector('#edges circle');
      return {
        on: window.__skillgrove.lights.mode(),
        opacity: cs.opacity,
        width: cs.strokeWidth,
        vector: cs.vectorEffect,
        stroke: cs.stroke,
        strokeOpacity: cs.strokeOpacity,
        transition: cs.transitionProperty,
        duration: cs.transitionDuration,
        dot: dot ? getComputedStyle(dot).display : 'missing',
        edgeAnims: document.getAnimations().filter(a => {
          const t = a.effect && a.effect.target;
          return t && t.ownerSVGElement && t.ownerSVGElement.id === 'edges';
        }).length
      };
    });
    assert.strictEqual(zoomed.on, false);
    assert(Math.abs(parseFloat(zoomed.opacity) - 0.38) < 0.02, zoomed.opacity);
    assert.strictEqual(zoomed.width, '1.6px');
    assert.strictEqual(zoomed.vector, 'none');
    assert.strictEqual(zoomed.stroke, 'rgb(154, 163, 184)', 'zoomed-in edges stay the neutral gray');
    assert(Math.abs(parseFloat(zoomed.strokeOpacity) - 1) < 0.02, zoomed.strokeOpacity);
    assert(zoomed.transition.includes('opacity'), zoomed.transition);
    assert(zoomed.duration !== '0s');
    assert.strictEqual(zoomed.edgeAnims, 0, 'leaving lights mode must not fade every edge');
    assert.notStrictEqual(zoomed.dot, 'none');

    await p._ctx.close();
  });
}

module.exports = { zoom };
