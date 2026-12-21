/**
 * Export and import merge, and progress that moves off a retired skill id.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function transfer(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    newPage: openPage,
    store,
    T,
    now,
    DAY,
    test,
  } = ctx;
  /** Export and import stay synchronous once skilltree-io.js is present. */
  async function newPage(seed, opts) {
    const p = await openPage(seed, opts);
    await p.evaluate(() => window.SkillgroveLazy.load('io'));
    return p;
  }
  await test('export / import merge', async () => {
    const p = await newPage(T({ bode: { tier: 2, lastPracticed: now - 2 * DAY, history: [] } }));
    const exported = await p.evaluate(() => {
      return new Promise(resolve => {
        const orig = URL.createObjectURL;
        URL.createObjectURL = blob => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsText(blob);
          return 'blob:fake';
        };
        document.getElementById('btnExport').click();
        URL.createObjectURL = orig;
      });
    });
    const exp = JSON.parse(exported);
    assert.strictEqual(exp.skills.bode.tier, 2);
    assert.ok(Array.isArray(exp.exams));
    
    exp.skills['lti-def'] = { tier: 3, lastPracticed: now - 1 * DAY, history: [] };
    exp.exams = [{ id: 'ex-import', date: '2026-12-01', box: 'me132' }];
    exp.skills.bode.tier = 1;
    exp.scope = { v: 2, boxes: ['ee105-ucb'] };
    
    const p2 = await newPage(T({ bode: { tier: 2, lastPracticed: now - 2 * DAY, history: [] } }));
    await p2.evaluate(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const file = new File([blob], 'test.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('fileIn');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, JSON.stringify(exp));
    await sleep(500);
    await p2.click('#impMerge');
    await sleep(300);
    
    const s = await store(p2);
    assert.strictEqual(s.skills.bode.tier, 2);
    assert.strictEqual(s.skills['lti-def'].tier, 3);
    assert.deepStrictEqual(s.exams, [{ id: 'ex-import', date: '2026-12-01', box: 'me132' }]);
    const importedFocus = await p2.evaluate(() => ({
      hidden: document.getElementById('focusPrompt').hidden,
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope()
    }));
    assert.strictEqual(importedFocus.hidden, true, 'a scoped import hides the pick-courses prompt');
    assert.strictEqual(importedFocus.focus, 'ee105');
    assert.deepStrictEqual(importedFocus.scope, ['ee105-ucb']);

    const emptyFile = JSON.stringify({
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: now, history: [] } },
      scope: { v: 2, boxes: [] }
    });
    await p2.evaluate(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const file = new File([blob], 'empty-focus.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('fileIn');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, emptyFile);
    await sleep(400);
    await p2.click('#impReplace');
    await sleep(50);
    const emptied = await p2.evaluate(() => ({
      prompt: document.getElementById('focusPrompt').hidden,
      panel: document.getElementById('scopePanel').hidden,
      focus: new URLSearchParams(location.search).get('focus'),
      exams: window.__skillgrove.exams.list()
    }));
    assert.strictEqual(emptied.prompt, false, 'an empty-focus import shows the pick-courses prompt');
    assert.strictEqual(emptied.panel, false, 'the course checklist stays open after the import click');
    assert.strictEqual(emptied.focus, '');
    assert.deepStrictEqual(emptied.exams, [], 'replacing progress drops exam dates that were only on this device');
    
    await p._ctx.close();
    await p2._ctx.close();
  });
}

