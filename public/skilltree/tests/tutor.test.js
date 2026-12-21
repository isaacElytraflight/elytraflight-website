/**
 * Tutor chat, the discussion tree, and rendered equations.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function discussion(ctx) {
  const {
    fs,
    path,
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    T,
    now,
    openSkill,
    openOwnProfile,
    test,
  } = ctx;
  await test('tutor buttons sit with flag and calculator, and the proxy reports a question', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    const layout = await p.evaluate(() => {
      const tools = document.getElementById('qTools');
      const ids = tools ? [...tools.children].map(node => node.id) : [];
      const buttons = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const node = document.getElementById(id);
        const box = node.getBoundingClientRect();
        return { id, className: node.className, height: box.height, top: box.top };
      });
      return {
        calcInTop: !!document.querySelector('.qtop #calcBtn'),
        calcCount: document.querySelectorAll('#calcBtn').length,
        ids: ids,
        buttons: buttons,
        settings: !!document.querySelector('#tutorPanel input[name=tone], #tutorPanel input[name=language], #tutorPanel select')
      };
    });
    assert.strictEqual(layout.calcInTop, false);
    assert.strictEqual(layout.calcCount, 1);
    assert.deepStrictEqual(layout.ids, ['flagBtn', 'calcBtn', 'tutorBtn']);
    layout.buttons.forEach(button => {
      assert.ok(button.className.split(/\s+/).includes('btn') && button.className.split(/\s+/).includes('small'), button.className);
    });
    const heights = layout.buttons.map(button => button.height);
    assert.ok(Math.max.apply(null, heights) - Math.min.apply(null, heights) <= 4, heights.join(','));
    assert.strictEqual(layout.settings, false);

    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await p.waitForSelector('#tutorReady');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body, headers: opts && opts.headers });
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({
          ok: true,
          reply: 'I reported the wording.',
          report: {
            question_id: 'cs-intro-r1-q1',
            category: 'wording',
            reason: 'The prompt never defines the symbol.'
          }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    });
    assert.strictEqual(await p.$eval('#tutorStatus', el => el.textContent), '');
    assert.strictEqual(await p.$eval('#tutorPanel', el => /tone|language/i.test(el.textContent) && /setting/i.test(el.textContent)), false);
    await p.type('#tutorInput', 'why is this worded this way');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const node = document.getElementById('tutorReportText');
      const log = document.getElementById('tutorLog');
      return node && node.textContent === 'Reported: The prompt never defines the symbol.' && log && log.textContent.includes('I reported the wording.');
    }, { timeout: 8000 });
    const log = await p.$eval('#tutorLog', el => el.textContent);
    assert.ok(log.includes('I reported the wording.'), log);
    const call = await p.evaluate(() => window.__tutorCalls.find(row => String(row.url).includes('/functions/v1/tutor-proxy')));
    assert.ok(call, 'the sidebar called the tutor proxy');
    assert.strictEqual(call.headers.Authorization, 'Bearer user-access-token');
    assert.strictEqual(JSON.stringify(call.headers).includes('sk-or'), false);
    assert.strictEqual(String(call.url).includes('openrouter.ai'), false);
    assert.strictEqual(call.body.message, 'why is this worded this way');
    assert.ok(Array.isArray(call.body.history));
    assert.strictEqual(call.body.hintOnly, false);
    assert.ok(call.body.note.includes('where: quiz'), call.body.note);
    assert.ok(call.body.note.includes('skill: Common-source amplifier'), call.body.note);
    assert.ok(call.body.note.includes('Transfer functions'), call.body.note);
    assert.ok(!call.body.note.split('\n').some(line => line.startsWith('skill:') && line.includes('cs-intro')), call.body.note);
    assert.ok(call.body.note.includes('id: cs-intro-r1-q1'), call.body.note);
    assert.strictEqual(call.body.questionId, 'cs-intro-r1-q1');
    assert.strictEqual(JSON.stringify(call.body).includes('install_id'), false);
    assert.strictEqual(JSON.stringify(call.body).includes('user_id'), false);
    const stored = await p.evaluate(() => {
      function dump(storage) {
        const parts = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          parts.push(key + '=' + storage.getItem(key));
        }
        return parts.join('\n');
      }
      return { local: dump(localStorage), session: dump(sessionStorage) };
    });
    assert.strictEqual(stored.local.includes('sk-or-v1-test-key'), false);
    assert.ok(stored.local.includes('skilltree.tutor.tree.v1') && stored.local.includes('I reported the wording.'));
    assert.strictEqual(stored.session.includes('I reported the wording.'), false);
    const flag = p._flagPosts.find(row => row.url.includes('tutor_flag_revise') && row.body && row.body.includes('"op":"insert"'));
    assert.ok(flag, 'tutor report posted a flag');
    const posted = JSON.parse(flag.body);
    assert.strictEqual(posted.reason, 'unclear');
    assert.strictEqual(posted.flag_comment, 'Wording: The prompt never defines the symbol.');
    assert.strictEqual(posted.question, 'cs-intro-r1-q1');
    assert.strictEqual(posted.question_version, 1);
    assert.strictEqual(posted.skill, 'cs-intro');
    assert.ok(posted.token && posted.session_id);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(posted, 'install'), false);
    assert.strictEqual(JSON.stringify(posted).includes('why is this worded'), false);

    await p.click('#tutorUndo');
    await p.waitForFunction(() => document.getElementById('tutorReport').hidden);
    const removed = p._flagPosts.find(row => row.url.includes('tutor_flag_revise') && row.body && row.body.includes('"op":"delete"'));
    assert.ok(removed && removed.body.includes('cs-intro-r1-q1'), removed && removed.body);
    assert.strictEqual(removed.body.includes('"install"'), false);
    assert.ok(removed.body.includes('"token"'));
    assert.ok(removed.body.includes('"session_id"'));

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const side = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return calc.left - tutor.right;
    });
    assert.ok(Math.abs(side) < 3, 'tutor sits beside the calculator, gap ' + side);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#tutorPanel', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#calcPanel', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#quiz', el => el.classList.contains('open')), true);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#calcPanel', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#quiz', el => el.classList.contains('open')), true);

    await p.setViewport({ width: 390, height: 700 });
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const mobile = await p.evaluate(() => {
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const buttons = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const box = document.getElementById(id).getBoundingClientRect();
        return { right: box.right, left: box.left, height: box.height };
      });
      const sheet = document.getElementById('tutorPanel').getBoundingClientRect();
      return { quizLeft: quiz.left, quizRight: quiz.right, buttons: buttons, sheetTop: sheet.top, sheetLeft: sheet.left, inner: window.innerHeight };
    });
    mobile.buttons.forEach(button => {
      assert.ok(button.left >= mobile.quizLeft - 1 && button.right <= mobile.quizRight + 1);
    });
    assert.ok(mobile.sheetTop > 80, 'mobile tutor is a bottom sheet, top ' + mobile.sheetTop);
    assert.ok(mobile.sheetLeft < 8);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const stacked = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return { tutorBottom: tutor.bottom, calcTop: calc.top, calcHeight: calc.height, tutorHeight: tutor.height };
    });
    assert.ok(stacked.calcHeight > 80 && stacked.tutorHeight > 80, JSON.stringify(stacked));
    assert.ok(stacked.tutorBottom <= stacked.calcTop + 2, JSON.stringify(stacked));
    await p._ctx.close();
  });

  await test('a scored mastery round asks the tutor for hints only', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(T({ 'cs-intro': { tier: 1, lastPracticed: now, history: [{ t: now, round: 1, correct: 3, total: 3, passed: true }] } }), { session });
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#qPrompt');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorHintMode');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$eval('#tutorHintMode', el => el.textContent), 'Hints only on this mastery round.');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'Check the sign of the term.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'what is the answer');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.some(row => String(row.url).includes('/functions/v1/tutor-proxy')));
    const body = await p.evaluate(() => window.__tutorCalls.find(row => String(row.url).includes('/functions/v1/tutor-proxy')).body);
    assert.strictEqual(body.hintOnly, true);
    assert.ok(body.note.includes('mode: mastery, hints only'), body.note);
    assert.ok(body.note.includes('skill: Common-source amplifier'), body.note);
    await p._ctx.close();
  });

  await test('a signed-in student creates and revokes an outside-agent login code, and the sidebar has no allow switch', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com', created_at: '2024-05-02T00:00:00.000Z' }
    };
    const p = await newPage(null, { session, profileMode: 'ready' });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText, #tutorLeaveRouter'), null);
    assert.strictEqual(await p.$('#tutorAllowRow, #tutorAllowAgent, #tutorStopAgent, #tutorMemory, #tutorMemoryClear'), null);
    assert.strictEqual(await p.$eval('#tutorPanel', el => /OpenRouter|paste this skill|bring your own agent|What the tutor remembers/i.test(el.textContent)), false);
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    await openOwnProfile(p);
    await p.waitForSelector('#agentCodeCreate');
    assert.match(await p.$eval('#agentCodeNote', el => el.textContent), /progress and learning goals/i);
    await p.click('#agentCodeCreate');
    await p.waitForFunction(() => {
      const el = document.getElementById('agentCodeValue');
      return el && /^ginkgo_[A-Za-z0-9_-]{43}$/.test(el.textContent || '');
    });
    const raw = await p.$eval('#agentCodeValue', el => el.textContent);
    assert.match(raw, /^ginkgo_[A-Za-z0-9_-]{43}$/);
    const posts = p._agentCodeCalls.filter(call => call.method === 'POST');
    assert.strictEqual(posts.length, 1);
    const stored = JSON.parse(posts[0].body);
    assert.strictEqual(stored.user_id, session.user.id);
    assert.match(stored.code_hash, /^[0-9a-f]{64}$/);
    assert.strictEqual(JSON.stringify(stored).includes(raw), false);
    assert.strictEqual(await p.$eval('#agentCodeRevoke', el => el.hidden), false);
    await p.click('#agentCodeRevoke');
    await p.waitForFunction(() => {
      const value = document.getElementById('agentCodeValue');
      return value && value.textContent === '';
    });
    const patches = p._agentCodeCalls.filter(call => call.method === 'PATCH');
    assert.strictEqual(patches.length, 1);
    assert.ok(JSON.parse(patches[0].body).revoked_at);
    assert.strictEqual(patches[0].body.includes(raw), false);
    assert.strictEqual(await p.$eval('#agentCodeRevoke', el => el.hidden), true);
    await p._ctx.close();

    const guest = await newPage();
    await guest.click('#tutorDashBtn');
    await guest.waitForSelector('#tutorSignIn');
    assert.strictEqual(await guest.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText'), null);
    assert.strictEqual(await guest.$eval('#tutorSend', el => el.disabled), true);
    await guest.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url) => {
        window.__tutorCalls.push(String(url));
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    });
    await guest.type('#tutorInput', 'hello');
    await sleep(200);
    assert.strictEqual(await guest.evaluate(() => window.__tutorCalls.length), 0);
    await guest._ctx.close();
  });


  await test('the dashboard Tutor button opens the discussion tree', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    const place = await p.evaluate(() => {
      const auth = document.getElementById('authUI').getBoundingClientRect();
      const btn = document.getElementById('tutorDashBtn').getBoundingClientRect();
      return {
        label: document.getElementById('tutorDashBtn').textContent.trim(),
        authRight: auth.right,
        btnLeft: btn.left,
        authTop: auth.top,
        btnTop: btn.top
      };
    });
    assert.strictEqual(place.label, 'Tutor');
    assert.ok(place.btnLeft >= place.authRight - 2, JSON.stringify(place));
    assert.ok(Math.abs(place.btnTop - place.authTop) < 28, JSON.stringify(place));
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const layers = await p.evaluate(() => {
      const z = sel => Number(getComputedStyle(document.querySelector(sel)).zIndex);
      return { header: z('header'), strip: document.getElementById('strip'), tutor: z('#tutorPanel') };
    });
    assert.ok(layers.header > layers.tutor, JSON.stringify(layers));
    assert.strictEqual(layers.strip, null);
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    assert.strictEqual(await p.$eval('#tutorTreeLabel', el => el.textContent), 'Discussion Tree');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText, #tutorLeaveRouter, #tutorAllowRow, #tutorMemory'), null);
    await p.waitForSelector('#tutorReady');
    const stack = await p.evaluate(() => {
      const tree = document.getElementById('tutorTree').getBoundingClientRect();
      const log = document.getElementById('tutorLog').getBoundingClientRect();
      const input = document.getElementById('tutorInput').getBoundingClientRect();
      return { treeBottom: tree.bottom, logTop: log.top, logHeight: log.height, inputTop: input.top, logBottom: log.bottom };
    });
    assert.ok(stack.treeBottom <= stack.logTop + 2, JSON.stringify(stack));
    assert.ok(stack.logHeight >= 180, JSON.stringify(stack));
    assert.ok(stack.inputTop >= stack.logBottom - 2, JSON.stringify(stack));
    await p.evaluate(() => {
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__held = 0;
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        window.__held += 1;
        if (window.__held === 1) await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'Follow the branch.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'first question');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const node = document.querySelector('#tutorTree .disc-node.student.leaf');
      if (!node) return false;
      const style = getComputedStyle(node);
      return style.backgroundColor === 'rgb(229, 72, 77)' || style.backgroundImage.includes('229, 72, 77');
    });
    assert.ok((await p.$eval('#tutorLog', el => el.textContent)).includes('first question'));
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('Follow the branch.'));
    const colors = await p.evaluate(() => {
      const student = document.querySelector('#tutorTree .disc-node.student');
      const tutor = document.querySelector('#tutorTree .disc-node.tutor.sel');
      const tutorStyle = getComputedStyle(tutor);
      return {
        studentLeaf: student.classList.contains('leaf'),
        studentBorder: getComputedStyle(student).borderTopColor,
        studentBg: getComputedStyle(student).backgroundColor,
        tutorBorder: tutorStyle.borderTopColor,
        tutorImage: tutorStyle.backgroundImage
      };
    });
    assert.strictEqual(colors.studentLeaf, false);
    assert.strictEqual(colors.studentBorder, 'rgb(47, 123, 255)');
    assert.strictEqual(colors.studentBg, 'rgb(255, 255, 255)');
    assert.strictEqual(colors.tutorBorder, 'rgb(23, 138, 82)');
    assert.ok(colors.tutorImage.includes('gradient'), colors.tutorImage);
    await p.click('#tutorTree .disc-node.student');
    await p.type('#tutorInput', 'second question');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length === 2);
    const branched = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const first = tree.nodes.filter(node => node.text === 'first question')[0];
      const second = tree.nodes.filter(node => node.text === 'second question')[0];
      return { parent: second.parentId, first: first.id, selected: tree.selectedId };
    });
    assert.strictEqual(branched.parent, branched.first);
    const secondCall = await p.evaluate(() => window.__tutorCalls.filter(row => String(row.url).includes('/functions/v1/tutor-proxy'))[1].body);
    assert.deepStrictEqual(secondCall.history.map(row => row.content), ['first question']);
    await p.click('#tutorTree .disc-node.sel');
    await p.type('#tutorInput', 'keep going');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length === 3);
    const continued = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const kept = tree.nodes.filter(node => node.text === 'keep going')[0];
      const tutors = tree.nodes.filter(node => node.role === 'tutor' && node.text === 'Follow the branch.');
      return { parent: kept.parentId, tip: tutors[1].id, kept: kept.id, replyParent: tutors[2].parentId };
    });
    assert.strictEqual(continued.parent, continued.tip);
    assert.strictEqual(continued.replyParent, continued.kept);
    const shot = await p.evaluate(() => {
      const rect = document.getElementById('tutorPanel').getBoundingClientRect();
      const x = Math.max(0, rect.x);
      const y = Math.max(0, rect.y);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, Math.ceil(rect.width))),
        height: Math.max(1, Math.min(window.innerHeight - y, Math.ceil(rect.height)))
      };
    });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-discussion-tree.png', clip: shot });
    const stored = await p.evaluate(() => {
      function dump(storage) {
        const parts = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          parts.push(key + '=' + storage.getItem(key));
        }
        return parts.join('\n');
      }
      return dump(localStorage) + '\n' + dump(sessionStorage);
    });
    assert.strictEqual(stored.includes('sk-or-v1-test-key'), false);
    assert.ok(stored.includes('Follow the branch.'));
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node').length >= 4);
    assert.ok((await p.$eval('#tutorLog', el => el.textContent)).includes('keep going') || (await p.$eval('#tutorLog', el => el.textContent)).includes('Follow the branch.'));
    await p.click('#tutorClose');
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#tutorBtn');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorLeaveRouter, #tutorBringAgent, #tutorSkillText'), null);
    const same = await p.evaluate(() => document.querySelectorAll('#tutorPanel').length);
    assert.strictEqual(same, 1);
    const quizLayers = await p.evaluate(() => {
      const z = sel => Number(getComputedStyle(document.querySelector(sel)).zIndex);
      return { header: z('header'), quiz: z('#quiz'), tutor: z('#tutorPanel') };
    });
    assert.ok(quizLayers.quiz > quizLayers.header, JSON.stringify(quizLayers));
    assert.ok(quizLayers.tutor > quizLayers.quiz, JSON.stringify(quizLayers));
    await p._ctx.close();
  });

  await test('a selected discussion node scrolls into view', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const nodes = [{ id: 'n1', role: 'student', text: 'root', parentId: null, created: 1 }];
      for (let i = 2; i <= 14; i++) {
        nodes.push({ id: 'n' + i, role: i % 2 ? 'student' : 'tutor', text: 'branch ' + i, parentId: 'n1', created: i });
      }
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({ seq: 14, nodes: nodes, selectedId: 'n14', branchTipId: 'n14' }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');
    const vis = await p.evaluate(() => {
      const host = document.getElementById('tutorTree');
      const node = host.querySelector('.disc-node.sel');
      const hostRect = host.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      return {
        insideX: nodeRect.left >= hostRect.left - 1 && nodeRect.right <= hostRect.right + 1,
        insideY: nodeRect.top >= hostRect.top - 1 && nodeRect.bottom <= hostRect.bottom + 1,
        scrollLeft: host.scrollLeft
      };
    });
    assert.ok(vis.insideX && vis.insideY, JSON.stringify(vis));
    assert.ok(vis.scrollLeft > 0, JSON.stringify(vis));
    await p._ctx.close();
  });

  await test('clear tree asks first and then removes the discussion on this device', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'root question', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'upward reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    const orient = await p.evaluate(() => {
      const student = document.querySelector('#tutorTree .disc-node.student').getBoundingClientRect();
      const tutor = document.querySelector('#tutorTree .disc-node.tutor').getBoundingClientRect();
      return tutor.top < student.top;
    });
    assert.strictEqual(orient, true);
    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearConfirm:not([hidden])');
    assert.ok(await p.$('#tutorTree .disc-node.tutor'));
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1')).nodes.length);
    assert.strictEqual(kept, 2);
    await p.click('#tutorClearTreeCancel');
    await p.waitForSelector('#tutorClearTree:not([hidden])');
    assert.ok(await p.$('#tutorTree .disc-node.tutor'));
    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearTreeYes');
    await p.click('#tutorClearTreeYes');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.length === 0 && !document.querySelector('#tutorTree .disc-node');
    });
    assert.strictEqual(await p.$('#tutorMemory, #tutorAllowRow'), null);
    await p._ctx.close();
  });

  await test('a response-tree node shows only its own message', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage({ version: 1, skills: {}, nightMode: 'light' }, { session, viewport: { width: 1280, height: 800 } });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 8,
        nodes: [
          { id: 'n1', role: 'student', text: 'root ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'root reply', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'student', text: 'mid ask', parentId: 'n2', created: 3 },
          { id: 'n4', role: 'tutor', text: 'See \\(a^2\\).', parentId: 'n3', created: 4 },
          { id: 'n5', role: 'student', text: 'leaf ask', parentId: 'n4', created: 5 },
          { id: 'n6', role: 'tutor', text: 'leaf reply', parentId: 'n5', created: 6 },
          { id: 'n7', role: 'student', text: 'other ask', parentId: 'n2', created: 7 },
          { id: 'n8', role: 'tutor', text: 'other reply', parentId: 'n7', created: 8 }
        ],
        selectedId: 'n6',
        branchTipId: 'n6'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');

    async function shown(page) {
      return page.evaluate(() => {
        const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => ({
          who: el.querySelector('.tutor-who').textContent,
          text: el.querySelector('.tutor-msg').textContent,
          katex: el.querySelectorAll('.katex').length
        }));
        const sel = document.querySelector('#tutorTree .disc-node.sel');
        return {
          bubbles: bubbles,
          log: document.getElementById('tutorLog').textContent,
          selected: sel ? sel.getAttribute('data-id') : '',
          panels: document.querySelectorAll('#tutorPanel').length
        };
      });
    }
    function oneOnly(view, who, text, katex) {
      assert.strictEqual(view.bubbles.length, 1, JSON.stringify(view.bubbles));
      assert.strictEqual(view.bubbles[0].who, who);
      assert.ok(view.bubbles[0].text.includes(text), view.bubbles[0].text);
      assert.ok(view.bubbles[0].katex >= (katex || 0), JSON.stringify(view.bubbles[0]));
    }

    const leaf = await shown(p);
    oneOnly(leaf, 'Professor Ginkgo', 'leaf reply', 0);
    assert.strictEqual(leaf.selected, 'n6');
    assert.ok(!leaf.log.includes('root ask') && !leaf.log.includes('mid ask') && !leaf.log.includes('other ask') && !leaf.log.includes('leaf ask'), leaf.log);

    const still = await p.evaluate(() => {
      window.__keyHits = 0;
      document.addEventListener('keydown', () => { window.__keyHits += 1; }, true);
      const world = document.getElementById('world');
      const treeView = document.getElementById('treeView');
      return {
        transform: world ? world.style.transform : '',
        drag: treeView ? treeView.classList.contains('drag') : false
      };
    });
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const afterClick = await p.evaluate(() => ({
      transform: (document.getElementById('world') || { style: {} }).style.transform || '',
      drag: document.getElementById('treeView') ? document.getElementById('treeView').classList.contains('drag') : false,
      keys: window.__keyHits,
      pressed: document.querySelector('#tutorTree .disc-node[data-id="n1"]').getAttribute('aria-pressed')
    }));
    assert.strictEqual(afterClick.keys, 0);
    assert.strictEqual(afterClick.drag, false);
    assert.strictEqual(afterClick.transform, still.transform);
    assert.strictEqual(afterClick.pressed, 'true');
    const root = await shown(p);
    oneOnly(root, 'You', 'root ask', 0);
    assert.strictEqual(root.selected, 'n1');
    assert.ok(!root.log.includes('mid ask') && !root.log.includes('leaf ask') && !root.log.includes('other ask') && !root.log.includes('root reply'), root.log);
    assert.strictEqual(root.bubbles[0].katex, 0);

    await p.click('#tutorTree .disc-node[data-id="n3"]');
    const mid = await shown(p);
    oneOnly(mid, 'You', 'mid ask', 0);
    assert.strictEqual(mid.selected, 'n3');
    assert.ok(!mid.log.includes('root ask') && !mid.log.includes('leaf ask') && !mid.log.includes('other ask') && !mid.log.includes('See'), mid.log);
    await p.click('#tutorTree .disc-node[data-id="n4"]');
    const midReply = await shown(p);
    oneOnly(midReply, 'Professor Ginkgo', 'See', 1);
    assert.strictEqual(midReply.selected, 'n4');
    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await sleep(200);
    const phone = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel');
      const box = panel.getBoundingClientRect();
      const offenders = [];
      panel.querySelectorAll('#tutorLog, .tutor-bubble, .tutor-msg').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2) return;
        if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(el.id || el.className);
      });
      const log = document.getElementById('tutorLog').textContent;
      return {
        offenders: offenders,
        scroll: panel.scrollWidth,
        client: panel.clientWidth,
        night: document.documentElement.classList.contains('night-ui'),
        log: log
      };
    });
    assert.deepStrictEqual(phone.offenders, [], JSON.stringify(phone));
    assert.ok(phone.scroll <= phone.client + 1, JSON.stringify(phone));
    assert.strictEqual(phone.night, true);
    assert.ok(phone.log.includes('See') && !phone.log.includes('root ask') && !phone.log.includes('leaf ask') && !phone.log.includes('mid ask'), phone.log);
    const messageVisible = await p.evaluate(() => {
      const body = document.querySelector('#tutorPanel .tutor-body').getBoundingClientRect();
      return [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(bubble => {
        const r = bubble.getBoundingClientRect();
        return {
          ok: r.top >= body.top - 1 && r.bottom <= body.bottom + 1 && r.height > 8,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          bodyTop: Math.round(body.top),
          bodyBottom: Math.round(body.bottom)
        };
      });
    });
    assert.deepStrictEqual(messageVisible.map(row => row.ok), [true], JSON.stringify(messageVisible));
    await p.evaluate(() => document.documentElement.classList.remove('night-ui'));
    await p.setViewport({ width: 1280, height: 800 });

    await p.click('#tutorTree .disc-node[data-id="n8"]');
    const other = await shown(p);
    oneOnly(other, 'Professor Ginkgo', 'other reply', 0);
    assert.ok(!other.log.includes('mid ask') && !other.log.includes('root ask') && !other.log.includes('leaf ask') && !other.log.includes('other ask'), other.log);
    assert.strictEqual(other.bubbles[0].katex, 0);
    await p.click('#tutorTree .disc-node[data-id="n6"]');
    const back = await shown(p);
    oneOnly(back, 'Professor Ginkgo', 'leaf reply', 0);
    assert.ok(!back.log.includes('other ask') && !back.log.includes('mid ask'), back.log);

    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        return new Response(JSON.stringify({ ok: true, reply: 'fresh reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'new ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('fresh reply'));
    const history = await p.evaluate(() => window.__tutorCalls[0].body.history.map(row => row.content));
    assert.deepStrictEqual(history, ['root ask', 'root reply', 'mid ask', 'See \\(a^2\\).', 'leaf ask', 'leaf reply']);
    const fresh = await shown(p);
    oneOnly(fresh, 'Professor Ginkgo', 'fresh reply', 0);
    assert.ok(!fresh.log.includes('root ask') && !fresh.log.includes('leaf ask') && !fresh.log.includes('mid ask') && !fresh.log.includes('new ask'), fresh.log);

    await p.evaluate(() => {
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'late reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'late ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.length === 2);
    const second = await p.evaluate(() => window.__tutorCalls[1].body.history.map(row => row.content));
    assert.ok(second.indexOf('root ask') === 0 && second.indexOf('new ask') > 0 && second.indexOf('fresh reply') > 0, second.join(' | '));
    assert.strictEqual(second.length, 8);
    await p.click('#tutorTree .disc-node[data-id="n4"]');
    await p.click('#tutorClose');
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) #tutorLog');
    const rerender = await shown(p);
    oneOnly(rerender, 'Professor Ginkgo', 'See', 1);
    assert.strictEqual(rerender.selected, 'n4');
    assert.strictEqual(rerender.panels, 1);
    assert.ok(!rerender.log.includes('late ask') && !rerender.log.includes('fresh reply') && !rerender.log.includes('root ask'), rerender.log);
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.some(node => node.text === 'late reply');
    });
    const landed = await shown(p);
    oneOnly(landed, 'Professor Ginkgo', 'See', 1);
    assert.strictEqual(landed.selected, 'n4');
    assert.ok(!landed.log.includes('late ask') && !landed.log.includes('late reply') && !landed.log.includes('new ask'), landed.log);

    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');
    const reloaded = await shown(p);
    oneOnly(reloaded, 'Professor Ginkgo', 'See', 1);
    assert.strictEqual(reloaded.selected, 'n4');
    assert.strictEqual(reloaded.panels, 1);
    assert.ok(!reloaded.log.includes('late ask') && !reloaded.log.includes('leaf ask') && !reloaded.log.includes('root ask'), reloaded.log);
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const once = await shown(p);
    oneOnly(once, 'You', 'root ask', 0);
    assert.strictEqual(once.selected, 'n1');
    await p._ctx.close();
  });

  await test('discussion nodes alternate white learner and green tutor messages', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 4,
        nodes: [
          { id: 'n1', role: 'student', text: 'first ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'first reply', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'student', text: 'second ask', parentId: 'n2', created: 3 },
          { id: 'n4', role: 'tutor', text: 'second reply', parentId: 'n3', created: 4 }
        ],
        selectedId: 'n4',
        branchTipId: 'n4'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.tutor.sel');
    const colors = await p.evaluate(() => {
      return [...document.querySelectorAll('#tutorTree .disc-node')].map(node => {
        const style = getComputedStyle(node);
        return {
          id: node.getAttribute('data-id'),
          role: node.getAttribute('data-role'),
          bg: style.backgroundColor,
          border: style.borderTopColor,
          top: Math.round(node.getBoundingClientRect().top)
        };
      }).sort((a, b) => a.top - b.top);
    });
    assert.deepStrictEqual(colors.map(row => row.role), ['tutor', 'student', 'tutor', 'student']);
    assert.strictEqual(colors[0].border, 'rgb(23, 138, 82)');
    assert.strictEqual(colors[1].bg, 'rgb(255, 255, 255)');
    assert.strictEqual(colors[2].border, 'rgb(23, 138, 82)');
    assert.strictEqual(colors[3].bg, 'rgb(255, 255, 255)');
    assert.ok(colors[0].top < colors[3].top, JSON.stringify(colors));
    await p._ctx.close();
  });

  await test('branching from a tutor node adds a learner child and a tutor grandchild', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 4,
        nodes: [
          { id: 'n1', role: 'student', text: 'root ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'root reply', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'student', text: 'kept ask', parentId: 'n2', created: 3 },
          { id: 'n4', role: 'tutor', text: 'kept reply', parentId: 'n3', created: 4 }
        ],
        selectedId: 'n2',
        branchTipId: 'n4'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push(body);
        return new Response(JSON.stringify({ ok: true, reply: 'branch reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node[data-id="n2"].sel');
    const before = await p.evaluate(() => document.getElementById('tutorLog').textContent);
    assert.ok(before.includes('root reply') && !before.includes('root ask') && !before.includes('kept ask'), before);
    await p.type('#tutorInput', 'different follow-up');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('branch reply'));
    const branched = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const ask = tree.nodes.filter(node => node.text === 'different follow-up')[0];
      const reply = tree.nodes.filter(node => node.text === 'branch reply')[0];
      const kept = tree.nodes.filter(node => node.text === 'kept ask')[0];
      return {
        askParent: ask.parentId,
        replyParent: reply.parentId,
        askId: ask.id,
        keptParent: kept.parentId,
        history: window.__tutorCalls[0].history.map(row => row.content),
        selected: tree.selectedId,
        replyId: reply.id,
        bubbles: document.querySelectorAll('#tutorLog .tutor-bubble').length,
        log: document.getElementById('tutorLog').textContent
      };
    });
    assert.strictEqual(branched.askParent, 'n2');
    assert.strictEqual(branched.replyParent, branched.askId);
    assert.strictEqual(branched.keptParent, 'n2');
    assert.deepStrictEqual(branched.history, ['root ask', 'root reply']);
    assert.strictEqual(branched.selected, branched.replyId);
    assert.strictEqual(branched.bubbles, 1);
    assert.ok(branched.log.includes('branch reply') && !branched.log.includes('different follow-up'), branched.log);
    await p._ctx.close();
  });

  await test('pruneDiscussion protects the selected node and its ancestry', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      const nodes = [{ id: 'n1', role: 'student', text: 'keep root', parentId: null, created: 1 }];
      nodes.push({ id: 'n2', role: 'tutor', text: 'keep reply', parentId: 'n1', created: 2 });
      nodes.push({ id: 'n3', role: 'student', text: 'view ask', parentId: 'n2', created: 3 });
      for (let i = 4; i <= 80; i++) {
        nodes.push({
          id: 'n' + i,
          role: i % 2 ? 'student' : 'tutor',
          text: 'spare ' + i,
          parentId: 'n1',
          created: i
        });
      }
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 80,
        nodes: nodes,
        selectedId: 'n3',
        branchTipId: 'n3'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'after prune' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node[data-id="n3"].sel');
    await p.type('#tutorInput', 'new tip');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.some(node => node.text === 'after prune');
    });
    const kept = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const texts = tree.nodes.map(node => node.text);
      return {
        count: tree.nodes.length,
        root: texts.includes('keep root'),
        reply: texts.includes('keep reply'),
        view: texts.includes('view ask'),
        added: texts.includes('new tip'),
        replyLanded: texts.includes('after prune')
      };
    });
    assert.ok(kept.count <= 80, JSON.stringify(kept));
    assert.strictEqual(kept.root, true);
    assert.strictEqual(kept.reply, true);
    assert.strictEqual(kept.view, true);
    assert.strictEqual(kept.added, true);
    assert.strictEqual(kept.replyLanded, true);
    await p._ctx.close();
  });

  await test('a legacy pair-shaped discussion migrates without losing messages or ancestry', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 3,
        nodes: [
          { id: 'n1', ask: 'legacy root ask', reply: 'legacy root reply', parentId: null, created: 1 },
          { id: 'n2', ask: 'legacy branch ask', reply: 'legacy branch reply', parentId: 'n1', created: 2 },
          { id: 'n3', student: 'legacy other ask', tutor: 'legacy other reply', parentId: 'n1', created: 3 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node');
    const migrated = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const byText = Object.fromEntries(tree.nodes.map(node => [node.text, node]));
      return {
        count: tree.nodes.length,
        texts: tree.nodes.map(node => node.text).sort(),
        rootParent: byText['legacy root ask'].parentId,
        rootReplyParent: byText['legacy root reply'].parentId,
        rootReplyId: byText['legacy root reply'].id,
        branchParent: byText['legacy branch ask'].parentId,
        branchReplyParent: byText['legacy branch reply'].parentId,
        otherParent: byText['legacy other ask'].parentId,
        otherReplyParent: byText['legacy other reply'].parentId,
        selected: tree.selectedId,
        branchReplyId: byText['legacy branch reply'].id,
        log: document.getElementById('tutorLog').textContent,
        nodes: document.querySelectorAll('#tutorTree .disc-node').length
      };
    });
    assert.strictEqual(migrated.count, 6);
    assert.deepStrictEqual(migrated.texts, [
      'legacy branch ask',
      'legacy branch reply',
      'legacy other ask',
      'legacy other reply',
      'legacy root ask',
      'legacy root reply'
    ]);
    assert.strictEqual(migrated.rootParent, null);
    assert.strictEqual(migrated.rootReplyParent, 'n1');
    assert.strictEqual(migrated.branchParent, migrated.rootReplyId);
    assert.ok(migrated.branchReplyParent);
    assert.strictEqual(migrated.otherParent, migrated.rootReplyId);
    assert.ok(migrated.otherReplyParent);
    assert.strictEqual(migrated.selected, migrated.branchReplyId);
    assert.strictEqual(migrated.nodes, 6);
    assert.ok(migrated.log.includes('legacy branch reply') && !migrated.log.includes('legacy branch ask'), migrated.log);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node');
    const again = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1')).nodes.length);
    assert.strictEqual(again, 6);
    await p._ctx.close();
  });

  await test('discussion tree survives reload and a second tab does not drop newer messages', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'reload ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'reload reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2',
        savedAt: 10
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node[data-id="n2"].sel');
    assert.ok((await p.$eval('#tutorLog', el => el.textContent)).includes('reload reply'));
    await p.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      stored.nodes.push({
        id: 'n3',
        role: 'student',
        text: 'other tab ask',
        parentId: 'n2',
        created: 3
      });
      stored.seq = 3;
      stored.branchTipId = 'n3';
      stored.savedAt = Date.now() + 50;
      const raw = JSON.stringify(stored);
      localStorage.setItem('skilltree.tutor.tree.v1', raw);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.tutor.tree.v1', newValue: raw }));
    });
    await p.waitForSelector('#tutorTree .disc-node[data-id="n3"]');
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'merged reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'this tab ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.some(node => node.text === 'merged reply');
    });
    const merged = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      return {
        other: tree.nodes.some(node => node.text === 'other tab ask'),
        mine: tree.nodes.some(node => node.text === 'this tab ask'),
        reply: tree.nodes.some(node => node.text === 'merged reply'),
        reloadAsk: tree.nodes.some(node => node.text === 'reload ask')
      };
    });
    assert.strictEqual(merged.other, true);
    assert.strictEqual(merged.mine, true);
    assert.strictEqual(merged.reply, true);
    assert.strictEqual(merged.reloadAsk, true);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node');
    const afterReload = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1')).nodes.map(node => node.text));
    assert.ok(afterReload.includes('other tab ask') && afterReload.includes('this tab ask') && afterReload.includes('merged reply'), afterReload.join(' | '));
    await p._ctx.close();
  });

  await test('a second tab write with the same savedAt still merges', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'stamp ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'stamp reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2',
        savedAt: 50
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node[data-id="n2"]');
    await p.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      stored.nodes.push({ id: 'n3', role: 'student', text: 'same stamp ask', parentId: 'n2', created: 3 });
      stored.seq = 3;
      stored.savedAt = stored.savedAt;
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify(stored));
    });
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1')).nodes.map(node => node.text));
    assert.ok(kept.includes('same stamp ask') && kept.includes('stamp ask'), kept.join(' | '));
    await p._ctx.close();
  });

  await test('a late reply does not restore a tree cleared in another tab', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    await p.evaluate(() => {
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'should not land' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'clear me');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('clear me'));
    await p.evaluate(() => {
      const raw = JSON.stringify({ seq: 0, nodes: [], selectedId: null, branchTipId: null, savedAt: Date.now() + 20 });
      localStorage.setItem('skilltree.tutor.tree.v1', raw);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.tutor.tree.v1', newValue: raw }));
    });
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      return raw.nodes.length === 0;
    });
    await p.evaluate(() => window.__tutorRelease());
    await sleep(300);
    const after = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}'));
    assert.strictEqual(after.nodes.length, 0, JSON.stringify(after.nodes));
    assert.strictEqual(await p.$('#tutorTree .disc-node'), null);
    await p._ctx.close();
  });

  await test('a deselected pending reply still appears', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'arrived reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'pending ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const log = document.getElementById('tutorLog');
      const sel = document.querySelector('#tutorTree .disc-node.sel');
      return log && log.textContent.includes('pending ask') && sel && sel.getAttribute('data-role') === 'student';
    });
    await p.type('#tutorInput', 'second call');
    await p.click('#tutorSend');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls.length), 1);
    await p.click('#tutorTree .disc-node.sel');
    const cleared = await p.evaluate(() => ({
      selected: document.querySelector('#tutorTree .disc-node.sel'),
      empty: document.getElementById('tutorLog').classList.contains('empty'),
      log: document.getElementById('tutorLog').textContent
    }));
    assert.strictEqual(cleared.selected, null);
    assert.strictEqual(cleared.empty, true);
    assert.ok(!cleared.log.includes('pending ask'), cleared.log);
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('arrived reply'));
    const landed = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => el.querySelector('.tutor-msg').textContent);
      const sel = document.querySelector('#tutorTree .disc-node.sel');
      return {
        bubbles: bubbles,
        role: sel ? sel.getAttribute('data-role') : '',
        panels: document.querySelectorAll('#tutorPanel').length
      };
    });
    assert.strictEqual(landed.bubbles.length, 1);
    assert.ok(landed.bubbles[0].includes('arrived reply'), landed.bubbles[0]);
    assert.ok(!landed.bubbles[0].includes('pending ask'), landed.bubbles[0]);
    assert.strictEqual(landed.role, 'tutor');
    assert.strictEqual(landed.panels, 1);
    await p._ctx.close();
  });
}

async function composer(ctx) {
  const {
    fs,
    path,
    assert,
    results,
    sleep,
    waitForAppReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('tutor textarea grows upward and resets on send', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      window.__tutorCalls = 0;
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        window.__tutorCalls += 1;
        return new Response(JSON.stringify({ ok: true, reply: 'Noted.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$eval('#tutorInput', el => el.tagName), 'TEXTAREA');
    const one = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    await p.focus('#tutorInput');
    await p.keyboard.type('alpha');
    await p.keyboard.down('Shift');
    await p.keyboard.press('Enter');
    await p.keyboard.up('Shift');
    await p.keyboard.type('beta');
    const grown = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const log = document.getElementById('tutorLog');
      return {
        h: input.getBoundingClientRect().height,
        value: input.value,
        calls: window.__tutorCalls,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        logBottom: log.getBoundingClientRect().bottom,
        inputTop: input.getBoundingClientRect().top
      };
    });
    assert(grown.h > one + 8, 'two lines grow the field ' + grown.h + ' vs ' + one);
    assert(grown.scroll <= grown.client + 1, 'two lines stay fully visible ' + JSON.stringify(grown));
    assert(grown.value.indexOf('\n') >= 0, 'Shift+Enter inserts a newline');
    assert.strictEqual(grown.calls, 0, 'Shift+Enter does not send');
    assert(grown.logBottom <= grown.inputTop + 2, 'the message stays above the input');
    for (let i = 0; i < 8; i++) {
      await p.keyboard.down('Shift');
      await p.keyboard.press('Enter');
      await p.keyboard.up('Shift');
      await p.keyboard.type('line ' + i);
    }
    const capped = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const panel = document.getElementById('tutorPanel');
      const send = document.getElementById('tutorSend').getBoundingClientRect();
      const box = input.getBoundingClientRect();
      return {
        h: box.height,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        overflow: getComputedStyle(input).overflowY,
        portion: panel.clientHeight * 0.4,
        inputBottom: box.bottom,
        sendBottom: send.bottom,
        inputTop: box.top,
        sendTop: send.top
      };
    });
    assert(capped.h > grown.h, 'more lines keep growing before the cap');
    assert(capped.h <= capped.portion + 2, 'the cap stays within 40% of the panel ' + JSON.stringify(capped));
    assert(capped.scroll > capped.client + 2, 'past the cap the field scrolls inside');
    assert.strictEqual(capped.overflow, 'auto');
    assert(Math.abs(capped.inputBottom - capped.sendBottom) < 6, 'the send button stays at the bottom of the field');
    assert(capped.inputTop < capped.sendTop - 8, 'growth is upward');
    const desk = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-desktop.png', clip: desk });

    await p.setViewport({ width: 390, height: 480 });
    await p.waitForSelector('#tutorInput');
    await sleep(200);
    const phone = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const panel = document.getElementById('tutorPanel');
      const log = document.getElementById('tutorLog');
      return {
        h: input.getBoundingClientRect().height,
        portion: panel.clientHeight * 0.4,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        logTop: log.getBoundingClientRect().top,
        logBottom: log.getBoundingClientRect().bottom,
        inputTop: input.getBoundingClientRect().top,
        bodyTop: panel.querySelector('.tutor-body').getBoundingClientRect().top,
        bodyBottom: panel.querySelector('.tutor-body').getBoundingClientRect().bottom,
        panelTop: panel.getBoundingClientRect().top
      };
    });
    assert(phone.h <= phone.portion + 2, 'phone cap follows the shorter panel ' + JSON.stringify(phone));
    assert(phone.scroll > phone.client + 2, JSON.stringify(phone));
    const visibleBottom = Math.min(phone.logBottom, phone.bodyBottom);
    const visibleTop = Math.max(phone.logTop, phone.bodyTop);
    assert(phone.bodyBottom <= phone.inputTop + 4, 'the message list stays above the input ' + JSON.stringify(phone));
    assert(visibleBottom > visibleTop + 8, 'the latest message stays visible ' + JSON.stringify(phone));
    assert(visibleBottom <= phone.inputTop + 4, JSON.stringify(phone));
    assert(phone.panelTop > 40, 'the phone panel sits at the bottom of the screen');
    await p.setViewport({ width: 390, height: 844 });
    await sleep(200);
    const phoneClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-phone.png', clip: phoneClip });

    await p.setViewport({ width: 1280, height: 800 });
    await sleep(150);
    await p.focus('#tutorInput');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__tutorCalls === 1);
    const sent = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      return { value: input.value, h: input.getBoundingClientRect().height, calls: window.__tutorCalls };
    });
    assert.strictEqual(sent.value, '');
    assert(sent.h < grown.h, 'sending shrinks the field ' + sent.h);
    assert(Math.abs(sent.h - one) < 8, 'sending returns the field to one line ' + sent.h + ' vs ' + one);
    const resetClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-reset.png', clip: resetClip });
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls), 1, 'a second Enter on an empty field does not send');

    await p.focus('#tutorInput');
    await p.keyboard.type('gamma');
    await p.keyboard.down('Shift');
    await p.keyboard.press('Enter');
    await p.keyboard.up('Shift');
    await p.keyboard.type('delta');
    const again = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    assert(again > one + 8);
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const cleared = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    assert(Math.abs(cleared - one) < 8, 'clearing the draft shrinks the field');
    await p._ctx.close();
  });

  await test('auto-clear tutor tree and calculator on a new question and quiz finish', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'root question', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'upward reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'A short reply.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#tutorClose');
    await openSkill(p, 'bode');
    await p.waitForSelector('#startBtn', { timeout: 10000 });
    await p.evaluate(() => document.getElementById('startBtn').click());
    await p.waitForSelector('#qPrompt', { timeout: 10000 });
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      return raw.nodes.length === 0 && !document.querySelector('#tutorTree .disc-node');
    });

    if (!(await p.$('#tutorPanel:not([hidden])'))) await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) #tutorReady');
    await p.focus('#tutorInput');
    await p.keyboard.type('why this one');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    await p.click('#calcFn0', { clickCount: 3 });
    await p.keyboard.type('sin(x)');
    await p.click('#calcExpr0');
    await p.keyboard.type('1+1', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes0');
      return node && node.textContent.trim() === '2';
    }, { timeout: 4000 });

    async function kept() {
      return p.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
        const calc = window.__skillgrove.calculator.snapshot();
        return {
          nodes: raw.nodes.length,
          rows: calc.rows,
          exprs: calc.exprs,
          qid: document.getElementById('qPrompt').dataset.qid
        };
      });
    }
    const beforeRedraw = await kept();
    assert(beforeRedraw.nodes >= 2);
    assert.strictEqual(beforeRedraw.rows.length, 1);
    assert.ok(/sin/.test(beforeRedraw.rows[0]) && /x/.test(beforeRedraw.rows[0]), beforeRedraw.rows[0]);
    assert(beforeRedraw.exprs[0] && beforeRedraw.exprs[0].indexOf('1') >= 0, beforeRedraw.exprs.join('|'));
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await p.evaluate(() => {
      const sel = document.getElementById('nightMode');
      sel.value = 'dark';
      sel.dispatchEvent(new Event('change'));
      sel.value = 'light';
      sel.dispatchEvent(new Event('change'));
      window.__skillgrove.zoomAt(0.8, 640, 400);
    });
    await p.setViewport({ width: 1000, height: 700 });
    await sleep(80);
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tutorClose');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) .disc-node.tutor');
    const afterRedraw = await kept();
    assert.strictEqual(afterRedraw.nodes, beforeRedraw.nodes);
    assert.deepStrictEqual(afterRedraw.rows, beforeRedraw.rows);
    assert.strictEqual(afterRedraw.qid, beforeRedraw.qid);
    assert.strictEqual(afterRedraw.exprs[0], beforeRedraw.exprs[0]);

    await p.evaluate(() => {
      window.__skillgroveTutorFetch = (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Promise(resolve => {
          window.__releaseTutor = () => resolve(new Response(JSON.stringify({ ok: true, reply: 'Late reply.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('still this question');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.student').length >= 2);
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    assert(await kept().then(s => s.nodes >= beforeRedraw.nodes), 'a redraw while a reply is in flight keeps the tree');
    await p.evaluate(() => window.__releaseTutor());
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length >= 2);
    const sameQuestion = await kept();
    assert(sameQuestion.nodes > beforeRedraw.nodes, 'the reply lands when the question did not change');
    assert.deepStrictEqual(sameQuestion.rows, beforeRedraw.rows);

    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearConfirm:not([hidden])');
    await p.evaluate(() => {
      window.__releaseTutor = null;
      window.__skillgroveTutorFetch = (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Promise(resolve => {
          window.__releaseTutor = () => resolve(new Response(JSON.stringify({ ok: true, reply: 'After the turn.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('about to advance');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => (document.getElementById('tutorInput').value || '') === '');
    const during = await kept();
    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    const stillThere = await kept();
    assert.strictEqual(stillThere.qid, during.qid);
    assert(stillThere.nodes >= during.nodes);
    assert.deepStrictEqual(stillThere.rows, beforeRedraw.rows, 'answering the same question keeps the calculator');
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForFunction(() => {
      const calc = window.__skillgrove.calculator.snapshot();
      const qid = document.getElementById('qPrompt').dataset.qid;
      return qid && qid !== window.__prevQ && calc.rows.length === 1 && calc.rows[0] === '' && calc.exprs.length === 1 && calc.exprs[0] === '' && calc.viewPinned === false;
    });
    const deferred = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      return { nodes: raw.nodes.length, open: window.__skillgrove.calculator.snapshot().open };
    });
    assert(deferred.nodes > 0, 'the tree waits until the reply finishes');
    assert.strictEqual(deferred.open, true, 'reset leaves the calculator open or closed as it was');
    await p.evaluate(() => window.__releaseTutor());
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const box = document.getElementById('tutorClearConfirm');
      return raw.nodes.length === 0 && !document.querySelector('#tutorTree .disc-node') && box && box.hidden;
    });

    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForFunction(() => {
      const qn = document.querySelector('.qn');
      return qn && /Question 3 of/.test(qn.textContent);
    });
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'Last question reply.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('on the last one');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#calcFn0', { clickCount: 3 });
    await p.keyboard.type('x^2');
    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    assert(/See results/.test(await p.$eval('#nextBtn', el => el.textContent)));
    const lastKept = await kept();
    assert(lastKept.nodes > 0);
    assert.strictEqual(lastKept.rows.length, 1);
    assert.ok(/x\^\{?2\}?/.test(lastKept.rows[0]), lastKept.rows[0]);
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForSelector('#score');
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const calc = window.__skillgrove.calculator.snapshot();
      return raw.nodes.length === 0 && calc.rows.length === 1 && calc.rows[0] === '' && calc.exprs[0] === '';
    });
    await p.evaluate(() => {
      window.ElytraTutor.clearDiscussion();
      window.ElytraTutor.clearDiscussion();
      window.__skillgrove.calculator.reset();
      window.__skillgrove.calculator.reset();
    });
    const twice = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const calc = window.__skillgrove.calculator.snapshot();
      return { nodes: raw.nodes.length, rows: calc.rows, exprs: calc.exprs, pinned: calc.viewPinned, armed: !document.getElementById('tutorClearConfirm').hidden };
    });
    assert.strictEqual(twice.nodes, 0);
    assert.deepStrictEqual(twice.rows, ['']);
    assert.deepStrictEqual(twice.exprs, ['']);
    assert.strictEqual(twice.pinned, false);
    assert.strictEqual(twice.armed, false);
    await p._ctx.close();
  });
}

async function latex(ctx) {
  const {
    fs,
    path,
    assert,
    sleep,
    waitForAppReady,
    newPage,
    test,
  } = ctx;
  await test('tutor latex renders in both bubbles and the equation picker inserts', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage({ version: 1, skills: {}, nightMode: 'light' }, { session, viewport: { width: 1280, height: 800 } });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 3,
        nodes: [
          { id: 'n1', role: 'student', text: 'Is \\(\\frac{a}{b}\\) the ratio? It costs $5.', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'Yes. $$x^2$$ and \\(y+1\\).', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'tutor', text: 'Broken \\(\\frac{\\) and <img src=x onerror=alert(1)> and `$x$`.', parentId: 'n1', created: 3 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : {};
        window.__tutorCalls.push(body);
        await new Promise(resolve => setTimeout(resolve, 250));
        return new Response(JSON.stringify({ ok: true, reply: 'Check \\(a^2\\).' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    await p.waitForSelector('#tutorLog .katex');
    const tutorThread = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => ({
        who: el.querySelector('.tutor-who').textContent,
        katex: el.querySelectorAll('.katex').length,
        text: el.textContent
      }));
      return {
        bubbles,
        tags: document.querySelectorAll('#tutorLog img, #tutorLog script').length
      };
    });
    assert.deepStrictEqual(tutorThread.bubbles.map(row => row.who), ['Professor Ginkgo']);
    assert.ok(tutorThread.bubbles[0].katex >= 2, JSON.stringify(tutorThread));
    assert.strictEqual(tutorThread.tags, 0);
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const thread = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => ({
        who: el.querySelector('.tutor-who').textContent,
        katex: el.querySelectorAll('.katex').length,
        text: el.textContent
      }));
      const price = document.querySelector('#tutorLog .tutor-msg').textContent;
      return {
        bubbles,
        price: price.includes('$5'),
        priceInKatex: [...document.querySelectorAll('#tutorLog .katex')].some(el => el.textContent.includes('$5')),
        tags: document.querySelectorAll('#tutorLog img, #tutorLog script').length
      };
    });
    assert.deepStrictEqual(thread.bubbles.map(row => row.who), ['You']);
    assert.ok(thread.bubbles[0].katex >= 1, JSON.stringify(thread));
    assert.strictEqual(thread.price, true);
    assert.strictEqual(thread.priceInKatex, false);
    assert.strictEqual(thread.tags, 0);
    const bothVisible = await p.evaluate(() => {
      const log = document.getElementById('tutorLog');
      log.scrollTop = 0;
      const lr = log.getBoundingClientRect();
      return [...log.querySelectorAll('.tutor-bubble')].map(bubble => {
        const r = bubble.getBoundingClientRect();
        return {
          who: bubble.querySelector('.tutor-who').textContent,
          seen: r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1 && r.height > 8
        };
      });
    });
    assert.deepStrictEqual(bothVisible, [
      { who: 'You', seen: true }
    ], JSON.stringify(bothVisible));
    const desk = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-latex-thread.png', clip: desk });

    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('\\frac{a}{b}'));
    const pickerShot = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-equation-picker.png', clip: pickerShot });
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls.length), 0, 'Enter in the equation field does not send');
    assert.strictEqual(await p.$eval('#tutorEqPicker', el => el.hidden), false);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'tutorInput');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex()), '');
    await p.keyboard.press('Escape');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('\\frac{a}{b}'));
    await p.click('#tutorEqInsert');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden && document.getElementById('tutorDraftPreview') && !document.getElementById('tutorDraftPreview').hidden);
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex()), '');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('x^2'));
    await p.click('#tutorEqInsert');
    const drafted = await p.$eval('#tutorInput', el => el.value);
    assert.ok(drafted.includes('\\(\\frac{a}{b}\\)'), drafted);
    assert.ok(drafted.includes('\\(x^2\\)'), drafted);
    assert.ok((await p.$eval('#tutorDraftPreview', el => el.querySelectorAll('.katex').length)) >= 2);

    await p.click('.disc-node.student');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    assert.strictEqual(await p.$eval('#tutorInput', el => el.value), drafted, 'switching threads keeps the draft');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    const callsBefore = await p.evaluate(() => window.__tutorCalls.length);
    await p.keyboard.press('Enter');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.length === 1);
    assert.strictEqual(callsBefore, 0);
    const sent = await p.evaluate(() => ({
      value: document.getElementById('tutorInput').value,
      preview: document.getElementById('tutorDraftPreview').hidden,
      picker: document.getElementById('tutorEqPicker').hidden,
      message: window.__tutorCalls[0].message,
      fields: document.querySelectorAll('#tutorEqField.mq-editable-field').length
    }));
    assert.strictEqual(sent.value, '');
    assert.strictEqual(sent.preview, true);
    assert.strictEqual(sent.picker, true);
    assert.strictEqual(sent.fields, 0);
    assert.ok(sent.message.includes('\\(\\frac{a}{b}\\)'), sent.message);
    assert.ok(sent.message.includes('\\(x^2\\)'), sent.message);
    await p.waitForFunction(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')];
      const last = bubbles[bubbles.length - 1];
      return last && last.textContent.includes('Professor Ginkgo') && last.querySelector('.katex');
    });
    const afterSend = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')];
      return {
        count: bubbles.length,
        studentKatex: bubbles[0].querySelectorAll('.katex').length,
        replyKatex: bubbles[bubbles.length - 1].querySelectorAll('.katex').length
      };
    });
    assert.strictEqual(afterSend.count, 1);
    assert.ok(afterSend.replyKatex >= 1, JSON.stringify(afterSend));

    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    await p.evaluate(() => {
      const node = [...document.querySelectorAll('.disc-node.tutor')].find(el => el.getAttribute('aria-pressed') !== 'true') || document.querySelector('.disc-node.tutor');
      node.click();
    });
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden && document.querySelectorAll('#tutorEqField.mq-editable-field').length === 0);

    await p.evaluate(() => {
      const nodes = [...document.querySelectorAll('.disc-node.tutor')];
      const broken = nodes.find(el => (el.getAttribute('title') || '').includes('Broken')) || nodes[nodes.length - 1];
      broken.click();
    });
    await p.waitForSelector('#tutorLog .matherr');
    const broken = await p.evaluate(() => {
      const err = document.querySelector('#tutorLog .matherr');
      const code = document.querySelector('#tutorLog code');
      return {
        text: err ? err.textContent : '',
        code: code ? code.textContent : '',
        tags: document.querySelectorAll('#tutorLog img, #tutorLog script').length
      };
    });
    assert.ok(broken.text.includes('\\frac{'), broken.text);
    assert.strictEqual(broken.code, '$x$');
    assert.strictEqual(broken.tags, 0);
    await p.click('#tutorTree .disc-node[data-id="n2"]');
    await p.waitForSelector('#tutorLog .katex');

    async function contrast(fgSel, bgSel) {
      return p.evaluate((fgSel, bgSel) => {
        function lum(color) {
          const m = String(color).match(/[\d.]+/g);
          if (!m) return 0;
          const s = m.slice(0, 3).map(v => {
            const x = Number(v) / 255;
            return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
        }
        const fg = getComputedStyle(document.querySelector(fgSel));
        const bg = getComputedStyle(document.querySelector(bgSel));
        const hi = Math.max(lum(fg.color), lum(bg.backgroundColor));
        const lo = Math.min(lum(fg.color), lum(bg.backgroundColor));
        return (hi + 0.05) / (lo + 0.05);
      }, fgSel, bgSel);
    }
    assert.ok(await contrast('#tutorLog', '#tutorLog') >= 4.5);
    assert.ok(await contrast('#tutorLog .katex', '#tutorLog') >= 4.5);
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.ok(await contrast('#tutorLog', '#tutorLog') >= 4.5, 'night log');
    assert.ok(await contrast('#tutorLog .katex', '#tutorLog') >= 4.5, 'night math');
    assert.ok(await contrast('#tutorEqField', '#tutorEqField') >= 4.5, 'night equation field');
    assert.ok(await contrast('#tutorEq', '#tutorEq') >= 4.5, 'night equation button');
    await p.keyboard.press('Escape');
    await p.evaluate(() => document.documentElement.classList.remove('night-ui'));

    await p.setViewport({ width: 390, height: 600 });
    await sleep(200);
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    const phoneOpen = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel');
      const box = panel.getBoundingClientRect();
      const offenders = [];
      panel.querySelectorAll('#tutorInput, #tutorEq, #tutorSend, #tutorEqInsert, #tutorEqCancel, .mq-editable-field, .tutor-draft-preview, .tutor-eq-picker, #tutorLog').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2) return;
        if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(el.id || el.className);
      });
      return {
        offenders,
        scroll: panel.scrollWidth,
        client: panel.clientWidth,
        picker: document.getElementById('tutorEqPicker').getBoundingClientRect().width
      };
    });
    assert.deepStrictEqual(phoneOpen.offenders, [], JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.scroll <= phoneOpen.client + 1, JSON.stringify(phoneOpen));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '\\(x^{2}\\) '.repeat(40);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqField.mq-editable-field');
    const sheetFit = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel').getBoundingClientRect();
      const compose = document.getElementById('tutorForm');
      if (compose) compose.scrollTop = compose.scrollHeight;
      const outside = ['tutorInput', 'tutorSend', 'tutorEq', 'tutorEqInsert', 'tutorEqCancel'].filter(id => {
        const node = document.getElementById(id);
        const r = node.getBoundingClientRect();
        return r.height > 0 && (r.bottom > panel.bottom + 1 || r.top < panel.top - 1 || r.right > panel.right + 1 || r.left < panel.left - 1);
      });
      const preview = document.getElementById('tutorDraftPreview');
      const field = document.getElementById('tutorEqField');
      const cs = getComputedStyle(field);
      return {
        outside,
        previewH: preview.getBoundingClientRect().height,
        border: cs.borderTopWidth,
        bg: cs.backgroundColor,
        color: cs.color,
        width: field.getBoundingClientRect().width,
        panelW: panel.width
      };
    });
    assert.deepStrictEqual(sheetFit.outside, [], JSON.stringify(sheetFit));
    assert.ok(sheetFit.previewH <= 80, JSON.stringify(sheetFit));
    assert.ok(parseFloat(sheetFit.border) >= 2, JSON.stringify(sheetFit));
    assert.ok(sheetFit.width > 40 && sheetFit.width <= sheetFit.panelW, JSON.stringify(sheetFit));
    await p.keyboard.press('Escape');
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const log = document.getElementById('tutorLog');
      if (log) log.scrollTop = 0;
      const body = document.querySelector('#tutorPanel .tutor-body');
      if (body) body.scrollTop = 0;
    });
    const phoneClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-mobile-390.png', clip: phoneClip });

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorLog .katex');
    assert.strictEqual(await p.$eval('#tutorEqPicker', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#tutorInput', el => el.value), '');
    await p._ctx.close();
  });
}

module.exports = { discussion, composer, latex };
