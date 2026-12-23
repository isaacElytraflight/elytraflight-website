/**
 * Shared Puppeteer harness for the Skill Tree UI tests.
 *
 * newPage(seed, opts) serves the frozen fixture under tests/fixture/
 * (skills, collections, banks, and explainers), not the live catalog.
 * Pass opts.realTree to let those requests fall through to the server.
 * That is how a test reaches the live bank: the fixture tree is the small
 * set (courses ee105-ucb, me132, nlo-tugraz, and textbook am08), and a zoom
 * or layout check that depends on the full live tree needs realTree.
 * The first-visit tour is skipped unless opts.showTour is set.
 *
 * test.js loads this module, calls preflight, launches Chrome once, then
 * runs each feature file in the original order. Feature files call
 * ctx.test(name, fn) and the helpers on ctx. They do not launch Chrome.
 * Each named test times out after SKILLTREE_TEST_TIMEOUT_MS (default 60000)
 * and records that name, so a hung test fails itself instead of leaving a
 * trail of Connection closed errors.
 */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const BASE_URL = process.env.SKILLTREE_URL || 'http://localhost:5000/skilltree/';
const REPO = path.join(__dirname, '..', '..', '..');
const VIDEO_GATE = path.join(REPO, 'tools', 'skilltree-content', 'video_gate.py');
const TINY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SHOTS_DIR = path.join(__dirname, 'shots');

const FIXTURE = path.join(__dirname, 'fixture');
const FIXTURE_SKILLS_TEXT = fs.readFileSync(path.join(FIXTURE, 'skills.json'), 'utf8');
const FIXTURE_COLLECTIONS_TEXT = fs.readFileSync(path.join(FIXTURE, 'collections.json'), 'utf8');
const FIXTURE_MANIFEST_TEXT = fs.readFileSync(path.join(FIXTURE, 'manifest.json'), 'utf8');
const BANK_DIR = path.join(FIXTURE, 'banks');
const BANK = {};
for (const f of fs.readdirSync(BANK_DIR)) {
  if (f.endsWith('.json')) {
    const b = JSON.parse(fs.readFileSync(path.join(BANK_DIR, f)));
    BANK[b.skill_id] = b.questions;
  }
}

const KEY = 'skilltree.progress.v1';
const SKJ = JSON.parse(FIXTURE_SKILLS_TEXT).skills;
const COLLECTIONS = JSON.parse(FIXTURE_COLLECTIONS_TEXT);
const NSKILL = SKJ.length;
const NPLAY = Object.keys(BANK).length;
const NSOON = SKJ.length - NPLAY;
const EDGES = SKJ.reduce((n, s) => n + s.prereqs.length, 0);
const ROOTS = SKJ.filter(s => BANK[s.id] && !s.prereqs.some(q => BANK[q])).map(s => s.id).sort();
const CHAPTERS = COLLECTIONS.boxes.filter(b => b.kind === 'chapter');
const GRID = CHAPTERS.reduce((n, b) => n + (b.skills || []).length, 0);
const NBOX = COLLECTIONS.boxes.length;
const NCHAPTER = CHAPTERS.length;
const NCOURSE = COLLECTIONS.boxes.filter(b => b.kind === 'course').length;
const NTEXTBOOK = COLLECTIONS.boxes.filter(b => b.kind === 'textbook').length;
const NBLOB = NBOX;

let browser, results = [], errs = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Wait until the Skill Tree page has finished booting.
 * Resolves when the catalog boot has published window.__skillgrove and the
 * loading overlay is gone, or when the overlay reports a failed catalog load.
 * tourReady is required on a normal boot: init assigns __skillgrove before it
 * awaits auth, then resumes a saved exam and only afterwards sets tourReady.
 * A held session never reaches tourReady, so that case returns once the tree
 * is painted. On the default Ginkgo view this also waits until leaves are
 * painted, unless the tree is parked or Ginkgo fell back to Grid.
 * Inputs: a Puppeteer page and optional flags { failGinkgo, timeout }.
 * Result: undefined; throws if the page never becomes ready.
 */
async function waitForAppReady(p, opts = {}) {
  const timeout = opts.timeout || 30000;
  await p.waitForFunction((failGinkgo) => {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay && /Failed to load/.test(overlay.textContent || '')) return true;
    const app = window.__skillgrove;
    if (!app) return false;
    if (overlay && overlay.isConnected) return false;
    const profile = document.getElementById('profilePage');
    const profileOpen = !!(profile && profile.hidden === false);
    let painted = false;
    if (profileOpen) painted = true;
    else if (failGinkgo) {
      const grid = document.getElementById('gridView');
      painted = !!(grid && grid.hidden === false);
    } else if (document.documentElement.dataset.ui === 'ginkgo') {
      painted = !!((app.dom && app.dom().parked) || (window.GinkgoLive && window.GinkgoLive.stats && window.GinkgoLive.stats().leaves > 0));
    } else {
      const grid = document.getElementById('gridView');
      painted = !grid || grid.hidden === false || document.documentElement.dataset.ui !== 'ginkgo';
    }
    if (!painted) return false;
    if (window.__sessionHeld) return true;
    return !!app.tourReady;
  }, { timeout }, !!opts.failGinkgo);
}

/**
 * Wait until selector is visible and is the top element at its center, then click it.
 * Inputs: page and CSS selector. Result: undefined.
 */
async function clickReady(p, selector) {
  await p.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) return false;
    const top = document.elementFromPoint(cx, cy);
    return !!(top && (top === el || el.contains(top)));
  }, { timeout: 10000 }, selector);
  await p.click(selector);
}

/**
 * Navigate to url and wait for the Skill Tree boot ready-state.
 * Uses domcontentloaded plus waitForAppReady instead of networkidle0, which
 * adds a 500 ms idle stall on every load. Inputs: page, url, optional ready opts.
 * Result: undefined.
 */
async function gotoReady(p, url, opts = {}) {
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: opts.timeout || 30000 });
  await waitForAppReady(p, opts);
}

/**
 * Reload the current page and wait for the Skill Tree boot ready-state.
 * Inputs: page and optional ready opts. Result: undefined.
 */
async function reloadReady(p, opts = {}) {
  await p.reload({ waitUntil: 'domcontentloaded', timeout: opts.timeout || 30000 });
  await waitForAppReady(p, opts);
}

async function openTreeScope(p) {
  if (!await p.$eval('#treeScopeBack', el => el.hidden)) return;
  await p.click('#treeScopeBtn');
}
async function closeTreeScope(p) {
  if (await p.$eval('#treeScopeBack', el => el.hidden)) return;
  await p.click('#treeScopeClose');
}
async function expandScopeCourse(p, boxId) {
  await openTreeScope(p);
  await p.evaluate(id => {
    const cid = 'scopeChapters-' + String(id).replace(/[^A-Za-z0-9_-]/g, '-');
    const btn = document.querySelector('button[aria-controls="' + cid + '"]');
    if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
  }, boxId);
}
async function showGrouped(p) {
  await openTreeScope(p);
  await closeTreeScope(p);
}

async function showTree(p) {
  await p.evaluate(() => {
    const tree = document.getElementById('vTree');
    if (tree) tree.click();
  });
}

async function allowComingSoon(p) {
  await p.evaluate(() => {
    const chk = document.getElementById('onlyPlay');
    if (chk && chk.checked) chk.click();
  });
}

async function pickBoxes(p, ids) {
  await openTreeScope(p);
  await p.evaluate(ids => {
    const panel = document.getElementById('scopePanel');
    if (panel.hidden) document.getElementById('scopeToggle').click();
    document.getElementById('scopeNone').click();
    const want = new Set(ids);
    const boxes = window.__skillgrove.collections.data().boxes || [];
    const parentOf = {};
    boxes.forEach(box => (box.children || []).forEach(id => { parentOf[id] = box.id; }));
    ids.forEach(id => {
      const chain = [];
      let cur = parentOf[id];
      while (cur) {
        chain.push(cur);
        cur = parentOf[cur];
      }
      chain.reverse().forEach(parentId => {
        const cid = 'scopeChapters-' + String(parentId).replace(/[^A-Za-z0-9_-]/g, '-');
        const btn = document.querySelector('button[aria-controls="' + cid + '"]');
        if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
      });
    });
    document.querySelectorAll('#scopePicker input[type=checkbox]').forEach(inp => {
      if (want.has(inp.value)) inp.click();
    });
  }, ids);
  await p.waitForFunction((want) => {
    const scope = window.__skillgrove && window.__skillgrove.collections.scope();
    if (!Array.isArray(scope) || scope.length !== want.length) return false;
    return want.every(id => scope.includes(id));
  }, { timeout: 10000 }, ids);
}

