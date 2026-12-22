/**
 * Ginkgo editor style: badges, leaf count, trunk, tree size, twigs, and legacy files.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { editorHelpers } = require('./ginkgo-editor-helpers');

async function style(ctx) {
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

  await test('ginkgo badge fit click and fly', async () => {
    const p = await openGinkgoEditor();
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-scale.js' });
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-live-core.js' });
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-live-camera.js' });
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-live-snap.js' });
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-live-input.js' });
    await p.addScriptTag({ url: BASE_URL + 'ginkgo-live.js' });
    const report = await p.evaluate(async () => {
      await document.fonts.ready;
      const R = window.GinkgoRender;
      const chapters = {
        physics7b: [
          { id: 'waves', title: 'Waves and vibrations', skills: ['alpha', 'beta', 'gamma'] },
          { id: 'optics', title: 'Optics', skills: ['delta', 'eta'] }
        ],
        math1a: [
          { id: 'limits', title: 'Limits and continuity of the real line', skills: ['eps', 'delta2', 'seq'] }
        ]
      };
      const shape = {
        version: 1,
        leaf_scale: 8,
        trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
        limbs: [
          { id: 'phys', discipline: 'Physics', base_t: 0.72, side: 'left', angle: 46, length: 280, bend: -16 },
          { id: 'math', discipline: 'Pure Mathematics', base_t: 0.5, side: 'right', angle: 42, length: 280, bend: 14 }
        ],
        shoots: [
          { id: 'p7b', limb: 'phys', t: 0.78, angle: 10, length: 150, course: 'physics7b' },
          { id: 'ma', limb: 'math', t: 0.74, angle: -8, length: 150, course: 'math1a' }
        ]
      };
      const longTitle = 'Physics 7B Electromagnetic waves and circuits';
      const labels = { physics7b: longTitle, math1a: 'Math 1A', alpha: 'Alpha waves' };
      const overlapShape = {
        version: 1,
        leaf_scale: 8,
        trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
        limbs: [
          { id: 'phys', discipline: 'Physics', base_t: 0.7, side: 'left', angle: 40, length: 220, bend: -10, label: { x: 30, y: -80 } },
          { id: 'math', discipline: 'Pure Mathematics', base_t: 0.45, side: 'left', angle: 28, length: 220, bend: 8, label: { x: 30, y: -80 } }
        ],
        shoots: []
      };
      function hitPair(list) {
        const vis = list.filter(badge => !badge.hidden);
        for (let i = 0; i < vis.length; i++) {
          for (let j = i + 1; j < vis.length; j++) {
            const a = vis[i];
            const b = vis[j];
            if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) return a.text + ' | ' + b.text;
          }
        }
        return '';
      }
      const model = R.layout(shape, chapters, {});
      const zooms = [0.25, 0.7, 1.4, 3, 6];
      const collisions = [];
      const counts = [];
      for (let level = 0; level < 4; level++) {
        for (let z = 0; z < zooms.length; z++) {
          const badges = R.layoutBadges(model, level, zooms[z], labels);
          const hit = hitPair(badges);
          if (hit) collisions.push(level + '@' + zooms[z] + ' ' + hit);
          counts.push(badges.filter(badge => !badge.hidden).length);
        }
      }
      const overlap = R.layout(overlapShape, {}, {});
      const overlapHits = [];
      const overlapKept = [];
      zooms.forEach(zoom => {
        const badges = R.layoutBadges(overlap, 0, zoom, {});
        const hit = hitPair(badges);
        if (hit) overlapHits.push(hit);
        const vis = badges.filter(badge => !badge.hidden);
        const kept = vis.filter(badge => !badge.nudged && badge.x === 30 && badge.y === -80);
        overlapKept.push({
          zoom: zoom,
          visible: vis.length,
          kept: kept.map(badge => badge.text),
          nudged: vis.filter(badge => badge.nudged).map(badge => badge.text)
        });
      });
      const NS = 'http://www.w3.org/2000/svg';
      const probe = document.createElementNS(NS, 'svg');
      probe.style.cssText = 'position:absolute;width:800px;height:600px;left:-2000px;top:0';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      probe.appendChild(world);
      document.body.appendChild(probe);
      const wide = { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000 };
      const span = R.featurePx(model, 1);
      const courseZoom = 250 / span;
      R.draw(probe, model, { zoom: courseZoom, labelLayers: true, view: wide, labels: labels, reducedMotion: true });
      function padsOf(node, zoom) {
        const text = node.querySelector('.badge-text');
        const icon = node.querySelector('.badge-icon');
        const x0 = +node.getAttribute('data-x0');
        const x1 = +node.getAttribute('data-x1');
        const len = text.getComputedTextLength();
        const textX = +text.getAttribute('x');
        const anchor = text.getAttribute('text-anchor');
        const translate = /translate\(\s*([-\d.]+)/.exec(icon.getAttribute('transform') || '');
        const scale = /scale\(\s*([-\d.]+)/.exec(icon.getAttribute('transform') || '');
        const iconX = translate ? +translate[1] : 0;
        const iconW = 16 * (scale ? +scale[1] : 1);
        const left = anchor === 'end' ? (textX - len - x0) : (iconX - x0);
        const right = anchor === 'end' ? (x1 - (iconX + iconW)) : (x1 - (textX + len));
        return {
          id: node.getAttribute('data-id'),
          anchor: anchor,
          text: text.textContent,
          left: left * zoom,
          right: right * zoom,
          tabindex: node.getAttribute('tabindex')
        };
      }
      const courseNodes = [...probe.querySelectorAll('[data-kind="course"]')];
      const pads = courseNodes.map(node => padsOf(node, courseZoom));
      probe.remove();
      const style = document.createElement('style');
      style.textContent = '#flyHost{position:relative;width:800px;height:600px}#flyHost #ginkgoStage{position:absolute;inset:0}#flyHost #ginkgoTree{width:100%;height:100%;display:block;touch-action:none}';
      document.head.appendChild(style);
      const host = document.createElement('div');
      host.id = 'flyHost';
      document.body.appendChild(host);
      const states = { beta: 'level2' };
      let picked = '';
      window.GinkgoLive.start({
        ready: () => true,
        chapters: () => chapters,
        labels: () => labels,
        stateOf: id => states[id] || 'level2',
        prereqs: () => [],
        dependents: () => [],
        select: id => { picked = id; window.GinkgoLive.highlight(id, false); },
        writeCamera: () => {},
        readCamera: () => null,
        host: () => host
      }, shape);
      await document.fonts.ready;
      const Live = window.GinkgoLive;
      const svg = document.getElementById('ginkgoTree');
      const homeCam = Live.camera();
      Live.home(false);
      const homed = Live.camera();
      Live.zoomAt(1.25, 200, 200);
      const zoomed = Live.camera().k;
      Live.fit();
      const fitted = Live.camera();
      let guard = 0;
      while (!svg.querySelector('[data-kind="discipline"][data-id="phys"]') && guard < 8) {
        Live.zoomAt(0.7, 400, 300);
        guard += 1;
      }
      const bitmapWait = await new Promise(resolve => {
        let n = 0;
        const tick = () => {
          const vis = R.panBitmapVisible(svg);
          if (vis || n++ > 30) resolve(!!vis);
          else setTimeout(tick, 40);
        };
        tick();
      });
      function clientFor(node) {
        const cam = Live.camera();
        const rect = svg.getBoundingClientRect();
        const x = (+node.getAttribute('data-x0') + +node.getAttribute('data-x1')) / 2;
        const y = (+node.getAttribute('data-y0') + +node.getAttribute('data-y1')) / 2;
        return { x: rect.left + cam.x + x * cam.k, y: rect.top + cam.y + y * cam.k };
      }
      function tap(node, pointerId) {
        const at = clientFor(node);
        const opts = { pointerId: pointerId, clientX: at.x, clientY: at.y, bubbles: true, button: 0, pointerType: 'touch' };
        svg.dispatchEvent(new PointerEvent('pointerdown', opts));
        svg.dispatchEvent(new PointerEvent('pointerup', opts));
        return at;
      }
      function stroke(attr, id, role) {
        const hostNode = svg.querySelector('[' + attr + '="' + id + '"]');
        const wood = hostNode && hostNode.querySelector('[data-role="' + role + '"]');
        return wood ? wood.getAttribute('stroke') : '';
      }
      function tipInside(id) {
        const liveModel = R.layout(shape, chapters, {});
        const limb = liveModel.limbs.find(item => item.id === id);
        const cam = Live.camera();
        const sx = cam.x + limb.tip.x * cam.k;
        const sy = cam.y + limb.tip.y * cam.k;
        const w = svg.clientWidth;
        const h = svg.clientHeight;
        return sx > 8 && sy > 8 && sx < w - 8 && sy < h - 8;
      }
      const worldNode = svg.querySelector('#treeWorld');
      const disc = svg.querySelector('[data-kind="discipline"][data-id="phys"]');
      if (!disc) {
        throw new Error(JSON.stringify({
          k: Live.camera().k,
          size: { w: svg.clientWidth, h: svg.clientHeight },
          level: (svg.querySelector('.label-layer') || {}).getAttribute && svg.querySelector('.label-layer').getAttribute('data-level'),
          badges: svg.querySelectorAll('.label-badge').length,
          leaves: svg.querySelectorAll('.leaf').length
        }));
      }
      const beforeK = Live.camera().k;
      const bitmapOn = R.panBitmapVisible(svg);
      const hiddenWorld = worldNode.style.display;
      tap(disc, 3);
      const syncClick = {
        stroke: stroke('data-limb', 'phys', 'limb-wood'),
        other: stroke('data-limb', 'math', 'limb-wood'),
        world: worldNode.style.display,
        k: Live.camera().k,
        bitmap: R.panBitmapVisible(svg)
      };
      await new Promise(resolve => setTimeout(resolve, 90));
      const midK = Live.camera().k;
      await new Promise(resolve => setTimeout(resolve, 500));
      const discipline = {
        stroke: stroke('data-limb', 'phys', 'limb-wood'),
        other: stroke('data-limb', 'math', 'limb-wood'),
        inside: tipInside('phys'),
        endK: Live.camera().k
      };
      function badgeNode(kind, id) {
        return svg.querySelector('[data-kind="' + kind + '"][data-id="' + id + '"]')
          || svg.querySelector('[data-kind="' + kind + '"][data-skill="' + id + '"]');
      }
      async function showBadge(kind, id) {
        const want = { discipline: '0', course: '1', chapter: '2', skill: '3' }[kind];
        let node = badgeNode(kind, id);
        for (let i = 0; i < 8 && !node; i++) {
          const layer = svg.querySelector('.label-layer');
          const level = layer ? layer.getAttribute('data-level') : '0';
          Live.zoomAt(level < want ? 1.4 : 0.72, svg.clientWidth / 2, svg.clientHeight / 2);
          await new Promise(resolve => setTimeout(resolve, 160));
          node = badgeNode(kind, id);
        }
        return node;
      }
      const course = await showBadge('course', 'p7b');
      if (!course) {
        throw new Error(JSON.stringify({
          k: Live.camera().k,
          level: (svg.querySelector('.label-layer') || { getAttribute: () => '' }).getAttribute('data-level'),
          badges: [...svg.querySelectorAll('.label-badge')].map(node => node.getAttribute('data-kind') + ':' + node.getAttribute('data-id'))
        }));
      }
      course.focus();
      course.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 500));
      const courseFly = {
        stroke: stroke('data-shoot', 'p7b', 'shoot-wood'),
        limb: stroke('data-limb', 'phys', 'limb-wood'),
        active: document.activeElement === course || document.activeElement.getAttribute('data-id') === 'p7b'
      };
      const chapter = await showBadge('chapter', 'p7b::waves');
      chapter.focus();
      chapter.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 500));
      const chapterFly = { stroke: stroke('data-twig', 'p7b::waves', 'twig-wood') };
      const skill = await showBadge('skill', 'alpha');
      const beforeSkill = Live.camera();
      tap(skill, 5);
      const skillClick = {
        picked: picked,
        ring: svg.querySelectorAll('#ginkgoTargets .leaf-target').length,
        k: Live.camera().k,
        x: Live.camera().x,
        moved: Math.abs(Live.camera().k - beforeSkill.k) > 0.02
      };
      const skillKey = await showBadge('skill', 'alpha');
      const identBeforeKey = worldNode.dataset.ident;
      skillKey.focus();
      const focusedBefore = document.activeElement === skillKey;
      picked = '';
      skillKey.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const firstPicked = picked;
      const focusNode = document.activeElement;
      const focusKept = !!(focusNode && focusNode.getAttribute && focusNode.getAttribute('data-skill') === 'alpha');
      picked = '';
      if (focusKept) focusNode.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      const keyRepeat = {
        kept: focusKept,
        picked: picked,
        firstPicked: firstPicked,
        focusedBefore: focusedBefore,
        connected: skillKey.isConnected,
        ident: worldNode.dataset.ident === identBeforeKey,
        active: focusNode ? (focusNode.id || focusNode.tagName) : ''
      };
      const beta = svg.querySelector('.leaf[data-skill="beta"]');
      const ident = worldNode.dataset.ident;
      states.beta = 'ready';
      Live.refresh();
      const incremental = {
        same: beta === svg.querySelector('.leaf[data-skill="beta"]'),
        state: beta.getAttribute('data-state'),
        spark: beta.getAttribute('data-sparkle'),
        ident: worldNode.dataset.ident === ident,
        running: R.sparkleRunning()
      };
      const kBeforeCancel = Live.camera().k;
      Live.highlight('delta', true);
      Live.zoomAt(1.12, 80, 80);
      const cancelK = Live.camera().k;
      await new Promise(resolve => setTimeout(resolve, 480));
      const cancel = { held: Math.abs(Live.camera().k - cancelK) < 1e-6, changed: Math.abs(cancelK - kBeforeCancel) > 0.01 };
      const preTap = Live.camera();
      Live.highlight('delta', true);
      const hostRect = svg.getBoundingClientRect();
      let spot = null;
      for (let y = 6; y < hostRect.height && !spot; y += 16) {
        for (let x = 6; x < hostRect.width && !spot; x += 16) {
          const el = document.elementFromPoint(hostRect.left + x, hostRect.top + y);
          if (el && !el.closest('.label-badge') && !el.closest('.leaf')) spot = { x: hostRect.left + x, y: hostRect.top + y };
        }
      }
      if (!spot) throw new Error('no empty tap point');
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 6, clientX: spot.x, clientY: spot.y, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 6, clientX: spot.x + 2, clientY: spot.y + 2, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 520));
      const postTap = Live.camera();
      const tapFly = {
        moved: Math.abs(postTap.x - preTap.x) > 2 || Math.abs(postTap.y - preTap.y) > 2 || Math.abs(postTap.k - preTap.k) > 0.02
      };
      Live.highlight('delta', true);
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, clientX: 120, clientY: 120, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 90));
      const midDrag = Live.camera();
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 7, clientX: 200, clientY: 160, button: 0 }));
      const grabbed = Live.camera();
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 7, clientX: 240, clientY: 160, button: 0 }));
      const dragged = Live.camera();
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, clientX: 240, clientY: 160, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 480));
      const settled = Live.camera();
      const dragFly = {
        noJump: Math.abs(grabbed.x - midDrag.x) < 1 && Math.abs(grabbed.y - midDrag.y) < 1,
        dx: dragged.x - midDrag.x,
        dy: dragged.y - midDrag.y,
        held: Math.abs(settled.x - dragged.x) < 0.5 && Math.abs(settled.y - dragged.y) < 0.5 && Math.abs(settled.k - dragged.k) < 1e-6
      };
      Live.home(false);
      const pressed = svg.querySelector('.label-badge');
      if (!pressed) throw new Error('no badge to press during a fly');
      const pressKind = pressed.getAttribute('data-kind');
      const pressId = pressed.getAttribute('data-id');
      const pressSkill = pressed.getAttribute('data-skill') || '';
      const pressBox = pressed.getBoundingClientRect();
      const pressX = pressBox.left + pressBox.width / 2;
      const pressY = pressBox.top + pressBox.height / 2;
      picked = '';
      Live.highlight('delta', true);
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 8, clientX: pressX, clientY: pressY, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 140));
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 8, clientX: pressX, clientY: pressY, button: 0 }));
      let pressHit = false;
      if (pressKind === 'skill') pressHit = picked === pressSkill && svg.querySelectorAll('#ginkgoTargets .leaf-target').length > 0;
      else if (pressKind === 'discipline') pressHit = stroke('data-limb', pressId, 'limb-wood') === '#f0d78c';
      else if (pressKind === 'course') pressHit = stroke('data-shoot', pressId, 'shoot-wood') === '#f0d78c';
      else if (pressKind === 'chapter') pressHit = stroke('data-twig', pressId, 'twig-wood') === '#f0d78c';
      const pressFly = { kind: pressKind, id: pressId, hit: pressHit };
      Live.highlight('delta', true);
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 11, clientX: 100, clientY: 100, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 520));
      const flown = Live.camera();
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 11, clientX: 190, clientY: 140, button: 0 }));
      const afterHoldDrag = Live.camera();
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 11, clientX: 190, clientY: 140, button: 0 }));
      const holdDrag = {
        dx: afterHoldDrag.x - flown.x,
        dy: afterHoldDrag.y - flown.y
      };
      Live.home(false);
      const heldBadge = svg.querySelector('.label-badge');
      if (!heldBadge) throw new Error('no badge for a held zoom');
      const heldBox = heldBadge.getBoundingClientRect();
      const heldX = heldBox.left + heldBox.width / 2;
      const heldY = heldBox.top + heldBox.height / 2;
      picked = 'stay';
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 12, clientX: heldX, clientY: heldY, button: 0 }));
      const kBeforeZoom = Live.camera().k;
      Live.zoomAt(1.18, 30, 30);
      const kZoom = Live.camera().k;
      svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 12, clientX: heldX + 1, clientY: heldY + 1, button: 0 }));
      const zoomHold = {
        zoomed: Math.abs(kZoom - kBeforeZoom) > 0.01,
        keptK: Math.abs(Live.camera().k - kZoom) < 1e-6,
        picked: picked
      };
      Live.fit();
      R.invalidatePanBitmap(svg);
      Live.refresh();
      Live.highlight('alpha', false);
      await new Promise(resolve => setTimeout(resolve, 250));
      const worldNow = svg.querySelector('#treeWorld');
      const staleBitmap = {
        world: worldNow ? worldNow.style.display : 'missing',
        bitmap: R.panBitmapVisible(svg),
        ring: svg.querySelectorAll('#ginkgoTargets .leaf-target').length
      };
      Live.highlight('', false);
      let clearedBitmap = false;
      for (let i = 0; i < 15 && !clearedBitmap; i++) {
        await new Promise(resolve => setTimeout(resolve, 40));
        clearedBitmap = R.panBitmapVisible(svg);
      }
      const clearedHold = {
        bitmap: clearedBitmap,
        ring: svg.querySelectorAll('#ginkgoTargets .leaf-target').length
      };
      document.documentElement.classList.add('sky-night');
      document.documentElement.classList.remove('sky-day');
      Live.refresh();
      const night = svg.querySelector('.badge-back') && svg.querySelector('.badge-back').getAttribute('fill');
      document.documentElement.classList.remove('sky-night');
      document.documentElement.classList.add('sky-day');
      Live.refresh();
      const day = svg.querySelector('.badge-back') && svg.querySelector('.badge-back').getAttribute('fill');
      document.documentElement.classList.remove('sky-day');
      host.style.width = '390px';
      host.style.height = '600px';
      await new Promise(resolve => setTimeout(resolve, 40));
      const phoneDisc = svg.querySelector('[data-kind="discipline"]') || svg.querySelector('.label-badge');
      let phone = { width: svg.clientWidth, tapped: false };
      if (phoneDisc) {
        tap(phoneDisc, 9);
        await new Promise(resolve => setTimeout(resolve, 80));
        phone = {
          width: svg.clientWidth,
          height: svg.clientHeight,
          tapped: true,
          stroke: svg.querySelector('[data-role="limb-wood"][stroke="#f0d78c"], [data-role="shoot-wood"][stroke="#f0d78c"], [data-role="twig-wood"][stroke="#f0d78c"]') ? true : svg.querySelectorAll('#ginkgoTargets .leaf-target').length > 0
        };
      }
      host.style.width = '800px';
      host.style.height = '600px';
      return {
        collisions: collisions,
        counts: counts,
        overlapHits: overlapHits,
        overlapKept: overlapKept,
        pads: pads,
        size: { w: svg.clientWidth, h: svg.clientHeight },
        homeCam: homeCam,
        homed: homed,
        zoomed: zoomed,
        fittedK: fitted.k,
        bitmapWait: bitmapWait,
        bitmapOn: bitmapOn,
        hiddenWorld: hiddenWorld,
        beforeK: beforeK,
        syncClick: syncClick,
        midK: midK,
        discipline: discipline,
        courseFly: courseFly,
        chapterFly: chapterFly,
        skillClick: skillClick,
        keyRepeat: keyRepeat,
        incremental: incremental,
        cancel: cancel,
        tapFly: tapFly,
        dragFly: dragFly,
        pressFly: pressFly,
        holdDrag: holdDrag,
        zoomHold: zoomHold,
        staleBitmap: staleBitmap,
        clearedHold: clearedHold,
        night: night,
        day: day,
        phone: phone
      };
    });
    assert.deepStrictEqual(report.collisions, []);
    assert.ok(report.counts.every(n => n > 0), JSON.stringify(report.counts));
    assert.deepStrictEqual(report.overlapHits, []);
    report.overlapKept.forEach(row => {
      assert.strictEqual(row.visible, 2, JSON.stringify(row));
      assert.deepStrictEqual(row.kept, ['Physics']);
      assert.deepStrictEqual(row.nudged, ['Pure Mathematics']);
    });
    assert.ok(report.pads.length >= 2, JSON.stringify(report.pads));
    const anchors = report.pads.map(pad => pad.anchor).sort();
    assert.deepStrictEqual(anchors, ['end', 'start']);
    report.pads.forEach(pad => {
      assert.ok(Math.abs(pad.left - pad.right) < 1.5, JSON.stringify(pad));
      assert.ok(Math.abs(pad.left - 7) < 1.5, JSON.stringify(pad));
      assert.ok(pad.text.length > 4, pad.text);
      assert.strictEqual(pad.tabindex, '0');
    });
    assert.ok(report.pads.some(pad => pad.text.indexOf('Physics 7B') === 0), JSON.stringify(report.pads));
    assert.ok(report.size.w > 700 && report.size.h > 500, JSON.stringify(report.size));
    assert.ok(Math.abs(report.homed.x - report.size.w / 2) < 1, JSON.stringify(report.homed));
    assert.ok(report.zoomed > report.homed.k, report.zoomed + ' vs ' + report.homed.k);
    assert.notStrictEqual(report.fittedK, report.zoomed);
    assert.strictEqual(report.bitmapOn, false, 'scale LOD keeps the vector tree instead of the overview bitmap');
    assert.notStrictEqual(report.hiddenWorld, 'none');
    assert.notStrictEqual(report.syncClick.world, 'none');
    assert.strictEqual(report.syncClick.bitmap, false);
    assert.strictEqual(report.syncClick.stroke, '#f0d78c');
    assert.strictEqual(report.syncClick.other, 'none');
    assert.strictEqual(report.syncClick.k, report.beforeK);
    assert.notStrictEqual(report.midK, report.beforeK);
    assert.strictEqual(report.discipline.stroke, '#f0d78c');
    assert.strictEqual(report.discipline.inside, true, JSON.stringify(report.discipline));
    assert.strictEqual(report.courseFly.stroke, '#f0d78c');
    assert.strictEqual(report.courseFly.limb, 'none');
    assert.strictEqual(report.chapterFly.stroke, '#f0d78c');
    assert.strictEqual(report.skillClick.picked, 'alpha');
    assert.ok(report.skillClick.ring > 0, JSON.stringify(report.skillClick));
    assert.strictEqual(report.skillClick.moved, false);
    assert.strictEqual(report.keyRepeat.focusedBefore, true);
    assert.strictEqual(report.keyRepeat.firstPicked, 'alpha');
    assert.strictEqual(report.keyRepeat.kept, true, JSON.stringify(report.keyRepeat));
    assert.strictEqual(report.keyRepeat.picked, 'alpha');
    assert.strictEqual(report.keyRepeat.connected, true);
    assert.strictEqual(report.keyRepeat.ident, true);
    assert.strictEqual(report.incremental.same, true);
    assert.strictEqual(report.incremental.state, 'ready');
    assert.strictEqual(report.incremental.spark, 'float');
    assert.strictEqual(report.incremental.ident, true);
    assert.strictEqual(report.incremental.running, true);
    assert.strictEqual(report.cancel.changed, true);
    assert.strictEqual(report.cancel.held, true);
    assert.strictEqual(report.tapFly.moved, true, JSON.stringify(report.tapFly));
    assert.strictEqual(report.dragFly.noJump, true, JSON.stringify(report.dragFly));
    assert.ok(Math.abs(report.dragFly.dx - 40) < 1 && Math.abs(report.dragFly.dy) < 1, JSON.stringify(report.dragFly));
    assert.strictEqual(report.dragFly.held, true, JSON.stringify(report.dragFly));
    assert.strictEqual(report.pressFly.hit, true, JSON.stringify(report.pressFly));
    assert.ok(Math.abs(report.holdDrag.dx) < 1 && Math.abs(report.holdDrag.dy) < 1, JSON.stringify(report.holdDrag));
    assert.strictEqual(report.zoomHold.zoomed, true, JSON.stringify(report.zoomHold));
    assert.strictEqual(report.zoomHold.keptK, true, JSON.stringify(report.zoomHold));
    assert.strictEqual(report.zoomHold.picked, 'stay');
    assert.strictEqual(report.staleBitmap.world, '', JSON.stringify(report.staleBitmap));
    assert.strictEqual(report.staleBitmap.bitmap, false, JSON.stringify(report.staleBitmap));
    assert.ok(report.staleBitmap.ring > 0, JSON.stringify(report.staleBitmap));
    assert.strictEqual(report.clearedHold.bitmap, false, JSON.stringify(report.clearedHold));
    assert.strictEqual(report.clearedHold.ring, 0);
    assert.strictEqual(report.night, '#10182a');
    assert.strictEqual(report.day, '#fffaf2');
    assert.ok(report.phone.width <= 390 && report.phone.width > 300, JSON.stringify(report.phone));
    assert.strictEqual(report.phone.tapped, true);
    assert.strictEqual(report.phone.stroke, true, JSON.stringify(report.phone));
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const reduced = await p.evaluate(async () => {
      const Live = window.GinkgoLive;
      const R = window.GinkgoRender;
      const svg = document.getElementById('ginkgoTree');
      const before = Live.camera();
      Live.highlight('alpha', true);
      const jumped = Live.camera();
      const panel = document.createElement('div');
      panel.id = 'panel';
      panel.className = 'open';
      document.body.appendChild(panel);
      Live.highlight('alpha', true);
      const leaf = Live.leaf('alpha');
      const cam = Live.camera();
      const screenX = cam.x + leaf.x * cam.k;
      const expect = (svg.clientWidth - Math.min(372, svg.clientWidth * 0.94)) / 2;
      Live.refresh();
      const spark = {
        running: R.sparkleRunning(),
        paused: R.sparklePaused(),
        reason: R.sparkleReason()
      };
      return {
        moved: Math.abs(jumped.k - before.k) > 0.01 || Math.abs(jumped.x - before.x) > 1,
        sameTurn: true,
        panel: Math.abs(screenX - expect),
        width: svg.clientWidth,
        spark: spark
      };
    });
    assert.strictEqual(reduced.moved, true);
    assert.ok(reduced.panel < 2, JSON.stringify(reduced));
    assert.ok(reduced.width >= 700, String(reduced.width));
    assert.strictEqual(reduced.spark.running, false);
    assert.strictEqual(reduced.spark.paused, true);
    assert.strictEqual(reduced.spark.reason, 'reduced-motion');
    await p._ctx.close();
  });

  await test('ginkgo editor leaf count matches skills and jitter survives re-init', async () => {
    const p = await openGinkgoEditor();
    const counted = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const collections = await (await fetch('../' + manifest.collections.file)).json();
      const byId = {};
      collections.boxes.forEach(box => { byId[box.id] = box; });
      const shape = window.__ginkgoEditor.shape();
      const R = window.GinkgoRender;
      const model = R.layout(shape, window.__ginkgoEditor.chapters());
      let memberships = 0;
      const unique = new Set();
      shape.shoots.forEach(shoot => {
        const course = byId[shoot.course];
        (course && course.children || []).forEach(id => {
          const chapter = byId[id];
          if (!chapter || chapter.kind !== 'chapter') return;
          (chapter.skills || []).forEach(skillId => {
            if (typeof skillId !== 'string' || !skillId) return;
            memberships += 1;
            unique.add(skillId);
          });
        });
      });
      const placeKey = place => place.course + '\0' + place.chapter + '\0' + place.skill;
      const membershipBySkill = {};
      shape.shoots.forEach(shoot => {
        const course = byId[shoot.course];
        (course && course.children || []).forEach(id => {
          const chapter = byId[id];
          if (!chapter || chapter.kind !== 'chapter') return;
          (chapter.skills || []).forEach(skillId => {
            if (typeof skillId !== 'string' || !skillId) return;
            membershipBySkill[skillId] = (membershipBySkill[skillId] || 0) + 1;
          });
        });
      });
      const multiSkill = Object.keys(membershipBySkill).sort().find(skillId => membershipBySkill[skillId] > 1);
      const expectedCopies = multiSkill ? membershipBySkill[multiSkill] : 0;
      const copies = [];
      model.shoots.forEach(shoot => {
        (shoot.twigs || []).forEach(twig => {
          twig.leaves.forEach(leaf => {
            if (leaf.skillId !== multiSkill) return;
            copies.push({
              course: shoot.course,
              chapter: leaf.chapterId,
              skill: leaf.skillId,
              jitter: leaf.jitter,
              siblings: leaf.siblings || []
            });
          });
        });
      });
      const sortPlaces = list => list.map(place => ({ course: place.course, chapter: place.chapter, skill: place.skill }))
        .sort((a, b) => placeKey(a).localeCompare(placeKey(b)));
      const siblingOk = copies.every((copy, index) => {
        const others = sortPlaces(copies.filter((_, i) => i !== index));
        const listed = sortPlaces(copy.siblings);
        const listsSelf = copy.siblings.some(place => place.course === copy.course && place.chapter === copy.chapter && place.skill === copy.skill);
        return !listsSelf && JSON.stringify(listed) === JSON.stringify(others);
      });
      const dom = document.querySelectorAll('.leaf').length;
      const hidden = [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length;
      return {
        memberships,
        unique: unique.size,
        dom,
        model: window.__ginkgoEditor.leafCount(),
        hidden,
        copies: copies.length,
        expectedCopies,
        multiSkill: multiSkill || '',
        siblingOk,
        jitterDiffers: copies.length > 1 && new Set(copies.map(copy => copy.jitter)).size === copies.length
      };
    });
    assert.ok(counted.memberships > counted.unique, 'memberships ' + counted.memberships + ' unique ' + counted.unique);
    assert.strictEqual(counted.model, counted.memberships, 'model leaves ' + counted.model + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.dom, counted.memberships, 'drawn leaves ' + counted.dom + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.hidden, 0, 'fitted view culled ' + counted.hidden + ' leaves');
    assert.ok(counted.memberships > counted.unique, 'skill leaves ' + counted.memberships);
    assert.ok(counted.multiSkill, 'expected a skill that sits in more than one chapter');
    assert.strictEqual(counted.copies, counted.expectedCopies, counted.multiSkill + ' leaves ' + counted.copies);
    assert.strictEqual(counted.siblingOk, true, counted.multiSkill + ' sibling lists ' + counted.copies);
    assert.strictEqual(counted.jitterDiffers, true, counted.multiSkill + ' jitter stayed distinct');

    const paths = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const first = R.leafPaths();
      const second = R.leafPaths();
      return {
        blade: first.blade === second.blade,
        bud: first.bud === second.bud,
        glow: first.glow === second.glow,
        simple: first.simple === second.simple
      };
    });
    assert.strictEqual(paths.blade && paths.bud && paths.glow && paths.simple, true, JSON.stringify(paths));

    const before = await p.evaluate(() => window.__ginkgoEditor.foliage());
    const twigJitter = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const a = R.twigJitter('cs61a', 'cs61a/functions');
      const b = R.twigJitter('cs61a', 'cs61a/functions');
      const other = R.twigJitter('cs61a', 'cs61a/scope');
      const leafA = R.leafJitter('cs61a', 'cs61a/functions', 'defining-functions');
      const leafB = R.leafJitter('cs61a', 'cs61a/functions', 'defining-functions');
      return {
        same: JSON.stringify(a) === JSON.stringify(b),
        leaf: JSON.stringify(leafA) === JSON.stringify(leafB),
        angle: a.angle,
        length: a.length,
        differs: a.angle !== other.angle,
        leafAngle: leafA.angle
      };
    });
    assert.strictEqual(twigJitter.same, true);
    assert.strictEqual(twigJitter.leaf, true);
    assert.ok(Math.abs(twigJitter.angle) <= 20, 'twig angle jitter ' + twigJitter.angle);
    assert.ok(twigJitter.length >= 0.75 && twigJitter.length <= 1.25, 'twig length jitter ' + twigJitter.length);
    assert.ok(Math.abs(twigJitter.leafAngle) <= 12, 'leaf angle jitter ' + twigJitter.leafAngle);
    assert.strictEqual(twigJitter.differs, true);

    const boot = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, boot);
    const after = await p.evaluate(() => ({
      foliage: window.__ginkgoEditor.foliage(),
      listeners: window.__ginkgoEditor.listenerCount
    }));
    assert.strictEqual(listeners, 1);
    assert.strictEqual(after.listeners, 1);
    assert.deepStrictEqual(after.foliage, before);

    const cull = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = [{ id: 'c0', title: 'One', skills: ['s0', 's1', 's2'] }];
      const shape = {
        version: 1,
        leaf_scale: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 50, length: 220, bend: 12 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.4, angle: 70, length: 140, course: 'demo' }]
      };
      const model = R.layout(shape, { demo: chapters });
      const leaf = model.shoots[0].twigs[0].leaves[0];
      const r = leaf.radius;
      const svg = document.getElementById('tree');
      function shown() {
        return [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') !== '1').length;
      }
      R.draw(svg, model, {
        zoom: 1,
        labels: {},
        view: { minX: leaf.x - r + 0.5, minY: leaf.y - r - 20, maxX: leaf.x + r + 40, maxY: leaf.y + r + 40 }
      });
      const edge = shown();
      const edgeLod = document.querySelector('.leaf').getAttribute('data-lod');
      R.draw(svg, model, {
        zoom: 8,
        labels: { demo: 'Demo' },
        states: { s: ['gold', 'green', 'pending'] },
        view: { minX: leaf.x - r - 30, minY: leaf.y - r - 30, maxX: leaf.x + r + 80, maxY: leaf.y + r + 80 }
      });
      const detailed = {
        shown: shown(),
        sparkle: document.querySelectorAll('.sparkle').length,
        bud: [...document.querySelectorAll('.leaf-pending use')].filter(node => (node.getAttribute('href') || '').includes('ginkgo-bud')).length
      };
      R.draw(svg, model, {
        zoom: 8,
        labels: {},
        states: { s: ['gold', 'green', 'pending'] },
        view: { minX: leaf.x + r + 40, minY: leaf.y + r + 40, maxX: leaf.x + r + 90, maxY: leaf.y + r + 90 }
      });
      return { leaves: model.shoots[0].leaves.length, edge, edgeLod, detailed, far: shown(), r };
    });
    assert.strictEqual(cull.leaves, 3);
    assert.ok(cull.edge >= 1, 'leaf inside its radius was culled ' + JSON.stringify(cull));
    assert.strictEqual(cull.edgeLod, '0', 'a 1x leaf still drew veins');
    assert.strictEqual(cull.detailed.shown, 3);
    assert.ok(cull.detailed.sparkle > 0, 'zoomed gold leaf has no sparkle');
    assert.strictEqual(cull.detailed.bud, 1);
    assert.strictEqual(cull.far, 0, 'a leaf past its radius stayed on screen');
    await p._ctx.close();
  });

  await test('ginkgo editor trunk, resize, and large leaves stay in sync', async () => {
    const p = await openGinkgoEditor();
    const resized = await p.evaluate(() => {
      const stage = document.getElementById('stage');
      const hidden = () => [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length;
      const before = hidden();
      stage.style.flex = '0 0 180px';
      stage.style.width = '180px';
      window.dispatchEvent(new Event('resize'));
      const shrunk = hidden();
      stage.style.flex = '';
      stage.style.width = '';
      window.dispatchEvent(new Event('resize'));
      return { before, shrunk, restored: hidden(), listeners: window.__ginkgoEditor.listenerCount };
    });
    assert.strictEqual(resized.before, 0, 'fitted view started with hidden leaves');
    assert.ok(resized.shrunk > resized.before, 'narrow stage still showed every leaf');
    assert.strictEqual(resized.restored, 0, 'widening the stage left ' + resized.restored + ' leaves hidden');
    assert.strictEqual(resized.listeners, 1);

    const trunk = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const group = document.querySelector('#trunk');
      const before = group.getAttribute('data-trunk');
      const beforePath = group.querySelector('path').getAttribute('d');
      const data = editor.shape();
      data.trunk.base_half_width += 12;
      data.trunk.top_half_width += 4;
      const ok = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const afterGroup = document.querySelector('#trunk');
      return {
        ok,
        before,
        after: afterGroup.getAttribute('data-trunk'),
        pathChanged: beforePath !== afterGroup.querySelector('path').getAttribute('d')
      };
    });
    assert.strictEqual(trunk.ok, true);
    assert.notStrictEqual(trunk.after, trunk.before, 'trunk stamp stayed ' + trunk.before);
    assert.strictEqual(trunk.pathChanged, true);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(prev => document.querySelector('#trunk').getAttribute('data-trunk') === prev, {}, trunk.before);

    await setGinkgoLeafScale(p, 30);
    const fan = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const model = R.layout(editor.shape(), editor.chapters());
      const shoot = model.shoots.find(row => row.course === 'cs61a');
      const leaf = shoot.twigs[0].leaves[0];
      const base = R.leafBasePoint(leaf);
      const tip = R.leafFanPoint(leaf);
      const beside = R.leafUserPoint(leaf, 28, 0);
      const behind = R.leafUserPoint(leaf, 0, 24);
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = editor.view();
      const stored = editor.shape().shoots.find(row => row.id === shoot.id);
      const demo = R.layout({
        version: 1,
        leaf_scale: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 40, length: 220, bend: 0 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 25, length: 36, course: 'demo' }]
      }, { demo: [{ id: 'c', title: 'C', skills: ['a'] }] });
      const short = demo.shoots[0];
      const a = short.samples[0];
      const b = short.samples[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const outline = point => R.chainOutline(point.x, point.y, short.samples, () => 16, 5).hit;
      const flag = {
        short: short.short,
        past: outline({ x: a.x - ux * 8, y: a.y - uy * 8 }),
        side: outline({ x: a.x - uy * 8, y: a.y + ux * 8 }),
        cap: outline({ x: a.x - ux * 1, y: a.y - uy * 1 })
      };
      const toClient = point => ({
        x: rect.left + view.x + point.x * view.k,
        y: rect.top + view.y + point.y * view.k
      });
      let overlap = null;
      const onLabel = point => {
        const client = toClient(point);
        return [...document.querySelectorAll('.tree-label')].some(node => {
          const box = node.getBoundingClientRect();
          return client.x >= box.left && client.x <= box.right && client.y >= box.top && client.y <= box.bottom;
        });
      };
      const covered = (shootIndex, twigIndex, leafIndex, point) => {
        const shoots = model.shoots;
        const laterLeaf = (row, fromTwig, fromLeaf) => {
          const twigs = row.twigs || [];
          for (let t = fromTwig; t < twigs.length; t++) {
            const leaves = twigs[t].leaves || [];
            for (let i = t === fromTwig ? fromLeaf : 0; i < leaves.length; i++) {
              if (R.leafContains(leaves[i], point.x, point.y, 'green', view.k)) return true;
            }
          }
          return false;
        };
        const wood = row => {
          if (row.short && R.chainOutline(point.x, point.y, row.samples, () => 16, 5).hit) return true;
          if (R.chainCover(point.x, point.y, row.samples, R.shootRibbonWidth, 0).hit) return true;
          return (row.twigs || []).some(twig => R.chainCover(point.x, point.y, twig.samples, R.twigRibbonWidth, 0).hit);
        };
        const row = shoots[shootIndex];
        if (laterLeaf(row, twigIndex, leafIndex + 1)) return true;
        const twigs = row.twigs || [];
        for (let t = twigIndex + 1; t < twigs.length; t++) {
          if (R.chainCover(point.x, point.y, twigs[t].samples, R.twigRibbonWidth, 0).hit) return true;
        }
        for (let s = shootIndex + 1; s < shoots.length; s++) {
          if (wood(shoots[s]) || laterLeaf(shoots[s], 0, 0)) return true;
        }
        return false;
      };
      for (let s = model.shoots.length - 1; s >= 0 && !overlap; s--) {
        const row = model.shoots[s];
        const limb = model.limbs.find(item => item.id === row.limb);
        const twigs = row.twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !overlap; t--) {
          const leaves = twigs[t].leaves || [];
          for (let i = leaves.length - 1; i >= 0 && !overlap; i--) {
            const item = leaves[i];
            for (let sy = -22; sy >= -50 && !overlap; sy -= 7) {
              for (let sx = -40; sx <= 40 && !overlap; sx += 10) {
                const point = R.leafUserPoint(item, sx, sy);
                if (!R.leafContains(item, point.x, point.y, 'green', view.k)) continue;
                const toLimb = R.distToChain(point.x, point.y, limb.samples);
                const toPetiole = Math.hypot(point.x - item.x, point.y - item.y);
                if (toLimb + 1 < toPetiole && !covered(s, t, i, point) && !onLabel(point)) {
                  overlap = { shootId: row.id, point, toLimb, toPetiole };
                }
              }
            }
          }
        }
      }
      return {
        shootId: shoot.id,
        length: stored.length,
        angle: stored.angle,
        dist: Math.hypot(tip.x - base.x, tip.y - base.y),
        radius: leaf.radius,
        onFan: R.leafContains(leaf, tip.x, tip.y, 'green', view.k),
        onBeside: R.leafContains(leaf, beside.x, beside.y, 'green', view.k),
        onBehind: R.leafContains(leaf, behind.x, behind.y, 'green', view.k),
        flag,
        client: toClient(tip),
        overlap: overlap && { shootId: overlap.shootId, client: toClient(overlap.point), toLimb: overlap.toLimb, toPetiole: overlap.toPetiole }
      };
    });
    assert.ok(fan.dist > 12, 'fan is only ' + fan.dist + ' from the petiole');
    assert.strictEqual(fan.onFan, true, 'fan centroid misses the drawn leaf');
    assert.strictEqual(fan.onBeside, false, 'empty space beside the petiole hits the leaf');
    assert.strictEqual(fan.onBehind, false, 'empty space behind the leaf hits it');
    assert.strictEqual(fan.flag.short, true);
    assert.strictEqual(fan.flag.past, false, 'space past a short shoot counts as its flag');
    assert.strictEqual(fan.flag.side, true, 'flag side edge misses');
    assert.strictEqual(fan.flag.cap, true, 'flag end cap misses');
    assert.ok(fan.overlap, 'no leaf overlaps nearer wood');
    await p.mouse.click(fan.overlap.client.x, fan.overlap.client.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, fan.overlap.shootId);
    await p.mouse.click(fan.client.x, fan.client.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, fan.shootId);
    const stored = await p.evaluate(id => {
      const shoot = window.__ginkgoEditor.shape().shoots.find(row => row.id === id);
      return shoot ? { length: shoot.length, angle: shoot.angle } : null;
    }, fan.shootId);
    assert.ok(stored);
    assert.strictEqual(stored.length, fan.length);
    assert.strictEqual(stored.angle, fan.angle);
    await p._ctx.close();
  });

  await test('ginkgo editor tree size halves the skeleton and keeps attachments', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const chapters = editor.chapters();
      const base = editor.shape();
      const half = JSON.parse(JSON.stringify(base));
      half.style.tree_size = 0.5;
      const fullModel = R.layout(base, chapters);
      const halfModel = R.layout(half, chapters);
      const slackOf = (shape, model) => {
        let worst = 0;
        const note = d => { if (d > worst) worst = d; };
        model.limbs.forEach(limb => {
          const src = shape.limbs.find(row => row.id === limb.id);
          const onTrunk = R.trunkPoint(model.trunk, src.base_t);
          note(Math.hypot(limb.base.x - onTrunk.x, limb.base.y - onTrunk.y));
        });
        model.shoots.forEach(shoot => {
          const src = shape.shoots.find(row => row.id === shoot.id);
          const limb = model.limbs.find(row => row.id === shoot.limb);
          const onLimb = R.pointOnCurve(limb.curve, src.t);
          note(Math.hypot(shoot.base.x - onLimb.x, shoot.base.y - onLimb.y));
          (shoot.twigs || []).forEach(twig => {
            note(R.distToChain(twig.base.x, twig.base.y, shoot.samples));
            (twig.leaves || []).forEach(leaf => {
              const basePoint = R.leafBasePoint(leaf);
              note(R.distToChain(basePoint.x, basePoint.y, twig.samples));
            });
          });
        });
        return worst;
      };
      const limits = R.STYLE_LIMITS;
      const probe = (style) => {
        const shape = JSON.parse(JSON.stringify(base));
        shape.style = Object.assign({}, shape.style, style);
        const model = R.layout(shape, chapters);
        const shoot = model.shoots.find(row => row.course === 'me132') || model.shoots[0];
        const mid = shoot.samples[Math.floor(shoot.samples.length / 2)];
        const prev = shoot.samples[Math.max(0, shoot.samples.indexOf(mid) - 1)] || shoot.samples[0];
        const dx = mid.x - prev.x;
        const dy = mid.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const width = shoot.widthAt(mid.t);
        const outside = { x: mid.x + nx * (width / 2 + 40), y: mid.y + ny * (width / 2 + 40) };
        const twig = (shoot.twigs || [])[0];
        const twigHit = twig ? R.chainCover(twig.base.x, twig.base.y, twig.samples, twig.widthAt, 0).hit : false;
        const limb = model.limbs.find(row => row.id === shoot.limb);
        const demo = R.layout({
          version: 1,
          style: shape.style,
          trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
          limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 40, length: 220, bend: 0 }],
          shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 25, length: 36, course: 'demo' }]
        }, { demo: [{ id: 'c', title: 'C', skills: ['a'] }] });
        const short = demo.shoots[0];
        const a = short.samples[0];
        const b = short.samples[1];
        const sdx = b.x - a.x;
        const sdy = b.y - a.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        const ux = sdx / slen;
        const uy = sdy / slen;
        const flagW = short.flagWidth;
        const outline = point => R.chainOutline(point.x, point.y, short.samples, () => flagW, short.flagStroke).hit;
        return {
          slack: slackOf(shape, model),
          wood: R.chainCover(mid.x, mid.y, shoot.samples, shoot.widthAt, 0).hit,
          miss: R.chainCover(outside.x, outside.y, shoot.samples, shoot.widthAt, 0).hit,
          twig: twigHit,
          limb: R.chainCover(limb.base.x, limb.base.y, limb.samples, limb.widthAt, 0).hit,
          short: short.short,
          flagSide: outline({ x: a.x - uy * (flagW / 2), y: a.y + ux * (flagW / 2) }),
          flagPast: outline({ x: a.x - ux * (flagW / 2 + short.flagStroke), y: a.y - uy * (flagW / 2 + short.flagStroke) }),
          flagCap: outline({ x: a.x - ux * (short.flagStroke * 0.2), y: a.y - uy * (short.flagStroke * 0.2) })
        };
      };
      const fullBox = ginkgoBox(fullModel);
      const halfBox = ginkgoBox(halfModel);
      return {
        ratio: R.twigRibbonWidth(0) / R.shootRibbonWidth(0),
        edges: ['minX', 'minY', 'maxX', 'maxY'].map(key => Math.abs(halfBox[key] - fullBox[key] * 0.5)),
        slackFull: slackOf(base, fullModel),
        slackHalf: slackOf(half, halfModel),
        minSize: probe({ tree_size: limits.tree_size[0] }),
        maxSize: probe({ tree_size: limits.tree_size[1] }),
        thin: probe({ limb_thickness: limits.limb_thickness[0], shoot_thickness: limits.shoot_thickness[0], twig_thickness: limits.twig_thickness[0] }),
        thick: probe({ limb_thickness: limits.limb_thickness[1], shoot_thickness: limits.shoot_thickness[1], twig_thickness: limits.twig_thickness[1] })
      };
      function ginkgoBox(model) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const add = (x, y) => {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        };
        add(0, 0);
        add(0, -model.trunk.height);
        model.limbs.forEach(limb => limb.samples.forEach(pt => add(pt.x, pt.y)));
        model.shoots.forEach(shoot => {
          shoot.samples.forEach(pt => add(pt.x, pt.y));
          (shoot.twigs || []).forEach(twig => {
            add(twig.base.x, twig.base.y);
            add(twig.tip.x, twig.tip.y);
          });
        });
        return { minX, minY, maxX, maxY };
      }
    });
    assert.ok(report.ratio >= 0.25 && report.ratio <= 1 / 3, 'twig base is ' + report.ratio + ' of the shoot');
    report.edges.forEach(edge => assert.ok(edge <= 1, 'skeleton edge is off by ' + edge));
    assert.ok(report.slackFull <= 1, 'full attachments ' + report.slackFull);
    assert.ok(report.slackHalf <= 1, 'half attachments ' + report.slackHalf);
    ['minSize', 'maxSize', 'thin', 'thick'].forEach(name => {
      const row = report[name];
      assert.ok(row.slack <= 1, name + ' attachments ' + row.slack);
      assert.strictEqual(row.wood, true, name + ' misses the shoot center');
      assert.strictEqual(row.miss, false, name + ' hits outside the shoot');
      assert.strictEqual(row.twig, true, name + ' misses the twig');
      assert.strictEqual(row.limb, true, name + ' misses the limb base');
      assert.strictEqual(row.short, true, name + ' short flag');
      assert.strictEqual(row.flagSide, true, name + ' flag side');
      assert.strictEqual(row.flagPast, false, name + ' flag past the end');
      assert.strictEqual(row.flagCap, true, name + ' flag cap');
    });
    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.focus();
      input.value = '0.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => window.__ginkgoEditor.shape().style.tree_size === 0.5);
    const clicked = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const model = R.layout(editor.shape(), editor.chapters());
      const shoot = model.shoots.find(row => row.course === 'me132');
      const mid = shoot.samples[4];
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = editor.view();
      const limits = R.STYLE_LIMITS;
      const cases = [
        { tree_size: limits.tree_size[0] },
        { tree_size: limits.tree_size[1] },
        { limb_thickness: limits.limb_thickness[0], shoot_thickness: limits.shoot_thickness[0], twig_thickness: limits.twig_thickness[0], tree_size: 1 },
        { limb_thickness: limits.limb_thickness[1], shoot_thickness: limits.shoot_thickness[1], twig_thickness: limits.twig_thickness[1], tree_size: 1 }
      ];
      return { id: shoot.id, x: rect.left + view.x + mid.x * view.k, y: rect.top + view.y + mid.y * view.k, cases };
    });
    for (const style of clicked.cases) {
      await p.evaluate(next => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      data.leaf_scale = 0.3;
      data.style = Object.assign({}, data.style, next);
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      }, style);
      const point = await p.evaluate(id => {
        const editor = window.__ginkgoEditor;
        const R = window.GinkgoRender;
        const model = R.layout(editor.shape(), editor.chapters());
        const shoot = model.shoots.find(row => row.id === id);
        // Stay far enough from the limb joint that a max-size tree still hits the shoot.
        const along = Math.min(Math.max(shoot.length * 0.2, 24), shoot.length * 0.45);
        const x = shoot.base.x + shoot.dir.x * along;
        const y = shoot.base.y + shoot.dir.y * along;
        const rect = document.getElementById('tree').getBoundingClientRect();
        const view = editor.view();
        return { x: rect.left + view.x + x * view.k, y: rect.top + view.y + y * view.k };
      }, clicked.id);
      await p.mouse.click(point.x, point.y);
      await p.waitForFunction(id => {
        const sel = window.__ginkgoEditor.selected();
        return sel && sel.kind === 'shoot' && sel.id === id;
      }, {}, clicked.id);
      const empty = await p.evaluate(() => {
        const rect = document.getElementById('tree').getBoundingClientRect();
        return { x: rect.left + 8, y: rect.top + 8 };
      });
      await p.mouse.click(empty.x, empty.y);
      await p.waitForFunction(() => window.__ginkgoEditor.selected() === null);
    }
    await p._ctx.close();
  });

  await test('ginkgo editor style round trip includes a legacy file', async () => {
    const p = await openGinkgoEditor();
    const slider = await p.$('#styleTreeSize');
    await slider.focus();
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await p.evaluate(() => ({
      size: window.__ginkgoEditor.shape().style.tree_size,
      view: window.__ginkgoEditor.view()
    }));
    assert.strictEqual(afterKeys.size, 1, 'slider keys edited the tree');
    const panel = await p.$('#proportions');
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const box = await panel.boundingBox();
    const beforeView = afterKeys.view;
    await p.mouse.move(box.x + 12, box.y + 10);
    await p.mouse.wheel({ deltaY: -400 });
    const afterWheel = await p.evaluate(() => window.__ginkgoEditor.view());
    assert.ok(Math.abs(afterWheel.x - beforeView.x) < 1 && Math.abs(afterWheel.y - beforeView.y) < 1 && Math.abs(afterWheel.k - beforeView.k) < 0.01, 'proportions panel moved the camera');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.value = '1.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.click('#btnDownload');
    const exported = JSON.parse(await p.evaluate(() => window.__ginkgoEditor.lastExport));
    assert.strictEqual(exported.style.tree_size, 1.5);
    exported.style.tree_size = 0.8;
    const roundFile = '/tmp/ginkgo-style-round.json';
    fs.writeFileSync(roundFile, JSON.stringify(exported));
    await (await p.$('#fileJson')).uploadFile(roundFile);
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '0.80');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 0.8);

    const legacy = JSON.parse(JSON.stringify(exported));
    delete legacy.style;
    const clamped = JSON.parse(JSON.stringify(exported));
    clamped.style.tree_size = 99;
    const low = JSON.parse(JSON.stringify(exported));
    low.style.tree_size = 0;
    const loaded = await p.evaluate((legacyText, highText, lowText) => {
      const editor = window.__ginkgoEditor;
      const legacyOk = editor.finishLoad(editor.beginLoad(), legacyText);
      const legacyStyle = editor.shape().style;
      const legacyLabel = document.getElementById('styleTreeSizeValue').textContent;
      const highOk = editor.finishLoad(editor.beginLoad(), highText);
      const high = editor.shape().style.tree_size;
      const highLabel = document.getElementById('styleTreeSizeValue').textContent;
      const lowOk = editor.finishLoad(editor.beginLoad(), lowText);
      return {
        legacyOk,
        legacyStyle,
        legacyLabel,
        highOk,
        high,
        highLabel,
        lowOk,
        low: editor.shape().style.tree_size,
        lowLabel: document.getElementById('styleTreeSizeValue').textContent
      };
    }, JSON.stringify(legacy), JSON.stringify(clamped), JSON.stringify(low));
    assert.strictEqual(loaded.legacyOk, true);
    assert.strictEqual(loaded.legacyStyle.tree_size, 1);
    assert.strictEqual(loaded.legacyStyle.twig_spacing, 1);
    assert.strictEqual(loaded.legacyStyle.twig_length, 1.25);
    assert.strictEqual(loaded.legacyLabel, '1.00');
    assert.strictEqual(loaded.highOk, true);
    assert.strictEqual(loaded.high, 2.5);
    assert.strictEqual(loaded.highLabel, '2.50');
    assert.strictEqual(loaded.lowOk, true);
    assert.strictEqual(loaded.low, 0.1);
    assert.strictEqual(loaded.lowLabel, '0.10');

    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.value = '1.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.click('#btnResetProportions');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.evaluate(() => { window.confirm = () => true; });
    await p.click('#btnReset');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    const gens = await p.evaluate(() => [window.__ginkgoEditor.beginLoad(), window.__ginkgoEditor.beginLoad()]);
    const stale = JSON.parse(JSON.stringify(exported));
    stale.style.tree_size = 0.5;
    const fresh = JSON.parse(JSON.stringify(exported));
    fresh.style.tree_size = 1.25;
    const raced = await p.evaluate((g1, g2, oldText, newText) => ({
      ignored: window.__ginkgoEditor.finishLoad(g1, oldText),
      applied: window.__ginkgoEditor.finishLoad(g2, newText),
      size: window.__ginkgoEditor.shape().style.tree_size,
      label: document.getElementById('styleTreeSizeValue').textContent
    }), gens[0], gens[1], JSON.stringify(stale), JSON.stringify(fresh));
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.size, 1.25);
    assert.strictEqual(raced.label, '1.25');
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.listenerCount), listeners);
    await p._ctx.close();
  });

  await test('ginkgo editor twig spacing stays on the shoot', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const chapters = editor.chapters();
      const base = editor.shape();
      const place = spacing => {
        const shape = JSON.parse(JSON.stringify(base));
        shape.style.twig_spacing = spacing;
        const model = R.layout(shape, chapters);
        let worst = 0;
        const rows = model.shoots.map(shoot => {
          const pos = (shoot.twigs || []).map(twig => {
            const gap = R.distToChain(twig.base.x, twig.base.y, shoot.samples);
            if (gap > worst) worst = gap;
            return (twig.base.x - shoot.base.x) * shoot.dir.x + (twig.base.y - shoot.base.y) * shoot.dir.y;
          });
          const span = pos.length ? Math.max(...pos) - Math.min(...pos) : 0;
          return { course: shoot.course, length: shoot.length, span, pos };
        });
        return { worst, rows };
      };
      const tight = place(0);
      const classic = place(1);
      const full = place(2);
      const course = 'cs61a';
      const pick = rows => rows.rows.find(row => row.course === course);
      return {
        worst: Math.max(tight.worst, classic.worst, full.worst),
        tight: pick(tight),
        classic: pick(classic),
        full: pick(full)
      };
    });
    assert.ok(report.worst <= 1, 'twig left its shoot by ' + report.worst);
    assert.notDeepStrictEqual(report.tight.pos, report.classic.pos);
    assert.notDeepStrictEqual(report.full.pos, report.classic.pos);
    assert.ok(report.tight.span < report.classic.span, 'tight span ' + report.tight.span + ' classic ' + report.classic.span);
    assert.ok(report.full.span > report.classic.span, 'full span ' + report.full.span + ' classic ' + report.classic.span);
    assert.ok(report.full.span > report.full.length * 0.7, 'full span ' + report.full.span + ' of ' + report.full.length);
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigSpacing');
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTwigSpacingValue').textContent === '2.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_spacing), 2);
    await p._ctx.close();
  });

  await test('ginkgo editor twig length scales hits and keeps legacy settings', async () => {
    const p = await openGinkgoEditor();
    const initial = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const shape = editor.shape();
      const model = R.layout(shape, editor.chapters());
      const twig = model.shoots.find(row => (row.twigs || []).length).twigs[0];
      const nominal = twig.length / twig.jitterLength;
      const cms = [...document.querySelectorAll('#proportions .cm')].map(el => el.textContent);
      const camera = getComputedStyle(document.getElementById('camera'));
      return {
        twig: shape.style.twig_length,
        shown: document.getElementById('styleTwigLengthValue').textContent,
        nominal,
        base: R.METRICS.twigLength,
        treeCm: document.getElementById('styleTreeSizeCm').textContent,
        twigCm: document.getElementById('styleTwigLengthCm').textContent,
        leafCm: document.getElementById('leafScaleCm').textContent,
        expectedTree: R.formatCentimeters(R.controlUnits('tree_size', shape.style, shape.trunk)),
        expectedTwig: R.formatCentimeters(R.controlUnits('twig_length', shape.style, shape.trunk)),
        expectedLeaf: R.formatCentimeters(R.leafUnits(shape.leaf_scale)),
        cms,
        leafInside: !!document.querySelector('#proportions .leaf-size'),
        leafOutside: !!document.querySelector('header .tools > .leaf-size'),
        transition: camera.transitionDuration,
        z: getComputedStyle(document.querySelector('.proportion-body')).zIndex,
        open: document.getElementById('proportions').open
      };
    });
    assert.ok(initial.twig >= 0.5 && initial.twig <= 2.5, 'seed twig length ' + initial.twig);
    assert.strictEqual(initial.shown, initial.twig.toFixed(2));
    assert.ok(initial.nominal > initial.base * 1.2, 'nominal twig ' + initial.nominal);
    assert.strictEqual(initial.treeCm, '30 cm');
    assert.strictEqual(initial.treeCm, initial.expectedTree);
    assert.strictEqual(initial.twigCm, initial.expectedTwig);
    assert.strictEqual(initial.leafCm, initial.expectedLeaf);
    assert.strictEqual(initial.cms.length, 10);
    initial.cms.forEach(text => assert.ok(/cm$/.test(text), text));
    assert.strictEqual(initial.leafInside, true);
    assert.strictEqual(initial.leafOutside, false);
    assert.strictEqual(initial.open, false);
    assert.ok(initial.transition === '0s' || initial.transition === '0s, 0s', initial.transition);
    assert.strictEqual(initial.z, '3');

    const hidden = await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      const before = window.__ginkgoEditor.view();
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      const view = window.__ginkgoEditor.view();
      return {
        open: document.getElementById('proportions').open,
        twig: window.__ginkgoEditor.shape().style.twig_length,
        label: document.getElementById('styleTwigLengthValue').textContent,
        cm: document.getElementById('styleTwigLengthCm').textContent,
        moved: Math.abs(view.x - before.x) + Math.abs(view.y - before.y) + Math.abs(view.k - before.k)
      };
    });
    assert.strictEqual(hidden.open, false);
    assert.strictEqual(hidden.twig, 2);
    assert.strictEqual(hidden.label, '2.00');
    assert.ok(hidden.moved < 0.01, 'hidden slider moved the camera');

    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const slider = await p.$('#styleTwigLength');
    const sliderBox = await slider.boundingBox();
    const beforeWheel = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    await p.mouse.move(sliderBox.x + sliderBox.width / 2, sliderBox.y + sliderBox.height / 2);
    await p.mouse.wheel({ deltaY: -400 });
    const cmLabel = await p.$('#styleTwigLengthCm');
    const cmBox = await cmLabel.boundingBox();
    await p.mouse.move(cmBox.x + 4, cmBox.y + cmBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(cmBox.x + 12, cmBox.y + cmBox.height / 2, { steps: 3 });
    await p.mouse.up();
    const afterPointer = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    assert.strictEqual(afterPointer.twig, beforeWheel.twig, 'slider wheel or pointer edited the twig');
    assert.ok(Math.abs(afterPointer.view.x - beforeWheel.view.x) < 1 && Math.abs(afterPointer.view.y - beforeWheel.view.y) < 1 && Math.abs(afterPointer.view.k - beforeWheel.view.k) < 0.01, 'slider pointer moved the camera');
    await slider.focus();
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    assert.ok(afterKeys.twig > beforeWheel.twig, 'arrow key did not move the twig slider');
    assert.ok(Math.abs(afterKeys.view.k - beforeWheel.view.k) < 0.01, 'slider keys moved the camera');

    const gaps = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const input = document.getElementById('styleTwigSpacing');
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      const style = editor.shape().style;
      const model = R.layout(editor.shape(), editor.chapters());
      let sum = 0;
      let n = 0;
      model.shoots.forEach(shoot => {
        const count = (shoot.twigs || []).length;
        if (count < 2) return;
        sum += R.twigGapUnits(style, shoot.length, count);
        n += 1;
      });
      const mean = n ? sum / n : 0;
      const linear = R.METRICS.leafGap * style.tree_size * 2;
      const shown = document.getElementById('styleTwigSpacingCm').textContent;
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      return {
        shown,
        measured: R.formatCentimeters(mean),
        linear: R.formatCentimeters(linear)
      };
    });
    assert.strictEqual(gaps.shown, gaps.measured);
    assert.notStrictEqual(gaps.shown, gaps.linear);

    const longHit = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      document.getElementById('proportions').open = false;
      const data = editor.shape();
      data.style.twig_length = R.STYLE_LIMITS.twig_length[1];
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const model = R.layout(editor.shape(), editor.chapters());
      const bounds = model.bounds;
      let chosen = null;
      model.shoots.forEach(shoot => {
        (shoot.twigs || []).forEach(twig => {
          if (chosen) return;
          const x = twig.base.x + (twig.tip.x - twig.base.x) * 0.35;
          const y = twig.base.y + (twig.tip.y - twig.base.y) * 0.35;
          if (!R.chainCover(x, y, twig.samples, twig.widthAt, 0).hit) return;
          const leafHit = (twig.leaves || []).some(leaf => R.leafContains(leaf, x, y, 'green', 1));
          if (leafHit) return;
          chosen = { shootId: shoot.id, x, y, len: twig.length };
        });
      });
      const box = document.querySelector('[data-twig]');
      const glow = Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'));
      return {
        chosen,
        glow,
        span: bounds.maxX - bounds.minX + (bounds.maxY - bounds.minY),
        cull: box ? Number(box.getAttribute('data-x1')) - Number(box.getAttribute('data-x0')) : 0
      };
    });
    assert.ok(longHit.chosen, 'no clear point on a long twig');
    await p.mouse.move(0, 0);
    const zoomed = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, longHit.chosen);
    await p.mouse.move(zoomed.x, zoomed.y);
    for (let i = 0; i < 6; i++) await p.mouse.wheel({ deltaY: -250 });
    const longClient = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k, k: view.k };
    }, longHit.chosen);
    assert.ok(longClient.k > 1, 'zoom did not enlarge the twig');
    await p.mouse.click(longClient.x, longClient.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, longHit.chosen.shootId);
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      input.value = '2.2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.selected().id), longHit.chosen.shootId);

    const scaled = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const data = editor.shape();
      data.style.tree_size = 0.1;
      data.style.twig_length = R.STYLE_LIMITS.twig_length[1];
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const model = R.layout(editor.shape(), editor.chapters());
      const full = R.layout(Object.assign({}, data, { style: Object.assign({}, data.style, { tree_size: 1 }) }), editor.chapters());
      let leafHit = null;
      for (let s = model.shoots.length - 1; s >= 0 && !leafHit; s--) {
        const shoot = model.shoots[s];
        const twigs = shoot.twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !leafHit; t--) {
          const leaves = twigs[t].leaves || [];
          for (let i = leaves.length - 1; i >= 0; i--) {
            const leaf = leaves[i];
            const at = R.leafUserPoint(leaf, 0, -24);
            if (!R.leafContains(leaf, at.x, at.y, 'green', 1)) continue;
            leafHit = { shootId: shoot.id, x: at.x, y: at.y };
            break;
          }
        }
      }
      const shoot = model.shoots.find(row => (row.twigs || []).length);
      const width = shoot.widthAt(0);
      const fullWidth = full.shoots.find(row => row.id === shoot.id).widthAt(0);
      const glow = Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'));
      const box = document.querySelector('[data-twig]');
      const cull = Number(box.getAttribute('data-x1')) - Number(box.getAttribute('data-x0'));
      return {
        leafHit,
        width,
        fullWidth,
        glow,
        cull,
        span: model.bounds.maxX - model.bounds.minX,
        label: document.getElementById('styleTreeSizeValue').textContent,
        cm: document.getElementById('styleTreeSizeCm').textContent
      };
    });
    assert.ok(scaled.leafHit, 'no leaf contains its fan center at tree size 0.1');
    assert.ok(Math.abs(scaled.width - scaled.fullWidth * 0.1) < 0.05, 'hit width ' + scaled.width + ' vs ' + scaled.fullWidth);
    assert.ok(Math.abs(scaled.glow - longHit.glow) < 0.05, 'tree size changed the leaf glow');
    assert.ok(scaled.cull < longHit.cull, 'cull box did not shrink at tree size 0.1');
    assert.ok(scaled.span < longHit.span, 'fit bounds did not shrink');
    assert.strictEqual(scaled.label, '0.10');
    assert.strictEqual(scaled.cm, '3.00 cm');
    const leafClient = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, scaled.leafHit);
    await p.mouse.move(leafClient.x, leafClient.y);
    for (let i = 0; i < 4; i++) await p.mouse.wheel({ deltaY: -250 });
    const leafZoomed = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, scaled.leafHit);
    await p.mouse.click(leafZoomed.x, leafZoomed.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, scaled.leafHit.shootId);

    const kept = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const present = editor.shape();
      present.style.twig_length = 1;
      present.style.tree_size = 0.25;
      const presentOk = editor.finishLoad(editor.beginLoad(), JSON.stringify(present));
      const presentStyle = editor.shape().style;
      const legacy = editor.shape();
      legacy.style.tree_size = 0.2;
      delete legacy.style.twig_length;
      localStorage.setItem('skilltree.ginkgo-editor.v1', JSON.stringify(legacy));
      document.getElementById('proportions').open = false;
      const listeners = editor.listenerCount;
      const boot = document.documentElement.dataset.ginkgoBoot;
      editor.init();
      return { presentOk, presentStyle, listeners, boot };
    });
    assert.strictEqual(kept.presentOk, true);
    assert.strictEqual(kept.presentStyle.twig_length, 1);
    assert.strictEqual(kept.presentStyle.tree_size, 0.25);
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, kept.boot);
    const restored = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      const saved = JSON.parse(localStorage.getItem('skilltree.ginkgo-editor.v1'));
      document.getElementById('proportions').open = true;
      const label = document.getElementById('styleTwigLengthValue').textContent;
      const sizeLabel = document.getElementById('styleTreeSizeValue').textContent;
      document.getElementById('proportions').open = false;
      return {
        twig: shape.style.twig_length,
        size: shape.style.tree_size,
        savedTwig: saved.style.twig_length,
        savedSize: saved.style.tree_size,
        listeners: editor.listenerCount,
        bound: document.getElementById('proportions').dataset.bound,
        label,
        sizeLabel,
        open: document.getElementById('proportions').open
      };
    });
    assert.strictEqual(restored.twig, 1.25);
    assert.strictEqual(restored.size, 0.2);
    assert.strictEqual(restored.savedTwig, 1.25);
    assert.strictEqual(restored.savedSize, 0.2);
    assert.strictEqual(restored.listeners, kept.listeners);
    assert.strictEqual(restored.bound, '1');
    assert.strictEqual(restored.label, '1.25');
    assert.strictEqual(restored.sizeLabel, '0.20');
    assert.strictEqual(restored.open, false);
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      input.value = '1.8';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_length), 1.8);

    const raced = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const gens = [editor.beginLoad(), editor.beginLoad()];
      const stale = editor.shape();
      stale.style.twig_length = 0.5;
      const fresh = JSON.parse(JSON.stringify(stale));
      fresh.style.twig_length = 1.8;
      return {
        ignored: editor.finishLoad(gens[0], JSON.stringify(stale)),
        applied: editor.finishLoad(gens[1], JSON.stringify(fresh)),
        twig: editor.shape().style.twig_length,
        label: document.getElementById('styleTwigLengthValue').textContent,
        bad: editor.finishLoad(editor.beginLoad(), '{')
      };
    });
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.twig, 1.8);
    assert.strictEqual(raced.label, '1.80');
    assert.strictEqual(raced.bad, false);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_length), 1.8);

    const failedSave = await p.evaluate(() => {
      const before = localStorage.getItem('skilltree.ginkgo-editor.v1');
      const proto = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        const input = document.getElementById('styleTwigLength');
        input.value = '2.4';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.blur();
        return {
          twig: window.__ginkgoEditor.shape().style.twig_length,
          status: document.getElementById('status').textContent,
          stored: localStorage.getItem('skilltree.ginkgo-editor.v1') === before
        };
      } finally {
        Storage.prototype.setItem = proto;
      }
    });
    assert.strictEqual(failedSave.twig, 2.4);
    assert.ok(failedSave.status.includes('autosave'), failedSave.status);
    assert.strictEqual(failedSave.stored, true);

    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const phone = await p.evaluate(() => {
      const popup = document.querySelector('.proportion-body');
      const slider = document.getElementById('styleTwigLength');
      slider.scrollIntoView({ block: 'center', inline: 'nearest' });
      const box = popup.getBoundingClientRect();
      const sliderBox = slider.getBoundingClientRect();
      const hit = document.elementFromPoint(sliderBox.left + sliderBox.width / 2, sliderBox.top + sliderBox.height / 2);
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: window.innerWidth,
        height: window.innerHeight,
        z: getComputedStyle(popup).zIndex,
        hit: hit && hit.closest && hit.closest('#proportions') ? 'popup' : '',
        sliderTop: sliderBox.top,
        sliderBottom: sliderBox.bottom
      };
    });
    assert.ok(phone.left >= -1 && phone.right <= phone.width + 1, JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.height + 1, JSON.stringify(phone));
    assert.strictEqual(phone.z, '4');
    assert.strictEqual(phone.hit, 'popup');
    assert.ok(phone.sliderTop >= -1 && phone.sliderBottom <= phone.height + 1, JSON.stringify(phone));
    await p._ctx.close();
  });

}

module.exports = { style };
