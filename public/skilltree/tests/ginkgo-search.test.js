/**
 * Ginkgo Phase 6 search: open, filter, select, keyboard, and lazy DOM.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

const { liveHelpers } = require('./ginkgo-live-helpers');

async function search(ctx) {
  const {
    path,
    assert,
    BASE_URL,
    clickReady,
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
    await clickReady(p, '#startBtn');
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

  await test('ginkgo phase 6 lazy DOM and 390x600 layout', async () => {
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

  await test('ginkgo search filters on input and a second open reuses the index', async () => {
    const p = await openGinkgoLive();
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    const empty = await p.evaluate(() => ({
      ready: window.__skillgrove.searchIndexReady(),
      rows: document.querySelectorAll('#ginkgoSearchList .ginkgo-search-row').length
    }));
    assert.strictEqual(empty.ready, true);
    assert.ok(empty.rows > 0, JSON.stringify(empty));
    await p.type('#ginkgoSearchInput', 'bode');
    await p.waitForFunction(() => {
      const row = document.querySelector('#ginkgoSearchList .ginkgo-search-row');
      return row && /bode/i.test(row.textContent || '');
    });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('ginkgoSearchBack').hidden);
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#ginkgoSearchList .ginkgo-search-row').length), 0);
    await p.click('#ginkgoSearchBtn');
    await p.waitForSelector('#ginkgoSearchList .ginkgo-search-row');
    const again = await p.evaluate(() => ({
      ready: window.__skillgrove.searchIndexReady(),
      query: document.getElementById('ginkgoSearchInput').value,
      rows: document.querySelectorAll('#ginkgoSearchList .ginkgo-search-row').length
    }));
    assert.strictEqual(again.ready, true, 'a second Search open reuses the index');
    assert.strictEqual(again.query, '', 'reopening Search clears the previous query');
    assert.ok(again.rows > 0, JSON.stringify(again));
    await p._ctx.close();
  });
}

module.exports = { search };
