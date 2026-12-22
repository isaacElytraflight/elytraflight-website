/* Deterministic D Lydian space bed for Elytraflight's Skill Tree.
   One seeded score drives live Web Audio and the offline renderer.
   Event times are seconds. Nothing here reads the clock or an unseeded generator.
   Day is the approved prototype: Dmaj9#11, Bm11, F#m11, Amaj9, detuned
   saw/sine pads, a lowpass LFO, a sub drone, sparse sine bells, ping-pong
   delay, and a Schroeder reverb. Night uses the same progression with a
   darker filter, fewer bells, and a wider, wetter space. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SkillgroveMusic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY_SEED = 42;
  const NIGHT_SEED = 140;
  const CYCLE_S = 52;
  const CYCLES = 69;
  const DURATION_S = CYCLE_S * CYCLES;
  const SR_REF = 44100;
  const OUTPUT_DB = -8;
  // Biquad lowpass Q is decibels. A positive Q peaks above unity, and the
  // comb loops were tuned for a damper that never adds gain, so 0.5 dB of Q
  // pushes loop gain over 1 and the tail grows. Butterworth stays at or under 0 dB.
  const LOOP_LP_Q = -10 * Math.log10(2);
  const LOOKAHEAD = 2.5;
  const CHORDS = [
    { name: 'Dmaj9#11', start: 0, end: 18, sub: 26, notes: [38, 45, 54, 61, 64, 68] },
    { name: 'Bm11', start: 13, end: 31, sub: 23, notes: [35, 42, 50, 57, 61, 64] },
    { name: 'F#m11', start: 26, end: 44, sub: 30, notes: [42, 49, 52, 56, 59, 66] },
    { name: 'Amaj9', start: 39, end: 57, sub: 21, notes: [33, 40, 49, 56, 59, 64] }
  ];
  const BELL_MIDI = [66, 68, 71, 73, 75, 78, 80, 83, 85, 87, 90, 92];
  const COMBS_L = [[3251, 0.84, 0.35], [3797, 0.86, 0.32], [4261, 0.83, 0.38], [4967, 0.85, 0.30]];
  const COMBS_R = [[3407, 0.84, 0.35], [3911, 0.86, 0.32], [4421, 0.83, 0.38], [5119, 0.85, 0.30]];
  const ALL_L = [[557, 0.6], [1123, 0.55], [1783, 0.5]];
  const ALL_R = [[593, 0.6], [1187, 0.55], [1861, 0.5]];

  function dbToAmp(db) { return Math.pow(10, db / 20); }
  function midiToHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function dampHz(damp) {
    const d = damp < 0.02 ? 0.02 : damp > 0.98 ? 0.98 : damp;
    return Math.max(180, Math.min(12000, -SR_REF * Math.log(d) / (2 * Math.PI)));
  }
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function range(rng, lo, hi) { return lo + (hi - lo) * rng(); }
  function combTimes(rows, scale, fbAdd) {
    return rows.map(row => [row[0] / SR_REF * scale, Math.min(0.93, row[1] + fbAdd), row[2]]);
  }

  const DAY = {
    name: 'day',
    seed: DAY_SEED,
    padHp: 90,
    padLpBase: 520,
    padLpDepth: 1100,
    padLpQ: 0.95,
    lfoHz: 0.062,
    lfoPhaseL: 0.4,
    lfoPhaseR: 0.75,
    driftHz: 0.023,
    lfoMix: 0.7,
    driftMix: 0.3,
    tremHz: 0.07,
    tremDepth: 0.08,
    tremPhaseL: 0.8,
    tremPhaseR: 1.1,
    padDb: -6,
    subDb: -16,
    padDrop: 0,
    padAttack: 4,
    padRelease: 5,
    subAttack: 5,
    subRelease: 6,
    voices: [
      { type: 'saw', gain: 0.46, centsL: -8.5, centsR: 8.5, phaseOff: 0.17 },
      { type: 'saw', gain: 0.34, centsL: 11, centsR: -11, phaseOff: 0.29 },
      { type: 'sine', gain: 0.36, centsL: -2, centsR: 2, phaseOff: 0.11 }
    ],
    subVoices: [
      { ratio: 1, gain: 1, centsL: 0, centsR: 1.5, phaseL: 0, phaseR: 0.03 },
      { ratio: 2, gain: 0.18, centsL: 0, centsR: 1.2, phaseL: 0.15, phaseR: 0.2 }
    ],
    bellHp: 420,
    bellDb: [-23, -17.5],
    bellGap: [4.2, 8.5],
    bellDecay: [2.6, 4.4],
    bellAttack: [0.008, 0.022],
    bellFirst: [8, 10],
    bellPan: [0.3, 0.7],
    echoChance: 0.35,
    echoGap: [0.55, 1.15],
    delayL: 0.437,
    delayR: 0.613,
    delayFb: 0.38,
    delayDamp: 0.28,
    delayMix: 0.22,
    predelay: 0.028,
    wetMix: 0.42,
    width: 0.72,
    outputDb: OUTPUT_DB,
    combsL: combTimes(COMBS_L, 1, 0),
    combsR: combTimes(COMBS_R, 1, 0),
    allL: ALL_L.map(row => [row[0] / SR_REF, row[1]]),
    allR: ALL_R.map(row => [row[0] / SR_REF, row[1]])
  };

  const NIGHT = Object.assign({}, DAY, {
    name: 'night',
    seed: NIGHT_SEED,
    padLpBase: 240,
    padLpDepth: 420,
    lfoHz: 0.04,
    tremHz: 0.045,
    tremDepth: 0.05,
    padDb: -9,
    subDb: -13,
    padDrop: 2,
    voices: [
      { type: 'saw', gain: 0.4, centsL: -6, centsR: 6, phaseOff: 0.17 },
      { type: 'saw', gain: 0.28, centsL: 8, centsR: -8, phaseOff: 0.29 },
      { type: 'sine', gain: 0.2, centsL: -2, centsR: 2, phaseOff: 0.11 }
    ],
    bellDb: [-30, -24],
    bellGap: [11, 18.5],
    bellFirst: [16, 26],
    echoChance: 0.12,
    delayL: 0.71,
    delayR: 1.02,
    delayFb: 0.46,
    delayMix: 0.36,
    wetMix: 0.64,
    width: 0.9,
    // One-cycle integrated LUFS matches day. Day stays at OUTPUT_DB.
    outputDb: -8.02,
    combsL: combTimes(COMBS_L, 1.28, 0.05),
    combsR: combTimes(COMBS_R, 1.28, 0.05),
    allL: ALL_L.map(row => [row[0] / SR_REF * 1.28, row[1]]),
    allR: ALL_R.map(row => [row[0] / SR_REF * 1.28, row[1]])
  });

  function spec(mode) { return mode === 'night' ? NIGHT : DAY; }

  function score(mode, duration) {
    const tune = spec(mode);
    const dur = duration == null ? DURATION_S : Math.max(0.5, Number(duration) || DURATION_S);
    const rng = makeRng(tune.seed);
    const events = [];
    const keep = Math.max(1, 6 - tune.padDrop);
    for (let base = 0; base < dur; base += CYCLE_S) {
      for (let c = 0; c < CHORDS.length; c++) {
        const chord = CHORDS[c];
        const t = base + chord.start;
        if (t >= dur) continue;
        const notes = chord.notes.slice(0, keep);
        const span = chord.end - chord.start;
        events.push({ kind: 'sub', chord: chord.name, t: t, dur: span, midi: chord.sub });
        for (let n = 0; n < notes.length; n++) {
          const midi = notes[n];
          const amp = dbToAmp(midi >= 54 ? -2 : -5.5) / chord.notes.length;
          events.push({
            kind: 'pad',
            chord: chord.name,
            t: t,
            dur: span,
            midi: midi,
            amp: amp,
            phases: [rng(), rng(), rng()]
          });
        }
      }
    }
    const last = dur - 2.5;
    let t = range(rng, tune.bellFirst[0], tune.bellFirst[1]);
    while (t < last) {
      const decay = range(rng, tune.bellDecay[0], tune.bellDecay[1]);
      const attack = range(rng, tune.bellAttack[0], tune.bellAttack[1]);
      const phaseL = rng();
      const phaseR = rng();
      const amp = dbToAmp(range(rng, tune.bellDb[0], tune.bellDb[1]));
      const pan = range(rng, tune.bellPan[0], tune.bellPan[1]);
      const midi = BELL_MIDI[Math.floor(rng() * BELL_MIDI.length)];
      events.push({
        kind: 'bell', chord: '', t: t, dur: attack + decay, midi: midi, amp: amp, pan: pan,
        attack: attack, decay: decay,
        partials: [
          { ratio: 1, gain: 1, centsL: -4, centsR: 4, phaseL: phaseL, phaseR: phaseR },
          { ratio: 2, gain: 0.28, centsL: -3, centsR: 3, phaseL: 0, phaseR: 0 },
          { ratio: 3, gain: 0.08, centsL: 2, centsR: -2, phaseL: 0, phaseR: 0 }
        ]
      });
      if (rng() < tune.echoChance && t + 0.9 < last) {
        const gap = range(rng, tune.echoGap[0], tune.echoGap[1]);
        events.push({
          kind: 'bell', chord: '', t: t + gap, dur: 3.2, midi: midi + 7, amp: amp * 0.45, pan: pan,
          attack: 0.012, decay: 3,
          partials: [{ ratio: 1, gain: 1, centsL: -5, centsR: 5, phaseL: 0, phaseR: 0 }]
        });
      }
      t += range(rng, tune.bellGap[0], tune.bellGap[1]);
    }
    events.sort((a, b) => a.t - b.t || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.midi - b.midi));
    return { mode: tune.name, seed: tune.seed, duration: dur, cycle: CYCLE_S, events: events };
  }

  function hashScore(piece) {
    let h = 2166136261;
    const eat = s => {
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
    };
    const q = x => String(Math.round(Number(x) * 1e6));
    eat(piece.mode + ':' + piece.seed + ':' + q(piece.duration) + '\n');
    const ev = piece.events;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      eat(e.kind + ',' + e.chord + ',' + e.midi + ',' + q(e.t) + ',' + q(e.dur) + ',' + q(e.amp || 0));
      if (e.phases) eat(',' + e.phases.map(q).join(','));
      if (e.partials) {
        for (let p = 0; p < e.partials.length; p++) {
          const part = e.partials[p];
          eat('|' + part.ratio + ',' + q(part.gain) + ',' + q(part.phaseL) + ',' + q(part.phaseR));
        }
      }
      eat('\n');
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  let bound = null;
  let gesture = false;
  let gestureArmed = false;
  let wanted = false;
  let mutedFlag = false;
  let volume = 0.7;
  let ctx = null;
  let origin = null;
  let originCtx = null;
  let running = false;
  let built = false;
  let schedTimer = 0;
  let skyTimer = 0;
  let duckGain = null;
  let volumeGain = null;
  let limiter = null;
  let sumBus = null;
  let releaseTimer = 0;
  let releaseSrc = null;
  let releaseSink = null;
  const sides = { day: null, night: null };

  function elapsed() {
    if (!ctx || origin == null || ctx !== originCtx) return 0;
    return Math.max(0, ctx.currentTime - origin);
  }
  function clearTimers() {
    if (schedTimer) clearInterval(schedTimer);
    if (skyTimer) clearInterval(skyTimer);
    schedTimer = 0;
    skyTimer = 0;
  }
  function stopSources(side) {
    const list = side.sources.splice(0);
    for (let i = 0; i < list.length; i++) {
      try { list[i].stop(); } catch (e) { /* already stopped */ }
    }
  }
  function quietSide(side) {
    if (!side) return;
    side.active = false;
    if (side.offTimer) {
      clearTimeout(side.offTimer);
      side.offTimer = 0;
    }
    stopSources(side);
    const mods = side.modulators;
    side.modulators = [];
    if (!mods) return;
    for (let i = 0; i < mods.length; i++) {
      try { mods[i].stop(); } catch (e) { /* already stopped */ }
      disconnectNode(mods[i]);
    }
  }
  function silence() {
    clearTimers();
    quietSide(sides.day);
    quietSide(sides.night);
    running = false;
  }
  function disconnectNode(node) {
    if (!node) return;
    try { node.disconnect(); } catch (e) { /* already disconnected */ }
  }
  function cancelRelease() {
    if (releaseTimer) {
      clearTimeout(releaseTimer);
      releaseTimer = 0;
    }
    const src = releaseSrc;
    const sink = releaseSink;
    releaseSrc = null;
    releaseSink = null;
    if (src) src.onended = null;
    if (sink) disconnectNode(sink);
    if (src) {
      try { src.stop(); } catch (e) { /* already stopped */ }
      disconnectNode(src);
    }
  }
  function dropGraph() {
    if (dropGraph.busy) return;
    dropGraph.busy = true;
    try {
      cancelRelease();
      silence();
      if (sides.day) disconnectNode(sides.day.gain);
      if (sides.night) disconnectNode(sides.night.gain);
      disconnectNode(sumBus);
      disconnectNode(duckGain);
      disconnectNode(volumeGain);
      disconnectNode(limiter);
      sides.day = null;
      sides.night = null;
      duckGain = null;
      volumeGain = null;
      limiter = null;
      sumBus = null;
      built = false;
      const audio = ctx;
      ctx = null;
      if (!audio || audio !== originCtx || audio.state === 'closed' || audio.state === 'interrupted') {
        origin = null;
        originCtx = null;
      }
    } finally {
      dropGraph.busy = false;
    }
  }
  function finishRelease(audio) {
    if (ctx !== audio || running) return;
    dropGraph();
  }
  function releaseGraph() {
    cancelRelease();
    clearTimers();
    running = false;
    if (!ctx || !volumeGain) {
      dropGraph();
      return;
    }
    const audio = ctx;
    const g = volumeGain.gain;
    const t = audio.currentTime;
    try {
      g.cancelScheduledValues(t);
      const now = g.value;
      g.setValueAtTime(Number.isFinite(now) ? Math.max(0, now) : 0, t);
      g.linearRampToValueAtTime(0, t + 0.1);
    } catch (e) {
      try { g.value = 0; } catch (err) { /* closed context */ }
    }
    const deadline = t + 0.11;
    const offline = typeof audio.startRendering === 'function';
    let armed = false;
    try {
      const src = audio.createBufferSource();
      const sink = audio.createGain();
      src.buffer = audio.createBuffer(1, 1, audio.sampleRate || SR_REF);
      sink.gain.value = 0;
      src.connect(sink);
      sink.connect(audio.destination);
      releaseSrc = src;
      releaseSink = sink;
      src.onended = () => {
        if (releaseSrc === src) releaseSrc = null;
        if (releaseSink === sink) releaseSink = null;
        disconnectNode(sink);
        finishRelease(audio);
      };
      src.start(deadline);
      armed = true;
    } catch (e) { /* closed context has no buffer source */ }
    if (!offline) releaseTimer = setTimeout(() => finishRelease(audio), armed ? 180 : 120);
    else if (!armed) releaseTimer = setTimeout(() => finishRelease(audio), 120);
  }
  function ramp(param, value, seconds) {
    if (!param || !ctx) return;
    const t = ctx.currentTime;
    const v = Math.max(0, value);
    try {
      param.cancelScheduledValues(t);
      param.setValueAtTime(param.value, t);
      param.linearRampToValueAtTime(v, t + Math.max(0.05, seconds));
    } catch (e) {
      param.value = v;
    }
  }
  function biquad(audio, type, freq, q) {
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  function wireLfo(audio, param, tune, phase) {
    const center = tune.padLpBase + tune.padLpDepth * 0.5 * (tune.lfoMix + tune.driftMix);
    param.setValueAtTime(center, audio.currentTime);
    const lfo = audio.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = tune.lfoHz;
    const lfoGain = audio.createGain();
    lfoGain.gain.value = tune.padLpDepth * tune.lfoMix * 0.5;
    lfo.connect(lfoGain);
    lfoGain.connect(param);
    lfo.start(audio.currentTime, phase / (2 * Math.PI * tune.lfoHz));
    const drift = audio.createOscillator();
    drift.type = 'sine';
    drift.frequency.value = tune.driftHz;
    const driftGain = audio.createGain();
    driftGain.gain.value = tune.padLpDepth * tune.driftMix * 0.5;
    drift.connect(driftGain);
    driftGain.connect(param);
    drift.start(audio.currentTime);
    return [lfo, drift];
  }
  function wireTrem(audio, param, tune, phase) {
    param.setValueAtTime(1, audio.currentTime);
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = tune.tremHz;
    const g = audio.createGain();
    g.gain.value = tune.tremDepth;
    osc.connect(g);
    g.connect(param);
    osc.start(audio.currentTime, phase / (2 * Math.PI * tune.tremHz));
    return osc;
  }
  function envCurve(skip, remain, dur, attack, release, amp, bell) {
    const n = 96;
    const curve = new Float32Array(n);
    const tau = bell ? (bell.decay / 3.2) : 0;
    for (let i = 0; i < n; i++) {
      const t = skip + remain * (i / (n - 1));
      let g = 1;
      if (bell) {
        g = Math.exp(-t / tau);
        if (t < bell.attack) g *= t / Math.max(bell.attack, 1e-4);
      } else {
        if (attack > 0 && t < attack) g = 0.5 - 0.5 * Math.cos(Math.PI * t / attack);
        const tail = dur - t;
        if (release > 0 && tail < release) g *= 0.5 + 0.5 * Math.cos(Math.PI * (1 - tail / release));
      }
      const y = g * amp;
      curve[i] = y < 0 ? 0 : y;
    }
    return curve;
  }
  function spawnOsc(audio, dest, type, freq, phase, when, dur, amp, attack, release, bell, tracker) {
    if (!(amp > 0) || !(freq > 0) || !(dur > 0)) return;
    const now = audio.currentTime;
    let startAt = when;
    let skip = 0;
    if (startAt < now) {
      skip = now - startAt;
      startAt = now + 0.001;
    }
    const remain = dur - skip;
    if (remain < 0.04) return;
    const buf = cycleBuffer(audio, type === 'saw' ? 'saw' : 'sine');
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.setValueAtTime(freq * buf.length / audio.sampleRate, startAt);
    try {
      gain.gain.setValueCurveAtTime(envCurve(skip, remain, dur, attack, release, amp, bell), startAt, remain);
    } catch (e) {
      gain.gain.setValueAtTime(amp, startAt);
    }
    src.connect(gain);
    gain.connect(dest);
    const cycle = buf.length / audio.sampleRate;
    const phaseNow = phase + skip * freq;
    const offset = (((phaseNow % 1) + 1) % 1) * cycle;
    try {
      src.start(startAt, offset);
      src.stop(startAt + remain + 0.03);
    } catch (e) {
      return;
    }
    tracker.push(src);
    src.onended = () => {
      const i = tracker.indexOf(src);
      if (i >= 0) tracker.splice(i, 1);
      try { src.disconnect(); gain.disconnect(); } catch (err) { /* node already gone */ }
    };
  }
  function cycleBuffer(audio, shape) {
    if (!cycleBuffer.cache) cycleBuffer.cache = new WeakMap();
    let entry = cycleBuffer.cache.get(audio);
    if (!entry) {
      entry = {};
      cycleBuffer.cache.set(audio, entry);
    }
    if (entry[shape]) return entry[shape];
    const n = 2048;
    const buf = audio.createBuffer(1, n, audio.sampleRate);
    const data = buf.getChannelData(0);
    if (shape === 'saw') {
      for (let i = 0; i < n; i++) data[i] = 2 * (i / n) - 1;
    } else {
      for (let i = 0; i < n; i++) data[i] = Math.sin((2 * Math.PI * i) / n);
    }
    entry[shape] = buf;
    return buf;
  }
  function detuned(freq, cents) { return freq * Math.pow(2, cents / 1200); }
  function trigger(side, event, when) {
    const tune = side.tune;
    const audio = ctx;
    if (event.kind === 'pad') {
      const freq = midiToHz(event.midi);
      for (let i = 0; i < tune.voices.length; i++) {
        const v = tune.voices[i];
        const phase = event.phases[i] || 0;
        spawnOsc(audio, side.padL, v.type, detuned(freq, v.centsL), phase, when, event.dur, event.amp * v.gain, tune.padAttack, tune.padRelease, null, side.sources);
        spawnOsc(audio, side.padR, v.type, detuned(freq, v.centsR), phase + v.phaseOff, when, event.dur, event.amp * v.gain, tune.padAttack, tune.padRelease, null, side.sources);
      }
    } else if (event.kind === 'sub') {
      const freq = midiToHz(event.midi);
      for (let i = 0; i < tune.subVoices.length; i++) {
        const v = tune.subVoices[i];
        spawnOsc(audio, side.subL, 'sine', detuned(freq * v.ratio, v.centsL), v.phaseL, when, event.dur, v.gain, tune.subAttack, tune.subRelease, null, side.sources);
        spawnOsc(audio, side.subR, 'sine', detuned(freq * v.ratio, v.centsR), v.phaseR, when, event.dur, v.gain, tune.subAttack, tune.subRelease, null, side.sources);
      }
    } else if (event.kind === 'bell') {
      const freq = midiToHz(event.midi);
      const gL = Math.cos(0.5 * Math.PI * clamp01(event.pan));
      const gR = Math.sin(0.5 * Math.PI * clamp01(event.pan));
      const bell = { attack: event.attack, decay: event.decay };
      for (let i = 0; i < event.partials.length; i++) {
        const p = event.partials[i];
        spawnOsc(audio, side.bellL, 'sine', detuned(freq * p.ratio, p.centsL), p.phaseL, when, event.dur, event.amp * p.gain * gL, 0, 0, bell, side.sources);
        spawnOsc(audio, side.bellR, 'sine', detuned(freq * p.ratio, p.centsR), p.phaseR, when, event.dur, event.amp * p.gain * gR, 0, 0, bell, side.sources);
      }
    }
  }
  function scheduleRange(side, from, to) {
    const D = side.piece.duration;
    const events = side.piece.events;
    const loop0 = Math.floor(Math.max(0, from) / D);
    const loop1 = Math.floor(Math.max(0, to - 1e-4) / D);
    for (let loop = loop0; loop <= loop1; loop++) {
      const base = loop * D;
      for (let i = 0; i < events.length; i++) {
        const start = base + events[i].t;
        if (start < from || start >= to) continue;
        trigger(side, events[i], origin + start);
      }
    }
  }
  function tickSchedule() {
    if (!running || !ctx) return;
    if (ctx.state === 'closed' || ctx.state === 'interrupted') {
      dropGraph();
      gesture = false;
      armGesture();
      return;
    }
    const el = elapsed();
    const limit = el + LOOKAHEAD;
    const names = ['day', 'night'];
    for (let n = 0; n < names.length; n++) {
      const side = sides[names[n]];
      if (!side || !side.active) continue;
      scheduleRange(side, side.scheduledUntil, limit);
      side.scheduledUntil = limit;
    }
  }
  function startTimers() {
    if (!schedTimer) schedTimer = setInterval(tickSchedule, 1000);
    if (!skyTimer) skyTimer = setInterval(() => updateSky(20), 20000);
  }
  function skyAmount() {
    if (!bound || typeof bound.sky !== 'function') return 0;
    const n = Number(bound.sky());
    return Number.isFinite(n) ? clamp01(n) : 0;
  }
  function updateSky(seconds) {
    if (!ctx || !built) return;
    const night = skyAmount();
    const dayLevel = Math.cos(night * Math.PI / 2);
    const nightLevel = Math.sin(night * Math.PI / 2);
    setSide('day', dayLevel, seconds);
    setSide('night', nightLevel, seconds);
    if (running) tickSchedule();
  }
  function setSide(name, level, seconds) {
    if (level <= 0.03 && !sides[name]) return;
    const side = ensureSide(name);
    if (!side) return;
    side.gainTarget = level;
    ramp(side.gain.gain, level, seconds);
    if (level > 0.03) {
      if (side.offTimer) { clearTimeout(side.offTimer); side.offTimer = 0; }
      if (!side.active) {
        side.active = true;
        side.scheduledUntil = Math.max(0, elapsed() - 20);
      }
    } else if (side.active && !side.offTimer) {
      side.offTimer = setTimeout(() => {
        side.offTimer = 0;
        if (side.gainTarget > 0.03) return;
        side.active = false;
        stopSources(side);
      }, Math.max(50, seconds * 1000));
    }
  }
  function comb(audio, seconds, fb, damp) {
    const delay = audio.createDelay(2);
    delay.delayTime.value = seconds;
    const lp = biquad(audio, 'lowpass', dampHz(damp), LOOP_LP_Q);
    const g = audio.createGain();
    g.gain.value = fb;
    delay.connect(lp);
    lp.connect(g);
    g.connect(delay);
    return delay;
  }
  function allpass(audio, seconds, g) {
    const dx = audio.createDelay(1);
    const dy = audio.createDelay(1);
    dx.delayTime.value = seconds;
    dy.delayTime.value = seconds;
    const feed = audio.createGain();
    feed.gain.value = -g;
    const fb = audio.createGain();
    fb.gain.value = g;
    const sum = audio.createGain();
    feed.connect(sum);
    dx.connect(sum);
    dy.connect(fb);
    fb.connect(sum);
    sum.connect(dy);
    return {
      input: node => { node.connect(dx); node.connect(feed); },
      output: sum
    };
  }
  function widthNodes(audio, left, right, amount) {
    const ll = audio.createGain();
    const lr = audio.createGain();
    const rl = audio.createGain();
    const rr = audio.createGain();
    ll.gain.value = (1 + amount) / 2;
    lr.gain.value = (1 - amount) / 2;
    rl.gain.value = (1 - amount) / 2;
    rr.gain.value = (1 + amount) / 2;
    const outL = audio.createGain();
    const outR = audio.createGain();
    left.connect(ll); ll.connect(outL);
    right.connect(lr); lr.connect(outL);
    left.connect(rl); rl.connect(outR);
    right.connect(rr); rr.connect(outR);
    return { L: outL, R: outR };
  }
  function mixStereo(audio, pairs) {
    const L = audio.createGain();
    const R = audio.createGain();
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const gL = audio.createGain();
      const gR = audio.createGain();
      gL.gain.value = pair.gain;
      gR.gain.value = pair.gain;
      pair.L.connect(gL); gL.connect(L);
      pair.R.connect(gR); gR.connect(R);
    }
    return { L: L, R: R };
  }
  function schroeder(audio, sendL, sendR, tune) {
    function bank(send, rows, alls) {
      const acc = audio.createGain();
      const scale = 1 / rows.length;
      for (let i = 0; i < rows.length; i++) {
        const c = comb(audio, rows[i][0], rows[i][1], rows[i][2]);
        const g = audio.createGain();
        g.gain.value = scale;
        send.connect(c);
        c.connect(g);
        g.connect(acc);
      }
      let node = acc;
      for (let i = 0; i < alls.length; i++) {
        const ap = allpass(audio, alls[i][0], alls[i][1]);
        ap.input(node);
        node = ap.output;
      }
      return node;
    }
    return { L: bank(sendL, tune.combsL, tune.allL), R: bank(sendR, tune.combsR, tune.allR) };
  }
  function pingPong(audio, dryL, dryR, tune) {
    const delayL = audio.createDelay(3);
    const delayR = audio.createDelay(3);
    delayL.delayTime.value = tune.delayL;
    delayR.delayTime.value = tune.delayR;
    const dampL = biquad(audio, 'lowpass', dampHz(tune.delayDamp), LOOP_LP_Q);
    const dampR = biquad(audio, 'lowpass', dampHz(tune.delayDamp), LOOP_LP_Q);
    const fbL = audio.createGain();
    const fbR = audio.createGain();
    fbL.gain.value = tune.delayFb;
    fbR.gain.value = tune.delayFb;
    dryL.connect(delayL);
    dryR.connect(delayR);
    delayL.connect(dampL); dampL.connect(fbL); fbL.connect(delayR);
    delayR.connect(dampR); dampR.connect(fbR); fbR.connect(delayL);
    const midL = audio.createGain();
    const midR = audio.createGain();
    dryL.connect(midL);
    dryR.connect(midR);
    const mixL = audio.createGain();
    const mixR = audio.createGain();
    mixL.gain.value = tune.delayMix;
    mixR.gain.value = tune.delayMix;
    fbR.connect(mixL); mixL.connect(midL);
    fbL.connect(mixR); mixR.connect(midR);
    return { L: midL, R: midR };
  }
  function ensureSide(name) {
    if (sides[name]) return sides[name];
    if (!ctx || !sumBus) return null;
    const tune = spec(name);
    const audio = ctx;
    const padL = audio.createGain();
    const padR = audio.createGain();
    const hpL = biquad(audio, 'highpass', tune.padHp, 0.707);
    const hpR = biquad(audio, 'highpass', tune.padHp, 0.707);
    const lpL = biquad(audio, 'lowpass', tune.padLpBase, tune.padLpQ);
    const lpR = biquad(audio, 'lowpass', tune.padLpBase, tune.padLpQ);
    const modulators = [];
    modulators.push.apply(modulators, wireLfo(audio, lpL.frequency, tune, tune.lfoPhaseL));
    modulators.push.apply(modulators, wireLfo(audio, lpR.frequency, tune, tune.lfoPhaseR));
    const tremL = audio.createGain();
    const tremR = audio.createGain();
    modulators.push(wireTrem(audio, tremL.gain, tune, tune.tremPhaseL));
    modulators.push(wireTrem(audio, tremR.gain, tune, tune.tremPhaseR));
    const padAmp = dbToAmp(tune.padDb);
    const padOutL = audio.createGain();
    const padOutR = audio.createGain();
    padOutL.gain.value = padAmp;
    padOutR.gain.value = padAmp;
    padL.connect(hpL); hpL.connect(lpL); lpL.connect(tremL); tremL.connect(padOutL);
    padR.connect(hpR); hpR.connect(lpR); lpR.connect(tremR); tremR.connect(padOutR);
    const subL = audio.createGain();
    const subR = audio.createGain();
    const subOutL = audio.createGain();
    const subOutR = audio.createGain();
    subOutL.gain.value = dbToAmp(tune.subDb);
    subOutR.gain.value = dbToAmp(tune.subDb);
    subL.connect(subOutL);
    subR.connect(subOutR);
    const bellL = audio.createGain();
    const bellR = audio.createGain();
    const bellHpL = biquad(audio, 'highpass', tune.bellHp, 0.707);
    const bellHpR = biquad(audio, 'highpass', tune.bellHp, 0.707);
    bellL.connect(bellHpL);
    bellR.connect(bellHpR);
    const dryL = audio.createGain();
    const dryR = audio.createGain();
    padOutL.connect(dryL); subOutL.connect(dryL); bellHpL.connect(dryL);
    padOutR.connect(dryR); subOutR.connect(dryR); bellHpR.connect(dryR);
    const mid = pingPong(audio, dryL, dryR, tune);
    const preL = audio.createDelay(1);
    const preR = audio.createDelay(1);
    preL.delayTime.value = tune.predelay;
    preR.delayTime.value = tune.predelay;
    mid.L.connect(preL);
    mid.R.connect(preR);
    const wet = schroeder(audio, preL, preR, tune);
    const mixed = mixStereo(audio, [
      { L: mid.L, R: mid.R, gain: 1 - tune.wetMix },
      { L: wet.L, R: wet.R, gain: tune.wetMix }
    ]);
    const wide = widthNodes(audio, mixed.L, mixed.R, tune.width);
    const merger = audio.createChannelMerger(2);
    wide.L.connect(merger, 0, 0);
    wide.R.connect(merger, 0, 1);
    const trim = audio.createGain();
    trim.gain.value = dbToAmp(tune.outputDb);
    const gain = audio.createGain();
    gain.gain.value = 0;
    merger.connect(trim);
    trim.connect(gain);
    gain.connect(sumBus);
    sides[name] = {
      tune: tune,
      piece: score(name),
      padL: padL,
      padR: padR,
      subL: subL,
      subR: subR,
      bellL: bellL,
      bellR: bellR,
      gain: gain,
      gainTarget: 0,
      active: false,
      scheduledUntil: 0,
      offTimer: 0,
      sources: [],
      modulators: modulators
    };
    return sides[name];
  }
  function ensureGraph(master) {
    if (built && ctx) return;
    sumBus = ctx.createGain();
    duckGain = ctx.createGain();
    volumeGain = ctx.createGain();
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    duckGain.gain.value = 1;
    volumeGain.gain.value = mutedFlag ? 0 : volume;
    sumBus.connect(duckGain);
    duckGain.connect(volumeGain);
    volumeGain.connect(limiter);
    limiter.connect(master);
    built = true;
  }
  function reallyStart() {
    if (!bound || !wanted || mutedFlag || !gesture) return;
    let live = null;
    let master = null;
    try {
      live = bound.context && bound.context();
      master = bound.master && bound.master();
    } catch (e) {
      return;
    }
    if (!live || !master) return;
    if (ctx && ctx !== live) dropGraph();
    else cancelRelease();
    if (originCtx !== live) {
      origin = null;
      originCtx = null;
    }
    ctx = live;
    try {
      ensureGraph(master);
      if (origin == null) {
        origin = ctx.currentTime;
        originCtx = ctx;
      }
      if (volumeGain) {
        const g = volumeGain.gain;
        const t = ctx.currentTime;
        g.cancelScheduledValues(t);
        g.setValueAtTime(volume, t);
      }
      running = true;
      updateSky(4);
      tickSchedule();
      startTimers();
      const pending = ctx.resume && ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (e) {
      silence();
    }
  }
  // These keys do not unlock audio, so they must not spend the one-time gesture.
  function keyUnlocksAudio(ev) {
    if (!ev || ev.repeat) return false;
    switch (ev.key) {
      case 'Escape':
      case 'Shift':
      case 'Control':
      case 'Alt':
      case 'Meta':
      case 'AltGraph':
      case 'CapsLock':
      case 'NumLock':
      case 'ScrollLock':
      case 'Fn':
      case 'FnLock':
      case 'Symbol':
      case 'SymbolLock':
      case 'Hyper':
      case 'Super':
        return false;
      default:
        return !!ev.key;
    }
  }

  function armGesture() {
    if (gestureArmed || gesture || typeof document === 'undefined' || !document.addEventListener) return;
    gestureArmed = true;
    const go = ev => {
      const t = ev && ev.target;
      if (t && t.closest && t.closest('.music-toggle')) return;
      if (ev && ev.type === 'keydown' && !keyUnlocksAudio(ev)) return;
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      gestureArmed = false;
      gesture = true;
      if (!(wanted && !mutedFlag)) return;
      /* The lazy loader already unlocked AudioContext on pointerdown. The
         graph build still waits until the first pan frame has painted. */
      const run = function () { if (wanted && !mutedFlag) reallyStart(); };
      if (ev && ev.type === 'pointerdown') {
        const afterPointer = function () {
          document.removeEventListener('pointerup', afterPointer, true);
          document.removeEventListener('pointercancel', afterPointer, true);
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function () { requestAnimationFrame(run); });
          } else {
            run();
          }
        };
        document.addEventListener('pointerup', afterPointer, true);
        document.addEventListener('pointercancel', afterPointer, true);
      } else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      } else {
        run();
      }
    };
    document.addEventListener('pointerdown', go, true);
    document.addEventListener('keydown', go, true);
  }
  function onVis() {
    if (!running || !ctx) return;
    if (typeof document !== 'undefined' && document.hidden) {
      clearTimers();
      try {
        const pending = ctx.suspend && ctx.suspend();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      } catch (e) { /* context already stopped */ }
      return;
    }
    try {
      const pending = ctx.resume && ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (e) { /* resume can reject after a discarded context */ }
    startTimers();
    updateSky(1.5);
  }
  function bind(opts) {
    bound = opts || {};
    if (typeof document !== 'undefined' && document.addEventListener && !bind.listening) {
      document.addEventListener('visibilitychange', onVis);
      bind.listening = true;
    }
    return api;
  }
  function start(fromGesture) {
    wanted = true;
    if (fromGesture) gesture = true;
    if (!bound) return;
    if (!gesture) { armGesture(); return; }
    if (mutedFlag) return;
    reallyStart();
  }
  function stop() {
    wanted = false;
    releaseGraph();
  }
  function setMuted(m) {
    mutedFlag = !!m;
    if (!bound) return;
    if (mutedFlag) {
      releaseGraph();
      return;
    }
    if (wanted && gesture) reallyStart();
  }
  function setVolume(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    volume = clamp01(n);
    if (volumeGain && ctx && !mutedFlag && running) {
      try {
        const g = volumeGain.gain;
        const t = ctx.currentTime;
        g.cancelScheduledValues(t);
        g.setValueAtTime(volume, t);
      } catch (e) { /* graph not built yet */ }
    }
  }
  function noteGesture() { gesture = true; }
  function duck(seconds) {
    if (!duckGain || !ctx || !running) return;
    const hold = Math.max(0.08, Number(seconds) || 0);
    const t = ctx.currentTime;
    const g = duckGain.gain;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.22, t + 0.03);
      g.linearRampToValueAtTime(0.22, t + hold);
      g.linearRampToValueAtTime(1, t + hold + 0.28);
    } catch (e) { /* automation can reject on a closed context */ }
  }
  function playing() { return !!running; }

  const api = {
    DAY_SEED: DAY_SEED,
    NIGHT_SEED: NIGHT_SEED,
    CYCLE_S: CYCLE_S,
    CYCLES: CYCLES,
    DURATION_S: DURATION_S,
    SR_REF: SR_REF,
    OUTPUT_DB: OUTPUT_DB,
    dbToAmp: dbToAmp,
    midiToHz: midiToHz,
    dampHz: dampHz,
    spec: spec,
    score: score,
    hashScore: hashScore,
    updateSky: updateSky,
    bind: bind,
    start: start,
    stop: stop,
    setMuted: setMuted,
    setVolume: setVolume,
    noteGesture: noteGesture,
    duck: duck,
    playing: playing
  };
  return api;
});