async function openGrid(p, query) {
  await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'grid' })));
  const next = new URL(BASE_URL + (query || ''), BASE_URL);
  try {
    const ui = new URL(p.url()).searchParams.get('ui');
    if (ui && !next.searchParams.has('ui')) next.searchParams.set('ui', ui);
  } catch (e) { }
  await gotoReady(p, next.toString());
  await p.waitForFunction(() => {
    const grid = document.getElementById('gridView');
    return !!(grid && grid.hidden === false);
  }, { timeout: 10000 });
}

async function gridFocusState(p) {
  return p.evaluate(() => {
    const app = globalThis.SkillgroveApp;
    if (app && typeof app.fillAllGridSections === 'function') app.fillAllGridSections();
    const sg = window.__skillgrove;
    const boxes = sg.collections.boxById();
    const scope = sg.collections.scope();
    const tiles = [...document.querySelectorAll('#gridView .tile')];
    const sections = [...document.querySelectorAll('#gridView .gsec')];
    const visible = tiles.filter(t => t.style.display !== 'none');
    const shown = [...new Set(visible.map(t => t.dataset.id))].sort();
    const expected = new Set();
    const under = new Set();
    const playableOnly = !!(document.getElementById('onlyPlay') && document.getElementById('onlyPlay').checked);
    const playable = new Set(sg.playableIds());
    const keep = skillId => !playableOnly || playable.has(skillId);
    const walk = id => {
      const box = boxes[id];
      if (!box) return;
      if (box.kind === 'chapter') under.add(id);
      (box.children || []).forEach(walk);
    };
    if (Array.isArray(scope)) {
      scope.forEach(id => {
        walk(id);
        (sg.collections.getBoxDescendantSkills(id) || []).forEach(skillId => {
          if (keep(skillId)) expected.add(skillId);
        });
      });
    } else {
      Object.keys(sg.collections.skillToBoxes() || {}).forEach(skillId => {
        if (keep(skillId)) expected.add(skillId);
      });
    }
    const bright = [...expected].sort();
    const openBoxes = sections.filter(s => s.style.display !== 'none').map(s => s.dataset.box).sort();
    const same = shown.length === bright.length && shown.every((id, i) => id === bright[i]);
    return {
      scope,
      focus: new URLSearchParams(location.search).get('focus'),
      shown,
      brightCount: bright.length,
      same,
      missing: bright.filter(id => !shown.includes(id)).slice(0, 6),
      extra: shown.filter(id => !bright.includes(id)).slice(0, 6),
      outside: openBoxes.filter(id => under.size && !under.has(id)).slice(0, 8),
      missingBoxes: [...under].filter(id => {
        const sec = sections.find(s => s.dataset.box === id);
        return sec && sec.querySelector('.tile') && sec.style.display === 'none';
      }).slice(0, 8),
      visibleTiles: visible.length,
      totalTiles: tiles.length,
      openBoxes: openBoxes.length,
      gridVisibleDimmed: visible.filter(t => t.classList.contains('boxdim')).length,
      treeDimmed: 0,
      treeTiles: window.GinkgoLive && window.GinkgoLive.stats ? window.GinkgoLive.stats().leaves : 0,
      gridOn: document.getElementById('gridView').hidden === false,
      treeOn: document.getElementById('treeView').hidden === false,
      grouped: 'false',
      collapsed: (() => {
        const allBoxes = Object.values(boxes);
        const child = new Set();
        allBoxes.forEach(box => (box.children || []).forEach(id => child.add(id)));
        return allBoxes.filter(box => !child.has(box.id)).map(box => {
          const el = document.getElementById('scopeChapters-' + box.id);
          return { id: box.id, hidden: !el || el.hidden };
        });
      })()
    };
  });
}

function assertPartialGrid(state, label) {
  assert.strictEqual(state.gridOn, true, label + ' should stay on the grid');
  assert.strictEqual(state.same, true, label + ' grid skills ' + state.shown.length + ' vs tree ' + state.brightCount + ' missing ' + state.missing.join(',') + ' extra ' + state.extra.join(','));
  assert.deepStrictEqual(state.outside, [], label + ' grid boxes outside the focus: ' + state.outside.join(','));
  assert.deepStrictEqual(state.missingBoxes, [], label + ' focused chapters hidden: ' + state.missingBoxes.join(','));
  assert.strictEqual(state.gridVisibleDimmed, 0, label + ' in-focus grid tiles should not be dimmed');
  assert(state.shown.length > 0, label + ' should show some skills');
  assert(state.visibleTiles < state.totalTiles, label + ' should hide tiles from other courses');
}

async function panTo(p, selector) {
  const box = await p.evaluate(sel => {
    const node = document.querySelector(sel);
    if (!node) throw new Error('missing ' + sel);
    const at = node.getBoundingClientRect();
    return { w: at.width, h: at.height, x: at.x, y: at.y };
  }, selector);
  assert(box.w >= 20 && box.h >= 20, 'control should be on screen at full size, got ' + box.w + 'x' + box.h);
}

const MEASURE_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer, accept',
  'Access-Control-Max-Age': '600'
};

function tutorRangeKey(body) {
  let range = null;
  try { range = JSON.parse(body || '{}').range_days; } catch (e) { range = null; }
  return range == null ? 'all' : String(range);
}
function respondTutorUsage(req, page, record) {
  if (page && page._tutorPosts) page._tutorPosts.push(record);
  const key = tutorRangeKey(record.body);
  const mode = page && page._tutorMode;
  const send = (status, payload) => req.respond({
    status: status,
    contentType: 'application/json',
    headers: MEASURE_CORS,
    body: JSON.stringify(payload)
  });
  if (mode === 'missing') {
    send(404, { code: 'PGRST202', message: 'Could not find the function public.admin_tutor_usage(range_days) in the schema cache' });
    return true;
  }
  if (mode === 'admin') {
    send(403, { code: '42501', message: 'Admins only' });
    return true;
  }
  if (mode === 'error') {
    send(500, { message: 'db down' });
    return true;
  }
  if (mode === 'network') {
    req.abort('failed');
    return true;
  }
  const hold = page && page._tutorHold;
  if (hold && hold[key]) {
    page._tutorHeld = page._tutorHeld || [];
    page._tutorHeld.push({ range: key, respond: payload => send(200, payload) });
    return true;
  }
  const body = page && page._tutorBody;
  if (typeof body === 'function') {
    let range = null;
    try { range = JSON.parse(record.body || '{}').range_days; } catch (e) { range = null; }
    send(200, body(range));
    return true;
  }
  if (body) {
    send(200, body);
    return true;
  }
  send(404, { code: 'PGRST202', message: 'Could not find the function public.admin_tutor_usage(range_days) in the schema cache' });
  return true;
}

