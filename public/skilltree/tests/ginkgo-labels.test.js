/**
 * Ginkgo editor labels: automatic placement, saved anchors, zoom fade, and drag.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { editorHelpers } = require('./ginkgo-editor-helpers');

async function labels(ctx) {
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

  await test('ginkgo labels sit clear of the named leaves', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    await p.evaluate(() => {
      const select = document.getElementById('leafStage');
      select.value = 'soon';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    async function placed() {
      return p.evaluate(() => {
        const editor = window.__ginkgoEditor;
        const R = window.GinkgoRender;
        const model = R.layout(editor.shape(), editor.chapters());
        const leaves = [];
        model.shoots.forEach(shoot => {
          (shoot.leaves || []).forEach(leaf => leaves.push(leaf));
        });
        const view = editor.view();
        const rect = document.getElementById('tree').getBoundingClientRect();
        const stage = document.getElementById('stage').getBoundingClientRect();
        const hits = [];
        const off = [];
        const seen = [];
        document.querySelectorAll('[data-label-kind]').forEach(node => {
          const box = node.getBoundingClientRect();
          const left = (box.left - rect.left - view.x) / view.k;
          const right = (box.right - rect.left - view.x) / view.k;
          const top = (box.top - rect.top - view.y) / view.k;
          const bot = (box.bottom - rect.top - view.y) / view.k;
          for (let i = 0; i < leaves.length; i++) {
            const leaf = leaves[i];
            const nx = Math.max(left, Math.min(leaf.x, right));
            const ny = Math.max(top, Math.min(leaf.y, bot));
            if (Math.hypot(leaf.x - nx, leaf.y - ny) < leaf.radius - 0.5) {
              hits.push(node.textContent);
              break;
            }
          }
          const overlapW = Math.min(box.right, stage.right) - Math.max(box.left, stage.left);
          const overlapH = Math.min(box.bottom, stage.bottom) - Math.max(box.top, stage.top);
          seen.push(node.textContent);
          if (overlapW < 8 || overlapH < 8) off.push(node.textContent);
        });
        return { hits, off, seen, k: view.k };
      });
    }
    const fit = await placed();
    assert.ok(fit.seen.indexOf('Pure Math') >= 0, fit.seen.join(','));
    assert.strictEqual(fit.seen.length, 2, fit.seen.join(','));
    assert.deepStrictEqual(fit.hits, [], 'fit view ' + JSON.stringify(fit.hits));
    assert.deepStrictEqual(fit.off, [], 'fit view cut off ' + fit.seen.join(','));
    const spot = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(spot.x, spot.y);
    const beforeK = await p.evaluate(() => window.__ginkgoEditor.view().k);
    for (let i = 0; i < 5; i++) await p.mouse.wheel({ deltaY: -280 });
    await p.waitForFunction(k => window.__ginkgoEditor.view().k > k + 0.05, {}, beforeK);
    const zoomed = await placed();
    assert.deepStrictEqual(zoomed.hits, [], 'zoomed in ' + JSON.stringify(zoomed.hits) + ' k=' + zoomed.k);
    await p.setViewport({ width: 720, height: 600 });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    await p.evaluate(() => {
      const select = document.getElementById('leafStage');
      select.value = 'soon';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const phone = await placed();
    assert.strictEqual(phone.seen.length, 2, phone.seen.join(','));
    assert.deepStrictEqual(phone.hits, [], 'narrow short view ' + JSON.stringify(phone.hits));
    assert.deepStrictEqual(phone.off, [], 'narrow short view cut off ' + phone.seen.join(','));
    await p._ctx.close();
  });

  await test('ginkgo saved label falls back to automatic placement', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = { demo: [{ id: 'c', title: 'C', skills: ['a', 'b'] }] };
      const base = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Named', base_t: 0.5, side: 'right', angle: 40, length: 200, bend: 12 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.5, angle: 20, length: 120, course: 'demo' }]
      };
      const saved = JSON.parse(JSON.stringify(base));
      saved.limbs[0].label = { x: 260, y: -90 };
      saved.shoots[0].label = { x: 140, y: -30 };
      const pinned = R.layout(saved, chapters);
      const auto = R.layout(base, chapters);
      return {
        limbPin: !!pinned.limbs[0].labelClear.pinned,
        limbX: pinned.limbs[0].labelClear.x,
        limbY: pinned.limbs[0].labelClear.y,
        shootPin: !!pinned.shoots[0].labelClear.pinned,
        shootX: pinned.shoots[0].labelClear.x,
        shootY: pinned.shoots[0].labelClear.y,
        autoPin: !!auto.limbs[0].labelClear.pinned,
        autoX: auto.limbs[0].labelClear.x,
        autoShoot: !!auto.shoots[0].labelClear.pinned
      };
    });
    assert.strictEqual(report.limbPin, true);
    assert.strictEqual(report.limbX, 260);
    assert.strictEqual(report.limbY, -90);
    assert.strictEqual(report.shootPin, true);
    assert.strictEqual(report.shootX, 140);
    assert.strictEqual(report.shootY, -30);
    assert.strictEqual(report.autoPin, false);
    assert.notStrictEqual(report.autoX, 260);
    assert.strictEqual(report.autoShoot, false);
    const dom = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      const id = data.limbs[0].id;
      data.limbs[0].label = { x: 300, y: -40 };
      const ok = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="' + id + '"]');
      return { ok: ok, pin: text && text.getAttribute('data-label-pin'), x: text && text.getAttribute('data-clear-x') };
    });
    assert.strictEqual(dom.ok, true);
    assert.strictEqual(dom.pin, '1');
    assert.strictEqual(dom.x, '300.00');
    await p._ctx.close();
  });

  await test('ginkgo old export without labels uses automatic placement', async () => {
    const p = await openGinkgoEditor();
    const result = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      const limbId = data.limbs[0].id;
      const shootId = data.shoots[0].id;
      data.limbs[0].label = { x: 275, y: -15 };
      data.shoots[0].label = { x: 'nope', y: 4 };
      const withBad = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const shaped = editor.shape();
      const limb = shaped.limbs.find(item => item.id === limbId);
      const shoot = shaped.shoots.find(item => item.id === shootId);
      const old = JSON.parse(JSON.stringify(shaped));
      old.limbs.forEach(item => { delete item.label; });
      old.shoots.forEach(item => { delete item.label; });
      const loaded = editor.finishLoad(editor.beginLoad(), JSON.stringify(old));
      const stripped = editor.shape();
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="' + limbId + '"]');
      const auto = window.GinkgoRender.layout(stripped, editor.chapters()).limbs.find(item => item.id === limbId);
      return {
        withBad: withBad,
        keptLimb: !!(limb && limb.label && limb.label.x === 275),
        droppedShoot: !(shoot && shoot.label),
        loaded: loaded,
        noLimb: !stripped.limbs.some(item => item.label),
        noShoot: !stripped.shoots.some(item => item.label),
        pin: text ? text.getAttribute('data-label-pin') : 'missing',
        clearX: text ? Number(text.getAttribute('data-clear-x')) : null,
        autoX: auto.labelClear.x,
        pinned: !!auto.labelClear.pinned
      };
    });
    assert.strictEqual(result.withBad, true);
    assert.strictEqual(result.keptLimb, true);
    assert.strictEqual(result.droppedShoot, true);
    assert.strictEqual(result.loaded, true);
    assert.strictEqual(result.noLimb, true);
    assert.strictEqual(result.noShoot, true);
    assert.strictEqual(result.pin, null);
    assert.strictEqual(result.pinned, false);
    assert.ok(Math.abs(result.clearX - result.autoX) < 0.02, result.clearX + ' vs ' + result.autoX);
    await p._ctx.close();
  });

  await test('ginkgo pinned label reserves the saved box', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = {
        a: [{ id: 'c', title: 'C', skills: ['one'] }],
        b: [{ id: 'd', title: 'D', skills: ['two'] }]
      };
      const pair = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Named', base_t: 0.5, side: 'right', angle: 40, length: 200, bend: 12 }],
        shoots: [
          { id: 'first', limb: 'limb', t: 0.7, angle: 10, length: 80, course: 'a' },
          { id: 'second', limb: 'limb', t: 0.72, angle: 12, length: 80, course: 'b' }
        ]
      };
      const alone = JSON.parse(JSON.stringify(pair));
      alone.shoots = [pair.shoots[1]];
      const far = JSON.parse(JSON.stringify(pair));
      far.shoots[0].label = { x: 4000, y: -4000 };
      const both = R.layout(pair, chapters);
      const only = R.layout(alone, chapters);
      const pinned = R.layout(far, chapters);
      return {
        bothY: both.shoots[1].labelClear.y,
        onlyY: only.shoots[0].labelClear.y,
        onlyX: only.shoots[0].labelClear.x,
        pinnedX: pinned.shoots[1].labelClear.x,
        pinnedY: pinned.shoots[1].labelClear.y,
        pinX: pinned.shoots[0].labelClear.x,
        pinY: pinned.shoots[0].labelClear.y,
        secondPinned: !!pinned.shoots[1].labelClear.pinned
      };
    });
    assert.notStrictEqual(report.bothY, report.onlyY);
    assert.strictEqual(report.pinX, 4000);
    assert.strictEqual(report.pinY, -4000);
    assert.strictEqual(report.secondPinned, false);
    assert.ok(Math.abs(report.pinnedX - report.onlyX) < 0.02, report.pinnedX + ' vs ' + report.onlyX);
    assert.ok(Math.abs(report.pinnedY - report.onlyY) < 0.02, report.pinnedY + ' vs ' + report.onlyY);
    await p._ctx.close();
  });

  await test('ginkgo short label blocks the label underneath', async () => {
    const p = await openGinkgoEditor();
    const shape = smallGinkgoShape();
    shape.shoots[0].length = 4;
    await loadEditorShape(p, shape);
    const before = await editorLabel(p, 'limb', 'limb');
    const point = await p.evaluate(() => {
      const short = document.querySelector('.short-label');
      const limb = document.querySelector('[data-label-kind="limb"]');
      if (!short || !limb || !short.getScreenCTM || !limb.getScreenCTM) return { error: 'missing label' };
      limb.setAttribute('x', short.getAttribute('x'));
      limb.setAttribute('y', short.getAttribute('y'));
      limb.setAttribute('text-anchor', 'middle');
      limb.setAttribute('font-size', short.getAttribute('font-size') || '13');
      limb.textContent = short.textContent;
      const box = short.getBoundingClientRect();
      const svg = document.getElementById('tree');
      const pt = svg.createSVGPoint();
      for (let y = box.top + 1; y < box.bottom - 1; y += 2) {
        for (let x = box.left + 1; x < box.right - 1; x += 2) {
          pt.x = x;
          pt.y = y;
          const onShort = pt.matrixTransform(short.getScreenCTM().inverse());
          if (short.getCharNumAtPosition(onShort) < 0) continue;
          const onLimb = pt.matrixTransform(limb.getScreenCTM().inverse());
          if (limb.getCharNumAtPosition(onLimb) >= 0) return { x: x, y: y };
        }
      }
      return { error: 'no shared glyph' };
    });
    assert.ok(point.x != null, JSON.stringify(point));
    await p.mouse.move(point.x, point.y);
    await p.mouse.down();
    await p.mouse.move(point.x + 36, point.y + 18, { steps: 4 });
    await p.mouse.up();
    const after = await editorLabel(p, 'limb', 'limb');
    assert.deepStrictEqual(after, before);
    await p._ctx.close();
  });

  await test('ginkgo load during a label drag keeps the imported anchor', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    const from = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + 28, from.y + 12, { steps: 4 });
    const incoming = smallGinkgoShape();
    incoming.limbs[0].label = { x: 12, y: -18 };
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, incoming);
    assert.strictEqual(ok, true);
    const gesture = await p.evaluate(() => {
      const svg = document.getElementById('tree');
      const editor = window.__ginkgoEditor;
      function fire(type, id, x, y) {
        svg.dispatchEvent(new PointerEvent(type, {
          pointerId: id, clientX: x, clientY: y, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1
        }));
      }
      fire('pointerdown', 3, 24, 24);
      fire('pointermove', 3, 90, 24);
      const again = editor.finishLoad(editor.beginLoad(), JSON.stringify(editor.shape()));
      fire('pointerdown', 4, 24, 48);
      fire('pointermove', 4, 90, 48);
      const mid = editor.view().x;
      fire('pointerup', 3);
      fire('pointermove', 4, 190, 48);
      const later = editor.view().x;
      fire('pointerup', 4);
      return { again: again, mid: mid, later: later };
    });
    assert.strictEqual(gesture.again, true);
    assert.ok(Math.abs(gesture.later - gesture.mid) > 1, JSON.stringify(gesture));
    await p.mouse.move(from.x + 70, from.y + 30, { steps: 4 });
    await p.mouse.up();
    const label = await editorLabel(p, 'limb', 'limb');
    assert.ok(label, 'imported label was dropped');
    assert.ok(Math.abs(label.x - 12) < 0.02, JSON.stringify(label));
    assert.ok(Math.abs(label.y + 18) < 0.02, JSON.stringify(label));
    await p._ctx.close();
  });

  await test('ginkgo label layers fade by zoom and keep saved anchors', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const chapters = {
        demo: [
          { id: 'c1', title: 'Dynamics', skills: ['alpha', 'beta'], label: { x: 55, y: -15 }, skillLabels: { alpha: { x: 70, y: -5 } } },
          { id: 'c2', title: 'Vibration', skills: ['gamma'] }
        ]
      };
      const shape = {
        version: 1,
        leaf_scale: 8,
        trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
        limbs: [
          { id: 'limb', discipline: 'Pure Math', base_t: 0.62, side: 'left', angle: 42, length: 240, bend: -20, label: { x: 30, y: -80 } },
          { id: 'other', discipline: 'Physics', base_t: 0.42, side: 'left', angle: 28, length: 220, bend: 12, label: { x: 30, y: -80 } }
        ],
        shoots: [
          { id: 's', limb: 'limb', t: 0.85, angle: 8, length: 90, course: 'demo', label: { x: 140, y: -30 } }
        ]
      };
      const model = R.layout(shape, chapters, {});
      const span = R.featurePx(model, 1);
      const level0 = R.chooseLabelLevel(80, 0);
      const stay0 = R.chooseLabelLevel(170 * 1.16 - 1, 0);
      const enter1 = R.chooseLabelLevel(170 * 1.16 + 1, 0);
      const hold1 = R.chooseLabelLevel(170 * 0.84 + 2, enter1);
      const leave1 = R.chooseLabelLevel(170 * 0.84 - 1, enter1);
      const fast = R.chooseLabelLevel(2000, 0);
      const disciplines = R.layoutBadges(model, 0, 1, {});
      const courses = R.layoutBadges(model, 1, 1, { demo: 'ME 132' });
      const groups = R.layoutBadges(model, 2, 2, {});
      const skills = R.layoutBadges(model, 3, 4, {});
      const pure = disciplines.find(badge => badge.id === 'limb');
      const physics = disciplines.find(badge => badge.id === 'other');
      const course = courses.find(badge => badge.id === 's');
      const bare = JSON.parse(JSON.stringify(shape));
      bare.limbs.forEach(limb => { delete limb.label; });
      delete bare.shoots[0].label;
      const auto = R.layout(bare, chapters, {});
      const autoBadges = R.layoutBadges(auto, 0, 1, {});
      const leafHit = auto.shoots[0].leaves.some(leaf => autoBadges.some(badge => (
        !badge.hidden && leaf.x >= badge.x0 && leaf.x <= badge.x1 && leaf.y >= badge.y0 && leaf.y <= badge.y1
      )));
      const icons = window.GinkgoLabelIcons;
      const owned = JSON.parse(JSON.stringify(shape));
      owned.limbs[0].id = 'pure-math';
      owned.shoots[0].limb = 'pure-math';
      const ownedModel = R.layout(owned, chapters, {});
      const inherited = R.layoutBadges(ownedModel, 1, 1, { demo: 'ME 132' }).find(badge => badge.id === 's');
      icons.demo = 'M1 2 H5';
      const overriddenModel = R.layout(owned, chapters, {});
      const overridden = R.layoutBadges(overriddenModel, 1, 1, { demo: 'ME 132' }).find(badge => badge.id === 's');
      const chapterIcon = R.layoutBadges(overriddenModel, 2, 2, {}).find(badge => badge.text === 'Dynamics');
      const skillIcon = R.layoutBadges(overriddenModel, 3, 4, {}).find(badge => badge.text === 'alpha');
      delete icons.demo;
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'layerProbe';
      svg.style.cssText = 'position:absolute;width:800px;height:600px';
      const world = document.createElementNS(NS, 'g');
      world.setAttribute('id', 'treeWorld');
      svg.appendChild(world);
      document.body.appendChild(svg);
      const wide = { minX: -1500, minY: -1500, maxX: 1500, maxY: 1500 };
      const labels = { demo: 'ME 132' };
      const html = document.documentElement;
      html.classList.add('sky-night');
      const k0 = 80 / span;
      const k3 = 900 / span;
      R.draw(svg, model, { zoom: k0, labelLayers: true, view: wide, labels: labels, reducedMotion: false });
      const nightFill = svg.querySelector('.badge-back').getAttribute('fill');
      const saved = svg.querySelector('[data-id="limb"]');
      html.classList.remove('sky-night');
      html.classList.add('sky-day');
      R.draw(svg, model, { zoom: k0, labelLayers: true, view: wide, labels: labels, reducedMotion: false });
      const dayFill = svg.querySelector('.badge-back').getAttribute('fill');
      html.classList.remove('sky-day');
      R.draw(svg, model, { zoom: 400 / span, labelLayers: true, view: wide, labels: labels, reducedMotion: false });
      R.draw(svg, model, { zoom: k3, labelLayers: true, view: wide, labels: labels, reducedMotion: false });
      const during = {
        layers: svg.querySelectorAll('.label-layer').length,
        running: document.getAnimations().filter(anim => anim.playState === 'running' && anim.effect && anim.effect.target && anim.effect.target.closest && anim.effect.target.closest('#labelLayers')).length
      };
      const far = { minX: 50000, minY: 50000, maxX: 50100, maxY: 50100 };
      R.draw(svg, model, { zoom: k3, labelLayers: true, view: far, labels: labels, reducedMotion: false });
      const panned = svg.querySelectorAll('.label-layer').length;
      const fading = [...document.getAnimations()];
      fading.forEach(anim => { try { anim.finish(); } catch (err) { /* already finished */ } });
      await Promise.all(fading.map(anim => (anim.finished ? anim.finished.catch(() => {}) : Promise.resolve())));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const settled = {
        layers: svg.querySelectorAll('.label-layer').length,
        running: document.getAnimations().filter(anim => anim.playState === 'running' && anim.effect && anim.effect.target && anim.effect.target.closest && anim.effect.target.closest('#labelLayers')).length
      };
      R.draw(svg, model, { zoom: k0, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      R.draw(svg, model, { zoom: k3, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      const swapped = {
        layers: svg.querySelectorAll('.label-layer').length,
        running: document.getAnimations().filter(anim => anim.playState === 'running' && anim.effect && anim.effect.target && anim.effect.target.closest && anim.effect.target.closest('#labelLayers')).length,
        level: svg.querySelector('.label-layer') && svg.querySelector('.label-layer').getAttribute('data-level')
      };
      const k1 = 250 / span;
      R.draw(svg, model, { zoom: k1, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      const courseNode = svg.querySelector('[data-kind="course"]');
      const courseHit = courseNode && R.hitBadge(svg, (+courseNode.getAttribute('data-x0') + +courseNode.getAttribute('data-x1')) / 2, (+courseNode.getAttribute('data-y0') + +courseNode.getAttribute('data-y1')) / 2);
      const held = svg.querySelector('.label-layer');
      R.draw(svg, model, { zoom: k1, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      const reused = svg.querySelector('.label-layer') === held;
      const long = 'ME 132 ' + 'Systems '.repeat(8);
      R.draw(svg, model, { zoom: k1, labelLayers: true, view: wide, labels: { demo: long }, reducedMotion: true });
      const longNode = svg.querySelector('[data-kind="course"]');
      const longBox = longNode && {
        x0: +longNode.getAttribute('data-x0'),
        y0: +longNode.getAttribute('data-y0'),
        x1: +longNode.getAttribute('data-x1'),
        y1: +longNode.getAttribute('data-y1')
      };
      const edge = longBox && (140 < (longBox.x0 + longBox.x1) / 2
        ? { minX: (longBox.x0 + longBox.x1) / 2, maxX: longBox.x1 + 2, minY: longBox.y0 - 2, maxY: longBox.y1 + 2 }
        : { minX: longBox.x0 - 2, maxX: (longBox.x0 + longBox.x1) / 2, minY: longBox.y0 - 2, maxY: longBox.y1 + 2 });
      if (edge) R.draw(svg, model, { zoom: k1, labelLayers: true, view: edge, labels: { demo: long }, reducedMotion: true });
      const edgeKept = !!(edge && svg.querySelector('[data-kind="course"]'));
      const shortShape = JSON.parse(JSON.stringify(shape));
      shortShape.shoots[0].length = 4;
      const shortModel = R.layout(shortShape, chapters, {});
      R.draw(svg, shortModel, { zoom: k0, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      const shortNode = svg.querySelector('.short-label');
      const shortShown = !!(shortNode && shortNode.getAttribute('display') !== 'none' && shortNode.textContent === 'short');
      const named = R.layoutBadges(model, 3, 4, { alpha: 'Alpha waves' }).find(badge => badge.skillId === 'alpha');
      const leafList = auto.shoots.reduce((all, shoot) => all.concat(shoot.leaves || []), []);
      const coversLeaf = badge => leafList.some(leaf => {
        const radius = leaf.clearRadius || leaf.radius || 0;
        const cx = Math.max(badge.x0, Math.min(leaf.x, badge.x1));
        const cy = Math.max(badge.y0, Math.min(leaf.y, badge.y1));
        return Math.hypot(cx - leaf.x, cy - leaf.y) < radius - 0.5;
      });
      const chapterCovers = R.layoutBadges(auto, 2, 0.35, {}).concat(R.layoutBadges(auto, 3, 2, {}))
        .some(badge => !badge.hidden && !badge.pinned && coversLeaf(badge));
      const looseShape = JSON.parse(JSON.stringify(shape));
      looseShape.limbs.forEach(limb => { delete limb.label; });
      delete looseShape.shoots[0].label;
      const loose = R.layout(looseShape, chapters, {});
      loose.limbs.forEach(limb => {
        limb.base = { x: 0, y: 0 };
        limb.tip = { x: 100, y: 0 };
        limb.length = 100;
      });
      loose.limbs[0].discipline = 'One';
      loose.limbs[0].labelClear = { x: 0, y: 0, anchor: 'start', pinned: false, ox: 1, oy: 0 };
      loose.limbs[1].discipline = 'Two';
      loose.limbs[1].labelClear = { x: 50, y: 0, anchor: 'start', pinned: false, ox: 1, oy: 0 };
      const closeZoom = 0.9;
      const farZoom = 1.1;
      const collideView = { minX: -400, minY: -400, maxX: 400, maxY: 400 };
      R.draw(svg, loose, { zoom: closeZoom, labelLayers: true, view: collideView, reducedMotion: true });
      R.draw(svg, loose, { zoom: farZoom, labelLayers: true, view: collideView, reducedMotion: true });
      const shifted = svg.querySelector('[data-id="other"]');
      const fresh = R.layoutBadges(loose, 0, farZoom, {}).find(badge => badge.id === 'other');
      const collisionFresh = !!(shifted && fresh && Math.abs(+shifted.getAttribute('data-y0') - fresh.y0) < 0.05);
      R.draw(svg, model, { zoom: k0, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      R.draw(svg, model, { zoom: k3, labelLayers: true, view: wide, labels: labels, reducedMotion: false });
      R.draw(svg, model, { zoom: k3, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      const motionCut = {
        layers: svg.querySelectorAll('.label-layer').length,
        running: document.getAnimations().filter(anim => anim.playState === 'running' && anim.effect && anim.effect.target && anim.effect.target.closest && anim.effect.target.closest('#labelLayers')).length
      };
      svg.remove();
      return {
        span: span,
        level0: level0,
        stay0: stay0,
        enter1: enter1,
        hold1: hold1,
        leave1: leave1,
        fast: fast,
        pure: pure && { x: pure.x, y: pure.y, pinned: pure.pinned },
        physicsShift: physics && pure && !physics.hidden && !pure.hidden && physics.x === 30 && physics.y === -80 && pure.x === 30 && pure.y === -80,
        savedLevels: [1, 4].map(zoom => {
          const at = zoom;
          const discipline = R.layoutBadges(model, 0, at, {}).find(badge => badge.id === 'limb');
          const courseAt = R.layoutBadges(model, 1, at, { demo: 'ME 132' }).find(badge => badge.id === 's');
          const chapterAt = R.layoutBadges(model, 2, at, {}).find(badge => badge.text === 'Dynamics');
          const skillAt = R.layoutBadges(model, 3, at, {}).find(badge => badge.text === 'alpha');
          return {
            zoom: at,
            discipline: discipline && { x: discipline.x, y: discipline.y, pinned: discipline.pinned, hidden: discipline.hidden },
            course: courseAt && { x: courseAt.x, y: courseAt.y, pinned: courseAt.pinned, hidden: courseAt.hidden },
            chapter: chapterAt && { x: chapterAt.x, y: chapterAt.y, pinned: chapterAt.pinned, hidden: chapterAt.hidden },
            skill: skillAt && { x: skillAt.x, y: skillAt.y, pinned: skillAt.pinned, hidden: skillAt.hidden }
          };
        }),
        course: course && { x: course.x, y: course.y, text: course.text, pinned: course.pinned },
        groups: groups.filter(badge => !badge.hidden).map(badge => badge.text).sort(),
        skills: skills.filter(badge => !badge.hidden).map(badge => badge.text).sort(),
        leafHit: leafHit,
        nightFill: nightFill,
        dayFill: dayFill,
        savedX: saved && saved.getAttribute('data-x0'),
        during: during,
        panned: panned,
        settled: settled,
        swapped: swapped,
        courseHit: courseHit,
        courseKeep: R.labelClick(courseHit),
        skillSelect: R.labelClick({ kind: 'skill', skillId: 'alpha' }),
        iconTag: svg.querySelector('.badge-icon') && svg.querySelector('.badge-icon').tagName,
        inherited: inherited && inherited.icon,
        pureIcon: icons['pure-math'],
        overridden: overridden && overridden.icon,
        chapterIcon: chapterIcon && chapterIcon.icon,
        skillIcon: skillIcon && skillIcon.icon,
        reused: reused,
        edgeKept: edgeKept,
        shortShown: shortShown,
        named: named && named.text,
        chapterCovers: chapterCovers,
        collisionFresh: collisionFresh,
        motionCut: motionCut
      };
    });
    assert.ok(report.span > 40, String(report.span));
    assert.strictEqual(report.level0, 0);
    assert.strictEqual(report.stay0, 0);
    assert.strictEqual(report.enter1, 1);
    assert.strictEqual(report.hold1, 1);
    assert.strictEqual(report.leave1, 0);
    assert.strictEqual(report.fast, 3);
    assert.deepStrictEqual(report.pure, { x: 30, y: -80, pinned: true });
    assert.strictEqual(report.physicsShift, true);
    report.savedLevels.forEach(level => {
      assert.deepStrictEqual(level.discipline, { x: 30, y: -80, pinned: true, hidden: false });
      assert.deepStrictEqual(level.course, { x: 140, y: -30, pinned: true, hidden: false });
      assert.deepStrictEqual(level.chapter, { x: 55, y: -15, pinned: true, hidden: false });
      assert.deepStrictEqual(level.skill, { x: 70, y: -5, pinned: true, hidden: false });
    });
    assert.deepStrictEqual(report.course, { x: 140, y: -30, text: 'ME 132', pinned: true });
    assert.deepStrictEqual(report.groups, ['Dynamics', 'Vibration']);
    assert.deepStrictEqual(report.skills, ['alpha', 'beta', 'gamma']);
    assert.strictEqual(report.leafHit, false);
    assert.strictEqual(report.nightFill, '#10182a');
    assert.strictEqual(report.dayFill, '#fffaf2');
    assert.ok(report.savedX, 'saved discipline badge is drawn');
    assert.strictEqual(report.during.layers, 2);
    assert.ok(report.during.running > 0, 'the crossfade is running');
    assert.strictEqual(report.panned, 2);
    assert.strictEqual(report.settled.layers, 1);
    assert.strictEqual(report.settled.running, 0);
    assert.strictEqual(report.swapped.layers, 1);
    assert.strictEqual(report.swapped.running, 0);
    assert.strictEqual(report.swapped.level, '3');
    assert.strictEqual(report.courseHit.kind, 'course');
    assert.strictEqual(report.courseKeep, 'keep');
    assert.strictEqual(report.skillSelect, 'select');
    assert.strictEqual(report.reused, true);
    assert.strictEqual(report.edgeKept, true);
    assert.strictEqual(report.shortShown, true);
    assert.strictEqual(report.named, 'Alpha waves');
    assert.strictEqual(report.chapterCovers, false);
    assert.strictEqual(report.collisionFresh, true);
    assert.strictEqual(report.motionCut.layers, 1);
    assert.strictEqual(report.motionCut.running, 0);
    assert.strictEqual(report.iconTag, 'path');
    assert.strictEqual(report.inherited, report.pureIcon);
    assert.strictEqual(report.overridden, 'M1 2 H5');
    assert.strictEqual(report.chapterIcon, 'M1 2 H5');
    assert.strictEqual(report.skillIcon, 'M1 2 H5');
    await p._ctx.close();
  });

}

module.exports = { labels };
