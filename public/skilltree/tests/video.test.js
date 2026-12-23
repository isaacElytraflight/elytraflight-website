/**
 * YouTube video gate, and the recommended-video card on a skill.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function gate(ctx) {
  const {
    assert,
    videoGate,
    test,
  } = ctx;
  await test('video gate accepts a watch url, a youtu.be url, and an omitted field', async () => {
    const catalog = videoGate();
    assert.strictEqual(catalog.code, 0, catalog.out);
    assert(/video ok: \d+ skills, \d+ with a video/.test(catalog.out), catalog.out);
    const samples = [
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'A short segment', start: 90 },
      { url: 'http://youtube.com/watch?v=abcdefghijk', start: 0 },
      { url: 'https://www.youtu.be/Abcdefghij_?si=sharetoken' },
      { url: 'https://www.youtube.com/watch?v=Abc-efghijk&list=PLxxxx' }
    ];
    for (const sample of samples) {
      const got = videoGate(sample);
      assert.strictEqual(got.code, 0, JSON.stringify(sample) + ' ' + got.out);
      assert.strictEqual(got.out, 'accept');
    }
  });

  await test('video gate rejects a non-YouTube url, a bad id, and a bad start', async () => {
    const samples = [
      { url: 'https://vimeo.com/123456789' },
      { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' },
      { url: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/watch?v=short' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQX' },
      { url: 'https://youtu.be/dQw4w9WgXcQ/extra' },
      { url: 'https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: -1 },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 1.5 },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: '30' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: true },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '' },
      { url: 'not a url' },
      {},
      null,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    ];
    for (const sample of samples) {
      const got = videoGate(sample);
      assert.strictEqual(got.code, 1, 'should reject ' + JSON.stringify(sample) + ' ' + got.out);
      assert(/^reject: /.test(got.out), got.out);
    }
  });
}

async function card(ctx) {
  const {
    path,
    assert,
    sleep,
    newPage,
    now,
    openSkill,
    test,
  } = ctx;
  await test('a skill without a video field has no recommended-video card', async () => {
    // Real data now gives almost every skill a video, so strip bode's for this check.
    const p = await newPage(null, { videoPatch: { bode: undefined } });
    await openSkill(p, 'bode');
    const panel = await p.evaluate(() => ({
      card: !!document.getElementById('videoCard'),
      text: document.getElementById('panel').textContent,
      explainer: !!document.getElementById('explainerBtn'),
      start: (document.getElementById('startBtn') || {}).textContent || ''
    }));
    assert.strictEqual(panel.card, false);
    assert(!panel.text.includes('Recommended 3rd party video'));
    assert(!panel.text.includes('Relevant 3rd party video'));
    assert.strictEqual(panel.explainer, true);
    assert(/Start Round 1/.test(panel.start), panel.start);
    await p._ctx.close();
  });

  await test('a skill with a video field shows the card between Explainer and Start round', async () => {
    const p = await newPage(null, {
      videoPatch: {
        bode: { url: 'https://youtu.be/dQw4w9WgXcQ?si=abc', title: 'Essence of linear systems', start: 75 },
        tf: { url: 'https://www.youtube.com/watch?v=abcdefghijk' },
        'lti-def': { url: 'https://vimeo.com/123456789' },
        // Real data now gives rc-lpf a video, so strip it for the no-field check.
        'rc-lpf': undefined
      }
    });
    await openSkill(p, 'bode');
    const card = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('#panel #explainerBtn, #panel #videoCard, #panel #startBtn')].map(el => el.id);
      const node = document.getElementById('videoCard');
      const img = node.querySelector('img');
      return {
        ids,
        href: node.getAttribute('href'),
        target: node.getAttribute('target'),
        rel: node.getAttribute('rel'),
        thumb: img.getAttribute('src'),
        title: (node.querySelector('.video-title') || {}).textContent || '',
        label: node.querySelector('.video-kicker').textContent
      };
    });
    assert.deepStrictEqual(card.ids, ['explainerBtn', 'videoCard', 'startBtn']);
    assert.strictEqual(card.href, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75');
    assert.strictEqual(card.target, '_blank');
    assert.strictEqual(card.rel, 'noopener noreferrer');
    assert.strictEqual(card.thumb, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
    assert.strictEqual(card.title, 'Essence of linear systems');
    assert.strictEqual(card.label, 'Relevant 3rd party video (not endorsed)');

    async function fits(label) {
      const box = await p.evaluate(() => {
        const cardEl = document.getElementById('videoCard');
        const panel = document.getElementById('panel');
        const img = cardEl.querySelector('img');
        const cr = cardEl.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        const exp = document.getElementById('explainerBtn').getBoundingClientRect();
        const start = document.getElementById('startBtn').getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        return {
          between: exp.bottom <= cr.top + 1 && cr.bottom <= start.top + 1,
          inside: cr.width > 40 && cr.left >= pr.left - 1 && cr.right <= pr.right + 1,
          imgInside: ir.width > 20 && ir.right <= cr.right + 1 && ir.left >= cr.left - 1,
          noHScroll: cardEl.scrollWidth <= cardEl.clientWidth + 2
        };
      });
      assert.strictEqual(box.between, true, label + ' order ' + JSON.stringify(box));
      assert.strictEqual(box.inside, true, label + ' panel ' + JSON.stringify(box));
      assert.strictEqual(box.imgInside, true, label + ' thumb ' + JSON.stringify(box));
      assert.strictEqual(box.noHScroll, true, label + ' card scroll ' + JSON.stringify(box));
    }
    for (const zoom of [1, 1.5, 2]) {
      await p.setViewport({ width: 1280, height: 800 });
      await p.evaluate(z => { document.documentElement.style.zoom = String(z); }, zoom);
      await sleep(80);
      await fits('css zoom ' + zoom);
      const shot = await p.$('#panel');
      await shot.screenshot({ path: `/opt/cursor/artifacts/video-card-zoom-${String(zoom).replace('.', '')}.png` });
    }
    await p.evaluate(() => { document.documentElement.style.zoom = '1'; });
    await p.setViewport({ width: 640, height: 800 });
    await sleep(80);
    await fits('200% layout width');
    await p.setViewport({ width: 1280, height: 800 });

    await openSkill(p, 'tf');
    const plain = await p.evaluate(() => {
      const node = document.getElementById('videoCard');
      return {
        href: node.getAttribute('href'),
        title: !!node.querySelector('.video-title'),
        label: node.querySelector('.video-kicker').textContent
      };
    });
    assert.strictEqual(plain.href, 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.strictEqual(plain.title, false);
    assert.strictEqual(plain.label, 'Relevant 3rd party video (not endorsed)');

    await openSkill(p, 'lti-def');
    assert.strictEqual(await p.$('#videoCard'), null, 'a rejected url does not render a card');
    await openSkill(p, 'rc-lpf');
    assert.strictEqual(await p.$('#videoCard'), null, 'a skill left without the field has no card');

    await openSkill(p, 'bode');
    const expectedWatch = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75';
    // Record the URL the card would request and keep the click from opening
    // YouTube. The landed watch page (or a Google sorry page) is not part of
    // this check.
    await p.$eval('#videoCard', (card) => {
      card.addEventListener('click', (event) => {
        event.preventDefault();
        window.__videoCardRequest = {
          href: card.href,
          target: card.getAttribute('target')
        };
      }, true);
    });
    await p.click('#videoCard');
    const requested = await p.evaluate(() => window.__videoCardRequest || null);
    assert(requested, 'the card records the click request');
    assert.strictEqual(requested.href, expectedWatch, requested.href);
    assert.strictEqual(requested.target, '_blank');
    await p._ctx.close();
  });
}

module.exports = { gate, card };
