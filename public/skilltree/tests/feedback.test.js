/**
 * Feedback posts and the top-bar, feedback, and profile screenshots.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function box(ctx) {
  const {
    fs,
    path,
    assert,
    errs,
    sleep,
    newPage,
    openSkill,
    openOwnProfile,
    test,
  } = ctx;
  async function sendFeedback(p, text, category) {
    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    await p.type('#fbMessage', text);
    if (category) await p.select('#fbCategory', category);
    await p.click('#fbSubmit');
    await sleep(300);
  }

  await test('feedback from a guest stores message, category, page, and context', async () => {
    const p = await newPage();
    await openSkill(p, 'half-circuit');
    await sendFeedback(p, 'The half-circuit figure is cramped.', 'bug');
    assert.strictEqual(p._feedbackPosts.length, 1);
    const post = p._feedbackPosts[0];
    const row = JSON.parse(post.body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(post.method, 'POST');
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer ' + anon);
    assert(/return=minimal/.test(post.headers.prefer));
    assert(!/service_role/i.test(post.body + JSON.stringify(post.headers)));
    assert.strictEqual(row.user_id, null);
    assert.strictEqual(row.message, 'The half-circuit figure is cramped.');
    assert.strictEqual(row.category, 'bug');
    assert.strictEqual(row.app_version, '1.2.0');
    assert(/skilltree/.test(row.page));
    assert.strictEqual(row.page.includes('#'), false);
    assert.strictEqual(row.context.skill_id, 'half-circuit');
    assert(/half circuits/i.test(row.context.skill_name));
    assert(row.context.user_agent);
    assert.strictEqual(await p.$('#fbMessage'), null);
    assert(/feedback was sent/.test(await p.$eval('#toast', e => e.textContent)));
    await p._ctx.close();
  });

  await test('feedback category is optional and a missing table fails gently', async () => {
    const guest = await newPage();
    await sendFeedback(guest, 'Please add a search box.');
    const row = JSON.parse(guest._feedbackPosts[0].body);
    assert.strictEqual(row.category, null);
    assert.strictEqual(row.context.skill_id, null);
    await guest.click('#btnFeedback');
    await guest.waitForSelector('#fbSubmit');
    await guest.click('#fbSubmit');
    await sleep(150);
    assert.strictEqual(guest._feedbackPosts.length, 1);
    assert(/Write a short message/.test(await guest.$eval('#fbError', e => e.textContent)));
    await guest._ctx.close();

    const missing = await newPage(null, { feedbackMode: 'missing' });
    await sendFeedback(missing, 'This should not crash.');
    assert(/isn't set up on the server yet/.test(await missing.$eval('#fbError', e => e.textContent)));
    assert(await missing.$('#fbMessage'));
    const errsBefore = errs.length;
    assert.strictEqual(errs.slice(errsBefore).length, 0);
    await missing._ctx.close();
  });

  await test('signed-in feedback uses that user id and access token', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await sendFeedback(p, 'Signed-in note', 'suggestion');
    const post = p._feedbackPosts[0];
    const row = JSON.parse(post.body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer user-access-token');
    assert.strictEqual(row.user_id, session.user.id);
    assert.strictEqual(row.category, 'suggestion');
    await p._ctx.close();
  });

  const UI_DIR = '/opt/cursor/artifacts/skillgrove-ui';
  fs.mkdirSync(UI_DIR, { recursive: true });
  async function shootUi(p, name) {
    await p.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); });
    await p.screenshot({ path: path.join(UI_DIR, name) });
  }
  await test('screenshots of the top bar, feedback modal, and profile page', async () => {
    for (const vp of [
      { name: 'desktop', viewport: { width: 1280, height: 800 } },
      { name: 'mobile', viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } }
    ]) {
      const p = await newPage(null, { viewport: vp.viewport });
      if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await p.click('#chromeToggle');
      const top = await p.evaluate(() => {
        const header = document.getElementById('appHeader').getBoundingClientRect();
        return { x: 0, y: 0, width: Math.ceil(header.width), height: Math.ceil(header.bottom) };
      });
      await p.screenshot({ path: path.join(UI_DIR, `topbar-${vp.name}.png`), clip: top });
      await p.click('#btnFeedback');
      await p.waitForSelector('#fbMessage');
      await p.type('#fbMessage', 'The tree is hard to pan on a phone.');
      await shootUi(p, `feedback-${vp.name}.png`);
      await p.keyboard.press('Escape');
      await sleep(150);
      await openOwnProfile(p);
      await shootUi(p, `profile-${vp.name}.png`);
      await p._ctx.close();
    }
  });
}

module.exports = { box };
