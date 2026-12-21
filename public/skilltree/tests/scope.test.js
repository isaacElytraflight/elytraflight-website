/**
 * Scope picker, university filter, drawn regions, and saved scope.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function picker(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    COLLECTIONS,
    NSKILL,
    NBOX,
    NCHAPTER,
    NCOURSE,
    NTEXTBOOK,
    sleep,
    openTreeScope,
    closeTreeScope,
    expandScopeCourse,
    showGrouped,
    showTree,
    pickBoxes,
    newPage,
    T,
    now,
    DAY,
    showAll,
    openSkill,
    test,
    browser,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('learning plan includes out-of-box prerequisites with star marker', async () => {
    const p = await openClassic();
    
    const prereqTest = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ch2Skills = sg.collections.getBoxDescendantSkills('ee105-ch2');
      
      const allPlayable = sg.playableIds();
      const ch2Playable = ch2Skills.filter(id => allPlayable.includes(id));
      
      const r = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('ignore');
      const ignored = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('master');
      const mastered = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('level2');
      return {
        ch2PlayableCount: ch2Playable.length,
        planScope: r.scope,
        extras: r.extras || [],
        ok: r.ok,
        hasExtras: (r.extras || []).length > 0,
        ignoreExtras: ignored.extras || [],
        ignoreScope: ignored.scope,
        masterExtras: (mastered.extras || []).slice().sort(),
        masterLevel2: mastered.endCounts ? mastered.endCounts[3] : null,
        masterTop: mastered.endCounts ? mastered.endCounts[4] : null
      };
    });
    
    assert(prereqTest.ok, 'plan should succeed');
    assert(prereqTest.planScope > prereqTest.ch2PlayableCount || prereqTest.hasExtras, 
      'plan scope should include extras or be larger than ch2 playable count');
    assert.deepStrictEqual(prereqTest.ignoreExtras, [], 'ignore schedules no outside prerequisites');
    assert.strictEqual(prereqTest.ignoreScope, prereqTest.ch2PlayableCount);
    assert.deepStrictEqual(prereqTest.masterExtras, prereqTest.extras.slice().sort());
    assert.strictEqual(prereqTest.masterLevel2, 0, 'master does not leave outside prerequisites at Level 2');
    assert.strictEqual(prereqTest.masterTop, prereqTest.planScope);
    
    if (prereqTest.hasExtras) {
      await p.evaluate(() => {
        const Sim = window.SkillSim;
        const today = Sim.localISODate(new Date());
        const ex = window.__skillgrove.exams;
        ex.add({ id: 'ex-me', date: Sim.addISODays(today, 7), label: 'ME132', box: 'me132' });
        ex.add({ id: 'ex-ee', date: Sim.addISODays(today, 11), label: 'EE105', box: 'ee105-ucb' });
        window.__skillgrove.setOutsidePrereqs('level2');
        window.__skillgrove.calculatePlan();
      });
      await p.click('#todoPlan');
      await sleep(400);
      const level2 = await p.evaluate(() => {
        const plan = window.__skillgrove.savedPlan();
        const last = plan.sessions[plan.sessions.length - 1];
        const note = document.getElementById('planTierNote');
        const rowNote = document.getElementById('planLastTierNote');
        const bar = document.querySelector('#tierChart title');
        const titles = [...document.querySelectorAll('#tierChart title')].map(t => t.textContent);
        return {
          mode: plan.outsidePrereqs,
          count: plan.outsideLevel2,
          tiers: last.tiers,
          note: note && note.textContent,
          row: rowNote && rowNote.textContent,
          chart: document.getElementById('tierChart').getAttribute('aria-label'),
          bar: titles.some(t => /outside prerequisites/.test(t)),
          extras: (document.getElementById('planExtras') || {}).textContent || '',
          choice: document.getElementById('planOutside').value
        };
      });
      const level2Text = level2.count + ' at Level 2 ' + (level2.count === 1 ? 'is an outside prerequisite' : 'are outside prerequisites') + ' ★';
      assert.strictEqual(level2.mode, 'level2');
      assert.strictEqual(level2.choice, 'level2', 'calculating does not change the dropdown');
      assert(level2.count > 0);
      assert.strictEqual(level2.tiers[3], level2.count);
      assert.strictEqual(level2.note, level2Text);
      assert.strictEqual(level2.row, level2Text);
      assert(level2.chart.indexOf(level2Text) !== -1, level2.chart);
      assert.strictEqual(level2.bar, true, 'the final Level 2 bar carries the outside-prerequisite note');
      assert(/included to Level 2/.test(level2.extras), level2.extras);
      await p.evaluate(() => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        delete cur.savedPlan.outsideLevel2;
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      });
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      const legacy = await p.evaluate(() => ({
        note: !!document.getElementById('planTierNote'),
        row: !!document.getElementById('planLastTierNote'),
        chart: document.getElementById('tierChart').getAttribute('aria-label'),
        extras: (document.getElementById('planExtras') || {}).textContent || ''
      }));
      assert.strictEqual(legacy.note, false, 'a plan saved before the leftover count does not invent one');
      assert.strictEqual(legacy.row, false);
      assert(!/outside prerequisite/.test(legacy.chart), legacy.chart);
      assert(/included to Level 2/.test(legacy.extras), legacy.extras);
      const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions));
      await p.select('#planOutside', 'master');
      await sleep(100);
      assert.strictEqual(await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions)), frozen, 'the dropdown does not recalculate');
      assert.strictEqual(await p.evaluate(() => window.__skillgrove.savedPlan().outsidePrereqs), 'level2');
      await p.click('#planSavePlan');
      await sleep(400);
      const mastered = await p.evaluate(() => {
        const plan = window.__skillgrove.savedPlan();
        const last = plan.sessions[plan.sessions.length - 1].tiers;
        return {
          mode: plan.outsidePrereqs,
          level2: last[3],
          mastered: last[4],
          note: !!document.getElementById('planTierNote'),
          extras: (document.getElementById('planExtras') || {}).textContent || ''
        };
      });
      assert.strictEqual(mastered.mode, 'master');
      assert.strictEqual(mastered.level2, 0);
      assert(mastered.mastered > 0);
      assert.strictEqual(mastered.note, false);
      assert(/included to Mastered/.test(mastered.extras), mastered.extras);
      assert(!/included to Level 2/.test(mastered.extras));
      await p.select('#planOutside', 'ignore');
      await p.click('#planSavePlan');
      await sleep(400);
      const ignored = await p.evaluate(() => {
        const sg = window.__skillgrove;
        const plan = sg.savedPlan();
        const boxes = new Set([
          ...sg.collections.getBoxDescendantSkills('ee105-ucb'),
          ...sg.collections.getBoxDescendantSkills('me132')
        ]);
        const outside = [];
        plan.sessions.forEach(s => s.items.forEach(it => { if (!boxes.has(it.id)) outside.push(it.id); }));
        return {
          mode: plan.outsidePrereqs,
          outside,
          note: (document.getElementById('planIgnoredOutside') || {}).textContent || '',
          extras: !!document.getElementById('planExtras')
        };
      });
      assert.strictEqual(ignored.mode, 'ignore');
      assert.deepStrictEqual(ignored.outside, []);
      assert.strictEqual(ignored.extras, false);
      assert(/already known/.test(ignored.note), ignored.note);
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      assert.strictEqual(await p.$eval('#planOutside', e => e.value), 'ignore', 'the choice survives reload');
      assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.outsideprereqs.v1')), 'ignore');
      await p.evaluate(() => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        delete cur.outsidePrereqs;
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        localStorage.setItem('skilltree.outsideprereqs.v1', 'master');
      });
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      assert.strictEqual(await p.$eval('#planOutside', e => e.value), 'master', 'a signed-out browser falls back to the local choice');
      const synced = await p.evaluate(() => {
        const skill = { bode: { tier: 1, lastPracticed: Date.now(), history: [] } };
        const local = { version: 1, savedAt: 1, skills: skill, outsidePrereqs: 'ignore' };
        const remote = { version: 1, savedAt: 2, skills: skill, outsidePrereqs: 'level2' };
        return window.SkillgroveMigrate.mergeProgress(local, remote).outsidePrereqs;
      });
      assert.strictEqual(synced, 'level2', 'a later save from the other device wins');
      await p.screenshot({ path: path.join(SHOTS_DIR, '19_plan_prereq_extras.png') });
    }

    await p._ctx.close();
  });

  await test('scope selector lists ME 132 and Feedback Systems as independent choices', async () => {
    const p = await openClassic();
    await openTreeScope(p);
    await expandScopeCourse(p, 'me132');
    await expandScopeCourse(p, 'am08');
    const options = await p.$$eval('#scopePicker .scope-row', rows => rows.map(row => ({
      value: row.querySelector('input').value,
      text: row.querySelector('span').textContent
    })));
    const me = options.find(o => o.value === 'me132');
    const book = options.find(o => o.value === 'am08');
    const nlo = options.find(o => o.value === 'nlo-tugraz');
    const ee = options.find(o => o.value === 'ee105-ucb');
    assert(me, 'selector should list the dynamics course');
    assert(book, 'selector should list Feedback Systems');
    assert(nlo, 'selector should list nonlinear optimization');
    assert.strictEqual(ee.text, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert.strictEqual(me.text, 'Dynamic Systems and Feedback (Berkeley ME 132)');
    assert.strictEqual(book.text, 'Feedback Systems (Generic)');
    assert.strictEqual(nlo.text, 'Nonlinear Optimization (TU Graz)');
    assert(!/EECS\s*127/.test(nlo.text), 'the nonlinear optimization label is not this course');
    assert(!/^[ \u00a0└]/.test(me.text) && !/^[ \u00a0└]/.test(book.text), 'both new boxes are top-level choices');
    const meAt = options.findIndex(o => o.value === 'me132');
    const bookAt = options.findIndex(o => o.value === 'am08');
    const eeAt = options.findIndex(o => o.value === 'ee105-ucb');
    assert(eeAt >= 0 && meAt > eeAt && bookAt > meAt, 'the three scopes are siblings, in collection order');
    const meChapters = options.filter(o => o.value.startsWith('me132/'));
    const bookChapters = options.filter(o => o.value.startsWith('am08/'));
    assert.strictEqual(meChapters.length, COLLECTIONS.boxes.find(b => b.id === 'me132').children.length);
    assert.strictEqual(bookChapters.length, COLLECTIONS.boxes.find(b => b.id === 'am08').children.length);
    assert(bookChapters.some(o => o.value === 'am08/ch99' && /Linear algebra, estimation, and adaptation/.test(o.text)));
    assert(meChapters.every(o => o.text.includes('└')));
    assert(bookChapters.every(o => o.text.includes('└')));
    const nesting = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.data().boxes;
      const me = boxes.find(b => b.id === 'me132');
      const book = boxes.find(b => b.id === 'am08');
      return {
        meKind: me.kind,
        bookKind: book.kind,
        meHoldsBook: (me.children || []).includes('am08'),
        bookHoldsMe: (book.children || []).includes('me132')
      };
    });
    assert.strictEqual(nesting.meKind, 'course');
    assert.strictEqual(nesting.bookKind, 'textbook');
    assert.strictEqual(nesting.meHoldsBook, false);
    assert.strictEqual(nesting.bookHoldsMe, false);
    await p._ctx.close();
  });

  async function openUniversityPanel(p) {
    await p.waitForSelector('#treeScopeBtn', { timeout: 10000 });
    if (await p.$eval('#treeScopeBack', el => el.hidden)) await p.click('#treeScopeBtn');
    await p.waitForSelector('#universitySelect', { timeout: 10000 });
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
    });
  }
  async function universityPicker(p) {
    await expandScopeCourse(p, 'me132');
    return p.evaluate(() => {
      const sel = document.getElementById('universitySelect');
      const host = document.getElementById('hctl');
      const label = host && host.querySelector(':scope > .scope-university');
      const tops = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => ({ id: row.querySelector('input').value, hidden: row.hidden }));
      const chapter = document.querySelector('#scopePicker input[value="me132/m1"]');
      return {
        first: label && label.className,
        label: label ? label.textContent : '',
        options: [...sel.options].map(o => ({ value: o.value, text: o.text })),
        value: sel.value,
        tops,
        meChapterHidden: chapter ? chapter.closest('.scope-row').hidden : null,
        selects: [...document.querySelectorAll('#hctl select')].map(e => e.id)
      };
    });
  }

  await test('university filter hides duplicate courses and falls back to generic', async () => {
    const p = await openClassic();
    await openUniversityPanel(p);
    const generic = await universityPicker(p);
    assert.strictEqual(generic.first, 'scope-university');
    assert.ok(generic.label.startsWith('Select university'), generic.label);
    assert.deepStrictEqual(generic.selects, ['universitySelect']);
    assert.deepStrictEqual(generic.options, [
      { value: 'generic', text: 'Generic (textbook)' },
      { value: 'Berkeley', text: 'Berkeley' }
    ]);
    assert.strictEqual(generic.value, 'generic');
    const shown = id => generic.tops.find(row => row.id === id);
    assert.strictEqual(shown('ee105-ucb').hidden, false);
    assert.strictEqual(shown('nlo-tugraz').hidden, false);
    assert.strictEqual(shown('am08').hidden, false);
    assert.strictEqual(shown('me132').hidden, true);
    assert.strictEqual(generic.meChapterHidden, true);
    await p.screenshot({ path: '/opt/cursor/artifacts/university-desktop-generic.png' });

    await p.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const berkeley = await universityPicker(p);
    assert.strictEqual(berkeley.value, 'Berkeley');
    const shownB = id => berkeley.tops.find(row => row.id === id);
    assert.strictEqual(shownB('ee105-ucb').hidden, false);
    assert.strictEqual(shownB('nlo-tugraz').hidden, false);
    assert.strictEqual(shownB('me132').hidden, false);
    assert.strictEqual(shownB('am08').hidden, true);
    assert.strictEqual(berkeley.meChapterHidden, false);
    await p.screenshot({ path: '/opt/cursor/artifacts/university-desktop-berkeley.png' });

    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="me132"]').click();
    });
    await sleep(100);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['me132']);
    await p.select('#universitySelect', 'generic');
    await sleep(150);
    const cleared = await p.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      book: document.querySelector('#scopePicker input[value="am08"]').checked,
      me: document.querySelector('#scopePicker input[value="me132"]').checked
    }));
    assert.deepStrictEqual(cleared.scope, [], 'switching schools drops the hidden version');
    assert.strictEqual(cleared.book, false);
    assert.strictEqual(cleared.me, false);
    await p.evaluate(() => document.querySelector('#scopePicker input[value="am08"]').click());
    await sleep(100);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['am08']);

    const fallback = await p.evaluate(() => {
      const boxes = [
        { id: 'gen', kind: 'textbook', course_key: 'signals', university: null, children: ['gen-ch'] },
        { id: 'gen-ch', kind: 'chapter', children: [] },
        { id: 'tug', kind: 'course', course_key: 'signals', university: 'TU Graz', children: [] },
        { id: 'solo', kind: 'course', children: [] }
      ];
      const api = window.__skillgrove.university;
      return {
        berkeley: api.visibleIds(boxes, 'Berkeley'),
        tugraz: api.visibleIds(boxes, 'TU Graz'),
        generic: api.visibleIds(boxes, 'generic')
      };
    });
    assert.deepStrictEqual(fallback.berkeley, ['gen', 'gen-ch', 'solo']);
    assert.deepStrictEqual(fallback.tugraz, ['tug', 'solo']);
    assert.deepStrictEqual(fallback.generic, ['gen', 'gen-ch', 'solo']);
    await p._ctx.close();

    const phone = await openClassic(null, { viewport: { width: 390, height: 844 } });
    await phone.waitForSelector('#chromeToggle', { timeout: 10000 });
    await phone.click('#chromeToggle');
    await sleep(200);
    await openUniversityPanel(phone);
    await phone.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const fit = await phone.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      const sel = document.getElementById('universitySelect');
      const pr = panel.getBoundingClientRect();
      const sr = sel.getBoundingClientRect();
      return {
        hidden: panel.hidden,
        pl: pr.left, pright: pr.right, pt: pr.top, pb: pr.bottom,
        sl: sr.left, sright: sr.right, st: sr.top, sb: sr.bottom, sh: sr.height, sw: sr.width,
        vw: innerWidth, vh: innerHeight,
        value: sel.value
      };
    });
    assert.strictEqual(fit.hidden, false);
    assert.strictEqual(fit.value, 'Berkeley');
    assert.ok(fit.sh > 10 && fit.sw > 40, JSON.stringify(fit));
    assert.ok(fit.pl >= -1 && fit.pright <= fit.vw + 1, JSON.stringify(fit));
    assert.ok(fit.sl >= -1 && fit.sright <= fit.vw + 1, JSON.stringify(fit));
    assert.ok(fit.st >= -1 && fit.sb <= fit.vh + 1, JSON.stringify(fit));
    await phone.screenshot({ path: '/opt/cursor/artifacts/university-phone.png' });
    await phone._ctx.close();
  });

  await test('university choice persists in progress like night mode', async () => {
    const { mergeProgress, knownUniversity } = require('../migrate.js');
    const later = mergeProgress(
      { version: 1, savedAt: 100, university: 'generic', skills: { a: { tier: 1 } } },
      { version: 1, savedAt: 200, university: 'Berkeley', skills: { a: { tier: 1 } } }
    );
    assert.strictEqual(later.university, 'Berkeley');
    const kept = mergeProgress(
      { version: 1, savedAt: 300, university: 'generic', skills: { a: { tier: 1 } } },
      { version: 1, savedAt: 50, skills: { a: { tier: 1 } } }
    );
    assert.strictEqual(kept.university, 'generic');
    assert.strictEqual(knownUniversity('  Berkeley  '), 'Berkeley');
    assert.strictEqual(knownUniversity(''), null);
    assert.strictEqual(knownUniversity(null), null);

    const p = await openClassic();
    await openUniversityPanel(p);
    await p.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    assert.strictEqual(saved.university, 'Berkeley');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await openUniversityPanel(p);
    const again = await universityPicker(p);
    assert.strictEqual(again.value, 'Berkeley');
    assert.strictEqual(again.tops.find(row => row.id === 'me132').hidden, false);
    assert.strictEqual(again.tops.find(row => row.id === 'am08').hidden, true);
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).university);
    assert.strictEqual(stored, 'Berkeley');
    await p._ctx.close();
  });

  await test('university migration keeps one course version and the skill tier', async () => {
    const both = {
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: 10, history: [] } },
      scope: { v: 2, boxes: ['ee105-ucb', 'me132', 'am08'] }
    };
    const p = await openClassic(both);
    await openUniversityPanel(p);
    const state = await p.evaluate(() => ({
      value: document.getElementById('universitySelect').value,
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier,
      meHidden: document.querySelector('#scopePicker input[value="me132"]').closest('.scope-row').hidden,
      bookHidden: document.querySelector('#scopePicker input[value="am08"]').closest('.scope-row').hidden
    }));
    assert.strictEqual(state.value, 'Berkeley');
    assert.deepStrictEqual(state.scope, ['ee105-ucb', 'me132']);
    assert.strictEqual(state.tier, 2);
    assert.strictEqual(state.meHidden, false);
    assert.strictEqual(state.bookHidden, true);
    await p._ctx.close();

    const generic = {
      version: 1,
      university: 'generic',
      skills: { bode: { tier: 3, lastPracticed: 12, history: [] } },
      scope: { v: 2, boxes: ['me132', 'am08', 'me132/m1', 'am08/ch5'] }
    };
    const q = await openClassic(generic);
    await openUniversityPanel(q);
    const kept = await q.evaluate(() => ({
      value: document.getElementById('universitySelect').value,
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier
    }));
    assert.strictEqual(kept.value, 'generic');
    assert.deepStrictEqual(kept.scope, ['am08', 'am08/ch5']);
    assert.strictEqual(kept.tier, 3);
    await q._ctx.close();

    const hiddenOnly = {
      version: 1,
      university: 'generic',
      skills: { bode: { tier: 2, lastPracticed: 10, history: [] } },
      scope: { v: 2, boxes: ['me132', 'me132/m1'] }
    };
    const r = await openClassic(hiddenOnly);
    const dropped = await r.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier
    }));
    assert.deepStrictEqual(dropped.scope, ['me132', 'me132/m1']);
    assert.strictEqual(dropped.tier, 2);
    await r._ctx.close();
  });

  await test('coming-soon skills stay out of readiness and the learning plan', async () => {
    const p = await openClassic();
    const result = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const playable = new Set(sg.playableIds());
      const ready = sg.ready();
      const full = sg.plan(true, null);
      const me = sg.plan(true, 'me132');
      const book = sg.plan(true, 'am08');
      const practiced = rows => new Set((rows || []).flatMap(row => row.practiced || []));
      const challenged = rows => new Set((rows || []).flatMap(row => (row.challenges || []).map(c => c.id)));
      const used = plan => {
        const ids = new Set([...practiced(plan.rows), ...challenged(plan.rows), ...(plan.extras || []), ...(plan.critical && plan.critical.chain || [])]);
        return [...ids];
      };
      const fullIds = used(full);
      const meIds = used(me);
      const bookIds = used(book);
      const soon = 'optimality-over-convex-set';
      return {
        readySoon: ready.filter(id => !playable.has(id)),
        fullSoon: fullIds.filter(id => !playable.has(id)),
        meSoon: meIds.filter(id => !playable.has(id)),
        bookSoon: bookIds.filter(id => !playable.has(id)),
        fullCount: full.scope,
        playableCount: playable.size,
        fullOk: full.ok,
        meOk: me.ok,
        bookOk: book.ok,
        meHasSoon: meIds.includes(soon),
        meExtras: me.extras || [],
        meExtraInside: (me.extras || []).filter(id => {
          const inBox = sg.collections.getBoxDescendantSkills('me132').includes(id);
          return inBox || !playable.has(id);
        }),
        readyHasSoon: ready.includes(soon),
        queueHasSoon: sg.queue().some(s => s.id === soon || !playable.has(s.id))
      };
    });
    assert.strictEqual(result.fullOk, true, 'full plan should succeed');
    assert.strictEqual(result.meOk, true, 'ME 132 plan should succeed');
    assert.strictEqual(result.bookOk, true, 'Feedback Systems plan should succeed');
    assert.strictEqual(result.fullCount, result.playableCount, 'the plan covers playable skills only');
    assert.deepStrictEqual(result.readySoon, [], 'readiness ignores coming-soon skills');
    assert.deepStrictEqual(result.fullSoon, [], 'coming-soon skills are excluded from the plan');
    assert.deepStrictEqual(result.meSoon, []);
    assert.deepStrictEqual(result.bookSoon, []);
    assert.strictEqual(result.meHasSoon, false);
    assert.strictEqual(result.readyHasSoon, false);
    assert.strictEqual(result.queueHasSoon, false, 'the recommender queue stays on playable skills');
    assert.deepStrictEqual(result.meExtraInside, [], 'an ME 132 plan extra is inside the course or not playable: ' + result.meExtraInside.join(','));

    await openSkill(p, 'optimality-over-convex-set');
    const panel = await p.evaluate(() => ({
      text: document.getElementById('panel').textContent,
      label: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').getAttribute('aria-label'),
      title: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').title,
      soon: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').classList.contains('soon'),
      start: !!document.getElementById('startBtn')
    }));
    assert.strictEqual(panel.soon, false, 'optimality-over-convex-set is playable after NB12');
    assert(!/Coming soon/.test(panel.text));
    assert(!/coming soon/.test(panel.title));
    assert(!/Coming soon, no questions yet/.test(panel.label));
    assert.strictEqual(panel.start, true);
    await p._ctx.close();
  });

  await test('shared skills keep one progress record across boxes', async () => {
    const p = await openClassic(T({
      bode: { tier: 4, lastPracticed: now - DAY, history: [] }
    }));
    await showGrouped(p);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const shared = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      const stored = JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills;
      const boxes = window.__skillgrove.collections.skillToBoxes()['bode'].slice().sort();
      return {
        tiles: tiles.length,
        places: tiles.map(t => t.dataset.place).sort(),
        tiers: tiles.map(t => t.classList.contains('t4')),
        records: Object.keys(stored).filter(id => id === 'bode').length,
        tier: stored.bode && stored.bode.tier,
        boxes,
        fill: tiles.map(t => t.style.getPropertyValue('--fill')),
        pips: tiles.map(t => { const m = t.className.match(/\bt(\d)\b/); return m ? Number(m[1]) : -1; })
      };
    });
    assert.deepStrictEqual(shared.places, ['bode@ee105-ucb', 'bode@me132']);
    assert.deepStrictEqual(shared.boxes, COLLECTIONS.boxes.filter(b => (b.skills || []).includes('bode')).map(b => b.id).sort());
    assert(shared.tiers.every(Boolean), 'every bode clone shows the mastered tier');
    assert.strictEqual(shared.records, 1);
    assert.strictEqual(shared.tier, 4);
    assert.strictEqual(shared.fill[0], shared.fill[1]);
    assert.strictEqual(shared.pips[0], shared.pips[1]);

    const opened = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      const name = tiles[0].querySelector('.name').textContent;
      const snap = () => ({
        title: document.getElementById('panelTitle').textContent,
        pressed: tiles.map(t => t.getAttribute('aria-pressed')),
        sel: tiles.map(t => t.classList.contains('sel'))
      });
      tiles[0].click();
      const afterFirst = snap();
      tiles[1].click();
      return { name, afterFirst, afterSecond: snap() };
    });
    assert.strictEqual(opened.afterFirst.title, opened.name);
    assert.deepStrictEqual(opened.afterFirst.pressed, ['true', 'true']);
    assert.deepStrictEqual(opened.afterFirst.sel, [true, true]);
    assert.strictEqual(opened.afterSecond.title, opened.name);
    assert.deepStrictEqual(opened.afterSecond.pressed, ['true', 'true']);
    assert.deepStrictEqual(opened.afterSecond.sel, [true, true]);

    await p.keyboard.press('Escape');
    await sleep(200);
    const jump = await p.evaluate(() => {
      const tag = document.querySelector('.clone-tag[data-place="bode@ee105-ucb"]');
      tag.click();
      const menu = document.querySelector('.clone-menu');
      const items = [...menu.querySelectorAll('.clone-jump')].map(b => b.textContent);
      menu.querySelector('.clone-jump').click();
      const hot = document.querySelector('#world .tile.clone-hot');
      return {
        text: tag.textContent,
        count: document.querySelectorAll('.clone-tag[data-id="bode"]').length,
        insideTile: !!tag.closest('.tile'),
        items,
        hot: hot && hot.dataset.place,
        menuGone: !document.querySelector('.clone-menu')
      };
    });
    assert.strictEqual(jump.text, '×2');
    assert.strictEqual(jump.count, 2);
    assert.strictEqual(jump.insideTile, false, 'the clone tag is not nested inside the tile button');
    assert.deepStrictEqual(jump.items, ['Dynamic systems and feedback']);
    assert.strictEqual(jump.hot, 'bode@me132');
    assert.strictEqual(jump.menuGone, true);
    await sleep(700);
    const framed = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const hot = document.querySelector('#world .tile.clone-hot').getBoundingClientRect();
      const cx = hot.left + hot.width / 2, cy = hot.top + hot.height / 2;
      return { dx: Math.abs(cx - (tv.left + tv.right) / 2), dy: Math.abs(cy - (tv.top + tv.bottom) / 2), w: hot.width };
    });
    assert(framed.w > 20, 'the other clone is on screen');
    assert(framed.dx < 80 && framed.dy < 80, 'the clone tag pans to the other copy ' + JSON.stringify(framed));

    await p.evaluate(() => document.querySelector('.clone-tag[data-place="bode@me132"]').click());
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 1);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 0, 'Escape closes the clone list');
    await p.evaluate(() => document.querySelector('.clone-tag[data-place="bode@me132"]').click());
    await p.evaluate(() => document.body.click());
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 0, 'a click outside closes the clone list');
    await p._ctx.close();
  });

  await test('ME 132 and Feedback Systems scopes render for review', async () => {
    const p = await openClassic();
    await p.setViewport({ width: 1440, height: 900 });
    const shoot = async (scope, file) => {
      await pickBoxes(p, [scope]);
      const grouped = await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true');
      if (!grouped) {
        await openTreeScope(p);
        await p.click('#btnGroup');
        await sleep(800);
        await closeTreeScope(p);
      }
      await p.evaluate(() => {
        const L = window.__skillgrove.layout().grouped;
        const box = Object.values(L.blobs).find(b => b.kind === 'course' || b.kind === 'textbook');
        const tv = document.getElementById('treeView');
        const vw = tv.clientWidth, vh = tv.clientHeight;
        const sliceH = Math.min(box.h, 1280);
        const s = Math.min(0.72, (vw - 48) / box.w, (vh - 36) / sliceH);
        const x = (vw - box.w * s) / 2 - box.x * s;
        const y = 16 - box.y * s;
        const world = document.getElementById('world');
        world.classList.remove('anim');
        world.style.transition = 'none';
        world.style.transform = `translate(${x}px,${y}px) scale(${s})`;
      });
      await sleep(250);
      const view = await p.evaluate(scope => {
        const sg = window.__skillgrove;
        const tiles = [...document.querySelectorAll('#world .tile')];
        const soon = tiles.filter(t => t.classList.contains('soon') && !t.classList.contains('boxdim')).length;
        const bright = tiles.filter(t => !t.classList.contains('boxdim')).length;
        return {
          scope: sg.collections.scope(),
          title: (sg.collections.boxById()[scope] || {}).title,
          course: document.querySelectorAll('.blob.course.on').length,
          textbook: document.querySelectorAll('.blob.textbook.on').length,
          chapters: document.querySelectorAll('.blob.chapter.on').length,
          tiles: tiles.length,
          soon,
          bright,
          dimmed: document.querySelectorAll('#world .tile.boxdim').length,
          memberCount: sg.collections.getBoxDescendantSkills(scope).length,
          soonLabel: (document.querySelector('#world .tile.soon .tag') || {}).textContent || ''
        };
      }, scope);
      assert.deepStrictEqual(view.scope, [scope]);
      assert.strictEqual(view.bright, view.memberCount, scope + ' members stay undimmed');
      assert.strictEqual(view.tiles, view.memberCount, scope + ' draws only its skills');
      assert.strictEqual(view.dimmed, 0, scope + ' hides skills outside the box');
      if (scope === 'me132') {
        assert.strictEqual(view.title, 'Dynamic systems and feedback');
        assert.strictEqual(view.course, 1);
        assert.strictEqual(view.textbook, 0);
        assert.strictEqual(view.chapters, 0, 'unselected chapters are not drawn');
      } else {
        assert.strictEqual(view.title, 'Feedback Systems');
        assert.strictEqual(view.course, 0);
        assert.strictEqual(view.textbook, 1);
        assert.strictEqual(view.chapters, 0, 'unselected chapters are not drawn');
      }
      assert.strictEqual(view.soon, 0, scope + ' coming-soon skills are playable after B8');
      await p.screenshot({ path: path.join(SHOTS_DIR, file), fullPage: false });
    };
    await shoot('me132', '20_me132_scope.png');
    await shoot('am08', '21_feedback_systems_scope.png');
    await p._ctx.close();
  });

  await test('each skill renders once in the full tree and clones when grouped', async () => {
    const p = await openClassic();
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#world .tile').length), NSKILL);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    await showAll(p);
    await showTree(p);
    const tree = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id);
      const counts = {};
      ids.forEach(id => { counts[id] = (counts[id] || 0) + 1; });
      const soon = document.querySelector('#world .tile[data-id="optimality-over-convex-set"]');
      return {
        tiles: ids.length,
        dupes: Object.keys(counts).filter(id => counts[id] !== 1),
        toggles: document.querySelectorAll('#world .toggle, #regions .toggle').length,
        soon: soon.querySelector('.tag').textContent,
        soonClass: soon.classList.contains('soon')
      };
    });
    assert.strictEqual(tree.tiles, NSKILL);
    assert.deepStrictEqual(tree.dupes, []);
    assert.strictEqual(tree.toggles, 0, 'collapse arrows are gone');
    assert.strictEqual(tree.soon, '');
    assert.strictEqual(tree.soonClass, false);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    await showGrouped(p);
    const grouped = await p.evaluate(() => ({
      bode: document.querySelectorAll('#world .tile[data-id="bode"]').length,
      mode: document.querySelector('#world').dataset.layout
    }));
    assert.strictEqual(grouped.mode, 'grouped');
    assert.strictEqual(grouped.bode, 2, 'a skill in two selected courses is cloned');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(500);
    await closeTreeScope(p);
    const back = await p.evaluate(() => ({
      mode: document.querySelector('#world').dataset.layout,
      bode: document.querySelectorAll('#world .tile[data-id="bode"]').length
    }));
    assert.strictEqual(back.mode, 'tree', 'Ungroup restores the prerequisite tree');
    assert.strictEqual(back.bode, 1, 'the prerequisite tree draws one tile per skill');
    await p._ctx.close();
  });

  await test('selected regions contain their members and labels stay clear', async () => {
    const p = await openClassic();
    await p.setViewport({ width: 1440, height: 900 });
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await showGrouped(p);

    const geometry = () => p.evaluate(() => {
      const world = document.getElementById('world');
      world.classList.remove('anim');
      world.style.transition = 'none';
      world.style.transform = 'translate(0px,0px) scale(1)';
      void world.offsetWidth;
      const sg = window.__skillgrove;
      const L = sg.layout().grouped;
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        if (!a || a.length < 3 || !b || b.length < 3) return false;
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const outside = [];
      (L.places || []).forEach(place => {
        const blob = L.blobs[place.boxId];
        const n = L.nodes[place.key];
        if (!blob || !n) { outside.push(place.key + ' missing'); return; }
        const corners = [[n.x + 4, n.y + 4], [n.x + 164, n.y + 4], [n.x + 4, n.y + 68], [n.x + 164, n.y + 68]];
        if (!corners.every(([x, y]) => inside(blob.points, x, y))) outside.push(place.key);
      });
      const ids = Object.keys(L.blobs);
      const overlaps = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const A = L.blobs[ids[i]].points, B = L.blobs[ids[j]].points;
        if (!convexHit(A, B)) continue;
        const AInB = A.every(([x, y]) => inside(B, x, y));
        const BInA = B.every(([x, y]) => inside(A, x, y));
        if (!AInB && !BInA) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      const hit = (a, b) => {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 1 && h > 1;
      };
      const labels = [...document.querySelectorAll('.region-label')].map(n => ({ id: n.dataset.box, r: n.getBoundingClientRect() }));
      const tiles = [...document.querySelectorAll('#world .tile')].map(n => n.getBoundingClientRect());
      const labelHits = [];
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          if (hit(labels[i].r, labels[j].r)) labelHits.push(labels[i].id + ' ∩ ' + labels[j].id);
        }
        if (tiles.some(t => hit(labels[i].r, t))) labelHits.push(labels[i].id + ' overlaps a tile');
      }
      const blobs = Object.values(L.blobs);
      return {
        outside: outside.slice(0, 8),
        outsideCount: outside.length,
        overlaps: overlaps.slice(0, 8),
        overlapCount: overlaps.length,
        labelHits: labelHits.slice(0, 8),
        labelHitCount: labelHits.length,
        regions: ids.length,
        chapters: blobs.filter(b => b.kind === 'chapter').length,
        courses: blobs.filter(b => b.kind === 'course' || b.kind === 'textbook').length,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        nested: L.useNested,
        selected: sg.collections.selected().length,
        fakeBox: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
    });

    const frame = async () => {
      await p.evaluate(() => {
        const panel = document.getElementById('scopePanel');
        if (panel && !panel.hidden) document.getElementById('scopeToggle').click();
        const L = window.__skillgrove.layout().grouped;
        const blobs = Object.values(L.blobs);
        const x0 = Math.min(...blobs.map(b => b.x)), y0 = Math.min(...blobs.map(b => b.y));
        const x1 = Math.max(...blobs.map(b => b.x + b.w)), y1 = Math.max(...blobs.map(b => b.y + b.h));
        const tv = document.getElementById('treeView');
        const pad = 16;
        const s = Math.min((tv.clientWidth - pad * 2) / (x1 - x0), (tv.clientHeight - pad * 2) / (y1 - y0));
        const world = document.getElementById('world');
        world.classList.remove('anim');
        world.style.transition = 'none';
        world.style.transform = `translate(${pad - x0 * s}px, ${pad - y0 * s}px) scale(${s})`;
      });
      await sleep(200);
    };

    let geo = await geometry();
    assert.strictEqual(geo.selected, NBOX, 'All selects every box');
    assert.strictEqual(geo.regions, NBOX, 'each course wraps its chapters');
    assert.strictEqual(geo.chapters, NCHAPTER);
    assert.strictEqual(geo.courses, NCOURSE + NTEXTBOOK, 'every course and textbook wraps its chapters');
    assert.strictEqual(geo.nested, true);
    assert.strictEqual(geo.ghosts, 0);
    assert.strictEqual(geo.fakeBox, false, 'the other-skills region is not a selectable box');
    assert.strictEqual(geo.outsideCount, 0, 'member outside its region: ' + geo.outside.join(', '));
    assert.strictEqual(geo.overlapCount, 0, 'regions overlap: ' + geo.overlaps.join(', '));
    assert.strictEqual(geo.labelHitCount, 0, 'label collision: ' + geo.labelHits.join(', '));
    await frame();
    await p.screenshot({ path: path.join(SHOTS_DIR, '24_everything_selected.png') });

    await pickBoxes(p, ['ee105-ucb', 'me132']);
    await sleep(400);
    geo = await geometry();
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.selected()), ['ee105-ucb', 'me132']);
    assert.strictEqual(geo.regions, 2);
    assert.strictEqual(geo.courses, 2);
    assert.strictEqual(geo.chapters, 0);
    assert.strictEqual(geo.outsideCount, 0, 'member outside its region: ' + geo.outside.join(', '));
    assert.strictEqual(geo.overlapCount, 0, 'course regions overlap: ' + geo.overlaps.join(', '));
    assert.strictEqual(geo.labelHitCount, 0, 'label collision: ' + geo.labelHits.join(', '));
    assert.strictEqual(geo.ghosts, 0);
    const overlap = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const both = sg.collections.getBoxDescendantSkills('ee105-ucb').filter(id => sg.collections.skillInBox(id, 'me132'));
      const L = sg.layout().grouped;
      const hosted = id => L.places.filter(p => p.skillId === id).map(p => p.boxId).sort().join();
      return {
        both: both.length,
        missing: both.filter(id => hosted(id) !== 'ee105-ucb,me132').slice(0, 4),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        outsider: !!document.querySelector('#world .tile[data-id="optimality-over-convex-set"]')
      };
    });
    assert(overlap.both > 0, 'EE 105 and ME 132 share skills');
    assert.deepStrictEqual(overlap.missing, [], 'each shared skill is cloned into both courses');
    assert.strictEqual(overlap.dimmed, 0, 'skills outside both courses are hidden');
    assert.strictEqual(overlap.outsider, false);
    await frame();
    await p.screenshot({ path: path.join(SHOTS_DIR, '23_ee_me_overlap.png') });

    const other = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const map = sg.collections.skillToBoxes();
      map.bode = [];
      sg.collections.setSelected(null);
      const L = sg.layout().grouped;
      const places = (L.places || []).filter(pl => pl.skillId === 'bode');
      const blob = places[0] && L.blobs[places[0].boxId];
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const n = places[0] && L.nodes[places[0].key];
      const corners = n ? [[n.x + 4, n.y + 4], [n.x + 164, n.y + 4], [n.x + 4, n.y + 68], [n.x + 164, n.y + 68]] : [];
      const label = document.querySelector('.region-label[data-box="unboxed"]');
      const outline = !!document.querySelector('#regions .blob[data-box="unboxed"]');
      const before = Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed');
      const course = sg.collections.boxById()['ee105-ucb'];
      sg.collections.setSelected(['unboxed']);
      const afterPick = {
        selected: sg.collections.selected(),
        scope: sg.collections.scope(),
        fake: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
      sg.collections.setSelected([]);
      return {
        boxIds: places.map(pl => pl.boxId),
        title: blob && blob.title,
        kind: blob && blob.kind,
        inside: !!(blob && corners.length && corners.every(([x, y]) => inside(blob.points, x, y))),
        label: label && label.textContent,
        outline,
        before,
        course: course && course.title,
        afterPick,
        afterClear: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
    });
    assert.deepStrictEqual(other.boxIds, ['unboxed']);
    assert.strictEqual(other.title, 'Other skills');
    assert.strictEqual(other.kind, 'chapter');
    assert.strictEqual(other.inside, true, 'the loose skill sits inside the Other skills outline');
    assert.strictEqual(other.label, 'Other skills');
    assert.strictEqual(other.outline, true);
    assert.strictEqual(other.before, false, 'Other skills is not written into boxById');
    assert(other.course && other.course.length > 0, 'a real course box is left alone');
    assert.deepStrictEqual(other.afterPick.selected, []);
    assert.deepStrictEqual(other.afterPick.scope, []);
    assert.strictEqual(other.afterPick.fake, false, 'setScope cannot select the Other skills region');
    assert.strictEqual(other.afterClear, false, 'an empty selection does not leave a fake box behind');
    await p._ctx.close();
  });

  await test('multi-select drives the drawn regions and the plan union', async () => {
    const p = await openClassic();
    await showGrouped(p);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const drawn = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ids = new Set([...sg.collections.getBoxDescendantSkills('ee105-ucb'), ...sg.collections.getBoxDescendantSkills('me132')]);
      const tiles = [...document.querySelectorAll('#world .tile:not(.ghost)')];
      const tileIds = new Set(tiles.map(t => t.dataset.id));
      return {
        regions: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box).sort(),
        scope: sg.collections.scope(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        tiles: tiles.length,
        unique: tileIds.size,
        union: ids.size,
        extra: [...tileIds].filter(id => !ids.has(id)).slice(0, 4)
      };
    });
    assert.deepStrictEqual(drawn.regions, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(drawn.scope, ['ee105-ucb', 'me132']);
    assert.strictEqual(drawn.dimmed, 0, 'skills outside the two courses are hidden');
    assert.strictEqual(drawn.unique, drawn.union, 'every selected skill is drawn');
    assert.deepStrictEqual(drawn.extra, []);
    assert(drawn.tiles > drawn.unique, 'skills in both courses are cloned');

    const union = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ids = new Set([...sg.collections.getBoxDescendantSkills('ee105-ucb'), ...sg.collections.getBoxDescendantSkills('me132')]);
      const playable = new Set(sg.playableIds());
      const inUnion = [...ids].filter(id => playable.has(id));
      const plan = sg.plan(true, ['ee105-ucb', 'me132']);
      const single = sg.plan(true, 'ee105-ucb');
      sg.setOutsidePrereqs('ignore');
      const ignored = sg.plan(true, ['ee105-ucb', 'me132']);
      sg.setOutsidePrereqs('master');
      const mastered = sg.plan(true, ['ee105-ucb', 'me132']);
      sg.setOutsidePrereqs('level2');
      return {
        inUnion: inUnion.length,
        scope: plan.scope,
        extras: plan.extras || [],
        ok: plan.ok,
        sessions: plan.sessions,
        singleSessions: single.sessions,
        level2: plan.endCounts,
        ignoreScope: ignored.scope,
        ignoreExtras: ignored.extras || [],
        masterScope: mastered.scope,
        masterLevel2: mastered.endCounts[3],
        masterTop: mastered.endCounts[4]
      };
    });
    assert.strictEqual(union.ok, true);
    assert(union.sessions > 0);
    assert(union.sessions >= union.singleSessions, 'the union plan is at least as large as one course');
    assert.strictEqual(union.scope, union.inUnion + union.extras.length, 'plan scope is the union plus out-of-scope prerequisites');
    assert.strictEqual(union.level2[3], union.extras.length, 'Level 2 leaves outside prerequisites at Level 2');
    assert.strictEqual(union.level2[4], union.inUnion);
    assert.deepStrictEqual(union.ignoreExtras, []);
    assert.strictEqual(union.ignoreScope, union.inUnion, 'ignore covers only the courses');
    assert.strictEqual(union.masterScope, union.scope);
    assert.strictEqual(union.masterLevel2, 0);
    assert.strictEqual(union.masterTop, union.scope, 'master takes every planned skill to Mastered');
    union.extras.forEach(id => {
      assert(!drawn.regions.includes(id));
    });

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'a multi-course highlight does not build a plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    await p.keyboard.press('Escape');
    await sleep(150);

    await p.evaluate(() => document.getElementById('scopeNone').click());
    await sleep(200);
    const none = await p.evaluate(() => ({
      regions: document.querySelectorAll('#regions .blob').length,
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      scope: window.__skillgrove.collections.scope(),
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(none.regions, 0);
    assert.strictEqual(none.dimmed, 0);
    assert.deepStrictEqual(none.scope, []);
    assert.strictEqual(none.tiles, 0, 'clearing the selection hides every tree skill');
    await p.click('#todoPlan');
    await sleep(300);
    const empty = await p.$eval('#planEmpty', e => e.textContent);
    assert.strictEqual(empty, 'Add an exam, then Calculate and save new plan.');
    await p._ctx.close();
  });

  await test('scope selection persists across reloads and migrates a saved single scope', async () => {
    const p = await openClassic();
    await p.evaluate(() => localStorage.setItem('skilltree.planscope.v1', 'ee105-ch2'));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    await openTreeScope(p);
    await expandScopeCourse(p, 'ee105-ucb');
    const migrated = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      scope: window.__skillgrove.collections.scope(),
      drawn: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box),
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      bode: !!document.querySelector('#world .tile[data-id="bode"]'),
      lti: !!document.querySelector('#world .tile[data-id="lti-def"]'),
      stored: localStorage.getItem('skilltree.planscope.v1')
    }));
    assert.deepStrictEqual(migrated.checked, ['ee105-ch2'], 'an old single-scope value selects that box');
    assert.deepStrictEqual(migrated.scope, ['ee105-ch2']);
    assert.deepStrictEqual(migrated.drawn, ['ee105-ch2']);
    assert.strictEqual(migrated.dimmed, 0, 'a saved chapter focus hides the other skills');
    assert.strictEqual(migrated.bode, true);
    assert.strictEqual(migrated.lti, false);
    assert.deepStrictEqual(JSON.parse(migrated.stored), { v: 2, boxes: ['ee105-ch2'] }, 'an old single-scope value migrates into last focus');
    assert.strictEqual(await p.evaluate(() => new URLSearchParams(location.search).get('focus')), 'ee105-ch2');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    const still = await p.evaluate(() => window.__skillgrove.collections.scope());
    assert.deepStrictEqual(still, ['ee105-ch2']);

    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const saved = await p.evaluate(() => localStorage.getItem('skilltree.planscope.v1'));
    assert.deepStrictEqual(JSON.parse(saved), { v: 2, boxes: ['ee105-ucb', 'me132'] });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    await openTreeScope(p);
    const kept = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      scope: window.__skillgrove.collections.scope(),
      regions: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box).sort()
    }));
    assert.deepStrictEqual(kept.checked, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(kept.scope, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(kept.regions, ['ee105-ucb', 'me132']);
    await p._ctx.close();
  });

  await test('tree scope popup builds course rows on open and releases them on close', async () => {
    const saved = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    saved.scope = { v: 2, boxes: ['ee105-ucb'] };
    const p = await openClassic(saved);
    const closedCount = () => p.evaluate(() => ({
      hidden: document.getElementById('treeScopeBack').hidden,
      nodes: document.querySelectorAll('#treeScopeBack *').length,
      rows: document.querySelectorAll('#treeScopeBack .scope-row').length,
      chapters: document.querySelectorAll('#treeScopeBack .scope-chapters .scope-row').length,
      scope: window.__skillgrove.collections.scope()
    }));
    const tops = COLLECTIONS.boxes.filter(box => {
      const child = new Set();
      COLLECTIONS.boxes.forEach(b => (b.children || []).forEach(id => child.add(id)));
      return !child.has(box.id);
    }).length;

    const initial = await closedCount();
    assert.strictEqual(initial.hidden, true, 'the popup starts closed');
    assert.strictEqual(initial.rows, 0, 'a closed popup has no course rows at load');
    assert.strictEqual(initial.chapters, 0);
    assert.ok(initial.nodes < 80, 'closed popup DOM stays small, got ' + initial.nodes);
    assert.deepStrictEqual(initial.scope, ['ee105-ucb']);

    await openTreeScope(p);
    const opened = await p.evaluate(() => ({
      rows: document.querySelectorAll('#scopePicker .scope-row').length,
      depth: document.querySelectorAll('#scopePicker .scope-row.depth').length,
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      nodes: document.querySelectorAll('#treeScopeBack *').length
    }));
    assert.strictEqual(opened.rows, tops, 'opening builds one row per top-level course');
    assert.strictEqual(opened.depth, 0, 'opening does not pre-build chapter rows');
    assert.deepStrictEqual(opened.checked, ['ee105-ucb']);
    assert.ok(opened.nodes > initial.nodes, 'opening grows the popup DOM');

    await expandScopeCourse(p, 'ee105-ucb');
    const expanded = await p.evaluate(() => ({
      chapters: document.querySelectorAll('#scopeChapters-ee105-ucb .scope-row').length,
      want: (window.__skillgrove.collections.boxById()['ee105-ucb'].children || []).length,
      otherChapters: document.querySelectorAll('#scopePicker .scope-row.depth').length
    }));
    assert.strictEqual(expanded.chapters, expanded.want, 'expanding a course builds that course chapter rows');
    assert.strictEqual(expanded.otherChapters, expanded.want, 'collapsed courses still have no chapter rows');

    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="ee105-ucb"]').click();
    });
    await sleep(100);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['ee105-ucb']);

    await closeTreeScope(p);
    const closed = await closedCount();
    assert.strictEqual(closed.hidden, true);
    assert.strictEqual(closed.rows, 0, 'closing releases the course rows');
    assert.strictEqual(closed.chapters, 0);
    assert.ok(closed.nodes < 80, 'closed popup DOM returns to the small chrome, got ' + closed.nodes);
    assert.deepStrictEqual(closed.scope, ['ee105-ucb']);

    await openTreeScope(p);
    await openTreeScope(p);
    const reopened = await p.evaluate(() => ({
      rows: document.querySelectorAll('#scopePicker .scope-row').length,
      depth: document.querySelectorAll('#scopePicker .scope-row.depth').length,
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      groups: document.querySelectorAll('#btnGroup').length
    }));
    assert.strictEqual(reopened.rows, tops, 'reopening rebuilds the course list once');
    assert.strictEqual(reopened.depth, 0, 'reopening starts with courses collapsed');
    assert.deepStrictEqual(reopened.checked, ['ee105-ucb']);
    assert.strictEqual(reopened.groups, 1);

    await p.click('#treeScopeBtn');
    await p.click('#treeScopeBtn');
    const rapid = await closedCount();
    assert.strictEqual(rapid.hidden, false, 'a second toggle pair leaves the popup open');
    assert.strictEqual((await p.evaluate(() => document.querySelectorAll('#scopePicker .scope-row:not(.depth)').length)), tops);
    await closeTreeScope(p);

    await p.evaluate(() => window.__skillgrove.collections.setSelected([]));
    await sleep(100);
    const emptyClosed = await closedCount();
    assert.deepStrictEqual(emptyClosed.scope, []);
    assert.strictEqual(emptyClosed.rows, 0, 'an empty scope still keeps the closed popup empty of rows');
    await openTreeScope(p);
    const emptyOpen = await p.evaluate(() => ({
      promptHidden: document.getElementById('focusPrompt').hidden,
      button: document.getElementById('scopeToggle').textContent,
      rows: document.querySelectorAll('#scopePicker .scope-row:not(.depth)').length
    }));
    assert.strictEqual(emptyOpen.promptHidden, false);
    assert.strictEqual(emptyOpen.button, 'Pick courses');
    assert.strictEqual(emptyOpen.rows, tops);
    await closeTreeScope(p);

    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const qs = sg.qa.bankCache()[id].filter(q => q && q.round === 1).slice(0, 1);
      sg.qa.startQuiz(id, qs[0] && qs[0].round || 1, 'practice', qs);
    });
    await sleep(50);
    const quiz = await p.evaluate(() => ({
      nodes: document.querySelectorAll('#treeScopeBack *').length,
      rows: document.querySelectorAll('#treeScopeBack .scope-row').length,
      running: document.getAnimations().filter(a => a.playState === 'running').length
    }));
    assert.strictEqual(quiz.rows, 0);
    assert.ok(quiz.nodes < 80, 'quiz mode keeps the closed popup small, got ' + quiz.nodes);
    assert.strictEqual(quiz.running, 0, 'quiz mode runs zero animations');
    await p._ctx.close();
  });

  await test('university switch before opening still hides the other course version', async () => {
    const p = await openClassic();
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true);
    assert.strictEqual(await p.$$eval('#treeScopeBack .scope-row', rows => rows.length), 0);
    await p.evaluate(() => {
      const sel = document.getElementById('universitySelect');
      sel.value = 'Berkeley';
      sel.onchange();
    });
    await sleep(100);
    await openTreeScope(p);
    const opened = await p.evaluate(() => {
      const tops = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => ({ id: row.querySelector('input').value, hidden: row.hidden }));
      return {
        value: document.getElementById('universitySelect').value,
        me: tops.find(row => row.id === 'me132'),
        book: tops.find(row => row.id === 'am08'),
        depth: document.querySelectorAll('#scopePicker .scope-row.depth').length
      };
    });
    assert.strictEqual(opened.value, 'Berkeley');
    assert.strictEqual(opened.me.hidden, false);
    assert.strictEqual(opened.book.hidden, true);
    assert.strictEqual(opened.depth, 0);
    await p.select('#universitySelect', 'generic');
    await sleep(150);
    const switched = await p.evaluate(() => {
      const tops = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => ({ id: row.querySelector('input').value, hidden: row.hidden }));
      return {
        value: document.getElementById('universitySelect').value,
        me: tops.find(row => row.id === 'me132'),
        book: tops.find(row => row.id === 'am08')
      };
    });
    assert.strictEqual(switched.value, 'generic');
    assert.strictEqual(switched.me.hidden, true);
    assert.strictEqual(switched.book.hidden, false);
    await closeTreeScope(p);
    await openTreeScope(p);
    const again = await p.evaluate(() => ({
      value: document.getElementById('universitySelect').value,
      depth: document.querySelectorAll('#scopePicker .scope-row.depth').length,
      bookHidden: document.querySelector('#scopePicker input[value="am08"]').closest('.scope-row').hidden
    }));
    assert.strictEqual(again.value, 'generic');
    assert.strictEqual(again.depth, 0);
    assert.strictEqual(again.bookHidden, false);
    await p._ctx.close();
  });
}

module.exports = { picker };
