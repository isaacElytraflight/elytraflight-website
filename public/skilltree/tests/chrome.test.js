/**
 * Header, toolbar, contribute modal, skill panel, and the banner.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function header(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('header holds report and tree scope without a strip', async () => {
    const p = await newPage();
    const place = () => p.evaluate(() => {
      const header = document.getElementById('appHeader');
      const fb = document.getElementById('btnFeedback');
      const scope = document.getElementById('treeScopeBtn');
      const title = document.querySelector('#appHeader h1');
      const help = document.getElementById('btnHelp');
      const fr = fb.getBoundingClientRect();
      const sr = scope.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const hr = help.getBoundingClientRect();
      const overlap = fr.width > 0 && sr.width > 0 && fr.left < sr.right - 1 && sr.left < fr.right - 1 && fr.top < sr.bottom - 1 && sr.top < fr.bottom - 1;
      return {
        strip: !!document.getElementById('strip'),
        fbText: fb.textContent,
        scopeText: scope.textContent,
        fbInHeader: header.contains(fb),
        scopeInHeader: header.contains(scope),
        fbLeft: !!(fb.closest('.hleft') && scope.closest('.hright')),
        nearTitle: !!(fb.closest('.hleft') && title.closest('.hleft') && fr.left >= tr.left - 2),
        nearHelp: !!(scope.closest('.hright') && help.closest('.hright') && Math.abs(sr.top - hr.top) < 48),
        overlap: overlap,
        fbBox: { w: fr.width, h: fr.height, r: fr.right, b: fr.bottom },
        scopeBox: { w: sr.width, h: sr.height, r: sr.right, l: sr.left, b: sr.bottom },
        vw: innerWidth,
        vh: innerHeight
      };
    });
    const desk = await place();
    assert.strictEqual(desk.strip, false);
    assert.strictEqual(desk.fbText, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(desk.scopeText, 'Tree scope');
    assert.strictEqual(desk.fbInHeader, true);
    assert.strictEqual(desk.scopeInHeader, true);
    assert.strictEqual(desk.fbLeft, true);
    assert.strictEqual(desk.nearTitle, true, JSON.stringify(desk));
    assert.strictEqual(desk.nearHelp, true, JSON.stringify(desk));
    assert.strictEqual(desk.overlap, false, JSON.stringify(desk));
    assert.ok(desk.fbBox.w > 40 && desk.fbBox.h > 16 && desk.fbBox.r <= desk.vw + 1, JSON.stringify(desk));
    assert.ok(desk.scopeBox.w > 40 && desk.scopeBox.h > 16 && desk.scopeBox.r <= desk.vw + 1 && desk.scopeBox.l >= -1, JSON.stringify(desk));

    const scopeBox = () => p.evaluate(() => {
      const back = document.getElementById('treeScopeBack');
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      return {
        hidden: back.hidden,
        expanded: document.getElementById('treeScopeBtn').getAttribute('aria-expanded'),
        top: dialog.top,
        left: dialog.left,
        right: dialog.right,
        bottom: dialog.bottom,
        cx: (dialog.left + dialog.right) / 2,
        closeTop: close.top,
        closeBottom: close.bottom,
        closeLeft: close.left,
        closeRight: close.right,
        vw: innerWidth,
        vh: innerHeight
      };
    });
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const opened = await scopeBox();
    assert.strictEqual(opened.hidden, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.ok(opened.top >= -1 && opened.bottom <= opened.vh + 1 && opened.left >= -1 && opened.right <= opened.vw + 1, JSON.stringify(opened));
    assert.ok(Math.abs(opened.cx - opened.vw / 2) < 80, JSON.stringify(opened));
    assert.ok(opened.closeTop >= opened.top - 2 && opened.closeBottom <= opened.bottom + 2, JSON.stringify(opened));
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    assert.strictEqual(await p.$eval('#treeScopeBtn', el => el.getAttribute('aria-expanded')), 'false');
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const again = await scopeBox();
    assert.strictEqual(again.hidden, false);
    assert.ok(Math.abs(again.cx - opened.cx) < 4 && Math.abs(again.top - opened.top) < 4, JSON.stringify({ opened, again }));
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await p.evaluate(() => {
      document.getElementById('treeScopeBtn').click();
      document.getElementById('treeScopeBtn').click();
    });
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true, 'a second toggle closes the popup');

    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    const feedback = await p.evaluate(() => {
      const box = document.getElementById('fbMessage').getBoundingClientRect();
      const modal = document.getElementById('modal').getBoundingClientRect();
      return { w: box.width, h: box.height, top: box.top, bottom: box.bottom, inModal: box.top >= modal.top - 2 && box.bottom <= modal.bottom + 2, vh: innerHeight };
    });
    assert.ok(feedback.w > 80 && feedback.h > 40 && feedback.top >= -1 && feedback.bottom <= feedback.vh + 1, JSON.stringify(feedback));
    assert.strictEqual(feedback.inModal, true, JSON.stringify(feedback));
    await p.keyboard.press('Escape');
    await sleep(100);

    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(200);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    const phone = await place();
    assert.strictEqual(phone.strip, false);
    assert.strictEqual(phone.fbInHeader, true);
    assert.strictEqual(phone.scopeInHeader, true);
    assert.strictEqual(phone.overlap, false, JSON.stringify(phone));
    assert.ok(phone.fbBox.w > 40 && phone.fbBox.h > 16 && phone.fbBox.r <= phone.vw + 1 && phone.fbBox.b <= phone.vh, JSON.stringify(phone));
    assert.ok(phone.scopeBox.w > 40 && phone.scopeBox.h > 16 && phone.scopeBox.r <= phone.vw + 1 && phone.scopeBox.l >= -1, JSON.stringify(phone));
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const phoneScope = await scopeBox();
    assert.ok(phoneScope.top >= -1 && phoneScope.bottom <= phoneScope.vh + 1 && phoneScope.left >= -1 && phoneScope.right <= phoneScope.vw + 1, JSON.stringify(phoneScope));
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);

    await p.setViewport({ width: 1280, height: 800 });
    await sleep(150);
    await openSkill(p, 'cs-intro');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quiz.open', { timeout: 10000 });
    await p.evaluate(() => document.getElementById('treeScopeBtn').click());
    const layered = await p.evaluate(() => {
      const quiz = document.getElementById('quiz');
      const back = document.getElementById('treeScopeBack');
      const qr = quiz.getBoundingClientRect();
      const hit = document.elementFromPoint(qr.left + Math.min(80, qr.width / 2), qr.top + 70);
      return {
        quizOpen: quiz.classList.contains('open'),
        scopeOpen: !back.hidden,
        behind: Number(getComputedStyle(back).zIndex) < Number(getComputedStyle(quiz).zIndex),
        hit: hit && hit.closest ? (hit.closest('#treeScope') ? 'scope' : (hit.closest('#quiz') ? 'quiz' : (hit.id || hit.tagName))) : 'none'
      };
    });
    assert.strictEqual(layered.quizOpen, true);
    assert.strictEqual(layered.scopeOpen, true);
    assert.strictEqual(layered.behind, true, JSON.stringify(layered));
    assert.strictEqual(layered.hit, 'quiz', JSON.stringify(layered));
    await p._ctx.close();
  });
}

async function toolbar(ctx) {
  const {
    assert,
    sleep,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('toolbar hides mastery challenges and renames placement and tutorial', async () => {
    const p = await newPage();
    const bar = await p.evaluate(() => {
      const q = document.getElementById('btnQueue');
      const place = document.getElementById('btnPlace');
      const help = document.getElementById('btnHelp');
      const contrib = document.getElementById('btnContribute');
      const fb = document.getElementById('btnFeedback');
      const qs = getComputedStyle(q);
      const qr = q.getBoundingClientRect();
      return {
        hidden: q.hidden,
        display: qs.display,
        w: qr.width,
        qCount: document.getElementById('qCount').textContent,
        place: place.textContent,
        help: help.textContent,
        helpLabel: help.getAttribute('aria-label'),
        contrib: contrib.textContent,
        beside: contrib.previousElementSibling === fb && contrib.parentElement.id === 'banner',
        sameStyle: fb.className === contrib.className
      };
    });
    assert.strictEqual(bar.hidden, true);
    assert.strictEqual(bar.display, 'none');
    assert.strictEqual(bar.w, 0);
    assert.ok(bar.qCount != null);
    assert.strictEqual(bar.place, 'Find my current skill level');
    assert.strictEqual(bar.help, 'Tutorial');
    assert.strictEqual(bar.helpLabel, 'Tutorial');
    assert.strictEqual(bar.contrib, 'Please help contribute to skill tree!');
    assert.strictEqual(bar.beside, true);
    assert.strictEqual(bar.sameStyle, true);
    await p._ctx.close();
  });

  await test('contribute modal opens, links to the repo, and closes from the button, backdrop, and escape', async () => {
    const p = await newPage();
    const open = async () => {
      await p.click('#btnContribute');
      await p.waitForSelector('#modalBack.open #contribLink');
    };
    const read = () => p.evaluate(() => {
      const back = document.getElementById('modalBack');
      const modal = document.getElementById('modal');
      const link = document.getElementById('contribLink');
      const title = document.getElementById('contribTitle');
      const mr = modal.getBoundingClientRect();
      const hit = document.elementFromPoint((mr.left + mr.right) / 2, (mr.top + mr.bottom) / 2);
      return {
        open: back.classList.contains('open'),
        modal: modal.getAttribute('aria-modal'),
        labelled: modal.getAttribute('aria-labelledby'),
        title: title && title.textContent,
        href: link && link.getAttribute('href'),
        target: link && link.getAttribute('target'),
        rel: link && link.getAttribute('rel'),
        focus: document.activeElement && document.activeElement.id,
        top: mr.top,
        bottom: mr.bottom,
        left: mr.left,
        right: mr.right,
        vh: innerHeight,
        vw: innerWidth,
        front: !!(hit && hit.closest('#modal'))
      };
    });
    await open();
    let s = await read();
    assert.strictEqual(s.open, true);
    assert.strictEqual(s.modal, 'true');
    assert.strictEqual(s.labelled, 'contribTitle');
    assert.strictEqual(s.title, 'Please help contribute to skill tree!');
    assert.strictEqual(s.href, 'https://github.com/isaacElytraflight/elytraflight-website');
    assert.strictEqual(s.target, '_blank');
    assert.strictEqual(s.rel, 'noopener noreferrer');
    assert.strictEqual(s.focus, 'contribClose');
    assert.strictEqual(s.front, true, JSON.stringify(s));
    assert.ok(s.top >= -1 && s.bottom <= s.vh + 1 && s.left >= -1 && s.right <= s.vw + 1, JSON.stringify(s));
    await p.click('#contribClose');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.getElementById('modal').getAttribute('aria-labelledby')), null);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'btnContribute');

    await open();
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'btnContribute');

    await open();
    await p.evaluate(() => {
      document.getElementById('modal').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    assert.strictEqual(await p.evaluate(() => document.getElementById('modalBack').classList.contains('open')), true);
    await p.evaluate(() => {
      document.getElementById('modalBack').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.getElementById('modal').getAttribute('aria-labelledby')), null);

    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    const stale = await p.evaluate(() => ({
      labelled: document.getElementById('modal').getAttribute('aria-labelledby'),
      contrib: !!document.getElementById('contribTitle'),
      focus: document.activeElement && document.activeElement.id
    }));
    assert.strictEqual(stale.labelled, null);
    assert.strictEqual(stale.contrib, false);
    assert.strictEqual(stale.focus, 'fbMessage');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();
  });

  function panelDetailSnap() {
    const btn = document.getElementById('panelDetailsToggle');
    const box = document.getElementById('panelDetails');
    const start = document.getElementById('startBtn');
    const read = document.getElementById('explainerBtn');
    const title = document.getElementById('panelTitle');
    const panel = document.getElementById('panel');
    const sr = start.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const tr = title.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    const summary = document.getElementById('skillSummary');
    const boxes = document.getElementById('boxList');
    const idEl = document.getElementById('panelSkillId');
    return {
      expanded: btn.getAttribute('aria-expanded'),
      label: btn.getAttribute('aria-label'),
      mark: btn.textContent,
      controls: btn.getAttribute('aria-controls'),
      hidden: box.hidden,
      idText: idEl.textContent,
      idInside: box.contains(idEl),
      summaryInside: !summary || box.contains(summary),
      boxesInside: !boxes || box.contains(boxes),
      boxes: boxes ? boxes.textContent : '',
      title: title.textContent,
      startTop: sr.top,
      startBottom: sr.bottom,
      readTop: read ? read.getBoundingClientRect().top : null,
      startVisible: sr.top >= 0 && sr.bottom <= window.innerHeight + 1,
      readVisible: !read || (read.getBoundingClientRect().top >= 0 && read.getBoundingClientRect().bottom <= window.innerHeight + 1),
      beside: br.left >= tr.right - 2 && Math.abs(br.top - tr.top) < 12 && br.right <= pr.right + 1,
      noH: panel.scrollWidth <= panel.clientWidth + 2,
      vw: window.innerWidth,
      vh: window.innerHeight
    };
  }

  await test('panel skill details toggle stays collapsed until opened and resets on skill switch', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    let s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.label, 'Show skill details');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.controls, 'panelDetails');
    assert.strictEqual(s.hidden, true);
    assert.strictEqual(s.idInside, true);
    assert.strictEqual(s.summaryInside, true);
    assert.strictEqual(s.boxesInside, true);
    assert(/id: bode/.test(s.idText));
    assert(/Boxes:/.test(s.boxes));
    assert.strictEqual(s.title, 'Bode plots: magnitude and phase');
    assert.strictEqual(s.beside, true, JSON.stringify(s));
    assert.strictEqual(s.startVisible, true, JSON.stringify(s));
    assert.strictEqual(s.readVisible, true, JSON.stringify(s));
    assert.strictEqual(s.noH, true, JSON.stringify(s));
    const collapsedStart = s.startTop;

    await clickReady(p, '#panelDetailsToggle');
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'true');
    assert.strictEqual(s.label, 'Hide skill details');
    assert.strictEqual(s.mark, '▾');
    assert.strictEqual(s.hidden, false);
    assert.ok(s.startTop >= collapsedStart - 1, JSON.stringify(s));

    await clickReady(p, '#panelDetailsToggle');
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.label, 'Show skill details');

    await clickReady(p, '#panelDetailsToggle');
    await openSkill(p, 'tf');
    s = await p.evaluate(panelDetailSnap);
    assert(/id: tf/.test(s.idText), s.idText);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.label, 'Show skill details');
    assert.strictEqual(s.hidden, true);
    assert.strictEqual(s.idInside, true);

    await clickReady(p, '#panelDetailsToggle');
    await p.evaluate(() => globalThis.SkillgroveApp.selectSkill('tf', true));
    await sleep(350);
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false', 're-render resets the disclosure');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.hidden, true);
    await p._ctx.close();
  });

  await test('panel skill details and toolbar fit a 390 by 600 phone', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await p.click('#chromeToggle');
    const bar = await p.evaluate(() => {
      const ids = ['btnFeedback', 'btnContribute', 'btnPlace', 'btnHelp', 'treeScopeBtn', 'btnProfile'];
      const nodes = ids.map(id => {
        const el = document.getElementById(id);
        const r = el.getBoundingClientRect();
        return { id, t: el.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
      });
      const header = document.getElementById('appHeader');
      const queue = document.getElementById('btnQueue').getBoundingClientRect();
      return {
        nodes,
        queueW: queue.width,
        headerScroll: header.scrollWidth <= header.clientWidth + 2,
        doc: document.documentElement.scrollWidth <= window.innerWidth + 2,
        vw: innerWidth,
        vh: innerHeight
      };
    });
    assert.strictEqual(bar.queueW, 0);
    assert.strictEqual(bar.headerScroll, true, JSON.stringify(bar));
    assert.strictEqual(bar.doc, true, JSON.stringify(bar));
    for (const n of bar.nodes) {
      assert.ok(n.w > 2 && n.h > 2, JSON.stringify(n));
      assert.ok(n.left >= -1 && n.right <= bar.vw + 1 && n.top >= -1 && n.bottom <= bar.vh + 1, JSON.stringify(n));
    }
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnPlace').t, 'Find my current skill level');
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnHelp').t, 'Tutorial');
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnContribute').t, 'Please help contribute to skill tree!');

    await openSkill(p, 'bode');
    const collapsed = await p.evaluate(panelDetailSnap);
    assert.strictEqual(collapsed.expanded, 'false');
    assert.strictEqual(collapsed.vw, 390);
    assert.strictEqual(collapsed.vh, 600);
    assert.strictEqual(collapsed.startVisible, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.readVisible, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.beside, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.noH, true, JSON.stringify(collapsed));
    await clickReady(p, '#panelDetailsToggle');
    const openDetails = await p.evaluate(panelDetailSnap);
    assert.strictEqual(openDetails.expanded, 'true');
    assert.strictEqual(openDetails.noH, true, JSON.stringify(openDetails));

    await p.evaluate(() => {
      const w = document.getElementById('warnbar');
      w.textContent = 'Storage is unavailable.';
      w.style.display = 'block';
      window.dispatchEvent(new Event('resize'));
    });
    const warn = await p.evaluate(() => {
      const w = document.getElementById('warnbar');
      const panel = document.getElementById('panel');
      const wr = w.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      const hit = document.elementFromPoint(Math.min(wr.right - 4, wr.left + 12), wr.top + wr.height / 2);
      return { shown: wr.height > 8, panelBelow: pr.top >= wr.bottom - 1, hit: !!(hit && (hit === w || w.contains(hit))) };
    });
    assert.strictEqual(warn.shown, true, JSON.stringify(warn));
    assert.strictEqual(warn.panelBelow, true, JSON.stringify(warn));
    assert.strictEqual(warn.hit, true, JSON.stringify(warn));
    await p.evaluate(() => {
      document.getElementById('warnbar').style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });

    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    for (let i = 0; i < 6; i++) {
      const spot = await p.evaluate(() => {
        const b = document.getElementById('btnPlace').getBoundingClientRect();
        const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const covered = [...document.querySelectorAll('.tour-spot')].some(el => {
          const r = el.getBoundingClientRect();
          return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
        });
        return { covered, title: document.getElementById('tourTitle').textContent, done: document.getElementById('tourNext').textContent };
      });
      assert.strictEqual(spot.covered, false, JSON.stringify(spot));
      if (spot.done === 'Done') break;
      await p.evaluate(() => document.getElementById('tourNext').click());
    }
    await p.evaluate(() => document.getElementById('tourSkip').click());
    await p.waitForFunction(() => !document.getElementById('tourRoot'));

    await p.evaluate(() => document.getElementById('btnContribute').click());
    await p.waitForSelector('#modalBack.open #contribLink');
    const modal = await p.evaluate(() => {
      const m = document.getElementById('modal').getBoundingClientRect();
      const hit = document.elementFromPoint((m.left + m.right) / 2, Math.min(m.bottom - 8, (m.top + m.bottom) / 2));
      return {
        top: m.top, bottom: m.bottom, left: m.left, right: m.right,
        vw: innerWidth, vh: innerHeight,
        front: !!(hit && hit.closest('#modal')),
        labelled: document.getElementById('modal').getAttribute('aria-labelledby')
      };
    });
    assert.strictEqual(modal.labelled, 'contribTitle');
    assert.strictEqual(modal.front, true, JSON.stringify(modal));
    assert.ok(modal.top >= -1 && modal.left >= -1 && modal.right <= modal.vw + 1 && modal.bottom <= modal.vh + 1, JSON.stringify(modal));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    const after = await p.evaluate(panelDetailSnap);
    assert.strictEqual(after.expanded, 'true', 'closing the modal does not rebuild the skill panel');
    assert.strictEqual(after.mark, '▾');
    await p._ctx.close();
  });
}

async function banner(ctx) {
  const {
    assert,
    sleep,
    newPage,
    test,
  } = ctx;
  await test('banner feedback and contribute sit side by side on desktop and wrap on a phone', async () => {
    const readPair = page => page.evaluate(() => {
      const fb = document.getElementById('btnFeedback');
      const contrib = document.getElementById('btnContribute');
      const banner = document.getElementById('banner');
      const header = document.getElementById('appHeader');
      const fr = fb.getBoundingClientRect();
      const cr = contrib.getBoundingClientRect();
      const br = banner.getBoundingClientRect();
      const overlapY = Math.min(fr.bottom, cr.bottom) - Math.max(fr.top, cr.top);
      const overlapX = Math.min(fr.right, cr.right) - Math.max(fr.left, cr.left);
      const hitId = (r) => {
        if (r.width < 2 || r.height < 2) return '';
        const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 1));
        const el = hit && hit.closest ? hit.closest('button, a') : null;
        return el ? el.id : '';
      };
      const inside = (r) => r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      return {
        sameRow: overlapY > Math.min(fr.height, cr.height) * 0.5 && cr.left >= fr.right - 1,
        stacked: cr.top >= fr.bottom - 2 && Math.abs(cr.left - fr.left) <= 8,
        overlapX,
        gap: cr.left - fr.right,
        fb: { l: fr.left, r: fr.right, t: fr.top, b: fr.bottom, w: fr.width, h: fr.height, text: fb.textContent, cls: fb.className, type: fb.getAttribute('type') },
        contrib: { l: cr.left, r: cr.right, t: cr.top, b: cr.bottom, w: cr.width, h: cr.height, text: contrib.textContent, cls: contrib.className, type: contrib.getAttribute('type') },
        bannerH: br.height,
        inside: inside(fr) && inside(cr),
        collapsed: document.documentElement.classList.contains('chrome-collapsed'),
        docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
        headerOK: header.scrollWidth <= header.clientWidth + 2,
        hitFb: hitId(fr),
        hitContrib: hitId(cr),
        vw: innerWidth,
        vh: innerHeight
      };
    });
    const spotlight = page => page.evaluate(() => {
      const fb = document.getElementById('btnFeedback').getBoundingClientRect();
      const contrib = document.getElementById('btnContribute').getBoundingClientRect();
      const cx = fb.left + fb.width / 2;
      const cy = fb.top + fb.height / 2;
      const ccx = contrib.left + contrib.width / 2;
      const ccy = contrib.top + contrib.height / 2;
      const rings = [...document.querySelectorAll('.tour-spot.ring')].map(el => el.getBoundingClientRect());
      const hit = rings.find(s => cx >= s.left && cx <= s.right && cy >= s.top && cy <= s.bottom) || null;
      const cardEl = document.getElementById('tourCard');
      const card = cardEl ? cardEl.getBoundingClientRect() : null;
      const onScreen = (r) => r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      return {
        hit: hit && { l: hit.left, r: hit.right, t: hit.top, b: hit.bottom },
        covers: !!(hit && hit.left <= fb.left + 1 && hit.right >= fb.right - 1 && hit.top <= fb.top + 1 && hit.bottom >= fb.bottom - 1),
        tight: !!(hit && hit.left >= fb.left - 14 && hit.right <= fb.right + 14 && hit.top >= fb.top - 14 && hit.bottom <= fb.bottom + 14),
        contribCenterInRing: rings.some(s => ccx >= s.left && ccx <= s.right && ccy >= s.top && ccy <= s.bottom),
        card: card && { l: card.left, r: card.right, t: card.top, b: card.bottom },
        cardOnScreen: !!(card && onScreen(card)),
        shown: fb.width > 2 && onScreen(fb) && onScreen(contrib),
        done: document.getElementById('tourNext').textContent,
        step: document.getElementById('tourStep').textContent,
        vw: innerWidth,
        vh: innerHeight
      };
    });

    const p = await newPage();
    const desk = await readPair(p);
    assert.strictEqual(desk.sameRow, true, JSON.stringify(desk));
    assert.ok(desk.gap >= 4 && desk.gap <= 12, JSON.stringify(desk));
    assert.ok(desk.bannerH <= Math.max(desk.fb.h, desk.contrib.h) + 4, JSON.stringify(desk));
    assert.ok(desk.fb.h < 40 && desk.contrib.h < 40, JSON.stringify(desk));
    assert.ok(desk.overlapX <= 0, JSON.stringify(desk));
    assert.strictEqual(desk.inside, true, JSON.stringify(desk));
    assert.strictEqual(desk.docOK, true, JSON.stringify(desk));
    assert.strictEqual(desk.headerOK, true, JSON.stringify(desk));
    assert.strictEqual(desk.hitFb, 'btnFeedback', JSON.stringify(desk));
    assert.strictEqual(desk.hitContrib, 'btnContribute', JSON.stringify(desk));
    assert.strictEqual(desk.fb.text, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(desk.contrib.text, 'Please help contribute to skill tree!');
    assert.strictEqual(desk.fb.cls, 'btn small');
    assert.strictEqual(desk.contrib.cls, 'btn small');
    assert.strictEqual(desk.fb.type, 'button');
    assert.strictEqual(desk.contrib.type, 'button');

    const zoomed = await p.evaluate(() => {
      const nodes = ['btnFeedback', 'btnContribute'].map(id => document.getElementById(id));
      nodes.forEach(el => { el.style.fontSize = '32px'; });
      const boxes = nodes.map(el => {
        const r = el.getBoundingClientRect();
        return { id: el.id, l: r.left, r: r.right, t: r.top, b: r.bottom, overflow: el.scrollWidth > el.clientWidth + 1 };
      });
      const header = document.getElementById('appHeader');
      const result = {
        boxes,
        vw: window.innerWidth,
        docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
        headerOK: header.scrollWidth <= header.clientWidth + 2
      };
      nodes.forEach(el => { el.style.fontSize = ''; });
      return result;
    });
    assert.strictEqual(zoomed.docOK, true, JSON.stringify(zoomed));
    assert.strictEqual(zoomed.headerOK, true, JSON.stringify(zoomed));
    for (const box of zoomed.boxes) {
      assert.strictEqual(box.overflow, false, JSON.stringify(box));
      assert.ok(box.l >= -1 && box.r <= zoomed.vw + 1, JSON.stringify(box));
    }
    const restored = await readPair(p);
    assert.strictEqual(restored.sameRow, true, JSON.stringify(restored));

    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await sleep(50);
    const resized = await readPair(p);
    assert.strictEqual(resized.sameRow, true, JSON.stringify(resized));
    assert.strictEqual(resized.docOK, true, JSON.stringify(resized));

    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    let lit = null;
    for (let i = 0; i < 6; i++) {
      lit = await spotlight(p);
      if (lit.hit) break;
      assert.notStrictEqual(lit.done, 'Done', JSON.stringify(lit));
      const step = lit.step;
      await p.evaluate(() => document.getElementById('tourNext').click());
      await p.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, step);
    }
    assert.ok(lit && lit.hit, JSON.stringify(lit));
    assert.strictEqual(lit.covers, true, JSON.stringify(lit));
    assert.strictEqual(lit.tight, true, JSON.stringify(lit));
    assert.strictEqual(lit.contribCenterInRing, false, JSON.stringify(lit));
    assert.strictEqual(lit.shown, true, JSON.stringify(lit));
    assert.strictEqual(lit.cardOnScreen, true, JSON.stringify(lit));
    await p.evaluate(() => document.getElementById('tourSkip').click());
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterTour = await readPair(p);
    assert.strictEqual(afterTour.sameRow, true, JSON.stringify(afterTour));
    assert.strictEqual(afterTour.hitFb, 'btnFeedback', JSON.stringify(afterTour));
    assert.strictEqual(afterTour.hitContrib, 'btnContribute', JSON.stringify(afterTour));

    await p.click('#btnContribute');
    await p.waitForSelector('#modalBack.open #contribLink');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    const collapsed = await phone.evaluate(() => ({
      collapsed: document.documentElement.classList.contains('chrome-collapsed'),
      headerDisplay: getComputedStyle(document.getElementById('appHeader')).display,
      docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
      toggle: document.getElementById('chromeToggle').getAttribute('aria-expanded'),
      label: document.getElementById('chromeToggleLabel').textContent
    }));
    assert.strictEqual(collapsed.collapsed, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.headerDisplay, 'none', JSON.stringify(collapsed));
    assert.strictEqual(collapsed.docOK, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.toggle, 'false', JSON.stringify(collapsed));
    assert.strictEqual(collapsed.label, 'Show toolbar');

    await phone.click('#chromeToggle');
    await sleep(120);
    const open = await readPair(phone);
    assert.strictEqual(open.collapsed, false, JSON.stringify(open));
    assert.strictEqual(open.docOK, true, JSON.stringify(open));
    assert.strictEqual(open.headerOK, true, JSON.stringify(open));
    assert.strictEqual(open.inside, true, JSON.stringify(open));
    assert.ok(open.overlapX <= 0, JSON.stringify(open));
    assert.ok(open.sameRow || open.stacked, JSON.stringify(open));
    if (open.sameRow) assert.ok(open.gap >= 4 && open.gap <= 16, JSON.stringify(open));
    assert.strictEqual(open.hitFb, 'btnFeedback', JSON.stringify(open));
    assert.strictEqual(open.hitContrib, 'btnContribute', JSON.stringify(open));
    assert.strictEqual(open.fb.text, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(open.contrib.text, 'Please help contribute to skill tree!');
    assert.strictEqual(await phone.$eval('#chromeToggle', el => el.getAttribute('aria-expanded')), 'true');

    await phone.click('#chromeToggle');
    await sleep(80);
    assert.strictEqual(await phone.evaluate(() => document.documentElement.classList.contains('chrome-collapsed')), true);
    assert.strictEqual(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    await phone.click('#chromeToggle');
    await sleep(120);
    const reopened = await readPair(phone);
    assert.strictEqual(reopened.sameRow, open.sameRow, JSON.stringify(reopened));
    assert.strictEqual(reopened.stacked, open.stacked, JSON.stringify(reopened));
    assert.strictEqual(reopened.docOK, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.headerOK, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.inside, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.hitFb, 'btnFeedback', JSON.stringify(reopened));
    assert.strictEqual(reopened.hitContrib, 'btnContribute', JSON.stringify(reopened));

    await phone.click('#btnHelp');
    await phone.waitForSelector('#tourReplay');
    await phone.click('#tourReplay');
    await phone.waitForSelector('#tourRoot');
    await phone.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    let phoneLit = null;
    for (let i = 0; i < 6; i++) {
      phoneLit = await spotlight(phone);
      if (phoneLit.hit) break;
      assert.notStrictEqual(phoneLit.done, 'Done', JSON.stringify(phoneLit));
      const step = phoneLit.step;
      await phone.evaluate(() => document.getElementById('tourNext').click());
      await phone.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, step);
    }
    assert.ok(phoneLit && phoneLit.hit, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.covers, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.tight, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.contribCenterInRing, false, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.shown, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.cardOnScreen, true, JSON.stringify(phoneLit));
    await phone.evaluate(() => document.getElementById('tourSkip').click());
    await phone.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterPhoneTour = await readPair(phone);
    assert.strictEqual(afterPhoneTour.docOK, true, JSON.stringify(afterPhoneTour));
    assert.strictEqual(afterPhoneTour.headerOK, true, JSON.stringify(afterPhoneTour));
    assert.strictEqual(afterPhoneTour.inside, true, JSON.stringify(afterPhoneTour));
    assert.ok(afterPhoneTour.sameRow || afterPhoneTour.stacked, JSON.stringify(afterPhoneTour));
    await phone._ctx.close();
  });
}

async function settings(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    test,
    BASE_URL,
  } = ctx;

  async function openSettings(p) {
    await p.click('#settingsBtn');
    await p.waitForSelector('#settingsPanel', { timeout: 10000 });
    await p.waitForSelector('#settingsMap[data-map-ready="leaflet"], #settingsMap[data-map-ready="svg"]', { timeout: 10000 });
  }

  await test('settings popup opens, closes, and Escape dismisses it', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$('#settingsMap'), null, 'settings DOM stays unbuilt until open');
    await openSettings(p);
    const opened = await p.evaluate(() => ({
      hidden: document.getElementById('settingsBack').hidden,
      expanded: document.getElementById('settingsBtn').getAttribute('aria-expanded'),
      title: document.getElementById('settingsTitle').textContent,
      bodyKids: document.getElementById('settingsBody').children.length,
      music: !!document.getElementById('musicToggle'),
      sound: !!document.getElementById('soundToggle')
    }));
    assert.strictEqual(opened.hidden, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.strictEqual(opened.title, 'Settings');
    assert.ok(opened.bodyKids >= 2, JSON.stringify(opened));
    assert.strictEqual(opened.music, true);
    assert.strictEqual(opened.sound, true);
    await p.keyboard.press('Escape');
    const closed = await p.evaluate(() => ({
      hidden: document.getElementById('settingsBack').hidden,
      expanded: document.getElementById('settingsBtn').getAttribute('aria-expanded'),
      bodyKids: document.getElementById('settingsBody').children.length,
      map: !!document.getElementById('settingsMap')
    }));
    assert.strictEqual(closed.hidden, true);
    assert.strictEqual(closed.expanded, 'false');
    assert.strictEqual(closed.bodyKids, 0);
    assert.strictEqual(closed.map, false);
    await openSettings(p);
    await p.click('#settingsClose');
    assert.strictEqual(await p.$eval('#settingsBack', el => el.hidden), true);
    await openSettings(p);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#settingsBack', el => el.hidden), true, 'a second Escape close still works');
    await p._ctx.close();
  });

  await test('settings sound controls keep music and mute behavior', async () => {
    const p = await newPage();
    await openSettings(p);
    const initial = await p.evaluate(() => ({
      music: document.getElementById('musicToggle').textContent,
      volume: document.getElementById('musicVolume').value,
      sound: document.getElementById('soundToggle').textContent,
      musicOn: (JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || {}).musicOn
    }));
    assert.strictEqual(initial.music, 'Music on');
    assert.strictEqual(initial.volume, '70');
    assert.strictEqual(initial.sound, 'Sound on');
    assert.ok(initial.musicOn == null);
    await p.click('#musicToggle');
    await p.$eval('#musicVolume', el => {
      el.value = '40';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.click('#soundToggle');
    const changed = await p.evaluate(() => ({
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn,
      volume: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicVolume,
      sound: JSON.parse(localStorage.getItem('skilltree.ui.v1')).sound
    }));
    assert.strictEqual(changed.musicOn, false);
    assert.strictEqual(changed.volume, 0.4);
    assert.strictEqual(changed.sound, false);
    await p._ctx.close();
  });

  await test('settings map pin syncs with latitude and longitude', async () => {
    const p = await newPage();
    await openSettings(p);
    await p.$eval('#settingsLat', el => {
      el.value = '37.87';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.$eval('#settingsLon', el => {
      el.value = '-122.27';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const typed = await p.evaluate(() => {
      const pin = document.getElementById('settingsMapPin');
      return {
        lat: document.getElementById('settingsLat').value,
        lon: document.getElementById('settingsLon').value,
        pinLat: Number(pin.getAttribute('data-lat')),
        pinLon: Number(pin.getAttribute('data-lon')),
        observer: window.SkillgroveSky.observer()
      };
    });
    assert.strictEqual(typed.lat, '37.87');
    assert.strictEqual(typed.lon, '-122.27');
    assert.ok(Math.abs(typed.pinLat - 37.87) < 0.02, JSON.stringify(typed));
    assert.ok(Math.abs(typed.pinLon + 122.27) < 0.02, JSON.stringify(typed));
    assert.ok(Math.abs(typed.observer.lat - 37.87) < 0.01);
    const map = await p.$('#settingsMap');
    const box = await map.boundingBox();
    await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    const clicked = await p.evaluate(() => ({
      lat: Number(document.getElementById('settingsLat').value),
      lon: Number(document.getElementById('settingsLon').value),
      observer: window.SkillgroveSky.observer()
    }));
    assert.ok(Math.abs(clicked.lat) < 3, JSON.stringify(clicked));
    assert.ok(Math.abs(clicked.lon) < 3, JSON.stringify(clicked));
    assert.ok(Math.abs(clicked.observer.lat - clicked.lat) < 0.05);
    await p.focus('#settingsLat');
    await p.$eval('#settingsLat', el => {
      el.value = '120';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const clamped = await p.evaluate(() => ({
      lat: document.getElementById('settingsLat').value,
      observer: window.SkillgroveSky.observer().lat
    }));
    assert.strictEqual(clamped.lat, '90.00');
    assert.ok(Math.abs(clamped.observer - 90) < 0.01);
    const edge = await map.boundingBox();
    await p.mouse.click(edge.x + 1, edge.y + edge.height * 0.5);
    const west = await p.evaluate(() => {
      const pin = document.getElementById('settingsMapPin');
      const map = document.getElementById('settingsMap').getBoundingClientRect();
      const box = pin.getBoundingClientRect();
      return {
        lat: Number(document.getElementById('settingsLat').value),
        lon: Number(document.getElementById('settingsLon').value),
        pinLon: Number(pin.getAttribute('data-lon')),
        pinLeft: box.left - map.left
      };
    });
    assert.ok(west.lon < -170, JSON.stringify(west));
    assert.ok(Math.abs(west.lat) < 8, 'a map click rewrites the focused latitude');
    assert.ok(west.pinLon < -170, JSON.stringify(west));
    assert.ok(west.pinLeft < 16, 'the antimeridian pin stays on the clicked edge');
    await p._ctx.close();
  });

  await test('settings location stays local across reload and out of progress', async () => {
    const p = await newPage();
    await openSettings(p);
    await p.$eval('#settingsLat', el => {
      el.value = '51.50';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.$eval('#settingsLon', el => {
      el.value = '-0.12';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const stored = await p.evaluate(() => {
      const progress = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || {};
      const location = JSON.parse(localStorage.getItem('skilltree.sky.location.v1') || 'null');
      return {
        location: location,
        progressKeys: Object.keys(progress),
        progressText: JSON.stringify(progress)
      };
    });
    assert.ok(Math.abs(stored.location.lat - 51.5) < 0.01, JSON.stringify(stored.location));
    assert.ok(Math.abs(stored.location.lon + 0.12) < 0.01, JSON.stringify(stored.location));
    assert.ok(!stored.progressKeys.includes('lat') && !stored.progressKeys.includes('lon') && !stored.progressKeys.includes('location'));
    assert.ok(stored.progressText.indexOf('51.5') < 0, 'progress does not carry the observer latitude');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForSelector('#settingsBtn', { timeout: 10000 });
    const reloaded = await p.evaluate(() => window.SkillgroveSky.observer());
    assert.ok(Math.abs(reloaded.lat - 51.5) < 0.01);
    assert.strictEqual(reloaded.source, 'stored');
    await openSettings(p);
    const restored = await p.evaluate(() => ({
      lat: document.getElementById('settingsLat').value,
      lon: document.getElementById('settingsLon').value,
      pinLat: Number(document.getElementById('settingsMapPin').getAttribute('data-lat')),
      pinLon: Number(document.getElementById('settingsMapPin').getAttribute('data-lon'))
    }));
    assert.strictEqual(restored.lat, '51.50');
    assert.strictEqual(restored.lon, '-0.12');
    assert.ok(Math.abs(restored.pinLat - 51.5) < 0.02, JSON.stringify(restored));
    assert.ok(Math.abs(restored.pinLon + 0.12) < 0.02, JSON.stringify(restored));
    await p._ctx.close();
  });

  await test('settings location immediately updates classic and ginkgo sky', async () => {
    async function skySnap(p) {
      return p.evaluate(() => {
        const Sky = window.SkillgroveSky;
        const date = new Date('2024-06-21T20:00:00Z');
        Sky.setClock(date);
        const place = Sky.observer(date);
        const sky = Sky.skyAt(date, place.lat, place.lon);
        const limb = Sky.moonBrightLimb(date, place.lat, place.lon);
        return {
          lat: place.lat,
          lon: place.lon,
          phase: sky.phase,
          alt: sky.alt,
          az: sky.az,
          limb: limb.zenithAngle,
          htmlPhase: document.documentElement.classList.contains('sky-day') ? 'day'
            : document.documentElement.classList.contains('sky-night') ? 'night'
            : document.documentElement.classList.contains('sky-sunrise') ? 'sunrise' : 'sunset',
          moonLimb: (document.getElementById('skyMoon') || {}).dataset
            ? document.getElementById('skyMoon').dataset.limbZenith
            : ''
        };
      });
    }

    const classic = await newPage();
    await classic.evaluate(() => window.SkillgroveSky.setClock('2024-06-21T20:00:00Z'));
    const before = await skySnap(classic);
    await openSettings(classic);
    await classic.$eval('#settingsLat', el => {
      el.value = '-33.87';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await classic.$eval('#settingsLon', el => {
      el.value = '151.21';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const after = await skySnap(classic);
    assert.ok(Math.abs(after.lat + 33.87) < 0.01, JSON.stringify(after));
    assert.ok(Math.abs(after.az - before.az) > 20 || after.phase !== before.phase, 'classic sky follows the new coordinates ' + JSON.stringify({ before: before, after: after }));
    assert.strictEqual(after.htmlPhase, after.phase);
    await classic._ctx.close();

    const ginkgo = await newPage(null, { viewport: { width: 1280, height: 800 } });
    await ginkgo.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(ginkgo);
    await ginkgo.waitForFunction(() => window.GinkgoLive && window.SkillgroveSky && document.getElementById('skySun'), { timeout: 20000 });
    await ginkgo.evaluate(() => window.SkillgroveSky.setClock('2024-06-21T20:00:00Z'));
    const gBefore = await skySnap(ginkgo);
    await openSettings(ginkgo);
    await ginkgo.$eval('#settingsLat', el => {
      el.value = '37.87';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await ginkgo.$eval('#settingsLon', el => {
      el.value = '-122.27';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const gAfter = await skySnap(ginkgo);
    assert.ok(Math.abs(gAfter.lat - 37.87) < 0.01, JSON.stringify(gAfter));
    assert.ok(Math.abs(gAfter.az - gBefore.az) > 20 || gAfter.phase !== gBefore.phase, 'ginkgo sky follows the new coordinates');
    assert.strictEqual(gAfter.htmlPhase, gAfter.phase);
    await ginkgo._ctx.close();
  });

  await test('settings popup fits a 390 by 600 phone', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await p.click('#chromeToggle');
    await openSettings(p);
    const fit = await p.evaluate(() => {
      const panel = document.getElementById('settingsPanel').getBoundingClientRect();
      const map = document.getElementById('settingsMap').getBoundingClientRect();
      const privacy = document.getElementById('settingsPrivacy').textContent;
      return {
        panel: { l: panel.left, r: panel.right, t: panel.top, b: panel.bottom, w: panel.width, h: panel.height },
        mapW: map.width,
        privacy: privacy,
        doc: document.documentElement.scrollWidth <= window.innerWidth + 2,
        vw: innerWidth,
        vh: innerHeight
      };
    });
    assert.ok(fit.panel.l >= -1 && fit.panel.r <= fit.vw + 1, JSON.stringify(fit));
    assert.ok(fit.panel.t >= -1 && fit.panel.b <= fit.vh + 1, JSON.stringify(fit));
    assert.ok(fit.mapW > 200, JSON.stringify(fit));
    assert.ok(fit.privacy.indexOf('only stored locally') >= 0);
    assert.strictEqual(fit.doc, true);
    await p._ctx.close();
  });

  await test('settings blocks quiz answers and ginkgo search while open', async () => {
    const quiz = await newPage();
    await openSkill(quiz, 'bode');
    await clickReady(quiz, '#startBtn');
    await quiz.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    await quiz.click('#quizSettingsBtn');
    await quiz.waitForSelector('#settingsPanel', { timeout: 10000 });
    await quiz.keyboard.press('1');
    await sleep(200);
    const blocked = await quiz.evaluate(() => {
      const item = window.SkillgroveApp.quiz && window.SkillgroveApp.quiz.items[window.SkillgroveApp.quiz.i];
      return {
        settings: !document.getElementById('settingsBack').hidden,
        done: !!(item && item.done),
        chosen: item ? item.chosen : null
      };
    });
    assert.strictEqual(blocked.settings, true);
    assert.strictEqual(blocked.done, false, 'a number key does not grade the hidden quiz');
    assert.strictEqual(blocked.chosen, null);
    await quiz._ctx.close();

    const ginkgo = await newPage(null, { viewport: { width: 1280, height: 800 } });
    await ginkgo.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(ginkgo);
    await ginkgo.waitForFunction(() => window.GinkgoLive && document.getElementById('settingsBtn'), { timeout: 20000 });
    await openSettings(ginkgo);
    await ginkgo.keyboard.press('/');
    await sleep(200);
    const search = await ginkgo.evaluate(() => {
      const back = document.getElementById('ginkgoSearchBack');
      return {
        settings: !document.getElementById('settingsBack').hidden,
        search: !!(back && !back.hidden)
      };
    });
    assert.strictEqual(search.settings, true);
    assert.strictEqual(search.search, false, 'slash does not open search over Settings');
    await ginkgo._ctx.close();
  });

  await test('settings map open close reopen does not duplicate the map', async () => {
    const p = await newPage();
    await openSettings(p);
    const first = await p.evaluate(() => ({
      maps: document.querySelectorAll('#settingsMap').length,
      pins: document.querySelectorAll('#settingsMapPin').length,
      ready: document.getElementById('settingsMap').getAttribute('data-map-ready')
    }));
    assert.strictEqual(first.maps, 1, JSON.stringify(first));
    assert.strictEqual(first.pins, 1, JSON.stringify(first));
    assert.strictEqual(first.ready, 'leaflet');
    await p.click('#settingsClose');
    const closed = await p.evaluate(() => ({
      map: document.getElementById('settingsMap'),
      pin: document.getElementById('settingsMapPin'),
      leaflet: document.querySelectorAll('.leaflet-container').length
    }));
    assert.strictEqual(closed.map, null);
    assert.strictEqual(closed.pin, null);
    assert.strictEqual(closed.leaflet, 0);
    await openSettings(p);
    await p.evaluate(() => window.SkillgroveApp.openSettings());
    const second = await p.evaluate(() => ({
      maps: document.querySelectorAll('#settingsMap').length,
      pins: document.querySelectorAll('#settingsMapPin').length,
      containers: document.querySelectorAll('.leaflet-container').length,
      ready: document.getElementById('settingsMap').getAttribute('data-map-ready')
    }));
    assert.strictEqual(second.maps, 1, JSON.stringify(second));
    assert.strictEqual(second.pins, 1, JSON.stringify(second));
    assert.strictEqual(second.containers, 1, JSON.stringify(second));
    assert.strictEqual(second.ready, 'leaflet');
    await p._ctx.close();
  });

  await test('settings map falls back to inline land when Leaflet fails', async () => {
    const p = await newPage(null, { failLeaflet: true });
    await openSettings(p);
    const fallback = await p.evaluate(() => {
      const map = document.getElementById('settingsMap');
      const path = map && map.querySelector('path');
      return {
        ready: map && map.getAttribute('data-map-ready'),
        svg: !!(map && map.querySelector('svg')),
        pathLen: path ? path.getAttribute('d').length : 0,
        pin: !!document.getElementById('settingsMapPin'),
        leaflet: !!window.L
      };
    });
    assert.strictEqual(fallback.ready, 'svg', JSON.stringify(fallback));
    assert.strictEqual(fallback.svg, true);
    assert.ok(fallback.pathLen > 1000, 'fallback SVG draws Natural Earth land');
    assert.strictEqual(fallback.pin, true);
    assert.strictEqual(fallback.leaflet, false);
    await p.$eval('#settingsLat', el => {
      el.value = '10';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.$eval('#settingsLon', el => {
      el.value = '20';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const typed = await p.evaluate(() => {
      const pin = document.getElementById('settingsMapPin');
      return {
        pinLat: Number(pin.getAttribute('data-lat')),
        pinLon: Number(pin.getAttribute('data-lon')),
        cx: Number(pin.getAttribute('cx')),
        cy: Number(pin.getAttribute('cy'))
      };
    });
    assert.ok(Math.abs(typed.pinLat - 10) < 0.02, JSON.stringify(typed));
    assert.ok(Math.abs(typed.pinLon - 20) < 0.02, JSON.stringify(typed));
    assert.ok(Math.abs(typed.cx - ((20 + 180) / 360) * 360) < 0.3, JSON.stringify(typed));
    assert.ok(Math.abs(typed.cy - ((90 - 10) / 180) * 180) < 0.3, JSON.stringify(typed));
    await p._ctx.close();
  });

  await test('settings map zoom keeps the California pin inside the map', async () => {
    async function placeCalifornia(p) {
      await p.$eval('#settingsLat', el => {
        el.value = '37.87';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await p.$eval('#settingsLon', el => {
        el.value = '-122.27';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    async function placePin(p, lat, lon) {
      await p.$eval('#settingsLat', (el, value) => {
        el.value = value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, lat);
      await p.$eval('#settingsLon', (el, value) => {
        el.value = value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, lon);
    }

    function pinInside(label) {
      return page => page.evaluate((name) => {
        const map = document.getElementById('settingsMap').getBoundingClientRect();
        const pin = document.getElementById('settingsMapPin').getBoundingClientRect();
        const zoom = document.querySelector('.settings-map-zoom').getBoundingClientRect();
        const inside = pin.left >= map.left - 1 && pin.right <= map.right + 1
          && pin.top >= map.top - 1 && pin.bottom <= map.bottom + 1;
        const overlaps = !(pin.right < zoom.left || pin.left > zoom.right || pin.bottom < zoom.top || pin.top > zoom.bottom);
        return {
          name: name,
          inside: inside,
          overlaps: overlaps,
          zoomOutside: zoom.top >= map.bottom - 1 && !document.querySelector('#settingsMap .leaflet-control-zoom'),
          pin: { l: pin.left, r: pin.right, t: pin.top, b: pin.bottom },
          map: { l: map.left, r: map.right, t: map.top, b: map.bottom },
          zoom: { l: zoom.left, r: zoom.right, t: zoom.top, b: zoom.bottom }
        };
      }, label);
    }

    const p = await newPage();
    await openSettings(p);
    await placeCalifornia(p);
    const before = await pinInside('before')(p);
    assert.strictEqual(before.inside, true, JSON.stringify(before));
    assert.strictEqual(before.zoomOutside, true, JSON.stringify(before));
    assert.strictEqual(before.overlaps, false, JSON.stringify(before));
    await p.click('#settingsMapZoomIn');
    const once = await pinInside('zoom in')(p);
    assert.strictEqual(once.inside, true, JSON.stringify(once));
    await p.click('#settingsMapZoomIn');
    const twice = await pinInside('zoom in again')(p);
    assert.strictEqual(twice.inside, true, JSON.stringify(twice));
    await p._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    if (await phone.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await phone.click('#chromeToggle');
    await openSettings(phone);
    await placeCalifornia(phone);
    const phonePin = await pinInside('phone')(phone);
    assert.strictEqual(phonePin.inside, true, JSON.stringify(phonePin));
    assert.strictEqual(phonePin.zoomOutside, true, JSON.stringify(phonePin));
    assert.strictEqual(phonePin.overlaps, false, 'zoom control covers the California pin on a phone');
    await placePin(phone, '-33.87', '151.21');
    const sydney = await pinInside('sydney')(phone);
    assert.strictEqual(sydney.inside, true, JSON.stringify(sydney));
    assert.strictEqual(sydney.overlaps, false, 'zoom control covers the Sydney pin on a phone');
    await phone._ctx.close();
  });

  await test('settings map SVG fallback uses the night ocean', async () => {
    const p = await newPage(null, { failLeaflet: true });
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await openSettings(p);
    const ocean = await p.evaluate(() => {
      const rect = document.querySelector('#settingsMap.settings-map-fallback rect');
      return rect ? getComputedStyle(rect).fill : '';
    });
    assert.strictEqual(ocean, 'rgb(22, 50, 74)', ocean);
    await p._ctx.close();
  });

  await test('settings map retries Leaflet CSS after a failed stylesheet load', async () => {
    const p = await newPage(null, { failLeafletCssOnce: true });
    await openSettings(p);
    assert.strictEqual(await p.$eval('#settingsMap', el => el.getAttribute('data-map-ready')), 'svg');
    await p.click('#settingsClose');
    await openSettings(p);
    const retry = await p.evaluate(() => ({
      ready: document.getElementById('settingsMap').getAttribute('data-map-ready'),
      css: [...document.querySelectorAll('link[rel="stylesheet"]')].some(link => /leaflet\.css/.test(link.href)),
      maps: document.querySelectorAll('#settingsMap').length
    }));
    assert.strictEqual(retry.ready, 'leaflet', JSON.stringify(retry));
    assert.strictEqual(retry.css, true, JSON.stringify(retry));
    assert.strictEqual(retry.maps, 1);
    await p._ctx.close();
  });
}

module.exports = { header, toolbar, banner, settings };