function handleMeasure(req, page) {
  const url = req.url();
  const hit = url.includes('/rest/v1/analytics_events') || url.includes('/rest/v1/analytics_flags') || url.includes('/rest/v1/rpc/analytics_dashboard') || url.includes('/rest/v1/rpc/admin_tutor_usage') || url.includes('/rest/v1/rpc/tutor_flag_revise') || url.includes('/rest/v1/rpc/tutor_agent_call');
  if (!hit) return false;
  if (req.method() === 'OPTIONS') {
    req.respond({ status: 204, headers: MEASURE_CORS, body: '' });
    return true;
  }
  const record = { method: req.method(), url, body: req.postData(), headers: req.headers() };
  if (url.includes('/rest/v1/rpc/admin_tutor_usage')) return respondTutorUsage(req, page, record);
  if (url.includes('/rest/v1/rpc/tutor_agent_call')) {
    if (page && page._agentCalls) page._agentCalls.push(record);
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch (e) { body = {}; }
    const ledger = page && page._tutorLedger;
    if (ledger && body.op !== 'create') {
      ledger.reports = ledger.reports || {};
      ledger.flags = ledger.flags || {};
      ledger.events = ledger.events || [];
      if (body.op === 'poll_client') {
        const cursor = Number(body.payload && body.payload.cursor) || 0;
        const events = ledger.events.filter(event => event.n > cursor);
        const last = events.length ? events[events.length - 1].n : cursor;
        req.respond({
          status: 200,
          contentType: 'application/json',
          headers: MEASURE_CORS,
          body: JSON.stringify({ ok: true, events: events, cursor: last, connected: true })
        });
        return true;
      }
      if (body.op === 'undo') {
        const qid = (body.payload && (body.payload.question_id || body.payload.questionId)) || '';
        ledger.bySession = ledger.bySession || {};
        const mine = ledger.bySession[body.session_id] || {};
        if (!mine[qid]) {
          req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: false, error: 'missing' }) });
          return true;
        }
        const row = ledger.flags[qid];
        const deleted = !!(row && row.stamped && row.session === body.session_id);
        if (deleted) {
          delete ledger.flags[qid];
          delete ledger.reports[qid];
        }
        delete mine[qid];
        ledger.undoLog = ledger.undoLog || [];
        ledger.undoLog.push({ session: body.session_id, question: qid, deleted: deleted });
        ledger.seq = (ledger.seq || 0) + 1;
        ledger.events.push({ n: ledger.seq, type: 'undo', body: { questionId: qid } });
        req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: true }) });
        return true;
      }
      if (body.op === 'status') {
        req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: true, connected: true }) });
        return true;
      }
    }
    const queuedId = page && Array.isArray(page._sessionQueue) && page._sessionQueue.length ? page._sessionQueue.shift() : '';
    const created = body.op === 'create' ? {
      ok: true,
      id: queuedId || '11111111-1111-4111-8111-111111111111',
      token: 'a'.repeat(64),
      expires_at: new Date(Date.now() + 86400000).toISOString()
    } : { ok: true };
    req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify(created) });
    return true;
  }
  if (url.includes('/rest/v1/rpc/tutor_flag_revise')) {
    if (page && page._flagPosts) page._flagPosts.push(record);
    if (page && page._tutorLedger) {
      let revise = {};
      try { revise = JSON.parse(record.body || '{}'); } catch (e) { revise = {}; }
      const ledger = page._tutorLedger;
      ledger.reports = ledger.reports || {};
      ledger.flags = ledger.flags || {};
      if (revise.op === 'insert') {
        const existing = ledger.flags[revise.question];
        if (existing && existing.session !== revise.session_id) {
          req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: false, error: 'forbidden' }) });
          return true;
        }
        ledger.flags[revise.question] = { session: revise.session_id, stamped: true };
        ledger.reports[revise.question] = true;
        ledger.bySession = ledger.bySession || {};
        ledger.bySession[revise.session_id] = ledger.bySession[revise.session_id] || {};
        ledger.bySession[revise.session_id][revise.question] = true;
        req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: true }) });
        return true;
      }
      if (revise.op === 'delete') {
        ledger.bySession = ledger.bySession || {};
        const mine = ledger.bySession[revise.session_id] || {};
        if (!mine[revise.question]) {
          req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: false, error: 'question' }) });
          return true;
        }
        const row = ledger.flags[revise.question];
        if (!row || !row.stamped || row.session !== revise.session_id) {
          req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: false, deleted: 0 }) });
          return true;
        }
        delete ledger.flags[revise.question];
        delete mine[revise.question];
        delete ledger.reports[revise.question];
        req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify({ ok: true, deleted: 1 }) });
        return true;
      }
    }
    const mode = page && page._flagReviseMode;
    if (mode === 'network') {
      req.abort('failed');
      return true;
    }
    if (mode === 'missing') {
      req.respond({
        status: 404,
        contentType: 'application/json',
        headers: MEASURE_CORS,
        body: JSON.stringify({ code: 'PGRST205', message: "Could not find the function public.tutor_flag_revise in the schema cache" })
      });
      return true;
    }
    const refused = mode === 'unstamped'
      ? { ok: false, error: 'forbidden' }
      : mode === 'rate'
        ? { ok: false, error: 'rate' }
        : null;
    req.respond({
      status: 200,
      contentType: 'application/json',
      headers: MEASURE_CORS,
      body: JSON.stringify(refused || { ok: true, deleted: 1 })
    });
    return true;
  }
  if (url.includes('/rest/v1/analytics_events')) {
    if (page && page._eventPosts) page._eventPosts.push(record);
    if (page && page._eventsMode === 'missing') {
      req.respond({
        status: 404,
        contentType: 'application/json',
        headers: MEASURE_CORS,
        body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.analytics_events' in the schema cache" })
      });
      return true;
    }
    if (page && page._eventsFailLeft > 0) {
      page._eventsFailLeft -= 1;
      req.respond({
        status: 404,
        contentType: 'application/json',
        headers: MEASURE_CORS,
        body: JSON.stringify({ code: '54000', message: 'rate limit' })
      });
      return true;
    }
    if (page && page._eventsMode === 'split') {
      let rows = [];
      try {
        const parsed = JSON.parse(req.postData() || 'null');
        rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
      } catch (e) { rows = []; }
      const poison = rows.some(row => row && row.kind === 'poison');
      const flaky = rows.length === 1 && rows[0] && rows[0].kind === 'flaky';
      if (poison || flaky) {
        req.respond({
          status: poison ? 400 : 500,
          contentType: 'application/json',
          headers: MEASURE_CORS,
          body: JSON.stringify(poison
            ? { code: '23514', message: 'new row violates check constraint analytics_events_kind' }
            : { message: 'db down' })
        });
        return true;
      }
    }
    req.respond({ status: 201, contentType: 'application/json', headers: MEASURE_CORS, body: '' });
    return true;
  }
  if (url.includes('/rest/v1/analytics_flags')) {
    if (page && page._flagPosts) page._flagPosts.push(record);
    if (page && page._tutorLedger && req.method() === 'POST') {
      let rows = [];
      try {
        const parsed = JSON.parse(req.postData() || 'null');
        rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
      } catch (e) { rows = []; }
      page._tutorLedger.flags = page._tutorLedger.flags || {};
      rows.forEach(row => {
        if (!row || !row.question_id || page._tutorLedger.flags[row.question_id]) return;
        page._tutorLedger.flags[row.question_id] = { session: null, stamped: false, reason: row.reason, comment: row.comment };
      });
    }
    if (page && page._flagsHold) {
      (page._heldFlags = page._heldFlags || []).push(req);
      return true;
    }
    if (req.method() === 'PATCH' || req.method() === 'DELETE') {
      req.respond({ status: 204, headers: MEASURE_CORS, body: '' });
      return true;
    }
    if (page && page._flagsMode === 'duplicate') {
      let rows = [];
      try {
        const parsed = JSON.parse(req.postData() || 'null');
        rows = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
      } catch (e) { rows = []; }
      const dup = rows.length > 1 || rows.some(row => row && row.question_id === 'bode-r1-q1');
      if (dup) {
        req.respond({
          status: 409,
          contentType: 'application/json',
          headers: MEASURE_CORS,
          body: JSON.stringify({ code: '23505', message: 'duplicate key value violates unique constraint "analytics_flags_once"' })
        });
        return true;
      }
    }
    if (page && page._flagsMode === 'missing') {
      req.respond({
        status: 404,
        contentType: 'application/json',
        headers: MEASURE_CORS,
        body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.analytics_flags' in the schema cache" })
      });
      return true;
    }
    if (page && page._flagsMode === 'rate') {
      req.respond({
        status: 429,
        contentType: 'application/json',
        headers: MEASURE_CORS,
        body: JSON.stringify({ code: '54000', message: 'hourly flag rate limit exceeded' })
      });
      return true;
    }
    req.respond({ status: 201, contentType: 'application/json', headers: MEASURE_CORS, body: '' });
    return true;
  }
  if (page && page._dashboardPosts) page._dashboardPosts.push(record);
  const dash = page && page._dashboardBody ? page._dashboardBody : { ok: false };
  req.respond({ status: 200, contentType: 'application/json', headers: MEASURE_CORS, body: JSON.stringify(dash) });
  return true;
}

