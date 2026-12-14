/**
 * Same seed, same score, and night integrated LUFS within 1 LU of day.
 * Run: node public/skilltree/tests/test-music.js
 */
const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Music = require('../music.js');

const src = fs.readFileSync(path.join(__dirname, '..', 'music.js'), 'utf8');
assert.ok(!/\bMath\.random\b/.test(src), 'the generator has an unseeded draw');

const seeds = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'tools', 'space-music', 'seeds.json'), 'utf8'));
assert.strictEqual(seeds.day, Music.DAY_SEED);
assert.strictEqual(seeds.night, Music.NIGHT_SEED);
assert.strictEqual(seeds.cycleSeconds, Music.CYCLE_S);
assert.strictEqual(seeds.cycles, Music.CYCLES);
assert.strictEqual(seeds.durationSeconds, Music.DURATION_S);

const dayA = Music.score('day');
const dayB = Music.score('day');
assert.strictEqual(Music.hashScore(dayA), Music.hashScore(dayB));
assert.strictEqual(Music.hashScore(dayA), 'e91d26b6');
assert.deepStrictEqual(dayA.events, dayB.events);
assert.strictEqual(dayA.seed, 42);
assert.strictEqual(dayA.duration, Music.DURATION_S);
assert.ok(!Object.prototype.hasOwnProperty.call(dayA, 'sampleRate'));

const night = Music.score('night');
assert.notStrictEqual(Music.hashScore(dayA), Music.hashScore(night));
assert.strictEqual(Music.hashScore(night), '2867a9cf');
assert.strictEqual(Music.hashScore(night), Music.hashScore(Music.score('night')));
assert.strictEqual(night.seed, 140);

const daySpec = Music.spec('day');
const nightSpec = Music.spec('night');
assert.strictEqual(daySpec.padLpBase, 520);
assert.strictEqual(daySpec.padLpDepth, 1100);
assert.strictEqual(daySpec.delayL, 0.437);
assert.strictEqual(daySpec.delayR, 0.613);
assert.strictEqual(daySpec.wetMix, 0.42);
assert.ok(nightSpec.padLpBase < daySpec.padLpBase);
assert.ok(nightSpec.bellGap[0] > daySpec.bellGap[0]);
assert.ok(nightSpec.wetMix > daySpec.wetMix);
assert.ok(nightSpec.delayL > daySpec.delayL);
assert.ok(nightSpec.width > daySpec.width);
assert.ok(nightSpec.padDrop > daySpec.padDrop);
assert.strictEqual(daySpec.outputDb, -8);
assert.ok(nightSpec.outputDb < daySpec.outputDb);

const chords = [];
for (const event of dayA.events) {
  if (event.kind === 'pad' && chords[chords.length - 1] !== event.chord) chords.push(event.chord);
}
assert.deepStrictEqual(chords.slice(0, 4), ['Dmaj9#11', 'Bm11', 'F#m11', 'Amaj9']);
assert.strictEqual(dayA.events.find(event => event.kind === 'sub').midi, 26);

const dayBells = dayA.events.filter(event => event.kind === 'bell');
const nightBells = night.events.filter(event => event.kind === 'bell');
assert.ok(dayBells.length > nightBells.length, 'night bells ' + nightBells.length + ' vs day ' + dayBells.length);
assert.ok(dayBells[0].t >= 8 && dayBells[0].t <= 10);
assert.ok(dayA.events.every(event => event.t >= 0 && event.dur > 0 && event.t < dayA.duration));

const shortA = Music.hashScore(Music.score('day', 90));
const shortB = Music.hashScore(Music.score('day', 90));
assert.strictEqual(shortA, shortB);
assert.notStrictEqual(shortA, Music.hashScore(dayA));

