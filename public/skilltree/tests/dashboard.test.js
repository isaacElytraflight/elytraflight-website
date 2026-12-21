/**
 * Admin analytics dashboard and the tutor-usage dashboard.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function admin(ctx) {
  const {
    fs,
    path,
    assert,
    BASE_URL,
    newPage,
    test,
  } = ctx;
  const ADMIN_URL = BASE_URL.replace(/skilltree\/?$/, 'skilltree/admin.html');
  const dashFixture = {
    ok: true,
    thresholds: { min_attempts_difficulty: 20, hard_below: 0.2, easy_above: 0.95, min_attempts_distractor: 15, many_flags: 5 },
    usage: {
      installs: 12,
      signed_in_users: 4,
      returning_installs: 3,
      sessions: 20,
      quiz_starts: 9,
      quiz_finishes: 6,
      quiz_leaves: 3,
      answers: 40,
      answer_accuracy: 0.725,
      courses: [{ id: 'ee105-ucb', opens: 5 }],
      skills: [{ id: 'bode', opens: 4 }],
      focus: [{ id: 'me132', sets: 2 }, { id: 'all', sets: 1 }],
      skill_dropoff: [{ skill_id: 'bode', question_index: 1, leaves: 2 }],
      course_stops: [{ box_id: 'ee105-ucb', skill_id: 'phasors', learners: 2 }]
    },
    questions: [{
      question_id: 'bode-r1-q1',
      skill_id: 'bode',
      attempts: 30,
      correct: 4,
      p_correct: 0.1333,
      flags: 6,
      flag_rate: 0.2,
      flag_reasons: { wrong: 4, unclear: 1, typo: 1, figure: 0, other: 0 },
      choices: [
        { choice: 0, picks: 4, correct_picks: 4 },
        { choice: 2, picks: 18, correct_picks: 0 }
      ],
      alerts: ['distractor', 'too_hard', 'many_flags']
    }],
    alerts: [{
      question_id: 'bode-r1-q1',
      skill_id: 'bode',
      attempts: 30,
      correct: 4,
      p_correct: 0.1333,
      flags: 6,
      flag_rate: 0.2,
      flag_reasons: { wrong: 4, unclear: 1, typo: 1, figure: 0, other: 0 },
      choices: [
        { choice: 0, picks: 4, correct_picks: 4 },
        { choice: 2, picks: 18, correct_picks: 0 }
      ],
      alerts: ['distractor', 'too_hard', 'many_flags'],
      comments: ['The figure label is easy to miss.']
    }]
  };

  await test('admin page shows analytics only to the owner', async () => {
    const guest = await newPage();
    guest._dashboardBody = dashFixture;
    await guest.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await guest.waitForSelector('#sgSign');
    assert.strictEqual(await guest.$('#sgDash'), null);
    assert(!/bode-r1-q1|Question alerts/.test(await guest.evaluate(() => document.body.innerText)));
    assert.strictEqual(guest._dashboardPosts.length, 0);
    await guest._ctx.close();

    const session = {
      access_token: 'user-access-token',
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'ada@example.com' }
    };
    const stranger = await newPage(null, { session });
    stranger._dashboardBody = { ok: false };
    await stranger.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await stranger.waitForSelector('#sgDenied');
    const strangerText = await stranger.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(strangerText));
    assert(!/Question alerts|bode-r1-q1|Returning/.test(strangerText));
    assert.strictEqual(stranger._dashboardPosts.length, 1);
    assert.strictEqual(stranger._dashboardPosts[0].method, 'POST');
    assert.strictEqual(stranger._dashboardPosts[0].headers.authorization, 'Bearer user-access-token');
    await stranger._ctx.close();

    const owner = await newPage(null, { session });
    owner._dashboardBody = dashFixture;
    await owner.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await owner.waitForSelector('#sgDash');
    await owner.waitForSelector('#sgAlerts');
    const text = await owner.evaluate(() => document.body.innerText);
    assert(/Usage and question alerts/.test(text));
    assert(/A distractor is picked more often than the key/.test(text));
    assert(/Very hard/.test(text));
    assert(/Many flags/.test(text));
    assert(/bode-r1-q1/.test(text));
    assert(/Choice 2 · 18 picks · distractor/.test(text));
    assert(/The figure label is easy to miss/.test(text));
    assert(/Returning/.test(text));
    assert(/Bode plots/.test(text));
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await owner.screenshot({ path: '/opt/cursor/artifacts/skillgrove-admin-dashboard.png', fullPage: true });
    }
    await owner._ctx.close();
  });

  await test('admin page follows a magic-link or Google session without a reload', async () => {
    const p = await newPage();
    p._dashboardBody = dashFixture;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgSign');
    assert.strictEqual(await p.$('#sgDash'), null);
    const session = {
      access_token: 'user-access-token',
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'ada@example.com' }
    };
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('admin page did not subscribe to auth changes');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    await p.waitForSelector('#sgDash', { timeout: 10000 });
    assert(/Usage and question alerts/.test(await p.evaluate(() => document.body.innerText)));
    assert.strictEqual(await p.$eval('#sgWho', e => e.textContent), 'ada@example.com');
    assert.strictEqual(p._dashboardPosts.length, 1);
    assert.strictEqual(p._dashboardPosts[0].headers.authorization, 'Bearer user-access-token');
    await p._ctx.close();
  });
  ctx.ADMIN_URL = ADMIN_URL;
  ctx.dashFixture = dashFixture;
}

async function tutorUsage(ctx) {
  const {
    fs,
    path,
    assert,
    REPO,
    sleep,
    newPage,
    test,
    ADMIN_URL,
    dashFixture,
  } = ctx;
  // The signed-in admin session, the rich usage payload, and the per-range
  // slices the dashboard tests below assert against. tutorRanges reads the
  // range_days values the page posted.
  const tutorSession = {
    access_token: 'user-access-token',
    user: { id: '22222222-2222-4222-8222-222222222222', email: 'ada@example.com' }
  };
  const tutorRich = {
    ok: true,
    totals: {
      cost_usd: 1.5,
      month_cost_usd: 0.8,
      input_tokens: 1500,
      output_tokens: 40,
      users: 4
    },
    start_day: '2026-11-30',
    end_day: '2026-12-03',
    days: [
      { usage_day: '2026-12-01', cost_usd: 0.25, users: 1 },
      { usage_day: '2026-12-03', cost_usd: 0.5, users: 2 }
    ],
    top_users: [
      { user_id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' },
      { user_id: '44444444-4444-4444-8444-444444444444', email: 'bea@example.com' }
    ]
  };
  function tutorRanges(page) {
    return (page._tutorPosts || []).map(post => {
      try { return JSON.parse(post.body || '{}').range_days; }
      catch (e) { return null; }
    }).filter(range => range != null);
  }
  function tutorSlice(email, cost, day) {
    return {
      ok: true,
      totals: { cost_usd: cost, month_cost_usd: 0, input_tokens: 0, output_tokens: 0, users: 1 },
      start_day: day,
      end_day: day,
      days: [{ usage_day: day, cost_usd: cost, users: 1 }],
      top_users: [{ user_id: '33333333-3333-4333-8333-333333333333', email: email }]
    };
  }
  await test('tutor usage migration checks the admin and clamps the range', async () => {
    const sql = fs.readFileSync(path.join(REPO, 'skilltree/supabase/migrations/20261214180000_admin_tutor_usage.sql'), 'utf8');
    assert(/create or replace function public\.admin_tutor_usage\(range_days int/.test(sql));
    assert(/security definer/i.test(sql));
    assert(/set search_path = public/.test(sql));
    assert(/public\.is_skillgrove_admin\(\)/.test(sql));
    assert(/raise exception 'Admins only' using errcode = '42501'/.test(sql));
    const raiseAt = sql.indexOf("raise exception 'Admins only'");
    const readAt = sql.indexOf('from public.tutor_usage_daily');
    assert(raiseAt > 0 && readAt > raiseAt, 'the admin check runs before the table is read');
    assert(/least\(range_days, 3660\)/.test(sql));
    assert(/revoke all on function public\.admin_tutor_usage\(int\) from public, anon, authenticated/.test(sql));
    assert(/grant execute on function public\.admin_tutor_usage\(int\) to authenticated/.test(sql));
    assert(!/grant execute on function public\.admin_tutor_usage\(int\) to (anon|public)/.test(sql));
    assert(!/create policy/i.test(sql));
    assert(!/alter table public\.tutor_usage_daily/i.test(sql));
    assert(!/request_count/.test(sql));
    assert(!/execute\s+format/i.test(sql));
    assert(!/execute\s+'/i.test(sql));
    assert(!/service_role/i.test(sql));
    assert(/'user_id', user_id/.test(sql));
    assert(/'email', email/.test(sql));
  });

  await test('tutor usage dashboard aggregates daily spend, cumulative, and totals', async () => {
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorHold = { '30': true };
    p._tutorBody = () => tutorRich;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorStatus');
    const early = await p.$eval('#sgTutor', el => ({
      text: el.innerText,
      chart: !!el.querySelector('svg'),
      totals: !!el.querySelector('#sgTutorTotals')
    }));
    assert(/Loading usage/.test(early.text), early.text);
    assert.strictEqual(early.chart, false);
    assert.strictEqual(early.totals, false);
    assert(!/\$/.test(early.text), early.text);
    const held = (p._tutorHeld || []).find(item => item.range === '30');
    assert(held, 'the first usage request was not held');
    held.respond(tutorRich);
    await p.waitForSelector('#sgTutorSpend');
    const stats = await p.$$eval('#sgTutorTotals .stat', nodes => nodes.map(node => ({
      value: node.querySelector('b').textContent,
      label: node.querySelector('span').textContent
    })));
    assert.deepStrictEqual(stats, [
      { value: '$1.50', label: 'All-time spend' },
      { value: '$0.80', label: 'This month' },
      { value: '1,500', label: 'Input tokens' },
      { value: '40', label: 'Output tokens' },
      { value: '4', label: 'Tutor users' },
      { value: '$0.75', label: 'In this range' }
    ]);
    const rows = await p.$$eval('#sgTutorSpend [data-day]', nodes => nodes.map(node => ({
      day: node.getAttribute('data-day'),
      cost: node.getAttribute('data-cost'),
      cumulative: node.getAttribute('data-cumulative'),
      users: node.getAttribute('data-users')
    })));
    assert.deepStrictEqual(rows, [
      { day: '2026-11-30', cost: '0', cumulative: '0', users: '0' },
      { day: '2026-12-01', cost: '0.25', cumulative: '0.25', users: '1' },
      { day: '2026-12-02', cost: '0', cumulative: '0.25', users: '0' },
      { day: '2026-12-03', cost: '0.5', cumulative: '0.75', users: '2' }
    ]);
    const spent = rows.reduce((sum, row) => sum + Number(row.cost), 0);
    assert.strictEqual(spent, 0.75);
    assert.strictEqual(rows[rows.length - 1].cumulative, '0.75');
    assert.deepStrictEqual(await p.$$eval('#sgTutor table th', nodes => nodes.map(node => node.textContent)), ['User', 'Email']);
    const text = await p.evaluate(() => document.body.innerText);
    assert(text.includes('11111111-1111-4111-8111-111111111111'));
    assert(text.includes('ada@example.com'));
    assert(text.includes('bea@example.com'));
    assert(!text.includes('secret chat line'));
    assert(!text.includes('private transcript'));
    assert.strictEqual(p._tutorPosts[0].headers.authorization, 'Bearer user-access-token');
    assert.deepStrictEqual(tutorRanges(p), [30]);
    await p.evaluate(() => {
      window.__tutorKeys = 0;
      document.addEventListener('keydown', () => { window.__tutorKeys += 1; });
    });
    await p.focus('#sgRange30');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'sgRange30');
    await p.keyboard.press('ArrowLeft');
    assert.strictEqual(await p.evaluate(() => window.__tutorKeys), 0);
    const listeners = await p.evaluate(() => (window.__authListeners || []).length);
    await p.evaluate(() => { window.SkillgroveAdmin.init(); window.SkillgroveAdmin.init(); });
    assert.strictEqual(await p.evaluate(() => (window.__authListeners || []).length), listeners);
    assert.strictEqual(listeners, 1);
    await p.click('#sgRange7');
    for (let i = 0; i < 40 && tutorRanges(p).filter(range => range === 7).length < 1; i++) await sleep(40);
    await sleep(200);
    assert.strictEqual(tutorRanges(p).filter(range => range === 7).length, 1);
    for (const width of [600, 375]) {
      await p.setViewport({ width: width, height: 800 });
      const box = await p.evaluate(() => {
        const doc = document.documentElement;
        const spend = document.getElementById('sgTutorSpend').getBoundingClientRect();
        const users = document.getElementById('sgTutorUsers').getBoundingClientRect();
        return {
          gap: doc.scrollWidth - doc.clientWidth,
          spend: spend.width,
          users: users.width,
          vw: window.innerWidth
        };
      });
      assert(box.gap <= 1, 'overflow at ' + width + ': ' + box.gap);
      assert(box.spend > 80 && box.spend <= box.vw + 1, 'spend chart ' + box.spend + ' at ' + width);
      assert(box.users > 80 && box.users <= box.vw + 1, 'users chart ' + box.users + ' at ' + width);
    }
    await p.setViewport({ width: 1400, height: 800 });
    const mainWidth = await p.$eval('main', el => el.getBoundingClientRect().width);
    assert(mainWidth <= 1100, 'main wider than 1100: ' + mainWidth);
    await p._ctx.close();
  });

  await test('tutor usage fails closed for a non-admin and a missing RPC', async () => {
    const stranger = await newPage(null, { session: tutorSession });
    stranger._dashboardBody = { ok: false };
    stranger._tutorBody = tutorRich;
    await stranger.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await stranger.waitForSelector('#sgDenied');
    const strangerText = await stranger.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(strangerText));
    assert.strictEqual(await stranger.$('#sgTutorSpend'), null);
    assert.strictEqual(await stranger.$('#sgTutorTotals'), null);
    assert.strictEqual(stranger._tutorPosts.length, 0);
    assert(!/\$0\.00/.test(strangerText));
    await stranger._ctx.close();

    const raised = await newPage(null, { session: tutorSession });
    raised._dashboardBody = dashFixture;
    raised._tutorMode = 'admin';
    await raised.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await raised.waitForSelector('#sgDenied');
    const raisedText = await raised.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(raisedText));
    assert(!/Question alerts/.test(raisedText));
    assert(!/secret chat line/.test(raisedText));
    assert.strictEqual(await raised.$('#sgTutorSpend'), null);
    assert.strictEqual(await raised.$('#sgTutorTotals'), null);
    assert(!/\$0\.00/.test(raisedText));
    assert.strictEqual(raised._tutorPosts.length, 1);
    await raised._ctx.close();

    const missing = await newPage(null, { session: tutorSession });
    missing._dashboardBody = dashFixture;
    missing._tutorMode = 'missing';
    await missing.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await missing.waitForSelector('#sgTutorNeed');
    await missing.waitForSelector('#sgAlerts');
    const missingText = await missing.evaluate(() => document.body.innerText);
    assert(/Usage dashboard needs the admin_tutor_usage migration/.test(missingText));
    assert(!/Usage could not be loaded/.test(missingText));
    assert(/Usage and question alerts/.test(missingText));
    assert.strictEqual(await missing.$('#sgTutorSpend'), null);
    assert.strictEqual(await missing.$('#sgTutorTotals'), null);
    assert(await missing.$('#sgRanges'));
    assert(!/\$0\.00/.test(missingText));
    await missing._ctx.close();

    const down = await newPage(null, { session: tutorSession });
    down._dashboardBody = dashFixture;
    down._tutorMode = 'error';
    await down.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await down.waitForSelector('#sgTutorError');
    const downText = await down.$eval('#sgTutor', el => el.innerText);
    assert(/Usage could not be loaded/.test(downText));
    assert(!/admin_tutor_usage migration/.test(downText));
    assert.strictEqual(await down.$('#sgTutorSpend'), null);
    assert.strictEqual(await down.$('#sgTutorTotals'), null);
    assert(!/\$/.test(downText), downText);
    down._tutorMode = null;
    down._tutorBody = () => tutorRich;
    const beforeRetry = tutorRanges(down).length;
    await down.click('#sgRange30');
    for (let i = 0; i < 40 && tutorRanges(down).length < beforeRetry + 1; i++) await sleep(40);
    await down.waitForSelector('#sgTutorSpend');
    assert.strictEqual(tutorRanges(down)[tutorRanges(down).length - 1], 30);
    assert(/\$1\.50/.test(await down.evaluate(() => document.body.innerText)));
    await down._ctx.close();
  });

  await test('tutor usage same-range click during a request keeps the in-flight success', async () => {
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorHold = { '30': true };
    p._tutorBody = () => tutorRich;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorStatus');
    for (let i = 0; i < 50 && !(p._tutorHeld || []).some(item => item.range === '30'); i++) await sleep(40);
    const held = (p._tutorHeld || []).find(item => item.range === '30');
    assert(held, 'the first usage request was not held');
    p._tutorMode = 'error';
    await p.click('#sgRange30');
    await sleep(250);
    assert.strictEqual(tutorRanges(p).filter(range => range === 30).length, 1);
    p._tutorMode = null;
    held.respond(tutorRich);
    await p.waitForSelector('#sgTutorSpend');
    assert.strictEqual(await p.$('#sgTutorError'), null);
    assert(/\$1\.50/.test(await p.evaluate(() => document.body.innerText)));
    await p._ctx.close();
  });

  await test('tutor usage range toggle ignores a late stale response', async () => {
    const thirty = tutorSlice('thirty@example.com', 3, '2026-12-10');
    const seven = tutorSlice('seven@example.com', 0.2, '2026-12-08');
    const ninety = tutorSlice('ninety@example.com', 9, '2026-12-01');
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorBody = range => range === 7 ? seven : range === 90 ? ninety : thirty;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorSpend');
    assert(/thirty@example.com/.test(await p.evaluate(() => document.body.innerText)));
    p._tutorHold = { '90': true };
    await p.click('#sgRange90');
    for (let i = 0; i < 50 && !(p._tutorHeld || []).some(item => item.range === '90'); i++) await sleep(40);
    assert((p._tutorHeld || []).some(item => item.range === '90'), 'the 90-day request was not held');
    await p.click('#sgRange7');
    await p.waitForFunction(() => document.body.innerText.includes('seven@example.com'));
    const late = p._tutorHeld.find(item => item.range === '90');
    late.respond(ninety);
    await sleep(300);
    const text = await p.evaluate(() => document.body.innerText);
    assert(/seven@example.com/.test(text));
    assert(!/ninety@example.com/.test(text));
    assert(!/thirty@example.com/.test(text));
    assert.strictEqual(await p.$eval('#sgRange7', el => el.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#sgRange90', el => el.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#sgTutorSpend [data-cost]', el => el.getAttribute('data-cost')), '0.2');
    assert.deepStrictEqual(tutorRanges(p), [30, 90, 7]);
    await p._ctx.close();
  });

  function axisSnapshot(page) {
    return page.evaluate(() => {
      function box(node) {
        const r = node.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      }
      function overlap(a, b) {
        return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      }
      function chartInfo(frameSel, svgSel) {
        const frame = document.querySelector(frameSel);
        const svg = document.querySelector(svgSel);
        const titles = Array.from(frame.querySelectorAll('.chart-y-title')).map(node => node.textContent);
        const axisTicks = Array.from(frame.querySelectorAll('.chart-y-ticks')).map(axis =>
          Array.from(axis.querySelectorAll('.chart-y-tick')).map(node => ({
            text: node.textContent,
            value: node.getAttribute('data-tick'),
            box: box(node)
          }))
        );
        const ticks = axisTicks.reduce((all, list) => all.concat(list), []);
        const labels = Array.from(frame.querySelectorAll('.chart-y-title, .chart-y-tick')).map(node => ({
          text: node.textContent,
          box: box(node)
        }));
        const bars = Array.from(svg.querySelectorAll('rect')).map(box);
        const line = svg.querySelector('polyline');
        const lineBox = line ? box(line) : null;
        const svgBox = box(svg);
        let labelOverlap = 0;
        let plotOverlap = 0;
        let tickOverlap = 0;
        labels.forEach((label, i) => {
          bars.forEach(bar => { if (bar.width > 0 && bar.height > 0 && overlap(label.box, bar)) plotOverlap += 1; });
          if (label.box.right > svgBox.left + 1 && label.box.left < svgBox.right - 1
            && label.box.bottom > svgBox.top + 1 && label.box.top < svgBox.bottom - 1) {
            plotOverlap += 1;
          }
          labels.forEach((other, j) => { if (j > i && overlap(label.box, other.box)) labelOverlap += 1; });
        });
        ticks.forEach((tick, i) => {
          ticks.forEach((other, j) => { if (j > i && overlap(tick.box, other.box)) tickOverlap += 1; });
        });
        const leftTicks = Array.from(frame.querySelectorAll('.chart-y-ticks-left .chart-y-tick'));
        const grids = Array.from(svg.querySelectorAll('.chart-grid'));
        let tickMiss = 0;
        leftTicks.forEach((tick, i) => {
          if (!grids[i]) { tickMiss += 1; return; }
          const tickMid = (box(tick).top + box(tick).bottom) / 2;
          const gridMid = (box(grids[i]).top + box(grids[i]).bottom) / 2;
          if (Math.abs(tickMid - gridMid) > 3) tickMiss += 1;
        });
        const rightTicks = frame.querySelector('.chart-y-ticks-right');
        const rightTitle = frame.querySelector('.chart-y-title-right');
        let rightOrderOk = true;
        if (rightTicks && rightTitle) {
          const tickBox = box(rightTicks);
          const titleBox = box(rightTitle);
          const phone = window.innerWidth <= 600;
          rightOrderOk = phone
            ? titleBox.bottom <= tickBox.top + 2
            : titleBox.left >= tickBox.right - 1;
        }
        return {
          titles: titles,
          ticks: ticks.map(tick => tick.text),
          values: ticks.map(tick => tick.value),
          nan: ticks.some(tick => /NaN/i.test(tick.text) || /NaN/i.test(tick.value)),
          unique: axisTicks.every(list => new Set(list.map(tick => tick.text)).size === list.length),
          labelOverlap: labelOverlap,
          plotOverlap: plotOverlap,
          tickOverlap: tickOverlap,
          tickMiss: tickMiss,
          rightOrderOk: rightOrderOk,
          lineBox: lineBox,
          svgWidth: svgBox.width
        };
      }
      return {
        spend: chartInfo('.chart-frame[data-chart="spend"]', '#sgTutorSpend'),
        users: chartInfo('.chart-frame[data-chart="users"]', '#sgTutorUsers'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
  }

  function assertAxes(snap, label) {
    assert.deepStrictEqual(snap.spend.titles, ['Spend (USD)', 'Cumulative (USD)'], label + ' spend titles');
    assert.deepStrictEqual(snap.users.titles, ['Active learners'], label + ' users titles');
    assert.ok(snap.spend.ticks.length >= 2, label + ' spend ticks');
    assert.ok(snap.users.ticks.length >= 2, label + ' users ticks');
    assert.strictEqual(snap.spend.nan, false, label + ' spend NaN');
    assert.strictEqual(snap.users.nan, false, label + ' users NaN');
    assert.strictEqual(snap.spend.unique, true, label + ' spend duplicate ticks');
    assert.strictEqual(snap.users.unique, true, label + ' users duplicate ticks');
    assert.strictEqual(snap.spend.plotOverlap, 0, label + ' spend labels overlap plot');
    assert.strictEqual(snap.users.plotOverlap, 0, label + ' users labels overlap plot');
    assert.strictEqual(snap.spend.labelOverlap, 0, label + ' spend labels overlap each other');
    assert.strictEqual(snap.users.labelOverlap, 0, label + ' users labels overlap each other');
    assert.strictEqual(snap.spend.tickOverlap, 0, label + ' spend ticks overlap');
    assert.strictEqual(snap.users.tickOverlap, 0, label + ' users ticks overlap');
    assert.strictEqual(snap.spend.tickMiss, 0, label + ' spend ticks miss gridlines');
    assert.strictEqual(snap.users.tickMiss, 0, label + ' users ticks miss gridlines');
    assert.strictEqual(snap.spend.rightOrderOk, true, label + ' cumulative title order');
    snap.spend.ticks.forEach(text => assert.ok(text.charAt(0) === '$', label + ' spend tick ' + text));
    snap.users.ticks.forEach(text => assert.ok(/^\d+$/.test(text), label + ' users tick ' + text));
    assert.ok(snap.overflow <= 1, label + ' overflow ' + snap.overflow);
  }

  await test('admin chart y-axis labels and ticks scale without overlap', async () => {
    const tutorZero = {
      ok: true,
      totals: { cost_usd: 0, month_cost_usd: 0, input_tokens: 0, output_tokens: 0, users: 0 },
      start_day: '2026-12-01',
      end_day: '2026-12-03',
      days: [],
      top_users: []
    };
    const tutorLarge = {
      ok: true,
      totals: { cost_usd: 2500, month_cost_usd: 2500, input_tokens: 9, output_tokens: 9, users: 2500 },
      start_day: '2026-12-01',
      end_day: '2026-12-02',
      days: [
        { usage_day: '2026-12-01', cost_usd: 1234.5, users: 2500 },
        { usage_day: '2026-12-02', cost_usd: 10, users: 3 }
      ],
      top_users: []
    };
    const p = await newPage(null, { session: tutorSession, viewport: { width: 1280, height: 800 } });
    p._dashboardBody = dashFixture;
    p._tutorBody = () => tutorRich;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorSpend');
    assertAxes(await axisSnapshot(p), 'desktop rich');

    await p.setViewport({ width: 390, height: 600 });
    await sleep(50);
    assertAxes(await axisSnapshot(p), 'phone rich');

    p._tutorBody = () => tutorZero;
    await p.click('#sgRange7');
    await p.waitForFunction(() => {
      const bars = Array.from(document.querySelectorAll('#sgTutorSpend rect'));
      return bars.length > 0 && bars.every(node => node.getAttribute('data-cost') === '0');
    });
    const zeroPhone = await axisSnapshot(p);
    assertAxes(zeroPhone, 'phone zero');
    assert.ok(zeroPhone.spend.ticks.includes('$0.00'));
    assert.ok(zeroPhone.users.ticks.includes('0'));
    const zeroHeights = await p.$$eval('#sgTutorSpend rect', nodes => nodes.map(node => Number(node.getAttribute('height'))));
    assert.ok(zeroHeights.length > 0 && zeroHeights.every(height => height === 0), 'zero range bars stay flat');

    await p.setViewport({ width: 1280, height: 800 });
    await sleep(50);
    assertAxes(await axisSnapshot(p), 'desktop zero');

    p._tutorBody = () => tutorLarge;
    await p.click('#sgRange90');
    await p.waitForFunction(() => document.querySelector('#sgTutorSpend [data-cost="1234.5"]'));
    assertAxes(await axisSnapshot(p), 'desktop large');
    await p.setViewport({ width: 390, height: 600 });
    await sleep(50);
    assertAxes(await axisSnapshot(p), 'phone large');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorSpend');
    assertAxes(await axisSnapshot(p), 'phone reload');
    const frames = await p.$$eval('.chart-frame', nodes => nodes.length);
    await p.evaluate(() => { window.SkillgroveAdmin.init(); window.SkillgroveAdmin.init(); });
    assert.strictEqual(await p.$$eval('.chart-frame', nodes => nodes.length), frames);
    assert.strictEqual(await p.$$eval('.chart-y-title', nodes => nodes.length), 3);
    await p._ctx.close();
  });
}

module.exports = { admin, tutorUsage };