function profileCors() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer, accept',
    'Access-Control-Max-Age': '600'
  };
}
function respondAgentCode(req, p) {
  const cors = profileCors();
  if (req.method() === 'OPTIONS') {
    req.respond({ status: 204, headers: cors, body: '' });
    return;
  }
  p._agentCodeCalls = p._agentCodeCalls || [];
  p._agentCodes = p._agentCodes || [];
  const call = { method: req.method(), url: req.url(), body: req.postData() || '', headers: req.headers() };
  p._agentCodeCalls.push(call);
  const send = (status, body) => req.respond({
    status,
    contentType: 'application/json',
    headers: cors,
    body: body == null ? '' : JSON.stringify(body)
  });
  let params;
  try { params = new URL(call.url).searchParams; } catch (e) { params = new URLSearchParams(); }
  const userId = String(params.get('user_id') || '').replace(/^eq\./, '');
  if (req.method() === 'GET') {
    const onlyActive = params.get('revoked_at') === 'is.null';
    const rows = p._agentCodes.filter(row => row.user_id === userId && (!onlyActive || !row.revoked_at));
    send(200, rows.map(row => ({ id: row.id, created_at: row.created_at, revoked_at: row.revoked_at })));
    return;
  }
  if (req.method() === 'POST') {
    let body = {};
    try { body = JSON.parse(call.body || '{}'); } catch (e) { body = {}; }
    if (!/^[0-9a-f]{64}$/.test(body.code_hash || '')) {
      send(400, { message: 'code_hash' });
      return;
    }
    p._agentCodes.forEach(row => {
      if (row.user_id === body.user_id && !row.revoked_at) row.revoked_at = '2026-12-07T00:00:00.000Z';
    });
    const row = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      user_id: body.user_id,
      code_hash: body.code_hash,
      created_at: '2026-12-07T00:00:00.000Z',
      revoked_at: null
    };
    p._agentCodes.push(row);
    send(201, '');
    return;
  }
  if (req.method() === 'PATCH') {
    let body = {};
    try { body = JSON.parse(call.body || '{}'); } catch (e) { body = {}; }
    const onlyActive = params.get('revoked_at') === 'is.null';
    p._agentCodes.forEach(row => {
      if (row.user_id === userId && (!onlyActive || !row.revoked_at)) row.revoked_at = body.revoked_at || new Date().toISOString();
    });
    send(204, '');
    return;
  }
  send(405, { message: 'method not allowed' });
}
function isProfileRequest(url) {
  return url.includes('/rest/v1/rpc/public_leaderboard')
    || url.includes('/rest/v1/rpc/profile_lookup')
    || url.includes('/rest/v1/profiles');
}
const delayedProfileResponses = new WeakSet();
function respondProfile(req, p) {
  if (p._profileDelayMs && !delayedProfileResponses.has(req)) {
    delayedProfileResponses.add(req);
    setTimeout(() => respondProfile(req, p), p._profileDelayMs);
    return;
  }
  const cors = profileCors();
  if (req.method() === 'OPTIONS') {
    req.respond({ status: 204, headers: cors, body: '' });
    return;
  }
  const call = { method: req.method(), url: req.url(), body: req.postData() || '', headers: req.headers() };
  p._profileCalls.push(call);
  const send = (status, body) => req.respond({
    status,
    contentType: 'application/json',
    headers: cors,
    body: body == null ? '' : JSON.stringify(body)
  });
  if (p._profileMode !== 'ready' && p._profileMode !== 'own-down') {
    send(404, { code: 'PGRST202', message: "Could not find the function public.public_leaderboard(p_limit) in the schema cache" });
    return;
  }
  if (p._profileMode === 'own-down' && req.method() === 'GET' && call.url.includes('/rest/v1/profiles')) {
    send(500, { message: 'db down' });
    return;
  }
  if (call.url.includes('/rest/v1/rpc/public_leaderboard')) {
    let limit = 5;
    try { limit = JSON.parse(call.body || '{}').p_limit || 5; } catch (e) { limit = 5; }
    limit = Math.max(1, Math.min(20, Number(limit) || 5));
    const effort = p._profiles.some(r => r.effort_points != null);
    const rows = p._profiles.filter(r => r.is_public).slice().sort((a, b) => (
      (effort ? ((Number(b.effort_points) || 0) - (Number(a.effort_points) || 0)) : (b.skills_completed - a.skills_completed))
      || (b.skills_completed - a.skills_completed)
      || String(a.created_at).localeCompare(String(b.created_at))
      || a.username.localeCompare(b.username)
    )).slice(0, limit).map(r => {
      const out = {
        username: r.username,
        skills_completed: r.skills_completed,
        joined_at: r.created_at
      };
      if (effort) out.effort_points = Number(r.effort_points) || 0;
      return out;
    });
    send(200, rows);
    return;
  }
  if (call.url.includes('/rest/v1/rpc/profile_lookup')) {
    const reply = () => {
      let name = '';
      try { name = String(JSON.parse(call.body || '{}').p_username || '').toLowerCase(); } catch (e) { name = ''; }
      const row = p._profiles.find(r => r.username === name);
      if (!row) send(200, { status: 'missing' });
      else if (!row.is_public) send(200, { status: 'private' });
      else send(200, {
        status: 'public',
        username: row.username,
        bio: row.bio,
        joined_at: row.created_at,
        skills_completed: row.skills_completed
      });
    };
    if (p._holdProfileLookup) {
      p._heldProfileLookups = p._heldProfileLookups || [];
      p._heldProfileLookups.push(reply);
      return;
    }
    reply();
    return;
  }
  if (req.method() === 'GET') {
    const reply = () => {
      const id = (new URL(call.url).searchParams.get('user_id') || '').replace(/^eq\./, '');
      send(200, p._profiles.filter(r => r.user_id === id).map(r => ({
        username: r.username,
        bio: r.bio,
        is_public: r.is_public,
        created_at: r.created_at
      })));
    };
    if (p._holdOwnProfile && call.url.includes('/rest/v1/profiles')) {
      p._heldOwnProfiles = p._heldOwnProfiles || [];
      p._heldOwnProfiles.push(reply);
      return;
    }
    reply();
    return;
  }
  if (req.method() === 'POST') {
    let body = {};
    try { body = JSON.parse(call.body || '{}'); } catch (e) { body = {}; }
    const clash = p._profiles.some(r => r.username === body.username && r.user_id !== body.user_id);
    if (clash) {
      send(409, { code: '23505', message: 'duplicate key value violates unique constraint "profiles_username_key"' });
      return;
    }
    let row = p._profiles.find(r => r.user_id === body.user_id);
    if (!row) {
      row = {
        user_id: body.user_id,
        username: body.username,
        bio: body.bio || '',
        is_public: body.is_public === true,
        created_at: '2024-06-01T00:00:00.000Z',
        skills_completed: 0
      };
      p._profiles.push(row);
    } else {
      row.username = body.username;
      row.bio = body.bio || '';
      if (Object.prototype.hasOwnProperty.call(body, 'is_public')) row.is_public = body.is_public === true;
    }
    send(201, [row]);
    return;
  }
  send(405, { message: 'method not allowed' });
}

function guardRequest(req) {
  const respond = req.respond.bind(req);
  const cont = req.continue.bind(req);
  const abort = req.abort.bind(req);
  const guard = (value) => Promise.resolve(value).catch(err => {
    errs.push('net ' + (err && err.message ? err.message : err));
    return abort().catch(() => {});
  });
  req.respond = (args) => {
    try { return guard(respond(args)); }
    catch (err) {
      errs.push('net ' + err.message);
      return abort().catch(() => {});
    }
  };
  req.continue = (args) => {
    try { return guard(cont(args)); }
    catch (err) {
      errs.push('net ' + err.message);
      return abort().catch(() => {});
    }
  };
}

