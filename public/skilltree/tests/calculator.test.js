/**
 * Graphing calculator: open, rows, resize, night palette, and the math preview.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function open(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('graphing calculator opens, plots, evaluates, and closes', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    const before = await p.$eval('#qPrompt', e => e.dataset.qid + '\n' + e.textContent);
    await p.type('#numIn', '1.2');
    const btn = await p.$eval('#calcBtn', e => ({
      expanded: e.getAttribute('aria-expanded'),
      label: e.getAttribute('aria-label'),
      controls: e.getAttribute('aria-controls')
    }));
    assert.strictEqual(btn.expanded, 'false');
    assert.strictEqual(btn.label, 'Open graphing calculator');
    assert.strictEqual(btn.controls, 'calcPanel');

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.$eval('#calcPanel', e => e.getAttribute('aria-label')), 'Graphing calculator');
    await p.click('#calcFn0');
    await p.keyboard.type('sin(x)', { delay: 15 });
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1.mq-editable-field');
    await p.click('#calcFn1');
    await p.keyboard.type('x/2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');
    const ink = await p.evaluate(() => {
      const c = document.getElementById('calcCanvas');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let purple = 0;
      let orange = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 40) continue;
        if (b > r + 30 && b > g + 30 && b > 120) purple++;
        if (r > 200 && g > 70 && g < 200 && b < 160 && r > b + 40) orange++;
      }
      const prompt = document.getElementById('qPrompt').getBoundingClientRect();
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const num = document.getElementById('numIn').getBoundingClientRect();
      return {
        purple, orange,
        label: c.getAttribute('aria-label'),
        promptLeftOfPanel: prompt.width > 40 && prompt.right <= panel.left + 2 && prompt.left >= quiz.left - 2,
        answerLeftOfPanel: num.width > 20 && num.right <= panel.left + 2,
        panelInside: panel.left >= quiz.left - 2 && panel.right <= quiz.right + 2 && panel.top >= quiz.top - 2 && panel.bottom <= quiz.bottom + 2
      };
    });
    assert(ink.purple > 20, 'sine curve pixels ' + ink.purple);
    assert(ink.orange > 20, 'line pixels ' + ink.orange);
    assert(/sin\(x\)/.test(ink.label) && (/\(x\)\/\(2\)/.test(ink.label) || /x\/2/.test(ink.label)), ink.label);
    assert.strictEqual(ink.promptLeftOfPanel, true, 'question stays beside the panel');
    assert.strictEqual(ink.answerLeftOfPanel, true, 'answer field stays visible');
    assert.strictEqual(ink.panelInside, true, 'panel stays in the quiz');

    await p.click('#calcExpr0');
    await p.keyboard.type('sin(pi/2)', { delay: 20 });
    await sleep(80);
    const live = await p.evaluate(() => {
      const node = document.getElementById('calcRes0');
      const field = document.getElementById('calcExpr0');
      let latex = '';
      try { latex = window.MathQuill(field).latex(); } catch (e) { latex = String(e); }
      return { text: node ? node.textContent : null, latex: latex, cls: field ? field.className : '' };
    });
    assert.strictEqual((live.text || '').trim(), '1', JSON.stringify(live));
    assert.strictEqual(await p.$('#calcEvalBtn'), null);

    await p.keyboard.press('Escape');
    await p.waitForSelector('#calcPanel[hidden]');
    assert(await p.$('#quiz.open'), 'escape closes the calculator and leaves the quiz open');
    assert.strictEqual(await p.$eval('#numIn', e => e.value), '1.2');
    assert.strictEqual(await p.$eval('#qPrompt', e => e.dataset.qid + '\n' + e.textContent), before);
    assert.strictEqual(await p.$('#feedback'), null, 'closing the calculator does not grade the question');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'false');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Open graphing calculator');

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const keptFns = await p.evaluate(() => {
      const latex = id => { try { return window.MathQuill(document.getElementById(id)).latex(); } catch (e) { return ''; } };
      return { a: latex('calcFn0'), b: latex('calcFn1') };
    });
    assert.ok(/sin/.test(keptFns.a) && /x/.test(keptFns.a), keptFns.a);
    assert.ok(/frac|x\/2/.test(keptFns.b), keptFns.b);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const sheet = await p.evaluate(() => {
      const quiz = document.getElementById('quiz');
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const leave = document.getElementById('qLeave').getBoundingClientRect();
      const qr = quiz.getBoundingClientRect();
      const input = document.getElementById('numIn');
      const top = panel.top;
      const ir = input.getBoundingClientRect();
      if (ir.bottom > top - 8) quiz.scrollTop += ir.bottom - (top - 12);
      const num = input.getBoundingClientRect();
      return {
        fullWidth: panel.width >= qr.width - 4,
        dockedBottom: Math.abs(panel.bottom - qr.bottom) <= 3,
        leaveAbove: leave.width > 10 && leave.bottom <= top + 1,
        answerAbove: num.width > 20 && num.bottom <= top + 2 && num.top >= qr.top - 2
      };
    });
    assert.strictEqual(sheet.fullWidth, true, 'narrow screens use a full-width sheet');
    assert.strictEqual(sheet.dockedBottom, true, 'narrow screens dock the sheet to the bottom');
    assert.strictEqual(sheet.leaveAbove, true, 'the question header stays above the sheet');
    assert.strictEqual(sheet.answerAbove, true, 'the answer field can scroll above the sheet');

    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.$eval('#numIn', e => e.value), '1.2');
    assert(await p.$('#quiz.open'), 'the quiz stays open after the sheet closes');

    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    for (const z of [1, 1.5, 2]) {
      await p.evaluate(zz => { document.documentElement.style.zoom = String(zz); }, z);
      await sleep(40);
      const fit = await p.evaluate(() => {
        const quiz = document.getElementById('quiz').getBoundingClientRect();
        const close = document.getElementById('calcClose').getBoundingClientRect();
        const leave = document.getElementById('qLeave').getBoundingClientRect();
        return {
          close: close.width > 10 && close.top >= quiz.top - 2 && close.left >= quiz.left - 2 && close.right <= quiz.right + 2 && close.bottom <= quiz.bottom + 2,
          leave: leave.width > 10 && leave.top >= quiz.top - 2 && leave.left >= quiz.left - 2 && leave.right <= quiz.right + 2
        };
      });
      assert.strictEqual(fit.close, true, 'close stays on screen at zoom ' + z);
      assert.strictEqual(fit.leave, true, 'leave stays on screen at zoom ' + z);
    }
    await p.evaluate(() => { document.documentElement.style.zoom = ''; });
    await p.click('#calcClose');
    await p._ctx.close();
  });
}

async function rows(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('calculator button sits beside flag and toggles across a re-render', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });

    const place = () => p.evaluate(() => {
      const tools = document.getElementById('qTools');
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const nodes = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const node = document.getElementById(id);
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return {
          id: id,
          top: r.top,
          left: r.left,
          right: r.right,
          bottom: r.bottom,
          height: r.height,
          className: node.className,
          text: node.textContent
        };
      });
      const panel = document.getElementById('calcPanel');
      const calc = document.getElementById('calcBtn');
      return {
        ids: tools ? [...tools.children].map(node => node.id) : [],
        calcInTop: !!document.querySelector('.qtop #calcBtn'),
        calcCount: document.querySelectorAll('#calcBtn').length,
        nodes: nodes,
        quizLeft: quiz.left,
        quizRight: quiz.right,
        expanded: calc.getAttribute('aria-expanded'),
        label: calc.getAttribute('aria-label'),
        hidden: panel ? panel.hidden : null,
        qid: document.getElementById('qPrompt').dataset.qid
      };
    });

    const beside = (lay, label) => {
      assert.strictEqual(lay.calcInTop, false, label + ' calculator is in the top bar');
      assert.strictEqual(lay.calcCount, 1, label + ' calculator count ' + lay.calcCount);
      assert.deepStrictEqual(lay.ids, ['flagBtn', 'calcBtn', 'tutorBtn'], label + ' ' + lay.ids.join(','));
      const flag = lay.nodes[0], calc = lay.nodes[1], tutor = lay.nodes[2];
      assert.strictEqual(flag.text, 'Flag question', label);
      [flag, calc, tutor].forEach(button => {
        const names = button.className.split(/\s+/);
        assert.ok(names.includes('btn') && names.includes('small'), label + ' ' + button.className);
        assert.ok(button.left >= lay.quizLeft - 1 && button.right <= lay.quizRight + 1, label + ' ' + button.id + ' spills');
        assert.ok(Math.abs(button.height - flag.height) <= 4, label + ' height ' + button.id);
      });
      const gap = calc.left - flag.right;
      assert.ok(Math.abs(calc.top - flag.top) <= 4, label + ' calculator is not beside flag');
      assert.ok(gap >= 4 && gap <= 16, label + ' flag gap ' + gap);
      const tutorSame = Math.abs(tutor.top - calc.top) <= 4;
      if (tutorSame) {
        const tutorGap = tutor.left - calc.right;
        assert.ok(tutorGap >= 4 && tutorGap <= 16, label + ' tutor gap ' + tutorGap);
      } else {
        assert.ok(tutor.top >= calc.bottom - 1, label + ' tutor overlaps calculator');
        assert.ok(tutor.left >= lay.quizLeft - 1, label + ' tutor left');
      }
    };

    const first = await place();
    beside(first, 'desktop');
    assert.strictEqual(first.expanded, 'false');
    assert.strictEqual(first.label, 'Open graphing calculator');
    assert.strictEqual(first.hidden, null);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Close graphing calculator');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'calcBtn');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'false');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Open graphing calculator');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');

    await p.type('#numIn', '2');
    await p.click('#checkBtn');
    await p.waitForSelector('#nextBtn');
    await sleep(80);
    const answered = await place();
    beside(answered, 'answered');
    assert.strictEqual(answered.qid, first.qid);
    assert.strictEqual(answered.expanded, 'true');
    assert.strictEqual(answered.hidden, false);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'calcBtn');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const reopened = await place();
    beside(reopened, 'reopened');
    assert.strictEqual(reopened.expanded, 'true');
    assert.strictEqual(reopened.hidden, false);
    assert.strictEqual(reopened.qid, first.qid);

    await p.click('#nextBtn');
    await p.waitForFunction(qid => {
      const prompt = document.getElementById('qPrompt');
      return prompt && prompt.dataset.qid !== qid;
    }, {}, first.qid);
    const next = await place();
    beside(next, 'next question');
    assert.notStrictEqual(next.qid, first.qid);
    assert.strictEqual(next.expanded, 'true');
    assert.strictEqual(next.hidden, false);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const again = await place();
    beside(again, 'next reopened');
    assert.strictEqual(again.qid, next.qid);
    assert.strictEqual(again.expanded, 'true');
    assert.strictEqual(again.calcInTop, false);
    assert.strictEqual(again.calcCount, 1);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const mobile = await place();
    beside(mobile, 'mobile');
    assert.strictEqual(mobile.expanded, 'false');
    assert.strictEqual(mobile.hidden, true);

    await p._ctx.close();
  });

  await test('calculator rows evaluate live, resize persists, and the tutor still fits', async () => {
    const p = await newPage();
    const fontMisses = [];
    p.on('response', res => {
      const url = res.url();
      if (res.status() === 404 && /symbola|\.woff2|mathquill\/font/i.test(url)) fontMisses.push(res.status() + ' ' + url);
    });
    p.on('requestfailed', req => {
      const url = req.url();
      if (/symbola|\.woff2|mathquill\/font/i.test(url)) fontMisses.push('failed ' + url);
    });
    await p.evaluate(() => { window.__alerted = false; window.alert = () => { window.__alerted = true; }; });
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcExpr0.mq-editable-field');
    assert.strictEqual(await p.$('#calcEvalBtn'), null, 'the Evaluate button is gone');
    assert.strictEqual(await p.$('#calcX'), null, 'x is not an inline field');

    async function typeRow(i, text, want) {
      await p.click('#calcExpr' + i);
      await p.keyboard.type(text, { delay: 15 });
      await p.waitForFunction((idx, expected) => {
        const node = document.getElementById('calcRes' + idx);
        return node && node.textContent.trim() === expected;
      }, { timeout: 4000 }, i, want);
    }

    await typeRow(0, 'a=3', '3');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr1');
    await typeRow(1, 'b=a^2', '9');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr2');
    await typeRow(2, 'a+b', '12');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr3');
    await p.click('#calcExpr3');
    await p.keyboard.type('1/', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes3');
      return node && node.classList.contains('quiet') && node.textContent.trim() === 'incomplete';
    }, { timeout: 4000 });
    await p.keyboard.type('2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcRes3').textContent.trim() === '0.5', { timeout: 4000 });
    const frac = await p.$('#calcExpr3 .mq-fraction');
    assert.ok(frac, 'a typed slash renders as a fraction');
    const side = await p.evaluate(() => {
      const field = document.getElementById('calcExpr3').getBoundingClientRect();
      const res = document.getElementById('calcRes3').getBoundingClientRect();
      return { gap: res.left - field.right, dy: Math.abs(res.top - field.top) };
    });
    assert.ok(side.gap >= -2, 'result sits to the right ' + JSON.stringify(side));
    assert.ok(side.dy < 28, 'result stays on the row ' + JSON.stringify(side));

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('4^2', { delay: 15 });
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.type('+(', { delay: 15 });
    await p.keyboard.type('\\alpha', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('_1', { delay: 15 });
    await p.keyboard.press('ArrowRight');
    await p.keyboard.type(')', { delay: 15 });
    await p.waitForFunction(() => {
      const root = document.getElementById('calcExpr4');
      return root && root.querySelector('.mq-sqrt-prefix') && root.querySelector('.mq-sup') && root.querySelector('.mq-paren') && root.querySelector('.mq-sub') && root.textContent.includes('α');
    }, { timeout: 4000 });
    const symbolaHits = await p.evaluate(() => {
      const urls = performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /symbola/i.test(name));
      let face = false;
      const walk = rules => {
        for (const rule of rules) {
          if (rule.type === CSSRule.FONT_FACE_RULE && /symbola/i.test(rule.cssText)) face = true;
          else if (rule.style && /symbola/i.test(rule.style.fontFamily || '')) face = true;
          else if (rule.cssRules) walk(rule.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { walk(sheet.cssRules); } catch (e) {}
      }
      const root = document.getElementById('calcExpr4');
      const box = root.getBoundingClientRect();
      const parts = [...root.querySelectorAll('.mq-sqrt-prefix, .mq-sqrt-stem, .mq-paren, .mq-sup, .mq-sub')].map(el => {
        const rect = el.getBoundingClientRect();
        return { w: rect.width, h: rect.height, top: rect.top - box.top };
      });
      return { urls, face, fam: getComputedStyle(root).fontFamily, boxH: box.height, parts };
    });
    assert.deepStrictEqual(symbolaHits.urls, [], 'no Symbola font request');
    assert.strictEqual(symbolaHits.face, false, 'no Symbola font-face or font-family');
    assert.ok(!/symbola/i.test(symbolaHits.fam), symbolaHits.fam);
    assert.ok(/KaTeX_Main/.test(symbolaHits.fam), symbolaHits.fam);
    assert.ok(symbolaHits.boxH > 18 && symbolaHits.boxH < 140, 'sqrt row height ' + JSON.stringify(symbolaHits));
    assert.ok(symbolaHits.parts.length >= 4 && symbolaHits.parts.every(part => part.w > 1 && part.h > 1 && part.top > -8 && part.top < symbolaHits.boxH), 'sqrt row layout ' + JSON.stringify(symbolaHits));
    assert.deepStrictEqual(fontMisses, [], 'no Symbola or font 404 while typing');
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\pi', { delay: 20 });
    await p.keyboard.press('Enter');
    await sleep(40);
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 6, 'Enter commits a command and keeps one trailing blank');
    await p.keyboard.type('a', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes4');
      return node && node.textContent.trim() === '9.424778';
    }, { timeout: 4000 });
    const piStyle = await p.evaluate(() => {
      const node = document.querySelector('#calcExpr4 .mq-nonSymbola');
      if (!node) return null;
      const cs = getComputedStyle(node);
      const letter = document.querySelector('#calcExpr1 var');
      let sawNon = false;
      let nonStyle = '';
      let sawText = false;
      let textStyle = '';
      const walk = rules => {
        for (const rule of rules) {
          if (rule.selectorText === '.mq-math-mode .mq-nonSymbola') {
            sawNon = true;
            nonStyle = rule.style.fontStyle || '';
          }
          if (rule.selectorText === '.mq-math-mode .mq-text-mode') {
            sawText = true;
            textStyle = rule.style.fontStyle || '';
          }
          if (rule.cssRules) walk(rule.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { walk(sheet.cssRules); } catch (e) {}
      }
      return {
        fam: cs.fontFamily,
        style: cs.fontStyle,
        letterStyle: letter ? getComputedStyle(letter).fontStyle : '',
        sawNon,
        nonStyle,
        sawText,
        textStyle
      };
    });
    assert.ok(piStyle && /^KaTeX_Math\b/.test(piStyle.fam), 'pi uses KaTeX_Math ' + JSON.stringify(piStyle));
    assert.strictEqual(piStyle.style, 'normal', 'pi stays upright-styled so @ and % do too');
    assert.strictEqual(piStyle.sawNon, true);
    assert.strictEqual(piStyle.nonStyle, '');
    assert.strictEqual(piStyle.sawText, true);
    assert.strictEqual(piStyle.textStyle, '', 'text mode does not force italic commands upright');
    assert.strictEqual(piStyle.letterStyle, 'italic');
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('zzz', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes4');
      return node && node.classList.contains('bad') && /unknown/.test(node.textContent);
    }, { timeout: 4000 });
    assert.strictEqual(await p.evaluate(() => window.__alerted), false, 'invalid input does not alert');
    assert.strictEqual(await p.$('.modalBack.open, #modalBack.open'), null);

    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);
    assert.strictEqual((await p.$eval('#calcRes2', e => e.textContent)).trim(), '12');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('calcExpr4')).latex()), '');
    assert.strictEqual(await p.$('#calcExpr5'), null);

    async function rowTexts() {
      return p.evaluate(() => [...document.querySelectorAll('.calc-result')].map(el => el.textContent.trim()));
    }
    const savedRows = await rowTexts();
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    const hiddenKeep = await p.evaluate(() => ({
      hidden: document.getElementById('calcPanel').hidden,
      frac: !!document.querySelector('#calcExpr3 .mq-fraction'),
      fields: document.querySelectorAll('#calcExprs .mq-editable-field').length
    }));
    assert.strictEqual(hiddenKeep.hidden, true);
    assert.strictEqual(hiddenKeep.frac, true, 'hiding the panel keeps the fraction mounted');
    assert.strictEqual(hiddenKeep.fields, 5, 'hiding the panel does not drop the fields');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'close then open keeps the rows');
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'a second close then open keeps the rows');
    assert.strictEqual(await p.$$eval('#calcPanel', els => els.length), 1);
    const reopened = await p.evaluate(() => {
      const field = document.getElementById('calcExpr3');
      const frac = field && field.querySelector('.mq-fraction');
      if (!field || !frac) return null;
      const box = field.getBoundingClientRect();
      const bar = frac.getBoundingClientRect();
      return { fw: bar.width, fh: bar.height, gap: bar.right - box.right, hidden: document.getElementById('calcPanel').hidden };
    });
    assert.ok(reopened && reopened.hidden === false && reopened.fw > 4 && reopened.fh > 8, 'fraction still laid out after reopen ' + JSON.stringify(reopened));
    assert.ok(reopened.gap < 2, 'fraction stays in the field after reopen ' + JSON.stringify(reopened));
    assert.deepStrictEqual(fontMisses, [], 'no Symbola or font 404 after reopen');

    await p.click('#calcExpr3');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('4', { delay: 15 });
    await p.waitForSelector('#calcExpr4 .mq-sqrt-prefix');
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.evaluate(() => document.getElementById('calcPanel').remove());
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr4 .mq-sqrt-prefix');
    await p.waitForFunction(() => {
      const el = document.querySelector('#calcExpr4 .mq-sqrt-prefix');
      return el && el.getBoundingClientRect().height > 8;
    }, { timeout: 4000 });
    const remounted = await p.evaluate(() => {
      const el = document.querySelector('#calcExpr4 .mq-sqrt-prefix');
      const rect = el.getBoundingClientRect();
      return { h: rect.height, transform: getComputedStyle(el).transform };
    });
    assert.ok(remounted.h > 8, 'radical keeps height after a hidden remount ' + JSON.stringify(remounted));
    assert.ok(remounted.transform && remounted.transform !== 'none', JSON.stringify(remounted));
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);
    assert.deepStrictEqual(await rowTexts(), savedRows, 'hidden remount keeps the earlier rows');

    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const gapOf = () => p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return calc.left - tutor.right;
    });
    const beforeGap = await gapOf();
    assert.ok(Math.abs(beforeGap) < 3, 'tutor starts beside the calculator, gap ' + beforeGap);

    const beforeW = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    const handle = await p.$('#calcResize');
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + Math.min(80, box.height / 2);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x - 150, y, { steps: 8 });
    await p.mouse.up();
    await sleep(40);
    const dragged = await p.evaluate(() => ({
      width: document.getElementById('calcPanel').getBoundingClientRect().width,
      stored: localStorage.getItem('skilltree.calcWidth.v1'),
      variable: document.documentElement.style.getPropertyValue('--calc-w')
    }));
    assert.ok(dragged.width > beforeW + 100, JSON.stringify(dragged));
    assert.ok(Math.abs(parseFloat(dragged.stored) - dragged.width) < 8, JSON.stringify(dragged));
    assert.strictEqual(dragged.variable, Math.round(parseFloat(dragged.stored)) + 'px');
    const afterGap = await gapOf();
    assert.ok(Math.abs(afterGap) < 3, 'tutor follows the resized calculator, gap ' + afterGap);
    const crisp = await p.evaluate(() => {
      const canvas = document.getElementById('calcCanvas');
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      return Math.abs(canvas.width - Math.round(rect.width * dpr));
    });
    assert.ok(crisp <= 1, 'the graph redraws at the new width ' + crisp);

    const touched = await p.evaluate(() => {
      const h = document.getElementById('calcResize');
      const r = h.getBoundingClientRect();
      const start = r.left + r.width / 2;
      const opts = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientY: r.top + 40 };
      h.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1, clientX: start }, opts)));
      h.dispatchEvent(new PointerEvent('pointermove', Object.assign({ buttons: 1, clientX: start - 40 }, opts)));
      h.dispatchEvent(new PointerEvent('pointerup', Object.assign({ buttons: 0, clientX: start - 40 }, opts)));
      return {
        width: document.getElementById('calcPanel').getBoundingClientRect().width,
        stored: parseFloat(localStorage.getItem('skilltree.calcWidth.v1'))
      };
    });
    assert.ok(touched.width > dragged.width + 20, JSON.stringify(touched));
    assert.ok(Math.abs(touched.stored - touched.width) < 8, JSON.stringify(touched));
    const clampBox = await (await p.$('#calcResize')).boundingBox();
    const cx = clampBox.x + clampBox.width / 2;
    const cy = clampBox.y + 30;
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(12, cy, { steps: 6 });
    await p.mouse.up();
    await sleep(40);
    const clamped = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return {
        tutorLeft: tutor.left - quiz.left,
        calcRight: quiz.right - calc.right,
        stored: parseFloat(localStorage.getItem('skilltree.calcWidth.v1')),
        width: calc.width
      };
    });
    assert.ok(clamped.tutorLeft >= -1, 'tutor stays on screen ' + JSON.stringify(clamped));
    assert.ok(clamped.calcRight >= -1, 'calculator stays on screen ' + JSON.stringify(clamped));
    assert.ok(clamped.stored + 1 >= clamped.width, JSON.stringify(clamped));
    const wide = clamped.stored;

    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    const docked = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      return Math.abs(tutor.right - quiz.right);
    });
    assert.ok(docked < 3, 'hiding the calculator returns the tutor to the edge ' + docked);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'rows survive a hide beside the tutor');
    assert.ok(Math.abs(await gapOf()) < 3, 'reopening restores the side-by-side gap');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr0');
    const restored = await p.evaluate(() => ({
      width: document.getElementById('calcPanel').getBoundingClientRect().width,
      rows: document.querySelectorAll('.calc-expr').length,
      text: document.getElementById('calcRes0').textContent.trim()
    }));
    assert.ok(Math.abs(restored.width - wide) < 8, JSON.stringify(restored));
    assert.strictEqual(restored.rows, 1, 'expressions are not kept across reload');
    assert.strictEqual(restored.text, '');

    const midBox = await (await p.$('#calcResize')).boundingBox();
    const mx = midBox.x + midBox.width / 2;
    const my = midBox.y + 36;
    await p.mouse.move(mx, my);
    await p.mouse.down();
    await p.mouse.move(mx + 80, my, { steps: 4 });
    const midWidth = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    await p.evaluate(() => document.getElementById('calcClose').click());
    await p.mouse.up();
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const keptDrag = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(keptDrag - midWidth) < 8, 'closing mid-drag keeps the new width ' + keptDrag + ' vs ' + midWidth);

    const wideHandle = await p.$('#calcResize');
    const wideBox = await wideHandle.boundingBox();
    const wx = wideBox.x + wideBox.width / 2;
    const wy = wideBox.y + 40;
    await p.mouse.move(wx, wy);
    await p.mouse.down();
    await p.mouse.move(wx - 200, wy, { steps: 4 });
    await p.mouse.up();
    const preferred = await p.evaluate(() => parseFloat(localStorage.getItem('skilltree.calcWidth.v1')));
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await sleep(40);
    const narrowed = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(narrowed < preferred - 20, 'the tutor narrows a wide panel ' + narrowed + ' vs ' + preferred);
    const clickBox = await (await p.$('#calcResize')).boundingBox();
    const jx = clickBox.x + clickBox.width / 2;
    const jy = clickBox.y + 24;
    await p.mouse.move(jx, jy);
    await p.mouse.down();
    await p.mouse.up();
    const kept = await p.evaluate(() => parseFloat(localStorage.getItem('skilltree.calcWidth.v1')));
    assert.ok(Math.abs(kept - preferred) < 1, 'a click keeps the saved width ' + kept + ' vs ' + preferred);
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel[hidden]');
    await sleep(40);
    const restoredWidth = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(restoredWidth - preferred) < 8, 'closing the tutor restores the saved width ' + restoredWidth);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const stacked = await p.evaluate(() => {
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const handle = getComputedStyle(document.getElementById('calcResize')).display;
      return {
        full: calc.width >= quiz.width - 4,
        tutorAbove: tutor.bottom <= calc.top + 2,
        handle: handle
      };
    });
    assert.strictEqual(stacked.full, true, 'the phone sheet stays full width ' + JSON.stringify(stacked));
    assert.strictEqual(stacked.tutorAbove, true, 'the tutor stays above the sheet ' + JSON.stringify(stacked));
    assert.strictEqual(stacked.handle, 'none');
    await p._ctx.close();
  });

  await test('calculator rows reorder by drag handle and keyboard', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');

    async function typeFn(i, text) {
      await p.click('#calcFn' + i);
      await p.keyboard.type(text, { delay: 12 });
    }
    async function typeExpr(i, text, want) {
      await p.click('#calcExpr' + i);
      await p.keyboard.type(text, { delay: 12 });
      await p.waitForFunction((idx, expected) => {
        const node = document.getElementById('calcRes' + idx);
        return node && node.textContent.trim() === expected;
      }, { timeout: 4000 }, i, want);
    }
    async function latexOf(id) {
      return p.$eval('#' + id, el => {
        try { return window.MathQuill(el).latex(); } catch (e) { return el.textContent; }
      });
    }
    async function dragHandle(selector, targetSelector) {
      const from = await p.$eval(selector, el => {
        const box = el.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      const to = await p.$eval(targetSelector, el => {
        const box = el.getBoundingClientRect();
        return { x: box.x + Math.min(24, box.width / 2), y: box.y + box.height / 2 };
      });
      await p.mouse.move(from.x, from.y);
      await p.mouse.down();
      await p.mouse.move(to.x, to.y, { steps: 10 });
      await p.mouse.up();
    }

    await typeFn(0, 'sin(x)');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1');
    await typeFn(1, 'x/2');
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');
    await p.click('#calcReset');
    const pinnedBefore = await p.evaluate(() => window.__skillgrove.calculator.snapshot());
    assert.strictEqual(pinnedBefore.viewPinned, true);
    const beforeColors = await p.evaluate(() => ({
      first: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(1) .calc-swatch')).backgroundColor,
      second: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(2) .calc-swatch')).backgroundColor,
      rows: window.__skillgrove.calculator.snapshot().rows
    }));
    assert.notStrictEqual(beforeColors.first, beforeColors.second);

    await p.click('#calcFn0');
    await p.keyboard.down('Shift');
    await p.keyboard.press('Home');
    await p.keyboard.up('Shift');
    const selected = await latexOf('calcFn0');
    assert.ok(/sin/.test(selected), 'selecting inside MathQuill keeps the equation ' + selected);
    await p.click('#calcFn0');
    await p.keyboard.type('+0', { delay: 12 });
    const typed = await latexOf('calcFn0');
    assert.ok(/sin/.test(typed) && /\+0/.test(typed.replace(/\s/g, '')), 'typing in MathQuill still edits the field ' + typed);
    await p.click('#calcReset');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.calculator.snapshot().viewPinned), true);

    await p.click('#calcRows .calc-row:nth-child(1) .calc-drag');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('calc-drag')), true, 'clicking a handle focuses it');
    await dragHandle('#calcRows .calc-row:nth-child(1) .calc-drag', '#calcRows .calc-row:nth-child(2)');
    await p.waitForFunction(() => {
      const rows = window.__skillgrove.calculator.snapshot().rows;
      return rows.length === 2 && /x/.test(rows[0]) && /sin/.test(rows[1]);
    }, { timeout: 4000 });
    const afterDrag = await p.evaluate(() => ({
      rows: window.__skillgrove.calculator.snapshot().rows,
      first: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(1) .calc-swatch')).backgroundColor,
      second: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(2) .calc-swatch')).backgroundColor,
      curves: document.getElementById('calcCanvas').dataset.curves,
      focused: document.activeElement && document.activeElement.classList.contains('calc-drag'),
      anim: document.getAnimations().filter(a => a.playState === 'running').length,
      pinned: window.__skillgrove.calculator.snapshot().viewPinned
    }));
    assert.ok(/x/.test(afterDrag.rows[0]) && /sin/.test(afterDrag.rows[1]), JSON.stringify(afterDrag.rows));
    assert.strictEqual(afterDrag.first, beforeColors.second, 'moved row keeps its color');
    assert.strictEqual(afterDrag.second, beforeColors.first, 'the other row keeps its color');
    assert.strictEqual(afterDrag.curves, '2');
    assert.strictEqual(afterDrag.focused, true, 'drop restores focus to the moved handle');
    assert.strictEqual(afterDrag.anim, 0, 'reorder leaves no running animation');
    assert.strictEqual(afterDrag.pinned, true, 'reorder keeps a pinned graph view');

    await dragHandle('#calcRows .calc-row:nth-child(1) .calc-drag', '#calcRows .calc-row:nth-child(2)');
    await p.waitForFunction(() => {
      const rows = window.__skillgrove.calculator.snapshot().rows;
      return rows.length === 2 && /sin/.test(rows[0]) && /x/.test(rows[1]);
    }, { timeout: 4000 });
    await dragHandle('#calcRows .calc-row:nth-child(1) .calc-drag', '#calcRows .calc-row:nth-child(2)');
    await p.waitForFunction(() => {
      const rows = window.__skillgrove.calculator.snapshot().rows;
      return rows.length === 2 && /x/.test(rows[0]) && /sin/.test(rows[1]);
    }, { timeout: 4000 });

    await p.click('#calcRows .calc-row:nth-child(1) .calc-remove');
    await p.waitForSelector('#calcFn1', { hidden: true });
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1');
    const addedColors = await p.evaluate(() => ({
      first: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(1) .calc-swatch')).backgroundColor,
      second: getComputedStyle(document.querySelector('#calcRows .calc-row:nth-child(2) .calc-swatch')).backgroundColor
    }));
    assert.notStrictEqual(addedColors.first, addedColors.second, 'a new row takes a free color ' + JSON.stringify(addedColors));
    await typeFn(1, 'sin(x)');
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');

    await typeExpr(0, 'a=3', '3');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr1');
    await typeExpr(1, 'b=a^2', '9');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr2');
    await typeExpr(2, 'a+b', '12');
    await p.waitForSelector('#calcExprs .calc-expr:nth-child(1) .calc-drag');

    await dragHandle('#calcExprs .calc-expr:nth-child(2) .calc-drag', '#calcExprs .calc-expr:nth-child(1)');
    await p.waitForFunction(() => {
      const exprs = window.__skillgrove.calculator.snapshot().exprs;
      return /b=a/.test(String(exprs[0]).replace(/\s/g, '')) && /a=3/.test(String(exprs[1]).replace(/\s/g, ''));
    }, { timeout: 4000 });
    const broken = await p.evaluate(() => ({
      exprs: window.__skillgrove.calculator.snapshot().exprs,
      r0: document.getElementById('calcRes0').textContent.trim(),
      r0bad: document.getElementById('calcRes0').classList.contains('bad'),
      r2: document.getElementById('calcRes2').textContent.trim()
    }));
    assert.ok(broken.r0bad || /unknown|undefined|not defined|Can't read|Could not/i.test(broken.r0), 'moving b=a^2 above a=3 recomputes ' + JSON.stringify(broken));

    await p.focus('#calcExprs .calc-expr:nth-child(1) .calc-drag');
    await p.keyboard.press('ArrowDown');
    await p.waitForFunction(() => {
      const exprs = window.__skillgrove.calculator.snapshot().exprs;
      return /a=3/.test(String(exprs[0]).replace(/\s/g, '')) && /b=a/.test(String(exprs[1]).replace(/\s/g, ''));
    });
    await p.waitForFunction(() => document.getElementById('calcRes2').textContent.trim() === '12');
    const restored = await p.evaluate(() => ({
      r0: document.getElementById('calcRes0').textContent.trim(),
      r1: document.getElementById('calcRes1').textContent.trim(),
      r2: document.getElementById('calcRes2').textContent.trim(),
      live: document.getElementById('calcLive').textContent,
      handle: document.activeElement && document.activeElement.getAttribute('aria-label')
    }));
    assert.strictEqual(restored.r0, '3');
    assert.strictEqual(restored.r1, '9');
    assert.strictEqual(restored.r2, '12');
    assert.ok(/moved to position/.test(restored.live), restored.live);
    assert.ok(/Reorder expression 2/.test(restored.handle), restored.handle);

    await p.keyboard.press('ArrowUp');
    await p.waitForFunction(() => /b=a/.test(String(window.__skillgrove.calculator.snapshot().exprs[0]).replace(/\s/g, '')));
    await p.keyboard.down('Alt');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.up('Alt');
    await p.waitForFunction(() => /a=3/.test(String(window.__skillgrove.calculator.snapshot().exprs[0]).replace(/\s/g, '')));
    await p.waitForFunction(() => document.getElementById('calcRes2').textContent.trim() === '12');

    const saved = await p.evaluate(() => window.__skillgrove.calculator.snapshot());
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    const reopened = await p.evaluate(() => window.__skillgrove.calculator.snapshot());
    assert.deepStrictEqual(reopened.rows, saved.rows, 'close then open keeps graph row order');
    assert.deepStrictEqual(reopened.exprs, saved.exprs, 'close then open keeps evaluation row order');
    assert.strictEqual(await p.$eval('#calcRes2', el => el.textContent.trim()), '12');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    const afterReload = await p.evaluate(() => window.__skillgrove.calculator.snapshot());
    assert.deepStrictEqual(afterReload.rows, [''], 'reload starts a fresh calculator session');
    await p._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    await openSkill(phone, 'cs-intro');
    await phone.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await clickReady(phone, '#startBtn');
    await phone.waitForSelector('#numIn', { timeout: 10000 });
    await phone.click('#calcBtn');
    await phone.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    await phone.click('#calcFn0');
    await phone.keyboard.type('sin(x)', { delay: 12 });
    await phone.click('#calcAdd');
    await phone.waitForSelector('#calcFn1');
    await phone.click('#calcFn1');
    await phone.keyboard.type('x/2', { delay: 12 });
    await phone.waitForSelector('#calcRows .calc-drag');
    await phone.$eval('#calcExpr0', el => el.scrollIntoView({ block: 'center' }));
    await phone.click('#calcExpr0');
    await phone.keyboard.type('a=3', { delay: 12 });
    await phone.waitForFunction(() => {
      const node = document.getElementById('calcRes0');
      return node && node.textContent.trim() === '3';
    }, { timeout: 4000 });
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('#calcExpr1');
    await phone.click('#calcExpr1');
    await phone.keyboard.type('b=a^2', { delay: 12 });
    await phone.waitForFunction(() => {
      const node = document.getElementById('calcRes1');
      return node && node.textContent.trim() === '9';
    }, { timeout: 4000 });
    await phone.waitForSelector('#calcExprs .calc-drag');
    await phone.$eval('#calcRows .calc-drag', el => el.scrollIntoView({ block: 'center' }));
    const fit = await phone.evaluate(() => {
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const handles = [...document.querySelectorAll('#calcPanel .calc-drag')].map(el => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          w: box.width,
          h: box.height,
          inPanelX: box.left >= panel.left - 1 && box.right <= panel.right + 1,
          touch: style.touchAction,
          color: style.color
        };
      });
      const shown = document.querySelector('#calcRows .calc-drag').getBoundingClientRect();
      const shownInside = shown.left >= panel.left - 1 && shown.right <= panel.right + 1 && shown.top >= panel.top - 1 && shown.bottom <= panel.bottom + 1;
      return {
        night: document.documentElement.classList.contains('night-ui'),
        vw: window.innerWidth,
        vh: window.innerHeight,
        panelFits: panel.left >= -1 && panel.right <= window.innerWidth + 1 && panel.bottom <= window.innerHeight + 1,
        handles,
        shownInside
      };
    });
    assert.strictEqual(fit.night, true);
    assert.strictEqual(fit.vw, 390);
    assert.strictEqual(fit.vh, 600);
    assert.strictEqual(fit.panelFits, true, JSON.stringify(fit));
    assert.ok(fit.handles.length >= 2, 'phone night calculator shows drag handles');
    assert.strictEqual(fit.shownInside, true, JSON.stringify(fit));
    fit.handles.forEach(handle => {
      assert.ok(handle.w >= 24 && handle.h >= 24, JSON.stringify(handle));
      assert.strictEqual(handle.inPanelX, true, JSON.stringify(handle));
      assert.strictEqual(handle.touch, 'none');
    });

    const touchMoved = await phone.evaluate(() => {
      const handle = document.querySelector('#calcRows .calc-row:nth-child(1) .calc-drag');
      const target = document.querySelector('#calcRows .calc-row:nth-child(2)');
      const from = handle.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true };
      handle.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1, clientX: from.x + from.width / 2, clientY: from.y + from.height / 2 }, opts)));
      handle.dispatchEvent(new PointerEvent('pointermove', Object.assign({ buttons: 1, clientX: to.x + 20, clientY: to.bottom - 2 }, opts)));
      handle.dispatchEvent(new PointerEvent('pointerup', Object.assign({ buttons: 0, clientX: to.x + 20, clientY: to.bottom - 2 }, opts)));
      return window.__skillgrove.calculator.snapshot().rows;
    });
    assert.ok(/x/.test(touchMoved[0]) && /sin/.test(touchMoved[1]), 'touch drag reorders graph rows ' + JSON.stringify(touchMoved));
    await phone._ctx.close();
  });
}

async function graph(ctx) {
  const {
    assert,
    sleep,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('calculator tab adopts night palette and canvas', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await p.evaluate(() => window.SkillgroveSky.setPref('light'));
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    await p.click('#calcFn0');
    await p.keyboard.type('sin(x)', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '1');
    const sample = () => p.evaluate(() => {
      const panel = document.getElementById('calcPanel');
      const canvas = document.getElementById('calcCanvas');
      const field = document.getElementById('calcFn0');
      const ctx = canvas.getContext('2d');
      const pixel = ctx.getImageData(2, 2, 1, 1).data;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let purple = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 40) continue;
        if (b > r + 30 && b > g + 30 && b > 120) purple++;
      }
      return {
        night: document.documentElement.classList.contains('night-ui'),
        panelBg: getComputedStyle(panel).backgroundColor,
        fieldBg: getComputedStyle(field).backgroundColor,
        fieldColor: getComputedStyle(field).color,
        canvasBg: [pixel[0], pixel[1], pixel[2]],
        purple: purple
      };
    });
    const contrast = (fgSel, bgSel) => p.evaluate((fgSel, bgSel) => {
      const parse = raw => {
        const m = raw.match(/[\d.]+/g);
        if (!m) return [0, 0, 0];
        return m.slice(0, 3).map(Number);
      };
      const lumOf = rgb => {
        const s = rgb.map(v => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const fg = lumOf(parse(getComputedStyle(document.querySelector(fgSel)).color));
      const bg = lumOf(parse(getComputedStyle(document.querySelector(bgSel)).backgroundColor));
      const hi = Math.max(fg, bg);
      const lo = Math.min(fg, bg);
      return (hi + 0.05) / (lo + 0.05);
    }, fgSel, bgSel);

    const day = await sample();
    assert.strictEqual(day.panelBg, 'rgb(255, 255, 255)', JSON.stringify(day));
    assert.deepStrictEqual(day.canvasBg, [255, 255, 255], JSON.stringify(day));
    assert.ok(day.purple > 20, 'day curve pixels ' + day.purple);
    assert.ok(await contrast('#calcFn0', '#calcFn0') >= 4.5, 'day math field');

    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await p.waitForFunction(() => document.documentElement.classList.contains('night-ui'));
    await p.waitForFunction(() => {
      const canvas = document.getElementById('calcCanvas');
      const pixel = canvas.getContext('2d').getImageData(2, 2, 1, 1).data;
      return pixel[0] < 40 && pixel[1] < 40 && pixel[2] < 50;
    });
    const night = await sample();
    assert.strictEqual(night.panelBg, 'rgb(20, 26, 38)', JSON.stringify(night));
    assert.notStrictEqual(night.panelBg, day.panelBg);
    assert.ok(night.canvasBg[0] < 40 && night.canvasBg[2] < 50, JSON.stringify(night));
    assert.ok(night.purple > 20, 'night curve pixels ' + night.purple);
    assert.ok(await contrast('#calcFn0', '#calcFn0') >= 4.5, 'night math field');
    assert.ok(await contrast('#calcPanel h2', '#calcPanel') >= 4.5, 'night calculator title');
    assert.ok(await contrast('#numIn', '#numIn') >= 4.5, 'night quiz number field');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1');
    assert.ok(await contrast('#calcRows .calc-row:nth-child(2) .calc-ph', '#calcFn1') >= 4.5, 'night function placeholder');
    await p.click('#calcExpr0');
    await p.keyboard.type('1/0', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes0');
      return node && node.classList.contains('bad');
    });
    assert.strictEqual(await p.$eval('#calcRes0', el => getComputedStyle(el).color), 'rgb(229, 72, 77)');

    await p.evaluate(() => window.SkillgroveSky.setPref('dark'));
    const second = await sample();
    assert.deepStrictEqual(second.canvasBg, night.canvasBg, 'a second night redraw keeps the night canvas');

    await p.evaluate(() => window.SkillgroveSky.setPref('light'));
    await p.waitForFunction(() => {
      const canvas = document.getElementById('calcCanvas');
      const pixel = canvas.getContext('2d').getImageData(2, 2, 1, 1).data;
      return pixel[0] > 250 && pixel[1] > 250 && pixel[2] > 250;
    });
    const restored = await sample();
    assert.strictEqual(restored.panelBg, day.panelBg, JSON.stringify({ day, restored }));
    assert.deepStrictEqual(restored.canvasBg, day.canvasBg, JSON.stringify({ day, restored }));
    await p._ctx.close();

    const phonePage = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    await openSkill(phonePage, 'cs-intro');
    await phonePage.evaluate(() => window.SkillgroveSky.setPref('dark'));
    await clickReady(phonePage, '#startBtn');
    await phonePage.waitForSelector('#numIn', { timeout: 10000 });
    await phonePage.click('#calcBtn');
    await phonePage.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    const phone = await phonePage.evaluate(() => {
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const field = document.getElementById('calcFn0').getBoundingClientRect();
      const canvas = document.getElementById('calcCanvas').getBoundingClientRect();
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        night: document.documentElement.classList.contains('night-ui'),
        panelFits: panel.left >= -1 && panel.right <= window.innerWidth + 1 && panel.bottom <= window.innerHeight + 1,
        fieldFits: field.left >= panel.left - 1 && field.right <= panel.right + 1,
        canvasFits: canvas.width > 40 && canvas.left >= panel.left - 1 && canvas.right <= panel.right + 1
      };
    });
    assert.strictEqual(phone.vw, 390);
    assert.strictEqual(phone.vh, 600);
    assert.strictEqual(phone.night, true);
    assert.strictEqual(phone.panelFits, true, JSON.stringify(phone));
    assert.strictEqual(phone.fieldFits, true, JSON.stringify(phone));
    assert.strictEqual(phone.canvasFits, true, JSON.stringify(phone));
    await phonePage._ctx.close();
  });

  await test('calculator graph functions render math and reflow after reopen', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcFn0.mq-editable-field');
    assert.strictEqual(await p.$eval('#calcRows .calc-ph', el => el.textContent), 'sin(x) or y = x^2');
    await p.click('#calcFn0');
    await p.keyboard.type('y=x^2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '1');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1.mq-editable-field');
    await p.click('#calcFn1');
    await p.keyboard.type('x/2', { delay: 15 });
    await p.waitForSelector('#calcFn1 .mq-fraction');
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn2.mq-editable-field');
    await p.click('#calcFn2');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('x', { delay: 15 });
    await p.waitForSelector('#calcFn2 .mq-sqrt-prefix');
    await p.waitForFunction(() => Number(document.getElementById('calcCanvas').dataset.curves) >= 3);
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn3.mq-editable-field');
    await p.click('#calcFn3');
    await p.keyboard.type('pi*x', { delay: 15 });
    await p.waitForFunction(() => {
      const field = document.getElementById('calcFn3');
      return field && field.textContent.includes('π') && Number(document.getElementById('calcCanvas').dataset.curves) >= 4;
    }, { timeout: 4000 });
    const label = await p.$eval('#calcCanvas', el => el.getAttribute('aria-label'));
    assert.ok(/x\^\(2\)|x\^2/.test(label), label);
    assert.ok(/\(x\)\/\(2\)|x\/2/.test(label), label);

    async function fractionBox() {
      return p.evaluate(() => {
        const frac = document.querySelector('#calcFn1 .mq-fraction');
        const field = document.getElementById('calcFn1').getBoundingClientRect();
        const bar = frac.getBoundingClientRect();
        const panel = document.getElementById('calcPanel').getBoundingClientRect();
        return { w: bar.width, h: bar.height, gap: bar.right - field.right, fieldW: field.width, panelW: panel.width, hidden: document.getElementById('calcPanel').hidden };
      });
    }
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn1 .mq-fraction');
    const reopened = await fractionBox();
    assert.strictEqual(reopened.hidden, false);
    assert.ok(reopened.w > 4 && reopened.h > 8, JSON.stringify(reopened));
    assert.ok(reopened.gap < 2, JSON.stringify(reopened));
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn2 .mq-sqrt-prefix');
    const second = await fractionBox();
    assert.ok(second.w > 4 && second.h > 8, JSON.stringify(second));
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const phone = await fractionBox();
    assert.ok(phone.fieldW > 40 && phone.fieldW <= phone.panelW + 2, JSON.stringify(phone));
    await p._ctx.close();
  });

  await test('calculator keeps one clickable trailing evaluation row', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcExpr0.mq-editable-field');
    const initial = await p.evaluate(() => ({
      n: document.querySelectorAll('.calc-expr').length,
      tail: document.querySelector('.calc-expr').classList.contains('calc-expr-tail'),
      cue: getComputedStyle(document.querySelector('#calcExprs .calc-ph')).display,
      text: document.querySelector('#calcExprs .calc-ph').textContent,
      clear: document.getElementById('calcExprDel0').textContent
    }));
    assert.strictEqual(initial.n, 1);
    assert.strictEqual(initial.tail, true);
    assert.notStrictEqual(initial.cue, 'none');
    assert.strictEqual(initial.text, 'type an expression');
    assert.strictEqual(initial.clear, 'Clear');

    await p.click('#calcExpr0');
    await p.keyboard.type('2+2', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2 && document.getElementById('calcRes0').textContent.trim() === '4');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement && document.activeElement.closest('#calcExpr1'));
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 2, 'Enter focuses the trailing row');
    await p.keyboard.type('5', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 3 && document.getElementById('calcRes1').textContent.trim() === '5');
    await p.click('#calcExpr1');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement && document.activeElement.closest('#calcExpr2'));
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 3, 'Enter does not add a second trailing blank');

    await p.click('#calcExpr0');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 4);
    const inserted = await p.evaluate(() => {
      const latex = id => window.MathQuill(document.getElementById(id)).latex();
      const blanks = [0, 1, 2, 3].map(i => !latex('calcExpr' + i));
      return { blanks: blanks, trailing: document.querySelectorAll('.calc-expr-tail').length };
    });
    assert.deepStrictEqual(inserted.blanks, [false, true, false, true]);
    assert.strictEqual(inserted.trailing, 1);

    await p.click('#calcExprDel1');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 3);
    await p.click('#calcExprDel1');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2);
    await p.click('#calcExprDel0');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 1);
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('calcExpr0')).latex()), '');
    assert.strictEqual(await p.$eval('#calcExprDel0', el => el.textContent), 'Clear');
    await p.click('#calcExprDel0');
    await sleep(40);
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);

    await p.click('#calcExpr0');
    await p.keyboard.type('9', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2);
    await p.evaluate(() => window.__skillgrove.calculator.reset());
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 1 && window.MathQuill(document.getElementById('calcExpr0')).latex() === '');
    await p.evaluate(() => window.__skillgrove.calculator.reset());
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr0');
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);
    await p.click('#calcClose');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) .calc-expr-tail');
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    const phone = await p.evaluate(() => {
      const row = document.querySelector('.calc-expr-tail').getBoundingClientRect();
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      return { w: row.width, left: row.left, right: row.right, panelLeft: panel.left, panelRight: panel.right };
    });
    assert.ok(phone.w > 40 && phone.left >= phone.panelLeft - 2 && phone.right <= phone.panelRight + 2, JSON.stringify(phone));
    await p._ctx.close();
  });

  await test('calculator pan redraws and a second open still plots', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#calcBtn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    await p.click('#calcFn0');
    await p.keyboard.type('sin(x)', { delay: 10 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '1');
    const beforePan = await p.evaluate(() => window.__skillgrove.calculator.snapshot().view.x0);
    await p.focus('#calcCanvas');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction((prev) => {
      const view = window.__skillgrove.calculator.snapshot().view;
      return view && view.x0 !== prev && document.getElementById('calcCanvas').dataset.curves === '1';
    }, {}, beforePan);
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcCanvas');
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '1');
    await p._ctx.close();
  });
}

module.exports = { open, rows, graph };
