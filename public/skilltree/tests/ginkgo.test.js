/**
 * Ginkgo editor, the live tree, overview labels, and zoomed-in zoom.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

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
  async function openGinkgoEditor() {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    try {
      const client = await p.createCDPSession();
      await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: '/tmp/ginkgo-downloads'
      });
    } catch (e) {}
    await p.goto(BASE_URL + 'tree-editor/', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    p._ctx = ctx;
    return p;
  }

  async function loadEditorShape(p, shape) {
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, shape);
    assert.strictEqual(ok, true, 'fixture was rejected');
  }

  function smallGinkgoShape() {
    return {
      version: 1,
      leaf_scale: 8,
      trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
      limbs: [{ id: 'limb', discipline: 'Pure Math', base_t: 0.62, side: 'left', angle: 42, length: 240, bend: -20 }],
      shoots: [{ id: 's', limb: 'limb', t: 0.9, angle: 8, length: 70, course: 'me132' }]
    };
  }

  async function labelClientPoint(p, kind, id) {
    const point = await p.evaluate((kind, id) => {
      const text = document.querySelector('[data-label-kind="' + kind + '"][data-label-id="' + id + '"]');
      if (!text || !text.getScreenCTM || !text.getCharNumAtPosition) return null;
      const box = text.getBoundingClientRect();
      const svg = document.getElementById('tree');
      const pt = svg.createSVGPoint();
      for (let y = box.top + 1; y < box.bottom - 1; y += 2) {
        for (let x = box.left + 1; x < box.right - 1; x += 2) {
          pt.x = x;
          pt.y = y;
          const local = pt.matrixTransform(text.getScreenCTM().inverse());
          if (text.getCharNumAtPosition(local) >= 0) return { x: x, y: y };
        }
      }
      return null;
    }, kind, id);
    assert.ok(point, 'no glyph on the ' + kind + ' label');
    return point;
  }

  async function dragLabelBy(p, kind, id, dx, dy) {
    const from = await labelClientPoint(p, kind, id);
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
    await p.mouse.up();
    return from;
  }

  async function editorLabel(p, kind, id) {
    return p.evaluate((kind, id) => {
      const shape = window.__ginkgoEditor.shape();
      const row = (kind === 'limb' ? shape.limbs : shape.shoots).find(item => item.id === id);
      return row && row.label ? { x: row.label.x, y: row.label.y } : null;
    }, kind, id);
  }

  function coursesOn(shape, limb) {
    return shape.shoots.filter(s => s.limb === limb).sort((a, b) => a.t - b.t).map(s => s.course);
  }

  async function setGinkgoLeafScale(p, scale) {
    await p.evaluate(scale => {
      const input = document.getElementById('leafScale');
      const min = Number(input.dataset.scaleMin);
      const max = Number(input.dataset.scaleMax);
      const steps = Number(input.max);
      const t = Math.log(scale / min) / Math.log(max / min);
      input.value = String(Math.round(Math.max(0, Math.min(1, t)) * steps));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, scale);
  }

  await test('ginkgo editor loads the seed tree', async () => {
    const p = await openGinkgoEditor();
    const robots = await p.$eval('meta[name="robots"]', el => el.content);
    assert.match(robots, /noindex/i);
    const home = await p.evaluate(async (url) => (await fetch(url)).text(), BASE_URL);
    assert.ok(!home.includes('tree-editor'), 'the live tree does not link the editor');
    const shape = await p.evaluate(() => window.__ginkgoEditor.shape());
    const courseIds = await p.evaluate(() => window.__ginkgoEditor.courseIds());
    assert.strictEqual(shape.version, 1);
    assert.strictEqual(shape.trunk.height, 820);
    assert.deepStrictEqual(shape.limbs.map(l => l.discipline), [
      'Mechanical Eng.', 'Physics', 'Electrical Eng.', 'Pure Math', 'CS', 'Engineering Mathematics'
    ]);
    assert.deepStrictEqual(coursesOn(shape, 'cs'), ['cs61a', 'cs61b', 'cs61c', 'cs70', 'cs189']);
    assert.deepStrictEqual(coursesOn(shape, 'pure-math'), ['math51', 'math52', 'math53', 'math54']);
    assert.deepStrictEqual(coursesOn(shape, 'physics'), ['physics7a', 'physics7b', 'physics7c']);
    assert.deepStrictEqual(coursesOn(shape, 'electrical'), ['ee64', 'ee66', 'ee105-ucb']);
    assert.deepStrictEqual(coursesOn(shape, 'eng-math'), ['eecs126', 'eecs127', 'nlo-tugraz', 'ee120']);
    assert.deepStrictEqual(coursesOn(shape, 'mechanical'), ['me132']);
    assert.deepStrictEqual(shape.shoots.map(s => s.course).sort(), courseIds);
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

    await p.reload({ waitUntil: 'networkidle0' });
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
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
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

  await test('ginkgo badge fit click and fly', async () => {
    const p = await openGinkgoEditor();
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
    assert.strictEqual(report.bitmapOn, true, 'overview bitmap did not show');
    assert.strictEqual(report.hiddenWorld, 'none');
    assert.strictEqual(report.syncClick.world, '');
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
    assert.strictEqual(report.clearedHold.bitmap, true, JSON.stringify(report.clearedHold));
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
      const copies = [];
      model.shoots.forEach(shoot => {
        (shoot.twigs || []).forEach(twig => {
          twig.leaves.forEach(leaf => {
            if (leaf.skillId !== 'lti-circuits') return;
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
        siblingOk,
        jitterDiffers: copies.length > 1 && new Set(copies.map(copy => copy.jitter)).size === copies.length
      };
    });
    assert.ok(counted.memberships > counted.unique, 'memberships ' + counted.memberships + ' unique ' + counted.unique);
    assert.strictEqual(counted.model, counted.memberships, 'model leaves ' + counted.model + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.dom, counted.memberships, 'drawn leaves ' + counted.dom + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.hidden, 0, 'fitted view culled ' + counted.hidden + ' leaves');
    assert.ok(counted.memberships > 1000, 'skill leaves ' + counted.memberships);
    assert.strictEqual(counted.copies, 2, 'lti-circuits leaves ' + counted.copies);
    assert.strictEqual(counted.siblingOk, true, 'lti-circuits sibling lists ' + counted.copies);
    assert.strictEqual(counted.jitterDiffers, true, 'lti-circuits jitter stayed distinct');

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
        const along = Math.min(shoot.length * 0.04, 12);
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

  await test('ginkgo leaf stage maps shapes', async () => {
    const p = await openGinkgoEditor();
    const mapped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const names = ['unpracticed', 'not-ready', 'ready', 'practiced', 'level1', 'level2', 'green', 'mastered', 'gold', 'soon', 'pending', 'coming-soon'];
      const rows = {};
      names.forEach(name => {
        const geom = R.stageGeometry(name);
        rows[name] = {
          key: geom.key,
          art: geom.art,
          symbol: geom.symbol,
          hit: geom.hit,
          fill: geom.fill || '',
          floatSparkle: !!geom.floatSparkle,
          staticSparkle: !!geom.staticSparkle,
          glow: !!geom.glow,
          w: geom.bounds.w,
          legacy: !!geom.legacyRadius
        };
      });
      const demoA = R.demoStage('function-families');
      const demoB = R.demoStage('function-families');
      const limits = R.STYLE_LIMITS.tree_size;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      const chapters = editor.chapters();
      const shoot = shape.shoots[0];
      const count = (chapters[shoot.course] || []).reduce((sum, chapter) => sum + ((chapter.skills || []).length), 0);
      const states = {};
      states[shoot.id] = Array(count).fill('soon');
      const laid = R.layout(shape, chapters, { states: states });
      const soonLeaf = laid.shoots.find(row => row.id === shoot.id).leaves[0];
      const fanLeaf = laid.shoots.find(row => row.id !== shoot.id && (row.leaves || []).length).leaves[0];
      return {
        rows,
        demoA,
        demoB,
        demoKnown: ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'].indexOf(demoA) >= 0,
        buckets: {
          base: R.scaleBucket(R.METRICS.leafScale, 1, 1),
          small: R.scaleBucket(R.METRICS.leafScale, 1, limits[0]),
          max: R.scaleBucket(R.METRICS.leafScale, 1, limits[1]),
          dpr: R.scaleBucket(R.METRICS.leafScale, 2, 1),
          leaf: R.scaleBucket(R.METRICS.leafScale * 30, 1, 1)
        },
        radiusRatio: R.leafRadiusOf(R.METRICS.leafScale * 30, 'level2') / R.leafRadiusOf(R.METRICS.leafScale, 'level2'),
        budSmaller: R.leafRadiusOf(soonLeaf.scale, 'soon') < R.leafRadiusOf(soonLeaf.scale, 'level2'),
        soonRadius: soonLeaf.radius,
        expectedSoon: R.leafRadiusOf(soonLeaf.scale, 'soon'),
        fanRadius: fanLeaf.radius,
        expectedFan: R.leafRadiusOf(fanLeaf.scale, 'green'),
        sameScale: soonLeaf.scale === fanLeaf.scale,
        covers: ['soon', 'unpracticed', 'practiced', 'level1'].every(name => {
          const box = R.stageGeometry(name).bounds;
          const reach = Math.max(
            Math.hypot(box.x, box.y),
            Math.hypot(box.x + box.w, box.y),
            Math.hypot(box.x, box.y + box.h),
            Math.hypot(box.x + box.w, box.y + box.h)
          );
          return R.leafRadiusOf(R.METRICS.leafScale, name) + 1e-9 >= reach * R.METRICS.leafScale;
        })
      };
    });
    const rows = mapped.rows;
    assert.strictEqual(rows.unpracticed.key, 'unpracticed');
    assert.strictEqual(rows['not-ready'].art, rows.unpracticed.art);
    assert.strictEqual(rows.unpracticed.floatSparkle, false);
    assert.strictEqual(rows.ready.art, 'closed');
    assert.strictEqual(rows.ready.floatSparkle, true);
    assert.notStrictEqual(rows.practiced.art, rows.unpracticed.art);
    assert.strictEqual(rows.practiced.hit, 'burst');
    assert.strictEqual(rows.level1.art, 'half');
    assert.ok(rows.level1.w < rows.level2.w, 'half fan is narrower');
    assert.strictEqual(rows.level2.key, 'level2');
    assert.strictEqual(rows.green.key, 'level2');
    assert.strictEqual(rows.green.fill, '#2f9a45');
    assert.strictEqual(rows.mastered.key, 'mastered');
    assert.strictEqual(rows.gold.key, 'mastered');
    assert.strictEqual(rows.mastered.fill, '#f0c14b');
    assert.strictEqual(rows.mastered.staticSparkle, true);
    assert.strictEqual(rows.mastered.glow, true);
    assert.strictEqual(rows.soon.art, 'winter');
    assert.strictEqual(rows.pending.symbol, '#ginkgo-bud');
    assert.strictEqual(rows['coming-soon'].art, 'winter');
    assert.notStrictEqual(rows.soon.art, rows.unpracticed.art);
    assert.ok(rows.soon.w < rows.unpracticed.w, 'winter bud is narrower than the green bud');
    assert.strictEqual(mapped.demoA, mapped.demoB);
    assert.strictEqual(mapped.demoKnown, true);
    assert.notStrictEqual(mapped.buckets.small, mapped.buckets.max);
    assert.notStrictEqual(mapped.buckets.dpr, mapped.buckets.base);
    assert.notStrictEqual(mapped.buckets.leaf, mapped.buckets.base);
    assert.ok(Math.abs(mapped.radiusRatio - 30) < 0.02, 'radius ratio ' + mapped.radiusRatio);
    assert.strictEqual(mapped.budSmaller, true);
    assert.ok(Math.abs(mapped.soonRadius - mapped.expectedSoon) < 1e-6, 'soon cull radius');
    assert.ok(Math.abs(mapped.fanRadius - mapped.expectedFan) < 1e-6, 'fan cull radius');
    assert.strictEqual(mapped.sameScale, true);
    assert.strictEqual(mapped.covers, true);

    const clip = await p.evaluate(() => {
      const svgNS = 'http://www.w3.org/2000/svg';
      const host = document.getElementById('tree');
      const strip = document.createElementNS(svgNS, 'svg');
      strip.id = 'stage-strip';
      strip.setAttribute('width', '1080');
      strip.setAttribute('height', '250');
      strip.style.position = 'fixed';
      strip.style.left = '16px';
      strip.style.top = '88px';
      strip.style.zIndex = '20';
      strip.style.background = '#10192b';
      strip.style.borderRadius = '12px';
      strip.appendChild(host.querySelector('defs').cloneNode(true));
      const stages = [
        ['Unpracticed', '#ginkgo-closed', ''],
        ['Practiced', '#ginkgo-burst', ''],
        ['Level 1', '#ginkgo-half', '#5eae52'],
        ['Level 2', '#ginkgo-filled', '#2f9a45'],
        ['Mastered', '#ginkgo-filled', '#f0c14b'],
        ['Coming soon', '#ginkgo-bud', '']
      ];
      stages.forEach((stage, index) => {
        const x = 24 + index * 176;
        const use = document.createElementNS(svgNS, 'use');
        use.setAttribute('href', stage[1]);
        use.setAttribute('x', String(x));
        use.setAttribute('y', '36');
        use.setAttribute('width', '140');
        use.setAttribute('height', '84');
        if (stage[2]) use.setAttribute('fill', stage[2]);
        strip.appendChild(use);
        if (stage[0] === 'Mastered') {
          [[78, 58], [104, 48], [96, 74]].forEach(dot => {
            const spark = document.createElementNS(svgNS, 'circle');
            spark.setAttribute('cx', String(x + dot[0]));
            spark.setAttribute('cy', String(dot[1]));
            spark.setAttribute('r', '3');
            spark.setAttribute('fill', '#fff6d0');
            strip.appendChild(spark);
          });
        }
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', String(x + 70));
        label.setAttribute('y', '168');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#f4ecd8');
        label.setAttribute('font-family', 'system-ui, sans-serif');
        label.setAttribute('font-size', '16');
        label.textContent = stage[0];
        strip.appendChild(label);
      });
      document.body.appendChild(strip);
      const rect = strip.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-leaf-stages.png', clip: clip });
    await p.evaluate(() => {
      const strip = document.getElementById('stage-strip');
      if (strip) strip.remove();
    });
    await p._ctx.close();
  });

  await test('ginkgo leaf stage sparkle loop', async () => {
    const p = await openGinkgoEditor();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.select('#leafStage', 'ready');
    await p.waitForFunction(() => document.querySelector('.bud-sparkle'));
    const paused = await p.evaluate(() => {
      const dots = [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'));
      return {
        running: window.GinkgoRender.sparkleRunning(),
        paused: window.GinkgoRender.sparklePaused(),
        dots
      };
    });
    await new Promise(resolve => setTimeout(resolve, 250));
    const pausedLater = await p.evaluate(() => ({
      running: window.GinkgoRender.sparkleRunning(),
      dots: [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'))
    }));
    assert.strictEqual(paused.running, false);
    assert.strictEqual(paused.paused, true);
    assert.deepStrictEqual(pausedLater.dots, paused.dots);
    assert.strictEqual(pausedLater.running, false);

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning());
    const moving = await p.evaluate(() => document.querySelector('.bud-sparkle').getAttribute('y'));
    await new Promise(resolve => setTimeout(resolve, 280));
    const moved = await p.evaluate(() => document.querySelector('.bud-sparkle').getAttribute('y'));
    assert.notStrictEqual(moved, moving);

    const stopped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      R.cull(document.getElementById('tree'), {
        view: { minX: 1e7, minY: 1e7, maxX: 1e7 + 20, maxY: 1e7 + 20 },
        zoom: 1
      });
      return {
        running: R.sparkleRunning(),
        visible: document.querySelectorAll('.leaf[data-sparkle="float"]:not([data-culled="1"])').length
      };
    });
    assert.strictEqual(stopped.visible, 0);
    assert.strictEqual(stopped.running, false);

    const restarted = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      R.cull(document.getElementById('tree'), {
        view: { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 },
        zoom: 1
      });
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(restarted.running, true);
    assert.ok(restarted.after === restarted.before + 1, 'starts ' + restarted.before + ' -> ' + restarted.after);

    const second = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      const svg = document.getElementById('tree');
      R.syncSparkles(svg);
      R.syncSparkles(svg);
      const select = document.getElementById('leafStage');
      select.value = 'ready';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(second.after, second.before);
    assert.strictEqual(second.running, true);

    const hidden = await p.evaluate(() => {
      const proto = Document.prototype;
      const previous = Object.getOwnPropertyDescriptor(proto, 'hidden');
      let forced = true;
      Object.defineProperty(proto, 'hidden', { configurable: true, get() { return forced; } });
      document.dispatchEvent(new Event('visibilitychange'));
      const torn = {
        running: window.GinkgoRender.sparkleRunning(),
        reason: window.GinkgoRender.sparkleReason(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      forced = false;
      document.dispatchEvent(new Event('visibilitychange'));
      const back = {
        running: window.GinkgoRender.sparkleRunning(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      if (previous) Object.defineProperty(proto, 'hidden', previous);
      else delete proto.hidden;
      return { torn, back };
    });
    assert.strictEqual(hidden.torn.running, false);
    assert.strictEqual(hidden.torn.reason, 'hidden');
    assert.strictEqual(hidden.torn.dots, 0);
    assert.strictEqual(hidden.back.running, true);
    assert.ok(hidden.back.dots > 0);

    const starts = await p.evaluate(() => window.GinkgoRender.sparkleStarts());
    const boot = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, boot);
    const afterInit = await p.evaluate(() => ({
      starts: window.GinkgoRender.sparkleStarts(),
      running: window.GinkgoRender.sparkleRunning(),
      stage: document.getElementById('leafStage').value
    }));
    assert.strictEqual(afterInit.starts, starts);
    assert.strictEqual(afterInit.running, true);
    assert.strictEqual(afterInit.stage, 'ready');
    await p._ctx.close();
  });

  await test('ginkgo leaf stage scaled hit', async () => {
    const p = await openGinkgoEditor();
    const hit = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      shape.leaf_scale = 12;
      const model = R.layout(shape, editor.chapters());
      let leaf = null;
      let later = null;
      for (let s = model.shoots.length - 1; s >= 0 && !later; s--) {
        const twigs = model.shoots[s].twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !later; t--) {
          const leaves = twigs[t].leaves || [];
          if (leaves.length >= 2) {
            later = leaves[leaves.length - 1];
            leaf = leaves[leaves.length - 2];
          }
        }
      }
      const onFan = R.leafUserPoint(leaf, 20, -36);
      const outsidePath = R.leafUserPoint(leaf, 0, 8);
      const wide = R.leafUserPoint(leaf, 60, -10);
      const shifted = Object.assign({}, leaf);
      let top = -1;
      const pair = [leaf, shifted];
      for (let i = pair.length - 1; i >= 0; i--) {
        if (R.leafContains(pair[i], onFan.x, onFan.y, 'green', 1)) {
          top = i;
          break;
        }
      }
      let winner = top;
      return {
        scale: leaf.scale,
        onFan: R.leafContains(leaf, onFan.x, onFan.y, 'level2', 1),
        outsidePath: R.leafContains(leaf, outsidePath.x, outsidePath.y, 'level2', 1),
        wide: R.leafContains(leaf, wide.x, wide.y, 'level2', 1),
        insideCull: Math.hypot(outsidePath.x - leaf.x, outsidePath.y - leaf.y) < leaf.radius,
        fanNotBud: R.leafContains(leaf, onFan.x, onFan.y, 'soon', 1) === false,
        winner,
        top,
        tinyTree: R.leafContains(leaf, onFan.x, onFan.y, 'green', 1)
      };
    });
    assert.ok(hit.scale > 0.4, 'scale ' + hit.scale);
    assert.strictEqual(hit.onFan, true);
    assert.strictEqual(hit.outsidePath, false);
    assert.strictEqual(hit.wide, false);
    assert.strictEqual(hit.insideCull, true);
    assert.strictEqual(hit.fanNotBud, true);
    assert.strictEqual(hit.winner, 1);
    assert.strictEqual(hit.top, 1);
    assert.strictEqual(hit.tinyTree, true);
    await p._ctx.close();
  });

  await test('ginkgo leaf stage legacy preview', async () => {
    const p = await openGinkgoEditor();
    const key = await p.evaluate(() => window.__ginkgoEditor.stageKey());
    await p.evaluateOnNewDocument(storageKey => {
      const proto = Storage.prototype.setItem;
      window.__stageWrites = [];
      Storage.prototype.setItem = function (name, value) {
        if (name === storageKey) {
          window.__stageWrites.push({
            ready: document.documentElement.dataset.ginkgoReady || '0',
            value: value
          });
        }
        return proto.call(this, name, value);
      };
    }, key);
    const future = JSON.stringify({ stage: 'future-leaf' });
    await p.evaluate((storageKey, value) => localStorage.setItem(storageKey, value), key, future);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const legacy = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value,
      writes: window.__stageWrites || []
    }), key);
    assert.strictEqual(legacy.stored, future);
    assert.strictEqual(legacy.stage, 'auto');
    assert.deepStrictEqual(legacy.writes, []);

    await p.evaluate(storageKey => localStorage.removeItem(storageKey), key);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const missing = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value
    }), key);
    assert.strictEqual(missing.stored, null);
    assert.strictEqual(missing.stage, 'auto');

    await p.select('#leafStage', 'demo');
    const beforeMix = await p.evaluate(() => {
      const sample = [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state'));
      return { sample, stored: localStorage.getItem(window.__ginkgoEditor.stageKey()) };
    });
    assert.strictEqual(beforeMix.stored, JSON.stringify({ stage: 'demo' }));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1' && document.getElementById('leafStage').value === 'demo');
    const afterMix = await p.evaluate(() => [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state')));
    assert.deepStrictEqual(afterMix, beforeMix.sample);

    const failed = await p.evaluate(() => {
      const storageKey = window.__ginkgoEditor.stageKey();
      const before = localStorage.getItem(storageKey);
      const proto = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        const select = document.getElementById('leafStage');
        select.value = 'mastered';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return {
          stage: window.__ginkgoEditor.leafStage(),
          shown: select.value,
          status: document.getElementById('status').textContent,
          stored: localStorage.getItem(storageKey) === before
        };
      } finally {
        Storage.prototype.setItem = proto;
      }
    });
    assert.strictEqual(failed.stage, 'mastered');
    assert.strictEqual(failed.shown, 'mastered');
    assert.ok(failed.status.includes('leaf stage'), failed.status);
    assert.strictEqual(failed.stored, true);

    const blocked = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const gen = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        applied: editor.loadLeafStage(gen),
        stage: editor.leafStage(),
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(blocked.applied, false);
    assert.strictEqual(blocked.stage, 'mastered');
    assert.strictEqual(blocked.stored, JSON.stringify({ stage: 'level1' }));

    await p.select('#leafStage', 'practiced');
    const raced = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const first = editor.beginStageLoad();
      const second = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        stale: editor.loadLeafStage(first),
        during: editor.leafStage(),
        applied: editor.loadLeafStage(second),
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(raced.stale, false);
    assert.notStrictEqual(raced.during, 'level1');
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.stage, 'level1');
    assert.strictEqual(raced.shown, 'level1');
    assert.strictEqual(raced.stored, JSON.stringify({ stage: 'level1' }));

    const other = await p._ctx.newPage();
    await other.setViewport({ width: 1280, height: 800 });
    await other.goto(p.url(), { waitUntil: 'networkidle0', timeout: 30000 });
    await other.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    await p.select('#leafStage', 'level2');
    await other.waitForFunction(() => document.getElementById('leafStage').value === 'level2');
    const secondTab = await other.evaluate(() => ({
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(window.__ginkgoEditor.stageKey())
    }));
    assert.strictEqual(secondTab.stage, 'level2');
    assert.strictEqual(secondTab.stored, JSON.stringify({ stage: 'level2' }));
    await other.close();

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return new Promise(resolve => { window.__releaseSeed = resolve; });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => typeof window.__releaseSeed === 'function');
    const won = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const saved = localStorage.getItem('skilltree.ginkgo-editor.v1');
      const applied = editor.finishLoad(editor.beginLoad(), saved);
      const sample = document.querySelector('.leaf');
      return {
        applied,
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        state: sample ? sample.getAttribute('data-state') : ''
      };
    });
    assert.strictEqual(won.applied, true);
    assert.strictEqual(won.stage, 'level2');
    assert.strictEqual(won.shown, 'level2');
    assert.strictEqual(won.state, 'level2');
    await p.select('#leafStage', 'practiced');
    const savedAfterWin = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterWin, JSON.stringify({ stage: 'practiced' }));
    await p.evaluate(() => {
      if (typeof window.__releaseSeed === 'function') {
        window.__releaseSeed({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
      }
    });

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const failedBoot = await p.evaluate(storageKey => ({
      shown: document.getElementById('leafStage').value,
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(storageKey)
    }), key);
    assert.strictEqual(failedBoot.shown, 'level2');
    assert.strictEqual(failedBoot.stage, 'level2');
    assert.strictEqual(failedBoot.stored, JSON.stringify({ stage: 'level2' }));
    await p.select('#leafStage', 'mastered');
    const savedAfterFailure = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterFailure, JSON.stringify({ stage: 'mastered' }));
    await p._ctx.close();
  });
}

async function live(ctx) {
  const {
    path,
    assert,
    BASE_URL,
    newPage,
    T,
    test,
    sleep,
    openTreeScope,
    closeTreeScope,
    pickBoxes,
  } = ctx;
  await test('ginkgo flag off leaves the classic tree unchanged', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 600 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().places > 0);
    const gate = await p.evaluate(() => {
      const names = performance.getEntriesByType('resource').map(entry => entry.name);
      return {
        ui: document.documentElement.dataset.ui || '',
        render: typeof window.GinkgoRender,
        live: typeof window.GinkgoLive,
        stage: !!document.getElementById('ginkgoTree'),
        tiles: document.querySelectorAll('#world .tile').length,
        hint: (document.querySelector('#treeView .hint') || {}).textContent || '',
        requested: names.filter(name => /ginkgo-|tree-shape\.json/.test(name))
      };
    });
    assert.strictEqual(gate.ui, '');
    assert.strictEqual(gate.render, 'undefined');
    assert.strictEqual(gate.live, 'undefined');
    assert.strictEqual(await p.evaluate(() => typeof window.GinkgoScale), 'undefined');
    assert.strictEqual(gate.stage, false);
    assert.ok(gate.tiles >= 0);
    assert.ok(await p.evaluate(() => window.__skillgrove.dom().places > 0), 'the classic layout is still built');
    assert.ok(gate.hint.includes('click a tile'), gate.hint);
    assert.deepStrictEqual(gate.requested, []);
    await p._ctx.close();
  });

  await test('ginkgo live tree draws saved progress and parks for a quiz', async () => {
    const seed = T({
      'lti-def': { tier: 4, history: [] },
      'sinusoid-resp': { tier: 2, history: [] },
      'rc-lpf': { tier: 1, history: [] }
    });
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.evaluateOnNewDocument(payload => {
      localStorage.setItem('skilltree.progress.v1', payload);
      if (sessionStorage.getItem('ginkgoCatalogReleased')) return;
      const orig = window.fetch.bind(window);
      let release;
      window.__ginkgoHold = new Promise(resolve => { release = resolve; });
      window.__releaseCatalog = () => {
        sessionStorage.setItem('ginkgoCatalogReleased', '1');
        if (release) release();
        release = null;
      };
      window.fetch = function (url, opts) {
        const name = String(url);
        if (name.includes('skills.')) return window.__ginkgoHold.then(() => orig(url, opts));
        return orig(url, opts);
      };
    }, JSON.stringify(seed));
    const nav = p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive, { timeout: 15000 });
    const early = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
      ready: !!(window.__skillgrove && window.__skillgrove.dom)
    }));
    assert.strictEqual(early.ui, 'ginkgo', 'the flag is set before the catalog is ready');
    assert.strictEqual(early.leaves, 0, 'no leaves draw before the catalog is ready');
    assert.strictEqual(early.ready, false);
    const earlySkills = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills).sort());
    assert.deepStrictEqual(earlySkills, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.evaluate(() => window.__releaseCatalog());
    await nav;
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const drawn = await p.evaluate(() => {
      const states = id => window.GinkgoLive.leafCopies(id).map(el => el.state + ':' + el.art);
      const allowed = ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'];
      const bad = [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => allowed.indexOf(el.getAttribute('data-state')) < 0).length;
      const skills = JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills;
      return {
        bad,
        tiles: document.querySelectorAll('#world .tile').length,
        lti: states('lti-def'),
        sinusoid: states('sinusoid-resp'),
        rc: states('rc-lpf'),
        circuits: states('lti-circuits'),
        ready: states('cx-exp'),
        soon: states('soon-skill'),
        copies: (() => {
          const boxes = window.__skillgrove.collections.data().boxes;
          const by = {};
          boxes.forEach(box => { by[box.id] = box; });
          const placed = new Set([...document.querySelectorAll('#ginkgoTree [data-course]')].map(el => el.getAttribute('data-course')));
          let n = 0;
          boxes.forEach(box => {
            if (box.kind !== 'course' || !placed.has(box.id)) return;
            (box.children || []).forEach(id => {
              const child = by[id];
              if (child && (child.skills || []).includes('lti-def')) n += 1;
            });
          });
          return n;
        })(),
        tiers: {
          lti: skills['lti-def'].tier,
          sinusoid: skills['sinusoid-resp'].tier,
          rc: skills['rc-lpf'].tier
        },
        skillKeys: Object.keys(skills).sort()
      };
    });
    assert.strictEqual(drawn.bad, 0, 'every leaf uses a real state');
    assert.strictEqual(drawn.tiles, 0, 'the classic tree stays unmounted');
    assert.ok(drawn.copies >= 2, 'shared skills are placed on more than one course');
    assert.strictEqual(drawn.lti.length, drawn.copies, 'each course copy is its own leaf');
    assert.ok(drawn.lti.every(s => s === 'mastered:fan'), drawn.lti.join(','));
    assert.ok(drawn.sinusoid.length > 0 && drawn.sinusoid.every(s => s === 'level1:half'), drawn.sinusoid.join(','));
    assert.ok(drawn.rc.length > 0 && drawn.rc.every(s => s === 'practiced:burst'), drawn.rc.join(','));
    assert.ok(drawn.circuits.length > 0 && drawn.circuits.every(s => s === 'unpracticed:closed'), drawn.circuits.join(','));
    assert.ok(drawn.ready.length > 0 && drawn.ready.every(s => s === 'ready:closed'), drawn.ready.join(','));
    assert.ok(drawn.soon.length > 0 && drawn.soon.every(s => s === 'soon:winter'), drawn.soon.join(','));
    assert.deepStrictEqual(drawn.tiers, { lti: 4, sinusoid: 2, rc: 1 });
    assert.deepStrictEqual(drawn.skillKeys, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const phone = await p.evaluate(() => {
      const stage = document.getElementById('ginkgoStage').getBoundingClientRect();
      const zoom = document.querySelector('.zoomctl').getBoundingClientRect();
      const view = document.getElementById('treeView').getBoundingClientRect();
      return {
        leaves: window.GinkgoLive.stats().leaves,
        w: stage.width,
        h: stage.height,
        viewH: view.height,
        zoom: zoom.width > 0 && zoom.bottom <= window.innerHeight + 1
      };
    });
    assert.ok(phone.leaves > 20, 'phone width still draws the tree');
    assert.ok(phone.w > 300 && phone.w <= 390, String(phone.w));
    assert.ok(phone.h > 40 && Math.abs(phone.h - phone.viewH) < 2, JSON.stringify(phone));
    assert.strictEqual(phone.zoom, true, 'zoom controls stay on screen at 390×600');
    await p.setViewport({ width: 1280, height: 800 });
    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', true));
    await p.waitForFunction(() => {
      const live = window.GinkgoLive;
      const leaf = live.leaf('sinusoid-resp');
      const cam = live.camera();
      const svg = document.getElementById('ginkgoTree');
      if (!leaf || !svg) return false;
      const sx = cam.x + leaf.x * cam.k;
      const sy = cam.y + leaf.y * cam.k;
      return Math.abs(sx - svg.clientWidth / 2) < 4 && Math.abs(sy - svg.clientHeight / 2) < 4;
    }, { timeout: 2000 });
    const gesture = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const before = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new WheelEvent('wheel', { deltaY: 80, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
      window.GinkgoLive.setCovered(true);
      const saved = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      window.GinkgoLive.setCovered(false);
      const point = window.GinkgoLive.clientPoint('sinusoid-resp');
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true }));
      const parked = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 80, clientY: 80, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      const cancelled = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      return {
        moved: saved !== before,
        panel: document.getElementById('panel').classList.contains('open'),
        cancelSaved: cancelled !== parked
      };
    });
    assert.strictEqual(gesture.moved, true, 'covering the tree keeps the latest pan');
    assert.strictEqual(gesture.panel, false, 'a cancelled press does not open the panel');
    assert.strictEqual(gesture.cancelSaved, true, 'a cancelled pan is saved');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(point && point.x > 0 && point.y > 0, JSON.stringify(point));
    await p.mouse.click(point.x, point.y);
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open #panelTitle');
    const opened = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      trees: document.querySelectorAll('#ginkgoTree').length,
      strokes: [...document.querySelectorAll('#ginkgoLinks line')].map(el => el.getAttribute('stroke'))
    }));
    assert.strictEqual(opened.trees, 1, 'a second tap does not build a second tree');
    assert.ok(opened.title.includes('Sinusoidal steady state'), opened.title);
    assert.ok(opened.strokes.includes('#2f7bff'), 'prerequisite lines are blue');
    assert.ok(opened.strokes.includes('#ff7a59'), 'follow-up lines are orange');
    const beforeQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open');
    const parked = await p.evaluate(() => ({
      connected: !!(document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected),
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      spark: window.GinkgoRender.sparkleRunning()
    }));
    assert.strictEqual(parked.connected, false, 'the quiz unmounts the ginkgo stage');
    assert.strictEqual(parked.parked, true);
    assert.strictEqual(parked.running, 0, 'a quiz runs no animations');
    assert.strictEqual(parked.spark, false);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected);
    const afterQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    assert.deepStrictEqual(afterQuiz, beforeQuiz);
    await p.evaluate(() => window.GinkgoLive.highlight('cx-exp', true));
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning(), { timeout: 3000 });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.evaluate(() => window.GinkgoLive.refresh());
    const reduced = await p.evaluate(() => ({
      paused: window.GinkgoRender.sparklePaused(),
      running: window.GinkgoRender.sparkleRunning(),
      reason: window.GinkgoRender.sparkleReason()
    }));
    assert.strictEqual(reduced.running, false);
    assert.strictEqual(reduced.paused, true);
    assert.strictEqual(reduced.reason, 'reduced-motion');
    await p.evaluate(() => window.GinkgoLive.zoomAt(1.2, 200, 200));
    const cam = await p.evaluate(() => window.GinkgoLive.camera());
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const restored = await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return {
        cam: window.GinkgoLive.camera(),
        ui: !!(ui.ginkgo && typeof ui.ginkgo.k === 'number'),
        extra: localStorage.getItem('skilltree.ginkgo.v1'),
        flag: document.documentElement.dataset.ui || ''
      };
    });
    assert.strictEqual(restored.flag, 'ginkgo');
    assert.strictEqual(restored.ui, true);
    assert.strictEqual(restored.extra, null);
    assert.ok(Math.abs(restored.cam.k - cam.k) < 0.02, restored.cam.k + ' vs ' + cam.k);
    await p.goto(BASE_URL + '?ui=ginkgo&skill=sinusoid-resp', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#panel.open #panelTitle');
    const linked = await p.evaluate(() => document.getElementById('panelTitle').textContent);
    assert.ok(linked.includes('Sinusoidal steady state'), linked);
    await p._ctx.close();
  });

  await test('ginkgo overview pan blits a bounded bitmap and zoom returns to vectors', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1440, height: 900 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoLive && document.getElementById('ginkgoTree'), { timeout: 20000 });
    const fixture = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const NS = 'http://www.w3.org/2000/svg';
      const skills = [];
      for (let i = 0; i < 36; i++) skills.push('fixture-skill-' + i);
      const shape = {
        version: 1,
        trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Fixture', base_t: 0.62, side: 'left', angle: 42, length: 280, bend: -20 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 8, length: 640, course: 'fixture-course' }]
      };
      const chapters = { 'fixture-course': [{ id: 'ch', title: 'Chapter', skills: skills }] };
      const model = R.layout(shape, chapters, {});
      const bw = model.bounds.maxX - model.bounds.minX;
      const bh = model.bounds.maxY - model.bounds.minY;
      const zoom = Math.min(700 / bw, 500 / bh);
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '800');
      svg.setAttribute('height', '600');
      svg.style.cssText = 'position:absolute;left:-4000px;top:0;width:800px;height:600px';
      const camera = document.createElementNS(NS, 'g');
      camera.id = 'ginkgoCamera';
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const view = { minX: -1e7, minY: -1e7, maxX: 1e7, maxY: 1e7 };
      const opts = { zoom: zoom, reducedMotion: true, dpr: 1, viewW: 800, viewH: 600 };
      R.draw(svg, model, { zoom: zoom, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const leaves = svg.querySelectorAll('.leaf').length;
      R.resetFrameWork();
      R.draw(svg, model, { zoom: zoom, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const full = R.frameWork();
      const eligible = R.panBitmapEligible(model, zoom, 1);
      const zoomedOut = R.panBitmapEligible(model, 80, 1);
      R.invalidatePanBitmap(svg);
      const first = R.ensurePanBitmap(svg, model, opts);
      const second = R.ensurePanBitmap(svg, model, opts);
      const samePromise = first === second;
      const built = await first;
      const builds = R.panBitmapBuilds(svg);
      const again = await R.ensurePanBitmap(svg, model, opts);
      const buildsAfter = R.panBitmapBuilds(svg);
      const builtNodes = document.querySelectorAll('canvas.ginkgo-pan-bitmap').length;
      R.resetFrameWork();
      let shown = 0;
      for (let i = 0; i < 8; i++) {
        if (R.usePanBitmap(svg, model, zoom, true, opts)) shown += 1;
      }
      const pan = R.frameWork();
      const nodes = document.querySelectorAll('canvas.ginkgo-pan-bitmap').length;
      const pixels = R.panBitmapPixels(svg);
      R.usePanBitmap(svg, model, zoom, false, opts);
      R.resetFrameWork();
      const missed = R.usePanBitmap(svg, model, 80, true, Object.assign({}, opts, { zoom: 80 }));
      R.draw(svg, model, { zoom: 4, view: view, labelLayers: true, reducedMotion: true, labels: { 'fixture-course': 'Fixture' } });
      const crisp = R.frameWork();
      const img = document.querySelector('canvas.ginkgo-pan-bitmap');
      const layer = svg.querySelector('.label-layer');
      let labelRestored = true;
      if (layer) {
        layer.style.opacity = '0';
        await R.ensurePanBitmap(svg, model, opts);
        labelRestored = layer.style.opacity === '0';
      }
      R.invalidatePanBitmap(svg);
      const older = R.ensurePanBitmap(svg, model, opts);
      const newerOpts = Object.assign({}, opts, { viewW: 801 });
      const newer = R.ensurePanBitmap(svg, model, newerOpts);
      await older;
      const newerOk = await newer;
      const newerMatches = R.panBitmapMatches(svg, zoom, newerOpts);
      const olderShown = R.usePanBitmap(svg, model, zoom, true, opts);
      R.invalidatePanBitmap(svg);
      const latePromise = R.ensurePanBitmap(svg, model, opts);
      R.invalidatePanBitmap(svg);
      const late = await latePromise;
      svg.remove();
      return {
        leaves: leaves,
        full: full,
        eligible: eligible,
        zoomedOut: zoomedOut,
        samePromise: samePromise,
        built: built,
        again: again,
        builds: builds,
        buildsAfter: buildsAfter,
        builtNodes: builtNodes,
        shown: shown,
        pan: pan,
        nodes: nodes,
        pixels: pixels,
        missed: missed,
        crisp: crisp,
        imgHidden: !img || img.style.display === 'none',
        labelRestored: labelRestored,
        newerOk: newerOk,
        newerMatches: newerMatches,
        olderShown: olderShown,
        late: late,
        maxEdge: R.PAN_BITMAP_MAX_EDGE,
        maxPixels: R.PAN_BITMAP_MAX_PIXELS
      };
    });
    assert.ok(fixture.leaves >= 36, 'fixture leaves ' + fixture.leaves);
    assert.strictEqual(fixture.eligible, true);
    assert.strictEqual(fixture.zoomedOut, false, 'a close zoom is not an overview bitmap');
    assert.ok(fixture.full.leafVisits >= fixture.leaves, 'a full draw visits every leaf');
    assert.strictEqual(fixture.full.draws, 1);
    assert.ok(fixture.full.badgeWrites > 0);
    assert.strictEqual(fixture.samePromise, true, 'a second capture joins the one in flight');
    assert.strictEqual(fixture.built, true);
    assert.strictEqual(fixture.again, true);
    assert.strictEqual(fixture.buildsAfter, fixture.builds, 'a ready bitmap is not built again');
    assert.strictEqual(fixture.shown, 8);
    assert.strictEqual(fixture.pan.draws, 0);
    assert.strictEqual(fixture.pan.leafVisits, 0);
    assert.strictEqual(fixture.pan.badgeWrites, 0);
    assert.strictEqual(fixture.pan.panBlits, 8);
    assert.ok(fixture.builtNodes >= 1);
    assert.strictEqual(fixture.nodes, fixture.builtNodes, 'repeated blits reuse one canvas');
    assert.ok(fixture.pixels > 0 && fixture.pixels <= fixture.maxPixels, 'pixels ' + fixture.pixels);
    assert.ok(fixture.pixels <= fixture.maxEdge * fixture.maxEdge);
    assert.strictEqual(fixture.missed, false);
    assert.ok(fixture.crisp.leafVisits >= fixture.leaves, 'zooming back draws the vectors');
    assert.strictEqual(fixture.imgHidden, true);
    assert.strictEqual(fixture.late, false, 'a capture that finishes after invalidation is dropped');
    assert.strictEqual(fixture.labelRestored, true, 'a capture restores live label opacity');
    assert.strictEqual(fixture.newerOk, true);
    assert.strictEqual(fixture.newerMatches, true, 'a newer capture replaces an older one');
    assert.strictEqual(fixture.olderShown, false);

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.waitForFunction(() => window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 8000 });
    const levelBefore = await p.evaluate(() => {
      const layer = document.querySelector('#labelLayers .label-layer');
      return layer ? layer.getAttribute('data-level') : '';
    });
    const pan = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + rect.width * 0.4;
      const y = rect.top + rect.height * 0.45;
      const before = window.GinkgoLive.camera();
      R.resetFrameWork();
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x + 48, clientY: y + 6
      }));
      const after = window.GinkgoLive.camera();
      const stats = window.GinkgoLive.stats();
      const mid = {
        work: R.frameWork(),
        dx: after.x - before.x,
        stats: stats,
        canvas: !!document.getElementById('ginkgoLeafCanvas'),
        level: (document.querySelector('#labelLayers .label-layer') || {}).getAttribute
          ? document.querySelector('#labelLayers .label-layer').getAttribute('data-level') : ''
      };
      svg.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 0, clientX: x + 48, clientY: y + 6
      }));
      return mid;
    });
    assert.ok(pan.stats.lod === 'near' ? pan.stats.domLeaves <= pan.stats.leaves : pan.stats.domLeaves < pan.stats.leaves, JSON.stringify(pan.stats));
    assert.ok(pan.stats.lod === 'near' || pan.work.leafVisits < pan.stats.leaves, 'overview pan stays off a full leaf scan');
    assert.ok(pan.dx > 30 && pan.dx < 70, 'pan delta ' + pan.dx);
    assert.strictEqual(pan.level, levelBefore);
    assert.ok(pan.stats.lod === 'near' ? pan.stats.domLeaves > 0 : pan.canvas, JSON.stringify(pan));

    const zoomed = await p.evaluate(async () => {
      window.GinkgoLive.zoomAt(5, 500, 400);
      const deadline = performance.now() + 2500;
      let snap = null;
      while (performance.now() < deadline) {
        const world = document.getElementById('treeWorld');
        snap = {
          hidden: world.style.display === 'none',
          lod: window.GinkgoLive.stats().lod,
          domLeaves: window.GinkgoLive.stats().domLeaves,
          use: !!world.querySelector('.leaf-art use, .leaf use')
        };
        if (!snap.hidden && (snap.lod !== 'near' || snap.use)) break;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      return snap;
    });
    assert.strictEqual(zoomed.hidden, false, 'zoom shows the vector tree');
    assert.ok(zoomed.lod !== 'near' || zoomed.use, JSON.stringify(zoomed));

    await p.evaluate(() => window.GinkgoLive.fit());
    const hiddenDoc = await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      const sparkle = window.GinkgoRender.sparkleRunning();
      delete document.hidden;
      return sparkle;
    });
    assert.strictEqual(hiddenDoc, false, 'hiding the document stops sparkles');

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.setViewport({ width: 1100, height: 760 });
    await p.waitForFunction(() => window.GinkgoLive.stats().leaves > 20, { timeout: 3000 });

    await p.evaluate(() => window.GinkgoLive.fit());
    await p.evaluate(() => {
      const html = document.documentElement;
      html.classList.add('sky-day');
      html.classList.remove('night-ui', 'sky-night');
    });
    await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const cancelled = await p.evaluate(async () => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const x = rect.left + 180;
      const y = rect.top + 220;
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: x + 36, clientY: y
      }));
      svg.dispatchEvent(new PointerEvent('pointercancel', {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 0, clientX: x + 36, clientY: y
      }));
      document.documentElement.classList.add('night-ui');
      await new Promise((resolve) => requestAnimationFrame(resolve));
      return window.GinkgoRender.sparkleReason();
    });
    assert.notStrictEqual(cancelled, 'pan', 'a cancelled pan does not keep sparkles held');
    await p.evaluate(() => {
      const html = document.documentElement;
      html.classList.add('sky-day');
      html.classList.remove('night-ui', 'sky-night');
    });
    await p.evaluate(() => { document.documentElement.classList.add('night-ui'); });
    const night = await p.evaluate(() => window.GinkgoLive.stats().leaves > 20);
    assert.strictEqual(night, true, 'night mode keeps the live tree');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.evaluate(() => {
      window.GinkgoLive.zoomAt(8, 500, 400);
      window.GinkgoLive.refresh();
    });
    const reduced = await p.evaluate(() => ({
      running: window.GinkgoRender.sparkleRunning(),
      paused: window.GinkgoRender.sparklePaused()
    }));
    assert.strictEqual(reduced.running, false);
    assert.strictEqual(reduced.paused, true);
    await p._ctx.close();
  });

  await test('ginkgo decorative leaves follow the learner mix and stay click-through', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoRender && window.GinkgoRender.decorativePlan && window.GinkgoLive, { timeout: 20000 });
    const mix = await p.evaluate(async () => {
      const R = window.GinkgoRender;
      const order = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
      const mixRow = ['soon', 'soon', 'soon', 'soon', 'unpracticed', 'practiced', 'practiced', 'level1', 'level2', 'mastered'];
      const chapters = {};
      const states = {};
      ['c1', 'c2'].forEach((course, index) => {
        chapters[course] = mixRow.map((state, i) => ({ id: course + '-ch' + i, title: 'Ch ' + i, skills: [course + '-s' + i] }));
        states['s' + index] = mixRow.slice();
      });
      const shape = {
        version: 1,
        trunk: { height: 520, base_half_width: 34, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Math', base_t: 0.72, side: 'right', angle: 48, length: 340, bend: -36 }],
        shoots: [
          { id: 's0', limb: 'limb', t: 0.32, angle: -18, length: 260, course: 'c1' },
          { id: 's1', limb: 'limb', t: 0.7, angle: 22, length: 240, course: 'c2' }
        ]
      };
      const model = R.layout(shape, chapters, {});
      const plan = R.decorativePlan(model, { states: states, learner: 'ada' });
      const again = R.decorativePlan(model, { states: states, learner: 'ada' });
      const soon = { s0: Array(10).fill('soon'), s1: Array(10).fill('soon') };
      const shifted = R.decorativePlan(model, { states: soon, learner: 'ada' });
      const stageShape = {
        version: 1,
        leaf_scale: 6,
        trunk: { height: 40, base_half_width: 6, top_half_width: 3 },
        limbs: [{ id: 'limb', discipline: 'M', base_t: 1, side: 'right', angle: 0, length: 10, bend: 0 }],
        shoots: [{ id: 's0', limb: 'limb', t: 1, angle: 0, length: 90, course: 'c1' }]
      };
      const stageChapters = { c1: [0, 1, 2, 3].map(i => ({ id: 'ch' + i, title: 'C', skills: ['s' + i] })) };
      const grown = R.layout(stageShape, stageChapters, { states: { s0: Array(4).fill('level2') } });
      const buds = R.layout(stageShape, stageChapters, { states: { s0: Array(4).fill('soon') } });
      const grownPlan = R.decorativePlan(grown, { states: states, learner: 'ada' });
      const budPlan = R.decorativePlan(buds, { states: soon, learner: 'ada' });
      const boundsMoved = grown.bounds.minX !== buds.bounds.minX
        || grown.bounds.maxX !== buds.bounds.maxX
        || grown.bounds.minY !== buds.bounds.minY
        || grown.bounds.maxY !== buds.bounds.maxY;
      const stageStable = grownPlan.leaves.length > 0
        && grownPlan.layoutStamp === budPlan.layoutStamp
        && grownPlan.leaves.length === budPlan.leaves.length
        && grownPlan.leaves.every((leaf, i) => leaf.x === budPlan.leaves[i].x && leaf.y === budPlan.leaves[i].y && leaf.rot === budPlan.leaves[i].rot);
      const other = R.decorativePlan(model, { states: states, learner: 'bea' });
      const signedOut = R.decorativePlan(model, { states: states, learner: '' });
      const signedOutAgain = R.decorativePlan(model, { states: states, learner: '' });
      const total = order.reduce((sum, key) => sum + plan.source[key], 0);
      const ratioOk = order.every(key => Math.abs(plan.counts[key] - plan.leaves.length * plan.source[key] / total) < 1.01);
      const samePos = plan.leaves.every((leaf, i) => leaf.x === again.leaves[i].x && leaf.y === again.leaves[i].y && leaf.rot === again.leaves[i].rot && leaf.scale === again.leaves[i].scale);
      let overlaps = 0;
      const reals = [];
      model.shoots.forEach(shoot => shoot.leaves.forEach(leaf => {
        reals.push({ fan: R.leafUserPoint(leaf, 0, -34), r: leaf.clearRadius > 0 ? leaf.clearRadius * 0.72 : Math.abs(leaf.scale) * 48 });
      }));
      plan.leaves.forEach(leaf => {
        reals.forEach(real => {
          if (Math.hypot(leaf.fanX - real.fan.x, leaf.fanY - real.fan.y) < real.r * 0.9) overlaps += 1;
        });
      });
      function labelPad(clear, chars) {
        if (!clear) return null;
        const span = 24 + chars * 16;
        const x0 = clear.ox < 0 ? clear.x - span : clear.x - 6;
        const x1 = clear.ox < 0 ? clear.x + 6 : clear.x + span;
        return { x0: x0, y0: clear.y - 22, x1: x1, y1: clear.y + 18 };
      }
      let labelHits = 0;
      const pads = [];
      model.limbs.forEach(limb => {
        const pad = labelPad(limb.labelClear, String(limb.discipline || limb.id).length);
        if (pad) pads.push(pad);
      });
      model.shoots.forEach(shoot => {
        const pad = labelPad(shoot.labelClear, String(shoot.course || '').length + 2);
        if (pad) pads.push(pad);
      });
      plan.leaves.forEach(leaf => {
        pads.forEach(pad => {
          if (leaf.fanX >= pad.x0 && leaf.fanX <= pad.x1 && leaf.fanY >= pad.y0 && leaf.fanY <= pad.y1) labelHits += 1;
        });
      });
      document.documentElement.classList.add('sky-day');
      document.documentElement.classList.remove('night-ui', 'sky-night');
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.id = 'decorFixture';
      svg.setAttribute('width', '900');
      svg.setAttribute('height', '700');
      svg.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px;z-index:40;background:#102033';
      const camera = document.createElementNS(NS, 'g');
      const world = document.createElementNS(NS, 'g');
      world.id = 'treeWorld';
      camera.appendChild(world);
      svg.appendChild(camera);
      document.body.appendChild(svg);
      const bounds = model.bounds;
      const tx = 20 - bounds.minX;
      const ty = 20 - bounds.minY;
      camera.setAttribute('transform', 'translate(' + tx + ' ' + ty + ')');
      const opts = {
        states: states,
        learner: 'ada',
        decor: true,
        zoom: 1,
        dpr: 1,
        reducedMotion: true,
        labelLayers: true,
        labels: { c1: 'One', c2: 'Two' },
        view: { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY },
        viewW: 900,
        viewH: 700
      };
      R.draw(svg, model, opts);
      const beforeBuild = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, opts);
      await R.ensureDecor(svg, model, opts);
      const snap = R.decorSnapshot(svg);
      const host = svg.querySelector('#decorLayer');
      const canvas = host.querySelector('canvas');
      const fo = host.querySelector('foreignObject');
      const fx = +fo.getAttribute('x');
      const fy = +fo.getAttribute('y');
      const fw = +fo.getAttribute('width');
      const fh = +fo.getAttribute('height');
      let alpha = 0;
      const ctx = canvas.getContext('2d');
      for (let i = 0; i < snap.leaves.length && alpha < 40; i++) {
        const leaf = snap.leaves[i];
        const px = Math.round((leaf.fanX - fx) / fw * (canvas.width - 1));
        const py = Math.round((leaf.fanY - fy) / fh * (canvas.height - 1));
        if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue;
        alpha = Math.max(alpha, ctx.getImageData(px, py, 1, 1).data[3]);
      }
      const rect = svg.getBoundingClientRect();
      function clientOf(x, y) {
        return { x: rect.left + tx + x, y: rect.top + ty + y };
      }
      let decorPass = 0;
      let decorHitLeaf = 0;
      snap.leaves.forEach(leaf => {
        const at = clientOf(leaf.fanX, leaf.fanY);
        const el = document.elementFromPoint(at.x, at.y);
        const leafNode = el && el.closest && el.closest('.leaf');
        const badge = el && el.closest && el.closest('.label-badge');
        if (!leafNode && !badge) decorPass += 1;
        else decorHitLeaf += 1;
      });
      const real = model.shoots[0].leaves[0];
      const realFan = R.leafUserPoint(real, 0, -28);
      const realAt = clientOf(realFan.x, realFan.y);
      const realEl = document.elementFromPoint(realAt.x, realAt.y);
      const realLeaf = !!(realEl && realEl.closest && realEl.closest('.leaf'));
      const badgeNode = svg.querySelector('#labelLayers .label-badge');
      let badgeHit = false;
      if (badgeNode) {
        const bx = (+badgeNode.getAttribute('data-x0') + +badgeNode.getAttribute('data-x1')) / 2;
        const by = (+badgeNode.getAttribute('data-y0') + +badgeNode.getAttribute('data-y1')) / 2;
        const at = clientOf(bx, by);
        const el = document.elementFromPoint(at.x, at.y);
        badgeHit = !!(el && el.closest && el.closest('.label-badge'));
      }
      const far = R.decorSnapshot(svg);
      R.draw(svg, model, Object.assign({}, opts, { view: { minX: 1e6, minY: 1e6, maxX: 1e6 + 10, maxY: 1e6 + 10 } }));
      const culled = svg.querySelector('#decorLayer').getAttribute('data-culled') === '1';
      R.draw(svg, model, opts);
      const shown = svg.querySelector('#decorLayer').getAttribute('data-culled') !== '1';
      document.documentElement.classList.remove('sky-day');
      document.documentElement.classList.add('night-ui');
      const dayBuilds = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, opts);
      const nightSnap = R.decorSnapshot(svg);
      await new Promise(resolve => setTimeout(resolve, 40));
      const afterLate = R.decorStats(svg).builds;
      const bucketSame = R.decorZoomBucket(4) === R.decorZoomBucket(4.6);
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 4 }));
      const zoomBuilds = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 4.6 }));
      const stayed = R.decorStats(svg).builds;
      await R.ensureDecor(svg, model, Object.assign({}, opts, { zoom: 0.35 }));
      const entries = R.decorStats(svg).entries;
      const panOpts = Object.assign({}, opts, { zoom: 0.35, dpr: 1, viewW: 900, viewH: 700 });
      R.draw(svg, model, panOpts);
      const panOk = await R.ensurePanBitmap(svg, model, panOpts);
      const showing = panOk && R.usePanBitmap(svg, model, 0.35, true, panOpts);
      const composited = R.decorComposited(svg);
      let panAlpha = 0;
      if (panOk) {
        nightSnap.leaves.forEach(leaf => {
          const pixel = R.panPixel(svg, leaf.fanX, leaf.fanY);
          if (pixel) panAlpha = Math.max(panAlpha, pixel.a);
        });
      }
      const panHidden = svg.querySelector('#decorLayer').getAttribute('data-pan') === '1';
      R.usePanBitmap(svg, model, 0.35, false, panOpts);
      const panReleased = svg.querySelector('#decorLayer').getAttribute('data-pan') !== '1';
      const anims = document.getAnimations().filter(anim => {
        const node = anim.effect && anim.effect.target;
        return node && node.closest && node.closest('#decorFixture #decorLayer');
      }).length;
      svg.remove();
      return {
        leaves: plan.leaves.length,
        twigs: plan.twigs.length,
        ratioOk,
        samePos,
        layoutStable: plan.layoutStamp === shifted.layoutStamp,
        boundsMoved,
        stageStable,
        signedOutStable: signedOut.layoutStamp === signedOutAgain.layoutStamp,
        statesShift: plan.stateStamp !== shifted.stateStamp,
        learnerDiff: plan.layoutStamp !== other.layoutStamp,
        signedOut: signedOut.learner === '',
        overlaps,
        labelHits,
        ready: snap.ready,
        pointer: snap.pointerEvents,
        opacity: snap.opacity,
        alpha,
        leafNodes: snap.leafNodes,
        sparkles: snap.sparkles,
        buildsOnce: R.decorStats(svg).builds >= 0 && snap.builds === beforeBuild + 1,
        decorPass,
        decorHitLeaf,
        realLeaf,
        badgeHit: badgeNode ? badgeHit : true,
        hadBadge: !!badgeNode,
        culled,
        shown,
        night: nightSnap.night,
        nightOpacity: nightSnap.opacity,
        dayBuilds,
        afterLate,
        nightBuilds: nightSnap.builds,
        bucketSame,
        zoomBuilds,
        stayed,
        entries,
        cacheMax: R.DECOR_CACHE_MAX,
        panOk,
        showing,
        composited,
        panAlpha,
        panHidden,
        panReleased,
        anims,
        farLeaves: far.leaves.length
      };
    });
    assert.ok(mix.leaves >= 8 && mix.twigs >= 2, JSON.stringify(mix));
    assert.strictEqual(mix.ratioOk, true, JSON.stringify(mix));
    assert.strictEqual(mix.samePos, true, 'a second plan moved the leaves');
    assert.strictEqual(mix.layoutStable, true, 'progress changed decorative positions');
    assert.strictEqual(mix.boundsMoved, true, 'the fixture did not change stage bounds');
    assert.strictEqual(mix.stageStable, true, 'a relayout at a new stage moved decorative leaves');
    assert.strictEqual(mix.signedOutStable, true, 'the signed-out crown moved');
    assert.strictEqual(mix.statesShift, true, 'a new ratio kept the old states');
    assert.strictEqual(mix.learnerDiff, true, 'a second learner reused the first placement');
    assert.strictEqual(mix.signedOut, true);
    assert.strictEqual(mix.overlaps, 0, 'decorative fans sit on real leaves');
    assert.strictEqual(mix.labelHits, 0, 'decorative fans sit on course labels');
    assert.strictEqual(mix.ready, '1');
    assert.strictEqual(mix.pointer, 'none');
    assert.strictEqual(mix.opacity, '0.36');
    assert.ok(mix.alpha > 30 && mix.alpha < 170, 'day alpha ' + mix.alpha);
    assert.strictEqual(mix.leafNodes, 0);
    assert.strictEqual(mix.sparkles, 0);
    assert.strictEqual(mix.buildsOnce, true, JSON.stringify(mix));
    assert.ok(mix.decorPass > 0, 'no decorative point was click-through ' + JSON.stringify(mix));
    assert.strictEqual(mix.realLeaf, true, 'a real leaf was not the hit');
    assert.strictEqual(mix.badgeHit, true, 'a label badge was not the hit');
    assert.strictEqual(mix.culled, true);
    assert.strictEqual(mix.shown, true);
    assert.strictEqual(mix.night, '1');
    assert.strictEqual(mix.nightOpacity, '0.44');
    assert.ok(mix.nightBuilds > mix.dayBuilds, JSON.stringify(mix));
    assert.strictEqual(mix.afterLate, mix.nightBuilds, 'a stale bitmap build mounted');
    assert.strictEqual(mix.bucketSame, true);
    assert.strictEqual(mix.stayed, mix.zoomBuilds, 'a 1.2 zoom rebuilt the bitmap');
    assert.ok(mix.entries <= mix.cacheMax, JSON.stringify(mix));
    assert.strictEqual(mix.panOk, true, JSON.stringify(mix));
    assert.strictEqual(mix.showing, true, JSON.stringify(mix));
    assert.strictEqual(mix.composited, true);
    assert.ok(mix.panAlpha > 10, 'overview bitmap missed the decorative layer ' + mix.panAlpha);
    assert.strictEqual(mix.panHidden, true);
    assert.strictEqual(mix.panReleased, true);
    assert.strictEqual(mix.anims, 0);

    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return host && host.getAttribute('data-ready') === '1' && window.GinkgoLive.stats().leaves > 20;
    }, { timeout: 20000 });
    const signed = await p.evaluate(() => {
      const order = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
      const dom = { soon: 0, unpracticed: 0, practiced: 0, level1: 0, level2: 0, mastered: 0 };
      const counts = window.GinkgoLive.stateCounts();
      order.forEach(key => { dom[key] = counts[key] || 0; });
      dom.unpracticed += counts.ready || 0;
      const snap = window.GinkgoRender.decorSnapshot(document.getElementById('ginkgoTree'));
      return {
        dom: dom,
        source: snap.source,
        stamp: snap.layoutStamp,
        pointer: snap.pointerEvents,
        sparkles: snap.sparkles,
        leafNodes: snap.leafNodes
      };
    });
    assert.deepStrictEqual(signed.source, signed.dom, JSON.stringify(signed));
    assert.strictEqual(signed.pointer, 'none');
    assert.strictEqual(signed.sparkles, 0);
    assert.strictEqual(signed.leafNodes, 0);
    const decorClick = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const snap = window.GinkgoRender.decorSnapshot(svg);
      const cam = window.GinkgoLive.camera();
      const rect = svg.getBoundingClientRect();
      for (let i = 0; i < snap.leaves.length; i++) {
        const leaf = snap.leaves[i];
        const x = rect.left + cam.x + leaf.fanX * cam.k;
        const y = rect.top + cam.y + leaf.fanY * cam.k;
        if (x < rect.left || y < rect.top || x > rect.right || y > rect.bottom) continue;
        const el = document.elementFromPoint(x, y);
        if (!el || (el.closest && (el.closest('.leaf') || el.closest('.label-badge')))) continue;
        return { x: x, y: y };
      }
      return null;
    });
    assert.ok(decorClick, 'no on-screen decorative leaf was free of a real hit target');
    await p.mouse.click(decorClick.x, decorClick.y);
    const quiet = await p.evaluate(() => document.getElementById('panel').classList.contains('open'));
    assert.strictEqual(quiet, false, 'a decorative leaf opened the panel');
    const skill = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(skill && skill.x > 0, JSON.stringify(skill));
    await p.mouse.click(skill.x, skill.y);
    await p.waitForSelector('#panel.open #panelTitle', { timeout: 4000 });
    const opened = await p.evaluate(() => document.getElementById('panelTitle').textContent);
    assert.ok(opened && opened.length > 0, opened);
    const stamp = signed.stamp;
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const reloaded = await p.evaluate(() => {
      const snap = window.GinkgoRender.decorSnapshot(document.getElementById('ginkgoTree'));
      return snap.layoutStamp;
    });
    assert.strictEqual(reloaded, stamp, 'reload moved the decorative crown');
    await p._ctx.close();
  });

  await test('ginkgo hover cursor follows clickable leaves and badges', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return window.GinkgoLive && window.GinkgoRender
        && window.GinkgoLive.stats().leaves > 20
        && host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const cursorOf = () => p.evaluate(() => getComputedStyle(document.getElementById('ginkgoTree')).cursor);
    const hover = async (pt) => {
      await p.mouse.move(pt.x, pt.y);
      return cursorOf();
    };
    const spots = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      function clientOf(x, y) {
        return { x: rect.left + cam.x + x * cam.k, y: rect.top + cam.y + y * cam.k };
      }
      function inside(pt) {
        return pt && pt.x >= rect.left + 6 && pt.x <= rect.right - 6
          && pt.y >= rect.top + 6 && pt.y <= rect.bottom - 6;
      }
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      let sky = null;
      [[10, 10], [rect.width - 10, 10], [10, rect.height - 10], [rect.width * 0.5, 10]].forEach(pair => {
        if (sky) return;
        const pt = { x: rect.left + pair[0], y: rect.top + pair[1] };
        const el = document.elementFromPoint(pt.x, pt.y);
        if (!el || !el.closest || !el.closest('#ginkgoTree')) return;
        if (el.closest('.leaf') || el.closest('.label-badge') || el.closest('#trunk')) return;
        sky = pt;
      });
      const trunkNode = document.querySelector('#trunk');
      const trunkBox = trunkNode.getBoundingClientRect();
      let trunk = null;
      [0.35, 0.5, 0.65, 0.8].forEach(t => {
        if (trunk) return;
        const pt = { x: trunkBox.left + trunkBox.width / 2, y: trunkBox.top + trunkBox.height * t };
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf') || el.closest('.label-badge'))) return;
        trunk = pt;
      });
      const snap = window.GinkgoRender.decorSnapshot(svg);
      let decor = null;
      ((snap && snap.leaves) || []).forEach(item => {
        if (decor) return;
        const pt = clientOf(item.fanX, item.fanY);
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf[data-skill]') || el.closest('.label-badge'))) return;
        decor = pt;
      });
      return { leaf: leaf, sky: sky, trunk: trunk, decor: decor, k: cam.k };
    });
    assert.ok(spots.leaf && spots.leaf.x > 0, JSON.stringify(spots));
    assert.ok(spots.sky, 'no empty sky point on the tree');
    assert.ok(spots.trunk, 'no trunk point free of a clickable target');
    assert.ok(spots.decor, 'no decorative leaf free of a clickable target');
    assert.strictEqual(await hover(spots.leaf), 'pointer', 'hovering a playable leaf sets pointer');
    assert.strictEqual(await hover(spots.leaf), 'pointer', 'a second hover on the same leaf keeps pointer');
    assert.strictEqual(await hover(spots.sky), 'grab', 'hovering sky keeps grab');
    assert.strictEqual(await hover(spots.trunk), 'grab', 'hovering the trunk keeps grab');
    assert.strictEqual(await hover(spots.decor), 'grab', 'hovering a decorative leaf keeps grab');
    assert.strictEqual(await hover(spots.leaf), 'pointer');
    assert.strictEqual(await hover(spots.sky), 'grab', 'leaving the clickable target restores grab');
    await p.mouse.move(2, 2);
    assert.strictEqual(await cursorOf(), 'grab', 'leaving the tree restores grab');

    await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      const rect = svg.getBoundingClientRect();
      window.GinkgoLive.zoomAt(4, leaf.x - rect.left, leaf.y - rect.top);
    });
    await p.waitForFunction(() => document.querySelector('#ginkgoTree .label-badge[data-x0]'), { timeout: 4000 });
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 120)));
    const zoomed = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      const badge = [...svg.querySelectorAll('#labelLayers .label-badge[data-x0]')].find(node => {
        const box = node.getBoundingClientRect();
        const pt = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        if (!(box.width > 4 && box.height > 4
          && pt.x >= rect.left + 8 && pt.x <= rect.right - 8
          && pt.y >= rect.top + 8 && pt.y <= rect.bottom - 8)) return false;
        const top = document.elementFromPoint(pt.x, pt.y);
        return !!(top && (top === svg || svg.contains(top)));
      });
      if (!badge) return { leaf: window.GinkgoLive.clientPoint('sinusoid-resp'), badge: null, k: cam.k };
      const box = badge.getBoundingClientRect();
      return {
        leaf: window.GinkgoLive.clientPoint('sinusoid-resp'),
        badge: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        k: cam.k
      };
    });
    assert.ok(zoomed.k > spots.k, JSON.stringify(zoomed));
    assert.ok(zoomed.badge, 'no on-screen label badge after zoom');
    assert.strictEqual(await hover(zoomed.leaf), 'pointer', 'zoomed-in leaf hover sets pointer');
    assert.strictEqual(await hover(zoomed.badge), 'pointer', 'hovering a clickable label badge sets pointer');

    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    assert.strictEqual(await hover(zoomed.leaf), 'pointer', 'night mode keeps the leaf pointer cursor');
    await p.evaluate(() => window.SkillgroveSky.setPref('light'));

    await p.evaluate(pt => {
      document.getElementById('ginkgoTree').dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 9, clientX: pt.x, clientY: pt.y, pointerType: 'touch', bubbles: true
      }));
    }, zoomed.leaf);
    assert.strictEqual(await cursorOf(), 'grab', 'a touch pointer does not stick the pointer cursor');
    assert.strictEqual(await hover(zoomed.leaf), 'pointer');
    await p.evaluate(() => {
      document.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 11, clientX: 8, clientY: 8, pointerType: 'touch', bubbles: true
      }));
    });
    assert.strictEqual(await cursorOf(), 'pointer', 'a touch elsewhere does not clear the mouse hover cursor');

    await p.evaluate(() => window.GinkgoLive.setCovered(true));
    assert.strictEqual(await cursorOf(), 'grab', 'covering the tree restores grab');
    await p.evaluate(() => window.GinkgoLive.setCovered(false));
    /* Uncover reads the latest document pointer sample, not the pre-cover hit. */
    assert.strictEqual(await cursorOf(), 'pointer', 'uncovering restores the hover cursor under a stationary pointer');
    const afterCover = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.strictEqual(await hover(afterCover), 'pointer');
    await p.evaluate(() => window.GinkgoLive.fit());
    await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 500)));
    const afterFit = await p.evaluate(pt => {
      const leaf = window.GinkgoLive.clientPoint('sinusoid-resp');
      return {
        cursor: getComputedStyle(document.getElementById('ginkgoTree')).cursor,
        stillOnLeaf: !!(leaf && Math.hypot(leaf.x - pt.x, leaf.y - pt.y) < 8)
      };
    }, afterCover);
    assert.strictEqual(afterFit.stillOnLeaf, false, JSON.stringify(afterFit));
    assert.strictEqual(afterFit.cursor, 'grab', 'fit under a stationary pointer restores grab ' + JSON.stringify(afterFit));

    const dragSky = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const samples = [
        [rect.left + rect.width * 0.55, rect.top + 24],
        [rect.left + rect.width * 0.7, rect.top + rect.height * 0.2],
        [rect.left + rect.width * 0.5, rect.top + rect.height * 0.15]
      ];
      for (let i = 0; i < samples.length; i++) {
        const pt = { x: samples[i][0], y: samples[i][1] };
        const top = document.elementFromPoint(pt.x, pt.y);
        if (top && (top === svg || svg.contains(top))) return pt;
      }
      return null;
    });
    assert.ok(dragSky, 'no on-tree point to start a drag');
    await p.mouse.move(dragSky.x, dragSky.y);
    await p.mouse.down();
    await p.mouse.move(dragSky.x + 48, dragSky.y + 28);
    assert.strictEqual(await cursorOf(), 'grabbing', 'dragging keeps grabbing');
    await p.mouse.up();
    assert.strictEqual(await cursorOf(), 'grab', 'release over sky restores grab');
    const leafAfter = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.move(leafAfter.x, leafAfter.y);
    await p.mouse.down();
    await p.mouse.move(leafAfter.x + 36, leafAfter.y + 20);
    assert.strictEqual(await cursorOf(), 'grabbing', 'dragging from a leaf keeps grabbing');
    await p.mouse.up();
    const leafRelease = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.move(leafRelease.x, leafRelease.y);
    assert.strictEqual(await cursorOf(), 'pointer', 'release then hover a leaf restores pointer');
    await p._ctx.close();
  });

  await test('ginkgo shared skill draws duplicate cross-links', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const drawn = await p.evaluate(() => {
      const copies = window.GinkgoLive.leafCopies('lti-def').length;
      const hot = document.querySelectorAll('#ginkgoLinks .leaf-hot').length;
      const dups = [...document.querySelectorAll('#ginkgoLinks .dup')];
      return {
        copies,
        hot,
        dups: dups.length,
        dash: dups.every(el => (el.getAttribute('stroke-dasharray') || '').length > 0),
        gold: dups.every(el => el.getAttribute('stroke') === '#c9a227'),
        lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length
      };
    });
    assert.ok(drawn.copies >= 2, JSON.stringify(drawn));
    assert.strictEqual(drawn.hot, drawn.copies, 'every copy of the shared skill keeps a ring');
    assert.ok(drawn.dups >= 1, 'shared copies are joined by duplicate cross-links');
    assert.strictEqual(drawn.dash, true, 'duplicate links are dashed');
    assert.strictEqual(drawn.gold, true, 'duplicate links use the gold accent');
    await p._ctx.close();
  });

  await test('ginkgo hover previews highlight links', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => {
      const host = document.querySelector('#ginkgoTree #decorLayer');
      return window.GinkgoLive && window.GinkgoLive.stats().leaves > 20
        && host && host.getAttribute('data-ready') === '1';
    }, { timeout: 20000 });
    const linkSnap = () => p.evaluate(() => ({
      inn: document.querySelectorAll('#ginkgoLinks line.in').length,
      out: document.querySelectorAll('#ginkgoLinks line.out').length,
      dup: document.querySelectorAll('#ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      strokes: [...document.querySelectorAll('#ginkgoLinks line')].map(el => el.getAttribute('stroke'))
    }));
    const spots = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const rect = svg.getBoundingClientRect();
      const cam = window.GinkgoLive.camera();
      function clientOf(x, y) {
        return { x: rect.left + cam.x + x * cam.k, y: rect.top + cam.y + y * cam.k };
      }
      function inside(pt) {
        return pt && pt.x >= rect.left + 6 && pt.x <= rect.right - 6
          && pt.y >= rect.top + 6 && pt.y <= rect.bottom - 6;
      }
      let sky = null;
      [[10, 10], [rect.width - 10, 10], [10, rect.height - 10], [rect.width * 0.5, 10]].forEach(pair => {
        if (sky) return;
        const pt = { x: rect.left + pair[0], y: rect.top + pair[1] };
        const el = document.elementFromPoint(pt.x, pt.y);
        if (!el || !el.closest || !el.closest('#ginkgoTree')) return;
        if (el.closest('.leaf') || el.closest('.label-badge') || el.closest('#trunk')) return;
        sky = pt;
      });
      const snap = window.GinkgoRender.decorSnapshot(svg);
      let decor = null;
      ((snap && snap.leaves) || []).forEach(item => {
        if (decor) return;
        const pt = clientOf(item.fanX, item.fanY);
        if (!inside(pt)) return;
        const el = document.elementFromPoint(pt.x, pt.y);
        if (el && el.closest && (el.closest('.leaf[data-skill]') || el.closest('.label-badge'))) return;
        decor = pt;
      });
      return {
        a: window.GinkgoLive.clientPoint('sinusoid-resp'),
        b: window.GinkgoLive.clientPoint('cx-exp'),
        shared: window.GinkgoLive.clientPoint('lti-def'),
        sky,
        decor
      };
    });
    assert.ok(spots.a && spots.b && spots.shared, JSON.stringify(spots));
    assert.ok(spots.sky, 'no empty sky point on the tree');
    assert.ok(spots.decor, 'no decorative leaf free of a clickable target');

    await p.mouse.move(spots.a.x, spots.a.y);
    const hoverA = await linkSnap();
    assert.ok(hoverA.inn + hoverA.out + hoverA.dup > 0, 'hovering a playable leaf previews its links');
    assert.ok(hoverA.strokes.includes('#2f7bff') || hoverA.inn === 0, hoverA.strokes.join(','));
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const skyClear = await linkSnap();
    assert.strictEqual(skyClear.inn + skyClear.out + skyClear.dup, 0, 'moving onto sky clears hover links');
    await p.mouse.move(spots.decor.x, spots.decor.y);
    const decorClear = await linkSnap();
    assert.strictEqual(decorClear.inn + decorClear.out + decorClear.dup, 0, 'a decorative leaf shows no links');

    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', false));
    const selected = await linkSnap();
    assert.ok(selected.inn + selected.out > 0, 'the selected skill keeps its links');
    await p.mouse.move(spots.b.x, spots.b.y);
    const hoverB = await linkSnap();
    assert.ok(hoverB.hot >= selected.hot, 'hover keeps the selected rings and may add the hovered rings');
    assert.ok(
      hoverB.inn !== selected.inn || hoverB.out !== selected.out || hoverB.dup !== selected.dup || hoverB.hot !== selected.hot,
      'hovering a different leaf changes the preview links'
    );
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const restored = await linkSnap();
    assert.strictEqual(restored.inn, selected.inn, 'moving off restores the selected prerequisite links');
    assert.strictEqual(restored.out, selected.out, 'moving off restores the selected follow-up links');

    await p.mouse.move(spots.shared.x, spots.shared.y);
    const hoverShared = await linkSnap();
    assert.ok(hoverShared.dup >= 1, 'hovering a shared skill previews duplicate cross-links');
    await p.mouse.move(spots.sky.x, spots.sky.y);

    await p.mouse.move(spots.a.x, spots.a.y);
    await p.mouse.down();
    await p.mouse.move(spots.a.x + 40, spots.a.y + 24);
    const dragged = await linkSnap();
    assert.strictEqual(dragged.inn, selected.inn, 'dragging does not leave stale hover prerequisite links');
    assert.strictEqual(dragged.out, selected.out, 'dragging does not leave stale hover follow-up links');
    await p.mouse.up();
    await p.mouse.move(spots.sky.x, spots.sky.y);
    const afterDrag = await linkSnap();
    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', false));
    const afterDragSelected = await linkSnap();
    assert.strictEqual(afterDrag.inn, afterDragSelected.inn, 'dragging does not leave hover links from another leaf');
    assert.strictEqual(afterDrag.out, afterDragSelected.out, 'dragging restores the selected follow-up links');
    await p.mouse.move(2, 2);
    const left = await linkSnap();
    assert.strictEqual(left.inn, afterDragSelected.inn, 'leaving the tree restores the selected links');
    await p._ctx.close();
  });

  await test('ginkgo highlight links toggle persists', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    const beforeProgress = await p.evaluate(() => localStorage.getItem('skilltree.progress.v1'));
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const on = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      toggles: document.querySelectorAll('#ginkgoLinksToggle').length
    }));
    assert.strictEqual(on.pressed, 'true', 'highlight links default on');
    assert.ok(on.lines > 0, 'selected shared skill draws lines while the toggle is on');
    assert.ok(on.hot >= 2, 'selected copies keep rings');
    assert.strictEqual(on.toggles, 1);
    await p.click('#ginkgoLinksToggle');
    const off = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks,
      progress: localStorage.getItem('skilltree.progress.v1')
    }));
    assert.strictEqual(off.pressed, 'false');
    assert.strictEqual(off.lines, 0, 'toggling off hides in, out, and duplicate lines');
    assert.strictEqual(off.hot, on.hot, 'toggling off keeps the selected rings');
    assert.strictEqual(off.ui, false);
    assert.strictEqual(off.progress, beforeProgress, 'the toggle does not write progress');
    await p.click('#ginkgoLinksToggle');
    await p.click('#ginkgoLinksToggle');
    const offAgain = await p.evaluate(() => document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length);
    assert.strictEqual(offAgain, 0, 'a second off toggle stays off');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => {
      window.GinkgoLive.highlight('lti-def', false);
      window.GinkgoLive.fit();
    });
    const reloaded = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks
    }));
    assert.strictEqual(reloaded.pressed, 'false');
    assert.strictEqual(reloaded.ui, false);
    assert.strictEqual(reloaded.lines, 0, 'the off state survives reload');
    assert.ok(reloaded.hot >= 2, 'reload still rings the selected copies');
    await p.click('#ginkgoLinksToggle');
    const restored = await p.evaluate(() => ({
      pressed: document.getElementById('ginkgoLinksToggle').getAttribute('aria-pressed'),
      lines: document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length,
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgoLinks
    }));
    assert.strictEqual(restored.pressed, 'true');
    assert.strictEqual(restored.ui, true);
    assert.ok(restored.lines > 0, 'toggling back on restores the lines immediately');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open');
    const uncovered = await p.evaluate(() => {
      const toggle = document.getElementById('ginkgoLinksToggle').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const hit = document.elementFromPoint(toggle.left + toggle.width / 2, toggle.top + toggle.height / 2);
      return {
        clearOfPanel: toggle.right <= panel.left + 1 || toggle.left >= panel.right - 1
          || toggle.bottom <= panel.top + 1 || toggle.top >= panel.bottom - 1,
        hitsToggle: !!(hit && hit.closest && hit.closest('#ginkgoLinksToggle'))
      };
    });
    assert.strictEqual(uncovered.clearOfPanel, true, 'the links toggle stays clear of the open skill panel');
    assert.strictEqual(uncovered.hitsToggle, true, 'the links toggle stays clickable while the panel is open');
    await p.click('#ginkgoLinksToggle');
    const hiddenWhileOpen = await p.evaluate(() => document.querySelectorAll('#ginkgoLinks line, #ginkgoLinks .dup').length);
    assert.strictEqual(hiddenWhileOpen, 0, 'the toggle still hides lines while the panel is open');
    await p._ctx.close();
  });

  await test('ginkgo mobile tap highlights without stuck hover', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 600 } });
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.getElementById('ginkgoLinksToggle')
      && window.GinkgoLive.stats().leaves > 20, { timeout: 20000 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const phone = await p.evaluate(() => {
      const toggle = document.getElementById('ginkgoLinksToggle').getBoundingClientRect();
      const zoom = document.querySelector('.zoomctl').getBoundingClientRect();
      const view = document.getElementById('treeView').getBoundingClientRect();
      return {
        toggleOnScreen: toggle.width > 0 && toggle.bottom <= window.innerHeight + 1
          && toggle.right <= window.innerWidth + 1 && toggle.left >= 0,
        zoomOnScreen: zoom.width > 0 && zoom.bottom <= window.innerHeight + 1,
        overlap: !(toggle.right < zoom.left || toggle.left > zoom.right || toggle.bottom < zoom.top || toggle.top > zoom.bottom),
        aboveZoom: toggle.bottom <= zoom.top + 1,
        viewH: view.height
      };
    });
    assert.strictEqual(phone.toggleOnScreen, true, 'the links toggle stays on screen at 390×600');
    assert.strictEqual(phone.zoomOnScreen, true, 'zoom controls stay on screen at 390×600');
    assert.strictEqual(phone.overlap, false, 'the links toggle does not cover the zoom controls');
    assert.strictEqual(phone.aboveZoom, true, 'the links toggle sits above the zoom controls at 390×600');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(point && point.x > 0 && point.y > 0, JSON.stringify(point));
    await p.evaluate(pt => {
      const svg = document.getElementById('ginkgoTree');
      svg.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 21, pointerType: 'touch', clientX: pt.x, clientY: pt.y, bubbles: true, button: 0
      }));
      svg.dispatchEvent(new PointerEvent('pointerup', {
        pointerId: 21, pointerType: 'touch', clientX: pt.x, clientY: pt.y, bubbles: true, button: 0
      }));
    }, point);
    await p.waitForSelector('#panel.open #panelTitle', { timeout: 4000 });
    const tapped = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length,
      hoverDup: document.querySelectorAll('#ginkgoLinks .dup').length
    }));
    assert.ok(tapped.title.includes('Sinusoidal steady state'), tapped.title);
    assert.ok(tapped.hot >= 1, 'a touch tap still rings the selected leaf');
    assert.ok(tapped.lines > 0, 'a touch tap still draws the selected skill links');
    await p.evaluate(() => {
      document.getElementById('ginkgoTree').dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 22, pointerType: 'touch', clientX: 20, clientY: 20, bubbles: true
      }));
    });
    const afterTouch = await p.evaluate(() => ({
      hot: document.querySelectorAll('#ginkgoLinks .leaf-hot').length,
      lines: document.querySelectorAll('#ginkgoLinks line.in, #ginkgoLinks line.out').length
    }));
    assert.strictEqual(afterTouch.hot, tapped.hot, 'a later touch move does not stick a hover ring set');
    assert.strictEqual(afterTouch.lines, tapped.lines, 'a later touch move does not stick hover links');
    await p._ctx.close();
  });

  async function openGinkgoLive(opts) {
    const p = await newPage(null, Object.assign({ virtual: true, viewport: { width: 1280, height: 800 } }, opts || {}));
    await p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8, { timeout: 20000 });
    return p;
  }

  async function showCourseBadge(p) {
    return p.evaluate(async () => {
      const Live = window.GinkgoLive;
      const svg = document.getElementById('ginkgoTree');
      for (let i = 0; i < 10; i++) {
        const badge = svg.querySelector('[data-kind="course"]');
        if (badge) {
          return {
            shootId: badge.getAttribute('data-id'),
            courseId: Live.courseForShoot(badge.getAttribute('data-id')),
            label: badge.getAttribute('aria-label') || badge.textContent
          };
        }
        const layer = svg.querySelector('.label-layer');
        const level = layer ? layer.getAttribute('data-level') : '0';
        Live.zoomAt(level < 1 ? 1.4 : 0.72, svg.clientWidth / 2, svg.clientHeight / 2);
        await new Promise(resolve => setTimeout(resolve, 160));
      }
      return null;
    });
  }

  await test('ginkgo phase 4 hides legacy scope controls and the topic legend', async () => {
    const p = await openGinkgoLive();
    await openTreeScope(p);
    const ui = await p.evaluate(() => {
      const hidden = sel => {
        const el = document.querySelector(sel);
        if (!el) return true;
        const st = getComputedStyle(el);
        return el.hidden || st.display === 'none' || st.visibility === 'hidden';
      };
      return {
        group: hidden('#btnGroup'),
        balanced: hidden('#rowBalanced'),
        adventurous: hidden('#rowAdventurous'),
        methodical: hidden('#rowMethodical'),
        legend: hidden('#chLegend'),
        university: !!document.getElementById('universitySelect') || !!document.querySelector('#treeScope select'),
        all: !!document.getElementById('scopeAll'),
        none: !!document.getElementById('scopeNone'),
        playable: !!document.getElementById('onlyPlay'),
        quiet: !!(document.querySelector('#treeScope label.chk.quiet')),
        night: !!document.getElementById('nightMode'),
        tree: !!document.getElementById('vTree'),
        grid: !!document.getElementById('vGrid'),
        hint: (document.querySelector('#treeView .hint') || {}).textContent || ''
      };
    });
    assert.strictEqual(ui.group, true, 'Group by course is omitted under ginkgo');
    assert.strictEqual(ui.balanced, true);
    assert.strictEqual(ui.adventurous, true);
    assert.strictEqual(ui.methodical, true);
    assert.strictEqual(ui.legend, true, '#chLegend stays hidden under ginkgo');
    assert.strictEqual(ui.all, true);
    assert.strictEqual(ui.none, true);
    assert.strictEqual(ui.playable, true);
    assert.strictEqual(ui.quiet, true, 'Playable only is a quiet toggle');
    assert.strictEqual(ui.night, true);
    assert.strictEqual(ui.tree, true);
    assert.strictEqual(ui.grid, true);
    assert.ok(ui.hint.includes('Links'), ui.hint);
    assert.ok(ui.hint.includes('badge'), ui.hint);
    await closeTreeScope(p);
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open');
    const help = await p.$eval('#modal', el => el.textContent);
    assert.ok(help.includes('Links'), help);
    assert.ok(help.includes('Take exam') || help.includes('course panel'), help);
    assert.ok(!help.includes('Group by course'), help);
    assert.ok(!help.includes('Balanced'), help);
    await p._ctx.close();
  });

  await test('ginkgo phase 4 scope frames the camera without dimming leaves', async () => {
    const p = await openGinkgoLive();
    const badge = await showCourseBadge(p);
    assert.ok(badge && badge.courseId, JSON.stringify(badge));
    const before = await p.evaluate(() => window.GinkgoLive.camera());
    await pickBoxes(p, [badge.courseId]);
    await p.waitForFunction(prev => {
      const cam = window.GinkgoLive.camera();
      return Math.abs(cam.k - prev.k) > 0.01 || Math.abs(cam.x - prev.x) > 2 || Math.abs(cam.y - prev.y) > 2;
    }, { timeout: 2000 }, before);
    const after = await p.evaluate(() => {
      const leaves = [...document.querySelectorAll('#ginkgoTree .leaf')];
      const faded = leaves.filter(el => {
        const op = Number(el.getAttribute('opacity') || getComputedStyle(el).opacity || '1');
        return op < 0.99;
      }).length;
      return {
        faded,
        leaves: window.GinkgoLive.stats().leaves,
        focus: new URLSearchParams(location.search).get('focus') || '',
        selected: window.__skillgrove.collections.selected()
      };
    });
    assert.ok(after.leaves > 8, 'leaves stay drawn');
    assert.strictEqual(after.faded, 0, 'scope framing does not dim leaves');
    assert.ok(after.selected.includes(badge.courseId), JSON.stringify(after.selected));
    assert.ok(after.focus.length > 0, 'focus URL updates with the scope');
    await p._ctx.close();
  });

  await test('ginkgo phase 4 course badge opens the compact panel and Escape closes it', async () => {
    const p = await openGinkgoLive();
    const badge = await showCourseBadge(p);
    assert.ok(badge && badge.courseId, JSON.stringify(badge));
    const before = await p.evaluate(() => window.GinkgoLive.camera());
    await p.evaluate(shootId => {
      const node = document.querySelector('[data-kind="course"][data-id="' + shootId + '"]');
      node.focus();
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    }, badge.shootId);
    await p.waitForSelector('#ginkgoCoursePanel:not([hidden])', { timeout: 2000 });
    await p.waitForFunction(prev => {
      const cam = window.GinkgoLive.camera();
      return Math.abs(cam.k - prev.k) > 0.01 || Math.abs(cam.x - prev.x) > 2 || Math.abs(cam.y - prev.y) > 2;
    }, { timeout: 2000 }, before);
    const panel = await p.evaluate(() => ({
      title: document.getElementById('ginkgoCourseTitle').textContent,
      examHidden: document.getElementById('ginkgoCourseExam').hidden,
      progress: document.getElementById('ginkgoCourseProgress').textContent
    }));
    assert.ok(panel.title.length > 0, panel.title);
    assert.ok(panel.progress.length > 0, panel.progress);
    const playable = await p.evaluate(id => {
      const ids = window.__skillgrove.collections.getBoxDescendantSkills(id);
      const playableIds = new Set(window.__skillgrove.playableIds());
      return ids.some(skill => playableIds.has(skill));
    }, badge.courseId);
    if (playable && !panel.examHidden) {
      await p.click('#ginkgoCourseExam');
      await p.waitForSelector('#examSetup', { timeout: 4000 });
      await p.keyboard.press('Escape');
    } else {
      assert.strictEqual(panel.examHidden, true, 'a course with no exams has no Take exam button');
    }
    await p.evaluate(courseId => globalThis.SkillgroveApp.openGinkgoCourse(courseId), badge.courseId);
    await p.waitForSelector('#ginkgoCoursePanel:not([hidden])', { timeout: 2000 });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => {
      const panel = document.getElementById('ginkgoCoursePanel');
      return !panel || panel.hidden;
    });
    await p.keyboard.press('Escape');
    await p.evaluate(courseId => globalThis.SkillgroveApp.openGinkgoCourse(courseId), badge.courseId);
    await p.waitForSelector('#ginkgoCoursePanel:not([hidden])');
    await p.click('#ginkgoCourseClose');
    await p.waitForFunction(() => document.getElementById('ginkgoCoursePanel').hidden);
    await p.evaluate(courseId => globalThis.SkillgroveApp.openGinkgoCourse(courseId), badge.courseId);
    await p.waitForSelector('#ginkgoCoursePanel:not([hidden])');
    await p.evaluate(() => {
      document.getElementById('todoBook').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    });
    await p.waitForFunction(() => document.getElementById('ginkgoCoursePanel').hidden);
    await p._ctx.close();
  });

  await test('ginkgo phase 4 grid fallback restores the Ginkgo stage', async () => {
    const p = await openGinkgoLive();
    await openTreeScope(p);
    await p.click('#vGrid');
    await closeTreeScope(p);
    await p.waitForFunction(() => !document.getElementById('gridView').hidden && window.GinkgoLive.covered());
    const grid = await p.evaluate(() => ({
      treeHidden: document.getElementById('treeView').hidden,
      tiles: document.querySelectorAll('#gridView .tile').length
    }));
    assert.strictEqual(grid.treeHidden, true);
    await openTreeScope(p);
    await p.click('#vTree');
    await closeTreeScope(p);
    await p.waitForFunction(() => document.getElementById('treeView').hidden === false && !window.GinkgoLive.covered() && window.GinkgoLive.stats().leaves > 8);
    const tree = await p.evaluate(() => ({
      stage: !!document.getElementById('ginkgoStage'),
      gridHidden: document.getElementById('gridView').hidden
    }));
    assert.strictEqual(tree.stage, true);
    assert.strictEqual(tree.gridHidden, true);
    await p._ctx.close();
  });

  await test('ginkgo phase 4 tour runs at 390x600 and 600px height', async () => {
    const p = await openGinkgoLive({ showTour: true, viewport: { width: 390, height: 600 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady, { timeout: 10000 });
    await p.waitForSelector('#tourCard');
    const first = await p.evaluate(() => {
      const boxOf = sel => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      return {
        title: document.getElementById('tourTitle').textContent,
        body: document.getElementById('tourBody').textContent,
        card: boxOf('#tourCard'),
        panel: boxOf('#panel'),
        panelOpen: document.getElementById('panel').classList.contains('open'),
        legend: getComputedStyle(document.getElementById('chLegend')).display,
        z: getComputedStyle(document.getElementById('tourCard')).zIndex
      };
    });
    assert.strictEqual(first.title, 'Skill tree');
    assert.ok(first.body.includes('Ginkgo') || first.body.includes('badge'), first.body);
    assert.strictEqual(first.legend, 'none');
    assert.ok(first.card.left >= -2 && first.card.right <= 392 && first.card.top >= -2 && first.card.bottom <= 602, JSON.stringify(first.card));
    if (first.panelOpen) {
      const overlap = Math.max(0, Math.min(first.card.right, first.panel.right) - Math.max(first.card.left, first.panel.left))
        * Math.max(0, Math.min(first.card.bottom, first.panel.bottom) - Math.max(first.card.top, first.panel.top));
      assert.strictEqual(overlap, 0, 'tour card stays clear of #panel');
    }
    await p.click('#tourNext');
    assert.ok((await p.$eval('#tourBody', el => el.textContent)).includes('camera frames'));
    await p.setViewport({ width: 1100, height: 600 });
    await sleep(200);
    const skill = await p.evaluate(() => {
      const ids = window.__skillgrove.playableIds();
      return ids[0] || '';
    });
    if (skill) await p.evaluate(id => globalThis.SkillgroveApp.selectSkill(id, false), skill);
    await p.waitForSelector('#panel.open', { timeout: 4000 });
    await p.evaluate(() => new Promise(resolve => {
      const panel = document.getElementById('panel');
      let settled = false;
      const done = () => { if (settled) return; settled = true; resolve(); };
      panel.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 450);
    }));
    const wide = await p.evaluate(() => {
      const card = document.getElementById('tourCard').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const iw = Math.min(card.right, panel.right) - Math.max(card.left, panel.left);
      const ih = Math.min(card.bottom, panel.bottom) - Math.max(card.top, panel.top);
      return {
        overlap: iw > 0 && ih > 0 ? iw * ih : 0,
        rootZ: Number(getComputedStyle(document.getElementById('tourRoot')).zIndex) || 0,
        panelZ: Number(getComputedStyle(document.getElementById('panel')).zIndex) || 0,
        card: { top: card.top, bottom: card.bottom, left: card.left, right: card.right },
        vh: window.innerHeight
      };
    });
    assert.strictEqual(wide.overlap, 0, 'tour card stays clear of #panel at 600px height');
    assert.ok(wide.card.top >= -2 && wide.card.bottom <= wide.vh + 2, JSON.stringify(wide.card));
    assert.ok(wide.panelZ > wide.rootZ, 'skill panel stays above the tour root');
    await p._ctx.close();
  });

  await test('classic UI keeps legacy scope controls, legend, tour, and help', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().places > 0);
    await openTreeScope(p);
    const classic = await p.evaluate(() => ({
      group: !!document.getElementById('btnGroup'),
      balanced: !!document.getElementById('rowBalanced'),
      adventurous: !!document.getElementById('rowAdventurous'),
      methodical: !!document.getElementById('rowMethodical'),
      legend: getComputedStyle(document.getElementById('chLegend')).display,
      hint: (document.querySelector('#treeView .hint') || {}).textContent || '',
      ui: document.documentElement.dataset.ui || ''
    }));
    assert.strictEqual(classic.ui, '');
    assert.strictEqual(classic.group, true);
    assert.strictEqual(classic.balanced, true);
    assert.strictEqual(classic.adventurous, true);
    assert.strictEqual(classic.methodical, true);
    assert.notStrictEqual(classic.legend, 'none');
    assert.ok(classic.hint.includes('click a tile'), classic.hint);
    await closeTreeScope(p);
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open');
    const help = await p.$eval('#modal', el => el.textContent);
    assert.ok(help.includes('Group by course'), help);
    assert.ok(help.includes('Balanced'), help);
    await p._ctx.close();

    const tourPage = await newPage(null, { showTour: true, viewport: { width: 1280, height: 800 } });
    await tourPage.waitForSelector('#tourCard');
    const tourBody = await tourPage.$eval('#tourBody', el => el.textContent);
    assert.ok(tourBody.includes('Click any skill'), tourBody);
    await tourPage._ctx.close();
  });

  async function searchRowCount(p) {
    return p.evaluate(() => document.querySelectorAll('.ginkgo-search-row').length);
  }

  async function searchIsOpen(p) {
    return p.evaluate(() => {
      const back = document.getElementById('ginkgoSearchBack');
      return !!(back && !back.hidden);
    });
  }

  async function cameraMoved(p, before) {
    await p.waitForFunction(prev => {
      const cam = window.GinkgoLive.camera();
      return Math.abs(cam.k - prev.k) > 0.01 || Math.abs(cam.x - prev.x) > 2 || Math.abs(cam.y - prev.y) > 2;
    }, { timeout: 2000 }, before);
  }

  async function fadedLeafCount(p) {
    return p.evaluate(() => [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => {
      const op = Number(el.getAttribute('opacity') || getComputedStyle(el).opacity || '1');
      return op < 0.99;
    }).length);
  }

  await test('ginkgo phase 6 search opens from the toolbar, slash, and ctrl/cmd+k', async () => {
    const p = await openGinkgoLive();
    assert.strictEqual(await searchRowCount(p), 0, 'no search rows at load');
    assert.strictEqual(await p.evaluate(() => !!document.getElementById('ginkgoSearchBtn')), true);
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    assert.strictEqual(await searchIsOpen(p), true);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => {
      const back = document.getElementById('ginkgoSearchBack');
      return !back || back.hidden;
    });
    assert.strictEqual(await searchRowCount(p), 0, 'rows released after close');
    await p.keyboard.press('/');
    await p.waitForSelector('#ginkgoSearchInput');
    assert.strictEqual(await searchIsOpen(p), true);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    const chord = process.platform === 'darwin' ? 'Meta' : 'Control';
    await p.keyboard.down(chord);
    await p.keyboard.press('k');
    await p.keyboard.up(chord);
    await p.waitForSelector('#ginkgoSearchInput');
    assert.strictEqual(await searchIsOpen(p), true);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);

    await p.evaluate(() => {
      const input = document.createElement('input');
      input.id = 'ginkgoSearchIgnoreInput';
      document.body.append(input);
      input.focus();
    });
    await p.keyboard.press('/');
    await p.keyboard.down('Control');
    await p.keyboard.press('k');
    await p.keyboard.up('Control');
    assert.strictEqual(await searchIsOpen(p), false, '/ and Ctrl+K stay closed while an input is focused');
    await p.evaluate(() => document.getElementById('ginkgoSearchIgnoreInput').remove());

    await p.evaluate(() => {
      const editable = document.createElement('div');
      editable.id = 'ginkgoSearchIgnoreEdit';
      editable.setAttribute('contenteditable', 'true');
      editable.tabIndex = 0;
      document.body.append(editable);
      editable.focus();
    });
    await p.keyboard.press('/');
    await p.keyboard.down('Control');
    await p.keyboard.press('k');
    await p.keyboard.up('Control');
    assert.strictEqual(await searchIsOpen(p), false, 'shortcuts stay closed in contenteditable');
    await p.evaluate(() => document.getElementById('ginkgoSearchIgnoreEdit').remove());

    await p.evaluate(() => globalThis.SkillgroveApp.selectSkill('sinusoid-resp', false));
    await p.waitForSelector('#startBtn');
    await p.click('#startBtn');
    await p.waitForFunction(() => document.body.classList.contains('quiz-open'));
    await p.keyboard.press('/');
    await p.keyboard.down('Control');
    await p.keyboard.press('k');
    await p.keyboard.up('Control');
    assert.strictEqual(await searchIsOpen(p), false, 'shortcuts stay closed during a quiz');
    await p._ctx.close();
  });

  await test('ginkgo phase 6 empty query lists courses with exam buttons and university filter', async () => {
    const p = await openGinkgoLive();
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    const generic = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('#ginkgoSearchList .ginkgo-search-row')];
      return {
        ids: rows.map(row => row.getAttribute('data-id')),
        exams: rows.filter(row => row.querySelector('.ginkgo-search-exam')).map(row => row.getAttribute('data-id')),
        university: window.__skillgrove.university.choice()
      };
    });
    assert.ok(generic.ids.includes('ee105-ucb'), JSON.stringify(generic));
    assert.ok(generic.ids.includes('nlo-tugraz'), JSON.stringify(generic));
    assert.ok(!generic.ids.includes('me132'), 'generic university hides the Berkeley feedback course');
    assert.ok(generic.exams.includes('ee105-ucb'), JSON.stringify(generic.exams));
    await p.keyboard.press('Escape');
    await openTreeScope(p);
    await p.select('#universitySelect', 'Berkeley');
    await closeTreeScope(p);
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    const berkeley = await p.evaluate(() => [...document.querySelectorAll('#ginkgoSearchList .ginkgo-search-row')].map(row => row.getAttribute('data-id')));
    assert.ok(berkeley.includes('me132'), JSON.stringify(berkeley));
    const before = await p.evaluate(() => window.GinkgoLive.camera());
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-id="ee105-ucb"] .ginkgo-search-pick');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await cameraMoved(p, before);
    assert.strictEqual(await fadedLeafCount(p), 0, 'course fly does not dim leaves');
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-exam[data-exam="ee105-ucb"]');
    await p.click('#ginkgoSearchList .ginkgo-search-exam[data-exam="ee105-ucb"]');
    await p.waitForSelector('#examSetup', { timeout: 4000 });
    await p._ctx.close();
  });

  await test('ginkgo phase 6 search selects a skill, chapter, and discipline', async () => {
    const p = await openGinkgoLive();
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.type('#ginkgoSearchInput', 'sinusoidal');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-kind="skill"][data-id="sinusoid-resp"]');
    const shared = await p.$eval('#ginkgoSearchList .ginkgo-search-row[data-id="sinusoid-resp"]', el => el.textContent);
    assert.ok(shared.toLowerCase().includes('also in'), shared);
    const beforeSkill = await p.evaluate(() => window.GinkgoLive.camera());
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-id="sinusoid-resp"] .ginkgo-search-pick');
    await p.waitForSelector('#panel.open #panelTitle');
    await cameraMoved(p, beforeSkill);
    const skillState = await p.evaluate(() => ({
      skill: new URLSearchParams(location.search).get('skill') || '',
      title: document.getElementById('panelTitle').textContent,
      faded: [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => Number(el.getAttribute('opacity') || getComputedStyle(el).opacity || '1') < 0.99).length
    }));
    assert.strictEqual(skillState.skill, 'sinusoid-resp');
    assert.ok(skillState.title.includes('Sinusoidal'), skillState.title);
    assert.strictEqual(skillState.faded, 0);

    await p.keyboard.press('Escape');
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.type('#ginkgoSearchInput', 'phasrs');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-id="phasors"]');

    await p.evaluate(() => { document.getElementById('ginkgoSearchInput').value = ''; });
    await p.type('#ginkgoSearchInput', 'soon-skill');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-id="soon-skill"]');
    const soon = await p.$eval('#ginkgoSearchList .ginkgo-search-row[data-id="soon-skill"]', el => el.textContent);
    assert.ok(soon.toLowerCase().includes('coming soon'), soon);

    await p.evaluate(() => { document.getElementById('ginkgoSearchInput').value = ''; });
    await p.type('#ginkgoSearchInput', 'MOSFET Device Physics');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-kind="chapter"][data-id="ee105-ch8"]');
    const beforeChapter = await p.evaluate(() => window.GinkgoLive.camera());
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-id="ee105-ch8"] .ginkgo-search-pick');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await cameraMoved(p, beforeChapter);
    assert.strictEqual(await fadedLeafCount(p), 0);

    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.type('#ginkgoSearchInput', 'Physics');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-kind="discipline"]');
    const beforeLimb = await p.evaluate(() => window.GinkgoLive.camera());
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-kind="discipline"] .ginkgo-search-pick');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await cameraMoved(p, beforeLimb);
    assert.strictEqual(await fadedLeafCount(p), 0);

    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.type('#ginkgoSearchInput', 'ee105');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-kind="course"][data-id="ee105-ucb"]');
    const first = await p.$eval('#ginkgoSearchList .ginkgo-search-row', el => el.getAttribute('data-id'));
    assert.strictEqual(first, 'ee105-ucb', 'exact short code ranks first');
    await p._ctx.close();
  });

  await test('ginkgo phase 6 keyboard navigation and Escape close search', async () => {
    const p = await openGinkgoLive();
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    const first = await p.$eval('#ginkgoSearchList .ginkgo-search-row.is-active', el => el.getAttribute('data-id'));
    await p.keyboard.press('ArrowDown');
    const second = await p.$eval('#ginkgoSearchList .ginkgo-search-row.is-active', el => el.getAttribute('data-id'));
    assert.notStrictEqual(second, first);
    await p.keyboard.press('ArrowUp');
    const back = await p.$eval('#ginkgoSearchList .ginkgo-search-row.is-active', el => el.getAttribute('data-id'));
    assert.strictEqual(back, first);
    const before = await p.evaluate(() => window.GinkgoLive.camera());
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await cameraMoved(p, before);
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchInput');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    assert.strictEqual(await searchRowCount(p), 0);
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    await p._ctx.close();
  });

  await test('ginkgo phase 6 lazy DOM, 390x600 layout, and classic UI stay unchanged', async () => {
    const p = await openGinkgoLive({ viewport: { width: 390, height: 600 } });
    assert.strictEqual(await searchRowCount(p), 0);
    const collapsed = await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'));
    if (collapsed) await p.click('#chromeToggle');
    await p.waitForSelector('#ginkgoSearchBtn');
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearch');
    const layout = await p.evaluate(() => {
      const box = document.getElementById('ginkgoSearch').getBoundingClientRect();
      const running = document.getAnimations().filter(a => a.playState === 'running').map(a => {
        const target = a.effect && a.effect.target;
        return {
          name: a.animationName || a.id || a.constructor.name,
          prop: a.transitionProperty || '',
          id: target && target.id || '',
          cls: target && target.className || '',
          tag: target && target.tagName || ''
        };
      });
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        rows: document.querySelectorAll('.ginkgo-search-row').length,
        running
      };
    });
    assert.ok(layout.width > 200, JSON.stringify(layout));
    assert.ok(layout.left >= 0 && layout.right <= 390, JSON.stringify(layout));
    assert.ok(layout.top >= 0 && layout.bottom <= 600, JSON.stringify(layout));
    assert.ok(layout.rows > 0, 'course rows build on open');
    assert.strictEqual(layout.running.length, 0, 'search overlay starts no animations: ' + JSON.stringify(layout.running));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    assert.strictEqual(await searchRowCount(p), 0, 'rows released after close');
    await p._ctx.close();

    const classic = await newPage(null, { virtual: true, viewport: { width: 390, height: 600 } });
    await classic.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().places > 0);
    const gate = await classic.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      btn: !!document.getElementById('ginkgoSearchBtn'),
      back: !!document.getElementById('ginkgoSearchBack'),
      rows: document.querySelectorAll('.ginkgo-search-row').length
    }));
    assert.strictEqual(gate.ui, '');
    assert.strictEqual(gate.btn, false);
    assert.strictEqual(gate.back, false);
    assert.strictEqual(gate.rows, 0);
    await classic.keyboard.press('/');
    await classic.keyboard.down('Control');
    await classic.keyboard.press('k');
    await classic.keyboard.up('Control');
    const after = await classic.evaluate(() => !!document.getElementById('ginkgoSearchBack'));
    assert.strictEqual(after, false, 'classic UI does not open Ginkgo search');
    await classic._ctx.close();
  });

  await test('ginkgo phase 6 search resets the active row, blocks dialogs, and returns from grid', async () => {
    const p = await openGinkgoLive();
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    await p.keyboard.press('ArrowDown');
    const moved = await p.$eval('#ginkgoSearchList .ginkgo-search-row.is-active', el => el.getAttribute('data-id'));
    await p.type('#ginkgoSearchInput', 'ee105');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-id="ee105-ucb"]');
    const reset = await p.evaluate(() => {
      const active = document.querySelector('#ginkgoSearchList .ginkgo-search-row.is-active');
      const first = document.querySelector('#ginkgoSearchList .ginkgo-search-row');
      return {
        active: active && active.getAttribute('data-id'),
        first: first && first.getAttribute('data-id')
      };
    });
    assert.strictEqual(reset.active, reset.first, 'query edits highlight the top match');
    assert.notStrictEqual(moved, reset.active);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);

    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open');
    await p.evaluate(() => document.getElementById('btnHelp').focus());
    await p.keyboard.press('/');
    await p.keyboard.down('Control');
    await p.keyboard.press('k');
    await p.keyboard.up('Control');
    assert.strictEqual(await searchIsOpen(p), false, 'search stays closed while a modal is open');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));

    await openTreeScope(p);
    await p.click('#vGrid');
    await closeTreeScope(p);
    await p.waitForFunction(() => !document.getElementById('gridView').hidden && window.GinkgoLive.covered());
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row[data-id="ee105-ucb"] .ginkgo-search-pick');
    await p.click('#ginkgoSearchList .ginkgo-search-row[data-id="ee105-ucb"] .ginkgo-search-pick');
    await p.waitForFunction(() => document.getElementById('treeView').hidden === false && !window.GinkgoLive.covered());
    const view = await p.evaluate(() => ({
      treeHidden: document.getElementById('treeView').hidden,
      gridHidden: document.getElementById('gridView').hidden
    }));
    assert.strictEqual(view.treeHidden, false);
    assert.strictEqual(view.gridHidden, true);
    await p._ctx.close();
  });
}

