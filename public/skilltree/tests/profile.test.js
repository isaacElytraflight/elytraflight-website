/**
 * Profile page, usernames, the leaderboard fixtures, and profile defaults.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function page(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    newPage: openPage,
    store,
    T,
    now,
    DAY,
    openOwnProfile,
    test,
  } = ctx;
  /** Export, import, and reset stay synchronous once skilltree-io.js is present. */
  async function newPage(seed, opts) {
    const p = await openPage(seed, opts);
    await p.evaluate(() => window.SkillgroveLazy.load('io'));
    return p;
  }
  await test('profile page keeps export, import, and the reset confirm', async () => {
    const p = await newPage(T({ bode: { tier: 2, lastPracticed: now - DAY, history: [] } }));
    assert.strictEqual(await p.$('#btnSettings'), null);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), true);
    assert.strictEqual(await p.$('#hrow #btnExport, header > .hrow > #btnExport'), null);
    await openOwnProfile(p);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), false);
    assert.strictEqual(await p.$('#treeView'), null);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.dom().parked), true);
    assert.strictEqual(await p.evaluate(() => location.pathname), '/profile/me');
    assert.strictEqual(await p.evaluate(() => location.search), '');
    for (const id of ['#btnExport', '#btnImport', '#btnReset']) assert(await p.$(id), id);
    await p.click('#btnReset');
    await sleep(150);
    assert(await p.$('#confirmReset'));
    await p.keyboard.press('Escape');
    await sleep(100);
    assert.strictEqual((await store(p)).skills.bode.tier, 2);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), false);
    await p.click('#btnReset');
    await sleep(150);
    await p.click('#confirmReset');
    await sleep(200);
    const after = await store(p);
    assert.deepStrictEqual(after.skills, {});
    assert.deepStrictEqual(after.todo, []);
    await p._ctx.close();
  });
}

