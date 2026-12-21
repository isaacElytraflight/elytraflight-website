/**
 * Ginkgo editor: seed tree, shoots, JSON, leaf geometry, slider, and handles.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { editorHelpers } = require('./ginkgo-editor-helpers');

async function editor(ctx) {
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

  await test('ginkgo editor loads the seed tree', async () => {
    const p = await openGinkgoEditor();
    const robots = await p.$eval('meta[name="robots"]', el => el.content);
    assert.match(robots, /noindex/i);
    const home = await p.evaluate(async (url) => (await fetch(url)).text(), BASE_URL);
    assert.ok(!home.includes('tree-editor'), 'the live tree does not link the editor');
    const shape = await p.evaluate(() => window.__ginkgoEditor.shape());
    const courseIds = await p.evaluate(() => window.__ginkgoEditor.courseIds());
    assert.strictEqual(shape.version, 1);
    assert.ok(shape.trunk && shape.trunk.height > 0, 'seed trunk height');
    assert.ok(Array.isArray(shape.limbs) && shape.limbs.length > 0, 'seed limbs');
    assert.ok(shape.limbs.every(limb => limb.id && limb.discipline), 'each limb has an id and a discipline');
    assert.ok(shape.limbs.every(limb => coursesOn(shape, limb.id).length > 0), 'each limb has at least one shoot');
    assert.deepStrictEqual(shape.shoots.map(s => s.course).sort(), courseIds);
    // Fixture values stay independent of the live tree-shape.json export.
    const fixture = {
      version: 1,
      leaf_scale: 8,
      trunk: { height: 360, base_half_width: 30, top_half_width: 10 },
      limbs: [
        { id: 'north', discipline: 'Fixture North', base_t: 0.55, side: 'left', angle: 40, length: 180, bend: -12 },
        { id: 'south', discipline: 'Fixture South', base_t: 0.72, side: 'right', angle: 36, length: 160, bend: 10 }
      ],
      shoots: [
        { id: 'shoot-a', limb: 'north', t: 0.85, angle: 6, length: 60, course: courseIds[0] },
        { id: 'shoot-b', limb: 'south', t: 0.8, angle: -8, length: 55, course: courseIds[1] || courseIds[0] }
      ]
    };
    await loadEditorShape(p, fixture);
    const loaded = await p.evaluate(() => window.__ginkgoEditor.shape());
    assert.strictEqual(loaded.version, fixture.version);
    assert.strictEqual(loaded.trunk.height, fixture.trunk.height);
    assert.deepStrictEqual(loaded.limbs.map(limb => limb.discipline), fixture.limbs.map(limb => limb.discipline));
    assert.deepStrictEqual(coursesOn(loaded, 'north'), [fixture.shoots[0].course]);
    assert.deepStrictEqual(coursesOn(loaded, 'south'), [fixture.shoots[1].course]);
    await loadEditorShape(p, shape);
    const cs61a = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const collections = await (await fetch('../' + manifest.collections.file)).json();
      const byId = {};
      collections.boxes.forEach(box => { byId[box.id] = box; });
      const course = byId.cs61a;
      let skills = 0;
      (course.children || []).forEach(id => {
        const chapter = byId[id];
        if (chapter && chapter.kind === 'chapter') skills += (chapter.skills || []).length;
      });
      const root = document.querySelector('[data-course="cs61a"]');
      return {
        skills,
        chapters: course.children.length,
        leaves: root.querySelectorAll('.leaf').length,
        twigs: root.querySelectorAll('[data-twig]').length,
        hidden: [...root.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length
      };
    });
    assert.strictEqual(cs61a.twigs, cs61a.chapters, 'CS 61A twig per chapter');
    assert.strictEqual(cs61a.leaves, cs61a.skills, 'CS 61A leaf per skill');
    assert.strictEqual(cs61a.hidden, 0, 'fitted view culled a CS 61A leaf');
    assert.strictEqual(await p.$$eval('[data-short="1"]', nodes => nodes.length), 0);
    assert.ok(await p.$$eval('#trunk path', nodes => nodes.length) >= 4);
    assert.ok(await p.$$eval('.star', nodes => nodes.length) >= 40);
    const resting = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const doc = await (await fetch('../' + manifest.skills.file)).json();
      const soon = new Set((doc.skills || []).filter(skill => skill.status === 'coming-soon').map(skill => skill.id));
      const leaves = [...document.querySelectorAll('.leaf')];
      let soonLeaves = 0;
      let soonBuds = 0;
      let playableGreen = 0;
      let playableOther = 0;
      let sparkle = document.querySelectorAll('.sparkle').length;
      leaves.forEach(leaf => {
        const id = leaf.getAttribute('data-skill');
        const state = leaf.getAttribute('data-state');
        const bud = [...leaf.querySelectorAll('use')].some(node => (node.getAttribute('href') || '').includes('ginkgo-bud'));
        if (soon.has(id)) {
          soonLeaves += 1;
          if (state === 'pending' && bud) soonBuds += 1;
        } else if (state === 'green' && !bud) {
          playableGreen += 1;
        } else {
          playableOther += 1;
        }
      });
      const sample = document.querySelector('.leaf[data-skill="function-families"]');
      return {
        leaves: leaves.length,
        soonLeaves,
        soonBuds,
        playableGreen,
        playableOther,
        sparkle,
        sample: sample ? sample.getAttribute('data-state') : ''
      };
    });
    assert.ok(resting.leaves > 100);
    assert.ok(resting.soonLeaves > 0, 'coming-soon leaves ' + resting.soonLeaves);
    assert.strictEqual(resting.soonBuds, resting.soonLeaves, 'coming-soon buds ' + resting.soonBuds + ' of ' + resting.soonLeaves);
    assert.strictEqual(resting.playableOther, 0, 'playable leaves outside green ' + resting.playableOther);
    assert.strictEqual(resting.playableGreen + resting.soonLeaves, resting.leaves);
    assert.strictEqual(resting.sparkle, 0);
    assert.strictEqual(resting.sample, 'pending');

    const corner = await p.evaluate(() => {
      const r = document.getElementById('tree').getBoundingClientRect();
      return { x: r.left + 10, y: r.top + 10 };
    });
    const before = await p.evaluate(() => window.__ginkgoEditor.view());
    await p.mouse.move(corner.x, corner.y);
    await p.mouse.down();
    await p.mouse.move(corner.x + 90, corner.y + 36, { steps: 8 });
    await p.mouse.up();
    const panned = await p.evaluate(() => window.__ginkgoEditor.view());
    assert.ok(Math.abs(panned.x - before.x) > 40, 'pan ' + before.x + ' -> ' + panned.x);

    await p.click('#previewStates');
    await p.waitForFunction(() => document.querySelector('.leaf-gold') && document.querySelector('.leaf-pending'));
    assert.ok(await p.$$eval('.leaf-gold', nodes => nodes.length) > 0);
    assert.ok(await p.$$eval('.leaf-green', nodes => nodes.length) > 0);
    assert.ok(await p.$$eval('.leaf-pending', nodes => nodes.length) > 0);
    const previewSoon = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const doc = await (await fetch('../' + manifest.skills.file)).json();
      const soon = new Set((doc.skills || []).filter(skill => skill.status === 'coming-soon').map(skill => skill.id));
      const counts = { gold: 0, green: 0, pending: 0, leaves: 0 };
      document.querySelectorAll('.leaf').forEach(leaf => {
        if (!soon.has(leaf.getAttribute('data-skill'))) return;
        counts.leaves += 1;
        const state = leaf.getAttribute('data-state');
        if (counts[state] != null) counts[state] += 1;
      });
      return counts;
    });
    assert.strictEqual(previewSoon.leaves, resting.soonLeaves, 'preview hid coming-soon leaves');
    assert.ok(previewSoon.gold > 0 && previewSoon.green > 0 && previewSoon.pending > 0, JSON.stringify(previewSoon));
    assert.strictEqual(await p.$('#ginkgo-open'), null, 'pending leaves still use a dashed outline');
    const buds = await p.evaluate(() => ({
      pending: document.querySelectorAll('.leaf-pending').length,
      bud: [...document.querySelectorAll('.leaf-pending use')].filter(node => (node.getAttribute('href') || '').includes('ginkgo-bud')).length
    }));
    assert.strictEqual(buds.bud, buds.pending, 'pending leaf count ' + buds.pending + ' bud uses ' + buds.bud);

    const shoot = await p.evaluate(() => window.__ginkgoEditor.clientPointForShoot('shoot-cs61a', 0.62));
    await p.mouse.move(shoot.x, shoot.y);
    const zoomedBefore = await p.evaluate(() => window.__ginkgoEditor.view().k);
    for (let i = 0; i < 10; i++) await p.mouse.wheel({ deltaY: -320 });
    const zoomedAfter = await p.evaluate(() => window.__ginkgoEditor.view().k);
    assert.ok(zoomedAfter > zoomedBefore * 1.5, 'zoom ' + zoomedBefore + ' -> ' + zoomedAfter);
    await p.waitForFunction(() => document.querySelector('.sparkle'));
    assert.ok(await p.$$eval('.sparkle', nodes => nodes.length) > 0);
    await p._ctx.close();
  });

  await test('ginkgo editor adds a shoot and assigns its course', async () => {
    const p = await openGinkgoEditor();
    const before = await p.evaluate(() => window.__ginkgoEditor.shape().shoots.length);
    const shoot = await p.evaluate(() => window.__ginkgoEditor.clientPointForShoot('shoot-cs189', 0.55));
    await p.mouse.click(shoot.x, shoot.y);
    await p.waitForFunction(() => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot';
    });
    await p.keyboard.press('Delete');
    await p.waitForFunction(() => window.__ginkgoEditor.unplaced().includes('cs189'));
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().shoots.length), before - 1);
    assert.ok(!(await p.$('[data-shoot][data-course="cs189"]')));

    const limb = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('cs', 0.05));
    await p.mouse.click(limb.x, limb.y);
    await p.waitForFunction(() => /Pick a course/i.test(document.getElementById('armHint').textContent));
    await p.click('button.course[data-course="cs189"]');
    await p.waitForSelector('[data-course="cs189"]');
    const added = await p.evaluate(() => {
      const shape = window.__ginkgoEditor.shape();
      const shoot = shape.shoots.find(s => s.course === 'cs189');
      return {
        count: shape.shoots.filter(s => s.course === 'cs189').length,
        limb: shoot && shoot.limb,
        unplaced: window.__ginkgoEditor.unplaced(),
        short: document.querySelector('[data-course="cs189"]').getAttribute('data-short')
      };
    });
    assert.strictEqual(added.count, 1);
    assert.strictEqual(added.limb, 'cs');
    assert.deepStrictEqual(added.unplaced, []);
    assert.strictEqual(added.short, '1');

    const limbAgain = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('cs', 0.96));
    await p.mouse.click(limbAgain.x, limbAgain.y);
    await p.waitForSelector('#discipline');
    await p.focus('#discipline');
    const typed = await p.$eval('#discipline', el => el.value);
    await p.evaluate(() => {
      const el = document.getElementById('discipline');
      el.setSelectionRange(el.value.length, el.value.length);
    });
    await p.keyboard.press('Backspace');
    const edited = await p.$eval('#discipline', el => el.value);
    assert.strictEqual(edited, typed.slice(0, -1));
    await p.keyboard.down('Control');
    await p.keyboard.press('z');
    await p.keyboard.up('Control');
    const guarded = await p.evaluate(() => ({
      limbs: window.__ginkgoEditor.shape().limbs.length,
      shoots: window.__ginkgoEditor.shape().shoots.filter(s => s.course === 'cs189').length
    }));
    assert.strictEqual(guarded.limbs, 6);
    assert.strictEqual(guarded.shoots, 1);
    await p._ctx.close();
  });

  await test('ginkgo editor JSON export and import round trip', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    await dragLabelBy(p, 'shoot', 's', 24, 0);
    const shootPinned = await editorLabel(p, 'shoot', 's');
    assert.ok(shootPinned, 'course label did not pin');
    const boxes = await p.evaluate(() => {
      function box(kind) {
        const node = document.querySelector('[data-label-kind="' + kind + '"]');
        const rect = node.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
      }
      return { limb: box('limb'), shoot: box('shoot') };
    });
    await dragLabelBy(p, 'limb', 'limb', boxes.shoot.left - boxes.limb.left, boxes.shoot.top - boxes.limb.top);
    const parked = await editorLabel(p, 'limb', 'limb');
    assert.ok(parked, 'parking the limb label did not save');
    const covered = await p.evaluate(() => {
      const limb = document.querySelector('[data-label-kind="limb"]').getBoundingClientRect();
      const shoot = document.querySelector('[data-label-kind="shoot"]').getBoundingClientRect();
      const w = Math.min(limb.right, shoot.right) - Math.max(limb.left, shoot.left);
      const h = Math.min(limb.bottom, shoot.bottom) - Math.max(limb.top, shoot.top);
      return w > 4 && h > 4;
    });
    assert.ok(covered, 'limb label did not land on the course label');
    await dragLabelBy(p, 'shoot', 's', 28, 0);
    const parkedAfter = await editorLabel(p, 'limb', 'limb');
    const shootMoved = await editorLabel(p, 'shoot', 's');
    assert.deepStrictEqual(parkedAfter, parked);
    assert.ok(Math.hypot(shootMoved.x - shootPinned.x, shootMoved.y - shootPinned.y) > 1, 'top label did not drag');
    await dragLabelBy(p, 'shoot', 's', 90, -36);

    await dragLabelBy(p, 'limb', 'limb', 44, 16);
    const first = await editorLabel(p, 'limb', 'limb');
    assert.ok(Math.hypot(first.x - parked.x, first.y - parked.y) > 2, 'second drag did not move the limb label');
    await p.click('#btnDownload');
    const exportedText = await p.evaluate(() => window.__ginkgoEditor.lastExport);
    const exported = JSON.parse(exportedText);
    const want = exported.limbs.find(limb => limb.id === 'limb').label;
    assert.ok(want && want.x === first.x && want.y === first.y);
    assert.ok(exported.shoots.find(shoot => shoot.id === 's').label);
    await dragLabelBy(p, 'limb', 'limb', 32, -12);
    const drifted = await editorLabel(p, 'limb', 'limb');
    assert.ok(Math.abs(drifted.x - want.x) > 1, 'export was taken after the later drag');
    fs.mkdirSync('/tmp/ginkgo-downloads', { recursive: true });
    const roundFile = '/tmp/ginkgo-shape-round.json';
    fs.writeFileSync(roundFile, exportedText);
    const input = await p.$('#fileJson');
    await input.uploadFile(roundFile);
    await p.waitForFunction(expected => {
      const limb = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb');
      return limb && limb.label && limb.label.x === expected;
    }, {}, want.x);
    assert.strictEqual((await editorLabel(p, 'limb', 'limb')).y, want.y);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const reloaded = await editorLabel(p, 'limb', 'limb');
    assert.strictEqual(reloaded.x, want.x);
    assert.strictEqual(reloaded.y, want.y);
    const bootBefore = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, bootBefore);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.listenerCount), listeners);
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), reloaded);

    const origin = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(origin.x, origin.y);
    await p.mouse.down();
    await p.mouse.move(origin.x + 30, origin.y + 8, { steps: 5 });
    const beforeZoom = await editorLabel(p, 'limb', 'limb');
    await p.mouse.wheel({ deltaY: -300 });
    const afterZoom = await editorLabel(p, 'limb', 'limb');
    await p.mouse.up();
    assert.ok(Math.hypot(afterZoom.x - beforeZoom.x, afterZoom.y - beforeZoom.y) > 0.5, 'zoom left the dragged label in place');

    const cancelFrom = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(cancelFrom.x, cancelFrom.y);
    await p.mouse.down();
    await p.mouse.move(cancelFrom.x + 36, cancelFrom.y - 10, { steps: 5 });
    const cancelledAt = await editorLabel(p, 'limb', 'limb');
    await p.evaluate((x, y) => {
      document.getElementById('tree').dispatchEvent(new PointerEvent('pointercancel', {
        bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: y, pointerType: 'mouse'
      }));
    }, cancelFrom.x + 36, cancelFrom.y - 10);
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), cancelledAt);
    await p.mouse.up();

    const lostFrom = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(lostFrom.x, lostFrom.y);
    await p.mouse.down();
    await p.mouse.move(lostFrom.x - 30, lostFrom.y + 12, { steps: 5 });
    const lostAt = await editorLabel(p, 'limb', 'limb');
    await p.evaluate(() => {
      document.getElementById('tree').dispatchEvent(new PointerEvent('lostpointercapture', {
        bubbles: true, pointerId: 1, pointerType: 'mouse'
      }));
    });
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), lostAt);
    await p.mouse.up();

    const edgeFrom = await labelClientPoint(p, 'limb', 'limb');
    const treeBox = await p.evaluate(() => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      return { left: rect.left, top: rect.top };
    });
    await p.mouse.move(edgeFrom.x, edgeFrom.y);
    await p.mouse.down();
    await p.mouse.move(Math.max(1, treeBox.left - 28), Math.max(1, treeBox.top - 18), { steps: 8 });
    await p.mouse.up();
    const outside = await p.evaluate(() => {
      const text = document.querySelector('[data-label-kind="limb"]');
      const box = text.getBoundingClientRect();
      const tree = document.getElementById('tree').getBoundingClientRect();
      const label = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb').label;
      return {
        finite: Number.isFinite(label.x) && Number.isFinite(label.y),
        off: box.bottom < tree.top + 1 || box.right < tree.left + 1
      };
    });
    assert.strictEqual(outside.finite, true);
    assert.strictEqual(outside.off, true, 'label stayed inside the tree');

    const keptOff = await editorLabel(p, 'limb', 'limb');
    fs.writeFileSync('/tmp/ginkgo-shape-bad.json', '{');
    const inputAfter = await p.$('#fileJson');
    await inputAfter.uploadFile('/tmp/ginkgo-shape-bad.json');
    await p.waitForFunction(() => /not valid JSON/i.test(document.getElementById('status').textContent));
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), keptOff);

    const old = JSON.parse(exportedText);
    delete old.limbs.find(limb => limb.id === 'limb').label;
    old.shoots.forEach(shoot => { delete shoot.label; });
    fs.writeFileSync('/tmp/ginkgo-shape-old.json', JSON.stringify(old));
    await inputAfter.uploadFile('/tmp/ginkgo-shape-old.json');
    await p.waitForFunction(() => {
      const limb = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb');
      return limb && !limb.label;
    });
    const automatic = await p.evaluate(() => {
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="limb"]');
      return text.getAttribute('data-label-pin');
    });
    assert.strictEqual(automatic, null);

    const fresh = JSON.parse(exportedText);
    fresh.limbs.find(limb => limb.id === 'limb').base_t = 0.41;
    const stale = JSON.parse(exportedText);
    stale.limbs.find(limb => limb.id === 'limb').base_t = 0.22;
    const gens = await p.evaluate(() => [window.__ginkgoEditor.beginLoad(), window.__ginkgoEditor.beginLoad()]);
    const raced = await p.evaluate((g1, g2, oldText, newText) => ({
      ignored: window.__ginkgoEditor.finishLoad(g1, oldText),
      applied: window.__ginkgoEditor.finishLoad(g2, newText),
      base: window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb').base_t
    }), gens[0], gens[1], JSON.stringify(stale), JSON.stringify(fresh));
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.base, 0.41);
    await p._ctx.close();
  });

  await test('ginkgo editor leaf base sits on a rotated shoot', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = [];
      for (let i = 0; i < 4; i++) {
        chapters.push({ id: 'c' + i, title: 'Chapter ' + i, skills: ['a' + i, 'b' + i, 'd' + i] });
      }
      const shape = {
        version: 1,
        trunk: { height: 500, base_half_width: 40, top_half_width: 14 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.55, side: 'right', angle: 48, length: 280, bend: 24 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 62, length: 160, course: 'demo' }]
      };
      const model = R.layout(shape, { demo: chapters });
      const shoot = model.shoots[0];
      const rows = [];
      shoot.twigs.forEach(twig => {
        const twigBase = R.distToChain(twig.base.x, twig.base.y, shoot.samples);
        twig.leaves.forEach(leaf => {
          const base = R.leafBasePoint(leaf);
          const fan = R.leafFanPoint(leaf);
          const vx = fan.x - base.x;
          const vy = fan.y - base.y;
          rows.push({
            twigBase,
            dist: R.distToChain(base.x, base.y, twig.samples),
            fanDist: R.distToChain(fan.x, fan.y, twig.samples),
            side: vx * leaf.outward.x + vy * leaf.outward.y
          });
        });
      });
      const shortShape = JSON.parse(JSON.stringify(shape));
      shortShape.shoots[0].length = 12;
      const shortModel = R.layout(shortShape, { demo: chapters });
      return {
        dir: shoot.dir,
        rows,
        short: shortModel.shoots[0].short,
        long: shoot.short
      };
    });
    assert.ok(Math.abs(report.dir.x) > 0.25 && Math.abs(report.dir.y) > 0.25, JSON.stringify(report.dir));
    assert.strictEqual(report.rows.length, 12);
    report.rows.forEach(row => {
      assert.ok(row.twigBase <= 1, 'twig base is ' + row.twigBase + ' px off the shoot');
      assert.ok(row.dist <= 1, 'leaf base is ' + row.dist + ' px off the twig');
      assert.ok(row.fanDist > row.dist, 'fan centroid is not farther from the twig than the petiole base');
      assert.ok(row.side > 0, 'fan centroid is not on the outward side of the petiole');
    });
    assert.strictEqual(report.long, false);
    assert.strictEqual(report.short, true);
    await p._ctx.close();
  });

  await test('ginkgo editor leaf size slider scales leaves from the petiole', async () => {
    const p = await openGinkgoEditor();
    const leafBox = () => p.evaluate(() => {
      const leaf = document.querySelector('[data-course="cs61a"] .leaf');
      const box = leaf.getBoundingClientRect();
      const R = window.GinkgoRender;
      const shape = window.__ginkgoEditor.shape();
      const model = R.layout(shape, window.__ginkgoEditor.chapters());
      const shoot = model.shoots.find(row => row.course === 'cs61a');
      const twig = shoot.twigs[0];
      const base = R.leafBasePoint(twig.leaves[0]);
      return {
        width: box.width,
        scale: shape.leaf_scale,
        label: document.getElementById('leafScaleValue').textContent,
        dist: R.distToChain(base.x, base.y, twig.samples),
        view: window.__ginkgoEditor.view(),
        glow: Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'))
      };
    });
    const before = await leafBox();
    assert.ok(before.scale >= 0.3 && before.scale <= 30, 'seed leaf scale ' + before.scale);
    assert.strictEqual(before.label, before.scale.toFixed(2));
    assert.ok(before.dist <= 1, 'seed base is off the twig');
    const target = await p.evaluate(scale => {
      const min = 0.3;
      const max = 30;
      const steps = 1000;
      const want = scale <= 15 ? scale * 2 : scale / 2;
      const t = Math.log(want / min) / Math.log(max / min);
      const pos = Math.round(Math.max(0, Math.min(1, t)) * steps);
      return Math.round(min * Math.pow(max / min, pos / steps) * 100) / 100;
    }, before.scale);
    const grownRatio = target / before.scale;
    const slider = await p.$('#leafScale');
    await slider.focus();
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await leafBox();
    assert.strictEqual(afterKeys.scale, before.scale, 'slider keys edited the tree');
    assert.ok(Math.abs(afterKeys.view.k - before.view.k) < 0.01, 'slider keys moved the camera');
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const sizeLabel = await p.$('#proportions .leaf-size');
    const sizeBox = await sizeLabel.boundingBox();
    await p.mouse.move(sizeBox.x + sizeBox.width / 2, sizeBox.y + sizeBox.height / 2);
    await p.mouse.wheel({ deltaY: -400 });
    await p.mouse.move(sizeBox.x + 4, sizeBox.y + sizeBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(sizeBox.x + 16, sizeBox.y + sizeBox.height / 2, { steps: 4 });
    await p.mouse.up();
    const afterTools = await leafBox();
    assert.strictEqual(afterTools.scale, before.scale, 'toolbar wheel changed the leaf size');
    assert.ok(Math.abs(afterTools.view.x - before.view.x) < 1 && Math.abs(afterTools.view.y - before.view.y) < 1 && Math.abs(afterTools.view.k - before.view.k) < 0.01, 'toolbar pointer moved the camera');
    await setGinkgoLeafScale(p, target);
    const grown = await leafBox();
    assert.strictEqual(grown.scale, target);
    assert.strictEqual(grown.label, target.toFixed(2));
    if (grownRatio > 1) assert.ok(grown.width > before.width * 1.6, 'leaf width ' + before.width + ' -> ' + grown.width);
    else assert.ok(before.width > grown.width * 1.6, 'leaf width ' + before.width + ' -> ' + grown.width);
    assert.ok(grown.dist <= 1, 'scaled base is ' + grown.dist + ' px off the twig');
    assert.ok(Math.abs(grown.glow - before.glow * grownRatio) < 0.05, 'gold glow ' + before.glow + ' -> ' + grown.glow);
    await p.evaluate(() => document.getElementById('leafScale').blur());
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const undone = await leafBox();
    assert.strictEqual(undone.scale, before.scale);
    assert.strictEqual(undone.label, before.label);
    await setGinkgoLeafScale(p, target);
    await p.evaluate(() => { window.confirm = () => true; });
    await p.click('#btnReset');
    await p.waitForFunction(label => document.getElementById('leafScaleValue').textContent === label, {}, before.label);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().leaf_scale), before.scale);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(label => document.getElementById('leafScaleValue').textContent === label, {}, target.toFixed(2));
    const round = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      function load(mutate) {
        const data = editor.shape();
        mutate(data);
        const gen = editor.beginLoad();
        return editor.finishLoad(gen, JSON.stringify(data));
      }
      const high = load(data => { data.leaf_scale = 99; });
      const highScale = editor.shape().leaf_scale;
      const highLabel = document.getElementById('leafScaleValue').textContent;
      const missing = load(data => { delete data.leaf_scale; });
      const missingScale = editor.shape().leaf_scale;
      const bad = load(data => { data.leaf_scale = 'nope'; });
      const badScale = editor.shape().leaf_scale;
      const low = load(data => { data.leaf_scale = 0.1; });
      return {
        high, highScale, highLabel, missing, missingScale, bad, badScale,
        low, lowScale: editor.shape().leaf_scale,
        label: document.getElementById('leafScaleValue').textContent
      };
    });
    assert.strictEqual(round.high, true);
    assert.strictEqual(round.highScale, 30);
    assert.strictEqual(round.highLabel, '30.00');
    assert.strictEqual(round.missing, true);
    assert.strictEqual(round.missingScale, 1);
    assert.strictEqual(round.bad, true);
    assert.strictEqual(round.badScale, 1);
    assert.strictEqual(round.low, true);
    assert.strictEqual(round.lowScale, 0.3);
    assert.strictEqual(round.label, '0.30');
    await p._ctx.close();
  });

  await test('ginkgo editor handle drag wins over a label', async () => {
    const p = await openGinkgoEditor();
    const limb = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('pure-math', 0.5));
    await p.mouse.click(limb.x, limb.y);
    await p.waitForFunction(() => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'limb' && sel.id === 'pure-math';
    });
    const before = await p.evaluate(() => {
      const h = window.__ginkgoEditor.clientPointForHandle('limb', 'pure-math', 'tip');
      const labels = [...document.querySelectorAll('.tree-label')];
      const hit = labels.find(node => {
        const r = node.getBoundingClientRect();
        return h.x >= r.left && h.x <= r.right && h.y >= r.top && h.y <= r.bottom;
      });
      const limb = window.__ginkgoEditor.shape().limbs.find(l => l.id === 'pure-math');
      return {
        h,
        label: hit ? hit.textContent : '',
        pointer: hit ? getComputedStyle(hit).pointerEvents : 'none',
        length: limb.length,
        angle: limb.angle,
        view: window.__ginkgoEditor.view()
      };
    });
    assert.strictEqual(before.pointer, 'none');
    await p.mouse.move(before.h.x, before.h.y);
    await p.mouse.down();
    await p.mouse.move(before.h.x + 48, before.h.y + 22, { steps: 8 });
    await p.mouse.up();
    const after = await p.evaluate(() => {
      const limb = window.__ginkgoEditor.shape().limbs.find(l => l.id === 'pure-math');
      return { length: limb.length, angle: limb.angle, view: window.__ginkgoEditor.view() };
    });
    assert.ok(Math.abs(after.length - before.length) > 2 || Math.abs(after.angle - before.angle) > 2, 'handle did not move');
    assert.ok(Math.abs(after.view.x - before.view.x) < 1 && Math.abs(after.view.y - before.view.y) < 1, 'camera panned instead of the handle');
    await p._ctx.close();
  });

  await test('ginkgo editor university picker autosaves a sparse override', async () => {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    p._ctx = ctx;
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    const shape = smallGinkgoShape();
    const override = {
      version: 1,
      shoots: { s: { t: 0.55, length: 110 } }
    };
    await p.evaluateOnNewDocument((base, over) => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, init) {
        const name = String(url);
        if (name.indexOf('tree-shape.berkeley.json') !== -1) {
          return Promise.resolve(new Response(JSON.stringify(over), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        }
        if (/tree-shape\.json(?:\?|$)/.test(name) && name.indexOf('tree-shape.') === name.lastIndexOf('tree-shape.')) {
          return Promise.resolve(new Response(JSON.stringify(base), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        }
        return orig(url, init);
      };
    }, shape, override);
    await p.goto(BASE_URL + 'tree-editor/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    const picker = await p.evaluate(() => {
      const sel = document.getElementById('editorUniversity');
      return {
        value: sel && sel.value,
        options: sel ? [...sel.options].map(opt => opt.textContent) : []
      };
    });
    assert.strictEqual(picker.value, '');
    assert.ok(picker.options.includes('Base (generic)'), JSON.stringify(picker));
    assert.ok(picker.options.includes('Berkeley'), JSON.stringify(picker));

    await loadEditorShape(p, shape);
    await p.select('#editorUniversity', 'Berkeley');
    await p.waitForFunction(() => window.__ginkgoEditor.university() === 'Berkeley' && window.__ginkgoEditor.shape().shoots[0].t === 0.55);
    const universityShape = await p.evaluate(() => window.__ginkgoEditor.shape());
    assert.strictEqual(universityShape.shoots[0].length, 110);
    const keys = await p.evaluate(() => ({
      base: localStorage.getItem('skilltree.ginkgo-editor.v1'),
      uni: localStorage.getItem('skilltree.ginkgo-editor.v1.berkeley'),
      key: window.__ginkgoEditor.storageKey()
    }));
    assert.ok(keys.base, 'base autosave stays in the original key');
    assert.ok(keys.uni, 'university autosave uses the slug key');
    assert.strictEqual(keys.key, 'skilltree.ginkgo-editor.v1.berkeley');
    const savedUni = JSON.parse(keys.uni);
    assert.ok(!savedUni.trunk, 'university autosave stores a sparse override');

    await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const next = editor.shape();
      next.shoots[0].angle = 22;
      editor.finishLoad(editor.beginLoad(), JSON.stringify(next));
    });
    await p.click('#btnDownload');
    const exported = JSON.parse(await p.evaluate(() => window.__ginkgoEditor.lastExport));
    assert.ok(!exported.trunk, 'university download is a sparse diff');
    assert.ok(exported.shoots && exported.shoots.s, JSON.stringify(exported));

    const round = {
      version: 1,
      shoots: { s: { t: 0.33, length: 95, angle: 12 } },
      addShoots: [{ id: 's2', limb: 'limb', t: 0.4, angle: 8, length: 60, course: 'ee105-ucb' }]
    };
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, round);
    assert.strictEqual(ok, true);
    const loaded = await p.evaluate(() => window.__ginkgoEditor.shape());
    assert.strictEqual(loaded.shoots.find(shoot => shoot.id === 's').t, 0.33);
    assert.ok(loaded.shoots.find(shoot => shoot.id === 's2'));

    await p.select('#editorUniversity', '');
    await p.waitForFunction(() => window.__ginkgoEditor.university() === '');
    const baseAgain = await p.evaluate(() => window.__ginkgoEditor.shape());
    assert.strictEqual(baseAgain.shoots[0].t, 0.9, 'switching back restores the base tree');

    await p.select('#editorUniversity', 'Berkeley');
    await p.waitForFunction(() => window.__ginkgoEditor.university() === 'Berkeley');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.university()), 'Berkeley');
    await p._ctx.close();
  });

  await test('ginkgo editor university switch wins over a late override fetch', async () => {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    p._ctx = ctx;
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    const shape = smallGinkgoShape();
    await p.evaluateOnNewDocument(base => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, init) {
        const name = String(url);
        if (name.indexOf('tree-shape.berkeley.json') !== -1) {
          return new Promise(resolve => setTimeout(resolve, 700)).then(() => Promise.resolve(new Response(JSON.stringify({
            version: 1,
            shoots: { s: { t: 0.55, length: 110 } }
          }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
        }
        if (/tree-shape\.json(?:\?|$)/.test(name) && name.indexOf('tree-shape.') === name.lastIndexOf('tree-shape.')) {
          return Promise.resolve(new Response(JSON.stringify(base), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        }
        return orig(url, init);
      };
    }, shape);
    await p.goto(BASE_URL + 'tree-editor/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    await p.select('#editorUniversity', 'Berkeley');
    await p.select('#editorUniversity', '');
    await p.waitForFunction(() => window.__ginkgoEditor.university() === '');
    await new Promise(resolve => setTimeout(resolve, 900));
    const latest = await p.evaluate(() => ({
      university: window.__ginkgoEditor.university(),
      t: window.__ginkgoEditor.shape().shoots[0].t,
      key: window.__ginkgoEditor.storageKey()
    }));
    assert.strictEqual(latest.university, '');
    assert.strictEqual(latest.t, 0.9);
    assert.strictEqual(latest.key, 'skilltree.ginkgo-editor.v1');
    assert.strictEqual(await p.evaluate(() => document.documentElement.dataset.ginkgoReady), '1');
    await p._ctx.close();
  });

  await test('ginkgo editor coalesces slider and wheel paints without changing the export', async () => {
    const p = await openGinkgoEditor();
    const burst = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const input = document.getElementById('leafScale');
      const beforePaint = editor.paintCount;
      const beforeJson = JSON.stringify(editor.shape());
      for (let i = 0; i < 25; i++) {
        input.value = String(200 + i * 20);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const midPaint = editor.paintCount;
      const midJson = JSON.stringify(editor.shape());
      editor.flushFrame();
      const flushed = editor.paintCount;
      const flushedJson = JSON.stringify(editor.shape());
      return { beforePaint: beforePaint, midPaint: midPaint, flushed: flushed, same: midJson === flushedJson, changed: midJson !== beforeJson, scale: editor.shape().leaf_scale };
    });
    assert.strictEqual(burst.midPaint, burst.beforePaint + 1, 'slider input painted every event');
    assert.strictEqual(burst.flushed, burst.beforePaint + 2);
    assert.strictEqual(burst.same, true);
    assert.strictEqual(burst.changed, true);
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 20)));
    const second = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const input = document.getElementById('leafScale');
      const before = editor.paintCount;
      const scale = editor.shape().leaf_scale;
      for (let i = 0; i < 10; i++) {
        input.value = String(100 + i * 15);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const mid = editor.paintCount;
      editor.flushFrame();
      return { mid: mid - before, flushed: editor.paintCount - before, scale: editor.shape().leaf_scale, same: editor.shape().leaf_scale !== scale };
    });
    assert.strictEqual(second.mid, 1, 'a second slider burst did not coalesce');
    assert.strictEqual(second.flushed, 2);
    assert.strictEqual(second.same, true);
    const hidden = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const input = document.getElementById('leafScale');
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
      const before = editor.paintCount;
      try {
        for (let i = 0; i < 8; i++) {
          input.value = String(50 + i);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return { paints: editor.paintCount - before };
      } finally {
        delete document.hidden;
      }
    });
    assert.strictEqual(hidden.paints, 8, 'a hidden document deferred slider paints');
    const wheel = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const svg = document.getElementById('tree');
      const before = editor.paintCount;
      const view = editor.view();
      const rect = svg.getBoundingClientRect();
      for (let i = 0; i < 20; i++) {
        svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: rect.left + 40, clientY: rect.top + 40, deltaY: -20 }));
      }
      const mid = editor.paintCount;
      const midView = editor.view();
      editor.flushFrame();
      const cam = document.getElementById('camera').getAttribute('transform');
      const after = editor.view();
      return {
        paints: mid - before,
        moved: Math.abs(midView.k - view.k) > 0.001,
        cam: cam,
        want: 'translate(' + after.x + ' ' + after.y + ') scale(' + after.k + ')',
        json: JSON.stringify(editor.shape())
      };
    });
    assert.ok(wheel.paints <= 1, 'wheel events repainted the tree each time: ' + wheel.paints);
    assert.strictEqual(wheel.moved, true);
    assert.strictEqual(wheel.cam, wheel.want);
    const again = await p.evaluate(() => JSON.stringify(window.__ginkgoEditor.shape()));
    assert.strictEqual(again, wheel.json);
    await p._ctx.close();
  });

}

module.exports = { editor };
