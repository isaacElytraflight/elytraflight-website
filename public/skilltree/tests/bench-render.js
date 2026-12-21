/**
 * Ginkgo render and interaction benchmark for public/skilltree/.
 *
 * Five cache-disabled Chrome runs against the live catalog. Prints each
 * run and the median of:
 *   first Ginkgo SVG draw (ms), SVG node count,
 *   pan mean/p95 frame time, dropped frames, LayoutCount / RecalcStyleCount,
 *   zoom-sweep mean/p95 frame time and label redraw time,
 *   hover/selection latency, course-filter redraw time,
 *   JSHeapUsedSize and DOM node count before and after pan+zoom+filter.
 *
 * Starts its own static server when :5000 is not already serving the tree,
 * and stops that server before exit. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-render.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer-core'));

const RUNS = 5;
const PORT = Number(process.env.SKILLTREE_PORT || 5000);
const PAGE_URL = process.env.SKILLTREE_URL || ('http://127.0.0.1:' + PORT + '/skilltree/');
const PUBLIC_DIR = path.join(__dirname, '..', '..');
const CHROME = process.env.SKILLTREE_CHROME || '/usr/bin/google-chrome';
const TREE_READY_TIMEOUT_MS = 30000;
const PAN_FRAMES = 40;
const ZOOM_STEPS = 30;
const FRAME_BUDGET_MS = 16.7;

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function mean(values) {
  if (!values.length) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function urlReachable(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 400);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureServer() {
  if (await urlReachable(PAGE_URL)) return null;
  const child = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', PUBLIC_DIR], {
    stdio: 'ignore',
    detached: false
  });
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await urlReachable(PAGE_URL)) return child;
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill('SIGTERM');
  throw new Error('bench-render: static server did not come up on :' + PORT);
}

function stopServer(child) {
  if (!child || child.killed) return;
  try { child.kill('SIGTERM'); } catch (e) { /* already gone */ }
}

function metricMap(list) {
  const out = {};
  for (const row of list || []) out[row.name] = row.value;
  return out;
}

async function readPerf(cdp) {
  const payload = await cdp.send('Performance.getMetrics');
  return metricMap(payload.metrics);
}

function wrapFirstDraw() {
  window.__benchDraw = { firstMs: 0, lastMs: 0, draws: 0 };
  let current;
  Object.defineProperty(window, 'GinkgoRender', {
    configurable: true,
    enumerable: true,
    get: function () { return current; },
    set: function (value) {
      current = value;
      if (!value || typeof value.draw !== 'function' || value.__benchWrapped) return;
      const orig = value.draw;
      value.draw = function () {
        const t0 = performance.now();
        const result = orig.apply(this, arguments);
        const dt = performance.now() - t0;
        window.__benchDraw.draws += 1;
        window.__benchDraw.lastMs = dt;
        if (!window.__benchDraw.firstMs) window.__benchDraw.firstMs = dt;
        return result;
      };
      value.__benchWrapped = true;
    }
  });
}

async function waitTreeReady(page) {
  await page.waitForFunction(() => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay && overlay.isConnected) return false;
    return !!(window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0);
  }, { timeout: TREE_READY_TIMEOUT_MS });
}