function jsonResponse(req, body) {
  const payload = Buffer.isBuffer(body) ? body : (typeof body === 'string' ? body : JSON.stringify(body));
  return req.respond({ status: 200, contentType: 'application/json', body: payload });
}

function serveFixture(req, p) {
  const url = req.url().split('?')[0];
  if (/\/manifest\.json$/.test(url)) return jsonResponse(req, FIXTURE_MANIFEST_TEXT);
  if (/\/skills(?:\.[0-9a-fA-F]+)?\.json$/.test(url)) {
    const data = JSON.parse(FIXTURE_SKILLS_TEXT);
    if (p._videoPatch) {
      for (const skill of data.skills || []) {
        if (Object.prototype.hasOwnProperty.call(p._videoPatch, skill.id)) skill.video = p._videoPatch[skill.id];
      }
    }
    if (p._unplayable && p._unplayable.length) {
      const drop = new Set(p._unplayable);
      const banks = data.banks || {};
      drop.forEach(id => {
        const meta = banks[id];
        if (meta && meta.rounds) meta.rounds[1] = 0;
      });
    }
    return jsonResponse(req, data);
  }
  if (/\/collections(?:\.[0-9a-fA-F]+)?\.json$/.test(url)) return jsonResponse(req, FIXTURE_COLLECTIONS_TEXT);
  const bank = url.match(/\/banks\/([^/]+)$/);
  if (bank) {
    const file = path.join(FIXTURE, 'banks', bank[1]);
    if (!fs.existsSync(file)) return req.respond({ status: 404, contentType: 'application/json', body: '{}' });
    return jsonResponse(req, fs.readFileSync(file));
  }
  const exp = url.match(/\/explainers\/([^/]+)$/);
  if (exp) {
    const file = path.join(FIXTURE, 'explainers', exp[1]);
    if (!fs.existsSync(file)) return req.respond({ status: 404, contentType: 'application/json', body: '{}' });
    if (p && p._explainerPatch) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const id = data.id || String(exp[1]).replace(/\.json$/, '');
      if (Object.prototype.hasOwnProperty.call(p._explainerPatch, id)) {
        const patch = p._explainerPatch[id];
        if (patch && typeof patch === 'object') {
          Object.keys(patch).forEach(key => {
            if (patch[key] === undefined) delete data[key];
            else data[key] = patch[key];
          });
        }
      }
      return jsonResponse(req, data);
    }
    return jsonResponse(req, fs.readFileSync(file));
  }
  return false;
}

function routeRequest(req, p, opts) {
  guardRequest(req);
  p._feedbackPosts = p._feedbackPosts || [];
  p._profileCalls = p._profileCalls || [];
  p._profiles = p._profiles || [];
  if (!p._profileMode) p._profileMode = 'missing';
  if (!p._feedbackMode) p._feedbackMode = 'ok';
  try {
    const url = req.url();
    if (opts && opts.failGinkgo && /(?:ginkgo-[^/?#]+\.js|tree-shape\.json)/.test(url)) {
      req.respond({ status: 404, contentType: 'text/plain', body: 'missing' });
      return;
    }
    if (opts && opts.failGinkgoFile && url.indexOf(opts.failGinkgoFile) !== -1) {
      req.respond({ status: 404, contentType: 'text/plain', body: 'missing' });
      return;
    }
    if (opts && opts.failLeaflet && /vendor\/leaflet\/leaflet\.(?:js|css)/.test(url)) {
      req.respond({ status: 404, contentType: 'text/plain', body: 'missing' });
      return;
    }
    if (opts && opts.failLeafletCssOnce && /vendor\/leaflet\/leaflet\.css/.test(url) && !p._leafletCssFailed) {
      p._leafletCssFailed = true;
      req.respond({ status: 404, contentType: 'text/plain', body: 'missing' });
      return;
    }
    if (!(opts && opts.realTree)) {
      const served = serveFixture(req, p);
      if (served !== false) return;
    } else if (p._videoPatch && /\/skills\.[0-9a-fA-F]+\.json(?:\?.*)?$/.test(url)) {
      patchSkillVideo(req, p);
      return;
    }
    if (url.includes('i.ytimg.com')) {
      req.respond({ status: 200, contentType: 'image/png', body: TINY_PNG });
      return;
    }
    if (/youtube(?:-nocookie)?\.com\/embed\//.test(url)) {
      req.respond({ status: 200, contentType: 'text/html', body: '<!doctype html><title>embed</title>' });
      return;
    }
    if (handleMeasure(req, p)) return;
    if (url.includes('/rest/v1/tutor_agent_code')) {
      respondAgentCode(req, p);
      return;
    }
    if (isProfileRequest(url)) {
      respondProfile(req, p);
      return;
    }
    if (url.includes('/rest/v1/feedback')) {
      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer, accept',
        'Access-Control-Max-Age': '600'
      };
      if (req.method() === 'OPTIONS') {
        req.respond({ status: 204, headers: cors, body: '' });
        return;
      }
      p._feedbackPosts.push({
        method: req.method(),
        url,
        body: req.postData(),
        headers: req.headers()
      });
      if (p._feedbackMode === 'missing') {
        req.respond({
          status: 404,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.feedback' in the schema cache" })
        });
        return;
      }
      if (p._feedbackMode === 'down') {
        req.respond({ status: 500, contentType: 'application/json', headers: cors, body: JSON.stringify({ message: 'db down' }) });
        return;
      }
      req.respond({ status: 201, contentType: 'application/json', headers: cors, body: '' });
      return;
    }
    if (url.includes('supabase.min.js')) {
      req.respond({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.supabase = { createClient: () => window.__supabaseMock };'
      });
      return;
    }
    if (/supabase\.co/.test(url)) {
      req.respond({
        status: req.method() === 'OPTIONS' ? 204 : 404,
        headers: MEASURE_CORS,
        body: '{}'
      });
      return;
    }
    // python http.server does not apply public/serve.json. The profile shell is the skilltree page.
    const docPath = (() => { try { return new URL(url).pathname; } catch (e) { return ''; } })();
    if (req.resourceType() === 'document' && /^\/(?:skilltree\/)?profile(?:\/[^/]*)?\/?$/.test(docPath)) {
      req.respond({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: fs.readFileSync(path.join(__dirname, '..', 'index.html'))
      });
      return;
    }
    req.continue();
  } catch (err) {
    errs.push('route ' + err.message);
    req.abort().catch(() => {});
  }
}

/**
/** Build the Skill Tree URL for newPage. opts.query is the raw query, with or without '?'. */
function pageUrl(opts) {
  const raw = opts && opts.query ? String(opts.query).replace(/^\?/, '') : '';
  return raw ? BASE_URL + '?' + raw : BASE_URL;
}

/**
 * Open one page on the shared browser.
 * seed is written to skilltree.progress.v1 before the load. opts.ui is skilltree.ui.v1.
 * opts.query is appended to BASE_URL. opts.failGinkgo
 * aborts Ginkgo scripts and tree-shape.json so the default view can fall back to Grid.
 * opts.failGinkgoFile aborts one matching Ginkgo URL and leaves the rest alone.
 * opts.failLeaflet aborts vendored Leaflet JS and CSS so Settings can fall back to SVG.
 * opts.failLeafletCssOnce aborts the first Leaflet CSS request so a later open can retry.
 * Skills, collections, banks, and explainers are answered from tests/fixture/
 * unless opts.realTree is set, in which case those requests fall through to the
 * live server. The fixture is the small frozen bank; a check that needs the live
 * tree passes realTree. The first-visit tour is skipped unless opts.showTour is set.
 * The browser context is returned on p._ctx.
 */
async function newPage(seed, opts = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport(opts.viewport || { width: 1280, height: 800 });
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()) });
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  if (opts.noStorage) await p.evaluateOnNewDocument(() => { Storage.prototype.setItem = function() { throw new DOMException('denied', 'SecurityError') } });
  if (opts.dnt) {
    await p.evaluateOnNewDocument(() => {
      const get = () => '1';
      try { Object.defineProperty(Navigator.prototype, 'doNotTrack', { configurable: true, get }); } catch (e) { }
      try { Object.defineProperty(navigator, 'doNotTrack', { configurable: true, get }); } catch (e) { }
      try { Object.defineProperty(window, 'doNotTrack', { configurable: true, get }); } catch (e) { }
    });
  }
  
  p._feedbackPosts = [];
  p._feedbackMode = opts.feedbackMode || 'ok';
  p._eventPosts = [];
  p._flagPosts = [];
  p._dashboardPosts = [];
  p._tutorPosts = [];
  p._tutorHeld = [];
  p._tutorBody = opts.tutorBody || null;
  p._tutorMode = opts.tutorMode || null;
  p._tutorHold = opts.tutorHold || null;
  p._eventsMode = opts.eventsMode || 'ok';
  p._eventsFailLeft = opts.eventsFail || 0;
  p._flagsMode = opts.flagsMode || 'ok';
  p._dashboardBody = opts.dashboardBody || null;
  p._profileMode = opts.profileMode || 'missing';
  p._profiles = (opts.profiles || []).map(row => Object.assign({}, row));
  p._profileCalls = [];
  p._agentCodeCalls = [];
  p._agentCodes = [];
  p._videoPatch = opts.videoPatch || null;
  p._explainerPatch = opts.explainerPatch || null;
  p._unplayable = Array.isArray(opts.unplayable) ? opts.unplayable : null;
  await p.setRequestInterception(true);
  p.on('request', req => routeRequest(req, p, opts));
  
  await p.evaluateOnNewDocument((session) => {
    window.__oauthCalls = [];
    window.__supabaseMock = {
      auth: {
        getSession: async () => {
          if (window.__holdSession) {
            window.__sessionHeld = true;
            await window.__holdSession;
          }
          return { data: { session } };
        },
        signInWithOtp: async () => ({ error: null }),
        signInWithOAuth: async (opts) => { window.__oauthCalls.push(opts); return { error: null }; },
        signOut: async () => ({}),
        onAuthStateChange: (cb) => {
          window.__authListeners = window.__authListeners || [];
          if (typeof cb === 'function') window.__authListeners.push(cb);
          return { data: { subscription: { unsubscribe: () => {} } } };
        }
      },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        upsert: async () => ({ error: null })
      })
    };
  }, opts.session || null);

  if (opts.session && !opts.noStorage) {
    await p.evaluateOnNewDocument((session) => {
      try {
        localStorage.setItem('sb-test-auth-token', JSON.stringify({
          access_token: session && session.access_token,
          token_type: 'bearer',
          user: session && session.user
        }));
      } catch (e) { }
    }, opts.session);
  }

  if (!opts.showTour) {
    await p.evaluateOnNewDocument(() => { window.__skillgroveSkipTour = true; });
  }
  if (!opts.virtual) {
    await p.evaluateOnNewDocument(() => { window.__skillgroveMountAll = true; });
  }
  if (opts.quizEarly) {
    await p.evaluateOnNewDocument(() => {
      const arm = () => { if (document.body) document.body.classList.add('quiz-open'); };
      if (document.body) arm();
      else document.addEventListener('DOMContentLoaded', arm);
    });
  }
  
  const startUrl = pageUrl(opts);
  // Seed before the first document so a progress or UI fixture does not need a
  // second navigation. evaluateOnNewDocument runs before page scripts.
  if ((seed || opts.ui) && !opts.noStorage) {
    await p.evaluateOnNewDocument((key, seedVal, uiVal) => {
      try {
        // Write only when the key is empty so a later reload keeps mutations
        // the test saved, matching the old two-navigation seed path.
        if (seedVal && localStorage.getItem(key) == null) localStorage.setItem(key, JSON.stringify(seedVal));
        if (uiVal && localStorage.getItem('skilltree.ui.v1') == null) {
          localStorage.setItem('skilltree.ui.v1', JSON.stringify(uiVal));
        }
      } catch (e) { }
    }, KEY, seed || null, opts.ui || null);
  }

  await gotoReady(p, startUrl, opts);
  p._ctx = ctx;
  return p;
}

