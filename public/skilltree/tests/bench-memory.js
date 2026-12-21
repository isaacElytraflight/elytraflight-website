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
 * Starts its own static server when :5000 is not already serving the tree,
 * and stops that server before exit. Does not share Chrome with test.js.
 *
 *   node public/skilltree/tests/bench-memory.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer-core'));

const RUNS = 5;
const LEAK_CYCLES = 5;
const PORT = Number(process.env.SKILLTREE_PORT || 5000);
const PAGE_URL = process.env.SKILLTREE_URL || ('http://127.0.0.1:' + PORT + '/skilltree/');
const PUBLIC_DIR = path.join(__dirname, '..', '..');
const CHROME = process.env.SKILLTREE_CHROME || '/usr/bin/google-chrome';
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

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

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

function isProfilePath(urlPath) {
  return /^\/(?:skilltree\/)?profile(?:\/[^/]*)?\/?$/.test(urlPath);
}

function safePublicPath(urlPath) {
  const decoded = decodeURIComponent((urlPath || '/').split('?')[0]);
  const rewritten = isProfilePath(decoded) ? '/skilltree/index.html' : decoded;
  const resolved = path.normalize(path.join(PUBLIC_DIR, rewritten));
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) return null;
  return resolved;
}

/** Static server that applies the same profile rewrites as public/serve.json. */
function startRewriteServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const filePath = safePublicPath(req.url || '/');
      if (!filePath) {
        res.writeHead(403);
        res.end();
        return;
      }
      fs.stat(filePath, (err, stat) => {
        const target = !err && stat.isDirectory() ? path.join(filePath, 'index.html') : filePath;
        fs.readFile(target, (readErr, body) => {
          if (readErr) {
            res.writeHead(404);
            res.end();
            return;
          }
          const ext = path.extname(target).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
          res.end(body);
        });
      });
    });
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function ensureServer() {
  if (await urlReachable(PAGE_URL)) {
    if (await urlReachable('http://127.0.0.1:' + PORT + '/profile/me')) return null;
  }
  const server = await startRewriteServer();
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await urlReachable(PAGE_URL)) return server;
    await new Promise((r) => setTimeout(r, 150));
  }
  server.close();
  throw new Error('bench-memory: static server did not come up on :' + PORT);
}

function stopServer(server) {
  if (!server) return;
  try { server.close(); } catch (e) { /* already gone */ }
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
    server = await ensureServer();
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
      console.log('run ' + (i + 1) + ': ' + JSON.stringify(sample));
    }
    const med = summarize(runs);
    console.log('median: ' + JSON.stringify(med));
    console.log('reproduce: node public/skilltree/tests/bench-memory.js');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    stopServer(server);
  }
})();