// BS.1770 integrated loudness of a render.mjs wav. Full-file, same K-weight as ffmpeg loudnorm.
function integratedLufs(file) {
  const buf = fs.readFileSync(file);
  const sr = buf.readUInt32LE(24);
  let p = 12;
  let dataStart = -1;
  let dataBytes = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'data') { dataStart = p + 8; dataBytes = size; break; }
    p += 8 + size;
  }
  assert.ok(dataStart > 0, 'wav has no data chunk');
  const frames = Math.floor(dataBytes / 4);
  const L = new Float64Array(frames);
  const R = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    const o = dataStart + i * 4;
    L[i] = buf.readInt16LE(o) / 32768;
    R[i] = buf.readInt16LE(o + 2) / 32768;
  }
  function coeffs(kind) {
    const f = kind === 'hs' ? 1681.974450955533 : 38.13547087602444;
    const Q = kind === 'hs' ? 0.7071752369554196 : 0.5003270373238773;
    const w0 = 2 * Math.PI * f / sr;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    let b0, b1, b2, a0, a1, a2;
    if (kind === 'hs') {
      const A = Math.pow(10, 3.999843853973347 / 40);
      const sA = Math.sqrt(A);
      b0 = A * ((A + 1) + (A - 1) * cw + 2 * sA * alpha);
      b1 = -2 * A * ((A - 1) + (A + 1) * cw);
      b2 = A * ((A + 1) + (A - 1) * cw - 2 * sA * alpha);
      a0 = (A + 1) - (A - 1) * cw + 2 * sA * alpha;
      a1 = 2 * ((A - 1) - (A + 1) * cw);
      a2 = (A + 1) - (A - 1) * cw - 2 * sA * alpha;
    } else {
      b0 = (1 + cw) / 2;
      b1 = -(1 + cw);
      b2 = (1 + cw) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cw;
      a2 = 1 - alpha;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  function filt(x, c) {
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = c[0] * x[i] + z1;
      z1 = c[1] * x[i] - c[3] * y + z2;
      z2 = c[2] * x[i] - c[4] * y;
      x[i] = y;
    }
  }
  const hs = coeffs('hs');
  const hp = coeffs('hp');
  filt(L, hs); filt(R, hs); filt(L, hp); filt(R, hp);
  const block = Math.round(0.4 * sr);
  const hop = Math.round(0.1 * sr);
  const energy = [];
  for (let i = 0; i + block <= frames; i += hop) {
    let sl = 0;
    let srSum = 0;
    for (let j = 0; j < block; j++) {
      sl += L[i + j] * L[i + j];
      srSum += R[i + j] * R[i + j];
    }
    energy.push(sl / block + srSum / block);
  }
  const fromEnergy = z => -0.691 + 10 * Math.log10(z);
  const absolute = energy.filter(z => fromEnergy(z) > -70);
  assert.ok(absolute.length > 0, 'loudness gate found no blocks in ' + file);
  const mean = rows => rows.reduce((sum, z) => sum + z, 0) / rows.length;
  const relativeGate = fromEnergy(mean(absolute)) - 10;
  const gated = absolute.filter(z => fromEnergy(z) >= relativeGate);
  assert.ok(gated.length > 0, 'relative gate found no blocks in ' + file);
  return fromEnergy(mean(gated));
}

const loudDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-loud-'));
let dayLufs = 0;
let nightLufs = 0;
let dayPeak = 0;
let nightPeak = 0;
try {
  const root = path.join(__dirname, '..', '..', '..');
  const rendered = spawnSync(process.execPath, [
    path.join(root, 'tools', 'space-music', 'render.mjs'),
    '--seconds', '48',
    '--sr', '44100',
    '--mode', 'both',
    '--out', loudDir
  ], { encoding: 'utf8' });
  assert.strictEqual(rendered.status, 0, rendered.stderr || rendered.stdout || 'render failed');
  for (const line of rendered.stdout.split('\n')) {
    const match = /^(day|night)\b.*\bpeak=([0-9.]+)/.exec(line);
    if (!match) continue;
    if (match[1] === 'day') dayPeak = Number(match[2]);
    else nightPeak = Number(match[2]);
  }
  dayLufs = integratedLufs(path.join(loudDir, 'day.wav'));
  nightLufs = integratedLufs(path.join(loudDir, 'night.wav'));
} finally {
  fs.rmSync(loudDir, { recursive: true, force: true });
}

const PEAK_LIMIT = Math.pow(10, -1 / 20);
const loudDelta = Math.abs(nightLufs - dayLufs);
assert.ok(Number.isFinite(dayLufs) && Number.isFinite(nightLufs), 'loudness was not finite');
assert.ok(loudDelta <= 1, 'night ' + nightLufs.toFixed(2) + ' LUFS, day ' + dayLufs.toFixed(2) + ' LUFS, delta ' + loudDelta.toFixed(2));
for (const row of [['day', dayPeak], ['night', nightPeak]]) {
  assert.ok(row[1] > 0 && row[1] < PEAK_LIMIT, row[0] + ' peak ' + row[1] + ' exceeds -1 dBFS or is silent');
}

console.log('music determinism ok', Music.hashScore(dayA), Music.hashScore(night), 'bells', dayBells.length, nightBells.length, 'lufs', dayLufs.toFixed(2), nightLufs.toFixed(2), 'peak', dayPeak.toFixed(4), nightPeak.toFixed(4));