function decodePNG(buf) {
  buf = Buffer.from(buf);
  let p = 8, width = 0, height = 0, colorType = 6;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p); p += 4;
    const type = buf.toString('ascii', p, p + 4); p += 4;
    const data = buf.subarray(p, p + len); p += len + 4;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); colorType = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const out = Buffer.alloc(width * height * 4);
  let s = 0, d = 0;
  let prev = Buffer.alloc(width * bpp);
  const paeth = (a, b, c) => {
    const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[s++];
    const row = Buffer.from(raw.subarray(s, s + width * bpp));
    s += width * bpp;
    for (let i = 0; i < row.length; i++) {
      const left = i >= bpp ? row[i - bpp] : 0;
      const up = prev[i];
      const ul = i >= bpp ? prev[i - bpp] : 0;
      if (filter === 1) row[i] = (row[i] + left) & 255;
      else if (filter === 2) row[i] = (row[i] + up) & 255;
      else if (filter === 3) row[i] = (row[i] + ((left + up) >> 1)) & 255;
      else if (filter === 4) row[i] = (row[i] + paeth(left, up, ul)) & 255;
    }
    prev = row;
    if (bpp === 4) { row.copy(out, d); d += row.length; }
    else for (let i = 0; i < width; i++) { out[d++] = row[i * 3]; out[d++] = row[i * 3 + 1]; out[d++] = row[i * 3 + 2]; out[d++] = 255; }
  }
  return { width, height, data: out };
}

function pixelDiffCount(a, b) {
  const A = decodePNG(a), B = decodePNG(b);
  assert.strictEqual(A.width, B.width);
  assert.strictEqual(A.height, B.height);
  let n = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 12) n++;
  }
  return { n, pixels: A.width * A.height };
}

const store = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const T = (skills) => ({ version: 1, skills });
const now = Date.now(), DAY = 86400000;

function patchSkillVideo(req, p) {
  fetch(req.url()).then(async res => {
    const data = await res.json();
    for (const skill of data.skills || []) {
      if (Object.prototype.hasOwnProperty.call(p._videoPatch, skill.id)) skill.video = p._videoPatch[skill.id];
    }
    await req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  }).catch(err => {
    errs.push('video patch ' + err);
    try { req.continue(); } catch (e) { }
  });
}

function videoGate(sample) {
  const args = sample === undefined ? [VIDEO_GATE] : [VIDEO_GATE, '--sample', JSON.stringify(sample)];
  const run = spawnSync('python3', args, { cwd: REPO, encoding: 'utf8' });
  return { code: run.status, out: ((run.stdout || '') + (run.stderr || '')).trim() };
}

async function showAll(p) {
  await p.evaluate(() => document.getElementById('scopeAll').click());
  await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.collections.scope() == null, { timeout: 10000 });
}

async function openSkill(p, id) {
  await closeTreeScope(p);
  const ginkgo = await p.evaluate(() => document.documentElement.dataset.ui === 'ginkgo');
  if (ginkgo) {
    await p.evaluate(skillId => {
      const app = globalThis.SkillgroveApp;
      if (!app || typeof app.selectSkill !== 'function') throw new Error('no selectSkill for ' + skillId);
      app.selectSkill(skillId, true);
    }, id);
    await waitForSkillPanel(p, id);
    return;
  }
  const found = await p.evaluate(id => {
    const app = globalThis.SkillgroveApp;
    if (app && typeof app.ensureGridSkill === 'function') app.ensureGridSkill(id);
    return !!document.querySelector('#gridView .tile[data-id="' + id + '"]');
  }, id);
  if (!found) {
    await p.evaluate(() => {
      const grid = document.getElementById('vGrid');
      if (grid) grid.click();
    });
    await p.waitForFunction(() => {
      const grid = document.getElementById('gridView');
      return !!(grid && grid.hidden === false);
    }, { timeout: 10000 });
  }
  await p.evaluate(id => {
    const app = globalThis.SkillgroveApp;
    if (app && typeof app.ensureGridSkill === 'function') app.ensureGridSkill(id);
    const tile = document.querySelector('#gridView .tile[data-id="' + id + '"]');
    if (!tile) throw new Error('no tile for ' + id);
    tile.click();
  }, id);
  await waitForSkillPanel(p, id);
}

