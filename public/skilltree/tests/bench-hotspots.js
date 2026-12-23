/**
 * Hot-spot benchmark for public/skilltree/.
 *
 * Five cache-disabled Chrome runs against the live catalog. Prints each
 * run and the median of:
 *   idle rAF count over a 1 s sample,
 *   elementFromPoint calls during pan and hover,
 *   LayoutCount during course-filter apply and restore,
 *   first pan time with a real Puppeteer mouse,
 *   Grid open, Grid close, Quiz open, and Quiz close times,
 *   CDP node counts while Quiz, Grid, and Profile cover the tree.
 *
 * Binds an ephemeral port by default (bench-serve.js). Reuses SKILLTREE_URL
 * when set. Does not inspect or kill port 5000. Pass --median to print only
 * the median line. Pass --list-metrics to print the metric keys and exit.
 * HOTSPOT_TIMEOUT_MS caps the whole process (default 180000) so a hung
 * Chrome wait cannot run forever. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-hotspots.js
 *   node public/skilltree/tests/bench-hotspots.js --median
 *   node public/skilltree/tests/bench-hotspots.js --list-metrics
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer-core'));
const benchServe = require('./bench-serve');

const RUNS = 5;
let PAGE_URL = process.env.SKILLTREE_URL || '';
const CHROME = process.env.SKILLTREE_CHROME || '/usr/bin/google-chrome';
const MEDIAN_ONLY = benchServe.medianOnly();
const LIST_METRICS = process.argv.indexOf('--list-metrics') !== -1;
const TREE_READY_TIMEOUT_MS = 30000;
const SURFACE_TIMEOUT_MS = 20000;
const IDLE_SAMPLE_MS = 1000;
const BENCH_TIMEOUT_MS = Math.max(1, Number(process.env.HOTSPOT_TIMEOUT_MS) || 180000);
const DEADLINE = Date.now() + BENCH_TIMEOUT_MS;

const METRIC_KEYS = [
  'idleRaf',
  'panEfp',
  'hoverEfp',
  'filterLayouts',
  'filterRestoreLayouts',
  'firstPanMs',
  'gridOpenMs',
  'gridCloseMs',
  'quizOpenMs',
  'quizCloseMs',
  'coveredQuizNodes',
  'coveredGridNodes',
  'coveredProfileNodes'
];

function remainingMs() {
  return DEADLINE - Date.now();
}

/** Throw when the process-wide hot-spot time limit has elapsed. */
function checkDeadline(label) {
  if (remainingMs() <= 0) {
    throw new Error('bench-hotspots: time limit exceeded' + (label ? ' at ' + label : ''));
  }
}

/**
 * Wait for `promise`, but fail when the bench time limit hits first.
 * Inputs: a promise and a short label for the timeout error.
 * Result: the promise value.
 */
function withDeadline(promise, label) {
  const pending = Promise.resolve(promise);
  // Attach a handler before the deadline check so a late Chrome/CDP rejection
  // cannot become unhandled after this function throws.
  pending.catch(() => {});
  checkDeadline(label);
  const ms = Math.max(1, remainingMs());
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('bench-hotspots: time limit exceeded at ' + label));
    }, ms);
  });
  return Promise.race([pending, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function metricMap(list) {
  const out = {};
  for (const row of list || []) out[row.name] = row.value;
  return out;
}

async function readPerf(cdp) {
  const payload = await withDeadline(cdp.send('Performance.getMetrics'), 'perf-metrics');
  return metricMap(payload.metrics);
}

async function waitTreeReady(page) {
  await withDeadline(page.waitForFunction(() => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay && overlay.isConnected) return false;
    return !!(window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0);
  }, { timeout: Math.min(TREE_READY_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'tree-ready');
}

async function settle(page) {
  await withDeadline(page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  })), 'settle');
}

async function collectGarbage(cdp) {
  await withDeadline(cdp.send('HeapProfiler.collectGarbage'), 'gc');
  await withDeadline(cdp.send('HeapProfiler.collectGarbage'), 'gc');
}

async function coveredNodes(cdp) {
  await collectGarbage(cdp);
  const metrics = await readPerf(cdp);
  return Math.round(metrics.Nodes || 0);
}

