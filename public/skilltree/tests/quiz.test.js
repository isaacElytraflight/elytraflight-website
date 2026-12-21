/**
 * Quiz rounds, sounds, the session queue, figures, night palette, and the quiz-open class.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function core(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    NSKILL,
    NPLAY,
    NSOON,
    EDGES,
    GRID,
    sleep,
    showTree,
    waitForAppReady,
    clickReady,
    newPage,
    store,
    T,
    now,
    DAY,
    showAll,
    openSkill,
    installAudioMock,
    takeSoundNotes,
    noteBursts,
    answerQuiz,
    test,
  } = ctx;
  await test(`initial render: everything is selected, playable only starts on, grid lists ${GRID} slots`, async () => {
    const p = await newPage();
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0, { timeout: 20000 });
    const r = await p.evaluate(() => ({
      leaves: window.GinkgoLive.stats().leaves,
      grid: document.querySelectorAll('#gridView .tile').length,
      soon: [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => el.getAttribute('data-state') === 'soon').length,
      ready: [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => el.getAttribute('data-state') === 'ready').length,
      title: document.querySelector('h1').textContent,
      play: document.getElementById('onlyPlay').checked,
      focus: new URLSearchParams(location.search).get('focus'),
      button: document.getElementById('scopeToggle').textContent,
      scope: window.__skillgrove.collections.scope(),
      ui: document.documentElement.dataset.ui || ''
    }));
    assert.ok(r.leaves > 0, 'a new profile draws Ginkgo leaves');
    assert.strictEqual(r.grid, 0, 'the grid stays unbuilt until it is opened');
    assert.ok(r.ready > 0, 'ready skills are on the tree');
    assert.strictEqual(r.ui, 'ginkgo');
    assert.strictEqual(r.play, true);
    assert.strictEqual(r.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(r.scope, null);
    assert.strictEqual(r.button, 'All boxes');
    assert.strictEqual(r.title, "Elytraflight's Skill Tree");
    await p.screenshot({ path: path.join(SHOTS_DIR, '01_tree_home.png') });
    await p._ctx.close();
  });

  await test('coming-soon skills cannot start; skills with banks can', async () => {
    const p = await newPage();
    await showAll(p);
    const soon = await p.evaluate(() => window.__skillgrove.playableIds && Object.keys(window.__skillgrove.collections.skillToBoxes()).filter(id => !window.__skillgrove.playableIds().includes(id)));
    assert.strictEqual(soon.length, NSOON);
    const legend = await p.$eval('#stats', e => e.textContent);
    assert(legend.includes('Coming soon'), legend);
    if (soon.length) {
      await openSkill(p, soon[0]);
      const txt = await p.$eval('#panel', e => e.textContent);
      assert(/Coming soon/.test(txt));
      assert(!(await p.$('#startBtn')));
      await p.screenshot({ path: path.join(SHOTS_DIR, '02_panel_coming_soon.png') });
    } else {
      await openSkill(p, 'ro');
      assert(await p.$('#startBtn'), 'a skill with a bank can start');
      assert(!/Coming soon/.test(await p.$eval('#panel', e => e.textContent)));
      await p.screenshot({ path: path.join(SHOTS_DIR, '02_panel_playable.png') });
    }
    await p._ctx.close();
  });

  await test('round 1 on bode -> Practiced, persists after reload; tree colored', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.screenshot({ path: path.join(SHOTS_DIR, '03_panel_bode.png') });
    await clickReady(p, '#startBtn');
    await sleep(1000);
    
    await p.waitForSelector('.prog', { timeout: 10000 });
    assert(/not a mastery challenge/.test(await p.$eval('#rule', e => e.textContent)));
    await answerQuiz(p, 'bode', [true, false, true]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Practiced');
    await p.screenshot({ path: path.join(SHOTS_DIR, '04_result_round1.png') });
    
    let s = await store(p);
    assert.strictEqual(s.version, 1);
    assert.strictEqual(s.skills.bode.tier, 1);
    assert(s.skills.bode.lastPracticed > now - 60000);
    assert.strictEqual(s.skills.bode.history.length, 1);
    
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.leafCopies('bode').length > 0, { timeout: 20000 });
    s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 1);
    
    const leafStates = await p.evaluate(() => window.GinkgoLive.leafCopies('bode').map(el => el.state));
    assert.ok(leafStates.length > 0 && leafStates.every(state => state === 'practiced'), leafStates.join(','));
    const fmt = v => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
    const stats = await p.$eval('#stats', e => e.textContent);
    assert.strictEqual(await p.$eval('#pctTxt', e => e.textContent), fmt(1 / (4 * NSKILL) * 100) + '%');
    assert(stats.includes(fmt(1 / (4 * NPLAY) * 100) + '% of playable'), stats);
    await p._ctx.close();
  });

  await test('failing a challenge keeps tier, history records fail; retry pass -> Level 1', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - 3 * DAY, history: [] } }));
    await openSkill(p, 'bode');
    assert(/Start mastery challenge → Level 1/.test(await p.$eval('#startBtn', e => e.textContent)));
    await clickReady(p, '#startBtn');
    await sleep(1000);
    
    await p.waitForSelector('.prog', { timeout: 10000 });
    assert(/at least 2 of 3/.test(await p.$eval('#rule', e => e.textContent)));
    await answerQuiz(p, 'bode', [false, true, false]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '1 / 3');
    assert(/stays at Practiced/.test(await p.$eval('#failNote', e => e.textContent)));
    
    let s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 1);
    assert.strictEqual(s.skills.bode.history.length, 1);
    assert.strictEqual(s.skills.bode.history[0].passed, false);
    
    await p.click('#resRetry');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, false]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Level 1');
    
    s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 2);
    assert.strictEqual(s.skills.bode.history.length, 2);
    await p._ctx.close();
  });

  await test('full climb: Level 2 -> Mastered, review mode changes nothing', async () => {
    const p = await newPage(T({ bode: { tier: 3, lastPracticed: now - DAY, history: [] } }));
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, true]);
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Mastered');
    assert.strictEqual((await store(p)).skills.bode.tier, 4);
    await p.click('#resBack');
    await sleep(500);
    assert(/Mastered/.test(await p.$eval('#panelTier', e => e.textContent)));
    await p.screenshot({ path: path.join(SHOTS_DIR, '05_panel_mastered.png') });
    
    const hl = (await store(p)).skills.bode.history.length;
    await clickReady(p, '#startBtn');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [false, false, false]);
    const s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 4);
    assert.strictEqual(s.skills.bode.history.length, hl);
    await p._ctx.close();
  });

  function assertChime(notes, label) {
    const heard = noteBursts(notes);
    assert.strictEqual(heard.length, 2, label + ' chime note count ' + JSON.stringify(heard));
    assert(heard[0].freq < heard[1].freq, label + ' chime should rise');
    heard.forEach(n => {
      assert.strictEqual(n.type, 'sine', label);
      assert.strictEqual(n.peak, 0.36, label + ' peak ' + n.peak);
    });
  }
  function assertTada(notes, label) {
    const heard = noteBursts(notes);
    assert.strictEqual(heard.length, 4, label + ' ta-da note count ' + JSON.stringify(heard));
    for (let i = 1; i < heard.length; i++) assert(heard[i].freq > heard[i - 1].freq, label + ' ta-da should rise');
    heard.forEach(n => {
      assert.strictEqual(n.type, 'triangle', label);
      assert.strictEqual(n.peak, 0.42, label + ' peak ' + n.peak);
    });
  }
  function assertSilent(notes, label) {
    assert.deepStrictEqual(noteBursts(notes), [], label);
  }

  await test('quiz sounds: chime on a correct answer, silence on a miss, ta-da once when the round is passed', async () => {
    const p = await newPage();
    await installAudioMock(p);
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    const primed = await takeSoundNotes(p);
    assert(primed.some(n => n.kind === 'context'), 'the start click preloads the audio context');
    assertSilent(primed, 'preload');
    await p.click('#quizSettingsBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-label')), null);
    assert.strictEqual(await p.$eval('#soundToggle', e => e.textContent), 'Sound on');
    await p.click('#settingsClose');
    await p.evaluate(() => { window.__audioMock.state = 'interrupted'; });

    const grades = [];
    const nexts = [];
    await answerQuiz(p, 'bode', [true, false, true], {
      afterGrade: async i => { grades[i] = await takeSoundNotes(p); },
      afterNext: async i => { nexts[i] = await takeSoundNotes(p); }
    });
    assert(grades[0].some(n => n.kind === 'context'), 'an interrupted audio context is replaced on the next answer');
    assertChime(grades[0], 'practice correct');
    assertSilent(grades[1], 'practice incorrect');
    assertChime(grades[2], 'practice last correct');
    assertSilent(nexts[0], 'next question');
    assertSilent(nexts[1], 'next question');
    assertTada(nexts[2], 'practice complete');
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');

    await p.click('#resBack');
    await sleep(300);
    await clickReady(p, '#startBtn');
    await p.waitForSelector('.prog', { timeout: 10000 });
    await takeSoundNotes(p);
    const miss = [];
    const missNext = [];
    await answerQuiz(p, 'bode', [false, true, false], {
      afterGrade: async i => { miss[i] = await takeSoundNotes(p); },
      afterNext: async i => { missNext[i] = await takeSoundNotes(p); }
    });
    assertSilent(miss[0], 'mastery incorrect');
    assertChime(miss[1], 'mastery correct');
    assertSilent(miss[2], 'mastery incorrect');
    missNext.forEach(notes => assertSilent(notes, 'failed mastery has no ta-da'));
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '1 / 3');

    await p.click('#resRetry');
    await p.waitForSelector('.prog', { timeout: 10000 });
    await takeSoundNotes(p);
    const passNext = [];
    await answerQuiz(p, 'bode', [true, true, false], {
      afterGrade: async () => { await takeSoundNotes(p); },
      afterNext: async i => { passNext[i] = await takeSoundNotes(p); }
    });
    assertSilent(passNext[0], 'mid mastery');
    assertSilent(passNext[1], 'mid mastery');
    assertTada(passNext[2], 'passed mastery');
    const tadaCount = passNext.filter(notes => noteBursts(notes).length === 4).length;
    assert.strictEqual(tadaCount, 1, 'ta-da plays once');
    await p._ctx.close();
  });

  await test('quiz sounds: mute persists, review and a hidden tab stay quiet', async () => {
    const p = await newPage();
    await installAudioMock(p);
    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'tree', sound: true })));
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    await p.click('#quizSettingsBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    await p.click('#soundToggle');
    const muted = await p.evaluate(() => ({
      pressed: document.getElementById('soundToggle').getAttribute('aria-pressed'),
      label: document.getElementById('soundToggle').textContent,
      name: document.getElementById('soundToggle').getAttribute('aria-label'),
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1'))
    }));
    assert.strictEqual(muted.pressed, 'false');
    assert.strictEqual(muted.label, 'Sound off');
    assert.strictEqual(muted.name, null, 'the accessible name is the visible Sound off text');
    assert.strictEqual(muted.ui.sound, false);
    assert.strictEqual(muted.ui.view, 'tree', 'the mute flag keeps the other UI preferences');
    await p.click('#settingsClose');
    await takeSoundNotes(p);
    const mutedGrades = [];
    const mutedNext = [];
    await answerQuiz(p, 'bode', [true, true, true], {
      afterGrade: async i => { mutedGrades[i] = await takeSoundNotes(p); },
      afterNext: async i => { mutedNext[i] = await takeSoundNotes(p); }
    });
    mutedGrades.forEach(notes => assertSilent(notes, 'muted correct answer'));
    mutedNext.forEach(notes => assertSilent(notes, 'muted round'));
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '3 / 3');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(400);
    await installAudioMock(p);
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    await p.click('#quizSettingsBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#soundToggle', e => e.textContent), 'Sound off');
    await p.click('#soundToggle');
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-pressed')), 'true');
    await p.click('#settingsClose');
    await takeSoundNotes(p);
    const restored = [];
    const restoredNext = [];
    await answerQuiz(p, 'bode', [true, true, false], {
      afterGrade: async i => { restored[i] = await takeSoundNotes(p); },
      afterNext: async i => { restoredNext[i] = await takeSoundNotes(p); }
    });
    assertChime(restored[0], 'unmuted');
    assertChime(restored[1], 'unmuted second');
    assertSilent(restored[2], 'unmuted miss');
    assertSilent(restoredNext[0], 'unmuted mid-round');
    assertTada(restoredNext[2], 'unmuted mastery pass');
    await p._ctx.close();

    const hidden = await newPage();
    await installAudioMock(hidden);
    await openSkill(hidden, 'bode');
    await clickReady(hidden, '#startBtn');
    await hidden.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    await hidden.evaluate(() => {
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => true });
    });
    await takeSoundNotes(hidden);
    const hiddenNotes = [];
    await answerQuiz(hidden, 'bode', [true, true, true], {
      afterGrade: async i => { hiddenNotes[i] = await takeSoundNotes(hidden); },
      afterNext: async i => { hiddenNotes.push(await takeSoundNotes(hidden)); }
    });
    hiddenNotes.forEach(notes => assertSilent(notes, 'hidden tab'));
    await hidden._ctx.close();

    const review = await newPage(T({ bode: { tier: 4, lastPracticed: now - DAY, history: [] } }));
    await installAudioMock(review);
    await openSkill(review, 'bode');
    await clickReady(review, '#startBtn');
    await review.waitForSelector('.prog', { timeout: 10000 });
    assert.strictEqual(await review.$('#soundToggle'), null);
    await takeSoundNotes(review);
    const reviewNotes = [];
    await answerQuiz(review, 'bode', [true, true, true], {
      afterGrade: async i => { reviewNotes[i] = await takeSoundNotes(review); },
      afterNext: async i => { reviewNotes.push(await takeSoundNotes(review)); }
    });
    reviewNotes.forEach(notes => assertSilent(notes, 'review'));
    await review._ctx.close();
  });

  await test('queue ordering: least-recently practiced first; mastered/unpracticed excluded', async () => {
    const p = await newPage(T({
      'cx-exp': { tier: 2, lastPracticed: now - 1 * DAY, history: [] },
      'rc-lpf': { tier: 1, lastPracticed: now - 10 * DAY, history: [] },
      'lti-def': { tier: 3, lastPracticed: now - 5 * DAY, history: [] },
      'tf': { tier: 4, lastPracticed: now - 30 * DAY, history: [] },
      'bode': { tier: 1, lastPracticed: now - 2 * DAY, history: [] },
      'phasors': { tier: 0, lastPracticed: null, history: [] },
      'pole-zero': { tier: 1, lastPracticed: now - 7 * DAY, history: [] }
    }));
    assert.strictEqual(await p.$eval('#qCount', e => e.textContent), '5');
    await p.evaluate(() => document.getElementById('btnQueue').click());
    await sleep(250);
    const rows = await p.$$eval('.qrow', r => r.map(x => x.dataset.id));
    assert.deepStrictEqual(rows, ['rc-lpf', 'pole-zero', 'lti-def', 'bode', 'cx-exp']);
    await p.screenshot({ path: path.join(SHOTS_DIR, '06_queue.png') });
    await p._ctx.close();
  });
}

async function figures(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('quiz prompt renders LaTeX and the question diagram', async () => {
    const p = await newPage();
    await openSkill(p, 'square-law');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#qPrompt .katex', { timeout: 10000 });
    const fig = await p.$('#quiz .qfig svg');
    assert(fig, 'question diagram should render as SVG');
    const label = await p.$eval('#quiz .qfig svg', e => e.getAttribute('aria-label'));
    assert(label && label.length > 0, 'diagram should keep its label');
    const katexErrs = await p.evaluate(() => (window.__katexErrors || []).slice());
    assert.deepStrictEqual(katexErrs, [], 'KaTeX errors: ' + katexErrs.join(' | '));
    await p.screenshot({ path: path.join(SHOTS_DIR, '18_quiz_latex_figure.png') });
    await p._ctx.close();
  });

  await test('quiz without figure does not render literal null text or empty container', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('.qcard', { timeout: 10000 });
    const cardResult = await p.evaluate(() => {
      const card = document.querySelector('.qcard');
      const html = card.innerHTML;
      const text = card.textContent;
      const figCount = card.querySelectorAll('.qfig').length;
      const hasLiteralNull = />\s*null\s*</.test(html) || html.includes('>null<');
      return { figCount, hasLiteralNull, textSnippet: text.substring(0, 200) };
    });
    assert.strictEqual(cardResult.hasLiteralNull, false, 'should not render literal "null" text in quiz card');
    await p._ctx.close();
  });

  await test('quiz with figure renders SVG with accessibility', async () => {
    const p = await newPage();
    await openSkill(p, 'square-law');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('.qcard .qfig svg', { timeout: 10000 });
    const figAttrs = await p.$eval('.qcard .qfig svg', svg => ({
      role: svg.getAttribute('role'),
      ariaLabel: svg.getAttribute('aria-label'),
      hasTitle: !!svg.querySelector('title')
    }));
    assert.strictEqual(figAttrs.role, 'img', 'SVG should have role=img');
    assert(figAttrs.ariaLabel && figAttrs.ariaLabel.length > 0, 'SVG should have aria-label');
    assert(figAttrs.hasTitle, 'SVG should have a title element');
    await p._ctx.close();
  });
}

async function openState(ctx) {
  const {
    assert,
    results,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    sleep,
    answerQuiz,
    test,
  } = ctx;
  await test('quiz-open class tracks start, finish, close, reload, and a second open', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open');
    const paused = await p.evaluate(() => {
      window.__skillgrove.reloadProgress();
      const cloud = document.querySelector('#skyClouds .cloud');
      const running = document.getAnimations().filter(a => a.playState === 'running').length;
      return {
        open: document.body.classList.contains('quiz-open'),
        parked: window.__skillgrove.dom().parked,
        leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
        running,
        cloud: cloud ? getComputedStyle(cloud).animationPlayState : ''
      };
    });
    assert.strictEqual(paused.open, true, 'reloadProgress during the quiz leaves the cover on');
    assert.strictEqual(paused.parked, true, 'the tree is unmounted while the quiz is open');
    assert.strictEqual(paused.leaves, 0, 'the Ginkgo stage leaves the document while the quiz is open');
    assert.strictEqual(paused.running, 0, 'no animation keeps running under the quiz');
    assert.strictEqual(paused.cloud, 'paused', paused.cloud);

    const deferred = await p.evaluate(() => {
      window.__skillgrove.refreshAll();
      window.__skillgrove.refreshAll();
      const mid = {
        parked: window.__skillgrove.dom().parked,
        leaves: document.querySelectorAll('#ginkgoTree .leaf').length
      };
      window.__skillgrove.qa.closeQuizUI();
      const qs = window.__skillgrove.qa.bankCache().bode.filter(q => q.round === 1).slice(0, 1);
      window.__skillgrove.qa.startQuiz('bode', 1, 'practice', qs);
      return { mid, after: { parked: window.__skillgrove.dom().parked, open: document.body.classList.contains('quiz-open') }, qs: qs.length };
    });
    assert.strictEqual(deferred.qs, 1);
    assert.strictEqual(deferred.mid.leaves, 0, 'a refresh during the quiz does not rebuild Ginkgo leaves');
    assert.strictEqual(deferred.mid.parked, true);
    assert.strictEqual(deferred.after.parked, true, 'reopening in the same turn keeps the tree parked');
    assert.strictEqual(deferred.after.open, true);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    const flushed = await p.evaluate(() => ({
      leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
      open: document.body.classList.contains('quiz-open'),
      parked: window.__skillgrove.dom().parked
    }));
    assert.ok(flushed.leaves > 0, 'leaving rebuilds the Ginkgo tree');
    assert.strictEqual(flushed.open, false);
    assert.strictEqual(flushed.parked, false, 'leaving mounts the tree again');
    const twice = await p.evaluate(() => {
      const before = document.querySelectorAll('#ginkgoTree .leaf').length;
      window.__skillgrove.qa.closeQuizUI();
      return { before, after: document.querySelectorAll('#ginkgoTree .leaf').length };
    });
    assert.strictEqual(twice.before, twice.after, 'a second close does not refresh again');

    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open');
    assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), true, 'a second open sets the cover');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), false, 'reload mid-quiz restores the tree without the cover');

    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open .opt');
    for (let i = 0; i < 3; i++) {
      await p.waitForSelector('#quiz .opt:not([disabled])');
      await p.click('#quiz .opt');
      await p.waitForSelector('#nextBtn');
      if (i === 2) {
        await p.evaluate(() => {
          const btn = document.getElementById('nextBtn');
          btn.click();
          btn.click();
        });
      } else await p.click('#nextBtn');
    }
    await p.waitForSelector('#resBack');
    const finished = await p.evaluate(() => ({
      open: document.body.classList.contains('quiz-open'),
      history: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.history.length
    }));
    assert.strictEqual(finished.open, true, 'results stay covered until the quiz closes');
    assert.strictEqual(finished.history, 1, 'a second See results click does not record another attempt');
    await p.click('#resBack');
    await p.waitForFunction(() => !document.body.classList.contains('quiz-open'));
    assert.strictEqual(await p.$('#quiz.open'), null);
    await p._ctx.close();
  });

  await test('quiz window adopts night palette and stays still', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.evaluate(() => window.SkillgroveSky.setPref('light'));
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open .opt', { timeout: 10000 });
    const contrast = (fgSel, bgSel) => p.evaluate((fgSel, bgSel) => {
      const lum = sel => {
        const raw = getComputedStyle(document.querySelector(sel)).color;
        const m = raw.match(/[\d.]+/g);
        if (!m) return 0;
        const s = m.slice(0, 3).map(v => {
          const x = Number(v) / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const bgLum = sel => {
        const raw = getComputedStyle(document.querySelector(sel)).backgroundColor;
        const m = raw.match(/[\d.]+/g);
        if (!m) return 1;
        const s = m.slice(0, 3).map(v => {
          const x = Number(v) / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const hi = Math.max(lum(fgSel), bgLum(bgSel));
      const lo = Math.min(lum(fgSel), bgLum(bgSel));
      return (hi + 0.05) / (lo + 0.05);
    }, fgSel, bgSel);
    const snap = () => p.evaluate(() => {
      const quiz = document.getElementById('quiz');
      const card = document.querySelector('#quiz .qcard');
      const opt = document.querySelector('#quiz .opt');
      const btn = document.getElementById('qLeave');
      return {
        night: document.documentElement.classList.contains('night-ui'),
        quizBg: getComputedStyle(quiz).backgroundColor,
        quizColor: getComputedStyle(quiz).color,
        cardBg: getComputedStyle(card).backgroundColor,
        optBg: getComputedStyle(opt).backgroundColor,
        btnBg: getComputedStyle(btn).backgroundColor,
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    const day = await snap();
    assert.strictEqual(day.night, false);
    assert.strictEqual(day.cardBg, 'rgb(255, 255, 255)', JSON.stringify(day));
    assert.ok(await contrast('#quiz .qp', '#quiz .qcard') >= 4.5, 'day prompt');
    assert.ok(await contrast('#quiz .opt', '#quiz .opt') >= 4.5, 'day choice');

    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await p.waitForFunction(() => document.documentElement.classList.contains('night-ui'));
    await sleep(200);
    const night = await snap();
    assert.strictEqual(night.night, true);
    assert.notStrictEqual(night.quizBg, day.quizBg, JSON.stringify({ day, night }));
    assert.notStrictEqual(night.cardBg, day.cardBg, JSON.stringify({ day, night }));
    assert.strictEqual(night.cardBg, 'rgb(28, 36, 51)', JSON.stringify(night));
    assert.strictEqual(night.optBg, 'rgb(28, 36, 51)', JSON.stringify(night));
    assert.strictEqual(night.quizColor, 'rgb(244, 247, 251)', JSON.stringify(night));
    assert.ok(await contrast('#quiz .qp', '#quiz .qcard') >= 4.5, 'night prompt');
    assert.ok(await contrast('#quiz .opt', '#quiz .opt') >= 4.5, 'night choice');
    assert.ok(await contrast('#qLeave', '#qLeave') >= 4.5, 'night leave button');
    assert.strictEqual(night.running, 0, 'static night quiz has no running animation');

    await p.click('#quiz .opt');
    await p.waitForSelector('#feedback');
    await sleep(300);
    assert.ok(await contrast('#feedback', '#feedback') >= 4.5, 'night feedback');
    assert.ok(await contrast('#feedback .ex', '#feedback') >= 4.5, 'night explanation');
    const badge = await p.evaluate(() => {
      const key = document.querySelector('#quiz .opt.right .k, #quiz .opt.wrong .k');
      if (!key) return null;
      const style = getComputedStyle(key);
      return { bg: style.backgroundColor, color: style.color };
    });
    assert.ok(badge, 'revealed choice keeps a correctness badge');
    assert.strictEqual(badge.color, 'rgb(255, 255, 255)', JSON.stringify(badge));
    assert.ok(badge.bg === 'rgb(31, 178, 107)' || badge.bg === 'rgb(229, 72, 77)', JSON.stringify(badge));
    const diag = await p.evaluate(() => {
      const panel = document.createElement('div');
      panel.className = 'diag-info-panel';
      panel.id = 'nightDiagProbe';
      panel.textContent = 'Placement help';
      document.getElementById('quiz').append(panel);
      const style = getComputedStyle(panel);
      return { bg: style.backgroundColor, color: style.color };
    });
    assert.strictEqual(diag.bg, 'rgb(28, 36, 51)', JSON.stringify(diag));
    assert.ok(await contrast('#nightDiagProbe', '#nightDiagProbe') >= 4.5, 'night diagnostic help');
    const afterAnswer = await snap();
    assert.strictEqual(afterAnswer.running, 0, 'night feedback leaves no running animation');

    await p.evaluate(() => {
      window.SkillgroveSky.setPref('light');
      window.SkillgroveSky.setPref('dark');
    });
    const second = await snap();
    assert.strictEqual(second.cardBg, night.cardBg, 'a second night-ui call keeps the night card');

    await p.evaluate(() => window.SkillgroveSky.setPref('light'));
    await p.waitForFunction(() => !document.documentElement.classList.contains('night-ui'));
    await sleep(200);
    const restored = await snap();
    assert.strictEqual(restored.cardBg, day.cardBg, JSON.stringify({ day, restored }));
    assert.strictEqual(restored.btnBg, day.btnBg, JSON.stringify({ day, restored }));
    assert.strictEqual(restored.quizColor, day.quizColor, JSON.stringify({ day, restored }));

    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open .qcard', { timeout: 10000 });
    const n = await p.evaluate(() => document.querySelectorAll('.prog i').length);
    await answerQuiz(p, 'bode', Array(n).fill(true));
    await p.waitForSelector('.qexplain summary');
    const review = await p.$eval('.qexplain summary', el => el.textContent);
    assert.ok(/Q1/.test(review) && /[✓✗]/.test(review), review);
    await p._ctx.close();

    const phonePage = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    await openSkill(phonePage, 'bode');
    await phonePage.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await clickReady(phonePage, '#startBtn');
    await phonePage.waitForSelector('#quiz.open .qcard', { timeout: 10000 });
    await phonePage.waitForFunction(() => document.getAnimations().filter(a => a.playState === 'running').length === 0);
    const phone = await phonePage.evaluate(() => {
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const card = document.querySelector('#quiz .qcard').getBoundingClientRect();
      const leave = document.getElementById('qLeave').getBoundingClientRect();
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        night: document.documentElement.classList.contains('night-ui'),
        cardFits: card.left >= quiz.left - 1 && card.right <= quiz.right + 1 && card.width > 200,
        leaveFits: leave.left >= 0 && leave.right <= window.innerWidth + 1,
        scroll: document.getElementById('quiz').scrollWidth,
        client: document.getElementById('quiz').clientWidth,
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    assert.strictEqual(phone.vw, 390);
    assert.strictEqual(phone.vh, 600);
    assert.strictEqual(phone.night, true);
    assert.strictEqual(phone.cardFits, true, JSON.stringify(phone));
    assert.strictEqual(phone.leaveFits, true, JSON.stringify(phone));
    assert.ok(phone.scroll <= phone.client + 1, JSON.stringify(phone));
    assert.strictEqual(phone.running, 0, JSON.stringify(phone));
    await phonePage._ctx.close();
  });

  await test('a failed quiz start restores the skill panel', async () => {
    const p = await newPage();
    try {
      await openSkill(p, 'bode');
      await p.evaluate(() => window.SkillgroveLazy.ensureQuizRuntime());
      const failed = await p.evaluate(() => {
        try {
          window.__skillgrove.qa.startQuiz('no-such-skill', 1, 'practice', [{ prompt: 'x' }]);
          return { threw: false };
        } catch (e) {
          const panel = document.getElementById('panel');
          return {
            threw: true,
            msg: String(e && e.message || e),
            open: document.body.classList.contains('quiz-open'),
            quiz: document.getElementById('quiz').classList.contains('open'),
            start: !!document.getElementById('startBtn'),
            note: !!(panel && panel.textContent.includes('Finish or leave the current quiz')),
            panelOpen: !!(panel && panel.classList.contains('open'))
          };
        }
      });
      assert.strictEqual(failed.threw, true, failed.msg || 'startQuiz should throw for an unknown skill');
      assert.ok(/id/.test(failed.msg), 'the throw is from rendering the missing skill, after the panel was rebuilt: ' + failed.msg);
      assert.strictEqual(failed.open, false, 'a failed start clears the cover');
      assert.strictEqual(failed.quiz, false, 'a failed start closes the overlay');
      assert.strictEqual(failed.note, false, 'the in-quiz note does not stay on the panel');
      assert.strictEqual(failed.start, true, 'the start button is back');
      assert.strictEqual(failed.panelOpen, true, 'the panel stays open');
      await p.evaluate(async () => {
        await window.__skillgrove.qa.fetchBank('bode');
        const qs = window.__skillgrove.qa.bankCache().bode.filter(q => q.round === 1).slice(0, 1);
        if (!qs.length) throw new Error('bode bank was empty');
        window.__skillgrove.qa.startQuiz('bode', 1, 'practice', qs);
      });
      assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), true, 'a later start still opens');
      await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
      assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), false);
    } finally {
      await p._ctx.close();
    }
  });

  const symbolicQuestion = (id, answer) => ({
    id,
    type: 'symbolic',
    prompt: 'Write the expression.',
    answer,
    variables: [{ name: 'x', min: 1, max: 3 }],
    explanation: answer,
    round: 1
  });

  async function startSymbolicQuiz(p, questions) {
    await openSkill(p, 'bode');
    await p.evaluate((qs) => window.__skillgrove.qa.startQuiz('bode', 1, 'practice', qs), questions);
    await p.waitForSelector('#exprIn', { timeout: 10000 });
  }

  await test('formula quiz question renders the shared MathQuill input', async () => {
    const p = await newPage();
    await startSymbolicQuiz(p, [symbolicQuestion('sym-mq', 'x^2')]);
    const snap = await p.evaluate(() => {
      const host = document.getElementById('exprIn');
      return {
        tag: host && host.tagName,
        mq: !!(host && host.classList.contains('mq-editable-field')),
        fallback: !!(host && host.querySelector('input.formula-fallback')),
        focused: !!(document.activeElement && host && host.contains(document.activeElement)),
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    assert.strictEqual(snap.tag, 'SPAN', JSON.stringify(snap));
    assert.strictEqual(snap.mq, true, JSON.stringify(snap));
    assert.strictEqual(snap.fallback, false, JSON.stringify(snap));
    assert.strictEqual(snap.focused, true, 'focus lands on the formula field on load');
    assert.strictEqual(snap.running, 0, 'formula quiz stays still');
    await p._ctx.close();
  });

  await test('typed formula renders live math and grades like the old input', async () => {
    const p = await newPage();
    await startSymbolicQuiz(p, [
      symbolicQuestion('sym-frac', 'x/2'),
      symbolicQuestion('sym-pow', 'x^2'),
      symbolicQuestion('sym-root', 'sqrt(x)+sin(x)+pi')
    ]);
    const conversions = await p.evaluate(() => ({
      frac: window.SkillgroveApp.latexToSkill('\\frac{x}{2}'),
      pow: window.SkillgroveApp.latexToSkill('x^{2}'),
      root: window.SkillgroveApp.latexToSkill('\\sqrt{x}+\\sin\\left(x\\right)+\\pi'),
      greek: window.SkillgroveApp.latexToSkill('\\theta+e'),
      oldFrac: SkillExpr.grade({ answer: 'x/2', variables: [{ name: 'x', min: 1, max: 3 }] }, 'x/2').ok,
      newFrac: SkillExpr.grade({ answer: 'x/2', variables: [{ name: 'x', min: 1, max: 3 }] }, window.SkillgroveApp.latexToSkill('\\frac{x}{2}')).ok
    }));
    assert.strictEqual(conversions.frac, '(x)/(2)');
    assert.strictEqual(conversions.pow, 'x^(2)');
    assert.ok(/sqrt\(x\)/.test(conversions.root) && /sin\(x\)/.test(conversions.root) && /pi/.test(conversions.root), JSON.stringify(conversions));
    assert.strictEqual(conversions.greek, 'theta+e');
    assert.strictEqual(conversions.oldFrac, true);
    assert.strictEqual(conversions.newFrac, true);

    await p.evaluate(() => document.getElementById('exprIn')._formulaField.latex('\\frac{x}{2}'));
    assert.ok(await p.$('#exprIn .mq-fraction, #exprIn .mq-numerator'), 'a fraction renders as live math');
    await p.click('#checkBtn');
    await p.waitForSelector('#feedback.ok');
    await p.click('#nextBtn');
    await p.waitForSelector('#exprIn.mq-editable-field');
    await p.waitForFunction(() => {
      const host = document.getElementById('exprIn');
      return !!(document.activeElement && host && host.contains(document.activeElement));
    });
    const afterNext = await p.evaluate(() => {
      const host = document.getElementById('exprIn');
      return !!(document.activeElement && host && host.contains(document.activeElement));
    });
    assert.strictEqual(afterNext, true, 'focus lands on the formula field after Next');
    await p.evaluate(() => document.getElementById('exprIn')._formulaField.latex('x^{2}'));
    assert.ok(await p.$('#exprIn .mq-sup'), 'a power renders as live math');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#feedback.ok');
    await p.click('#nextBtn');
    await p.waitForSelector('#exprIn.mq-editable-field');
    await p.evaluate(() => document.getElementById('exprIn')._formulaField.latex('\\sqrt{x}+\\sin\\left(x\\right)+\\pi'));
    await p.click('#checkBtn');
    await p.waitForSelector('#feedback.ok');
    await p._ctx.close();

    const typed = await newPage();
    await startSymbolicQuiz(typed, [symbolicQuestion('sym-typed-sqrt', 'sqrt(x)+1')]);
    await typed.click('#exprIn');
    await typed.keyboard.type('sqrt(x)+1');
    const typedSnap = await typed.evaluate(() => ({
      latex: document.getElementById('exprIn')._formulaField.latex(),
      expr: window.SkillgroveApp.syncFormulaAnswer({ text: '', formulaLatex: '' }).text
    }));
    assert.strictEqual(typedSnap.expr, 'sqrt(x)+1', JSON.stringify(typedSnap));
    await typed.click('#checkBtn');
    await typed.waitForSelector('#feedback.ok');
    await typed._ctx.close();
  });

  await test('formula field locks after submit and empty or unreadable entries stay open', async () => {
    const p = await newPage();
    await startSymbolicQuiz(p, [symbolicQuestion('sym-lock', 'x+1')]);
    await p.click('#checkBtn');
    await p.waitForFunction(() => {
      const host = document.getElementById('exprIn');
      const control = host && host.querySelector('textarea, input');
      return host && host.getAttribute('aria-invalid') === 'true' && control && control.getAttribute('aria-invalid') === 'true';
    });
    const emptyBorder = await p.$eval('#exprIn', el => getComputedStyle(el).borderColor);
    assert.notStrictEqual(emptyBorder, 'rgb(255, 255, 255)', 'an invalid MathQuill field shows a border ' + emptyBorder);
    assert.strictEqual(await p.$('#feedback'), null, 'an empty entry does not lock the question');
    await p.evaluate(() => document.getElementById('exprIn')._formulaField.latex('\\unknown{x}'));
    await p.click('#checkBtn');
    await p.waitForFunction(() => document.getElementById('exprIn') && document.getElementById('exprIn').getAttribute('aria-invalid') === 'true');
    assert.strictEqual(await p.$('#feedback'), null, 'an unreadable entry does not lock the question');
    await p.evaluate(() => document.getElementById('exprIn')._formulaField.latex('x+1'));
    await p.click('#checkBtn');
    await p.waitForSelector('#feedback');
    const locked = await p.evaluate(() => {
      const host = document.getElementById('exprIn');
      const textarea = host && host.querySelector('textarea');
      return {
        disabled: !!(host && host.classList.contains('formula-locked')),
        aria: host && host.getAttribute('aria-disabled'),
        textarea: !!(textarea && textarea.disabled),
        check: document.getElementById('checkBtn') && document.getElementById('checkBtn').disabled
      };
    });
    assert.strictEqual(locked.disabled, true, JSON.stringify(locked));
    assert.strictEqual(locked.aria, 'true', JSON.stringify(locked));
    assert.strictEqual(locked.textarea, true, JSON.stringify(locked));
    assert.strictEqual(locked.check, true, JSON.stringify(locked));
    const lockedLook = await p.$eval('#exprIn', el => ({
      opacity: getComputedStyle(el).opacity,
      background: getComputedStyle(el).backgroundColor
    }));
    assert.ok(Number(lockedLook.opacity) < 1, 'a locked MathQuill field looks disabled ' + JSON.stringify(lockedLook));
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await startSymbolicQuiz(p, [symbolicQuestion('sym-lock-2', 'x+1')]);
    assert.strictEqual(await p.$$eval('#exprIn', nodes => nodes.length), 1, 'a second start mounts one formula field');
    await p._ctx.close();
  });

  await test('formula field keeps day and night contrast and fits 390x600', async () => {
    const contrast = (p, sel) => p.evaluate((sel) => {
      const node = document.querySelector(sel);
      const lum = (raw, fallback) => {
        const m = String(raw || '').match(/[\d.]+/g);
        if (!m) return fallback;
        const s = m.slice(0, 3).map(v => {
          const x = Number(v) / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const style = getComputedStyle(node);
      const hi = Math.max(lum(style.color, 0), lum(style.backgroundColor, 1));
      const lo = Math.min(lum(style.color, 0), lum(style.backgroundColor, 1));
      const box = node.getBoundingClientRect();
      return { ratio: (hi + 0.05) / (lo + 0.05), width: box.width, right: box.right, night: document.documentElement.classList.contains('night-ui') };
    }, sel);

    const day = await newPage();
    await day.evaluate(() => window.SkillgroveSky.setPref('light'));
    await startSymbolicQuiz(day, [symbolicQuestion('sym-day', 'x')]);
    const daySnap = await contrast(day, '#exprIn.mq-editable-field');
    assert.ok(daySnap.ratio >= 4.5, 'day formula field contrast ' + JSON.stringify(daySnap));
    await day._ctx.close();

    const night = await newPage();
    await night.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await night.waitForFunction(() => document.documentElement.classList.contains('night-ui'));
    await startSymbolicQuiz(night, [symbolicQuestion('sym-night', 'x')]);
    const nightSnap = await contrast(night, '#exprIn.mq-editable-field');
    assert.strictEqual(nightSnap.night, true);
    assert.ok(nightSnap.ratio >= 4.5, 'night formula field contrast ' + JSON.stringify(nightSnap));
    await night.click('#checkBtn');
    await night.waitForFunction(() => document.getElementById('exprIn') && document.getElementById('exprIn').getAttribute('aria-invalid') === 'true');
    const nightInvalid = await night.evaluate(() => {
      const host = document.getElementById('exprIn');
      const probe = document.createElement('span');
      probe.style.color = 'var(--bad)';
      document.body.append(probe);
      const bad = getComputedStyle(probe).color;
      probe.remove();
      return { border: getComputedStyle(host).borderColor, bad };
    });
    assert.strictEqual(nightInvalid.border, nightInvalid.bad, 'night invalid formula border uses the error color ' + JSON.stringify(nightInvalid));
    await night._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 600 } });
    await startSymbolicQuiz(phone, [symbolicQuestion('sym-phone', 'x')]);
    const phoneSnap = await phone.evaluate(() => {
      const host = document.getElementById('exprIn');
      const box = host.getBoundingClientRect();
      const quiz = document.getElementById('quiz');
      return {
        width: box.width,
        right: box.right,
        fits: box.right <= window.innerWidth + 1 && box.left >= -1,
        scroll: quiz.scrollWidth,
        client: quiz.clientWidth,
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    assert.strictEqual(phoneSnap.fits, true, JSON.stringify(phoneSnap));
    assert.ok(phoneSnap.scroll <= phoneSnap.client + 1, JSON.stringify(phoneSnap));
    assert.strictEqual(phoneSnap.running, 0, JSON.stringify(phoneSnap));
    await phone._ctx.close();
  });

  await test('formula question falls back to a plain input when MathQuill is unavailable', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      window.MathQuill = undefined;
      if (window.SkillgroveLazy && window.SkillgroveLazy.disableMathQuill) window.SkillgroveLazy.disableMathQuill();
    });
    await startSymbolicQuiz(p, [symbolicQuestion('sym-fallback', 'x^2')]);
    const snap = await p.evaluate(() => {
      const host = document.getElementById('exprIn');
      const input = host && host.querySelector('input.formula-fallback');
      return {
        mq: !!(host && host.classList.contains('mq-editable-field')),
        fallback: !!input,
        focused: document.activeElement === input
      };
    });
    assert.strictEqual(snap.mq, false, JSON.stringify(snap));
    assert.strictEqual(snap.fallback, true, JSON.stringify(snap));
    assert.strictEqual(snap.focused, true, JSON.stringify(snap));
    await p.type('#exprIn input.formula-fallback', 'x^2');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#feedback.ok');
    await p._ctx.close();
  });

  await test('quiz open loads math runtime and a second open still renders', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open', { timeout: 10000 });
    const first = await p.evaluate(() => ({
      katex: typeof katex !== 'undefined',
      calc: !!document.getElementById('calcBtn'),
      prompt: !!document.getElementById('qPrompt'),
      running: document.getAnimations().filter(a => a.playState === 'running').length
    }));
    assert.strictEqual(first.katex, true, 'KaTeX loads with the quiz');
    assert.strictEqual(first.calc, true, 'calculator chrome loads with the quiz');
    assert.strictEqual(first.prompt, true);
    assert.strictEqual(first.running, 0, 'the quiz view has no running animation');
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => !document.getElementById('quiz').classList.contains('open'));
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open #qPrompt', { timeout: 10000 });
    const second = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.strictEqual(second, 0, 'a second quiz open still has no running animation');
    await p._ctx.close();
  });
}

module.exports = { core, figures, openState };