/**
 * Wait until the skill panel is open for skillId.
 * Inputs: page and skill id. Result: undefined.
 */
async function waitForSkillPanel(p, id) {
  const skill = SKJ.find(row => row.id === id);
  const title = skill ? skill.name : '';
  await p.waitForFunction((skillId, skillTitle) => {
    const panel = document.getElementById('panel');
    const heading = document.getElementById('panelTitle');
    if (!panel || !panel.classList.contains('open') || !heading) return false;
    if (skillTitle && heading.textContent !== skillTitle) return false;
    if (!skillTitle && !heading.textContent) return false;
    // The panel slides in from off-screen. Wait until it is painted in the
    // viewport so a following click is not rejected as unclickable.
    const box = panel.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    if (box.right <= 8 || box.left >= window.innerWidth - 8) return false;
    return true;
  }, { timeout: 10000 }, id, title);
  const start = await p.$('#startBtn');
  if (!start) return;
  await p.waitForFunction(() => {
    const el = document.getElementById('startBtn');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) return false;
    const top = document.elementFromPoint(cx, cy);
    return !!(top && (top === el || el.contains(top)));
  }, { timeout: 10000 });
}

async function installAudioMock(p) {
  await p.evaluate(() => {
    const plays = [];
    window.__soundPlays = plays;
    window.__soundCursor = 0;
    function GainNode() {
      this._values = [];
      this.gain = {
        setValueAtTime: v => { this._values.push(v); },
        exponentialRampToValueAtTime: v => { this._values.push(v); }
      };
      this.connect = () => {};
    }
    function Osc() {
      this.type = 'sine';
      this._freq = 0;
      this._gain = null;
      this.frequency = { setValueAtTime: v => { this._freq = v; } };
      this.connect = gain => { this._gain = gain; };
      this.start = when => {
        const values = this._gain && this._gain._values || [];
        const peak = values.reduce((m, v) => v > 0.001 ? Math.max(m, v) : m, 0);
        plays.push({ kind: 'note', freq: this._freq, when: when, type: this.type, peak: peak });
      };
      this.stop = () => { this._stopped = true; };
    }
    function Ctx() {
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.state = 'running';
      this.destination = {};
      this.resume = () => Promise.resolve();
      this.createGain = () => new GainNode();
      this.createDynamicsCompressor = () => ({
        threshold: { value: -24 },
        knee: { value: 30 },
        ratio: { value: 12 },
        attack: { value: 0.003 },
        release: { value: 0.25 },
        connect: () => {}
      });
      this.createOscillator = () => new Osc();
      this.createBuffer = () => ({});
      this.createBufferSource = () => ({
        connect: () => {},
        start: () => { plays.push({ kind: 'silent' }); },
        stop: () => {}
      });
      this.close = () => { this.state = 'closed'; return Promise.resolve(); };
      window.__audioMock = this;
      plays.push({ kind: 'context' });
    }
    window.AudioContext = Ctx;
    window.webkitAudioContext = Ctx;
  });
}

function takeSoundNotes(p) {
  return p.evaluate(() => {
    const all = window.__soundPlays || [];
    const i = window.__soundCursor || 0;
    window.__soundCursor = all.length;
    return all.slice(i);
  });
}

function noteBursts(notes) {
  return notes.filter(n => n.kind === 'note');
}

async function fillSymbolicAnswer(p, value) {
  const kind = await p.evaluate(() => {
    const host = document.getElementById('exprIn');
    if (!host) return 'missing';
    if (host.tagName === 'INPUT' || host.tagName === 'TEXTAREA') return 'input';
    if (host.querySelector('input')) return 'fallback';
    return 'mq';
  });
  if (kind === 'input') {
    await p.click('#exprIn', { clickCount: 3 });
    await p.type('#exprIn', value);
    return;
  }
  await p.evaluate((text) => {
    const host = document.getElementById('exprIn');
    const field = host && host._formulaField;
    if (field && typeof field.latex === 'function') field.latex(text);
  }, value);
}

async function answerQuiz(p, skill, pattern, hooks) {
  const n = await p.evaluate(() => document.querySelectorAll('.prog i').length);
  for (let i = 0; i < n; i++) {
    const prompt = await p.$eval('#qPrompt', e => e.dataset.qid);
    const q = BANK[skill].find(q => q.id === prompt);
    assert(q, 'question not found in bank: ' + prompt.slice(0, 50));
    const ok = pattern[i];
    if (q.type === 'mc') {
      const idx = await p.evaluate((t, ok) => {
        const bs = [...document.querySelectorAll('.opt')];
        const k = bs.findIndex(b => (+b.dataset.o === t) === ok);
        return k;
      }, q.correct_index, ok);
      assert(idx >= 0);
      const opts = await p.$$('.opt');
      await opts[idx].click();
    } else if (q.type === 'numeric') {
      const val = ok ? String(q.answer) : String(q.answer * 3 + 7);
      await p.type('#numIn', val);
      await p.click('#checkBtn');
    } else if (q.type === 'symbolic') {
      await fillSymbolicAnswer(p, ok ? q.answer : '0');
      await p.click('#checkBtn');
    } else if (q.type === 'order') {
      if (ok) {
        for (let target = 0; target < q.steps.length; target++) {
          const plain = q.steps[target].replace(/\\\([\s\S]*?\\\)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
          let guard = 0;
          for (;;) {
            const found = await p.evaluate(prefix => {
              const rows = [...document.querySelectorAll('.ordrow')];
              return rows.findIndex(row => (row.querySelector('.tx').textContent || '').includes(prefix));
            }, plain.slice(0, 18));
            assert(found >= 0, 'order step not on screen: ' + q.id);
            if (found <= target) break;
            const up = (await p.$$('.ordrow'))[found].$('button[aria-label="Move step up"]');
            await (await up).click();
            await sleep(20);
            assert(++guard < 12, 'order sort did not settle ' + q.id);
          }
        }
      }
      await p.click('#checkBtn');
    } else if (q.type === 'error') {
      const step = ok ? q.flaw_index : (q.flaw_index === 0 ? 1 : 0);
      await (await p.$$('#quiz .qcard > .opts .opt'))[step].click();
      if (q.reasons && q.reasons.length) {
        const reason = ok ? q.correct_reason : (q.correct_reason === 0 ? 1 : 0);
        const buttons = await p.$$('#quiz .qcard .opts');
        await (await buttons[1].$$('.opt'))[reason].click();
        await p.click('#checkBtn');
      }
    } else if (q.type === 'multi') {
      const want = new Set(ok ? q.correct_indices : [q.correct_indices[0] === 0 ? 1 : 0]);
      const buttons = await p.$$('#quiz .opts .opt');
      for (let i = 0; i < buttons.length; i++) {
        const orig = await buttons[i].evaluate(b => Number(b.dataset.o));
        if (want.has(orig)) await buttons[i].click();
      }
      await p.click('#checkBtn');
    } else {
      throw new Error('answerQuiz has no driver for ' + q.type + ' (' + q.id + ')');
    }
    await p.waitForSelector('#feedback', { timeout: 10000 });
    const fbOk = await p.$eval('#feedback', e => e.classList.contains('ok'));
    assert.strictEqual(fbOk, ok, 'feedback mismatch ' + q.id);
    if (hooks && hooks.afterGrade) await hooks.afterGrade(i);
    await p.click('#nextBtn');
    const last = i === n - 1;
    await p.waitForFunction((prev, done) => {
      if (done) return !!(document.getElementById('score') || document.getElementById('newTier'));
      const promptEl = document.getElementById('qPrompt');
      return !!(promptEl && promptEl.dataset.qid && promptEl.dataset.qid !== prev);
    }, { timeout: 10000 }, prompt, last);
    if (hooks && hooks.afterNext) await hooks.afterNext(i);
  }
}

async function flushMeasure(p) {
  await p.evaluate(() => window.SkillgroveTelemetry && window.SkillgroveTelemetry.flush());
}
function eventRows(p) {
  const rows = [];
  for (const post of p._eventPosts) {
    if (!post.body) continue;
    const parsed = JSON.parse(post.body);
    if (Array.isArray(parsed)) rows.push(...parsed);
    else rows.push(parsed);
  }
  return rows;
}

async function openOwnProfile(p) {
  await p.click('#btnProfile');
  const deadline = Date.now() + 30000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      ready = await p.evaluate(() => {
        const page = document.getElementById('profilePage');
        const editor = document.getElementById('profileEditor');
        return !!(page && page.hidden === false && editor && editor.hidden === false);
      });
      if (ready) break;
    } catch (e) { /* a full navigation drops the context until the next document */ }
    await sleep(30);
  }
  if (!ready) throw new Error('profile editor did not open');
  await waitForAppReady(p);
}

