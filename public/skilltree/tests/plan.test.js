/**
 * Learning-plan modal, exam dates, saved plans, and the pace bar.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function modal(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    sleep,
    waitForAppReady,
    newPage,
    T,
    now,
    DAY,
    test,
  } = ctx;
  await test('learning plan modal with charts', async () => {
    const p = await newPage(T({
      'cx-exp': { tier: 1, lastPracticed: now - 1 * DAY, history: [] },
      'lti-def': { tier: 2, lastPracticed: now - 2 * DAY, history: [] }
    }));
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'highlighted courses do not draw a plan');
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 10));
    await p.click('#planAddExam');
    await sleep(200);
    await p.select('#examBox', 'me132');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when);
    await p.click('#examSave');
    await sleep(200);
    await p.click('#planSavePlan');
    await sleep(800);
    assert(await p.$('#planSessions'));
    assert(await p.$('#minChart'));
    assert(await p.$('#tierChart'));
    await p.screenshot({ path: path.join(SHOTS_DIR, '08_plan.png') });
    await p.keyboard.press('Escape');
    await p._ctx.close();
  });
}

async function schedule(ctx) {
  const {
    fs,
    path,
    assert,
    results,
    sleep,
    waitForAppReady,
    newPage,
    T,
    now,
    DAY,
    test,
  } = ctx;
  await test('exam dates spread today across the days before the exam', async () => {
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const p = await newPage(T({
      bode: { tier: 1, lastPracticed: now - 5 * DAY, history: [] },
      tf: { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    const when = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      return { today, course: Sim.addISODays(today, 6), soon: Sim.addISODays(today, 1) };
    });
    await p.click('#todoPlan');
    await sleep(250);
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan');
    assert(await p.$('#planExamList'), 'the plan view includes the exam list');
    await p.click('#planAddExam');
    await sleep(200);
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Add exam date');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'examLabel');
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Add exam date', 'Enter in the name field keeps the editor open');
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'the exam editor stays inside the plan');
    await p.select('#examBox', 'me132');
    await p.type('#examLabel', 'Checkpoint');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.course);
    await p.$eval('#examLabel', el => el.scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-date-form.png' });
    await p.click('#examSave');
    await sleep(300);
    const course = await p.evaluate(date => {
      const sg = window.__skillgrove;
      const Sim = window.SkillSim;
      const exam = sg.exams.list()[0];
      const view = sg.exams.view(exam.id);
      const plan = sg.plan(false, 'me132');
      const dayCount = Sim.studyDayCount(Sim.localISODate(new Date()), date);
      const indexes = Sim.sessionsOnDay(plan.rows.length, dayCount, 0);
      const fromPlan = new Set();
      indexes.forEach(i => {
        plan.rows[i].practiced.forEach(id => fromPlan.add('skill\0' + id));
        plan.rows[i].challenges.forEach(c => fromPlan.add('challenge\0' + c.id));
      });
      const fromView = view.today.map(it => it.type + '\0' + it.id);
      const domToday = !!document.querySelector('#todoExams .todo-exam-today, #todoExams .todo-exam-skill, #planExamList .todo-exam-today, #planExamList .todo-exam-skill, .todo-exam-rest');
      return {
        exam, countdown: view.countdown, days: view.days, sessions: view.sessions,
        today: fromView, domToday, planSessions: plan.rows.length, dayCount, indexes,
        sameSet: fromView.length === fromPlan.size && fromView.every(k => fromPlan.has(k))
      };
    }, when.course);
    assert.strictEqual(course.exam.label, 'Checkpoint');
    assert.strictEqual(course.exam.box, 'me132');
    assert.strictEqual(course.exam.date, when.course);
    assert.strictEqual(course.exam.skills, undefined);
    assert.strictEqual(course.countdown, 'Exam in 6 days');
    assert.strictEqual(await p.$eval('.todo-exam-count', e => e.textContent), 'Exam in 6 days');
    assert.strictEqual(await p.$eval('.todo-exam-name', e => e.textContent), 'Checkpoint');
    assert.strictEqual(course.dayCount, 6);
    assert(course.sessions > 1, 'the course plan has more than one session');
    assert(course.today.length > 0, 'today is assigned at least one skill');
    assert.strictEqual(course.sameSet, true, 'today is the learning-plan sessions placed on the first study day');
    assert.strictEqual(course.domToday, false, 'the exam card no longer lists today skills');
    const manual = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(manual, [], 'assigning an exam does not write the to-do list');
    const examMax = await p.evaluate(() => getComputedStyle(document.getElementById('todoExams')).maxHeight);
    assert(/^\d+(\.\d+)?px$/.test(examMax) && parseFloat(examMax) <= 240, 'exam list has a real height cap: ' + examMax);
    await p.keyboard.press('Escape');
    await sleep(200);
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-date-today.png' });
    await p.click('#todoPlan');
    await sleep(250);
    await p.click('#planExamList .todo-exam-edit');
    await sleep(200);
    assert.strictEqual(await p.$eval('#examLabel', e => e.value), 'Checkpoint');
    assert.strictEqual(await p.$eval('#examBox', e => e.value), 'me132');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.soon);
    await p.click('#examSave');
    await sleep(300);
    const edited = await p.evaluate(before => {
      const view = window.__skillgrove.exams.view(window.__skillgrove.exams.list()[0].id);
      const keys = new Set(view.today.map(it => it.type + '\0' + it.id));
      return {
        countdown: view.countdown,
        days: view.days,
        n: view.today.length,
        covers: before.every(k => keys.has(k))
      };
    }, course.today);
    assert.strictEqual(edited.countdown, 'Exam tomorrow');
    assert.strictEqual(edited.days, 1);
    assert(edited.n >= course.today.length, 'a nearer date packs at least as much into today');
    assert.strictEqual(edited.covers, true, 'today still includes the skills that were already due');

    await p.click('#planAddExam');
    await sleep(200);
    await p.evaluate(() => {
      const r = document.getElementById('examModeSkills');
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.type('#examSkillFilter', 'bode');
    await p.click('#examSkillList input[value="bode"]');
    await p.evaluate(() => {
      const box = document.getElementById('examSkillFilter');
      box.value = '';
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.type('#examSkillFilter', 'transfer');
    await p.click('#examSkillList input[value="tf"]');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.soon);
    await p.click('#examSave');
    await sleep(300);
    assert.strictEqual(await p.$$eval('#todoExams .todo-exam', els => els.length), 2, 'more than one exam can be saved');
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 2, 'the plan lists every exam date');
    const skillsExam = await p.evaluate(() => {
      const list = window.__skillgrove.exams.list();
      const exam = list[1];
      const view = window.__skillgrove.exams.view(exam.id);
      const challenges = view.today.filter(it => it.type === 'challenge').map(it => it.id);
      return { skills: exam.skills, challenges, countdown: view.countdown };
    });
    assert.deepStrictEqual(skillsExam.skills, ['bode', 'tf']);
    assert.strictEqual(skillsExam.countdown, 'Exam tomorrow');
    assert(skillsExam.challenges.includes('bode') && skillsExam.challenges.includes('tf'), skillsExam.challenges.join(','));
    assert(skillsExam.challenges.indexOf('bode') < skillsExam.challenges.indexOf('tf'), 'the less recent skill comes first');

    await p.click('#planExamList .todo-exam-remove');
    await sleep(200);
    assert.strictEqual(await p.$$eval('#todoExams .todo-exam', els => els.length), 1);
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 1);
    assert.deepStrictEqual((await p.evaluate(() => window.__skillgrove.exams.list())).map(e => e.skills), [['bode', 'tf']]);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.exams.list().map(e => e.skills)), [['bode', 'tf']]);
    await p.click('#todoExams .todo-exam-open');
    await sleep(300);
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'a notebook exam card opens the plan');
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 1);
    assert.strictEqual(await p.$('#planExamList .todo-exam-skill'), null, 'the plan exam card has no today skills');
    await p.keyboard.press('Escape');
    await sleep(150);

    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'lti-def');
      window.__skillgrove.collections.setSelected(['nlo-tugraz']);
    });
    await sleep(200);
    const keptExam = await p.evaluate(() => window.__skillgrove.exams.view(window.__skillgrove.exams.list()[0].id).today.map(it => it.id));
    assert(keptExam.includes('bode') || keptExam.includes('tf') || keptExam.length > 0);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'queueing before calculate adds nothing');
    await p.evaluate(() => window.__skillgrove.calculatePlan());
    const added = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(after[0].id, 'lti-def', 'a focus change does not remove to-do items');
    assert(added > 0, 'queueing adds the earliest incomplete part');
    const first = await p.evaluate(() => {
      const session = window.__skillgrove.savedPlan().sessions[0];
      const part = session.parts && session.parts[0];
      const items = part ? part.items : session.items;
      return items.map(it => ({ type: it.type, id: it.id }));
    });
    const queued = after.slice(1).map(it => ({ type: it.type, id: it.id }));
    assert.deepStrictEqual(queued, first.filter(it => !(it.type === 'skill' && it.id === 'lti-def')));
    assert(after.slice(1).every(it => it.source === 'plan'), 'queued lines are marked as coming from the plan');
    assert.strictEqual(after.filter(it => it.type === 'skill' && it.id === 'lti-def').length, 1, 'a skill already on the list is not queued twice');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.exams.list().length), 1, 'queueing does not drop exam dates');
    await p._ctx.close();
  });

  await test('the plan button sits in the notebook and opens one view', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$('#btnPlan'), null, 'the header learning-plan button is gone');
    assert.strictEqual(await p.$('header #planCount'), null);
    const place = await p.evaluate(() => {
      const btn = document.getElementById('todoPlan');
      return {
        inActions: !!(btn && btn.closest('.todo-actions')),
        text: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '',
        popup: btn && btn.getAttribute('aria-haspopup'),
        queue: !!document.getElementById('todoQueueSession'),
        addExam: !!document.getElementById('todoAddExam')
      };
    });
    assert.strictEqual(place.inActions, true, 'the plan button sits in the notebook actions');
    assert(/^Plan\b/.test(place.text), place.text);
    assert.strictEqual(place.popup, 'dialog');
    assert.strictEqual(place.queue, true);
    assert.strictEqual(place.addExam, false, 'add-exam is no longer a separate notebook button');
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    await p.click('#todoPlan');
    await sleep(400);
    const view = await p.evaluate(() => {
      const exams = document.getElementById('planExams');
      const btn = document.getElementById('planSavePlan');
      const results = document.getElementById('planResults');
      return {
        title: document.querySelector('#modal h2').textContent,
        charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart') && !!document.getElementById('planTable'),
        sessions: !!document.getElementById('planSessions'),
        empty: (document.getElementById('planEmpty') || {}).textContent || '',
        save: (document.getElementById('planSavePlan') || {}).textContent || '',
        order: !!(exams && btn && results
          && (exams.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING)
          && (btn.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING)),
        outside: (() => {
          const add = document.getElementById('planAddExam');
          const sel = document.getElementById('planOutside');
          const label = document.querySelector('label[for="planOutside"]');
          return {
            between: !!(add && sel && btn
              && (add.compareDocumentPosition(sel) & Node.DOCUMENT_POSITION_FOLLOWING)
              && (sel.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING)),
            question: label ? label.textContent : '',
            options: sel ? [...sel.options].map(o => o.textContent) : [],
            value: sel ? sel.value : ''
          };
        })(),
        queue: document.getElementById('todoQueueSession').textContent,
        queueLabel: document.getElementById('todoQueueSession').getAttribute('aria-label'),
        add: (document.getElementById('planAddExam') || {}).textContent,
        list: !!document.getElementById('planExamList'),
        note: document.getElementById('planExamNote').textContent
      };
    });
    assert.strictEqual(view.title, 'Plan');
    assert.strictEqual(view.charts, false, 'there is no chart until a plan is saved');
    assert.strictEqual(view.sessions, false);
    assert.strictEqual(view.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(view.save, 'Calculate and save new plan');
    assert.strictEqual(view.order, true, 'exams, then the calculate button, then the graphs');
    assert.strictEqual(view.outside.between, true, 'the outside-prerequisite choice sits between Add exam date and Calculate');
    assert.strictEqual(view.outside.question, 'What do you want to do with prerequisite skills outside of the courses?');
    assert.deepStrictEqual(view.outside.options, [
      'Ignore them and start from this course.',
      'Get them all to level 2 before moving on',
      'Master everything leading up to the course skills.'
    ]);
    assert.strictEqual(view.outside.value, 'level2');
    assert.strictEqual(view.queue, 'Queue up learning session from exam plan');
    assert.strictEqual(view.queueLabel, 'Queue up learning session from exam plan');
    assert.strictEqual(view.add, 'Add exam date');
    assert.strictEqual(view.list, true);
    assert(/interleaves the exams by date/i.test(view.note), view.note);
    await p.click('#planAddExam');
    await sleep(200);
    const editor = await p.evaluate(() => ({
      charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart'),
      label: document.getElementById('planExamEditor').getAttribute('aria-label'),
      date: !!document.getElementById('examDate'),
      save: !!document.getElementById('examSave'),
      box: !!document.getElementById('examBox'),
      title: document.querySelector('#modal h2').textContent
    }));
    assert.strictEqual(editor.title, 'Plan', 'adding an exam stays in the plan view');
    assert.strictEqual(editor.charts, false, 'charts wait for a saved plan');
    assert.strictEqual(editor.label, 'Add exam date');
    assert.strictEqual(editor.date, true);
    assert.strictEqual(editor.save, true);
    assert.strictEqual(editor.box, true);
    await p.$eval('#examBox', el => { el.value = 'me132'; });
    await p.type('#examLabel', 'Midterm');
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 4));
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when);
    await p.click('#examSave');
    await sleep(250);
    assert.strictEqual(await p.$('#examLabel'), null, 'saving keeps the plan open and closes the editor');
    assert.strictEqual(await p.$eval('#planExamList .todo-exam-name', e => e.textContent), 'Midterm');
    await p.click('#planExamList .todo-exam-edit');
    await sleep(150);
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Edit exam date');
    assert.strictEqual(await p.$eval('#examLabel', e => e.value), 'Midterm');
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'editing an exam stays in the plan view');
    await p.keyboard.press('Escape');
    await sleep(100);
    await p.click('#btnHelp');
    await sleep(200);
    const help = await p.$eval('#modal', e => e.textContent);
    assert(/Calculate and save new plan/i.test(help));
    assert(/visual only/i.test(help));
    assert(!/still follows the courses in the address bar/i.test(help));
    assert(!/ignores exam/i.test(help));
    const tip = await p.evaluate(() => document.getElementById('todoPlan').title);
    assert(!/ignores exam/i.test(tip), tip);
    await p._ctx.close();
  });

  await test('saved exam plan interleaves courses, queues the earliest session, and reports pace', async () => {
    const p = await newPage();
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    assert.strictEqual(await p.$('#todoTodayStatus'), null, 'a new user with focused courses and no exams has no TODAY status');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.savedPlan()), null);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);
    const dates = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      return { today, past: Sim.addISODays(today, -3), ee: Sim.addISODays(today, 7), me: Sim.addISODays(today, 14) };
    });
    await p.evaluate(dates => {
      const ex = window.__skillgrove.exams;
      ex.add({ id: 'ex-past', date: dates.past, label: 'Past', skills: ['bode'] });
      ex.add({ id: 'ex-ee', date: dates.ee, label: 'EE105', box: 'ee105-ucb' });
      ex.add({ id: 'ex-me', date: dates.me, label: 'ME132', box: 'me132' });
      window.__skillgrove.calculatePlan();
    }, dates);
    const blend = await p.evaluate(() => {
      const plan = window.__skillgrove.savedPlan();
      const ee = plan.sessions.filter(s => s.examId === 'ex-ee');
      const me = plan.sessions.filter(s => s.examId === 'ex-me');
      const seen = new Set();
      let dupes = 0;
      plan.sessions.forEach(s => s.items.forEach(it => {
        const key = it.type + '\0' + it.id + '\0' + it.from;
        if (seen.has(key)) dupes++;
        seen.add(key);
      }));
      return {
        exams: plan.exams.map(e => e.id),
        eeDates: ee.map(s => s.date),
        meDates: me.map(s => s.date),
        eeExam: plan.exams.find(e => e.id === 'ex-ee').date,
        meExam: plan.exams.find(e => e.id === 'ex-me').date,
        dupes
      };
    });
    assert(!blend.exams.includes('ex-past'), 'a past exam is not part of the saved plan');
    assert(blend.eeDates.length > 1 && blend.meDates.length > 1);
    assert(blend.eeDates.every(d => d < blend.eeExam), 'EE105 sessions stay before the exam: ' + blend.eeDates.join(','));
    assert(blend.meDates.every(d => d < blend.meExam), 'ME132 sessions stay before the exam: ' + blend.meDates.join(','));
    assert.strictEqual(blend.meDates[0], blend.eeDates[0], 'ME132 starts on the same early day as EE105');
    assert(blend.meDates[0] <= blend.eeDates[blend.eeDates.length - 1], 'ME132 is not held until EE105 is finished');
    assert(blend.meDates.some(d => d > blend.eeDates[blend.eeDates.length - 1]), 'ME132 also continues after the earlier exam');
    assert.strictEqual(blend.dupes, 0, 'a step shared by both exams is kept once');

    const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
      n: s.n, date: s.date, examId: s.examId, items: s.items
    }))));
    await p.click('#todoPlan');
    await sleep(400);
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const clip = await p.evaluate(() => {
      const modal = document.getElementById('modal').getBoundingClientRect();
      const status = document.getElementById('planTodayStatus').getBoundingClientRect();
      return {
        x: Math.max(0, modal.x),
        y: Math.max(0, modal.y),
        width: Math.max(1, modal.width),
        height: Math.max(1, Math.min(modal.height, status.bottom - modal.y + 12))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-tab-top.png', clip });
    assert.strictEqual(await p.$eval('#planSavePlan', e => e.textContent), 'Calculate and save new plan');
    assert(await p.$('#planTodayStatus'));
    const live = await p.$eval('#planTodayStatus', e => ({ text: e.querySelector('.plan-status-v').textContent, kind: e.className }));
    assert(/sessions? left to complete today|parts? left to complete today/.test(live.text), live.text);
    assert(!/plan-status-behind|plan-status-caught|plan-status-ahead/.test(live.kind));
    await p.keyboard.press('Escape');
    await sleep(200);
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/notebook-plan-status.png' });
    assert.strictEqual(await p.$('#todoTodayStatus'), null, 'pace stays off the to-do list');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', e => e.textContent), 'You can do it! Lock in 🔥');

    const firstAdded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert(firstAdded > 0, 'the queue adds the earliest incomplete part');
    const first = await p.evaluate(() => window.__skillgrove.todo.list());
    const firstPart = await p.evaluate(() => {
      const session = window.__skillgrove.savedPlan().sessions[0];
      const part = session.parts && session.parts[0];
      const items = part ? part.items : session.items;
      return items.map(it => ({ type: it.type, id: it.id }));
    });
    assert.deepStrictEqual(first.map(it => ({ type: it.type, id: it.id })), firstPart);
    assert(first.every(it => it.source === 'plan'));
    const tag = await p.$eval('.todo-plan-tag', e => ({
      visible: e.querySelector('[aria-hidden="true"]').textContent,
      label: e.querySelector('.sr').textContent
    }));
    assert.strictEqual(tag.visible, 'Plan');
    assert.strictEqual(tag.label, 'From exam plan');
    const secondAdded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(secondAdded, 0, 'a second press does not queue the next part');
    const second = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(second.length, first.length);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const id = cur.savedPlan.sessions[0].items[0].id;
      cur.skills[id] = { tier: 4, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    await sleep(300);
    const afterSkill = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
      n: s.n, date: s.date, examId: s.examId, items: s.items
    }))));
    assert.strictEqual(afterSkill, frozen, 'finishing a skill does not recompute the saved plan');

    const pace = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const day = n => Sim.addISODays(today, n);
      const put = (sessions, tier) => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        cur.skills.bode = { tier, lastPracticed: tier ? Date.now() : null, history: [] };
        cur.savedPlan = {
          createdAt: Date.now(),
          exams: [{ id: 'ex-pace', date: day(10), skills: ['bode'] }],
          sessions,
          practiceMin: 10,
          challengeMin: 10,
          startCounts: [1, 0, 0, 0, 0],
          scope: 1,
          totals: { sessions: sessions.length, totalMinutes: 10, practiceCount: sessions.length, challengeCount: 0 }
        };
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        window.__skillgrove.reloadProgress();
        const open = document.getElementById('todoPlan');
        if (open) open.click();
        const node = document.getElementById('planTodayStatus');
        return node ? { text: node.querySelector('.plan-status-v').textContent, kind: node.className } : null;
      };
      const item = { type: 'skill', id: 'bode', from: 0 };
      const other = { type: 'skill', id: 'tf', from: 0 };
      return {
        behind: put([{ n: 1, date: day(-2), examId: 'ex-pace', items: [item] }, { n: 2, date: day(-1), examId: 'ex-pace', items: [other] }], 0),
        behindOne: put([{ n: 1, date: day(-1), examId: 'ex-pace', items: [item] }], 0),
        today: put([{ n: 1, date: today, examId: 'ex-pace', items: [item] }, { n: 2, date: today, examId: 'ex-pace', items: [other] }], 0),
        todayOne: put([{ n: 1, date: today, examId: 'ex-pace', items: [item] }], 0),
        caught: put([{ n: 1, date: day(-1), examId: 'ex-pace', items: [item] }], 1),
        ahead: put([{ n: 1, date: day(1), examId: 'ex-pace', items: [item] }, { n: 2, date: day(2), examId: 'ex-pace', items: [{ type: 'skill', id: 'bode', from: 0 }] }], 1),
        aheadOne: put([{ n: 1, date: day(1), examId: 'ex-pace', items: [item] }], 1)
      };
    });
    assert.deepStrictEqual(pace.behind, { text: '2 sessions behind', kind: 'plan-status plan-status-behind' });
    assert.strictEqual(pace.behindOne.text, '1 session behind');
    assert.strictEqual(pace.today.text, '2 sessions left to complete today');
    assert.strictEqual(pace.today.kind, 'plan-status plan-status-today');
    assert.strictEqual(pace.todayOne.text, '1 session left to complete today');
    assert.deepStrictEqual(pace.caught, { text: '✓ all caught up!', kind: 'plan-status plan-status-caught' });
    assert.strictEqual(pace.ahead.text, '⭐ 2 sessions ahead');
    assert.strictEqual(pace.ahead.kind, 'plan-status plan-status-ahead');
    assert.strictEqual(pace.aheadOne.text, '⭐ 1 session ahead');
    await p._ctx.close();
  });

  await test('saved exams, scope, and timing load into the plan unchanged', async () => {
    const seed = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    seed.savedAt = now - DAY;
    seed.scope = { v: 2, boxes: ['me132'] };
    seed.exams = [{ id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' }];
    const timing = {
      version: 1,
      practice: [{ s: 120, t: 1 }, { s: 180, t: 2 }, { s: 240, t: 3 }],
      challenge: [{ s: 60, t: 4 }, { s: 90, t: 5 }, { s: 120, t: 6 }],
      override: { practice: 12.5, challenge: null }
    };
    const p = await newPage(seed);
    await p.evaluate((savedTiming, scope) => {
      localStorage.setItem('skilltree.timing.v1', JSON.stringify(savedTiming));
      localStorage.setItem('skilltree.planscope.v1', JSON.stringify(scope));
    }, timing, seed.scope);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    const loaded = await p.evaluate(() => ({
      exam: window.__skillgrove.exams.list()[0],
      scope: window.__skillgrove.collections.scope(),
      storedScope: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      mirror: JSON.parse(localStorage.getItem('skilltree.planscope.v1')),
      override: window.__skillgrove.timing().override
    }));
    assert.deepStrictEqual(loaded.exam, { id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' });
    assert.deepStrictEqual(loaded.scope, ['me132']);
    assert.deepStrictEqual(loaded.storedScope, { v: 2, boxes: ['me132'] });
    assert.deepStrictEqual(loaded.mirror, { v: 2, boxes: ['me132'] });
    assert.strictEqual(loaded.override.practice, 12.5);
    assert.strictEqual(loaded.override.challenge, null);
    await p.click('#todoPlan');
    await sleep(400);
    const view = await p.evaluate(() => ({
      empty: (document.getElementById('planEmpty') || {}).textContent || '',
      practice: document.getElementById('estPractice').value,
      challenge: document.getElementById('estChallenge').value,
      label: document.querySelector('#planExamList .todo-exam-name').textContent,
      date: document.querySelector('#planExamList .todo-exam').getAttribute('data-exam'),
      charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart'),
      status: !!document.getElementById('todoTodayStatus'),
      goal: !!document.getElementById('todoDailyGoal')
    }));
    assert.strictEqual(view.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(view.practice, '12.5');
    assert.strictEqual(view.challenge, '1.5');
    assert.strictEqual(view.label, 'Final');
    assert.strictEqual(view.date, 'ex-keep');
    assert.strictEqual(view.charts, false, 'a saved exam is not a plan until it is calculated');
    assert.strictEqual(view.status, false, 'the notebook has no TODAY status without a saved plan');
    assert.strictEqual(view.goal, false, 'the notebook has no daily goal without a saved plan');

    const merged = await p.evaluate(() => {
      const local = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const remote = {
        version: 1,
        savedAt: (Number(local.savedAt) || 0) - 1000,
        skills: {
          bode: { tier: 2, lastPracticed: Date.now(), history: [] },
          tf: { tier: 1, lastPracticed: Date.now() - 86400000, history: [] }
        },
        scope: { v: 2, boxes: ['ee105-ucb'] },
        exams: [{ id: 'ex-remote', date: '2027-07-01', label: 'Quiz', skills: ['tf'] }]
      };
      const timingBefore = localStorage.getItem('skilltree.timing.v1');
      const progress = window.SkillgroveMigrate.combineMigratedProgress(
        local, remote, window.__skillgrove.retired(), window.SkillgroveAuth.mergeProgress
      ).progress;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(progress));
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadTiming();
      window.__skillgrove.refreshAll();
      return {
        exams: window.__skillgrove.exams.list(),
        scope: window.__skillgrove.collections.scope(),
        timingSame: localStorage.getItem('skilltree.timing.v1') === timingBefore,
        override: window.__skillgrove.timing().override
      };
    });
    assert.deepStrictEqual(merged.exams, [
      { id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' },
      { id: 'ex-remote', date: '2027-07-01', label: 'Quiz', skills: ['tf'] }
    ]);
    assert.deepStrictEqual(merged.scope, ['me132'], 'an older remote scope does not replace the saved focus');
    assert.strictEqual(merged.timingSame, true, 'merging progress leaves skilltree.timing.v1 alone');
    assert.strictEqual(merged.override.practice, 12.5);
    await p.keyboard.press('Escape');
    await sleep(150);
    await p.click('#todoPlan');
    await sleep(400);
    const again = await p.evaluate(() => ({
      names: [...document.querySelectorAll('#planExamList .todo-exam-name')].map(e => e.textContent),
      practice: document.getElementById('estPractice').value,
      empty: (document.getElementById('planEmpty') || {}).textContent || '',
      charts: !!document.getElementById('minChart')
    }));
    assert.deepStrictEqual(again.names, ['Final', 'Quiz']);
    assert.strictEqual(again.practice, '12.5');
    assert.strictEqual(again.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(again.charts, false);
    await p._ctx.close();
  });

  await test('a saved exam follows retired skill ids', async () => {
    const seed = T({ bode: { tier: 0, lastPracticed: null, history: [] } });
    seed.exams = [{ id: 'ex-old', date: '2026-12-01', skills: ['saturation', 'bode'] }];
    const p = await newPage(seed);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.exams.list()), [
      { id: 'ex-old', date: '2026-12-01', skills: ['square-law', 'bode'] }
    ]);
    await p._ctx.close();
  });
}

async function highlight(ctx) {
  const {
    fs,
    path,
    assert,
    sleep,
    newPage,
    test,
  } = ctx;
  await test('saved plan highlights the current session and marks You are here', async () => {
    const p = await newPage();
    await p.click('#todoPlan');
    await sleep(300);
    const empty = await p.evaluate(() => ({
      here: document.querySelectorAll('.plan-here').length,
      current: document.querySelectorAll('[aria-current="step"]').length,
      label: document.querySelectorAll('.plan-next-label').length,
      charts: !!document.getElementById('minChart')
    }));
    assert.strictEqual(empty.here, 0, 'no saved plan draws no marker');
    assert.strictEqual(empty.current, 0, 'no saved plan highlights no row');
    assert.strictEqual(empty.label, 0);
    assert.strictEqual(empty.charts, false);
    await p.keyboard.press('Escape');
    await sleep(150);

    const seeded = await p.evaluate(() => {
      const ids = window.__skillgrove.playableIds().slice(0, 14);
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const sessions = ids.map((id, i) => ({
        n: i + 1,
        date: Sim.addISODays(today, i),
        examId: 'ex-here',
        items: [{ type: 'skill', id: id, from: 0 }],
        minutes: 12,
        cumulative: 12 * (i + 1),
        tiers: [Math.max(0, 14 - (i + 1)), i + 1, 0, 0, 0]
      }));
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      ids.slice(0, 11).forEach(id => { cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] }; });
      cur.exams = [{ id: 'ex-here', date: Sim.addISODays(today, 40), label: 'Checkpoint', skills: ids }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-here', date: Sim.addISODays(today, 40), skills: ids }],
        sessions: sessions,
        practiceMin: 12,
        challengeMin: 8,
        startCounts: [14, 0, 0, 0, 0],
        scope: 14,
        totals: { sessions: sessions.length, totalMinutes: 12 * sessions.length, practiceCount: sessions.length, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
      const plan = window.__skillgrove.savedPlan();
      const session = window.__skillgrove.currentSession();
      return { n: session && session.n, count: plan.sessions.length, id: session && session.items[0].id };
    });
    assert.strictEqual(seeded.count, 14);
    assert.strictEqual(seeded.n, 12, 'the current session is the first one not yet completed');

    await p.click('#todoPlan');
    await sleep(400);
    const view = await p.evaluate(() => {
      function marker(id, n) {
        const chart = document.getElementById(id);
        const marks = [...chart.querySelectorAll('.plan-here')];
        const line = marks[0] && marks[0].querySelector('line');
        const title = [...chart.querySelectorAll('title')].find(t => {
          const text = t.textContent || '';
          return text.indexOf('Session ' + n + ':') === 0 || text.indexOf('After session ' + n + ':') === 0;
        });
        const rect = title && title.parentNode;
        const x = line ? Number(line.getAttribute('x1')) : null;
        const cx = rect ? Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2 : null;
        return {
          count: marks.length,
          n: marks[0] ? marks[0].getAttribute('data-n') : '',
          label: marks[0] ? marks[0].querySelector('.plan-here-label').textContent : '',
          value: marks[0] ? (marks[0].getAttribute('data-value') || '') : '',
          vertical: !!(line && line.getAttribute('x1') === line.getAttribute('x2') && line.getAttribute('y1') !== line.getAttribute('y2')),
          aligned: x != null && cx != null && Math.abs(x - cx) < 0.05
        };
      }
      const current = [...document.querySelectorAll('#planTable tr.prow')].filter(row => row.getAttribute('aria-current') === 'step');
      const row = current[0];
      const td = row && row.querySelector('td');
      const label = row && row.querySelector('.plan-next-label');
      const cs = td ? getComputedStyle(td) : null;
      const ls = label ? getComputedStyle(label) : null;
      const wrap = row && row.closest('.ptabwrap');
      const modal = document.getElementById('modal');
      const rr = row.getBoundingClientRect();
      const wr = wrap.getBoundingClientRect();
      const mr = modal.getBoundingClientRect();
      const top = Math.max(wr.top, mr.top, 0);
      const bottom = Math.min(wr.bottom, mr.bottom, window.innerHeight);
      const n = window.__skillgrove.currentSession().n;
      return {
        n: n,
        highlighted: current.length,
        rowN: row ? row.getAttribute('data-n') : '',
        upNext: label ? label.textContent : '',
        labels: document.querySelectorAll('.plan-next-label').length,
        bg: cs ? cs.backgroundColor : '',
        shadow: cs ? cs.boxShadow : '',
        labelBg: ls ? ls.backgroundColor : '',
        labelColor: ls ? ls.color : '',
        total: row ? row.children[5].textContent : '',
        tiers: row ? row.querySelector('.mt').textContent : '',
        inView: !!(row && rr.height > 0 && rr.top >= top - 2 && rr.bottom <= bottom + 2),
        scrolled: !!((wrap && wrap.scrollTop > 0) || (modal && modal.scrollTop > 0)),
        min: marker('minChart', n),
        tier: marker('tierChart', n),
        today: !!document.getElementById('todoTodayStatus'),
        planner: !!document.getElementById('planTodayStatus')
      };
    });
    assert.strictEqual(view.highlighted, 1);
    assert.strictEqual(view.labels, 1);
    assert.strictEqual(view.rowN, String(view.n));
    assert.strictEqual(view.n, 12);
    assert.strictEqual(view.upNext, 'Up next');
    assert.strictEqual(view.bg, 'rgb(239, 234, 255)', view.bg);
    assert(view.shadow && view.shadow !== 'none', view.shadow);
    assert.strictEqual(view.labelBg, 'rgb(108, 92, 231)', view.labelBg);
    assert.strictEqual(view.labelColor, 'rgb(255, 255, 255)', view.labelColor);
    assert.strictEqual(view.inView, true, 'the current row scrolls into view');
    assert.strictEqual(view.scrolled, true, 'a later session starts below the fold');
    assert.strictEqual(view.today, false, 'pace stays off the to-do list');
    assert.strictEqual(view.planner, true, 'pace renders in the planner');
    ['min', 'tier'].forEach(key => {
      const mark = view[key];
      assert.strictEqual(mark.count, 1, key);
      assert.strictEqual(mark.n, String(view.n), key);
      assert.strictEqual(mark.vertical, true, key);
      assert.strictEqual(mark.aligned, true, key + ' ' + JSON.stringify(mark));
      assert.strictEqual(mark.label.indexOf('You are here'), 0, mark.label);
    });
    assert(view.min.label.indexOf(view.total) !== -1, view.min.label + ' vs ' + view.total);
    assert(view.tier.label.indexOf(view.tiers) !== -1, view.tier.label + ' vs ' + view.tiers);
    assert.strictEqual(view.min.value, view.total);
    assert.strictEqual(view.tier.value, view.tiers);

    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const rowClip = await p.evaluate(() => {
      const rect = document.querySelector('#planTable tr[aria-current="step"]').getBoundingClientRect();
      const x = Math.max(0, rect.x - 8);
      const y = Math.max(0, rect.y - 8);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, rect.width + 16)),
        height: Math.max(1, Math.min(window.innerHeight - y, rect.height + 16))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-current-session.png', clip: rowClip });
    await p.evaluate(() => document.getElementById('minChart').scrollIntoView({ block: 'center', inline: 'nearest' }));
    await sleep(80);
    const chartClip = await p.evaluate(() => {
      const rect = document.getElementById('minChart').getBoundingClientRect();
      const x = Math.max(0, rect.x);
      const y = Math.max(0, rect.y);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, rect.width)),
        height: Math.max(1, Math.min(window.innerHeight - y, rect.height))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-you-are-here.png', clip: chartClip });

    const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions));
    await p.evaluate(id => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, seeded.id);
    await sleep(250);
    const moved = await p.evaluate(() => {
      const session = window.__skillgrove.currentSession();
      const row = document.querySelector('#planTable tr[aria-current="step"]');
      const wrap = row && row.closest('.ptabwrap');
      const modal = document.getElementById('modal');
      const rr = row ? row.getBoundingClientRect() : null;
      const wr = wrap ? wrap.getBoundingClientRect() : null;
      const mr = modal ? modal.getBoundingClientRect() : null;
      const top = rr ? Math.max(wr.top, mr.top, 0) : 0;
      const bottom = rr ? Math.min(wr.bottom, mr.bottom, window.innerHeight) : 0;
      return {
        n: session && session.n,
        rows: [...document.querySelectorAll('#planTable tr[aria-current="step"]')].map(el => el.getAttribute('data-n')),
        marks: [...document.querySelectorAll('.plan-here')].map(el => el.getAttribute('data-n')),
        inView: !!(rr && rr.height > 0 && rr.top >= top - 2 && rr.bottom <= bottom + 2),
        frozen: JSON.stringify(window.__skillgrove.savedPlan().sessions)
      };
    });
    assert.strictEqual(moved.frozen, frozen, 'completing a session does not recalculate the saved plan');
    assert.strictEqual(moved.n, 13);
    assert.deepStrictEqual(moved.rows, ['13']);
    assert.deepStrictEqual(moved.marks, ['13', '13']);
    assert.strictEqual(moved.inView, true, 'completing a session keeps the next row in view');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      window.__skillgrove.savedPlan().sessions.forEach(s => {
        (s.items || []).forEach(it => {
          if (it && it.type === 'skill') cur.skills[it.id] = { tier: 1, lastPracticed: Date.now(), history: [] };
        });
      });
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    await sleep(250);
    const done = await p.evaluate(() => ({
      session: window.__skillgrove.currentSession(),
      here: document.querySelectorAll('.plan-here').length,
      current: document.querySelectorAll('[aria-current="step"]').length,
      label: document.querySelectorAll('.plan-next-label').length,
      frozen: JSON.stringify(window.__skillgrove.savedPlan().sessions)
    }));
    assert.strictEqual(done.session, null);
    assert.strictEqual(done.here, 0, 'a finished plan hides the marker');
    assert.strictEqual(done.current, 0);
    assert.strictEqual(done.label, 0);
    assert.strictEqual(done.frozen, frozen, 'finishing the plan does not recalculate it');
    await p._ctx.close();
  });
}

async function parts(ctx) {
  const {
    fs,
    path,
    assert,
    BANK,
    sleep,
    waitForAppReady,
    newPage,
    test,
  } = ctx;
  await test('exam plan splits new sessions into hour parts and keeps the current part highlighted', async () => {
    const p = await newPage();
    const packed = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const alone = Sim.splitSessionItems([{ type: 'skill', id: 'only', from: 0 }], 90, 10);
      const mixed = Sim.splitSessionItems([
        { type: 'challenge', id: 'big', from: 1 },
        { type: 'skill', id: 'a', from: 0 },
        { type: 'skill', id: 'b', from: 0 }
      ], 20, 70);
      const fit = Sim.splitSessionItems([
        { type: 'skill', id: 'a', from: 0 },
        { type: 'skill', id: 'b', from: 0 }
      ], 30, 30);
      return {
        alone: alone.map(part => part.map(it => it.id)),
        mixed: mixed.map(part => part.map(it => it.id)),
        fit: fit.map(part => part.map(it => it.id))
      };
    });
    assert.deepStrictEqual(packed.alone, [['only']], 'a skill over an hour is its own part');
    assert.deepStrictEqual(packed.mixed, [['big'], ['a', 'b']], 'a long skill is not split, and later skills stay whole');
    assert.deepStrictEqual(packed.fit, [['a', 'b']], '60 minutes stays in one part');

    const ids = ['fix-c01', 'me-m01', 'lti-def'];
    const made = await p.evaluate(skillIds => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      skillIds.forEach(id => { cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] }; });
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 25, challenge: 70 }
      }));
      window.__skillgrove.reloadTiming();
      window.__skillgrove.reloadProgress();
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const examDate = Sim.addISODays(today, 8);
      window.__skillgrove.exams.add({ id: 'ex-split', date: examDate, label: 'Split', skills: skillIds });
      window.__skillgrove.calculatePlan();
      const plan = window.__skillgrove.savedPlan();
      const sessions = plan.sessions.filter(s => s.examId === 'ex-split');
      const flat = [];
      sessions.forEach(s => (s.parts || []).forEach(part => flat.push(part.date)));
      return {
        today,
        examDate,
        sessions: plan.sessions.length,
        totals: plan.totals && plan.totals.sessions,
        order: plan.sessions.map(s => s.n),
        per: sessions.map(s => ({
          n: s.n,
          items: (s.items || []).map(it => it.type + ':' + it.id + ':' + it.from),
          parts: (s.parts || []).map(part => ({
            n: part.n,
            date: part.date,
            minutes: part.minutes,
            items: (part.items || []).map(it => it.type + ':' + it.id + ':' + it.from)
          }))
        })),
        dates: flat,
        expected: Sim.datesForExamSessions(flat.length, today, examDate)
      };
    }, ids);
    assert.strictEqual(made.sessions, 3, 'session count stays the number of sessions');
    assert.strictEqual(made.totals, 3);
    assert.deepStrictEqual(made.order, [1, 2, 3]);
    assert.strictEqual(made.per.length, 3);
    made.per.forEach(session => {
      assert.strictEqual(session.parts.length, 3, 'each over-an-hour skill is its own part');
      const joined = [];
      session.parts.forEach((part, i) => {
        assert.strictEqual(part.n, i + 1);
        assert.strictEqual(part.items.length, 1);
        assert.ok(part.minutes > 60, part.minutes);
        joined.push(...part.items);
      });
      assert.deepStrictEqual(joined, session.items, 'part order matches the session');
      const days = new Set(session.parts.map(part => part.date));
      assert.ok(days.size > 1, 'parts of one session land on different days: ' + [...days].join(','));
    });
    assert.deepStrictEqual(made.dates, made.expected, 'days are spread by parts');

    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[data-part]');
    const shown = await p.evaluate(() => ({
      labels: [...document.querySelectorAll('#planTable tr.prow')].map(row => row.getAttribute('data-label')),
      pace: document.getElementById('planTodayStatus') && document.getElementById('planTodayStatus').querySelector('.plan-status-v').textContent,
      todoPace: !!document.getElementById('todoTodayStatus'),
      sessions: document.getElementById('planSessions').textContent
    }));
    assert.strictEqual(shown.sessions, '3');
    assert.deepStrictEqual(shown.labels.slice(0, 3), ['Session 1, Part 1 of 3', 'Session 1, Part 2 of 3', 'Session 1, Part 3 of 3']);
    assert(/parts? left to complete today/.test(shown.pace), shown.pace);
    assert.strictEqual(shown.todoPace, false);

    const firstId = made.per[0].parts[0].items[0].split(':')[1];
    const moved = await p.evaluate(skillId => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills[skillId] = { tier: 2, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      const frozen = JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
        n: s.n,
        parts: (s.parts || []).map(part => ({ n: part.n, date: part.date, items: part.items }))
      })));
      window.__skillgrove.reloadProgress();
      const block = [...document.querySelectorAll('#planTable tr[aria-current="step"]')];
      const marks = [...document.querySelectorAll('.plan-here')].map(el => el.getAttribute('data-n'));
      return {
        label: block[0] ? block[0].getAttribute('data-label') : '',
        up: block[0] ? block[0].querySelector('.plan-next-label').textContent : '',
        rows: block.map(el => el.getAttribute('data-n')),
        marks,
        frozen,
        after: JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
          n: s.n,
          parts: (s.parts || []).map(part => ({ n: part.n, date: part.date, items: part.items }))
        })))
      };
    }, firstId);
    assert.strictEqual(moved.after, moved.frozen, 'finishing a part does not recalculate or re-split the plan');
    assert.strictEqual(moved.label, 'Session 1, Part 2 of 3');
    assert.strictEqual(moved.up, 'Up next');
    assert.deepStrictEqual(moved.rows, ['1']);
    assert.deepStrictEqual(moved.marks, ['1', '1']);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 5, challenge: 5 }
      }));
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.savedPlan());
    const kept = await p.evaluate(() => {
      window.__skillgrove.reloadTiming();
      const plan = window.__skillgrove.savedPlan();
      return {
        used: window.__skillgrove.timing().override.challenge,
        parts: plan.sessions[0].parts.map(part => part.minutes),
        sessions: plan.sessions.length
      };
    });
    assert.strictEqual(kept.used, 5, 'the new estimate is loaded');
    assert.strictEqual(kept.sessions, 3);
    assert.deepStrictEqual(kept.parts, [70, 70, 70], 'a reload with new estimates leaves the saved parts');
    await p._ctx.close();
  });

  await test('a saved plan without parts stays unsplit when estimates change', async () => {
    const p = await newPage();
    const ids = ['fix-c01', 'me-m01', 'lti-def', 'cx-exp'];
    const seeded = await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      cur.exams = [{ id: 'ex-old', date: Sim.addISODays(today, 10), label: 'Old', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-old', date: Sim.addISODays(today, 10), skills: skillIds }],
        sessions: [{
          n: 1,
          date: today,
          examId: 'ex-old',
          items: skillIds.map(id => ({ type: 'skill', id, from: 0 })),
          minutes: 300,
          cumulative: 300,
          tiers: [0, 4, 0, 0, 0]
        }],
        practiceMin: 75,
        challengeMin: 75,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 1, totalMinutes: 300, practiceCount: 4, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 5, challenge: 5 }
      }));
      window.__skillgrove.reloadTiming();
      window.__skillgrove.reloadProgress();
      const plan = window.__skillgrove.savedPlan();
      return {
        sessions: plan.sessions.length,
        parts: plan.sessions[0].parts || null,
        minutes: plan.sessions[0].minutes,
        items: plan.sessions[0].items.map(it => it.id)
      };
    }, ids);
    assert.strictEqual(seeded.sessions, 1);
    assert.strictEqual(seeded.parts, null);
    assert.strictEqual(seeded.minutes, 300);
    assert.deepStrictEqual(seeded.items, ids);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.savedPlan());
    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr.prow');
    const labels = await p.$$eval('#planTable tr.prow', rows => rows.map(row => row.getAttribute('data-label')));
    assert.deepStrictEqual(labels, ['1'], 'a legacy session is not labeled as parts');
    await p.$eval('#estPractice', el => {
      el.value = '90';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const after = await p.evaluate(() => {
      const plan = window.__skillgrove.savedPlan();
      return {
        parts: plan.sessions[0].parts || null,
        minutes: plan.sessions[0].minutes,
        sessions: plan.sessions.length,
        items: plan.sessions[0].items.map(it => it.id),
        rows: [...document.querySelectorAll('#planTable tr.prow')].map(row => row.getAttribute('data-label'))
      };
    });
    assert.strictEqual(after.parts, null);
    assert.strictEqual(after.minutes, 300);
    assert.strictEqual(after.sessions, 1);
    assert.deepStrictEqual(after.items, ids);
    assert.deepStrictEqual(after.rows, ['1']);
    await p._ctx.close();
  });

  await test('planner shows the pace bar and the to-do list shows the daily goal', async () => {
    const ZERO = 'You can do it! Lock in 🔥';
    const ONE = 'great effort today! 🎉';
    const MORE = "You're on fire today!! 🤯";
    const p = await newPage();
    const ids = ['fix-c01', 'me-m01', 'lti-def'];
    await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      const session = (n, date, id) => ({
        n, date, examId: 'ex-day', items: [{ type: 'skill', id, from: 0 }], minutes: 12, cumulative: 12 * n, tiers: [0, n, 0, 0, 0]
      });
      cur.exams = [{ id: 'ex-day', date: Sim.addISODays(today, 5), label: 'Day', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-day', date: Sim.addISODays(today, 5), skills: skillIds }],
        sessions: [
          session(1, Sim.addISODays(today, -1), skillIds[0]),
          session(2, today, skillIds[1]),
          session(3, today, skillIds[2])
        ],
        practiceMin: 12,
        challengeMin: 12,
        startCounts: [3, 0, 0, 0, 0],
        scope: 3,
        totals: { sessions: 3, totalMinutes: 36, practiceCount: 3, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, ids);
    const goal = () => p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent);
    assert.strictEqual(await goal(), ZERO);
    assert.strictEqual(await p.$('#todoTodayStatus'), null);
    await p.click('#todoPlan');
    await p.waitForSelector('#planTodayStatus');
    const pace = await p.$eval('#planTodayStatus', el => ({
      text: el.querySelector('.plan-status-v').textContent,
      kind: el.className
    }));
    assert.strictEqual(pace.text, '1 session behind');
    assert.strictEqual(pace.kind, 'plan-status plan-status-behind');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTodayStatus'));

    async function finish(id) {
      await p.evaluate(skillId => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        cur.skills[skillId] = { tier: 1, lastPracticed: Date.now(), history: [] };
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        window.__skillgrove.reloadProgress();
      }, id);
    }
    await finish(ids[1]);
    assert.strictEqual(await goal(), ONE);
    await finish(ids[2]);
    assert.strictEqual(await goal(), MORE);
    const counted = await p.evaluate(() => window.__skillgrove.savedPlan().dailyDone.ids.length);
    assert.strictEqual(counted, 2);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && document.querySelector('#todoDailyGoal .todo-daily-v'));
    assert.strictEqual(await goal(), MORE, 'the daily goal survives reload');
    await p.click('#todoToggle');
    const hidden = await p.$eval('#todoDailyGoal', el => getComputedStyle(el).display);
    assert.strictEqual(hidden, 'none', 'collapsing the notebook hides the goal');
    await p.click('#todoToggle');
    assert.strictEqual(await goal(), MORE, 'a second render keeps the same message');
    const still = await p.evaluate(() => window.__skillgrove.savedPlan().dailyDone.ids.length);
    assert.strictEqual(still, 2, 'a second render does not count the blocks again');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.savedPlan.dailyDone.date = '2000-01-01';
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await goal(), ZERO, 'a new local day resets the count');
    await finish(ids[0]);
    assert.strictEqual(await goal(), ONE, 'the first completion of the new day counts once');
    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const done = cur.savedPlan.dailyDone;
      done.date = '2000-01-01';
      done.ids = done.ids.filter(id => id !== '1');
      done.seen = done.seen.filter(id => id !== '1');
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await goal(), ONE, 'a block already saved when the day changes still counts');
    assert.strictEqual(await p.$('#todoTodayStatus'), null);
    await p._ctx.close();
  });

  await test('placement info panel explains each choice and resets on the next question', async () => {
    const skills = {};
    Object.keys(BANK).forEach(id => {
      if (id === 'fix-c01' || id === 'fix-c02' || id === 'fix-c03' || id === 'fix-c04') return;
      skills[id] = { tier: 1, lastPracticed: 1, history: [] };
    });
    const p = await newPage({ version: 1, skills: skills });
    await p.setViewport({ width: 1100, height: 1200 });
    const layout = () => p.evaluate(() => {
      const btn = document.getElementById('diagInfoToggle');
      const panel = document.getElementById('diagInfoPanel');
      const actions = document.getElementById('diagActions');
      const viewW = window.innerWidth;
      const rect = node => node ? node.getBoundingClientRect() : null;
      const br = rect(btn);
      const pr = rect(panel);
      const ar = rect(actions);
      const fits = r => !!r && r.width > 0 && r.left >= -1 && r.right <= viewW + 1;
      return {
        expanded: btn ? btn.getAttribute('aria-expanded') : null,
        controls: btn ? btn.getAttribute('aria-controls') : null,
        labelledby: panel ? panel.getAttribute('aria-labelledby') : null,
        role: panel ? panel.getAttribute('role') : null,
        hidden: panel ? panel.hidden : null,
        height: pr ? pr.height : null,
        panels: document.querySelectorAll('#diagInfoPanel').length,
        toggles: document.querySelectorAll('#diagInfoToggle').length,
        btnFits: !!(btn && fits(br) && btn.scrollWidth <= btn.clientWidth + 2),
        panelFits: !!(panel && (panel.hidden || (fits(pr) && panel.scrollWidth <= panel.clientWidth + 2 && pr.height > 40))),
        choicesBelow: !!(panel && actions && (panel.hidden || pr.bottom <= ar.top + 1)),
        focused: document.activeElement ? document.activeElement.id : '',
        panelClear: (() => {
          if (!panel || panel.hidden) return true;
          const y = Math.min(Math.max(pr.top + 20, 0), window.innerHeight - 1);
          const x = Math.min(Math.max(pr.left + 16, 0), window.innerWidth - 1);
          if (pr.bottom < 8 || pr.top > window.innerHeight - 8) return true;
          const hit = document.elementFromPoint(x, y);
          return !!(hit && (hit === panel || panel.contains(hit)));
        })()
      };
    });
    const copy = () => p.evaluate(() => {
      const text = id => document.getElementById(id).textContent;
      return {
        downLabel: text('diagInfoDownLabel'),
        parallelLabel: text('diagInfoParallelLabel'),
        upLabel: text('diagInfoUpLabel'),
        doneLabel: text('diagInfoDoneLabel'),
        down: text('diagInfoDown'),
        parallel: text('diagInfoParallel'),
        up: text('diagInfoUp'),
        done: text('diagInfoDone'),
        answer: text('diagInfoAnswer'),
        score: text('diagInfoScore'),
        ask: text('diagInfoAsk'),
        summary: text('diagInfoSummary'),
        buttons: {
          down: text('diagDown'),
          parallel: text('diagParallel'),
          up: text('diagUp'),
          done: text('diagDone')
        }
      };
    });
    const shot = async name => {
      fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
      await p.evaluate(() => document.getElementById('diagInfoToggle').scrollIntoView({ block: 'start' }));
      await sleep(60);
      await p.screenshot({ path: '/opt/cursor/artifacts/' + name });
    };

    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace'));
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#quiz h2', el => el.textContent), 'Chain step 1');
    let box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.controls, 'diagInfoPanel');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.toggles, 1);

    await p.click('#diagInfoToggle');
    await shot('placement-info-desktop.png');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.role, 'region');
    assert.strictEqual(box.labelledby, 'diagInfoToggle');
    assert.strictEqual(box.panels, 1);
    assert.ok(box.btnFits, 'desktop info button fits');
    assert.ok(box.panelFits, 'desktop info panel fits');
    assert.ok(box.choicesBelow, 'desktop choices stay below the panel');
    assert.ok(box.panelClear, 'desktop info panel is not covered by the page strip');

    await p.focus('#diagInfoToggle');
    await p.keyboard.press('Space');
    box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.focused, 'diagInfoToggle');
    await p.keyboard.press('Enter');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.focused, 'diagInfoToggle');

    const info = await copy();
    assert.strictEqual(info.downLabel, info.buttons.down);
    assert.strictEqual(info.parallelLabel, info.buttons.parallel);
    assert.strictEqual(info.upLabel, info.buttons.up);
    assert.strictEqual(info.doneLabel, info.buttons.done);
    assert.strictEqual(info.buttons.down, 'I think I need to check my fundamental skills first before this');
    assert.strictEqual(info.buttons.parallel, 'I feel good about the fundamentals but I want to learn more about this problem before moving on');
    assert.strictEqual(info.buttons.up, "I feel confident about this problem, let's move forward");
    assert.strictEqual(info.buttons.done, "I'm done");
    assert(/does not change/.test(info.down));
    assert(/closest unpracticed prerequisite/.test(info.down));
    assert(/more than one level lower/.test(info.down));
    assert(/same section/.test(info.down));
    assert(/nearby depth/.test(info.down));
    assert(/placement summary opens/.test(info.down));
    assert(/does not change/.test(info.parallel));
    assert(/same depth/.test(info.parallel));
    assert(/same section/.test(info.parallel));
    assert.strictEqual(/nearby depth/.test(info.parallel), false);
    assert(/placement summary opens/.test(info.parallel));
    assert(/Level 2/.test(info.up));
    assert(/never to Mastered/.test(info.up));
    assert(/not its prerequisites/.test(info.up));
    assert(/closest unpracticed skill that builds on this one/.test(info.up));
    assert(/more than one level higher/.test(info.up));
    assert(/same section/.test(info.up));
    assert(/placement summary opens/.test(info.up));
    assert(/does not change/.test(info.done));
    assert(/saved/.test(info.done));
    assert(/placement summary/.test(info.done));
    assert(/right or wrong/.test(info.answer));
    assert(/choice buttons/.test(info.answer));
    assert(/no score/.test(info.score));
    assert(/no points/.test(info.score));
    assert(/no mastery/.test(info.score));
    assert(/mastery challenge/.test(info.score));
    assert(/fully unpracticed/.test(info.ask));
    assert(/not asked again/.test(info.ask));
    assert(/Level 2/.test(info.summary));
    assert(/Where to start/.test(info.summary));
    assert(/Level 2 or higher/.test(info.summary));

    await p.click('.opt[data-o="0"]');
    await p.waitForSelector('#feedback');
    box = await layout();
    assert.strictEqual(box.expanded, 'true', 'answering re-renders the same question with the panel still open');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.panels, 1);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'reload starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.panels, 1);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    await p.click('#diagInfoToggle');
    await shot('placement-info-mobile.png');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.ok(box.btnFits, 'mobile info button fits');
    assert.ok(box.panelFits, 'mobile info panel fits');
    assert.ok(box.choicesBelow, 'mobile choices stay below the panel');
    assert.ok(box.panelClear, 'mobile info panel is not covered by the page strip');

    await p.click('#diagDown');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'the next question starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.toggles, 1);

    await p.click('#diagInfoToggle');
    assert.strictEqual((await layout()).expanded, 'true');
    await p.click('#diagDone');
    await p.waitForSelector('#placeSummary');
    assert.strictEqual(await p.$('#diagInfoToggle'), null);
    assert.strictEqual(await p.$('#diagInfoPanel'), null);
    await p.click('#placeBack');
    await p.waitForFunction(() => {
      const quiz = document.getElementById('quiz');
      return quiz && !quiz.classList.contains('open');
    });
    assert.strictEqual(await p.$eval('#btnPlace', el => el.textContent), 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'reopening the diagnostic starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    await p.click('#diagInfoToggle');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    await p.click('#diagInfoToggle');
    box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.panels, 1);
    await p._ctx.close();
  });

  await test('queue up learning session queues only the next incomplete part', async () => {
    const ZERO = 'You can do it! Lock in 🔥';
    const p = await newPage();
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const ids = ['fix-c01', 'me-m01', 'lti-def', 'cx-exp'];
    const idsOf = () => p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id));
    await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      const skill = id => ({ type: 'skill', id, from: 0 });
      const challenge = id => ({ type: 'challenge', id, from: 1 });
      cur.exams = [{ id: 'ex-q', date: Sim.addISODays(today, 8), label: 'Queue', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-q', date: Sim.addISODays(today, 8), skills: skillIds }],
        sessions: [{
          n: 1,
          date: today,
          examId: 'ex-q',
          items: [skill(skillIds[0]), challenge(skillIds[1]), skill(skillIds[2]), skill(skillIds[3])],
          minutes: 160,
          cumulative: 160,
          tiers: [0, 4, 0, 0, 0],
          parts: [
            { n: 1, date: today, minutes: 50, items: [skill(skillIds[0]), challenge(skillIds[1])] },
            { n: 2, date: Sim.addISODays(today, 1), minutes: 40, items: [skill(skillIds[2])] },
            { n: 3, date: Sim.addISODays(today, 2), minutes: 70, items: [skill(skillIds[3])] }
          ]
        }],
        practiceMin: 40,
        challengeMin: 40,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 1, totalMinutes: 160, practiceCount: 3, challengeCount: 1 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, ids);
    await p.waitForSelector('#todoDailyGoal .todo-daily-v');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.textContent), 'Queue up learning session from exam plan');

    await p.click('#todoQueueSession');
    await p.waitForFunction(() => window.__skillgrove.todo.list().length === 2);
    const queued = await p.evaluate(() => window.__skillgrove.todo.list().map(it => ({ type: it.type, id: it.id, source: it.source })));
    assert.deepStrictEqual(queued, [
      { type: 'skill', id: ids[0], source: 'plan' },
      { type: 'challenge', id: ids[1], source: 'plan' }
    ]);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.getAttribute('aria-label')), 'Queue up learning session from exam plan');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO, 'queueing a part does not count as finishing it');
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/todo-queue-next-part.png' });

    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[aria-current="step"]');
    const here = await p.$eval('#planTable tr[aria-current="step"]', el => ({
      label: el.getAttribute('data-label'),
      part: el.getAttribute('data-part'),
      up: el.querySelector('.plan-next-label') ? el.querySelector('.plan-next-label').textContent : ''
    }));
    assert.strictEqual(here.label, 'Session 1, Part 1 of 3');
    assert.strictEqual(here.part, '1');
    assert.strictEqual(here.up, 'Up next');
    await (await p.$('#planTable tr[aria-current="step"]')).screenshot({ path: '/opt/cursor/artifacts/plan-current-part-queued.png' });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTable'));

    const second = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(second, 0, 'a second call does not queue the next part');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    await p.click('#todoQueueSession');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]], 'a second click leaves the queued part in place');

    await p.evaluate(() => window.__skillgrove.todo.remove('challenge', 'me-m01'));
    const readded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(readded, 1, 'queueing again adds only the part skill that is not already listed');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__skillgrove && document.querySelector('#todoDailyGoal .todo-daily-v'));
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]], 'the queued part survives reload');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'a queue call after reload adds nothing');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.textContent), 'Queue up learning session from exam plan');

    await p.click('#todoToggle');
    assert.strictEqual(await p.$eval('#todoDailyGoal', el => getComputedStyle(el).display), 'none', 'collapsing the notebook hides the goal');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'a queue call while the notebook is collapsed adds nothing');
    await p.click('#todoToggle');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills['fix-c01'] = { tier: 1, lastPracticed: Date.now(), history: [] };
      cur.skills['me-m01'] = { tier: 2, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.deepStrictEqual(await idsOf(), [], 'finishing the part clears its lines');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), 'great effort today! 🎉');
    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[aria-current="step"]');
    assert.strictEqual(await p.$eval('#planTable tr[aria-current="step"]', el => el.getAttribute('data-label')), 'Session 1, Part 2 of 3');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTable'));
    const advanced = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(advanced, 1);
    assert.deepStrictEqual(await idsOf(), [ids[2]], 'the next queue is only the next incomplete part');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/todo-queue-following-part.png' });

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills['lti-def'] = { tier: 1, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 1);
    assert.deepStrictEqual(await idsOf(), [ids[3]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);

    const legacy = await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills = {};
      cur.skills[skillIds[1]] = { tier: 1, lastPracticed: Date.now(), history: [] };
      cur.todo = [{ type: 'skill', id: skillIds[0], from: 0 }];
      const skill = id => ({ type: 'skill', id, from: 0 });
      cur.exams = [{ id: 'ex-old', date: Sim.addISODays(today, 8), label: 'Old', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-old', date: Sim.addISODays(today, 8), skills: skillIds }],
        sessions: [
          {
            n: 1,
            date: today,
            examId: 'ex-old',
            items: [skill(skillIds[0]), skill(skillIds[1]), skill(skillIds[2])],
            minutes: 90,
            cumulative: 90,
            tiers: [1, 2, 0, 0, 0]
          },
          {
            n: 2,
            date: Sim.addISODays(today, 1),
            examId: 'ex-old',
            items: [skill(skillIds[3])],
            minutes: 30,
            cumulative: 120,
            tiers: [0, 3, 0, 0, 0]
          }
        ],
        practiceMin: 30,
        challengeMin: 30,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 2, totalMinutes: 120, practiceCount: 4, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
      const session = window.__skillgrove.savedPlan().sessions[0];
      return { parts: session.parts || null, added: window.__skillgrove.todo.queueSession() };
    }, ids);
    assert.strictEqual(legacy.parts, null, 'the legacy session has no parts');
    assert.strictEqual(legacy.added, 1, 'only the remaining unlisted skill of the whole session is added');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[2]], 'a legacy session queues its remaining skills, not the next session');
    const legacyNext = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(legacyNext, 1, 'a second call on an unsplit session still queues the next session');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[2], ids[3]]);
    await p._ctx.close();
  });

  await test('study plan opens, keeps ready order, and a second open rebuilds the dialog', async () => {
    const p = await newPage();
    const firstOrder = await p.evaluate(() => window.__skillgrove.readyOrder().join(','));
    const secondOrder = await p.evaluate(() => window.__skillgrove.readyOrder().join(','));
    assert.strictEqual(secondOrder, firstOrder, 'a second ready-order read keeps the same sequence');
    await p.click('#todoPlan');
    await p.waitForSelector('#planBody');
    await p.evaluate(() => document.querySelector('#modal .acts .btn').click());
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p.click('#todoPlan');
    await p.waitForSelector('#planBody');
    const open = await p.evaluate(() => !!document.getElementById('planSavePlan'));
    assert.strictEqual(open, true, 'a second Plan open rebuilds the dialog');
    await p._ctx.close();
  });
}

module.exports = { modal, schedule, highlight, parts };