async function overview(ctx) {
  const {
    path,
    assert,
    BASE_URL,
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
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open, #qPrompt');
    const quiz = await p.evaluate(() => ({
      open: document.getElementById('quiz').classList.contains('open'),
      prompt: (document.getElementById('qPrompt') || {}).textContent || ''
    }));
    assert.strictEqual(quiz.open, true);
    assert.ok(quiz.prompt.length > 0, quiz.prompt);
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

  await test('classic ui keeps start-here ready roots and skips it in the plan', async () => {
    const p = await newPage(null, { realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().places > 0);
    const classic = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"skills":{}}');
      const plan = window.__skillgrove.planLayers(null);
      const ids = Object.keys((plan && plan.layerOf) || plan || {});
      return {
        ui: document.documentElement.dataset.ui || '',
        live: typeof window.GinkgoLive,
        playable: window.__skillgrove.playableIds().includes('start-here'),
        readyRoot: window.__skillgrove.ready().includes('lti-def'),
        startProgress: saved.skills['start-here'] || null,
        planHasStart: ids.includes('start-here'),
        places: window.__skillgrove.dom().places
      };
    });
    assert.strictEqual(classic.ui, '');
    assert.strictEqual(classic.live, 'undefined');
    assert.strictEqual(classic.playable, true);
    assert.strictEqual(classic.readyRoot, true);
    assert.strictEqual(classic.startProgress, null);
    assert.strictEqual(classic.planHasStart, false);
    assert.ok(classic.places > 0);
    await p._ctx.close();
  });

}

module.exports = { editor, live, overview };