const TEST_TIMEOUT_MS = (function () {
  const raw = Number(process.env.SKILLTREE_TEST_TIMEOUT_MS);
  return raw > 0 ? raw : 60000;
})();

/**
 * Close every Puppeteer context except the default one. A timed-out test
 * may still hold a page; closing the contexts lets the next test open a
 * fresh page instead of inheriting Connection closed failures.
 */
async function closeExtraContexts() {
  if (!browser || typeof browser.browserContexts !== 'function') return;
  const contexts = browser.browserContexts();
  for (const context of contexts) {
    if (context === browser.defaultBrowserContext()) continue;
    try { await context.close(); } catch (e) { /* the hung page may already be gone */ }
  }
}

/**
 * Run one named test. SKILLTREE_GREP is a case-insensitive regex; a name that
 * does not match is skipped and does not change the pass count. A throw, a
 * timeout, or a new console or page error records a failure under the same
 * name. A timeout also closes leftover browser contexts.
 */
async function test(name, fn) {
  const only = process.env.SKILLTREE_GREP;
  if (only && !new RegExp(only, 'i').test(name)) return;
  const before = errs.length;
  const started = Date.now();
  let timer = 0;
  try {
    await Promise.race([
      Promise.resolve().then(fn),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('timed out after ' + TEST_TIMEOUT_MS + ' ms'));
        }, TEST_TIMEOUT_MS);
      })
    ]);
    results.push(['PASS', name, Date.now() - started]);
  } catch (e) {
    const detail = (e.message || e).toString().split('\n')[0];
    results.push(['FAIL', name + ' :: ' + detail, Date.now() - started]);
    console.error(e.stack || detail);
    if (detail.indexOf('timed out after ') === 0) {
      console.error(name + ' :: ' + detail);
      await closeExtraContexts();
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
  const newErrs = errs.slice(before).filter(e => 
    !e.includes('favicon') && 
    !e.includes('404') &&
    !e.includes('net::ERR_FAILED') && 
    !e.includes('blob:fake') &&
    !e.includes('status of 400') &&
    !e.includes('status of 401') &&
    !e.includes('status of 403') &&
    !e.includes('status of 409') &&
    !e.includes('status of 422') &&
    !e.includes('status of 429') &&
    !e.includes('status of 500')
  );
  if (newErrs.length > 0) results.push(['FAIL', name + ' :: console errors ' + newErrs.join(' | '), Date.now() - started]);
}

/**
 * Check the analytics migrations, then make the shots and artifacts directories.
 * Runs before any named test and before Chrome. Throws if the admin check,
 * the distractor fix, or row-level security is missing. Inputs: none.
 * Result: undefined; the migration files are the input.
 */
function preflight() {
  const analyticsSql = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'skilltree', 'supabase', 'migrations', '20261112160000_analytics.sql'), 'utf8');
  const distractorSql = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'skilltree', 'supabase', 'migrations', '20261113180000_distractor_alert.sql'), 'utf8');
  assert(analyticsSql.includes('function public.is_skillgrove_admin()'), 'reusable admin check');
  assert(/create or replace function public\.analytics_dashboard\(\)/.test(distractorSql), 'distractor fix replaces the dashboard');
  assert(distractorSql.includes('choice_ambiguous'), 'mixed error-step choices are detected');
  assert(distractorSql.includes('s.key_picks > 0'), 'a distractor alert needs a real key');
  assert(distractorSql.includes('not s.choice_ambiguous'), 'a mixed choice does not raise a distractor alert');
  assert(!/service_role/i.test(distractorSql), 'the migration has no service-role secret');
  assert(/enable row level security/i.test(analyticsSql), 'analytics tables enable rls');
  assert(!/create table[^;]*\bprofiles\b/i.test(analyticsSql), 'analytics migration does not create profiles');
  assert(analyticsSql.includes('analytics_events') && analyticsSql.includes('analytics_flags'));
  try { fs.mkdirSync('/opt/cursor/artifacts', { recursive: true }); } catch (e) { }

  if (!fs.existsSync(SHOTS_DIR)) fs.mkdirSync(SHOTS_DIR, { recursive: true });
}

/**
 * Launch the shared Chrome. newPage opens a browser context on it.
 * Call once, after the video-gate tests and before any page test.
 * Result: the Puppeteer browser, also stored for newPage.
 */
async function launchBrowser() {
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  return browser;
}

/**
 * Close Chrome, print the PASS/FAIL list and the per-test timings, and exit.
 * Exit 0 when every recorded test passed (including when none ran). Exit 1
 * when any test failed. A skip from SKILLTREE_GREP is not a failure.
 */
async function finish() {
  if (browser) await browser.close();

  console.log('\n=== Test Results ===\n');
  let passed = 0, failed = 0;
  for (const [status, name] of results) {
    console.log(`${status === 'PASS' ? '✓' : '✗'} ${name}`);
    if (status === 'PASS') passed++;
    else failed++;
  }
  console.log(`\n${passed} passed, ${failed} failed\n`);
  console.log('=== Per-test timing (slowest first) ===\n');
  const timing = results.map(([status, name, ms]) => ({ status, name: name.split(' :: ')[0], ms: ms || 0 }));
  timing.sort((a, b) => b.ms - a.ms);
  for (const row of timing) {
    console.log(String(row.ms).padStart(6) + ' ms  ' + row.status + '  ' + row.name);
  }
  const totalMs = timing.reduce((sum, row) => sum + row.ms, 0);
  console.log('\n' + timing.length + ' rows, ' + (totalMs / 1000).toFixed(1) + ' s summed\n');

  process.exit(failed > 0 ? 1 : 0);
}

const ctx = {
  get browser() { return browser; },
  puppeteer,
  fs,
  path,
  assert,
  zlib,
  BASE_URL,
  REPO,
  VIDEO_GATE,
  TINY_PNG,
  SHOTS_DIR,
  FIXTURE,
  FIXTURE_SKILLS_TEXT,
  FIXTURE_COLLECTIONS_TEXT,
  FIXTURE_MANIFEST_TEXT,
  BANK_DIR,
  BANK,
  KEY,
  SKJ,
  COLLECTIONS,
  NSKILL,
  NPLAY,
  NSOON,
  EDGES,
  ROOTS,
  CHAPTERS,
  GRID,
  NBOX,
  NCHAPTER,
  NCOURSE,
  NTEXTBOOK,
  NBLOB,
  results,
  errs,
  sleep,
  waitForAppReady,
  gotoReady,
  reloadReady,
  clickReady,
  openTreeScope,
  closeTreeScope,
  expandScopeCourse,
  showGrouped,
  showTree,
  allowComingSoon,
  pickBoxes,
  openGrid,
  gridFocusState,
  assertPartialGrid,
  panTo,
  MEASURE_CORS,
  tutorRangeKey,
  respondTutorUsage,
  handleMeasure,
  profileCors,
  respondAgentCode,
  isProfileRequest,
  respondProfile,
  guardRequest,
  jsonResponse,
  serveFixture,
  routeRequest,
  newPage,
  decodePNG,
  pixelDiffCount,
  store,
  T,
  now,
  DAY,
  patchSkillVideo,
  videoGate,
  showAll,
  openSkill,
  installAudioMock,
  takeSoundNotes,
  noteBursts,
  answerQuiz,
  fillSymbolicAnswer,
  flushMeasure,
  eventRows,
  openOwnProfile,
  test,
};

module.exports = { ctx, preflight, launchBrowser, finish };
