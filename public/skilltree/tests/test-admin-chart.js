/**
 * Nice tick scaling for the admin tutor charts.
 * Run: node public/skilltree/tests/test-admin-chart.js
 */
const assert = require('assert');
const Chart = require('../admin-chart.js');

function niceUsdStep(step) {
  if (!(step > 0) || !Number.isFinite(step)) return false;
  const exp = Math.floor(Math.log10(step) + 1e-12);
  const frac = step / Math.pow(10, exp);
  return [1, 2, 2.5, 5, 10].some(n => Math.abs(frac - n) < 1e-8);
}

function niceCountStep(step) {
  if (!Number.isInteger(step) || step < 1) return false;
  if (step === 1) return true;
  const exp = Math.floor(Math.log10(step) + 1e-12);
  const frac = step / Math.pow(10, exp);
  return [1, 2, 5, 10].some(n => Math.abs(frac - n) < 1e-8);
}

function assertScale(rawMax, kind) {
  const scale = Chart.chartScale(rawMax, kind);
  assert.ok(scale && Number.isFinite(scale.max) && scale.max > 0, kind + ' max for ' + rawMax);
  assert.ok(Number.isFinite(scale.step) && scale.step > 0, kind + ' step for ' + rawMax);
  assert.ok(Array.isArray(scale.ticks) && scale.ticks.length >= 2, kind + ' ticks for ' + rawMax);
  assert.strictEqual(scale.ticks[0], 0);
  assert.strictEqual(scale.ticks[scale.ticks.length - 1], scale.max);
  const seen = new Set();
  const labels = [];
  scale.ticks.forEach((tick, i) => {
    assert.ok(Number.isFinite(tick), 'NaN tick for ' + kind + ' ' + rawMax);
    if (i) assert.ok(tick > scale.ticks[i - 1], 'ticks must strictly increase');
    const key = String(tick);
    assert.ok(!seen.has(key), 'duplicate tick ' + key);
    seen.add(key);
    const label = Chart.formatChartTick(tick, kind, scale);
    assert.ok(label && label !== '—' && !/NaN/i.test(label), 'bad label ' + label);
    labels.push(label);
  });
  assert.strictEqual(new Set(labels).size, labels.length, 'duplicate labels ' + labels.join(','));
  if (kind === 'count') {
    assert.ok(niceCountStep(scale.step), 'count step ' + scale.step + ' for ' + rawMax);
    scale.ticks.forEach(tick => assert.strictEqual(tick, Math.round(tick)));
  } else {
    assert.ok(niceUsdStep(scale.step) || scale.step === 0.5, 'usd step ' + scale.step + ' for ' + rawMax);
    labels.forEach(label => assert.ok(label.charAt(0) === '$' || label.indexOf('-$') === 0, label));
  }
  const dataMax = Number(rawMax);
  if (Number.isFinite(dataMax) && dataMax > 0) {
    assert.ok(scale.max + 1e-12 >= dataMax, 'scale max ' + scale.max + ' below data ' + dataMax);
  }
  return scale;
}

const zeroUsd = assertScale(0, 'usd');
assert.deepStrictEqual(zeroUsd.ticks, [0, 0.5, 1]);
assert.deepStrictEqual(zeroUsd.ticks.map(t => Chart.formatChartTick(t, 'usd', zeroUsd)), ['$0.00', '$0.50', '$1.00']);

const zeroCount = assertScale(0, 'count');
assert.deepStrictEqual(zeroCount.ticks, [0, 1]);
assert.deepStrictEqual(zeroCount.ticks.map(t => Chart.formatChartTick(t, 'count', zeroCount)), ['0', '1']);

assertScale(NaN, 'usd');
assertScale(undefined, 'count');
assertScale(-4, 'usd');
assertScale(Infinity, 'count');

[0.002, 0.01, 0.25, 0.5, 0.75, 1.5, 12, 99.9, 1234.5, 1e6].forEach(max => assertScale(max, 'usd'));
[1, 2, 3, 4, 5, 7, 17, 100, 2500].forEach(max => assertScale(max, 'count'));

const small = Chart.chartScale(0.002, 'usd');
assert.ok(small.step < 0.01);
small.ticks.forEach(tick => {
  const label = Chart.formatChartTick(tick, 'usd', small);
  assert.ok(label.split('.')[1] && label.split('.')[1].length >= 3, label);
});

const rich = Chart.chartScale(0.5, 'usd');
assert.ok(rich.max >= 0.5);
assert.ok(rich.ticks.indexOf(0.5) >= 0 || rich.max >= 0.5);

function assertLabelsMatchTicks(scale) {
  const labels = scale.ticks.map(tick => Chart.formatChartTick(tick, 'usd', scale));
  assert.strictEqual(new Set(labels).size, labels.length, labels.join(','));
  scale.ticks.forEach((tick, i) => {
    const parsed = Number(String(labels[i]).replace(/[$,]/g, ''));
    assert.ok(Math.abs(parsed - tick) < 1e-12, labels[i] + ' != ' + tick);
  });
}

[0.08, 0.1, 0.008, 1e-6, 2e-6].forEach(max => {
  const scale = Chart.chartScale(max, 'usd');
  assertScale(max, 'usd');
  assertLabelsMatchTicks(scale);
});
assertLabelsMatchTicks({ max: 0.1, step: 0.025, ticks: [0, 0.025, 0.05, 0.075, 0.1] });
assertLabelsMatchTicks({ max: 0.01, step: 0.0025, ticks: [0, 0.0025, 0.005, 0.0075, 0.01] });
assertLabelsMatchTicks({ max: 1e-6, step: 2.5e-7, ticks: [0, 2.5e-7, 5e-7, 7.5e-7, 1e-6] });

console.log('admin chart tick scaling: ok');
