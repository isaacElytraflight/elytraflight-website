#!/usr/bin/env node
/* Offline render of the canonical day and night beds.
   Uses the same scores and mix settings as public/skilltree/music.js.
   Writes wav files only. Default output is a temp directory, not the repo.
   Usage: node tools/space-music/render.mjs [--seconds N] [--sr 44100] [--mode day|night|both] [--out dir]
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const Music = require('../../public/skilltree/music.js');
const seeds = JSON.parse(fs.readFileSync(path.join(here, 'seeds.json'), 'utf8'));

if (seeds.day !== Music.DAY_SEED || seeds.night !== Music.NIGHT_SEED) {
  throw new Error('seeds.json does not match the generator');
}
if (seeds.durationSeconds !== Music.DURATION_S || seeds.cycleSeconds !== Music.CYCLE_S) {
  throw new Error('seeds.json duration does not match the generator');
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0) return fallback;
  return process.argv[i + 1];
}

const seconds = Number(arg('--seconds', String(Music.DURATION_S)));
const sr = Number(arg('--sr', '44100'));
const modeArg = arg('--mode', 'both');
const outDir = path.resolve(arg('--out', path.join(os.tmpdir(), 'skilltree-space-music')));
if (!(seconds > 0) || !(sr >= 8000)) throw new Error('bad --seconds or --sr');

function biqCoeffs(kind, cutoff, q, sampleRate) {
  const fc = Math.max(20, Math.min(sampleRate * 0.45, cutoff));
  const w0 = 2 * Math.PI * fc / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const cosw = Math.cos(w0);
  let b0, b1, b2, a0, a1, a2;
  if (kind === 'highpass') {
    b0 = (1 + cosw) / 2;
    b1 = -(1 + cosw);
    b2 = (1 + cosw) / 2;
  } else {
    b0 = (1 - cosw) / 2;
    b1 = 1 - cosw;
    b2 = (1 - cosw) / 2;
  }
  a0 = 1 + alpha;
  a1 = -2 * cosw;
  a2 = 1 - alpha;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function Biq() { this.z1 = 0; this.z2 = 0; }
Biq.prototype.run = function (x, c) {
  const y = c[0] * x + this.z1;
  this.z1 = c[1] * x - c[3] * y + this.z2;
  this.z2 = c[2] * x - c[4] * y;
  return y;
};

function Delay(n) {
  this.n = Math.max(1, n | 0);
  this.buf = new Float64Array(this.n);
  this.i = 0;
}
Delay.prototype.step = function (x) {
  const y = this.buf[this.i];
  this.buf[this.i] = x;
  this.i++;
  if (this.i >= this.n) this.i = 0;
  return y;
};

function Pole() { this.z = 0; }
Pole.prototype.run = function (x, damp) {
  this.z = (1 - damp) * x + damp * this.z;
  return this.z;
};

function lowerBound(events, t) {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function cosineEnv(local, dur, attack, release) {
  let g = 1;
  if (local < attack) g = 0.5 - 0.5 * Math.cos(Math.PI * local / attack);
  const tail = dur - local;
  if (tail < release) g *= 0.5 + 0.5 * Math.cos(Math.PI * (1 - tail / release));
  return g;
}

function bellEnv(local, attack, decay) {
  let g = Math.exp(-local / (decay / 3.2));
  if (local < attack) g *= local / Math.max(attack, 1e-4);
  return g;
}

function addOsc(buf, sampleRate, t0, n, tStart, tEnd, freq, amp, phase0, envAt, shape) {
  const chunk1 = t0 + n / sampleRate;
  const a = tStart > t0 ? tStart : t0;
  const b = tEnd < chunk1 ? tEnd : chunk1;
  if (b <= a) return;
  let i0 = Math.round((a - t0) * sampleRate);
  let i1 = Math.round((b - t0) * sampleRate);
  if (i0 < 0) i0 = 0;
  if (i1 > n) i1 = n;
  const step = freq / sampleRate;
  let phase = phase0 + freq * (t0 + i0 / sampleRate - tStart);
  phase -= Math.floor(phase);
  const sine = shape !== 'saw';
  for (let i = i0; i < i1; i++) {
    const local = t0 + i / sampleRate - tStart;
    const s = sine ? Math.sin(phase * 6.283185307179586) : (phase * 2 - 1);
    buf[i] += amp * envAt(local) * s;
    phase += step;
    if (phase >= 1) phase -= 1;
  }
}

function cutoffAt(tune, t, phase) {
  const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * tune.lfoHz * t + phase);
  const drift = 0.5 + 0.5 * Math.sin(2 * Math.PI * tune.driftHz * t);
  return tune.padLpBase + tune.padLpDepth * (tune.lfoMix * lfo + tune.driftMix * drift);
}

function makeBus(tune, sampleRate) {
  const comb = (rows) => rows.map(row => ({
    delay: new Delay(Math.round(row[0] * sampleRate)),
    pole: new Pole(),
    fb: row[1],
    damp: row[2]
  }));
  const alls = (rows) => rows.map(row => ({
    x: new Delay(Math.max(1, Math.round(row[0] * sampleRate))),
    y: new Delay(Math.max(1, Math.round(row[0] * sampleRate))),
    g: row[1]
  }));
  return {
    hpL: new Biq(), hpR: new Biq(),
    lpL: new Biq(), lpR: new Biq(),
    hpC: biqCoeffs('highpass', tune.padHp, 0.707, sampleRate),
    bellL: new Biq(), bellR: new Biq(),
    bellC: biqCoeffs('highpass', tune.bellHp, 0.707, sampleRate),
    delayL: new Delay(Math.round(tune.delayL * sampleRate)),
    delayR: new Delay(Math.round(tune.delayR * sampleRate)),
    poleL: new Pole(), poleR: new Pole(),
    preL: new Delay(Math.max(1, Math.round(tune.predelay * sampleRate))),
    preR: new Delay(Math.max(1, Math.round(tune.predelay * sampleRate))),
    combsL: comb(tune.combsL),
    combsR: comb(tune.combsR),
    allL: alls(tune.allL),
    allR: alls(tune.allR)
  };
}

function renderMode(mode, duration, sampleRate, file) {
  const tune = Music.spec(mode);
  const piece = Music.score(mode, duration);
  const n = Math.round(duration * sampleRate);
  const bus = makeBus(tune, sampleRate);
  const outAmp = Music.dbToAmp(tune.outputDb);
  const padAmp = Music.dbToAmp(tune.padDb);
  const subAmp = Music.dbToAmp(tune.subDb);
  const fadeIn = Math.min(4, duration * 0.2);
  const fadeOut = Math.min(6, duration * 0.25);
  const chunk = 4096;
  const padL = new Float64Array(chunk);
  const padR = new Float64Array(chunk);
  const subL = new Float64Array(chunk);
  const subR = new Float64Array(chunk);
  const bellL = new Float64Array(chunk);
  const bellR = new Float64Array(chunk);
  const pcm = Buffer.allocUnsafe(chunk * 4);
  const fd = fs.openSync(file, 'w');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + n * 4, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(n * 4, 40);
  fs.writeSync(fd, header);

  let peak = 0;
  let written = 0;
  const events = piece.events;
  for (let start = 0; start < n; start += chunk) {
    const len = Math.min(chunk, n - start);
    padL.fill(0, 0, len); padR.fill(0, 0, len);
    subL.fill(0, 0, len); subR.fill(0, 0, len);
    bellL.fill(0, 0, len); bellR.fill(0, 0, len);
    const t0 = start / sampleRate;
    const t1 = (start + len) / sampleRate;
    const from = lowerBound(events, t0 - 20);
    for (let e = from; e < events.length; e++) {
      const ev = events[e];
      if (ev.t >= t1) break;
      if (ev.t + ev.dur <= t0) continue;
      if (ev.kind === 'pad') {
        const freq = Music.midiToHz(ev.midi);
        const env = local => cosineEnv(local, ev.dur, tune.padAttack, tune.padRelease);
        for (let v = 0; v < tune.voices.length; v++) {
          const voice = tune.voices[v];
          const phase = ev.phases[v];
          const amp = ev.amp * voice.gain;
          addOsc(padL, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * Math.pow(2, voice.centsL / 1200), amp, phase, env, voice.type);
          addOsc(padR, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * Math.pow(2, voice.centsR / 1200), amp, phase + voice.phaseOff, env, voice.type);
        }
      } else if (ev.kind === 'sub') {
        const freq = Music.midiToHz(ev.midi);
        const env = local => cosineEnv(local, ev.dur, tune.subAttack, tune.subRelease);
        for (let v = 0; v < tune.subVoices.length; v++) {
          const voice = tune.subVoices[v];
          addOsc(subL, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * voice.ratio * Math.pow(2, voice.centsL / 1200), voice.gain, voice.phaseL, env, 'sine');
          addOsc(subR, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * voice.ratio * Math.pow(2, voice.centsR / 1200), voice.gain, voice.phaseR, env, 'sine');
        }
      } else if (ev.kind === 'bell') {
        const freq = Music.midiToHz(ev.midi);
        const gL = Math.cos(0.5 * Math.PI * ev.pan);
        const gR = Math.sin(0.5 * Math.PI * ev.pan);
        const env = local => bellEnv(local, ev.attack, ev.decay);
        for (let p = 0; p < ev.partials.length; p++) {
          const part = ev.partials[p];
          addOsc(bellL, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * part.ratio * Math.pow(2, part.centsL / 1200), ev.amp * part.gain * gL, part.phaseL, env, 'sine');
          addOsc(bellR, sampleRate, t0, len, ev.t, ev.t + ev.dur, freq * part.ratio * Math.pow(2, part.centsR / 1200), ev.amp * part.gain * gR, part.phaseR, env, 'sine');
        }
      }
    }

    let lpL = null;
    let lpR = null;
    let lpAge = 999;
    for (let i = 0; i < len; i++) {
      const t = t0 + i / sampleRate;
      if (lpAge >= 256) {
        lpL = biqCoeffs('lowpass', cutoffAt(tune, t, tune.lfoPhaseL), tune.padLpQ, sampleRate);
        lpR = biqCoeffs('lowpass', cutoffAt(tune, t, tune.lfoPhaseR), tune.padLpQ, sampleRate);
        lpAge = 0;
      }
      lpAge++;
      let l = bus.hpL.run(padL[i], bus.hpC);
      let r = bus.hpR.run(padR[i], bus.hpC);
      l = bus.lpL.run(l, lpL);
      r = bus.lpR.run(r, lpR);
      l *= padAmp * (1 + tune.tremDepth * Math.sin(2 * Math.PI * tune.tremHz * t + tune.tremPhaseL));
      r *= padAmp * (1 + tune.tremDepth * Math.sin(2 * Math.PI * tune.tremHz * t + tune.tremPhaseR));
      l += subL[i] * subAmp;
      r += subR[i] * subAmp;
      l += bus.bellL.run(bellL[i], bus.bellC);
      r += bus.bellR.run(bellR[i], bus.bellC);

      const dL = bus.delayL.step(0);
      const dR = bus.delayR.step(0);
      const fL = bus.poleL.run(dL, tune.delayDamp);
      const fR = bus.poleR.run(dR, tune.delayDamp);
      const echoL = tune.delayFb * fR;
      const echoR = tune.delayFb * fL;
      bus.delayL.buf[(bus.delayL.i + bus.delayL.n - 1) % bus.delayL.n] = l + echoL;
      bus.delayR.buf[(bus.delayR.i + bus.delayR.n - 1) % bus.delayR.n] = r + echoR;
      const midL = l + tune.delayMix * echoL;
      const midR = r + tune.delayMix * echoR;

      const sendL = bus.preL.step(midL);
      const sendR = bus.preR.step(midR);
      let accL = 0;
      let accR = 0;
      for (let c = 0; c < bus.combsL.length; c++) {
        const combL = bus.combsL[c];
        const combR = bus.combsR[c];
        const rawL = combL.delay.step(0);
        const rawR = combR.delay.step(0);
        const fbL = combL.fb * combL.pole.run(rawL, combL.damp);
        const fbR = combR.fb * combR.pole.run(rawR, combR.damp);
        combL.delay.buf[(combL.delay.i + combL.delay.n - 1) % combL.delay.n] = sendL + fbL;
        combR.delay.buf[(combR.delay.i + combR.delay.n - 1) % combR.delay.n] = sendR + fbR;
        accL += rawL;
        accR += rawR;
      }
      accL /= bus.combsL.length;
      accR /= bus.combsR.length;
      for (let a = 0; a < bus.allL.length; a++) {
        accL = allpassSample(bus.allL[a], accL);
        accR = allpassSample(bus.allR[a], accR);
      }
      let wetL = midL * (1 - tune.wetMix) + accL * tune.wetMix;
      let wetR = midR * (1 - tune.wetMix) + accR * tune.wetMix;
      const mid = (wetL + wetR) * 0.5;
      const side = (wetL - wetR) * 0.5 * tune.width;
      wetL = mid + side;
      wetR = mid - side;
      let edge = 1;
      if (t < fadeIn) edge = 0.5 - 0.5 * Math.cos(Math.PI * t / fadeIn);
      const tail = duration - t;
      if (tail < fadeOut) edge *= 0.5 + 0.5 * Math.cos(Math.PI * (1 - tail / fadeOut));
      wetL *= outAmp * edge;
      wetR *= outAmp * edge;
      const ap = Math.abs(wetL) > Math.abs(wetR) ? Math.abs(wetL) : Math.abs(wetR);
      if (ap > peak) peak = ap;
      if (wetL > 1) wetL = 1; else if (wetL < -1) wetL = -1;
      if (wetR > 1) wetR = 1; else if (wetR < -1) wetR = -1;
      pcm.writeInt16LE((wetL * 32767) | 0, i * 4);
      pcm.writeInt16LE((wetR * 32767) | 0, i * 4 + 2);
    }
    fs.writeSync(fd, pcm, 0, len * 4);
    written += len;
  }
  fs.closeSync(fd);
  return { file, seconds: written / sampleRate, peak, hash: Music.hashScore(piece), seed: piece.seed, events: piece.events.length };
}

function allpassSample(ap, x) {
  const xD = ap.x.step(x);
  const yD = ap.y.step(0);
  const y = -ap.g * x + xD + ap.g * yD;
  ap.y.buf[(ap.y.i + ap.y.n - 1) % ap.y.n] = y;
  return y;
}

fs.mkdirSync(outDir, { recursive: true });
const modes = modeArg === 'both' ? ['day', 'night'] : [modeArg];
for (const mode of modes) {
  if (mode !== 'day' && mode !== 'night') throw new Error('mode must be day, night, or both');
  const file = path.join(outDir, mode + '.wav');
  const started = Date.now();
  const stat = renderMode(mode, seconds, sr, file);
  const took = ((Date.now() - started) / 1000).toFixed(1);
  process.stdout.write(mode + ' seed=' + stat.seed + ' events=' + stat.events + ' hash=' + stat.hash + ' seconds=' + stat.seconds.toFixed(2) + ' peak=' + stat.peak.toFixed(4) + ' wrote=' + stat.file + ' in ' + took + 's\n');
}
