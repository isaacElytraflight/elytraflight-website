/**
 * Solar and lunar position for the live sky.
 * Run: node test-sky.js
 *
 * Expected sunrise, sunset, altitude, azimuth, and moon phase are almanac
 * values (NOAA sun, low-precision moon) for a fixed observer on the Tropic
 * of Cancer. Tolerances are a few minutes and a few degrees.
 */
const assert = require('assert');
const Sky = require('../sky.js');
const { mergeProgress, knownNightMode } = require('../migrate.js');

const MIN = 60 * 1000;
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('✓ ' + name);
    passed++;
  } catch (e) {
    console.log('✗ ' + name);
    console.error('  ', e && e.stack ? e.stack : e);
    failed++;
  }
}

function nearTime(got, iso, minutes) {
  const delta = Math.abs(got.getTime() - Date.parse(iso));
  assert.ok(delta <= minutes * MIN, got.toISOString() + ' vs ' + iso + ' (' + Math.round(delta / 1000) + 's)');
}

function near(got, want, tol, label) {
  assert.ok(Math.abs(got - want) <= tol, label + ' ' + got + ' vs ' + want);
}

function phaseDistance(a, b) {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
}

console.log('\n=== Sky ===\n');

test('longitude follows the time-zone offset, east positive', () => {
  near(Sky.longitudeFromOffset(240), -60, 0.001, 'UTC-4');
  near(Sky.longitudeFromOffset(-540), 135, 0.001, 'UTC+9');
  near(Sky.longitudeFromOffset(0), 0, 0.001, 'UTC');
});

test('sunrise and sunset at the tropic across seasons and zones', () => {
  const jun = Sky.sunTimes(2024, 6, 21, 23.44, 0);
  nearTime(jun.sunrise, '2024-06-21T05:14:42Z', 2);
  nearTime(jun.sunset, '2024-06-21T18:49:08Z', 2);
  const west = Sky.sunTimes(2024, 6, 21, 23.44, -60);
  nearTime(west.sunrise, '2024-06-21T09:14:44Z', 2);
  nearTime(west.sunset, '2024-06-21T22:49:10Z', 2);
  const winter = Sky.sunTimes(2024, 12, 21, 23.44, 135);
  nearTime(winter.sunrise, '2024-12-20T21:37:33Z', 2);
  nearTime(winter.sunset, '2024-12-21T08:18:43Z', 2);
  const equinox = Sky.sunTimes(2024, 3, 20, 23.44, 0);
  nearTime(equinox.sunrise, '2024-03-20T06:03:50Z', 2);
  nearTime(equinox.sunset, '2024-03-20T18:11:05Z', 2);
  const junLen = jun.sunset - jun.sunrise;
  const winLen = winter.sunset - winter.sunrise;
  assert.ok(junLen > winLen, 'summer day is longer than winter');
});

test('sun altitude and azimuth', () => {
  const winter = Sky.sunAltAz(new Date('2024-12-21T12:00:00Z'), 23.44, 0);
  near(winter.alt, 43.12, 1, 'winter noon alt');
  near(winter.az, 180.53, 1, 'winter noon az');
  const summer = Sky.sunAltAz(new Date('2024-06-21T12:00:00Z'), 23.44, 0);
  near(summer.alt, 89.56, 1, 'summer noon alt');
  assert.ok(summer.alt > winter.alt + 30, 'summer noon is higher');
  const evening = Sky.sunAltAz(new Date('2024-06-21T22:00:00Z'), 23.44, -60);
  near(evening.alt, 9.53, 1, 'evening alt');
  near(evening.az, 291.51, 1.5, 'evening az');
  const equinox = Sky.sunAltAz(new Date('2024-03-20T12:00:00Z'), 23.44, 0);
  near(equinox.alt, 66.64, 1, 'equinox noon alt');
  near(equinox.az, 175.4, 2, 'equinox noon az');
  assert.ok(evening.hourAngle > 0, 'afternoon hour angle is west');
  const morning = Sky.sunAltAz(new Date('2024-06-21T08:00:00Z'), 23.44, -60);
  assert.ok(morning.hourAngle < 0, 'morning hour angle is east');
});

