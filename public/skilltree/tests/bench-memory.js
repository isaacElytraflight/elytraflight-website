/**
 * Memory, open/close latency, and leak benchmark for public/skilltree/.
 *
 * Five cache-disabled Chrome runs against the live catalog. Prints each
 * run and the median of:
 *   idle Nodes, JSEventListeners, and post-GC JSHeapUsedSize after tree-ready,
 *   open+close latency for Grid, Scope, Search, Quiz, Calculator, Profile,
 *   Settings, and Study Plan,
 *   Nodes / JSEventListeners / post-GC heap after cycle 1 and cycle 5 of
 *   Quiz, Grid, Scope, Search, Calculator, Profile, and Settings.
 *
 * Binds an ephemeral port by default (bench-serve.js). Reuses SKILLTREE_URL
 * when set. Does not inspect or kill port 5000. Pass --median to print only
 * the median line. Open+close latency includes Puppeteer round-trips, and
 * Grid close uncovers Ginkgo. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-memory.js
 *   node public/skilltree/tests/bench-memory.js --median
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer-core'));

const benchServe = require('./bench-serve');

const RUNS = 5;
const LEAK_CYCLES = 5;
let PAGE_URL = process.env.SKILLTREE_URL || '';
const CHROME = process.env.SKILLTREE_CHROME || '/usr/bin/google-chrome';
const MEDIAN_ONLY = benchServe.medianOnly();
const TREE_READY_TIMEOUT_MS = 30000;
const SURFACE_TIMEOUT_MS = 20000;

const LATENCY_SURFACES = ['grid', 'scope', 'search', 'quiz', 'calculator', 'profile', 'settings', 'plan'];
const LEAK_SURFACES = ['quiz', 'grid', 'scope', 'search', 'calculator', 'profile', 'settings'];

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function metricMap(list) {
  const out = {};
  for (const row of list || []) out[row.name] = row.value;
  return out;
}

async function waitTreeReady(page) {
  await page.waitForFunction(() => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay && overlay.isConnected) return false;
    if (document.documentElement.dataset.ui === 'ginkgo') {
      return !!(window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0);
    }
    const grid = document.getElementById('gridView');
    return !!(grid && grid.hidden === false);
  }, { timeout: TREE_READY_TIMEOUT_MS });
}

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function collectGarbage(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
}

/** Wait for a selector, then drop the Puppeteer handle so it cannot pin detached DOM. */
async function waitSel(page, selector, timeout) {
  const handle = await page.waitForSelector(selector, { timeout: timeout });
  if (handle) await handle.dispose();
}

/** True when `selector` matches. Disposes the ElementHandle before returning. */
async function hasSel(page, selector) {
  const handle = await page.$(selector);
  if (!handle) return false;
  await handle.dispose();
  return true;
}

async function readFootprint(cdp) {
  await collectGarbage(cdp);
  const payload = await cdp.send('Performance.getMetrics');
  const metrics = metricMap(payload.metrics);
  return {
    nodes: Math.round(metrics.Nodes || 0),
    listeners: Math.round(metrics.JSEventListeners || 0),
    heapMB: round2((metrics.JSHeapUsedSize || 0) / (1024 * 1024))
  };
}

async function clickId(page, id) {
  await page.evaluate((buttonId) => {
    const node = document.getElementById(buttonId);
    if (!node) throw new Error('missing #' + buttonId);
    node.click();
  }, id);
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
  await waitSel(page, '#quiz.open', SURFACE_TIMEOUT_MS);
}

async function closeQuiz(page) {
  await page.evaluate(() => {
    if (window.__skillgrove && window.__skillgrove.qa && window.__skillgrove.qa.closeQuizUI) {
      window.__skillgrove.qa.closeQuizUI();
    }
  });
  await page.waitForFunction(() => {
    const quiz = document.getElementById('quiz');
    return !quiz || !quiz.classList.contains('open');
  }, { timeout: SURFACE_TIMEOUT_MS });
}