async function measureOnce(browser) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument(() => {
    window.__skillgroveSkipTour = true;
  });
  await page.evaluateOnNewDocument(wrapFirstDraw);

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: TREE_READY_TIMEOUT_MS });
  await waitTreeReady(page);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  const cdp = await page.target().createCDPSession();
  await cdp.send('Performance.enable');

  const initial = await page.evaluate(() => {
    const svg = document.getElementById('ginkgoTree');
    const heap = (performance.memory && performance.memory.usedJSHeapSize) || 0;
    return {
      svgDrawMs: (window.__benchDraw && window.__benchDraw.firstMs) || 0,
      svgNodes: svg ? svg.querySelectorAll('*').length : 0,
      heapBytes: heap,
      domNodes: document.getElementsByTagName('*').length
    };
  });

  const panMetricsBefore = await readPerf(cdp);
  const pan = await page.evaluate(async (frames) => {
    const svg = document.getElementById('ginkgoTree');
    const rect = svg.getBoundingClientRect();
    const x0 = rect.left + rect.width * 0.45;
    const y0 = rect.top + rect.height * 0.5;
    const times = [];
    svg.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse',
      button: 0, buttons: 1, clientX: x0, clientY: y0
    }));
    for (let i = 1; i <= frames; i++) {
      const t0 = performance.now();
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0 + i * 6, clientY: y0 + i * 2
      }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      times.push(performance.now() - t0);
    }
    svg.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse',
      button: 0, buttons: 0, clientX: x0 + frames * 6, clientY: y0 + frames * 2
    }));
    return times;
  }, PAN_FRAMES);
  const panMetricsAfter = await readPerf(cdp);

  await page.evaluate(() => window.GinkgoLive.fit());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  const zoom = await page.evaluate(async (steps) => {
    const svg = document.getElementById('ginkgoTree');
    const cx = svg.clientWidth / 2;
    const cy = svg.clientHeight / 2;
    const times = [];
    const labelTimes = [];
    const startK = window.GinkgoLive.camera().k || 0.2;
    const targetK = Math.min(6, Math.max(startK * 8, 2.4));
    const up = Math.pow(targetK / startK, 1 / (steps / 2));
    for (let i = 0; i < steps; i++) {
      const factor = i < steps / 2 ? up : 1 / up;
      const t0 = performance.now();
      window.GinkgoLive.zoomAt(factor, cx, cy);
      const afterZoom = performance.now();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      times.push(performance.now() - t0);
      labelTimes.push(afterZoom - t0);
    }
    return { times: times, labelTimes: labelTimes };
  }, ZOOM_STEPS);

  const hoverSelect = await page.evaluate(async () => {
    const live = window.GinkgoLive;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    let skillId = '';
    const mounted = document.querySelector('#treeWorld .leaf[data-skill]');
    if (mounted) skillId = mounted.getAttribute('data-skill') || '';
    if (!skillId) {
      const collections = window.__skillgrove && window.__skillgrove.collections;
      const selected = collections && collections.selected ? collections.selected() : [];
      const skills = [];
      if (collections && selected) {
        for (let i = 0; i < selected.length; i++) {
          const direct = collections.getBoxSkills ? collections.getBoxSkills(selected[i]) || [] : [];
          const nested = collections.getBoxDescendantSkills ? collections.getBoxDescendantSkills(selected[i]) || [] : [];
          for (let d = 0; d < direct.length; d++) skills.push(direct[d]);
          for (let n = 0; n < nested.length; n++) skills.push(nested[n]);
        }
      }
      for (let s = 0; s < skills.length; s++) {
        if (live.leaf && live.leaf(skills[s])) {
          skillId = skills[s];
          break;
        }
      }
    }
    const leaf = skillId && live.leaf ? live.leaf(skillId) : null;
    const cam = live.camera();
    const svg = document.getElementById('ginkgoTree');
    if (leaf && cam.k < 1.2) {
      live.zoomAt(1.6 / cam.k, cam.x + leaf.x * cam.k, cam.y + leaf.y * cam.k);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    const point = skillId && live.clientPoint ? live.clientPoint(skillId) : null;
    const hoverTimes = [];
    const selectTimes = [];
    for (let i = 0; i < 24; i++) {
      const hoverT0 = performance.now();
      if (point) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, cancelable: true, pointerId: 12, pointerType: 'mouse',
          button: 0, buttons: 0,
          clientX: point.x + (i % 2),
          clientY: point.y + ((i + 1) % 2)
        }));
      }
      hoverTimes.push(performance.now() - hoverT0);
      const selectT0 = performance.now();
      if (skillId) live.highlight(i % 2 ? skillId : '', false);
      selectTimes.push(performance.now() - selectT0);
    }
    hoverTimes.sort((a, b) => a - b);
    selectTimes.sort((a, b) => a - b);
    live.highlight('', false);
    live.fit();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      hoverMs: hoverTimes[Math.floor(hoverTimes.length / 2)] || 0,
      selectMs: selectTimes[Math.floor(selectTimes.length / 2)] || 0,
      skillId: skillId,
      hit: !!(point && skillId)
    };
  });

  const filter = await page.evaluate(async () => {
    const collections = window.__skillgrove && window.__skillgrove.collections;
    const selected = collections && collections.selected ? collections.selected() : [];
    const one = selected && selected.length ? [selected[0]] : null;
    const t0 = performance.now();
    if (collections && collections.setSelected && one) collections.setSelected(one);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const filteredMs = performance.now() - t0;
    const t1 = performance.now();
    if (collections && collections.setSelected) collections.setSelected(null);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const restoredMs = performance.now() - t1;
    return { filteredMs: filteredMs, restoredMs: restoredMs };
  });

  await page.evaluate(async () => {
    window.GinkgoLive.fit();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

  const beforeCycle = await page.evaluate(() => {
    const heap = (performance.memory && performance.memory.usedJSHeapSize) || 0;
    const svg = document.getElementById('ginkgoTree');
    return {
      heapBytes: heap,
      domNodes: document.getElementsByTagName('*').length,
      svgNodes: svg ? svg.querySelectorAll('*').length : 0
    };
  });

  await page.evaluate(async () => {
    const svg = document.getElementById('ginkgoTree');
    const rect = svg.getBoundingClientRect();
    const x0 = rect.left + rect.width * 0.4;
    const y0 = rect.top + rect.height * 0.45;
    svg.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: 13, pointerType: 'mouse',
      button: 0, buttons: 1, clientX: x0, clientY: y0
    }));
    for (let i = 1; i <= 12; i++) {
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 13, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0 + i * 5, clientY: y0 - i * 2
      }));
    }
    svg.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 13, pointerType: 'mouse',
      button: 0, buttons: 0, clientX: x0 + 60, clientY: y0 - 24
    }));
    const cx = svg.clientWidth / 2;
    const cy = svg.clientHeight / 2;
    for (let i = 0; i < 8; i++) window.GinkgoLive.zoomAt(i % 2 ? 1.12 : 0.9, cx, cy);
    window.GinkgoLive.fit();
    const collections = window.__skillgrove && window.__skillgrove.collections;
    if (collections && collections.setSelected) {
      const selected = collections.selected ? collections.selected() : [];
      if (selected && selected.length) collections.setSelected([selected[0]]);
      collections.setSelected(null);
    }
    window.GinkgoLive.fit();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

  const afterCycle = await page.evaluate(() => {
    const svg = document.getElementById('ginkgoTree');
    const heap = (performance.memory && performance.memory.usedJSHeapSize) || 0;
    return {
      heapBytes: heap,
      domNodes: document.getElementsByTagName('*').length,
      svgNodes: svg ? svg.querySelectorAll('*').length : 0
    };
  });

  const panDropped = pan.filter((ms) => ms > FRAME_BUDGET_MS).length;
  const zoomDropped = zoom.times.filter((ms) => ms > FRAME_BUDGET_MS).length;
  const sample = {
    svgDrawMs: round2(initial.svgDrawMs),
    svgNodes: initial.svgNodes,
    panMeanMs: round2(mean(pan)),
    panP95Ms: round2(percentile(pan, 95)),
    panDropped: panDropped,
    panLayoutDelta: (panMetricsAfter.LayoutCount || 0) - (panMetricsBefore.LayoutCount || 0),
    panRecalcDelta: (panMetricsAfter.RecalcStyleCount || 0) - (panMetricsBefore.RecalcStyleCount || 0),
    zoomMeanMs: round2(mean(zoom.times)),
    zoomP95Ms: round2(percentile(zoom.times, 95)),
    zoomDropped: zoomDropped,
    labelRedrawMs: round2(mean(zoom.labelTimes)),
    hoverMs: round3(hoverSelect.hoverMs),
    selectMs: round3(hoverSelect.selectMs),
    filterMs: round2(filter.filteredMs),
    filterRestoreMs: round2(filter.restoredMs),
    heapBeforeMB: round2(beforeCycle.heapBytes / (1024 * 1024)),
    heapAfterMB: round2(afterCycle.heapBytes / (1024 * 1024)),
    heapReadyMB: round2(initial.heapBytes / (1024 * 1024)),
    domBefore: beforeCycle.domNodes,
    domAfter: afterCycle.domNodes,
    svgNodesBefore: beforeCycle.svgNodes,
    svgNodesAfter: afterCycle.svgNodes
  };

  await cdp.detach();
  await context.close();
  return sample;
}

function summarize(runs) {
  const keys = [
    'svgDrawMs', 'svgNodes',
    'panMeanMs', 'panP95Ms', 'panDropped', 'panLayoutDelta', 'panRecalcDelta',
    'zoomMeanMs', 'zoomP95Ms', 'zoomDropped', 'labelRedrawMs',
    'hoverMs', 'selectMs', 'filterMs', 'filterRestoreMs',
    'heapBeforeMB', 'heapAfterMB', 'heapReadyMB',
    'domBefore', 'domAfter', 'svgNodesBefore', 'svgNodesAfter'
  ];
  const out = {};
  for (const key of keys) out[key] = median(runs.map((run) => run[key]));
  return out;
}

(async () => {
  if (!fs.existsSync(CHROME)) {
    console.error('bench-render: Chrome missing at ' + CHROME);
    process.exit(2);
  }
  let server = null;
  let browser = null;
  try {
    server = await ensureServer();
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--enable-precise-memory-info'
      ]
    });

    await measureOnce(browser);

    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const sample = await measureOnce(browser);
      runs.push(sample);
      console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    console.log('reproduce: node public/skilltree/tests/bench-render.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    stopServer(server);
  }
})();