test('sky phase follows the sun', () => {
  assert.strictEqual(Sky.phaseOf(40, 0), 'day');
  assert.strictEqual(Sky.phaseOf(-20, 0), 'night');
  assert.strictEqual(Sky.phaseOf(2, -30), 'sunrise');
  assert.strictEqual(Sky.phaseOf(2, 30), 'sunset');
  assert.strictEqual(Sky.skyAt(new Date('2024-12-21T12:00:00Z'), 23.44, 0).phase, 'day');
  assert.strictEqual(Sky.skyAt(new Date('2024-06-21T00:00:00Z'), 23.44, 0).phase, 'night');
  const rise = Sky.sunTimes(2024, 6, 21, 23.44, 0).sunrise;
  assert.strictEqual(Sky.skyAt(rise, 23.44, 0).phase, 'sunrise');
  const set = Sky.sunTimes(2024, 6, 21, 23.44, 0).sunset;
  assert.strictEqual(Sky.skyAt(set, 23.44, 0).phase, 'sunset');
});

test('moon altitude, azimuth, and phase', () => {
  const neu = Sky.moonAltAz(new Date('2024-01-11T11:57:00Z'), 23.44, 0);
  near(neu.alt, 39.66, 2, 'new moon alt');
  near(neu.az, 175.94, 2, 'new moon az');
  assert.ok(phaseDistance(neu.phase, 0) < 0.03, 'new moon phase ' + neu.phase);
  const full = Sky.moonAltAz(new Date('2024-06-22T01:08:00Z'), 23.44, 0);
  near(full.alt, 35.83, 2, 'full moon alt');
  near(full.az, 197.91, 2, 'full moon az');
  assert.ok(phaseDistance(full.phase, 0.5) < 0.03, 'full moon phase ' + full.phase);
  assert.ok(full.illuminated > 0.95, 'full moon is lit');
  const epoch = Sky.moonPhase(new Date('2000-01-06T18:14:00Z'));
  assert.ok(phaseDistance(epoch.phase, 0) < 0.03, 'epoch new moon ' + epoch.phase);
});

test('gibbous moons are more than half lit on the correct side', () => {
  const wax = Sky.moonCoverage(0.375);
  const wane = Sky.moonCoverage(0.625);
  assert.ok(wax.lit > 0.7 && wax.lit < 0.98, 'waxing gibbous lit fraction ' + wax.lit);
  assert.ok(wax.right > 0.55, 'waxing gibbous light is on the right ' + wax.right);
  assert.ok(wane.lit > 0.7 && wane.lit < 0.98, 'waning gibbous lit fraction ' + wane.lit);
  assert.ok(wane.right < 0.45, 'waning gibbous light is on the left ' + wane.right);
});

test('sun and moon sit on a south-facing sky', () => {
  const east = Sky.project(0, 90, 1000, 800);
  const west = Sky.project(0, 270, 1000, 800);
  const onHorizon = Sky.project(Sky.RISE_ALT, 180, 1000, 800);
  const below = Sky.project(-5, 90, 1000, 800);
  const high = Sky.project(80, 180, 1000, 800);
  const low = Sky.project(30, 180, 1000, 800);
  assert.strictEqual(east.visible, true);
  assert.ok(east.x < 500, 'east is left');
  assert.ok(west.x > 500, 'west is right');
  assert.ok(east.x < west.x);
  near(onHorizon.y, 800 - Sky.HORIZON, 1, 'horizon');
  assert.strictEqual(below.visible, false);
  assert.ok(high.y < low.y, 'a higher altitude is higher on the screen');
});

test('night mode merge keeps the later save', () => {
  const local = { version: 1, savedAt: 100, nightMode: 'light', skills: { a: { tier: 1 } } };
  const remote = { version: 1, savedAt: 200, nightMode: 'dark', skills: { a: { tier: 1 } } };
  assert.strictEqual(mergeProgress(local, remote).nightMode, 'dark');
  assert.strictEqual(mergeProgress(remote, local).nightMode, 'dark');
  const only = mergeProgress(local, { version: 1, savedAt: 50, skills: { a: { tier: 1 } } });
  assert.strictEqual(only.nightMode, 'light');
  assert.strictEqual(knownNightMode('auto'), 'auto');
  assert.strictEqual(knownNightMode('nope'), null);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