async function clickId(page, id) {
  await page.evaluate((buttonId) => {
    const node = document.getElementById(buttonId);
    if (!node) throw new Error('missing #' + buttonId);
    node.click();
  }, id);
}

async function measureIdleRaf(page) {
  return page.evaluate(async (sampleMs) => {
    let rafCount = 0;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function (cb) {
      rafCount += 1;
      return orig(cb);
    };
    await new Promise((resolve) => setTimeout(resolve, sampleMs));
    window.requestAnimationFrame = orig;
    return rafCount;
  }, IDLE_SAMPLE_MS);
}

async function measureElementFromPoint(page) {
  const panEfp = await page.evaluate(async () => {
    let efp = 0;
    const orig = Document.prototype.elementFromPoint;
    Document.prototype.elementFromPoint = function () {
      efp += 1;
      return orig.apply(this, arguments);
    };
    const svg = document.getElementById('ginkgoTree');
    const rect = svg.getBoundingClientRect();
    const x0 = rect.left + rect.width * 0.45;
    const y0 = rect.top + rect.height * 0.5;
    svg.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
      button: 0, buttons: 1, clientX: x0, clientY: y0
    }));
    for (let i = 1; i <= 10; i++) {
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
        button: 0, buttons: 1, clientX: x0 + i * 6, clientY: y0 + i * 2
      }));
    }
    const panEfp = efp;
    svg.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 31, pointerType: 'mouse',
      button: 0, buttons: 0, clientX: x0 + 60, clientY: y0 + 20
    }));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.GinkgoLive.fit();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    Document.prototype.elementFromPoint = orig;
    return panEfp;
  });
  // Hover hit-testing runs on a later animation frame (`sampleHoverOnTree`).
  // A synthetic pointermove read in the same turn always reports 0.
  await page.evaluate(() => {
    window.__hotspotEfpOrig = Document.prototype.elementFromPoint;
    window.__hotspotEfp = 0;
    Document.prototype.elementFromPoint = function () {
      window.__hotspotEfp += 1;
      return window.__hotspotEfpOrig.apply(this, arguments);
    };
  });
  const point = await page.evaluate(() => {
    const mounted = document.querySelector('#treeWorld .leaf[data-skill]');
    const skillId = mounted ? mounted.getAttribute('data-skill') : '';
    return skillId && window.GinkgoLive.clientPoint ? window.GinkgoLive.clientPoint(skillId) : null;
  });
  if (point) {
    await page.mouse.move(point.x, point.y);
  }
  await settle(page);
  const hoverEfp = await page.evaluate(() => {
    const count = window.__hotspotEfp || 0;
    if (window.__hotspotEfpOrig) {
      Document.prototype.elementFromPoint = window.__hotspotEfpOrig;
    }
    delete window.__hotspotEfpOrig;
    delete window.__hotspotEfp;
    return count;
  });
  return { panEfp: panEfp, hoverEfp: hoverEfp };
}

async function measureFilterLayouts(page, cdp) {
  const before = await readPerf(cdp);
  await page.evaluate(async () => {
    const collections = window.__skillgrove && window.__skillgrove.collections;
    const selected = collections && collections.selected ? collections.selected() : [];
    const one = selected && selected.length ? [selected[0]] : null;
    if (collections && collections.setSelected && one) collections.setSelected(one);
    await new Promise((resolve) => setTimeout(resolve, 480));
  });
  const afterFilter = await readPerf(cdp);
  await page.evaluate(async () => {
    const collections = window.__skillgrove && window.__skillgrove.collections;
    if (collections && collections.setSelected) collections.setSelected(null);
    await new Promise((resolve) => setTimeout(resolve, 480));
  });
  const afterRestore = await readPerf(cdp);
  return {
    filterLayouts: (afterFilter.LayoutCount || 0) - (before.LayoutCount || 0),
    filterRestoreLayouts: (afterRestore.LayoutCount || 0) - (afterFilter.LayoutCount || 0)
  };
}

async function measureFirstPan(page) {
  const box = await page.$eval('#ginkgoTree', (svg) => {
    const rect = svg.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.45,
      y: rect.top + rect.height * 0.5
    };
  });
  const t0 = Date.now();
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 48, box.y + 24, { steps: 8 });
  await page.mouse.up();
  await settle(page);
  const firstPanMs = Date.now() - t0;
  await page.evaluate(() => window.GinkgoLive.fit());
  await settle(page);
  return firstPanMs;
}

