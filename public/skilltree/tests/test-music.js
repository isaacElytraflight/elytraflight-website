/**
 * Same seed, same score. Run: node public/skilltree/tests/test-music.js
 */
const assert = require('assert');
const fs = require('fs');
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

console.log('music determinism ok', Music.hashScore(dayA), Music.hashScore(night), 'bells', dayBells.length, nightBells.length);
