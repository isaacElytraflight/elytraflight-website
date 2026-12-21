/* Nice y-axis scales and tick labels for the admin tutor charts. */
(function (root) {
  'use strict';

  /**
   * Coerce a chart maximum to a finite non-negative number.
   * Invalid or negative inputs become 0 so a scale can still be built.
   */
  function finiteMax(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n;
  }

  /**
   * Round `raw` up to a 1-2-5 step (USD also allows 2.5).
   * Integer mode never returns a step below 1.
   */
  function niceStep(raw, integer) {
    const floor = integer ? 1 : 0;
    if (!Number.isFinite(raw) || raw <= 0) return integer ? 1 : 1;
    if (integer && raw <= 1) return 1;
    const exp = Math.floor(Math.log10(raw));
    const base = Math.pow(10, exp);
    const frac = raw / base;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (!integer && frac <= 2.5) nice = 2.5;
    else if (frac <= 5) nice = 5;
    else nice = 10;
    const step = nice * base;
    if (integer) return Math.max(1, Math.round(step));
    return step < floor ? floor : step;
  }

  /**
   * Snap a tick onto `step` and strip binary floating-point dust.
   */
  function roundToStep(value, step) {
    if (!(step > 0) || !Number.isFinite(value)) return 0;
    const snapped = Math.round(value / step) * step;
    const digits = Math.min(8, Math.max(0, Math.ceil(-Math.log10(step)) + 2));
    const factor = Math.pow(10, digits);
    return Math.round(snapped * factor) / factor;
  }

  /**
   * Drop non-finite values and consecutive duplicates after rounding.
   */
  function uniqueSorted(values) {
    const out = [];
    values.forEach(value => {
      if (!Number.isFinite(value)) return;
      if (!out.length || Math.abs(out[out.length - 1] - value) > 1e-12) out.push(value);
    });
    return out;
  }

  /**
   * Build a y-axis from 0 to a rounded max that covers `rawMax`.
   * `kind` is `'usd'` or `'count'`. A zero or invalid max still returns a
   * 0..1 scale so bar heights never divide by zero and ticks stay unique.
   *
   * @returns {{ max: number, step: number, ticks: number[] }}
   */
  function chartScale(rawMax, kind) {
    const integer = kind === 'count';
    const max = finiteMax(rawMax);
    if (max === 0) {
      return integer
        ? { max: 1, step: 1, ticks: [0, 1] }
        : { max: 1, step: 0.5, ticks: [0, 0.5, 1] };
    }
    // Small integer ranges read better with a tick on every whole number.
    const targetIntervals = integer && max <= 4 ? Math.max(1, Math.ceil(max)) : 4;
    let step = niceStep(max / targetIntervals, integer);
    if (integer) step = Math.max(1, Math.round(step));
    let niceMax = roundToStep(Math.ceil((max - 1e-12) / step) * step, step);
    if (niceMax < max) niceMax = roundToStep(niceMax + step, step);
    if (!(niceMax > 0)) niceMax = integer ? 1 : step;

    const ticks = [];
    for (let i = 0; i <= 12; i++) {
      const tick = roundToStep(i * step, step);
      ticks.push(tick);
      if (tick >= niceMax - step * 1e-9) break;
    }
    if (ticks[ticks.length - 1] !== niceMax) ticks.push(niceMax);
    const unique = uniqueSorted(ticks);
    if (!unique.length || unique[0] !== 0) unique.unshift(0);
    return { max: unique[unique.length - 1], step: step, ticks: unique };
  }

  /**
   * Smallest positive gap between neighboring ticks, used to pick decimals.
   */
  function minPositiveGap(ticks) {
    let gap = Infinity;
    for (let i = 1; i < ticks.length; i++) {
      const delta = ticks[i] - ticks[i - 1];
      if (delta > 0 && delta < gap) gap = delta;
    }
    return Number.isFinite(gap) ? gap : 1;
  }

  /**
   * Decimal places needed to print `step` exactly, including 2.5-family steps
   * such as 0.025. Caps at 12 so a pathological step cannot explode the label.
   */
  function decimalsForStep(step) {
    const size = Math.abs(Number(step));
    if (!(size > 0) || !Number.isFinite(size)) return 2;
    for (let digits = 0; digits <= 12; digits++) {
      const scaled = size * Math.pow(10, digits);
      if (Math.abs(scaled - Math.round(scaled)) <= 1e-8 * Math.max(1, Math.abs(scaled))) return digits;
    }
    return 12;
  }

  /**
   * Format a USD tick. The step decides the decimal count so a 2.5-family
   * gap such as 0.025 or 2.5e-7 never rounds onto a neighbor.
   */
  function formatUsdTick(value, scale) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    const ticks = scale && Array.isArray(scale.ticks) ? scale.ticks : [0, 1];
    const gap = scale && Number.isFinite(scale.step) && scale.step > 0
      ? scale.step
      : minPositiveGap(ticks);
    const axisMax = scale && Number.isFinite(scale.max) ? scale.max : Math.abs(n);
    let decimals = decimalsForStep(gap);
    const needsCents = axisMax < 10 || ticks.some(tick => Math.abs(tick - Math.round(tick)) > 1e-9);
    if (needsCents) decimals = Math.max(decimals, 2);
    const body = Math.abs(n).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return (n < 0 ? '-$' : '$') + body;
  }

  /**
   * Format a count tick as a whole number.
   */
  function formatCountTick(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return String(Math.round(n));
  }

  /**
   * Format one tick for the given axis kind (`usd` or `count`).
   */
  function formatChartTick(value, kind, scale) {
    return kind === 'count' ? formatCountTick(value) : formatUsdTick(value, scale);
  }

  const api = {
    chartScale: chartScale,
    formatChartTick: formatChartTick,
    formatUsdTick: formatUsdTick,
    formatCountTick: formatCountTick
  };
  root.SkillgroveAdminChart = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
