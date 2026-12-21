/**
 * Question flags, usage batches, and a quiz leave that must not count.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function flags(ctx) {
  const {
    fs,
    path,
    assert,
    sleep,
    MEASURE_CORS,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    flushMeasure,
    eventRows,
    openOwnProfile,
    test,
  } = ctx;
  await test('question flag and batched usage events stay anonymous', async () => {
    const p = await newPage();
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    await openSkill(p, 'bode');
    await flushMeasure(p);
    const rows = eventRows(p);
    assert(rows.length >= 3, 'focus, course, and skill open batch together, got ' + rows.map(r => r.kind).join(','));
    assert.strictEqual(p._eventPosts.length, 1, 'those events share one request');
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    const post = p._eventPosts[0];
    assert.strictEqual(post.method, 'POST');
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer ' + anon);
    assert(/return=minimal/.test(post.headers.prefer));
    assert(!/service_role/i.test(post.body + JSON.stringify(post.headers)));
    rows.forEach(row => {
      assert(/^[0-9a-f-]{36}$/i.test(row.install_id), row.install_id);
      assert.strictEqual(row.user_id, null);
      assert.strictEqual(row.user_agent, undefined);
      assert.strictEqual(row.ip, undefined);
      assert.strictEqual(row.email, undefined);
    });
    const skill = rows.find(r => r.kind === 'skill_open');
    assert.strictEqual(skill.skill_id, 'bode');
    assert.strictEqual(skill.box_id, 'ee105-ucb');
    assert.strictEqual(rows.find(r => r.kind === 'focus').box_id, 'ee105-ucb');
    assert.strictEqual(rows.find(r => r.kind === 'course_open').box_id, 'ee105-ucb');

    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'Escape stays closed after a redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.getAttribute('aria-expanded')), 'false');
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    const bounds = await p.evaluate(() => {
      const r = document.querySelector('.qflag-form').getBoundingClientRect();
      return { left: r.left, right: r.right, vw: window.innerWidth };
    });
    assert(bounds.left >= -1 && bounds.right <= bounds.vw + 1, 'flag form stays in the viewport');
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', 'The axis label is cramped.');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    const kept = await p.evaluate(() => ({
      hidden: document.querySelector('.qflag-form').hidden,
      reason: (document.querySelector('.qflag-form input[type="radio"]:checked') || {}).value,
      note: document.getElementById('flagComment').value
    }));
    assert.strictEqual(kept.hidden, false, 'redrawing the question keeps the flag form open');
    assert.strictEqual(kept.reason, 'typo');
    assert.strictEqual(kept.note, 'The axis label is cramped.');
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await p.screenshot({ path: '/opt/cursor/artifacts/skillgrove-flag-question.png' });
    }
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(p._flagPosts.length, 1);
    const flagBody = JSON.parse(p._flagPosts[0].body);
    const flagRow = Array.isArray(flagBody) ? flagBody[0] : flagBody;
    assert.strictEqual(flagRow.reason, 'typo');
    assert.strictEqual(flagRow.comment, 'The axis label is cramped.');
    assert.strictEqual(flagRow.question_id, 'bode-r1-q1');
    assert.strictEqual(flagRow.skill_id, 'bode');
    assert.strictEqual(flagRow.user_id, null);
    assert.strictEqual(flagRow.install_id, skill.install_id);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flagged');
    p._eventPosts.length = 0;
    const picked = await p.evaluate(() => {
      const btn = [...document.querySelectorAll('#quiz .opt')].find(b => b.dataset.o === '2');
      const qid = document.getElementById('qPrompt').dataset.qid;
      btn.click();
      return { choice: Number(btn.dataset.o), qid };
    });
    await p.waitForSelector('#feedback');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flagged', 'answering keeps the sent flag');
    await p.evaluate(() => {
      const proto = Document.prototype;
      const prev = Object.getOwnPropertyDescriptor(proto, 'visibilityState');
      Object.defineProperty(proto, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      if (prev) Object.defineProperty(proto, 'visibilityState', prev);
      else delete proto.visibilityState;
    });
    await flushMeasure(p);
    assert(!eventRows(p).some(r => r.kind === 'quiz_leave'), 'hiding the tab is not a drop-off');
    await p.click('#qLeave');
    await p.waitForSelector('#confirmLeave');
    await p.click('#confirmLeave');
    await sleep(200);
    await flushMeasure(p);
    const quizRows = eventRows(p);
    const answer = quizRows.find(r => r.kind === 'quiz_answer');
    const leave = quizRows.find(r => r.kind === 'quiz_leave');
    const started = quizRows.find(r => r.kind === 'quiz_start');
    assert(started && started.skill_id === 'bode' && started.q_count > 0);
    assert(answer, 'quiz answer was recorded');
    assert.strictEqual(answer.question_id, picked.qid);
    assert.strictEqual(answer.choice, picked.choice);
    assert.strictEqual(answer.correct, false);
    assert.strictEqual(answer.q_index, 0);
    assert(leave, 'leaving early is a drop-off');
    assert.strictEqual(leave.skill_id, 'bode');
    assert.strictEqual(leave.q_index, 0);
    const resultsFlags = await p.evaluate(() => document.querySelectorAll('.qflag-block').length);
    assert(resultsFlags === 0, 'leaving the quiz closes it');
    await p._ctx.close();
  });

  await test('usage opt-out and Do Not Track stop events but not an explicit flag', async () => {
    const p = await newPage();
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await openOwnProfile(p);
    await p.waitForSelector('#usageMeasure');
    assert.strictEqual(await p.$eval('#usageMeasure', e => e.checked), true);
    assert(/No third-party trackers/.test(await p.$eval('#usageNote', e => e.textContent)));
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await p.screenshot({ path: '/opt/cursor/artifacts/skillgrove-usage-setting.png' });
    }
    await p.click('#usageMeasure');
    await sleep(80);
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.privacy.v1')).usage), false);
    await p.click('#profileClose');
    await p.waitForFunction(() => {
      const page = document.getElementById('profilePage');
      return location.pathname.indexOf('/profile') < 0 && (!page || page.hidden);
    }, { timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz .opt', { timeout: 10000 });
    await p.evaluate(() => document.querySelector('#quiz .opt').click());
    await p.waitForSelector('#feedback');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 0, 'opt-out sends no usage events');
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="figure"]');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(p._flagPosts.length, 1);
    assert.strictEqual(JSON.parse(p._flagPosts[0].body)[0].reason, 'figure');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(300);
    await openOwnProfile(p);
    await p.waitForSelector('#usageMeasure');
    assert.strictEqual(await p.$eval('#usageMeasure', e => e.checked), false);
    await p._ctx.close();

    const dnt = await newPage(null, { dnt: true });
    await openOwnProfile(dnt);
    await dnt.waitForSelector('#usageMeasure');
    const state = await dnt.evaluate(() => ({
      checked: document.getElementById('usageMeasure').checked,
      disabled: document.getElementById('usageMeasure').disabled,
      note: document.getElementById('usageNote').textContent
    }));
    assert.strictEqual(state.checked, false);
    assert.strictEqual(state.disabled, true);
    assert(/not to be tracked/i.test(state.note));
    await dnt.click('#profileClose');
    await dnt.waitForFunction(() => {
      const page = document.getElementById('profilePage');
      return location.pathname.indexOf('/profile') < 0 && (!page || page.hidden);
    }, { timeout: 30000 });
    await waitForAppReady(dnt);
    await sleep(300);
    await openSkill(dnt, 'bode');
    await flushMeasure(dnt);
    assert.strictEqual(dnt._eventPosts.length, 0);
    await dnt._ctx.close();
  });

  await test('a queued flag still sends when usage measurement is off', async () => {
    const dnt = await newPage(null, { dnt: true });
    await dnt.evaluate(() => {
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([{
        skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'queued'
      }]));
    });
    dnt._flagPosts.length = 0;
    dnt._eventPosts.length = 0;
    await dnt.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(dnt);
    for (let i = 0; i < 20 && dnt._flagPosts.length === 0; i++) await sleep(50);
    assert.strictEqual(dnt._flagPosts.length, 1, 'a queued flag is retried with measurement off');
    assert.strictEqual(JSON.parse(dnt._flagPosts[0].body)[0].question_id, 'bode-r1-q1');
    assert.strictEqual(dnt._eventPosts.length, 0, 'usage events stay off');
    await dnt._ctx.close();
  });

  await test('flags and events stay quiet when the tables are missing', async () => {
    const p = await newPage(null, { eventsMode: 'missing', flagsMode: 'missing' });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'queued flag does not mark Flagged');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'queued flag keeps form open');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'queued flag keeps send button enabled');
    const statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusText), 'queued flag shows not-saved message: ' + statusText);
    assert(!/schema cache|isn't set up|could not find the table/i.test(await p.evaluate(() => document.body.innerText)));
    const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(queuedFlag.some(row => row.reason === 'wrong' && row.question_id === 'bode-r1-q1'));
    await flushMeasure(p);
    const afterFirst = p._eventPosts.length;
    assert(afterFirst >= 1, 'the missing table is tried');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, afterFirst, 'a missing events table is not retried in a loop');
    await p.evaluate(() => document.querySelector('#quiz .opt').click());
    await p.waitForSelector('#feedback');
    assert(await p.$('#nextBtn'));
    await p._ctx.close();
  });

  await test('flag rate limit keeps form open and shows not-saved message', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', 'Rate-limited test.');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'rate-limited flag does not mark Flagged');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'rate-limited flag keeps form open');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'rate-limited flag keeps send button enabled');
    const statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusText), 'rate-limited flag shows not-saved message: ' + statusText);
    const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(queuedFlag.some(row => row.reason === 'typo' && row.question_id === 'bode-r1-q1'), 'rate-limited flag is queued locally');
    await p._ctx.close();
  });

  await test('flag not-saved message persists after quiz redraw', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.type('#flagComment', 'Redraw test note.');
    await p.click('#flagSend');
    await sleep(250);
    const statusBefore = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusBefore), 'initial not-saved message: ' + statusBefore);
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'form stays open after redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'button text after redraw');
    const statusAfter = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusAfter), 'not-saved message persists after redraw: ' + statusAfter);
    const reason = await p.$eval('.qflag-form input[type="radio"]:checked', e => e.value);
    assert.strictEqual(reason, 'wrong', 'reason preserved after redraw');
    const comment = await p.$eval('#flagComment', e => e.value);
    assert.strictEqual(comment, 'Redraw test note.', 'comment preserved after redraw');
    await p._ctx.close();
  });

  await test('editing or closing a queued flag keeps the not-saved message', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.type('#flagComment', 'Before the edit.');
    await p.click('#flagSend');
    await sleep(250);
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', ' After.');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'editing keeps the form open');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'the send button stays usable');
    let statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved/i.test(statusText), 'an edit does not clear the not-saved message: ' + statusText);
    assert.strictEqual(await p.$eval('.qflag-form input[type="radio"]:checked', e => e.value), 'typo');
    assert.strictEqual(await p.$eval('#flagComment', e => e.value), 'Before the edit. After.');
    await p.click('#flagBtn');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the flag button still closes the form');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'closing the form stays closed after a redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question');
    await p.click('#flagBtn');
    statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved/i.test(statusText), 'reopening still shows the flag was not saved: ' + statusText);
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false);
    await p._ctx.close();
  });

  await test('closing the form while a flag send is in flight stays closed', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    const release = () => {
      const held = p._heldFlags || [];
      p._heldFlags = [];
      p._flagsHold = false;
      held.forEach(req => {
        try {
          req.respond({
            status: 429,
            contentType: 'application/json',
            headers: MEASURE_CORS,
            body: JSON.stringify({ code: '54000', message: 'hourly flag rate limit exceeded' })
          });
        } catch (e) { }
      });
      return held.length;
    };
    try {
      await openSkill(p, 'bode');
      await clickReady(p, '#startBtn');
      await p.waitForSelector('#flagBtn', { timeout: 10000 });
      await p.click('#flagBtn');
      await p.click('.qflag-form input[value="figure"]');
      p._flagsHold = true;
      await p.click('#flagSend');
      for (let i = 0; i < 40 && !(p._heldFlags && p._heldFlags.length); i++) await sleep(50);
      assert.strictEqual((p._heldFlags || []).length, 1, 'the flag request stays in flight');
      await p.click('#flagBtn');
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the form closes while the send is in flight');
      assert.strictEqual(release(), 1);
      await sleep(250);
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the late queued result does not reopen the form');
      assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'a queued flag is not marked Flagged');
      assert.strictEqual(await p.$eval('#flagBtn', e => e.disabled), false);
      await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
      await sleep(100);
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'a redraw keeps the dismissed form closed');
      await p.click('#flagBtn');
      const statusText = await p.$eval('.qflag-status', e => e.textContent);
      assert(/not saved/i.test(statusText), 'reopening shows the flag was not saved: ' + statusText);
      assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'the send button stays usable');
      const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
      assert(queuedFlag.some(row => row.reason === 'figure' && row.question_id === 'bode-r1-q1'));
    } finally {
      release();
      await p._ctx.close();
    }
  });

  await test('a rate-limited usage batch stays queued and is sent again', async () => {
    const p = await newPage(null, { eventsFail: 1 });
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 1, 'the rate-limited attempt is the first post');
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(kept.length >= 1, 'the failed batch is still on this device');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 2, 'the next flush retries that batch');
    const after = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert.strictEqual(after.length, 0, 'a successful retry clears the queue');
    await p._ctx.close();
  });

  await test('a queued mixed batch sends one key set and a poison row does not block it', async () => {
    const p = await newPage();
    await flushMeasure(p);
    const install = await p.evaluate(() => localStorage.getItem('skilltree.install.v1'));
    assert(/^[0-9a-f-]{36}$/i.test(install), install);
    const eventCols = ['kind', 'install_id', 'user_id', 'skill_id', 'box_id', 'question_id', 'mode', 'round', 'choice', 'q_index', 'q_count', 'score', 'n_total', 'correct', 'passed', 'choices'];
    const flagCols = ['install_id', 'user_id', 'skill_id', 'question_id', 'reason', 'comment'];
    p._eventPosts.length = 0;
    p._flagPosts.length = 0;
    await p.evaluate(installId => {
      localStorage.setItem('skilltree.events.q.v1', JSON.stringify([
        { kind: 'session', install_id: installId, user_id: null },
        { kind: 'focus', install_id: installId, user_id: null, box_id: 'ee105-ucb', mode: 'all' },
        { kind: 'quiz_answer', install_id: installId, user_id: null, skill_id: 'bode', question_id: 'bode-r1-q1', correct: true, choice: 2, choices: [2, 0] }
      ]));
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([
        { skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'note' },
        { skill_id: 'bode', question_id: 'bode-r1-q2', reason: 'wrong', comment: '' },
        { skill_id: 'bode', question_id: 'bode-r1-q3', reason: 'other', comment: '   ' }
      ]));
    }, install);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(400);
    for (let i = 0; i < 20 && p._flagPosts.length === 0; i++) await sleep(50);
    await flushMeasure(p);
    assert.strictEqual(p._flagPosts.length, 1, 'queued flags share one request');
    const flags = JSON.parse(p._flagPosts[0].body);
    assert.strictEqual(flags.length, 3);
    flags.forEach(row => assert.deepStrictEqual(Object.keys(row), flagCols));
    assert.strictEqual(flags[0].comment, 'note');
    assert.strictEqual(flags[1].comment, null);
    assert.strictEqual(flags[2].comment, null);
    assert.strictEqual(flags[0].install_id, install);
    assert.strictEqual(flags[1].user_id, null);
    const bodies = p._eventPosts.map(post => JSON.parse(post.body));
    const mixed = bodies.find(rows => Array.isArray(rows) && rows.some(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q1') && rows.some(r => r.kind === 'session') && rows.some(r => r.kind === 'focus' && r.mode === 'all'));
    assert(mixed, 'sparse queued rows flush together');
    mixed.forEach(row => assert.deepStrictEqual(Object.keys(row), eventCols));
    const session = mixed.find(r => r.kind === 'session');
    const focus = mixed.find(r => r.kind === 'focus' && r.mode === 'all');
    const answer = mixed.find(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q1');
    eventCols.forEach(key => {
      if (key !== 'kind' && key !== 'install_id' && key !== 'user_id') assert.strictEqual(session[key], null, 'session ' + key);
    });
    assert.strictEqual(session.install_id, install);
    assert.strictEqual(session.user_id, null);
    assert.strictEqual(focus.box_id, 'ee105-ucb');
    assert.strictEqual(focus.mode, 'all');
    assert.strictEqual(focus.skill_id, null);
    assert.strictEqual(focus.choices, null);
    assert.strictEqual(answer.correct, true);
    assert.strictEqual(answer.choice, 2);
    assert.deepStrictEqual(answer.choices, [2, 0]);
    assert.strictEqual(answer.box_id, null);
    assert.strictEqual(answer.score, null);
    assert.strictEqual(answer.passed, null);
    const cleared = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(!cleared.some(r => r.question_id === 'bode-r1-q1' || (r.kind === 'focus' && r.mode === 'all')), 'flushed rows leave the device queue');

    await p.evaluate(installId => {
      localStorage.setItem('skilltree.events.q.v1', JSON.stringify([
        { kind: 'session', install_id: installId, user_id: null },
        { kind: 'quiz_answer', install_id: installId, user_id: null, skill_id: 'bode', question_id: 'bode-r1-q9', correct: false, choice: 1 },
        { kind: 'poison', install_id: installId, user_id: null },
        { kind: 'flaky', install_id: installId, user_id: null, skill_id: 'bode' }
      ]));
    }, install);
    p._eventsMode = 'split';
    p._eventPosts.length = 0;
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(400);
    await flushMeasure(p);
    const splitBodies = p._eventPosts.map(post => JSON.parse(post.body));
    const poisonBatch = splitBodies.find(rows => Array.isArray(rows) && rows.length > 1 && rows.some(r => r.kind === 'poison'));
    assert(poisonBatch, 'the poison row is sent with the rest of the batch');
    poisonBatch.forEach(row => assert.deepStrictEqual(Object.keys(row), eventCols));
    const singles = splitBodies.filter(rows => Array.isArray(rows) && rows.length === 1).map(rows => rows[0]);
    const saved = singles.find(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q9');
    assert(saved, 'a good row is retried on its own');
    assert.deepStrictEqual(Object.keys(saved), eventCols);
    assert.strictEqual(saved.correct, false);
    assert.strictEqual(saved.choice, 1);
    assert.strictEqual(saved.box_id, null);
    assert.strictEqual(saved.choices, null);
    assert(singles.some(r => r.kind === 'poison'), 'the poison row is retried once');
    assert(singles.some(r => r.kind === 'flaky'), 'a 5xx row is retried once');
    const left = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(!left.some(r => r.kind === 'poison'), 'a 4xx row is dropped');
    assert(!left.some(r => r.question_id === 'bode-r1-q9'), 'a saved row is not stuck behind the poison row');
    assert(left.some(r => r.kind === 'flaky'), 'a 5xx row stays queued');
    const before = p._eventPosts.length;
    await flushMeasure(p);
    const again = p._eventPosts.slice(before).map(post => JSON.parse(post.body));
    assert(again.length >= 1, 'the kept row is sent again');
    again.forEach(rows => {
      const list = Array.isArray(rows) ? rows : [rows];
      assert(!list.some(r => r.kind === 'poison'), 'the poison row is not sent again');
    });
    const still = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(still.some(r => r.kind === 'flaky'));
    assert(!still.some(r => r.kind === 'poison'));
    await p._ctx.close();
  });

  await test('signed-in events and flags use that user id', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await openSkill(p, 'bode');
    await flushMeasure(p);
    const rows = eventRows(p);
    const skill = rows.find(r => r.kind === 'skill_open');
    assert(skill, 'skill open was sent');
    assert.strictEqual(skill.user_id, session.user.id);
    const posted = p._eventPosts.find(item => item.body && item.body.includes('skill_open'));
    assert.strictEqual(posted.headers.authorization, 'Bearer user-access-token');
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(posted.headers.apikey, anon);
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="unclear"]');
    await p.click('#flagSend');
    await sleep(250);
    const flag = JSON.parse(p._flagPosts[0].body)[0];
    assert.strictEqual(flag.user_id, session.user.id);
    assert.strictEqual(flag.reason, 'unclear');
    assert.strictEqual(p._flagPosts[0].headers.authorization, 'Bearer user-access-token');
    await p._ctx.close();
  });

  await test('flag form fits a phone width', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    const box = await p.evaluate(() => {
      const r = document.querySelector('.qflag-form').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, vw: window.innerWidth, vh: window.innerHeight };
    });
    assert(box.left >= -1 && box.right <= box.vw + 1, 'flag form overflows the phone: ' + JSON.stringify(box));
    assert(box.top >= 0 && box.top < box.vh);
    await p._ctx.close();
  });
}

async function batches(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    flushMeasure,
    eventRows,
    test,
  } = ctx;
  await test('a frozen pagehide does not count a quiz leave', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz .opt', { timeout: 10000 });
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await p.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });
    await flushMeasure(p);
    assert(!eventRows(p).some(r => r.kind === 'quiz_leave'), 'a bfcache freeze is not a drop-off');
    assert(await p.$('#quiz .opt'), 'the quiz stays open after the page is frozen');
    await p.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    });
    await flushMeasure(p);
    const leave = eventRows(p).find(r => r.kind === 'quiz_leave');
    assert(leave, 'closing the page is a drop-off');
    assert.strictEqual(leave.skill_id, 'bode');
    await p._ctx.close();
  });

  await test('one duplicate flag does not drop the rest of the batch', async () => {
    const p = await newPage(null, { flagsMode: 'duplicate' });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([
        { skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'dup' },
        { skill_id: 'bode', question_id: 'bode-r1-q2', reason: 'wrong', comment: 'keep' }
      ]));
    });
    p._flagPosts.length = 0;
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    for (let i = 0; i < 40 && p._flagPosts.length < 3; i++) await sleep(50);
    const bodies = p._flagPosts.map(post => JSON.parse(post.body));
    assert(bodies.some(rows => Array.isArray(rows) && rows.length === 2), 'the queued flags are tried together');
    const singles = bodies.filter(rows => Array.isArray(rows) && rows.length === 1).map(rows => rows[0]);
    assert(singles.some(row => row.question_id === 'bode-r1-q1'), 'the duplicate is retried on its own');
    assert(singles.some(row => row.question_id === 'bode-r1-q2' && row.reason === 'wrong'), 'the other flag is sent on its own');
    const left = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(!left.some(row => row.question_id === 'bode-r1-q2'), 'the saved flag leaves the queue');
    assert(!left.some(row => row.question_id === 'bode-r1-q1'), 'the duplicate is not retried forever');
    await p._ctx.close();
  });
}

module.exports = { flags, batches };
