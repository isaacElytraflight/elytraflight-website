/**
 * Cold-boot benchmark for public/skilltree/.
 *
 * Five cache-disabled Chrome runs against the live catalog. Prints each
 * run and the median of:
 *   DOMContentLoaded, first-contentful-paint, time-to-tree-ready,
 *   HTTP requests before tree-ready, JS+CSS bytes before tree-ready,
 *   JSHeapUsedSize at tree-ready.
 *
 * Binds an ephemeral port by default (bench-serve.js). Reuses SKILLTREE_URL
 * when set. Does not inspect or kill port 5000. Pass --median to print only
 * the median line. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-boot.js
 *   node public/skilltree/tests/bench-boot.js --median
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer-core'));
const benchServe = require('./bench-serve');

const RUNS = 5;
let PAGE_URL = process.env.SKILLTREE_URL || '';
const CHROME = process.env.SKILLTREE_CHROME || '/usr/bin/google-chrome';
const TREE_READY_TIMEOUT_MS = 30000;
const MEDIAN_ONLY = benchServe.medianOnly();

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function isJsOrCss(url, resourceType) {
  if (resourceType === 'script' || resourceType === 'stylesheet') return true;
  return /\.(?:js|css)(?:\?|$)/i.test(url);
}

async function measureOnce(browser) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument(() => {
    window.__skillgroveSkipTour = true;
  });

  const requests = [];
  page.on('request', (req) => {
    requests.push({
      url: req.url(),
      type: req.resourceType(),
      at: Date.now()
    });
  });

  const navStarted = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: TREE_READY_TIMEOUT_MS });
  const dclWall = Date.now() - navStarted;

  await page.waitForFunction(() => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay && overlay.isConnected) return false;
    if (document.documentElement.dataset.ui === 'ginkgo') {
      return !!(window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0);
    }
    const grid = document.getElementById('gridView');
    return !!(grid && grid.hidden === false);
  }, { timeout: TREE_READY_TIMEOUT_MS });

  const treeReadyWall = Date.now() - navStarted;
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = performance.getEntriesByType('paint');
    const fcp = paints.find((entry) => entry.name === 'first-contentful-paint');
    const fp = paints.find((entry) => entry.name === 'first-paint');
    const resources = performance.getEntriesByType('resource');
    let jsCssBytes = 0;
    let jsCssCount = 0;
    for (const entry of resources) {
      const name = entry.name || '';
      const type = entry.initiatorType;
      const isAsset = type === 'script' || type === 'link' || type === 'css' || /\.(?:js|css)(?:\?|$)/i.test(name);
      if (!isAsset) continue;
      jsCssCount += 1;
      jsCssBytes += entry.transferSize || entry.encodedBodySize || entry.decodedBodySize || 0;
    }
    const heap = (performance.memory && performance.memory.usedJSHeapSize) || 0;
    return {
      dcl: nav ? nav.domContentLoadedEventEnd : 0,
      fcp: fcp ? fcp.startTime : (fp ? fp.startTime : 0),
      firstPaint: fp ? fp.startTime : 0,
      resourceCount: resources.length,
      jsCssBytes: jsCssBytes,
      jsCssCount: jsCssCount,
      heapBytes: heap
    };
  });

  const requestCount = requests.length;
  let requestJsCssBytes = 0;
  // transferSize from the page is authoritative when the browser fills it;
  // request count uses the Puppeteer request log so preflight/CDN calls count.
  const sample = {
    dclMs: round1(metrics.dcl || dclWall),
    fcpMs: round1(metrics.fcp),
    firstPaintMs: round1(metrics.firstPaint),
    treeReadyMs: round1(treeReadyWall),
    requestCount: requestCount,
    resourceCount: metrics.resourceCount,
    jsCssBytes: metrics.jsCssBytes,
    jsCssCount: metrics.jsCssCount,
    heapMB: round1(metrics.heapBytes / (1024 * 1024))
  };

  await context.close();
  return sample;
}

function summarize(runs) {
  const keys = ['dclMs', 'fcpMs', 'firstPaintMs', 'treeReadyMs', 'requestCount', 'jsCssBytes', 'heapMB'];
  const out = {};
  for (const key of keys) out[key] = median(runs.map((run) => run[key]));
  return out;
}

(async () => {
  if (!fs.existsSync(CHROME)) {
    console.error('bench-boot: Chrome missing at ' + CHROME);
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
        '--enable-precise-memory-info'
      ]
    });

    // Warm the Chrome process once so the five recorded runs are cold page
    // loads, not a cold browser binary. The warmup is discarded.
    await measureOnce(browser);

    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const sample = await measureOnce(browser);
      runs.push(sample);
      if (!MEDIAN_ONLY) console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    if (!MEDIAN_ONLY) console.log('reproduce: node public/skilltree/tests/bench-boot.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) server.stop();
  }
})();