async function retired(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    newPage,
    store,
    T,
    now,
    DAY,
    test,
  } = ctx;
  await test('local progress on retired ids moves to the survivor and stays there', async () => {
    const p = await newPage(T({
      saturation: { tier: 2, lastPracticed: now - 5 * DAY, history: [{ t: now - 5 * DAY, round: 2, correct: 2, total: 3, passed: true }] },
      'square-law': { tier: 4, lastPracticed: now - DAY, history: [{ t: now - DAY, round: 4, correct: 3, total: 3, passed: true }] },
      'bjt-gain': { tier: 3, lastPracticed: now - 2 * DAY, history: [{ t: now - 2 * DAY, round: 3, correct: 2, total: 3, passed: true }] },
      margins: { tier: 2, lastPracticed: now - 4 * DAY, history: [{ t: now - 4 * DAY, round: 2, correct: 2, total: 3, passed: true }] },
      'not-a-skill': { tier: 1, lastPracticed: now - 3 * DAY, history: [] }
    }));
    const s = await store(p);
    assert.strictEqual(s.skills.saturation, undefined);
    assert.strictEqual(s.skills['bjt-gain'], undefined);
    assert.strictEqual(s.skills['square-law'].tier, 4, 'survivor keeps the higher tier');
    assert.strictEqual(s.skills['square-law'].lastPracticed, now - DAY, 'later practice time wins');
    assert.strictEqual(s.skills['square-law'].history.length, 2, 'both histories are kept');
    assert.strictEqual(s.skills['bjt-action'].tier, 3);
    assert.strictEqual(s.skills['bjt-action'].lastPracticed, now - 2 * DAY);
    assert.strictEqual(s.skills.margins, undefined);
    assert.strictEqual(s.skills.stability.tier, 2, 'margins progress merges into stability');
    assert.strictEqual(s.skills.stability.lastPracticed, now - 4 * DAY);
    assert.strictEqual(s.skills['lti-circuits'], undefined, 'a new application skill starts at zero');
    assert.strictEqual(s.skills['not-a-skill'].tier, 1, 'unrelated ids are preserved');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    const again = await store(p);
    assert.strictEqual(again.skills.saturation, undefined);
    assert.deepStrictEqual(again.skills['square-law'], s.skills['square-law']);
    assert.deepStrictEqual(again.skills['bjt-action'], s.skills['bjt-action']);
    await p._ctx.close();
  });

  await test('signed-in sync migrates retired ids on both devices before merging', async () => {
    const p = await newPage();
    const result = await p.evaluate((now) => {
      const retired = window.__skillgrove.retired();
      const merge = window.SkillgroveAuth.mergeProgress;
      const day = 86400000;
      const local = { version: 1, skills: {
        saturation: { tier: 2, lastPracticed: now - 5 * day, history: [{ t: 1, passed: true }] },
        'body-amp': { tier: 1, lastPracticed: now - 9 * day, history: [{ t: 4, passed: false }] }
      }};
      const remote = { version: 1, skills: {
        'square-law': { tier: 1, lastPracticed: now - 8 * day, history: [{ t: 2, passed: true }] },
        saturation: { tier: 3, lastPracticed: now - day, history: [{ t: 3, passed: true }] },
        'cd-real': { tier: 4, lastPracticed: now - 2 * day, history: [{ t: 5, passed: true }] }
      }};
      const once = window.SkillgroveMigrate.combineMigratedProgress(local, remote, retired, merge);
      const twice = window.SkillgroveMigrate.combineMigratedProgress(once.progress, once.progress, retired, merge);
      return {
        keys: Object.keys(once.progress.skills).sort(),
        square: once.progress.skills['square-law'],
        cd: once.progress.skills.cd,
        changed: once.changed,
        again: twice.changed,
        same: JSON.stringify(twice.progress.skills) === JSON.stringify(once.progress.skills)
      };
    }, now);
    assert.deepStrictEqual(result.keys, ['cd', 'square-law']);
    assert.strictEqual(result.square.tier, 3);
    assert.strictEqual(result.square.lastPracticed, now - DAY);
    assert.strictEqual(result.square.history.length, 3);
    assert.strictEqual(result.cd.tier, 4);
    assert.strictEqual(result.cd.lastPracticed, now - 2 * DAY);
    assert.strictEqual(result.changed, true);
    assert.strictEqual(result.again, false);
    assert.strictEqual(result.same, true);
    await p._ctx.close();
  });
}

module.exports = { transfer, retired };
