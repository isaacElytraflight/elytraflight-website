/**
 * To-do notebook: add, remove, marks, and the phone layout.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function notebook(ctx) {
  const {
    path,
    assert,
    NSKILL,
    NPLAY,
    NSOON,
    sleep,
    pickBoxes,
    waitForAppReady,
    clickReady,
    newPage,
    store,
    T,
    now,
    DAY,
    openSkill,
    answerQuiz,
    test,
  } = ctx;
  const ART = process.env.SKILLTREE_SHOTS || path.join(__dirname, 'shots');

  async function shot(p, name) {
    await p.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); });
    const book = await p.$('#todoBook');
    await book.screenshot({ path: path.join(ART, name) });
  }

  await test('to-do list starts empty, adds and removes skills and challenges, and persists', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    assert.strictEqual(await p.$('#banner .rd'), null, 'the top-bar ready queue should be gone');
    const welcome = await p.$eval('#banner', e => e.textContent);
    assert(!/Ready to learn:/.test(welcome));
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), false);
    assert.strictEqual(await p.$eval('#todoCount', e => e.textContent), '0');
    assert.strictEqual(await p.$eval('#todoPaper', e => e.textContent), 'Nothing here yet.');
    await shot(p, 'todo_desktop_empty.png');

    await openSkill(p, 'tf');
    await p.waitForSelector('#addTodoSkill');
    assert.strictEqual(await p.$('#addTodoChallenge'), null, 'the panel has one add button');
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Add to to-do list');
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(200);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 0 }
    ], 'an unpracticed skill adds practice, once');

    await openSkill(p, 'bode');
    await p.waitForSelector('#addTodoSkill');
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Add to to-do list');
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(200);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));

    await p.evaluate(() => document.getElementById('btnQueue').click());
    await sleep(200);
    const queueAdd = await p.$$eval('.qrow', rows => rows.map(row => ({
      id: row.dataset.id,
      added: row.querySelector('.todo-add') ? row.querySelector('.todo-add').disabled : null
    })));
    const bodeRow = queueAdd.find(r => r.id === 'bode');
    assert(bodeRow && bodeRow.added === true, 'the open mastery challenge shows as already added');
    await p.keyboard.press('Escape');
    await sleep(150);

    const listed = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(listed, [
      { type: 'skill', id: 'tf', from: 0 },
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(200);
    await shot(p, 'todo_desktop_filled.png');

    await p.click('#todoPaper .todo-line[data-type="skill"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Transfer functions');
    assert.strictEqual(await p.$eval('#panel', e => e.classList.contains('open')), true);
    assert.strictEqual(await p.$('#quiz.open'), null, 'a practice line opens the skill info panel');
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);
    await p.click('#todoPaper .todo-line[data-type="challenge"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null, 'a mastery line opens the skill info panel, not the quiz');
    assert.strictEqual(await p.$eval('#panel', e => e.classList.contains('open')), true);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Bode plots: magnitude and phase');
    assert(/Start mastery challenge/.test(await p.$eval('#startBtn', e => e.textContent)));
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);

    await p.click('#todoEdit');
    await sleep(100);
    assert.strictEqual(await p.$eval('#todoEdit', e => e.textContent), 'Done');
    await shot(p, 'todo_desktop_edit.png');
    const grip = await p.$('.todo-line[data-type="skill"] .todo-grip');
    const challenge = await p.$('.todo-line[data-type="challenge"]');
    const gbox = await grip.boundingBox();
    const cbox = await challenge.boundingBox();
    await p.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2);
    await p.mouse.down();
    await p.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height + 6, { steps: 10 });
    await p.mouse.up();
    await sleep(200);
    const moved = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(moved, [
      { type: 'challenge', id: 'bode', from: 1 },
      { type: 'skill', id: 'tf', from: 0 }
    ], 'drag moves the skill after the challenge');

    await p.click('.todo-line[data-type="skill"] .todo-remove');
    await sleep(150);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    await p.click('#todoEdit');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    const saved = await store(p);
    assert.strictEqual(saved.skills.bode.tier, 1);
    assert.deepStrictEqual(saved.todo, [{ type: 'challenge', id: 'bode', from: 1 }]);
    await p._ctx.close();
  });

  await test('queue next session appends skills then challenges, skips dupes and coming-soon', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    await p.evaluate(() => document.getElementById('scopeAll').click());
    const soonId = await p.evaluate(() => {
      const playable = new Set(window.__skillgrove.playableIds());
      const ids = new Set();
      (window.__skillgrove.collections.data().boxes || []).forEach(box => {
        (box.skills || []).forEach(id => { if (!playable.has(id)) ids.add(id); });
      });
      return [...ids][0] || 'power-method-eigenvector';
    });
    await openSkill(p, soonId);
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(150);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'focused courses are not a queue fallback');
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id)), [soonId]);
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 6));
    await p.evaluate(date => {
      window.__skillgrove.exams.add({ id: 'ex-q', date, label: 'Quiz', skills: ['bode'] });
      window.__skillgrove.calculatePlan();
    }, when);
    const session = await p.evaluate(() => {
      const row = window.__skillgrove.savedPlan().sessions[0];
      return row.items.map(it => ({ type: it.type, id: it.id, from: it.from }));
    });
    assert(session.length > 0, 'the saved exam session has work');
    assert(session.findIndex(it => it.type === 'challenge') > session.map(it => it.type).lastIndexOf('skill') || session.every(it => it.type !== 'skill') || session.every(it => it.type !== 'challenge'));
    const anchor = session[0];
    if (!await p.evaluate(id => window.__skillgrove.todo.list().some(it => it.id === id), anchor.id)) {
      await p.evaluate(item => window.__skillgrove.todo.add(item.type, item.id), anchor);
    }
    await sleep(100);
    await p.click('#todoQueueSession');
    await sleep(250);
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    const queued = after.filter(it => it.source === 'plan');
    assert(queued.length > 0, 'the queue tags exam-plan lines');
    assert(queued.every(it => Number.isInteger(it.from) && it.from >= 0 && it.from <= 4));
    assert.strictEqual(after.filter(it => it.id === soonId).length, 1, 'the manually added skill is not queued again');
    assert(after.filter(it => it.type === anchor.type && it.id === anchor.id).length === 1);
    await p._ctx.close();
  });

  async function todoMarks(p) {
    return p.$$eval('#todoPaper .todo-line', lines => lines.map(line => {
      const m = line.querySelector('.todo-mark');
      return {
        id: line.dataset.id,
        type: line.dataset.type,
        mark: m.getAttribute('data-mark'),
        text: m.textContent.replace(/\s+/g, ' ').trim(),
        svg: !!m.querySelector('svg')
      };
    }));
  }

  await test('to-do marks show the level step, and a click opens that skill', async () => {
    const p = await newPage(T({
      tf: { tier: 1, lastPracticed: now - DAY, history: [] },
      phasors: { tier: 2, lastPracticed: now - DAY, history: [] },
      'pole-zero': { tier: 3, lastPracticed: now - DAY, history: [] },
      'lti-def': { tier: 4, lastPracticed: now - DAY, history: [] }
    }));
    await p.evaluate(() => {
      const t = window.__skillgrove.todo;
      t.add('skill', 'bode');
      t.add('challenge', 'tf');
      t.add('challenge', 'phasors');
      t.add('challenge', 'pole-zero');
    });
    await sleep(200);
    const marks = await todoMarks(p);
    assert.deepStrictEqual(marks, [
      { id: 'bode', type: 'skill', mark: '0 → P', text: '0 → P', svg: false },
      { id: 'tf', type: 'challenge', mark: 'P → 1', text: 'P → 1', svg: false },
      { id: 'phasors', type: 'challenge', mark: '1 → 2', text: '1 → 2', svg: false },
      { id: 'pole-zero', type: 'challenge', mark: '2 → 👑', text: '2 → 👑', svg: false }
    ]);
    await shot(p, 'todo_level_marks.png');
    const art = process.env.SKILLGROVE_TODO_SHOT;
    if (art) {
      const book = await p.$('#todoBook');
      await book.screenshot({ path: art });
    }

    await p.evaluate(() => window.__skillgrove.todo.add('skill', 'tf'));
    await sleep(100);
    const sameStep = await todoMarks(p);
    assert.deepStrictEqual(sameStep.filter(m => m.id === 'tf').map(m => m.mark), ['P → 1', 'P → 1']);
    await p.evaluate(() => window.__skillgrove.todo.add('skill', 'lti-def'));
    await sleep(100);
    const mastered = await p.$eval('#todoPaper .todo-line[data-id="lti-def"] .todo-mark', e => ({
      mark: e.getAttribute('data-mark'),
      text: e.textContent
    }));
    assert.deepStrictEqual(mastered, { mark: '👑', text: '👑' });
    await p.click('#todoPaper .todo-line[data-id="lti-def"] .todo-hit');
    await sleep(250);
    assert.strictEqual(await p.$('#panel .todo-add'), null, 'a mastered skill has no next step to add');
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(100);

    await p.click('#todoPaper .todo-line[data-id="bode"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Bode plots: magnitude and phase');
    assert(/Tier: Unpracticed/.test(await p.$eval('#panelTier', e => e.textContent)));
    assert(/Start Round 1 quiz/.test(await p.$eval('#startBtn', e => e.textContent)));
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);
    await p.click('#todoPaper .todo-line[data-id="pole-zero"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Poles and zeros of a transfer function');
    assert(/Start mastery challenge → Mastered/.test(await p.$eval('#startBtn', e => e.textContent)));
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Already on your to-do list');
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    const kept = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(kept, [
      { type: 'skill', id: 'bode', from: 0 },
      { type: 'challenge', id: 'tf', from: 1 },
      { type: 'challenge', id: 'phasors', from: 2 },
      { type: 'challenge', id: 'pole-zero', from: 3 },
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'skill', id: 'lti-def', from: 4 }
    ]);
    const again = await todoMarks(p);
    assert.strictEqual(again[0].mark, '0 → P');
    assert.strictEqual(again[3].text, '2 → 👑');
    await p._ctx.close();
  });

  await test('finishing a step removes that to-do line and a miss leaves it', async () => {
    const p = await newPage(T({
      tf: { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    await p.evaluate(() => {
      const t = window.__skillgrove.todo;
      t.add('skill', 'bode');
      t.add('skill', 'tf');
      t.add('challenge', 'tf');
    });
    await sleep(150);
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, false, true]);
    assert.strictEqual((await store(p)).skills.bode.tier, 1);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ], 'finishing practice drops the unpracticed line and leaves the other skill');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ], 'the cleared practice line stays gone after reload');

    await p.evaluate(() => window.__skillgrove.todo.add('challenge', 'bode'));
    await sleep(100);
    assert.deepStrictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).find(it => it.id === 'bode'), {
      type: 'challenge', id: 'bode', from: 1
    });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [false, true, false]);
    assert.strictEqual((await store(p)).skills.bode.tier, 1);
    assert.strictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).some(it => it.id === 'bode' && it.type === 'challenge'), true, 'a failed mastery challenge stays on the list');

    await p.click('#resRetry');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, false]);
    assert.strictEqual((await store(p)).skills.bode.tier, 2);
    const afterPass = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(afterPass.some(it => it.id === 'bode'), false, 'passing the challenge drops lines added at the old tier');
    assert.deepStrictEqual(afterPass.filter(it => it.id === 'tf'), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ]);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    assert.strictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).some(it => it.id === 'bode'), false);

    await p.evaluate(() => window.__skillgrove.todo.add('challenge', 'bode'));
    await sleep(150);
    const readded = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(readded.find(it => it.id === 'bode'), { type: 'challenge', id: 'bode', from: 2 });
    assert.strictEqual(await p.$eval('#todoPaper .todo-line[data-id="bode"] .todo-mark', e => e.getAttribute('data-mark')), '1 → 2');
    await openSkill(p, 'bode');
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));
    await p._ctx.close();
  });

  await test('old progress without todo or scope still loads, and retired todo ids are cleaned', async () => {
    const old = await newPage(T({ bode: { tier: 2, lastPracticed: now - DAY, history: [] } }));
    assert.deepStrictEqual(await old.evaluate(() => window.__skillgrove.todo.list()), []);
    assert.strictEqual((await store(old)).skills.bode.tier, 2);
    assert.strictEqual(await old.$('#todoQueueSession') !== null, true);
    await old._ctx.close();

    const seed = T({ bode: { tier: 1, lastPracticed: now, history: [] } });
    seed.todo = [
      { type: 'skill', id: 'saturation' },
      { type: 'challenge', id: 'bjt-gain' },
      { type: 'skill', id: 'gone-skill' },
      { type: 'skill', id: 'bode' },
      { type: 'skill', id: 'saturation' }
    ];
    seed.scope = { v: 2, boxes: ['ee105-ch2'] };
    const p = await newPage(seed);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'square-law', from: 0 },
      { type: 'challenge', id: 'bjt-action', from: 0 },
      { type: 'skill', id: 'bode', from: 1 }
    ]);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['ee105-ch2']);
    const disk = await store(p);
    assert.strictEqual(disk.skills.saturation, undefined);
    assert.strictEqual(disk.todo.some(it => it.id === 'gone-skill' || it.id === 'saturation'), false);
    await p._ctx.close();
  });

  await test('scope in the progress file restores on load and beats a stale legacy key', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ch2', 'me132']);
    const stored = await store(p);
    assert.ok(stored.scope && stored.scope.boxes.includes('ee105-ch2') && stored.scope.boxes.includes('me132'));
    assert.strictEqual(stored.scope.boxes.includes('ee105-ucb'), false);
    await p.evaluate(() => localStorage.setItem('skilltree.planscope.v1', JSON.stringify({ v: 2, boxes: ['ee105-ucb'] })));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    const scope = await p.evaluate(() => window.__skillgrove.collections.scope());
    assert.deepStrictEqual(scope, (await store(p)).scope.boxes);
    assert.ok(scope.includes('ee105-ch2') && scope.includes('me132'));
    assert.strictEqual(scope.includes('ee105-ucb'), false);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.scope = { v: 2, boxes: ['me132'] };
      cur.savedAt = Date.now();
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.removeItem('skilltree.planscope.v1');
      window.__skillgrove.reloadProgress();
    });
    await sleep(300);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['me132']);
    await p._ctx.close();
  });

  await test('to-do notebook collapses on a phone and still edits', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }), { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), true);
    await shot(p, 'todo_mobile_collapsed.png');
    await p.click('#todoToggle');
    await sleep(150);
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), false);
    assert(/Nothing here yet/.test(await p.$eval('#todoPaper', e => e.textContent)));
    await shot(p, 'todo_mobile_empty.png');
    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'bode');
      window.__skillgrove.todo.add('challenge', 'tf');
    });
    await sleep(200);
    const n = await p.evaluate(() => window.__skillgrove.todo.list().length);
    assert(n > 1, 'added lines fill the notebook');
    await shot(p, 'todo_mobile_filled.png');
    await p.click('#todoEdit');
    await sleep(100);
    assert(await p.$('.todo-remove'));
    await shot(p, 'todo_mobile_edit.png');
    const before = await p.evaluate(() => window.__skillgrove.todo.list().length);
    await p.click('.todo-remove');
    await sleep(150);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.list().length), before - 1);
    await p._ctx.close();
  });

  await test('unpracticed count excludes coming-soon skills', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    const stats = await p.evaluate(() => ({
      unpracticed: document.querySelector('#stats .chip[data-tier="0"] b').textContent,
      soon: document.querySelector('#stats .chip[data-stat="soon"] b').textContent,
      banner: document.getElementById('banner').textContent,
      wide: document.body.innerText.includes('Go wide before deep'),
      strip: document.getElementById('strip'),
      feedbackInHeader: document.getElementById('appHeader').contains(document.getElementById('btnFeedback'))
    }));
    assert.strictEqual(stats.unpracticed, String(NPLAY - 1));
    assert.strictEqual(stats.soon, String(NSOON));
    assert.strictEqual(Number(stats.unpracticed) + 1 + Number(stats.soon), NSKILL);
    assert(/Report a bug \/ give feedback for Elytraflight's Skill Tree/.test(stats.banner));
    assert.strictEqual(stats.wide, false);
    assert.strictEqual(stats.strip, null);
    assert.strictEqual(stats.feedbackInHeader, true);
    await p._ctx.close();
  });
}

module.exports = { notebook };
