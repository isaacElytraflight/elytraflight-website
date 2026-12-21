/**
 * In-quiz code box: lazy load, editing, mocked runs, timeout, grading,
 * night mode, phone layout, and teardown.
 * Loaded by test.js. ctx is the shared harness.
 */

function fixtureCodeQuestion() {
  return {
    id: 'bode-r1-q1',
    round: 1,
    type: 'code',
    prompt: 'Write add(a, b) so it returns the sum.',
    explanation: 'Add the two arguments and return that value. A print without a return leaves the tests looking at None.',
    language: 'python',
    starter_code: 'def add(a, b):\n    pass\n',
    tests: [
      { name: 'adds two numbers', code: 'assert add(2, 3) == 5' },
      { name: 'adds zeros', code: 'assert add(0, 0) == 0' }
    ],
    timeout_ms: 400,
    solution_code: 'def add(a, b):\n    return a + b\n',
    version: 1
  };
}

async function installMockRunner(p, impl) {
  await p.evaluate(async (source) => {
    if (window.SkillgroveLazy) await window.SkillgroveLazy.load('code');
    const run = eval('(' + source + ')');
    window.SkillgroveCodeRunner.registerRunner('python', {
      label: 'Python',
      run: run
    });
  }, impl.toString());
}

async function startCodeQuiz(p, question) {
  await p.evaluate((q) => {
    window.__skillgrove.qa.startQuiz('bode', 1, 'practice', [q]);
  }, question || fixtureCodeQuestion());
  await p.waitForSelector('#codeEditor');
}