async function account(ctx) {
  const {
    fs,
    path,
    assert,
    BASE_URL,
    sleep,
    openTreeScope,
    closeTreeScope,
    waitForAppReady,
    newPage,
    store,
    T,
    now,
    showAll,
    openOwnProfile,
    test,
  } = ctx;
  await test('signed-out profile offers sign-in and stores a local username', async () => {
    const p = await newPage(T({
      bode: { tier: 4, lastPracticed: now, history: [] },
      'lti-def': { tier: 4, lastPracticed: now, history: [] }
    }));
    await p.waitForFunction(() => window.__skillgrove.profile.ready());
    assert.strictEqual(await p.$('#todoBoard'), null);
    assert.strictEqual(await p.$eval('#btnProfile', e => e.textContent.trim()), 'Profile');
    await openOwnProfile(p);
    await p.waitForSelector('#profilePage:not([hidden]) #profileSignIn');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    assert.strictEqual(await p.$eval('#profileSkills', e => e.textContent), '2');
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), '—');
    await p.click('#profileSignIn');
    await p.waitForSelector('#authEmail');
    await p.keyboard.press('Escape');
    await sleep(80);
    assert(await p.$('#btnExport') && await p.$('#btnImport') && await p.$('#btnReset'));
    await p.click('#profileSave');
    await sleep(50);
    assert(/Choose a username/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    await p.type('#profileUsername', 'Bad name');
    await p.click('#profileSave');
    await sleep(50);
    assert(/letters, numbers/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    assert.strictEqual(p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles')).length, 0);
    await p.$eval('#profileUsername', el => { el.value = ''; });
    await p.type('#profileUsername', 'Ada');
    await p.type('#profileBio', '<img src=x onerror="window.__xss=1">');
    await p.click('#profileSave');
    await sleep(80);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.profile.v1')));
    assert.strictEqual(saved.username, 'ada');
    assert.strictEqual(saved.isPublic, false);
    assert.ok(saved.bio.includes('<img'));
    assert.strictEqual(await p.evaluate(() => window.__xss || null), null);
    assert(/this device/i.test(await p.$eval('#profileNote', e => e.textContent)));
    await p._ctx.close();
  });

  await test('sign-in and profile buttons reuse the ready pulse after auth settles', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(null, { profileMode: 'ready' });
    await showAll(p);
    await p.evaluateOnNewDocument(() => {
      if (window.name === 'auth-held') return;
      window.name = 'auth-held';
      window.__holdSession = new Promise(resolve => { window.__releaseSession = resolve; });
    });
    await p.evaluate(() => {
      localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 'held', token_type: 'bearer' }));
    });
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => window.__sessionHeld === true);
    const before = await p.evaluate(() => ({
      resolved: !!(window.SkillgroveAuth && window.SkillgroveAuth.authResolved()),
      signIn: !!document.getElementById('btnSignIn'),
      profileReady: document.getElementById('btnProfile').classList.contains('ready')
    }));
    assert.strictEqual(before.resolved, false, 'auth is still waiting on the session');
    assert.strictEqual(before.signIn, false, 'Sign in is not shown before auth settles');
    assert.strictEqual(before.profileReady, false, 'Profile does not pulse before auth settles');
    await p.evaluate(() => window.__releaseSession());
    await p.waitForSelector('#btnSignIn.ready');
    const signedOut = await p.evaluate(() => {
      const btn = document.getElementById('btnSignIn');
      const btnCss = getComputedStyle(btn);
      return {
        label: btn.textContent.trim(),
        profileReady: document.getElementById('btnProfile').classList.contains('ready'),
        animation: btnCss.animationName,
        glow: getComputedStyle(btn, '::after').animationName,
        ginkgo: document.documentElement.dataset.ui === 'ginkgo',
        borderStyle: btnCss.borderStyle
      };
    });
    assert.strictEqual(signedOut.label, 'Sign in');
    assert.strictEqual(signedOut.profileReady, false);
    assert.strictEqual(signedOut.animation, 'none');
    assert.strictEqual(signedOut.glow, 'glow');
    assert.strictEqual(signedOut.ginkgo, true);
    assert.strictEqual(signedOut.borderStyle, 'dashed');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForSelector('#btnSignIn.ready');
    const reduced = await p.evaluate(() => {
      const btn = document.getElementById('btnSignIn');
      const css = getComputedStyle(btn);
      return {
        animation: css.animationName,
        glow: getComputedStyle(btn, '::after').animationName,
        shadow: css.boxShadow,
        borderStyle: css.borderStyle
      };
    });
    assert.strictEqual(reduced.animation, 'none', reduced.animation);
    assert.strictEqual(reduced.glow, 'none', reduced.glow);
    assert.strictEqual(reduced.borderStyle, 'dashed');
    assert(/3px/.test(reduced.shadow), reduced.shadow);
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.getElementById('btnSignIn'), '::after').animationName), 'glow');

    p._holdOwnProfile = true;
    p._heldOwnProfiles = [];
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('auth listener missing');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    const heldUntil = Date.now() + 10000;
    while (Date.now() < heldUntil && !(p._heldOwnProfiles && p._heldOwnProfiles.length)) await sleep(20);
    assert(p._heldOwnProfiles.length > 0, 'profile lookup stays in flight');
    const mid = await p.evaluate(() => ({
      signIn: !!document.getElementById('btnSignIn'),
      profileReady: document.getElementById('btnProfile').classList.contains('ready')
    }));
    assert.strictEqual(mid.signIn, false, 'signing in removes the Sign in pulse');
    assert.strictEqual(mid.profileReady, false, 'Profile does not pulse while its lookup is in flight');
    p._holdOwnProfile = false;
    p._heldOwnProfiles.splice(0).forEach(fn => fn());
    await p.waitForSelector('#btnProfile.ready');
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.getElementById('btnProfile'), '::after').animationName), 'glow');
    await p._ctx.close();

    const open = await newPage(null, { session, profileMode: 'ready' });
    await open.waitForSelector('#btnProfile.ready');
    assert.strictEqual(await open.$('#btnSignIn'), null);
    await openOwnProfile(open);
    await open.waitForFunction(() => {
      const save = document.getElementById('profileSave');
      return save && !save.disabled;
    });
    await open.type('#profileUsername', 'pulse_ada');
    await open.click('#profileSave');
    await open.waitForFunction(() => !document.getElementById('btnProfile').classList.contains('ready'));
    assert(/saved/i.test(await open.$eval('#profileNote', e => e.textContent)));
    await open._ctx.close();

    const owned = await newPage(null, {
      session,
      profileMode: 'ready',
      profiles: [{
        user_id: session.user.id,
        username: 'ada',
        bio: 'Hello',
        is_public: true,
        created_at: '2024-06-01T00:00:00.000Z',
        skills_completed: 1
      }]
    });
    await owned.evaluateOnNewDocument(() => {
      window.__profilePulsed = false;
      const arm = () => {
        const btn = document.getElementById('btnProfile');
        if (!btn) return;
        const mark = () => { if (btn.classList.contains('ready')) window.__profilePulsed = true; };
        mark();
        new MutationObserver(mark).observe(btn, { attributes: true, attributeFilter: ['class'] });
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm);
      else arm();
    });
    const callsBeforeReload = owned._profileCalls.length;
    await owned.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(owned);
    const ownProfileFetched = () => owned._profileCalls.slice(callsBeforeReload).some(c => c.method === 'GET' && c.url.includes('/rest/v1/profiles'));
    const ownUntil = Date.now() + 10000;
    while (Date.now() < ownUntil && !ownProfileFetched()) await sleep(20);
    assert(ownProfileFetched(), 'own profile was fetched');
    await sleep(150);
    assert.strictEqual(await owned.evaluate(() => window.__profilePulsed), false);
    assert.strictEqual(await owned.$eval('#btnProfile', e => e.classList.contains('ready')), false);
    assert.strictEqual(await owned.$('#btnSignIn'), null);
    await owned._ctx.close();
  });

  await test('a username saved while signed out is still there after sign-in', async () => {
    const p = await newPage(null, { profileMode: 'ready' });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_local', bio: 'From this device', isPublic: false
    })));
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    await p.evaluateOnNewDocument((next) => {
      const auth = window.__supabaseMock && window.__supabaseMock.auth;
      if (auth) auth.getSession = async () => ({ data: { session: next } });
    }, session);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await p.waitForFunction(() => document.getElementById('btnSignOut'));
    await openOwnProfile(p);
    await p.waitForFunction(() => {
      const save = document.getElementById('profileSave');
      const name = document.getElementById('profileUsername');
      return save && !save.disabled && name && name.value === 'ada_local';
    });
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), 'ada_local');
    assert.strictEqual(await p.$eval('#profileBio', e => e.value), 'From this device');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    assert.strictEqual(await p.$eval('#profileSignIn', e => e.hidden), true);
    const copied = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.profile.v1.11111111-1111-4111-8111-111111111111')));
    assert.strictEqual(copied.username, 'ada_local');
    assert.strictEqual(copied.bio, 'From this device');
    assert.strictEqual(copied.isPublic, false);
    await p._ctx.close();
  });

  await test('a failed profile fetch does not store a signed-out draft on the account', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(null, {
      session,
      profileMode: 'own-down',
      profiles: [{
        user_id: session.user.id,
        username: 'ada_real',
        bio: 'Server bio',
        is_public: true,
        created_at: '2024-06-01T00:00:00.000Z'
      }]
    });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_local', bio: 'From this device', isPublic: true
    })));
    await openOwnProfile(p);
    await p.waitForFunction(() => /Saving stays off/.test(document.getElementById('profileNote').textContent));
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), '');
    assert.strictEqual(await p.$eval('#profileBio', e => e.value), '');
    const copied = await p.evaluate(id => localStorage.getItem('skilltree.profile.v1.' + id), session.user.id);
    assert.strictEqual(copied, null);
    assert.strictEqual(await p.$eval('#profilePublic', e => e.disabled), true);
    assert.strictEqual(await p.$eval('#profileSave', e => e.disabled), true);
    assert.match(await p.$eval('#profileNote', e => e.textContent), /Saving stays off/);
    const posts = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles'));
    assert.strictEqual(posts.length, 0);
    assert.strictEqual(p._profiles.find(r => r.user_id === session.user.id).is_public, true);
    assert.strictEqual(await p.evaluate(id => localStorage.getItem('skilltree.profile.v1.' + id), session.user.id), null);
    await p._ctx.close();
  });

  const PROFILE_FIXTURES = [
    { user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', username: 'ada', bio: 'Hello <img src=x onerror="window.__xss=1">', is_public: true, created_at: '2020-01-01T00:00:00.000Z', skills_completed: 10 },
    { user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', username: 'bea', bio: 'Second', is_public: true, created_at: '2021-01-01T00:00:00.000Z', skills_completed: 10 },
    { user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', username: 'ham', bio: 'Third', is_public: true, created_at: '2022-01-01T00:00:00.000Z', skills_completed: 8 },
    { user_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', username: 'cyan', bio: 'Fourth', is_public: true, created_at: '2022-06-01T00:00:00.000Z', skills_completed: 7 },
    { user_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', username: 'dee', bio: 'Fifth', is_public: true, created_at: '2023-01-01T00:00:00.000Z', skills_completed: 3 },
    { user_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', username: 'ed', bio: 'Sixth', is_public: true, created_at: '2023-06-01T00:00:00.000Z', skills_completed: 1 },
    { user_id: '99999999-9999-4999-8999-999999999999', username: 'gio', bio: 'secret bio', is_public: false, created_at: '2019-01-01T00:00:00.000Z', skills_completed: 100 }
  ];

  await test('signed-in profile saves a validated username and does not send a skill count', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(T({ bode: { tier: 4, lastPracticed: now, history: [] } }), {
      session,
      profileMode: 'ready',
      profiles: PROFILE_FIXTURES.map(row => Object.assign({}, row))
    });
    await openOwnProfile(p);
    await p.waitForFunction(() => document.getElementById('profilePage') && !document.getElementById('profilePage').hidden && !document.getElementById('profileSave').disabled);
    assert.strictEqual(await p.$eval('#profileSignIn', e => e.hidden), true);
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), 'May 2, 2024');
    assert.strictEqual(await p.$eval('#profileSkills', e => e.textContent), '1');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    await p.type('#profileUsername', 'admin');
    await p.click('#profileSave');
    await sleep(40);
    assert(/reserved/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    await p.$eval('#profileUsername', el => { el.value = ''; });
    await p.type('#profileUsername', 'Ada_1');
    await p.type('#profileBio', 'Learning trees');
    await p.click('#profileSave');
    await p.waitForFunction(() => !document.getElementById('profileSave').disabled && /saved/i.test(document.getElementById('profileNote').textContent));
    assert.strictEqual(await p.evaluate(() => location.pathname + location.search), '/profile/ada_1');
    const posts = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles?'));
    assert.strictEqual(posts.length, 1);
    const row = JSON.parse(posts[0].body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(posts[0].headers.apikey, anon);
    assert.strictEqual(posts[0].headers.authorization, 'Bearer user-access-token');
    assert(!/service_role/i.test(posts[0].body + JSON.stringify(posts[0].headers)));
    assert.strictEqual(row.user_id, session.user.id);
    assert.strictEqual(row.username, 'ada_1');
    assert.strictEqual(row.bio, 'Learning trees');
    assert.strictEqual(row.is_public, false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(row, 'skills_completed'), false);
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), 'June 1, 2024');
    await p.click('#profilePublic');
    await p.click('#profileSave');
    await p.waitForFunction(() => /Public profile saved/.test(document.getElementById('profileNote').textContent));
    const again = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles?'));
    assert.strictEqual(again.length, 2);
    assert.strictEqual(JSON.parse(again[1].body).is_public, true);
    await p.$eval('#profileUsername', el => { el.value = 'ada'; });
    await p.click('#profileSave');
    await sleep(150);
    assert(/taken/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      const t = document.getElementById('toast');
      if (t) t.classList.remove('show');
      const err = document.getElementById('profileUsernameError');
      if (err) err.textContent = '';
      document.getElementById('profileUsername').value = 'ada_1';
      document.getElementById('profilePublic').checked = true;
    });
    await sleep(400);
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-editor.png' });
    await p._ctx.close();
  });

  await test('public profiles, private profiles, and the top-5 leaderboard', async () => {
    const p = await newPage(null, {
      profileMode: 'ready',
      profiles: PROFILE_FIXTURES.map(row => Object.assign({}, row))
    });
    await p.waitForSelector('#todoBoard');
    await p.waitForSelector('#lbToggle');
    const placed = await p.evaluate(() => {
      const board = document.getElementById('todoBoard');
      const book = document.getElementById('todoBook');
      const dock = document.getElementById('lbDock');
      const header = document.getElementById('appHeader');
      const hctl = document.getElementById('hctl');
      const btn = document.getElementById('lbToggle');
      return {
        inBook: !!(book && board && book.contains(board)),
        inHctl: !!(hctl && dock && hctl.contains(dock)),
        afterHeader: !!(header && dock && header.nextElementSibling === dock),
        hidden: board.hidden,
        expanded: btn.getAttribute('aria-expanded'),
        controls: btn.getAttribute('aria-controls'),
        haspopup: btn.getAttribute('aria-haspopup'),
        name: (btn.getAttribute('aria-label') || btn.textContent || '').trim(),
        boardName: board.getAttribute('aria-label') || ''
      };
    });
    assert.strictEqual(placed.inBook, false, 'leaderboard stays out of the to-do list');
    assert.strictEqual(placed.inHctl, false, 'leaderboard stays out of the course controls');
    assert.strictEqual(placed.afterHeader, true, 'leaderboard mounts directly under the header');
    assert.strictEqual(placed.hidden, true, 'dropdown starts collapsed');
    assert.strictEqual(placed.expanded, 'false');
    assert.strictEqual(placed.controls, 'todoBoard');
    assert.strictEqual(placed.haspopup, 'true');
    assert.strictEqual(placed.name, 'Leaderboard');
    assert.strictEqual(placed.boardName, 'Leaderboard');
    const board = await p.$$eval('#todoBoard a', links => links.map(a => ({
      name: a.querySelector('.todo-board-name').textContent,
      score: a.querySelector('.todo-board-score').textContent,
      href: a.getAttribute('href')
    })));
    assert.deepStrictEqual(board.map(r => r.name), ['ada', 'bea', 'ham', 'cyan', 'dee']);
    assert.deepStrictEqual(board.map(r => r.score), ['10', '10', '8', '7', '3']);
    assert.strictEqual(board.some(r => r.name === 'gio' || r.name === 'ed'), false);
    assert.deepStrictEqual(board.map(r => r.href), ['/profile/ada', '/profile/bea', '/profile/ham', '/profile/cyan', '/profile/dee']);
    const scopeOpen = await p.$eval('#scopeToggle', b => b.getAttribute('aria-expanded') === 'true');
    if (scopeOpen) {
      await openTreeScope(p);
      await p.click('#scopeToggle');
      await closeTreeScope(p);
    }
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'false');
    await p.focus('#lbToggle');
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('href')), '/profile/ada');
    await p.keyboard.press('Tab');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('href')), '/profile/bea');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.keyboard.press('Space');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => {
      const active = document.activeElement;
      return !!(active && active.closest && active.closest('#todoBoard'));
    }), true);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.click('#lbToggle');
    await p.click('.brand h1');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true, 'click outside closes the leaderboard');
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    await openTreeScope(p);
    await p.click('#scopeToggle');
    assert.strictEqual(await p.$eval('#scopePanel', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true, 'opening the course picker closes the leaderboard');
    await closeTreeScope(p);
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#scopePanel', el => el.hidden), true, 'opening the leaderboard closes the course picker');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    const kept = await p.evaluate(() => {
      const boardEl = document.getElementById('todoBoard');
      const book = document.getElementById('todoBook');
      const was = book.classList.contains('collapsed');
      book.classList.add('collapsed');
      const shown = boardEl.hidden === false && getComputedStyle(boardEl).display !== 'none';
      if (!was) book.classList.remove('collapsed');
      return { inBook: book.contains(boardEl), shown };
    });
    assert.strictEqual(kept.inBook, false);
    assert.strictEqual(kept.shown, true, 'collapsing the to-do list does not hide the leaderboard');
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    if (await p.$eval('#todoBoard', el => el.hidden)) await p.click('#lbToggle');
    const painted = await p.evaluate(() => {
      const topIs = node => {
        if (!node) return false;
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(el && (el === node || node.contains(el)));
      };
      return {
        edit: topIs(document.getElementById('todoEdit')),
        rank: topIs(document.querySelector('#todoBoard .todo-board-rank')),
        name: topIs(document.querySelector('#todoBoard .todo-board-name'))
      };
    });
    assert.strictEqual(painted.edit, true, 'leaderboard toggle covers the to-do Edit button');
    assert.strictEqual(painted.rank, true, 'leaderboard rank is painted above the to-do list');
    assert.strictEqual(painted.name, true, 'leaderboard name is painted above the to-do list');
    await p.evaluate(() => document.getElementById('todoBook').classList.add('collapsed'));
    const overlap = await p.evaluate(() => {
      const boardEl = document.getElementById('todoBoard').getBoundingClientRect();
      const hit = sel => {
        const node = document.querySelector(sel);
        if (!node) return true;
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return true;
        const x = Math.min(boardEl.right, r.right) - Math.max(boardEl.left, r.left);
        const y = Math.min(boardEl.bottom, r.bottom) - Math.max(boardEl.top, r.top);
        return x > 0 && y > 0;
      };
      return { hctl: hit('#treeScopeBtn'), zoom: hit('.zoomctl') };
    });
    assert.strictEqual(overlap.hctl, false, 'open leaderboard covers the view controls');
    assert.strictEqual(overlap.zoom, false, 'open leaderboard covers the zoom controls');
    await p.setViewport({ width: 1280, height: 800 });
    await sleep(100);
    if (await p.$eval('#todoBoard', el => el.hidden)) await p.click('#lbToggle');
    const clip = await p.$eval('.lb-pop', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-leaderboard.png', clip });
    await Promise.all([
      p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }),
      p.click('#todoBoard a')
    ]);
    await waitForAppReady(p);
    await sleep(300);
    const pub = await p.evaluate(() => ({
      name: document.getElementById('profilePublicName').textContent,
      bio: document.getElementById('profilePublicBio').textContent,
      html: document.getElementById('profilePublicBio').innerHTML,
      imgs: document.querySelectorAll('#profilePublicView img, #profilePublicView script').length,
      xss: window.__xss || null,
      skills: document.getElementById('profilePublicSkills').textContent,
      joined: document.getElementById('profilePublicJoined').textContent,
      editorHidden: document.getElementById('profileEditor').hidden,
      path: location.pathname,
      search: location.search,
      treeMounted: !!document.getElementById('treeView'),
      treeParked: window.__skillgrove.dom().parked,
      header: getComputedStyle(document.querySelector('header')).display,
      back: document.getElementById('profileBack').getAttribute('href')
    }));
    assert.strictEqual(pub.name, 'ada');
    assert.strictEqual(pub.path, '/profile/ada');
    assert.strictEqual(pub.search, '');
    assert.strictEqual(pub.treeMounted, false);
    assert.strictEqual(pub.treeParked, true);
    assert.strictEqual(pub.header, 'none');
    assert.strictEqual(pub.back, '/skilltree/');
    assert.ok(pub.bio.includes('<img'));
    assert.strictEqual(pub.html.includes('<img'), false);
    assert.strictEqual(pub.imgs, 0);
    assert.strictEqual(pub.xss, null);
    assert.strictEqual(pub.skills, '10');
    assert.strictEqual(pub.joined, 'January 1, 2020');
    assert.strictEqual(pub.editorHidden, true);
    await p.goto(new URL('/profile/bea?focus=ee105,me132,am08&skill=bode', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    const bea = await p.evaluate(() => ({
      name: document.getElementById('profilePublicName').textContent,
      bio: document.getElementById('profilePublicBio').textContent,
      path: location.pathname,
      search: location.search
    }));
    assert.strictEqual(bea.name, 'bea');
    assert.strictEqual(bea.bio, 'Second');
    assert.strictEqual(bea.path, '/profile/bea');
    assert.strictEqual(bea.search, '', 'a profile URL drops the tree focus and skill query');
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel) panel.hidden = true;
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-public.png' });

    await p.goto(BASE_URL + 'profile/?u=ada', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    assert.strictEqual(await p.$eval('#profilePublicName', e => e.textContent), 'ada');
    assert.strictEqual(await p.$eval('#profilePublicSkills', e => e.textContent), '10');

    await p.goto(new URL('/profile/gio', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    const priv = await p.evaluate(() => ({
      text: document.getElementById('profilePrivateOnly').textContent,
      hidden: document.getElementById('profilePrivateOnly').hidden,
      bodyHidden: document.getElementById('profilePublicBody').hidden,
      titleHidden: document.getElementById('profilePublicTitle').hidden,
      page: document.getElementById('profilePublicView').innerText
    }));
    assert.strictEqual(priv.hidden, false);
    assert.strictEqual(priv.text, 'This profile is private');
    assert.strictEqual(priv.bodyHidden, true);
    assert.strictEqual(priv.titleHidden, true);
    assert.strictEqual(priv.page.includes('secret'), false);
    assert.strictEqual(priv.page.includes('100'), false);

    await p.goto(new URL('/profile/nobody', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    assert.strictEqual(await p.$eval('#profileMissing', e => e.textContent), 'No profile with that username.');
    await p._ctx.close();

    const missing = await newPage();
    await missing.goto(new URL('/profile/ada', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(missing);
    await sleep(300);
    assert.strictEqual(await missing.$eval('#profileMissing', e => e.textContent), "Profiles aren't available yet.");
    assert.strictEqual(await missing.$('#todoBoard'), null);
    await missing._ctx.close();
  });

  await test('a local username does not open the editor for someone else\'s profile', async () => {
    const owner = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'owner@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row));
    profiles.push({
      user_id: owner.user.id,
      username: 'ada_1',
      bio: 'Mine',
      is_public: true,
      created_at: '2024-06-01T00:00:00.000Z',
      skills_completed: 1
    });
    const guest = await newPage(null, {
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await guest.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada', bio: 'local draft', isPublic: true
    })));
    await guest.goto(new URL('/profile/ada?focus=ee105', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(guest);
    await sleep(300);
    const hijack = await guest.evaluate(() => ({
      editor: document.getElementById('profileEditor').hidden,
      name: document.getElementById('profilePublicName').textContent,
      path: location.pathname,
      search: location.search
    }));
    assert.strictEqual(hijack.editor, true, 'a matching local draft still shows the public profile');
    assert.strictEqual(hijack.name, 'ada');
    assert.strictEqual(hijack.path, '/profile/ada');
    assert.strictEqual(hijack.search, '');
    await guest.goto(new URL('/profile/gio', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(guest);
    await guest.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'gio', bio: 'local draft', isPublic: true
    })));
    await guest.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(guest);
    await sleep(300);
    assert.strictEqual(await guest.$eval('#profileEditor', e => e.hidden), true);
    assert.strictEqual(await guest.$eval('#profilePrivateOnly', e => e.hidden), false);
    await guest.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(guest);
    await openOwnProfile(guest);
    await guest.waitForFunction(() => location.pathname === '/profile/me' && document.getElementById('profileEditor') && !document.getElementById('profileEditor').hidden);
    assert.strictEqual(await guest.$eval('#profileUsername', e => e.value), 'gio');
    await guest._ctx.close();

    const signedIn = await newPage(null, {
      session: owner,
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await signedIn.evaluate(id => {
      localStorage.setItem('skilltree.profile.v1.' + id, JSON.stringify({
        v: 1, username: 'ada', bio: 'stale draft', isPublic: true
      }));
    }, owner.user.id);
    await signedIn.goto(new URL('/profile/ada', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(signedIn);
    await sleep(300);
    assert.strictEqual(await signedIn.$eval('#profileEditor', e => e.hidden), true);
    assert.strictEqual(await signedIn.$eval('#profilePublicName', e => e.textContent), 'ada');
    await signedIn.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(signedIn);
    await signedIn.waitForFunction(() => {
      const editor = document.getElementById('profileEditor');
      const box = document.getElementById('profileUsername');
      return editor && !editor.hidden && box && box.value === 'ada_1' && location.pathname === '/profile/ada_1';
    });
    await signedIn.evaluateOnNewDocument(() => {
      const auth = window.__supabaseMock && window.__supabaseMock.auth;
      if (!auth) return;
      auth.getSession = async () => ({ data: { session: null } });
    });
    await signedIn.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForAppReady(signedIn);
    await sleep(300);
    assert.strictEqual(await signedIn.$eval('#profileEditor', e => e.hidden), true, 'no session yet, so the public profile shows');
    assert.strictEqual(await signedIn.$eval('#profilePublicName', e => e.textContent), 'ada_1');
    await signedIn.evaluate(session => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('profile page did not subscribe to auth changes');
      listeners.forEach(cb => cb('SIGNED_IN', session));
    }, {
      access_token: owner.access_token,
      user: owner.user
    });
    await signedIn.waitForFunction(() => {
      const editor = document.getElementById('profileEditor');
      const box = document.getElementById('profileUsername');
      return editor && !editor.hidden && box && box.value === 'ada_1';
    });
    await signedIn._ctx.close();
  });

  await test('a late session keeps the loading cover up until the owner editor paints', async () => {
    const owner = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'owner@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row));
    profiles.push({
      user_id: owner.user.id,
      username: 'ada_1',
      bio: 'Mine',
      is_public: true,
      created_at: '2024-06-01T00:00:00.000Z',
      skills_completed: 1
    });
    const p = await newPage(null, {
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_1', bio: 'local draft', isPublic: true
    })));
    p._holdProfileLookup = true;
    p._heldProfileLookups = [];
    p._holdOwnProfile = true;
    p._heldOwnProfiles = [];
    try {
      await p.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p.waitForFunction(() => (window.__authListeners || []).length > 0, { timeout: 20000 });
      const waitUntil = Date.now() + 20000;
      while (Date.now() < waitUntil && !p._heldProfileLookups.length) await sleep(50);
      assert(p._heldProfileLookups.length > 0, 'the first route is still waiting on profile lookup');
      const mid = await p.evaluate(() => ({
        pageHidden: document.getElementById('profilePage').hidden,
        editorHidden: document.getElementById('profileEditor').hidden,
        overlay: !!document.getElementById('loadingOverlay')
      }));
      assert.strictEqual(mid.pageHidden, true, 'the route has not opened a profile view yet');
      assert.strictEqual(mid.editorHidden, false, 'the editor stays in the markup until a view is chosen');
      assert.strictEqual(mid.overlay, true, 'the loading cover is up while the first route is choosing');
      await p.evaluate(() => {
        window.__blankFrames = 0;
        window.__blankWatch = setInterval(() => {
          const overlay = document.getElementById('loadingOverlay');
          const page = document.getElementById('profilePage');
          const covered = !!(overlay && overlay.isConnected);
          const painted = !!(page && !page.hidden);
          if (!covered && !painted) window.__blankFrames += 1;
        }, 16);
      });
      await p.evaluate(session => {
        const auth = window.__supabaseMock && window.__supabaseMock.auth;
        if (auth) auth.getSession = async () => ({ data: { session } });
        const listeners = window.__authListeners || [];
        if (!listeners.length) throw new Error('profile page did not subscribe to auth changes');
        listeners.forEach(cb => cb('SIGNED_IN', session));
      }, {
        access_token: owner.access_token,
        user: owner.user
      });
      const ownWait = Date.now() + 10000;
      while (Date.now() < ownWait && !p._heldOwnProfiles.length) await sleep(20);
      assert(p._heldOwnProfiles.length > 0, 'the replacement route is still fetching the owner profile');
      const gap = await p.evaluate(() => {
        const overlay = document.getElementById('loadingOverlay');
        const rect = overlay ? overlay.getBoundingClientRect() : null;
        return {
          covered: !!(overlay && overlay.isConnected && rect && rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9),
          pageHidden: document.getElementById('profilePage').hidden,
          blanks: window.__blankFrames
        };
      });
      assert.strictEqual(gap.covered, true, 'the cover stays up while the newer route is still fetching');
      assert.strictEqual(gap.pageHidden, true, 'the profile view has not painted yet');
      assert.strictEqual(gap.blanks, 0, 'no blank frame before the first route is released');
      const releaseLookup = p._heldProfileLookups.splice(0);
      p._holdProfileLookup = false;
      releaseLookup.forEach(fn => fn());
      await sleep(300);
      const afterFirst = await p.evaluate(() => {
        const overlay = document.getElementById('loadingOverlay');
        const rect = overlay ? overlay.getBoundingClientRect() : null;
        return {
          covered: !!(overlay && overlay.isConnected && rect && rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9),
          pageHidden: document.getElementById('profilePage').hidden,
          blanks: window.__blankFrames
        };
      });
      assert.strictEqual(afterFirst.covered, true, 'dropping the first route does not uncover a blank page');
      assert.strictEqual(afterFirst.pageHidden, true, 'the replacement route has not painted yet');
      assert.strictEqual(afterFirst.blanks, 0);
      p._holdOwnProfile = false;
      const releaseOwn = p._heldOwnProfiles.splice(0);
      releaseOwn.forEach(fn => fn());
      await p.waitForFunction(() => {
        const editor = document.getElementById('profileEditor');
        const box = document.getElementById('profileUsername');
        const profileBtn = document.querySelector('header #btnProfile');
        const signOut = document.getElementById('btnSignOut');
        const overlay = document.getElementById('loadingOverlay');
        return editor && !editor.hidden && box && box.value === 'ada_1'
          && profileBtn && profileBtn.textContent.trim() === 'Profile'
          && signOut && !overlay;
      }, { timeout: 10000 });
      const landed = await p.evaluate(() => ({
        editorHidden: document.getElementById('profileEditor').hidden,
        publicHidden: document.getElementById('profilePublicView').hidden,
        name: document.getElementById('profileUsername').value,
        publicName: document.getElementById('profilePublicName').textContent,
        profile: document.querySelector('header #btnProfile').textContent.trim(),
        href: document.querySelector('header #btnProfile').getAttribute('href'),
        email: document.querySelector('header .user-email').textContent,
        signOut: document.querySelector('header #btnSignOut').textContent.trim(),
        blanks: window.__blankFrames,
        overlay: !!document.getElementById('loadingOverlay')
      }));
      assert.strictEqual(landed.editorHidden, false);
      assert.strictEqual(landed.publicHidden, true);
      assert.strictEqual(landed.name, 'ada_1');
      assert.strictEqual(landed.publicName, '');
      assert.strictEqual(landed.profile, 'Profile');
      assert.strictEqual(landed.href, '/profile/me');
      assert.strictEqual(landed.email, 'owner@example.com');
      assert.strictEqual(landed.signOut, 'Sign out');
      assert.strictEqual(landed.overlay, false, 'the cover comes down after the owner editor paints');
      assert.strictEqual(landed.blanks, 0, 'the late session never shows a blank frame');
    } finally {
      await p.evaluate(() => { if (window.__blankWatch) clearInterval(window.__blankWatch); }).catch(() => {});
      const releaseLookup = (p._heldProfileLookups || []).splice(0);
      p._holdProfileLookup = false;
      releaseLookup.forEach(fn => fn());
      const releaseOwn = (p._heldOwnProfiles || []).splice(0);
      p._holdOwnProfile = false;
      releaseOwn.forEach(fn => fn());
    }
    await sleep(250);
    assert.strictEqual(await p.$eval('#profileEditor', e => e.hidden), false, 'the finished first lookup does not send the owner back to the public view');
    assert.strictEqual(await p.$eval('#profilePublicView', e => e.hidden), true);
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), 'ada_1');
    assert.strictEqual(await p.$eval('header #btnProfile', e => e.textContent.trim()), 'Profile');
    await p._ctx.close();
  });
  ctx.PROFILE_FIXTURES = PROFILE_FIXTURES;
}

async function standalone(ctx) {
  const {
    path,
    assert,
    sleep,
    waitForAppReady,
    newPage,
    openOwnProfile,
    test,
  } = ctx;
  await test('own profile is a standalone page without the tree focus query', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.profile.v1', JSON.stringify({ v: 1, username: 'isaac', bio: 'Hi', isPublic: true }));
      window.__skillgrove.collections.setSelected(['ee105-ucb', 'me132', 'am08']);
    });
    await sleep(200);
    const focus = await p.evaluate(() => new URLSearchParams(location.search).get('focus'));
    assert(focus && focus.split(',').includes('ee105') && focus.split(',').includes('me132') && focus.split(',').includes('am08'), focus);
    await openOwnProfile(p);
    await p.waitForFunction(() => location.pathname === '/profile/isaac');
    const landed = await p.evaluate(() => ({
      path: location.pathname,
      search: location.search,
      treeMounted: !!document.getElementById('treeView'),
      treeParked: window.__skillgrove.dom().parked,
      header: getComputedStyle(document.querySelector('header')).display,
      main: getComputedStyle(document.querySelector('main')).display,
      back: document.getElementById('profileBack').getAttribute('href'),
      backText: document.getElementById('profileBack').textContent,
      name: document.getElementById('profileUsername').value,
      editor: document.getElementById('profileEditor').hidden
    }));
    assert.strictEqual(landed.path, '/profile/isaac');
    assert.strictEqual(landed.search, '');
    assert.strictEqual(landed.treeMounted, false);
    assert.strictEqual(landed.treeParked, true);
    assert.strictEqual(landed.header, 'none');
    assert.strictEqual(landed.main, 'none');
    assert.strictEqual(landed.back, '/skilltree/');
    assert(/back to the tree/i.test(landed.backText));
    assert.strictEqual(landed.name, 'isaac');
    assert.strictEqual(landed.editor, false);
    await p.click('#profileBack');
    await p.waitForFunction(() => location.pathname.indexOf('/skilltree') === 0 && location.pathname.indexOf('/profile') < 0, { timeout: 30000 });
    await waitForAppReady(p);
    await sleep(300);
    const back = await p.evaluate(() => ({
      path: location.pathname,
      focus: new URLSearchParams(location.search).get('focus'),
      treeMounted: !!document.getElementById('treeView'),
      treeParked: window.__skillgrove.dom().parked,
      treeDisplay: document.getElementById('treeView') ? getComputedStyle(document.getElementById('treeView')).display : 'missing'
    }));
    assert(/\/skilltree\/$/.test(back.path), back.path);
    assert(back.focus && back.focus.includes('ee105'), back.focus);
    assert.strictEqual(back.treeMounted, true);
    assert.strictEqual(back.treeParked, false);
    assert.notStrictEqual(back.treeDisplay, 'none');
    assert.notStrictEqual(back.treeDisplay, 'missing');
    await p._ctx.close();
  });

  await test('profile opens and closes on the tree document, and a reload still uses the cold page', async () => {
    const p = await newPage();
    p._profileDelayMs = 400;
    await openOwnProfile(p);
    const open = await p.evaluate(() => ({
      path: location.pathname,
      shell: document.documentElement.classList.contains('profile-standalone'),
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName || 'transition'),
      base: (document.querySelector('base') || {}).href || ''
    }));
    assert.strictEqual(open.path, '/profile/me');
    assert.strictEqual(open.shell, true);
    assert.strictEqual(open.parked, true);
    assert.deepStrictEqual(open.running, []);
    assert.match(open.base, /\/skilltree\/$/);
    const exported = await p.evaluate(() => new Promise(resolve => {
      const orig = URL.createObjectURL;
      URL.createObjectURL = blob => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(blob);
        return 'blob:fake';
      };
      document.getElementById('btnExport').click();
      URL.createObjectURL = orig;
      setTimeout(() => resolve(''), 500);
    }));
    assert.match(exported, /"app": "skillgrove"/, 'export stays synchronous once the editor is visible');
    await p.click('#profileClose');
    await p.waitForFunction(() => {
      const page = document.getElementById('profilePage');
      return location.pathname.indexOf('/profile') < 0 && page && page.hidden && !document.documentElement.classList.contains('profile-standalone');
    }, { timeout: 30000 });
    await sleep(500);
    const closed = await p.evaluate(() => ({
      path: location.pathname,
      hidden: document.getElementById('profilePage').hidden,
      shell: document.documentElement.classList.contains('profile-standalone'),
      parked: window.__skillgrove.dom().parked,
      leaves: window.GinkgoLive && window.GinkgoLive.stats ? window.GinkgoLive.stats().leaves : 0
    }));
    assert.ok(closed.path.indexOf('/profile') < 0, closed.path);
    assert.strictEqual(closed.hidden, true);
    assert.strictEqual(closed.shell, false);
    assert.strictEqual(closed.parked, false);
    assert.ok(closed.leaves > 8, 'tree was rebuilt instead of unparked');
    await openOwnProfile(p);
    assert.strictEqual(await p.evaluate(() => location.pathname), '/profile/me');
    await p.click('#profileClose');
    await p.waitForFunction(() => document.getElementById('profilePage').hidden);
    p._profileDelayMs = 0;
    await openOwnProfile(p);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    const cold = await p.evaluate(() => ({
      path: location.pathname,
      editor: document.getElementById('profileEditor').hidden,
      shell: document.documentElement.classList.contains('profile-standalone')
    }));
    assert.strictEqual(cold.path, '/profile/me');
    assert.strictEqual(cold.editor, false);
    assert.strictEqual(cold.shell, true);
    await Promise.all([
      p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }),
      p.click('#profileClose')
    ]);
    await waitForAppReady(p);
    assert.ok((await p.evaluate(() => location.pathname)).indexOf('/profile') < 0);
    await p._ctx.close();
  });
}