async function openSurface(page, name) {
  if (name === 'grid') {
    await clickId(page, 'vGrid');
    await page.waitForFunction(() => {
      const grid = document.getElementById('gridView');
      return !!(grid && grid.hidden === false && grid.querySelector('.tile'));
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'scope') {
    await clickId(page, 'treeScopeBtn');
    await page.waitForFunction(() => {
      const back = document.getElementById('treeScopeBack');
      return !!(back && !back.hidden);
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'search') {
    await waitSel(page, '#ginkgoSearchBtn', SURFACE_TIMEOUT_MS);
    await clickId(page, 'ginkgoSearchBtn');
    await waitSel(page, '#ginkgoSearch', SURFACE_TIMEOUT_MS);
    return;
  }
  if (name === 'quiz') {
    await openQuiz(page);
    return;
  }
  if (name === 'calculator') {
    const quizOpen = await hasSel(page, '#quiz.open');
    if (!quizOpen) await openQuiz(page);
    await waitSel(page, '#calcBtn', SURFACE_TIMEOUT_MS);
    await clickId(page, 'calcBtn');
    await waitSel(page, '#calcPanel:not([hidden])', SURFACE_TIMEOUT_MS);
    return;
  }
  if (name === 'profile') {
    await clickId(page, 'btnProfile');
    await page.waitForFunction(() => {
      const profile = document.getElementById('profilePage');
      const editor = document.getElementById('profileEditor');
      return !!(profile && profile.hidden === false && editor && editor.hidden === false);
    }, { timeout: TREE_READY_TIMEOUT_MS });
    return;
  }
  if (name === 'settings') {
    await clickId(page, 'settingsBtn');
    await page.waitForFunction(() => {
      const back = document.getElementById('settingsBack');
      return !!(back && !back.hidden);
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'plan') {
    await clickId(page, 'todoPlan');
    await waitSel(page, '#planBody', SURFACE_TIMEOUT_MS);
    return;
  }
  throw new Error('unknown surface ' + name);
}

async function closeSurface(page, name) {
  if (name === 'grid') {
    await clickId(page, 'vTree');
    await page.waitForFunction(() => {
      const grid = document.getElementById('gridView');
      return !!(grid && grid.hidden === true);
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'scope') {
    await clickId(page, 'treeScopeClose');
    await page.waitForFunction(() => {
      const back = document.getElementById('treeScopeBack');
      return !!(back && back.hidden);
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'search') {
    await clickId(page, 'ginkgoSearchClose');
    await page.waitForFunction(() => {
      const back = document.getElementById('ginkgoSearchBack');
      return !back || back.hidden;
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'quiz') {
    await closeQuiz(page);
    return;
  }
  if (name === 'calculator') {
    await clickId(page, 'calcClose');
    await waitSel(page, '#calcPanel[hidden]', SURFACE_TIMEOUT_MS);
    return;
  }
  if (name === 'profile') {
    await clickId(page, 'profileClose');
    await page.waitForFunction(() => {
      const profile = document.getElementById('profilePage');
      const hidden = !profile || profile.hidden === true;
      const leaves = window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves;
      return hidden && leaves > 8;
    }, { timeout: TREE_READY_TIMEOUT_MS });
    return;
  }
  if (name === 'settings') {
    await clickId(page, 'settingsClose');
    await page.waitForFunction(() => {
      const back = document.getElementById('settingsBack');
      return !!(back && back.hidden);
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  if (name === 'plan') {
    await page.evaluate(() => {
      const btn = document.querySelector('#modal .acts .btn');
      if (btn) btn.click();
    });
    await page.waitForFunction(() => {
      const back = document.getElementById('modalBack');
      return !back || !back.classList.contains('open');
    }, { timeout: SURFACE_TIMEOUT_MS });
    return;
  }
  throw new Error('unknown surface ' + name);
}

async function attachCdp(page) {
  const cdp = await page.target().createCDPSession();
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');
  return cdp;
}

async function timeOpenClose(page, name) {
  if (name === 'calculator') await openQuiz(page);
  const t0 = Date.now();
  await openSurface(page, name);
  await closeSurface(page, name);
  const elapsed = Date.now() - t0;
  if (name === 'calculator') await closeQuiz(page);
  await settle(page);
  return elapsed;
}

async function measureOnce(browser) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument(() => {
    window.__skillgroveSkipTour = true;
  });

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: TREE_READY_TIMEOUT_MS });
  await waitTreeReady(page);
  await settle(page);

  let cdp = await attachCdp(page);

  const idle = await readFootprint(cdp);

  const latency = {};
  for (const name of LATENCY_SURFACES) {
    latency[name] = await timeOpenClose(page, name);
    if (name === 'profile') {
      await cdp.detach().catch(() => {});
      cdp = await attachCdp(page);
    }
  }

  const leak = {};
  for (const name of LEAK_SURFACES) {
    const samples = [];
    for (let cycle = 1; cycle <= LEAK_CYCLES; cycle++) {
      if (name === 'calculator') await openQuiz(page);
      await openSurface(page, name);
      await closeSurface(page, name);
      if (name === 'calculator') await closeQuiz(page);
      await settle(page);
      if (name === 'profile') {
        await cdp.detach().catch(() => {});
        cdp = await attachCdp(page);
      }
      if (cycle === 1 || cycle === LEAK_CYCLES) {
        samples.push(await readFootprint(cdp));
      }
    }
    const first = samples[0];
    const last = samples[1];
    leak[name] = {
      cycle1: first,
      cycle5: last,
      deltaNodes: last.nodes - first.nodes,
      deltaListeners: last.listeners - first.listeners,
      deltaHeapMB: round2(last.heapMB - first.heapMB)
    };
  }

  await cdp.detach();
  await context.close();
  return { idle: idle, latency: latency, leak: leak };
}

function summarize(runs) {
  const idle = {
    nodes: median(runs.map((run) => run.idle.nodes)),
    listeners: median(runs.map((run) => run.idle.listeners)),
    heapMB: median(runs.map((run) => run.idle.heapMB))
  };
  const latency = {};
  for (const name of LATENCY_SURFACES) {
    latency[name] = median(runs.map((run) => run.latency[name]));
  }
  const leak = {};
  for (const name of LEAK_SURFACES) {
    leak[name] = {
      cycle1Nodes: median(runs.map((run) => run.leak[name].cycle1.nodes)),
      cycle5Nodes: median(runs.map((run) => run.leak[name].cycle5.nodes)),
      deltaNodes: median(runs.map((run) => run.leak[name].deltaNodes)),
      cycle1Listeners: median(runs.map((run) => run.leak[name].cycle1.listeners)),
      cycle5Listeners: median(runs.map((run) => run.leak[name].cycle5.listeners)),
      deltaListeners: median(runs.map((run) => run.leak[name].deltaListeners)),
      cycle1HeapMB: median(runs.map((run) => run.leak[name].cycle1.heapMB)),
      cycle5HeapMB: median(runs.map((run) => run.leak[name].cycle5.heapMB)),
      deltaHeapMB: median(runs.map((run) => run.leak[name].deltaHeapMB))
    };
  }
  return { idle: idle, latency: latency, leak: leak };
}

(async () => {
  if (!fs.existsSync(CHROME)) {
    console.error('bench-memory: Chrome missing at ' + CHROME);
    process.exit(2);
  }
  let server = null;
  let browser = null;
  try {
    server = await benchServe.ensureBenchServer();
    PAGE_URL = server.url;
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--enable-precise-memory-info',
        '--disable-features=BackForwardCache'
      ]
    });

    await measureOnce(browser);

    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const sample = await measureOnce(browser);
      runs.push(sample);
      if (!MEDIAN_ONLY) console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    if (!MEDIAN_ONLY) console.log('reproduce: node public/skilltree/tests/bench-memory.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) server.stop();
  }
})();
