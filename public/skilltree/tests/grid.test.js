/**
 * Grid focus and the grid that stays unbuilt until it is opened.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function focus(ctx) {
  const {
    assert,
    BASE_URL,
    sleep,
    allowComingSoon,
    pickBoxes,
    openTreeScope,
    openGrid,
    gridFocusState,
    assertPartialGrid,
    waitForAppReady,
    newPage,
    test,
  } = ctx;
    await test('grid view with one focus shows only that course', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105');
    const state = await gridFocusState(p);
    assert.strictEqual(state.focus, 'ee105');
    assert.deepStrictEqual(state.scope, ['ee105-ucb']);
    assertPartialGrid(state, 'ee105');
    assert(state.shown.includes('bode'), 'a shared EE 105 skill stays on the grid');
    state.collapsed.forEach(row => assert.strictEqual(row.hidden, true, row.id + ' chapters stay collapsed in grid view'));
    await p._ctx.close();
  });

  await test('grid view with several focuses shows only those courses', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105,me132');
    const state = await gridFocusState(p);
    assert.strictEqual(state.focus, 'ee105,me132');
    assert.deepStrictEqual(state.scope, ['ee105-ucb', 'me132']);
    assertPartialGrid(state, 'ee105+me132');
    const onlyEe = await p.evaluate(() => window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb'));
    const onlyMe = await p.evaluate(() => window.__skillgrove.collections.getBoxDescendantSkills('me132'));
    assert(state.shown.some(id => onlyMe.includes(id) && !onlyEe.includes(id)), 'an ME 132-only skill is on the grid');
    assert(state.shown.some(id => onlyEe.includes(id) && !onlyMe.includes(id)), 'an EE 105-only skill is on the grid');
    assert(!state.shown.some(id => !onlyEe.includes(id) && !onlyMe.includes(id)), 'a skill from neither course is hidden');
    await p._ctx.close();
  });

  await test('grid view with focus=all shows every course, and no focus selects everything without saving it', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=all');
    const all = await gridFocusState(p);
    assert.strictEqual(all.focus, 'all');
    assert.strictEqual(all.scope, null);
    assert.strictEqual(all.gridOn, true);
    assert.strictEqual(all.visibleTiles, all.totalTiles, 'focus=all lists every grid tile');
    assert.strictEqual(all.gridVisibleDimmed, 0, 'focus=all does not dim the grid');
    assert.strictEqual(all.treeDimmed, 0, 'focus=all does not dim the tree');
    assert.strictEqual(all.same, true, 'focus=all grid skills match the tree');
    assert(all.totalTiles > 0);

    await p.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'grid' }));
    });
    await p.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(400);
    const none = await gridFocusState(p);
    assert.strictEqual(none.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(none.scope, null, 'a new profile selects every course');
    assert.strictEqual(none.gridOn, true);
    assert.ok(none.treeTiles > 0, 'a new profile draws the tree');
    assert.strictEqual(none.treeDimmed, 0, 'everything stays undimmed on the tree');
    assert.strictEqual(none.gridVisibleDimmed, 0, 'in-focus grid tiles stay undimmed');
    const stamped = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        scope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        mirror: localStorage.getItem('skilltree.planscope.v1')
      };
    });
    assert.strictEqual(stamped.scope, false, 'the everything default is not stored as a scope');
    assert.strictEqual(stamped.mirror, null, 'the everything default is not written to the planscope mirror');
    await p._ctx.close();
  });

  await test('switching focus updates the grid immediately and switching views keeps it', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105');
    const ee = await gridFocusState(p);
    assertPartialGrid(ee, 'start ee105');
    const hist = await p.evaluate(() => {
      window.__stay = 'grid-focus';
      return history.length;
    });
    await openTreeScope(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
      document.querySelector('#scopePicker input[value="me132"]').click();
    });
    await sleep(200);
    const both = await gridFocusState(p);
    assert.strictEqual(await p.evaluate(() => window.__stay), 'grid-focus', 'changing focus does not reload the page');
    assert.strictEqual(await p.evaluate(() => history.length), hist, 'changing focus does not add a history entry');
    assert.strictEqual(both.focus, 'ee105,me132');
    assertPartialGrid(both, 'add me132');
    assert(both.shown.length > ee.shown.length, 'adding a course adds its skills to the grid');

    await pickBoxes(p, ['me132']);
    const me = await gridFocusState(p);
    assert.strictEqual(me.focus, 'me132');
    assert.deepStrictEqual(me.scope, ['me132']);
    assertPartialGrid(me, 'switch to me132');
    const eeOnly = ee.shown.filter(id => !me.shown.includes(id));
    assert(eeOnly.length > 0, 'leaving EE 105 removes its skills from the grid');

    await p.evaluate(() => document.getElementById('vTree').click());
    await sleep(100);
    const onTree = await gridFocusState(p);
    assert.strictEqual(onTree.treeOn, true);
    assert.strictEqual(onTree.gridOn, false);
    assert.strictEqual(onTree.focus, 'me132');
    onTree.collapsed.forEach(row => assert.strictEqual(row.hidden, true, row.id + ' stays collapsed after leaving the grid'));

    await openTreeScope(p);
    await p.evaluate(() => document.querySelector('button[aria-controls="scopeChapters-me132"]').click());
    await sleep(50);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await sleep(100);
    const back = await gridFocusState(p);
    assert.strictEqual(back.gridOn, true);
    assert.strictEqual(back.focus, 'me132');
    assertPartialGrid(back, 'back on the grid');
    const meChapters = back.collapsed.find(row => row.id === 'me132');
    assert.strictEqual(meChapters.hidden, false, 'an expanded chapter list stays open in both views');
    back.collapsed.filter(row => row.id !== 'me132').forEach(row => assert.strictEqual(row.hidden, true, row.id + ' stays collapsed'));

    await p._ctx.close();
  });

  await test('grid focus scrolls to the visible copy of a shared skill', async () => {
    const p = await newPage();
    await openGrid(p, '?skill=bode&focus=me132');
    await p.waitForFunction(() => {
      const app = globalThis.SkillgroveApp;
      if (app && typeof app.fillAllGridSections === 'function') app.fillAllGridSections();
      const vis = [...document.querySelectorAll('#gridView .tile[data-id="bode"]')].find(t => t.offsetParent);
      if (!vis) return false;
      const grid = document.getElementById('gridView').getBoundingClientRect();
      const r = vis.getBoundingClientRect();
      return r.top >= grid.top - 4 && r.bottom <= grid.bottom + 4;
    }, { timeout: 4000 });
    const placed = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#gridView .tile[data-id="bode"]')];
      const vis = tiles.find(t => t.offsetParent);
      return {
        copies: tiles.length,
        hidden: tiles.filter(t => !t.offsetParent).length,
        box: vis.closest('.gsec').dataset.box
      };
    });
    assert(placed.copies > 1, 'bode sits in more than one chapter');
    assert(placed.hidden >= 1, 'the out-of-focus copy stays hidden');
    assert(placed.box.startsWith('me132'), placed.box);
    await p._ctx.close();
  });
}

async function lazy(ctx) {
  const {
    assert,
    newPage,
    test,
  } = ctx;
    await test('b1 grid stays unbuilt until it is opened', async () => {
    const p = await newPage(null);
    const before = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.strictEqual(before.tiles, 0);
    assert.strictEqual(before.sections, 0);
    assert.strictEqual(before.hidden, true);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const opened = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.ok(opened.tiles > 0);
    assert.ok(opened.sections > 0);
    assert.strictEqual(opened.hidden, false);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const again = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.strictEqual(again, opened.sections);
    await p._ctx.close();
  });

  await test('b1 scope change leaves an unopened grid empty', async () => {
    const p = await newPage(null);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const empty = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.strictEqual(empty, 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const opened = await p.evaluate(() => {
      const secs = [...document.querySelectorAll('#gridView .gsec')];
      return {
        tiles: document.querySelectorAll('#gridView .tile').length,
        hiddenSections: secs.filter(sec => sec.style.display === 'none').length,
        shown: secs.filter(sec => sec.style.display !== 'none').length
      };
    });
    assert.ok(opened.tiles > 0);
    assert.ok(opened.hiddenSections > 0);
    assert.ok(opened.shown > 0);
    await p._ctx.close();
  });

  await test('b1 scope change rebuilds an open grid', async () => {
    const p = await newPage(null);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const first = await p.evaluateHandle(() => document.querySelector('#gridView .tile'));
    const before = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const connected = await p.evaluate(el => el.isConnected, first);
    const after = await p.evaluate(() => ({
      sections: document.querySelectorAll('#gridView .gsec').length,
      tiles: document.querySelectorAll('#gridView .tile').length
    }));
    assert.strictEqual(connected, false);
    assert.strictEqual(after.sections, before);
    assert.ok(after.tiles > 0);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const twice = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.strictEqual(twice, before);
    await p._ctx.close();
  });

  await test('grid open paints tile fill and a second open rebuilds after unmount', async () => {
    const p = await newPage();
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    const opened = await p.evaluate(() => {
      const tile = document.querySelector('#gridView .tile[data-id]');
      return {
        tiles: document.querySelectorAll('#gridView .tile').length,
        fill: tile ? tile.style.getPropertyValue('--fill') : '',
        label: tile ? tile.getAttribute('aria-label') : '',
        sections: document.querySelectorAll('#gridView .gsec').length
      };
    });
    assert.ok(opened.tiles > 0, JSON.stringify(opened));
    assert.ok(opened.sections > 0, JSON.stringify(opened));
    assert.ok(opened.fill, 'a mounted tile already has its tier fill');
    assert.ok(opened.label, 'a mounted tile keeps its accessible name');
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const filtered = await p.evaluate(() => {
      const secs = [...document.querySelectorAll('#gridView .gsec')];
      return {
        hiddenSections: secs.filter(sec => sec.style.display === 'none').length,
        shown: secs.filter(sec => sec.style.display !== 'none').length
      };
    });
    assert.ok(filtered.hiddenSections > 0, JSON.stringify(filtered));
    assert.ok(filtered.shown > 0, JSON.stringify(filtered));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('gridView').hidden === true);
    const closed = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.strictEqual(closed, 0, 'leaving Grid releases the tiles');
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const again = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.ok(again > 0, 'a second Grid open rebuilds the tiles');
    await p._ctx.close();
  });

  await test('b1 reload with the grid view builds it', async () => {
    const p = await newPage(null, { ui: { view: 'grid' } });
    const state = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.ok(state.tiles > 0);
    assert.strictEqual(state.hidden, false);
    await p._ctx.close();
  });

  await test('lazy grid builds nearby sections first and fills the rest on scroll', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    const opened = await p.evaluate(() => {
      const grid = document.getElementById('gridView');
      return {
        tiles: document.querySelectorAll('#gridView .tile').length,
        sections: document.querySelectorAll('#gridView .gsec').length,
        nodes: grid.querySelectorAll('*').length,
        pending: document.querySelectorAll('#gridView .ggrid[data-pending="1"]').length
      };
    });
    assert.ok(opened.sections > 8, JSON.stringify(opened));
    assert.ok(opened.tiles > 0, JSON.stringify(opened));
    assert.ok(opened.pending > 0, 'off-screen chapters stay unfilled on open');
    assert.ok(opened.nodes < 8000, 'initial Grid DOM stays under the lazy cap: ' + opened.nodes);
    await p.evaluate(() => {
      const grid = document.getElementById('gridView');
      grid.scrollTop = grid.scrollHeight;
    });
    await p.waitForFunction((before) => document.querySelectorAll('#gridView .tile').length > before, {}, opened.tiles);
    const scrolled = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.ok(scrolled > opened.tiles, 'scrolling mounts later Grid tiles');
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const filtered = await p.evaluate(() => {
      const secs = [...document.querySelectorAll('#gridView .gsec')];
      return {
        hiddenSections: secs.filter(sec => sec.style.display === 'none').length,
        shown: secs.filter(sec => sec.style.display !== 'none').length
      };
    });
    assert.ok(filtered.hiddenSections > 0, JSON.stringify(filtered));
    assert.ok(filtered.shown > 0, JSON.stringify(filtered));
    const jumped = await p.evaluate(() => {
      const ids = window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb') || [];
      const id = ids[ids.length - 1];
      window.SkillgroveApp.selectSkill(id, true);
      const tile = window.SkillgroveApp.ensureGridSkill(id);
      return { id: id, found: !!(tile && tile.dataset.id === id) };
    });
    assert.strictEqual(jumped.found, true, 'jump-to-skill mounts the target tile');
    const hiddenJump = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.skillToBoxes() || {};
      const inCourse = new Set(window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb') || []);
      const hiddenId = Object.keys(boxes).find(id => !inCourse.has(id));
      const tile = hiddenId ? window.SkillgroveApp.ensureGridSkill(hiddenId) : 'missing';
      return { hiddenId: hiddenId, tile: tile && tile.dataset ? tile.dataset.id : tile };
    });
    assert.ok(hiddenJump.hiddenId, 'the fixture has a skill outside the EE 105 filter');
    assert.strictEqual(hiddenJump.tile, null, 'a filtered-out skill does not return a hidden tile');
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.waitForFunction(() => document.getElementById('gridView').hidden === true);
    const closed = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length
    }));
    assert.strictEqual(closed.tiles, 0);
    assert.strictEqual(closed.sections, 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    const reopened = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      pending: document.querySelectorAll('#gridView .ggrid[data-pending="1"]').length
    }));
    assert.ok(reopened.tiles > 0, JSON.stringify(reopened));
    assert.ok(reopened.pending > 0, 'a second Grid open still leaves off-screen chapters unfilled');
    await p.evaluate(() => document.getElementById('vGrid').click());
    const again = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.ok(again > 0, 'a second Grid click keeps the rebuilt sections');
    await p._ctx.close();
  });

  await test('lazy grid Tab fills the next chapter and a second close leaves no tiles', async () => {
    const p = await newPage(null, { virtual: true, realTree: true, viewport: { width: 1280, height: 800 } });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await p.waitForFunction(() => document.querySelectorAll('#gridView .tile').length > 0);
    const tabbed = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#gridView .tile')].filter(tile => tile.style.display !== 'none');
      const last = tiles[tiles.length - 1];
      last.focus();
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      return {
        filledAfter: document.querySelectorAll('#gridView .tile').length,
        pending: document.querySelectorAll('#gridView .ggrid[data-pending="1"]').length
      };
    });
    assert.ok(tabbed.filledAfter > 0, JSON.stringify(tabbed));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.evaluate(() => document.getElementById('vTree').click());
    const closed = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.strictEqual(closed, 0, 'a second Tree click leaves Grid unmounted');
    await p._ctx.close();
  });

}

module.exports = { focus, lazy };
