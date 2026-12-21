/**
 * Timed exam, tab locks, load speed, and the review page.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function session(ctx) {
  const {
    assert,
    BASE_URL,
    results,
    errs,
    sleep,
    routeRequest,
    waitForAppReady,
    newPage: openPage,
    now,
    test,
  } = ctx;
  /** Exam hooks stay synchronous once the module is present. Load it before these tests call them. */
  async function newPage(seed, opts) {
    const p = await openPage(seed, opts);
    await p.evaluate(() => window.SkillgroveLazy.load('exam'));
    return p;
  }
  async function openExamSibling(p) {
    const p2 = await p._ctx.newPage();
    await p2.setViewport({ width: 1280, height: 800 });
    p2.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    p2.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()) });
    await p2.evaluateOnNewDocument(() => { window.__skillgroveSkipTour = true; });
    await p2.evaluateOnNewDocument(() => {
      window.__supabaseMock = {
        auth: {
          getSession: async () => ({ data: { session: null } }),
          signInWithOtp: async () => ({ error: null }),
          signInWithOAuth: async () => ({ error: null }),
          signOut: async () => ({}),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } })
        },
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          upsert: async () => ({ error: null })
        })
      };
    });
    await p2.setRequestInterception(true);
    p2.on('request', req => routeRequest(req, p2, {}));
    await p2.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p2);
    await p2.evaluate(() => window.SkillgroveLazy.load('exam'));
    await sleep(500);
    return p2;
  }

  async function launchExam(p, boxId, opts) {
    const result = await p.evaluate((id, options) => window.__skillgrove.timedExam.launch(id, options), boxId, opts || {});
    if (!result || !result.ok) throw new Error('launch failed ' + JSON.stringify(result));
    await p.waitForSelector('#exam.open #examGrid');
    return result;
  }

  await test('exam sampling spreads across skills and skips coming soon', async () => {
    const p = await newPage();
    const report = await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const load = async boxId => {
        const ids = sg.collections.getBoxDescendantSkills(boxId);
        for (const id of ids) {
          if (sg.playableIds().includes(id)) await sg.qa.fetchBank(id);
        }
      };
      await load('nlo-tugraz');
      await load('ee105-ch2');
      const pools = sg.timedExam.pools('nlo-tugraz');
      const ch2 = sg.timedExam.pools('ee105-ch2');
      const ten = sg.timedExam.sample(ch2, 10, () => 0.25);
      const counts = {};
      ten.forEach(row => { counts[row.skillId] = (counts[row.skillId] || 0) + 1; });
      const three = sg.timedExam.sample(ch2, 3, () => 0.25);
      const synthetic = sg.timedExam.sample([
        { skillId: 'a', skillName: 'A', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'a' + n })) },
        { skillId: 'b', skillName: 'B', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'b' + n })) },
        { skillId: 'c', skillName: 'C', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'c' + n })) },
        { skillId: 'soon', skillName: 'Soon', questions: [] }
      ], 10, () => 0.2);
      const syn = {};
      synthetic.forEach(row => { syn[row.skillId] = (syn[row.skillId] || 0) + 1; });
      const order = ch2.map(pool => pool.skillId);
      const stride = [0, 1, 2].map(i => order[Math.floor(i * order.length / 3)]);
      return {
        poolIds: pools.map(pool => pool.skillId),
        counts,
        three: [...new Set(three.map(row => row.skillId))].sort(),
        stride: [...new Set(stride)].sort(),
        syn
      };
    });
    assert.ok(!report.poolIds.includes('soon-skill'), 'coming-soon skill was sampled');
    assert.ok(report.poolIds.length >= 1);
    const vals = Object.values(report.counts);
    assert.strictEqual(vals.reduce((sum, n) => sum + n, 0), 10);
    assert.strictEqual(Object.keys(report.counts).length, 5);
    assert.ok(Math.max(...vals) - Math.min(...vals) <= 1, JSON.stringify(report.counts));
    assert.deepStrictEqual(report.three, report.stride);
    assert.strictEqual(report.syn.soon, undefined);
    const synVals = Object.values(report.syn);
    assert.strictEqual(synVals.reduce((sum, n) => sum + n, 0), 10);
    assert.strictEqual(synVals.length, 3);
    assert.ok(Math.max(...synVals) - Math.min(...synVals) <= 1);
    await p._ctx.close();
  });

  await test('exam launch dialog offers scope count and time', async () => {
    const p = await newPage();
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    const listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#examSetup #examMinutes');
    assert.strictEqual(await p.$eval('#examMinutes', el => el.value), '1.5');
    await p.$eval('#examMinutes', el => {
      el.value = '20';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const preview = await p.$eval('#examTimePreview', el => el.textContent);
    assert.ok(preview.includes('10 min each'), preview);
    await p.$eval('#examMinutes', el => {
      el.value = '1.5';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.strictEqual(await p.$eval('input[name="examCount"]:checked', el => el.value), '20');
    assert.strictEqual(await p.$eval('input[name="examScope"]:checked', el => el.value), 'full');
    await p.click('input[name="examScope"][value="ee105-ch2"]');
    await p.click('input[name="examCount"][value="10"]');
    await p.click('#examStart');
    await p.waitForSelector('#exam.open #examGrid');
    const spread = await p.evaluate(() => {
      const ids = window.__skillgrove.timedExam.snapshot().skillIds;
      return { n: ids.length, skills: new Set(ids).size };
    });
    assert.strictEqual(spread.n, 10);
    assert.strictEqual(spread.skills, 5);
    await p._ctx.close();
  });

  await test('exam timer auto-submits when time runs out', async () => {
    const p = await newPage();
    const failed = await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      const ids = window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2');
      window.__examBankRestore = {};
      ids.forEach(id => {
        if (!meta[id]) return;
        window.__examBankRestore[id] = meta[id].file;
        meta[id].file = 'banks/missing-exam.json';
        delete cache[id];
      });
      return window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 });
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    const closed = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      error: (document.getElementById('examLoadError') || {}).textContent || '',
      retry: !!document.getElementById('examRetry'),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(closed.open, true);
    assert.strictEqual(closed.retry, true);
    assert.ok(closed.error.includes('failed to load'), closed.error);
    assert.strictEqual(closed.saved, null);
    await p.click('#examLoadCancel');
    await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      Object.keys(window.__examBankRestore || {}).forEach(id => {
        if (meta[id]) meta[id].file = window.__examBankRestore[id];
        delete cache[id];
      });
    });
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 1200 });
    await p.waitForSelector('#examTimeout', { timeout: 5000 });
    const done = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(done.status, 'finished');
    assert.strictEqual(done.result.reason, 'timeout');
    assert.strictEqual(done.timers, 0);
    const firstSaved = await p.evaluate(() => ({
      record: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(firstSaved.record && firstSaved.record.status, 'finished');
    assert.strictEqual(firstSaved.record && firstSaved.record.reason, 'timeout');
    assert.strictEqual(typeof (firstSaved.record && firstSaved.record.sessionId), 'string');
    assert.strictEqual(firstSaved.legacy, null);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.timedExam.snapshot().timers), 1);
    const raced = await p.evaluate(() => Promise.all([
      window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 }),
      window.__skillgrove.timedExam.launch('ee105-ch8', { count: 4, timeLimitMs: 60000 })
    ]));
    assert.strictEqual(raced[0].reason, 'stale');
    assert.strictEqual(raced[1].ok, true);
    await p.waitForSelector('#exam.open #examGrid');
    const after = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(after.timers, 1);
    assert.strictEqual(after.source.boxId, 'ee105-ch8');
    const kept = await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      const ids = window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2');
      window.__examBankRestore = {};
      ids.forEach(id => {
        if (!meta[id]) return;
        window.__examBankRestore[id] = meta[id].file;
        meta[id].file = 'banks/missing-exam.json';
        delete cache[id];
      });
      return window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 }).then(result => {
        const snap = window.__skillgrove.timedExam.snapshot();
        return {
          reason: result && result.reason,
          boxId: snap && snap.source && snap.source.boxId,
          status: snap && snap.status,
          notice: document.getElementById('examNoticeText').textContent
        };
      });
    });
    assert.strictEqual(kept.reason, 'load');
    assert.strictEqual(kept.boxId, 'ee105-ch8');
    assert.strictEqual(kept.status, 'running');
    assert.ok(kept.notice.includes('failed to load'), kept.notice);
    await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      Object.keys(window.__examBankRestore || {}).forEach(id => {
        if (meta[id]) meta[id].file = window.__examBankRestore[id];
        delete cache[id];
      });
    });
    await p.click('#examLeave');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    let listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#modalBack.open #examReplace');
    await p.click('#examReplace');
    await p.waitForSelector('#examSetup');
    const replaced = await p.evaluate(() => ({
      timers: window.SkillgroveExam.timerCount(),
      saved: localStorage.getItem('skilltree.exam.v1'),
      legacy: localStorage.getItem('skilltree.exam.results.v1'),
      open: document.getElementById('exam').classList.contains('open')
    }));
    assert.strictEqual(replaced.timers, 0);
    assert.strictEqual(replaced.saved, null);
    assert.strictEqual(replaced.legacy, null);
    assert.strictEqual(replaced.open, false);
    await p.click('#examCancel');
    await launchExam(p, 'ee105-ch8', { count: 2, timeLimitMs: 20000 });
    await p.click('#examLeave');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#modalBack.open #examResume');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.exam.v1');
      if (!raw) return false;
      try {
        const data = JSON.parse(raw);
        return data.status === 'finished' && data.reason === 'timeout';
      } catch (e) { return false; }
    }, { timeout: 25000 });
    const left = await p.evaluate(() => ({
      examOpen: document.getElementById('exam').classList.contains('open'),
      modal: document.getElementById('modalBack').classList.contains('open'),
      resume: document.getElementById('examResume') && document.getElementById('examResume').textContent,
      replace: !!document.getElementById('examReplace'),
      setup: !!document.getElementById('examSetup'),
      course: document.getElementById('modal').dataset.examCourse,
      title: document.querySelector('#modal h2') && document.querySelector('#modal h2').textContent,
      record: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(left.examOpen, false);
    assert.strictEqual(left.modal, true);
    assert.strictEqual(left.resume, 'Resume');
    assert.strictEqual(left.replace, true);
    assert.strictEqual(left.setup, false);
    assert.strictEqual(left.course, 'ee105-ucb');
    assert.strictEqual(left.title, 'Exam in progress');
    assert.strictEqual(left.record && left.record.status, 'finished');
    assert.strictEqual(left.record && left.record.reason, 'timeout');
    assert.strictEqual(typeof (left.record && left.record.sessionId), 'string');
    assert.strictEqual(left.legacy, null);
    await p.click('#examResume');
    await p.waitForSelector('#exam.open #examScore');
    assert.strictEqual(await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null');
      return data && data.status;
    }), 'finished');
    await p.click('#examClose');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#examEntryState');
    assert.strictEqual(await p.$eval('#examEntryState', el => el.textContent), 'Time ran out');
    await p.click('#examStartNew');
    await p.waitForSelector('#examSetup');
    const cleared = await p.evaluate(() => ({
      timers: window.SkillgroveExam.timerCount(),
      legacy: localStorage.getItem('skilltree.exam.results.v1'),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(cleared.timers, 0);
    assert.strictEqual(cleared.legacy, null);
    assert.strictEqual(cleared.saved, null);
    await p._ctx.close();
  });

  await test('exam timer state machine covers entry actions', async () => {
    const p = await newPage();
    const states = ['none', 'running', 'running-expired', 'finished-submit', 'finished-timeout', 'corrupt'];
    const actions = ['entry', 'resume', 'replace', 'reload', 'timeout-open', 'timeout-away'];
    const rows = await p.evaluate((states, actions) => {
      const sg = window.__skillgrove.timedExam;
      const question = {
        key: 'q0',
        skillId: 'phasors',
        skillName: 'Phasors',
        q: { id: 't', type: 'mc', prompt: '2+2', options: ['3', '4'], correct_index: 1 },
        perm: [0, 1],
        opts: ['3', '4'],
        ci: 1,
        reasonPerm: null
      };
      function recordFor(state) {
        const now = Date.now();
        const finished = state === 'finished-submit' || state === 'finished-timeout';
        const reason = state === 'finished-timeout' ? 'timeout' : (state === 'finished-submit' ? 'submit' : null);
        return {
          version: 1,
          sessionId: 'exam-fixture-' + state,
          status: finished ? 'finished' : 'running',
          reason: reason,
          config: {
            title: 'Fixture exam',
            source: { kind: 'course', boxId: 'ee105-ucb' },
            timeLimitMs: 60000,
            startedAt: now - 120000,
            index: 0
          },
          questions: [question],
          answers: [{ chosen: 1, picks: [], text: '', reason: null, perm: null, touched: false }],
          flags: [false],
          endsAt: state === 'running' ? now + 600000 : now - 1000,
          result: finished ? {
            correct: 1, total: 1, score: 1, timeUsedMs: 1000, timeLimitMs: 60000,
            reason: reason, missedSkills: [], corrects: [true]
          } : null
        };
      }
      function seed(state) {
        sg.reset();
        if (state === 'none') return;
        if (state === 'corrupt') {
          localStorage.setItem('skilltree.exam.v1', '{not json');
          return;
        }
        localStorage.setItem('skilltree.exam.v1', JSON.stringify(recordFor(state)));
      }
      function unrelated() {
        const body = document.createElement('p');
        body.id = 'unrelatedBody';
        body.textContent = 'Leave this open';
        window.__skillgrove.openModal({
          title: 'Unrelated',
          body: body,
          actions: [{ label: 'Stay', id: 'unrelatedStay' }]
        });
      }
      function act(state, action) {
        if (action === 'entry') sg.entry('ee105-ucb');
        else if (action === 'resume') sg.resume();
        else if (action === 'replace') sg.replace('ee105-ucb');
        else if (action === 'reload') sg.boot();
        else if (action === 'timeout-open') {
          if (state !== 'none' && state !== 'corrupt') sg.resume();
          unrelated();
          sg.expire();
        } else if (action === 'timeout-away') {
          unrelated();
          sg.expire();
        }
      }
      function observe() {
        let record = null;
        const raw = localStorage.getItem('skilltree.exam.v1');
        if (raw) {
          try { record = JSON.parse(raw); } catch (e) { record = null; }
        }
        const notice = document.getElementById('examNotice');
        const noticeText = document.getElementById('examNoticeText');
        const entry = document.getElementById('examEntryState');
        const surface = document.getElementById('exam').classList.contains('open');
        return {
          status: record && record.status ? record.status : 'none',
          reason: record && record.reason ? record.reason : null,
          sessionId: !!(record && typeof record.sessionId === 'string' && record.sessionId),
          surface: surface,
          setup: !!document.getElementById('examSetup'),
          resumeBtn: !!document.getElementById('examResume'),
          reviewBtn: !!document.getElementById('examReviewResults'),
          entry: entry ? entry.textContent : '',
          notice: !!(notice && !notice.hidden && noticeText && noticeText.textContent.includes('discarded')),
          unrelated: !!document.getElementById('unrelatedStay'),
          timers: window.SkillgroveExam.timerCount(),
          score: surface && !!document.getElementById('examScore'),
          legacy: localStorage.getItem('skilltree.exam.results.v1') != null
        };
      }
      const out = [];
      states.forEach(state => {
        actions.forEach(action => {
          seed(state);
          act(state, action);
          out.push(Object.assign({ state: state, action: action }, observe()));
        });
      });
      sg.reset();
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1,
        id: 'legacy-1',
        title: 'Legacy exam',
        source: { kind: 'course', boxId: 'ee105-ucb' },
        items: [Object.assign({ chosen: 1, picks: [], text: '', reason: null, flagged: false, touched: false, correct: true }, question)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 1000, timeLimitMs: 60000, reason: 'timeout', missedSkills: [] }
      }));
      sg.entry('ee105-ucb');
      out.push(Object.assign({ state: 'legacy', action: 'entry' }, observe()));
      sg.reset();
      return out;
    }, states, actions);
    function expectRow(state, action) {
      const base = {
        status: 'none', reason: null, sessionId: false, surface: false, setup: false,
        resumeBtn: false, reviewBtn: false, entry: '', notice: false, unrelated: false,
        timers: 0, score: false, legacy: false
      };
      if (state === 'legacy') {
        return Object.assign({}, base, {
          status: 'finished', reason: 'timeout', sessionId: true, reviewBtn: true, entry: 'Time ran out'
        });
      }
      if (state === 'none') {
        if (action === 'entry' || action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open' || action === 'timeout-away') return Object.assign({}, base, { unrelated: true });
        return base;
      }
      if (state === 'corrupt') {
        if (action === 'entry') return Object.assign({}, base, { setup: true, notice: true });
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open' || action === 'timeout-away') return Object.assign({}, base, { notice: true, unrelated: true });
        return Object.assign({}, base, { notice: true });
      }
      if (state === 'running') {
        if (action === 'entry') return Object.assign({}, base, { status: 'running', sessionId: true, resumeBtn: true, timers: 1 });
        if (action === 'resume' || action === 'reload') return Object.assign({}, base, { status: 'running', sessionId: true, surface: true, timers: 1 });
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, surface: true, score: true, unrelated: true });
        return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, unrelated: true });
      }
      if (state === 'running-expired') {
        if (action === 'entry') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, reviewBtn: true, entry: 'Time ran out' });
        if (action === 'resume' || action === 'timeout-open') {
          const row = { status: 'finished', reason: 'timeout', sessionId: true, surface: true, score: true };
          if (action === 'timeout-open') row.unrelated = true;
          return Object.assign({}, base, row);
        }
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'reload') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true });
        return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, unrelated: true });
      }
      const reason = state === 'finished-timeout' ? 'timeout' : 'submit';
      const entry = reason === 'timeout' ? 'Time ran out' : 'Submitted';
      if (action === 'entry') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, reviewBtn: true, entry: entry });
      if (action === 'resume') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true });
      if (action === 'replace') return Object.assign({}, base, { setup: true });
      if (action === 'reload') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true });
      if (action === 'timeout-open') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true, unrelated: true });
      return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, unrelated: true });
    }
    const failures = [];
    rows.forEach(row => {
      const expected = expectRow(row.state, row.action);
      Object.keys(expected).forEach(key => {
        if (row[key] !== expected[key]) failures.push(row.state + '/' + row.action + ' ' + key + ' expected ' + expected[key] + ' got ' + row[key]);
      });
    });
    assert.deepStrictEqual(failures, []);
    await p._ctx.close();
  });

  await test('exam flag and question navigation', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 10, timeLimitMs: 60000 });
    const cam = await p.evaluate(() => window.__skillgrove.camera());
    await p.keyboard.press('ArrowRight');
    await p.click('#examFlag');
    await p.click('#examGrid button[data-i="4"]');
    await p.click('#examPrev');
    const snap = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(snap.index, 3);
    assert.strictEqual(snap.flagged[1], true);
    assert.strictEqual(snap.flagged[4], false);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), true);
    await p.evaluate(() => {
      document.getElementById('exam').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 500 }));
    });
    const box = await p.$('#exam .qcard');
    const r = await box.boundingBox();
    await p.mouse.move(r.x + 20, r.y + 20);
    await p.mouse.down();
    await p.mouse.move(r.x + 120, r.y + 80);
    await p.mouse.up();
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.camera()), cam);
    await p.evaluate(() => window.__skillgrove.timedExam.setPrompt(3, 'Compute (y − ŷ)^2 and \\(a+b\\).'));
    const stem = await p.evaluate(() => {
      const prompt = document.getElementById('qPrompt');
      return { text: prompt.textContent, katex: !!prompt.querySelector('.katex') };
    });
    assert.ok(stem.text.includes('(y − ŷ)^2'), stem.text);
    assert.strictEqual(stem.katex, true);
    const typed = await p.evaluate(() => {
      window.__skillgrove.timedExam.fillText(0, '3.14');
      const cell = document.querySelector('#examGrid button[data-i="0"]');
      const on = cell.classList.contains('answered');
      window.__skillgrove.timedExam.fillText(0, '   ');
      return { on, off: cell.classList.contains('answered') };
    });
    assert.strictEqual(typed.on, true);
    assert.strictEqual(typed.off, false);
    const lockedOut = await p.evaluate(() => {
      const before = localStorage.getItem('skilltree.exam.v1');
      const foreign = JSON.stringify({ tabId: 'other-tab', at: Date.now() });
      localStorage.setItem('skilltree.exam.v1.lock', foreign);
      window.SkillgroveExam.onRemote({ locked: true, key: 'skilltree.exam.v1' });
      const held = localStorage.getItem('skilltree.exam.v1.lock');
      localStorage.removeItem('skilltree.exam.v1.lock');
      return new Promise(resolve => {
        setTimeout(() => {
          resolve({
            open: document.getElementById('exam').classList.contains('open'),
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            snap: window.__skillgrove.timedExam.snapshot(),
            same: localStorage.getItem('skilltree.exam.v1') === before,
            held,
            after: localStorage.getItem('skilltree.exam.v1.lock')
          });
        }, 1200);
      });
    });
    assert.strictEqual(lockedOut.open, false);
    assert.strictEqual(lockedOut.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(lockedOut.snap, null);
    assert.strictEqual(lockedOut.same, true);
    assert.strictEqual(lockedOut.held, JSON.stringify({ tabId: 'other-tab', at: JSON.parse(lockedOut.held).at }));
    assert.strictEqual(lockedOut.after, null);
    await p._ctx.close();
  });

  await test('exam reload resumes and a corrupt save is discarded', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 6, timeLimitMs: 600000 });
    await p.click('#exam .opt');
    await p.click('#examGrid button[data-i="4"]');
    await p.click('#examFlag');
    const before = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return { endsAt: snap.endsAt, index: snap.index, chosen: snap.chosen[0] };
    });
    assert.strictEqual(before.index, 4);
    assert.notStrictEqual(before.chosen, null);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examGrid');
    const after = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        index: snap.index,
        flagged: snap.flagged[4],
        chosen: snap.chosen[0],
        endsAt: snap.endsAt,
        gap: Math.abs(snap.remainingMs - Math.max(0, snap.endsAt - Date.now())),
        onQuestion: document.getElementById('examQn').textContent
      };
    });
    assert.strictEqual(after.index, 4);
    assert.strictEqual(after.flagged, true);
    assert.strictEqual(after.chosen, before.chosen);
    assert.strictEqual(after.endsAt, before.endsAt);
    assert.ok(after.gap < 1500, 'timer gap ' + after.gap);
    assert.ok(after.onQuestion.includes('5'));
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      data.endsAt = data.config.startedAt;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    const expired = await p.evaluate(() => ({
      open: document.getElementById('exam') && document.getElementById('exam').classList.contains('open'),
      saved: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(expired.open, false);
    assert.strictEqual(expired.saved && expired.saved.status, 'finished');
    assert.strictEqual(expired.saved && expired.saved.reason, 'timeout');
    assert.strictEqual(typeof (expired.saved && expired.saved.sessionId), 'string');
    assert.strictEqual(expired.legacy, null);
    await p.evaluate(() => localStorage.setItem('skilltree.exam.v1', '{not json'));
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#examNotice');
    const discarded = await p.evaluate(() => ({
      notice: document.getElementById('examNoticeText').textContent,
      open: document.getElementById('exam').classList.contains('open'),
      saved: localStorage.getItem('skilltree.exam.v1'),
      ready: document.getElementById('playableNote').textContent
    }));
    assert.ok(discarded.notice.includes('discarded'), discarded.notice);
    assert.strictEqual(discarded.open, false);
    assert.strictEqual(discarded.saved, null);
    assert.ok(discarded.ready.includes('ready'), discarded.ready);
    await p._ctx.close();
  });

  await test('exam leaves mastery unchanged', async () => {
    const p = await newPage();
    const before = await p.evaluate(() => ({
      mem: window.__skillgrove.timedExam.mastery(),
      stored: localStorage.getItem('skilltree.progress.v1')
    }));
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.click('#exam .opt');
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    const confirm = await p.$eval('#examConfirm', el => el.textContent);
    assert.ok(confirm.includes('unanswered'), confirm);
    assert.ok(confirm.includes('flagged'), confirm);
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#examScore');
    await p.waitForSelector('#examReview .ex');
    const after = await p.evaluate(() => ({
      mem: window.__skillgrove.timedExam.mastery(),
      stored: localStorage.getItem('skilltree.progress.v1'),
      savedExam: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(after.mem, before.mem);
    assert.strictEqual(after.stored, before.stored);
    assert.strictEqual(after.savedExam && after.savedExam.status, 'finished');
    assert.strictEqual(after.savedExam && after.savedExam.reason, 'submit');
    assert.strictEqual(typeof (after.savedExam && after.savedExam.sessionId), 'string');
    assert.strictEqual(after.legacy, null);
    await p._ctx.close();
  });

  await test('exam hides the tutor', async () => {
    const p = await newPage();
    await p.click('#tutorDashBtn');
    await sleep(300);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const hidden = await p.evaluate(() => {
      const dash = document.getElementById('tutorDashBtn');
      const panel = document.getElementById('tutorPanel');
      const hiddenEl = el => !el || el.hidden || getComputedStyle(el).display === 'none';
      return {
        dash: hiddenEl(dash),
        panel: hiddenEl(panel),
        tutorBtn: document.getElementById('tutorBtn'),
        calcBtn: document.getElementById('calcBtn'),
        feedback: document.querySelector('#exam .fb'),
        explanation: document.querySelector('#exam .ex')
      };
    });
    assert.strictEqual(hidden.dash, true);
    assert.strictEqual(hidden.panel, true);
    assert.strictEqual(hidden.tutorBtn, null);
    assert.strictEqual(hidden.calcBtn, null);
    assert.strictEqual(hidden.feedback, null);
    assert.strictEqual(hidden.explanation, null);
    await p._ctx.close();
  });

  await test('exam layout fits at 600px and phone width', async () => {
    const p = await newPage(null, { viewport: { width: 600, height: 800 } });
    await launchExam(p, 'ee105-ch2', { count: 10, timeLimitMs: 60000 });
    const measure = () => p.evaluate(() => {
      const exam = document.getElementById('exam');
      const grid = document.getElementById('examGrid');
      const cells = grid ? [...grid.querySelectorAll('button')] : [];
      return {
        overflow: exam.scrollWidth - exam.clientWidth,
        cells: cells.length,
        minW: cells.length ? Math.min(...cells.map(b => b.getBoundingClientRect().width)) : 0,
        minH: cells.length ? Math.min(...cells.map(b => b.getBoundingClientRect().height)) : 0
      };
    });
    const wide = await measure();
    assert.ok(wide.overflow <= 1, '600 overflow ' + wide.overflow);
    assert.strictEqual(wide.cells, 10);
    assert.ok(wide.minW >= 32 && wide.minH >= 32, JSON.stringify(wide));
    await p.setViewport({ width: 375, height: 700 });
    await sleep(100);
    const phone = await measure();
    assert.ok(phone.overflow <= 1, 'phone overflow ' + phone.overflow);
    assert.strictEqual(phone.cells, 10);
    assert.ok(phone.minW >= 32 && phone.minH >= 32, JSON.stringify(phone));
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#examScore');
    await p.waitForSelector('#examReview');
    const resultsPhone = await p.evaluate(() => {
      const exam = document.getElementById('exam');
      return exam.scrollWidth - exam.clientWidth;
    });
    assert.ok(resultsPhone <= 1, 'results phone overflow ' + resultsPhone);
    await p.setViewport({ width: 600, height: 800 });
    await sleep(100);
    const resultsWide = await p.evaluate(() => document.getElementById('exam').scrollWidth - document.getElementById('exam').clientWidth);
    assert.ok(resultsWide <= 1, 'results 600 overflow ' + resultsWide);
    await p._ctx.close();
  });

  await test('exam storage write failure still grades', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluate(() => localStorage.removeItem('skilltree.exam.v1'));
    await p.evaluate(() => window.__skillgrove.timedExam.entry('ee105-ucb'));
    await p.waitForSelector('#modalBack.open #examResume');
    const kept = await p.evaluate(() => ({
      setup: !!document.getElementById('examSetup'),
      status: window.__skillgrove.timedExam.snapshot().status
    }));
    assert.strictEqual(kept.setup, false);
    assert.strictEqual(kept.status, 'running');
    await p.click('#examResume');
    await p.waitForSelector('#exam.open #examGrid');
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    await p.waitForSelector('#exam.open #examScore');
    assert.strictEqual(await p.$('#examConfirm'), null);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const expired = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      localStorage.removeItem('skilltree.exam.v1');
      const now = Date.now;
      Date.now = () => snap.endsAt + 1000;
      window.__skillgrove.timedExam.entry('ee105-ucb');
      const view = {
        resume: !!document.getElementById('examResume'),
        entry: document.getElementById('examEntryState') && document.getElementById('examEntryState').textContent,
        status: window.__skillgrove.timedExam.snapshot().status,
        reason: window.__skillgrove.timedExam.snapshot().result && window.__skillgrove.timedExam.snapshot().result.reason
      };
      Date.now = now;
      document.getElementById('modalBack').classList.remove('open');
      return view;
    });
    assert.strictEqual(expired.resume, false);
    assert.strictEqual(expired.entry, 'Time ran out');
    assert.strictEqual(expired.status, 'finished');
    assert.strictEqual(expired.reason, 'timeout');
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluate(() => {
      localStorage.setItem = function () { throw new DOMException('denied', 'QuotaExceededError'); };
    });
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    const first = await p.evaluate(() => ({
      score: document.getElementById('examScore').textContent,
      status: window.__skillgrove.timedExam.snapshot().status,
      reason: window.__skillgrove.timedExam.snapshot().result.reason
    }));
    await p.evaluate(() => window.__skillgrove.timedExam.submit());
    const second = await p.evaluate(() => ({
      score: document.getElementById('examScore').textContent,
      status: window.__skillgrove.timedExam.snapshot().status,
      reason: window.__skillgrove.timedExam.snapshot().result.reason
    }));
    assert.strictEqual(first.status, 'finished');
    assert.strictEqual(first.reason, 'submit');
    assert.ok(first.score.includes('/'));
    assert.deepStrictEqual(second, first);
    await p._ctx.close();
  });

  await test('finished exam results stay closed after dismiss', async () => {
    const p = await newPage();
    const reloadSettled = async () => {
      await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitForAppReady(p);
      await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    };
    const readExam = () => p.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null');
      const exam = document.getElementById('exam');
      return {
        open: !!(exam && exam.classList.contains('open')),
        score: document.getElementById('examScore') && document.getElementById('examScore').textContent,
        status: record && record.status,
        reason: record && record.reason,
        seen: record && record.resultsSeen,
        id: record && record.sessionId,
        correct: record && record.result && record.result.correct,
        total: record && record.result && record.result.total,
        valid: record ? window.SkillgroveExam.validateSave(record, Date.now()) : 'missing'
      };
    });
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    const submitted = await readExam();
    assert.strictEqual(submitted.open, true);
    assert.strictEqual(submitted.status, 'finished');
    assert.strictEqual(submitted.reason, 'submit');
    assert.strictEqual(submitted.seen, true);
    assert.strictEqual(submitted.valid, '');
    await p.click('#examClose');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), false);
    const dismissed = await readExam();
    assert.strictEqual(dismissed.open, false);
    assert.strictEqual(dismissed.seen, true);
    assert.strictEqual(dismissed.id, submitted.id);
    assert.strictEqual(dismissed.correct, submitted.correct);
    assert.strictEqual(dismissed.total, submitted.total);
    await reloadSettled();
    const stayed = await readExam();
    assert.strictEqual(stayed.open, false);
    assert.strictEqual(stayed.score, null);
    assert.strictEqual(stayed.status, 'finished');
    assert.strictEqual(stayed.id, submitted.id);
    assert.strictEqual(stayed.correct, submitted.correct);
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const secondBoot = await readExam();
    assert.strictEqual(secondBoot.open, false);
    assert.strictEqual(secondBoot.id, submitted.id);
    assert.strictEqual(secondBoot.correct, submitted.correct);
    await p.evaluate(() => window.__skillgrove.timedExam.entry('ee105-ucb'));
    await p.waitForSelector('#examReviewResults');
    await p.click('#examReviewResults');
    await p.waitForSelector('#exam.open #examScore');
    const reviewed = await readExam();
    assert.strictEqual(reviewed.open, true);
    assert.strictEqual(reviewed.score, submitted.score);
    assert.strictEqual(reviewed.id, submitted.id);
    await p.click('#examClose');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), false);

    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      delete data.resultsSeen;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examScore');
    const legacyShown = await readExam();
    assert.strictEqual(legacyShown.open, true);
    assert.strictEqual(legacyShown.seen, true);
    assert.strictEqual(legacyShown.id, submitted.id);
    assert.strictEqual(legacyShown.score, submitted.score);
    await reloadSettled();
    const legacyClosed = await readExam();
    assert.strictEqual(legacyClosed.open, false);
    assert.strictEqual(legacyClosed.seen, true);
    assert.strictEqual(legacyClosed.id, submitted.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const away = await readExam();
    assert.strictEqual(away.open, false);
    assert.strictEqual(away.status, 'finished');
    assert.strictEqual(away.reason, 'timeout');
    assert.strictEqual(away.seen, false);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examScore');
    const awayShown = await readExam();
    assert.strictEqual(awayShown.open, true);
    assert.strictEqual(awayShown.seen, true);
    assert.strictEqual(awayShown.reason, 'timeout');
    assert.strictEqual(awayShown.id, away.id);
    await p.click('#examClose');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const awayClosed = await readExam();
    assert.strictEqual(awayClosed.open, false);
    assert.strictEqual(awayClosed.seen, true);
    assert.strictEqual(awayClosed.id, away.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    const adopted = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const finished = Object.assign({}, raw, {
        status: 'finished',
        reason: 'submit',
        resultsSeen: false,
        result: {
          correct: 0,
          total: raw.questions.length,
          score: 0,
          timeUsedMs: 1000,
          timeLimitMs: raw.config.timeLimitMs,
          reason: 'submit',
          missedSkills: [],
          corrects: raw.questions.map(() => false)
        }
      });
      const payload = JSON.stringify(finished);
      localStorage.setItem('skilltree.exam.v1', payload);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.exam.v1', newValue: payload }));
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return {
        open: document.getElementById('exam').classList.contains('open'),
        score: !!document.getElementById('examScore'),
        grid: !!document.getElementById('examGrid'),
        status: window.__skillgrove.timedExam.snapshot().status,
        seen: record.resultsSeen,
        id: record.sessionId,
        same: record.sessionId === raw.sessionId,
        valid: window.SkillgroveExam.validateSave(record, Date.now())
      };
    });
    assert.strictEqual(adopted.open, true);
    assert.strictEqual(adopted.score, true);
    assert.strictEqual(adopted.grid, false);
    assert.strictEqual(adopted.status, 'finished');
    assert.strictEqual(adopted.seen, true);
    assert.strictEqual(adopted.same, true);
    assert.strictEqual(adopted.valid, '');
    await p.click('#examClose');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const adoptedClosed = await readExam();
    assert.strictEqual(adoptedClosed.open, false);
    assert.strictEqual(adoptedClosed.seen, true);
    assert.strictEqual(adoptedClosed.id, adopted.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    const remoteSeen = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const finished = Object.assign({}, raw, {
        status: 'finished',
        reason: 'timeout',
        resultsSeen: true,
        result: {
          correct: 1,
          total: raw.questions.length,
          score: 1 / raw.questions.length,
          timeUsedMs: 500,
          timeLimitMs: raw.config.timeLimitMs,
          reason: 'timeout',
          missedSkills: [],
          corrects: raw.questions.map(() => true)
        }
      });
      const payload = JSON.stringify(finished);
      localStorage.setItem('skilltree.exam.v1', payload);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.exam.v1', newValue: payload }));
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        seen: record.resultsSeen,
        stored: record.status,
        id: record.sessionId
      };
    });
    assert.strictEqual(remoteSeen.open, false);
    assert.strictEqual(remoteSeen.status, 'finished');
    assert.strictEqual(remoteSeen.seen, true);
    assert.strictEqual(remoteSeen.stored, 'finished');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const remoteBoot = await readExam();
    assert.strictEqual(remoteBoot.open, false);
    assert.strictEqual(remoteBoot.seen, true);
    assert.strictEqual(remoteBoot.id, remoteSeen.id);

    const preserved = await p.evaluate(() => localStorage.getItem('skilltree.exam.v1'));
    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const overwritten = await p.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const other = {
        version: 1,
        sessionId: 'exam-other-tab',
        status: 'running',
        reason: null,
        config: {
          title: 'Other tab',
          source: current.config.source,
          timeLimitMs: current.config.timeLimitMs,
          startedAt: Date.now(),
          index: 0
        },
        questions: current.questions,
        answers: current.answers,
        flags: current.flags,
        endsAt: Date.now() + current.config.timeLimitMs,
        result: null
      };
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(other));
      window.__skillgrove.timedExam.resume();
      const afterResume = JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId;
      document.getElementById('examClose').click();
      const afterClose = JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId;
      return { afterResume, afterClose, oldId: current.sessionId };
    });
    assert.notStrictEqual(overwritten.oldId, 'exam-other-tab');
    assert.strictEqual(overwritten.afterResume, 'exam-other-tab');
    assert.strictEqual(overwritten.afterClose, 'exam-other-tab');
    await p.evaluate(raw => localStorage.setItem('skilltree.exam.v1', raw), preserved);

    const kept = await readExam();
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      delete data.resultsSeen;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.evaluateOnNewDocument(() => {
      const orig = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function (key, value) {
        if (key === 'skilltree.exam.v1') throw new DOMException('denied', 'QuotaExceededError');
        return orig(key, value);
      };
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examScore');
    const failedShow = await readExam();
    assert.strictEqual(failedShow.open, true);
    assert.strictEqual(failedShow.seen, undefined);
    assert.strictEqual(failedShow.status, 'finished');
    assert.strictEqual(failedShow.id, kept.id);
    assert.strictEqual(failedShow.correct, kept.correct);
    assert.strictEqual(failedShow.total, kept.total);
    await p.click('#examClose');
    const failedClose = await readExam();
    assert.strictEqual(failedClose.open, false);
    assert.strictEqual(failedClose.seen, undefined);
    assert.strictEqual(failedClose.id, kept.id);
    assert.strictEqual(failedClose.correct, kept.correct);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examScore');
    const failedAgain = await readExam();
    assert.strictEqual(failedAgain.open, true);
    assert.strictEqual(failedAgain.seen, undefined);
    assert.strictEqual(failedAgain.id, kept.id);
    assert.strictEqual(failedAgain.correct, kept.correct);
    await p._ctx.close();
  });

  await test('exam second tab cannot revive a finished exam', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const runningId = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId);
    const p2 = await openExamSibling(p);
    const shown = await p2.evaluate(() => ({
      notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
      open: document.getElementById('exam').classList.contains('open')
    }));
    await p2.evaluate(() => {
      localStorage.removeItem('skilltree.exam.launch-trace');
      setTimeout(() => {
        Promise.resolve(window.__skillgrove.timedExam.launch('ee105-ch2', { count: 2, timeLimitMs: 60000 })).then(value => {
          localStorage.setItem('skilltree.exam.launch-trace', JSON.stringify({
            reason: value && value.reason,
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            open: document.getElementById('exam').classList.contains('open'),
            id: JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId
          }));
        });
      }, 0);
    });
    await p.waitForFunction(() => localStorage.getItem('skilltree.exam.launch-trace'), { timeout: 5000 });
    await p2.close();
    const launch = await p.evaluate(() => {
      const value = JSON.parse(localStorage.getItem('skilltree.exam.launch-trace'));
      localStorage.removeItem('skilltree.exam.launch-trace');
      return value;
    });
    assert.strictEqual(shown.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(shown.open, false);
    assert.strictEqual(launch.reason, 'locked');
    assert.strictEqual(launch.open, false);
    assert.strictEqual(launch.notice, shown.notice);
    assert.strictEqual(launch.id, runningId);
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    const reloaded = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      status: window.__skillgrove.timedExam.snapshot().status,
      grid: !!document.getElementById('examGrid'),
      score: !!document.getElementById('examScore'),
      seen: JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen
    }));
    assert.strictEqual(reloaded.open, false);
    assert.strictEqual(reloaded.status, 'finished');
    assert.strictEqual(reloaded.grid, false);
    assert.strictEqual(reloaded.score, false);
    assert.strictEqual(reloaded.seen, true);
    const p3 = await openExamSibling(p);
    await p3.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    const other = await p3.evaluate(() => {
      const before = localStorage.getItem('skilltree.exam.v1');
      window.__skillgrove.timedExam.submit();
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        grid: !!document.getElementById('examGrid'),
        score: !!document.getElementById('examScore'),
        same: localStorage.getItem('skilltree.exam.v1') === before,
        stored: JSON.parse(localStorage.getItem('skilltree.exam.v1')).status
      };
    });
    assert.strictEqual(other.open, false);
    assert.strictEqual(other.status, 'finished');
    assert.strictEqual(other.grid, false);
    assert.strictEqual(other.score, false);
    assert.strictEqual(other.same, true);
    assert.strictEqual(other.stored, 'finished');
    await p._ctx.close();
  });

  await test('exam second tab delayed lock write keeps the owner', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const delayed = await p.evaluate(() => {
      const mine = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const older = JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 });
      localStorage.setItem('skilltree.exam.v1.lock', older);
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: older,
        storageArea: localStorage
      }));
      const lock = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const notice = document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent;
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: window.__skillgrove.timedExam.snapshot().status,
        tabId: lock.tabId,
        owner: mine.tabId,
        notice
      };
    });
    assert.strictEqual(delayed.open, true);
    assert.strictEqual(delayed.status, 'running');
    assert.strictEqual(delayed.tabId, delayed.owner);
    assert.notStrictEqual(delayed.notice, 'This exam is open in another tab. Close it there to continue here.');
    const taken = await p.evaluate(() => {
      const newer = JSON.stringify({ tabId: 'tab-b', at: Date.now() + 1000 });
      localStorage.setItem('skilltree.exam.v1.lock', newer);
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: newer,
        storageArea: localStorage
      }));
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: newer,
        storageArea: localStorage
      }));
      return {
        open: document.getElementById('exam').classList.contains('open'),
        notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
        snap: window.__skillgrove.timedExam.snapshot()
      };
    });
    assert.strictEqual(taken.open, false);
    assert.strictEqual(taken.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(taken.snap, null);
    await p._ctx.close();
  });

  await test('exam storage write failure still yields a newer lock', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const yielded = await p.evaluate(() => {
      const started = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock')).at;
      const orig = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function () { throw new DOMException('denied', 'QuotaExceededError'); };
      return new Promise(resolve => {
        setTimeout(() => {
          localStorage.setItem = orig;
          const newer = JSON.stringify({ tabId: 'tab-b', at: started + 500 });
          localStorage.setItem('skilltree.exam.v1.lock', newer);
          window.dispatchEvent(new StorageEvent('storage', {
            key: 'skilltree.exam.v1.lock',
            newValue: newer,
            storageArea: localStorage
          }));
          resolve({
            open: document.getElementById('exam').classList.contains('open'),
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            snap: window.__skillgrove.timedExam.snapshot()
          });
        }, 1200);
      });
    });
    assert.strictEqual(yielded.open, false);
    assert.strictEqual(yielded.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(yielded.snap, null);
    await p._ctx.close();
  });

  await test('exam second tab older lock does not abort start', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const restarted = await p.evaluate(async () => {
      const mine = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      localStorage.setItem('skilltree.exam.v1.lock', JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 }));
      const result = await window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 });
      const lock = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        ok: !!(result && result.ok),
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        tabId: lock.tabId,
        owner: mine.tabId,
        notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent
      };
    });
    assert.strictEqual(restarted.ok, true);
    assert.strictEqual(restarted.open, true);
    assert.strictEqual(restarted.status, 'running');
    assert.strictEqual(restarted.tabId, restarted.owner);
    assert.notStrictEqual(restarted.notice, 'This exam is open in another tab. Close it there to continue here.');
    await p._ctx.close();
  });

  await test('exam reload keeps a resumed exam after an older lock', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluateOnNewDocument(() => {
      const orig = localStorage.setItem.bind(localStorage);
      let armed = false;
      localStorage.setItem = function (key, value) {
        if (!armed && key === 'skilltree.exam.v1.lock') {
          armed = true;
          window.__lockHook = 1;
          const mine = JSON.parse(value);
          orig(key, JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 }));
          return;
        }
        return orig(key, value);
      };
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examGrid');
    const resumed = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return { status: snap && snap.status, timers: snap && snap.timers, hook: window.__lockHook || 0 };
    });
    assert.strictEqual(resumed.hook, 1);
    assert.strictEqual(resumed.status, 'running');
    assert.ok(resumed.timers >= 1);
    await p._ctx.close();
  });

  await test('exam corrupt save stays discarded after reload', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.exam.v1', '{not json'));
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#examNotice');
    const first = await p.evaluate(() => ({
      notice: document.getElementById('examNoticeText').textContent,
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.ok(first.notice.includes('discarded'), first.notice);
    assert.strictEqual(first.saved, null);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    const second = await p.evaluate(() => localStorage.getItem('skilltree.exam.v1'));
    assert.strictEqual(second, null);
    await p._ctx.close();
  });

  await test('exam custom storageKey clear leaves nothing', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.exam.custom', '{"stale":true}');
      localStorage.setItem('skilltree.exam.custom.lock', '{"tabId":"other","at":1}');
      localStorage.setItem('skilltree.exam.v1', 'default-stays');
      window.SkillgroveExam.clearExam({ storageKey: 'skilltree.exam.custom' });
    });
    const cleared = await p.evaluate(() => ({
      custom: localStorage.getItem('skilltree.exam.custom'),
      lock: localStorage.getItem('skilltree.exam.custom.lock'),
      def: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(cleared.custom, null);
    assert.strictEqual(cleared.lock, null);
    assert.strictEqual(cleared.def, 'default-stays');
    await p.evaluate(() => localStorage.removeItem('skilltree.exam.v1'));
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    const after = await p.evaluate(() => ({
      custom: localStorage.getItem('skilltree.exam.custom'),
      lock: localStorage.getItem('skilltree.exam.custom.lock')
    }));
    assert.strictEqual(after.custom, null);
    assert.strictEqual(after.lock, null);
    await p._ctx.close();
  });

  await test('exam open renders a question and a second launch still paints', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2');
    const first = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      question: !!document.querySelector('#exam .qcard, #exam .qp, #examRun'),
      running: document.getAnimations().filter(a => a.playState === 'running').length
    }));
    assert.strictEqual(first.open, true, JSON.stringify(first));
    assert.strictEqual(first.question, true, JSON.stringify(first));
    assert.strictEqual(first.running, 0, 'the exam view has no running animation');
    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2');
    const second = await p.evaluate(() => document.getElementById('exam').classList.contains('open'));
    assert.strictEqual(second, true, 'a second exam launch still opens the exam surface');
    await p._ctx.close();
  });
}

