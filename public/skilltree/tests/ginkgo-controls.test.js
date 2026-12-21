/**
 * Ginkgo Phase 4 controls: scope framing, compact course panel, grid fallback, and tour sizes.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { liveHelpers } = require('./ginkgo-live-helpers');

async function controls(ctx) {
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
  const {
    openGinkgoLive,
    showCourseBadge,
    searchRowCount,
    searchIsOpen,
    cameraMoved,
    fadedLeafCount,
  } = liveHelpers(ctx);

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
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 }, query: 'ui=classic' });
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

    const tourPage = await newPage(null, { showTour: true, viewport: { width: 1280, height: 800 }, query: 'ui=classic' });
    await tourPage.waitForSelector('#tourCard');
    const tourBody = await tourPage.$eval('#tourBody', el => el.textContent);
    assert.ok(tourBody.includes('Click any skill'), tourBody);
    await tourPage._ctx.close();
  });
}

module.exports = { controls };
