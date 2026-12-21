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

function hexLum(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('distant horizon tint stays darker than the foreground grass', () => {
  ['day', 'sunrise', 'sunset', 'night'].forEach(phase => {
    const near = Sky.groundTint(phase);
    const far = Sky.bgHorizonTint(phase);
    assert.ok(hexLum(far.fill) < hexLum(near.fill), phase + ' fill ' + far.fill + ' vs ' + near.fill);
    assert.ok(/^#[0-9a-f]{6}$/i.test(far.edge), phase + ' edge');
  });
});

test('distant horizon ridge valleys sit on HORIZON and peaks stay above it', () => {
  const width = 1000;
  const height = 800;
  const horizonY = height - Sky.HORIZON;
  const profile = Sky.bgHorizonProfile(width, height);
  assert.ok(profile.length >= 4, 'ridge has samples');
  assert.strictEqual(profile[0].x, 0);
  assert.strictEqual(profile[profile.length - 1].x, width);
  let peak = false;
  profile.forEach(pt => {
    assert.ok(pt.y <= horizonY + 0.01, 'valley or peak stays at or above the horizon ' + pt.y);
    assert.ok(pt.y >= horizonY - 12, 'peaks stay a distant few pixels ' + pt.y);
    if (pt.y < horizonY - 0.5) peak = true;
  });
  assert.ok(peak, 'ridge has at least one peak');
  const fill = Sky.bgHorizonRidge(width, height);
  const edge = Sky.bgHorizonEdge(width, height);
  assert.ok(fill.indexOf('Z') > 0, fill);
  assert.ok(fill.indexOf(' ' + height.toFixed(1)) > 0, 'fill reaches the bottom');
  assert.ok(edge.indexOf('Z') < 0, 'edge stays an open skyline');
  const again = Sky.bgHorizonRidge(width, height);
  assert.strictEqual(again, fill, 'a second ridge build is identical');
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

test('no moon near new moon', () => {
  assert.strictEqual(Sky.moonShown(0), false);
  assert.strictEqual(Sky.moonShown(1), false);
  assert.strictEqual(Sky.moonShown(359), false);
  const neu = Sky.moonAltAz(new Date('2024-01-11T11:57:00Z'), 23.44, 0);
  assert.ok(Sky.moonSeparation(neu.elongation) < Sky.MOON_MIN_ELONGATION, 'almanac new moon is inside the glare');
  assert.strictEqual(Sky.moonShown(neu.elongation), false);
  assert.strictEqual(Sky.moonPixel(0, 0, 0, false), 'clear');
  assert.strictEqual(Sky.moonPixel(0.01, 0, 0, true), 'clear');
  const ops = [];
  Sky.renderMoon(moonCanvas(ops), 0, false);
  assert.ok(ops.some(op => op.op === 'clear'), 'canvas is cleared');
  assert.ok(!ops.some(op => op.op === 'fill' || op.op === 'fillRect'), 'new moon draws no disc');
});

test('no moon when its distance from the sun is below the threshold', () => {
  const lim = Sky.MOON_MIN_ELONGATION;
  assert.ok(lim >= 10 && lim <= 15, 'threshold stays in the documented 10–15° band');
  const below = lim - 1;
  assert.ok(below > 7.2, 'past the old 0.02-phase new-moon cutoff');
  assert.strictEqual(Sky.moonShown(below), false);
  assert.strictEqual(Sky.moonShown(360 - below), false);
  near(Sky.moonSeparation(360 - below), below, 0.001, 'separation');
  assert.strictEqual(Sky.moonShown(lim), true);
  assert.strictEqual(Sky.moonShown(180), true);
  assert.strictEqual(Sky.moonPixel(below / 360, 0, 0, false), 'clear');
});

test('daytime moon dark side is transparent', () => {
  const phase = 0.15;
  assert.ok(Sky.moonShown(phase * 360), 'this crescent is far enough from the sun to draw');
  let inside = 0;
  let lit = 0;
  let clear = 0;
  for (let iy = 0; iy < 48; iy++) {
    for (let ix = 0; ix < 48; ix++) {
      const x = (ix + 0.5) / 48 * 2 - 1;
      const y = (iy + 0.5) / 48 * 2 - 1;
      if (x * x + y * y > 1) continue;
      inside++;
      const ink = Sky.moonPixel(phase, x, y, true);
      if (ink === 'lit') lit++;
      else if (ink === 'clear') clear++;
      else assert.fail('daytime unlit side is ' + ink);
    }
  }
  assert.ok(lit > inside * 0.05, 'lit limb is drawn ' + lit);
  assert.ok(clear > inside * 0.4, 'dark side is undrawn ' + clear);
  assert.strictEqual(Sky.moonPixel(phase, -0.75, 0, true), 'clear');
  assert.strictEqual(Sky.moonPixel(phase, 0.9, 0, true), 'lit');
  assert.strictEqual(Sky.moonPixel(phase, -0.75, 0, false), 'earthshine');
  const day = [];
  Sky.renderMoon(moonCanvas(day), phase, true);
  assert.ok(day.some(op => op.op === 'clear'));
  assert.ok(!day.some(op => op.op === 'fillRect'), 'daytime does not paint the unlit disc');
  assert.ok(day.some(op => op.op === 'fill' && String(op.fillStyle).toLowerCase() === '#f4f1e4'), 'only the lit part is filled');
  const night = [];
  Sky.renderMoon(moonCanvas(night), phase, false);
  assert.ok(night.some(op => op.op === 'fillRect'), 'night keeps faint earthshine on the unlit side');
});

test('stars at night and clouds by day', () => {
  const noon = Sky.skyDecor('day', 48);
  const late = Sky.skyDecor('day', 8);
  const dusk = Sky.skyDecor('sunset', 0);
  const night = Sky.skyDecor('night', -24);
  assert.strictEqual(noon.clouds, true);
  assert.strictEqual(noon.stars, false);
  assert.strictEqual(night.stars, true);
  assert.strictEqual(night.clouds, false);
  assert.ok(noon.cloudOpacity > late.cloudOpacity, 'clouds fade as the sun drops');
  assert.ok(late.cloudOpacity > dusk.cloudOpacity, 'clouds keep fading toward sunset');
  assert.ok(dusk.stars && dusk.starOpacity < night.starOpacity, 'stars fade in through twilight');
  const ops = [];
  Sky.paintStars(starCanvas(ops));
  assert.ok(ops.some(op => op.op === 'fillRect' && op.gradient), 'milky way band is painted');
  const stars = ops.filter(op => op.op === 'arc').length;
  assert.ok(stars > 100, 'starfield is drawn once onto the canvas ' + stars);
  installSkyDom();
  Sky.mount();
  const root = document.body.children[0];
  assert.strictEqual(root.id, 'sky');
  const clouds = findId(root, 'skyClouds');
  const starLayer = findId(root, 'skyStars');
  const horizon = findId(root, 'skyBgHorizon');
  assert.ok(clouds && clouds.children.length >= 3, 'cloud layer has a few clouds');
  assert.ok(starLayer && starLayer.children.some(child => child.tagName === 'canvas'), 'star layer has its canvas');
  assert.ok(horizon, 'distant horizon is mounted on the sky');
  assert.strictEqual(root.children[root.children.length - 1].id, 'skyBgHorizon', 'horizon paints after the sun and moon');
  assert.ok(horizon.children.length === 1 && horizon.children[0].tagName === 'svg', 'horizon hosts its ridge svg');
  Sky.mount();
  assert.strictEqual(root.children.filter(child => child.id === 'skyBgHorizon').length, 1, 'a second mount adds no second horizon');
  const day = new Date(2024, 5, 21, 12, 0, 0);
  const midnight = new Date(2024, 5, 21, 0, 0, 0);
  Sky.setClock(day);
  const dayDecor = decorAt(day);
  assert.strictEqual(dayDecor.sky.phase, 'day');
  assert.ok(parseFloat(clouds.style.opacity) > 0.5, 'clouds are present by day');
  assert.strictEqual(parseFloat(starLayer.style.opacity), 0);
  Sky.setClock(midnight);
  const nightDecor = decorAt(midnight);
  assert.strictEqual(nightDecor.sky.phase, 'night');
  assert.ok(parseFloat(starLayer.style.opacity) > 0.5, 'stars are present at night');
  assert.strictEqual(parseFloat(clouds.style.opacity), 0);
});

function moonCanvas(ops) {
  return {
    width: 0,
    height: 0,
    getContext() {
      return {
        fillStyle: '',
        clearRect() { ops.push({ op: 'clear' }); },
        fillRect() { ops.push({ op: 'fillRect', fillStyle: this.fillStyle }); },
        beginPath() {},
        arc() {},
        ellipse() {},
        rect() {},
        fill() { ops.push({ op: 'fill', fillStyle: this.fillStyle }); },
        clip() {},
        save() {},
        restore() {},
        translate() {},
        rotate() { ops.push({ op: 'rotate' }); }
      };
    }
  };
}

function starCanvas(ops) {
  return {
    width: 0,
    height: 0,
    getContext() {
      return {
        fillStyle: '',
        clearRect() { ops.push({ op: 'clear' }); },
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        createLinearGradient() {
          return { addColorStop() {} };
        },
        fillRect() { ops.push({ op: 'fillRect', gradient: typeof this.fillStyle === 'object' }); },
        beginPath() {},
        arc() { ops.push({ op: 'arc' }); },
        fill() { ops.push({ op: 'fill' }); }
      };
    }
  };
}

function findId(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  const kids = node.children || [];
  for (let i = 0; i < kids.length; i++) {
    const hit = findId(kids[i], id);
    if (hit) return hit;
  }
  return null;
}

function decorAt(date) {
  const lon = Sky.longitudeFromOffset(date.getTimezoneOffset());
  const sky = Sky.skyAt(date, Sky.LAT, lon);
  return { sky: sky, decor: Sky.skyDecor(sky.phase, sky.alt) };
}

function skyNode(tag) {
  const node = {
    tagName: tag,
    id: '',
    className: '',
    children: [],
    style: {},
    dataset: {},
    width: 0,
    height: 0,
    ops: [],
    setAttribute() {},
    appendChild(child) { child.parentNode = node; node.children.push(child); return child; },
    insertBefore(child) { child.parentNode = node; node.children.unshift(child); return child; },
    getBoundingClientRect() { return { top: 72, left: 0, width: 1200, height: 800 }; },
    addEventListener() {},
    dispatchEvent() {},
    get offsetWidth() { return 54; }
  };
  const classes = new Set();
  node.classList = {
    contains(name) { return classes.has(name); },
    add(name) { classes.add(name); },
    remove(name) { classes.delete(name); },
    toggle(name, on) {
      const next = on === undefined ? !classes.has(name) : !!on;
      if (next) classes.add(name); else classes.delete(name);
      return next;
    }
  };
  if (tag === 'canvas') {
    node.getContext = function () {
      return {
        fillStyle: '',
        clearRect() { node.ops.push('clear'); },
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        createLinearGradient() { return { addColorStop() {} }; },
        fillRect() { node.ops.push('fillRect'); },
        beginPath() {},
        arc() { node.ops.push('arc'); },
        ellipse() {},
        fill() { node.ops.push('fill'); },
        clip() {},
        translate() {},
        rotate() { node.ops.push('rotate'); }
      };
    };
  }
  return node;
}

function installSkyDom() {
  const body = skyNode('body');
  const root = skyNode('html');
  global.document = {
    body: body,
    documentElement: root,
    hidden: false,
    createElement(tag) { return skyNode(tag); },
    createElementNS(ns, tag) { return skyNode(tag); },
    getElementById() { return null; },
    addEventListener() {},
    dispatchEvent() {}
  };
  global.window = {
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener() {}
  };
}

test('ground y tracks the lowest skill and follows pan and zoom', () => {
  const tileH = 72;
  const nodes = { high: { x: 40, y: 100 }, mid: { x: 200, y: 250 }, low: { x: 80, y: 400 } };
  const bottom = Sky.lowestSkillBottom(nodes, tileH);
  assert.strictEqual(bottom, 400 + tileH);
  const box = Sky.groundBox(nodes, 168, tileH);
  assert.strictEqual(box.top, bottom + Sky.GROUND_GAP);
  assert.ok(box.top > bottom, 'grass starts a little below the lowest skill');
  const raised = Sky.groundWorldY(Sky.lowestSkillBottom({ only: { y: 80, h: 20 } }, tileH));
  assert.ok(raised < box.top, 'a higher lowest skill lifts the ground');
  assert.strictEqual(Sky.lowestSkillBottom({}, tileH), null);
  const panY = 120;
  near(Sky.groundScreenY(box.top, panY, 1), panY + box.top, 0.001, 'screen y');
  near(Sky.groundScreenY(box.top, panY + 40, 1), panY + 40 + box.top, 0.001, 'pan');
  near(Sky.groundScreenY(box.top, panY, 0.5), panY + box.top * 0.5, 0.001, 'zoom');
  near(Sky.groundScreenY(box.top, panY, 0.25) - Sky.groundScreenY(box.top, panY + 10, 0.25), -10, 0.001, 'pan is in screen pixels');
});

function angleDelta(a, b) {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

function installMemoryStorage() {
  if (typeof localStorage !== 'undefined') return;
  const store = Object.create(null);
  global.localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
    setItem(key, value) { store[key] = String(value); },
    removeItem(key) { delete store[key]; }
  };
}

test('observer location clamps, defaults, and stays in localStorage', () => {
  installMemoryStorage();
  localStorage.removeItem(Sky.LOCATION_KEY);
  const fallback = Sky.observer(new Date('2024-06-21T12:00:00Z'));
  near(fallback.lat, Sky.LAT, 0.001, 'default lat');
  assert.strictEqual(fallback.source, 'default');
  near(Sky.clampLat(120), 90, 0.001, 'lat clamp high');
  near(Sky.clampLat(-120), -90, 0.001, 'lat clamp low');
  near(Sky.clampLon(190), -170, 0.001, 'lon wrap');
  near(Sky.clampLon(-180), -180, 0.001, 'antimeridian stays west');
  near(Sky.clampLon(180), 180, 0.001, 'antimeridian stays east');
  near(Sky.clampLon(210), -150, 0.001, 'UTC+14 longitude wraps onto the map');
  near(Sky.clampLon(Sky.longitudeFromOffset(-840)), -150, 0.001, 'UTC+14 default lon stays on the map');
  const def = Sky.defaultObserver(new Date());
  assert.ok(def.lon >= -180 && def.lon <= 180, 'default longitude stays on the map');
  const stored = Sky.setObserver(37.87, -122.27);
  near(stored.lat, 37.87, 0.001, 'berkeley lat');
  near(stored.lon, -122.27, 0.001, 'berkeley lon');
  const again = Sky.observer();
  near(again.lat, 37.87, 0.001, 'stored lat');
  assert.strictEqual(again.source, 'stored');
  const raw = JSON.parse(localStorage.getItem(Sky.LOCATION_KEY));
  near(raw.lat, 37.87, 0.001, 'localStorage lat');
  assert.ok(!('progress' in raw), 'location record is not a progress blob');
  Sky.setObserver(51.5, -0.12);
  const originalSet = localStorage.setItem;
  localStorage.setItem = function () { throw new Error('quota'); };
  const session = Sky.setObserver(12.5, 45.5);
  assert.strictEqual(session.source, 'session');
  near(Sky.observer().lat, 12.5, 0.001, 'session lat after failed save');
  near(Sky.observer().lon, 45.5, 0.001, 'session lon after failed save');
  const leftover = JSON.parse(localStorage.getItem(Sky.LOCATION_KEY));
  near(leftover.lat, 51.5, 0.001, 'failed save leaves the previous stored record');
  localStorage.setItem = originalSet;
  Sky.setObserver(0, 0);
  localStorage.removeItem(Sky.LOCATION_KEY);
});

test('sunrise and sunset follow the observer coordinates', () => {
  const tropic = Sky.sunTimes(2024, 6, 21, 23.44, 0);
  const berkeley = Sky.sunTimes(2024, 6, 21, 37.87, -122.27);
  const sydney = Sky.sunTimes(2024, 6, 21, -33.87, 151.21);
  nearTime(berkeley.sunrise, '2024-06-21T12:48:00Z', 8);
  nearTime(berkeley.sunset, '2024-06-22T03:35:00Z', 8);
  assert.ok(berkeley.sunset - berkeley.sunrise > tropic.sunset - tropic.sunrise, 'Berkeley June day is longer than the tropic');
  assert.ok(sydney.sunset - sydney.sunrise < tropic.sunset - tropic.sunrise, 'Sydney June day is shorter than the tropic');
  const noonUtc = new Date('2024-06-21T20:00:00Z');
  const berkeleySky = Sky.skyAt(noonUtc, 37.87, -122.27);
  const sydneySky = Sky.skyAt(noonUtc, -33.87, 151.21);
  assert.strictEqual(berkeleySky.phase, 'day');
  assert.ok(sydneySky.phase === 'night' || sydneySky.phase === 'sunset' || sydneySky.alt < 0, 'Sydney is past sunset at 20:00 UTC in June');
  const moved = Sky.sunAltAz(noonUtc, 37.87, -122.27);
  const tropicNoon = Sky.sunAltAz(noonUtc, 23.44, 0);
  assert.ok(Math.abs(moved.az - tropicNoon.az) > 20, 'longitude changes solar azimuth');
});

test('moon bright limb faces the sun across phases and latitudes', () => {
  const sites = [
    { lat: 37.87, lon: -122.27, name: 'Berkeley' },
    { lat: -33.87, lon: 151.21, name: 'Sydney' },
    { lat: 0, lon: 0, name: 'equator' },
    { lat: 51.5, lon: -0.12, name: 'London' }
  ];
  const dates = [
    '2024-01-18T06:00:00Z',
    '2024-03-17T12:00:00Z',
    '2024-06-22T01:08:00Z',
    '2024-09-24T18:00:00Z',
    '2024-12-08T22:00:00Z'
  ];
  sites.forEach(site => {
    dates.forEach(iso => {
      const date = new Date(iso);
      const limb = Sky.moonBrightLimb(date, site.lat, site.lon);
      const moon = Sky.moonAltAz(date, site.lat, site.lon);
      if (!Sky.moonShown(moon.elongation)) return;
      const towardSun = Sky.moonSunZenithAngle(limb.sunAlt, limb.sunAz, limb.moonAlt, limb.moonAz);
      assert.ok(angleDelta(limb.zenithAngle, towardSun) < 12, site.name + ' ' + iso + ' limb ' + limb.zenithAngle.toFixed(1) + ' vs sun ' + towardSun.toFixed(1));
      assert.ok(angleDelta(limb.skyZenithAngle, towardSun) < 0.01, 'sky zenith matches moon-to-sun');
      const northish = Sky.moonBrightLimb(date, 37.87, site.lon);
      const southish = Sky.moonBrightLimb(date, -33.87, site.lon);
      if (Sky.moonShown(moon.elongation) && Math.abs(northish.parallacticAngle - southish.parallacticAngle) > 5) {
        assert.ok(angleDelta(northish.zenithAngle, southish.zenithAngle) > 2, 'parallactic angle changes the local limb with latitude');
      }
    });
  });
  const waxing = Sky.moonBrightLimb(new Date('2024-03-17T12:00:00Z'), 37.87, -122.27);
  assert.ok(Number.isFinite(waxing.positionAngle), 'bright-limb position angle');
  assert.ok(Number.isFinite(waxing.parallacticAngle), 'parallactic angle');
  const ops = [];
  Sky.renderMoon(moonCanvas(ops), 0.2, false, waxing.rotation);
  assert.ok(ops.some(op => op.op === 'rotate'), 'rendered moon applies the bright-limb rotation');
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