async function openGrid(page) {
  await clickId(page, 'vGrid');
  await withDeadline(page.waitForFunction(() => {
    const grid = document.getElementById('gridView');
    return !!(grid && grid.hidden === false && grid.querySelector('.tile'));
  }, { timeout: Math.min(SURFACE_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'grid-open');
}

async function waitTreeUncovered(page, label) {
  await withDeadline(page.waitForFunction(() => {
    const live = window.GinkgoLive;
    if (!live || !live.stats) return false;
    const stats = live.stats();
    if (stats.covered) return false;
    // Mid and far LOD paint leaves on canvas, so DOM .leaf nodes can be 0.
    if (stats.lod === 'near') return stats.domLeaves > 0;
    return stats.leaves > 0;
  }, { timeout: Math.min(SURFACE_TIMEOUT_MS, Math.max(1, remainingMs())) }), label);
}

async function restoreNearTree(page) {
  await page.evaluate(() => {
    if (window.GinkgoLive && window.GinkgoLive.fit) window.GinkgoLive.fit();
  });
  await waitTreeUncovered(page, 'restore-tree');
  await settle(page);
}

async function closeGrid(page) {
  await clickId(page, 'vTree');
  await withDeadline(page.waitForFunction(() => {
    const grid = document.getElementById('gridView');
    return !!(grid && grid.hidden === true);
  }, { timeout: Math.min(SURFACE_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'grid-close');
  await waitTreeUncovered(page, 'grid-uncover');
}

async function openQuiz(page) {
  await page.evaluate(async () => {
    const sg = window.__skillgrove;
    const id = sg.playableIds()[0];
    await sg.qa.fetchBank(id);
    const bank = sg.qa.bankCache()[id] || [];
    const qs = bank.filter((q) => q && q.round === 1);
    await sg.qa.startQuiz(id, 1, 'practice', qs.length ? qs : bank.slice(0, 1));
  });
  await withDeadline(page.waitForSelector('#quiz.open', {
    timeout: Math.min(SURFACE_TIMEOUT_MS, Math.max(1, remainingMs()))
  }), 'quiz-open');
}

async function closeQuiz(page) {
  await page.evaluate(() => {
    if (window.__skillgrove && window.__skillgrove.qa && window.__skillgrove.qa.closeQuizUI) {
      window.__skillgrove.qa.closeQuizUI();
    }
  });
  await withDeadline(page.waitForFunction(() => {
    const quiz = document.getElementById('quiz');
    return !quiz || !quiz.classList.contains('open');
  }, { timeout: Math.min(SURFACE_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'quiz-close');
  await waitTreeUncovered(page, 'quiz-uncover');
}

async function openProfile(page) {
  await clickId(page, 'btnProfile');
  await withDeadline(page.waitForFunction(() => {
    const profile = document.getElementById('profilePage');
    return !!(profile && profile.hidden === false);
  }, { timeout: Math.min(TREE_READY_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'profile-open');
}

async function closeProfile(page) {
  await clickId(page, 'profileClose');
  await withDeadline(page.waitForFunction(() => {
    const profile = document.getElementById('profilePage');
    return !profile || profile.hidden === true;
  }, { timeout: Math.min(TREE_READY_TIMEOUT_MS, Math.max(1, remainingMs())) }), 'profile-close');
  await waitTreeUncovered(page, 'profile-uncover');
}

async function timeCall(fn) {
  const t0 = Date.now();
  await fn();
  return Date.now() - t0;
}

async function measureOnce(browser) {
  checkDeadline('measure');
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument(() => {
    window.__skillgroveSkipTour = true;
  });

  await withDeadline(
    page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: TREE_READY_TIMEOUT_MS }),
    'goto'
  );
  await waitTreeReady(page);
  await settle(page);

  const cdp = await withDeadline(page.target().createCDPSession(), 'cdp');
  await withDeadline(cdp.send('Performance.enable'), 'perf-enable');
  await withDeadline(cdp.send('HeapProfiler.enable'), 'heap-enable');

  const idleRaf = await withDeadline(measureIdleRaf(page), 'idle-raf');
  const firstPanMs = await withDeadline(measureFirstPan(page), 'first-pan');
  const efp = await withDeadline(measureElementFromPoint(page), 'elementFromPoint');
  const layouts = await withDeadline(measureFilterLayouts(page, cdp), 'filter-layouts');
  await restoreNearTree(page);

  const gridOpenMs = await timeCall(() => openGrid(page));
  const coveredGridNodes = await coveredNodes(cdp);
  const gridCloseMs = await timeCall(() => closeGrid(page));
  await settle(page);

  const quizOpenMs = await timeCall(() => openQuiz(page));
  const coveredQuizNodes = await coveredNodes(cdp);
  const quizCloseMs = await timeCall(() => closeQuiz(page));
  await settle(page);

  await openProfile(page);
  const coveredProfileNodes = await coveredNodes(cdp);
  await closeProfile(page);

  const sample = {
    idleRaf: idleRaf,
    panEfp: efp.panEfp,
    hoverEfp: efp.hoverEfp,
    filterLayouts: layouts.filterLayouts,
    filterRestoreLayouts: layouts.filterRestoreLayouts,
    firstPanMs: firstPanMs,
    gridOpenMs: gridOpenMs,
    gridCloseMs: gridCloseMs,
    quizOpenMs: quizOpenMs,
    quizCloseMs: quizCloseMs,
    coveredQuizNodes: coveredQuizNodes,
    coveredGridNodes: coveredGridNodes,
    coveredProfileNodes: coveredProfileNodes
  };

  await cdp.detach();
  await context.close();
  return sample;
}

function summarize(runs) {
  const out = {};
  for (const key of METRIC_KEYS) out[key] = median(runs.map((run) => run[key]));
  return out;
}

if (LIST_METRICS) {
  console.log(METRIC_KEYS.join('\n'));
  process.exit(0);
}

(async () => {
  if (remainingMs() <= 0) {
    console.error('bench-hotspots: time limit exceeded at start');
    process.exit(1);
  }
  if (!fs.existsSync(CHROME)) {
    console.error('bench-hotspots: Chrome missing at ' + CHROME);
    process.exit(2);
  }
  let server = null;
  let browser = null;
  let shuttingDown = false;

  /**
   * Close Chrome, killing the process if `close` does not finish quickly.
   * Inputs: the Puppeteer browser. Result: none.
   */
  async function closeBrowserBounded(closing) {
    const CLOSE_MS = 3000;
    let killer = null;
    const killChrome = () => {
      try {
        const proc = closing.process && closing.process();
        if (proc && proc.pid) process.kill(proc.pid, 'SIGKILL');
      } catch (e) { /* already gone */ }
    };
    try {
      await Promise.race([
        closing.close(),
        new Promise((_, reject) => {
          killer = setTimeout(() => {
            killChrome();
            reject(new Error('bench-hotspots: browser close timed out'));
          }, CLOSE_MS);
        })
      ]);
    } catch (e) {
      killChrome();
    } finally {
      if (killer) clearTimeout(killer);
    }
  }

  /** Close Chrome and the bench server. Safe to call more than once. */
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    if (browser) {
      const closing = browser;
      browser = null;
      await closeBrowserBounded(closing);
    }
    if (server) {
      const stopping = server;
      server = null;
      try { stopping.stop(); } catch (e) { /* already gone */ }
    }
  }

  const killer = setTimeout(() => {
    console.error('bench-hotspots: time limit exceeded');
    process.exitCode = 1;
    shutdown().finally(() => process.exit(1));
  }, BENCH_TIMEOUT_MS);
  try {
    server = await withDeadline(benchServe.ensureBenchServer(), 'server');
    PAGE_URL = server.url;
    browser = await withDeadline(puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--enable-precise-memory-info'
      ]
    }), 'chrome');

    await measureOnce(browser);

    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      checkDeadline('run ' + (i + 1));
      const sample = await measureOnce(browser);
      runs.push(sample);
      if (!MEDIAN_ONLY) console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    if (!MEDIAN_ONLY) console.log('reproduce: node public/skilltree/tests/bench-hotspots.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    clearTimeout(killer);
    await shutdown();
  }
})();
