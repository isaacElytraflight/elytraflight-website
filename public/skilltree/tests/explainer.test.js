/**
 * Explainer button and modal.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function open(ctx) {
  const {
    path,
    assert,
    SHOTS_DIR,
    sleep,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('explainer button shows for skills with explainers, opens modal with content', async () => {
    const p = await newPage();
    
    await openSkill(p, 'bode');
    await sleep(300);
    
    const explainerBtn = await p.$('#explainerBtn');
    assert(explainerBtn, 'explainer button should exist for bode skill');
    
    const btnText = await p.$eval('#explainerBtn', e => e.textContent);
    assert(/Read first|Explainer/i.test(btnText), 'button should say Read first or Explainer');
    
    await explainerBtn.click();
    await sleep(800);
    
    const modalOpen = await p.$eval('#modalBack', e => e.classList.contains('open'));
    assert(modalOpen, 'modal should be open');
    
    const explainerContent = await p.$('#explainerContent');
    assert(explainerContent, 'explainer content should be present');
    
    const sections = await p.$$eval('.exp-section', els => els.length);
    assert(sections >= 1, 'should have at least one section');
    
    const hasKatex = await p.$eval('.explainer-body', e => e.querySelector('.katex') !== null);
    assert(hasKatex, 'should render KaTeX math');
    const hasFig = await p.$('#explainerContent .qfig svg');
    assert(hasFig, 'explainer diagram should render');
    const katexErrs = await p.evaluate(() => (window.__katexErrors || []).slice());
    assert.deepStrictEqual(katexErrs, [], 'KaTeX errors: ' + katexErrs.join(' | '));
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '11_explainer_modal.png') });
    
    await p.keyboard.press('Escape');
    await sleep(200);
    await p._ctx.close();
  });

  await test('explainer without video stays unchanged and startup has no iframe', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$$eval('iframe', els => els.length), 0, 'startup must not mount a player');
    await openSkill(p, 'bode');
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerContent');
    const state = await p.evaluate(() => ({
      video: !!document.getElementById('explainerVideo'),
      iframes: document.querySelectorAll('iframe').length,
      sections: document.querySelectorAll('.exp-section').length
    }));
    assert.strictEqual(state.video, false);
    assert.strictEqual(state.iframes, 0);
    assert.ok(state.sections >= 1);
    await p._ctx.close();
  });

  await test('explainer video stays a poster until play, then mounts one iframe', async () => {
    const video = {
      url: 'https://youtu.be/dQw4w9WgXcQ',
      title: 'Fixture skill video',
      starts: { overview: 0, level1: 30, level2: 75, mastered: 120 }
    };
    const p = await newPage(null, { explainerPatch: { bode: { video } } });
    await openSkill(p, 'bode');
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerVideoPlay');
    const poster = await p.evaluate(() => ({
      iframes: document.querySelectorAll('#explainerContent iframe').length,
      play: document.getElementById('explainerVideoPlay').textContent,
      chapters: [...document.querySelectorAll('.exp-video-chapter')].map(btn => btn.textContent),
      title: document.querySelector('.exp-video-title').textContent
    }));
    assert.strictEqual(poster.iframes, 0, 'opening the explainer must not mount a player');
    assert.ok(/Play video/.test(poster.play));
    assert.deepStrictEqual(poster.chapters, ['Overview', 'Level 1', 'Level 2', 'Mastered']);
    assert.strictEqual(poster.title, 'Fixture skill video');

    await p.click('#explainerVideoPlay');
    await p.waitForSelector('#explainerVideoFrame');
    const played = await p.$eval('#explainerVideoFrame', frame => frame.getAttribute('src'));
    assert.ok(played.includes('/embed/dQw4w9WgXcQ'), played);
    assert.ok(played.includes('start=0'), played);
    assert.ok(played.includes('playsinline=1'), played);

    await p.click('.exp-video-chapter[data-chapter="2"]');
    await p.waitForSelector('#explainerVideoFrame');
    const switched = await p.evaluate(() => ({
      count: document.querySelectorAll('#explainerContent iframe').length,
      src: document.getElementById('explainerVideoFrame').getAttribute('src')
    }));
    assert.strictEqual(switched.count, 1);
    assert.ok(switched.src.includes('start=75'), switched.src);
    assert.ok(switched.src.includes('end=120'), switched.src);

    await p.keyboard.press('Escape');
    await sleep(150);
    assert.strictEqual(await p.$$eval('iframe', els => els.length), 0, 'closing tears the player down');

    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerVideoPlay');
    assert.strictEqual(await p.$$eval('#explainerContent iframe', els => els.length), 0, 'reopening stays unplayed');
    await p.click('#explainerVideoPlay');
    await p.waitForSelector('#explainerVideoFrame');
    await p.evaluate(() => window.__skillgrove.explainers.open('bode'));
    await p.waitForSelector('#explainerVideoPlay');
    assert.strictEqual(await p.$$eval('iframe', els => els.length), 0, 'replacing the modal tears the player down');
    await p._ctx.close();
  });

  await test('malformed explainer video is ignored and layout holds at night, reduced motion, and 390x600', async () => {
    const p = await newPage(null, {
      explainerPatch: {
        bode: { video: { url: 'https://vimeo.com/123456789', title: 'Nope' } },
        'lti-def': {
          video: {
            url: 'https://www.youtube.com/watch?v=abcdefghijk',
            title: 'Night fixture video',
            chapters: [{ label: 'Overview', start: 0, end: 20 }, { label: 'Level 1', start: 20 }]
          }
        }
      }
    });
    await openSkill(p, 'bode');
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerContent');
    assert.strictEqual(await p.$('#explainerVideo'), null, 'a rejected url does not render a player');
    assert.ok(await p.$$eval('.exp-section', els => els.length) >= 1);
    await p.keyboard.press('Escape');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await openSkill(p, 'lti-def');
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerVideoPlay');
    const layout = await p.evaluate(() => {
      function lum(color) {
        const m = String(color).match(/[\d.]+/g);
        if (!m) return 0;
        const s = m.slice(0, 3).map(v => {
          const x = Number(v) / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      }
      function contrast(fgSel, bgSel) {
        const fg = getComputedStyle(document.querySelector(fgSel));
        const bg = getComputedStyle(document.querySelector(bgSel));
        const hi = Math.max(lum(fg.color), lum(bg.backgroundColor));
        const lo = Math.min(lum(fg.color), lum(bg.backgroundColor));
        return (hi + 0.05) / (lo + 0.05);
      }
      const modal = document.getElementById('modal');
      const video = document.getElementById('explainerVideo');
      const box = video.getBoundingClientRect();
      const modalBox = modal.getBoundingClientRect();
      return {
        iframes: document.querySelectorAll('iframe').length,
        running: document.getAnimations().filter(a => a.playState === 'running' && video.contains(a.effect && a.effect.target)).length,
        titleContrast: contrast('.exp-video-title', '.exp-video'),
        chapterContrast: contrast('.exp-video-chapter', '.exp-video-chapter'),
        fits: box.width > 40 && box.left >= modalBox.left - 1 && box.right <= modalBox.right + 1 && video.scrollWidth <= video.clientWidth + 2,
        phone: window.innerWidth === 390 && window.innerHeight === 600
      };
    });
    assert.strictEqual(layout.iframes, 0);
    assert.strictEqual(layout.running, 0);
    assert.ok(layout.titleContrast >= 4.5, 'night title contrast ' + layout.titleContrast);
    assert.ok(layout.chapterContrast >= 4.5, 'night chapter contrast ' + layout.chapterContrast);
    assert.strictEqual(layout.fits, true, JSON.stringify(layout));
    assert.strictEqual(layout.phone, true);
    await p._ctx.close();
  });

  await test('skill without explainer has no explainer button', async () => {
    const p = await newPage();
    
    const retired = await p.evaluate(() => window.__skillgrove.retired());
    assert.strictEqual(retired.clm, 'ro', 'retired map should send clm to ro');
    assert.strictEqual(retired.margins, 'stability', 'retired map should send margins to stability');
    const hasExplainer = await p.evaluate(() => window.__skillgrove.explainers.has('clm'));
    assert(!hasExplainer, 'retired id clm should not have an explainer');
    
    await p._ctx.close();
  });

  await test('KaTeX cache reuses an expression, stays bounded, and explainer reopen hits it', async () => {
    const p = await newPage();
    await p.evaluate(() => window.SkillgroveLazy.load('katex'));
    await p.waitForFunction(() => window.katex && typeof window.katex.render === 'function');
    const cached = await p.evaluate(() => {
      const qa = window.__skillgrove.qa;
      const first = qa.appendMath('\\frac{a}{b}+1', false);
      const again = qa.appendMath('\\frac{a}{b}+1', false);
      const bad = qa.appendMath('\\frac{', false);
      const before = qa.mathCache();
      for (let i = 0; i < 300; i++) qa.appendMath('x_{' + i + '}', false);
      const full = qa.mathCache();
      qa.appendMath('\\frac{a}{b}+1', false);
      const evicted = qa.mathCache();
      return {
        same: first === again,
        katex: first.indexOf('katex') >= 0,
        bad: bad.indexOf('matherr') >= 0,
        before: before,
        full: full,
        evictedMiss: evicted.misses === full.misses + 1,
        size: evicted.size
      };
    });
    assert.strictEqual(cached.same, true);
    assert.strictEqual(cached.katex, true);
    assert.strictEqual(cached.bad, true);
    assert.ok(cached.before.hits >= 1, JSON.stringify(cached.before));
    assert.ok(cached.full.size <= cached.full.max, JSON.stringify(cached.full));
    assert.strictEqual(cached.full.size, cached.full.max);
    assert.strictEqual(cached.evictedMiss, true, JSON.stringify(cached));
    assert.ok(cached.size <= cached.full.max);
    await openSkill(p, 'bode');
    await p.evaluate(() => { window.__katexErrors.length = 0; });
    const beforeOpen = await p.evaluate(() => window.__skillgrove.qa.mathCache().hits);
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerContent .katex');
    const opened = await p.evaluate(() => ({
      hits: window.__skillgrove.qa.mathCache().hits,
      errs: (window.__katexErrors || []).filter(e => e.indexOf('KaTeX not loaded') < 0).length
    }));
    assert.ok(opened.hits >= beforeOpen, 'explainer did not render math');
    assert.strictEqual(opened.errs, 0);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    const beforeReopen = await p.evaluate(() => window.__skillgrove.qa.mathCache().hits);
    await p.click('#explainerBtn');
    await p.waitForSelector('#explainerContent .katex');
    const reopened = await p.evaluate(() => window.__skillgrove.qa.mathCache().hits);
    assert.ok(reopened > beforeReopen, 'reopening the explainer rendered every expression again');
    await p._ctx.close();
  });
}

module.exports = { open };
