/**
 * Guided tour, phone chrome, and the tour on a virtual row.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function guided(ctx) {
  const {
    assert,
    sleep,
    openTreeScope,
    newPage,
    now,
    openSkill,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  function overlapArea(a, b) {
    if (!a || !b || a.w < 2 || b.w < 2) return 0;
    const iw = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const ih = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return iw > 0 && ih > 0 ? iw * ih : 0;
  }
  async function tourReady(p) {
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady, { timeout: 10000 });
  }
  async function tourFrame(p) {
    return p.evaluate(() => {
      const cardEl = document.getElementById('tourCard');
      const cr = cardEl.getBoundingClientRect();
      const box = el => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
      };
      const dock = sel => {
        const el = document.querySelector(sel);
        return el ? box(el) : null;
      };
      return {
        card: box(cardEl),
        buttons: [...cardEl.querySelectorAll('button')].map(el => Object.assign(box(el), { id: el.id, text: el.textContent })),
        spots: [...document.querySelectorAll('.tour-spot')].map(el => Object.assign(box(el), { ring: el.classList.contains('ring') })),
        step: document.getElementById('tourStep').textContent,
        title: document.getElementById('tourTitle').textContent,
        roots: document.querySelectorAll('#tourRoot').length,
        bodyPE: document.body.style.pointerEvents,
        htmlPE: document.documentElement.style.pointerEvents,
        vw: window.innerWidth,
        vh: window.innerHeight,
        todo: dock('#todoBook'),
        zoom: dock('.zoomctl'),
        chrome: dock('#chromeBar'),
        header: dock('#appHeader')
      };
    });
  }

  async function chromeSnap(p) {
    return p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {};
      const btn = document.getElementById('chromeToggle');
      return {
        collapsed: document.documentElement.classList.contains('chrome-collapsed'),
        expanded: btn.getAttribute('aria-expanded'),
        label: document.getElementById('chromeToggleLabel').textContent,
        pref: Object.prototype.hasOwnProperty.call(ui, 'chromeCollapsed') ? ui.chromeCollapsed : null,
        tour: ui.tour == null ? null : ui.tour
      };
    });
  }
  function assertTourInView(frame, label) {
    const slop = 2;
    const c = frame.card;
    assert.ok(c.w > 40 && c.h > 40, label + ' card ' + JSON.stringify(c));
    assert.ok(c.left >= -slop && c.top >= -slop && c.right <= frame.vw + slop && c.bottom <= frame.vh + slop, label + ' card offscreen ' + JSON.stringify(frame));
    assert.strictEqual(frame.roots, 1, label + ' root count');
    frame.buttons.forEach(b => {
      assert.ok(b.w > 20 && b.h >= 32, label + ' button size ' + JSON.stringify(b));
      assert.ok(b.left >= c.left - slop && b.right <= c.right + slop && b.top >= c.top - slop && b.bottom <= c.bottom + slop, label + ' button clipped ' + JSON.stringify(b));
      assert.ok(b.left >= -slop && b.top >= -slop && b.right <= frame.vw + slop && b.bottom <= frame.vh + slop, label + ' button offscreen ' + b.id);
    });
    frame.spots.forEach(s => {
      assert.ok(s.w > 4 && s.h > 4, label + ' spot ' + JSON.stringify(s));
      assert.ok(s.left >= -slop && s.top >= -slop && s.right <= frame.vw + slop && s.bottom <= frame.vh + slop, label + ' spot offscreen ' + JSON.stringify(s));
    });
  }

  await test('guided tour: brand-new visitor finishes with next, back, and done', async () => {
    const p = await openClassic(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourRoot');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.step, '1 / 5');
    assert.strictEqual(frame.title, 'Skill tree');
    assert.strictEqual(await p.$eval('#tourBack', el => el.disabled), true);
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Next');
    assertTourInView(frame, 'desktop step 1');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'callout overlaps the to-do dock');
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, 'callout overlaps zoom');

    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Tree scope');
    await p.click('#tourBack');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '1 / 5');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Skill tree');
    for (let i = 0; i < 4; i++) await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '5 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Done');
    await p.click('#tourBack');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '4 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Next');
    await p.evaluate(() => window.__skillgrove.refreshAll());
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Profile and to-do');
    await p.setViewport({ width: 1100, height: 720 });
    await sleep(80);
    frame = await tourFrame(p);
    assertTourInView(frame, 'resized');
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '5 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Done');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const saved = await p.evaluate(() => ({
      tour: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour,
      progress: JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null')
    }));
    assert.strictEqual(saved.tour, 'done');
    assert.ok(!saved.progress || saved.progress.tour == null, 'tour state stays out of progress');
    assert.strictEqual(await p.evaluate(() => document.body.style.pointerEvents), '');
    assert.strictEqual(await p.evaluate(() => document.documentElement.style.pointerEvents), '');
    await p.reload({ waitUntil: 'networkidle0' });
    await tourReady(p);
    assert.strictEqual(await p.$('#tourRoot'), null, 'reload does not auto-show a finished tour');
    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();
  });

  await test('guided tour: legacy progress is not auto-started and prefs stay', async () => {
    const legacy = {
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: 1700000000000, history: [] } },
      nightMode: 'dark',
      musicOn: false,
      legacyKeep: true
    };
    const p = await openClassic(legacy, { showTour: true, ui: { view: 'tree', legacyUi: 'keep' } });
    await tourReady(p);
    await sleep(200);
    assert.strictEqual(await p.$('#tourRoot'), null, 'a saved profile does not auto-start the tour');
    const stored = await p.evaluate(() => ({
      progress: JSON.parse(localStorage.getItem('skilltree.progress.v1')),
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1')),
      night: document.getElementById('nightMode').value,
      music: String((JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || {}).musicOn !== false)
    }));
    assert.strictEqual(stored.progress.legacyKeep, true);
    assert.strictEqual(stored.progress.nightMode, 'dark');
    assert.strictEqual(stored.progress.musicOn, false);
    assert.strictEqual(stored.progress.skills.bode.tier, 2);
    assert.ok(stored.progress.tour == null, 'the legacy progress object is not given a tour field');
    assert.strictEqual(stored.ui.legacyUi, 'keep');
    assert.strictEqual(stored.ui.view, 'tree');
    assert.ok(stored.ui.tour == null, 'seeing a legacy profile does not write a tour flag');
    assert.strictEqual(stored.night, 'dark');
    assert.strictEqual(stored.music, 'false');
    await p._ctx.close();
  });

  await test('guided tour: skip and escape dismiss without trapping clicks', async () => {
    const skipped = await openClassic(null, { showTour: true });
    await tourReady(skipped);
    await skipped.waitForSelector('#tourSkip');
    await skipped.click('#tourSkip');
    await skipped.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await skipped.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'skipped');
    assert.strictEqual(await skipped.evaluate(() => document.body.style.pointerEvents), '');
    assert.strictEqual(await skipped.evaluate(() => document.documentElement.style.pointerEvents), '');
    await skipped.click('#treeScopeBtn');
    await skipped.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    await skipped.keyboard.press('Escape');
    await skipped.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await skipped.reload({ waitUntil: 'networkidle0' });
    await tourReady(skipped);
    assert.strictEqual(await skipped.$('#tourRoot'), null, 'skip stays dismissed across reload');
    await skipped._ctx.close();

    const escaped = await openClassic(null, { showTour: true });
    await tourReady(escaped);
    await escaped.waitForSelector('#tourRoot');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await escaped.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'skipped');
    assert.strictEqual(await escaped.evaluate(() => document.body.style.pointerEvents), '');
    await escaped.click('#btnHelp');
    await escaped.waitForSelector('#modalBack.open #tourReplay');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await escaped.$('#tourRoot'), null, 'escape after dismiss does not reopen the tour');
    await escaped._ctx.close();
  });

  await test('guided tour: help replay starts cleanly a second time', async () => {
    const p = await openClassic(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourSkip');
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    const replayLabel = await p.$eval('#tourReplay', el => el.textContent);
    assert.strictEqual(replayLabel, 'Replay tour');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '1 / 5');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open #tourReplay');
    await p.click('#tourReplay');
    await p.waitForFunction(() => document.querySelectorAll('#tourRoot').length === 1 && document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    assertTourInView(await tourFrame(p), 'replay');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await p.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'done');
    await p._ctx.close();
  });

  await test('guided tour: phone width keeps the callout on screen and skips hidden targets', async () => {
    const p = await openClassic(null, { showTour: true, viewport: { width: 390, height: 600 } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.title, 'Skill tree');
    assert.strictEqual(frame.step, '1 / 5', 'expanded toolbar keeps every intro step: ' + frame.step);
    assert.strictEqual(await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed')), false);
    assertTourInView(frame, 'phone');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'phone callout overlaps the to-do dock ' + JSON.stringify(frame));
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, 'phone callout overlaps zoom');
    if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, 'phone callout overlaps the toolbar toggle');
    if (frame.header && frame.header.h > 2) assert.strictEqual(overlapArea(frame.card, frame.header), 0, 'phone callout overlaps the toolbar');
    const placeWidth = await p.$eval('#btnPlace', el => el.getBoundingClientRect().width);
    assert.ok(placeWidth > 2, 'placement is visible while the tour expands the toolbar');

    await p.evaluate(() => {
      document.getElementById('treeView').style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });
    await p.waitForFunction(() => document.getElementById('tourTitle').textContent === 'Tree scope');
    frame = await tourFrame(p);
    assert.strictEqual(frame.step, '1 / 4', frame.step);
    assertTourInView(frame, 'phone after hidden tree');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'callout still clears the notebook');
    const gone = await p.evaluate(() => document.getElementById('tourRoot').querySelectorAll('.tour-spot').length);
    assert.ok(gone >= 1, 'a visible target still has a spotlight');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Find my current skill level');
    await p._ctx.close();
  });

  const phoneTour = { width: 390, height: 600 };
  const tourTitles = ['Skill tree', 'Tree scope', 'Find my current skill level', 'Profile and to-do', 'Night, settings, and help'];
  const tourTargets = {
    'Tree scope': ['#treeScopeBtn'],
    'Find my current skill level': ['#btnPlace'],
    'Night, settings, and help': ['#nightMode', '#settingsBtn', '#btnHelp', '#btnFeedback']
  };

  async function assertPhoneTourStep(p, title) {
    const frame = await tourFrame(p);
    assert.strictEqual(frame.title, title);
    assert.strictEqual(frame.vw, 390);
    assert.strictEqual(frame.vh, 600);
    assertTourInView(frame, title);
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, title + ' overlaps the to-do dock');
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, title + ' overlaps zoom');
    if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, title + ' overlaps the toolbar toggle');
    if (frame.header && frame.header.h > 2) assert.strictEqual(overlapArea(frame.card, frame.header), 0, title + ' overlaps the toolbar');
    const ids = frame.buttons.map(b => b.id).sort();
    assert.deepStrictEqual(ids, ['tourBack', 'tourNext', 'tourSkip']);
    const hit = await p.evaluate(() => {
      const card = document.getElementById('tourCard').getBoundingClientRect();
      const x = Math.min(window.innerWidth - 2, Math.max(2, card.left + 12));
      const y = Math.min(window.innerHeight - 2, Math.max(2, card.top + 12));
      const el = document.elementFromPoint(x, y);
      return !!(el && el.closest('#tourCard'));
    });
    assert.strictEqual(hit, true, title + ' card is under another layer');
    const clipped = await p.evaluate(() => {
      const card = document.getElementById('tourCard');
      return card.scrollHeight > card.clientHeight + 1;
    });
    assert.strictEqual(clipped, false, title + ' card clips its buttons');
    const sels = tourTargets[title];
    if (sels) {
      const lit = await p.evaluate(list => list.every(sel => {
        const node = document.querySelector(sel);
        if (!node) return false;
        const t = node.getBoundingClientRect();
        if (t.width < 2 || t.height < 2) return false;
        const cx = t.left + t.width / 2, cy = t.top + t.height / 2;
        return [...document.querySelectorAll('.tour-spot')].some(el => {
          const r = el.getBoundingClientRect();
          return cx >= r.left - 1 && cx <= r.right + 1 && cy >= r.top - 1 && cy <= r.bottom + 1;
        });
      }), sels);
      assert.strictEqual(lit, true, title + ' targets are spotlighted');
    }
  }

  await test('guided tour: phone toolbar expands and restores on done, skip, and escape', async () => {
    const done = await openClassic(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(done);
    await done.waitForSelector('#tourCard');
    const opened = await chromeSnap(done);
    assert.strictEqual(opened.collapsed, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.strictEqual(opened.label, 'Hide toolbar');
    assert.strictEqual(opened.pref, true, 'opening the tour does not write chromeCollapsed');
    const visible = await done.evaluate(() => ['#treeScopeBtn', '#btnPlace', '#nightMode', '#settingsBtn', '#btnHelp', '#btnFeedback'].every(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= window.innerHeight;
    }));
    assert.strictEqual(visible, true, 'toolbar intro targets are on screen');
    for (let i = 0; i < tourTitles.length; i++) {
      assert.strictEqual(await done.$eval('#tourStep', el => el.textContent), (i + 1) + ' / 5');
      assert.strictEqual(await done.$eval('#tourNext', el => el.textContent), i === tourTitles.length - 1 ? 'Done' : 'Next');
      await assertPhoneTourStep(done, tourTitles[i]);
      if (i < tourTitles.length - 1) await done.click('#tourNext');
    }
    await done.click('#tourNext');
    await done.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterDone = await chromeSnap(done);
    assert.strictEqual(afterDone.collapsed, true);
    assert.strictEqual(afterDone.expanded, 'false');
    assert.strictEqual(afterDone.label, 'Show toolbar');
    assert.strictEqual(afterDone.pref, true);
    assert.strictEqual(afterDone.tour, 'done');
    assert.strictEqual(await done.evaluate(() => document.body.style.pointerEvents), '');
    await done._ctx.close();

    const skipped = await openClassic(null, { showTour: true, viewport: phoneTour });
    await tourReady(skipped);
    await skipped.waitForSelector('#tourSkip');
    assert.strictEqual((await chromeSnap(skipped)).pref, null, 'a default phone collapse stays unsaved');
    assert.strictEqual((await chromeSnap(skipped)).collapsed, false);
    await skipped.click('#tourSkip');
    await skipped.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterSkip = await chromeSnap(skipped);
    assert.strictEqual(afterSkip.collapsed, true);
    assert.strictEqual(afterSkip.expanded, 'false');
    assert.strictEqual(afterSkip.pref, null);
    assert.strictEqual(afterSkip.tour, 'skipped');
    await skipped._ctx.close();

    const escaped = await openClassic(null, { showTour: true, viewport: phoneTour });
    await tourReady(escaped);
    await escaped.waitForSelector('#tourRoot');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterEsc = await chromeSnap(escaped);
    assert.strictEqual(afterEsc.collapsed, true);
    assert.strictEqual(afterEsc.expanded, 'false');
    assert.strictEqual(afterEsc.pref, null);
    assert.strictEqual(afterEsc.tour, 'skipped');
    await escaped.keyboard.press('Escape');
    assert.strictEqual(await escaped.$('#tourRoot'), null, 'a second escape does not reopen the tour');
    await escaped._ctx.close();

    const openBar = await openClassic(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: false } });
    await tourReady(openBar);
    await openBar.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(openBar)).collapsed, false);
    await openBar.click('#tourSkip');
    await openBar.waitForFunction(() => !document.getElementById('tourRoot'));
    const stayedOpen = await chromeSnap(openBar);
    assert.strictEqual(stayedOpen.collapsed, false, 'an already open toolbar stays open');
    assert.strictEqual(stayedOpen.expanded, 'true');
    assert.strictEqual(stayedOpen.pref, false);
    await openBar._ctx.close();
  });

  await test('guided tour: phone chrome toggle during the tour is kept', async () => {
    const p = await openClassic(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(p)).collapsed, false);
    await p.click('#chromeToggle');
    let snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.pref, true);
    await p.click('#chromeToggle');
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false);
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.pref, false);
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'teardown keeps the manual expand');
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.label, 'Hide toolbar');
    assert.strictEqual(snap.pref, false);
    assert.strictEqual(snap.tour, 'skipped');
    await p._ctx.close();

    const collapsed = await openClassic(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: false } });
    await tourReady(collapsed);
    await collapsed.waitForSelector('#tourCard');
    await collapsed.click('#chromeToggle');
    assert.strictEqual((await chromeSnap(collapsed)).collapsed, true);
    for (;;) {
      const label = await collapsed.$eval('#tourNext', el => el.textContent);
      await collapsed.click('#tourNext');
      if (label === 'Done') break;
    }
    await collapsed.waitForFunction(() => !document.getElementById('tourRoot'));
    const kept = await chromeSnap(collapsed);
    assert.strictEqual(kept.collapsed, true, 'teardown keeps the manual collapse');
    assert.strictEqual(kept.expanded, 'false');
    assert.strictEqual(kept.pref, true);
    assert.strictEqual(kept.tour, 'done');
    await collapsed._ctx.close();
  });

  await test('guided tour: phone second startTour expands cleanly again', async () => {
    const p = await openClassic(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourNext');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    assert.strictEqual((await chromeSnap(p)).pref, true);
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open #tourReplay');
    await p.click('#tourReplay');
    await p.waitForFunction(() => document.querySelectorAll('#tourRoot').length === 1 && document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    let snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'restart while open expands a collapsed toolbar again');
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.pref, true);
    await assertPhoneTourStep(p, 'Skill tree');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(snap.tour, 'skipped');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$('#tourRoot'), null);

    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'replay after finish expands the toolbar again');
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.expanded, 'false');
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(snap.tour, 'skipped');
    await p._ctx.close();
  });

  await test('guided tour: short landscape phone keeps toolbar steps on screen', async () => {
    const p = await openClassic(null, { showTour: true, viewport: { width: 700, height: 400 }, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(p)).collapsed, false);
    assert.strictEqual((await chromeSnap(p)).pref, true);
    const titles = ['Skill tree', 'Tree scope', 'Find my current skill level', 'Profile and to-do', 'Night, settings, and help'];
    for (let i = 0; i < titles.length; i++) {
      const frame = await tourFrame(p);
      assert.strictEqual(frame.title, titles[i], frame.step);
      assert.strictEqual(frame.vw, 700);
      assert.strictEqual(frame.vh, 400);
      assertTourInView(frame, titles[i]);
      assert.strictEqual(overlapArea(frame.card, frame.header), 0, titles[i] + ' overlaps the toolbar');
      assert.strictEqual(overlapArea(frame.card, frame.todo), 0, titles[i] + ' overlaps the to-do dock');
      assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, titles[i] + ' overlaps zoom');
      if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, titles[i] + ' overlaps the toolbar toggle');
      const clipped = await p.evaluate(() => {
        const card = document.getElementById('tourCard');
        const buttons = [...card.querySelectorAll('button')];
        const fits = card.scrollHeight <= card.clientHeight + 1;
        const shown = buttons.every(el => el.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 1);
        return fits && shown;
      });
      assert.strictEqual(clipped, true, titles[i] + ' card clips its buttons');
      if (i < titles.length - 1) await p.click('#tourNext');
    }
    const visible = await p.evaluate(() => ['#treeScopeBtn', '#btnPlace', '#nightMode', '#settingsBtn', '#btnHelp', '#btnFeedback'].every(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
    }));
    assert.strictEqual(visible, true, 'toolbar targets stay inside the landscape screen');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const after = await chromeSnap(p);
    assert.strictEqual(after.collapsed, true);
    assert.strictEqual(after.pref, true);
    assert.strictEqual(after.tour, 'done');
    await p._ctx.close();
  });

  await test('guided tour: open layers, camera, and a focus save keep the tour', async () => {
    const p = await openClassic(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourRoot');
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await p.waitForSelector('#world .tile');
    await p.waitForFunction(() => !document.getElementById('world').classList.contains('anim'));
    const before = await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.tour-spot.ring')].map(el => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    })));
    const scale = await p.evaluate(() => window.__skillgrove.camera().s);
    await p.evaluate(s => window.__skillgrove.lights.setScale(Math.max(0.2, s * 0.55)), scale);
    await p.waitForFunction(prev => {
      const now = JSON.stringify([...document.querySelectorAll('.tour-spot.ring')].map(el => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      }));
      return now !== prev;
    }, { timeout: 2000 }, before);

    await openSkill(p, 'bode');
    await p.waitForSelector('#panel.open');
    await p.evaluate(() => new Promise(resolve => {
      const panel = document.getElementById('panel');
      let settled = false;
      const done = () => { if (settled) return; settled = true; resolve(); };
      panel.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 450);
    }));
    const covered = await p.evaluate(() => {
      const card = document.getElementById('tourCard').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const iw = Math.min(card.right, panel.right) - Math.max(card.left, panel.left);
      const ih = Math.min(card.bottom, panel.bottom) - Math.max(card.top, panel.top);
      return iw > 0 && ih > 0 ? iw * ih : 0;
    });
    assert.strictEqual(covered, 0, 'callout overlaps the skill panel');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('panel').classList.contains('open'));
    assert.ok(await p.$('#tourRoot'), 'escape closes the panel and leaves the tour');

    await openTreeScope(p);
    await p.click('#vGrid');
    await p.waitForFunction(() => document.getElementById('tourTitle').textContent !== 'Skill tree');
    const step = await p.$eval('#tourStep', el => el.textContent);
    assert.ok(!step.endsWith('/ 5'), 'grid hides the tree step: ' + step);
    await p._ctx.close();

    const again = await openClassic(null, { showTour: true });
    await tourReady(again);
    await again.waitForSelector('#tourRoot');
    await again.evaluate(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({ version: 1, skills: {}, scope: { v: 2, boxes: ['me132'] } }));
    });
    await again.reload({ waitUntil: 'networkidle0' });
    await tourReady(again);
    await again.waitForSelector('#tourRoot', { timeout: 10000 });
    assert.strictEqual(await again.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'started');
    await again._ctx.close();
  });
  ctx.tourReady = tourReady;
  ctx.tourFrame = tourFrame;
  ctx.assertTourInView = assertTourInView;
}

async function short(ctx) {
  const {
    assert,
    newPage,
    test,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('short-screen tour skips covered toolbar buttons and keeps the visible ones', async () => {
    const p = await openClassic(null, { viewport: { width: 730, height: 710 }, ui: { chromeCollapsed: false } });
    await p.waitForSelector('.tile');
    await p.evaluate(() => document.querySelector('.tile').click());
    await p.waitForSelector('#panel.open');
    await p.waitForFunction(() => Math.abs(document.getElementById('panel').getBoundingClientRect().right - window.innerWidth) < 2);
    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    const litVisible = new Set();
    for (let i = 0; i < 6; i++) {
      const spot = await p.evaluate(() => {
        const headerEl = document.querySelector('header');
        const panel = document.getElementById('panel').getBoundingClientRect();
        const header = headerEl.getBoundingClientRect();
        const under = (r) => {
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          return cx >= panel.left && cx <= panel.right && cy >= panel.top && cy <= panel.bottom;
        };
        const spots = [...document.querySelectorAll('.tour-spot')];
        const rings = spots.filter(el => el.classList.contains('ring'));
        const inSpot = (b) => {
          const r = b.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const hits = (el) => {
            const s = el.getBoundingClientRect();
            return cx >= s.left && cx <= s.right && cy >= s.top && cy <= s.bottom;
          };
          if (rings.some(hits)) return true;
          return rings.length === 0 && spots.some(hits);
        };
        const buttons = [...headerEl.querySelectorAll('button')].filter(b => !b.hasAttribute('hidden') && b.getBoundingClientRect().width > 2);
        const covered = buttons.filter(b => under(b.getBoundingClientRect()));
        const visible = buttons.filter(b => !under(b.getBoundingClientRect()));
        return {
          room: window.innerHeight - document.querySelector('main').getBoundingClientRect().top,
          coversCenter: panel.left < header.left + header.width / 2 && panel.top <= header.top + header.height / 2 && panel.bottom >= header.top + header.height / 2,
          covered: covered.map(b => b.id),
          visible: visible.map(b => b.id),
          litCovered: covered.filter(inSpot).map(b => b.id),
          litVisible: visible.filter(inSpot).map(b => b.id),
          step: document.getElementById('tourStep').textContent,
          done: document.getElementById('tourNext').textContent
        };
      });
      assert.ok(spot.room < 520, JSON.stringify(spot));
      assert.strictEqual(spot.coversCenter, true, JSON.stringify(spot));
      assert.ok(spot.covered.length > 0, JSON.stringify(spot));
      assert.ok(spot.visible.length > 0, JSON.stringify(spot));
      assert.deepStrictEqual(spot.litCovered, [], JSON.stringify(spot));
      spot.litVisible.forEach(id => litVisible.add(id));
      if (spot.done === 'Done') break;
      await p.evaluate(() => document.getElementById('tourNext').click());
      await p.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, spot.step);
    }
    assert.ok(litVisible.size > 0, 'a toolbar button beside the panel still has a tour step');
    await p._ctx.close();
  });
}

async function virtual(ctx) {
  const {
    assert,
    sleep,
    newPage,
    test,
    tourReady,
    tourFrame,
    assertTourInView,
  } = ctx;
  const openClassic = (seed, opts) => newPage(seed, Object.assign({}, opts || {}, {
    query: (opts && opts.query) || 'ui=classic'
  }));
  await test('virtual tour stays on screen at phone width and at 600px height', async () => {
    const p = await openClassic(null, { showTour: true, virtual: true, realTree: true, viewport: { width: 390, height: 600 } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.title, 'Skill tree');
    assertTourInView(frame, 'virtual phone');
    const dom = await p.evaluate(() => window.__skillgrove.dom());
    assert.ok(dom.tiles > 0 && dom.tiles < dom.places, 'the tour runs against a virtualized tree');
    await p.setViewport({ width: 1100, height: 600 });
    await sleep(200);
    frame = await tourFrame(p);
    assert.strictEqual(frame.vh, 600, 'height stays 600');
    assertTourInView(frame, 'virtual 600px height');
    await p._ctx.close();
  });
}

module.exports = { guided, short, virtual };
