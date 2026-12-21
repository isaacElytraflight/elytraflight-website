/**
 * Placement walk, the practice-quiz record, and the effort label.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function walk(ctx) {
  const {
    fs,
    path,
    assert,
    BANK,
    KEY,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    showAll,
    openSkill,
    flushMeasure,
    eventRows,
    test,
    PROFILE_FIXTURES,
  } = ctx;
  await test('placement walks down, across, and up without repeats, points, or mastery', async () => {
    const skills = {};
    Object.keys(BANK).forEach(id => {
      if (id === 'fix-c01' || id === 'fix-c02' || id === 'fix-c03' || id === 'fix-c04') return;
      skills[id] = { tier: 1, lastPracticed: 1, history: [] };
    });
    const p = await newPage({ version: 1, skills: skills });
    await p.setViewport({ width: 1100, height: 1200 });
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace'));
    await p.click('#btnPlace');
    await p.waitForSelector('#diagDown', { timeout: 10000 });
    const opened = await p.evaluate(() => ({
      name: document.querySelector('#quiz h2').textContent,
      down: document.getElementById('diagDown').textContent,
      parallel: document.getElementById('diagParallel').textContent,
      up: document.getElementById('diagUp').textContent,
      done: document.getElementById('diagDone').textContent,
      note: document.getElementById('diagNote').textContent,
      score: !!document.getElementById('score'),
      rule: document.getElementById('rule').textContent
    }));
    assert.strictEqual(opened.name, 'Chain step 1');
    assert.strictEqual(opened.down, 'I think I need to check my fundamental skills first before this');
    assert.strictEqual(opened.parallel, 'I feel good about the fundamentals but I want to learn more about this problem before moving on');
    assert.strictEqual(opened.up, "I feel confident about this problem, let's move forward");
    assert.strictEqual(opened.done, "I'm done");
    assert(/come back later/i.test(opened.note));
    assert.strictEqual(opened.score, false);
    assert(/no score/i.test(opened.rule));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/placement-question.png' });
    await p.click('.opt[data-o="0"]');
    await p.waitForSelector('#feedback');
    assert.strictEqual(await p.$eval('#diagUp', el => el.textContent), opened.up);
    await flushMeasure(p);
    const kinds = eventRows(p).map(row => row.kind);
    assert.strictEqual(kinds.includes('quiz_start'), false);
    assert.strictEqual(kinds.includes('quiz_answer'), false);
    assert.strictEqual(kinds.includes('quiz_finish'), false);
    await p.click('#diagDown');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    const saved = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).placement, KEY);
    assert.strictEqual(saved.current, 'fix-c01');
    assert.ok(saved.visited.includes('fix-c02'));
    assert.strictEqual(saved.visited.includes('fix-c01'), false);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    await p.click('#diagUp');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 2');
    const leveled = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    assert.strictEqual(leveled.skills['fix-c01'].tier, 3);
    assert.notStrictEqual(leveled.skills['fix-c01'].tier, 4);
    assert.strictEqual((leveled.skills['fix-c01'].history || []).length, 0);
    assert.strictEqual(leveled.bestAttempts, undefined);
    assert.ok(leveled.placement.visited.includes('fix-c01'));
    assert.ok(leveled.placement.visited.includes('fix-c02'));
    await p.click('#diagDone');
    await p.waitForSelector('#placeSummary');
    const summary = await p.evaluate(() => ({
      level2: document.getElementById('placeLevel2').textContent,
      start: document.getElementById('placeStart').textContent,
      note: document.getElementById('placeNote').textContent,
      claimed: /claimed/i.test(document.getElementById('placeSummary').textContent)
    }));
    assert.ok(summary.level2.includes('Chain step 0'));
    assert.ok(summary.start.includes('Chain step 1'));
    assert(/come back later/i.test(summary.note));
    assert.strictEqual(summary.claimed, false);
    await p.screenshot({ path: '/opt/cursor/artifacts/placement-summary.png' });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    assert.strictEqual(await p.$eval('#btnPlace', el => el.textContent), 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 3');
    const resumed = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).placement, KEY);
    assert.strictEqual(resumed.current, 'fix-c04');
    assert.ok(resumed.visited.includes('fix-c03'));
    await p.click('#qLeave');
    await p.waitForSelector('#placeSummary');
    await p.click('#placeBack');
    await showAll(p);
    await openSkill(p, 'fix-c01');
    const panelTier = await p.$eval('#panelTier', el => el.textContent);
    assert.ok(panelTier.includes('Level 2'), panelTier);
    assert.strictEqual(/Mastered/.test(panelTier), false);
    assert(/Start mastery challenge → Mastered/.test(await p.$eval('#startBtn', el => el.textContent)));
    assert.strictEqual(/claimed/i.test(await p.$eval('#panel', el => el.textContent)), false);
    await p._ctx.close();
  });

  await test('a practice quiz stores the best correct count and a signed-out session does not call the server', async () => {
    const p = await newPage();
    await showAll(p);
    await openSkill(p, 'fix-c01');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#qPrompt');
    const n = await p.evaluate(() => document.querySelectorAll('.prog i').length);
    for (let i = 0; i < n; i++) {
      await p.waitForSelector('.opt');
      await p.click('.opt[data-o="0"]');
      await p.waitForSelector('#feedback');
      await p.click('#nextBtn');
      await sleep(40);
    }
    await p.waitForSelector('#score');
    const saved = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    assert.strictEqual(saved.bestAttempts['fix-c01']['1'], n);
    assert.strictEqual(saved.skills['fix-c01'].tier, 1);
    const calls = p._profileCalls.filter(c => c.url.includes('effort_best_attempts'));
    assert.strictEqual(calls.length, 0);
    await p._ctx.close();
  });

  await test('effort leaderboard label and tooltip', async () => {
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row, { effort_points: row.skills_completed * 10 }));
    const p = await newPage(null, { profileMode: 'ready', profiles: profiles });
    await p.waitForSelector('#lbToggle');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.textContent), 'Leaderboard (Effort points)');
    await p.click('#lbToggle');
    await p.waitForSelector('#lbInfo');
    const scores = await p.$$eval('#todoBoard .todo-board-score', els => els.map(el => el.textContent));
    assert.deepStrictEqual(scores, ['100', '100', '80', '70', '30']);
    await p.focus('#lbInfo');
    const tip = await p.$eval('#lbTip', el => ({ shown: el.classList.contains('show'), text: el.textContent }));
    assert.strictEqual(tip.shown, true);
    assert(/longest chain of mastered prerequisites/i.test(tip.text));
    assert(/best attempt/i.test(tip.text));
    assert(/Placement checks earn nothing/i.test(tip.text));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const clip = await p.$eval('.lb-pop', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/effort-leaderboard.png', clip: clip });
    await p._ctx.close();
  });
}

module.exports = { walk };
