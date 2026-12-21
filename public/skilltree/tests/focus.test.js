/**
 * Focus URL, the course checklist, and collapsed chapters.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function url(ctx) {
  const {
    assert,
    BASE_URL,
    NSKILL,
    sleep,
    openTreeScope,
    newPage,
    store,
    T,
    now,
    DAY,
    flushMeasure,
    eventRows,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('bare URL restores saved focus, and a new profile asks you to pick courses', async () => {
    const saved = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    saved.scope = { v: 2, boxes: ['me132', 'nlo-tugraz'] };
    const p = await openClassic(saved);
    await openTreeScope(p);
    const restored = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope
    }));
    assert.strictEqual(restored.focus, 'me132,nlo');
    assert.deepStrictEqual(restored.scope, ['me132', 'nlo-tugraz']);
    assert.deepStrictEqual(restored.checked, ['me132', 'nlo-tugraz']);
    assert.deepStrictEqual(restored.stored, { v: 2, boxes: ['me132', 'nlo-tugraz'] });

    const fresh = await openClassic();
    await openTreeScope(fresh);
    const empty = await fresh.evaluate(() => {
      const prompt = document.getElementById('focusPrompt');
      const panel = document.getElementById('scopePanel');
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        focus: new URLSearchParams(location.search).get('focus'),
        scope: window.__skillgrove.collections.scope(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        tiles: document.querySelectorAll('#world .tile').length,
        promptHidden: !!(prompt && prompt.hidden),
        open: panel && !panel.hidden,
        button: document.getElementById('scopeToggle').textContent,
        saved: raw,
        hasScope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        mirror: localStorage.getItem('skilltree.planscope.v1'),
        checked: document.querySelectorAll('#scopePicker input:checked').length,
        boxes: document.querySelectorAll('#scopePicker input').length
      };
    });
    assert.strictEqual(empty.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(empty.scope, null, 'a new profile selects every course');
    assert.strictEqual(empty.tiles, NSKILL, 'a new profile draws every skill');
    assert.strictEqual(empty.dimmed, 0);
    assert.strictEqual(empty.open, false, 'the course checklist stays closed when everything is selected');
    assert.strictEqual(empty.promptHidden, true);
    assert.strictEqual(empty.button, 'All boxes');
    assert.strictEqual(empty.saved, null, 'the everything default is not written as a saved scope');
    assert.strictEqual(empty.hasScope, false);
    assert.strictEqual(empty.mirror, null);
    assert.strictEqual(empty.checked, empty.boxes);
    assert.ok(empty.boxes > 0);
    await fresh._ctx.close();
    await p._ctx.close();
  });

  await test('checklist updates the focus URL in place and saves last focus', async () => {
    const p = await openClassic();
    const before = await p.evaluate(() => {
      window.__navStamp = 'stay';
      return history.length;
    });
    await openTreeScope(p);
    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="ee105-ucb"]').click();
    });
    await sleep(150);
    const after = await p.evaluate(() => ({
      stamp: window.__navStamp,
      hist: history.length,
      focus: new URLSearchParams(location.search).get('focus'),
      scope: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      mirror: JSON.parse(localStorage.getItem('skilltree.planscope.v1'))
    }));
    assert.strictEqual(after.stamp, 'stay', 'changing focus does not reload the page');
    assert.strictEqual(after.hist, before, 'replaceState does not add a history entry');
    assert.strictEqual(after.focus, 'ee105');
    assert.deepStrictEqual(after.scope, { v: 2, boxes: ['ee105-ucb'] });
    assert.deepStrictEqual(after.mirror, after.scope);
    await p._ctx.close();
  });

  await test('unknown focus ids are dropped and an explicit focus link wins', async () => {
    const p = await openClassic();
    await p.goto(BASE_URL + '?ui=classic&focus=me132,not-a-course,ee105-ucb', { waitUntil: 'networkidle0' });
    await sleep(400);
    const cleaned = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope
    }));
    assert.strictEqual(cleaned.focus, 'ee105,me132');
    assert.deepStrictEqual(cleaned.scope, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(cleaned.stored.boxes, ['ee105-ucb', 'me132']);

    await p.goto(BASE_URL + '?ui=classic&focus=', { waitUntil: 'networkidle0' });
    await sleep(400);
    const blank = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(blank.focus, '');
    assert.deepStrictEqual(blank.scope, []);
    assert.deepStrictEqual(blank.stored, { v: 2, boxes: [] });
    assert.strictEqual(blank.tiles, 0, 'an explicit empty focus does not fall back to everything');
    assert.strictEqual(blank.dimmed, 0);

    await p.goto(BASE_URL + '?ui=classic&focus=nlo,ee105-ch2,me132/m1', { waitUntil: 'networkidle0' });
    await sleep(400);
    const chapters = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope()
    }));
    assert.strictEqual(chapters.focus, 'ee105-ch2,me132/m1,nlo');
    assert.deepStrictEqual(chapters.scope, ['ee105-ch2', 'me132/m1', 'nlo-tugraz']);

    const oldAll = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    oldAll.scope = { v: 2, all: true };
    const legacy = await openClassic(oldAll);
    assert.strictEqual(await legacy.evaluate(() => new URLSearchParams(location.search).get('focus')), 'all');
    assert.strictEqual(await legacy.evaluate(() => window.__skillgrove.collections.scope()), null);
    assert.deepStrictEqual((await store(legacy)).scope, { v: 2, all: true });
    await legacy._ctx.close();
    await p._ctx.close();
  });

  await test('to-do items survive a focus change and queueing follows the URL focus', async () => {
    const p = await openClassic(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'lti-def');
      window.__skillgrove.collections.setSelected(['me132']);
    });
    await sleep(150);
    const kept = await p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id));
    assert.deepStrictEqual(kept, ['lti-def']);
    assert.strictEqual(await p.evaluate(() => new URLSearchParams(location.search).get('focus')), 'me132');
    const added = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(added, 0, 'queueing does not use the focused course when there is no saved plan');
    assert.deepStrictEqual(after.map(it => it.id), ['lti-def'], 'a focus change does not remove to-do items');
    await p._ctx.close();
  });

  await test('course chapters start collapsed and the course checkbox still selects the course', async () => {
    const p = await openClassic();
    await openTreeScope(p);
    const closed = await p.evaluate(() => {
      const ids = (() => {
        const boxes = Object.values(window.__skillgrove.collections.boxById());
        const child = new Set();
        boxes.forEach(box => (box.children || []).forEach(id => child.add(id)));
        return boxes.filter(box => !child.has(box.id)).map(box => box.id);
      })();
      return {
        rows: ids.map(id => {
          const box = document.getElementById('scopeChapters-' + id);
          const btn = document.querySelector('button[aria-controls="scopeChapters-' + id + '"]');
          return {
            id,
            hidden: !!(box && box.hidden),
            expanded: btn && btn.getAttribute('aria-expanded'),
            label: btn && btn.getAttribute('aria-label')
          };
        })
      };
    });
    closed.rows.forEach(row => {
      assert.strictEqual(row.hidden, true, row.id + ' chapters should start collapsed');
      assert.strictEqual(row.expanded, 'false', row.id);
      assert(/show chapters/i.test(row.label), row.label);
    });
    if (await p.$eval('#treeScopeBack', el => el.hidden)) await p.click('#treeScopeBtn');
    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="ee105-ucb"]').click();
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
    });
    await sleep(100);
    const checked = await p.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      stillHidden: document.getElementById('scopeChapters-ee105-ucb').hidden,
      focus: new URLSearchParams(location.search).get('focus')
    }));
    assert.deepStrictEqual(checked.scope, ['ee105-ucb']);
    assert.strictEqual(checked.stillHidden, true);
    assert.strictEqual(checked.focus, 'ee105');
    // The course list lives in the header scope dialog, which starts closed.
    // A key cannot reach a chapter button until that dialog is open.
    await openTreeScope(p);
    await p.focus('button[aria-controls="scopeChapters-ee105-ucb"]');
    await p.keyboard.press('Enter');
    await sleep(50);
    const opened = await p.evaluate(() => {
      const box = document.getElementById('scopeChapters-ee105-ucb');
      const btn = document.querySelector('button[aria-controls="scopeChapters-ee105-ucb"]');
      const chapter = box.querySelector('input[value="ee105-ch2"]');
      return {
        hidden: box.hidden,
        expanded: btn.getAttribute('aria-expanded'),
        visible: !!(chapter && chapter.offsetParent)
      };
    });
    assert.strictEqual(opened.hidden, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.strictEqual(opened.visible, true, 'an expanded chapter checkbox is on screen');
    await p.keyboard.press('Space');
    await sleep(50);
    assert.strictEqual(await p.$eval('#scopeChapters-ee105-ucb', e => e.hidden), true);
    p._eventPosts.length = 0;
    await p.goto(BASE_URL + '?ui=classic&skill=bode&focus=ee105', { waitUntil: 'networkidle0' });
    await sleep(400);
    const deep = await p.evaluate(() => ({
      open: document.getElementById('panel').classList.contains('open'),
      title: document.getElementById('panelTitle').textContent,
      focus: new URLSearchParams(location.search).get('focus'),
      skill: new URLSearchParams(location.search).get('skill')
    }));
    assert.strictEqual(deep.open, true);
    assert(/Bode plots/.test(deep.title));
    assert.strictEqual(deep.focus, 'ee105');
    assert.strictEqual(deep.skill, 'bode');
    await flushMeasure(p);
    const linked = eventRows(p).filter(r => r.kind === 'skill_open' && r.skill_id === 'bode');
    assert(linked.length >= 1, 'a ?skill= link is counted after measurement starts');
    await p.goto(BASE_URL + '?ui=classic&skill=not-a-skill', { waitUntil: 'networkidle0' });
    await sleep(400);
    const dropped = await p.evaluate(() => ({
      skill: new URLSearchParams(location.search).has('skill'),
      open: document.getElementById('panel').classList.contains('open')
    }));
    assert.strictEqual(dropped.skill, false);
    assert.strictEqual(dropped.open, false);
    await p._ctx.close();
  });
}

module.exports = { url };
