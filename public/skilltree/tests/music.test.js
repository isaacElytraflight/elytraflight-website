/**
 * Ambient music after the first gesture, and an explicit off that survives reload.
 * Loaded by test.js, which runs these functions in the original suite order.
 * ctx is the shared harness (test, newPage, fixture helpers). Names this
 * file publishes for a later file are written back onto ctx before return.
 */

async function play(ctx) {
  const {
    assert,
    sleep,
    waitForAppReady,
    clickReady,
    newPage,
    openSkill,
    test,
  } = ctx;
  await test('ambient music: on by default after the first gesture, and an explicit off survives', async () => {
    const p = await newPage();
    await p.evaluateOnNewDocument(() => {
      const Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig || Orig.__counting) return;
      function CountingContext(...args) {
        window.__audioStarts = (window.__audioStarts || 0) + 1;
        return new Orig(...args);
      }
      CountingContext.prototype = Orig.prototype;
      CountingContext.__counting = true;
      window.AudioContext = CountingContext;
      window.webkitAudioContext = CountingContext;
    });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForSelector('#settingsBtn', { timeout: 10000 });
    assert.strictEqual(await p.$('#musicToggle'), null, 'music controls stay unbuilt until Settings opens');
    const beforeOpen = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null');
      const night = document.getElementById('nightMode');
      const settings = document.getElementById('settingsBtn');
      return {
        settingsInHeader: !!(settings && settings.closest('.hrow')),
        nightInHeader: !!(night && night.closest('.hrow')),
        musicOn: raw && raw.musicOn,
        playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing()),
        audioStarts: window.__audioStarts || 0
      };
    });
    assert.strictEqual(beforeOpen.settingsInHeader, true);
    assert.strictEqual(beforeOpen.nightInHeader, true);
    assert.ok(beforeOpen.musicOn == null, 'a default-on preference is not written until the student chooses');
    assert.strictEqual(beforeOpen.playing, false);
    assert.strictEqual(beforeOpen.audioStarts, 0, 'music does not open an audio context on load');

    await p.evaluate(() => { const el = document.activeElement; if (el && el.blur) el.blur(); });
    await p.keyboard.press('Escape');
    await p.keyboard.down('Shift');
    await p.keyboard.up('Shift');
    await sleep(150);
    const ignored = await p.evaluate(() => ({
      playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing()),
      audioStarts: window.__audioStarts || 0
    }));
    assert.strictEqual(ignored.playing, false);
    assert.strictEqual(ignored.audioStarts, 0, 'Escape and Shift do not spend the music gesture');
    await p.keyboard.press('End');
    await p.waitForFunction(() => window.SkillgroveMusic && window.SkillgroveMusic.playing(), { timeout: 8000 });
    await p.click('#settingsBtn');
    await p.waitForSelector('#musicToggle', { timeout: 10000 });
    const afterGesture = await p.evaluate(() => ({
      playing: window.SkillgroveMusic.playing(),
      audioStarts: window.__audioStarts || 0,
      musicOn: (JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || {}).musicOn,
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed'),
      label: document.getElementById('musicToggle').textContent,
      volume: document.getElementById('musicVolume').value,
      musicInSettings: !!document.getElementById('musicToggle').closest('#settingsPanel')
    }));
    assert.strictEqual(afterGesture.playing, true);
    assert.ok(afterGesture.audioStarts >= 1);
    assert.ok(afterGesture.musicOn == null);
    assert.strictEqual(afterGesture.pressed, 'true');
    assert.strictEqual(afterGesture.label, 'Music on');
    assert.strictEqual(afterGesture.volume, '70');
    assert.strictEqual(afterGesture.musicInSettings, true);

    await p.click('#musicToggle');
    const turnedOff = await p.evaluate(() => ({
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed'),
      label: document.getElementById('musicToggle').textContent,
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn,
      playing: window.SkillgroveMusic.playing()
    }));
    assert.strictEqual(turnedOff.pressed, 'false');
    assert.strictEqual(turnedOff.label, 'Music off');
    assert.strictEqual(turnedOff.musicOn, false);
    assert.strictEqual(turnedOff.playing, false);

    await p.click('#musicToggle');
    await p.$eval('#musicVolume', el => {
      el.value = '35';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const turnedOn = await p.evaluate(() => ({
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed'),
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn,
      volume: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicVolume,
      playing: window.SkillgroveMusic.playing()
    }));
    assert.strictEqual(turnedOn.pressed, 'true');
    assert.strictEqual(turnedOn.musicOn, true);
    assert.strictEqual(turnedOn.volume, 0.35);
    assert.strictEqual(turnedOn.playing, true, 'a second toggle back on starts music again');

    await p.click('#musicToggle');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn), false);
    assert.strictEqual(await p.evaluate(() => window.SkillgroveMusic.playing()), false);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await waitForAppReady(p);
    await p.waitForSelector('#settingsBtn', { timeout: 10000 });
    await p.click('#settingsBtn');
    await p.waitForSelector('#musicToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#musicToggle', el => el.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#musicToggle', el => el.textContent), 'Music off');
    assert.strictEqual(await p.$eval('#musicVolume', el => el.value), '35');
    await p.click('#settingsClose');
    await p.click('header h1');
    await sleep(200);
    const stayedOff = await p.evaluate(() => ({
      playing: window.SkillgroveMusic.playing(),
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn
    }));
    assert.strictEqual(stayedOff.playing, false, 'an explicit off stays off after a later gesture');
    assert.strictEqual(stayedOff.musicOn, false);
    const sync = await p.evaluate(() => {
      const merge = window.SkillgroveMigrate.mergeProgress;
      const offLocal = merge(
        { version: 1, skills: {}, musicOn: false, savedAt: 5 },
        { version: 1, skills: {}, savedAt: 50 }
      );
      const offRemote = merge(
        { version: 1, skills: {}, savedAt: 50 },
        { version: 1, skills: {}, musicOn: false, savedAt: 5 }
      );
      const untouched = merge(
        { version: 1, skills: {}, savedAt: 1 },
        { version: 1, skills: {}, savedAt: 2 }
      );
      return { offLocal: offLocal.musicOn, offRemote: offRemote.musicOn, untouched: untouched.musicOn };
    });
    assert.strictEqual(sync.offLocal, false);
    assert.strictEqual(sync.offRemote, false);
    assert.ok(sync.untouched == null, 'sync does not invent an explicit on');

    await openSkill(p, 'bode');
    await clickReady(p, '#startBtn');
    await p.waitForSelector('#quizSettingsBtn', { timeout: 10000 });
    await p.click('#quizSettingsBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    await p.waitForSelector('#musicToggle', { timeout: 10000 });
    const quiz = await p.evaluate(() => {
      const sound = document.getElementById('soundToggle');
      const music = document.getElementById('musicToggle');
      return {
        together: !!(sound && music && sound.closest('#settingsSound') && music.closest('#settingsSound')),
        pressed: music.getAttribute('aria-pressed'),
        volume: document.getElementById('musicVolume').value
      };
    });
    assert.strictEqual(quiz.together, true, 'music sits next to the quiz sound control in Settings');
    assert.strictEqual(quiz.pressed, 'false');
    assert.strictEqual(quiz.volume, '35');
    await p._ctx.close();
  });
}

module.exports = { play };
