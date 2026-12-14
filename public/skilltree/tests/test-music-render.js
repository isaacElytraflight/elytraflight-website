/**
 * Offline day-to-night crossfade stays bounded, stop/mute go silent,
 * and a night render stays within 4.5 dB unweighted RMS of day, including a second render.
 * The tight check is integrated LUFS in test-music.js. This window is the old 1.5 dB
 * plus the night trim that matches perceived loudness.
 * Run: node public/skilltree/tests/test-music-render.js
 */
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const MUSIC = path.join(__dirname, '..', 'music.js');
const PEAK_CEILING = 0.5;
const SILENCE = 1e-3;

function get(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve(body));
    });
    req.on('error', reject);
  });
}

async function launchChrome(port, profile) {
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank'
  ], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 50; i++) {
    try {
      const list = JSON.parse(await get(`http://127.0.0.1:${port}/json/list`));
      if (list[0] && list[0].webSocketDebuggerUrl) return { chrome, wsUrl: list[0].webSocketDebuggerUrl };
    } catch (e) { /* chrome still starting */ }
    await new Promise(r => setTimeout(r, 200));
  }
  chrome.kill('SIGKILL');
  throw new Error('Chrome did not open a DevTools port');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const waiter = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(JSON.stringify(msg.error)));
    else waiter.resolve(msg.result);
  });
  function call(method, params) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  return { ws, call, opened };
}

const HARNESS = `
(async () => {
  const Music = globalThis.SkillgroveMusic;
  const CEILING = ${PEAK_CEILING};
  function scan(buf) {
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    const n = ch0.length;
    const sr = buf.sampleRate;
    let peak = 0, nans = 0, peakT = 0;
    const bins = 8;
    const binPeak = new Array(bins).fill(0);
    for (let i = 0; i < n; i++) {
      const a = ch0[i], b = ch1[i];
      if (!Number.isFinite(a) || !Number.isFinite(b)) nans++;
      const m = Math.max(Math.abs(Number.isFinite(a) ? a : 0), Math.abs(Number.isFinite(b) ? b : 0));
      if (m > peak) { peak = m; peakT = i / sr; }
      const bi = Math.min(bins - 1, (i / n * bins) | 0);
      if (m > binPeak[bi]) binPeak[bi] = m;
    }
    return { peak, peakT, nans, seconds: n / sr, binPeak };
  }
  function region(buf, t0, t1) {
    const sr = buf.sampleRate;
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    const a = Math.max(0, Math.floor(t0 * sr));
    const b = Math.min(ch0.length, Math.floor(t1 * sr));
    let peak = 0, nans = 0;
    for (let i = a; i < b; i++) {
      const a = Number.isFinite(ch0[i]) ? Math.abs(ch0[i]) : 0;
      const b = Number.isFinite(ch1[i]) ? Math.abs(ch1[i]) : 0;
      if (!Number.isFinite(ch0[i]) || !Number.isFinite(ch1[i])) nans++;
      const m = a > b ? a : b;
      if (m > peak) peak = m;
    }
    return { peak, nans, samples: b - a };
  }
  function loud(buf, t0, t1) {
    const sr = buf.sampleRate;
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    const a = Math.max(0, Math.floor(t0 * sr));
    const b = Math.min(ch0.length, Math.floor(t1 * sr));
    let acc = 0, peak = 0, nans = 0;
    const n = b - a;
    for (let i = a; i < b; i++) {
      const l = ch0[i], r = ch1[i];
      if (!Number.isFinite(l) || !Number.isFinite(r)) { nans++; continue; }
      acc += l * l + r * r;
      const m = Math.abs(l) > Math.abs(r) ? Math.abs(l) : Math.abs(r);
      if (m > peak) peak = m;
    }
    const rms = n > 0 ? Math.sqrt(acc / (2 * n)) : 0;
    return { rms: rms, db: rms > 0 ? 20 * Math.log10(rms) : -Infinity, peak: peak, nans: nans, samples: n };
  }
  async function hold(skyValue, seconds) {
    const sr = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
    const sky = { value: skyValue };
    bind(ctx, sky);
    const step = 2;
    for (let t = step; t < seconds; t += step) {
      const when = t;
      ctx.suspend(when).then(() => {
        try { Music.updateSky(step); } finally { ctx.resume(); }
      });
    }
    const buf = await ctx.startRendering();
    Music.stop();
    const stat = loud(buf, 5, seconds);
    stat.sky = skyValue;
    return stat;
  }
  function bind(ctx, sky) {
    Music.bind({
      context: () => ctx,
      master: () => ctx.destination,
      sky: () => sky.value
    });
    Music.setVolume(0.7);
    Music.setMuted(false);
    Music.noteGesture();
    Music.start(true);
  }
  async function crossfade(seconds) {
    const sr = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
    const sky = { value: 0 };
    bind(ctx, sky);
    const step = 2;
    for (let t = step; t < seconds; t += step) {
      const when = t;
      ctx.suspend(when).then(() => {
        sky.value = Math.min(1, when / (seconds - step));
        try { Music.updateSky(step); } finally { ctx.resume(); }
      });
    }
    const buf = await ctx.startRendering();
    Music.stop();
    const stat = scan(buf);
    stat.skyEnd = sky.value;
    stat.ceiling = CEILING;
    return stat;
  }
  async function silenceCase(kind) {
    const seconds = 4;
    const stopAt = 2.5;
    const sr = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
    const sky = { value: 0 };
    bind(ctx, sky);
    ctx.suspend(stopAt).then(() => {
      try {
        if (kind === 'mute') Music.setMuted(true);
        else Music.stop();
      } finally { ctx.resume(); }
    });
    const buf = await ctx.startRendering();
    return {
      kind,
      before: region(buf, 1.2, stopAt),
      after: region(buf, stopAt + 0.2, seconds)
    };
  }
  try {
    const day = await hold(0, 12);
    const night = await hold(1, 12);
    const nightAgain = await hold(1, 12);
    const fade = await crossfade(32);
    const stopped = await silenceCase('stop');
    const muted = await silenceCase('mute');
    return { fade, stopped, muted, day, night, nightAgain };
  } catch (e) {
    return { error: String(e && e.stack || e) };
  }
})()
`;