function contrastRatio(fg, bg) {
  const lum = (rgb) => {
    const m = String(rgb).match(/[\d.]+/g);
    if (!m) return 0;
    const s = m.slice(0, 3).map(v => {
      const x = Number(v) / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
  };
  const hi = Math.max(lum(fg), lum(bg));
  const lo = Math.min(lum(fg), lum(bg));
  return (hi + 0.05) / (lo + 0.05);
}

async function box(ctx) {
  const { assert, newPage, openSkill, test } = ctx;

  await test('code runner stays idle on startup and on a non-code quiz', async () => {
    const p = await newPage();
    const boot = await p.evaluate(() => ({
      workers: window.SkillgroveCodeRunner ? window.SkillgroveCodeRunner.stats().workers : 0,
      live: window.SkillgroveCodeRunner ? window.SkillgroveCodeRunner.stats().liveWorker : false,
      box: !!document.getElementById('codeBox'),
      pyodide: performance.getEntriesByType('resource').some(e => /pyodide|code-worker-python/.test(e.name))
    }));
    assert.strictEqual(boot.workers, 0, JSON.stringify(boot));
    assert.strictEqual(boot.live, false);
    assert.strictEqual(boot.box, false);
    assert.strictEqual(boot.pyodide, false, 'startup fetched Pyodide or the Python worker');
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open');
    const quiz = await p.evaluate(() => ({
      workers: window.SkillgroveCodeRunner ? window.SkillgroveCodeRunner.stats().workers : 0,
      box: !!document.getElementById('codeBox'),
      pyodide: performance.getEntriesByType('resource').some(e => /pyodide|code-worker-python/.test(e.name)),
      type: document.querySelector('#quiz .opt, #quiz #numIn, #quiz #exprIn') ? 'other' : 'missing'
    }));
    assert.strictEqual(quiz.workers, 0, JSON.stringify(quiz));
    assert.strictEqual(quiz.box, false);
    assert.strictEqual(quiz.pyodide, false);
    await p._ctx.close();
  });

  await test('code box edits, indents with Tab, and Reset restores starter code', async () => {
    const p = await newPage();
    await installMockRunner(p, async () => ({ ok: true, stdout: '', stderr: '', error: null, tests: [] }));
    await startCodeQuiz(p);
    const start = await p.$eval('#codeEditor', el => el.value);
    assert.ok(start.indexOf('def add') >= 0, start);
    await p.click('#codeEditor');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyA');
    await p.keyboard.up('Control');
    await p.keyboard.type('x = 1');
    await p.keyboard.press('Tab');
    const indented = await p.$eval('#codeEditor', el => el.value);
    assert.ok(indented.indexOf('    ') >= 0, indented);
    await p.keyboard.down('Shift');
    await p.keyboard.press('Tab');
    await p.keyboard.up('Shift');
    await p.click('#codeResetBtn');
    const reset = await p.$eval('#codeEditor', el => el.value);
    assert.strictEqual(reset, fixtureCodeQuestion().starter_code);
    await p.click('#codeEditor');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyA');
    await p.keyboard.up('Control');
    await p.keyboard.press('Backspace');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    const cleared = await p.$eval('#codeEditor', el => el.value);
    assert.strictEqual(cleared, '', 'a cleared editor is not replaced with starter code');
    await p._ctx.close();
  });

  await test('Run shows passing and failing tests plus stdout and stderr', async () => {
    const p = await newPage();
    await installMockRunner(p, async (req) => {
      const pass = String(req.code).indexOf('return a + b') >= 0;
      return {
        ok: pass,
        stdout: pass ? 'ran add' : '',
        stderr: pass ? '' : 'AssertionError: boom',
        error: pass ? null : 'One or more tests failed.',
        tests: (req.tests || []).map((row, i) => ({
          name: row.name || ('Test ' + (i + 1)),
          passed: pass,
          message: pass ? 'Passed.' : 'Failed.'
        }))
      };
    });
    await startCodeQuiz(p);
    await p.click('#codeRunBtn');
    await p.waitForSelector('#codeTests .fail');
    const failed = await p.$eval('#codeStderr', el => el.textContent);
    assert.ok(failed.indexOf('AssertionError') >= 0, failed);
    await p.click('#codeEditor');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyA');
    await p.keyboard.up('Control');
    await p.keyboard.type('def add(a, b):\n    return a + b\n');
    await p.click('#codeRunBtn');
    await p.waitForSelector('#codeTests .pass');
    const out = await p.$eval('#codeStdout', el => el.textContent);
    assert.strictEqual(out, 'ran add');
    await p._ctx.close();
  });

  await test('timeout and offline errors stay retryable and do not lock the question', async () => {
    const p = await newPage();
    await installMockRunner(p, async () => ({
      ok: false,
      retryable: true,
      timedOut: true,
      stdout: '',
      stderr: '',
      error: 'The code ran too long and was stopped. You can try again.',
      tests: []
    }));
    await startCodeQuiz(p);
    await p.click('#codeRunBtn');
    await p.waitForSelector('#codeRunError');
    const timeoutText = await p.$eval('#codeRunError', el => el.textContent);
    assert.ok(/too long/.test(timeoutText), timeoutText);
    assert.ok(await p.$('#codeRetryBtn'));
    assert.strictEqual(await p.$('#feedback'), null);
    await installMockRunner(p, async () => ({
      ok: false,
      retryable: true,
      stdout: '',
      stderr: '',
      error: 'Python could not be loaded. Check your connection and try again.',
      tests: []
    }));
    await p.click('#codeRetryBtn');
    await p.waitForFunction(() => /could not be loaded/.test((document.getElementById('codeRunError') || {}).textContent || ''));
    await p._ctx.close();
  });

  await test('Python worker timeout terminates a spinning worker and stays responsive', async () => {
    const p = await newPage();
    await startCodeQuiz(p);
    const result = await p.evaluate(async () => {
      const started = Date.now();
      const run = await window.SkillgroveCodeRunner.runWorkerOp({ op: 'loop' }, 300);
      const ui = document.getElementById('codeEditor') && !document.getElementById('codeEditor').disabled;
      return { run, elapsed: Date.now() - started, ui, live: window.SkillgroveCodeRunner.stats().liveWorker };
    });
    assert.strictEqual(result.run.timedOut, true, JSON.stringify(result));
    assert.strictEqual(result.run.retryable, true);
    assert.ok(result.elapsed < 2500, 'timeout took ' + result.elapsed);
    assert.strictEqual(result.ui, true);
    assert.strictEqual(result.live, false, 'timed-out worker was not terminated');
    const ping = await p.evaluate(async () => window.SkillgroveCodeRunner.runWorkerOp({ op: 'ping' }, 2000));
    assert.strictEqual(ping.ok, true, JSON.stringify(ping));
    const queued = await p.evaluate(async () => {
      const first = window.SkillgroveCodeRunner.runWorkerOp({ op: 'loop' }, 300);
      const second = window.SkillgroveCodeRunner.runWorkerOp({ op: 'ping' }, 3000);
      return { first: await first, second: await second };
    });
    assert.strictEqual(queued.first.timedOut, true, JSON.stringify(queued));
    assert.strictEqual(queued.second.ok, true, JSON.stringify(queued));
    await p._ctx.close();
  });

  await test('Check grades a code question and review shows the reference solution', async () => {
    const p = await newPage();
    await installMockRunner(p, async (req) => {
      const pass = String(req.code).indexOf('return a + b') >= 0;
      return {
        ok: pass,
        stdout: '',
        stderr: '',
        error: pass ? null : 'One or more tests failed.',
        tests: (req.tests || []).map((row, i) => ({
          name: row.name || ('Test ' + (i + 1)),
          passed: pass,
          message: pass ? 'Passed.' : 'nope'
        }))
      };
    });
    await startCodeQuiz(p);
    await p.click('#checkBtn');
    await p.waitForSelector('#feedback.no');
    await p.evaluate(() => {
      window.__skillgrove.qa.closeQuizUI();
    });
    await startCodeQuiz(p);
    await p.click('#codeEditor');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyA');
    await p.keyboard.up('Control');
    await p.keyboard.type('def add(a, b):\n    return a + b\n');
    await p.click('#checkBtn');
    await p.waitForSelector('#feedback.ok');
    const solution = await p.$eval('#codeSolution', el => el.textContent);
    assert.ok(solution.indexOf('return a + b') >= 0, solution);
    await p._ctx.close();
  });

  await test('code box night contrast, 390x600 layout, and zero idle animations', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600 } });
    await installMockRunner(p, async () => ({
      ok: true, stdout: 'ok', stderr: '', error: null,
      tests: [{ name: 'adds two numbers', passed: true, message: 'Passed.' }]
    }));
    await startCodeQuiz(p);
    await p.click('#codeRunBtn');
    await p.waitForSelector('#codeTests .pass');
    const layout = await p.evaluate(() => {
      const editor = document.getElementById('codeEditor');
      const box = document.getElementById('codeBox');
      const rect = editor.getBoundingClientRect();
      return {
        width: rect.width,
        boxWidth: box.getBoundingClientRect().width,
        overflow: document.documentElement.scrollWidth > 390 + 1,
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    assert.ok(layout.width <= 390, JSON.stringify(layout));
    assert.ok(layout.boxWidth <= 390, JSON.stringify(layout));
    assert.strictEqual(layout.overflow, false, JSON.stringify(layout));
    await p.waitForFunction(() => document.getAnimations().filter(a => a.playState === 'running').length === 0);
    const idle = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.strictEqual(idle, 0, 'code quiz left a running animation');
    await p.evaluate(() => {
      if (window.__skillgrove && window.__skillgrove.qa) window.__skillgrove.qa.closeQuizUI();
    });
    await p.select('#nightMode', 'dark').catch(() => {});
    await p.evaluate(() => {
      document.documentElement.classList.add('night-ui');
    });
    await startCodeQuiz(p);
    await p.click('#codeRunBtn');
    await p.waitForSelector('#codeTests .pass');
    const colors = await p.evaluate(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        const cs = getComputedStyle(el);
        return { fg: cs.color, bg: cs.backgroundColor };
      };
      return {
        editor: pick('#codeEditor'),
        pass: pick('#codeTests .pass'),
        lang: pick('#codeLang'),
        running: document.getAnimations().filter(a => a.playState === 'running').length
      };
    });
    const editorRatio = contrastRatio(colors.editor.fg, colors.editor.bg);
    const passRatio = contrastRatio(colors.pass.fg, colors.pass.bg);
    const langRatio = contrastRatio(colors.lang.fg, colors.lang.bg);
    assert.ok(editorRatio >= 4.5, 'editor contrast ' + editorRatio);
    assert.ok(passRatio >= 4.5, 'pass contrast ' + passRatio);
    assert.ok(langRatio >= 4.5, 'lang contrast ' + langRatio);
    await p.waitForFunction(() => document.getAnimations().filter(a => a.playState === 'running').length === 0);
    assert.strictEqual(await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0);
    await p._ctx.close();
  });

  await test('closing the quiz disposes the runner and a second close is quiet', async () => {
    const p = await newPage();
    await startCodeQuiz(p);
    await p.evaluate(async () => {
      await window.SkillgroveCodeRunner.runWorkerOp({ op: 'ping' }, 2000);
    });
    const live = await p.evaluate(() => window.SkillgroveCodeRunner.stats().liveWorker);
    assert.strictEqual(live, true);
    await p.evaluate(() => {
      window.__skillgrove.qa.closeQuizUI();
      window.__skillgrove.qa.closeQuizUI();
    });
    const after = await p.evaluate(() => ({
      live: window.SkillgroveCodeRunner.stats().liveWorker,
      box: !!document.getElementById('codeBox'),
      open: document.body.classList.contains('quiz-open')
    }));
    assert.strictEqual(after.live, false);
    assert.strictEqual(after.box, false);
    assert.strictEqual(after.open, false);
    await startCodeQuiz(p);
    assert.ok(await p.$('#codeEditor'));
    await p._ctx.close();
  });

  await test('a late reply from a superseded run does not overwrite a newer result', async () => {
    const p = await newPage();
    await p.evaluate(async () => {
      if (window.SkillgroveLazy) await window.SkillgroveLazy.load('code');
      let n = 0;
      window.SkillgroveCodeRunner.registerRunner('python', {
        label: 'Python',
        run: () => {
          n += 1;
          const mine = n;
          return new Promise(resolve => {
            setTimeout(() => resolve({
              ok: mine === 2,
              stdout: 'run-' + mine,
              stderr: '',
              error: null,
              tests: [{ name: 'seq', passed: mine === 2, message: String(mine) }]
            }), mine === 1 ? 250 : 20);
          });
        }
      });
    });
    await startCodeQuiz(p);
    await p.click('#codeRunBtn');
    await p.click('#codeRunBtn');
    await p.waitForFunction(() => (document.getElementById('codeStdout') || {}).textContent === 'run-2');
    await new Promise(r => setTimeout(r, 300));
    const stdout = await p.$eval('#codeStdout', el => el.textContent);
    assert.strictEqual(stdout, 'run-2');
    await p._ctx.close();
  });
}

module.exports = { box };