async function defaults(ctx) {
  const {
    path,
    assert,
    NSKILL,
    sleep,
    openTreeScope,
    waitForAppReady,
    newPage,
    store,
    openOwnProfile,
    test,
  } = ctx;
  await test('group courses stays off for a fresh profile and an explicit on survives sync', async () => {
    const p = await newPage(null, {  });
    const fresh = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        ui: document.documentElement.dataset.ui || '',
        group: !!document.getElementById('btnGroup'),
        flag: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'groupCourses'))
      };
    });
    assert.strictEqual(fresh.ui, 'ginkgo');
    assert.strictEqual(fresh.group, false, 'the group-by-course control is gone');
    assert.strictEqual(fresh.flag, false);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"version":1,"skills":{}}');
      cur.version = 1;
      cur.skills = cur.skills && typeof cur.skills === 'object' && !Array.isArray(cur.skills) ? cur.skills : {};
      cur.groupCourses = true;
      cur.nightMode = 'dark';
      cur.musicOn = false;
      cur.university = 'generic';
      cur.savedAt = 5;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    const explicit = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        ui: document.documentElement.dataset.ui || '',
        groupCourses: cur.groupCourses,
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(explicit.ui, 'ginkgo');
    assert.strictEqual(explicit.groupCourses, true);
    assert.strictEqual(explicit.nightMode, 'dark');
    assert.strictEqual(explicit.musicOn, false);
    assert.strictEqual(explicit.university, 'generic');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      delete cur.groupCourses;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    const legacy = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        hasFlag: Object.prototype.hasOwnProperty.call(cur, 'groupCourses'),
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(legacy.hasFlag, false, 'the default is not written onto the saved progress');
    assert.strictEqual(legacy.nightMode, 'dark');
    assert.strictEqual(legacy.musicOn, false);
    assert.strictEqual(legacy.university, 'generic');

    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(500);
    const mirrorOnly = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        ui: document.documentElement.dataset.ui || '',
        hasFlag: Object.prototype.hasOwnProperty.call(cur, 'groupCourses'),
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(mirrorOnly.ui, 'ginkgo', 'a leftover layout key does not change the live tree');
    assert.strictEqual(mirrorOnly.hasFlag, false, 'reading the leftover key does not rewrite progress');
    assert.strictEqual(mirrorOnly.nightMode, 'dark');
    assert.strictEqual(mirrorOnly.musicOn, false);
    assert.strictEqual(mirrorOnly.university, 'generic');

    const synced = await p.evaluate(() => {
      const skills = {};
      const local = {
        version: 1, savedAt: 10, skills,
        groupCourses: true, nightMode: 'dark', musicOn: false, university: 'generic'
      };
      const remote = { version: 1, savedAt: 30, skills, nightMode: 'light' };
      const newerOff = { version: 1, savedAt: 40, skills, groupCourses: false, nightMode: 'auto' };
      const junk = { version: 1, savedAt: 50, skills, groupCourses: 'yes', musicOn: false };
      const merge = window.SkillgroveMigrate.mergeProgress;
      const kept = merge(local, remote);
      const off = merge(local, newerOff);
      const ignored = merge(local, junk);
      const blank = merge(
        { version: 1, savedAt: 1, skills, nightMode: 'dark', musicOn: false },
        { version: 1, savedAt: 2, skills }
      );
      return {
        keptFlag: kept.groupCourses,
        keptNight: kept.nightMode,
        keptMusic: kept.musicOn,
        keptUni: kept.university,
        offFlag: off.groupCourses,
        offNight: off.nightMode,
        junkFlag: ignored.groupCourses,
        junkMusic: ignored.musicOn,
        blankFlag: Object.prototype.hasOwnProperty.call(blank, 'groupCourses'),
        blankNight: blank.nightMode,
        blankMusic: blank.musicOn
      };
    });
    assert.strictEqual(synced.keptFlag, true, 'a later save without the flag keeps an explicit on');
    assert.strictEqual(synced.keptNight, 'light', 'the later night mode still wins');
    assert.strictEqual(synced.keptMusic, false);
    assert.strictEqual(synced.keptUni, 'generic');
    assert.strictEqual(synced.offFlag, false, 'a later explicit off wins');
    assert.strictEqual(synced.offNight, 'auto');
    assert.strictEqual(synced.junkFlag, true, 'an unknown flag does not wipe an explicit on');
    assert.strictEqual(synced.junkMusic, false);
    assert.strictEqual(synced.blankFlag, false, 'legacy shapes are not given a default flag');
    assert.strictEqual(synced.blankNight, 'dark');
    assert.strictEqual(synced.blankMusic, false);
    await p._ctx.close();
  });

  await test('new profile defaults to everything with playable only on', async () => {
    const surfaces = p => p.evaluate(() => {
      const app = globalThis.SkillgroveApp;
      if (app && typeof app.fillAllGridSections === 'function') app.fillAllGridSections();
      const sg = window.__skillgrove;
      const counts = window.GinkgoLive && window.GinkgoLive.stateCounts ? window.GinkgoLive.stateCounts() : { soon: 0 };
      const gridSoon = [...document.querySelectorAll('#gridView .tile.soon')];
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        play: document.getElementById('onlyPlay').checked,
        button: document.getElementById('scopeToggle').textContent,
        scope: sg.collections.scope(),
        focus: new URLSearchParams(location.search).get('focus'),
        tree: window.GinkgoLive && window.GinkgoLive.stats ? window.GinkgoLive.stats().leaves : 0,
        treeSoon: counts.soon || 0,
        gridSoon: gridSoon.length,
        gridSoonHidden: gridSoon.filter(t => t.style.display === 'none').length,
        hasScope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        playableOnly: parsed ? parsed.playableOnly : undefined,
        hasPlayable: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'playableOnly')),
        mirror: localStorage.getItem('skilltree.planscope.v1'),
        promptHidden: document.getElementById('focusPrompt').hidden,
        gridOn: document.getElementById('gridView').hidden === false,
        treeOn: document.getElementById('treeView').hidden === false
      };
    });
    const agree = (view, on) => {
      assert.strictEqual(view.play, on);
      assert.strictEqual(view.scope, null);
      assert.strictEqual(view.button, 'All boxes');
      assert.strictEqual(view.focus, null);
      assert.strictEqual(view.promptHidden, true);
      if (view.treeOn) {
        assert.ok(view.tree > 0, 'the Ginkgo tree draws leaves');
        assert.ok(view.treeSoon > 0);
      }
      if (view.gridOn) {
        assert.ok(view.gridSoon > 0);
        if (on) assert.strictEqual(view.gridSoonHidden, view.gridSoon, 'grid hides every coming-soon skill');
        else assert.strictEqual(view.gridSoonHidden, 0, 'grid shows coming-soon skills');
      }
    };

    const p = await newPage(null, { viewport: { width: 1280, height: 800 },  });
    await p.waitForFunction(() => window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 8);
    const fresh = await surfaces(p);
    agree(fresh, true);
    assert.strictEqual(fresh.hasScope, false, 'boot does not store a scope');
    assert.strictEqual(fresh.hasPlayable, false, 'boot does not store playable only');
    assert.strictEqual(fresh.mirror, null);
    assert.strictEqual(fresh.treeOn, true);
    await openTreeScope(p);
    await p.screenshot({ path: '/opt/cursor/artifacts/fresh-everything-playable.png' });

    await p.evaluate(() => document.getElementById('onlyPlay').click());
    const off = await surfaces(p);
    agree(off, false);
    assert.ok(off.treeSoon >= fresh.treeSoon, 'turning playable off keeps the coming-soon leaves');
    assert.strictEqual(off.playableOnly, false);
    assert.strictEqual(off.hasScope, false, 'turning playable off does not stamp a scope');
    assert.strictEqual(off.mirror, null);
    await p.screenshot({ path: '/opt/cursor/artifacts/playable-unchecked.png' });

    await p.evaluate(() => document.getElementById('onlyPlay').click());
    await p.evaluate(() => document.getElementById('onlyPlay').click());
    const toggled = await surfaces(p);
    agree(toggled, false);
    assert.strictEqual(toggled.playableOnly, false, 'a second toggle back to off stays off');

    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await sleep(400);
    const reloaded = await surfaces(p);
    agree(reloaded, false);
    assert.strictEqual(reloaded.playableOnly, false, 'playable only false survives reload');
    assert.strictEqual(reloaded.hasScope, false);

    await p.evaluate(() => {
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadProgress();
    });
    const synced = await surfaces(p);
    agree(synced, false);
    assert.strictEqual(synced.playableOnly, false, 'a second reload keeps playable only off');
    assert.strictEqual(synced.hasScope, false, 'reloading does not invent a scope');

    await p.evaluate(() => document.getElementById('btnReset').click());
    await p.waitForSelector('#confirmReset');
    await p.click('#confirmReset');
    await sleep(100);
    const reset = await surfaces(p);
    agree(reset, false);
    assert.strictEqual(reset.playableOnly, false, 'reset keeps an explicit playable only choice');
    assert.strictEqual(reset.hasScope, false);

    await p.evaluate(() => document.getElementById('vGrid').click());
    const grid = await surfaces(p);
    agree(grid, false);
    assert.strictEqual(grid.gridOn, true, 'grid view follows the saved playable only choice');
    await p.evaluate(() => document.getElementById('vTree').click());

    const remoteOn = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const remote = {
        version: 1, savedAt: (cur.savedAt || 0) + 1000, skills: cur.skills || {},
        scope: { v: 2, boxes: ['me132'] }, playableOnly: true, nightMode: 'dark'
      };
      const merged = window.SkillgroveMigrate.mergeProgress(cur, remote);
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(merged));
      window.__skillgrove.reloadProgress();
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const counts = window.GinkgoLive && window.GinkgoLive.stateCounts ? window.GinkgoLive.stateCounts() : { soon: 0 };
      const app = globalThis.SkillgroveApp;
      if (app && typeof app.fillAllGridSections === 'function') app.fillAllGridSections();
      return {
        scope: window.__skillgrove.collections.scope(),
        play: document.getElementById('onlyPlay').checked,
        night: saved.nightMode,
        playableOnly: saved.playableOnly,
        soon: counts.soon || 0,
        gridSoonHidden: [...document.querySelectorAll('#gridView .tile.soon')].filter(t => t.style.display === 'none').length,
        gridSoon: document.querySelectorAll('#gridView .tile.soon').length
      };
    });
    assert.deepStrictEqual(remoteOn.scope, ['me132']);
    assert.strictEqual(remoteOn.play, true, 'a later explicit playable only wins on sign-in');
    assert.strictEqual(remoteOn.playableOnly, true);
    assert.strictEqual(remoteOn.night, 'dark');
    assert.ok(remoteOn.soon > 0, 'the tree still paints coming-soon leaves after the merge');
    if (remoteOn.gridSoon > 0) {
      assert.strictEqual(remoteOn.gridSoonHidden, remoteOn.gridSoon, 'grid hides coming-soon skills after the merge');
    }
    await p._ctx.close();

    const other = await newPage(null, {  });
    assert.strictEqual(await other.evaluate(() => localStorage.getItem('skilltree.progress.v1')), null);
    const kept = await other.evaluate(() => {
      const local = { version: 1, skills: {} };
      const remote = {
        version: 1, savedAt: 80, skills: {},
        scope: { v: 2, boxes: ['ee105-ucb'] }, playableOnly: false, nightMode: 'dark'
      };
      const merged = window.SkillgroveMigrate.mergeProgress(local, remote);
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(merged));
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadProgress();
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const counts = window.GinkgoLive && window.GinkgoLive.stateCounts ? window.GinkgoLive.stateCounts() : { soon: 0 };
      return {
        scope: window.__skillgrove.collections.scope(),
        play: document.getElementById('onlyPlay').checked,
        night: saved.nightMode,
        playableOnly: saved.playableOnly,
        soon: counts.soon || 0,
        focus: new URLSearchParams(location.search).get('focus')
      };
    });
    assert.deepStrictEqual(kept.scope, ['ee105-ucb'], 'a fresh profile does not clobber a remote scope');
    assert.strictEqual(kept.play, false, 'a fresh profile does not clobber a remote playable only choice');
    assert.strictEqual(kept.playableOnly, false);
    assert.strictEqual(kept.night, 'dark');
    assert.ok(kept.soon > 0, 'the merged playable only off still paints coming-soon leaves');
    assert.strictEqual(kept.focus, 'ee105');
    await other._ctx.close();
  });

  await test('profile export keeps the unsaved everything default', async () => {
    const captureExport = () => new Promise(resolve => {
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
    const p = await newPage();
    await openOwnProfile(p);
    const fresh = JSON.parse(await p.evaluate(captureExport));
    assert.deepStrictEqual(fresh.scope, { v: 2, all: true }, 'an unsaved everything default exports as everything');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(fresh, 'playableOnly'), false);
    await p.evaluate(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1, skills: {}, scope: { v: 2, boxes: [] }, playableOnly: false
      }));
      window.__skillgrove.reloadProgress();
    });
    const emptied = JSON.parse(await p.evaluate(captureExport));
    assert.deepStrictEqual(emptied.scope, { v: 2, boxes: [] }, 'an explicit empty scope still exports empty');
    assert.strictEqual(emptied.playableOnly, false);
    await p._ctx.close();
  });

  await test('sign-in modal and footer link to privacy and terms', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600 } });
    await p.waitForSelector('.site-legal');
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
    }
    await p.waitForSelector('#btnSignIn', { visible: true });
    const hrefs = await p.$$eval('.site-legal a', els => els.map(a => a.getAttribute('href')));
    assert.ok(hrefs.includes('/privacy.html'), hrefs.join(','));
    assert.ok(hrefs.includes('/terms.html'), hrefs.join(','));
    const overflow = await p.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth
    }));
    assert.ok(overflow.scroll <= overflow.client + 1, JSON.stringify(overflow));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    const legal = await p.$eval('.auth-legal', el => ({
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      hrefs: Array.from(el.querySelectorAll('a')).map(a => a.getAttribute('href'))
    }));
    assert.match(legal.text, /Ages 13\+/);
    assert.match(legal.text, /Terms of Service/);
    assert.match(legal.text, /Privacy Policy/);
    assert.deepStrictEqual(legal.hrefs, ['/terms.html', '/privacy.html']);
    const fit = await p.evaluate(() => {
      const modal = document.getElementById('modal');
      const back = document.getElementById('modalBack');
      const foot = document.querySelector('.site-legal');
      const notice = document.querySelector('.auth-legal');
      const r = modal.getBoundingClientRect();
      const n = notice.getBoundingClientRect();
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        modalZ: Number(getComputedStyle(back).zIndex),
        footZ: getComputedStyle(foot).zIndex,
        inner: modal.scrollWidth <= modal.clientWidth + 1,
        legalTop: n.top,
        legalBottom: n.bottom,
        legalRight: n.right
      };
    });
    assert.ok(fit.left >= -1 && fit.right <= 391, JSON.stringify(fit));
    assert.ok(fit.top >= -1 && fit.bottom <= 601, JSON.stringify(fit));
    assert.ok(fit.inner, JSON.stringify(fit));
    assert.ok(fit.legalTop >= 0 && fit.legalBottom <= 600 && fit.legalRight <= 390, JSON.stringify(fit));
    assert.ok(fit.modalZ >= 80, JSON.stringify(fit));
    assert.ok(fit.footZ === 'auto' || Number(fit.footZ) < fit.modalZ, JSON.stringify(fit));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com'
      }
    };
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('auth listener missing');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    await p.waitForSelector('#btnSignOut');
    assert.strictEqual(await p.$eval('.site-legal a[href="/privacy.html"]', e => e.textContent.trim()), 'Privacy Policy');
    await p.click('#btnSignOut');
    await p.waitForSelector('#btnSignIn');
    assert.ok(await p.$('.site-legal a[href="/terms.html"]'));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    assert.match(await p.$eval('.auth-legal', e => e.textContent), /Ages 13\+/);
    await p._ctx.close();
  });
}

module.exports = { page, account, standalone, defaults };
