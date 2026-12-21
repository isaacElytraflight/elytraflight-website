/**
 * Cold-boot benchmark for public/skilltree/.
 *
 * Five cache-disabled Chrome runs against the live catalog. Prints each
 * run and the median of:
 *   DOMContentLoaded, first-contentful-paint, time-to-tree-ready,
 *   HTTP requests before tree-ready, JS+CSS bytes before tree-ready,
 *   JSHeapUsedSize at tree-ready.
 *
 * Starts its own static server when :5000 is not already serving the tree,
 * and stops that server before exit. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-boot.js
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

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function round1(n) {
  return Math.round(n * 10) / 10;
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
  throw new Error('bench-boot: static server did not come up on :' + PORT);
}

function stopServer(child) {
  if (!child || child.killed) return;
  try { child.kill('SIGTERM'); } catch (e) { /* already gone */ }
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

    // Warm the Chrome process once so the five recorded runs are cold page
    // loads, not a cold browser binary. The warmup is discarded.
    await measureOnce(browser);

    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const sample = await measureOnce(browser);
      runs.push(sample);
      console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    console.log('reproduce: node public/skilltree/tests/bench-boot.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    stopServer(server);
  }
})();