async function graded(ctx) {
  const {
    fs,
    path,
    assert,
    FIXTURE,
    waitForAppReady,
    newPage: openPage,
    test,
  } = ctx;
  /** Exam hooks stay synchronous once the module is present. Load it before these tests call them. */
  async function newPage(seed, opts) {
    const p = await openPage(seed, opts);
    await p.evaluate(() => window.SkillgroveLazy.load('exam'));
    return p;
  }
  const PRACTICE_EXAM = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'practice-exams', 'sample.json'), 'utf8'));

  await test('exam load speed distribution matches sampleEvenly', async () => {
    const p = await newPage();
    const report = await p.evaluate(() => {
      const sg = window.__skillgrove.timedExam;
      const pool = (id, n) => ({
        skillId: id,
        skillName: id,
        questions: Array.from({ length: n }, (_, i) => ({ id: id + '-' + i }))
      });
      const pools = [pool('s0', 8), pool('s1', 1), pool('s2', 0), pool('s3', 3), pool('s4', 8), pool('s5', 2)];
      const seq = rows => rows.map(row => row.skillId);
      const hist = ids => {
        const out = {};
        ids.forEach(id => { out[id] = (out[id] || 0) + 1; });
        return out;
      };
      return [1, 2, 3, 6, 10, 30].map(count => {
        const full = sg.sample(pools, count, () => 0.17);
        const plan = sg.plan(pools.map(row => ({
          skillId: row.skillId,
          skillName: row.skillName,
          questionCount: row.questions.length
        })), count);
        const reduced = pools.filter(row => {
          const planned = plan.rows.find(item => item.skillId === row.skillId);
          return planned && planned.take > 0;
        });
        const fast = sg.sample(reduced, count, () => 0.83);
        const fullIds = seq(full);
        const counts = hist(fullIds);
        const takeOk = plan.rows.every(row => (counts[row.skillId] || 0) === row.take);
        return {
          count: count,
          takeOk: takeOk,
          same: JSON.stringify(fullIds) === JSON.stringify(seq(fast)),
          skipped: !fullIds.includes('s2')
        };
      });
    });
    report.forEach(row => {
      assert.strictEqual(row.takeOk, true, 'counts ' + row.count);
      assert.strictEqual(row.same, true, 'order ' + row.count);
      assert.strictEqual(row.skipped, true, 'empty pool ' + row.count);
    });
    await p._ctx.close();
  });

  await test('exam load speed concurrency cap', async () => {
    const p = await newPage();
    const report = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.resetFetchPeak();
      let active = 0;
      let peak = 0;
      sg.setBankFetch(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise(resolve => setTimeout(resolve, 40));
        active -= 1;
        return [q];
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 20 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      const result = await sg.launch('course-alpha', { count: 6, timeLimitMs: 60000 });
      return { ok: result.ok, peak: peak, reported: sg.fetchPeak(), text: document.getElementById('examLoading') ? document.getElementById('examLoading').textContent : '' };
    });
    assert.strictEqual(report.ok, true);
    assert.ok(report.peak <= 6 && report.peak >= 6, 'peak ' + report.peak);
    assert.ok(report.reported <= 6 && report.reported >= 2, 'reported ' + report.reported);
    await p._ctx.close();
  });

  await test('exam load speed late reply after cancel', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      window.__gate = new Promise(resolve => { window.__release = resolve; });
      sg.setBankFetch(() => window.__gate.then(() => [q]));
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      window.__pending = sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    await p.waitForSelector('#examLoading');
    const mid = await p.$eval('#examLoading', el => el.textContent);
    assert.ok(/^Loading questions \d+\/\d+$/.test(mid), mid);
    await p.click('#examLoadCancel');
    const result = await p.evaluate(async () => {
      window.__release([]);
      return window.__pending;
    });
    assert.strictEqual(result.reason, 'stale');
    const after = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      saved: localStorage.getItem('skilltree.exam.v1'),
      timers: window.SkillgroveExam.timerCount()
    }));
    assert.strictEqual(after.open, false);
    assert.strictEqual(after.saved, null);
    assert.strictEqual(after.timers, 0);
    await p._ctx.close();
  });

  await test('exam load speed failed fetch resamples or retries', async () => {
    const p = await newPage();
    const resampled = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async id => {
        if (id === 'alpha-2') throw new Error('missing bank');
        return [q];
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 6 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      const result = await sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
      const ids = sg.snapshot().skillIds;
      return { ok: result.ok, count: result.count, used: ids.includes('alpha-2'), n: ids.length };
    });
    assert.strictEqual(resampled.ok, true);
    assert.strictEqual(resampled.count, 4);
    assert.strictEqual(resampled.used, false);
    assert.strictEqual(resampled.n, 4);
    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    const failed = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async () => { throw new Error('missing bank'); });
      return sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    assert.strictEqual(await p.$eval('#examLoadError', el => el.textContent.includes('failed to load')), true);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), null);
    await p.evaluate(() => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      window.__skillgrove.timedExam.setBankFetch(async () => [q]);
    });
    await p.click('#examRetry');
    await p.waitForSelector('#exam.open #examGrid');
    const started = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(started.status, 'running');
    assert.strictEqual(started.skillIds.length, 4);
    await p._ctx.close();
  });

  await test('exam load speed second start', async () => {
    const p = await newPage();
    const raced = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async () => {
        await new Promise(resolve => setTimeout(resolve, 30));
        return [q];
      });
      let calls = 0;
      sg.setBankFetch(async (id) => {
        calls += 1;
        await new Promise(resolve => setTimeout(resolve, 30));
        return [0, 1, 2, 3].map(n => ({ id: id + '-' + n, type: 'numeric', prompt: 'How many marks are on the line?', answer: n, tolerance: 0.01, explanation: 'Counted.' }));
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      sg.entry('course-alpha');
      document.querySelector('#examSetup input[name="examCount"][value="10"]').checked = true;
      const button = document.getElementById('examStart');
      button.click();
      document.querySelector('#examSetup input[name="examCount"][value="30"]').checked = true;
      button.click();
      await new Promise(resolve => setTimeout(resolve, 250));
      const snap = sg.snapshot();
      return { calls: calls, timers: window.SkillgroveExam.timerCount(), status: snap && snap.status, count: snap ? snap.skillIds.length : 0 };
    });
    assert.strictEqual(raced.calls, 4);
    assert.strictEqual(raced.count, 16);
    assert.strictEqual(raced.timers, 1);
    assert.strictEqual(raced.status, 'running');
    await p._ctx.close();
  });

  await test('exam load speed reload mid-load', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(() => new Promise(() => {}));
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    await p.waitForSelector('#examLoading');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), null);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.timedExam);
    const after = await p.evaluate(() => ({
      open: !!(document.getElementById('exam') && document.getElementById('exam').classList.contains('open')),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(after.open, false);
    assert.strictEqual(after.saved, null);
    await p._ctx.close();
  });

  await test('exam review page lists practice skills', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600 } });
    await p.evaluate(doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [
          { id: 'alpha-one', name: 'Alpha One', questionCount: 4 },
          { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }
        ]
      });
      sg.installPractice([{ id: doc.id, title: doc.title, courseId: doc.course_id, doc: doc }]);
      sg.entry('course-alpha');
    }, PRACTICE_EXAM);
    await p.waitForSelector('#examPracticeList [data-practice="alpha-practice"]');
    await p.click('#examPracticeList [data-practice="alpha-practice"]');
    await p.waitForSelector('#exam.open #qPrompt');
    const prompt = await p.$eval('#qPrompt', el => el.textContent);
    assert.ok(prompt.includes('warm-up line'), prompt);
    await p.evaluate(() => window.__skillgrove.timedExam.submit());
    await p.waitForSelector('#examReviewPage #examScore');
    const links = await p.$$eval('.exam-skill-link', els => els.map(el => el.textContent));
    assert.ok(links.includes('Alpha One'), links.join('|'));
    assert.ok(links.includes('Alpha Two'), links.join('|'));
    const shared = await p.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('#examReviewPage .qp'));
      return nodes.some(node => node.textContent.includes('A bridge uses both supports'));
    });
    assert.strictEqual(shared, true);
    const layout = await p.evaluate(() => {
      const exam = document.getElementById('exam');
      const panel = document.getElementById('panel');
      return {
        overflow: exam.scrollWidth - exam.clientWidth,
        examZ: Number(getComputedStyle(exam).zIndex),
        panelZ: Number(getComputedStyle(panel).zIndex)
      };
    });
    assert.ok(layout.overflow <= 1, 'overflow ' + layout.overflow);
    assert.ok(layout.examZ > layout.panelZ, layout.examZ + ' vs ' + layout.panelZ);
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-review-390.png' });
    await p._ctx.close();
  });

  await test('exam review page keeps practice skills by key', async () => {
    const p = await newPage();
    const checked = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [
          { id: 'alpha-one', name: 'Alpha One', questionCount: 4 },
          { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }
        ]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      const saved = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const part = saved.questions.find(q => q.key && q.key.indexOf('super-bridge:super-b#') === 0);
      const stored = part && part.skills ? part.skills.map(s => s.skillId) : [];
      sg.boot();
      sg.submit();
      const missed = (sg.snapshot().result.missed || []).slice();
      const flipped = JSON.parse(JSON.stringify(doc));
      flipped.questions.reverse();
      sg.installPractice([{ id: flipped.id, courseId: flipped.course_id, doc: flipped }]);
      await sg.openReview();
      const details = Array.from(document.querySelectorAll('#examReview details'));
      const linksAfter = (prompt) => {
        const block = details.find(el => el.textContent.includes(prompt));
        const next = block ? block.nextElementSibling : null;
        if (!next) return [];
        return Array.from(next.querySelectorAll('.exam-skill-link')).map(el => el.getAttribute('data-skill'));
      };
      return { stored: stored, missed: missed, bridge: linksAfter('whole bridge'), warm: linksAfter('warm-up') };
    }, PRACTICE_EXAM);
    assert.deepEqual(checked.stored, ['alpha-one', 'alpha-two']);
    assert.ok(checked.missed.includes('alpha-two'), checked.missed.join('|'));
    assert.deepEqual(checked.bridge.slice().sort(), ['alpha-one', 'alpha-two']);
    assert.deepEqual(checked.warm, ['alpha-one']);
    await p._ctx.close();
  });

  await test('exam review page failed load', async () => {
    const p = await newPage();
    const saved = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      return localStorage.getItem('skilltree.exam.v1');
    }, PRACTICE_EXAM);
    assert.ok(saved);
    const review = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.setPracticeFetch(() => Promise.reject(new Error('missing practice exam')));
      return sg.openReview();
    });
    assert.strictEqual(review.ok, false);
    assert.strictEqual(review.reason, 'load');
    assert.strictEqual(review.saved, false);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), saved);
    assert.ok((await p.$eval('#examReviewError', el => el.textContent)).includes('Nothing was saved'));
    await p._ctx.close();
  });

  await test('exam review back before the score does not consume the unseen result', async () => {
    const p = await newPage();
    await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
    }, PRACTICE_EXAM);
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const unseen = await p.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { seen: record.resultsSeen, id: record.sessionId, open: document.getElementById('exam').classList.contains('open') };
    });
    assert.strictEqual(unseen.open, false);
    assert.strictEqual(unseen.seen, false);
    await p.evaluate(() => {
      window.__skillgrove.timedExam.setPracticeFetch(() => new Promise(() => {}));
      window.__skillgrove.timedExam.openReview();
    });
    await p.waitForSelector('#examReviewCancel');
    await p.click('#examReviewCancel');
    const cancelled = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen);
    assert.strictEqual(cancelled, false);
    const failed = await p.evaluate(() => {
      window.__skillgrove.timedExam.setPracticeFetch(() => Promise.reject(new Error('missing practice exam')));
      return window.__skillgrove.timedExam.openReview();
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    await p.waitForSelector('#examReviewError');
    await p.click('#examClose');
    const dismissed = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen);
    assert.strictEqual(dismissed, false);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#exam.open #examScore');
    const shown = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')));
    assert.strictEqual(shown.resultsSeen, true);
    assert.strictEqual(shown.sessionId, unseen.id);
    await p._ctx.close();
  });

  await test('exam review page before data is ready', async () => {
    const p = await newPage();
    const before = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      const raw = localStorage.getItem('skilltree.exam.v1');
      const data = JSON.parse(raw);
      data.questions.forEach(q => { q.skillName = ''; });
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
      sg.holdCatalog(true);
      return localStorage.getItem('skilltree.exam.v1');
    }, PRACTICE_EXAM);
    const review = await p.evaluate(() => window.__skillgrove.timedExam.openReview());
    assert.strictEqual(review.saved, false);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), before);
    assert.ok(await p.$('#examReviewPage #examScore'));
    await p._ctx.close();
  });

  await test('exam review page does not save a default', async () => {
    const p = await newPage();
    const empty = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.reset();
      const first = await sg.openReview();
      const second = await sg.openReview();
      return {
        first: first.reason,
        second: second.reason,
        saved: localStorage.getItem('skilltree.exam.v1'),
        legacy: localStorage.getItem('skilltree.exam.results.v1'),
        empty: document.getElementById('examReviewEmpty').textContent
      };
    });
    assert.strictEqual(empty.first, 'empty');
    assert.strictEqual(empty.second, 'empty');
    assert.strictEqual(empty.saved, null);
    assert.strictEqual(empty.legacy, null);
    assert.ok(empty.empty.includes('No saved exam'));
    const legacy = await p.evaluate(() => {
      const item = {
        key: 'q0', skillId: 'alpha-one', skillName: 'Alpha One',
        q: { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' },
        perm: null, opts: null, ci: null, reasonPerm: null
      };
      const newer = {
        version: 1, sessionId: 'newer-session', status: 'finished', reason: 'submit',
        config: { title: 'Newer', source: { kind: 'course', boxId: 'course-alpha' }, timeLimitMs: 60000, startedAt: Date.now() - 60000, index: 0 },
        questions: [item],
        answers: [{ chosen: null, picks: [], text: '2', reason: null, perm: null, touched: false }],
        flags: [false], endsAt: Date.now(),
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 1500, timeLimitMs: 60000, reason: 'submit', missedSkills: [], corrects: [true] }
      };
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(newer));
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-time', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [Object.assign({ chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true }, item)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      window.__skillgrove.timedExam.reset();
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(newer));
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-time', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [Object.assign({ chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true }, item)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      return window.__skillgrove.timedExam.openReview();
    });
    const kept = await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { id: data.sessionId, used: data.result.timeUsedMs, legacy: localStorage.getItem('skilltree.exam.results.v1') };
    });
    assert.strictEqual(legacy.saved, false);
    assert.strictEqual(kept.id, 'newer-session');
    assert.strictEqual(kept.used, 1500);
    assert.strictEqual(kept.legacy, null);
    await p.evaluate(() => {
      localStorage.removeItem('skilltree.exam.v1');
      const item = {
        key: 'q0', skillId: 'alpha-one', skillName: 'Alpha One',
        q: { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' },
        perm: null, opts: null, ci: null, reasonPerm: null,
        chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true
      };
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-only', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [item],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      window.__skillgrove.timedExam.reset();
      localStorage.removeItem('skilltree.exam.v1');
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-only', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [item],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
    });
    await p.evaluate(() => window.__skillgrove.timedExam.openReview());
    const migrated = await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return data && data.result && data.result.timeUsedMs;
    });
    assert.strictEqual(migrated, 90000);
    await p._ctx.close();
  });

  await test('exam review page drops a stale save', async () => {
    const p = await newPage();
    const outcome = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      data.questions.forEach(q => { q.skillName = ''; });
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      window.__commitWaiting = false;
      sg.holdReviewSave({
        then(resolve, reject) {
          window.__commitWaiting = true;
          return gate.then(resolve, reject);
        }
      });
      const first = sg.openReview();
      const started = Date.now();
      while (!window.__commitWaiting && Date.now() - started < 2000) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      const stored = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      stored.sessionId = 'newer-session';
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(stored));
      document.getElementById('examReviewCancel').click();
      release();
      const result = await first;
      const after = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { reason: result.reason, id: after.sessionId, name: after.questions[0].skillName, waited: window.__commitWaiting };
    }, PRACTICE_EXAM);
    assert.strictEqual(outcome.waited, true);
    assert.strictEqual(outcome.reason, 'stale');
    assert.strictEqual(outcome.id, 'newer-session');
    assert.strictEqual(outcome.name, '');
    await p._ctx.close();
  });
}

module.exports = { session, graded };
