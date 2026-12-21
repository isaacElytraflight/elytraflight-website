/**
 * Collections, header, published Ginkgo tree, and course sort.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function collections(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    COLLECTIONS,
    NBOX,
    NCHAPTER,
    sleep,
    openTreeScope,
    closeTreeScope,
    expandScopeCourse,
    pickBoxes,
    waitForAppReady,
    newPage,
    test,
  } = ctx;
  await test('collections: the EE105 course box loads with its chapters', async () => {
    const p = await newPage();

    const collections = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;
      return {
        boxCount: Object.keys(sg.collections.boxById()).length,
        courseBox: sg.collections.boxById()['ee105-ucb'],
        chapterBoxes: Object.values(sg.collections.boxById()).filter(b => b.kind === 'chapter'),
        skillMappings: sg.collections.skillToBoxes()
      };
    });

    assert(collections, 'collections should be loaded');
    assert.strictEqual(collections.boxCount, NBOX, 'should have every course, textbook, and chapter box');

    assert(collections.courseBox, 'EE105 course box should exist');
    assert.strictEqual(collections.courseBox.kind, 'course');
    assert.strictEqual(collections.courseBox.title, 'Microelectronic devices and circuits');
    assert.strictEqual(collections.courseBox.tab_title, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert.strictEqual(collections.courseBox.children.length, COLLECTIONS.boxes.find(b => b.id === 'ee105-ucb').children.length, 'course should list every EE105 chapter');

    assert.strictEqual(collections.chapterBoxes.length, NCHAPTER, 'should have a chapter box for every chapter');

    const bodeBoxes = collections.skillMappings['bode'];
    assert(bodeBoxes, 'bode skill should be mapped to boxes');
    assert(bodeBoxes.includes('ee105-ch2'), 'bode should be in chapter 2');

    await p._ctx.close();
  });

  await test('collections: getSkillColorIndex returns box color_index', async () => {
    const p = await newPage();

    const colorTests = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;

      return {
        bodeColor: sg.collections.getSkillColorIndex('bode'),
        phasorsColor: sg.collections.getSkillColorIndex('phasors'),
        ch2Box: sg.collections.boxById()['ee105-ch2'],
        ltiColor: sg.collections.getSkillColorIndex('lti-def'),
        ch1Box: sg.collections.boxById()['ee105-ch1']
      };
    });

    assert(colorTests, 'color tests should run');
    assert.strictEqual(colorTests.bodeColor, 2, 'bode should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.phasorsColor, 2, 'phasors should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.ch2Box.color_index, 2, 'chapter 2 box should have color_index 2');
    assert.strictEqual(colorTests.ltiColor, 1, 'lti-def should get color_index 1 from chapter 1');
    assert.strictEqual(colorTests.ch1Box.color_index, 1, 'chapter 1 box should have color_index 1');

    await p._ctx.close();
  });

  await test("rebranded header shows Elytraflight's Skill Tree and the STEM tagline", async () => {
    const p = await newPage();

    const header = await p.evaluate(() => ({
      h1: document.querySelector('h1').textContent,
      sub: document.querySelector('.sub').textContent,
      title: document.title,
      metaDesc: document.querySelector('meta[name="description"]').content,
      ui: document.documentElement.dataset.ui || ''
    }));

    assert.strictEqual(header.h1, "Elytraflight's Skill Tree", 'h1 should say Elytraflight\'s Skill Tree');
    assert(/Master STEM skills/i.test(header.sub), 'subtitle should mention STEM skills');
    assert(/one node at a time/i.test(header.sub), 'subtitle should have tagline');
    assert(/Elytraflight's Skill Tree/i.test(header.title), 'page title should use the product name');
    assert(/STEM/i.test(header.metaDesc), 'meta description should mention STEM');
    assert.strictEqual(header.ui, 'ginkgo');

    await p.screenshot({ path: path.join(SHOTS_DIR, '13_rebranded_header.png') });
    await p._ctx.close();
  });

  await test('scope selector filters the tree and the learning plan', async () => {
    const p = await newPage();
    await openTreeScope(p);

    const controls = await p.evaluate(() => ({
      selects: [...document.querySelectorAll('#hctl select')].map(e => e.id),
      picker: document.getElementById('scopePicker') && document.getElementById('scopePicker').tagName,
      oldChapter: !!document.getElementById('chSel'),
      oldBox: !!document.getElementById('boxPicker'),
      oldPlan: !!document.getElementById('planScopePicker'),
      all: !!document.getElementById('scopeAll'),
      none: !!document.getElementById('scopeNone')
    }));
    assert.deepStrictEqual(controls.selects, ['universitySelect'], 'the university selector is the only course-bar select');
    assert.strictEqual(controls.picker, 'DIV');
    assert.strictEqual(controls.oldChapter, false, 'the old chapter filter should be gone');
    assert.strictEqual(controls.oldBox, false, 'the old box filter should be gone');
    assert.strictEqual(controls.oldPlan, false);
    assert(controls.all && controls.none, 'All and None shortcuts should be present');

    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    await p.evaluate(() => {
      document.querySelectorAll('#scopePicker .scope-expand').forEach(btn => {
        if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
      });
    });

    const options = await p.$$eval('#scopePicker .scope-row', rows => rows.map(row => ({
      value: row.querySelector('input').value,
      text: row.querySelector('span').textContent,
      depth: row.classList.contains('depth')
    })));
    const courseAt = options.findIndex(o => o.value === 'ee105-ucb');
    const ch1At = options.findIndex(o => o.value === 'ee105-ch1');
    const ch2At = options.findIndex(o => o.value === 'ee105-ch2');
    assert(courseAt >= 0, 'picker should list the course from collections');
    assert(ch1At > courseAt && ch2At > ch1At, 'chapters should be nested under their course');
    assert(options[ch1At].depth && options[ch2At].depth);
    assert(!options[courseAt].depth);
    assert.strictEqual(options[courseAt].text, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert(/AC Circuits and AC Analysis/.test(options[ch2At].text), options[ch2At].text);
    assert.strictEqual(options.length, NBOX);

    await closeTreeScope(p);
    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'highlighted courses do not build a learning plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(await p.$('#planScopePicker'), null, 'the plan should not grow a second scope selector');
    assert.deepStrictEqual(await p.$$eval('#modal select', els => els.map(e => e.id)), ['planOutside']);
    await p.keyboard.press('Escape');
    await sleep(200);

    await pickBoxes(p, ['ee105-ch2']);
    await closeTreeScope(p);
    const filterResult = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ch2Skills = sg.collections.getBoxDescendantSkills('ee105-ch2');
      return {
        filterActive: JSON.stringify(sg.collections.filter()) === JSON.stringify(['ee105-ch2']),
        planScope: sg.collections.scope(),
        stored: localStorage.getItem('skilltree.planscope.v1'),
        ch2SkillCount: ch2Skills.length,
        bode: ch2Skills.includes('bode'),
        lti: ch2Skills.includes('lti-def')
      };
    });
    assert(filterResult.filterActive, 'tree filter should follow the scope');
    assert.deepStrictEqual(filterResult.planScope, ['ee105-ch2'], 'plan scope should follow the same selection');
    assert.deepStrictEqual(JSON.parse(filterResult.stored), { v: 2, boxes: ['ee105-ch2'] });
    assert.strictEqual(filterResult.bode, true, 'a chapter skill stays in the selected box');
    assert.strictEqual(filterResult.lti, false, 'a skill outside the chapter is outside the selected box');

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'a chapter highlight still does not build a plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    await p.keyboard.press('Escape');
    await sleep(200);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    await openTreeScope(p);
    await expandScopeCourse(p, 'ee105-ucb');
    const kept = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      scope: window.__skillgrove.collections.scope(),
      bode: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2').includes('bode'),
      lti: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2').includes('lti-def')
    }));
    assert.deepStrictEqual(kept.checked, ['ee105-ch2'], 'scope should survive reload');
    assert.deepStrictEqual(kept.scope, ['ee105-ch2']);
    assert.strictEqual(kept.bode, true, 'a chapter skill stays in the selected box');
    assert.strictEqual(kept.lti, false, 'a skill outside the chapter is outside the selected box');

    await pickBoxes(p, ['ee105-ucb']);
    const course = await p.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      members: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb').length
    }));
    assert.deepStrictEqual(course.scope, ['ee105-ucb']);
    assert.ok(course.members > 0, 'every EE 105 skill stays in the selected course');

    await openTreeScope(p);
    await p.click('#scopeAll');
    await sleep(150);
    await closeTreeScope(p);
    const cleared = await p.evaluate(() => ({
      stored: JSON.parse(localStorage.getItem('skilltree.planscope.v1')),
      scope: window.__skillgrove.collections.scope()
    }));
    assert.deepStrictEqual(cleared.stored, { v: 2, all: true });
    assert.strictEqual(cleared.scope, null);
    await p.screenshot({ path: path.join(SHOTS_DIR, '16_scope_selector.png') });
    await p._ctx.close();
  });

  await test('multi-box skills: skill in multiple boxes handled correctly', async () => {
    const p = await newPage();

    const multiBoxTest = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ltiDef = sg.collections.skillToBoxes()['lti-def'];
      const bode = sg.collections.skillToBoxes()['bode'];

      const inCh1 = sg.collections.skillInBox('lti-def', 'ee105-ch1');
      const inCourse = sg.collections.skillInBox('lti-def', 'ee105-ucb');
      const notInCh2 = !sg.collections.skillInBox('lti-def', 'ee105-ch2');

      return {
        ltiDefBoxes: ltiDef,
        bodeBoxes: bode,
        inCh1,
        inCourse,
        notInCh2
      };
    });

    assert(Array.isArray(multiBoxTest.ltiDefBoxes), 'lti-def should have box array');
    assert(multiBoxTest.ltiDefBoxes.includes('ee105-ch1'), 'lti-def should be in ch1');
    assert(multiBoxTest.bodeBoxes.includes('ee105-ch2'), 'bode should be in ch2');
    assert(multiBoxTest.inCh1, 'skillInBox should return true for direct membership');
    assert(multiBoxTest.inCourse, 'skillInBox should return true for parent course');
    assert(multiBoxTest.notInCh2, 'skillInBox should return false for wrong chapter');

    await p._ctx.close();
  });
}

async function published(ctx) {
  const {
    assert,
    newPage,
    test,
  } = ctx;
  await test('the published tree loads and renders', async () => {
    const p = await newPage(null, { realTree: true });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 100, { timeout: 20000 });
    const report = await p.evaluate(() => ({
      leaves: window.GinkgoLive.stats().leaves,
      note: document.getElementById('playableNote').textContent,
      ui: document.documentElement.dataset.ui || ''
    }));
    assert.strictEqual(report.ui, 'ginkgo');
    assert(report.leaves > 100, 'published tree rendered ' + report.leaves + ' leaves');
    assert(/\d+ of \d+ skills ready/.test(report.note), report.note);
    await p._ctx.close();
  });
}

async function courseSort(ctx) {
  const {
    assert,
    sleep,
    openTreeScope,
    closeTreeScope,
    expandScopeCourse,
    newPage,
    test,
  } = ctx;
  await test('completed courses sort above incomplete courses in tree scope', async () => {
    const p = await newPage(null, { unplayable: ['fix-c01'] });
    const courseOrder = () => p.evaluate(() => {
      const sg = window.__skillgrove;
      const boxes = sg.collections.data().boxes || [];
      const child = new Set();
      boxes.forEach(b => (b.children || []).forEach(id => child.add(id)));
      const tops = boxes.filter(b => !child.has(b.id));
      const playable = new Set(sg.playableIds());
      const done = box => {
        const ids = sg.collections.getBoxDescendantSkills(box.id);
        return ids.length > 0 && ids.every(id => playable.has(id));
      };
      const expected = tops.filter(done).map(b => b.id).concat(tops.filter(b => !done(b)).map(b => b.id));
      const catalog = tops.map(b => b.id);
      const shown = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => row.querySelector('input').value);
      return { expected, catalog, shown };
    });

    await openTreeScope(p);
    const first = await courseOrder();
    assert.deepStrictEqual(first.shown, first.expected, 'completed courses stay above incomplete ones');
    assert.notDeepStrictEqual(first.shown, first.catalog, 'playability actually moves a course');
    await expandScopeCourse(p, 'ee105-ucb');
    const eeKids = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.data().boxes;
      const ee = boxes.find(b => b.id === 'ee105-ucb');
      const rows = [...document.querySelectorAll('#scopeChapters-ee105-ucb .scope-row input')].map(inp => inp.value);
      return { want: ee.children || [], rows };
    });
    assert.deepStrictEqual(eeKids.rows, eeKids.want, 'chapters keep their original order under a moved course');

    await closeTreeScope(p);
    await openTreeScope(p);
    const second = await courseOrder();
    assert.deepStrictEqual(second.shown, first.shown, 'opening tree scope again keeps the course order');

    await p.evaluate(() => { window.__skillgrove.refreshAll(); window.__skillgrove.refreshAll(); });
    const after = await courseOrder();
    assert.deepStrictEqual(after.shown, first.expected);

    await p.setViewport({ width: 390, height: 600, isMobile: true, hasTouch: true });
    await sleep(300);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    await closeTreeScope(p);
    await openTreeScope(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel && panel.hidden) document.getElementById('scopeToggle').click();
    });
    const phone = await p.evaluate(() => {
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth') && !row.hidden);
      const firstRow = rows[0] ? rows[0].getBoundingClientRect() : null;
      return {
        vw: innerWidth, vh: innerHeight,
        scrollW: document.documentElement.scrollWidth,
        top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right,
        ct: close.top, cb: close.bottom, cr: close.right, cw: close.width, ch: close.height,
        rowTop: firstRow && firstRow.top,
        rowLeft: firstRow && firstRow.left, rowRight: firstRow && firstRow.right,
        n: rows.length
      };
    });
    assert.strictEqual(phone.vw, 390);
    assert.strictEqual(phone.vh, 600);
    assert.ok(phone.scrollW <= phone.vw + 2, 'phone page does not scroll sideways ' + JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.vh + 1 && phone.left >= -1 && phone.right <= phone.vw + 1, 'tree scope fits 390x600 ' + JSON.stringify(phone));
    assert.ok(phone.ch > 10 && phone.cw > 40 && phone.ct >= -1 && phone.cb <= phone.vh + 1 && phone.cr <= phone.vw + 1, 'close stays on screen ' + JSON.stringify(phone));
    assert.ok(phone.n > 0 && phone.rowTop >= phone.top - 1, 'the course list starts inside the dialog ' + JSON.stringify(phone));
    assert.ok(phone.rowLeft >= phone.left - 1 && phone.rowRight <= phone.right + 1, 'course rows stay inside the dialog ' + JSON.stringify(phone));
    const phoneOrder = await courseOrder();
    assert.deepStrictEqual(phoneOrder.shown, first.expected, 'phone course order matches the desktop order');
    await p._ctx.close();
  });
}

module.exports = { collections, published, courseSort };