async function main() {
  const port = 9300 + (process.pid % 500);
  const profile = path.join('/tmp', 'music-render-' + process.pid);
  fs.rmSync(profile, { recursive: true, force: true });
  const { chrome, wsUrl } = await launchChrome(port, profile);
  let failed = null;
  try {
    const client = connect(wsUrl);
    await client.opened;
    const loaded = await client.call('Runtime.evaluate', {
      expression: fs.readFileSync(MUSIC, 'utf8'),
      returnByValue: true
    });
    if (loaded.exceptionDetails) {
      throw new Error('music.js failed to load: ' + (loaded.exceptionDetails.text || ''));
    }
    const result = await client.call('Runtime.evaluate', {
      expression: HARNESS,
      awaitPromise: true,
      returnByValue: true,
      timeout: 120000
    });
    if (result.exceptionDetails) {
      const ex = result.exceptionDetails.exception;
      throw new Error(result.exceptionDetails.text + ' ' + (ex && ex.description || ''));
    }
    const data = result.result && result.result.value;
    if (!data || data.error) throw new Error(data && data.error || 'empty render result');
    console.log(JSON.stringify(data, null, 2));

    assert.strictEqual(data.fade.nans, 0, 'crossfade has NaN');
    assert.ok(data.fade.peak < PEAK_CEILING, 'crossfade peak ' + data.fade.peak + ' ceiling ' + PEAK_CEILING);
    assert.ok(data.fade.binPeak.every(v => v < PEAK_CEILING), 'a crossfade slice exceeds the ceiling');
    assert.ok(data.fade.skyEnd === 1, 'crossfade did not reach night');

    for (const row of [data.stopped, data.muted]) {
      assert.strictEqual(row.before.nans, 0, row.kind + ' before has NaN');
      assert.strictEqual(row.after.nans, 0, row.kind + ' after has NaN');
      assert.ok(row.before.samples > 0 && row.after.samples > 0, row.kind + ' empty region');
      assert.ok(row.before.peak > 0.008, row.kind + ' was already silent, peak ' + row.before.peak);
      assert.ok(row.after.peak < SILENCE, row.kind + ' still audible after 0.2s, peak ' + row.after.peak);
    }

    for (const row of [data.day, data.night, data.nightAgain]) {
      assert.strictEqual(row.nans, 0, 'level render has NaN');
      assert.ok(row.samples > 0 && row.rms > 0, 'level render was silent');
      assert.ok(row.peak < PEAK_CEILING, 'level peak ' + row.peak + ' ceiling ' + PEAK_CEILING);
    }
    const delta = Math.abs(data.night.db - data.day.db);
    assert.ok(delta <= 4.5, 'night rms ' + data.night.db.toFixed(2) + ' dB, day rms ' + data.day.db.toFixed(2) + ' dB, delta ' + delta.toFixed(2));
    const again = Math.abs(data.nightAgain.db - data.night.db);
    assert.ok(again <= 0.05, 'second night render ' + data.nightAgain.db.toFixed(3) + ' dB vs ' + data.night.db.toFixed(3) + ' dB');
    console.log('music render ok', 'peak', data.fade.peak.toFixed(4), 'day', data.day.db.toFixed(2), 'night', data.night.db.toFixed(2), 'again', data.nightAgain.db.toFixed(2), 'stop', data.stopped.after.peak, 'mute', data.muted.after.peak);
  } catch (e) {
    failed = e;
  } finally {
    try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { try { chrome.kill('SIGKILL'); } catch (err) { /* already gone */ } }
    await new Promise(r => setTimeout(r, 200));
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* profile can still be busy */ }
  }
  if (failed) throw failed;
}

main().catch(err => {
  console.error(err && err.stack || err);
  process.exit(1);
});
