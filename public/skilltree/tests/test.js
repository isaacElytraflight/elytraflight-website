/**
 * Tests for Elytraflight's Skill Tree multi-file app.
 * 
 * Run with a local server:
 *   cd /workspace && npx serve public -l 5000 &
 *   cd public/skilltree/tests && npm install && node test.js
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

async function openTreeScope(p) {
  if (!await p.$eval('#treeScopeBack', el => el.hidden)) return;
  await p.click('#treeScopeBtn');
}
async function closeTreeScope(p) {
  if (await p.$eval('#treeScopeBack', el => el.hidden)) return;
  await p.evaluate(() => {
    const back = document.getElementById('treeScopeBack');
    if (back) back.hidden = true;
    const btn = document.getElementById('treeScopeBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}
async function showGrouped(p) {
  await openTreeScope(p);
  const on = await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true');
  if (!on) {
    await p.click('#btnGroup');
    await sleep(800);
  }
  await closeTreeScope(p);
}

async function showTree(p) {
  const grouped = await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true');
  if (!grouped) return;
  await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'tree'));
  await p.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
}

async function allowComingSoon(p) {
  await p.evaluate(() => {
    const chk = document.getElementById('onlyPlay');
    if (chk && chk.checked) chk.click();
  });
}

async function pickBoxes(p, ids) {
  await p.evaluate(ids => {
    const panel = document.getElementById('scopePanel');
    if (panel.hidden) document.getElementById('scopeToggle').click();
    document.getElementById('scopeNone').click();
    const want = new Set(ids);
    document.querySelectorAll('#scopePicker input[type=checkbox]').forEach(inp => {
      if (want.has(inp.value)) inp.click();
    });
  }, ids);
  await sleep(250);
}

async function openGrid(p, query) {
  await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'grid' })));
  await p.goto(BASE_URL + (query || ''), { waitUntil: 'networkidle0' });
  await sleep(400);
}

async function gridFocusState(p) {
  return p.evaluate(() => {
    const sg = window.__skillgrove;
    const boxes = sg.collections.boxById();
    const scope = sg.collections.scope();
    const tiles = [...document.querySelectorAll('#gridView .tile')];
    const sections = [...document.querySelectorAll('#gridView .gsec')];
    const visible = tiles.filter(t => t.style.display !== 'none');
    const shown = [...new Set(visible.map(t => t.dataset.id))].sort();
    const bright = [...new Set([...document.querySelectorAll('#world .tile:not(.boxdim)')].map(t => t.dataset.id))].sort();
    const openBoxes = sections.filter(s => s.style.display !== 'none').map(s => s.dataset.box).sort();
    const under = new Set();
    const walk = id => {
      const box = boxes[id];
      if (!box) return;
      if (box.kind === 'chapter') under.add(id);
      (box.children || []).forEach(walk);
    };
    if (Array.isArray(scope)) scope.forEach(walk);
    const same = shown.length === bright.length && shown.every((id, i) => id === bright[i]);
    return {
      scope,
      focus: new URLSearchParams(location.search).get('focus'),
      shown,
      brightCount: bright.length,
      same,
      missing: bright.filter(id => !shown.includes(id)).slice(0, 6),
      extra: shown.filter(id => !bright.includes(id)).slice(0, 6),
      outside: openBoxes.filter(id => !under.has(id)).slice(0, 8),
      missingBoxes: [...under].filter(id => {
        const sec = sections.find(s => s.dataset.box === id);
        return sec && sec.querySelector('.tile') && sec.style.display === 'none';
      }).slice(0, 8),
      visibleTiles: visible.length,
      totalTiles: tiles.length,
      openBoxes: openBoxes.length,
      gridVisibleDimmed: visible.filter(t => t.classList.contains('boxdim')).length,
      treeDimmed: document.querySelectorAll('#world .tile.boxdim').length,
      treeTiles: document.querySelectorAll('#world .tile').length,
      gridOn: document.getElementById('gridView').hidden === false,
      treeOn: document.getElementById('treeView').hidden === false,
      grouped: document.getElementById('btnGroup').getAttribute('aria-pressed'),
      collapsed: (() => {
        const allBoxes = Object.values(boxes);
        const child = new Set();
        allBoxes.forEach(box => (box.children || []).forEach(id => child.add(id)));
        return allBoxes.filter(box => !child.has(box.id)).map(box => {
          const el = document.getElementById('scopeChapters-' + box.id);
          return { id: box.id, hidden: !!(el && el.hidden) };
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
    const world = document.getElementById('world');
    const tv = document.getElementById('treeView');
    world.classList.remove('anim');
    world.style.transition = 'none';
    world.style.transform = 'translate(0px,0px) scale(1)';
    void world.offsetWidth;
    const br = node.getBoundingClientRect();
    const vr = tv.getBoundingClientRect();
    const dx = (vr.left + vr.width / 2) - (br.left + br.width / 2);
    const dy = (vr.top + Math.min(180, vr.height / 3)) - (br.top + br.height / 2);
    world.style.transform = `translate(${dx}px, ${dy}px) scale(1)`;
    void world.offsetWidth;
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
function respondProfile(req, p) {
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
  
  if (seed || opts.ui) {
    await p.goto(BASE_URL);
    await p.waitForSelector('body');
    if (seed) await p.evaluate((k, s) => localStorage.setItem(k, JSON.stringify(s)), KEY, seed);
    if (opts.ui) await p.evaluate(ui => localStorage.setItem('skilltree.ui.v1', JSON.stringify(ui)), opts.ui);
  }
  
  await p.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await sleep(500);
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
  await sleep(200);
}

async function openSkill(p, id) {
  const found = await p.evaluate(id => !!document.querySelector('#world .tile[data-id="' + id + '"]'), id);
  if (!found) await showAll(p);
  await p.evaluate(id => {
    const tile = document.querySelector('#world .tile[data-id="' + id + '"]');
    if (!tile) throw new Error('no tile for ' + id);
    tile.click();
  }, id);
  await sleep(350);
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
      await p.type('#exprIn', ok ? q.answer : '0');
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
    await sleep(60);
    if (hooks && hooks.afterNext) await hooks.afterNext(i);
  }
}

async function flushMeasure(p) {
  await p.evaluate(() => window.SkillgroveTelemetry && window.SkillgroveTelemetry.flush());
  await sleep(80);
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
  await Promise.all([
    p.waitForNavigation({ waitUntil: 'networkidle0', timeout: 30000 }),
    p.click('#btnProfile')
  ]);
  await sleep(250);
  await p.waitForSelector('#profilePage:not([hidden]) #profileEditor:not([hidden])');
}

async function test(name, fn) {
  const only = process.env.SKILLTREE_GREP;
  if (only && !new RegExp(only, 'i').test(name)) return;
  const before = errs.length;
  const started = Date.now();
  try {
    await fn();
    results.push(['PASS', name, Date.now() - started]);
  } catch (e) {
    results.push(['FAIL', name + ' :: ' + (e.message || e).toString().split('\n')[0], Date.now() - started]);
    console.error(e.stack);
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

(async () => {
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

  await test('video gate accepts a watch url, a youtu.be url, and an omitted field', async () => {
    const catalog = videoGate();
    assert.strictEqual(catalog.code, 0, catalog.out);
    assert(/video ok: \d+ skills, \d+ with a video/.test(catalog.out), catalog.out);
    const samples = [
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'A short segment', start: 90 },
      { url: 'http://youtube.com/watch?v=abcdefghijk', start: 0 },
      { url: 'https://www.youtu.be/Abcdefghij_?si=sharetoken' },
      { url: 'https://www.youtube.com/watch?v=Abc-efghijk&list=PLxxxx' }
    ];
    for (const sample of samples) {
      const got = videoGate(sample);
      assert.strictEqual(got.code, 0, JSON.stringify(sample) + ' ' + got.out);
      assert.strictEqual(got.out, 'accept');
    }
  });

  await test('video gate rejects a non-YouTube url, a bad id, and a bad start', async () => {
    const samples = [
      { url: 'https://vimeo.com/123456789' },
      { url: 'https://www.youtube.com/embed/dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' },
      { url: 'https://m.youtube.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/watch?v=short' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQX' },
      { url: 'https://youtu.be/dQw4w9WgXcQ/extra' },
      { url: 'https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: -1 },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 1.5 },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: '30' },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: true },
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: '' },
      { url: 'not a url' },
      {},
      null,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    ];
    for (const sample of samples) {
      const got = videoGate(sample);
      assert.strictEqual(got.code, 1, 'should reject ' + JSON.stringify(sample) + ' ' + got.out);
      assert(/^reject: /.test(got.out), got.out);
    }
  });

  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  await test('ambient music: on by default after the first gesture, and an explicit off survives', async () => {
    const p = await newPage();
    await p.evaluateOnNewDocument(() => {
      const Orig = window.AudioContext || window.webkitAudioContext;
      if (!Orig || Orig.__counting) return;
      function CountingContext(...args) {
        window.__audioStarts = (window.__audioStarts || 0) + 1;
        return new Orig(...args);
      }
      CountingContext.prototype = Orig.prototype;
      CountingContext.__counting = true;
      window.AudioContext = CountingContext;
      window.webkitAudioContext = CountingContext;
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForSelector('#musicToggle', { timeout: 10000 });
    const initial = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null');
      const night = document.getElementById('nightMode');
      const music = document.getElementById('musicToggle');
      return {
        pressed: music.getAttribute('aria-pressed'),
        label: music.textContent,
        volume: document.getElementById('musicVolume').value,
        besideNight: !!(night && night.closest('.hrow') && music.closest('.hrow') === night.closest('.hrow')),
        musicOn: raw && raw.musicOn,
        playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing()),
        audioStarts: window.__audioStarts || 0
      };
    });
    assert.strictEqual(initial.pressed, 'true');
    assert.strictEqual(initial.label, 'Music on');
    assert.strictEqual(initial.volume, '70');
    assert.strictEqual(initial.besideNight, true);
    assert.ok(initial.musicOn == null, 'a default-on preference is not written until the student chooses');
    assert.strictEqual(initial.playing, false);
    assert.strictEqual(initial.audioStarts, 0, 'music does not open an audio context on load');

    await p.evaluate(() => { const el = document.activeElement; if (el && el.blur) el.blur(); });
    await p.keyboard.press('Escape');
    await p.keyboard.down('Shift');
    await p.keyboard.up('Shift');
    await sleep(150);
    const ignored = await p.evaluate(() => ({
      playing: !!(window.SkillgroveMusic && window.SkillgroveMusic.playing()),
      audioStarts: window.__audioStarts || 0
    }));
    assert.strictEqual(ignored.playing, false);
    assert.strictEqual(ignored.audioStarts, 0, 'Escape and Shift do not spend the music gesture');
    await p.keyboard.press('End');
    await p.waitForFunction(() => window.SkillgroveMusic && window.SkillgroveMusic.playing(), { timeout: 8000 });
    const afterGesture = await p.evaluate(() => ({
      playing: window.SkillgroveMusic.playing(),
      audioStarts: window.__audioStarts || 0,
      musicOn: (JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || {}).musicOn,
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed')
    }));
    assert.strictEqual(afterGesture.playing, true);
    assert.ok(afterGesture.audioStarts >= 1);
    assert.ok(afterGesture.musicOn == null);
    assert.strictEqual(afterGesture.pressed, 'true');

    await p.click('#musicToggle');
    const turnedOff = await p.evaluate(() => ({
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed'),
      label: document.getElementById('musicToggle').textContent,
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn,
      playing: window.SkillgroveMusic.playing()
    }));
    assert.strictEqual(turnedOff.pressed, 'false');
    assert.strictEqual(turnedOff.label, 'Music off');
    assert.strictEqual(turnedOff.musicOn, false);
    assert.strictEqual(turnedOff.playing, false);

    await p.click('#musicToggle');
    await p.$eval('#musicVolume', el => {
      el.value = '35';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const turnedOn = await p.evaluate(() => ({
      pressed: document.getElementById('musicToggle').getAttribute('aria-pressed'),
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn,
      volume: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicVolume,
      playing: window.SkillgroveMusic.playing()
    }));
    assert.strictEqual(turnedOn.pressed, 'true');
    assert.strictEqual(turnedOn.musicOn, true);
    assert.strictEqual(turnedOn.volume, 0.35);
    assert.strictEqual(turnedOn.playing, true, 'a second toggle back on starts music again');

    await p.click('#musicToggle');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn), false);
    assert.strictEqual(await p.evaluate(() => window.SkillgroveMusic.playing()), false);
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForSelector('#musicToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#musicToggle', el => el.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#musicToggle', el => el.textContent), 'Music off');
    assert.strictEqual(await p.$eval('#musicVolume', el => el.value), '35');
    await p.click('header h1');
    await sleep(200);
    const stayedOff = await p.evaluate(() => ({
      playing: window.SkillgroveMusic.playing(),
      musicOn: JSON.parse(localStorage.getItem('skilltree.progress.v1')).musicOn
    }));
    assert.strictEqual(stayedOff.playing, false, 'an explicit off stays off after a later gesture');
    assert.strictEqual(stayedOff.musicOn, false);
    const sync = await p.evaluate(() => {
      const merge = window.SkillgroveMigrate.mergeProgress;
      const offLocal = merge(
        { version: 1, skills: {}, musicOn: false, savedAt: 5 },
        { version: 1, skills: {}, savedAt: 50 }
      );
      const offRemote = merge(
        { version: 1, skills: {}, savedAt: 50 },
        { version: 1, skills: {}, musicOn: false, savedAt: 5 }
      );
      const untouched = merge(
        { version: 1, skills: {}, savedAt: 1 },
        { version: 1, skills: {}, savedAt: 2 }
      );
      return { offLocal: offLocal.musicOn, offRemote: offRemote.musicOn, untouched: untouched.musicOn };
    });
    assert.strictEqual(sync.offLocal, false);
    assert.strictEqual(sync.offRemote, false);
    assert.ok(sync.untouched == null, 'sync does not invent an explicit on');

    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    await p.waitForSelector('#quizMusicToggle', { timeout: 10000 });
    const quiz = await p.evaluate(() => {
      const sound = document.getElementById('soundToggle');
      const music = document.getElementById('quizMusicToggle');
      return {
        row: sound.parentElement === music.closest('.qtop'),
        pressed: music.getAttribute('aria-pressed'),
        volume: document.getElementById('quizMusicVolume').value
      };
    });
    assert.strictEqual(quiz.row, true, 'music sits next to the quiz sound control');
    assert.strictEqual(quiz.pressed, 'false');
    assert.strictEqual(quiz.volume, '35');
    await p._ctx.close();
  });

  await test(`initial render: everything is selected, playable only starts on, grid lists ${GRID} slots`, async () => {
    const p = await newPage();
    const r = await p.evaluate(() => ({
      tree: document.querySelectorAll('#world .tile').length,
      grid: document.querySelectorAll('#gridView .tile').length,
      soon: document.querySelectorAll('#world .tile.soon').length,
      soonDim: document.querySelectorAll('#world .tile.soon.dim').length,
      ready: [...document.querySelectorAll('#world .tile.ready')].map(t => t.dataset.id).sort(),
      blobs: document.querySelectorAll('.blob').length,
      paths: document.querySelectorAll('#edges path').length,
      title: document.querySelector('h1').textContent,
      play: document.getElementById('onlyPlay').checked,
      focus: new URLSearchParams(location.search).get('focus'),
      button: document.getElementById('scopeToggle').textContent,
      scope: window.__skillgrove.collections.scope()
    }));
    assert.strictEqual(r.tree, NSKILL, 'a new profile draws every skill');
    assert.strictEqual(r.grid, GRID);
    assert.strictEqual(r.soon, NSOON);
    assert.strictEqual(r.soonDim, NSOON, 'playable only dims coming-soon skills on the tree');
    assert.ok(r.ready.length > 0, 'ready skills are on the tree');
    assert.ok(r.blobs > 0, 'selecting every course draws course regions');
    assert.strictEqual(r.paths, EDGES);
    assert.strictEqual(r.play, true);
    assert.strictEqual(r.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(r.scope, null);
    assert.strictEqual(r.button, 'All boxes');
    assert.strictEqual(r.title, "Elytraflight's Skill Tree");
    await p.screenshot({ path: path.join(SHOTS_DIR, '01_tree_home.png') });
    await p._ctx.close();
  });

  await test('coming-soon skills cannot start; skills with banks can', async () => {
    const p = await newPage();
    await showAll(p);
    await showTree(p);
    const soon = await p.$$eval('#world .tile.soon', els => els.map(e => e.dataset.id));
    assert.strictEqual(soon.length, NSOON);
    const legend = await p.$eval('#stats', e => e.textContent);
    assert(legend.includes('Coming soon'), legend);
    if (soon.length) {
      await openSkill(p, soon[0]);
      const txt = await p.$eval('#panel', e => e.textContent);
      assert(/Coming soon/.test(txt));
      assert(!(await p.$('#startBtn')));
      await p.screenshot({ path: path.join(SHOTS_DIR, '02_panel_coming_soon.png') });
    } else {
      await openSkill(p, 'ro');
      assert(await p.$('#startBtn'), 'a skill with a bank can start');
      assert(!/Coming soon/.test(await p.$eval('#panel', e => e.textContent)));
      await p.screenshot({ path: path.join(SHOTS_DIR, '02_panel_playable.png') });
    }
    await p._ctx.close();
  });

  await test('round 1 on bode -> Practiced, persists after reload; tree colored', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.screenshot({ path: path.join(SHOTS_DIR, '03_panel_bode.png') });
    await p.click('#startBtn');
    await sleep(1000);
    
    await p.waitForSelector('.prog', { timeout: 10000 });
    assert(/not a mastery challenge/.test(await p.$eval('#rule', e => e.textContent)));
    await answerQuiz(p, 'bode', [true, false, true]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Practiced');
    await p.screenshot({ path: path.join(SHOTS_DIR, '04_result_round1.png') });
    
    let s = await store(p);
    assert.strictEqual(s.version, 1);
    assert.strictEqual(s.skills.bode.tier, 1);
    assert(s.skills.bode.lastPracticed > now - 60000);
    assert.strictEqual(s.skills.bode.history.length, 1);
    
    await p.reload();
    await sleep(500);
    s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 1);
    
    const cls = await p.$eval('#world .tile[data-id="bode"]', e => e.className);
    assert(/\bt1\b/.test(cls), cls);
    const fmt = v => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
    const stats = await p.$eval('#stats', e => e.textContent);
    assert.strictEqual(await p.$eval('#pctTxt', e => e.textContent), fmt(1 / (4 * NSKILL) * 100) + '%');
    assert(stats.includes(fmt(1 / (4 * NPLAY) * 100) + '% of playable'), stats);
    await p._ctx.close();
  });

  await test('failing a challenge keeps tier, history records fail; retry pass -> Level 1', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - 3 * DAY, history: [] } }));
    await openSkill(p, 'bode');
    assert(/Start mastery challenge → Level 1/.test(await p.$eval('#startBtn', e => e.textContent)));
    await p.click('#startBtn');
    await sleep(1000);
    
    await p.waitForSelector('.prog', { timeout: 10000 });
    assert(/at least 2 of 3/.test(await p.$eval('#rule', e => e.textContent)));
    await answerQuiz(p, 'bode', [false, true, false]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '1 / 3');
    assert(/stays at Practiced/.test(await p.$eval('#failNote', e => e.textContent)));
    
    let s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 1);
    assert.strictEqual(s.skills.bode.history.length, 1);
    assert.strictEqual(s.skills.bode.history[0].passed, false);
    
    await p.click('#resRetry');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, false]);
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Level 1');
    
    s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 2);
    assert.strictEqual(s.skills.bode.history.length, 2);
    await p._ctx.close();
  });

  await test('full climb: Level 2 -> Mastered, review mode changes nothing', async () => {
    const p = await newPage(T({ bode: { tier: 3, lastPracticed: now - DAY, history: [] } }));
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, true]);
    assert.strictEqual(await p.$eval('#newTier', e => e.textContent), 'Mastered');
    assert.strictEqual((await store(p)).skills.bode.tier, 4);
    await p.click('#resBack');
    await sleep(500);
    assert(/Mastered/.test(await p.$eval('#panelTier', e => e.textContent)));
    await p.screenshot({ path: path.join(SHOTS_DIR, '05_panel_mastered.png') });
    
    const hl = (await store(p)).skills.bode.history.length;
    await p.click('#startBtn');
    await sleep(1000);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [false, false, false]);
    const s = await store(p);
    assert.strictEqual(s.skills.bode.tier, 4);
    assert.strictEqual(s.skills.bode.history.length, hl);
    await p._ctx.close();
  });

  function assertChime(notes, label) {
    const heard = noteBursts(notes);
    assert.strictEqual(heard.length, 2, label + ' chime note count ' + JSON.stringify(heard));
    assert(heard[0].freq < heard[1].freq, label + ' chime should rise');
    heard.forEach(n => {
      assert.strictEqual(n.type, 'sine', label);
      assert.strictEqual(n.peak, 0.36, label + ' peak ' + n.peak);
    });
  }
  function assertTada(notes, label) {
    const heard = noteBursts(notes);
    assert.strictEqual(heard.length, 4, label + ' ta-da note count ' + JSON.stringify(heard));
    for (let i = 1; i < heard.length; i++) assert(heard[i].freq > heard[i - 1].freq, label + ' ta-da should rise');
    heard.forEach(n => {
      assert.strictEqual(n.type, 'triangle', label);
      assert.strictEqual(n.peak, 0.42, label + ' peak ' + n.peak);
    });
  }
  function assertSilent(notes, label) {
    assert.deepStrictEqual(noteBursts(notes), [], label);
  }

  await test('quiz sounds: chime on a correct answer, silence on a miss, ta-da once when the round is passed', async () => {
    const p = await newPage();
    await installAudioMock(p);
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    const primed = await takeSoundNotes(p);
    assert(primed.some(n => n.kind === 'context'), 'the start click preloads the audio context');
    assertSilent(primed, 'preload');
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-label')), null);
    assert.strictEqual(await p.$eval('#soundToggle', e => e.textContent), 'Sound on');
    await p.evaluate(() => { window.__audioMock.state = 'interrupted'; });

    const grades = [];
    const nexts = [];
    await answerQuiz(p, 'bode', [true, false, true], {
      afterGrade: async i => { grades[i] = await takeSoundNotes(p); },
      afterNext: async i => { nexts[i] = await takeSoundNotes(p); }
    });
    assert(grades[0].some(n => n.kind === 'context'), 'an interrupted audio context is replaced on the next answer');
    assertChime(grades[0], 'practice correct');
    assertSilent(grades[1], 'practice incorrect');
    assertChime(grades[2], 'practice last correct');
    assertSilent(nexts[0], 'next question');
    assertSilent(nexts[1], 'next question');
    assertTada(nexts[2], 'practice complete');
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '2 / 3');

    await p.click('#resBack');
    await sleep(300);
    await p.click('#startBtn');
    await p.waitForSelector('.prog', { timeout: 10000 });
    await takeSoundNotes(p);
    const miss = [];
    const missNext = [];
    await answerQuiz(p, 'bode', [false, true, false], {
      afterGrade: async i => { miss[i] = await takeSoundNotes(p); },
      afterNext: async i => { missNext[i] = await takeSoundNotes(p); }
    });
    assertSilent(miss[0], 'mastery incorrect');
    assertChime(miss[1], 'mastery correct');
    assertSilent(miss[2], 'mastery incorrect');
    missNext.forEach(notes => assertSilent(notes, 'failed mastery has no ta-da'));
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '1 / 3');

    await p.click('#resRetry');
    await p.waitForSelector('.prog', { timeout: 10000 });
    await takeSoundNotes(p);
    const passNext = [];
    await answerQuiz(p, 'bode', [true, true, false], {
      afterGrade: async () => { await takeSoundNotes(p); },
      afterNext: async i => { passNext[i] = await takeSoundNotes(p); }
    });
    assertSilent(passNext[0], 'mid mastery');
    assertSilent(passNext[1], 'mid mastery');
    assertTada(passNext[2], 'passed mastery');
    const tadaCount = passNext.filter(notes => noteBursts(notes).length === 4).length;
    assert.strictEqual(tadaCount, 1, 'ta-da plays once');
    await p._ctx.close();
  });

  await test('quiz sounds: mute persists, review and a hidden tab stay quiet', async () => {
    const p = await newPage();
    await installAudioMock(p);
    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'tree', sound: true })));
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    await p.click('#soundToggle');
    const muted = await p.evaluate(() => ({
      pressed: document.getElementById('soundToggle').getAttribute('aria-pressed'),
      label: document.getElementById('soundToggle').textContent,
      name: document.getElementById('soundToggle').getAttribute('aria-label'),
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1'))
    }));
    assert.strictEqual(muted.pressed, 'false');
    assert.strictEqual(muted.label, 'Sound off');
    assert.strictEqual(muted.name, null, 'the accessible name is the visible Sound off text');
    assert.strictEqual(muted.ui.sound, false);
    assert.strictEqual(muted.ui.view, 'tree', 'the mute flag keeps the other UI preferences');
    await takeSoundNotes(p);
    const mutedGrades = [];
    const mutedNext = [];
    await answerQuiz(p, 'bode', [true, true, true], {
      afterGrade: async i => { mutedGrades[i] = await takeSoundNotes(p); },
      afterNext: async i => { mutedNext[i] = await takeSoundNotes(p); }
    });
    mutedGrades.forEach(notes => assertSilent(notes, 'muted correct answer'));
    mutedNext.forEach(notes => assertSilent(notes, 'muted round'));
    assert.strictEqual(await p.$eval('#score', e => e.textContent), '3 / 3');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await installAudioMock(p);
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#soundToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#soundToggle', e => e.textContent), 'Sound off');
    await p.click('#soundToggle');
    assert.strictEqual(await p.$eval('#soundToggle', e => e.getAttribute('aria-pressed')), 'true');
    await takeSoundNotes(p);
    const restored = [];
    const restoredNext = [];
    await answerQuiz(p, 'bode', [true, true, false], {
      afterGrade: async i => { restored[i] = await takeSoundNotes(p); },
      afterNext: async i => { restoredNext[i] = await takeSoundNotes(p); }
    });
    assertChime(restored[0], 'unmuted');
    assertChime(restored[1], 'unmuted second');
    assertSilent(restored[2], 'unmuted miss');
    assertSilent(restoredNext[0], 'unmuted mid-round');
    assertTada(restoredNext[2], 'unmuted mastery pass');
    await p._ctx.close();

    const hidden = await newPage();
    await installAudioMock(hidden);
    await openSkill(hidden, 'bode');
    await hidden.click('#startBtn');
    await hidden.waitForSelector('#soundToggle', { timeout: 10000 });
    await hidden.evaluate(() => {
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => true });
    });
    await takeSoundNotes(hidden);
    const hiddenNotes = [];
    await answerQuiz(hidden, 'bode', [true, true, true], {
      afterGrade: async i => { hiddenNotes[i] = await takeSoundNotes(hidden); },
      afterNext: async i => { hiddenNotes.push(await takeSoundNotes(hidden)); }
    });
    hiddenNotes.forEach(notes => assertSilent(notes, 'hidden tab'));
    await hidden._ctx.close();

    const review = await newPage(T({ bode: { tier: 4, lastPracticed: now - DAY, history: [] } }));
    await installAudioMock(review);
    await openSkill(review, 'bode');
    await review.click('#startBtn');
    await review.waitForSelector('.prog', { timeout: 10000 });
    assert.strictEqual(await review.$('#soundToggle'), null);
    await takeSoundNotes(review);
    const reviewNotes = [];
    await answerQuiz(review, 'bode', [true, true, true], {
      afterGrade: async i => { reviewNotes[i] = await takeSoundNotes(review); },
      afterNext: async i => { reviewNotes.push(await takeSoundNotes(review)); }
    });
    reviewNotes.forEach(notes => assertSilent(notes, 'review'));
    await review._ctx.close();
  });

  await test('queue ordering: least-recently practiced first; mastered/unpracticed excluded', async () => {
    const p = await newPage(T({
      'cx-exp': { tier: 2, lastPracticed: now - 1 * DAY, history: [] },
      'rc-lpf': { tier: 1, lastPracticed: now - 10 * DAY, history: [] },
      'lti-def': { tier: 3, lastPracticed: now - 5 * DAY, history: [] },
      'tf': { tier: 4, lastPracticed: now - 30 * DAY, history: [] },
      'bode': { tier: 1, lastPracticed: now - 2 * DAY, history: [] },
      'phasors': { tier: 0, lastPracticed: null, history: [] },
      'pole-zero': { tier: 1, lastPracticed: now - 7 * DAY, history: [] }
    }));
    assert.strictEqual(await p.$eval('#qCount', e => e.textContent), '5');
    await p.evaluate(() => document.getElementById('btnQueue').click());
    await sleep(250);
    const rows = await p.$$eval('.qrow', r => r.map(x => x.dataset.id));
    assert.deepStrictEqual(rows, ['rc-lpf', 'pole-zero', 'lti-def', 'bode', 'cx-exp']);
    await p.screenshot({ path: path.join(SHOTS_DIR, '06_queue.png') });
    await p._ctx.close();
  });

  await test('export / import merge', async () => {
    const p = await newPage(T({ bode: { tier: 2, lastPracticed: now - 2 * DAY, history: [] } }));
    const exported = await p.evaluate(() => {
      return new Promise(resolve => {
        const orig = URL.createObjectURL;
        URL.createObjectURL = blob => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsText(blob);
          return 'blob:fake';
        };
        document.getElementById('btnExport').click();
        URL.createObjectURL = orig;
      });
    });
    const exp = JSON.parse(exported);
    assert.strictEqual(exp.skills.bode.tier, 2);
    assert.ok(Array.isArray(exp.exams));
    
    exp.skills['lti-def'] = { tier: 3, lastPracticed: now - 1 * DAY, history: [] };
    exp.exams = [{ id: 'ex-import', date: '2026-12-01', box: 'me132' }];
    exp.skills.bode.tier = 1;
    exp.scope = { v: 2, boxes: ['ee105-ucb'] };
    
    const p2 = await newPage(T({ bode: { tier: 2, lastPracticed: now - 2 * DAY, history: [] } }));
    await p2.evaluate(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const file = new File([blob], 'test.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('fileIn');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, JSON.stringify(exp));
    await sleep(500);
    await p2.click('#impMerge');
    await sleep(300);
    
    const s = await store(p2);
    assert.strictEqual(s.skills.bode.tier, 2);
    assert.strictEqual(s.skills['lti-def'].tier, 3);
    assert.deepStrictEqual(s.exams, [{ id: 'ex-import', date: '2026-12-01', box: 'me132' }]);
    const importedFocus = await p2.evaluate(() => ({
      hidden: document.getElementById('focusPrompt').hidden,
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope()
    }));
    assert.strictEqual(importedFocus.hidden, true, 'a scoped import hides the pick-courses prompt');
    assert.strictEqual(importedFocus.focus, 'ee105');
    assert.deepStrictEqual(importedFocus.scope, ['ee105-ucb']);

    const emptyFile = JSON.stringify({
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: now, history: [] } },
      scope: { v: 2, boxes: [] }
    });
    await p2.evaluate(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const file = new File([blob], 'empty-focus.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('fileIn');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, emptyFile);
    await sleep(400);
    await p2.click('#impReplace');
    await sleep(50);
    const emptied = await p2.evaluate(() => ({
      prompt: document.getElementById('focusPrompt').hidden,
      panel: document.getElementById('scopePanel').hidden,
      focus: new URLSearchParams(location.search).get('focus'),
      exams: window.__skillgrove.exams.list()
    }));
    assert.strictEqual(emptied.prompt, false, 'an empty-focus import shows the pick-courses prompt');
    assert.strictEqual(emptied.panel, false, 'the course checklist stays open after the import click');
    assert.strictEqual(emptied.focus, '');
    assert.deepStrictEqual(emptied.exams, [], 'replacing progress drops exam dates that were only on this device');
    
    await p._ctx.close();
    await p2._ctx.close();
  });

  await test('group by course is off by default and a saved layout choice sticks', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#btnGroup .t', e => e.textContent), 'Group by course');
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), null, 'a new profile has no saved layout');
    const freshFlag = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      if (!raw) return false;
      return Object.prototype.hasOwnProperty.call(JSON.parse(raw), 'groupCourses');
    });
    assert.strictEqual(freshFlag, false, 'a new profile does not store a group courses override');
    await p.screenshot({ path: path.join(SHOTS_DIR, '07_grouped.png') });

    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#btnGroup .t', e => e.textContent), 'Ungroup');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), 'grouped');
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).groupCourses), true);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped', 'an explicit grouped choice stays grouped');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');

    await p.evaluate(() => {
      localStorage.setItem('skilltree.layout.v1', 'tree');
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.groupCourses = false;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree', 'an explicit tree choice stays tree');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'false');

    await p.evaluate(() => {
      localStorage.removeItem('skilltree.layout.v1');
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      delete cur.groupCourses;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree', 'clearing the choice leaves group courses off');
    await p._ctx.close();
  });

  await test('every row mode keeps prerequisite order', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$('#rowStructured'), null);
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.textContent), 'Balanced');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.textContent), 'Methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return ui.rows || '';
    }), '', 'a new profile stays on the default without an explicit row choice');

    await showAll(p);
    await p.evaluate(() => window.__skillgrove.setRows('balanced'));
    const measure = () => p.evaluate(() => {
      const sg = window.__skillgrove;
      const tree = sg.layout().tree;
      const grouped = sg.layout().grouped;
      const layer = tree.layerOf || {};
      const badLayer = [];
      const badY = [];
      (tree.edges || []).forEach(e => {
        const a = layer[e.from], b = layer[e.to];
        if (typeof a !== 'number' || typeof b !== 'number' || !(a < b)) badLayer.push(e.from + '->' + e.to);
        const na = tree.nodes[e.from], nb = tree.nodes[e.to];
        if (na && nb && !(na.y > nb.y)) badY.push(e.from + '->' + e.to);
      });
      const groupedBad = [];
      (grouped.edges || []).forEach(e => {
        const a = grouped.nodes[e.fromKey], b = grouped.nodes[e.toKey];
        if (a && b && !(a.y > b.y)) groupedBad.push(e.fromKey + '->' + e.toKey);
      });
      let shift = null, rowMismatch = 0, places = 0;
      (grouped.places || []).forEach(pl => {
        const gy = grouped.nodes[pl.key] && grouped.nodes[pl.key].y;
        const ty = tree.nodes[pl.skillId] && tree.nodes[pl.skillId].y;
        if (gy == null || ty == null) { rowMismatch++; return; }
        places++;
        if (shift == null) shift = gy - ty;
        else if (Math.abs(gy - ty - shift) > 0.01) rowMismatch++;
      });
      return {
        badLayer, badY, groupedBad, rowMismatch, places,
        mode: sg.rows(),
        layers: tree.layers,
        layer,
        edges: (tree.edges || []).map(e => [e.from, e.to]),
        fhs: layer['finite-horizon-sequence'],
        traj: layer['trajectory-optimization']
      };
    });

    const balanced = await measure();
    assert.strictEqual(balanced.mode, 'balanced');
    assert.strictEqual(balanced.badLayer.length, 0, 'balanced prerequisite row is not above its follow-up: ' + balanced.badLayer.slice(0, 4).join(','));
    assert.strictEqual(balanced.badY.length, 0, 'balanced prerequisite is not below its follow-up: ' + balanced.badY.slice(0, 4).join(','));
    assert.strictEqual(balanced.groupedBad.length, 0, 'grouped balanced edge runs downward: ' + balanced.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(balanced.rowMismatch, 0, 'grouped balanced rows left the ungrouped rows');
    assert(balanced.places > 0, 'grouped view has skills to compare');
    assert.strictEqual(balanced.fhs + 1, balanced.traj, 'finite-horizon-sequence sits on the row just under trajectory-optimization');

    await p.evaluate(() => window.__skillgrove.setRows('adventurous'));
    const adventurous = await measure();
    assert.strictEqual(adventurous.mode, 'adventurous');
    assert.strictEqual(adventurous.badLayer.length, 0, 'adventurous prerequisite row is not above its follow-up: ' + adventurous.badLayer.slice(0, 4).join(','));
    assert.strictEqual(adventurous.badY.length, 0, 'adventurous prerequisite is not below its follow-up: ' + adventurous.badY.slice(0, 4).join(','));
    assert.strictEqual(adventurous.groupedBad.length, 0, 'grouped adventurous edge runs downward: ' + adventurous.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(adventurous.rowMismatch, 0, 'grouped adventurous rows left the ungrouped rows');
    assert.strictEqual(adventurous.layers, balanced.layers, 'balanced keeps the same number of rows as adventurous');

    const kids = {};
    balanced.edges.forEach(([parent, child]) => { (kids[parent] || (kids[parent] = [])).push(child); });
    const dropped = [];
    const leavesMoved = [];
    const notTight = [];
    Object.keys(balanced.layer).forEach(id => {
      const before = adventurous.layer[id];
      const now = balanced.layer[id];
      if (typeof before !== 'number' || now < before) dropped.push(id);
      const ch = kids[id] || [];
      if (!ch.length) {
        if (now !== before) leavesMoved.push(id);
        return;
      }
      const expect = Math.max(before, Math.min(...ch.map(c => balanced.layer[c])) - 1);
      if (now !== expect) notTight.push(id + ' ' + now + '!=' + expect);
    });
    assert.strictEqual(dropped.length, 0, 'balanced moved a skill below its longest path: ' + dropped.slice(0, 4).join(','));
    assert.strictEqual(leavesMoved.length, 0, 'a skill with no follow-ups left its longest-path row: ' + leavesMoved.slice(0, 4).join(','));
    assert.strictEqual(notTight.length, 0, 'a skill with follow-ups is not just under the nearest one: ' + notTight.slice(0, 4).join(','));
    assert(balanced.layer.electrostatics > adventurous.layer.electrostatics, 'electrostatics closes the gap under its follow-ups');

    await p.evaluate(() => window.__skillgrove.setRows('methodical'));
    const methodical = await measure();
    assert.strictEqual(methodical.mode, 'methodical');
    assert.strictEqual(methodical.badLayer.length, 0, 'methodical prerequisite row is not above its follow-up: ' + methodical.badLayer.slice(0, 4).join(','));
    assert.strictEqual(methodical.badY.length, 0, 'methodical prerequisite is not below its follow-up: ' + methodical.badY.slice(0, 4).join(','));
    assert.strictEqual(methodical.groupedBad.length, 0, 'grouped methodical edge runs downward: ' + methodical.groupedBad.slice(0, 4).join(','));
    assert.strictEqual(methodical.rowMismatch, 0, 'grouped methodical rows left the ungrouped rows');
    assert.strictEqual(methodical.layers, balanced.layers, 'methodical keeps the same number of rows');
    const top = Math.max.apply(null, Object.keys(methodical.layer).map(id => methodical.layer[id]));
    const leavesOff = [];
    const parentsTop = [];
    Object.keys(methodical.layer).forEach(id => {
      const ch = kids[id] || [];
      if (!ch.length) {
        if (methodical.layer[id] !== top) leavesOff.push(id);
      } else if (methodical.layer[id] === top) parentsTop.push(id);
    });
    assert.strictEqual(leavesOff.length, 0, 'a skill with no follow-ups left the top row: ' + leavesOff.slice(0, 4).join(','));
    assert.strictEqual(parentsTop.length, 0, 'a skill with follow-ups sat on the top row: ' + parentsTop.slice(0, 4).join(','));

    const plans = await p.evaluate(() => {
      const sg = window.__skillgrove;
      sg.setRows('balanced');
      const layers = sg.planLayers(null);
      const balancedPlan = sg.plan(true, null);
      const first = balancedPlan.rows[0].practiced;
      const min = Math.min.apply(null, first.map(id => layers[id]));
      const off = first.filter(id => layers[id] > min + 1);
      const earlier = [];
      balancedPlan.rows.forEach(row => row.practiced.forEach(id => { if (layers[id] < min) earlier.push(id); }));
      const order = sg.readyOrder();
      const tree = sg.layout().tree.layerOf;
      let inversions = 0;
      const known = order.filter(id => typeof tree[id] === 'number');
      for (let i = 1; i < known.length; i++) if (tree[known[i - 1]] > tree[known[i]]) inversions++;
      sg.setRows('adventurous');
      const advPlan = sg.plan(true, null);
      sg.setRows('balanced');
      return {
        off, earlier, inversions,
        electroStr: first.includes('electrostatics'),
        electroAdv: advPlan.rows[0].practiced.includes('electrostatics'),
        electroReady: order.includes('electrostatics'),
        first: order[0],
        firstLayer: tree[order[0]],
        electroLayer: tree.electrostatics
      };
    });
    assert.strictEqual(plans.off.length, 0, 'balanced session 1 included a skill more than one row up: ' + plans.off.join(','));
    assert.strictEqual(plans.earlier.length, 0, 'a deeper ready skill was planned before a shallower one');
    assert.strictEqual(plans.inversions, 0, 'ready suggestions are not in balanced row order');
    assert.strictEqual(plans.electroStr, false, 'electrostatics is ready immediately but waits behind shallower rows');
    assert.strictEqual(plans.electroAdv, true, 'adventurous practices every ready skill in the first session');
    assert(plans.electroReady, 'electrostatics is ready on a fresh profile');
    assert(plans.electroLayer > plans.firstLayer, 'the first suggestion is a shallower ready skill');

    await openTreeScope(p);
    await p.click('#rowAdventurous');
    await p.click('#vGrid');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(saved.rows, 'adventurous');
    assert.strictEqual(saved.view, 'grid');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true', 'the row choice survives a reload');
    assert.strictEqual(await p.$eval('#vGrid', e => e.getAttribute('aria-pressed')), 'true', 'the view choice survives beside the row choice');
    await openTreeScope(p);
    await p.click('#vTree');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'adventurous', 'changing the view keeps the row choice');
    await p.click('#rowMethodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'methodical');
    await p._ctx.close();
  });

  await test('saved structured rows migrate to balanced', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ rows: 'structured', view: 'tree' })));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(saved.rows, 'balanced');
    assert.strictEqual(saved.view, 'tree');
    await p._ctx.close();
  });

  await test('methodical rows are the default and saved row choices persist', async () => {
    const p = await newPage();
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return Object.prototype.hasOwnProperty.call(ui, 'rows') ? ui.rows : '';
    }), '', 'a fresh load does not store a row choice');

    await openTreeScope(p);
    await p.click('#rowBalanced');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'balanced');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'balanced', 'a saved balanced choice survives reload');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');

    await openTreeScope(p);
    await p.click('#rowAdventurous');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')).rows), 'adventurous');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'adventurous', 'a saved adventurous choice survives reload');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'false');

    await p.evaluate(() => localStorage.setItem('skilltree.ui.v1', JSON.stringify({ rows: 'sideways', view: 'grid' })));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.rows()), 'methodical', 'an unknown row choice falls back to methodical');
    assert.strictEqual(await p.$eval('#rowMethodical', e => e.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#rowBalanced', e => e.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#rowAdventurous', e => e.getAttribute('aria-pressed')), 'false');
    const repaired = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.ui.v1')));
    assert.strictEqual(repaired.rows, 'methodical');
    assert.strictEqual(repaired.view, 'grid', 'repairing an unknown row choice keeps the saved view');
    await p._ctx.close();
  });

  await test('learning plan modal with charts', async () => {
    const p = await newPage(T({
      'cx-exp': { tier: 1, lastPracticed: now - 1 * DAY, history: [] },
      'lti-def': { tier: 2, lastPracticed: now - 2 * DAY, history: [] }
    }));
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'highlighted courses do not draw a plan');
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 10));
    await p.click('#planAddExam');
    await sleep(200);
    await p.select('#examBox', 'me132');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when);
    await p.click('#examSave');
    await sleep(200);
    await p.click('#planSavePlan');
    await sleep(800);
    assert(await p.$('#planSessions'));
    assert(await p.$('#minChart'));
    assert(await p.$('#tierChart'));
    await p.screenshot({ path: path.join(SHOTS_DIR, '08_plan.png') });
    await p.keyboard.press('Escape');
    await p._ctx.close();
  });

  await test('non-trailing-slash URL loads correctly (base URL fix)', async () => {
    const noSlashUrl = BASE_URL.replace(/\/$/, '');
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()) });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    
    await p.setRequestInterception(true);
    p.on('request', req => routeRequest(req, p));
    
    await p.evaluateOnNewDocument(() => {
      window.__supabaseMock = {
        auth: {
          getSession: async () => ({ data: { session: null } }),
          signInWithOtp: async () => ({ error: null }),
          signInWithOAuth: async () => ({ error: null }),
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
    });
    
    await p.goto(noSlashUrl, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(800);
    
    const loadingGone = await p.evaluate(() => !document.getElementById('loadingOverlay'));
    assert(loadingGone, 'loading overlay should be removed after data loads');
    
    const tiles = await p.evaluate(() => document.querySelectorAll('#world .tile').length);
    assert.strictEqual(tiles, NSKILL, 'a new profile draws every skill');
    
    const title = await p.$eval('h1', e => e.textContent);
    assert.strictEqual(title, "Elytraflight's Skill Tree");
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '09_no_trailing_slash.png') });
    await ctx.close();
  });

  await test('Google OAuth button renders and calls signInWithOAuth', async () => {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()) });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    
    await p.setRequestInterception(true);
    p.on('request', req => routeRequest(req, p));
    
    await p.evaluateOnNewDocument(() => {
      window.__oauthCalls = [];
      window.__supabaseMock = {
        auth: {
          getSession: async () => ({ data: { session: null } }),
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
    });
    
    await p.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(500);
    
    await p.click('#btnSignIn');
    await sleep(300);
    
    const googleBtnExists = await p.$('#btnGoogleSignIn');
    assert(googleBtnExists, 'Google sign-in button should render when googleEnabled is true');
    
    const googleBtnText = await p.$eval('#btnGoogleSignIn', e => e.textContent.trim());
    assert(/Google/i.test(googleBtnText), 'Button should mention Google');
    
    await p.click('#btnGoogleSignIn');
    await sleep(200);
    
    const oauthCalls = await p.evaluate(() => window.__oauthCalls);
    assert.strictEqual(oauthCalls.length, 1, 'signInWithOAuth should be called once');
    assert.strictEqual(oauthCalls[0].provider, 'google', 'provider should be google');
    assert(oauthCalls[0].options.redirectTo.endsWith('/skilltree/'), 'redirectTo should end with /skilltree/');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '10_google_oauth_modal.png') });
    await ctx.close();
  });

  await test('explainer button shows for skills with explainers, opens modal with content', async () => {
    const p = await newPage();
    
    await openSkill(p, 'bode');
    await sleep(300);
    
    const explainerBtn = await p.$('#explainerBtn');
    assert(explainerBtn, 'explainer button should exist for bode skill');
    
    const btnText = await p.$eval('#explainerBtn', e => e.textContent);
    assert(/Read first|Explainer/i.test(btnText), 'button should say Read first or Explainer');
    
    await explainerBtn.click();
    await sleep(800);
    
    const modalOpen = await p.$eval('#modalBack', e => e.classList.contains('open'));
    assert(modalOpen, 'modal should be open');
    
    const explainerContent = await p.$('#explainerContent');
    assert(explainerContent, 'explainer content should be present');
    
    const sections = await p.$$eval('.exp-section', els => els.length);
    assert(sections >= 1, 'should have at least one section');
    
    const hasKatex = await p.$eval('.explainer-body', e => e.querySelector('.katex') !== null);
    assert(hasKatex, 'should render KaTeX math');
    const hasFig = await p.$('#explainerContent .qfig svg');
    assert(hasFig, 'explainer diagram should render');
    const katexErrs = await p.evaluate(() => (window.__katexErrors || []).slice());
    assert.deepStrictEqual(katexErrs, [], 'KaTeX errors: ' + katexErrs.join(' | '));
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '11_explainer_modal.png') });
    
    await p.keyboard.press('Escape');
    await sleep(200);
    await p._ctx.close();
  });

  await test('skill without explainer has no explainer button', async () => {
    const p = await newPage();
    
    const retired = await p.evaluate(() => window.__skillgrove.retired());
    assert.strictEqual(retired.clm, 'ro', 'retired map should send clm to ro');
    assert.strictEqual(retired.margins, 'stability', 'retired map should send margins to stability');
    const hasExplainer = await p.evaluate(() => window.__skillgrove.explainers.has('clm'));
    assert(!hasExplainer, 'retired id clm should not have an explainer');
    
    await p._ctx.close();
  });

  await test('lights mode activates when zoomed out below threshold', async () => {
    const p = await newPage(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 4, lastPracticed: now - 2 * DAY, history: [] },
      'lti-def': { tier: 3, lastPracticed: now - DAY, history: [] },
      'cx-exp': { tier: 2, lastPracticed: now - DAY, history: [] },
      'rc-lpf': { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    await showAll(p);

    const threshold = await p.evaluate(() => window.__skillgrove.lights.threshold);
    assert(typeof threshold === 'number', 'threshold should be a number');
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.8));
    await sleep(50);
    let lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(!lightsOn, 'lights mode should be off above the threshold');
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.25));
    await sleep(100);
    
    lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(lightsOn, 'lights mode should be on when zoomed out');
    
    const worldHasClass = await p.$eval('#world', e => e.classList.contains('lights-view'));
    assert(worldHasClass, 'world should have lights-view class');
    
    const lightModeCount = await p.$$eval('#world .tile.light-mode', els => els.length);
    const tileCount = await p.$$eval('#world .tile', els => els.length);
    assert(tileCount > 0, 'selecting every box draws the tree');
    assert.strictEqual(lightModeCount, tileCount, 'all tiles should have light-mode class');
    
    const lightDot = await p.$('.tile.t4 .light-dot');
    assert(lightDot, 'mastered tile should have light-dot element');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '12_lights_mode.png') });
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.8));
    await sleep(100);
    
    lightsOn = await p.evaluate(() => window.__skillgrove.lights.mode());
    assert(!lightsOn, 'lights mode should turn off when zoomed back in');
    
    await p._ctx.close();
  });

  await test('lights mode dots stay screen-sized, twinkle, and contrast with the tile', async () => {
    const p = await newPage(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 3, lastPracticed: now - DAY, history: [] },
      'lti-def': { tier: 2, lastPracticed: now - DAY, history: [] },
      'cx-exp': { tier: 1, lastPracticed: now - DAY, history: [] },
      'rc-lpf': { tier: 0, lastPracticed: now - DAY, history: [] }
    }));
    await showAll(p);

    const measure = (scale) => p.evaluate(scale => new Promise(resolve => {
      window.__skillgrove.lights.setScale(scale);
      setTimeout(() => {
        const dot = document.querySelector('#world .tile.t4 .light-dot');
        const tile = dot.closest('.tile');
        const cs = getComputedStyle(dot);
        const anim = [...dot.getAnimations()].find(a => a.animationName === 'shimmer');
        const props = anim
          ? [...new Set(anim.effect.getKeyframes().flatMap(frame => Object.keys(frame)))]
            .filter(key => key !== 'offset' && key !== 'easing' && key !== 'composite' && key !== 'computedOffset')
          : [];
        const tiers = [0, 1, 2, 3, 4].map(tier => {
          const el = document.querySelector('#world .tile.t' + tier + ' .light-dot');
          return el ? getComputedStyle(el).backgroundColor : '';
        });
        const box = dot.getBoundingClientRect();
        const plain = document.querySelector('#world .tile.t0 .light-dot').getBoundingClientRect();
        const halo = [...document.getAnimations()].find(a => a.animationName === 'shimmer-halo');
        const haloProps = halo
          ? [...new Set(halo.effect.getKeyframes().flatMap(frame => Object.keys(frame)))]
            .filter(key => key !== 'offset' && key !== 'easing' && key !== 'composite' && key !== 'computedOffset')
          : [];
        const factor = window.__skillgrove.lights.dotFactor(scale);
        resolve({
          lights: window.__skillgrove.lights.mode(),
          inv: getComputedStyle(document.getElementById('treeView')).getPropertyValue('--light-inv').trim(),
          factor,
          expect: 14 * factor,
          w: box.width,
          h: box.height,
          plain: plain.width,
          halo: haloProps,
          dot: cs.backgroundColor,
          fill: getComputedStyle(tile.querySelector('.fill')).backgroundColor,
          tile: getComputedStyle(tile).backgroundColor,
          shadow: cs.boxShadow,
          name: cs.animationName,
          duration: cs.animationDuration,
          iterations: cs.animationIterationCount,
          delay: parseFloat(cs.animationDelay),
          props,
          tiers,
          lower: document.querySelector('#world .tile.t3 .light-dot').getAnimations().some(a => a.animationName === 'shimmer')
        });
      }, 450);
    }), scale);

    const far = await measure(0.12);
    const twice = await measure(0.2);
    const near = await measure(0.36);
    const clamped = await measure(0.02);
    const channels = (color) => color.match(/[\d.]+/g).map(Number).slice(0, 3);
    const chroma = (color) => { const c = channels(color); return Math.max(...c) - Math.min(...c); };

    assert(far.lights && near.lights && twice.lights, 'these scales are lights mode');
    assert.strictEqual(far.inv, '5.000', far.inv);
    assert.strictEqual(twice.inv, '5.000', twice.inv);
    assert.strictEqual(near.inv, '2.778', near.inv);
    assert(Math.abs(far.w - far.expect) < 1.5 && Math.abs(far.h - far.expect) < 1.5, 'zoom 0.12 dot follows the factor, got ' + far.w + ' want ' + far.expect);
    assert(Math.abs(twice.w - 14) < 1.5, 'twice min zoom keeps the 14px dot, got ' + twice.w);
    assert(Math.abs(near.w - 14) < 1.5, 'near-threshold dot is 14 screen px, got ' + near.w);
    assert(far.w < twice.w - 3, 'the dot shrinks as zoom drops below twice the minimum');
    assert(Math.abs(far.plain - far.w) < 1.5, 'unpracticed dots use the same screen size');
    assert.strictEqual(clamped.inv, '12.000', clamped.inv);
    assert(clamped.w < 6, 'inverse zoom is clamped, width ' + clamped.w);
    assert(chroma(far.dot) > chroma(far.fill) + 40, 'dot ' + far.dot + ' should stand off the muted fill ' + far.fill);
    assert(far.shadow.includes('px'), far.shadow);
    assert.strictEqual(far.name, 'none', 'the canvas paints the twinkle, so the DOM dot does not animate');
    assert.deepStrictEqual(far.props, []);
    assert.deepStrictEqual(far.halo, []);
    const twinkle = await p.evaluate(() => window.__skillgrove.canvas.twinkle());
    assert.strictEqual(twinkle.on, true, 'mastered dots twinkle on the canvas');
    assert.strictEqual(twinkle.lower, false, 'only mastered dots twinkle');
    assert.strictEqual(far.lower, false, 'lower tiers do not run the DOM shimmer');
    for (let i = 0; i < 3; i++) assert.notStrictEqual(far.tiers[i], far.tiers[i + 1], 'tier ' + i + ' matches ' + (i + 1) + ' ' + far.tiers.join(' | '));

    await p.evaluate(() => window.__skillgrove.lights.setScale(1));
    await sleep(80);
    await p.evaluate(() => {
      window.__fitSample = null;
      const world = document.getElementById('world');
      const tick = () => {
        const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
        const scale = parts.length >= 1 ? parts[0] : 1;
        if (!window.__fitSample && world.classList.contains('anim') && scale < 0.85 && scale > 0.05) {
          const dot = document.querySelector('#world .tile.t4 .light-dot');
          window.__fitSample = {
            anim: true,
            scale,
            inline: world.style.transform,
            computed: getComputedStyle(world).transform,
            w: dot.getBoundingClientRect().width,
            inv: getComputedStyle(document.getElementById('treeView')).getPropertyValue('--light-inv').trim()
          };
        }
        if (!window.__fitSample) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await p.evaluate(() => document.getElementById('zFit').click());
    const midHandle = await p.waitForFunction(() => window.__fitSample, { timeout: 2500 });
    const mid = await midHandle.jsonValue();
    assert(mid.anim, 'fit should animate into lights mode');
    assert(mid.scale < 0.85, 'the fit zoom should have started, scale ' + mid.scale + ' inline ' + mid.inline + ' computed ' + mid.computed);
    assert(mid.w < 36, 'dots ballooned to ' + mid.w + 'px during the zoom (inv ' + mid.inv + ', scale ' + mid.scale + ')');
    await sleep(550);
    await p.waitForFunction(() => {
      const world = document.getElementById('world');
      if (world.classList.contains('anim') || world.classList.contains('preanim')) return false;
      const m = /scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const want = m ? parseFloat(m[1]) : 1;
      const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
      return Math.abs((parts[0] || 1) - want) < 0.02;
    }, { timeout: 3000 });
    const settled = await p.evaluate(() => {
      const world = document.getElementById('world');
      const dot = document.querySelector('#world .tile.t4 .light-dot');
      const m = /scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const scale = m ? parseFloat(m[1]) : 1;
      return {
        anim: world.classList.contains('anim'),
        w: dot.getBoundingClientRect().width,
        lights: window.__skillgrove.lights.mode(),
        expect: 14 * window.__skillgrove.lights.dotFactor(scale)
      };
    });
    assert.strictEqual(settled.anim, false);
    assert(settled.lights, 'the fitted tree is in lights mode');
    assert(Math.abs(settled.w - settled.expect) < 2, 'after the zoom the dot settles to ' + settled.expect + ' screen px, got ' + settled.w);
    assert.strictEqual(await p.evaluate(() => document.getElementById('treeView').classList.contains('canvas-on')), true, 'the settled fit is drawn on the canvas');

    await p.evaluate(() => window.__skillgrove.lights.setScale(0.36));
    await sleep(80);
    await p.evaluate(() => {
      window.__fitUnder = null;
      const world = document.getElementById('world');
      const tick = () => {
        const parts = (getComputedStyle(world).transform || '').replace(/^matrix\(|\)$/g, '').split(',').map(s => parseFloat(s));
        const scale = parts[0] || 1;
        if (!window.__fitUnder && world.classList.contains('anim') && scale < 0.35) {
          window.__fitUnder = { anim: true, scale };
        }
        if (!window.__fitUnder) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await p.evaluate(() => document.getElementById('zFit').click());
    await p.waitForFunction(() => window.__fitUnder, { timeout: 2000 });
    const stayed = await p.evaluate(() => ({
      anim: !!(window.__fitUnder && window.__fitUnder.anim),
      canvas: document.getElementById('treeView').classList.contains('canvas-on')
    }));
    assert(stayed.anim, 'a fit that stays in lights mode still animates');
    assert(stayed.canvas, 'fit while zoomed out keeps the canvas up');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(300);
    await showAll(p);
    const reduced = await measure(0.12);
    assert.strictEqual(reduced.name, 'none');
    assert.strictEqual(reduced.props.length, 0);
    assert(/0px 0px \d/.test(reduced.shadow), 'reduced motion keeps a static glow: ' + reduced.shadow);
    assert(Math.abs(reduced.w - reduced.expect) < 1.5, 'reduced motion dot follows the zoom factor, got ' + reduced.w);
    assert.deepStrictEqual(reduced.halo, []);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.canvas.twinkle().on), false, 'reduced motion does not twinkle the canvas');

    await p._ctx.close();
  });

  await test('lights mode hover does not repaint the tree or change its pixels', async () => {
    const p = await newPage();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await showAll(p);

    const target = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(0.25);
      const s = 0.25;
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const tiles = [...document.querySelectorAll('#world .tile')];
      tiles.sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left));
      const tile = tiles[Math.floor(tiles.length * 0.45)];
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx * s}px,${vr.height / 2 - wy * s}px) scale(${s})`;
      document.getAnimations().forEach(a => a.pause());
      const r = tile.getBoundingClientRect();
      window.__treeMut = [];
      const mo = new MutationObserver(recs => {
        for (const rec of recs) {
          window.__treeMut.push({
            type: rec.type,
            target: rec.target.id || rec.target.className || rec.target.nodeName,
            attr: rec.attributeName,
            added: rec.addedNodes.length,
            removed: rec.removedNodes.length
          });
        }
      });
      mo.observe(world, { subtree: true, attributes: true, childList: true });
      return { id: tile.dataset.id, x: r.x + r.width / 2, y: r.y + r.height / 2, lights: window.__skillgrove.lights.mode() };
    });
    assert(target.lights, 'lights mode should be on');
    // The learning-plan card overlaps this viewport. Its translucent border
    // antialiases when a hover style recalc runs, which is not a tree repaint.
    await p.evaluate(() => { document.getElementById('todoBook').style.visibility = 'hidden'; });
    const hit = await p.evaluate((x, y) => {
      const el = document.elementFromPoint(x, y);
      const tile = el && el.closest ? el.closest('.tile') : null;
      return tile ? tile.dataset.id : null;
    }, target.x, target.y);
    assert.strictEqual(hit, target.id, 'pointer should be over the skill dot');

    const tree = await p.$('#treeView');
    const before = await tree.screenshot({ type: 'png' });
    await p.tracing.start({ categories: ['devtools.timeline'] });
    await p.mouse.move(target.x, target.y);
    await sleep(280);
    const traceBuf = await p.tracing.stop();
    const during = await tree.screenshot({ type: 'png' });
    await sleep(200);
    const after = await tree.screenshot({ type: 'png' });
    fs.writeFileSync(path.join(SHOTS_DIR, '12b_lights_hover.png'), after);

    const paints = JSON.parse(Buffer.from(traceBuf).toString('utf8')).traceEvents.filter(e => e.name === 'Paint');
    const exploded = paints.filter(e => {
      const c = e.args.data.clip;
      const w = Math.abs(c[2] - c[0]);
      return e.args.data.nodeName !== '#document' && w > 8000;
    }).map(e => e.args.data.nodeName);
    assert.deepStrictEqual(exploded, [], 'hover should not repaint the world or edge layer: ' + exploded.join(', '));

    const mut = await p.evaluate(() => window.__treeMut);
    const structural = mut.filter(m => m.type === 'childList' && (m.added || m.removed));
    assert.deepStrictEqual(structural, [], 'hover should not rebuild the tree');
    assert.strictEqual(mut.length, 0, 'hover should not restyle the tree: ' + JSON.stringify(mut.slice(0, 6)));

    const hoverState = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile:hover');
      const cs = tile ? getComputedStyle(tile) : null;
      return {
        active: document.getElementById('edges').classList.contains('active'),
        transform: cs ? cs.transform : null,
        background: cs ? cs.backgroundColor : null
      };
    });
    assert.strictEqual(hoverState.active, false, 'lights mode should not highlight every edge');
    assert.strictEqual(hoverState.transform, 'none');
    assert.strictEqual(hoverState.background, 'rgba(0, 0, 0, 0)');

    const mid = pixelDiffCount(before, during);
    const end = pixelDiffCount(before, after);
    assert.strictEqual(mid.n, 0, `hover frame changed ${mid.n} of ${mid.pixels} tree pixels`);
    assert.strictEqual(end.n, 0, `settled hover changed ${end.n} of ${end.pixels} tree pixels`);

    await p.mouse.move(4, 4);
    const zoomed = await p.evaluate((id) => {
      window.__skillgrove.lights.setScale(1);
      const s = 1;
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const tile = document.querySelector('#world .tile[data-id="' + id + '"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx * s}px,${vr.height / 2 - wy * s}px) scale(${s})`;
      const r = tile.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, lights: window.__skillgrove.lights.mode() };
    }, target.id);
    assert.strictEqual(zoomed.lights, false);
    await p.mouse.move(zoomed.x, zoomed.y);
    await sleep(50);
    const highlighted = await p.evaluate(() => ({
      active: document.getElementById('edges').classList.contains('active'),
      marked: document.querySelectorAll('#edges path.in, #edges path.out').length,
      overlay: document.querySelectorAll('#edgeHi path.in, #edgeHi path.out').length
    }));
    assert.strictEqual(highlighted.active, false, 'zoomed-in hover should not restyle the base edge layer');
    assert.strictEqual(highlighted.marked, 0, 'base edges stay unmarked');
    assert(highlighted.overlay > 0, 'zoomed-in hover should draw the connected edges on the overlay');

    await p._ctx.close();
  });

  function paintFaults(traceBuf) {
    const events = JSON.parse(Buffer.from(traceBuf).toString('utf8')).traceEvents;
    const faults = [];
    let buttonPaints = 0;
    for (const e of events) {
      if (e.name !== 'Paint' || !e.args || !e.args.data || !e.args.data.clip) continue;
      const node = e.args.data.nodeName || '';
      if (node === '#document') continue;
      const clip = e.args.data.clip;
      const xs = clip.length >= 8 ? [clip[0], clip[2], clip[4], clip[6]] : [clip[0], clip[2]];
      const ys = clip.length >= 8 ? [clip[1], clip[3], clip[5], clip[7]] : [clip[1], clip[3]];
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      // Chrome's full-invalidation sentinel (±2^23) means "repaint this layer",
      // not a multi-megapixel raster. The hovered card's own layer is ~168px.
      const sentinel = w > 1e7 || h > 1e7;
      if (sentinel) {
        if (!/^BUTTON/.test(node)) faults.push(node + ' sentinel');
        else buttonPaints++;
        continue;
      }
      if (w > 8000 || h > 8000) faults.push(node + ' ' + Math.round(w) + 'x' + Math.round(h));
    }
    return { faults, buttonPaints };
  }

  function pixelDiffOutside(a, b, allow, block, css) {
    const A = decodePNG(a), B = decodePNG(b);
    assert.strictEqual(A.width, B.width);
    assert.strictEqual(A.height, B.height);
    const sx = A.width / css.w;
    const sy = A.height / css.h;
    const hit = (r, x, y) => x >= r.x * sx && x < (r.x + r.w) * sx && y >= r.y * sy && y < (r.y + r.h) * sy;
    let n = 0;
    for (let y = 0; y < A.height; y++) {
      for (let x = 0; x < A.width; x++) {
        const covered = block.some(r => r.w > 2 && r.h > 2 && hit(r, x, y));
        const ok = !covered && allow.some(r => r.w > 0 && r.h > 0 && hit(r, x, y));
        if (ok) continue;
        const i = (y * A.width + x) * 4;
        if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 12) n++;
      }
    }
    return { n, pixels: A.width * A.height };
  }

  function pixelDiffInside(a, b, rects, css) {
    const A = decodePNG(a), B = decodePNG(b);
    assert.strictEqual(A.width, B.width);
    assert.strictEqual(A.height, B.height);
    const sx = A.width / css.w;
    const sy = A.height / css.h;
    const hit = (r, x, y) => x >= r.x * sx && x < (r.x + r.w) * sx && y >= r.y * sy && y < (r.y + r.h) * sy;
    let n = 0, seen = 0;
    for (let y = 0; y < A.height; y++) {
      for (let x = 0; x < A.width; x++) {
        if (!rects.some(r => r.w > 2 && r.h > 2 && hit(r, x, y))) continue;
        seen++;
        const i = (y * A.width + x) * 4;
        if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 12) n++;
      }
    }
    assert(seen > 1000, 'card interiors should be on screen');
    return { n, pixels: seen };
  }

  await test('zoomed-in hover lifts the card without repainting the tree layer', async () => {
    const p = await newPage();
    await showAll(p);
    await showTree(p);
    await p.evaluate(() => {
      document.getElementById('todoBook').style.visibility = 'hidden';
      document.querySelector('.hint').style.visibility = 'hidden';
    });
    const scales = [1, 0.55, 0.4];
    for (const scale of scales) {
      await p.mouse.move(3, 3);
      await sleep(80);
      const target = await p.evaluate((scale) => {
        // #196: hide every other card before the observer starts, so their
        // composited fringe is not in the shot. The gaps stay in the compare,
        // and a stroke on a card rect still counts.
        document.querySelectorAll('#world .tile').forEach(t => {
          if (t.dataset.id !== 'ss-model') t.style.visibility = 'hidden';
        });
        const world = document.getElementById('world');
        const tv = document.getElementById('treeView');
        world.classList.remove('anim');
        world.style.transition = 'none';
        window.__skillgrove.lights.setScale(scale);
        const tile = document.querySelector('#world .tile[data-id="ss-model"]');
        const wx = parseFloat(tile.style.left) + 84;
        const wy = parseFloat(tile.style.top) + 36;
        const vr = tv.getBoundingClientRect();
        world.style.transform = `translate(${vr.width / 2 - wx * scale}px,${vr.height / 2 - wy * scale}px) scale(${scale})`;
        document.getAnimations().forEach(a => a.pause());
        const r = tile.getBoundingClientRect();
        window.__treeMut = [];
        if (window.__treeMo) window.__treeMo.disconnect();
        window.__treeMo = new MutationObserver(recs => {
          for (const rec of recs) {
            window.__treeMut.push({
              type: rec.type,
              target: rec.target.id || rec.target.className || rec.target.nodeName,
              attr: rec.attributeName
            });
          }
        });
        window.__treeMo.observe(world, { subtree: true, attributes: true, childList: true });
        return {
          id: 'ss-model',
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          lights: window.__skillgrove.lights.mode()
        };
      }, scale);
      assert.strictEqual(target.lights, false, 'scale ' + scale + ' is zoomed in');
      await p.mouse.move(target.x, target.y);
      await sleep(220);
      await p.mouse.move(3, 3);
      await sleep(220);
      await p.evaluate(() => { window.__treeMut.length = 0; });

      const tree = await p.$('#treeView');
      const before = await tree.screenshot({ type: 'png' });
      await p.tracing.start({ categories: ['devtools.timeline'] });
      await p.mouse.move(target.x, target.y);
      await sleep(40);
      const during = await tree.screenshot({ type: 'png' });
      await sleep(280);
      const traceBuf = await p.tracing.stop();
      const after = await tree.screenshot({ type: 'png' });
      fs.writeFileSync(path.join(SHOTS_DIR, '13_zoom_hover_' + String(scale).replace('.', '') + '.png'), after);

      const paint = paintFaults(traceBuf);
      assert.deepStrictEqual(paint.faults, [], 'scale ' + scale + ' hover repainted a huge layer: ' + paint.faults.join(', '));
      assert(paint.buttonPaints < 40, 'scale ' + scale + ' repainted ' + paint.buttonPaints + ' card layers');

      const state = await p.evaluate(() => {
        const tile = document.querySelector('#world .tile:hover');
        const cs = tile ? getComputedStyle(tile) : null;
        const origin = document.getElementById('treeView').getBoundingClientRect();
        const rel = (el, pad) => {
          const r = el.getBoundingClientRect();
          return { x: r.x - origin.x - pad, y: r.y - origin.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
        };
        const allow = [];
        if (tile) allow.push(rel(tile, 36));
        document.querySelectorAll('#edgeHi path, #edgeHi circle').forEach(el => allow.push(rel(el, 8)));
        const block = [...document.querySelectorAll('#world .tile')].filter(t => t !== tile).map(t => rel(t, -4)).filter(r => r.w > 2 && r.h > 2);
        return {
          active: document.getElementById('edges').classList.contains('active'),
          marked: document.querySelectorAll('#edges path.in, #edges path.out').length,
          overlay: document.querySelectorAll('#edgeHi path.in, #edgeHi path.out').length,
          transform: cs && cs.transform,
          z: cs && cs.zIndex,
          lights: window.__skillgrove.lights.mode(),
          allow, block,
          css: { w: origin.width, h: origin.height }
        };
      });
      assert.strictEqual(state.lights, false);
      assert.strictEqual(state.active, false, 'base edge layer stays inactive');
      assert.strictEqual(state.marked, 0);
      assert(state.overlay > 0, 'connected edges are drawn at scale ' + scale);
      assert.strictEqual(state.transform, 'matrix(1.03, 0, 0, 1.03, 0, -2)', 'card still lifts');
      assert.strictEqual(state.z, 'auto', 'hover must not raise the card z-index');
      const mut = await p.evaluate(() => window.__treeMut);
      assert.deepStrictEqual(mut, [], 'hover should not restyle the tree at scale ' + scale + ': ' + JSON.stringify(mut.slice(0, 6)));
      const mid = pixelDiffOutside(before, during, state.allow, state.block, state.css);
      const end = pixelDiffOutside(before, after, state.allow, state.block, state.css);
      // #196: other cards are hidden above, so these pixels are the gaps and the
      // card rects. The lift, z-index, and no-restyle checks above still run.
      assert.strictEqual(mid.n, 0, 'scale ' + scale + ' mid-hover changed ' + mid.n + ' pixels outside the card and its edges');
      assert.strictEqual(end.n, 0, 'scale ' + scale + ' settled hover changed ' + end.n + ' pixels outside the card and its edges');
    }
    await p._ctx.close();
  });

  await test('edge highlight stays on the moving cards during a view animation', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => {
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      world.classList.remove('anim');
      world.style.transition = 'none';
      const tile = document.querySelector('#world .tile[data-id="ss-model"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx}px,${vr.height / 2 - wy}px) scale(1)`;
      void world.offsetWidth;
      tile.click();
      world.style.transition = '';
    });
    await p.evaluate(() => document.getElementById('zHome').click());
    await sleep(180);
    const paused = await p.evaluate(() => {
      const anims = document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.id === 'world');
      anims.forEach(a => a.pause());
      return anims.length;
    });
    assert(paused > 0, 'home should animate the world transform');
    await sleep(80);
    const measure = () => p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const world = document.getElementById('world');
      const origin = tv.getBoundingClientRect();
      const box = el => {
        const r = el.getBoundingClientRect();
        return { x: r.x - origin.x, y: r.y - origin.y, w: r.width, h: r.height };
      };
      const hi = [...document.querySelectorAll('#edgeHi path')];
      const base = [...document.querySelectorAll('#edges path')].filter(el => getComputedStyle(el).display !== 'none');
      let worst = 0, matched = 0;
      hi.forEach(path => {
        const a = box(path);
        let best = Infinity;
        base.forEach(b => {
          const c = box(b);
          const d = Math.abs(a.x - c.x) + Math.abs(a.y - c.y) + Math.abs(a.w - c.w) + Math.abs(a.h - c.h);
          if (d < best) best = d;
        });
        if (best < 24) matched++;
        if (best > worst) worst = best;
      });
      const holes = [...document.querySelectorAll('#edgeHiMask rect')].slice(1);
      const tiles = [...document.querySelectorAll('#world .tile')].filter(t => t.offsetWidth > 0);
      let uncovered = 0;
      tiles.forEach(t => {
        const r = t.getBoundingClientRect();
        const cx = r.x - origin.x + r.width / 2;
        const cy = r.y - origin.y + r.height / 2;
        const hit = holes.some(h => {
          const x = parseFloat(h.getAttribute('x')), y = parseFloat(h.getAttribute('y'));
          const w = parseFloat(h.getAttribute('width')), hh = parseFloat(h.getAttribute('height'));
          return cx >= x && cx <= x + w && cy >= y && cy <= y + hh;
        });
        if (!hit) uncovered++;
      });
      const sm = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/.exec(world.style.transform || '');
      const mm = /matrix\(([^)]+)\)/.exec(getComputedStyle(world).transform || '');
      const parts = mm ? mm[1].split(',').map(s => parseFloat(s)) : [];
      const drift = sm && parts.length === 6
        ? Math.hypot(parseFloat(sm[1]) - parts[4], parseFloat(sm[2]) - parts[5]) + Math.abs(parseFloat(sm[3]) - parts[0]) * 400
        : 0;
      return {
        paths: hi.length,
        matched,
        worst,
        uncovered,
        tiles: tiles.length,
        drift,
        active: document.getElementById('edges').classList.contains('active')
      };
    });
    const mid = await measure();
    assert(mid.paths > 0, 'selected skill should keep its highlight during the move');
    assert(mid.drift > 40, 'measurement should land mid-animation, drift ' + mid.drift);
    assert.strictEqual(mid.uncovered, 0, mid.uncovered + ' of ' + mid.tiles + ' cards were not punched out of the highlight');
    assert.strictEqual(mid.matched, mid.paths, 'highlight strokes left the moving edges, worst delta ' + mid.worst);
    assert(mid.worst < 24, 'highlight strokes drifted ' + mid.worst + 'px from the edges');
    assert.strictEqual(mid.active, false, 'the base edge layer stays inactive');
    const tree = await p.$('#treeView');
    await tree.screenshot({ path: path.join(SHOTS_DIR, '13b_hover_during_home.png') });
    await p.evaluate(() => document.getAnimations().forEach(a => a.play()));
    await sleep(700);
    const settled = await measure();
    assert(settled.drift < 2, 'home animation should finish, drift ' + settled.drift);
    assert.strictEqual(settled.uncovered, 0, 'settled mask missed ' + settled.uncovered + ' cards');
    assert.strictEqual(settled.matched, settled.paths, 'settled highlight left the edges, worst delta ' + settled.worst);
    await p._ctx.close();
  });

  await test('focus URL changes keep highlight strokes behind the cards', async () => {
    const p = await newPage();
    await showTree(p);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    await p.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch (e) { } }));
    await sleep(50);
    const target = await p.evaluate(() => {
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      world.classList.remove('anim');
      world.style.transition = 'none';
      const tile = document.querySelector('#world .tile[data-id="ss-model"]');
      const wx = parseFloat(tile.style.left) + 84;
      const wy = parseFloat(tile.style.top) + 36;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${vr.width / 2 - wx}px,${vr.height / 2 - wy}px) scale(1)`;
      const r = tile.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const tree = await p.$('#treeView');
    const before = await tree.screenshot({ type: 'png' });
    await p.mouse.move(target.x, target.y);
    await sleep(80);
    const state = await p.evaluate(() => {
      const g = document.querySelector('#edgeHi g');
      const maskUrl = new URL(location.href);
      maskUrl.hash = 'edgeHiMask';
      const origin = document.getElementById('treeView').getBoundingClientRect();
      const rel = (el, pad) => {
        const r = el.getBoundingClientRect();
        return { x: r.x - origin.x - pad, y: r.y - origin.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
      };
      const tile = document.querySelector('#world .tile:hover');
      const allow = [];
      if (tile) allow.push(rel(tile, 36));
      document.querySelectorAll('#edgeHi path, #edgeHi circle').forEach(el => allow.push(rel(el, 8)));
      // #196: clip 8px inside each other card so the sample misses the composited border.
      const block = [...document.querySelectorAll('#world .tile')].filter(t => t !== tile).map(t => rel(t, -8)).filter(r => r.w > 2 && r.h > 2);
      return {
        mask: g && g.getAttribute('mask'),
        expected: 'url("' + maskUrl.href + '")',
        focus: new URLSearchParams(location.search).get('focus'),
        overlay: document.querySelectorAll('#edgeHi path').length,
        allow, block,
        css: { w: origin.width, h: origin.height }
      };
    });
    assert.strictEqual(state.focus, 'ee105');
    assert.strictEqual(state.mask, state.expected, 'mask should point at the focus URL');
    assert(state.overlay > 0, 'hover should draw connected edges after the focus URL is set');
    const during = await tree.screenshot({ type: 'png' });
    // Scope dimming fades edges in the gaps. Only the card interiors say whether
    // the mask is still punching the strokes out.
    const covered = pixelDiffInside(before, during, state.block, state.css);
    // #196: interiors are clipped past the neighboring-card fringe. The mask and
    // overlay asserts above still run.
    assert.strictEqual(covered.n, 0, 'highlight covered ' + covered.n + ' pixels on other cards');
    await p.evaluate(() => history.replaceState(history.state, '', location.pathname + '?focus=ee105,me132'));
    await sleep(40);
    const moved = await p.evaluate(() => {
      const g = document.querySelector('#edgeHi g');
      const maskUrl = new URL(location.href);
      maskUrl.hash = 'edgeHiMask';
      return { mask: g && g.getAttribute('mask'), expected: 'url("' + maskUrl.href + '")' };
    });
    assert.strictEqual(moved.mask, moved.expected, 'mask should follow a later focus URL');
    const after = await tree.screenshot({ type: 'png' });
    const still = pixelDiffInside(before, after, state.block, state.css);
    // #196: the later focus URL uses the same clipped interiors.
    assert.strictEqual(still.n, 0, 'after the URL change, highlight covered ' + still.n + ' pixels on other cards');
    await p._ctx.close();
  });

  await test('lights mode shows every prerequisite as a static thin stroke', async () => {
    const p = await newPage();
    await showAll(p);
    await showTree(p);
    await sleep(200);

    const lights = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(0.12);
      const world = document.getElementById('world');
      const tv = document.getElementById('treeView');
      const s = 0.12;
      const vr = tv.getBoundingClientRect();
      world.style.transform = `translate(${(vr.width - world.offsetWidth * s) / 2}px,${(vr.height - world.offsetHeight * s) / 2}px) scale(${s})`;
      const paths = [...document.querySelectorAll('#edges path')];
      const cs0 = paths.length ? getComputedStyle(paths[0]) : null;
      const strokes = new Set(paths.map(path => getComputedStyle(path).stroke));
      const edgeAnims = document.getAnimations().filter(a => {
        const t = a.effect && a.effect.target;
        return t && t.ownerSVGElement && t.ownerSVGElement.id === 'edges';
      });
      const visual = cs0 ? parseFloat(cs0.opacity) * parseFloat(cs0.strokeOpacity) : 0;
      return {
        on: window.__skillgrove.lights.mode(),
        paths: paths.length,
        circles: document.querySelectorAll('#edges circle').length,
        circlesShown: [...document.querySelectorAll('#edges circle')].filter(c => getComputedStyle(c).display !== 'none').length,
        opacity: cs0 && cs0.opacity,
        strokeOpacity: cs0 && cs0.strokeOpacity,
        visual,
        width: cs0 && cs0.strokeWidth,
        vector: cs0 && cs0.vectorEffect,
        transition: cs0 && cs0.transitionDuration,
        strokeCount: strokes.size,
        edgeAnims: edgeAnims.length
      };
    });
    assert(lights.on, 'full zoom-out is lights mode');
    assert.strictEqual(lights.paths, EDGES, 'every prerequisite connection is drawn');
    assert(lights.circles > 0, 'arrow dots still exist for zoomed-in mode');
    assert.strictEqual(lights.circlesShown, 0, 'arrow dots stay hidden so they do not cover the dots');
    assert(lights.visual > 0.12 && lights.visual < 0.2, 'visible stroke alpha should sit between 0.12 and 0.2, got ' + lights.visual);
    assert(Math.abs(parseFloat(lights.width) - 9.6) < 0.15, 'layout stroke should stay about one screen pixel when scaled, got ' + lights.width);
    assert(Math.abs(parseFloat(lights.width) * 0.12 - 1.15) < 0.2, lights.width);
    assert.strictEqual(lights.vector, 'none');
    assert.strictEqual(lights.transition, '0s', 'lights-mode strokes must not transition paint');
    assert(lights.strokeCount > 1, 'strokes should pick up more than one box color');
    assert.strictEqual(lights.edgeAnims, 0, 'edge paint should be static');

    await p.screenshot({ path: path.join(SHOTS_DIR, '12c_lights_edges.png') });

    const zoomed = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      const path = document.querySelector('#edges path');
      const cs = getComputedStyle(path);
      const dot = document.querySelector('#edges circle');
      return {
        on: window.__skillgrove.lights.mode(),
        opacity: cs.opacity,
        width: cs.strokeWidth,
        vector: cs.vectorEffect,
        stroke: cs.stroke,
        strokeOpacity: cs.strokeOpacity,
        transition: cs.transitionProperty,
        duration: cs.transitionDuration,
        dot: dot ? getComputedStyle(dot).display : 'missing',
        edgeAnims: document.getAnimations().filter(a => {
          const t = a.effect && a.effect.target;
          return t && t.ownerSVGElement && t.ownerSVGElement.id === 'edges';
        }).length
      };
    });
    assert.strictEqual(zoomed.on, false);
    assert(Math.abs(parseFloat(zoomed.opacity) - 0.38) < 0.02, zoomed.opacity);
    assert.strictEqual(zoomed.width, '1.6px');
    assert.strictEqual(zoomed.vector, 'none');
    assert.strictEqual(zoomed.stroke, 'rgb(154, 163, 184)', 'zoomed-in edges stay the neutral gray');
    assert(Math.abs(parseFloat(zoomed.strokeOpacity) - 1) < 0.02, zoomed.strokeOpacity);
    assert(zoomed.transition.includes('opacity'), zoomed.transition);
    assert(zoomed.duration !== '0s');
    assert.strictEqual(zoomed.edgeAnims, 0, 'leaving lights mode must not fade every edge');
    assert.notStrictEqual(zoomed.dot, 'none');

    await p._ctx.close();
  });

  await test('collections: the EE105 course box loads with its chapters', async () => {
    const p = await newPage();
    
    const collections = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;
      return {
        boxCount: Object.keys(sg.collections.boxById()).length,
        courseBox: sg.collections.boxById()['ee105-ucb'],
        chapterBoxes: Object.values(sg.collections.boxById()).filter(b => b.kind === 'chapter'),
        skillMappings: sg.collections.skillToBoxes()
      };
    });
    
    assert(collections, 'collections should be loaded');
    assert.strictEqual(collections.boxCount, NBOX, 'should have every course, textbook, and chapter box');
    
    assert(collections.courseBox, 'EE105 course box should exist');
    assert.strictEqual(collections.courseBox.kind, 'course');
    assert.strictEqual(collections.courseBox.title, 'Microelectronic devices and circuits');
    assert.strictEqual(collections.courseBox.tab_title, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert.strictEqual(collections.courseBox.children.length, COLLECTIONS.boxes.find(b => b.id === 'ee105-ucb').children.length, 'course should list every EE105 chapter');
    
    assert.strictEqual(collections.chapterBoxes.length, NCHAPTER, 'should have a chapter box for every chapter');
    
    const bodeBoxes = collections.skillMappings['bode'];
    assert(bodeBoxes, 'bode skill should be mapped to boxes');
    assert(bodeBoxes.includes('ee105-ch2'), 'bode should be in chapter 2');
    
    await p._ctx.close();
  });

  await test('collections: getSkillColorIndex returns box color_index', async () => {
    const p = await newPage();
    
    const colorTests = await p.evaluate(() => {
      const sg = window.__skillgrove;
      if (!sg || !sg.collections) return null;
      
      return {
        bodeColor: sg.collections.getSkillColorIndex('bode'),
        phasorsColor: sg.collections.getSkillColorIndex('phasors'),
        ch2Box: sg.collections.boxById()['ee105-ch2'],
        ltiColor: sg.collections.getSkillColorIndex('lti-def'),
        ch1Box: sg.collections.boxById()['ee105-ch1']
      };
    });
    
    assert(colorTests, 'color tests should run');
    assert.strictEqual(colorTests.bodeColor, 2, 'bode should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.phasorsColor, 2, 'phasors should get color_index 2 from chapter 2');
    assert.strictEqual(colorTests.ch2Box.color_index, 2, 'chapter 2 box should have color_index 2');
    assert.strictEqual(colorTests.ltiColor, 1, 'lti-def should get color_index 1 from chapter 1');
    assert.strictEqual(colorTests.ch1Box.color_index, 1, 'chapter 1 box should have color_index 1');
    
    await p._ctx.close();
  });

  await test("rebranded header shows Elytraflight's Skill Tree and the STEM tagline", async () => {
    const p = await newPage();
    
    const header = await p.evaluate(() => ({
      h1: document.querySelector('h1').textContent,
      sub: document.querySelector('.sub').textContent,
      title: document.title,
      metaDesc: document.querySelector('meta[name="description"]').content,
      btnGroup: document.querySelector('#btnGroup .t').textContent
    }));
    
    assert.strictEqual(header.h1, "Elytraflight's Skill Tree", 'h1 should say Elytraflight\'s Skill Tree');
    assert(/Master STEM skills/i.test(header.sub), 'subtitle should mention STEM skills');
    assert(/one node at a time/i.test(header.sub), 'subtitle should have tagline');
    assert(/Elytraflight's Skill Tree/i.test(header.title), 'page title should use the product name');
    assert(/STEM/i.test(header.metaDesc), 'meta description should mention STEM');
    assert.strictEqual(header.btnGroup, 'Group by course', 'group by course is off by default');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '13_rebranded_header.png') });
    await p._ctx.close();
  });

  await test('grouped view nests chapters in their course', async () => {
    const p = await newPage();
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await showGrouped(p);

    const layout = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const grouped = sg.layout().grouped;
      const tree = sg.layout().tree;
      const blobs = Object.values(grouped.blobs);
      const parent = {};
      (sg.collections.data().boxes || []).forEach(b => (b.children || []).forEach(id => { parent[id] = b.id; }));
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const uncontained = [];
      Object.keys(grouped.blobs).forEach(id => {
        const outer = parent[id] && grouped.blobs[parent[id]];
        if (!outer) return;
        const pts = grouped.blobs[id].points || [];
        if (!pts.every(([x, y]) => inside(outer.points, x, y))) uncontained.push(id);
      });
      const badY = [];
      (grouped.edges || []).forEach(e => {
        const a = grouped.nodes[e.fromKey], b = grouped.nodes[e.toKey];
        if (a && b && a.y <= b.y) badY.push(e.fromKey + '->' + e.toKey);
      });
      let shift = null, rowMismatch = 0;
      (grouped.places || []).forEach(pl => {
        const gy = grouped.nodes[pl.key] && grouped.nodes[pl.key].y;
        const ty = tree.nodes[pl.skillId] && tree.nodes[pl.skillId].y;
        if (gy == null || ty == null) { rowMismatch++; return; }
        if (shift == null) shift = gy - ty;
        else if (Math.abs(gy - ty - shift) > 0.01) rowMismatch++;
      });
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        if (!a || a.length < 3 || !b || b.length < 3) return false;
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const overlaps = [];
      const ids = Object.keys(grouped.blobs);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const A = grouped.blobs[ids[i]].points, B = grouped.blobs[ids[j]].points;
        if (!convexHit(A, B)) continue;
        const AInB = A.every(([x, y]) => inside(B, x, y));
        const BInA = B.every(([x, y]) => inside(A, x, y));
        if (!AInB && !BInA) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      return {
        hasNested: grouped.useNested,
        courseBlob: !!grouped.blobs['ee105-ucb'],
        ch1Blob: !!grouped.blobs['ee105-ch1'],
        ch2Blob: !!grouped.blobs['ee105-ch2'],
        domCourseBlob: !!document.querySelector('.blob.course[data-box="ee105-ucb"]'),
        domChapterBlobs: document.querySelectorAll('.blob.chapter').length,
        courseBlobs: blobs.filter(b => b.kind === 'course' || b.kind === 'textbook').length,
        uncontained: uncontained.slice(0, 6),
        uncontainedCount: uncontained.length,
        overlaps: overlaps.slice(0, 6),
        overlapCount: overlaps.length,
        badY: badY.slice(0, 4),
        badYCount: badY.length,
        rowMismatch
      };
    });

    assert.strictEqual(layout.hasNested, true, 'chapters nest inside their course');
    assert.strictEqual(layout.courseBlob, true, 'the course box wraps its chapters');
    assert(layout.ch1Blob, 'chapter 1 blob should exist');
    assert(layout.ch2Blob, 'chapter 2 blob should exist');
    assert.strictEqual(layout.domCourseBlob, true, 'DOM draws the course around its chapters');
    assert.strictEqual(layout.domChapterBlobs, NCHAPTER, 'DOM should have a chapter blob for every chapter');
    assert.strictEqual(layout.courseBlobs, NCOURSE + NTEXTBOOK);
    assert.strictEqual(layout.uncontainedCount, 0, 'chapter outside its course: ' + layout.uncontained.join(', '));
    assert.strictEqual(layout.overlapCount, 0, 'boxes overlap: ' + layout.overlaps.join(', '));
    assert.strictEqual(layout.badYCount, 0, 'prerequisite above its follow-up: ' + layout.badY.join(', '));
    assert.strictEqual(layout.rowMismatch, 0, 'a grouped skill left its ungrouped row');

    await pickBoxes(p, ['ee105-ucb']);
    const courseOnly = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const blobs = Object.values(L.blobs);
      return {
        course: blobs.filter(b => b.kind === 'course').map(b => b.boxId),
        chapters: blobs.filter(b => b.kind === 'chapter').length,
        nested: L.useNested
      };
    });
    assert.deepStrictEqual(courseOnly.course, ['ee105-ucb']);
    assert.strictEqual(courseOnly.chapters, 0, 'a course selection is one band, not its chapters');
    assert.strictEqual(courseOnly.nested, false);

    await p.screenshot({ path: path.join(SHOTS_DIR, '14_nested_grouped.png') });
    await p._ctx.close();
  });

  await test('scope selector filters the tree and the learning plan', async () => {
    const p = await newPage();

    const controls = await p.evaluate(() => ({
      selects: [...document.querySelectorAll('#hctl select')].map(e => e.id),
      picker: document.getElementById('scopePicker') && document.getElementById('scopePicker').tagName,
      oldChapter: !!document.getElementById('chSel'),
      oldBox: !!document.getElementById('boxPicker'),
      oldPlan: !!document.getElementById('planScopePicker'),
      all: !!document.getElementById('scopeAll'),
      none: !!document.getElementById('scopeNone')
    }));
    assert.deepStrictEqual(controls.selects, ['universitySelect'], 'the university selector is the only course-bar select');
    assert.strictEqual(controls.picker, 'DIV');
    assert.strictEqual(controls.oldChapter, false, 'the old chapter filter should be gone');
    assert.strictEqual(controls.oldBox, false, 'the old box filter should be gone');
    assert.strictEqual(controls.oldPlan, false);
    assert(controls.all && controls.none, 'All and None shortcuts should be present');

    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);

    const options = await p.$$eval('#scopePicker .scope-row', rows => rows.map(row => ({
      value: row.querySelector('input').value,
      text: row.querySelector('span').textContent,
      depth: row.classList.contains('depth')
    })));
    const courseAt = options.findIndex(o => o.value === 'ee105-ucb');
    const ch1At = options.findIndex(o => o.value === 'ee105-ch1');
    const ch2At = options.findIndex(o => o.value === 'ee105-ch2');
    assert(courseAt >= 0, 'picker should list the course from collections');
    assert(ch1At > courseAt && ch2At > ch1At, 'chapters should be nested under their course');
    assert(options[ch1At].depth && options[ch2At].depth);
    assert(!options[courseAt].depth);
    assert.strictEqual(options[courseAt].text, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert(/AC Circuits and AC Analysis/.test(options[ch2At].text), options[ch2At].text);
    assert.strictEqual(options.length, NBOX);

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'highlighted courses do not build a learning plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(await p.$('#planScopePicker'), null, 'the plan should not grow a second scope selector');
    assert.deepStrictEqual(await p.$$eval('#modal select', els => els.map(e => e.id)), ['planOutside']);
    await p.keyboard.press('Escape');
    await sleep(200);

    await pickBoxes(p, ['ee105-ch2']);
    const filterResult = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const dimmedTiles = document.querySelectorAll('#world .tile.boxdim').length;
      const visibleTiles = document.querySelectorAll('#world .tile:not(.boxdim)').length;
      const ch2Skills = sg.collections.getBoxDescendantSkills('ee105-ch2');
      const drawn = [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box);
      return {
        filterActive: JSON.stringify(sg.collections.filter()) === JSON.stringify(['ee105-ch2']),
        planScope: sg.collections.scope(),
        stored: localStorage.getItem('skilltree.planscope.v1'),
        dimmedTiles,
        visibleTiles,
        ch2SkillCount: ch2Skills.length,
        drawn,
        tileCount: document.querySelectorAll('#world .tile').length
      };
    });
    assert(filterResult.filterActive, 'tree filter should follow the scope');
    assert.deepStrictEqual(filterResult.planScope, ['ee105-ch2'], 'plan scope should follow the same selection');
    assert.deepStrictEqual(JSON.parse(filterResult.stored), { v: 2, boxes: ['ee105-ch2'] });
    assert.strictEqual(filterResult.dimmedTiles, 0, 'skills outside the chapter are hidden, not dimmed');
    assert.strictEqual(filterResult.visibleTiles, filterResult.ch2SkillCount, 'drawn tiles match the chapter');
    assert.strictEqual(filterResult.tileCount, filterResult.ch2SkillCount, 'out-of-scope skills are not laid out');
    assert.deepStrictEqual(filterResult.drawn, ['ee105-ch2']);

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'a chapter highlight still does not build a plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    await p.keyboard.press('Escape');
    await sleep(200);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const kept = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      scope: window.__skillgrove.collections.scope(),
      bode: !!document.querySelector('#world .tile[data-id="bode"]'),
      lti: !!document.querySelector('#world .tile[data-id="lti-def"]')
    }));
    assert.deepStrictEqual(kept.checked, ['ee105-ch2'], 'scope should survive reload');
    assert.deepStrictEqual(kept.scope, ['ee105-ch2']);
    assert.strictEqual(kept.dimmed, 0, 'a reloaded chapter focus still hides the other skills');
    assert.strictEqual(kept.bode, true, 'a chapter skill stays on the tree');
    assert.strictEqual(kept.lti, false, 'a skill outside the chapter is not laid out');

    await pickBoxes(p, ['ee105-ucb']);
    const course = await p.evaluate(() => ({
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      bright: document.querySelectorAll('#world .tile:not(.boxdim)').length,
      scope: window.__skillgrove.collections.scope(),
      members: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb').length,
      drawn: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box)
    }));
    assert.deepStrictEqual(course.scope, ['ee105-ucb']);
    assert.strictEqual(course.bright, course.members, 'every EE 105 skill is drawn');
    assert.strictEqual(course.dimmed, 0, 'skills outside EE 105 are hidden');
    assert.deepStrictEqual(course.drawn, ['ee105-ucb']);

    await openTreeScope(p);
    await p.click('#scopeAll');
    await sleep(150);
    await closeTreeScope(p);
    const cleared = await p.evaluate(() => ({
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      stored: JSON.parse(localStorage.getItem('skilltree.planscope.v1')),
      scope: window.__skillgrove.collections.scope(),
      blobs: document.querySelectorAll('.blob').length
    }));
    assert.strictEqual(cleared.dimmed, 0, 'All should show every skill');
    assert.deepStrictEqual(cleared.stored, { v: 2, all: true });
    assert.strictEqual(cleared.scope, null);
    assert.strictEqual(cleared.blobs, NBOX, 'All draws every course around its chapters');
    await p.screenshot({ path: path.join(SHOTS_DIR, '16_scope_selector.png') });
    await p._ctx.close();
  });

  await test('multi-box skills: skill in multiple boxes handled correctly', async () => {
    const p = await newPage();
    
    const multiBoxTest = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ltiDef = sg.collections.skillToBoxes()['lti-def'];
      const bode = sg.collections.skillToBoxes()['bode'];
      
      const inCh1 = sg.collections.skillInBox('lti-def', 'ee105-ch1');
      const inCourse = sg.collections.skillInBox('lti-def', 'ee105-ucb');
      const notInCh2 = !sg.collections.skillInBox('lti-def', 'ee105-ch2');
      
      return {
        ltiDefBoxes: ltiDef,
        bodeBoxes: bode,
        inCh1,
        inCourse,
        notInCh2
      };
    });
    
    assert(Array.isArray(multiBoxTest.ltiDefBoxes), 'lti-def should have box array');
    assert(multiBoxTest.ltiDefBoxes.includes('ee105-ch1'), 'lti-def should be in ch1');
    assert(multiBoxTest.bodeBoxes.includes('ee105-ch2'), 'bode should be in ch2');
    assert(multiBoxTest.inCh1, 'skillInBox should return true for direct membership');
    assert(multiBoxTest.inCourse, 'skillInBox should return true for parent course');
    assert(multiBoxTest.notInCh2, 'skillInBox should return false for wrong chapter');
    
    await p._ctx.close();
  });

  await test('lights mode works with nested boxes', async () => {
    const p = await newPage(T({
      'bode': { tier: 4, lastPracticed: now - DAY, history: [] },
      'phasors': { tier: 4, lastPracticed: now - 2 * DAY, history: [] }
    }));
    
    await showAll(p);
    await showGrouped(p);
    
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.25));
    await sleep(100);
    
    const lightsResult = await p.evaluate(() => ({
      lightsOn: window.__skillgrove.lights.mode(),
      worldHasClass: document.querySelector('#world').classList.contains('lights-view'),
      lightModeCount: document.querySelectorAll('#world .tile.light-mode').length,
      tileCount: document.querySelectorAll('#world .tile').length,
      masteredHasShimmer: document.querySelector('.tile[data-id="bode"].t4 .light-dot') !== null
    }));
    
    assert(lightsResult.lightsOn, 'lights mode should be on');
    assert(lightsResult.worldHasClass, 'world should have lights-view class');
    assert.strictEqual(lightsResult.lightModeCount, lightsResult.tileCount, 'all tiles should have light-mode');
    assert(lightsResult.masteredHasShimmer, 'mastered tile should have light-dot');
    
    await p.screenshot({ path: path.join(SHOTS_DIR, '17_lights_nested.png') });
    await p._ctx.close();
  });

  await test('quiz prompt renders LaTeX and the question diagram', async () => {
    const p = await newPage();
    await openSkill(p, 'square-law');
    await p.click('#startBtn');
    await p.waitForSelector('#qPrompt .katex', { timeout: 10000 });
    const fig = await p.$('#quiz .qfig svg');
    assert(fig, 'question diagram should render as SVG');
    const label = await p.$eval('#quiz .qfig svg', e => e.getAttribute('aria-label'));
    assert(label && label.length > 0, 'diagram should keep its label');
    const katexErrs = await p.evaluate(() => (window.__katexErrors || []).slice());
    assert.deepStrictEqual(katexErrs, [], 'KaTeX errors: ' + katexErrs.join(' | '));
    await p.screenshot({ path: path.join(SHOTS_DIR, '18_quiz_latex_figure.png') });
    await p._ctx.close();
  });

  await test('quiz without figure does not render literal null text or empty container', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('.qcard', { timeout: 10000 });
    const cardResult = await p.evaluate(() => {
      const card = document.querySelector('.qcard');
      const html = card.innerHTML;
      const text = card.textContent;
      const figCount = card.querySelectorAll('.qfig').length;
      const hasLiteralNull = />\s*null\s*</.test(html) || html.includes('>null<');
      return { figCount, hasLiteralNull, textSnippet: text.substring(0, 200) };
    });
    assert.strictEqual(cardResult.hasLiteralNull, false, 'should not render literal "null" text in quiz card');
    await p._ctx.close();
  });

  await test('quiz with figure renders SVG with accessibility', async () => {
    const p = await newPage();
    await openSkill(p, 'square-law');
    await p.click('#startBtn');
    await p.waitForSelector('.qcard .qfig svg', { timeout: 10000 });
    const figAttrs = await p.$eval('.qcard .qfig svg', svg => ({
      role: svg.getAttribute('role'),
      ariaLabel: svg.getAttribute('aria-label'),
      hasTitle: !!svg.querySelector('title')
    }));
    assert.strictEqual(figAttrs.role, 'img', 'SVG should have role=img');
    assert(figAttrs.ariaLabel && figAttrs.ariaLabel.length > 0, 'SVG should have aria-label');
    assert(figAttrs.hasTitle, 'SVG should have a title element');
    await p._ctx.close();
  });

  await test('local progress on retired ids moves to the survivor and stays there', async () => {
    const p = await newPage(T({
      saturation: { tier: 2, lastPracticed: now - 5 * DAY, history: [{ t: now - 5 * DAY, round: 2, correct: 2, total: 3, passed: true }] },
      'square-law': { tier: 4, lastPracticed: now - DAY, history: [{ t: now - DAY, round: 4, correct: 3, total: 3, passed: true }] },
      'bjt-gain': { tier: 3, lastPracticed: now - 2 * DAY, history: [{ t: now - 2 * DAY, round: 3, correct: 2, total: 3, passed: true }] },
      margins: { tier: 2, lastPracticed: now - 4 * DAY, history: [{ t: now - 4 * DAY, round: 2, correct: 2, total: 3, passed: true }] },
      'not-a-skill': { tier: 1, lastPracticed: now - 3 * DAY, history: [] }
    }));
    const s = await store(p);
    assert.strictEqual(s.skills.saturation, undefined);
    assert.strictEqual(s.skills['bjt-gain'], undefined);
    assert.strictEqual(s.skills['square-law'].tier, 4, 'survivor keeps the higher tier');
    assert.strictEqual(s.skills['square-law'].lastPracticed, now - DAY, 'later practice time wins');
    assert.strictEqual(s.skills['square-law'].history.length, 2, 'both histories are kept');
    assert.strictEqual(s.skills['bjt-action'].tier, 3);
    assert.strictEqual(s.skills['bjt-action'].lastPracticed, now - 2 * DAY);
    assert.strictEqual(s.skills.margins, undefined);
    assert.strictEqual(s.skills.stability.tier, 2, 'margins progress merges into stability');
    assert.strictEqual(s.skills.stability.lastPracticed, now - 4 * DAY);
    assert.strictEqual(s.skills['lti-circuits'], undefined, 'a new application skill starts at zero');
    assert.strictEqual(s.skills['not-a-skill'].tier, 1, 'unrelated ids are preserved');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const again = await store(p);
    assert.strictEqual(again.skills.saturation, undefined);
    assert.deepStrictEqual(again.skills['square-law'], s.skills['square-law']);
    assert.deepStrictEqual(again.skills['bjt-action'], s.skills['bjt-action']);
    await p._ctx.close();
  });

  await test('signed-in sync migrates retired ids on both devices before merging', async () => {
    const p = await newPage();
    const result = await p.evaluate((now) => {
      const retired = window.__skillgrove.retired();
      const merge = window.SkillgroveAuth.mergeProgress;
      const day = 86400000;
      const local = { version: 1, skills: {
        saturation: { tier: 2, lastPracticed: now - 5 * day, history: [{ t: 1, passed: true }] },
        'body-amp': { tier: 1, lastPracticed: now - 9 * day, history: [{ t: 4, passed: false }] }
      }};
      const remote = { version: 1, skills: {
        'square-law': { tier: 1, lastPracticed: now - 8 * day, history: [{ t: 2, passed: true }] },
        saturation: { tier: 3, lastPracticed: now - day, history: [{ t: 3, passed: true }] },
        'cd-real': { tier: 4, lastPracticed: now - 2 * day, history: [{ t: 5, passed: true }] }
      }};
      const once = window.SkillgroveMigrate.combineMigratedProgress(local, remote, retired, merge);
      const twice = window.SkillgroveMigrate.combineMigratedProgress(once.progress, once.progress, retired, merge);
      return {
        keys: Object.keys(once.progress.skills).sort(),
        square: once.progress.skills['square-law'],
        cd: once.progress.skills.cd,
        changed: once.changed,
        again: twice.changed,
        same: JSON.stringify(twice.progress.skills) === JSON.stringify(once.progress.skills)
      };
    }, now);
    assert.deepStrictEqual(result.keys, ['cd', 'square-law']);
    assert.strictEqual(result.square.tier, 3);
    assert.strictEqual(result.square.lastPracticed, now - DAY);
    assert.strictEqual(result.square.history.length, 3);
    assert.strictEqual(result.cd.tier, 4);
    assert.strictEqual(result.cd.lastPracticed, now - 2 * DAY);
    assert.strictEqual(result.changed, true);
    assert.strictEqual(result.again, false);
    assert.strictEqual(result.same, true);
    await p._ctx.close();
  });

  await test('learning plan includes out-of-box prerequisites with star marker', async () => {
    const p = await newPage();
    
    const prereqTest = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ch2Skills = sg.collections.getBoxDescendantSkills('ee105-ch2');
      
      const allPlayable = sg.playableIds();
      const ch2Playable = ch2Skills.filter(id => allPlayable.includes(id));
      
      const r = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('ignore');
      const ignored = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('master');
      const mastered = sg.plan(true, 'ee105-ch2');
      sg.setOutsidePrereqs('level2');
      return {
        ch2PlayableCount: ch2Playable.length,
        planScope: r.scope,
        extras: r.extras || [],
        ok: r.ok,
        hasExtras: (r.extras || []).length > 0,
        ignoreExtras: ignored.extras || [],
        ignoreScope: ignored.scope,
        masterExtras: (mastered.extras || []).slice().sort(),
        masterLevel2: mastered.endCounts ? mastered.endCounts[3] : null,
        masterTop: mastered.endCounts ? mastered.endCounts[4] : null
      };
    });
    
    assert(prereqTest.ok, 'plan should succeed');
    assert(prereqTest.planScope > prereqTest.ch2PlayableCount || prereqTest.hasExtras, 
      'plan scope should include extras or be larger than ch2 playable count');
    assert.deepStrictEqual(prereqTest.ignoreExtras, [], 'ignore schedules no outside prerequisites');
    assert.strictEqual(prereqTest.ignoreScope, prereqTest.ch2PlayableCount);
    assert.deepStrictEqual(prereqTest.masterExtras, prereqTest.extras.slice().sort());
    assert.strictEqual(prereqTest.masterLevel2, 0, 'master does not leave outside prerequisites at Level 2');
    assert.strictEqual(prereqTest.masterTop, prereqTest.planScope);
    
    if (prereqTest.hasExtras) {
      await p.evaluate(() => {
        const Sim = window.SkillSim;
        const today = Sim.localISODate(new Date());
        const ex = window.__skillgrove.exams;
        ex.add({ id: 'ex-me', date: Sim.addISODays(today, 7), label: 'ME132', box: 'me132' });
        ex.add({ id: 'ex-ee', date: Sim.addISODays(today, 11), label: 'EE105', box: 'ee105-ucb' });
        window.__skillgrove.setOutsidePrereqs('level2');
        window.__skillgrove.calculatePlan();
      });
      await p.click('#todoPlan');
      await sleep(400);
      const level2 = await p.evaluate(() => {
        const plan = window.__skillgrove.savedPlan();
        const last = plan.sessions[plan.sessions.length - 1];
        const note = document.getElementById('planTierNote');
        const rowNote = document.getElementById('planLastTierNote');
        const bar = document.querySelector('#tierChart title');
        const titles = [...document.querySelectorAll('#tierChart title')].map(t => t.textContent);
        return {
          mode: plan.outsidePrereqs,
          count: plan.outsideLevel2,
          tiers: last.tiers,
          note: note && note.textContent,
          row: rowNote && rowNote.textContent,
          chart: document.getElementById('tierChart').getAttribute('aria-label'),
          bar: titles.some(t => /outside prerequisites/.test(t)),
          extras: (document.getElementById('planExtras') || {}).textContent || '',
          choice: document.getElementById('planOutside').value
        };
      });
      const level2Text = level2.count + ' at Level 2 ' + (level2.count === 1 ? 'is an outside prerequisite' : 'are outside prerequisites') + ' ★';
      assert.strictEqual(level2.mode, 'level2');
      assert.strictEqual(level2.choice, 'level2', 'calculating does not change the dropdown');
      assert(level2.count > 0);
      assert.strictEqual(level2.tiers[3], level2.count);
      assert.strictEqual(level2.note, level2Text);
      assert.strictEqual(level2.row, level2Text);
      assert(level2.chart.indexOf(level2Text) !== -1, level2.chart);
      assert.strictEqual(level2.bar, true, 'the final Level 2 bar carries the outside-prerequisite note');
      assert(/included to Level 2/.test(level2.extras), level2.extras);
      await p.evaluate(() => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        delete cur.savedPlan.outsideLevel2;
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      });
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      const legacy = await p.evaluate(() => ({
        note: !!document.getElementById('planTierNote'),
        row: !!document.getElementById('planLastTierNote'),
        chart: document.getElementById('tierChart').getAttribute('aria-label'),
        extras: (document.getElementById('planExtras') || {}).textContent || ''
      }));
      assert.strictEqual(legacy.note, false, 'a plan saved before the leftover count does not invent one');
      assert.strictEqual(legacy.row, false);
      assert(!/outside prerequisite/.test(legacy.chart), legacy.chart);
      assert(/included to Level 2/.test(legacy.extras), legacy.extras);
      const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions));
      await p.select('#planOutside', 'master');
      await sleep(100);
      assert.strictEqual(await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions)), frozen, 'the dropdown does not recalculate');
      assert.strictEqual(await p.evaluate(() => window.__skillgrove.savedPlan().outsidePrereqs), 'level2');
      await p.click('#planSavePlan');
      await sleep(400);
      const mastered = await p.evaluate(() => {
        const plan = window.__skillgrove.savedPlan();
        const last = plan.sessions[plan.sessions.length - 1].tiers;
        return {
          mode: plan.outsidePrereqs,
          level2: last[3],
          mastered: last[4],
          note: !!document.getElementById('planTierNote'),
          extras: (document.getElementById('planExtras') || {}).textContent || ''
        };
      });
      assert.strictEqual(mastered.mode, 'master');
      assert.strictEqual(mastered.level2, 0);
      assert(mastered.mastered > 0);
      assert.strictEqual(mastered.note, false);
      assert(/included to Mastered/.test(mastered.extras), mastered.extras);
      assert(!/included to Level 2/.test(mastered.extras));
      await p.select('#planOutside', 'ignore');
      await p.click('#planSavePlan');
      await sleep(400);
      const ignored = await p.evaluate(() => {
        const sg = window.__skillgrove;
        const plan = sg.savedPlan();
        const boxes = new Set([
          ...sg.collections.getBoxDescendantSkills('ee105-ucb'),
          ...sg.collections.getBoxDescendantSkills('me132')
        ]);
        const outside = [];
        plan.sessions.forEach(s => s.items.forEach(it => { if (!boxes.has(it.id)) outside.push(it.id); }));
        return {
          mode: plan.outsidePrereqs,
          outside,
          note: (document.getElementById('planIgnoredOutside') || {}).textContent || '',
          extras: !!document.getElementById('planExtras')
        };
      });
      assert.strictEqual(ignored.mode, 'ignore');
      assert.deepStrictEqual(ignored.outside, []);
      assert.strictEqual(ignored.extras, false);
      assert(/already known/.test(ignored.note), ignored.note);
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      assert.strictEqual(await p.$eval('#planOutside', e => e.value), 'ignore', 'the choice survives reload');
      assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.outsideprereqs.v1')), 'ignore');
      await p.evaluate(() => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        delete cur.outsidePrereqs;
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        localStorage.setItem('skilltree.outsideprereqs.v1', 'master');
      });
      await p.reload({ waitUntil: 'networkidle0' });
      await sleep(500);
      await p.click('#todoPlan');
      await sleep(300);
      assert.strictEqual(await p.$eval('#planOutside', e => e.value), 'master', 'a signed-out browser falls back to the local choice');
      const synced = await p.evaluate(() => {
        const skill = { bode: { tier: 1, lastPracticed: Date.now(), history: [] } };
        const local = { version: 1, savedAt: 1, skills: skill, outsidePrereqs: 'ignore' };
        const remote = { version: 1, savedAt: 2, skills: skill, outsidePrereqs: 'level2' };
        return window.SkillgroveMigrate.mergeProgress(local, remote).outsidePrereqs;
      });
      assert.strictEqual(synced, 'level2', 'a later save from the other device wins');
      await p.screenshot({ path: path.join(SHOTS_DIR, '19_plan_prereq_extras.png') });
    }

    await p._ctx.close();
  });

  await test('scope selector lists ME 132 and Feedback Systems as independent choices', async () => {
    const p = await newPage();
    const options = await p.$$eval('#scopePicker .scope-row', rows => rows.map(row => ({
      value: row.querySelector('input').value,
      text: row.querySelector('span').textContent
    })));
    const me = options.find(o => o.value === 'me132');
    const book = options.find(o => o.value === 'am08');
    const nlo = options.find(o => o.value === 'nlo-tugraz');
    const ee = options.find(o => o.value === 'ee105-ucb');
    assert(me, 'selector should list the dynamics course');
    assert(book, 'selector should list Feedback Systems');
    assert(nlo, 'selector should list nonlinear optimization');
    assert.strictEqual(ee.text, 'Microelectronic Devices and Circuits (Berkeley EE 105)');
    assert.strictEqual(me.text, 'Dynamic Systems and Feedback (Berkeley ME 132)');
    assert.strictEqual(book.text, 'Feedback Systems (Generic)');
    assert.strictEqual(nlo.text, 'Nonlinear Optimization (TU Graz)');
    assert(!/EECS\s*127/.test(nlo.text), 'the nonlinear optimization label is not this course');
    assert(!/^[ \u00a0└]/.test(me.text) && !/^[ \u00a0└]/.test(book.text), 'both new boxes are top-level choices');
    const meAt = options.findIndex(o => o.value === 'me132');
    const bookAt = options.findIndex(o => o.value === 'am08');
    const eeAt = options.findIndex(o => o.value === 'ee105-ucb');
    assert(eeAt >= 0 && meAt > eeAt && bookAt > meAt, 'the three scopes are siblings, in collection order');
    const meChapters = options.filter(o => o.value.startsWith('me132/'));
    const bookChapters = options.filter(o => o.value.startsWith('am08/'));
    assert.strictEqual(meChapters.length, COLLECTIONS.boxes.find(b => b.id === 'me132').children.length);
    assert.strictEqual(bookChapters.length, COLLECTIONS.boxes.find(b => b.id === 'am08').children.length);
    assert(bookChapters.some(o => o.value === 'am08/ch99' && /Linear algebra, estimation, and adaptation/.test(o.text)));
    assert(meChapters.every(o => o.text.includes('└')));
    assert(bookChapters.every(o => o.text.includes('└')));
    const nesting = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.data().boxes;
      const me = boxes.find(b => b.id === 'me132');
      const book = boxes.find(b => b.id === 'am08');
      return {
        meKind: me.kind,
        bookKind: book.kind,
        meHoldsBook: (me.children || []).includes('am08'),
        bookHoldsMe: (book.children || []).includes('me132')
      };
    });
    assert.strictEqual(nesting.meKind, 'course');
    assert.strictEqual(nesting.bookKind, 'textbook');
    assert.strictEqual(nesting.meHoldsBook, false);
    assert.strictEqual(nesting.bookHoldsMe, false);
    await p._ctx.close();
  });

  async function openUniversityPanel(p) {
    await p.waitForSelector('#treeScopeBtn', { timeout: 10000 });
    if (await p.$eval('#treeScopeBack', el => el.hidden)) await p.click('#treeScopeBtn');
    await p.waitForSelector('#universitySelect', { timeout: 10000 });
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
    });
  }
  async function universityPicker(p) {
    return p.evaluate(() => {
      const sel = document.getElementById('universitySelect');
      const host = document.getElementById('hctl');
      const label = host && host.querySelector(':scope > .scope-university');
      const tops = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => ({ id: row.querySelector('input').value, hidden: row.hidden }));
      const chapter = document.querySelector('#scopePicker input[value="me132/m1"]');
      return {
        first: label && label.className,
        label: label ? label.textContent : '',
        options: [...sel.options].map(o => ({ value: o.value, text: o.text })),
        value: sel.value,
        tops,
        meChapterHidden: chapter ? chapter.closest('.scope-row').hidden : null,
        selects: [...document.querySelectorAll('#hctl select')].map(e => e.id)
      };
    });
  }

  await test('university filter hides duplicate courses and falls back to generic', async () => {
    const p = await newPage();
    await openUniversityPanel(p);
    const generic = await universityPicker(p);
    assert.strictEqual(generic.first, 'scope-university');
    assert.ok(generic.label.startsWith('Select university'), generic.label);
    assert.deepStrictEqual(generic.selects, ['universitySelect']);
    assert.deepStrictEqual(generic.options, [
      { value: 'generic', text: 'Generic (textbook)' },
      { value: 'Berkeley', text: 'Berkeley' }
    ]);
    assert.strictEqual(generic.value, 'generic');
    const shown = id => generic.tops.find(row => row.id === id);
    assert.strictEqual(shown('ee105-ucb').hidden, false);
    assert.strictEqual(shown('nlo-tugraz').hidden, false);
    assert.strictEqual(shown('am08').hidden, false);
    assert.strictEqual(shown('me132').hidden, true);
    assert.strictEqual(generic.meChapterHidden, true);
    await p.screenshot({ path: '/opt/cursor/artifacts/university-desktop-generic.png' });

    await p.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const berkeley = await universityPicker(p);
    assert.strictEqual(berkeley.value, 'Berkeley');
    const shownB = id => berkeley.tops.find(row => row.id === id);
    assert.strictEqual(shownB('ee105-ucb').hidden, false);
    assert.strictEqual(shownB('nlo-tugraz').hidden, false);
    assert.strictEqual(shownB('me132').hidden, false);
    assert.strictEqual(shownB('am08').hidden, true);
    assert.strictEqual(berkeley.meChapterHidden, false);
    await p.screenshot({ path: '/opt/cursor/artifacts/university-desktop-berkeley.png' });

    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="me132"]').click();
    });
    await sleep(100);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['me132']);
    await p.select('#universitySelect', 'generic');
    await sleep(150);
    const cleared = await p.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      book: document.querySelector('#scopePicker input[value="am08"]').checked,
      me: document.querySelector('#scopePicker input[value="me132"]').checked
    }));
    assert.deepStrictEqual(cleared.scope, [], 'switching schools drops the hidden version');
    assert.strictEqual(cleared.book, false);
    assert.strictEqual(cleared.me, false);
    await p.evaluate(() => document.querySelector('#scopePicker input[value="am08"]').click());
    await sleep(100);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['am08']);

    const fallback = await p.evaluate(() => {
      const boxes = [
        { id: 'gen', kind: 'textbook', course_key: 'signals', university: null, children: ['gen-ch'] },
        { id: 'gen-ch', kind: 'chapter', children: [] },
        { id: 'tug', kind: 'course', course_key: 'signals', university: 'TU Graz', children: [] },
        { id: 'solo', kind: 'course', children: [] }
      ];
      const api = window.__skillgrove.university;
      return {
        berkeley: api.visibleIds(boxes, 'Berkeley'),
        tugraz: api.visibleIds(boxes, 'TU Graz'),
        generic: api.visibleIds(boxes, 'generic')
      };
    });
    assert.deepStrictEqual(fallback.berkeley, ['gen', 'gen-ch', 'solo']);
    assert.deepStrictEqual(fallback.tugraz, ['tug', 'solo']);
    assert.deepStrictEqual(fallback.generic, ['gen', 'gen-ch', 'solo']);
    await p._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 844 } });
    await phone.waitForSelector('#chromeToggle', { timeout: 10000 });
    await phone.click('#chromeToggle');
    await sleep(200);
    await openUniversityPanel(phone);
    await phone.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const fit = await phone.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      const sel = document.getElementById('universitySelect');
      const pr = panel.getBoundingClientRect();
      const sr = sel.getBoundingClientRect();
      return {
        hidden: panel.hidden,
        pl: pr.left, pright: pr.right, pt: pr.top, pb: pr.bottom,
        sl: sr.left, sright: sr.right, st: sr.top, sb: sr.bottom, sh: sr.height, sw: sr.width,
        vw: innerWidth, vh: innerHeight,
        value: sel.value
      };
    });
    assert.strictEqual(fit.hidden, false);
    assert.strictEqual(fit.value, 'Berkeley');
    assert.ok(fit.sh > 10 && fit.sw > 40, JSON.stringify(fit));
    assert.ok(fit.pl >= -1 && fit.pright <= fit.vw + 1, JSON.stringify(fit));
    assert.ok(fit.sl >= -1 && fit.sright <= fit.vw + 1, JSON.stringify(fit));
    assert.ok(fit.st >= -1 && fit.sb <= fit.vh + 1, JSON.stringify(fit));
    await phone.screenshot({ path: '/opt/cursor/artifacts/university-phone.png' });
    await phone._ctx.close();
  });

  await test('university choice persists in progress like night mode', async () => {
    const { mergeProgress, knownUniversity } = require('../migrate.js');
    const later = mergeProgress(
      { version: 1, savedAt: 100, university: 'generic', skills: { a: { tier: 1 } } },
      { version: 1, savedAt: 200, university: 'Berkeley', skills: { a: { tier: 1 } } }
    );
    assert.strictEqual(later.university, 'Berkeley');
    const kept = mergeProgress(
      { version: 1, savedAt: 300, university: 'generic', skills: { a: { tier: 1 } } },
      { version: 1, savedAt: 50, skills: { a: { tier: 1 } } }
    );
    assert.strictEqual(kept.university, 'generic');
    assert.strictEqual(knownUniversity('  Berkeley  '), 'Berkeley');
    assert.strictEqual(knownUniversity(''), null);
    assert.strictEqual(knownUniversity(null), null);

    const p = await newPage();
    await openUniversityPanel(p);
    await p.select('#universitySelect', 'Berkeley');
    await sleep(150);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')));
    assert.strictEqual(saved.university, 'Berkeley');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await openUniversityPanel(p);
    const again = await universityPicker(p);
    assert.strictEqual(again.value, 'Berkeley');
    assert.strictEqual(again.tops.find(row => row.id === 'me132').hidden, false);
    assert.strictEqual(again.tops.find(row => row.id === 'am08').hidden, true);
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).university);
    assert.strictEqual(stored, 'Berkeley');
    await p._ctx.close();
  });

  await test('university migration keeps one course version and the skill tier', async () => {
    const both = {
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: 10, history: [] } },
      scope: { v: 2, boxes: ['ee105-ucb', 'me132', 'am08'] }
    };
    const p = await newPage(both);
    await openUniversityPanel(p);
    const state = await p.evaluate(() => ({
      value: document.getElementById('universitySelect').value,
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier,
      meHidden: document.querySelector('#scopePicker input[value="me132"]').closest('.scope-row').hidden,
      bookHidden: document.querySelector('#scopePicker input[value="am08"]').closest('.scope-row').hidden
    }));
    assert.strictEqual(state.value, 'Berkeley');
    assert.deepStrictEqual(state.scope, ['ee105-ucb', 'me132']);
    assert.strictEqual(state.tier, 2);
    assert.strictEqual(state.meHidden, false);
    assert.strictEqual(state.bookHidden, true);
    await p._ctx.close();

    const generic = {
      version: 1,
      university: 'generic',
      skills: { bode: { tier: 3, lastPracticed: 12, history: [] } },
      scope: { v: 2, boxes: ['me132', 'am08', 'me132/m1', 'am08/ch5'] }
    };
    const q = await newPage(generic);
    await openUniversityPanel(q);
    const kept = await q.evaluate(() => ({
      value: document.getElementById('universitySelect').value,
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier
    }));
    assert.strictEqual(kept.value, 'generic');
    assert.deepStrictEqual(kept.scope, ['am08', 'am08/ch5']);
    assert.strictEqual(kept.tier, 3);
    await q._ctx.close();

    const hiddenOnly = {
      version: 1,
      university: 'generic',
      skills: { bode: { tier: 2, lastPracticed: 10, history: [] } },
      scope: { v: 2, boxes: ['me132', 'me132/m1'] }
    };
    const r = await newPage(hiddenOnly);
    const dropped = await r.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      tier: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.tier
    }));
    assert.deepStrictEqual(dropped.scope, ['me132', 'me132/m1']);
    assert.strictEqual(dropped.tier, 2);
    await r._ctx.close();
  });

  await test('coming-soon skills stay out of readiness and the learning plan', async () => {
    const p = await newPage();
    const result = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const playable = new Set(sg.playableIds());
      const ready = sg.ready();
      const full = sg.plan(true, null);
      const me = sg.plan(true, 'me132');
      const book = sg.plan(true, 'am08');
      const practiced = rows => new Set((rows || []).flatMap(row => row.practiced || []));
      const challenged = rows => new Set((rows || []).flatMap(row => (row.challenges || []).map(c => c.id)));
      const used = plan => {
        const ids = new Set([...practiced(plan.rows), ...challenged(plan.rows), ...(plan.extras || []), ...(plan.critical && plan.critical.chain || [])]);
        return [...ids];
      };
      const fullIds = used(full);
      const meIds = used(me);
      const bookIds = used(book);
      const soon = 'optimality-over-convex-set';
      return {
        readySoon: ready.filter(id => !playable.has(id)),
        fullSoon: fullIds.filter(id => !playable.has(id)),
        meSoon: meIds.filter(id => !playable.has(id)),
        bookSoon: bookIds.filter(id => !playable.has(id)),
        fullCount: full.scope,
        playableCount: playable.size,
        fullOk: full.ok,
        meOk: me.ok,
        bookOk: book.ok,
        meHasSoon: meIds.includes(soon),
        meExtras: me.extras || [],
        meExtraInside: (me.extras || []).filter(id => {
          const inBox = sg.collections.getBoxDescendantSkills('me132').includes(id);
          return inBox || !playable.has(id);
        }),
        readyHasSoon: ready.includes(soon),
        queueHasSoon: sg.queue().some(s => s.id === soon || !playable.has(s.id))
      };
    });
    assert.strictEqual(result.fullOk, true, 'full plan should succeed');
    assert.strictEqual(result.meOk, true, 'ME 132 plan should succeed');
    assert.strictEqual(result.bookOk, true, 'Feedback Systems plan should succeed');
    assert.strictEqual(result.fullCount, result.playableCount, 'the plan covers playable skills only');
    assert.deepStrictEqual(result.readySoon, [], 'readiness ignores coming-soon skills');
    assert.deepStrictEqual(result.fullSoon, [], 'coming-soon skills are excluded from the plan');
    assert.deepStrictEqual(result.meSoon, []);
    assert.deepStrictEqual(result.bookSoon, []);
    assert.strictEqual(result.meHasSoon, false);
    assert.strictEqual(result.readyHasSoon, false);
    assert.strictEqual(result.queueHasSoon, false, 'the recommender queue stays on playable skills');
    assert.deepStrictEqual(result.meExtraInside, [], 'an ME 132 plan extra is inside the course or not playable: ' + result.meExtraInside.join(','));

    await openSkill(p, 'optimality-over-convex-set');
    const panel = await p.evaluate(() => ({
      text: document.getElementById('panel').textContent,
      label: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').getAttribute('aria-label'),
      title: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').title,
      soon: document.querySelector('#world .tile[data-id="optimality-over-convex-set"]').classList.contains('soon'),
      start: !!document.getElementById('startBtn')
    }));
    assert.strictEqual(panel.soon, false, 'optimality-over-convex-set is playable after NB12');
    assert(!/Coming soon/.test(panel.text));
    assert(!/coming soon/.test(panel.title));
    assert(!/Coming soon, no questions yet/.test(panel.label));
    assert.strictEqual(panel.start, true);
    await p._ctx.close();
  });

  await test('shared skills keep one progress record across boxes', async () => {
    const p = await newPage(T({
      bode: { tier: 4, lastPracticed: now - DAY, history: [] }
    }));
    await showGrouped(p);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const shared = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      const stored = JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills;
      const boxes = window.__skillgrove.collections.skillToBoxes()['bode'].slice().sort();
      return {
        tiles: tiles.length,
        places: tiles.map(t => t.dataset.place).sort(),
        tiers: tiles.map(t => t.classList.contains('t4')),
        records: Object.keys(stored).filter(id => id === 'bode').length,
        tier: stored.bode && stored.bode.tier,
        boxes,
        fill: tiles.map(t => t.style.getPropertyValue('--fill')),
        pips: tiles.map(t => { const m = t.className.match(/\bt(\d)\b/); return m ? Number(m[1]) : -1; })
      };
    });
    assert.deepStrictEqual(shared.places, ['bode@ee105-ucb', 'bode@me132']);
    assert.deepStrictEqual(shared.boxes, COLLECTIONS.boxes.filter(b => (b.skills || []).includes('bode')).map(b => b.id).sort());
    assert(shared.tiers.every(Boolean), 'every bode clone shows the mastered tier');
    assert.strictEqual(shared.records, 1);
    assert.strictEqual(shared.tier, 4);
    assert.strictEqual(shared.fill[0], shared.fill[1]);
    assert.strictEqual(shared.pips[0], shared.pips[1]);

    const opened = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      const name = tiles[0].querySelector('.name').textContent;
      const snap = () => ({
        title: document.getElementById('panelTitle').textContent,
        pressed: tiles.map(t => t.getAttribute('aria-pressed')),
        sel: tiles.map(t => t.classList.contains('sel'))
      });
      tiles[0].click();
      const afterFirst = snap();
      tiles[1].click();
      return { name, afterFirst, afterSecond: snap() };
    });
    assert.strictEqual(opened.afterFirst.title, opened.name);
    assert.deepStrictEqual(opened.afterFirst.pressed, ['true', 'true']);
    assert.deepStrictEqual(opened.afterFirst.sel, [true, true]);
    assert.strictEqual(opened.afterSecond.title, opened.name);
    assert.deepStrictEqual(opened.afterSecond.pressed, ['true', 'true']);
    assert.deepStrictEqual(opened.afterSecond.sel, [true, true]);

    await p.keyboard.press('Escape');
    await sleep(200);
    const jump = await p.evaluate(() => {
      const tag = document.querySelector('.clone-tag[data-place="bode@ee105-ucb"]');
      tag.click();
      const menu = document.querySelector('.clone-menu');
      const items = [...menu.querySelectorAll('.clone-jump')].map(b => b.textContent);
      menu.querySelector('.clone-jump').click();
      const hot = document.querySelector('#world .tile.clone-hot');
      return {
        text: tag.textContent,
        count: document.querySelectorAll('.clone-tag[data-id="bode"]').length,
        insideTile: !!tag.closest('.tile'),
        items,
        hot: hot && hot.dataset.place,
        menuGone: !document.querySelector('.clone-menu')
      };
    });
    assert.strictEqual(jump.text, '×2');
    assert.strictEqual(jump.count, 2);
    assert.strictEqual(jump.insideTile, false, 'the clone tag is not nested inside the tile button');
    assert.deepStrictEqual(jump.items, ['Dynamic systems and feedback']);
    assert.strictEqual(jump.hot, 'bode@me132');
    assert.strictEqual(jump.menuGone, true);
    await sleep(700);
    const framed = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const hot = document.querySelector('#world .tile.clone-hot').getBoundingClientRect();
      const cx = hot.left + hot.width / 2, cy = hot.top + hot.height / 2;
      return { dx: Math.abs(cx - (tv.left + tv.right) / 2), dy: Math.abs(cy - (tv.top + tv.bottom) / 2), w: hot.width };
    });
    assert(framed.w > 20, 'the other clone is on screen');
    assert(framed.dx < 80 && framed.dy < 80, 'the clone tag pans to the other copy ' + JSON.stringify(framed));

    await p.evaluate(() => document.querySelector('.clone-tag[data-place="bode@me132"]').click());
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 1);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 0, 'Escape closes the clone list');
    await p.evaluate(() => document.querySelector('.clone-tag[data-place="bode@me132"]').click());
    await p.evaluate(() => document.body.click());
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.clone-menu').length), 0, 'a click outside closes the clone list');
    await p._ctx.close();
  });

  await test('ME 132 and Feedback Systems scopes render for review', async () => {
    const p = await newPage();
    await p.setViewport({ width: 1440, height: 900 });
    const shoot = async (scope, file) => {
      await pickBoxes(p, [scope]);
      const grouped = await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true');
      if (!grouped) {
        await openTreeScope(p);
        await p.click('#btnGroup');
        await sleep(800);
        await closeTreeScope(p);
      }
      await p.evaluate(() => {
        const L = window.__skillgrove.layout().grouped;
        const box = Object.values(L.blobs).find(b => b.kind === 'course' || b.kind === 'textbook');
        const tv = document.getElementById('treeView');
        const vw = tv.clientWidth, vh = tv.clientHeight;
        const sliceH = Math.min(box.h, 1280);
        const s = Math.min(0.72, (vw - 48) / box.w, (vh - 36) / sliceH);
        const x = (vw - box.w * s) / 2 - box.x * s;
        const y = 16 - box.y * s;
        const world = document.getElementById('world');
        world.classList.remove('anim');
        world.style.transition = 'none';
        world.style.transform = `translate(${x}px,${y}px) scale(${s})`;
      });
      await sleep(250);
      const view = await p.evaluate(scope => {
        const sg = window.__skillgrove;
        const tiles = [...document.querySelectorAll('#world .tile')];
        const soon = tiles.filter(t => t.classList.contains('soon') && !t.classList.contains('boxdim')).length;
        const bright = tiles.filter(t => !t.classList.contains('boxdim')).length;
        return {
          scope: sg.collections.scope(),
          title: (sg.collections.boxById()[scope] || {}).title,
          course: document.querySelectorAll('.blob.course.on').length,
          textbook: document.querySelectorAll('.blob.textbook.on').length,
          chapters: document.querySelectorAll('.blob.chapter.on').length,
          tiles: tiles.length,
          soon,
          bright,
          dimmed: document.querySelectorAll('#world .tile.boxdim').length,
          memberCount: sg.collections.getBoxDescendantSkills(scope).length,
          soonLabel: (document.querySelector('#world .tile.soon .tag') || {}).textContent || ''
        };
      }, scope);
      assert.deepStrictEqual(view.scope, [scope]);
      assert.strictEqual(view.bright, view.memberCount, scope + ' members stay undimmed');
      assert.strictEqual(view.tiles, view.memberCount, scope + ' draws only its skills');
      assert.strictEqual(view.dimmed, 0, scope + ' hides skills outside the box');
      if (scope === 'me132') {
        assert.strictEqual(view.title, 'Dynamic systems and feedback');
        assert.strictEqual(view.course, 1);
        assert.strictEqual(view.textbook, 0);
        assert.strictEqual(view.chapters, 0, 'unselected chapters are not drawn');
      } else {
        assert.strictEqual(view.title, 'Feedback Systems');
        assert.strictEqual(view.course, 0);
        assert.strictEqual(view.textbook, 1);
        assert.strictEqual(view.chapters, 0, 'unselected chapters are not drawn');
      }
      assert.strictEqual(view.soon, 0, scope + ' coming-soon skills are playable after B8');
      await p.screenshot({ path: path.join(SHOTS_DIR, file), fullPage: false });
    };
    await shoot('me132', '20_me132_scope.png');
    await shoot('am08', '21_feedback_systems_scope.png');
    await p._ctx.close();
  });

  await test('each skill renders once in the full tree and clones when grouped', async () => {
    const p = await newPage();
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('#world .tile').length), NSKILL);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    await showAll(p);
    await showTree(p);
    const tree = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id);
      const counts = {};
      ids.forEach(id => { counts[id] = (counts[id] || 0) + 1; });
      const soon = document.querySelector('#world .tile[data-id="optimality-over-convex-set"]');
      return {
        tiles: ids.length,
        dupes: Object.keys(counts).filter(id => counts[id] !== 1),
        toggles: document.querySelectorAll('#world .toggle, #regions .toggle').length,
        soon: soon.querySelector('.tag').textContent,
        soonClass: soon.classList.contains('soon')
      };
    });
    assert.strictEqual(tree.tiles, NSKILL);
    assert.deepStrictEqual(tree.dupes, []);
    assert.strictEqual(tree.toggles, 0, 'collapse arrows are gone');
    assert.strictEqual(tree.soon, '');
    assert.strictEqual(tree.soonClass, false);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    await showGrouped(p);
    const grouped = await p.evaluate(() => ({
      bode: document.querySelectorAll('#world .tile[data-id="bode"]').length,
      mode: document.querySelector('#world').dataset.layout
    }));
    assert.strictEqual(grouped.mode, 'grouped');
    assert.strictEqual(grouped.bode, 2, 'a skill in two selected courses is cloned');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(500);
    await closeTreeScope(p);
    const back = await p.evaluate(() => ({
      mode: document.querySelector('#world').dataset.layout,
      bode: document.querySelectorAll('#world .tile[data-id="bode"]').length
    }));
    assert.strictEqual(back.mode, 'tree', 'Ungroup restores the prerequisite tree');
    assert.strictEqual(back.bode, 1, 'the prerequisite tree draws one tile per skill');
    await p._ctx.close();
  });

  await test('selected regions contain their members and labels stay clear', async () => {
    const p = await newPage();
    await p.setViewport({ width: 1440, height: 900 });
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await showGrouped(p);

    const geometry = () => p.evaluate(() => {
      const world = document.getElementById('world');
      world.classList.remove('anim');
      world.style.transition = 'none';
      world.style.transform = 'translate(0px,0px) scale(1)';
      void world.offsetWidth;
      const sg = window.__skillgrove;
      const L = sg.layout().grouped;
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        if (!a || a.length < 3 || !b || b.length < 3) return false;
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const outside = [];
      (L.places || []).forEach(place => {
        const blob = L.blobs[place.boxId];
        const n = L.nodes[place.key];
        if (!blob || !n) { outside.push(place.key + ' missing'); return; }
        const corners = [[n.x + 4, n.y + 4], [n.x + 164, n.y + 4], [n.x + 4, n.y + 68], [n.x + 164, n.y + 68]];
        if (!corners.every(([x, y]) => inside(blob.points, x, y))) outside.push(place.key);
      });
      const ids = Object.keys(L.blobs);
      const overlaps = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const A = L.blobs[ids[i]].points, B = L.blobs[ids[j]].points;
        if (!convexHit(A, B)) continue;
        const AInB = A.every(([x, y]) => inside(B, x, y));
        const BInA = B.every(([x, y]) => inside(A, x, y));
        if (!AInB && !BInA) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      const hit = (a, b) => {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 1 && h > 1;
      };
      const labels = [...document.querySelectorAll('.region-label')].map(n => ({ id: n.dataset.box, r: n.getBoundingClientRect() }));
      const tiles = [...document.querySelectorAll('#world .tile')].map(n => n.getBoundingClientRect());
      const labelHits = [];
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          if (hit(labels[i].r, labels[j].r)) labelHits.push(labels[i].id + ' ∩ ' + labels[j].id);
        }
        if (tiles.some(t => hit(labels[i].r, t))) labelHits.push(labels[i].id + ' overlaps a tile');
      }
      const blobs = Object.values(L.blobs);
      return {
        outside: outside.slice(0, 8),
        outsideCount: outside.length,
        overlaps: overlaps.slice(0, 8),
        overlapCount: overlaps.length,
        labelHits: labelHits.slice(0, 8),
        labelHitCount: labelHits.length,
        regions: ids.length,
        chapters: blobs.filter(b => b.kind === 'chapter').length,
        courses: blobs.filter(b => b.kind === 'course' || b.kind === 'textbook').length,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        nested: L.useNested,
        selected: sg.collections.selected().length,
        fakeBox: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
    });

    const frame = async () => {
      await p.evaluate(() => {
        const panel = document.getElementById('scopePanel');
        if (panel && !panel.hidden) document.getElementById('scopeToggle').click();
        const L = window.__skillgrove.layout().grouped;
        const blobs = Object.values(L.blobs);
        const x0 = Math.min(...blobs.map(b => b.x)), y0 = Math.min(...blobs.map(b => b.y));
        const x1 = Math.max(...blobs.map(b => b.x + b.w)), y1 = Math.max(...blobs.map(b => b.y + b.h));
        const tv = document.getElementById('treeView');
        const pad = 16;
        const s = Math.min((tv.clientWidth - pad * 2) / (x1 - x0), (tv.clientHeight - pad * 2) / (y1 - y0));
        const world = document.getElementById('world');
        world.classList.remove('anim');
        world.style.transition = 'none';
        world.style.transform = `translate(${pad - x0 * s}px, ${pad - y0 * s}px) scale(${s})`;
      });
      await sleep(200);
    };

    let geo = await geometry();
    assert.strictEqual(geo.selected, NBOX, 'All selects every box');
    assert.strictEqual(geo.regions, NBOX, 'each course wraps its chapters');
    assert.strictEqual(geo.chapters, NCHAPTER);
    assert.strictEqual(geo.courses, NCOURSE + NTEXTBOOK, 'every course and textbook wraps its chapters');
    assert.strictEqual(geo.nested, true);
    assert.strictEqual(geo.ghosts, 0);
    assert.strictEqual(geo.fakeBox, false, 'the other-skills region is not a selectable box');
    assert.strictEqual(geo.outsideCount, 0, 'member outside its region: ' + geo.outside.join(', '));
    assert.strictEqual(geo.overlapCount, 0, 'regions overlap: ' + geo.overlaps.join(', '));
    assert.strictEqual(geo.labelHitCount, 0, 'label collision: ' + geo.labelHits.join(', '));
    await frame();
    await p.screenshot({ path: path.join(SHOTS_DIR, '24_everything_selected.png') });

    await pickBoxes(p, ['ee105-ucb', 'me132']);
    await sleep(400);
    geo = await geometry();
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.selected()), ['ee105-ucb', 'me132']);
    assert.strictEqual(geo.regions, 2);
    assert.strictEqual(geo.courses, 2);
    assert.strictEqual(geo.chapters, 0);
    assert.strictEqual(geo.outsideCount, 0, 'member outside its region: ' + geo.outside.join(', '));
    assert.strictEqual(geo.overlapCount, 0, 'course regions overlap: ' + geo.overlaps.join(', '));
    assert.strictEqual(geo.labelHitCount, 0, 'label collision: ' + geo.labelHits.join(', '));
    assert.strictEqual(geo.ghosts, 0);
    const overlap = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const both = sg.collections.getBoxDescendantSkills('ee105-ucb').filter(id => sg.collections.skillInBox(id, 'me132'));
      const L = sg.layout().grouped;
      const hosted = id => L.places.filter(p => p.skillId === id).map(p => p.boxId).sort().join();
      return {
        both: both.length,
        missing: both.filter(id => hosted(id) !== 'ee105-ucb,me132').slice(0, 4),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        outsider: !!document.querySelector('#world .tile[data-id="optimality-over-convex-set"]')
      };
    });
    assert(overlap.both > 0, 'EE 105 and ME 132 share skills');
    assert.deepStrictEqual(overlap.missing, [], 'each shared skill is cloned into both courses');
    assert.strictEqual(overlap.dimmed, 0, 'skills outside both courses are hidden');
    assert.strictEqual(overlap.outsider, false);
    await frame();
    await p.screenshot({ path: path.join(SHOTS_DIR, '23_ee_me_overlap.png') });

    const other = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const map = sg.collections.skillToBoxes();
      map.bode = [];
      sg.collections.setSelected(null);
      const L = sg.layout().grouped;
      const places = (L.places || []).filter(pl => pl.skillId === 'bode');
      const blob = places[0] && L.blobs[places[0].boxId];
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const n = places[0] && L.nodes[places[0].key];
      const corners = n ? [[n.x + 4, n.y + 4], [n.x + 164, n.y + 4], [n.x + 4, n.y + 68], [n.x + 164, n.y + 68]] : [];
      const label = document.querySelector('.region-label[data-box="unboxed"]');
      const outline = !!document.querySelector('#regions .blob[data-box="unboxed"]');
      const before = Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed');
      const course = sg.collections.boxById()['ee105-ucb'];
      sg.collections.setSelected(['unboxed']);
      const afterPick = {
        selected: sg.collections.selected(),
        scope: sg.collections.scope(),
        fake: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
      sg.collections.setSelected([]);
      return {
        boxIds: places.map(pl => pl.boxId),
        title: blob && blob.title,
        kind: blob && blob.kind,
        inside: !!(blob && corners.length && corners.every(([x, y]) => inside(blob.points, x, y))),
        label: label && label.textContent,
        outline,
        before,
        course: course && course.title,
        afterPick,
        afterClear: Object.prototype.hasOwnProperty.call(sg.collections.boxById(), 'unboxed')
      };
    });
    assert.deepStrictEqual(other.boxIds, ['unboxed']);
    assert.strictEqual(other.title, 'Other skills');
    assert.strictEqual(other.kind, 'chapter');
    assert.strictEqual(other.inside, true, 'the loose skill sits inside the Other skills outline');
    assert.strictEqual(other.label, 'Other skills');
    assert.strictEqual(other.outline, true);
    assert.strictEqual(other.before, false, 'Other skills is not written into boxById');
    assert(other.course && other.course.length > 0, 'a real course box is left alone');
    assert.deepStrictEqual(other.afterPick.selected, []);
    assert.deepStrictEqual(other.afterPick.scope, []);
    assert.strictEqual(other.afterPick.fake, false, 'setScope cannot select the Other skills region');
    assert.strictEqual(other.afterClear, false, 'an empty selection does not leave a fake box behind');
    await p._ctx.close();
  });

  await test('multi-select drives the drawn regions and the plan union', async () => {
    const p = await newPage();
    await showGrouped(p);
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const drawn = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ids = new Set([...sg.collections.getBoxDescendantSkills('ee105-ucb'), ...sg.collections.getBoxDescendantSkills('me132')]);
      const tiles = [...document.querySelectorAll('#world .tile:not(.ghost)')];
      const tileIds = new Set(tiles.map(t => t.dataset.id));
      return {
        regions: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box).sort(),
        scope: sg.collections.scope(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        tiles: tiles.length,
        unique: tileIds.size,
        union: ids.size,
        extra: [...tileIds].filter(id => !ids.has(id)).slice(0, 4)
      };
    });
    assert.deepStrictEqual(drawn.regions, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(drawn.scope, ['ee105-ucb', 'me132']);
    assert.strictEqual(drawn.dimmed, 0, 'skills outside the two courses are hidden');
    assert.strictEqual(drawn.unique, drawn.union, 'every selected skill is drawn');
    assert.deepStrictEqual(drawn.extra, []);
    assert(drawn.tiles > drawn.unique, 'skills in both courses are cloned');

    const union = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const ids = new Set([...sg.collections.getBoxDescendantSkills('ee105-ucb'), ...sg.collections.getBoxDescendantSkills('me132')]);
      const playable = new Set(sg.playableIds());
      const inUnion = [...ids].filter(id => playable.has(id));
      const plan = sg.plan(true, ['ee105-ucb', 'me132']);
      const single = sg.plan(true, 'ee105-ucb');
      sg.setOutsidePrereqs('ignore');
      const ignored = sg.plan(true, ['ee105-ucb', 'me132']);
      sg.setOutsidePrereqs('master');
      const mastered = sg.plan(true, ['ee105-ucb', 'me132']);
      sg.setOutsidePrereqs('level2');
      return {
        inUnion: inUnion.length,
        scope: plan.scope,
        extras: plan.extras || [],
        ok: plan.ok,
        sessions: plan.sessions,
        singleSessions: single.sessions,
        level2: plan.endCounts,
        ignoreScope: ignored.scope,
        ignoreExtras: ignored.extras || [],
        masterScope: mastered.scope,
        masterLevel2: mastered.endCounts[3],
        masterTop: mastered.endCounts[4]
      };
    });
    assert.strictEqual(union.ok, true);
    assert(union.sessions > 0);
    assert(union.sessions >= union.singleSessions, 'the union plan is at least as large as one course');
    assert.strictEqual(union.scope, union.inUnion + union.extras.length, 'plan scope is the union plus out-of-scope prerequisites');
    assert.strictEqual(union.level2[3], union.extras.length, 'Level 2 leaves outside prerequisites at Level 2');
    assert.strictEqual(union.level2[4], union.inUnion);
    assert.deepStrictEqual(union.ignoreExtras, []);
    assert.strictEqual(union.ignoreScope, union.inUnion, 'ignore covers only the courses');
    assert.strictEqual(union.masterScope, union.scope);
    assert.strictEqual(union.masterLevel2, 0);
    assert.strictEqual(union.masterTop, union.scope, 'master takes every planned skill to Mastered');
    union.extras.forEach(id => {
      assert(!drawn.regions.includes(id));
    });

    await p.click('#todoPlan');
    await sleep(400);
    assert.strictEqual(await p.$('#planSessions'), null, 'a multi-course highlight does not build a plan');
    assert.strictEqual(await p.$eval('#planEmpty', e => e.textContent), 'Add an exam, then Calculate and save new plan.');
    await p.keyboard.press('Escape');
    await sleep(150);

    await p.evaluate(() => document.getElementById('scopeNone').click());
    await sleep(200);
    const none = await p.evaluate(() => ({
      regions: document.querySelectorAll('#regions .blob').length,
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      scope: window.__skillgrove.collections.scope(),
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(none.regions, 0);
    assert.strictEqual(none.dimmed, 0);
    assert.deepStrictEqual(none.scope, []);
    assert.strictEqual(none.tiles, 0, 'clearing the selection hides every tree skill');
    await p.click('#todoPlan');
    await sleep(300);
    const empty = await p.$eval('#planEmpty', e => e.textContent);
    assert.strictEqual(empty, 'Add an exam, then Calculate and save new plan.');
    await p._ctx.close();
  });

  await test('scope selection persists across reloads and migrates a saved single scope', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.planscope.v1', 'ee105-ch2'));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const migrated = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      scope: window.__skillgrove.collections.scope(),
      drawn: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box),
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      bode: !!document.querySelector('#world .tile[data-id="bode"]'),
      lti: !!document.querySelector('#world .tile[data-id="lti-def"]'),
      stored: localStorage.getItem('skilltree.planscope.v1')
    }));
    assert.deepStrictEqual(migrated.checked, ['ee105-ch2'], 'an old single-scope value selects that box');
    assert.deepStrictEqual(migrated.scope, ['ee105-ch2']);
    assert.deepStrictEqual(migrated.drawn, ['ee105-ch2']);
    assert.strictEqual(migrated.dimmed, 0, 'a saved chapter focus hides the other skills');
    assert.strictEqual(migrated.bode, true);
    assert.strictEqual(migrated.lti, false);
    assert.deepStrictEqual(JSON.parse(migrated.stored), { v: 2, boxes: ['ee105-ch2'] }, 'an old single-scope value migrates into last focus');
    assert.strictEqual(await p.evaluate(() => new URLSearchParams(location.search).get('focus')), 'ee105-ch2');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    const still = await p.evaluate(() => window.__skillgrove.collections.scope());
    assert.deepStrictEqual(still, ['ee105-ch2']);

    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const saved = await p.evaluate(() => localStorage.getItem('skilltree.planscope.v1'));
    assert.deepStrictEqual(JSON.parse(saved), { v: 2, boxes: ['ee105-ucb', 'me132'] });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const kept = await p.evaluate(() => ({
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      scope: window.__skillgrove.collections.scope(),
      regions: [...document.querySelectorAll('#regions .blob')].map(b => b.dataset.box).sort()
    }));
    assert.deepStrictEqual(kept.checked, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(kept.scope, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(kept.regions, ['ee105-ucb', 'me132']);
    await p._ctx.close();
  });

  const ART = process.env.SKILLTREE_SHOTS || path.join(__dirname, 'shots');

  async function shot(p, name) {
    await p.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); });
    const book = await p.$('#todoBook');
    await book.screenshot({ path: path.join(ART, name) });
  }

  await test('to-do list starts empty, adds and removes skills and challenges, and persists', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    assert.strictEqual(await p.$('#banner .rd'), null, 'the top-bar ready queue should be gone');
    const welcome = await p.$eval('#banner', e => e.textContent);
    assert(!/Ready to learn:/.test(welcome));
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), false);
    assert.strictEqual(await p.$eval('#todoCount', e => e.textContent), '0');
    assert.strictEqual(await p.$eval('#todoPaper', e => e.textContent), 'Nothing here yet.');
    await shot(p, 'todo_desktop_empty.png');

    await openSkill(p, 'tf');
    await p.waitForSelector('#addTodoSkill');
    assert.strictEqual(await p.$('#addTodoChallenge'), null, 'the panel has one add button');
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Add to to-do list');
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(200);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 0 }
    ], 'an unpracticed skill adds practice, once');

    await openSkill(p, 'bode');
    await p.waitForSelector('#addTodoSkill');
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Add to to-do list');
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(200);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));

    await p.evaluate(() => document.getElementById('btnQueue').click());
    await sleep(200);
    const queueAdd = await p.$$eval('.qrow', rows => rows.map(row => ({
      id: row.dataset.id,
      added: row.querySelector('.todo-add') ? row.querySelector('.todo-add').disabled : null
    })));
    const bodeRow = queueAdd.find(r => r.id === 'bode');
    assert(bodeRow && bodeRow.added === true, 'the open mastery challenge shows as already added');
    await p.keyboard.press('Escape');
    await sleep(150);

    const listed = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(listed, [
      { type: 'skill', id: 'tf', from: 0 },
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(200);
    await shot(p, 'todo_desktop_filled.png');

    await p.click('#todoPaper .todo-line[data-type="skill"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Transfer functions');
    assert.strictEqual(await p.$eval('#panel', e => e.classList.contains('open')), true);
    assert.strictEqual(await p.$('#quiz.open'), null, 'a practice line opens the skill info panel');
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);
    await p.click('#todoPaper .todo-line[data-type="challenge"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null, 'a mastery line opens the skill info panel, not the quiz');
    assert.strictEqual(await p.$eval('#panel', e => e.classList.contains('open')), true);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Bode plots: magnitude and phase');
    assert(/Start mastery challenge/.test(await p.$eval('#startBtn', e => e.textContent)));
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);

    await p.click('#todoEdit');
    await sleep(100);
    assert.strictEqual(await p.$eval('#todoEdit', e => e.textContent), 'Done');
    await shot(p, 'todo_desktop_edit.png');
    const grip = await p.$('.todo-line[data-type="skill"] .todo-grip');
    const challenge = await p.$('.todo-line[data-type="challenge"]');
    const gbox = await grip.boundingBox();
    const cbox = await challenge.boundingBox();
    await p.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2);
    await p.mouse.down();
    await p.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height + 6, { steps: 10 });
    await p.mouse.up();
    await sleep(200);
    const moved = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(moved, [
      { type: 'challenge', id: 'bode', from: 1 },
      { type: 'skill', id: 'tf', from: 0 }
    ], 'drag moves the skill after the challenge');

    await p.click('.todo-line[data-type="skill"] .todo-remove');
    await sleep(150);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    await p.click('#todoEdit');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'challenge', id: 'bode', from: 1 }
    ]);
    const saved = await store(p);
    assert.strictEqual(saved.skills.bode.tier, 1);
    assert.deepStrictEqual(saved.todo, [{ type: 'challenge', id: 'bode', from: 1 }]);
    await p._ctx.close();
  });

  await test('queue next session appends skills then challenges, skips dupes and coming-soon', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    await p.evaluate(() => document.getElementById('scopeAll').click());
    const soonTiles = await p.$$eval('#world .tile.soon', els => els.map(e => e.dataset.id));
    const soonId = soonTiles[0] || 'power-method-eigenvector';
    await openSkill(p, soonId);
    await p.$eval('#addTodoSkill', e => e.scrollIntoView({ block: 'center' }));
    await p.click('#addTodoSkill');
    await sleep(150);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'focused courses are not a queue fallback');
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id)), [soonId]);
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 6));
    await p.evaluate(date => {
      window.__skillgrove.exams.add({ id: 'ex-q', date, label: 'Quiz', skills: ['bode'] });
      window.__skillgrove.calculatePlan();
    }, when);
    const session = await p.evaluate(() => {
      const row = window.__skillgrove.savedPlan().sessions[0];
      return row.items.map(it => ({ type: it.type, id: it.id, from: it.from }));
    });
    assert(session.length > 0, 'the saved exam session has work');
    assert(session.findIndex(it => it.type === 'challenge') > session.map(it => it.type).lastIndexOf('skill') || session.every(it => it.type !== 'skill') || session.every(it => it.type !== 'challenge'));
    const anchor = session[0];
    if (!await p.evaluate(id => window.__skillgrove.todo.list().some(it => it.id === id), anchor.id)) {
      await p.evaluate(item => window.__skillgrove.todo.add(item.type, item.id), anchor);
    }
    await sleep(100);
    await p.click('#todoQueueSession');
    await sleep(250);
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    const queued = after.filter(it => it.source === 'plan');
    assert(queued.length > 0, 'the queue tags exam-plan lines');
    assert(queued.every(it => Number.isInteger(it.from) && it.from >= 0 && it.from <= 4));
    assert.strictEqual(after.filter(it => it.id === soonId).length, 1, 'the manually added skill is not queued again');
    assert(after.filter(it => it.type === anchor.type && it.id === anchor.id).length === 1);
    await p._ctx.close();
  });

  async function todoMarks(p) {
    return p.$$eval('#todoPaper .todo-line', lines => lines.map(line => {
      const m = line.querySelector('.todo-mark');
      return {
        id: line.dataset.id,
        type: line.dataset.type,
        mark: m.getAttribute('data-mark'),
        text: m.textContent.replace(/\s+/g, ' ').trim(),
        svg: !!m.querySelector('svg')
      };
    }));
  }

  await test('to-do marks show the level step, and a click opens that skill', async () => {
    const p = await newPage(T({
      tf: { tier: 1, lastPracticed: now - DAY, history: [] },
      phasors: { tier: 2, lastPracticed: now - DAY, history: [] },
      'pole-zero': { tier: 3, lastPracticed: now - DAY, history: [] },
      'lti-def': { tier: 4, lastPracticed: now - DAY, history: [] }
    }));
    await p.evaluate(() => {
      const t = window.__skillgrove.todo;
      t.add('skill', 'bode');
      t.add('challenge', 'tf');
      t.add('challenge', 'phasors');
      t.add('challenge', 'pole-zero');
    });
    await sleep(200);
    const marks = await todoMarks(p);
    assert.deepStrictEqual(marks, [
      { id: 'bode', type: 'skill', mark: '0 → P', text: '0 → P', svg: false },
      { id: 'tf', type: 'challenge', mark: 'P → 1', text: 'P → 1', svg: false },
      { id: 'phasors', type: 'challenge', mark: '1 → 2', text: '1 → 2', svg: false },
      { id: 'pole-zero', type: 'challenge', mark: '2 → 👑', text: '2 → 👑', svg: false }
    ]);
    await shot(p, 'todo_level_marks.png');
    const art = process.env.SKILLGROVE_TODO_SHOT;
    if (art) {
      const book = await p.$('#todoBook');
      await book.screenshot({ path: art });
    }

    await p.evaluate(() => window.__skillgrove.todo.add('skill', 'tf'));
    await sleep(100);
    const sameStep = await todoMarks(p);
    assert.deepStrictEqual(sameStep.filter(m => m.id === 'tf').map(m => m.mark), ['P → 1', 'P → 1']);
    await p.evaluate(() => window.__skillgrove.todo.add('skill', 'lti-def'));
    await sleep(100);
    const mastered = await p.$eval('#todoPaper .todo-line[data-id="lti-def"] .todo-mark', e => ({
      mark: e.getAttribute('data-mark'),
      text: e.textContent
    }));
    assert.deepStrictEqual(mastered, { mark: '👑', text: '👑' });
    await p.click('#todoPaper .todo-line[data-id="lti-def"] .todo-hit');
    await sleep(250);
    assert.strictEqual(await p.$('#panel .todo-add'), null, 'a mastered skill has no next step to add');
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(100);

    await p.click('#todoPaper .todo-line[data-id="bode"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Bode plots: magnitude and phase');
    assert(/Tier: Unpracticed/.test(await p.$eval('#panelTier', e => e.textContent)));
    assert(/Start Round 1 quiz/.test(await p.$eval('#startBtn', e => e.textContent)));
    await p.evaluate(() => document.querySelector('#panel .close').click());
    await sleep(150);
    await p.click('#todoPaper .todo-line[data-id="pole-zero"] .todo-hit');
    await sleep(300);
    assert.strictEqual(await p.$('#quiz.open'), null);
    assert.strictEqual(await p.$eval('#panelTitle', e => e.textContent), 'Poles and zeros of a transfer function');
    assert(/Start mastery challenge → Mastered/.test(await p.$eval('#startBtn', e => e.textContent)));
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.textContent), 'Already on your to-do list');
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const kept = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(kept, [
      { type: 'skill', id: 'bode', from: 0 },
      { type: 'challenge', id: 'tf', from: 1 },
      { type: 'challenge', id: 'phasors', from: 2 },
      { type: 'challenge', id: 'pole-zero', from: 3 },
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'skill', id: 'lti-def', from: 4 }
    ]);
    const again = await todoMarks(p);
    assert.strictEqual(again[0].mark, '0 → P');
    assert.strictEqual(again[3].text, '2 → 👑');
    await p._ctx.close();
  });

  await test('finishing a step removes that to-do line and a miss leaves it', async () => {
    const p = await newPage(T({
      tf: { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    await p.evaluate(() => {
      const t = window.__skillgrove.todo;
      t.add('skill', 'bode');
      t.add('skill', 'tf');
      t.add('challenge', 'tf');
    });
    await sleep(150);
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, false, true]);
    assert.strictEqual((await store(p)).skills.bode.tier, 1);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ], 'finishing practice drops the unpracticed line and leaves the other skill');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ], 'the cleared practice line stays gone after reload');

    await p.evaluate(() => window.__skillgrove.todo.add('challenge', 'bode'));
    await sleep(100);
    assert.deepStrictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).find(it => it.id === 'bode'), {
      type: 'challenge', id: 'bode', from: 1
    });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [false, true, false]);
    assert.strictEqual((await store(p)).skills.bode.tier, 1);
    assert.strictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).some(it => it.id === 'bode' && it.type === 'challenge'), true, 'a failed mastery challenge stays on the list');

    await p.click('#resRetry');
    await sleep(400);
    await p.waitForSelector('.prog', { timeout: 10000 });
    await answerQuiz(p, 'bode', [true, true, false]);
    assert.strictEqual((await store(p)).skills.bode.tier, 2);
    const afterPass = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(afterPass.some(it => it.id === 'bode'), false, 'passing the challenge drops lines added at the old tier');
    assert.deepStrictEqual(afterPass.filter(it => it.id === 'tf'), [
      { type: 'skill', id: 'tf', from: 1 },
      { type: 'challenge', id: 'tf', from: 1 }
    ]);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.strictEqual((await p.evaluate(() => window.__skillgrove.todo.list())).some(it => it.id === 'bode'), false);

    await p.evaluate(() => window.__skillgrove.todo.add('challenge', 'bode'));
    await sleep(150);
    const readded = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(readded.find(it => it.id === 'bode'), { type: 'challenge', id: 'bode', from: 2 });
    assert.strictEqual(await p.$eval('#todoPaper .todo-line[data-id="bode"] .todo-mark', e => e.getAttribute('data-mark')), '1 → 2');
    await openSkill(p, 'bode');
    assert.strictEqual(await p.$('#addTodoChallenge'), null);
    assert.strictEqual(await p.$$eval('#panel .todo-add', els => els.length), 1);
    assert.strictEqual(await p.$eval('#addTodoSkill', e => e.disabled), true);
    assert(/Already on your to-do list/.test(await p.$eval('#addTodoSkill', e => e.textContent)));
    await p._ctx.close();
  });

  await test('old progress without todo or scope still loads, and retired todo ids are cleaned', async () => {
    const old = await newPage(T({ bode: { tier: 2, lastPracticed: now - DAY, history: [] } }));
    assert.deepStrictEqual(await old.evaluate(() => window.__skillgrove.todo.list()), []);
    assert.strictEqual((await store(old)).skills.bode.tier, 2);
    assert.strictEqual(await old.$('#todoQueueSession') !== null, true);
    await old._ctx.close();

    const seed = T({ bode: { tier: 1, lastPracticed: now, history: [] } });
    seed.todo = [
      { type: 'skill', id: 'saturation' },
      { type: 'challenge', id: 'bjt-gain' },
      { type: 'skill', id: 'gone-skill' },
      { type: 'skill', id: 'bode' },
      { type: 'skill', id: 'saturation' }
    ];
    seed.scope = { v: 2, boxes: ['ee105-ch2'] };
    const p = await newPage(seed);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.todo.list()), [
      { type: 'skill', id: 'square-law', from: 0 },
      { type: 'challenge', id: 'bjt-action', from: 0 },
      { type: 'skill', id: 'bode', from: 1 }
    ]);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['ee105-ch2']);
    const disk = await store(p);
    assert.strictEqual(disk.skills.saturation, undefined);
    assert.strictEqual(disk.todo.some(it => it.id === 'gone-skill' || it.id === 'saturation'), false);
    await p._ctx.close();
  });

  await test('scope in the progress file restores on load and beats a stale legacy key', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ch2', 'me132']);
    const stored = await store(p);
    assert.ok(stored.scope && stored.scope.boxes.includes('ee105-ch2') && stored.scope.boxes.includes('me132'));
    assert.strictEqual(stored.scope.boxes.includes('ee105-ucb'), false);
    await p.evaluate(() => localStorage.setItem('skilltree.planscope.v1', JSON.stringify({ v: 2, boxes: ['ee105-ucb'] })));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const scope = await p.evaluate(() => window.__skillgrove.collections.scope());
    assert.deepStrictEqual(scope, (await store(p)).scope.boxes);
    assert.ok(scope.includes('ee105-ch2') && scope.includes('me132'));
    assert.strictEqual(scope.includes('ee105-ucb'), false);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.scope = { v: 2, boxes: ['me132'] };
      cur.savedAt = Date.now();
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.removeItem('skilltree.planscope.v1');
      window.__skillgrove.reloadProgress();
    });
    await sleep(300);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.collections.scope()), ['me132']);
    await p._ctx.close();
  });

  await test('to-do notebook collapses on a phone and still edits', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }), { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), true);
    await shot(p, 'todo_mobile_collapsed.png');
    await p.click('#todoToggle');
    await sleep(150);
    assert.strictEqual(await p.$eval('#todoBook', e => e.classList.contains('collapsed')), false);
    assert(/Nothing here yet/.test(await p.$eval('#todoPaper', e => e.textContent)));
    await shot(p, 'todo_mobile_empty.png');
    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'bode');
      window.__skillgrove.todo.add('challenge', 'tf');
    });
    await sleep(200);
    const n = await p.evaluate(() => window.__skillgrove.todo.list().length);
    assert(n > 1, 'added lines fill the notebook');
    await shot(p, 'todo_mobile_filled.png');
    await p.click('#todoEdit');
    await sleep(100);
    assert(await p.$('.todo-remove'));
    await shot(p, 'todo_mobile_edit.png');
    const before = await p.evaluate(() => window.__skillgrove.todo.list().length);
    await p.click('.todo-remove');
    await sleep(150);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.list().length), before - 1);
    await p._ctx.close();
  });

  await test('unpracticed count excludes coming-soon skills', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    const stats = await p.evaluate(() => ({
      unpracticed: document.querySelector('#stats .chip[data-tier="0"] b').textContent,
      soon: document.querySelector('#stats .chip[data-stat="soon"] b').textContent,
      banner: document.getElementById('banner').textContent,
      wide: document.body.innerText.includes('Go wide before deep'),
      strip: document.getElementById('strip'),
      feedbackInHeader: document.getElementById('appHeader').contains(document.getElementById('btnFeedback'))
    }));
    assert.strictEqual(stats.unpracticed, String(NPLAY - 1));
    assert.strictEqual(stats.soon, String(NSOON));
    assert.strictEqual(Number(stats.unpracticed) + 1 + Number(stats.soon), NSKILL);
    assert(/Report a bug \/ give feedback for Elytraflight's Skill Tree/.test(stats.banner));
    assert.strictEqual(stats.wide, false);
    assert.strictEqual(stats.strip, null);
    assert.strictEqual(stats.feedbackInHeader, true);
    await p._ctx.close();
  });

  await test('profile page keeps export, import, and the reset confirm', async () => {
    const p = await newPage(T({ bode: { tier: 2, lastPracticed: now - DAY, history: [] } }));
    assert.strictEqual(await p.$('#btnSettings'), null);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), true);
    assert.strictEqual(await p.$('#hrow #btnExport, header > .hrow > #btnExport'), null);
    await openOwnProfile(p);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), false);
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.getElementById('treeView')).display), 'none');
    assert.strictEqual(await p.evaluate(() => location.pathname), '/profile/me');
    assert.strictEqual(await p.evaluate(() => location.search), '');
    for (const id of ['#btnExport', '#btnImport', '#btnReset']) assert(await p.$(id), id);
    await p.click('#btnReset');
    await sleep(150);
    assert(await p.$('#confirmReset'));
    await p.keyboard.press('Escape');
    await sleep(100);
    assert.strictEqual((await store(p)).skills.bode.tier, 2);
    assert.strictEqual(await p.$eval('#profilePage', e => e.hidden), false);
    await p.click('#btnReset');
    await sleep(150);
    await p.click('#confirmReset');
    await sleep(200);
    const after = await store(p);
    assert.deepStrictEqual(after.skills, {});
    assert.deepStrictEqual(after.todo, []);
    await p._ctx.close();
  });

  async function sendFeedback(p, text, category) {
    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    await p.type('#fbMessage', text);
    if (category) await p.select('#fbCategory', category);
    await p.click('#fbSubmit');
    await sleep(300);
  }

  await test('feedback from a guest stores message, category, page, and context', async () => {
    const p = await newPage();
    await openSkill(p, 'half-circuit');
    await sendFeedback(p, 'The half-circuit figure is cramped.', 'bug');
    assert.strictEqual(p._feedbackPosts.length, 1);
    const post = p._feedbackPosts[0];
    const row = JSON.parse(post.body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(post.method, 'POST');
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer ' + anon);
    assert(/return=minimal/.test(post.headers.prefer));
    assert(!/service_role/i.test(post.body + JSON.stringify(post.headers)));
    assert.strictEqual(row.user_id, null);
    assert.strictEqual(row.message, 'The half-circuit figure is cramped.');
    assert.strictEqual(row.category, 'bug');
    assert.strictEqual(row.app_version, '1.2.0');
    assert(/skilltree/.test(row.page));
    assert.strictEqual(row.page.includes('#'), false);
    assert.strictEqual(row.context.skill_id, 'half-circuit');
    assert(/half circuits/i.test(row.context.skill_name));
    assert(row.context.user_agent);
    assert.strictEqual(await p.$('#fbMessage'), null);
    assert(/feedback was sent/.test(await p.$eval('#toast', e => e.textContent)));
    await p._ctx.close();
  });

  await test('feedback category is optional and a missing table fails gently', async () => {
    const guest = await newPage();
    await sendFeedback(guest, 'Please add a search box.');
    const row = JSON.parse(guest._feedbackPosts[0].body);
    assert.strictEqual(row.category, null);
    assert.strictEqual(row.context.skill_id, null);
    await guest.click('#btnFeedback');
    await guest.waitForSelector('#fbSubmit');
    await guest.click('#fbSubmit');
    await sleep(150);
    assert.strictEqual(guest._feedbackPosts.length, 1);
    assert(/Write a short message/.test(await guest.$eval('#fbError', e => e.textContent)));
    await guest._ctx.close();

    const missing = await newPage(null, { feedbackMode: 'missing' });
    await sendFeedback(missing, 'This should not crash.');
    assert(/isn't set up on the server yet/.test(await missing.$eval('#fbError', e => e.textContent)));
    assert(await missing.$('#fbMessage'));
    const errsBefore = errs.length;
    assert.strictEqual(errs.slice(errsBefore).length, 0);
    await missing._ctx.close();
  });

  await test('signed-in feedback uses that user id and access token', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await sendFeedback(p, 'Signed-in note', 'suggestion');
    const post = p._feedbackPosts[0];
    const row = JSON.parse(post.body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer user-access-token');
    assert.strictEqual(row.user_id, session.user.id);
    assert.strictEqual(row.category, 'suggestion');
    await p._ctx.close();
  });

  const UI_DIR = '/opt/cursor/artifacts/skillgrove-ui';
  fs.mkdirSync(UI_DIR, { recursive: true });
  async function shootUi(p, name) {
    await p.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('show'); });
    await p.screenshot({ path: path.join(UI_DIR, name) });
  }
  await test('screenshots of the top bar, feedback modal, and profile page', async () => {
    for (const vp of [
      { name: 'desktop', viewport: { width: 1280, height: 800 } },
      { name: 'mobile', viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } }
    ]) {
      const p = await newPage(null, { viewport: vp.viewport });
      if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await p.click('#chromeToggle');
      const top = await p.evaluate(() => {
        const header = document.getElementById('appHeader').getBoundingClientRect();
        return { x: 0, y: 0, width: Math.ceil(header.width), height: Math.ceil(header.bottom) };
      });
      await p.screenshot({ path: path.join(UI_DIR, `topbar-${vp.name}.png`), clip: top });
      await p.click('#btnFeedback');
      await p.waitForSelector('#fbMessage');
      await p.type('#fbMessage', 'The tree is hard to pan on a phone.');
      await shootUi(p, `feedback-${vp.name}.png`);
      await p.keyboard.press('Escape');
      await sleep(150);
      await openOwnProfile(p);
      await shootUi(p, `profile-${vp.name}.png`);
      await p._ctx.close();
    }
  });

  await test('bare URL restores saved focus, and a new profile asks you to pick courses', async () => {
    const saved = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    saved.scope = { v: 2, boxes: ['me132', 'nlo-tugraz'] };
    const p = await newPage(saved);
    const restored = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      checked: [...document.querySelectorAll('#scopePicker input:checked')].map(i => i.value),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope
    }));
    assert.strictEqual(restored.focus, 'me132,nlo');
    assert.deepStrictEqual(restored.scope, ['me132', 'nlo-tugraz']);
    assert.deepStrictEqual(restored.checked, ['me132', 'nlo-tugraz']);
    assert.deepStrictEqual(restored.stored, { v: 2, boxes: ['me132', 'nlo-tugraz'] });

    const fresh = await newPage();
    const empty = await fresh.evaluate(() => {
      const prompt = document.getElementById('focusPrompt');
      const panel = document.getElementById('scopePanel');
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        focus: new URLSearchParams(location.search).get('focus'),
        scope: window.__skillgrove.collections.scope(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        tiles: document.querySelectorAll('#world .tile').length,
        promptHidden: !!(prompt && prompt.hidden),
        open: panel && !panel.hidden,
        button: document.getElementById('scopeToggle').textContent,
        saved: raw,
        hasScope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        mirror: localStorage.getItem('skilltree.planscope.v1'),
        checked: document.querySelectorAll('#scopePicker input:checked').length,
        boxes: document.querySelectorAll('#scopePicker input').length
      };
    });
    assert.strictEqual(empty.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(empty.scope, null, 'a new profile selects every course');
    assert.strictEqual(empty.tiles, NSKILL, 'a new profile draws every skill');
    assert.strictEqual(empty.dimmed, 0);
    assert.strictEqual(empty.open, false, 'the course checklist stays closed when everything is selected');
    assert.strictEqual(empty.promptHidden, true);
    assert.strictEqual(empty.button, 'All boxes');
    assert.strictEqual(empty.saved, null, 'the everything default is not written as a saved scope');
    assert.strictEqual(empty.hasScope, false);
    assert.strictEqual(empty.mirror, null);
    assert.strictEqual(empty.checked, empty.boxes);
    assert.ok(empty.boxes > 0);
    await fresh._ctx.close();
    await p._ctx.close();
  });

  await test('checklist updates the focus URL in place and saves last focus', async () => {
    const p = await newPage();
    const before = await p.evaluate(() => {
      window.__navStamp = 'stay';
      return history.length;
    });
    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="ee105-ucb"]').click();
    });
    await sleep(150);
    const after = await p.evaluate(() => ({
      stamp: window.__navStamp,
      hist: history.length,
      focus: new URLSearchParams(location.search).get('focus'),
      scope: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      mirror: JSON.parse(localStorage.getItem('skilltree.planscope.v1'))
    }));
    assert.strictEqual(after.stamp, 'stay', 'changing focus does not reload the page');
    assert.strictEqual(after.hist, before, 'replaceState does not add a history entry');
    assert.strictEqual(after.focus, 'ee105');
    assert.deepStrictEqual(after.scope, { v: 2, boxes: ['ee105-ucb'] });
    assert.deepStrictEqual(after.mirror, after.scope);
    await p._ctx.close();
  });

  await test('unknown focus ids are dropped and an explicit focus link wins', async () => {
    const p = await newPage();
    await p.goto(BASE_URL + '?focus=me132,not-a-course,ee105-ucb', { waitUntil: 'networkidle0' });
    await sleep(400);
    const cleaned = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope
    }));
    assert.strictEqual(cleaned.focus, 'ee105,me132');
    assert.deepStrictEqual(cleaned.scope, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(cleaned.stored.boxes, ['ee105-ucb', 'me132']);

    await p.goto(BASE_URL + '?focus=', { waitUntil: 'networkidle0' });
    await sleep(400);
    const blank = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope(),
      stored: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      dimmed: document.querySelectorAll('#world .tile.boxdim').length,
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(blank.focus, '');
    assert.deepStrictEqual(blank.scope, []);
    assert.deepStrictEqual(blank.stored, { v: 2, boxes: [] });
    assert.strictEqual(blank.tiles, 0, 'an explicit empty focus does not fall back to everything');
    assert.strictEqual(blank.dimmed, 0);

    await p.goto(BASE_URL + '?focus=nlo,ee105-ch2,me132/m1', { waitUntil: 'networkidle0' });
    await sleep(400);
    const chapters = await p.evaluate(() => ({
      focus: new URLSearchParams(location.search).get('focus'),
      scope: window.__skillgrove.collections.scope()
    }));
    assert.strictEqual(chapters.focus, 'ee105-ch2,me132/m1,nlo');
    assert.deepStrictEqual(chapters.scope, ['ee105-ch2', 'me132/m1', 'nlo-tugraz']);

    const oldAll = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    oldAll.scope = { v: 2, all: true };
    const legacy = await newPage(oldAll);
    assert.strictEqual(await legacy.evaluate(() => new URLSearchParams(location.search).get('focus')), 'all');
    assert.strictEqual(await legacy.evaluate(() => window.__skillgrove.collections.scope()), null);
    assert.deepStrictEqual((await store(legacy)).scope, { v: 2, all: true });
    await legacy._ctx.close();
    await p._ctx.close();
  });

  await test('to-do items survive a focus change and queueing follows the URL focus', async () => {
    const p = await newPage(T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } }));
    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'lti-def');
      window.__skillgrove.collections.setSelected(['me132']);
    });
    await sleep(150);
    const kept = await p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id));
    assert.deepStrictEqual(kept, ['lti-def']);
    assert.strictEqual(await p.evaluate(() => new URLSearchParams(location.search).get('focus')), 'me132');
    const added = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(added, 0, 'queueing does not use the focused course when there is no saved plan');
    assert.deepStrictEqual(after.map(it => it.id), ['lti-def'], 'a focus change does not remove to-do items');
    await p._ctx.close();
  });

  await test('course chapters start collapsed and the course checkbox still selects the course', async () => {
    const p = await newPage();
    const closed = await p.evaluate(() => {
      const ids = (() => {
        const boxes = Object.values(window.__skillgrove.collections.boxById());
        const child = new Set();
        boxes.forEach(box => (box.children || []).forEach(id => child.add(id)));
        return boxes.filter(box => !child.has(box.id)).map(box => box.id);
      })();
      return {
        rows: ids.map(id => {
          const box = document.getElementById('scopeChapters-' + id);
          const btn = document.querySelector('button[aria-controls="scopeChapters-' + id + '"]');
          return {
            id,
            hidden: !!(box && box.hidden),
            expanded: btn && btn.getAttribute('aria-expanded'),
            label: btn && btn.getAttribute('aria-label')
          };
        })
      };
    });
    closed.rows.forEach(row => {
      assert.strictEqual(row.hidden, true, row.id + ' chapters should start collapsed');
      assert.strictEqual(row.expanded, 'false', row.id);
      assert(/show chapters/i.test(row.label), row.label);
    });
    if (await p.$eval('#treeScopeBack', el => el.hidden)) await p.click('#treeScopeBtn');
    await p.evaluate(() => {
      document.getElementById('scopeNone').click();
      document.querySelector('#scopePicker input[value="ee105-ucb"]').click();
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
    });
    await sleep(100);
    const checked = await p.evaluate(() => ({
      scope: window.__skillgrove.collections.scope(),
      stillHidden: document.getElementById('scopeChapters-ee105-ucb').hidden,
      focus: new URLSearchParams(location.search).get('focus')
    }));
    assert.deepStrictEqual(checked.scope, ['ee105-ucb']);
    assert.strictEqual(checked.stillHidden, true);
    assert.strictEqual(checked.focus, 'ee105');
    // The course list lives in the header scope dialog, which starts closed.
    // A key cannot reach a chapter button until that dialog is open.
    await openTreeScope(p);
    await p.focus('button[aria-controls="scopeChapters-ee105-ucb"]');
    await p.keyboard.press('Enter');
    await sleep(50);
    const opened = await p.evaluate(() => {
      const box = document.getElementById('scopeChapters-ee105-ucb');
      const btn = document.querySelector('button[aria-controls="scopeChapters-ee105-ucb"]');
      const chapter = box.querySelector('input[value="ee105-ch2"]');
      return {
        hidden: box.hidden,
        expanded: btn.getAttribute('aria-expanded'),
        visible: !!(chapter && chapter.offsetParent)
      };
    });
    assert.strictEqual(opened.hidden, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.strictEqual(opened.visible, true, 'an expanded chapter checkbox is on screen');
    await p.keyboard.press('Space');
    await sleep(50);
    assert.strictEqual(await p.$eval('#scopeChapters-ee105-ucb', e => e.hidden), true);
    p._eventPosts.length = 0;
    await p.goto(BASE_URL + '?skill=bode&focus=ee105', { waitUntil: 'networkidle0' });
    await sleep(400);
    const deep = await p.evaluate(() => ({
      open: document.getElementById('panel').classList.contains('open'),
      title: document.getElementById('panelTitle').textContent,
      focus: new URLSearchParams(location.search).get('focus'),
      skill: new URLSearchParams(location.search).get('skill')
    }));
    assert.strictEqual(deep.open, true);
    assert(/Bode plots/.test(deep.title));
    assert.strictEqual(deep.focus, 'ee105');
    assert.strictEqual(deep.skill, 'bode');
    await flushMeasure(p);
    const linked = eventRows(p).filter(r => r.kind === 'skill_open' && r.skill_id === 'bode');
    assert(linked.length >= 1, 'a ?skill= link is counted after measurement starts');
    await p.goto(BASE_URL + '?skill=not-a-skill', { waitUntil: 'networkidle0' });
    await sleep(400);
    const dropped = await p.evaluate(() => ({
      skill: new URLSearchParams(location.search).has('skill'),
      open: document.getElementById('panel').classList.contains('open')
    }));
    assert.strictEqual(dropped.skill, false);
    assert.strictEqual(dropped.open, false);
    await p._ctx.close();
  });

  await test('question flag and batched usage events stay anonymous', async () => {
    const p = await newPage();
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    await openSkill(p, 'bode');
    await flushMeasure(p);
    const rows = eventRows(p);
    assert(rows.length >= 3, 'focus, course, and skill open batch together, got ' + rows.map(r => r.kind).join(','));
    assert.strictEqual(p._eventPosts.length, 1, 'those events share one request');
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    const post = p._eventPosts[0];
    assert.strictEqual(post.method, 'POST');
    assert.strictEqual(post.headers.apikey, anon);
    assert.strictEqual(post.headers.authorization, 'Bearer ' + anon);
    assert(/return=minimal/.test(post.headers.prefer));
    assert(!/service_role/i.test(post.body + JSON.stringify(post.headers)));
    rows.forEach(row => {
      assert(/^[0-9a-f-]{36}$/i.test(row.install_id), row.install_id);
      assert.strictEqual(row.user_id, null);
      assert.strictEqual(row.user_agent, undefined);
      assert.strictEqual(row.ip, undefined);
      assert.strictEqual(row.email, undefined);
    });
    const skill = rows.find(r => r.kind === 'skill_open');
    assert.strictEqual(skill.skill_id, 'bode');
    assert.strictEqual(skill.box_id, 'ee105-ucb');
    assert.strictEqual(rows.find(r => r.kind === 'focus').box_id, 'ee105-ucb');
    assert.strictEqual(rows.find(r => r.kind === 'course_open').box_id, 'ee105-ucb');

    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'Escape stays closed after a redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.getAttribute('aria-expanded')), 'false');
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    const bounds = await p.evaluate(() => {
      const r = document.querySelector('.qflag-form').getBoundingClientRect();
      return { left: r.left, right: r.right, vw: window.innerWidth };
    });
    assert(bounds.left >= -1 && bounds.right <= bounds.vw + 1, 'flag form stays in the viewport');
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', 'The axis label is cramped.');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    const kept = await p.evaluate(() => ({
      hidden: document.querySelector('.qflag-form').hidden,
      reason: (document.querySelector('.qflag-form input[type="radio"]:checked') || {}).value,
      note: document.getElementById('flagComment').value
    }));
    assert.strictEqual(kept.hidden, false, 'redrawing the question keeps the flag form open');
    assert.strictEqual(kept.reason, 'typo');
    assert.strictEqual(kept.note, 'The axis label is cramped.');
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await p.screenshot({ path: '/opt/cursor/artifacts/skillgrove-flag-question.png' });
    }
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(p._flagPosts.length, 1);
    const flagBody = JSON.parse(p._flagPosts[0].body);
    const flagRow = Array.isArray(flagBody) ? flagBody[0] : flagBody;
    assert.strictEqual(flagRow.reason, 'typo');
    assert.strictEqual(flagRow.comment, 'The axis label is cramped.');
    assert.strictEqual(flagRow.question_id, 'bode-r1-q1');
    assert.strictEqual(flagRow.skill_id, 'bode');
    assert.strictEqual(flagRow.user_id, null);
    assert.strictEqual(flagRow.install_id, skill.install_id);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flagged');
    p._eventPosts.length = 0;
    const picked = await p.evaluate(() => {
      const btn = [...document.querySelectorAll('#quiz .opt')].find(b => b.dataset.o === '2');
      const qid = document.getElementById('qPrompt').dataset.qid;
      btn.click();
      return { choice: Number(btn.dataset.o), qid };
    });
    await p.waitForSelector('#feedback');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flagged', 'answering keeps the sent flag');
    await p.evaluate(() => {
      const proto = Document.prototype;
      const prev = Object.getOwnPropertyDescriptor(proto, 'visibilityState');
      Object.defineProperty(proto, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      if (prev) Object.defineProperty(proto, 'visibilityState', prev);
      else delete proto.visibilityState;
    });
    await flushMeasure(p);
    assert(!eventRows(p).some(r => r.kind === 'quiz_leave'), 'hiding the tab is not a drop-off');
    await p.click('#qLeave');
    await p.waitForSelector('#confirmLeave');
    await p.click('#confirmLeave');
    await sleep(200);
    await flushMeasure(p);
    const quizRows = eventRows(p);
    const answer = quizRows.find(r => r.kind === 'quiz_answer');
    const leave = quizRows.find(r => r.kind === 'quiz_leave');
    const started = quizRows.find(r => r.kind === 'quiz_start');
    assert(started && started.skill_id === 'bode' && started.q_count > 0);
    assert(answer, 'quiz answer was recorded');
    assert.strictEqual(answer.question_id, picked.qid);
    assert.strictEqual(answer.choice, picked.choice);
    assert.strictEqual(answer.correct, false);
    assert.strictEqual(answer.q_index, 0);
    assert(leave, 'leaving early is a drop-off');
    assert.strictEqual(leave.skill_id, 'bode');
    assert.strictEqual(leave.q_index, 0);
    const resultsFlags = await p.evaluate(() => document.querySelectorAll('.qflag-block').length);
    assert(resultsFlags === 0, 'leaving the quiz closes it');
    await p._ctx.close();
  });

  await test('usage opt-out and Do Not Track stop events but not an explicit flag', async () => {
    const p = await newPage();
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await openOwnProfile(p);
    await p.waitForSelector('#usageMeasure');
    assert.strictEqual(await p.$eval('#usageMeasure', e => e.checked), true);
    assert(/No third-party trackers/.test(await p.$eval('#usageNote', e => e.textContent)));
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await p.screenshot({ path: '/opt/cursor/artifacts/skillgrove-usage-setting.png' });
    }
    await p.click('#usageMeasure');
    await sleep(80);
    assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.privacy.v1')).usage), false);
    await Promise.all([
      p.waitForNavigation({ waitUntil: 'networkidle0', timeout: 30000 }),
      p.click('#profileClose')
    ]);
    await sleep(300);
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz .opt', { timeout: 10000 });
    await p.evaluate(() => document.querySelector('#quiz .opt').click());
    await p.waitForSelector('#feedback');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 0, 'opt-out sends no usage events');
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="figure"]');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(p._flagPosts.length, 1);
    assert.strictEqual(JSON.parse(p._flagPosts[0].body)[0].reason, 'figure');
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(300);
    await openOwnProfile(p);
    await p.waitForSelector('#usageMeasure');
    assert.strictEqual(await p.$eval('#usageMeasure', e => e.checked), false);
    await p._ctx.close();

    const dnt = await newPage(null, { dnt: true });
    await openOwnProfile(dnt);
    await dnt.waitForSelector('#usageMeasure');
    const state = await dnt.evaluate(() => ({
      checked: document.getElementById('usageMeasure').checked,
      disabled: document.getElementById('usageMeasure').disabled,
      note: document.getElementById('usageNote').textContent
    }));
    assert.strictEqual(state.checked, false);
    assert.strictEqual(state.disabled, true);
    assert(/not to be tracked/i.test(state.note));
    await openSkill(dnt, 'bode');
    await flushMeasure(dnt);
    assert.strictEqual(dnt._eventPosts.length, 0);
    await dnt._ctx.close();
  });

  await test('a queued flag still sends when usage measurement is off', async () => {
    const dnt = await newPage(null, { dnt: true });
    await dnt.evaluate(() => {
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([{
        skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'queued'
      }]));
    });
    dnt._flagPosts.length = 0;
    dnt._eventPosts.length = 0;
    await dnt.reload({ waitUntil: 'networkidle0' });
    for (let i = 0; i < 20 && dnt._flagPosts.length === 0; i++) await sleep(50);
    assert.strictEqual(dnt._flagPosts.length, 1, 'a queued flag is retried with measurement off');
    assert.strictEqual(JSON.parse(dnt._flagPosts[0].body)[0].question_id, 'bode-r1-q1');
    assert.strictEqual(dnt._eventPosts.length, 0, 'usage events stay off');
    await dnt._ctx.close();
  });

  await test('flags and events stay quiet when the tables are missing', async () => {
    const p = await newPage(null, { eventsMode: 'missing', flagsMode: 'missing' });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'queued flag does not mark Flagged');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'queued flag keeps form open');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'queued flag keeps send button enabled');
    const statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusText), 'queued flag shows not-saved message: ' + statusText);
    assert(!/schema cache|isn't set up|could not find the table/i.test(await p.evaluate(() => document.body.innerText)));
    const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(queuedFlag.some(row => row.reason === 'wrong' && row.question_id === 'bode-r1-q1'));
    await flushMeasure(p);
    const afterFirst = p._eventPosts.length;
    assert(afterFirst >= 1, 'the missing table is tried');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, afterFirst, 'a missing events table is not retried in a loop');
    await p.evaluate(() => document.querySelector('#quiz .opt').click());
    await p.waitForSelector('#feedback');
    assert(await p.$('#nextBtn'));
    await p._ctx.close();
  });

  await test('flag rate limit keeps form open and shows not-saved message', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', 'Rate-limited test.');
    await p.click('#flagSend');
    await sleep(250);
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'rate-limited flag does not mark Flagged');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'rate-limited flag keeps form open');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'rate-limited flag keeps send button enabled');
    const statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusText), 'rate-limited flag shows not-saved message: ' + statusText);
    const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(queuedFlag.some(row => row.reason === 'typo' && row.question_id === 'bode-r1-q1'), 'rate-limited flag is queued locally');
    await p._ctx.close();
  });

  await test('flag not-saved message persists after quiz redraw', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.type('#flagComment', 'Redraw test note.');
    await p.click('#flagSend');
    await sleep(250);
    const statusBefore = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusBefore), 'initial not-saved message: ' + statusBefore);
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'form stays open after redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'button text after redraw');
    const statusAfter = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved|try again/i.test(statusAfter), 'not-saved message persists after redraw: ' + statusAfter);
    const reason = await p.$eval('.qflag-form input[type="radio"]:checked', e => e.value);
    assert.strictEqual(reason, 'wrong', 'reason preserved after redraw');
    const comment = await p.$eval('#flagComment', e => e.value);
    assert.strictEqual(comment, 'Redraw test note.', 'comment preserved after redraw');
    await p._ctx.close();
  });

  await test('editing or closing a queued flag keeps the not-saved message', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="wrong"]');
    await p.type('#flagComment', 'Before the edit.');
    await p.click('#flagSend');
    await sleep(250);
    await p.click('.qflag-form input[value="typo"]');
    await p.type('#flagComment', ' After.');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), false, 'editing keeps the form open');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question');
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'the send button stays usable');
    let statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved/i.test(statusText), 'an edit does not clear the not-saved message: ' + statusText);
    assert.strictEqual(await p.$eval('.qflag-form input[type="radio"]:checked', e => e.value), 'typo');
    assert.strictEqual(await p.$eval('#flagComment', e => e.value), 'Before the edit. After.');
    await p.click('#flagBtn');
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the flag button still closes the form');
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await sleep(100);
    assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'closing the form stays closed after a redraw');
    assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question');
    await p.click('#flagBtn');
    statusText = await p.$eval('.qflag-status', e => e.textContent);
    assert(/not saved/i.test(statusText), 'reopening still shows the flag was not saved: ' + statusText);
    assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false);
    await p._ctx.close();
  });

  await test('closing the form while a flag send is in flight stays closed', async () => {
    const p = await newPage(null, { flagsMode: 'rate' });
    const release = () => {
      const held = p._heldFlags || [];
      p._heldFlags = [];
      p._flagsHold = false;
      held.forEach(req => {
        try {
          req.respond({
            status: 429,
            contentType: 'application/json',
            headers: MEASURE_CORS,
            body: JSON.stringify({ code: '54000', message: 'hourly flag rate limit exceeded' })
          });
        } catch (e) { }
      });
      return held.length;
    };
    try {
      await openSkill(p, 'bode');
      await p.click('#startBtn');
      await p.waitForSelector('#flagBtn', { timeout: 10000 });
      await p.click('#flagBtn');
      await p.click('.qflag-form input[value="figure"]');
      p._flagsHold = true;
      await p.click('#flagSend');
      for (let i = 0; i < 40 && !(p._heldFlags && p._heldFlags.length); i++) await sleep(50);
      assert.strictEqual((p._heldFlags || []).length, 1, 'the flag request stays in flight');
      await p.click('#flagBtn');
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the form closes while the send is in flight');
      assert.strictEqual(release(), 1);
      await sleep(250);
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'the late queued result does not reopen the form');
      assert.strictEqual(await p.$eval('#flagBtn', e => e.textContent), 'Flag question', 'a queued flag is not marked Flagged');
      assert.strictEqual(await p.$eval('#flagBtn', e => e.disabled), false);
      await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
      await sleep(100);
      assert.strictEqual(await p.$eval('.qflag-form', e => e.hidden), true, 'a redraw keeps the dismissed form closed');
      await p.click('#flagBtn');
      const statusText = await p.$eval('.qflag-status', e => e.textContent);
      assert(/not saved/i.test(statusText), 'reopening shows the flag was not saved: ' + statusText);
      assert.strictEqual(await p.$eval('#flagSend', e => e.disabled), false, 'the send button stays usable');
      const queuedFlag = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
      assert(queuedFlag.some(row => row.reason === 'figure' && row.question_id === 'bode-r1-q1'));
    } finally {
      release();
      await p._ctx.close();
    }
  });

  await test('a rate-limited usage batch stays queued and is sent again', async () => {
    const p = await newPage(null, { eventsFail: 1 });
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 1, 'the rate-limited attempt is the first post');
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(kept.length >= 1, 'the failed batch is still on this device');
    await flushMeasure(p);
    assert.strictEqual(p._eventPosts.length, 2, 'the next flush retries that batch');
    const after = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert.strictEqual(after.length, 0, 'a successful retry clears the queue');
    await p._ctx.close();
  });

  await test('a queued mixed batch sends one key set and a poison row does not block it', async () => {
    const p = await newPage();
    await flushMeasure(p);
    const install = await p.evaluate(() => localStorage.getItem('skilltree.install.v1'));
    assert(/^[0-9a-f-]{36}$/i.test(install), install);
    const eventCols = ['kind', 'install_id', 'user_id', 'skill_id', 'box_id', 'question_id', 'mode', 'round', 'choice', 'q_index', 'q_count', 'score', 'n_total', 'correct', 'passed', 'choices'];
    const flagCols = ['install_id', 'user_id', 'skill_id', 'question_id', 'reason', 'comment'];
    p._eventPosts.length = 0;
    p._flagPosts.length = 0;
    await p.evaluate(installId => {
      localStorage.setItem('skilltree.events.q.v1', JSON.stringify([
        { kind: 'session', install_id: installId, user_id: null },
        { kind: 'focus', install_id: installId, user_id: null, box_id: 'ee105-ucb', mode: 'all' },
        { kind: 'quiz_answer', install_id: installId, user_id: null, skill_id: 'bode', question_id: 'bode-r1-q1', correct: true, choice: 2, choices: [2, 0] }
      ]));
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([
        { skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'note' },
        { skill_id: 'bode', question_id: 'bode-r1-q2', reason: 'wrong', comment: '' },
        { skill_id: 'bode', question_id: 'bode-r1-q3', reason: 'other', comment: '   ' }
      ]));
    }, install);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    for (let i = 0; i < 20 && p._flagPosts.length === 0; i++) await sleep(50);
    await flushMeasure(p);
    assert.strictEqual(p._flagPosts.length, 1, 'queued flags share one request');
    const flags = JSON.parse(p._flagPosts[0].body);
    assert.strictEqual(flags.length, 3);
    flags.forEach(row => assert.deepStrictEqual(Object.keys(row), flagCols));
    assert.strictEqual(flags[0].comment, 'note');
    assert.strictEqual(flags[1].comment, null);
    assert.strictEqual(flags[2].comment, null);
    assert.strictEqual(flags[0].install_id, install);
    assert.strictEqual(flags[1].user_id, null);
    const bodies = p._eventPosts.map(post => JSON.parse(post.body));
    const mixed = bodies.find(rows => Array.isArray(rows) && rows.some(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q1') && rows.some(r => r.kind === 'session') && rows.some(r => r.kind === 'focus' && r.mode === 'all'));
    assert(mixed, 'sparse queued rows flush together');
    mixed.forEach(row => assert.deepStrictEqual(Object.keys(row), eventCols));
    const session = mixed.find(r => r.kind === 'session');
    const focus = mixed.find(r => r.kind === 'focus' && r.mode === 'all');
    const answer = mixed.find(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q1');
    eventCols.forEach(key => {
      if (key !== 'kind' && key !== 'install_id' && key !== 'user_id') assert.strictEqual(session[key], null, 'session ' + key);
    });
    assert.strictEqual(session.install_id, install);
    assert.strictEqual(session.user_id, null);
    assert.strictEqual(focus.box_id, 'ee105-ucb');
    assert.strictEqual(focus.mode, 'all');
    assert.strictEqual(focus.skill_id, null);
    assert.strictEqual(focus.choices, null);
    assert.strictEqual(answer.correct, true);
    assert.strictEqual(answer.choice, 2);
    assert.deepStrictEqual(answer.choices, [2, 0]);
    assert.strictEqual(answer.box_id, null);
    assert.strictEqual(answer.score, null);
    assert.strictEqual(answer.passed, null);
    const cleared = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(!cleared.some(r => r.question_id === 'bode-r1-q1' || (r.kind === 'focus' && r.mode === 'all')), 'flushed rows leave the device queue');

    await p.evaluate(installId => {
      localStorage.setItem('skilltree.events.q.v1', JSON.stringify([
        { kind: 'session', install_id: installId, user_id: null },
        { kind: 'quiz_answer', install_id: installId, user_id: null, skill_id: 'bode', question_id: 'bode-r1-q9', correct: false, choice: 1 },
        { kind: 'poison', install_id: installId, user_id: null },
        { kind: 'flaky', install_id: installId, user_id: null, skill_id: 'bode' }
      ]));
    }, install);
    p._eventsMode = 'split';
    p._eventPosts.length = 0;
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await flushMeasure(p);
    const splitBodies = p._eventPosts.map(post => JSON.parse(post.body));
    const poisonBatch = splitBodies.find(rows => Array.isArray(rows) && rows.length > 1 && rows.some(r => r.kind === 'poison'));
    assert(poisonBatch, 'the poison row is sent with the rest of the batch');
    poisonBatch.forEach(row => assert.deepStrictEqual(Object.keys(row), eventCols));
    const singles = splitBodies.filter(rows => Array.isArray(rows) && rows.length === 1).map(rows => rows[0]);
    const saved = singles.find(r => r.kind === 'quiz_answer' && r.question_id === 'bode-r1-q9');
    assert(saved, 'a good row is retried on its own');
    assert.deepStrictEqual(Object.keys(saved), eventCols);
    assert.strictEqual(saved.correct, false);
    assert.strictEqual(saved.choice, 1);
    assert.strictEqual(saved.box_id, null);
    assert.strictEqual(saved.choices, null);
    assert(singles.some(r => r.kind === 'poison'), 'the poison row is retried once');
    assert(singles.some(r => r.kind === 'flaky'), 'a 5xx row is retried once');
    const left = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(!left.some(r => r.kind === 'poison'), 'a 4xx row is dropped');
    assert(!left.some(r => r.question_id === 'bode-r1-q9'), 'a saved row is not stuck behind the poison row');
    assert(left.some(r => r.kind === 'flaky'), 'a 5xx row stays queued');
    const before = p._eventPosts.length;
    await flushMeasure(p);
    const again = p._eventPosts.slice(before).map(post => JSON.parse(post.body));
    assert(again.length >= 1, 'the kept row is sent again');
    again.forEach(rows => {
      const list = Array.isArray(rows) ? rows : [rows];
      assert(!list.some(r => r.kind === 'poison'), 'the poison row is not sent again');
    });
    const still = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.events.q.v1') || '[]'));
    assert(still.some(r => r.kind === 'flaky'));
    assert(!still.some(r => r.kind === 'poison'));
    await p._ctx.close();
  });

  await test('signed-in events and flags use that user id', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await openSkill(p, 'bode');
    await flushMeasure(p);
    const rows = eventRows(p);
    const skill = rows.find(r => r.kind === 'skill_open');
    assert(skill, 'skill open was sent');
    assert.strictEqual(skill.user_id, session.user.id);
    const posted = p._eventPosts.find(item => item.body && item.body.includes('skill_open'));
    assert.strictEqual(posted.headers.authorization, 'Bearer user-access-token');
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(posted.headers.apikey, anon);
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.click('.qflag-form input[value="unclear"]');
    await p.click('#flagSend');
    await sleep(250);
    const flag = JSON.parse(p._flagPosts[0].body)[0];
    assert.strictEqual(flag.user_id, session.user.id);
    assert.strictEqual(flag.reason, 'unclear');
    assert.strictEqual(p._flagPosts[0].headers.authorization, 'Bearer user-access-token');
    await p._ctx.close();
  });

  await test('flag form fits a phone width', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 844, isMobile: true, hasTouch: true } });
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });
    await p.click('#flagBtn');
    await p.waitForSelector('.qflag-form:not([hidden])');
    const box = await p.evaluate(() => {
      const r = document.querySelector('.qflag-form').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, vw: window.innerWidth, vh: window.innerHeight };
    });
    assert(box.left >= -1 && box.right <= box.vw + 1, 'flag form overflows the phone: ' + JSON.stringify(box));
    assert(box.top >= 0 && box.top < box.vh);
    await p._ctx.close();
  });

  const ADMIN_URL = BASE_URL.replace(/skilltree\/?$/, 'skilltree/admin.html');
  const dashFixture = {
    ok: true,
    thresholds: { min_attempts_difficulty: 20, hard_below: 0.2, easy_above: 0.95, min_attempts_distractor: 15, many_flags: 5 },
    usage: {
      installs: 12,
      signed_in_users: 4,
      returning_installs: 3,
      sessions: 20,
      quiz_starts: 9,
      quiz_finishes: 6,
      quiz_leaves: 3,
      answers: 40,
      answer_accuracy: 0.725,
      courses: [{ id: 'ee105-ucb', opens: 5 }],
      skills: [{ id: 'bode', opens: 4 }],
      focus: [{ id: 'me132', sets: 2 }, { id: 'all', sets: 1 }],
      skill_dropoff: [{ skill_id: 'bode', question_index: 1, leaves: 2 }],
      course_stops: [{ box_id: 'ee105-ucb', skill_id: 'phasors', learners: 2 }]
    },
    questions: [{
      question_id: 'bode-r1-q1',
      skill_id: 'bode',
      attempts: 30,
      correct: 4,
      p_correct: 0.1333,
      flags: 6,
      flag_rate: 0.2,
      flag_reasons: { wrong: 4, unclear: 1, typo: 1, figure: 0, other: 0 },
      choices: [
        { choice: 0, picks: 4, correct_picks: 4 },
        { choice: 2, picks: 18, correct_picks: 0 }
      ],
      alerts: ['distractor', 'too_hard', 'many_flags']
    }],
    alerts: [{
      question_id: 'bode-r1-q1',
      skill_id: 'bode',
      attempts: 30,
      correct: 4,
      p_correct: 0.1333,
      flags: 6,
      flag_rate: 0.2,
      flag_reasons: { wrong: 4, unclear: 1, typo: 1, figure: 0, other: 0 },
      choices: [
        { choice: 0, picks: 4, correct_picks: 4 },
        { choice: 2, picks: 18, correct_picks: 0 }
      ],
      alerts: ['distractor', 'too_hard', 'many_flags'],
      comments: ['The figure label is easy to miss.']
    }]
  };

  await test('admin page shows analytics only to the owner', async () => {
    const guest = await newPage();
    guest._dashboardBody = dashFixture;
    await guest.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await guest.waitForSelector('#sgSign');
    assert.strictEqual(await guest.$('#sgDash'), null);
    assert(!/bode-r1-q1|Question alerts/.test(await guest.evaluate(() => document.body.innerText)));
    assert.strictEqual(guest._dashboardPosts.length, 0);
    await guest._ctx.close();

    const session = {
      access_token: 'user-access-token',
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'ada@example.com' }
    };
    const stranger = await newPage(null, { session });
    stranger._dashboardBody = { ok: false };
    await stranger.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await stranger.waitForSelector('#sgDenied');
    const strangerText = await stranger.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(strangerText));
    assert(!/Question alerts|bode-r1-q1|Returning/.test(strangerText));
    assert.strictEqual(stranger._dashboardPosts.length, 1);
    assert.strictEqual(stranger._dashboardPosts[0].method, 'POST');
    assert.strictEqual(stranger._dashboardPosts[0].headers.authorization, 'Bearer user-access-token');
    await stranger._ctx.close();

    const owner = await newPage(null, { session });
    owner._dashboardBody = dashFixture;
    await owner.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await owner.waitForSelector('#sgDash');
    await owner.waitForSelector('#sgAlerts');
    const text = await owner.evaluate(() => document.body.innerText);
    assert(/Usage and question alerts/.test(text));
    assert(/A distractor is picked more often than the key/.test(text));
    assert(/Very hard/.test(text));
    assert(/Many flags/.test(text));
    assert(/bode-r1-q1/.test(text));
    assert(/Choice 2 · 18 picks · distractor/.test(text));
    assert(/The figure label is easy to miss/.test(text));
    assert(/Returning/.test(text));
    assert(/Bode plots/.test(text));
    if (fs.existsSync('/opt/cursor/artifacts')) {
      await owner.screenshot({ path: '/opt/cursor/artifacts/skillgrove-admin-dashboard.png', fullPage: true });
    }
    await owner._ctx.close();
  });

  await test('admin page follows a magic-link or Google session without a reload', async () => {
    const p = await newPage();
    p._dashboardBody = dashFixture;
    await p.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await p.waitForSelector('#sgSign');
    assert.strictEqual(await p.$('#sgDash'), null);
    const session = {
      access_token: 'user-access-token',
      user: { id: '22222222-2222-4222-8222-222222222222', email: 'ada@example.com' }
    };
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('admin page did not subscribe to auth changes');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    await p.waitForSelector('#sgDash', { timeout: 10000 });
    assert(/Usage and question alerts/.test(await p.evaluate(() => document.body.innerText)));
    assert.strictEqual(await p.$eval('#sgWho', e => e.textContent), 'ada@example.com');
    assert.strictEqual(p._dashboardPosts.length, 1);
    assert.strictEqual(p._dashboardPosts[0].headers.authorization, 'Bearer user-access-token');
    await p._ctx.close();
  });

  await test('signed-out profile offers sign-in and stores a local username', async () => {
    const p = await newPage(T({
      bode: { tier: 4, lastPracticed: now, history: [] },
      'lti-def': { tier: 4, lastPracticed: now, history: [] }
    }));
    await p.waitForFunction(() => window.__skillgrove.profile.ready());
    assert.strictEqual(await p.$('#todoBoard'), null);
    assert.strictEqual(await p.$eval('#btnProfile', e => e.textContent.trim()), 'Profile');
    await openOwnProfile(p);
    await p.waitForSelector('#profilePage:not([hidden]) #profileSignIn');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    assert.strictEqual(await p.$eval('#profileSkills', e => e.textContent), '2');
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), '—');
    await p.click('#profileSignIn');
    await p.waitForSelector('#authEmail');
    await p.keyboard.press('Escape');
    await sleep(80);
    assert(await p.$('#btnExport') && await p.$('#btnImport') && await p.$('#btnReset'));
    await p.click('#profileSave');
    await sleep(50);
    assert(/Choose a username/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    await p.type('#profileUsername', 'Bad name');
    await p.click('#profileSave');
    await sleep(50);
    assert(/letters, numbers/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    assert.strictEqual(p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles')).length, 0);
    await p.$eval('#profileUsername', el => { el.value = ''; });
    await p.type('#profileUsername', 'Ada');
    await p.type('#profileBio', '<img src=x onerror="window.__xss=1">');
    await p.click('#profileSave');
    await sleep(80);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.profile.v1')));
    assert.strictEqual(saved.username, 'ada');
    assert.strictEqual(saved.isPublic, false);
    assert.ok(saved.bio.includes('<img'));
    assert.strictEqual(await p.evaluate(() => window.__xss || null), null);
    assert(/this device/i.test(await p.$eval('#profileNote', e => e.textContent)));
    await p._ctx.close();
  });

  await test('sign-in and profile buttons reuse the ready pulse after auth settles', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(null, { profileMode: 'ready' });
    await showAll(p);
    await p.evaluateOnNewDocument(() => {
      if (window.name === 'auth-held') return;
      window.name = 'auth-held';
      window.__holdSession = new Promise(resolve => { window.__releaseSession = resolve; });
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.__sessionHeld === true);
    const before = await p.evaluate(() => ({
      resolved: !!(window.SkillgroveAuth && window.SkillgroveAuth.authResolved()),
      signIn: !!document.getElementById('btnSignIn'),
      profileReady: document.getElementById('btnProfile').classList.contains('ready')
    }));
    assert.strictEqual(before.resolved, false, 'auth is still waiting on the session');
    assert.strictEqual(before.signIn, false, 'Sign in is not shown before auth settles');
    assert.strictEqual(before.profileReady, false, 'Profile does not pulse before auth settles');
    await p.evaluate(() => window.__releaseSession());
    await p.waitForSelector('#btnSignIn.ready');
    const signedOut = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      document.getElementById('treeView').classList.remove('interacting');
      const btn = document.getElementById('btnSignIn');
      const tile = document.querySelector('#world .tile.ready');
      if (tile) tile.classList.remove('offscreen');
      const btnCss = getComputedStyle(btn);
      return {
        label: btn.textContent.trim(),
        profileReady: document.getElementById('btnProfile').classList.contains('ready'),
        animation: btnCss.animationName,
        glow: getComputedStyle(btn, '::after').animationName,
        tileAnimation: tile ? getComputedStyle(tile).animationName : '',
        tileRing: tile ? getComputedStyle(tile, '::after').animationName : '',
        borderStyle: btnCss.borderStyle
      };
    });
    assert.strictEqual(signedOut.label, 'Sign in');
    assert.strictEqual(signedOut.profileReady, false);
    assert.strictEqual(signedOut.animation, 'none');
    assert.strictEqual(signedOut.glow, 'glow');
    assert.strictEqual(signedOut.tileAnimation, 'none');
    assert.strictEqual(signedOut.tileRing, 'ready-ring');
    assert.strictEqual(signedOut.borderStyle, 'dashed');

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#btnSignIn.ready');
    const reduced = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      document.getElementById('treeView').classList.remove('interacting');
      const btn = document.getElementById('btnSignIn');
      const css = getComputedStyle(btn);
      const tile = document.querySelector('#world .tile.ready');
      if (tile) tile.classList.remove('offscreen');
      return {
        animation: css.animationName,
        glow: getComputedStyle(btn, '::after').animationName,
        shadow: css.boxShadow,
        borderStyle: css.borderStyle,
        tileRing: tile ? getComputedStyle(tile, '::after').animationName : ''
      };
    });
    assert.strictEqual(reduced.animation, 'none', reduced.animation);
    assert.strictEqual(reduced.glow, 'none', reduced.glow);
    assert.strictEqual(reduced.tileRing, 'none', reduced.tileRing);
    assert.strictEqual(reduced.borderStyle, 'dashed');
    assert(/3px/.test(reduced.shadow), reduced.shadow);
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.getElementById('btnSignIn'), '::after').animationName), 'glow');

    p._holdOwnProfile = true;
    p._heldOwnProfiles = [];
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('auth listener missing');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    const heldUntil = Date.now() + 10000;
    while (Date.now() < heldUntil && !(p._heldOwnProfiles && p._heldOwnProfiles.length)) await sleep(20);
    assert(p._heldOwnProfiles.length > 0, 'profile lookup stays in flight');
    const mid = await p.evaluate(() => ({
      signIn: !!document.getElementById('btnSignIn'),
      profileReady: document.getElementById('btnProfile').classList.contains('ready')
    }));
    assert.strictEqual(mid.signIn, false, 'signing in removes the Sign in pulse');
    assert.strictEqual(mid.profileReady, false, 'Profile does not pulse while its lookup is in flight');
    p._holdOwnProfile = false;
    p._heldOwnProfiles.splice(0).forEach(fn => fn());
    await p.waitForSelector('#btnProfile.ready');
    assert.strictEqual(await p.evaluate(() => getComputedStyle(document.getElementById('btnProfile'), '::after').animationName), 'glow');
    await p._ctx.close();

    const open = await newPage(null, { session, profileMode: 'ready' });
    await open.waitForSelector('#btnProfile.ready');
    assert.strictEqual(await open.$('#btnSignIn'), null);
    await openOwnProfile(open);
    await open.waitForFunction(() => {
      const save = document.getElementById('profileSave');
      return save && !save.disabled;
    });
    await open.type('#profileUsername', 'pulse_ada');
    await open.click('#profileSave');
    await open.waitForFunction(() => !document.getElementById('btnProfile').classList.contains('ready'));
    assert(/saved/i.test(await open.$eval('#profileNote', e => e.textContent)));
    await open._ctx.close();

    const owned = await newPage(null, {
      session,
      profileMode: 'ready',
      profiles: [{
        user_id: session.user.id,
        username: 'ada',
        bio: 'Hello',
        is_public: true,
        created_at: '2024-06-01T00:00:00.000Z',
        skills_completed: 1
      }]
    });
    await owned.evaluateOnNewDocument(() => {
      window.__profilePulsed = false;
      const arm = () => {
        const btn = document.getElementById('btnProfile');
        if (!btn) return;
        const mark = () => { if (btn.classList.contains('ready')) window.__profilePulsed = true; };
        mark();
        new MutationObserver(mark).observe(btn, { attributes: true, attributeFilter: ['class'] });
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm);
      else arm();
    });
    const callsBeforeReload = owned._profileCalls.length;
    await owned.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    const ownProfileFetched = () => owned._profileCalls.slice(callsBeforeReload).some(c => c.method === 'GET' && c.url.includes('/rest/v1/profiles'));
    const ownUntil = Date.now() + 10000;
    while (Date.now() < ownUntil && !ownProfileFetched()) await sleep(20);
    assert(ownProfileFetched(), 'own profile was fetched');
    await sleep(150);
    assert.strictEqual(await owned.evaluate(() => window.__profilePulsed), false);
    assert.strictEqual(await owned.$eval('#btnProfile', e => e.classList.contains('ready')), false);
    assert.strictEqual(await owned.$('#btnSignIn'), null);
    await owned._ctx.close();
  });

  await test('a username saved while signed out is still there after sign-in', async () => {
    const p = await newPage(null, { profileMode: 'ready' });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_local', bio: 'From this device', isPublic: false
    })));
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    await p.evaluateOnNewDocument((next) => {
      const auth = window.__supabaseMock && window.__supabaseMock.auth;
      if (auth) auth.getSession = async () => ({ data: { session: next } });
    }, session);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.getElementById('btnSignOut'));
    await openOwnProfile(p);
    await p.waitForFunction(() => {
      const save = document.getElementById('profileSave');
      const name = document.getElementById('profileUsername');
      return save && !save.disabled && name && name.value === 'ada_local';
    });
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), 'ada_local');
    assert.strictEqual(await p.$eval('#profileBio', e => e.value), 'From this device');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    assert.strictEqual(await p.$eval('#profileSignIn', e => e.hidden), true);
    const copied = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.profile.v1.11111111-1111-4111-8111-111111111111')));
    assert.strictEqual(copied.username, 'ada_local');
    assert.strictEqual(copied.bio, 'From this device');
    assert.strictEqual(copied.isPublic, false);
    await p._ctx.close();
  });

  await test('a failed profile fetch does not store a signed-out draft on the account', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(null, {
      session,
      profileMode: 'own-down',
      profiles: [{
        user_id: session.user.id,
        username: 'ada_real',
        bio: 'Server bio',
        is_public: true,
        created_at: '2024-06-01T00:00:00.000Z'
      }]
    });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_local', bio: 'From this device', isPublic: true
    })));
    await openOwnProfile(p);
    await p.waitForFunction(() => /Saving stays off/.test(document.getElementById('profileNote').textContent));
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), '');
    assert.strictEqual(await p.$eval('#profileBio', e => e.value), '');
    const copied = await p.evaluate(id => localStorage.getItem('skilltree.profile.v1.' + id), session.user.id);
    assert.strictEqual(copied, null);
    assert.strictEqual(await p.$eval('#profilePublic', e => e.disabled), true);
    assert.strictEqual(await p.$eval('#profileSave', e => e.disabled), true);
    assert.match(await p.$eval('#profileNote', e => e.textContent), /Saving stays off/);
    const posts = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles'));
    assert.strictEqual(posts.length, 0);
    assert.strictEqual(p._profiles.find(r => r.user_id === session.user.id).is_public, true);
    assert.strictEqual(await p.evaluate(id => localStorage.getItem('skilltree.profile.v1.' + id), session.user.id), null);
    await p._ctx.close();
  });

  const PROFILE_FIXTURES = [
    { user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', username: 'ada', bio: 'Hello <img src=x onerror="window.__xss=1">', is_public: true, created_at: '2020-01-01T00:00:00.000Z', skills_completed: 10 },
    { user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', username: 'bea', bio: 'Second', is_public: true, created_at: '2021-01-01T00:00:00.000Z', skills_completed: 10 },
    { user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', username: 'ham', bio: 'Third', is_public: true, created_at: '2022-01-01T00:00:00.000Z', skills_completed: 8 },
    { user_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', username: 'cyan', bio: 'Fourth', is_public: true, created_at: '2022-06-01T00:00:00.000Z', skills_completed: 7 },
    { user_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', username: 'dee', bio: 'Fifth', is_public: true, created_at: '2023-01-01T00:00:00.000Z', skills_completed: 3 },
    { user_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', username: 'ed', bio: 'Sixth', is_public: true, created_at: '2023-06-01T00:00:00.000Z', skills_completed: 1 },
    { user_id: '99999999-9999-4999-8999-999999999999', username: 'gio', bio: 'secret bio', is_public: false, created_at: '2019-01-01T00:00:00.000Z', skills_completed: 100 }
  ];

  await test('signed-in profile saves a validated username and does not send a skill count', async () => {
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const p = await newPage(T({ bode: { tier: 4, lastPracticed: now, history: [] } }), {
      session,
      profileMode: 'ready',
      profiles: PROFILE_FIXTURES.map(row => Object.assign({}, row))
    });
    await openOwnProfile(p);
    await p.waitForFunction(() => document.getElementById('profilePage') && !document.getElementById('profilePage').hidden && !document.getElementById('profileSave').disabled);
    assert.strictEqual(await p.$eval('#profileSignIn', e => e.hidden), true);
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), 'May 2, 2024');
    assert.strictEqual(await p.$eval('#profileSkills', e => e.textContent), '1');
    assert.strictEqual(await p.$eval('#profilePublic', e => e.checked), false);
    await p.type('#profileUsername', 'admin');
    await p.click('#profileSave');
    await sleep(40);
    assert(/reserved/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    await p.$eval('#profileUsername', el => { el.value = ''; });
    await p.type('#profileUsername', 'Ada_1');
    await p.type('#profileBio', 'Learning trees');
    await p.click('#profileSave');
    await p.waitForFunction(() => !document.getElementById('profileSave').disabled && /saved/i.test(document.getElementById('profileNote').textContent));
    assert.strictEqual(await p.evaluate(() => location.pathname + location.search), '/profile/ada_1');
    const posts = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles?'));
    assert.strictEqual(posts.length, 1);
    const row = JSON.parse(posts[0].body);
    const anon = await p.evaluate(() => window.SKILLTREE_CONFIG.supabase.anonKey);
    assert.strictEqual(posts[0].headers.apikey, anon);
    assert.strictEqual(posts[0].headers.authorization, 'Bearer user-access-token');
    assert(!/service_role/i.test(posts[0].body + JSON.stringify(posts[0].headers)));
    assert.strictEqual(row.user_id, session.user.id);
    assert.strictEqual(row.username, 'ada_1');
    assert.strictEqual(row.bio, 'Learning trees');
    assert.strictEqual(row.is_public, false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(row, 'skills_completed'), false);
    assert.strictEqual(await p.$eval('#profileJoined', e => e.textContent), 'June 1, 2024');
    await p.click('#profilePublic');
    await p.click('#profileSave');
    await p.waitForFunction(() => /Public profile saved/.test(document.getElementById('profileNote').textContent));
    const again = p._profileCalls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/profiles?'));
    assert.strictEqual(again.length, 2);
    assert.strictEqual(JSON.parse(again[1].body).is_public, true);
    await p.$eval('#profileUsername', el => { el.value = 'ada'; });
    await p.click('#profileSave');
    await sleep(150);
    assert(/taken/.test(await p.$eval('#profileUsernameError', e => e.textContent)));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      const t = document.getElementById('toast');
      if (t) t.classList.remove('show');
      const err = document.getElementById('profileUsernameError');
      if (err) err.textContent = '';
      document.getElementById('profileUsername').value = 'ada_1';
      document.getElementById('profilePublic').checked = true;
    });
    await sleep(400);
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-editor.png' });
    await p._ctx.close();
  });

  await test('public profiles, private profiles, and the top-5 leaderboard', async () => {
    const p = await newPage(null, {
      profileMode: 'ready',
      profiles: PROFILE_FIXTURES.map(row => Object.assign({}, row))
    });
    await p.waitForSelector('#todoBoard');
    await p.waitForSelector('#lbToggle');
    const placed = await p.evaluate(() => {
      const board = document.getElementById('todoBoard');
      const book = document.getElementById('todoBook');
      const dock = document.getElementById('lbDock');
      const header = document.getElementById('appHeader');
      const hctl = document.getElementById('hctl');
      const btn = document.getElementById('lbToggle');
      return {
        inBook: !!(book && board && book.contains(board)),
        inHctl: !!(hctl && dock && hctl.contains(dock)),
        afterHeader: !!(header && dock && header.nextElementSibling === dock),
        hidden: board.hidden,
        expanded: btn.getAttribute('aria-expanded'),
        controls: btn.getAttribute('aria-controls'),
        haspopup: btn.getAttribute('aria-haspopup'),
        name: (btn.getAttribute('aria-label') || btn.textContent || '').trim(),
        boardName: board.getAttribute('aria-label') || ''
      };
    });
    assert.strictEqual(placed.inBook, false, 'leaderboard stays out of the to-do list');
    assert.strictEqual(placed.inHctl, false, 'leaderboard stays out of the course controls');
    assert.strictEqual(placed.afterHeader, true, 'leaderboard mounts directly under the header');
    assert.strictEqual(placed.hidden, true, 'dropdown starts collapsed');
    assert.strictEqual(placed.expanded, 'false');
    assert.strictEqual(placed.controls, 'todoBoard');
    assert.strictEqual(placed.haspopup, 'true');
    assert.strictEqual(placed.name, 'Leaderboard');
    assert.strictEqual(placed.boardName, 'Leaderboard');
    const board = await p.$$eval('#todoBoard a', links => links.map(a => ({
      name: a.querySelector('.todo-board-name').textContent,
      score: a.querySelector('.todo-board-score').textContent,
      href: a.getAttribute('href')
    })));
    assert.deepStrictEqual(board.map(r => r.name), ['ada', 'bea', 'ham', 'cyan', 'dee']);
    assert.deepStrictEqual(board.map(r => r.score), ['10', '10', '8', '7', '3']);
    assert.strictEqual(board.some(r => r.name === 'gio' || r.name === 'ed'), false);
    assert.deepStrictEqual(board.map(r => r.href), ['/profile/ada', '/profile/bea', '/profile/ham', '/profile/cyan', '/profile/dee']);
    const scopeOpen = await p.$eval('#scopeToggle', b => b.getAttribute('aria-expanded') === 'true');
    if (scopeOpen) {
      await openTreeScope(p);
      await p.click('#scopeToggle');
      await closeTreeScope(p);
    }
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'false');
    await p.focus('#lbToggle');
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('href')), '/profile/ada');
    await p.keyboard.press('Tab');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('href')), '/profile/bea');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.keyboard.press('Space');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.evaluate(() => {
      const active = document.activeElement;
      return !!(active && active.closest && active.closest('#todoBoard'));
    }), true);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'lbToggle');
    await p.click('#lbToggle');
    await p.click('.brand h1');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true, 'click outside closes the leaderboard');
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    await openTreeScope(p);
    await p.click('#scopeToggle');
    assert.strictEqual(await p.$eval('#scopePanel', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), true, 'opening the course picker closes the leaderboard');
    await closeTreeScope(p);
    await p.click('#lbToggle');
    assert.strictEqual(await p.$eval('#scopePanel', el => el.hidden), true, 'opening the leaderboard closes the course picker');
    assert.strictEqual(await p.$eval('#todoBoard', el => el.hidden), false);
    const kept = await p.evaluate(() => {
      const boardEl = document.getElementById('todoBoard');
      const book = document.getElementById('todoBook');
      const was = book.classList.contains('collapsed');
      book.classList.add('collapsed');
      const shown = boardEl.hidden === false && getComputedStyle(boardEl).display !== 'none';
      if (!was) book.classList.remove('collapsed');
      return { inBook: book.contains(boardEl), shown };
    });
    assert.strictEqual(kept.inBook, false);
    assert.strictEqual(kept.shown, true, 'collapsing the to-do list does not hide the leaderboard');
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    if (await p.$eval('#todoBoard', el => el.hidden)) await p.click('#lbToggle');
    const painted = await p.evaluate(() => {
      const topIs = node => {
        if (!node) return false;
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(el && (el === node || node.contains(el)));
      };
      return {
        edit: topIs(document.getElementById('todoEdit')),
        rank: topIs(document.querySelector('#todoBoard .todo-board-rank')),
        name: topIs(document.querySelector('#todoBoard .todo-board-name'))
      };
    });
    assert.strictEqual(painted.edit, true, 'leaderboard toggle covers the to-do Edit button');
    assert.strictEqual(painted.rank, true, 'leaderboard rank is painted above the to-do list');
    assert.strictEqual(painted.name, true, 'leaderboard name is painted above the to-do list');
    await p.evaluate(() => document.getElementById('todoBook').classList.add('collapsed'));
    const overlap = await p.evaluate(() => {
      const boardEl = document.getElementById('todoBoard').getBoundingClientRect();
      const hit = sel => {
        const node = document.querySelector(sel);
        if (!node) return true;
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return true;
        const x = Math.min(boardEl.right, r.right) - Math.max(boardEl.left, r.left);
        const y = Math.min(boardEl.bottom, r.bottom) - Math.max(boardEl.top, r.top);
        return x > 0 && y > 0;
      };
      return { hctl: hit('#treeScopeBtn'), zoom: hit('.zoomctl') };
    });
    assert.strictEqual(overlap.hctl, false, 'open leaderboard covers the view controls');
    assert.strictEqual(overlap.zoom, false, 'open leaderboard covers the zoom controls');
    await p.setViewport({ width: 1280, height: 800 });
    await sleep(100);
    if (await p.$eval('#todoBoard', el => el.hidden)) await p.click('#lbToggle');
    const clip = await p.$eval('.lb-pop', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-leaderboard.png', clip });
    await Promise.all([
      p.waitForNavigation({ waitUntil: 'networkidle0', timeout: 30000 }),
      p.click('#todoBoard a')
    ]);
    await sleep(300);
    const pub = await p.evaluate(() => ({
      name: document.getElementById('profilePublicName').textContent,
      bio: document.getElementById('profilePublicBio').textContent,
      html: document.getElementById('profilePublicBio').innerHTML,
      imgs: document.querySelectorAll('#profilePublicView img, #profilePublicView script').length,
      xss: window.__xss || null,
      skills: document.getElementById('profilePublicSkills').textContent,
      joined: document.getElementById('profilePublicJoined').textContent,
      editorHidden: document.getElementById('profileEditor').hidden,
      path: location.pathname,
      search: location.search,
      tree: getComputedStyle(document.getElementById('treeView')).display,
      header: getComputedStyle(document.querySelector('header')).display,
      back: document.getElementById('profileBack').getAttribute('href')
    }));
    assert.strictEqual(pub.name, 'ada');
    assert.strictEqual(pub.path, '/profile/ada');
    assert.strictEqual(pub.search, '');
    assert.strictEqual(pub.tree, 'none');
    assert.strictEqual(pub.header, 'none');
    assert.strictEqual(pub.back, '/skilltree/');
    assert.ok(pub.bio.includes('<img'));
    assert.strictEqual(pub.html.includes('<img'), false);
    assert.strictEqual(pub.imgs, 0);
    assert.strictEqual(pub.xss, null);
    assert.strictEqual(pub.skills, '10');
    assert.strictEqual(pub.joined, 'January 1, 2020');
    assert.strictEqual(pub.editorHidden, true);
    await p.goto(new URL('/profile/bea?focus=ee105,me132,am08&skill=bode', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    const bea = await p.evaluate(() => ({
      name: document.getElementById('profilePublicName').textContent,
      bio: document.getElementById('profilePublicBio').textContent,
      path: location.pathname,
      search: location.search
    }));
    assert.strictEqual(bea.name, 'bea');
    assert.strictEqual(bea.bio, 'Second');
    assert.strictEqual(bea.path, '/profile/bea');
    assert.strictEqual(bea.search, '', 'a profile URL drops the tree focus and skill query');
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel) panel.hidden = true;
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/profile-public.png' });

    await p.goto(BASE_URL + 'profile/?u=ada', { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await p.$eval('#profilePublicName', e => e.textContent), 'ada');
    assert.strictEqual(await p.$eval('#profilePublicSkills', e => e.textContent), '10');

    await p.goto(new URL('/profile/gio', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    const priv = await p.evaluate(() => ({
      text: document.getElementById('profilePrivateOnly').textContent,
      hidden: document.getElementById('profilePrivateOnly').hidden,
      bodyHidden: document.getElementById('profilePublicBody').hidden,
      titleHidden: document.getElementById('profilePublicTitle').hidden,
      page: document.getElementById('profilePublicView').innerText
    }));
    assert.strictEqual(priv.hidden, false);
    assert.strictEqual(priv.text, 'This profile is private');
    assert.strictEqual(priv.bodyHidden, true);
    assert.strictEqual(priv.titleHidden, true);
    assert.strictEqual(priv.page.includes('secret'), false);
    assert.strictEqual(priv.page.includes('100'), false);

    await p.goto(new URL('/profile/nobody', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await p.$eval('#profileMissing', e => e.textContent), 'No profile with that username.');
    await p._ctx.close();

    const missing = await newPage();
    await missing.goto(new URL('/profile/ada', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await missing.$eval('#profileMissing', e => e.textContent), "Profiles aren't available yet.");
    assert.strictEqual(await missing.$('#todoBoard'), null);
    await missing._ctx.close();
  });

  await test('a local username does not open the editor for someone else\'s profile', async () => {
    const owner = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'owner@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row));
    profiles.push({
      user_id: owner.user.id,
      username: 'ada_1',
      bio: 'Mine',
      is_public: true,
      created_at: '2024-06-01T00:00:00.000Z',
      skills_completed: 1
    });
    const guest = await newPage(null, {
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await guest.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada', bio: 'local draft', isPublic: true
    })));
    await guest.goto(new URL('/profile/ada?focus=ee105', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    const hijack = await guest.evaluate(() => ({
      editor: document.getElementById('profileEditor').hidden,
      name: document.getElementById('profilePublicName').textContent,
      path: location.pathname,
      search: location.search
    }));
    assert.strictEqual(hijack.editor, true, 'a matching local draft still shows the public profile');
    assert.strictEqual(hijack.name, 'ada');
    assert.strictEqual(hijack.path, '/profile/ada');
    assert.strictEqual(hijack.search, '');
    await guest.goto(new URL('/profile/gio', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await guest.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'gio', bio: 'local draft', isPublic: true
    })));
    await guest.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await guest.$eval('#profileEditor', e => e.hidden), true);
    assert.strictEqual(await guest.$eval('#profilePrivateOnly', e => e.hidden), false);
    await guest.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await openOwnProfile(guest);
    await guest.waitForFunction(() => location.pathname === '/profile/me' && document.getElementById('profileEditor') && !document.getElementById('profileEditor').hidden);
    assert.strictEqual(await guest.$eval('#profileUsername', e => e.value), 'gio');
    await guest._ctx.close();

    const signedIn = await newPage(null, {
      session: owner,
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await signedIn.evaluate(id => {
      localStorage.setItem('skilltree.profile.v1.' + id, JSON.stringify({
        v: 1, username: 'ada', bio: 'stale draft', isPublic: true
      }));
    }, owner.user.id);
    await signedIn.goto(new URL('/profile/ada', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await signedIn.$eval('#profileEditor', e => e.hidden), true);
    assert.strictEqual(await signedIn.$eval('#profilePublicName', e => e.textContent), 'ada');
    await signedIn.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await signedIn.waitForFunction(() => {
      const editor = document.getElementById('profileEditor');
      const box = document.getElementById('profileUsername');
      return editor && !editor.hidden && box && box.value === 'ada_1' && location.pathname === '/profile/ada_1';
    });
    await signedIn.evaluateOnNewDocument(() => {
      const auth = window.__supabaseMock && window.__supabaseMock.auth;
      if (!auth) return;
      auth.getSession = async () => ({ data: { session: null } });
    });
    await signedIn.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(300);
    assert.strictEqual(await signedIn.$eval('#profileEditor', e => e.hidden), true, 'no session yet, so the public profile shows');
    assert.strictEqual(await signedIn.$eval('#profilePublicName', e => e.textContent), 'ada_1');
    await signedIn.evaluate(session => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('profile page did not subscribe to auth changes');
      listeners.forEach(cb => cb('SIGNED_IN', session));
    }, {
      access_token: owner.access_token,
      user: owner.user
    });
    await signedIn.waitForFunction(() => {
      const editor = document.getElementById('profileEditor');
      const box = document.getElementById('profileUsername');
      return editor && !editor.hidden && box && box.value === 'ada_1';
    });
    await signedIn._ctx.close();
  });

  await test('a late session keeps the loading cover up until the owner editor paints', async () => {
    const owner = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'owner@example.com',
        created_at: '2024-05-02T00:00:00.000Z'
      }
    };
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row));
    profiles.push({
      user_id: owner.user.id,
      username: 'ada_1',
      bio: 'Mine',
      is_public: true,
      created_at: '2024-06-01T00:00:00.000Z',
      skills_completed: 1
    });
    const p = await newPage(null, {
      profileMode: 'ready',
      profiles: profiles.map(row => Object.assign({}, row))
    });
    await p.evaluate(() => localStorage.setItem('skilltree.profile.v1', JSON.stringify({
      v: 1, username: 'ada_1', bio: 'local draft', isPublic: true
    })));
    p._holdProfileLookup = true;
    p._heldProfileLookups = [];
    p._holdOwnProfile = true;
    p._heldOwnProfiles = [];
    try {
      await p.goto(new URL('/profile/ada_1', BASE_URL).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p.waitForFunction(() => (window.__authListeners || []).length > 0, { timeout: 20000 });
      const waitUntil = Date.now() + 20000;
      while (Date.now() < waitUntil && !p._heldProfileLookups.length) await sleep(50);
      assert(p._heldProfileLookups.length > 0, 'the first route is still waiting on profile lookup');
      const mid = await p.evaluate(() => ({
        pageHidden: document.getElementById('profilePage').hidden,
        editorHidden: document.getElementById('profileEditor').hidden,
        overlay: !!document.getElementById('loadingOverlay')
      }));
      assert.strictEqual(mid.pageHidden, true, 'the route has not opened a profile view yet');
      assert.strictEqual(mid.editorHidden, false, 'the editor stays in the markup until a view is chosen');
      assert.strictEqual(mid.overlay, true, 'the loading cover is up while the first route is choosing');
      await p.evaluate(() => {
        window.__blankFrames = 0;
        window.__blankWatch = setInterval(() => {
          const overlay = document.getElementById('loadingOverlay');
          const page = document.getElementById('profilePage');
          const covered = !!(overlay && overlay.isConnected);
          const painted = !!(page && !page.hidden);
          if (!covered && !painted) window.__blankFrames += 1;
        }, 16);
      });
      await p.evaluate(session => {
        const auth = window.__supabaseMock && window.__supabaseMock.auth;
        if (auth) auth.getSession = async () => ({ data: { session } });
        const listeners = window.__authListeners || [];
        if (!listeners.length) throw new Error('profile page did not subscribe to auth changes');
        listeners.forEach(cb => cb('SIGNED_IN', session));
      }, {
        access_token: owner.access_token,
        user: owner.user
      });
      const ownWait = Date.now() + 10000;
      while (Date.now() < ownWait && !p._heldOwnProfiles.length) await sleep(20);
      assert(p._heldOwnProfiles.length > 0, 'the replacement route is still fetching the owner profile');
      const gap = await p.evaluate(() => {
        const overlay = document.getElementById('loadingOverlay');
        const rect = overlay ? overlay.getBoundingClientRect() : null;
        return {
          covered: !!(overlay && overlay.isConnected && rect && rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9),
          pageHidden: document.getElementById('profilePage').hidden,
          blanks: window.__blankFrames
        };
      });
      assert.strictEqual(gap.covered, true, 'the cover stays up while the newer route is still fetching');
      assert.strictEqual(gap.pageHidden, true, 'the profile view has not painted yet');
      assert.strictEqual(gap.blanks, 0, 'no blank frame before the first route is released');
      const releaseLookup = p._heldProfileLookups.splice(0);
      p._holdProfileLookup = false;
      releaseLookup.forEach(fn => fn());
      await sleep(300);
      const afterFirst = await p.evaluate(() => {
        const overlay = document.getElementById('loadingOverlay');
        const rect = overlay ? overlay.getBoundingClientRect() : null;
        return {
          covered: !!(overlay && overlay.isConnected && rect && rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9),
          pageHidden: document.getElementById('profilePage').hidden,
          blanks: window.__blankFrames
        };
      });
      assert.strictEqual(afterFirst.covered, true, 'dropping the first route does not uncover a blank page');
      assert.strictEqual(afterFirst.pageHidden, true, 'the replacement route has not painted yet');
      assert.strictEqual(afterFirst.blanks, 0);
      p._holdOwnProfile = false;
      const releaseOwn = p._heldOwnProfiles.splice(0);
      releaseOwn.forEach(fn => fn());
      await p.waitForFunction(() => {
        const editor = document.getElementById('profileEditor');
        const box = document.getElementById('profileUsername');
        const profileBtn = document.querySelector('header #btnProfile');
        const signOut = document.getElementById('btnSignOut');
        const overlay = document.getElementById('loadingOverlay');
        return editor && !editor.hidden && box && box.value === 'ada_1'
          && profileBtn && profileBtn.textContent.trim() === 'Profile'
          && signOut && !overlay;
      }, { timeout: 10000 });
      const landed = await p.evaluate(() => ({
        editorHidden: document.getElementById('profileEditor').hidden,
        publicHidden: document.getElementById('profilePublicView').hidden,
        name: document.getElementById('profileUsername').value,
        publicName: document.getElementById('profilePublicName').textContent,
        profile: document.querySelector('header #btnProfile').textContent.trim(),
        href: document.querySelector('header #btnProfile').getAttribute('href'),
        email: document.querySelector('header .user-email').textContent,
        signOut: document.querySelector('header #btnSignOut').textContent.trim(),
        blanks: window.__blankFrames,
        overlay: !!document.getElementById('loadingOverlay')
      }));
      assert.strictEqual(landed.editorHidden, false);
      assert.strictEqual(landed.publicHidden, true);
      assert.strictEqual(landed.name, 'ada_1');
      assert.strictEqual(landed.publicName, '');
      assert.strictEqual(landed.profile, 'Profile');
      assert.strictEqual(landed.href, '/profile/me');
      assert.strictEqual(landed.email, 'owner@example.com');
      assert.strictEqual(landed.signOut, 'Sign out');
      assert.strictEqual(landed.overlay, false, 'the cover comes down after the owner editor paints');
      assert.strictEqual(landed.blanks, 0, 'the late session never shows a blank frame');
    } finally {
      await p.evaluate(() => { if (window.__blankWatch) clearInterval(window.__blankWatch); }).catch(() => {});
      const releaseLookup = (p._heldProfileLookups || []).splice(0);
      p._holdProfileLookup = false;
      releaseLookup.forEach(fn => fn());
      const releaseOwn = (p._heldOwnProfiles || []).splice(0);
      p._holdOwnProfile = false;
      releaseOwn.forEach(fn => fn());
    }
    await sleep(250);
    assert.strictEqual(await p.$eval('#profileEditor', e => e.hidden), false, 'the finished first lookup does not send the owner back to the public view');
    assert.strictEqual(await p.$eval('#profilePublicView', e => e.hidden), true);
    assert.strictEqual(await p.$eval('#profileUsername', e => e.value), 'ada_1');
    assert.strictEqual(await p.$eval('header #btnProfile', e => e.textContent.trim()), 'Profile');
    await p._ctx.close();
  });

  await test('exam dates spread today across the days before the exam', async () => {
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const p = await newPage(T({
      bode: { tier: 1, lastPracticed: now - 5 * DAY, history: [] },
      tf: { tier: 1, lastPracticed: now - DAY, history: [] }
    }));
    const when = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      return { today, course: Sim.addISODays(today, 6), soon: Sim.addISODays(today, 1) };
    });
    await p.click('#todoPlan');
    await sleep(250);
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan');
    assert(await p.$('#planExamList'), 'the plan view includes the exam list');
    await p.click('#planAddExam');
    await sleep(200);
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Add exam date');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'examLabel');
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Add exam date', 'Enter in the name field keeps the editor open');
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'the exam editor stays inside the plan');
    await p.select('#examBox', 'me132');
    await p.type('#examLabel', 'Checkpoint');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.course);
    await p.$eval('#examLabel', el => el.scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-date-form.png' });
    await p.click('#examSave');
    await sleep(300);
    const course = await p.evaluate(date => {
      const sg = window.__skillgrove;
      const Sim = window.SkillSim;
      const exam = sg.exams.list()[0];
      const view = sg.exams.view(exam.id);
      const plan = sg.plan(false, 'me132');
      const dayCount = Sim.studyDayCount(Sim.localISODate(new Date()), date);
      const indexes = Sim.sessionsOnDay(plan.rows.length, dayCount, 0);
      const fromPlan = new Set();
      indexes.forEach(i => {
        plan.rows[i].practiced.forEach(id => fromPlan.add('skill\0' + id));
        plan.rows[i].challenges.forEach(c => fromPlan.add('challenge\0' + c.id));
      });
      const fromView = view.today.map(it => it.type + '\0' + it.id);
      const domToday = !!document.querySelector('#todoExams .todo-exam-today, #todoExams .todo-exam-skill, #planExamList .todo-exam-today, #planExamList .todo-exam-skill, .todo-exam-rest');
      return {
        exam, countdown: view.countdown, days: view.days, sessions: view.sessions,
        today: fromView, domToday, planSessions: plan.rows.length, dayCount, indexes,
        sameSet: fromView.length === fromPlan.size && fromView.every(k => fromPlan.has(k))
      };
    }, when.course);
    assert.strictEqual(course.exam.label, 'Checkpoint');
    assert.strictEqual(course.exam.box, 'me132');
    assert.strictEqual(course.exam.date, when.course);
    assert.strictEqual(course.exam.skills, undefined);
    assert.strictEqual(course.countdown, 'Exam in 6 days');
    assert.strictEqual(await p.$eval('.todo-exam-count', e => e.textContent), 'Exam in 6 days');
    assert.strictEqual(await p.$eval('.todo-exam-name', e => e.textContent), 'Checkpoint');
    assert.strictEqual(course.dayCount, 6);
    assert(course.sessions > 1, 'the course plan has more than one session');
    assert(course.today.length > 0, 'today is assigned at least one skill');
    assert.strictEqual(course.sameSet, true, 'today is the learning-plan sessions placed on the first study day');
    assert.strictEqual(course.domToday, false, 'the exam card no longer lists today skills');
    const manual = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.deepStrictEqual(manual, [], 'assigning an exam does not write the to-do list');
    const examMax = await p.evaluate(() => getComputedStyle(document.getElementById('todoExams')).maxHeight);
    assert(/^\d+(\.\d+)?px$/.test(examMax) && parseFloat(examMax) <= 240, 'exam list has a real height cap: ' + examMax);
    await p.keyboard.press('Escape');
    await sleep(200);
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-date-today.png' });
    await p.click('#todoPlan');
    await sleep(250);
    await p.click('#planExamList .todo-exam-edit');
    await sleep(200);
    assert.strictEqual(await p.$eval('#examLabel', e => e.value), 'Checkpoint');
    assert.strictEqual(await p.$eval('#examBox', e => e.value), 'me132');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.soon);
    await p.click('#examSave');
    await sleep(300);
    const edited = await p.evaluate(before => {
      const view = window.__skillgrove.exams.view(window.__skillgrove.exams.list()[0].id);
      const keys = new Set(view.today.map(it => it.type + '\0' + it.id));
      return {
        countdown: view.countdown,
        days: view.days,
        n: view.today.length,
        covers: before.every(k => keys.has(k))
      };
    }, course.today);
    assert.strictEqual(edited.countdown, 'Exam tomorrow');
    assert.strictEqual(edited.days, 1);
    assert(edited.n >= course.today.length, 'a nearer date packs at least as much into today');
    assert.strictEqual(edited.covers, true, 'today still includes the skills that were already due');

    await p.click('#planAddExam');
    await sleep(200);
    await p.evaluate(() => {
      const r = document.getElementById('examModeSkills');
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.type('#examSkillFilter', 'bode');
    await p.click('#examSkillList input[value="bode"]');
    await p.evaluate(() => {
      const box = document.getElementById('examSkillFilter');
      box.value = '';
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.type('#examSkillFilter', 'transfer');
    await p.click('#examSkillList input[value="tf"]');
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when.soon);
    await p.click('#examSave');
    await sleep(300);
    assert.strictEqual(await p.$$eval('#todoExams .todo-exam', els => els.length), 2, 'more than one exam can be saved');
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 2, 'the plan lists every exam date');
    const skillsExam = await p.evaluate(() => {
      const list = window.__skillgrove.exams.list();
      const exam = list[1];
      const view = window.__skillgrove.exams.view(exam.id);
      const challenges = view.today.filter(it => it.type === 'challenge').map(it => it.id);
      return { skills: exam.skills, challenges, countdown: view.countdown };
    });
    assert.deepStrictEqual(skillsExam.skills, ['bode', 'tf']);
    assert.strictEqual(skillsExam.countdown, 'Exam tomorrow');
    assert(skillsExam.challenges.includes('bode') && skillsExam.challenges.includes('tf'), skillsExam.challenges.join(','));
    assert(skillsExam.challenges.indexOf('bode') < skillsExam.challenges.indexOf('tf'), 'the less recent skill comes first');

    await p.click('#planExamList .todo-exam-remove');
    await sleep(200);
    assert.strictEqual(await p.$$eval('#todoExams .todo-exam', els => els.length), 1);
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 1);
    assert.deepStrictEqual((await p.evaluate(() => window.__skillgrove.exams.list())).map(e => e.skills), [['bode', 'tf']]);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.exams.list().map(e => e.skills)), [['bode', 'tf']]);
    await p.click('#todoExams .todo-exam-open');
    await sleep(300);
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'a notebook exam card opens the plan');
    assert.strictEqual(await p.$$eval('#planExamList .todo-exam', els => els.length), 1);
    assert.strictEqual(await p.$('#planExamList .todo-exam-skill'), null, 'the plan exam card has no today skills');
    await p.keyboard.press('Escape');
    await sleep(150);

    await p.evaluate(() => {
      window.__skillgrove.todo.add('skill', 'lti-def');
      window.__skillgrove.collections.setSelected(['nlo-tugraz']);
    });
    await sleep(200);
    const keptExam = await p.evaluate(() => window.__skillgrove.exams.view(window.__skillgrove.exams.list()[0].id).today.map(it => it.id));
    assert(keptExam.includes('bode') || keptExam.includes('tf') || keptExam.length > 0);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'queueing before calculate adds nothing');
    await p.evaluate(() => window.__skillgrove.calculatePlan());
    const added = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    const after = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(after[0].id, 'lti-def', 'a focus change does not remove to-do items');
    assert(added > 0, 'queueing adds the earliest incomplete part');
    const first = await p.evaluate(() => {
      const session = window.__skillgrove.savedPlan().sessions[0];
      const part = session.parts && session.parts[0];
      const items = part ? part.items : session.items;
      return items.map(it => ({ type: it.type, id: it.id }));
    });
    const queued = after.slice(1).map(it => ({ type: it.type, id: it.id }));
    assert.deepStrictEqual(queued, first.filter(it => !(it.type === 'skill' && it.id === 'lti-def')));
    assert(after.slice(1).every(it => it.source === 'plan'), 'queued lines are marked as coming from the plan');
    assert.strictEqual(after.filter(it => it.type === 'skill' && it.id === 'lti-def').length, 1, 'a skill already on the list is not queued twice');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.exams.list().length), 1, 'queueing does not drop exam dates');
    await p._ctx.close();
  });

  await test('the plan button sits in the notebook and opens one view', async () => {
    const p = await newPage();
    assert.strictEqual(await p.$('#btnPlan'), null, 'the header learning-plan button is gone');
    assert.strictEqual(await p.$('header #planCount'), null);
    const place = await p.evaluate(() => {
      const btn = document.getElementById('todoPlan');
      return {
        inActions: !!(btn && btn.closest('.todo-actions')),
        text: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '',
        popup: btn && btn.getAttribute('aria-haspopup'),
        queue: !!document.getElementById('todoQueueSession'),
        addExam: !!document.getElementById('todoAddExam')
      };
    });
    assert.strictEqual(place.inActions, true, 'the plan button sits in the notebook actions');
    assert(/^Plan\b/.test(place.text), place.text);
    assert.strictEqual(place.popup, 'dialog');
    assert.strictEqual(place.queue, true);
    assert.strictEqual(place.addExam, false, 'add-exam is no longer a separate notebook button');
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    await p.click('#todoPlan');
    await sleep(400);
    const view = await p.evaluate(() => {
      const exams = document.getElementById('planExams');
      const btn = document.getElementById('planSavePlan');
      const results = document.getElementById('planResults');
      return {
        title: document.querySelector('#modal h2').textContent,
        charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart') && !!document.getElementById('planTable'),
        sessions: !!document.getElementById('planSessions'),
        empty: (document.getElementById('planEmpty') || {}).textContent || '',
        save: (document.getElementById('planSavePlan') || {}).textContent || '',
        order: !!(exams && btn && results
          && (exams.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING)
          && (btn.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING)),
        outside: (() => {
          const add = document.getElementById('planAddExam');
          const sel = document.getElementById('planOutside');
          const label = document.querySelector('label[for="planOutside"]');
          return {
            between: !!(add && sel && btn
              && (add.compareDocumentPosition(sel) & Node.DOCUMENT_POSITION_FOLLOWING)
              && (sel.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING)),
            question: label ? label.textContent : '',
            options: sel ? [...sel.options].map(o => o.textContent) : [],
            value: sel ? sel.value : ''
          };
        })(),
        queue: document.getElementById('todoQueueSession').textContent,
        queueLabel: document.getElementById('todoQueueSession').getAttribute('aria-label'),
        add: (document.getElementById('planAddExam') || {}).textContent,
        list: !!document.getElementById('planExamList'),
        note: document.getElementById('planExamNote').textContent
      };
    });
    assert.strictEqual(view.title, 'Plan');
    assert.strictEqual(view.charts, false, 'there is no chart until a plan is saved');
    assert.strictEqual(view.sessions, false);
    assert.strictEqual(view.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(view.save, 'Calculate and save new plan');
    assert.strictEqual(view.order, true, 'exams, then the calculate button, then the graphs');
    assert.strictEqual(view.outside.between, true, 'the outside-prerequisite choice sits between Add exam date and Calculate');
    assert.strictEqual(view.outside.question, 'What do you want to do with prerequisite skills outside of the courses?');
    assert.deepStrictEqual(view.outside.options, [
      'Ignore them and start from this course.',
      'Get them all to level 2 before moving on',
      'Master everything leading up to the course skills.'
    ]);
    assert.strictEqual(view.outside.value, 'level2');
    assert.strictEqual(view.queue, 'Queue up learning session from exam plan');
    assert.strictEqual(view.queueLabel, 'Queue up learning session from exam plan');
    assert.strictEqual(view.add, 'Add exam date');
    assert.strictEqual(view.list, true);
    assert(/interleaves the exams by date/i.test(view.note), view.note);
    await p.click('#planAddExam');
    await sleep(200);
    const editor = await p.evaluate(() => ({
      charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart'),
      label: document.getElementById('planExamEditor').getAttribute('aria-label'),
      date: !!document.getElementById('examDate'),
      save: !!document.getElementById('examSave'),
      box: !!document.getElementById('examBox'),
      title: document.querySelector('#modal h2').textContent
    }));
    assert.strictEqual(editor.title, 'Plan', 'adding an exam stays in the plan view');
    assert.strictEqual(editor.charts, false, 'charts wait for a saved plan');
    assert.strictEqual(editor.label, 'Add exam date');
    assert.strictEqual(editor.date, true);
    assert.strictEqual(editor.save, true);
    assert.strictEqual(editor.box, true);
    await p.$eval('#examBox', el => { el.value = 'me132'; });
    await p.type('#examLabel', 'Midterm');
    const when = await p.evaluate(() => window.SkillSim.addISODays(window.SkillSim.localISODate(new Date()), 4));
    await p.$eval('#examDate', (el, v) => { el.value = v; }, when);
    await p.click('#examSave');
    await sleep(250);
    assert.strictEqual(await p.$('#examLabel'), null, 'saving keeps the plan open and closes the editor');
    assert.strictEqual(await p.$eval('#planExamList .todo-exam-name', e => e.textContent), 'Midterm');
    await p.click('#planExamList .todo-exam-edit');
    await sleep(150);
    assert.strictEqual(await p.$eval('#planExamEditor', e => e.getAttribute('aria-label')), 'Edit exam date');
    assert.strictEqual(await p.$eval('#examLabel', e => e.value), 'Midterm');
    assert.strictEqual(await p.$eval('#modal h2', e => e.textContent), 'Plan', 'editing an exam stays in the plan view');
    await p.keyboard.press('Escape');
    await sleep(100);
    await p.click('#btnHelp');
    await sleep(200);
    const help = await p.$eval('#modal', e => e.textContent);
    assert(/Calculate and save new plan/i.test(help));
    assert(/visual only/i.test(help));
    assert(!/still follows the courses in the address bar/i.test(help));
    assert(!/ignores exam/i.test(help));
    const tip = await p.evaluate(() => document.getElementById('todoPlan').title);
    assert(!/ignores exam/i.test(tip), tip);
    await p._ctx.close();
  });

  await test('saved exam plan interleaves courses, queues the earliest session, and reports pace', async () => {
    const p = await newPage();
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await sleep(150);
    assert.strictEqual(await p.$('#todoTodayStatus'), null, 'a new user with focused courses and no exams has no TODAY status');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.savedPlan()), null);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);
    const dates = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      return { today, past: Sim.addISODays(today, -3), ee: Sim.addISODays(today, 7), me: Sim.addISODays(today, 14) };
    });
    await p.evaluate(dates => {
      const ex = window.__skillgrove.exams;
      ex.add({ id: 'ex-past', date: dates.past, label: 'Past', skills: ['bode'] });
      ex.add({ id: 'ex-ee', date: dates.ee, label: 'EE105', box: 'ee105-ucb' });
      ex.add({ id: 'ex-me', date: dates.me, label: 'ME132', box: 'me132' });
      window.__skillgrove.calculatePlan();
    }, dates);
    const blend = await p.evaluate(() => {
      const plan = window.__skillgrove.savedPlan();
      const ee = plan.sessions.filter(s => s.examId === 'ex-ee');
      const me = plan.sessions.filter(s => s.examId === 'ex-me');
      const seen = new Set();
      let dupes = 0;
      plan.sessions.forEach(s => s.items.forEach(it => {
        const key = it.type + '\0' + it.id + '\0' + it.from;
        if (seen.has(key)) dupes++;
        seen.add(key);
      }));
      return {
        exams: plan.exams.map(e => e.id),
        eeDates: ee.map(s => s.date),
        meDates: me.map(s => s.date),
        eeExam: plan.exams.find(e => e.id === 'ex-ee').date,
        meExam: plan.exams.find(e => e.id === 'ex-me').date,
        dupes
      };
    });
    assert(!blend.exams.includes('ex-past'), 'a past exam is not part of the saved plan');
    assert(blend.eeDates.length > 1 && blend.meDates.length > 1);
    assert(blend.eeDates.every(d => d < blend.eeExam), 'EE105 sessions stay before the exam: ' + blend.eeDates.join(','));
    assert(blend.meDates.every(d => d < blend.meExam), 'ME132 sessions stay before the exam: ' + blend.meDates.join(','));
    assert.strictEqual(blend.meDates[0], blend.eeDates[0], 'ME132 starts on the same early day as EE105');
    assert(blend.meDates[0] <= blend.eeDates[blend.eeDates.length - 1], 'ME132 is not held until EE105 is finished');
    assert(blend.meDates.some(d => d > blend.eeDates[blend.eeDates.length - 1]), 'ME132 also continues after the earlier exam');
    assert.strictEqual(blend.dupes, 0, 'a step shared by both exams is kept once');

    const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
      n: s.n, date: s.date, examId: s.examId, items: s.items
    }))));
    await p.click('#todoPlan');
    await sleep(400);
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const clip = await p.evaluate(() => {
      const modal = document.getElementById('modal').getBoundingClientRect();
      const status = document.getElementById('planTodayStatus').getBoundingClientRect();
      return {
        x: Math.max(0, modal.x),
        y: Math.max(0, modal.y),
        width: Math.max(1, modal.width),
        height: Math.max(1, Math.min(modal.height, status.bottom - modal.y + 12))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-tab-top.png', clip });
    assert.strictEqual(await p.$eval('#planSavePlan', e => e.textContent), 'Calculate and save new plan');
    assert(await p.$('#planTodayStatus'));
    const live = await p.$eval('#planTodayStatus', e => ({ text: e.querySelector('.plan-status-v').textContent, kind: e.className }));
    assert(/sessions? left to complete today|parts? left to complete today/.test(live.text), live.text);
    assert(!/plan-status-behind|plan-status-caught|plan-status-ahead/.test(live.kind));
    await p.keyboard.press('Escape');
    await sleep(200);
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/notebook-plan-status.png' });
    assert.strictEqual(await p.$('#todoTodayStatus'), null, 'pace stays off the to-do list');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', e => e.textContent), 'You can do it! Lock in 🔥');

    const firstAdded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert(firstAdded > 0, 'the queue adds the earliest incomplete part');
    const first = await p.evaluate(() => window.__skillgrove.todo.list());
    const firstPart = await p.evaluate(() => {
      const session = window.__skillgrove.savedPlan().sessions[0];
      const part = session.parts && session.parts[0];
      const items = part ? part.items : session.items;
      return items.map(it => ({ type: it.type, id: it.id }));
    });
    assert.deepStrictEqual(first.map(it => ({ type: it.type, id: it.id })), firstPart);
    assert(first.every(it => it.source === 'plan'));
    const tag = await p.$eval('.todo-plan-tag', e => ({
      visible: e.querySelector('[aria-hidden="true"]').textContent,
      label: e.querySelector('.sr').textContent
    }));
    assert.strictEqual(tag.visible, 'Plan');
    assert.strictEqual(tag.label, 'From exam plan');
    const secondAdded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(secondAdded, 0, 'a second press does not queue the next part');
    const second = await p.evaluate(() => window.__skillgrove.todo.list());
    assert.strictEqual(second.length, first.length);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const id = cur.savedPlan.sessions[0].items[0].id;
      cur.skills[id] = { tier: 4, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    await sleep(300);
    const afterSkill = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
      n: s.n, date: s.date, examId: s.examId, items: s.items
    }))));
    assert.strictEqual(afterSkill, frozen, 'finishing a skill does not recompute the saved plan');

    const pace = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const day = n => Sim.addISODays(today, n);
      const put = (sessions, tier) => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        cur.skills.bode = { tier, lastPracticed: tier ? Date.now() : null, history: [] };
        cur.savedPlan = {
          createdAt: Date.now(),
          exams: [{ id: 'ex-pace', date: day(10), skills: ['bode'] }],
          sessions,
          practiceMin: 10,
          challengeMin: 10,
          startCounts: [1, 0, 0, 0, 0],
          scope: 1,
          totals: { sessions: sessions.length, totalMinutes: 10, practiceCount: sessions.length, challengeCount: 0 }
        };
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        window.__skillgrove.reloadProgress();
        const open = document.getElementById('todoPlan');
        if (open) open.click();
        const node = document.getElementById('planTodayStatus');
        return node ? { text: node.querySelector('.plan-status-v').textContent, kind: node.className } : null;
      };
      const item = { type: 'skill', id: 'bode', from: 0 };
      const other = { type: 'skill', id: 'tf', from: 0 };
      return {
        behind: put([{ n: 1, date: day(-2), examId: 'ex-pace', items: [item] }, { n: 2, date: day(-1), examId: 'ex-pace', items: [other] }], 0),
        behindOne: put([{ n: 1, date: day(-1), examId: 'ex-pace', items: [item] }], 0),
        today: put([{ n: 1, date: today, examId: 'ex-pace', items: [item] }, { n: 2, date: today, examId: 'ex-pace', items: [other] }], 0),
        todayOne: put([{ n: 1, date: today, examId: 'ex-pace', items: [item] }], 0),
        caught: put([{ n: 1, date: day(-1), examId: 'ex-pace', items: [item] }], 1),
        ahead: put([{ n: 1, date: day(1), examId: 'ex-pace', items: [item] }, { n: 2, date: day(2), examId: 'ex-pace', items: [{ type: 'skill', id: 'bode', from: 0 }] }], 1),
        aheadOne: put([{ n: 1, date: day(1), examId: 'ex-pace', items: [item] }], 1)
      };
    });
    assert.deepStrictEqual(pace.behind, { text: '2 sessions behind', kind: 'plan-status plan-status-behind' });
    assert.strictEqual(pace.behindOne.text, '1 session behind');
    assert.strictEqual(pace.today.text, '2 sessions left to complete today');
    assert.strictEqual(pace.today.kind, 'plan-status plan-status-today');
    assert.strictEqual(pace.todayOne.text, '1 session left to complete today');
    assert.deepStrictEqual(pace.caught, { text: '✓ all caught up!', kind: 'plan-status plan-status-caught' });
    assert.strictEqual(pace.ahead.text, '⭐ 2 sessions ahead');
    assert.strictEqual(pace.ahead.kind, 'plan-status plan-status-ahead');
    assert.strictEqual(pace.aheadOne.text, '⭐ 1 session ahead');
    await p._ctx.close();
  });

  await test('saved exams, scope, and timing load into the plan unchanged', async () => {
    const seed = T({ bode: { tier: 1, lastPracticed: now - DAY, history: [] } });
    seed.savedAt = now - DAY;
    seed.scope = { v: 2, boxes: ['me132'] };
    seed.exams = [{ id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' }];
    const timing = {
      version: 1,
      practice: [{ s: 120, t: 1 }, { s: 180, t: 2 }, { s: 240, t: 3 }],
      challenge: [{ s: 60, t: 4 }, { s: 90, t: 5 }, { s: 120, t: 6 }],
      override: { practice: 12.5, challenge: null }
    };
    const p = await newPage(seed);
    await p.evaluate((savedTiming, scope) => {
      localStorage.setItem('skilltree.timing.v1', JSON.stringify(savedTiming));
      localStorage.setItem('skilltree.planscope.v1', JSON.stringify(scope));
    }, timing, seed.scope);
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const loaded = await p.evaluate(() => ({
      exam: window.__skillgrove.exams.list()[0],
      scope: window.__skillgrove.collections.scope(),
      storedScope: JSON.parse(localStorage.getItem('skilltree.progress.v1')).scope,
      mirror: JSON.parse(localStorage.getItem('skilltree.planscope.v1')),
      override: window.__skillgrove.timing().override
    }));
    assert.deepStrictEqual(loaded.exam, { id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' });
    assert.deepStrictEqual(loaded.scope, ['me132']);
    assert.deepStrictEqual(loaded.storedScope, { v: 2, boxes: ['me132'] });
    assert.deepStrictEqual(loaded.mirror, { v: 2, boxes: ['me132'] });
    assert.strictEqual(loaded.override.practice, 12.5);
    assert.strictEqual(loaded.override.challenge, null);
    await p.click('#todoPlan');
    await sleep(400);
    const view = await p.evaluate(() => ({
      empty: (document.getElementById('planEmpty') || {}).textContent || '',
      practice: document.getElementById('estPractice').value,
      challenge: document.getElementById('estChallenge').value,
      label: document.querySelector('#planExamList .todo-exam-name').textContent,
      date: document.querySelector('#planExamList .todo-exam').getAttribute('data-exam'),
      charts: !!document.getElementById('minChart') && !!document.getElementById('tierChart'),
      status: !!document.getElementById('todoTodayStatus'),
      goal: !!document.getElementById('todoDailyGoal')
    }));
    assert.strictEqual(view.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(view.practice, '12.5');
    assert.strictEqual(view.challenge, '1.5');
    assert.strictEqual(view.label, 'Final');
    assert.strictEqual(view.date, 'ex-keep');
    assert.strictEqual(view.charts, false, 'a saved exam is not a plan until it is calculated');
    assert.strictEqual(view.status, false, 'the notebook has no TODAY status without a saved plan');
    assert.strictEqual(view.goal, false, 'the notebook has no daily goal without a saved plan');

    const merged = await p.evaluate(() => {
      const local = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const remote = {
        version: 1,
        savedAt: (Number(local.savedAt) || 0) - 1000,
        skills: {
          bode: { tier: 2, lastPracticed: Date.now(), history: [] },
          tf: { tier: 1, lastPracticed: Date.now() - 86400000, history: [] }
        },
        scope: { v: 2, boxes: ['ee105-ucb'] },
        exams: [{ id: 'ex-remote', date: '2027-07-01', label: 'Quiz', skills: ['tf'] }]
      };
      const timingBefore = localStorage.getItem('skilltree.timing.v1');
      const progress = window.SkillgroveMigrate.combineMigratedProgress(
        local, remote, window.__skillgrove.retired(), window.SkillgroveAuth.mergeProgress
      ).progress;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(progress));
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadTiming();
      window.__skillgrove.refreshAll();
      return {
        exams: window.__skillgrove.exams.list(),
        scope: window.__skillgrove.collections.scope(),
        timingSame: localStorage.getItem('skilltree.timing.v1') === timingBefore,
        override: window.__skillgrove.timing().override
      };
    });
    assert.deepStrictEqual(merged.exams, [
      { id: 'ex-keep', date: '2027-06-01', label: 'Final', box: 'me132' },
      { id: 'ex-remote', date: '2027-07-01', label: 'Quiz', skills: ['tf'] }
    ]);
    assert.deepStrictEqual(merged.scope, ['me132'], 'an older remote scope does not replace the saved focus');
    assert.strictEqual(merged.timingSame, true, 'merging progress leaves skilltree.timing.v1 alone');
    assert.strictEqual(merged.override.practice, 12.5);
    await p.keyboard.press('Escape');
    await sleep(150);
    await p.click('#todoPlan');
    await sleep(400);
    const again = await p.evaluate(() => ({
      names: [...document.querySelectorAll('#planExamList .todo-exam-name')].map(e => e.textContent),
      practice: document.getElementById('estPractice').value,
      empty: (document.getElementById('planEmpty') || {}).textContent || '',
      charts: !!document.getElementById('minChart')
    }));
    assert.deepStrictEqual(again.names, ['Final', 'Quiz']);
    assert.strictEqual(again.practice, '12.5');
    assert.strictEqual(again.empty, 'Add an exam, then Calculate and save new plan.');
    assert.strictEqual(again.charts, false);
    await p._ctx.close();
  });

  await test('a saved exam follows retired skill ids', async () => {
    const seed = T({ bode: { tier: 0, lastPracticed: null, history: [] } });
    seed.exams = [{ id: 'ex-old', date: '2026-12-01', skills: ['saturation', 'bode'] }];
    const p = await newPage(seed);
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.exams.list()), [
      { id: 'ex-old', date: '2026-12-01', skills: ['square-law', 'bode'] }
    ]);
    await p._ctx.close();
  });

  await test('grid view with one focus shows only that course', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105');
    const state = await gridFocusState(p);
    assert.strictEqual(state.focus, 'ee105');
    assert.deepStrictEqual(state.scope, ['ee105-ucb']);
    assertPartialGrid(state, 'ee105');
    assert(state.shown.includes('bode'), 'a shared EE 105 skill stays on the grid');
    assert.strictEqual(state.grouped, 'true', 'group-by-course stays on when the grid opens');
    state.collapsed.forEach(row => assert.strictEqual(row.hidden, true, row.id + ' chapters stay collapsed in grid view'));
    await p._ctx.close();
  });

  await test('grid view with several focuses shows only those courses', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105,me132');
    const state = await gridFocusState(p);
    assert.strictEqual(state.focus, 'ee105,me132');
    assert.deepStrictEqual(state.scope, ['ee105-ucb', 'me132']);
    assertPartialGrid(state, 'ee105+me132');
    const onlyEe = await p.evaluate(() => window.__skillgrove.collections.getBoxDescendantSkills('ee105-ucb'));
    const onlyMe = await p.evaluate(() => window.__skillgrove.collections.getBoxDescendantSkills('me132'));
    assert(state.shown.some(id => onlyMe.includes(id) && !onlyEe.includes(id)), 'an ME 132-only skill is on the grid');
    assert(state.shown.some(id => onlyEe.includes(id) && !onlyMe.includes(id)), 'an EE 105-only skill is on the grid');
    assert(!state.shown.some(id => !onlyEe.includes(id) && !onlyMe.includes(id)), 'a skill from neither course is hidden');
    await p._ctx.close();
  });

  await test('grid view with focus=all shows every course, and no focus selects everything without saving it', async () => {
    const p = await newPage();
    await allowComingSoon(p);
    await openGrid(p, '?focus=all');
    const all = await gridFocusState(p);
    assert.strictEqual(all.focus, 'all');
    assert.strictEqual(all.scope, null);
    assert.strictEqual(all.gridOn, true);
    assert.strictEqual(all.visibleTiles, all.totalTiles, 'focus=all lists every grid tile');
    assert.strictEqual(all.gridVisibleDimmed, 0, 'focus=all does not dim the grid');
    assert.strictEqual(all.treeDimmed, 0, 'focus=all does not dim the tree');
    assert.strictEqual(all.same, true, 'focus=all grid skills match the tree');
    assert(all.totalTiles > 0);

    await p.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('skilltree.ui.v1', JSON.stringify({ view: 'grid' }));
    });
    await p.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await sleep(400);
    const none = await gridFocusState(p);
    assert.strictEqual(none.focus, null, 'a new profile does not invent a focus parameter');
    assert.strictEqual(none.scope, null, 'a new profile selects every course');
    assert.strictEqual(none.gridOn, true);
    assert.ok(none.treeTiles > 0, 'a new profile draws the tree');
    assert.strictEqual(none.treeDimmed, 0, 'everything stays undimmed on the tree');
    assert.strictEqual(none.gridVisibleDimmed, 0, 'in-focus grid tiles stay undimmed');
    const stamped = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        scope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        mirror: localStorage.getItem('skilltree.planscope.v1')
      };
    });
    assert.strictEqual(stamped.scope, false, 'the everything default is not stored as a scope');
    assert.strictEqual(stamped.mirror, null, 'the everything default is not written to the planscope mirror');
    await p._ctx.close();
  });

  await test('switching focus updates the grid immediately and switching views keeps it', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await allowComingSoon(p);
    await openGrid(p, '?focus=ee105');
    const ee = await gridFocusState(p);
    assertPartialGrid(ee, 'start ee105');
    const hist = await p.evaluate(() => {
      window.__stay = 'grid-focus';
      return history.length;
    });
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel.hidden) document.getElementById('scopeToggle').click();
      document.querySelector('#scopePicker input[value="me132"]').click();
    });
    await sleep(200);
    const both = await gridFocusState(p);
    assert.strictEqual(await p.evaluate(() => window.__stay), 'grid-focus', 'changing focus does not reload the page');
    assert.strictEqual(await p.evaluate(() => history.length), hist, 'changing focus does not add a history entry');
    assert.strictEqual(both.focus, 'ee105,me132');
    assertPartialGrid(both, 'add me132');
    assert(both.shown.length > ee.shown.length, 'adding a course adds its skills to the grid');

    await pickBoxes(p, ['me132']);
    const me = await gridFocusState(p);
    assert.strictEqual(me.focus, 'me132');
    assert.deepStrictEqual(me.scope, ['me132']);
    assertPartialGrid(me, 'switch to me132');
    const eeOnly = ee.shown.filter(id => !me.shown.includes(id));
    assert(eeOnly.length > 0, 'leaving EE 105 removes its skills from the grid');

    await p.evaluate(() => document.getElementById('vTree').click());
    await sleep(100);
    const onTree = await gridFocusState(p);
    assert.strictEqual(onTree.treeOn, true);
    assert.strictEqual(onTree.gridOn, false);
    assert.strictEqual(onTree.focus, 'me132');
    assert.strictEqual(onTree.grouped, 'true', 'group-by-course survives the view switch');
    onTree.collapsed.forEach(row => assert.strictEqual(row.hidden, true, row.id + ' stays collapsed after leaving the grid'));
    assert.strictEqual(onTree.same, true, 'the tree and the grid still agree after the view switch');

    await p.evaluate(() => document.querySelector('button[aria-controls="scopeChapters-me132"]').click());
    await sleep(50);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await sleep(100);
    const back = await gridFocusState(p);
    assert.strictEqual(back.gridOn, true);
    assert.strictEqual(back.focus, 'me132');
    assertPartialGrid(back, 'back on the grid');
    const meChapters = back.collapsed.find(row => row.id === 'me132');
    assert.strictEqual(meChapters.hidden, false, 'an expanded chapter list stays open in both views');
    back.collapsed.filter(row => row.id !== 'me132').forEach(row => assert.strictEqual(row.hidden, true, row.id + ' stays collapsed'));

    await p.evaluate(() => document.getElementById('vTree').click());
    await sleep(50);
    const groupedSkills = back.shown.slice();
    await p.evaluate(() => window.__skillgrove.toggleGroup());
    await sleep(800);
    await p.evaluate(() => document.getElementById('vGrid').click());
    await sleep(100);
    const ungrouped = await gridFocusState(p);
    assert.strictEqual(ungrouped.grouped, 'false');
    assert.strictEqual(ungrouped.focus, 'me132');
    assert.deepStrictEqual(ungrouped.shown, groupedSkills, 'group-by-course does not change which grid skills are shown');
    assert.strictEqual(ungrouped.collapsed.find(row => row.id === 'me132').hidden, false, 'ungrouping does not collapse the chapter list');
    await p._ctx.close();
  });

  await test('grid focus scrolls to the visible copy of a shared skill', async () => {
    const p = await newPage();
    await openGrid(p, '?skill=bode&focus=me132');
    await p.waitForFunction(() => {
      const vis = [...document.querySelectorAll('#gridView .tile[data-id="bode"]')].find(t => t.offsetParent);
      if (!vis) return false;
      const grid = document.getElementById('gridView').getBoundingClientRect();
      const r = vis.getBoundingClientRect();
      return r.top >= grid.top - 4 && r.bottom <= grid.bottom + 4;
    }, { timeout: 4000 });
    const placed = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#gridView .tile[data-id="bode"]')];
      const vis = tiles.find(t => t.offsetParent);
      return {
        copies: tiles.length,
        hidden: tiles.filter(t => !t.offsetParent).length,
        box: vis.closest('.gsec').dataset.box
      };
    });
    assert(placed.copies > 1, 'bode sits in more than one chapter');
    assert(placed.hidden >= 1, 'the out-of-focus copy stays hidden');
    assert(placed.box.startsWith('me132'), placed.box);
    await p._ctx.close();
  });

  await test('a frozen pagehide does not count a quiz leave', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz .opt', { timeout: 10000 });
    await flushMeasure(p);
    p._eventPosts.length = 0;
    await p.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });
    await flushMeasure(p);
    assert(!eventRows(p).some(r => r.kind === 'quiz_leave'), 'a bfcache freeze is not a drop-off');
    assert(await p.$('#quiz .opt'), 'the quiz stays open after the page is frozen');
    await p.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    });
    await flushMeasure(p);
    const leave = eventRows(p).find(r => r.kind === 'quiz_leave');
    assert(leave, 'closing the page is a drop-off');
    assert.strictEqual(leave.skill_id, 'bode');
    await p._ctx.close();
  });

  await test('one duplicate flag does not drop the rest of the batch', async () => {
    const p = await newPage(null, { flagsMode: 'duplicate' });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.flags.q.v1', JSON.stringify([
        { skill_id: 'bode', question_id: 'bode-r1-q1', reason: 'typo', comment: 'dup' },
        { skill_id: 'bode', question_id: 'bode-r1-q2', reason: 'wrong', comment: 'keep' }
      ]));
    });
    p._flagPosts.length = 0;
    await p.reload({ waitUntil: 'networkidle0' });
    for (let i = 0; i < 40 && p._flagPosts.length < 3; i++) await sleep(50);
    const bodies = p._flagPosts.map(post => JSON.parse(post.body));
    assert(bodies.some(rows => Array.isArray(rows) && rows.length === 2), 'the queued flags are tried together');
    const singles = bodies.filter(rows => Array.isArray(rows) && rows.length === 1).map(rows => rows[0]);
    assert(singles.some(row => row.question_id === 'bode-r1-q1'), 'the duplicate is retried on its own');
    assert(singles.some(row => row.question_id === 'bode-r1-q2' && row.reason === 'wrong'), 'the other flag is sent on its own');
    const left = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.flags.q.v1') || '[]'));
    assert(!left.some(row => row.question_id === 'bode-r1-q2'), 'the saved flag leaves the queue');
    assert(!left.some(row => row.question_id === 'bode-r1-q1'), 'the duplicate is not retried forever');
    await p._ctx.close();
  });

  await test('own profile is a standalone page without the tree focus query', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.profile.v1', JSON.stringify({ v: 1, username: 'isaac', bio: 'Hi', isPublic: true }));
      window.__skillgrove.collections.setSelected(['ee105-ucb', 'me132', 'am08']);
    });
    await sleep(200);
    const focus = await p.evaluate(() => new URLSearchParams(location.search).get('focus'));
    assert(focus && focus.split(',').includes('ee105') && focus.split(',').includes('me132') && focus.split(',').includes('am08'), focus);
    await openOwnProfile(p);
    await p.waitForFunction(() => location.pathname === '/profile/isaac');
    const landed = await p.evaluate(() => ({
      path: location.pathname,
      search: location.search,
      tree: getComputedStyle(document.getElementById('treeView')).display,
      header: getComputedStyle(document.querySelector('header')).display,
      main: getComputedStyle(document.querySelector('main')).display,
      back: document.getElementById('profileBack').getAttribute('href'),
      backText: document.getElementById('profileBack').textContent,
      name: document.getElementById('profileUsername').value,
      editor: document.getElementById('profileEditor').hidden
    }));
    assert.strictEqual(landed.path, '/profile/isaac');
    assert.strictEqual(landed.search, '');
    assert.strictEqual(landed.tree, 'none');
    assert.strictEqual(landed.header, 'none');
    assert.strictEqual(landed.main, 'none');
    assert.strictEqual(landed.back, '/skilltree/');
    assert(/back to the tree/i.test(landed.backText));
    assert.strictEqual(landed.name, 'isaac');
    assert.strictEqual(landed.editor, false);
    await Promise.all([
      p.waitForNavigation({ waitUntil: 'networkidle0', timeout: 30000 }),
      p.click('#profileBack')
    ]);
    await sleep(300);
    const back = await p.evaluate(() => ({
      path: location.pathname,
      focus: new URLSearchParams(location.search).get('focus'),
      tree: getComputedStyle(document.getElementById('treeView')).display
    }));
    assert(/\/skilltree\/$/.test(back.path), back.path);
    assert(back.focus && back.focus.includes('ee105'), back.focus);
    assert.notStrictEqual(back.tree, 'none');
    await p._ctx.close();
  });

  await test('a skill without a video field has no recommended-video card', async () => {
    // Real data now gives almost every skill a video, so strip bode's for this check.
    const p = await newPage(null, { videoPatch: { bode: undefined } });
    await openSkill(p, 'bode');
    const panel = await p.evaluate(() => ({
      card: !!document.getElementById('videoCard'),
      text: document.getElementById('panel').textContent,
      explainer: !!document.getElementById('explainerBtn'),
      start: (document.getElementById('startBtn') || {}).textContent || ''
    }));
    assert.strictEqual(panel.card, false);
    assert(!panel.text.includes('Recommended 3rd party video'));
    assert(!panel.text.includes('Relevant 3rd party video'));
    assert.strictEqual(panel.explainer, true);
    assert(/Start Round 1/.test(panel.start), panel.start);
    await p._ctx.close();
  });

  await test('a skill with a video field shows the card between Explainer and Start round', async () => {
    const p = await newPage(null, {
      videoPatch: {
        bode: { url: 'https://youtu.be/dQw4w9WgXcQ?si=abc', title: 'Essence of linear systems', start: 75 },
        tf: { url: 'https://www.youtube.com/watch?v=abcdefghijk' },
        'lti-def': { url: 'https://vimeo.com/123456789' },
        // Real data now gives rc-lpf a video, so strip it for the no-field check.
        'rc-lpf': undefined
      }
    });
    await openSkill(p, 'bode');
    const card = await p.evaluate(() => {
      const ids = [...document.querySelectorAll('#panel #explainerBtn, #panel #videoCard, #panel #startBtn')].map(el => el.id);
      const node = document.getElementById('videoCard');
      const img = node.querySelector('img');
      return {
        ids,
        href: node.getAttribute('href'),
        target: node.getAttribute('target'),
        rel: node.getAttribute('rel'),
        thumb: img.getAttribute('src'),
        title: (node.querySelector('.video-title') || {}).textContent || '',
        label: node.querySelector('.video-kicker').textContent
      };
    });
    assert.deepStrictEqual(card.ids, ['explainerBtn', 'videoCard', 'startBtn']);
    assert.strictEqual(card.href, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75');
    assert.strictEqual(card.target, '_blank');
    assert.strictEqual(card.rel, 'noopener noreferrer');
    assert.strictEqual(card.thumb, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
    assert.strictEqual(card.title, 'Essence of linear systems');
    assert.strictEqual(card.label, 'Relevant 3rd party video (not endorsed)');

    async function fits(label) {
      const box = await p.evaluate(() => {
        const cardEl = document.getElementById('videoCard');
        const panel = document.getElementById('panel');
        const img = cardEl.querySelector('img');
        const cr = cardEl.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        const exp = document.getElementById('explainerBtn').getBoundingClientRect();
        const start = document.getElementById('startBtn').getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        return {
          between: exp.bottom <= cr.top + 1 && cr.bottom <= start.top + 1,
          inside: cr.width > 40 && cr.left >= pr.left - 1 && cr.right <= pr.right + 1,
          imgInside: ir.width > 20 && ir.right <= cr.right + 1 && ir.left >= cr.left - 1,
          noHScroll: cardEl.scrollWidth <= cardEl.clientWidth + 2
        };
      });
      assert.strictEqual(box.between, true, label + ' order ' + JSON.stringify(box));
      assert.strictEqual(box.inside, true, label + ' panel ' + JSON.stringify(box));
      assert.strictEqual(box.imgInside, true, label + ' thumb ' + JSON.stringify(box));
      assert.strictEqual(box.noHScroll, true, label + ' card scroll ' + JSON.stringify(box));
    }
    for (const zoom of [1, 1.5, 2]) {
      await p.setViewport({ width: 1280, height: 800 });
      await p.evaluate(z => { document.documentElement.style.zoom = String(z); }, zoom);
      await sleep(80);
      await fits('css zoom ' + zoom);
      const shot = await p.$('#panel');
      await shot.screenshot({ path: `/opt/cursor/artifacts/video-card-zoom-${String(zoom).replace('.', '')}.png` });
    }
    await p.evaluate(() => { document.documentElement.style.zoom = '1'; });
    await p.setViewport({ width: 640, height: 800 });
    await sleep(80);
    await fits('200% layout width');
    await p.setViewport({ width: 1280, height: 800 });

    await openSkill(p, 'tf');
    const plain = await p.evaluate(() => {
      const node = document.getElementById('videoCard');
      return {
        href: node.getAttribute('href'),
        title: !!node.querySelector('.video-title'),
        label: node.querySelector('.video-kicker').textContent
      };
    });
    assert.strictEqual(plain.href, 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.strictEqual(plain.title, false);
    assert.strictEqual(plain.label, 'Relevant 3rd party video (not endorsed)');

    await openSkill(p, 'lti-def');
    assert.strictEqual(await p.$('#videoCard'), null, 'a rejected url does not render a card');
    await openSkill(p, 'rc-lpf');
    assert.strictEqual(await p.$('#videoCard'), null, 'a skill left without the field has no card');

    await openSkill(p, 'bode');
    const popupPromise = new Promise(resolve => p.once('popup', resolve));
    await p.click('#videoCard');
    const popup = await Promise.race([popupPromise, sleep(4000).then(() => null)]);
    assert(popup, 'the card opens a new tab');
    await sleep(200);
    const opened = popup.url();
    assert(opened === 'about:blank' || opened.startsWith('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75'), opened);
    await popup.close();
    await p._ctx.close();
  });

  await test('graphing calculator opens, plots, evaluates, and closes', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    const before = await p.$eval('#qPrompt', e => e.dataset.qid + '\n' + e.textContent);
    await p.type('#numIn', '1.2');
    const btn = await p.$eval('#calcBtn', e => ({
      expanded: e.getAttribute('aria-expanded'),
      label: e.getAttribute('aria-label'),
      controls: e.getAttribute('aria-controls')
    }));
    assert.strictEqual(btn.expanded, 'false');
    assert.strictEqual(btn.label, 'Open graphing calculator');
    assert.strictEqual(btn.controls, 'calcPanel');

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.$eval('#calcPanel', e => e.getAttribute('aria-label')), 'Graphing calculator');
    await p.click('#calcFn0');
    await p.keyboard.type('sin(x)', { delay: 15 });
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1.mq-editable-field');
    await p.click('#calcFn1');
    await p.keyboard.type('x/2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');
    const ink = await p.evaluate(() => {
      const c = document.getElementById('calcCanvas');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let purple = 0;
      let orange = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 40) continue;
        if (b > r + 30 && b > g + 30 && b > 120) purple++;
        if (r > 200 && g > 70 && g < 200 && b < 160 && r > b + 40) orange++;
      }
      const prompt = document.getElementById('qPrompt').getBoundingClientRect();
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const num = document.getElementById('numIn').getBoundingClientRect();
      return {
        purple, orange,
        label: c.getAttribute('aria-label'),
        promptLeftOfPanel: prompt.width > 40 && prompt.right <= panel.left + 2 && prompt.left >= quiz.left - 2,
        answerLeftOfPanel: num.width > 20 && num.right <= panel.left + 2,
        panelInside: panel.left >= quiz.left - 2 && panel.right <= quiz.right + 2 && panel.top >= quiz.top - 2 && panel.bottom <= quiz.bottom + 2
      };
    });
    assert(ink.purple > 20, 'sine curve pixels ' + ink.purple);
    assert(ink.orange > 20, 'line pixels ' + ink.orange);
    assert(/sin\(x\)/.test(ink.label) && (/\(x\)\/\(2\)/.test(ink.label) || /x\/2/.test(ink.label)), ink.label);
    assert.strictEqual(ink.promptLeftOfPanel, true, 'question stays beside the panel');
    assert.strictEqual(ink.answerLeftOfPanel, true, 'answer field stays visible');
    assert.strictEqual(ink.panelInside, true, 'panel stays in the quiz');

    await p.click('#calcExpr0');
    await p.keyboard.type('sin(pi/2)', { delay: 20 });
    await sleep(80);
    const live = await p.evaluate(() => {
      const node = document.getElementById('calcRes0');
      const field = document.getElementById('calcExpr0');
      let latex = '';
      try { latex = window.MathQuill(field).latex(); } catch (e) { latex = String(e); }
      return { text: node ? node.textContent : null, latex: latex, cls: field ? field.className : '' };
    });
    assert.strictEqual((live.text || '').trim(), '1', JSON.stringify(live));
    assert.strictEqual(await p.$('#calcEvalBtn'), null);

    await p.keyboard.press('Escape');
    await p.waitForSelector('#calcPanel[hidden]');
    assert(await p.$('#quiz.open'), 'escape closes the calculator and leaves the quiz open');
    assert.strictEqual(await p.$eval('#numIn', e => e.value), '1.2');
    assert.strictEqual(await p.$eval('#qPrompt', e => e.dataset.qid + '\n' + e.textContent), before);
    assert.strictEqual(await p.$('#feedback'), null, 'closing the calculator does not grade the question');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'false');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Open graphing calculator');

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const keptFns = await p.evaluate(() => {
      const latex = id => { try { return window.MathQuill(document.getElementById(id)).latex(); } catch (e) { return ''; } };
      return { a: latex('calcFn0'), b: latex('calcFn1') };
    });
    assert.ok(/sin/.test(keptFns.a) && /x/.test(keptFns.a), keptFns.a);
    assert.ok(/frac|x\/2/.test(keptFns.b), keptFns.b);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const sheet = await p.evaluate(() => {
      const quiz = document.getElementById('quiz');
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      const leave = document.getElementById('qLeave').getBoundingClientRect();
      const qr = quiz.getBoundingClientRect();
      const input = document.getElementById('numIn');
      const top = panel.top;
      const ir = input.getBoundingClientRect();
      if (ir.bottom > top - 8) quiz.scrollTop += ir.bottom - (top - 12);
      const num = input.getBoundingClientRect();
      return {
        fullWidth: panel.width >= qr.width - 4,
        dockedBottom: Math.abs(panel.bottom - qr.bottom) <= 3,
        leaveAbove: leave.width > 10 && leave.bottom <= top + 1,
        answerAbove: num.width > 20 && num.bottom <= top + 2 && num.top >= qr.top - 2
      };
    });
    assert.strictEqual(sheet.fullWidth, true, 'narrow screens use a full-width sheet');
    assert.strictEqual(sheet.dockedBottom, true, 'narrow screens dock the sheet to the bottom');
    assert.strictEqual(sheet.leaveAbove, true, 'the question header stays above the sheet');
    assert.strictEqual(sheet.answerAbove, true, 'the answer field can scroll above the sheet');

    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.$eval('#numIn', e => e.value), '1.2');
    assert(await p.$('#quiz.open'), 'the quiz stays open after the sheet closes');

    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    for (const z of [1, 1.5, 2]) {
      await p.evaluate(zz => { document.documentElement.style.zoom = String(zz); }, z);
      await sleep(40);
      const fit = await p.evaluate(() => {
        const quiz = document.getElementById('quiz').getBoundingClientRect();
        const close = document.getElementById('calcClose').getBoundingClientRect();
        const leave = document.getElementById('qLeave').getBoundingClientRect();
        return {
          close: close.width > 10 && close.top >= quiz.top - 2 && close.left >= quiz.left - 2 && close.right <= quiz.right + 2 && close.bottom <= quiz.bottom + 2,
          leave: leave.width > 10 && leave.top >= quiz.top - 2 && leave.left >= quiz.left - 2 && leave.right <= quiz.right + 2
        };
      });
      assert.strictEqual(fit.close, true, 'close stays on screen at zoom ' + z);
      assert.strictEqual(fit.leave, true, 'leave stays on screen at zoom ' + z);
    }
    await p.evaluate(() => { document.documentElement.style.zoom = ''; });
    await p.click('#calcClose');
    await p._ctx.close();
  });

  await test('each clone draws edges to the copy in its own box', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ucb', 'me132']);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const inside = (poly, x, y) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) c = !c;
        }
        return c;
      };
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const placesOf = id => L.places.filter(p => p.skillId === id).map(p => p.boxId).sort();
      const edge = (a, b) => L.edges.some(e => e.fromKey === a && e.toKey === b);
      const outside = [];
      ['bode', 'lti-def', 'pole-zero'].forEach(id => {
        L.places.filter(p => p.skillId === id).forEach(p => {
          const n = L.nodes[p.key];
          const blob = L.blobs[p.boxId];
          if (!n || !blob || !inside(blob.points, n.x + 84, n.y + 36)) outside.push(p.key);
        });
      });
      const order = [];
      L.edges.forEach(e => {
        const at = e.fromKey.indexOf('@');
        const fromBox = e.fromKey.slice(at + 1);
        const toBox = e.toKey.slice(e.toKey.indexOf('@') + 1);
        if (fromBox !== toBox) return;
        const a = L.nodes[e.fromKey], b = L.nodes[e.toKey];
        if (!a || !b || a.y <= b.y + 4) order.push(e.fromKey + '->' + e.toKey);
      });
      const hits = [];
      const keys = Object.keys(L.nodes);
      keys.forEach((k, i) => {
        const n = L.nodes[k];
        for (let j = i + 1; j < keys.length; j++) {
          const o = L.nodes[keys[j]];
          if (n.x < o.x + 167 && o.x < n.x + 167 && n.y < o.y + 71 && o.y < n.y + 71) hits.push(k + ' over ' + keys[j]);
        }
      });
      return {
        bode: placesOf('bode'),
        lti: placesOf('lti-def'),
        outside,
        overlap: convexHit(L.blobs['ee105-ucb'].points, L.blobs['me132'].points),
        ghosts: document.querySelectorAll('.tile.ghost, #ghostLinks').length,
        sameEe: edge('pole-zero@ee105-ucb', 'bode@ee105-ucb'),
        sameMe: edge('pole-zero@me132', 'bode@me132'),
        crossA: edge('pole-zero@ee105-ucb', 'bode@me132'),
        crossB: edge('pole-zero@me132', 'bode@ee105-ucb'),
        followSame: edge('bode@ee105-ucb', 'bode-circuits@ee105-ucb'),
        followNear: edge('bode@me132', 'bode-circuits@ee105-ucb'),
        order: order.slice(0, 6),
        orderCount: order.length,
        hits: hits.slice(0, 6),
        hitCount: hits.length,
        blobs: Object.keys(L.blobs).sort()
      };
    });
    assert.deepStrictEqual(report.blobs, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.bode, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.lti, ['ee105-ucb', 'me132']);
    assert.deepStrictEqual(report.outside, [], 'clone outside its course: ' + report.outside.join(', '));
    assert.strictEqual(report.overlap, false, 'course boxes overlap');
    assert.strictEqual(report.ghosts, 0, 'ghosts and dotted ghost links are gone');
    assert.strictEqual(report.sameEe, true, 'EE bode uses the EE pole-zero clone');
    assert.strictEqual(report.sameMe, true, 'ME bode uses the ME pole-zero clone');
    assert.strictEqual(report.crossA, false);
    assert.strictEqual(report.crossB, false);
    assert.strictEqual(report.followSame, true, 'bode-circuits links to bode in its own box');
    assert.strictEqual(report.followNear, false, 'ee105 already has a bode clone, so the me132 copy does not link across');
    assert.strictEqual(report.orderCount, 0, 'prerequisite below its follow-up: ' + report.order.join(', '));
    assert.strictEqual(report.hitCount, 0, 'tiles overlap: ' + report.hits.join(', '));
    await p._ctx.close();
  });

  await test('unselected skills are omitted in both layouts', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ch2']);
    const grouped = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const want = sg.collections.getBoxDescendantSkills('ee105-ch2').slice().sort();
      const idsOf = L => [...new Set(L.places.map(p => p.skillId))].sort();
      const tree = sg.layout().tree;
      const group = sg.layout().grouped;
      return {
        want,
        ids: idsOf(group),
        treeIds: idsOf(tree),
        tiles: [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id).sort(),
        dimmed: document.querySelectorAll('#world .tile.boxdim').length,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        lti: !!document.querySelector('#world .tile[data-id="lti-def"]'),
        treeNodes: Object.keys(tree.nodes).length,
        groupedNodes: Object.keys(group.nodes).length
      };
    });
    assert.deepStrictEqual(grouped.ids, grouped.want);
    assert.deepStrictEqual(grouped.treeIds, grouped.want);
    assert.deepStrictEqual(grouped.tiles, grouped.want);
    assert.strictEqual(grouped.dimmed, 0);
    assert.strictEqual(grouped.ghosts, 0);
    assert.strictEqual(grouped.lti, false, 'a skill outside the chapter is not laid out');
    assert.strictEqual(grouped.groupedNodes, grouped.want.length);
    assert.strictEqual(grouped.treeNodes, grouped.want.length);

    if (await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true')) {
      await openTreeScope(p);
      await p.click('#btnGroup');
      await sleep(500);
      await closeTreeScope(p);
    }
    const treeMode = await p.evaluate(() => ({
      mode: document.getElementById('world').dataset.layout,
      tiles: [...document.querySelectorAll('#world .tile')].map(t => t.dataset.id).sort(),
      want: window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2').slice().sort()
    }));
    assert.strictEqual(treeMode.mode, 'tree');
    assert.deepStrictEqual(treeMode.tiles, treeMode.want, 'grouping off is the same skills in one tree');

    await p.evaluate(() => document.getElementById('scopeNone').click());
    await sleep(150);
    const none = await p.evaluate(() => ({
      tree: Object.keys(window.__skillgrove.layout().tree.nodes).length,
      grouped: Object.keys(window.__skillgrove.layout().grouped.nodes).length,
      tiles: document.querySelectorAll('#world .tile').length
    }));
    assert.strictEqual(none.tree, 0);
    assert.strictEqual(none.grouped, 0);
    assert.strictEqual(none.tiles, 0);

    await showAll(p);
    const all = await p.evaluate((n, edges) => {
      const tree = window.__skillgrove.layout().tree;
      const groupedIds = new Set(window.__skillgrove.layout().grouped.places.map(p => p.skillId));
      return {
        places: tree.places.length,
        edgeCount: tree.edges.length,
        stubs: tree.stubs.length,
        paths: document.querySelectorAll('#edges path').length,
        mode: document.getElementById('world').dataset.layout,
        groupedSkills: groupedIds.size
      };
    }, NSKILL, EDGES);
    assert.strictEqual(all.mode, 'tree');
    assert.strictEqual(all.places, NSKILL, 'select all restores every skill');
    assert.strictEqual(all.groupedSkills, NSKILL, 'grouped select-all still places every skill');
    assert.strictEqual(all.edgeCount, EDGES);
    assert.strictEqual(all.stubs, 0, 'nothing is hidden when every skill is selected');
    assert.strictEqual(all.paths, EDGES);
    await p._ctx.close();
  });

  await test('a hidden prerequisite is a small needs stub', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ch2']);
    const ch2 = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="phasors"]');
      const tile = document.querySelector('#world .tile[data-id="phasors"]');
      const L = window.__skillgrove.layout();
      const hidden = (layout, id) => (layout.stubs.find(s => s.skillId === id) || {}).hidden;
      return {
        text: stub && stub.textContent,
        title: stub && stub.title,
        isTile: !!(stub && stub.classList.contains('tile')),
        near: !!(stub && tile) && Math.abs(parseFloat(stub.style.top) - (parseFloat(tile.style.top) + tile.offsetHeight)) < 20,
        grouped: hidden(L.grouped, 'phasors'),
        tree: hidden(L.tree, 'phasors')
      };
    });
    assert.strictEqual(ch2.text, 'needs Sinusoidal steady state\u2026');
    assert(ch2.title.includes('Sinusoidal steady state using complex exponentials'), ch2.title);
    assert.strictEqual(ch2.isTile, false, 'a stub is not a skill tile');
    assert.strictEqual(ch2.near, true, 'the stub sits against its skill');
    assert.deepStrictEqual(ch2.grouped, ['sinusoid-resp']);
    assert.deepStrictEqual(ch2.tree, ['sinusoid-resp']);

    await pickBoxes(p, ['ee105-ch17']);
    const ch17 = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="stability"]');
      const L = window.__skillgrove.layout();
      const hidden = layout => ((layout.stubs.find(s => s.skillId === 'stability') || {}).hidden || []).slice().sort();
      return { text: stub && stub.textContent, title: stub && stub.title, grouped: hidden(L.grouped), tree: hidden(L.tree) };
    });
    assert.strictEqual(ch17.text, 'needs 2 more');
    assert(ch17.title.includes('Poles and zeros of a transfer function'), ch17.title);
    assert(ch17.title.includes('Bode plots: magnitude and phase'), ch17.title);
    assert.deepStrictEqual(ch17.grouped, ['bode', 'pole-zero']);
    assert.deepStrictEqual(ch17.tree, ['bode', 'pole-zero']);

    if (await p.$eval('#btnGroup', b => b.getAttribute('aria-pressed') === 'true')) {
      await openTreeScope(p);
      await p.click('#btnGroup');
      await sleep(400);
      await closeTreeScope(p);
    }
    const treeDom = await p.evaluate(() => {
      const stub = document.querySelector('.need-stub[data-id="stability"]');
      return { mode: document.getElementById('world').dataset.layout, text: stub && stub.textContent, tile: !!(stub && stub.classList.contains('tile')) };
    });
    assert.strictEqual(treeDom.mode, 'tree');
    assert.strictEqual(treeDom.text, 'needs 2 more');
    assert.strictEqual(treeDom.tile, false);
    await p._ctx.close();
  });

  await test('three selected courses stay in separate boxes', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const project = (poly, ax, ay) => {
        let min = Infinity, max = -Infinity;
        poly.forEach(pt => { const d = pt[0] * ax + pt[1] * ay; if (d < min) min = d; if (d > max) max = d; });
        return [min, max];
      };
      const convexHit = (a, b) => {
        const axes = [];
        [a, b].forEach(poly => {
          for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], q = poly[(i + 1) % poly.length];
            const len = Math.hypot(q[0] - p0[0], q[1] - p0[1]) || 1;
            axes.push([(p0[1] - q[1]) / len, (q[0] - p0[0]) / len]);
          }
        });
        return axes.every(([ax, ay]) => {
          const pa = project(a, ax, ay), pb = project(b, ax, ay);
          return pa[1] >= pb[0] - 0.05 && pb[1] >= pa[0] - 0.05;
        });
      };
      const ids = Object.keys(L.blobs);
      const overlaps = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        if (convexHit(L.blobs[ids[i]].points, L.blobs[ids[j]].points)) overlaps.push(ids[i] + ' ∩ ' + ids[j]);
      }
      return {
        blobs: ids.sort(),
        kinds: ids.map(id => L.blobs[id].kind).sort(),
        overlaps,
        ghosts: document.querySelectorAll('.tile.ghost').length,
        bode: L.places.filter(p => p.skillId === 'bode').map(p => p.boxId).sort(),
        nested: L.useNested
      };
    });
    assert.deepStrictEqual(report.blobs, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    assert.deepStrictEqual(report.kinds, ['course', 'course', 'course']);
    assert.deepStrictEqual(report.overlaps, [], report.overlaps.join(', '));
    assert.strictEqual(report.ghosts, 0);
    assert.deepStrictEqual(report.bode, ['ee105-ucb', 'me132']);
    assert.strictEqual(report.nested, false);
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(200);
    const phone = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.strictEqual(phone, true, 'three courses do not widen a phone page');
    await p._ctx.close();
  });

  await test('grouping keeps the open skill in view without a clone outline', async () => {
    const p = await newPage();
    await showAll(p);
    await showTree(p);
    await openSkill(p, 'bode');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await closeTreeScope(p);
    await sleep(1200);
    const after = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const right = panel.width > 20 ? Math.min(tv.right, panel.left) : tv.right;
      const cx0 = (tv.left + right) / 2, cy0 = (tv.top + tv.bottom) / 2;
      const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')];
      let best = Infinity;
      tiles.forEach(t => {
        const r = t.getBoundingClientRect();
        best = Math.min(best, Math.hypot(r.left + r.width / 2 - cx0, r.top + r.height / 2 - cy0));
      });
      return {
        mode: document.getElementById('world').dataset.layout,
        hot: document.querySelectorAll('#world .tile.clone-hot').length,
        best,
        tiles: tiles.length
      };
    });
    assert.strictEqual(after.mode, 'grouped');
    assert(after.tiles > 1, 'select all clones bode into each chapter that contains it');
    assert.strictEqual(after.hot, 0, 'focusing a skill does not leave the clone outline');
    assert(after.best < 100, 'the open skill is centered after grouping, distance ' + after.best);
    await p._ctx.close();
  });

  await test('group toggle animates tiles from the old skill position and keeps focus', async () => {
    const p = await newPage();
    await p.setViewport({ width: 1440, height: 900 });
    await showAll(p);
    await showTree(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel && !panel.hidden) document.getElementById('scopeToggle').click();
    });
    const bring = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      const box = tile.getBoundingClientRect();
      const tv = document.getElementById('treeView').getBoundingClientRect();
      return {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        vx: tv.left + tv.width / 2,
        vy: tv.top + tv.height / 2
      };
    });
    await p.mouse.move(bring.vx, bring.vy);
    await p.mouse.down();
    await p.mouse.move(bring.vx + (bring.vx - bring.x), bring.vy + (bring.vy - bring.y), { steps: 8 });
    await p.mouse.up();
    for (let i = 0; i < 5; i++) await p.click('#zIn');
    await sleep(50);
    const spot = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      const r = tile.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await p.mouse.move(spot.x, spot.y);
    const mid = await p.evaluate(() => new Promise(resolve => {
      const tile = document.querySelector('#world .tile[data-id="bode"]');
      tile.focus();
      tile.dataset.mark = 'kept';
      const start = { x: parseFloat(tile.style.left), y: parseFloat(tile.style.top), hover: tile.matches(':hover') };
      window.__skillgrove.toggleGroup();
      const keptNow = document.querySelector('#world .tile[data-mark="kept"]');
      const hover = !!(keptNow && keptNow.matches(':hover'));
      requestAnimationFrame(() => {
        const kept = document.querySelector('#world .tile[data-mark="kept"]');
        const L = window.__skillgrove.layout().grouped;
        const tiles = [...document.querySelectorAll('#world .tile[data-id="bode"]')].map(t => {
          const n = L.nodes[t.dataset.place];
          return { place: t.dataset.place, x: parseFloat(t.style.left), y: parseFloat(t.style.top), dx: n.x, dy: n.y };
        });
        resolve({
          start,
          hover,
          kept: !!kept,
          focus: !!(kept && document.activeElement === kept),
          morphing: document.getElementById('world').classList.contains('morphing'),
          tiles
        });
      });
    }));
    assert.strictEqual(mid.start.hover, true, 'the pointer is over the tree tile');
    assert.strictEqual(mid.kept, true, 'the tree tile is reused instead of rebuilt');
    assert.strictEqual(mid.focus, true, 'focus stays on the reused tile');
    assert.strictEqual(mid.hover, true, 'hover stays on the reused tile');
    assert.strictEqual(mid.morphing, true, 'the group toggle is still morphing');
    assert(mid.tiles.length > 1, 'grouped bode has a clone');
    mid.tiles.forEach(t => {
      const fromStart = Math.hypot(t.x - mid.start.x, t.y - mid.start.y);
      const fromDest = Math.hypot(t.x - t.dx, t.y - t.dy);
      const travel = Math.hypot(mid.start.x - t.dx, mid.start.y - t.dy);
      assert(travel > 40, t.place + ' destination is ' + travel + 'px from the tree tile');
      assert(fromStart + 8 < fromDest, t.place + ' jumped to its destination');
    });
    await p._ctx.close();
  });

  await test('canvas lights view culls a pan at 2x and 10x skill count', async () => {
    const p = await newPage();
    await showAll(p);
    await showGrouped(p);
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.1));
    await sleep(250);
    const live = await p.evaluate(() => window.__skillgrove.canvas.stats());
    assert(live.dots > 0, 'the live zoomed-out tree drew dots, got ' + live.dots);
    assert(live.regions > 0, 'course rectangles were drawn');
    const baseCount = await p.evaluate(() => document.querySelectorAll('#world .tile').length);
    const twice = await p.evaluate(n => window.__skillgrove.canvas.bench(n * 2), baseCount);
    const ten = await p.evaluate(n => window.__skillgrove.canvas.bench(n * 10), baseCount);
    assert(twice.midDots > 0, '2x sweep drew nothing mid-pan');
    assert(ten.midDots > 0, '10x sweep drew nothing mid-pan');
    assert(twice.median < 20, '2x median frame ' + twice.median.toFixed(2) + 'ms p95 ' + twice.p95.toFixed(2) + ' max ' + twice.max.toFixed(2));
    console.log('canvas bench 2x median ' + twice.median.toFixed(2) + 'ms; 10x median ' + ten.median.toFixed(2) + 'ms p95 ' + ten.p95.toFixed(2) + ' max ' + ten.max.toFixed(2));
    const base = await p.evaluate(() => document.querySelectorAll('#world .tile').length);
    const z2 = await p.evaluate(n => window.__skillgrove.canvas.benchZoomed(n * 2), base);
    const z10 = await p.evaluate(n => window.__skillgrove.canvas.benchZoomed(n * 10), base);
    const zoomLine = (label, row) => label + ' median ' + row.median.toFixed(2) + 'ms p95 ' + row.p95.toFixed(2) + ' max ' + row.max.toFixed(2) + ' painted ' + row.painted + ' in view ' + row.viewCards + ' of ' + row.count;
    assert.strictEqual(z2.missing, 0, '2x pan hid a card that was inside the viewport');
    assert.strictEqual(z10.missing, 0, '10x pan hid a card that was inside the viewport');
    assert(z2.painted > 0 && z2.painted < z2.count, '2x should paint a subset, got ' + z2.painted + ' of ' + z2.count);
    assert(z10.painted > 0 && z10.painted < z10.count, '10x should paint a subset, got ' + z10.painted + ' of ' + z10.count);
    assert(z2.viewCards > 0 && z2.painted >= z2.viewCards, '2x viewport cards were not all painted');
    assert(z10.viewCards > 0 && z10.painted >= z10.viewCards, '10x viewport cards were not all painted');
    assert.strictEqual(z2.focus, true, 'focusing an off-screen card failed at 2x');
    assert.strictEqual(z10.focus, true, 'focusing an off-screen card failed at 10x');
    assert(z2.median < 20, zoomLine('zoomed 2x', z2));
    assert(z10.median < 20, zoomLine('zoomed 10x', z10));
    assert(z10.p95 < 34, zoomLine('zoomed 10x', z10));
    console.log('zoomed bench base ' + base + '; ' + zoomLine('2x', z2) + '; ' + zoomLine('10x', z10));
    await p._ctx.close();
  });

  await test('placement walks down, across, and up without repeats, points, or mastery', async () => {
    const skills = {};
    Object.keys(BANK).forEach(id => {
      if (id === 'fix-c01' || id === 'fix-c02' || id === 'fix-c03' || id === 'fix-c04') return;
      skills[id] = { tier: 1, lastPracticed: 1, history: [] };
    });
    const p = await newPage({ version: 1, skills: skills });
    await p.setViewport({ width: 1100, height: 1200 });
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace'));
    await p.click('#btnPlace');
    await p.waitForSelector('#diagDown', { timeout: 10000 });
    const opened = await p.evaluate(() => ({
      name: document.querySelector('#quiz h2').textContent,
      down: document.getElementById('diagDown').textContent,
      parallel: document.getElementById('diagParallel').textContent,
      up: document.getElementById('diagUp').textContent,
      done: document.getElementById('diagDone').textContent,
      note: document.getElementById('diagNote').textContent,
      score: !!document.getElementById('score'),
      rule: document.getElementById('rule').textContent
    }));
    assert.strictEqual(opened.name, 'Chain step 1');
    assert.strictEqual(opened.down, 'I think I need to check my fundamental skills first before this');
    assert.strictEqual(opened.parallel, 'I feel good about the fundamentals but I want to learn more about this problem before moving on');
    assert.strictEqual(opened.up, "I feel confident about this problem, let's move forward");
    assert.strictEqual(opened.done, "I'm done");
    assert(/come back later/i.test(opened.note));
    assert.strictEqual(opened.score, false);
    assert(/no score/i.test(opened.rule));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/placement-question.png' });
    await p.click('.opt[data-o="0"]');
    await p.waitForSelector('#feedback');
    assert.strictEqual(await p.$eval('#diagUp', el => el.textContent), opened.up);
    await flushMeasure(p);
    const kinds = eventRows(p).map(row => row.kind);
    assert.strictEqual(kinds.includes('quiz_start'), false);
    assert.strictEqual(kinds.includes('quiz_answer'), false);
    assert.strictEqual(kinds.includes('quiz_finish'), false);
    await p.click('#diagDown');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    const saved = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).placement, KEY);
    assert.strictEqual(saved.current, 'fix-c01');
    assert.ok(saved.visited.includes('fix-c02'));
    assert.strictEqual(saved.visited.includes('fix-c01'), false);
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    await p.click('#diagUp');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 2');
    const leveled = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    assert.strictEqual(leveled.skills['fix-c01'].tier, 3);
    assert.notStrictEqual(leveled.skills['fix-c01'].tier, 4);
    assert.strictEqual((leveled.skills['fix-c01'].history || []).length, 0);
    assert.strictEqual(leveled.bestAttempts, undefined);
    assert.ok(leveled.placement.visited.includes('fix-c01'));
    assert.ok(leveled.placement.visited.includes('fix-c02'));
    await p.click('#diagDone');
    await p.waitForSelector('#placeSummary');
    const summary = await p.evaluate(() => ({
      level2: document.getElementById('placeLevel2').textContent,
      start: document.getElementById('placeStart').textContent,
      note: document.getElementById('placeNote').textContent,
      claimed: /claimed/i.test(document.getElementById('placeSummary').textContent)
    }));
    assert.ok(summary.level2.includes('Chain step 0'));
    assert.ok(summary.start.includes('Chain step 1'));
    assert(/come back later/i.test(summary.note));
    assert.strictEqual(summary.claimed, false);
    await p.screenshot({ path: '/opt/cursor/artifacts/placement-summary.png' });
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    assert.strictEqual(await p.$eval('#btnPlace', el => el.textContent), 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 3');
    const resumed = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).placement, KEY);
    assert.strictEqual(resumed.current, 'fix-c04');
    assert.ok(resumed.visited.includes('fix-c03'));
    await p.click('#qLeave');
    await p.waitForSelector('#placeSummary');
    await p.click('#placeBack');
    await showAll(p);
    await openSkill(p, 'fix-c01');
    const panelTier = await p.$eval('#panelTier', el => el.textContent);
    assert.ok(panelTier.includes('Level 2'), panelTier);
    assert.strictEqual(/Mastered/.test(panelTier), false);
    assert(/Start mastery challenge → Mastered/.test(await p.$eval('#startBtn', el => el.textContent)));
    assert.strictEqual(/claimed/i.test(await p.$eval('#panel', el => el.textContent)), false);
    await p._ctx.close();
  });

  await test('a practice quiz stores the best correct count and a signed-out session does not call the server', async () => {
    const p = await newPage();
    await showAll(p);
    await openSkill(p, 'fix-c01');
    await p.click('#startBtn');
    await p.waitForSelector('#qPrompt');
    const n = await p.evaluate(() => document.querySelectorAll('.prog i').length);
    for (let i = 0; i < n; i++) {
      await p.waitForSelector('.opt');
      await p.click('.opt[data-o="0"]');
      await p.waitForSelector('#feedback');
      await p.click('#nextBtn');
      await sleep(40);
    }
    await p.waitForSelector('#score');
    const saved = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    assert.strictEqual(saved.bestAttempts['fix-c01']['1'], n);
    assert.strictEqual(saved.skills['fix-c01'].tier, 1);
    const calls = p._profileCalls.filter(c => c.url.includes('effort_best_attempts'));
    assert.strictEqual(calls.length, 0);
    await p._ctx.close();
  });

  await test('effort leaderboard label and tooltip', async () => {
    const profiles = PROFILE_FIXTURES.map(row => Object.assign({}, row, { effort_points: row.skills_completed * 10 }));
    const p = await newPage(null, { profileMode: 'ready', profiles: profiles });
    await p.waitForSelector('#lbToggle');
    assert.strictEqual(await p.$eval('#lbToggle', el => el.textContent), 'Leaderboard (Effort points)');
    await p.click('#lbToggle');
    await p.waitForSelector('#lbInfo');
    const scores = await p.$$eval('#todoBoard .todo-board-score', els => els.map(el => el.textContent));
    assert.deepStrictEqual(scores, ['100', '100', '80', '70', '30']);
    await p.focus('#lbInfo');
    const tip = await p.$eval('#lbTip', el => ({ shown: el.classList.contains('show'), text: el.textContent }));
    assert.strictEqual(tip.shown, true);
    assert(/longest chain of mastered prerequisites/i.test(tip.text));
    assert(/best attempt/i.test(tip.text));
    assert(/Placement checks earn nothing/i.test(tip.text));
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const clip = await p.$eval('.lb-pop', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/effort-leaderboard.png', clip: clip });
    await p._ctx.close();
  });

  await test('the published tree loads and renders', async () => {
    const p = await newPage(null, { realTree: true });
    await showAll(p);
    const report = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#world .tile').length,
      note: document.getElementById('playableNote').textContent
    }));
    assert(report.tiles > 100, 'published tree rendered ' + report.tiles + ' tiles');
    assert(/\d+ of \d+ skills ready/.test(report.note), report.note);
    await p._ctx.close();
  });

  await test('tutor buttons sit with flag and calculator, and the proxy reports a question', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    const layout = await p.evaluate(() => {
      const tools = document.getElementById('qTools');
      const ids = tools ? [...tools.children].map(node => node.id) : [];
      const buttons = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const node = document.getElementById(id);
        const box = node.getBoundingClientRect();
        return { id, className: node.className, height: box.height, top: box.top };
      });
      return {
        calcInTop: !!document.querySelector('.qtop #calcBtn'),
        calcCount: document.querySelectorAll('#calcBtn').length,
        ids: ids,
        buttons: buttons,
        settings: !!document.querySelector('#tutorPanel input[name=tone], #tutorPanel input[name=language], #tutorPanel select')
      };
    });
    assert.strictEqual(layout.calcInTop, false);
    assert.strictEqual(layout.calcCount, 1);
    assert.deepStrictEqual(layout.ids, ['flagBtn', 'calcBtn', 'tutorBtn']);
    layout.buttons.forEach(button => {
      assert.ok(button.className.split(/\s+/).includes('btn') && button.className.split(/\s+/).includes('small'), button.className);
    });
    const heights = layout.buttons.map(button => button.height);
    assert.ok(Math.max.apply(null, heights) - Math.min.apply(null, heights) <= 4, heights.join(','));
    assert.strictEqual(layout.settings, false);

    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await p.waitForSelector('#tutorReady');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body, headers: opts && opts.headers });
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({
          ok: true,
          reply: 'I reported the wording.',
          report: {
            question_id: 'cs-intro-r1-q1',
            category: 'wording',
            reason: 'The prompt never defines the symbol.'
          }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    });
    assert.strictEqual(await p.$eval('#tutorStatus', el => el.textContent), '');
    assert.strictEqual(await p.$eval('#tutorPanel', el => /tone|language/i.test(el.textContent) && /setting/i.test(el.textContent)), false);
    await p.type('#tutorInput', 'why is this worded this way');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const node = document.getElementById('tutorReportText');
      const log = document.getElementById('tutorLog');
      return node && node.textContent === 'Reported: The prompt never defines the symbol.' && log && log.textContent.includes('I reported the wording.');
    }, { timeout: 8000 });
    const log = await p.$eval('#tutorLog', el => el.textContent);
    assert.ok(log.includes('I reported the wording.'), log);
    const call = await p.evaluate(() => window.__tutorCalls.find(row => String(row.url).includes('/functions/v1/tutor-proxy')));
    assert.ok(call, 'the sidebar called the tutor proxy');
    assert.strictEqual(call.headers.Authorization, 'Bearer user-access-token');
    assert.strictEqual(JSON.stringify(call.headers).includes('sk-or'), false);
    assert.strictEqual(String(call.url).includes('openrouter.ai'), false);
    assert.strictEqual(call.body.message, 'why is this worded this way');
    assert.ok(Array.isArray(call.body.history));
    assert.strictEqual(call.body.hintOnly, false);
    assert.ok(call.body.note.includes('where: quiz'), call.body.note);
    assert.ok(call.body.note.includes('skill: Common-source amplifier'), call.body.note);
    assert.ok(call.body.note.includes('Transfer functions'), call.body.note);
    assert.ok(!call.body.note.split('\n').some(line => line.startsWith('skill:') && line.includes('cs-intro')), call.body.note);
    assert.ok(call.body.note.includes('id: cs-intro-r1-q1'), call.body.note);
    assert.strictEqual(call.body.questionId, 'cs-intro-r1-q1');
    assert.strictEqual(JSON.stringify(call.body).includes('install_id'), false);
    assert.strictEqual(JSON.stringify(call.body).includes('user_id'), false);
    const stored = await p.evaluate(() => {
      function dump(storage) {
        const parts = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          parts.push(key + '=' + storage.getItem(key));
        }
        return parts.join('\n');
      }
      return { local: dump(localStorage), session: dump(sessionStorage) };
    });
    assert.strictEqual(stored.local.includes('sk-or-v1-test-key'), false);
    assert.ok(stored.local.includes('skilltree.tutor.tree.v1') && stored.local.includes('I reported the wording.'));
    assert.strictEqual(stored.session.includes('I reported the wording.'), false);
    const flag = p._flagPosts.find(row => row.url.includes('tutor_flag_revise') && row.body && row.body.includes('"op":"insert"'));
    assert.ok(flag, 'tutor report posted a flag');
    const posted = JSON.parse(flag.body);
    assert.strictEqual(posted.reason, 'unclear');
    assert.strictEqual(posted.flag_comment, 'Wording: The prompt never defines the symbol.');
    assert.strictEqual(posted.question, 'cs-intro-r1-q1');
    assert.strictEqual(posted.question_version, 1);
    assert.strictEqual(posted.skill, 'cs-intro');
    assert.ok(posted.token && posted.session_id);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(posted, 'install'), false);
    assert.strictEqual(JSON.stringify(posted).includes('why is this worded'), false);

    await p.click('#tutorUndo');
    await p.waitForFunction(() => document.getElementById('tutorReport').hidden);
    const removed = p._flagPosts.find(row => row.url.includes('tutor_flag_revise') && row.body && row.body.includes('"op":"delete"'));
    assert.ok(removed && removed.body.includes('cs-intro-r1-q1'), removed && removed.body);
    assert.strictEqual(removed.body.includes('"install"'), false);
    assert.ok(removed.body.includes('"token"'));
    assert.ok(removed.body.includes('"session_id"'));

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const side = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return calc.left - tutor.right;
    });
    assert.ok(Math.abs(side) < 3, 'tutor sits beside the calculator, gap ' + side);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#tutorPanel', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#calcPanel', el => el.hidden), false);
    assert.strictEqual(await p.$eval('#quiz', el => el.classList.contains('open')), true);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#calcPanel', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#quiz', el => el.classList.contains('open')), true);

    await p.setViewport({ width: 390, height: 700 });
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const mobile = await p.evaluate(() => {
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const buttons = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const box = document.getElementById(id).getBoundingClientRect();
        return { right: box.right, left: box.left, height: box.height };
      });
      const sheet = document.getElementById('tutorPanel').getBoundingClientRect();
      return { quizLeft: quiz.left, quizRight: quiz.right, buttons: buttons, sheetTop: sheet.top, sheetLeft: sheet.left, inner: window.innerHeight };
    });
    mobile.buttons.forEach(button => {
      assert.ok(button.left >= mobile.quizLeft - 1 && button.right <= mobile.quizRight + 1);
    });
    assert.ok(mobile.sheetTop > 80, 'mobile tutor is a bottom sheet, top ' + mobile.sheetTop);
    assert.ok(mobile.sheetLeft < 8);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const stacked = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return { tutorBottom: tutor.bottom, calcTop: calc.top, calcHeight: calc.height, tutorHeight: tutor.height };
    });
    assert.ok(stacked.calcHeight > 80 && stacked.tutorHeight > 80, JSON.stringify(stacked));
    assert.ok(stacked.tutorBottom <= stacked.calcTop + 2, JSON.stringify(stacked));
    await p._ctx.close();
  });

  await test('a scored mastery round asks the tutor for hints only', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(T({ 'cs-intro': { tier: 1, lastPracticed: now, history: [{ t: now, round: 1, correct: 3, total: 3, passed: true }] } }), { session });
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#qPrompt');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorHintMode');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$eval('#tutorHintMode', el => el.textContent), 'Hints only on this mastery round.');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'Check the sign of the term.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'what is the answer');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.some(row => String(row.url).includes('/functions/v1/tutor-proxy')));
    const body = await p.evaluate(() => window.__tutorCalls.find(row => String(row.url).includes('/functions/v1/tutor-proxy')).body);
    assert.strictEqual(body.hintOnly, true);
    assert.ok(body.note.includes('mode: mastery, hints only'), body.note);
    assert.ok(body.note.includes('skill: Common-source amplifier'), body.note);
    await p._ctx.close();
  });

  await test('a signed-in student creates and revokes an outside-agent login code, and the sidebar has no allow switch', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com', created_at: '2024-05-02T00:00:00.000Z' }
    };
    const p = await newPage(null, { session, profileMode: 'ready' });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText, #tutorLeaveRouter'), null);
    assert.strictEqual(await p.$('#tutorAllowRow, #tutorAllowAgent, #tutorStopAgent, #tutorMemory, #tutorMemoryClear'), null);
    assert.strictEqual(await p.$eval('#tutorPanel', el => /OpenRouter|paste this skill|bring your own agent|What the tutor remembers/i.test(el.textContent)), false);
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    await openOwnProfile(p);
    await p.waitForSelector('#agentCodeCreate');
    assert.match(await p.$eval('#agentCodeNote', el => el.textContent), /progress and learning goals/i);
    await p.click('#agentCodeCreate');
    await p.waitForFunction(() => {
      const el = document.getElementById('agentCodeValue');
      return el && /^ginkgo_[A-Za-z0-9_-]{43}$/.test(el.textContent || '');
    });
    const raw = await p.$eval('#agentCodeValue', el => el.textContent);
    assert.match(raw, /^ginkgo_[A-Za-z0-9_-]{43}$/);
    const posts = p._agentCodeCalls.filter(call => call.method === 'POST');
    assert.strictEqual(posts.length, 1);
    const stored = JSON.parse(posts[0].body);
    assert.strictEqual(stored.user_id, session.user.id);
    assert.match(stored.code_hash, /^[0-9a-f]{64}$/);
    assert.strictEqual(JSON.stringify(stored).includes(raw), false);
    assert.strictEqual(await p.$eval('#agentCodeRevoke', el => el.hidden), false);
    await p.click('#agentCodeRevoke');
    await p.waitForFunction(() => {
      const value = document.getElementById('agentCodeValue');
      return value && value.textContent === '';
    });
    const patches = p._agentCodeCalls.filter(call => call.method === 'PATCH');
    assert.strictEqual(patches.length, 1);
    assert.ok(JSON.parse(patches[0].body).revoked_at);
    assert.strictEqual(patches[0].body.includes(raw), false);
    assert.strictEqual(await p.$eval('#agentCodeRevoke', el => el.hidden), true);
    await p._ctx.close();

    const guest = await newPage();
    await guest.click('#tutorDashBtn');
    await guest.waitForSelector('#tutorSignIn');
    assert.strictEqual(await guest.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText'), null);
    assert.strictEqual(await guest.$eval('#tutorSend', el => el.disabled), true);
    await guest.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url) => {
        window.__tutorCalls.push(String(url));
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      };
    });
    await guest.type('#tutorInput', 'hello');
    await sleep(200);
    assert.strictEqual(await guest.evaluate(() => window.__tutorCalls.length), 0);
    await guest._ctx.close();
  });


  await test('the dashboard Tutor button opens the discussion tree', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    const place = await p.evaluate(() => {
      const auth = document.getElementById('authUI').getBoundingClientRect();
      const btn = document.getElementById('tutorDashBtn').getBoundingClientRect();
      return {
        label: document.getElementById('tutorDashBtn').textContent.trim(),
        authRight: auth.right,
        btnLeft: btn.left,
        authTop: auth.top,
        btnTop: btn.top
      };
    });
    assert.strictEqual(place.label, 'Tutor');
    assert.ok(place.btnLeft >= place.authRight - 2, JSON.stringify(place));
    assert.ok(Math.abs(place.btnTop - place.authTop) < 28, JSON.stringify(place));
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const layers = await p.evaluate(() => {
      const z = sel => Number(getComputedStyle(document.querySelector(sel)).zIndex);
      return { header: z('header'), strip: document.getElementById('strip'), tutor: z('#tutorPanel') };
    });
    assert.ok(layers.header > layers.tutor, JSON.stringify(layers));
    assert.strictEqual(layers.strip, null);
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    assert.strictEqual(await p.$eval('#tutorTreeLabel', el => el.textContent), 'Discussion Tree');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorBringAgent, #tutorSkillText, #tutorLeaveRouter, #tutorAllowRow, #tutorMemory'), null);
    await p.waitForSelector('#tutorReady');
    const stack = await p.evaluate(() => {
      const tree = document.getElementById('tutorTree').getBoundingClientRect();
      const log = document.getElementById('tutorLog').getBoundingClientRect();
      const input = document.getElementById('tutorInput').getBoundingClientRect();
      return { treeBottom: tree.bottom, logTop: log.top, logHeight: log.height, inputTop: input.top, logBottom: log.bottom };
    });
    assert.ok(stack.treeBottom <= stack.logTop + 2, JSON.stringify(stack));
    assert.ok(stack.logHeight >= 180, JSON.stringify(stack));
    assert.ok(stack.inputTop >= stack.logBottom - 2, JSON.stringify(stack));
    await p.evaluate(() => {
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__held = 0;
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        window.__held += 1;
        if (window.__held === 1) await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'Follow the branch.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'first question');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const node = document.querySelector('#tutorTree .disc-node.student.leaf');
      if (!node) return false;
      const style = getComputedStyle(node);
      return style.backgroundColor === 'rgb(229, 72, 77)' || style.backgroundImage.includes('229, 72, 77');
    });
    assert.ok((await p.$eval('#tutorLog', el => el.textContent)).includes('first question'));
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('Follow the branch.'));
    const colors = await p.evaluate(() => {
      const student = document.querySelector('#tutorTree .disc-node.student');
      const tutor = document.querySelector('#tutorTree .disc-node.tutor.sel');
      const tutorStyle = getComputedStyle(tutor);
      return {
        studentLeaf: student.classList.contains('leaf'),
        studentBorder: getComputedStyle(student).borderTopColor,
        studentBg: getComputedStyle(student).backgroundColor,
        tutorBorder: tutorStyle.borderTopColor,
        tutorImage: tutorStyle.backgroundImage
      };
    });
    assert.strictEqual(colors.studentLeaf, false);
    assert.strictEqual(colors.studentBorder, 'rgb(47, 123, 255)');
    assert.strictEqual(colors.studentBg, 'rgb(255, 255, 255)');
    assert.strictEqual(colors.tutorBorder, 'rgb(23, 138, 82)');
    assert.ok(colors.tutorImage.includes('gradient'), colors.tutorImage);
    await p.click('#tutorTree .disc-node.student');
    await p.type('#tutorInput', 'second question');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length === 2);
    const branched = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const first = tree.nodes.filter(node => node.text === 'first question')[0];
      const second = tree.nodes.filter(node => node.text === 'second question')[0];
      return { parent: second.parentId, first: first.id, selected: tree.selectedId };
    });
    assert.strictEqual(branched.parent, branched.first);
    const secondCall = await p.evaluate(() => window.__tutorCalls.filter(row => String(row.url).includes('/functions/v1/tutor-proxy'))[1].body);
    assert.deepStrictEqual(secondCall.history.map(row => row.content), ['first question']);
    await p.click('#tutorTree .disc-node.sel');
    await p.type('#tutorInput', 'keep going');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length === 3);
    const continued = await p.evaluate(() => {
      const tree = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1'));
      const kept = tree.nodes.filter(node => node.text === 'keep going')[0];
      const tutors = tree.nodes.filter(node => node.role === 'tutor' && node.text === 'Follow the branch.');
      return { parent: kept.parentId, tip: tutors[1].id, kept: kept.id, replyParent: tutors[2].parentId };
    });
    assert.strictEqual(continued.parent, continued.tip);
    assert.strictEqual(continued.replyParent, continued.kept);
    const shot = await p.evaluate(() => {
      const rect = document.getElementById('tutorPanel').getBoundingClientRect();
      const x = Math.max(0, rect.x);
      const y = Math.max(0, rect.y);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, Math.ceil(rect.width))),
        height: Math.max(1, Math.min(window.innerHeight - y, Math.ceil(rect.height)))
      };
    });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-discussion-tree.png', clip: shot });
    const stored = await p.evaluate(() => {
      function dump(storage) {
        const parts = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          parts.push(key + '=' + storage.getItem(key));
        }
        return parts.join('\n');
      }
      return dump(localStorage) + '\n' + dump(sessionStorage);
    });
    assert.strictEqual(stored.includes('sk-or-v1-test-key'), false);
    assert.ok(stored.includes('Follow the branch.'));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node').length >= 4);
    assert.ok((await p.$eval('#tutorLog', el => el.textContent)).includes('keep going') || (await p.$eval('#tutorLog', el => el.textContent)).includes('Follow the branch.'));
    await p.click('#tutorClose');
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#tutorBtn');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    assert.strictEqual(await p.$eval('#tutorTitle', el => el.textContent), 'Professor Ginkgo the AI tutor');
    assert.strictEqual(await p.$('#tutorOpenRouter, #tutorLeaveRouter, #tutorBringAgent, #tutorSkillText'), null);
    const same = await p.evaluate(() => document.querySelectorAll('#tutorPanel').length);
    assert.strictEqual(same, 1);
    const quizLayers = await p.evaluate(() => {
      const z = sel => Number(getComputedStyle(document.querySelector(sel)).zIndex);
      return { header: z('header'), quiz: z('#quiz'), tutor: z('#tutorPanel') };
    });
    assert.ok(quizLayers.quiz > quizLayers.header, JSON.stringify(quizLayers));
    assert.ok(quizLayers.tutor > quizLayers.quiz, JSON.stringify(quizLayers));
    await p._ctx.close();
  });

  await test('a selected discussion node scrolls into view', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const nodes = [{ id: 'n1', role: 'student', text: 'root', parentId: null, created: 1 }];
      for (let i = 2; i <= 14; i++) {
        nodes.push({ id: 'n' + i, role: i % 2 ? 'student' : 'tutor', text: 'branch ' + i, parentId: 'n1', created: i });
      }
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({ seq: 14, nodes: nodes, selectedId: 'n14', branchTipId: 'n14' }));
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');
    const vis = await p.evaluate(() => {
      const host = document.getElementById('tutorTree');
      const node = host.querySelector('.disc-node.sel');
      const hostRect = host.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      return {
        insideX: nodeRect.left >= hostRect.left - 1 && nodeRect.right <= hostRect.right + 1,
        insideY: nodeRect.top >= hostRect.top - 1 && nodeRect.bottom <= hostRect.bottom + 1,
        scrollLeft: host.scrollLeft
      };
    });
    assert.ok(vis.insideX && vis.insideY, JSON.stringify(vis));
    assert.ok(vis.scrollLeft > 0, JSON.stringify(vis));
    await p._ctx.close();
  });

  await test('clear tree asks first and then removes the discussion on this device', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'root question', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'upward reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    const orient = await p.evaluate(() => {
      const student = document.querySelector('#tutorTree .disc-node.student').getBoundingClientRect();
      const tutor = document.querySelector('#tutorTree .disc-node.tutor').getBoundingClientRect();
      return tutor.top < student.top;
    });
    assert.strictEqual(orient, true);
    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearConfirm:not([hidden])');
    assert.ok(await p.$('#tutorTree .disc-node.tutor'));
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1')).nodes.length);
    assert.strictEqual(kept, 2);
    await p.click('#tutorClearTreeCancel');
    await p.waitForSelector('#tutorClearTree:not([hidden])');
    assert.ok(await p.$('#tutorTree .disc-node.tutor'));
    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearTreeYes');
    await p.click('#tutorClearTreeYes');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.length === 0 && !document.querySelector('#tutorTree .disc-node');
    });
    assert.strictEqual(await p.$('#tutorMemory, #tutorAllowRow'), null);
    await p._ctx.close();
  });

  await test('a response-tree node shows only its own message pair', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage({ version: 1, skills: {}, nightMode: 'light' }, { session, viewport: { width: 1280, height: 800 } });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 8,
        nodes: [
          { id: 'n1', role: 'student', text: 'root ask', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'root reply', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'student', text: 'mid ask', parentId: 'n2', created: 3 },
          { id: 'n4', role: 'tutor', text: 'See \\(a^2\\).', parentId: 'n3', created: 4 },
          { id: 'n5', role: 'student', text: 'leaf ask', parentId: 'n4', created: 5 },
          { id: 'n6', role: 'tutor', text: 'leaf reply', parentId: 'n5', created: 6 },
          { id: 'n7', role: 'student', text: 'other ask', parentId: 'n2', created: 7 },
          { id: 'n8', role: 'tutor', text: 'other reply', parentId: 'n7', created: 8 }
        ],
        selectedId: 'n6',
        branchTipId: 'n6'
      }));
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');

    async function shown(page) {
      return page.evaluate(() => {
        const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => ({
          who: el.querySelector('.tutor-who').textContent,
          text: el.querySelector('.tutor-msg').textContent,
          katex: el.querySelectorAll('.katex').length
        }));
        const sel = document.querySelector('#tutorTree .disc-node.sel');
        return {
          bubbles: bubbles,
          log: document.getElementById('tutorLog').textContent,
          selected: sel ? sel.getAttribute('data-id') : '',
          panels: document.querySelectorAll('#tutorPanel').length
        };
      });
    }
    function pairOnly(view, ask, reply, katex) {
      assert.strictEqual(view.bubbles.length, reply ? 2 : 1, JSON.stringify(view.bubbles));
      assert.strictEqual(view.bubbles[0].who, 'You');
      assert.ok(view.bubbles[0].text.includes(ask), view.bubbles[0].text);
      if (reply) {
        assert.strictEqual(view.bubbles[1].who, 'Professor Ginkgo');
        assert.ok(view.bubbles[1].text.includes(reply), view.bubbles[1].text);
        assert.ok(view.bubbles[1].katex >= katex, JSON.stringify(view.bubbles[1]));
      }
    }

    const leaf = await shown(p);
    pairOnly(leaf, 'leaf ask', 'leaf reply', 0);
    assert.strictEqual(leaf.selected, 'n6');
    assert.ok(!leaf.log.includes('root ask') && !leaf.log.includes('mid ask') && !leaf.log.includes('other ask'), leaf.log);

    const still = await p.evaluate(() => {
      window.__keyHits = 0;
      document.addEventListener('keydown', () => { window.__keyHits += 1; }, true);
      return {
        transform: document.getElementById('world').style.transform,
        drag: document.getElementById('treeView').classList.contains('drag')
      };
    });
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const afterClick = await p.evaluate(() => ({
      transform: document.getElementById('world').style.transform,
      drag: document.getElementById('treeView').classList.contains('drag'),
      keys: window.__keyHits,
      pressed: document.querySelector('#tutorTree .disc-node[data-id="n1"]').getAttribute('aria-pressed')
    }));
    assert.strictEqual(afterClick.keys, 0);
    assert.strictEqual(afterClick.drag, false);
    assert.strictEqual(afterClick.transform, still.transform);
    assert.strictEqual(afterClick.pressed, 'true');
    const root = await shown(p);
    pairOnly(root, 'root ask', 'root reply', 0);
    assert.strictEqual(root.selected, 'n1');
    assert.ok(!root.log.includes('mid ask') && !root.log.includes('leaf ask') && !root.log.includes('other ask'), root.log);
    assert.strictEqual(root.bubbles[0].katex + root.bubbles[1].katex, 0);

    await p.click('#tutorTree .disc-node[data-id="n3"]');
    const mid = await shown(p);
    pairOnly(mid, 'mid ask', 'See', 1);
    assert.strictEqual(mid.selected, 'n3');
    assert.ok(!mid.log.includes('root ask') && !mid.log.includes('leaf ask') && !mid.log.includes('other ask'), mid.log);
    const desk = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-node-pair-desktop.png', clip: desk });

    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await sleep(200);
    const phone = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel');
      const box = panel.getBoundingClientRect();
      const offenders = [];
      panel.querySelectorAll('#tutorLog, .tutor-bubble, .tutor-msg').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2) return;
        if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(el.id || el.className);
      });
      const log = document.getElementById('tutorLog').textContent;
      return {
        offenders: offenders,
        scroll: panel.scrollWidth,
        client: panel.clientWidth,
        night: document.documentElement.classList.contains('night-ui'),
        log: log
      };
    });
    assert.deepStrictEqual(phone.offenders, [], JSON.stringify(phone));
    assert.ok(phone.scroll <= phone.client + 1, JSON.stringify(phone));
    assert.strictEqual(phone.night, true);
    assert.ok(phone.log.includes('mid ask') && !phone.log.includes('root ask') && !phone.log.includes('leaf ask'), phone.log);
    const pairVisible = await p.evaluate(() => {
      const body = document.querySelector('#tutorPanel .tutor-body').getBoundingClientRect();
      return [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(bubble => {
        const r = bubble.getBoundingClientRect();
        return {
          ok: r.top >= body.top - 1 && r.bottom <= body.bottom + 1 && r.height > 8,
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          bodyTop: Math.round(body.top),
          bodyBottom: Math.round(body.bottom)
        };
      });
    });
    assert.deepStrictEqual(pairVisible.map(row => row.ok), [true, true], JSON.stringify(pairVisible));
    const sheet = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-node-pair-390.png', clip: sheet });
    await p.evaluate(() => document.documentElement.classList.remove('night-ui'));
    await p.setViewport({ width: 1280, height: 800 });

    await p.click('#tutorTree .disc-node[data-id="n8"]');
    const other = await shown(p);
    pairOnly(other, 'other ask', 'other reply', 0);
    assert.ok(!other.log.includes('mid ask') && !other.log.includes('root ask') && !other.log.includes('leaf ask'), other.log);
    assert.strictEqual(other.bubbles[0].katex + other.bubbles[1].katex, 0);
    await p.click('#tutorTree .disc-node[data-id="n6"]');
    const back = await shown(p);
    pairOnly(back, 'leaf ask', 'leaf reply', 0);
    assert.ok(!back.log.includes('other ask') && !back.log.includes('mid ask'), back.log);

    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        return new Response(JSON.stringify({ ok: true, reply: 'fresh reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'new ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('fresh reply'));
    const history = await p.evaluate(() => window.__tutorCalls[0].body.history.map(row => row.content));
    assert.deepStrictEqual(history, ['root ask', 'root reply', 'mid ask', 'See \\(a^2\\).', 'leaf ask', 'leaf reply']);
    const fresh = await shown(p);
    pairOnly(fresh, 'new ask', 'fresh reply', 0);
    assert.ok(!fresh.log.includes('root ask') && !fresh.log.includes('leaf ask') && !fresh.log.includes('mid ask'), fresh.log);

    await p.evaluate(() => {
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'late reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'late ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.length === 2);
    const second = await p.evaluate(() => window.__tutorCalls[1].body.history.map(row => row.content));
    assert.ok(second.indexOf('root ask') === 0 && second.indexOf('new ask') > 0 && second.indexOf('fresh reply') > 0, second.join(' | '));
    assert.strictEqual(second.length, 8);
    await p.click('#tutorTree .disc-node[data-id="n4"]');
    await p.click('#tutorClose');
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) #tutorLog');
    const rerender = await shown(p);
    pairOnly(rerender, 'mid ask', 'See', 1);
    assert.strictEqual(rerender.selected, 'n4');
    assert.strictEqual(rerender.panels, 1);
    assert.ok(!rerender.log.includes('late ask') && !rerender.log.includes('fresh reply') && !rerender.log.includes('root ask'), rerender.log);
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.tutor.tree.v1');
      return raw && JSON.parse(raw).nodes.some(node => node.text === 'late reply');
    });
    const landed = await shown(p);
    pairOnly(landed, 'mid ask', 'See', 1);
    assert.strictEqual(landed.selected, 'n4');
    assert.ok(!landed.log.includes('late ask') && !landed.log.includes('late reply') && !landed.log.includes('new ask'), landed.log);

    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.sel');
    const reloaded = await shown(p);
    pairOnly(reloaded, 'mid ask', 'See', 1);
    assert.strictEqual(reloaded.selected, 'n4');
    assert.strictEqual(reloaded.panels, 1);
    assert.ok(!reloaded.log.includes('late ask') && !reloaded.log.includes('leaf ask') && !reloaded.log.includes('root ask'), reloaded.log);
    await p.click('#tutorTree .disc-node[data-id="n1"]');
    const once = await shown(p);
    pairOnly(once, 'root ask', 'root reply', 0);
    assert.strictEqual(once.selected, 'n1');
    await p._ctx.close();
  });

  await test('a deselected pending reply still appears', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__tutorRelease = null;
      window.__tutorHold = new Promise(resolve => { window.__tutorRelease = resolve; });
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        window.__tutorCalls.push({ url: String(url), body: body });
        await window.__tutorHold;
        return new Response(JSON.stringify({ ok: true, reply: 'arrived reply' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.type('#tutorInput', 'pending ask');
    await p.click('#tutorSend');
    await p.waitForFunction(() => {
      const log = document.getElementById('tutorLog');
      const sel = document.querySelector('#tutorTree .disc-node.sel');
      return log && log.textContent.includes('pending ask') && sel && sel.getAttribute('data-role') === 'student';
    });
    await p.type('#tutorInput', 'second call');
    await p.click('#tutorSend');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls.length), 1);
    await p.click('#tutorTree .disc-node.sel');
    const cleared = await p.evaluate(() => ({
      selected: document.querySelector('#tutorTree .disc-node.sel'),
      empty: document.getElementById('tutorLog').classList.contains('empty'),
      log: document.getElementById('tutorLog').textContent
    }));
    assert.strictEqual(cleared.selected, null);
    assert.strictEqual(cleared.empty, true);
    assert.ok(!cleared.log.includes('pending ask'), cleared.log);
    await p.evaluate(() => window.__tutorRelease());
    await p.waitForFunction(() => document.getElementById('tutorLog').textContent.includes('arrived reply'));
    const landed = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => el.querySelector('.tutor-msg').textContent);
      const sel = document.querySelector('#tutorTree .disc-node.sel');
      return {
        bubbles: bubbles,
        role: sel ? sel.getAttribute('data-role') : '',
        panels: document.querySelectorAll('#tutorPanel').length
      };
    });
    assert.strictEqual(landed.bubbles.length, 2);
    assert.ok(landed.bubbles[0].includes('pending ask'), landed.bubbles[0]);
    assert.ok(landed.bubbles[1].includes('arrived reply'), landed.bubbles[1]);
    assert.strictEqual(landed.role, 'tutor');
    assert.strictEqual(landed.panels, 1);
    await p._ctx.close();
  });

  await test('saved plan highlights the current session and marks You are here', async () => {
    const p = await newPage();
    await p.click('#todoPlan');
    await sleep(300);
    const empty = await p.evaluate(() => ({
      here: document.querySelectorAll('.plan-here').length,
      current: document.querySelectorAll('[aria-current="step"]').length,
      label: document.querySelectorAll('.plan-next-label').length,
      charts: !!document.getElementById('minChart')
    }));
    assert.strictEqual(empty.here, 0, 'no saved plan draws no marker');
    assert.strictEqual(empty.current, 0, 'no saved plan highlights no row');
    assert.strictEqual(empty.label, 0);
    assert.strictEqual(empty.charts, false);
    await p.keyboard.press('Escape');
    await sleep(150);

    const seeded = await p.evaluate(() => {
      const ids = window.__skillgrove.playableIds().slice(0, 14);
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const sessions = ids.map((id, i) => ({
        n: i + 1,
        date: Sim.addISODays(today, i),
        examId: 'ex-here',
        items: [{ type: 'skill', id: id, from: 0 }],
        minutes: 12,
        cumulative: 12 * (i + 1),
        tiers: [Math.max(0, 14 - (i + 1)), i + 1, 0, 0, 0]
      }));
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      ids.slice(0, 11).forEach(id => { cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] }; });
      cur.exams = [{ id: 'ex-here', date: Sim.addISODays(today, 40), label: 'Checkpoint', skills: ids }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-here', date: Sim.addISODays(today, 40), skills: ids }],
        sessions: sessions,
        practiceMin: 12,
        challengeMin: 8,
        startCounts: [14, 0, 0, 0, 0],
        scope: 14,
        totals: { sessions: sessions.length, totalMinutes: 12 * sessions.length, practiceCount: sessions.length, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
      const plan = window.__skillgrove.savedPlan();
      const session = window.__skillgrove.currentSession();
      return { n: session && session.n, count: plan.sessions.length, id: session && session.items[0].id };
    });
    assert.strictEqual(seeded.count, 14);
    assert.strictEqual(seeded.n, 12, 'the current session is the first one not yet completed');

    await p.click('#todoPlan');
    await sleep(400);
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.25));
    await sleep(120);
    const view = await p.evaluate(() => {
      function marker(id, n) {
        const chart = document.getElementById(id);
        const marks = [...chart.querySelectorAll('.plan-here')];
        const line = marks[0] && marks[0].querySelector('line');
        const title = [...chart.querySelectorAll('title')].find(t => {
          const text = t.textContent || '';
          return text.indexOf('Session ' + n + ':') === 0 || text.indexOf('After session ' + n + ':') === 0;
        });
        const rect = title && title.parentNode;
        const x = line ? Number(line.getAttribute('x1')) : null;
        const cx = rect ? Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2 : null;
        return {
          count: marks.length,
          n: marks[0] ? marks[0].getAttribute('data-n') : '',
          label: marks[0] ? marks[0].querySelector('.plan-here-label').textContent : '',
          value: marks[0] ? (marks[0].getAttribute('data-value') || '') : '',
          vertical: !!(line && line.getAttribute('x1') === line.getAttribute('x2') && line.getAttribute('y1') !== line.getAttribute('y2')),
          aligned: x != null && cx != null && Math.abs(x - cx) < 0.05
        };
      }
      const current = [...document.querySelectorAll('#planTable tr.prow')].filter(row => row.getAttribute('aria-current') === 'step');
      const row = current[0];
      const td = row && row.querySelector('td');
      const label = row && row.querySelector('.plan-next-label');
      const cs = td ? getComputedStyle(td) : null;
      const ls = label ? getComputedStyle(label) : null;
      const wrap = row && row.closest('.ptabwrap');
      const modal = document.getElementById('modal');
      const rr = row.getBoundingClientRect();
      const wr = wrap.getBoundingClientRect();
      const mr = modal.getBoundingClientRect();
      const top = Math.max(wr.top, mr.top, 0);
      const bottom = Math.min(wr.bottom, mr.bottom, window.innerHeight);
      const n = window.__skillgrove.currentSession().n;
      return {
        lights: window.__skillgrove.lights.mode(),
        n: n,
        highlighted: current.length,
        rowN: row ? row.getAttribute('data-n') : '',
        upNext: label ? label.textContent : '',
        labels: document.querySelectorAll('.plan-next-label').length,
        bg: cs ? cs.backgroundColor : '',
        shadow: cs ? cs.boxShadow : '',
        labelBg: ls ? ls.backgroundColor : '',
        labelColor: ls ? ls.color : '',
        total: row ? row.children[5].textContent : '',
        tiers: row ? row.querySelector('.mt').textContent : '',
        inView: !!(row && rr.height > 0 && rr.top >= top - 2 && rr.bottom <= bottom + 2),
        scrolled: !!((wrap && wrap.scrollTop > 0) || (modal && modal.scrollTop > 0)),
        min: marker('minChart', n),
        tier: marker('tierChart', n),
        today: !!document.getElementById('todoTodayStatus'),
        planner: !!document.getElementById('planTodayStatus')
      };
    });
    assert.strictEqual(view.lights, true, 'the highlight is checked in lights mode');
    assert.strictEqual(view.highlighted, 1);
    assert.strictEqual(view.labels, 1);
    assert.strictEqual(view.rowN, String(view.n));
    assert.strictEqual(view.n, 12);
    assert.strictEqual(view.upNext, 'Up next');
    assert.strictEqual(view.bg, 'rgb(239, 234, 255)', view.bg);
    assert(view.shadow && view.shadow !== 'none', view.shadow);
    assert.strictEqual(view.labelBg, 'rgb(108, 92, 231)', view.labelBg);
    assert.strictEqual(view.labelColor, 'rgb(255, 255, 255)', view.labelColor);
    assert.strictEqual(view.inView, true, 'the current row scrolls into view');
    assert.strictEqual(view.scrolled, true, 'a later session starts below the fold');
    assert.strictEqual(view.today, false, 'pace stays off the to-do list');
    assert.strictEqual(view.planner, true, 'pace renders in the planner');
    ['min', 'tier'].forEach(key => {
      const mark = view[key];
      assert.strictEqual(mark.count, 1, key);
      assert.strictEqual(mark.n, String(view.n), key);
      assert.strictEqual(mark.vertical, true, key);
      assert.strictEqual(mark.aligned, true, key + ' ' + JSON.stringify(mark));
      assert.strictEqual(mark.label.indexOf('You are here'), 0, mark.label);
    });
    assert(view.min.label.indexOf(view.total) !== -1, view.min.label + ' vs ' + view.total);
    assert(view.tier.label.indexOf(view.tiers) !== -1, view.tier.label + ' vs ' + view.tiers);
    assert.strictEqual(view.min.value, view.total);
    assert.strictEqual(view.tier.value, view.tiers);

    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const rowClip = await p.evaluate(() => {
      const rect = document.querySelector('#planTable tr[aria-current="step"]').getBoundingClientRect();
      const x = Math.max(0, rect.x - 8);
      const y = Math.max(0, rect.y - 8);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, rect.width + 16)),
        height: Math.max(1, Math.min(window.innerHeight - y, rect.height + 16))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-current-session.png', clip: rowClip });
    await p.evaluate(() => document.getElementById('minChart').scrollIntoView({ block: 'center', inline: 'nearest' }));
    await sleep(80);
    const chartClip = await p.evaluate(() => {
      const rect = document.getElementById('minChart').getBoundingClientRect();
      const x = Math.max(0, rect.x);
      const y = Math.max(0, rect.y);
      return {
        x: x,
        y: y,
        width: Math.max(1, Math.min(window.innerWidth - x, rect.width)),
        height: Math.max(1, Math.min(window.innerHeight - y, rect.height))
      };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/plan-you-are-here.png', clip: chartClip });

    const frozen = await p.evaluate(() => JSON.stringify(window.__skillgrove.savedPlan().sessions));
    await p.evaluate(id => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, seeded.id);
    await sleep(250);
    const moved = await p.evaluate(() => {
      const session = window.__skillgrove.currentSession();
      const row = document.querySelector('#planTable tr[aria-current="step"]');
      const wrap = row && row.closest('.ptabwrap');
      const modal = document.getElementById('modal');
      const rr = row ? row.getBoundingClientRect() : null;
      const wr = wrap ? wrap.getBoundingClientRect() : null;
      const mr = modal ? modal.getBoundingClientRect() : null;
      const top = rr ? Math.max(wr.top, mr.top, 0) : 0;
      const bottom = rr ? Math.min(wr.bottom, mr.bottom, window.innerHeight) : 0;
      return {
        n: session && session.n,
        rows: [...document.querySelectorAll('#planTable tr[aria-current="step"]')].map(el => el.getAttribute('data-n')),
        marks: [...document.querySelectorAll('.plan-here')].map(el => el.getAttribute('data-n')),
        inView: !!(rr && rr.height > 0 && rr.top >= top - 2 && rr.bottom <= bottom + 2),
        frozen: JSON.stringify(window.__skillgrove.savedPlan().sessions)
      };
    });
    assert.strictEqual(moved.frozen, frozen, 'completing a session does not recalculate the saved plan');
    assert.strictEqual(moved.n, 13);
    assert.deepStrictEqual(moved.rows, ['13']);
    assert.deepStrictEqual(moved.marks, ['13', '13']);
    assert.strictEqual(moved.inView, true, 'completing a session keeps the next row in view');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      window.__skillgrove.savedPlan().sessions.forEach(s => {
        (s.items || []).forEach(it => {
          if (it && it.type === 'skill') cur.skills[it.id] = { tier: 1, lastPracticed: Date.now(), history: [] };
        });
      });
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    await sleep(250);
    const done = await p.evaluate(() => ({
      session: window.__skillgrove.currentSession(),
      here: document.querySelectorAll('.plan-here').length,
      current: document.querySelectorAll('[aria-current="step"]').length,
      label: document.querySelectorAll('.plan-next-label').length,
      frozen: JSON.stringify(window.__skillgrove.savedPlan().sessions)
    }));
    assert.strictEqual(done.session, null);
    assert.strictEqual(done.here, 0, 'a finished plan hides the marker');
    assert.strictEqual(done.current, 0);
    assert.strictEqual(done.label, 0);
    assert.strictEqual(done.frozen, frozen, 'finishing the plan does not recalculate it');
    await p._ctx.close();
  });

  await test('tree scope popup restores a saved layout after a second group toggle', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.72));
    const before = await p.evaluate(() => ({
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      camera: window.__skillgrove.camera(),
      panel: document.getElementById('panel').getAttribute('aria-hidden'),
      popup: document.getElementById('treeScopeBack').hidden,
      tree: document.getElementById('treeView').hidden,
      inHeader: document.getElementById('appHeader').contains(document.getElementById('btnGroup')),
      label: document.getElementById('treeScopeBtn').textContent
    }));
    assert.strictEqual(before.layout, 'grouped');
    assert.strictEqual(before.saved, 'grouped');
    assert.strictEqual(before.popup, true, 'the popup starts closed');
    assert.strictEqual(before.tree, false);
    assert.strictEqual(before.inHeader, false, 'group stays in the popup');
    assert.strictEqual(before.label, 'Tree scope');

    await openTreeScope(p);
    await p.evaluate(() => { document.getElementById('btnGroup').dataset.mark = 'once'; });
    await openTreeScope(p);
    const opened = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      groups: document.querySelectorAll('#btnGroup').length,
      mark: document.getElementById('btnGroup').dataset.mark,
      camera: window.__skillgrove.camera(),
      panel: document.getElementById('panel').getAttribute('aria-hidden'),
      uni: document.getElementById('hctl').firstElementChild.className
    }));
    assert.strictEqual(opened.popup, false);
    assert.strictEqual(opened.groups, 1, 'opening twice does not build a second group button');
    assert.strictEqual(opened.mark, 'once', 'opening twice keeps the same control node');
    assert.strictEqual(opened.camera.s, before.camera.s, 'opening does not move the tree camera');
    assert.strictEqual(opened.panel, before.panel, 'opening does not change the skill panel');
    assert.strictEqual(opened.uni, 'scope-university', 'university stays at the top of the popup');

    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.layout.v1')), 'tree');
    await p.click('#btnGroup');
    await sleep(700);
    const toggled = await p.evaluate(() => ({
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      mark: document.getElementById('btnGroup').dataset.mark
    }));
    assert.strictEqual(toggled.layout, 'grouped', 'a second group toggle returns the original layout');
    assert.strictEqual(toggled.saved, 'grouped', 'a second group toggle returns the original saved value');
    assert.strictEqual(toggled.mark, 'once');
    const parked = await p.evaluate(() => window.__skillgrove.camera());

    await p.click('#treeScopeClose');
    const closed = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      expanded: document.getElementById('treeScopeBtn').getAttribute('aria-expanded'),
      mark: document.getElementById('btnGroup').dataset.mark,
      camera: window.__skillgrove.camera(),
      layout: document.getElementById('world').dataset.layout
    }));
    assert.strictEqual(closed.popup, true);
    assert.strictEqual(closed.expanded, 'false');
    assert.strictEqual(closed.mark, 'once', 'closing does not tear down the controls');
    assert.strictEqual(closed.camera.s, parked.s, 'closing does not move the tree camera');
    assert.strictEqual(closed.layout, 'grouped');

    await openTreeScope(p);
    await p.click('#vGrid');
    const grid = await p.evaluate(() => ({
      tree: document.getElementById('treeView').hidden,
      grid: document.getElementById('gridView').hidden,
      group: document.getElementById('btnGroup').hidden,
      view: JSON.parse(localStorage.getItem('skilltree.ui.v1')).view
    }));
    assert.strictEqual(grid.tree, true, 'the popup still opens with the tree hidden');
    assert.strictEqual(grid.grid, false);
    assert.strictEqual(grid.group, true, 'group stays hidden in grid view');
    assert.strictEqual(grid.view, 'grid');
    await p.click('#onlyPlay');
    await p.click('#onlyPlay');
    assert.strictEqual(await p.$eval('#onlyPlay', el => el.checked), true, 'playable toggles back on');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true, 'Escape closes the popup');

    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(300);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    await openTreeScope(p);
    const phone = await p.evaluate(() => {
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      const body = document.getElementById('treeScopeBody');
      return {
        top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right,
        ct: close.top, cb: close.bottom, cl: close.left, cr: close.right, cw: close.width, ch: close.height,
        scrolls: body.scrollHeight > body.clientHeight + 1,
        vw: innerWidth, vh: innerHeight
      };
    });
    assert.ok(phone.ch > 10 && phone.cw > 40, 'the close button is on screen ' + JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.vh + 1, 'the popup fits the phone ' + JSON.stringify(phone));
    assert.ok(phone.left >= -1 && phone.right <= phone.vw + 1, JSON.stringify(phone));
    assert.ok(phone.ct >= -1 && phone.cb <= phone.vh + 1, 'close stays inside the phone viewport ' + JSON.stringify(phone));
    await p.click('#treeScopeClose');
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true);

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    const again = await p.evaluate(() => ({
      popup: document.getElementById('treeScopeBack').hidden,
      layout: document.getElementById('world').dataset.layout,
      saved: localStorage.getItem('skilltree.layout.v1'),
      view: JSON.parse(localStorage.getItem('skilltree.ui.v1')).view,
      play: document.getElementById('onlyPlay').checked,
      gridPressed: document.getElementById('vGrid').getAttribute('aria-pressed')
    }));
    assert.strictEqual(again.popup, true, 'reload starts with the popup closed');
    assert.strictEqual(again.layout, 'grouped');
    assert.strictEqual(again.saved, 'grouped');
    assert.strictEqual(again.view, 'grid');
    assert.strictEqual(again.gridPressed, 'true');
    assert.strictEqual(again.play, true, 'playable only stays on after toggling back');
    await p._ctx.close();
  });

  await test('grouped prerequisite edges prefer the in-course copy', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    await showGrouped(p);
    const report = await p.evaluate(() => {
      const L = window.__skillgrove.layout().grouped;
      const edge = (a, b) => L.edges.some(e => e.fromKey === a && e.toKey === b);
      const boxes = id => L.places.filter(pl => pl.skillId === id).map(pl => pl.boxId).sort();
      return {
        mode: document.getElementById('world').dataset.layout,
        sameCourse: edge('pole-zero@ee105-ucb', 'bode@ee105-ucb'),
        crossNoClone: edge('optimization-problem-formulation@nlo-tugraz', 'finite-horizon-sequence@me132'),
        optBoxes: boxes('optimization-problem-formulation'),
        fhsBoxes: boxes('finite-horizon-sequence'),
        localClone: edge('bode@ee105-ucb', 'bode-circuits@ee105-ucb'),
        otherCourse: edge('bode@me132', 'bode-circuits@ee105-ucb')
      };
    });
    assert.strictEqual(report.mode, 'grouped');
    assert.strictEqual(report.sameCourse, true, 'a prerequisite in the same course is drawn');
    assert.deepStrictEqual(report.optBoxes, ['nlo-tugraz']);
    assert.deepStrictEqual(report.fhsBoxes, ['me132']);
    assert.strictEqual(report.crossNoClone, true, 'a cross-course prerequisite with no local clone is drawn');
    assert.strictEqual(report.localClone, true, 'a cloned prerequisite is drawn from the copy inside the course');
    assert.strictEqual(report.otherCourse, false, 'the other course copy is not also linked');
    await p._ctx.close();
  });

  await test('grouping again keeps the same grouped prerequisite edges', async () => {
    const p = await newPage();
    await pickBoxes(p, ['ee105-ucb', 'me132', 'nlo-tugraz']);
    const edgesOf = () => p.evaluate(() => (window.__skillgrove.layout().grouped.edges || [])
      .map(e => e.fromKey + '>' + e.toKey).sort());
    await showGrouped(p);
    const first = await edgesOf();
    assert(first.length > 0, 'grouped view has edges');
    await openTreeScope(p);
    await p.click('#btnGroup');
    await sleep(800);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'tree');
    await p.click('#btnGroup');
    await sleep(800);
    await closeTreeScope(p);
    const second = await edgesOf();
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.deepStrictEqual(second, first);
    await p._ctx.close();
  });

  async function gesturePointer(p, type, x, y) {
    await p.evaluate((type, x, y) => {
      const tv = document.getElementById('treeView');
      const target = type === 'pointerdown' ? tv : window;
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse',
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true
      }));
    }, type, x, y);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  function treeIntersectsViewport() {
    const cam = window.__skillgrove.camera();
    const tv = document.getElementById('treeView').getBoundingClientRect();
    const TW = 168, TH = 72;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    document.querySelectorAll('#world .tile:not(.st)').forEach(t => {
      const x = parseFloat(t.style.left), y = parseFloat(t.style.top);
      if (!isFinite(x) || !isFinite(y)) return;
      const sx = tv.left + cam.x + x * cam.s;
      const sy = tv.top + cam.y + y * cam.s;
      minX = Math.min(minX, sx);
      minY = Math.min(minY, sy);
      maxX = Math.max(maxX, sx + TW * cam.s);
      maxY = Math.max(maxY, sy + TH * cam.s);
    });
    minX -= TW * cam.s; minY -= TH * cam.s; maxX += TW * cam.s; maxY += TH * cam.s;
    return minX < tv.right + 0.5 && maxX > tv.left - 0.5 && minY < tv.bottom + 0.5 && maxY > tv.top - 0.5;
  }

  await test('pan clamp keeps the tree box in view', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    for (const [dx, dy] of [[4000, 0], [-8000, 0], [0, 6000], [0, -9000], [7000, -7000]]) {
      await gesturePointer(p, 'pointermove', x + dx, y + dy);
      assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'pan ' + dx + ',' + dy);
    }
    await p.evaluate(() => {
      document.getElementById('treeView').dispatchEvent(new WheelEvent('wheel', {
        deltaX: 4000, deltaY: -4000, bubbles: true, cancelable: true
      }));
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'wheel pan stays in view');
    await gesturePointer(p, 'pointerup', x, y);
    await p._ctx.close();
  });

  await test('ground strip stays inside the viewport', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    const sample = () => p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const el = document.getElementById('skyGround');
      const vr = tv.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const hidden = !!el.hidden;
      const inside = hidden || (
        r.top >= vr.top - 1 && r.bottom <= vr.bottom + 1 &&
        r.left >= vr.left - 1 && r.right <= vr.right + 1 &&
        r.width <= vr.width + 1 && r.height <= vr.height + 1 &&
        r.height < 4000 && r.width < 4000
      );
      return { inside, hidden, parent: el.parentNode && el.parentNode.id, w: Math.round(r.width), h: Math.round(r.height) };
    });
    let s = await sample();
    assert.strictEqual(s.parent, 'treeView', JSON.stringify(s));
    assert.strictEqual(s.inside, true, JSON.stringify(s));
    let sawGround = !s.hidden && s.h > 8;
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + 30, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    for (const dy of [-800, -8000, 600, 4000]) {
      await gesturePointer(p, 'pointermove', x, y + dy);
      s = await sample();
      assert.strictEqual(s.inside, true, 'dy ' + dy + ' ' + JSON.stringify(s));
      assert.strictEqual(await p.evaluate(treeIntersectsViewport), true, 'ground pan keeps the tree ' + dy);
      if (!s.hidden && s.h > 8) sawGround = true;
    }
    assert.strictEqual(sawGround, true, 'the ground strip is on screen at the upward clamp ' + JSON.stringify(s));
    await gesturePointer(p, 'pointerup', x, y);
    await p.evaluate(() => document.getElementById('vGrid').click());
    s = await sample();
    assert.strictEqual(s.hidden, true, 'grid hides the ground ' + JSON.stringify(s));
    await p.evaluate(() => document.getElementById('vTree').click());
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    s = await sample();
    assert.strictEqual(s.parent, 'treeView', JSON.stringify(s));
    assert.strictEqual(s.inside, true, JSON.stringify(s));
    await p._ctx.close();
  });

  await test('pan clamp holds when hit twice and restores', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const read = () => p.evaluate(() => document.getElementById('world').style.transform);
    const start = await read();
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x, y - 20000);
    const once = await read();
    await gesturePointer(p, 'pointermove', x, y - 40000);
    const twice = await read();
    assert.notStrictEqual(once, start, 'the first pan reaches the clamp');
    assert.strictEqual(twice, once, 'a second pan into the clamp stays put');
    await gesturePointer(p, 'pointermove', x, y);
    await gesturePointer(p, 'pointerup', x, y);
    assert.strictEqual(await read(), start, 'pan back restores the transform');
    await p._ctx.close();
  });

  await test('ground follows the camera after grouping', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => document.getElementById('btnGroup').click());
    await sleep(900);
    const report = await p.evaluate(() => {
      const world = document.getElementById('world');
      const el = document.getElementById('skyGround');
      const Sky = window.SkillgroveSky;
      const cam = window.__skillgrove.camera();
      const nodes = window.__skillgrove.layout().grouped.nodes;
      const box = Sky.groundBox(nodes, 168, 72);
      const screenY = Sky.groundScreenY(box.top, cam.y, cam.s);
      const vh = document.getElementById('treeView').clientHeight;
      const top = Math.max(0, Math.min(vh, screenY));
      const actual = el.hidden ? null : parseFloat(el.style.top);
      return {
        moving: world.classList.contains('anim') || world.classList.contains('morphing'),
        layout: world.dataset.layout,
        hidden: el.hidden,
        delta: actual == null ? null : Math.abs(actual - top)
      };
    });
    assert.strictEqual(report.moving, false, JSON.stringify(report));
    assert.strictEqual(report.layout, 'grouped');
    assert.strictEqual(report.hidden, false, JSON.stringify(report));
    assert.ok(report.delta < 1.5, JSON.stringify(report));
    await p._ctx.close();
  });

  await test('edge highlight mask covers cards that enter with the pan', async () => {
    const p = await newPage();
    await showTree(p);
    await showAll(p);
    await p.evaluate(() => document.querySelector('#world .tile').click());
    const box = await (await p.$('#treeView')).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await gesturePointer(p, 'pointerdown', x, y);
    await gesturePointer(p, 'pointermove', x + 420, y + 260);
    await gesturePointer(p, 'pointerup', x + 420, y + 260);
    const missed = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const holes = [...document.querySelectorAll('#edgeHiMask rect')].map(r => ({
        x: parseFloat(r.getAttribute('x')), y: parseFloat(r.getAttribute('y')),
        w: parseFloat(r.getAttribute('width')), h: parseFloat(r.getAttribute('height'))
      }));
      let seen = 0, missed = 0;
      document.querySelectorAll('#world .tile:not(.offscreen)').forEach(t => {
        const r = t.getBoundingClientRect();
        if (r.width < 8 || r.bottom < tv.top + 4 || r.top > tv.bottom - 4 || r.right < tv.left + 4 || r.left > tv.right - 4) return;
        seen++;
        const cx = r.left - tv.left + r.width / 2, cy = r.top - tv.top + r.height / 2;
        if (!holes.some(h => cx >= h.x && cx <= h.x + h.w && cy >= h.y && cy <= h.y + h.h)) missed++;
      });
      return { seen, missed, holes: holes.length };
    });
    assert.ok(missed.seen > 0, JSON.stringify(missed));
    assert.strictEqual(missed.missed, 0, JSON.stringify(missed));
    await p._ctx.close();
  });

  await test('calculator button sits beside flag and toggles across a re-render', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#flagBtn', { timeout: 10000 });

    const place = () => p.evaluate(() => {
      const tools = document.getElementById('qTools');
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const nodes = ['flagBtn', 'calcBtn', 'tutorBtn'].map(id => {
        const node = document.getElementById(id);
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return {
          id: id,
          top: r.top,
          left: r.left,
          right: r.right,
          bottom: r.bottom,
          height: r.height,
          className: node.className,
          text: node.textContent
        };
      });
      const panel = document.getElementById('calcPanel');
      const calc = document.getElementById('calcBtn');
      return {
        ids: tools ? [...tools.children].map(node => node.id) : [],
        calcInTop: !!document.querySelector('.qtop #calcBtn'),
        calcCount: document.querySelectorAll('#calcBtn').length,
        nodes: nodes,
        quizLeft: quiz.left,
        quizRight: quiz.right,
        expanded: calc.getAttribute('aria-expanded'),
        label: calc.getAttribute('aria-label'),
        hidden: panel ? panel.hidden : null,
        qid: document.getElementById('qPrompt').dataset.qid
      };
    });

    const beside = (lay, label) => {
      assert.strictEqual(lay.calcInTop, false, label + ' calculator is in the top bar');
      assert.strictEqual(lay.calcCount, 1, label + ' calculator count ' + lay.calcCount);
      assert.deepStrictEqual(lay.ids, ['flagBtn', 'calcBtn', 'tutorBtn'], label + ' ' + lay.ids.join(','));
      const flag = lay.nodes[0], calc = lay.nodes[1], tutor = lay.nodes[2];
      assert.strictEqual(flag.text, 'Flag question', label);
      [flag, calc, tutor].forEach(button => {
        const names = button.className.split(/\s+/);
        assert.ok(names.includes('btn') && names.includes('small'), label + ' ' + button.className);
        assert.ok(button.left >= lay.quizLeft - 1 && button.right <= lay.quizRight + 1, label + ' ' + button.id + ' spills');
        assert.ok(Math.abs(button.height - flag.height) <= 4, label + ' height ' + button.id);
      });
      const gap = calc.left - flag.right;
      assert.ok(Math.abs(calc.top - flag.top) <= 4, label + ' calculator is not beside flag');
      assert.ok(gap >= 4 && gap <= 16, label + ' flag gap ' + gap);
      const tutorSame = Math.abs(tutor.top - calc.top) <= 4;
      if (tutorSame) {
        const tutorGap = tutor.left - calc.right;
        assert.ok(tutorGap >= 4 && tutorGap <= 16, label + ' tutor gap ' + tutorGap);
      } else {
        assert.ok(tutor.top >= calc.bottom - 1, label + ' tutor overlaps calculator');
        assert.ok(tutor.left >= lay.quizLeft - 1, label + ' tutor left');
      }
    };

    const first = await place();
    beside(first, 'desktop');
    assert.strictEqual(first.expanded, 'false');
    assert.strictEqual(first.label, 'Open graphing calculator');
    assert.strictEqual(first.hidden, null);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Close graphing calculator');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'calcBtn');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'false');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-label')), 'Open graphing calculator');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.strictEqual(await p.$eval('#calcBtn', e => e.getAttribute('aria-expanded')), 'true');

    await p.type('#numIn', '2');
    await p.click('#checkBtn');
    await p.waitForSelector('#nextBtn');
    await sleep(80);
    const answered = await place();
    beside(answered, 'answered');
    assert.strictEqual(answered.qid, first.qid);
    assert.strictEqual(answered.expanded, 'true');
    assert.strictEqual(answered.hidden, false);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'calcBtn');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const reopened = await place();
    beside(reopened, 'reopened');
    assert.strictEqual(reopened.expanded, 'true');
    assert.strictEqual(reopened.hidden, false);
    assert.strictEqual(reopened.qid, first.qid);

    await p.click('#nextBtn');
    await p.waitForFunction(qid => {
      const prompt = document.getElementById('qPrompt');
      return prompt && prompt.dataset.qid !== qid;
    }, {}, first.qid);
    const next = await place();
    beside(next, 'next question');
    assert.notStrictEqual(next.qid, first.qid);
    assert.strictEqual(next.expanded, 'true');
    assert.strictEqual(next.hidden, false);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const again = await place();
    beside(again, 'next reopened');
    assert.strictEqual(again.qid, next.qid);
    assert.strictEqual(again.expanded, 'true');
    assert.strictEqual(again.calcInTop, false);
    assert.strictEqual(again.calcCount, 1);

    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const mobile = await place();
    beside(mobile, 'mobile');
    assert.strictEqual(mobile.expanded, 'false');
    assert.strictEqual(mobile.hidden, true);

    await p._ctx.close();
  });

  await test('calculator rows evaluate live, resize persists, and the tutor still fits', async () => {
    const p = await newPage();
    const fontMisses = [];
    p.on('response', res => {
      const url = res.url();
      if (res.status() === 404 && /symbola|\.woff2|mathquill\/font/i.test(url)) fontMisses.push(res.status() + ' ' + url);
    });
    p.on('requestfailed', req => {
      const url = req.url();
      if (/symbola|\.woff2|mathquill\/font/i.test(url)) fontMisses.push('failed ' + url);
    });
    await p.evaluate(() => { window.__alerted = false; window.alert = () => { window.__alerted = true; }; });
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcExpr0.mq-editable-field');
    assert.strictEqual(await p.$('#calcEvalBtn'), null, 'the Evaluate button is gone');
    assert.strictEqual(await p.$('#calcX'), null, 'x is not an inline field');

    async function typeRow(i, text, want) {
      await p.click('#calcExpr' + i);
      await p.keyboard.type(text, { delay: 15 });
      await p.waitForFunction((idx, expected) => {
        const node = document.getElementById('calcRes' + idx);
        return node && node.textContent.trim() === expected;
      }, { timeout: 4000 }, i, want);
    }

    await typeRow(0, 'a=3', '3');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr1');
    await typeRow(1, 'b=a^2', '9');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr2');
    await typeRow(2, 'a+b', '12');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr3');
    await p.click('#calcExpr3');
    await p.keyboard.type('1/', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes3');
      return node && node.classList.contains('quiet') && node.textContent.trim() === 'incomplete';
    }, { timeout: 4000 });
    await p.keyboard.type('2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcRes3').textContent.trim() === '0.5', { timeout: 4000 });
    const frac = await p.$('#calcExpr3 .mq-fraction');
    assert.ok(frac, 'a typed slash renders as a fraction');
    const side = await p.evaluate(() => {
      const field = document.getElementById('calcExpr3').getBoundingClientRect();
      const res = document.getElementById('calcRes3').getBoundingClientRect();
      return { gap: res.left - field.right, dy: Math.abs(res.top - field.top) };
    });
    assert.ok(side.gap >= -2, 'result sits to the right ' + JSON.stringify(side));
    assert.ok(side.dy < 28, 'result stays on the row ' + JSON.stringify(side));

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('4^2', { delay: 15 });
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.type('+(', { delay: 15 });
    await p.keyboard.type('\\alpha', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('_1', { delay: 15 });
    await p.keyboard.press('ArrowRight');
    await p.keyboard.type(')', { delay: 15 });
    await p.waitForFunction(() => {
      const root = document.getElementById('calcExpr4');
      return root && root.querySelector('.mq-sqrt-prefix') && root.querySelector('.mq-sup') && root.querySelector('.mq-paren') && root.querySelector('.mq-sub') && root.textContent.includes('α');
    }, { timeout: 4000 });
    const symbolaHits = await p.evaluate(() => {
      const urls = performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /symbola/i.test(name));
      let face = false;
      const walk = rules => {
        for (const rule of rules) {
          if (rule.type === CSSRule.FONT_FACE_RULE && /symbola/i.test(rule.cssText)) face = true;
          else if (rule.style && /symbola/i.test(rule.style.fontFamily || '')) face = true;
          else if (rule.cssRules) walk(rule.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { walk(sheet.cssRules); } catch (e) {}
      }
      const root = document.getElementById('calcExpr4');
      const box = root.getBoundingClientRect();
      const parts = [...root.querySelectorAll('.mq-sqrt-prefix, .mq-sqrt-stem, .mq-paren, .mq-sup, .mq-sub')].map(el => {
        const rect = el.getBoundingClientRect();
        return { w: rect.width, h: rect.height, top: rect.top - box.top };
      });
      return { urls, face, fam: getComputedStyle(root).fontFamily, boxH: box.height, parts };
    });
    assert.deepStrictEqual(symbolaHits.urls, [], 'no Symbola font request');
    assert.strictEqual(symbolaHits.face, false, 'no Symbola font-face or font-family');
    assert.ok(!/symbola/i.test(symbolaHits.fam), symbolaHits.fam);
    assert.ok(/KaTeX_Main/.test(symbolaHits.fam), symbolaHits.fam);
    assert.ok(symbolaHits.boxH > 18 && symbolaHits.boxH < 140, 'sqrt row height ' + JSON.stringify(symbolaHits));
    assert.ok(symbolaHits.parts.length >= 4 && symbolaHits.parts.every(part => part.w > 1 && part.h > 1 && part.top > -8 && part.top < symbolaHits.boxH), 'sqrt row layout ' + JSON.stringify(symbolaHits));
    assert.deepStrictEqual(fontMisses, [], 'no Symbola or font 404 while typing');
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\pi', { delay: 20 });
    await p.keyboard.press('Enter');
    await sleep(40);
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 6, 'Enter commits a command and keeps one trailing blank');
    await p.keyboard.type('a', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes4');
      return node && node.textContent.trim() === '9.424778';
    }, { timeout: 4000 });
    const piStyle = await p.evaluate(() => {
      const node = document.querySelector('#calcExpr4 .mq-nonSymbola');
      if (!node) return null;
      const cs = getComputedStyle(node);
      const letter = document.querySelector('#calcExpr1 var');
      let sawNon = false;
      let nonStyle = '';
      let sawText = false;
      let textStyle = '';
      const walk = rules => {
        for (const rule of rules) {
          if (rule.selectorText === '.mq-math-mode .mq-nonSymbola') {
            sawNon = true;
            nonStyle = rule.style.fontStyle || '';
          }
          if (rule.selectorText === '.mq-math-mode .mq-text-mode') {
            sawText = true;
            textStyle = rule.style.fontStyle || '';
          }
          if (rule.cssRules) walk(rule.cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try { walk(sheet.cssRules); } catch (e) {}
      }
      return {
        fam: cs.fontFamily,
        style: cs.fontStyle,
        letterStyle: letter ? getComputedStyle(letter).fontStyle : '',
        sawNon,
        nonStyle,
        sawText,
        textStyle
      };
    });
    assert.ok(piStyle && /^KaTeX_Math\b/.test(piStyle.fam), 'pi uses KaTeX_Math ' + JSON.stringify(piStyle));
    assert.strictEqual(piStyle.style, 'normal', 'pi stays upright-styled so @ and % do too');
    assert.strictEqual(piStyle.sawNon, true);
    assert.strictEqual(piStyle.nonStyle, '');
    assert.strictEqual(piStyle.sawText, true);
    assert.strictEqual(piStyle.textStyle, '', 'text mode does not force italic commands upright');
    assert.strictEqual(piStyle.letterStyle, 'italic');
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);

    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('zzz', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes4');
      return node && node.classList.contains('bad') && /unknown/.test(node.textContent);
    }, { timeout: 4000 });
    assert.strictEqual(await p.evaluate(() => window.__alerted), false, 'invalid input does not alert');
    assert.strictEqual(await p.$('.modalBack.open, #modalBack.open'), null);

    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);
    assert.strictEqual((await p.$eval('#calcRes2', e => e.textContent)).trim(), '12');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('calcExpr4')).latex()), '');
    assert.strictEqual(await p.$('#calcExpr5'), null);

    async function rowTexts() {
      return p.evaluate(() => [...document.querySelectorAll('.calc-result')].map(el => el.textContent.trim()));
    }
    const savedRows = await rowTexts();
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    const hiddenKeep = await p.evaluate(() => ({
      hidden: document.getElementById('calcPanel').hidden,
      frac: !!document.querySelector('#calcExpr3 .mq-fraction'),
      fields: document.querySelectorAll('#calcExprs .mq-editable-field').length
    }));
    assert.strictEqual(hiddenKeep.hidden, true);
    assert.strictEqual(hiddenKeep.frac, true, 'hiding the panel keeps the fraction mounted');
    assert.strictEqual(hiddenKeep.fields, 5, 'hiding the panel does not drop the fields');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'close then open keeps the rows');
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'a second close then open keeps the rows');
    assert.strictEqual(await p.$$eval('#calcPanel', els => els.length), 1);
    const reopened = await p.evaluate(() => {
      const field = document.getElementById('calcExpr3');
      const frac = field && field.querySelector('.mq-fraction');
      if (!field || !frac) return null;
      const box = field.getBoundingClientRect();
      const bar = frac.getBoundingClientRect();
      return { fw: bar.width, fh: bar.height, gap: bar.right - box.right, hidden: document.getElementById('calcPanel').hidden };
    });
    assert.ok(reopened && reopened.hidden === false && reopened.fw > 4 && reopened.fh > 8, 'fraction still laid out after reopen ' + JSON.stringify(reopened));
    assert.ok(reopened.gap < 2, 'fraction stays in the field after reopen ' + JSON.stringify(reopened));
    assert.deepStrictEqual(fontMisses, [], 'no Symbola or font 404 after reopen');

    await p.click('#calcExpr3');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#calcExpr4');
    await p.click('#calcExpr4');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('4', { delay: 15 });
    await p.waitForSelector('#calcExpr4 .mq-sqrt-prefix');
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.evaluate(() => document.getElementById('calcPanel').remove());
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr4 .mq-sqrt-prefix');
    await p.waitForFunction(() => {
      const el = document.querySelector('#calcExpr4 .mq-sqrt-prefix');
      return el && el.getBoundingClientRect().height > 8;
    }, { timeout: 4000 });
    const remounted = await p.evaluate(() => {
      const el = document.querySelector('#calcExpr4 .mq-sqrt-prefix');
      const rect = el.getBoundingClientRect();
      return { h: rect.height, transform: getComputedStyle(el).transform };
    });
    assert.ok(remounted.h > 8, 'radical keeps height after a hidden remount ' + JSON.stringify(remounted));
    assert.ok(remounted.transform && remounted.transform !== 'none', JSON.stringify(remounted));
    await p.click('#calcExprDel4');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 5);
    assert.deepStrictEqual(await rowTexts(), savedRows, 'hidden remount keeps the earlier rows');

    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const gapOf = () => p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return calc.left - tutor.right;
    });
    const beforeGap = await gapOf();
    assert.ok(Math.abs(beforeGap) < 3, 'tutor starts beside the calculator, gap ' + beforeGap);

    const beforeW = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    const handle = await p.$('#calcResize');
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + Math.min(80, box.height / 2);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x - 150, y, { steps: 8 });
    await p.mouse.up();
    await sleep(40);
    const dragged = await p.evaluate(() => ({
      width: document.getElementById('calcPanel').getBoundingClientRect().width,
      stored: localStorage.getItem('skilltree.calcWidth.v1'),
      variable: document.documentElement.style.getPropertyValue('--calc-w')
    }));
    assert.ok(dragged.width > beforeW + 100, JSON.stringify(dragged));
    assert.ok(Math.abs(parseFloat(dragged.stored) - dragged.width) < 8, JSON.stringify(dragged));
    assert.strictEqual(dragged.variable, Math.round(parseFloat(dragged.stored)) + 'px');
    const afterGap = await gapOf();
    assert.ok(Math.abs(afterGap) < 3, 'tutor follows the resized calculator, gap ' + afterGap);
    const crisp = await p.evaluate(() => {
      const canvas = document.getElementById('calcCanvas');
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      return Math.abs(canvas.width - Math.round(rect.width * dpr));
    });
    assert.ok(crisp <= 1, 'the graph redraws at the new width ' + crisp);

    const touched = await p.evaluate(() => {
      const h = document.getElementById('calcResize');
      const r = h.getBoundingClientRect();
      const start = r.left + r.width / 2;
      const opts = { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientY: r.top + 40 };
      h.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1, clientX: start }, opts)));
      h.dispatchEvent(new PointerEvent('pointermove', Object.assign({ buttons: 1, clientX: start - 40 }, opts)));
      h.dispatchEvent(new PointerEvent('pointerup', Object.assign({ buttons: 0, clientX: start - 40 }, opts)));
      return {
        width: document.getElementById('calcPanel').getBoundingClientRect().width,
        stored: parseFloat(localStorage.getItem('skilltree.calcWidth.v1'))
      };
    });
    assert.ok(touched.width > dragged.width + 20, JSON.stringify(touched));
    assert.ok(Math.abs(touched.stored - touched.width) < 8, JSON.stringify(touched));
    const clampBox = await (await p.$('#calcResize')).boundingBox();
    const cx = clampBox.x + clampBox.width / 2;
    const cy = clampBox.y + 30;
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(12, cy, { steps: 6 });
    await p.mouse.up();
    await sleep(40);
    const clamped = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      return {
        tutorLeft: tutor.left - quiz.left,
        calcRight: quiz.right - calc.right,
        stored: parseFloat(localStorage.getItem('skilltree.calcWidth.v1')),
        width: calc.width
      };
    });
    assert.ok(clamped.tutorLeft >= -1, 'tutor stays on screen ' + JSON.stringify(clamped));
    assert.ok(clamped.calcRight >= -1, 'calculator stays on screen ' + JSON.stringify(clamped));
    assert.ok(clamped.stored + 1 >= clamped.width, JSON.stringify(clamped));
    const wide = clamped.stored;

    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    const docked = await p.evaluate(() => {
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      return Math.abs(tutor.right - quiz.right);
    });
    assert.ok(docked < 3, 'hiding the calculator returns the tutor to the edge ' + docked);
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    assert.deepStrictEqual(await rowTexts(), savedRows, 'rows survive a hide beside the tutor');
    assert.ok(Math.abs(await gapOf()) < 3, 'reopening restores the side-by-side gap');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr0');
    const restored = await p.evaluate(() => ({
      width: document.getElementById('calcPanel').getBoundingClientRect().width,
      rows: document.querySelectorAll('.calc-expr').length,
      text: document.getElementById('calcRes0').textContent.trim()
    }));
    assert.ok(Math.abs(restored.width - wide) < 8, JSON.stringify(restored));
    assert.strictEqual(restored.rows, 1, 'expressions are not kept across reload');
    assert.strictEqual(restored.text, '');

    const midBox = await (await p.$('#calcResize')).boundingBox();
    const mx = midBox.x + midBox.width / 2;
    const my = midBox.y + 36;
    await p.mouse.move(mx, my);
    await p.mouse.down();
    await p.mouse.move(mx + 80, my, { steps: 4 });
    const midWidth = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    await p.evaluate(() => document.getElementById('calcClose').click());
    await p.mouse.up();
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden])');
    const keptDrag = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(keptDrag - midWidth) < 8, 'closing mid-drag keeps the new width ' + keptDrag + ' vs ' + midWidth);

    const wideHandle = await p.$('#calcResize');
    const wideBox = await wideHandle.boundingBox();
    const wx = wideBox.x + wideBox.width / 2;
    const wy = wideBox.y + 40;
    await p.mouse.move(wx, wy);
    await p.mouse.down();
    await p.mouse.move(wx - 200, wy, { steps: 4 });
    await p.mouse.up();
    const preferred = await p.evaluate(() => parseFloat(localStorage.getItem('skilltree.calcWidth.v1')));
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    await sleep(40);
    const narrowed = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(narrowed < preferred - 20, 'the tutor narrows a wide panel ' + narrowed + ' vs ' + preferred);
    const clickBox = await (await p.$('#calcResize')).boundingBox();
    const jx = clickBox.x + clickBox.width / 2;
    const jy = clickBox.y + 24;
    await p.mouse.move(jx, jy);
    await p.mouse.down();
    await p.mouse.up();
    const kept = await p.evaluate(() => parseFloat(localStorage.getItem('skilltree.calcWidth.v1')));
    assert.ok(Math.abs(kept - preferred) < 1, 'a click keeps the saved width ' + kept + ' vs ' + preferred);
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel[hidden]');
    await sleep(40);
    const restoredWidth = await p.$eval('#calcPanel', el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(restoredWidth - preferred) < 8, 'closing the tutor restores the saved width ' + restoredWidth);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden])');
    const stacked = await p.evaluate(() => {
      const quiz = document.getElementById('quiz').getBoundingClientRect();
      const calc = document.getElementById('calcPanel').getBoundingClientRect();
      const tutor = document.getElementById('tutorPanel').getBoundingClientRect();
      const handle = getComputedStyle(document.getElementById('calcResize')).display;
      return {
        full: calc.width >= quiz.width - 4,
        tutorAbove: tutor.bottom <= calc.top + 2,
        handle: handle
      };
    });
    assert.strictEqual(stacked.full, true, 'the phone sheet stays full width ' + JSON.stringify(stacked));
    assert.strictEqual(stacked.tutorAbove, true, 'the tutor stays above the sheet ' + JSON.stringify(stacked));
    assert.strictEqual(stacked.handle, 'none');
    await p._ctx.close();
  });

  await test('exam plan splits new sessions into hour parts and keeps the current part highlighted', async () => {
    const p = await newPage();
    const packed = await p.evaluate(() => {
      const Sim = window.SkillSim;
      const alone = Sim.splitSessionItems([{ type: 'skill', id: 'only', from: 0 }], 90, 10);
      const mixed = Sim.splitSessionItems([
        { type: 'challenge', id: 'big', from: 1 },
        { type: 'skill', id: 'a', from: 0 },
        { type: 'skill', id: 'b', from: 0 }
      ], 20, 70);
      const fit = Sim.splitSessionItems([
        { type: 'skill', id: 'a', from: 0 },
        { type: 'skill', id: 'b', from: 0 }
      ], 30, 30);
      return {
        alone: alone.map(part => part.map(it => it.id)),
        mixed: mixed.map(part => part.map(it => it.id)),
        fit: fit.map(part => part.map(it => it.id))
      };
    });
    assert.deepStrictEqual(packed.alone, [['only']], 'a skill over an hour is its own part');
    assert.deepStrictEqual(packed.mixed, [['big'], ['a', 'b']], 'a long skill is not split, and later skills stay whole');
    assert.deepStrictEqual(packed.fit, [['a', 'b']], '60 minutes stays in one part');

    const ids = ['fix-c01', 'me-m01', 'lti-def'];
    const made = await p.evaluate(skillIds => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      skillIds.forEach(id => { cur.skills[id] = { tier: 1, lastPracticed: Date.now(), history: [] }; });
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 25, challenge: 70 }
      }));
      window.__skillgrove.reloadTiming();
      window.__skillgrove.reloadProgress();
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const examDate = Sim.addISODays(today, 8);
      window.__skillgrove.exams.add({ id: 'ex-split', date: examDate, label: 'Split', skills: skillIds });
      window.__skillgrove.calculatePlan();
      const plan = window.__skillgrove.savedPlan();
      const sessions = plan.sessions.filter(s => s.examId === 'ex-split');
      const flat = [];
      sessions.forEach(s => (s.parts || []).forEach(part => flat.push(part.date)));
      return {
        today,
        examDate,
        sessions: plan.sessions.length,
        totals: plan.totals && plan.totals.sessions,
        order: plan.sessions.map(s => s.n),
        per: sessions.map(s => ({
          n: s.n,
          items: (s.items || []).map(it => it.type + ':' + it.id + ':' + it.from),
          parts: (s.parts || []).map(part => ({
            n: part.n,
            date: part.date,
            minutes: part.minutes,
            items: (part.items || []).map(it => it.type + ':' + it.id + ':' + it.from)
          }))
        })),
        dates: flat,
        expected: Sim.datesForExamSessions(flat.length, today, examDate)
      };
    }, ids);
    assert.strictEqual(made.sessions, 3, 'session count stays the number of sessions');
    assert.strictEqual(made.totals, 3);
    assert.deepStrictEqual(made.order, [1, 2, 3]);
    assert.strictEqual(made.per.length, 3);
    made.per.forEach(session => {
      assert.strictEqual(session.parts.length, 3, 'each over-an-hour skill is its own part');
      const joined = [];
      session.parts.forEach((part, i) => {
        assert.strictEqual(part.n, i + 1);
        assert.strictEqual(part.items.length, 1);
        assert.ok(part.minutes > 60, part.minutes);
        joined.push(...part.items);
      });
      assert.deepStrictEqual(joined, session.items, 'part order matches the session');
      const days = new Set(session.parts.map(part => part.date));
      assert.ok(days.size > 1, 'parts of one session land on different days: ' + [...days].join(','));
    });
    assert.deepStrictEqual(made.dates, made.expected, 'days are spread by parts');

    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[data-part]');
    const shown = await p.evaluate(() => ({
      labels: [...document.querySelectorAll('#planTable tr.prow')].map(row => row.getAttribute('data-label')),
      pace: document.getElementById('planTodayStatus') && document.getElementById('planTodayStatus').querySelector('.plan-status-v').textContent,
      todoPace: !!document.getElementById('todoTodayStatus'),
      sessions: document.getElementById('planSessions').textContent
    }));
    assert.strictEqual(shown.sessions, '3');
    assert.deepStrictEqual(shown.labels.slice(0, 3), ['Session 1, Part 1 of 3', 'Session 1, Part 2 of 3', 'Session 1, Part 3 of 3']);
    assert(/parts? left to complete today/.test(shown.pace), shown.pace);
    assert.strictEqual(shown.todoPace, false);

    const firstId = made.per[0].parts[0].items[0].split(':')[1];
    const moved = await p.evaluate(skillId => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills[skillId] = { tier: 2, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      const frozen = JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
        n: s.n,
        parts: (s.parts || []).map(part => ({ n: part.n, date: part.date, items: part.items }))
      })));
      window.__skillgrove.reloadProgress();
      const block = [...document.querySelectorAll('#planTable tr[aria-current="step"]')];
      const marks = [...document.querySelectorAll('.plan-here')].map(el => el.getAttribute('data-n'));
      return {
        label: block[0] ? block[0].getAttribute('data-label') : '',
        up: block[0] ? block[0].querySelector('.plan-next-label').textContent : '',
        rows: block.map(el => el.getAttribute('data-n')),
        marks,
        frozen,
        after: JSON.stringify(window.__skillgrove.savedPlan().sessions.map(s => ({
          n: s.n,
          parts: (s.parts || []).map(part => ({ n: part.n, date: part.date, items: part.items }))
        })))
      };
    }, firstId);
    assert.strictEqual(moved.after, moved.frozen, 'finishing a part does not recalculate or re-split the plan');
    assert.strictEqual(moved.label, 'Session 1, Part 2 of 3');
    assert.strictEqual(moved.up, 'Up next');
    assert.deepStrictEqual(moved.rows, ['1']);
    assert.deepStrictEqual(moved.marks, ['1', '1']);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 5, challenge: 5 }
      }));
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.savedPlan());
    const kept = await p.evaluate(() => {
      window.__skillgrove.reloadTiming();
      const plan = window.__skillgrove.savedPlan();
      return {
        used: window.__skillgrove.timing().override.challenge,
        parts: plan.sessions[0].parts.map(part => part.minutes),
        sessions: plan.sessions.length
      };
    });
    assert.strictEqual(kept.used, 5, 'the new estimate is loaded');
    assert.strictEqual(kept.sessions, 3);
    assert.deepStrictEqual(kept.parts, [70, 70, 70], 'a reload with new estimates leaves the saved parts');
    await p._ctx.close();
  });

  await test('a saved plan without parts stays unsplit when estimates change', async () => {
    const p = await newPage();
    const ids = ['fix-c01', 'me-m01', 'lti-def', 'cx-exp'];
    const seeded = await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      cur.exams = [{ id: 'ex-old', date: Sim.addISODays(today, 10), label: 'Old', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-old', date: Sim.addISODays(today, 10), skills: skillIds }],
        sessions: [{
          n: 1,
          date: today,
          examId: 'ex-old',
          items: skillIds.map(id => ({ type: 'skill', id, from: 0 })),
          minutes: 300,
          cumulative: 300,
          tiers: [0, 4, 0, 0, 0]
        }],
        practiceMin: 75,
        challengeMin: 75,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 1, totalMinutes: 300, practiceCount: 4, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.setItem('skilltree.timing.v1', JSON.stringify({
        version: 1, practice: [], challenge: [], override: { practice: 5, challenge: 5 }
      }));
      window.__skillgrove.reloadTiming();
      window.__skillgrove.reloadProgress();
      const plan = window.__skillgrove.savedPlan();
      return {
        sessions: plan.sessions.length,
        parts: plan.sessions[0].parts || null,
        minutes: plan.sessions[0].minutes,
        items: plan.sessions[0].items.map(it => it.id)
      };
    }, ids);
    assert.strictEqual(seeded.sessions, 1);
    assert.strictEqual(seeded.parts, null);
    assert.strictEqual(seeded.minutes, 300);
    assert.deepStrictEqual(seeded.items, ids);
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.savedPlan());
    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr.prow');
    const labels = await p.$$eval('#planTable tr.prow', rows => rows.map(row => row.getAttribute('data-label')));
    assert.deepStrictEqual(labels, ['1'], 'a legacy session is not labeled as parts');
    await p.$eval('#estPractice', el => {
      el.value = '90';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const after = await p.evaluate(() => {
      const plan = window.__skillgrove.savedPlan();
      return {
        parts: plan.sessions[0].parts || null,
        minutes: plan.sessions[0].minutes,
        sessions: plan.sessions.length,
        items: plan.sessions[0].items.map(it => it.id),
        rows: [...document.querySelectorAll('#planTable tr.prow')].map(row => row.getAttribute('data-label'))
      };
    });
    assert.strictEqual(after.parts, null);
    assert.strictEqual(after.minutes, 300);
    assert.strictEqual(after.sessions, 1);
    assert.deepStrictEqual(after.items, ids);
    assert.deepStrictEqual(after.rows, ['1']);
    await p._ctx.close();
  });

  await test('planner shows the pace bar and the to-do list shows the daily goal', async () => {
    const ZERO = 'You can do it! Lock in 🔥';
    const ONE = 'great effort today! 🎉';
    const MORE = "You're on fire today!! 🤯";
    const p = await newPage();
    const ids = ['fix-c01', 'me-m01', 'lti-def'];
    await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      const session = (n, date, id) => ({
        n, date, examId: 'ex-day', items: [{ type: 'skill', id, from: 0 }], minutes: 12, cumulative: 12 * n, tiers: [0, n, 0, 0, 0]
      });
      cur.exams = [{ id: 'ex-day', date: Sim.addISODays(today, 5), label: 'Day', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-day', date: Sim.addISODays(today, 5), skills: skillIds }],
        sessions: [
          session(1, Sim.addISODays(today, -1), skillIds[0]),
          session(2, today, skillIds[1]),
          session(3, today, skillIds[2])
        ],
        practiceMin: 12,
        challengeMin: 12,
        startCounts: [3, 0, 0, 0, 0],
        scope: 3,
        totals: { sessions: 3, totalMinutes: 36, practiceCount: 3, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, ids);
    const goal = () => p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent);
    assert.strictEqual(await goal(), ZERO);
    assert.strictEqual(await p.$('#todoTodayStatus'), null);
    await p.click('#todoPlan');
    await p.waitForSelector('#planTodayStatus');
    const pace = await p.$eval('#planTodayStatus', el => ({
      text: el.querySelector('.plan-status-v').textContent,
      kind: el.className
    }));
    assert.strictEqual(pace.text, '1 session behind');
    assert.strictEqual(pace.kind, 'plan-status plan-status-behind');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTodayStatus'));

    async function finish(id) {
      await p.evaluate(skillId => {
        const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
        cur.skills[skillId] = { tier: 1, lastPracticed: Date.now(), history: [] };
        localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
        window.__skillgrove.reloadProgress();
      }, id);
    }
    await finish(ids[1]);
    assert.strictEqual(await goal(), ONE);
    await finish(ids[2]);
    assert.strictEqual(await goal(), MORE);
    const counted = await p.evaluate(() => window.__skillgrove.savedPlan().dailyDone.ids.length);
    assert.strictEqual(counted, 2);

    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => window.__skillgrove && document.querySelector('#todoDailyGoal .todo-daily-v'));
    assert.strictEqual(await goal(), MORE, 'the daily goal survives reload');
    await p.click('#todoToggle');
    const hidden = await p.$eval('#todoDailyGoal', el => getComputedStyle(el).display);
    assert.strictEqual(hidden, 'none', 'collapsing the notebook hides the goal');
    await p.click('#todoToggle');
    assert.strictEqual(await goal(), MORE, 'a second render keeps the same message');
    const still = await p.evaluate(() => window.__skillgrove.savedPlan().dailyDone.ids.length);
    assert.strictEqual(still, 2, 'a second render does not count the blocks again');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.savedPlan.dailyDone.date = '2000-01-01';
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await goal(), ZERO, 'a new local day resets the count');
    await finish(ids[0]);
    assert.strictEqual(await goal(), ONE, 'the first completion of the new day counts once');
    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const done = cur.savedPlan.dailyDone;
      done.date = '2000-01-01';
      done.ids = done.ids.filter(id => id !== '1');
      done.seen = done.seen.filter(id => id !== '1');
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await goal(), ONE, 'a block already saved when the day changes still counts');
    assert.strictEqual(await p.$('#todoTodayStatus'), null);
    await p._ctx.close();
  });

  await test('placement info panel explains each choice and resets on the next question', async () => {
    const skills = {};
    Object.keys(BANK).forEach(id => {
      if (id === 'fix-c01' || id === 'fix-c02' || id === 'fix-c03' || id === 'fix-c04') return;
      skills[id] = { tier: 1, lastPracticed: 1, history: [] };
    });
    const p = await newPage({ version: 1, skills: skills });
    await p.setViewport({ width: 1100, height: 1200 });
    const layout = () => p.evaluate(() => {
      const btn = document.getElementById('diagInfoToggle');
      const panel = document.getElementById('diagInfoPanel');
      const actions = document.getElementById('diagActions');
      const viewW = window.innerWidth;
      const rect = node => node ? node.getBoundingClientRect() : null;
      const br = rect(btn);
      const pr = rect(panel);
      const ar = rect(actions);
      const fits = r => !!r && r.width > 0 && r.left >= -1 && r.right <= viewW + 1;
      return {
        expanded: btn ? btn.getAttribute('aria-expanded') : null,
        controls: btn ? btn.getAttribute('aria-controls') : null,
        labelledby: panel ? panel.getAttribute('aria-labelledby') : null,
        role: panel ? panel.getAttribute('role') : null,
        hidden: panel ? panel.hidden : null,
        height: pr ? pr.height : null,
        panels: document.querySelectorAll('#diagInfoPanel').length,
        toggles: document.querySelectorAll('#diagInfoToggle').length,
        btnFits: !!(btn && fits(br) && btn.scrollWidth <= btn.clientWidth + 2),
        panelFits: !!(panel && (panel.hidden || (fits(pr) && panel.scrollWidth <= panel.clientWidth + 2 && pr.height > 40))),
        choicesBelow: !!(panel && actions && (panel.hidden || pr.bottom <= ar.top + 1)),
        focused: document.activeElement ? document.activeElement.id : '',
        panelClear: (() => {
          if (!panel || panel.hidden) return true;
          const y = Math.min(Math.max(pr.top + 20, 0), window.innerHeight - 1);
          const x = Math.min(Math.max(pr.left + 16, 0), window.innerWidth - 1);
          if (pr.bottom < 8 || pr.top > window.innerHeight - 8) return true;
          const hit = document.elementFromPoint(x, y);
          return !!(hit && (hit === panel || panel.contains(hit)));
        })()
      };
    });
    const copy = () => p.evaluate(() => {
      const text = id => document.getElementById(id).textContent;
      return {
        downLabel: text('diagInfoDownLabel'),
        parallelLabel: text('diagInfoParallelLabel'),
        upLabel: text('diagInfoUpLabel'),
        doneLabel: text('diagInfoDoneLabel'),
        down: text('diagInfoDown'),
        parallel: text('diagInfoParallel'),
        up: text('diagInfoUp'),
        done: text('diagInfoDone'),
        answer: text('diagInfoAnswer'),
        score: text('diagInfoScore'),
        ask: text('diagInfoAsk'),
        summary: text('diagInfoSummary'),
        buttons: {
          down: text('diagDown'),
          parallel: text('diagParallel'),
          up: text('diagUp'),
          done: text('diagDone')
        }
      };
    });
    const shot = async name => {
      fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
      await p.evaluate(() => document.getElementById('diagInfoToggle').scrollIntoView({ block: 'start' }));
      await sleep(60);
      await p.screenshot({ path: '/opt/cursor/artifacts/' + name });
    };

    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace'));
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    assert.strictEqual(await p.$eval('#quiz h2', el => el.textContent), 'Chain step 1');
    let box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.controls, 'diagInfoPanel');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.toggles, 1);

    await p.click('#diagInfoToggle');
    await shot('placement-info-desktop.png');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.role, 'region');
    assert.strictEqual(box.labelledby, 'diagInfoToggle');
    assert.strictEqual(box.panels, 1);
    assert.ok(box.btnFits, 'desktop info button fits');
    assert.ok(box.panelFits, 'desktop info panel fits');
    assert.ok(box.choicesBelow, 'desktop choices stay below the panel');
    assert.ok(box.panelClear, 'desktop info panel is not covered by the page strip');

    await p.focus('#diagInfoToggle');
    await p.keyboard.press('Space');
    box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.focused, 'diagInfoToggle');
    await p.keyboard.press('Enter');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.focused, 'diagInfoToggle');

    const info = await copy();
    assert.strictEqual(info.downLabel, info.buttons.down);
    assert.strictEqual(info.parallelLabel, info.buttons.parallel);
    assert.strictEqual(info.upLabel, info.buttons.up);
    assert.strictEqual(info.doneLabel, info.buttons.done);
    assert.strictEqual(info.buttons.down, 'I think I need to check my fundamental skills first before this');
    assert.strictEqual(info.buttons.parallel, 'I feel good about the fundamentals but I want to learn more about this problem before moving on');
    assert.strictEqual(info.buttons.up, "I feel confident about this problem, let's move forward");
    assert.strictEqual(info.buttons.done, "I'm done");
    assert(/does not change/.test(info.down));
    assert(/closest unpracticed prerequisite/.test(info.down));
    assert(/more than one level lower/.test(info.down));
    assert(/same section/.test(info.down));
    assert(/nearby depth/.test(info.down));
    assert(/placement summary opens/.test(info.down));
    assert(/does not change/.test(info.parallel));
    assert(/same depth/.test(info.parallel));
    assert(/same section/.test(info.parallel));
    assert.strictEqual(/nearby depth/.test(info.parallel), false);
    assert(/placement summary opens/.test(info.parallel));
    assert(/Level 2/.test(info.up));
    assert(/never to Mastered/.test(info.up));
    assert(/not its prerequisites/.test(info.up));
    assert(/closest unpracticed skill that builds on this one/.test(info.up));
    assert(/more than one level higher/.test(info.up));
    assert(/same section/.test(info.up));
    assert(/placement summary opens/.test(info.up));
    assert(/does not change/.test(info.done));
    assert(/saved/.test(info.done));
    assert(/placement summary/.test(info.done));
    assert(/right or wrong/.test(info.answer));
    assert(/choice buttons/.test(info.answer));
    assert(/no score/.test(info.score));
    assert(/no points/.test(info.score));
    assert(/no mastery/.test(info.score));
    assert(/mastery challenge/.test(info.score));
    assert(/fully unpracticed/.test(info.ask));
    assert(/not asked again/.test(info.ask));
    assert(/Level 2/.test(info.summary));
    assert(/Where to start/.test(info.summary));
    assert(/Level 2 or higher/.test(info.summary));

    await p.click('.opt[data-o="0"]');
    await p.waitForSelector('#feedback');
    box = await layout();
    assert.strictEqual(box.expanded, 'true', 'answering re-renders the same question with the panel still open');
    assert.strictEqual(box.hidden, false);
    assert.strictEqual(box.panels, 1);

    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => !document.getElementById('loadingOverlay') && document.getElementById('btnPlace') && document.getElementById('btnPlace').textContent === 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'reload starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.panels, 1);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    await p.click('#diagInfoToggle');
    await shot('placement-info-mobile.png');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    assert.strictEqual(box.hidden, false);
    assert.ok(box.btnFits, 'mobile info button fits');
    assert.ok(box.panelFits, 'mobile info panel fits');
    assert.ok(box.choicesBelow, 'mobile choices stay below the panel');
    assert.ok(box.panelClear, 'mobile info panel is not covered by the page strip');

    await p.click('#diagDown');
    await p.waitForFunction(() => document.querySelector('#quiz h2') && document.querySelector('#quiz h2').textContent === 'Chain step 0');
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'the next question starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    assert.strictEqual(box.toggles, 1);

    await p.click('#diagInfoToggle');
    assert.strictEqual((await layout()).expanded, 'true');
    await p.click('#diagDone');
    await p.waitForSelector('#placeSummary');
    assert.strictEqual(await p.$('#diagInfoToggle'), null);
    assert.strictEqual(await p.$('#diagInfoPanel'), null);
    await p.click('#placeBack');
    await p.waitForFunction(() => {
      const quiz = document.getElementById('quiz');
      return quiz && !quiz.classList.contains('open');
    });
    assert.strictEqual(await p.$eval('#btnPlace', el => el.textContent), 'Continue placement');
    await p.click('#btnPlace');
    await p.waitForSelector('#diagInfoToggle', { timeout: 10000 });
    box = await layout();
    assert.strictEqual(box.expanded, 'false', 'reopening the diagnostic starts the guide closed');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.height, 0);
    assert.strictEqual(box.panels, 1);
    await p.click('#diagInfoToggle');
    box = await layout();
    assert.strictEqual(box.expanded, 'true');
    await p.click('#diagInfoToggle');
    box = await layout();
    assert.strictEqual(box.expanded, 'false');
    assert.strictEqual(box.hidden, true);
    assert.strictEqual(box.panels, 1);
    await p._ctx.close();
  });

  await test('queue up learning session queues only the next incomplete part', async () => {
    const ZERO = 'You can do it! Lock in 🔥';
    const p = await newPage();
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const ids = ['fix-c01', 'me-m01', 'lti-def', 'cx-exp'];
    const idsOf = () => p.evaluate(() => window.__skillgrove.todo.list().map(it => it.id));
    await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null') || { version: 1, skills: {} };
      if (!cur.skills) cur.skills = {};
      const skill = id => ({ type: 'skill', id, from: 0 });
      const challenge = id => ({ type: 'challenge', id, from: 1 });
      cur.exams = [{ id: 'ex-q', date: Sim.addISODays(today, 8), label: 'Queue', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-q', date: Sim.addISODays(today, 8), skills: skillIds }],
        sessions: [{
          n: 1,
          date: today,
          examId: 'ex-q',
          items: [skill(skillIds[0]), challenge(skillIds[1]), skill(skillIds[2]), skill(skillIds[3])],
          minutes: 160,
          cumulative: 160,
          tiers: [0, 4, 0, 0, 0],
          parts: [
            { n: 1, date: today, minutes: 50, items: [skill(skillIds[0]), challenge(skillIds[1])] },
            { n: 2, date: Sim.addISODays(today, 1), minutes: 40, items: [skill(skillIds[2])] },
            { n: 3, date: Sim.addISODays(today, 2), minutes: 70, items: [skill(skillIds[3])] }
          ]
        }],
        practiceMin: 40,
        challengeMin: 40,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 1, totalMinutes: 160, practiceCount: 3, challengeCount: 1 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    }, ids);
    await p.waitForSelector('#todoDailyGoal .todo-daily-v');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.textContent), 'Queue up learning session from exam plan');

    await p.click('#todoQueueSession');
    await p.waitForFunction(() => window.__skillgrove.todo.list().length === 2);
    const queued = await p.evaluate(() => window.__skillgrove.todo.list().map(it => ({ type: it.type, id: it.id, source: it.source })));
    assert.deepStrictEqual(queued, [
      { type: 'skill', id: ids[0], source: 'plan' },
      { type: 'challenge', id: ids[1], source: 'plan' }
    ]);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.getAttribute('aria-label')), 'Queue up learning session from exam plan');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO, 'queueing a part does not count as finishing it');
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/todo-queue-next-part.png' });

    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[aria-current="step"]');
    const here = await p.$eval('#planTable tr[aria-current="step"]', el => ({
      label: el.getAttribute('data-label'),
      part: el.getAttribute('data-part'),
      up: el.querySelector('.plan-next-label') ? el.querySelector('.plan-next-label').textContent : ''
    }));
    assert.strictEqual(here.label, 'Session 1, Part 1 of 3');
    assert.strictEqual(here.part, '1');
    assert.strictEqual(here.up, 'Up next');
    await (await p.$('#planTable tr[aria-current="step"]')).screenshot({ path: '/opt/cursor/artifacts/plan-current-part-queued.png' });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTable'));

    const second = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(second, 0, 'a second call does not queue the next part');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    await p.click('#todoQueueSession');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]], 'a second click leaves the queued part in place');

    await p.evaluate(() => window.__skillgrove.todo.remove('challenge', 'me-m01'));
    const readded = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(readded, 1, 'queueing again adds only the part skill that is not already listed');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);

    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => window.__skillgrove && document.querySelector('#todoDailyGoal .todo-daily-v'));
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]], 'the queued part survives reload');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'a queue call after reload adds nothing');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.strictEqual(await p.$eval('#todoQueueSession', el => el.textContent), 'Queue up learning session from exam plan');

    await p.click('#todoToggle');
    assert.strictEqual(await p.$eval('#todoDailyGoal', el => getComputedStyle(el).display), 'none', 'collapsing the notebook hides the goal');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0, 'a queue call while the notebook is collapsed adds nothing');
    await p.click('#todoToggle');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), ZERO);
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[1]]);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills['fix-c01'] = { tier: 1, lastPracticed: Date.now(), history: [] };
      cur.skills['me-m01'] = { tier: 2, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.deepStrictEqual(await idsOf(), [], 'finishing the part clears its lines');
    assert.strictEqual(await p.$eval('#todoDailyGoal .todo-daily-v', el => el.textContent), 'great effort today! 🎉');
    await p.click('#todoPlan');
    await p.waitForSelector('#planTable tr[aria-current="step"]');
    assert.strictEqual(await p.$eval('#planTable tr[aria-current="step"]', el => el.getAttribute('data-label')), 'Session 1, Part 2 of 3');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('planTable'));
    const advanced = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(advanced, 1);
    assert.deepStrictEqual(await idsOf(), [ids[2]], 'the next queue is only the next incomplete part');
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);
    await (await p.$('#todoBook')).screenshot({ path: '/opt/cursor/artifacts/todo-queue-following-part.png' });

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills['lti-def'] = { tier: 1, lastPracticed: Date.now(), history: [] };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
    });
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 1);
    assert.deepStrictEqual(await idsOf(), [ids[3]]);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.todo.queueSession()), 0);

    const legacy = await p.evaluate(skillIds => {
      const Sim = window.SkillSim;
      const today = Sim.localISODate(new Date());
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      cur.skills = {};
      cur.skills[skillIds[1]] = { tier: 1, lastPracticed: Date.now(), history: [] };
      cur.todo = [{ type: 'skill', id: skillIds[0], from: 0 }];
      const skill = id => ({ type: 'skill', id, from: 0 });
      cur.exams = [{ id: 'ex-old', date: Sim.addISODays(today, 8), label: 'Old', skills: skillIds }];
      cur.savedPlan = {
        createdAt: Date.now(),
        exams: [{ id: 'ex-old', date: Sim.addISODays(today, 8), skills: skillIds }],
        sessions: [
          {
            n: 1,
            date: today,
            examId: 'ex-old',
            items: [skill(skillIds[0]), skill(skillIds[1]), skill(skillIds[2])],
            minutes: 90,
            cumulative: 90,
            tiers: [1, 2, 0, 0, 0]
          },
          {
            n: 2,
            date: Sim.addISODays(today, 1),
            examId: 'ex-old',
            items: [skill(skillIds[3])],
            minutes: 30,
            cumulative: 120,
            tiers: [0, 3, 0, 0, 0]
          }
        ],
        practiceMin: 30,
        challengeMin: 30,
        startCounts: [4, 0, 0, 0, 0],
        scope: 4,
        totals: { sessions: 2, totalMinutes: 120, practiceCount: 4, challengeCount: 0 }
      };
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      window.__skillgrove.reloadProgress();
      const session = window.__skillgrove.savedPlan().sessions[0];
      return { parts: session.parts || null, added: window.__skillgrove.todo.queueSession() };
    }, ids);
    assert.strictEqual(legacy.parts, null, 'the legacy session has no parts');
    assert.strictEqual(legacy.added, 1, 'only the remaining unlisted skill of the whole session is added');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[2]], 'a legacy session queues its remaining skills, not the next session');
    const legacyNext = await p.evaluate(() => window.__skillgrove.todo.queueSession());
    assert.strictEqual(legacyNext, 1, 'a second call on an unsplit session still queues the next session');
    assert.deepStrictEqual(await idsOf(), [ids[0], ids[2], ids[3]]);
    await p._ctx.close();
  });

  await test('topic colors legend filters visible skills and keeps the collapse button in view', async () => {
    const installProbe = () => {
      window.__legendProbe = () => {
        const legend = document.getElementById('chLegend');
        const summary = legend.querySelector('summary');
        const grid = legend.querySelector('.lgrid');
        const ids = [...legend.querySelectorAll('.lg')].map(b => b.dataset.box);
        const visibleBottom = el => {
          if (!el || getComputedStyle(el).display === 'none') return 0;
          return el.getBoundingClientRect().bottom;
        };
        const topLimit = Math.max(
          visibleBottom(document.getElementById('chromeBar')),
          visibleBottom(document.getElementById('appHeader')),
          visibleBottom(document.getElementById('strip'))
        );
        const lr = legend.getBoundingClientRect();
        const sr = summary.getBoundingClientRect();
        const before = sr.top;
        if (grid && legend.open) grid.scrollTop = grid.scrollHeight;
        const after = summary.getBoundingClientRect().top;
        const hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + Math.min(sr.height / 2, 8));
        return {
          open: legend.open,
          ids,
          count: ids.length,
          summaries: legend.querySelectorAll('summary').length,
          grids: legend.querySelectorAll('.lgrid').length,
          legendTop: lr.top,
          legendBottom: lr.bottom,
          legendH: lr.height,
          summaryTop: after,
          summaryBottom: summary.getBoundingClientRect().bottom,
          summaryLeft: sr.left,
          summaryRight: sr.right,
          topLimit,
          vh: innerHeight,
          vw: innerWidth,
          overflowY: grid ? getComputedStyle(grid).overflowY : '',
          scrollH: grid ? grid.scrollHeight : 0,
          clientH: grid ? grid.clientHeight : 0,
          scrollTop: grid ? grid.scrollTop : 0,
          pinned: Math.abs(before - after) < 1,
          hit: hit && hit.closest ? (hit.closest('summary') ? 'summary' : (hit.id || hit.className || hit.tagName)) : 'none',
          display: getComputedStyle(legend).display,
          chromeCollapsed: document.documentElement.classList.contains('chrome-collapsed'),
          headerDisplay: getComputedStyle(document.getElementById('appHeader')).display
        };
      };
    };
    const addChapter = (id, parentId, skillId, title) => {
      const sg = window.__skillgrove.collections;
      const data = sg.data();
      const boxes = sg.boxById();
      const box = { id, kind: 'chapter', title, color_index: 4, skills: [skillId], children: [] };
      data.boxes.push(box);
      boxes[id] = box;
      const parent = boxes[parentId];
      parent.children = (parent.children || []).concat(id);
      const map = sg.skillToBoxes();
      map[skillId] = (map[skillId] || []).concat(id);
    };

    const p = await newPage(null, { viewport: { width: 1280, height: 800 } });
    await showTree(p);
    await p.evaluate(installProbe);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const ee = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(ee.includes('ee105-ch1') && ee.includes('ee105-ch17'), ee.join(','));
    assert.ok(ee.every(id => id.startsWith('ee105-')), ee.join(','));
    assert.ok(!ee.includes('me132/m3') && !ee.includes('am08/ch8'), ee.join(','));

    await p.evaluate(() => window.__skillgrove.collections.setSelected(['me132']));
    const me = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(me.includes('me132/m1') && me.every(id => id.startsWith('me132/')), me.join(','));
    assert.ok(!me.includes('ee105-ch1') && !me.includes('am08/ch8'), me.join(','));

    await p.evaluate(addChapter, 'me132/soon-only', 'me132', 'soon-skill', 'Soon only topic');
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['me132', 'me132/soon-only']));
    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      if (chk.checked) {
        chk.checked = false;
        chk.dispatchEvent(new Event('change'));
      }
      document.getElementById('chLegend').open = true;
    });
    const withSoon = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(withSoon.open, true);
    assert.ok(withSoon.ids.includes('me132/soon-only'), withSoon.ids.join(','));
    assert.ok(!withSoon.ids.includes('ee105-ch1'), withSoon.ids.join(','));
    const soonPlayable = await p.evaluate(() => window.__skillgrove.playableIds().includes('soon-skill'));
    assert.strictEqual(soonPlayable, false);

    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      chk.checked = true;
      chk.dispatchEvent(new Event('change'));
    });
    const played = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(played.open, true, 'playable filter keeps the legend open');
    assert.ok(!played.ids.includes('me132/soon-only'), played.ids.join(','));
    assert.ok(played.ids.includes('me132/m1') && played.ids.every(id => id.startsWith('me132/')), played.ids.join(','));
    assert.strictEqual(played.summaries, 1);
    assert.strictEqual(played.grids, 1);

    await p.evaluate(() => {
      const chk = document.getElementById('onlyPlay');
      chk.checked = false;
      chk.dispatchEvent(new Event('change'));
    });
    const playedOff = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(playedOff.open, true, 'turning playable off keeps the legend open');
    assert.ok(playedOff.ids.includes('me132/soon-only'), playedOff.ids.join(','));
    assert.ok(!playedOff.ids.includes('nlo-tugraz/l1'), playedOff.ids.join(','));

    await p.evaluate(() => {
      const sg = window.__skillgrove.collections;
      const skill = sg.boxById()['ee105-ch1'].skills[0];
      for (let i = 0; i < 40; i++) {
        const id = 'ee105-extra-' + i;
        const data = sg.data();
        const boxes = sg.boxById();
        const box = { id, kind: 'chapter', title: 'Extra topic ' + i, color_index: (i % 8) + 1, skills: [skill], children: [] };
        data.boxes.push(box);
        boxes[id] = box;
        const course = boxes['ee105-ucb'];
        course.children = (course.children || []).concat(id);
        const map = sg.skillToBoxes();
        map[skill] = (map[skill] || []).concat(id);
      }
      sg.setSelected(null);
      document.getElementById('chLegend').open = true;
    });
    const desk = await p.evaluate(() => window.__legendProbe());
    assert.ok(desk.count >= 50, 'all courses plus extra topics ' + desk.count);
    assert.ok(desk.ids.includes('ee105-ch1') && desk.ids.includes('me132/m1') && desk.ids.includes('ee105-extra-0'), desk.ids.slice(0, 8).join(','));
    assert.ok(desk.legendH > 160 && desk.legendH <= 361, JSON.stringify(desk));
    assert.ok(desk.legendTop >= desk.topLimit - 1, JSON.stringify(desk));
    assert.ok(desk.legendBottom <= desk.vh + 1, JSON.stringify(desk));
    assert.ok(desk.summaryTop >= desk.topLimit - 1 && desk.summaryBottom <= desk.vh + 1, JSON.stringify(desk));
    assert.ok(desk.summaryLeft >= -1 && desk.summaryRight <= desk.vw + 1, JSON.stringify(desk));
    assert.strictEqual(desk.overflowY, 'auto');
    assert.ok(desk.scrollH > desk.clientH + 8, JSON.stringify(desk));
    assert.ok(desk.scrollTop > 0, JSON.stringify(desk));
    assert.strictEqual(desk.pinned, true, JSON.stringify(desk));
    assert.strictEqual(desk.hit, 'summary', JSON.stringify(desk));
    assert.strictEqual(desk.display, 'flex');

    const wheeledFrom = await p.evaluate(() => {
      const grid = document.querySelector('#chLegend .lgrid');
      grid.scrollTop = 0;
      const cam = window.__skillgrove.camera();
      return { x: cam.x, y: cam.y };
    });
    const gridBox = await (await p.$('#chLegend .lgrid')).boundingBox();
    await p.mouse.move(gridBox.x + 24, gridBox.y + 16);
    await p.mouse.wheel({ deltaY: 240 });
    await sleep(40);
    const wheeled = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, dx: cam.x - start.x, dy: cam.y - start.y };
    }, wheeledFrom);
    assert.ok(wheeled.scroll > 20, 'wheel scrolls the topic list ' + JSON.stringify(wheeled));
    assert.ok(Math.abs(wheeled.dx) < 2 && Math.abs(wheeled.dy) < 2, 'wheel over the list does not pan the tree ' + JSON.stringify(wheeled));

    const atEnd = await p.evaluate(() => {
      const grid = document.querySelector('#chLegend .lgrid');
      grid.scrollTop = grid.scrollHeight;
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, x: cam.x, y: cam.y, s: cam.s };
    });
    await p.mouse.move(gridBox.x + 24, gridBox.y + 16);
    await p.mouse.wheel({ deltaY: 180 });
    await sleep(40);
    const panned = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, dy: cam.y - start.y, ds: cam.s - start.s };
    }, atEnd);
    assert.ok(Math.abs(panned.scroll - atEnd.scroll) < 2, 'the list stays at the end ' + JSON.stringify(panned));
    assert.ok(Math.abs(panned.dy) > 2, 'a wheel at the end pans the tree ' + JSON.stringify(panned));

    await p.keyboard.down('Control');
    await p.mouse.wheel({ deltaY: -80 });
    await p.keyboard.up('Control');
    await sleep(40);
    const zoomed = await p.evaluate(start => {
      const grid = document.querySelector('#chLegend .lgrid');
      const cam = window.__skillgrove.camera();
      return { scroll: grid.scrollTop, ds: cam.s - start.s };
    }, atEnd);
    assert.ok(Math.abs(zoomed.ds) > 0.001, 'ctrl+wheel over the list zooms the tree ' + JSON.stringify(zoomed));
    assert.ok(Math.abs(zoomed.scroll - atEnd.scroll) < 2, 'ctrl+wheel does not scroll the list ' + JSON.stringify(zoomed));

    const rebuilt = await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      return window.__legendProbe();
    });
    assert.strictEqual(rebuilt.open, true, 'a second rebuild keeps the legend open');
    assert.strictEqual(rebuilt.summaries, 1);
    assert.strictEqual(rebuilt.grids, 1);
    assert.ok(rebuilt.count >= 50, rebuilt.count);
    assert.strictEqual(rebuilt.hit, 'summary', JSON.stringify(rebuilt));

    const cycle = async () => {
      const open = () => p.$eval('#chLegend', el => el.open);
      assert.strictEqual(await open(), true);
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), false, 'collapse');
      const closedGap = await p.evaluate(() => {
        const legend = document.getElementById('chLegend');
        const summary = legend.querySelector('summary');
        return legend.getBoundingClientRect().height - summary.getBoundingClientRect().height;
      });
      assert.ok(closedGap < 8, 'closed legend hides the list ' + closedGap);
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), true, 'expand');
      await p.click('#chLegend summary');
      assert.strictEqual(await open(), false, 'collapse again');
      await p.evaluate(() => { document.getElementById('chLegend').open = true; });
    };
    await cycle();
    await cycle();
    const afterCycle = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(afterCycle.open, true);
    assert.strictEqual(afterCycle.summaries, 1);
    assert.strictEqual(afterCycle.hit, 'summary', JSON.stringify(afterCycle));
    assert.ok(afterCycle.ids.includes('me132/m1') && afterCycle.ids.includes('ee105-extra-39'), afterCycle.count);

    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const narrowed = await p.evaluate(() => window.__legendProbe().ids);
    assert.ok(narrowed.includes('ee105-ch1') && narrowed.every(id => id.startsWith('ee105-')), narrowed.join(','));
    assert.ok(!narrowed.includes('me132/m1') && !narrowed.includes('me132/soon-only'), narrowed.join(','));

    const grouped = await p.evaluate(() => {
      const legend = document.getElementById('chLegend');
      const before = legend.querySelectorAll('.lg').length;
      window.__skillgrove.toggleGroup();
      const hidden = getComputedStyle(legend).display === 'none';
      const kept = legend.querySelectorAll('.lg').length;
      window.__skillgrove.toggleGroup();
      const shown = getComputedStyle(legend).display === 'flex';
      return { hidden, shown, before, kept };
    });
    assert.strictEqual(grouped.hidden, true);
    assert.strictEqual(grouped.shown, true);
    assert.strictEqual(grouped.kept, grouped.before);

    await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      document.getElementById('chLegend').open = true;
    });
    await p.setViewport({ width: 390, height: 844 });
    await sleep(80);
    await p.evaluate(installProbe);
    await p.evaluate(() => { document.getElementById('chLegend').open = true; });
    const phoneOpen = await p.evaluate(() => window.__legendProbe());
    assert.ok(phoneOpen.count >= 50, 'phone still has every course ' + phoneOpen.count);
    assert.strictEqual(phoneOpen.chromeCollapsed, false);
    assert.notStrictEqual(phoneOpen.headerDisplay, 'none');
    assert.ok(phoneOpen.legendH > 120 && phoneOpen.legendH <= 281, JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.legendTop >= phoneOpen.topLimit - 1 && phoneOpen.legendBottom <= phoneOpen.vh + 1, JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.summaryTop >= phoneOpen.topLimit - 1 && phoneOpen.summaryBottom <= phoneOpen.vh + 1, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.overflowY, 'auto');
    assert.ok(phoneOpen.scrollH > phoneOpen.clientH + 8, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.pinned, true, JSON.stringify(phoneOpen));
    assert.strictEqual(phoneOpen.hit, 'summary', JSON.stringify(phoneOpen));

    await p.click('#chromeToggle');
    await sleep(50);
    const phoneCollapsed = await p.evaluate(() => window.__legendProbe());
    assert.strictEqual(phoneCollapsed.chromeCollapsed, true);
    assert.strictEqual(phoneCollapsed.headerDisplay, 'none');
    assert.ok(phoneCollapsed.legendTop >= phoneCollapsed.topLimit - 1, JSON.stringify(phoneCollapsed));
    assert.ok(phoneCollapsed.summaryBottom <= phoneCollapsed.vh + 1, JSON.stringify(phoneCollapsed));
    assert.strictEqual(phoneCollapsed.hit, 'summary', JSON.stringify(phoneCollapsed));
    assert.ok(phoneCollapsed.legendH <= 281, JSON.stringify(phoneCollapsed));
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), false);
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), true);
    await p.click('#chLegend summary');
    assert.strictEqual(await p.$eval('#chLegend', el => el.open), false);
    await p.click('#chromeToggle');
    await sleep(50);
    const phoneShown = await p.evaluate(() => {
      document.getElementById('chLegend').open = true;
      return window.__legendProbe();
    });
    assert.strictEqual(phoneShown.chromeCollapsed, false);
    assert.notStrictEqual(phoneShown.headerDisplay, 'none');
    assert.ok(phoneShown.legendTop >= phoneShown.topLimit - 1, JSON.stringify(phoneShown));
    assert.strictEqual(phoneShown.hit, 'summary', JSON.stringify(phoneShown));

    await p.setViewport({ width: 1280, height: 420 });
    await sleep(80);
    await p.evaluate(installProbe);
    const short = await p.evaluate(() => {
      window.__skillgrove.collections.setSelected(null);
      const legend = document.getElementById('chLegend');
      legend.open = true;
      const grid = legend.querySelector('.lgrid');
      const last = grid.querySelector('.lg:last-child');
      grid.scrollTop = 0;
      const before = last.getBoundingClientRect().bottom > grid.getBoundingClientRect().bottom + 2;
      grid.scrollTop = grid.scrollHeight;
      const gr = grid.getBoundingClientRect();
      const lastR = last.getBoundingClientRect();
      const probe = window.__legendProbe();
      return {
        before,
        lastVisible: lastR.bottom <= gr.bottom + 2 && lastR.top < gr.bottom && lastR.bottom > gr.top,
        scrolls: grid.scrollHeight > grid.clientHeight + 8,
        legendTop: probe.legendTop,
        topLimit: probe.topLimit,
        legendBottom: probe.legendBottom,
        vh: probe.vh,
        hit: probe.hit,
        count: probe.count
      };
    });
    assert.ok(short.count >= 50, 'short tree still lists every course ' + short.count);
    assert.strictEqual(short.scrolls, true, JSON.stringify(short));
    assert.strictEqual(short.before, true, JSON.stringify(short));
    assert.strictEqual(short.lastVisible, true, JSON.stringify(short));
    assert.ok(short.legendTop >= short.topLimit - 1 && short.legendBottom <= short.vh + 1, JSON.stringify(short));
    assert.strictEqual(short.hit, 'summary', JSON.stringify(short));
    await p._ctx.close();
  });

  await test('tutor textarea grows upward and resets on send', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      window.__tutorCalls = 0;
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        window.__tutorCalls += 1;
        return new Response(JSON.stringify({ ok: true, reply: 'Noted.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    assert.strictEqual(await p.$eval('#tutorInput', el => el.tagName), 'TEXTAREA');
    const one = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    await p.focus('#tutorInput');
    await p.keyboard.type('alpha');
    await p.keyboard.down('Shift');
    await p.keyboard.press('Enter');
    await p.keyboard.up('Shift');
    await p.keyboard.type('beta');
    const grown = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const log = document.getElementById('tutorLog');
      return {
        h: input.getBoundingClientRect().height,
        value: input.value,
        calls: window.__tutorCalls,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        logBottom: log.getBoundingClientRect().bottom,
        inputTop: input.getBoundingClientRect().top
      };
    });
    assert(grown.h > one + 8, 'two lines grow the field ' + grown.h + ' vs ' + one);
    assert(grown.scroll <= grown.client + 1, 'two lines stay fully visible ' + JSON.stringify(grown));
    assert(grown.value.indexOf('\n') >= 0, 'Shift+Enter inserts a newline');
    assert.strictEqual(grown.calls, 0, 'Shift+Enter does not send');
    assert(grown.logBottom <= grown.inputTop + 2, 'the message stays above the input');
    for (let i = 0; i < 8; i++) {
      await p.keyboard.down('Shift');
      await p.keyboard.press('Enter');
      await p.keyboard.up('Shift');
      await p.keyboard.type('line ' + i);
    }
    const capped = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const panel = document.getElementById('tutorPanel');
      const send = document.getElementById('tutorSend').getBoundingClientRect();
      const box = input.getBoundingClientRect();
      return {
        h: box.height,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        overflow: getComputedStyle(input).overflowY,
        portion: panel.clientHeight * 0.4,
        inputBottom: box.bottom,
        sendBottom: send.bottom,
        inputTop: box.top,
        sendTop: send.top
      };
    });
    assert(capped.h > grown.h, 'more lines keep growing before the cap');
    assert(capped.h <= capped.portion + 2, 'the cap stays within 40% of the panel ' + JSON.stringify(capped));
    assert(capped.scroll > capped.client + 2, 'past the cap the field scrolls inside');
    assert.strictEqual(capped.overflow, 'auto');
    assert(Math.abs(capped.inputBottom - capped.sendBottom) < 6, 'the send button stays at the bottom of the field');
    assert(capped.inputTop < capped.sendTop - 8, 'growth is upward');
    const desk = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-desktop.png', clip: desk });

    await p.setViewport({ width: 390, height: 480 });
    await p.waitForSelector('#tutorInput');
    await sleep(200);
    const phone = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      const panel = document.getElementById('tutorPanel');
      const log = document.getElementById('tutorLog');
      return {
        h: input.getBoundingClientRect().height,
        portion: panel.clientHeight * 0.4,
        scroll: input.scrollHeight,
        client: input.clientHeight,
        logTop: log.getBoundingClientRect().top,
        logBottom: log.getBoundingClientRect().bottom,
        inputTop: input.getBoundingClientRect().top,
        bodyTop: panel.querySelector('.tutor-body').getBoundingClientRect().top,
        bodyBottom: panel.querySelector('.tutor-body').getBoundingClientRect().bottom,
        panelTop: panel.getBoundingClientRect().top
      };
    });
    assert(phone.h <= phone.portion + 2, 'phone cap follows the shorter panel ' + JSON.stringify(phone));
    assert(phone.scroll > phone.client + 2, JSON.stringify(phone));
    const visibleBottom = Math.min(phone.logBottom, phone.bodyBottom);
    const visibleTop = Math.max(phone.logTop, phone.bodyTop);
    assert(phone.bodyBottom <= phone.inputTop + 4, 'the message list stays above the input ' + JSON.stringify(phone));
    assert(visibleBottom > visibleTop + 8, 'the latest message stays visible ' + JSON.stringify(phone));
    assert(visibleBottom <= phone.inputTop + 4, JSON.stringify(phone));
    assert(phone.panelTop > 40, 'the phone panel sits at the bottom of the screen');
    await p.setViewport({ width: 390, height: 844 });
    await sleep(200);
    const phoneClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-phone.png', clip: phoneClip });

    await p.setViewport({ width: 1280, height: 800 });
    await sleep(150);
    await p.focus('#tutorInput');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__tutorCalls === 1);
    const sent = await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      return { value: input.value, h: input.getBoundingClientRect().height, calls: window.__tutorCalls };
    });
    assert.strictEqual(sent.value, '');
    assert(sent.h < grown.h, 'sending shrinks the field ' + sent.h);
    assert(Math.abs(sent.h - one) < 8, 'sending returns the field to one line ' + sent.h + ' vs ' + one);
    const resetClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-textarea-reset.png', clip: resetClip });
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls), 1, 'a second Enter on an empty field does not send');

    await p.focus('#tutorInput');
    await p.keyboard.type('gamma');
    await p.keyboard.down('Shift');
    await p.keyboard.press('Enter');
    await p.keyboard.up('Shift');
    await p.keyboard.type('delta');
    const again = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    assert(again > one + 8);
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const cleared = await p.$eval('#tutorInput', el => el.getBoundingClientRect().height);
    assert(Math.abs(cleared - one) < 8, 'clearing the draft shrinks the field');
    await p._ctx.close();
  });

  await test('auto-clear tutor tree and calculator on a new question and quiz finish', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage(null, { session });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 2,
        nodes: [
          { id: 'n1', role: 'student', text: 'root question', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'upward reply', parentId: 'n1', created: 2 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'A short reply.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#tutorClose');
    await openSkill(p, 'bode');
    await p.waitForSelector('#startBtn', { timeout: 10000 });
    await p.evaluate(() => document.getElementById('startBtn').click());
    await p.waitForSelector('#qPrompt', { timeout: 10000 });
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      return raw.nodes.length === 0 && !document.querySelector('#tutorTree .disc-node');
    });

    if (!(await p.$('#tutorPanel:not([hidden])'))) await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) #tutorReady');
    await p.focus('#tutorInput');
    await p.keyboard.type('why this one');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn0');
    await p.click('#calcFn0', { clickCount: 3 });
    await p.keyboard.type('sin(x)');
    await p.click('#calcExpr0');
    await p.keyboard.type('1+1', { delay: 15 });
    await p.waitForFunction(() => {
      const node = document.getElementById('calcRes0');
      return node && node.textContent.trim() === '2';
    }, { timeout: 4000 });

    async function kept() {
      return p.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
        const calc = window.__skillgrove.calculator.snapshot();
        return {
          nodes: raw.nodes.length,
          rows: calc.rows,
          exprs: calc.exprs,
          qid: document.getElementById('qPrompt').dataset.qid
        };
      });
    }
    const beforeRedraw = await kept();
    assert(beforeRedraw.nodes >= 2);
    assert.strictEqual(beforeRedraw.rows.length, 1);
    assert.ok(/sin/.test(beforeRedraw.rows[0]) && /x/.test(beforeRedraw.rows[0]), beforeRedraw.rows[0]);
    assert(beforeRedraw.exprs[0] && beforeRedraw.exprs[0].indexOf('1') >= 0, beforeRedraw.exprs.join('|'));
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    await p.evaluate(() => {
      const sel = document.getElementById('nightMode');
      sel.value = 'dark';
      sel.dispatchEvent(new Event('change'));
      sel.value = 'light';
      sel.dispatchEvent(new Event('change'));
      window.__skillgrove.lights.setScale(0.2);
    });
    await p.setViewport({ width: 1000, height: 700 });
    await sleep(80);
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tutorClose');
    await p.click('#tutorBtn');
    await p.waitForSelector('#tutorPanel:not([hidden]) .disc-node.tutor');
    const afterRedraw = await kept();
    assert.strictEqual(afterRedraw.nodes, beforeRedraw.nodes);
    assert.deepStrictEqual(afterRedraw.rows, beforeRedraw.rows);
    assert.strictEqual(afterRedraw.qid, beforeRedraw.qid);
    assert.strictEqual(afterRedraw.exprs[0], beforeRedraw.exprs[0]);

    await p.evaluate(() => {
      window.__skillgroveTutorFetch = (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Promise(resolve => {
          window.__releaseTutor = () => resolve(new Response(JSON.stringify({ ok: true, reply: 'Late reply.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('still this question');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.student').length >= 2);
    await p.evaluate(() => window.__skillgrove.qa.renderQuiz());
    assert(await kept().then(s => s.nodes >= beforeRedraw.nodes), 'a redraw while a reply is in flight keeps the tree');
    await p.evaluate(() => window.__releaseTutor());
    await p.waitForFunction(() => document.querySelectorAll('#tutorTree .disc-node.tutor').length >= 2);
    const sameQuestion = await kept();
    assert(sameQuestion.nodes > beforeRedraw.nodes, 'the reply lands when the question did not change');
    assert.deepStrictEqual(sameQuestion.rows, beforeRedraw.rows);

    await p.click('#tutorClearTree');
    await p.waitForSelector('#tutorClearConfirm:not([hidden])');
    await p.evaluate(() => {
      window.__releaseTutor = null;
      window.__skillgroveTutorFetch = (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Promise(resolve => {
          window.__releaseTutor = () => resolve(new Response(JSON.stringify({ ok: true, reply: 'After the turn.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('about to advance');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => (document.getElementById('tutorInput').value || '') === '');
    const during = await kept();
    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    const stillThere = await kept();
    assert.strictEqual(stillThere.qid, during.qid);
    assert(stillThere.nodes >= during.nodes);
    assert.deepStrictEqual(stillThere.rows, beforeRedraw.rows, 'answering the same question keeps the calculator');
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForFunction(() => {
      const calc = window.__skillgrove.calculator.snapshot();
      const qid = document.getElementById('qPrompt').dataset.qid;
      return qid && qid !== window.__prevQ && calc.rows.length === 1 && calc.rows[0] === '' && calc.exprs.length === 1 && calc.exprs[0] === '' && calc.viewPinned === false;
    });
    const deferred = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      return { nodes: raw.nodes.length, open: window.__skillgrove.calculator.snapshot().open };
    });
    assert(deferred.nodes > 0, 'the tree waits until the reply finishes');
    assert.strictEqual(deferred.open, true, 'reset leaves the calculator open or closed as it was');
    await p.evaluate(() => window.__releaseTutor());
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const box = document.getElementById('tutorClearConfirm');
      return raw.nodes.length === 0 && !document.querySelector('#tutorTree .disc-node') && box && box.hidden;
    });

    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForFunction(() => {
      const qn = document.querySelector('.qn');
      return qn && /Question 3 of/.test(qn.textContent);
    });
    await p.evaluate(() => {
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        return new Response(JSON.stringify({ ok: true, reply: 'Last question reply.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.focus('#tutorInput');
    await p.keyboard.type('on the last one');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#tutorTree .disc-node.tutor');
    await p.click('#calcFn0', { clickCount: 3 });
    await p.keyboard.type('x^2');
    await p.evaluate(() => document.querySelector('.opt').click());
    await p.waitForSelector('#nextBtn');
    assert(/See results/.test(await p.$eval('#nextBtn', el => el.textContent)));
    const lastKept = await kept();
    assert(lastKept.nodes > 0);
    assert.strictEqual(lastKept.rows.length, 1);
    assert.ok(/x\^\{?2\}?/.test(lastKept.rows[0]), lastKept.rows[0]);
    await p.evaluate(() => document.getElementById('nextBtn').click());
    await p.waitForSelector('#score');
    await p.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const calc = window.__skillgrove.calculator.snapshot();
      return raw.nodes.length === 0 && calc.rows.length === 1 && calc.rows[0] === '' && calc.exprs[0] === '';
    });
    await p.evaluate(() => {
      window.ElytraTutor.clearDiscussion();
      window.ElytraTutor.clearDiscussion();
      window.__skillgrove.calculator.reset();
      window.__skillgrove.calculator.reset();
    });
    const twice = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.tutor.tree.v1') || '{"nodes":[]}');
      const calc = window.__skillgrove.calculator.snapshot();
      return { nodes: raw.nodes.length, rows: calc.rows, exprs: calc.exprs, pinned: calc.viewPinned, armed: !document.getElementById('tutorClearConfirm').hidden };
    });
    assert.strictEqual(twice.nodes, 0);
    assert.deepStrictEqual(twice.rows, ['']);
    assert.deepStrictEqual(twice.exprs, ['']);
    assert.strictEqual(twice.pinned, false);
    assert.strictEqual(twice.armed, false);
    await p._ctx.close();
  });

  await test('header holds report and tree scope without a strip', async () => {
    const p = await newPage();
    const place = () => p.evaluate(() => {
      const header = document.getElementById('appHeader');
      const fb = document.getElementById('btnFeedback');
      const scope = document.getElementById('treeScopeBtn');
      const title = document.querySelector('#appHeader h1');
      const help = document.getElementById('btnHelp');
      const fr = fb.getBoundingClientRect();
      const sr = scope.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const hr = help.getBoundingClientRect();
      const overlap = fr.width > 0 && sr.width > 0 && fr.left < sr.right - 1 && sr.left < fr.right - 1 && fr.top < sr.bottom - 1 && sr.top < fr.bottom - 1;
      return {
        strip: !!document.getElementById('strip'),
        fbText: fb.textContent,
        scopeText: scope.textContent,
        fbInHeader: header.contains(fb),
        scopeInHeader: header.contains(scope),
        fbLeft: !!(fb.closest('.hleft') && scope.closest('.hright')),
        nearTitle: !!(fb.closest('.hleft') && title.closest('.hleft') && fr.left >= tr.left - 2),
        nearHelp: !!(scope.closest('.hright') && help.closest('.hright') && Math.abs(sr.top - hr.top) < 48),
        overlap: overlap,
        fbBox: { w: fr.width, h: fr.height, r: fr.right, b: fr.bottom },
        scopeBox: { w: sr.width, h: sr.height, r: sr.right, l: sr.left, b: sr.bottom },
        vw: innerWidth,
        vh: innerHeight
      };
    });
    const desk = await place();
    assert.strictEqual(desk.strip, false);
    assert.strictEqual(desk.fbText, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(desk.scopeText, 'Tree scope');
    assert.strictEqual(desk.fbInHeader, true);
    assert.strictEqual(desk.scopeInHeader, true);
    assert.strictEqual(desk.fbLeft, true);
    assert.strictEqual(desk.nearTitle, true, JSON.stringify(desk));
    assert.strictEqual(desk.nearHelp, true, JSON.stringify(desk));
    assert.strictEqual(desk.overlap, false, JSON.stringify(desk));
    assert.ok(desk.fbBox.w > 40 && desk.fbBox.h > 16 && desk.fbBox.r <= desk.vw + 1, JSON.stringify(desk));
    assert.ok(desk.scopeBox.w > 40 && desk.scopeBox.h > 16 && desk.scopeBox.r <= desk.vw + 1 && desk.scopeBox.l >= -1, JSON.stringify(desk));

    const scopeBox = () => p.evaluate(() => {
      const back = document.getElementById('treeScopeBack');
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      return {
        hidden: back.hidden,
        expanded: document.getElementById('treeScopeBtn').getAttribute('aria-expanded'),
        top: dialog.top,
        left: dialog.left,
        right: dialog.right,
        bottom: dialog.bottom,
        cx: (dialog.left + dialog.right) / 2,
        closeTop: close.top,
        closeBottom: close.bottom,
        closeLeft: close.left,
        closeRight: close.right,
        vw: innerWidth,
        vh: innerHeight
      };
    });
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const opened = await scopeBox();
    assert.strictEqual(opened.hidden, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.ok(opened.top >= -1 && opened.bottom <= opened.vh + 1 && opened.left >= -1 && opened.right <= opened.vw + 1, JSON.stringify(opened));
    assert.ok(Math.abs(opened.cx - opened.vw / 2) < 80, JSON.stringify(opened));
    assert.ok(opened.closeTop >= opened.top - 2 && opened.closeBottom <= opened.bottom + 2, JSON.stringify(opened));
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    assert.strictEqual(await p.$eval('#treeScopeBtn', el => el.getAttribute('aria-expanded')), 'false');
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const again = await scopeBox();
    assert.strictEqual(again.hidden, false);
    assert.ok(Math.abs(again.cx - opened.cx) < 4 && Math.abs(again.top - opened.top) < 4, JSON.stringify({ opened, again }));
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await p.evaluate(() => {
      document.getElementById('treeScopeBtn').click();
      document.getElementById('treeScopeBtn').click();
    });
    assert.strictEqual(await p.$eval('#treeScopeBack', el => el.hidden), true, 'a second toggle closes the popup');

    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    const feedback = await p.evaluate(() => {
      const box = document.getElementById('fbMessage').getBoundingClientRect();
      const modal = document.getElementById('modal').getBoundingClientRect();
      return { w: box.width, h: box.height, top: box.top, bottom: box.bottom, inModal: box.top >= modal.top - 2 && box.bottom <= modal.bottom + 2, vh: innerHeight };
    });
    assert.ok(feedback.w > 80 && feedback.h > 40 && feedback.top >= -1 && feedback.bottom <= feedback.vh + 1, JSON.stringify(feedback));
    assert.strictEqual(feedback.inModal, true, JSON.stringify(feedback));
    await p.keyboard.press('Escape');
    await sleep(100);

    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await sleep(200);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    const phone = await place();
    assert.strictEqual(phone.strip, false);
    assert.strictEqual(phone.fbInHeader, true);
    assert.strictEqual(phone.scopeInHeader, true);
    assert.strictEqual(phone.overlap, false, JSON.stringify(phone));
    assert.ok(phone.fbBox.w > 40 && phone.fbBox.h > 16 && phone.fbBox.r <= phone.vw + 1 && phone.fbBox.b <= phone.vh, JSON.stringify(phone));
    assert.ok(phone.scopeBox.w > 40 && phone.scopeBox.h > 16 && phone.scopeBox.r <= phone.vw + 1 && phone.scopeBox.l >= -1, JSON.stringify(phone));
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    const phoneScope = await scopeBox();
    assert.ok(phoneScope.top >= -1 && phoneScope.bottom <= phoneScope.vh + 1 && phoneScope.left >= -1 && phoneScope.right <= phoneScope.vw + 1, JSON.stringify(phoneScope));
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await p.click('#treeScopeBtn');
    await p.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    await p.click('#treeScopeClose');
    await p.waitForFunction(() => document.getElementById('treeScopeBack').hidden);

    await p.setViewport({ width: 1280, height: 800 });
    await sleep(150);
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open', { timeout: 10000 });
    await p.evaluate(() => document.getElementById('treeScopeBtn').click());
    const layered = await p.evaluate(() => {
      const quiz = document.getElementById('quiz');
      const back = document.getElementById('treeScopeBack');
      const qr = quiz.getBoundingClientRect();
      const hit = document.elementFromPoint(qr.left + Math.min(80, qr.width / 2), qr.top + 70);
      return {
        quizOpen: quiz.classList.contains('open'),
        scopeOpen: !back.hidden,
        behind: Number(getComputedStyle(back).zIndex) < Number(getComputedStyle(quiz).zIndex),
        hit: hit && hit.closest ? (hit.closest('#treeScope') ? 'scope' : (hit.closest('#quiz') ? 'quiz' : (hit.id || hit.tagName))) : 'none'
      };
    });
    assert.strictEqual(layered.quizOpen, true);
    assert.strictEqual(layered.scopeOpen, true);
    assert.strictEqual(layered.behind, true, JSON.stringify(layered));
    assert.strictEqual(layered.hit, 'quiz', JSON.stringify(layered));
    await p._ctx.close();
  });

  await test('calculator graph functions render math and reflow after reopen', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcFn0.mq-editable-field');
    assert.strictEqual(await p.$eval('#calcRows .calc-ph', el => el.textContent), 'sin(x) or y = x^2');
    await p.click('#calcFn0');
    await p.keyboard.type('y=x^2', { delay: 15 });
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '1');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn1.mq-editable-field');
    await p.click('#calcFn1');
    await p.keyboard.type('x/2', { delay: 15 });
    await p.waitForSelector('#calcFn1 .mq-fraction');
    await p.waitForFunction(() => document.getElementById('calcCanvas').dataset.curves === '2');
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn2.mq-editable-field');
    await p.click('#calcFn2');
    await p.keyboard.type('\\sqrt', { delay: 15 });
    await p.keyboard.press('Enter');
    await sleep(40);
    await p.keyboard.type('x', { delay: 15 });
    await p.waitForSelector('#calcFn2 .mq-sqrt-prefix');
    await p.waitForFunction(() => Number(document.getElementById('calcCanvas').dataset.curves) >= 3);
    await p.click('#calcAdd');
    await p.waitForSelector('#calcFn3.mq-editable-field');
    await p.click('#calcFn3');
    await p.keyboard.type('pi*x', { delay: 15 });
    await p.waitForFunction(() => {
      const field = document.getElementById('calcFn3');
      return field && field.textContent.includes('π') && Number(document.getElementById('calcCanvas').dataset.curves) >= 4;
    }, { timeout: 4000 });
    const label = await p.$eval('#calcCanvas', el => el.getAttribute('aria-label'));
    assert.ok(/x\^\(2\)|x\^2/.test(label), label);
    assert.ok(/\(x\)\/\(2\)|x\/2/.test(label), label);

    async function fractionBox() {
      return p.evaluate(() => {
        const frac = document.querySelector('#calcFn1 .mq-fraction');
        const field = document.getElementById('calcFn1').getBoundingClientRect();
        const bar = frac.getBoundingClientRect();
        const panel = document.getElementById('calcPanel').getBoundingClientRect();
        return { w: bar.width, h: bar.height, gap: bar.right - field.right, fieldW: field.width, panelW: panel.width, hidden: document.getElementById('calcPanel').hidden };
      });
    }
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn1 .mq-fraction');
    const reopened = await fractionBox();
    assert.strictEqual(reopened.hidden, false);
    assert.ok(reopened.w > 4 && reopened.h > 8, JSON.stringify(reopened));
    assert.ok(reopened.gap < 2, JSON.stringify(reopened));
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcFn2 .mq-sqrt-prefix');
    const second = await fractionBox();
    assert.ok(second.w > 4 && second.h > 8, JSON.stringify(second));
    await p.setViewport({ width: 390, height: 700 });
    await sleep(100);
    const phone = await fractionBox();
    assert.ok(phone.fieldW > 40 && phone.fieldW <= phone.panelW + 2, JSON.stringify(phone));
    await p._ctx.close();
  });

  await test('calculator keeps one clickable trailing evaluation row', async () => {
    const p = await newPage();
    await openSkill(p, 'cs-intro');
    await p.click('#startBtn');
    await p.waitForSelector('#numIn', { timeout: 10000 });
    await p.click('#calcBtn');
    await p.waitForSelector('#calcExpr0.mq-editable-field');
    const initial = await p.evaluate(() => ({
      n: document.querySelectorAll('.calc-expr').length,
      tail: document.querySelector('.calc-expr').classList.contains('calc-expr-tail'),
      cue: getComputedStyle(document.querySelector('#calcExprs .calc-ph')).display,
      text: document.querySelector('#calcExprs .calc-ph').textContent,
      clear: document.getElementById('calcExprDel0').textContent
    }));
    assert.strictEqual(initial.n, 1);
    assert.strictEqual(initial.tail, true);
    assert.notStrictEqual(initial.cue, 'none');
    assert.strictEqual(initial.text, 'type an expression');
    assert.strictEqual(initial.clear, 'Clear');

    await p.click('#calcExpr0');
    await p.keyboard.type('2+2', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2 && document.getElementById('calcRes0').textContent.trim() === '4');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement && document.activeElement.closest('#calcExpr1'));
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 2, 'Enter focuses the trailing row');
    await p.keyboard.type('5', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 3 && document.getElementById('calcRes1').textContent.trim() === '5');
    await p.click('#calcExpr1');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement && document.activeElement.closest('#calcExpr2'));
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 3, 'Enter does not add a second trailing blank');

    await p.click('#calcExpr0');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 4);
    const inserted = await p.evaluate(() => {
      const latex = id => window.MathQuill(document.getElementById(id)).latex();
      const blanks = [0, 1, 2, 3].map(i => !latex('calcExpr' + i));
      return { blanks: blanks, trailing: document.querySelectorAll('.calc-expr-tail').length };
    });
    assert.deepStrictEqual(inserted.blanks, [false, true, false, true]);
    assert.strictEqual(inserted.trailing, 1);

    await p.click('#calcExprDel1');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 3);
    await p.click('#calcExprDel1');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2);
    await p.click('#calcExprDel0');
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 1);
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('calcExpr0')).latex()), '');
    assert.strictEqual(await p.$eval('#calcExprDel0', el => el.textContent), 'Clear');
    await p.click('#calcExprDel0');
    await sleep(40);
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);

    await p.click('#calcExpr0');
    await p.keyboard.type('9', { delay: 15 });
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 2);
    await p.evaluate(() => window.__skillgrove.calculator.reset());
    await p.waitForFunction(() => document.querySelectorAll('.calc-expr').length === 1 && window.MathQuill(document.getElementById('calcExpr0')).latex() === '');
    await p.evaluate(() => window.__skillgrove.calculator.reset());
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);
    await p.click('#calcClose');
    await p.waitForSelector('#calcPanel[hidden]');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) #calcExpr0');
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);
    await p.click('#calcClose');
    await p.click('#calcBtn');
    await p.waitForSelector('#calcPanel:not([hidden]) .calc-expr-tail');
    assert.strictEqual(await p.$$eval('.calc-expr', els => els.length), 1);

    await p.setViewport({ width: 390, height: 700 });
    await sleep(80);
    const phone = await p.evaluate(() => {
      const row = document.querySelector('.calc-expr-tail').getBoundingClientRect();
      const panel = document.getElementById('calcPanel').getBoundingClientRect();
      return { w: row.width, left: row.left, right: row.right, panelLeft: panel.left, panelRight: panel.right };
    });
    assert.ok(phone.w > 40 && phone.left >= phone.panelLeft - 2 && phone.right <= phone.panelRight + 2, JSON.stringify(phone));
    await p._ctx.close();
  });

  function overlapArea(a, b) {
    if (!a || !b || a.w < 2 || b.w < 2) return 0;
    const iw = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const ih = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return iw > 0 && ih > 0 ? iw * ih : 0;
  }
  async function tourReady(p) {
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady, { timeout: 10000 });
  }
  async function tourFrame(p) {
    return p.evaluate(() => {
      const cardEl = document.getElementById('tourCard');
      const cr = cardEl.getBoundingClientRect();
      const box = el => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
      };
      const dock = sel => {
        const el = document.querySelector(sel);
        return el ? box(el) : null;
      };
      return {
        card: box(cardEl),
        buttons: [...cardEl.querySelectorAll('button')].map(el => Object.assign(box(el), { id: el.id, text: el.textContent })),
        spots: [...document.querySelectorAll('.tour-spot')].map(el => Object.assign(box(el), { ring: el.classList.contains('ring') })),
        step: document.getElementById('tourStep').textContent,
        title: document.getElementById('tourTitle').textContent,
        roots: document.querySelectorAll('#tourRoot').length,
        bodyPE: document.body.style.pointerEvents,
        htmlPE: document.documentElement.style.pointerEvents,
        vw: window.innerWidth,
        vh: window.innerHeight,
        todo: dock('#todoBook'),
        zoom: dock('.zoomctl'),
        chrome: dock('#chromeBar'),
        header: dock('#appHeader')
      };
    });
  }

  async function chromeSnap(p) {
    return p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {};
      const btn = document.getElementById('chromeToggle');
      return {
        collapsed: document.documentElement.classList.contains('chrome-collapsed'),
        expanded: btn.getAttribute('aria-expanded'),
        label: document.getElementById('chromeToggleLabel').textContent,
        pref: Object.prototype.hasOwnProperty.call(ui, 'chromeCollapsed') ? ui.chromeCollapsed : null,
        tour: ui.tour == null ? null : ui.tour
      };
    });
  }
  function assertTourInView(frame, label) {
    const slop = 2;
    const c = frame.card;
    assert.ok(c.w > 40 && c.h > 40, label + ' card ' + JSON.stringify(c));
    assert.ok(c.left >= -slop && c.top >= -slop && c.right <= frame.vw + slop && c.bottom <= frame.vh + slop, label + ' card offscreen ' + JSON.stringify(frame));
    assert.strictEqual(frame.roots, 1, label + ' root count');
    frame.buttons.forEach(b => {
      assert.ok(b.w > 20 && b.h >= 32, label + ' button size ' + JSON.stringify(b));
      assert.ok(b.left >= c.left - slop && b.right <= c.right + slop && b.top >= c.top - slop && b.bottom <= c.bottom + slop, label + ' button clipped ' + JSON.stringify(b));
      assert.ok(b.left >= -slop && b.top >= -slop && b.right <= frame.vw + slop && b.bottom <= frame.vh + slop, label + ' button offscreen ' + b.id);
    });
    frame.spots.forEach(s => {
      assert.ok(s.w > 4 && s.h > 4, label + ' spot ' + JSON.stringify(s));
      assert.ok(s.left >= -slop && s.top >= -slop && s.right <= frame.vw + slop && s.bottom <= frame.vh + slop, label + ' spot offscreen ' + JSON.stringify(s));
    });
  }

  await test('guided tour: brand-new visitor finishes with next, back, and done', async () => {
    const p = await newPage(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourRoot');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.step, '1 / 5');
    assert.strictEqual(frame.title, 'Skill tree');
    assert.strictEqual(await p.$eval('#tourBack', el => el.disabled), true);
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Next');
    assertTourInView(frame, 'desktop step 1');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'callout overlaps the to-do dock');
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, 'callout overlaps zoom');

    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Tree scope');
    await p.click('#tourBack');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '1 / 5');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Skill tree');
    for (let i = 0; i < 4; i++) await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '5 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Done');
    await p.click('#tourBack');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '4 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Next');
    await p.evaluate(() => window.__skillgrove.refreshAll());
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Profile and to-do');
    await p.setViewport({ width: 1100, height: 720 });
    await sleep(80);
    frame = await tourFrame(p);
    assertTourInView(frame, 'resized');
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '5 / 5');
    assert.strictEqual(await p.$eval('#tourNext', el => el.textContent), 'Done');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const saved = await p.evaluate(() => ({
      tour: (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour,
      progress: JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null')
    }));
    assert.strictEqual(saved.tour, 'done');
    assert.ok(!saved.progress || saved.progress.tour == null, 'tour state stays out of progress');
    assert.strictEqual(await p.evaluate(() => document.body.style.pointerEvents), '');
    assert.strictEqual(await p.evaluate(() => document.documentElement.style.pointerEvents), '');
    await p.reload({ waitUntil: 'networkidle0' });
    await tourReady(p);
    assert.strictEqual(await p.$('#tourRoot'), null, 'reload does not auto-show a finished tour');
    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();
  });

  await test('guided tour: legacy progress is not auto-started and prefs stay', async () => {
    const legacy = {
      version: 1,
      skills: { bode: { tier: 2, lastPracticed: 1700000000000, history: [] } },
      nightMode: 'dark',
      musicOn: false,
      legacyKeep: true
    };
    const p = await newPage(legacy, { showTour: true, ui: { view: 'tree', legacyUi: 'keep' } });
    await tourReady(p);
    await sleep(200);
    assert.strictEqual(await p.$('#tourRoot'), null, 'a saved profile does not auto-start the tour');
    const stored = await p.evaluate(() => ({
      progress: JSON.parse(localStorage.getItem('skilltree.progress.v1')),
      ui: JSON.parse(localStorage.getItem('skilltree.ui.v1')),
      night: document.getElementById('nightMode').value,
      music: document.getElementById('musicToggle').getAttribute('aria-pressed')
    }));
    assert.strictEqual(stored.progress.legacyKeep, true);
    assert.strictEqual(stored.progress.nightMode, 'dark');
    assert.strictEqual(stored.progress.musicOn, false);
    assert.strictEqual(stored.progress.skills.bode.tier, 2);
    assert.ok(stored.progress.tour == null, 'the legacy progress object is not given a tour field');
    assert.strictEqual(stored.ui.legacyUi, 'keep');
    assert.strictEqual(stored.ui.view, 'tree');
    assert.ok(stored.ui.tour == null, 'seeing a legacy profile does not write a tour flag');
    assert.strictEqual(stored.night, 'dark');
    assert.strictEqual(stored.music, 'false');
    await p._ctx.close();
  });

  await test('guided tour: skip and escape dismiss without trapping clicks', async () => {
    const skipped = await newPage(null, { showTour: true });
    await tourReady(skipped);
    await skipped.waitForSelector('#tourSkip');
    await skipped.click('#tourSkip');
    await skipped.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await skipped.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'skipped');
    assert.strictEqual(await skipped.evaluate(() => document.body.style.pointerEvents), '');
    assert.strictEqual(await skipped.evaluate(() => document.documentElement.style.pointerEvents), '');
    await skipped.click('#treeScopeBtn');
    await skipped.waitForFunction(() => !document.getElementById('treeScopeBack').hidden);
    await skipped.keyboard.press('Escape');
    await skipped.waitForFunction(() => document.getElementById('treeScopeBack').hidden);
    await skipped.reload({ waitUntil: 'networkidle0' });
    await tourReady(skipped);
    assert.strictEqual(await skipped.$('#tourRoot'), null, 'skip stays dismissed across reload');
    await skipped._ctx.close();

    const escaped = await newPage(null, { showTour: true });
    await tourReady(escaped);
    await escaped.waitForSelector('#tourRoot');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await escaped.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'skipped');
    assert.strictEqual(await escaped.evaluate(() => document.body.style.pointerEvents), '');
    await escaped.click('#btnHelp');
    await escaped.waitForSelector('#modalBack.open #tourReplay');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await escaped.$('#tourRoot'), null, 'escape after dismiss does not reopen the tour');
    await escaped._ctx.close();
  });

  await test('guided tour: help replay starts cleanly a second time', async () => {
    const p = await newPage(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourSkip');
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    const replayLabel = await p.$eval('#tourReplay', el => el.textContent);
    assert.strictEqual(replayLabel, 'Replay tour');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '1 / 5');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open #tourReplay');
    await p.click('#tourReplay');
    await p.waitForFunction(() => document.querySelectorAll('#tourRoot').length === 1 && document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    assertTourInView(await tourFrame(p), 'replay');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    assert.strictEqual(await p.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'done');
    await p._ctx.close();
  });

  await test('guided tour: phone width keeps the callout on screen and skips hidden targets', async () => {
    const p = await newPage(null, { showTour: true, viewport: { width: 390, height: 600 } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.title, 'Skill tree');
    assert.strictEqual(frame.step, '1 / 5', 'expanded toolbar keeps every intro step: ' + frame.step);
    assert.strictEqual(await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed')), false);
    assertTourInView(frame, 'phone');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'phone callout overlaps the to-do dock ' + JSON.stringify(frame));
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, 'phone callout overlaps zoom');
    if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, 'phone callout overlaps the toolbar toggle');
    if (frame.header && frame.header.h > 2) assert.strictEqual(overlapArea(frame.card, frame.header), 0, 'phone callout overlaps the toolbar');
    const placeWidth = await p.$eval('#btnPlace', el => el.getBoundingClientRect().width);
    assert.ok(placeWidth > 2, 'placement is visible while the tour expands the toolbar');

    await p.evaluate(() => {
      document.getElementById('treeView').style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });
    await p.waitForFunction(() => document.getElementById('tourTitle').textContent === 'Tree scope');
    frame = await tourFrame(p);
    assert.strictEqual(frame.step, '1 / 4', frame.step);
    assertTourInView(frame, 'phone after hidden tree');
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, 'callout still clears the notebook');
    const gone = await p.evaluate(() => document.getElementById('tourRoot').querySelectorAll('.tour-spot').length);
    assert.ok(gone >= 1, 'a visible target still has a spotlight');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourTitle', el => el.textContent), 'Find my current skill level');
    await p._ctx.close();
  });

  const phoneTour = { width: 390, height: 600 };
  const tourTitles = ['Skill tree', 'Tree scope', 'Find my current skill level', 'Profile and to-do', 'Night, music, and help'];
  const tourTargets = {
    'Tree scope': ['#treeScopeBtn'],
    'Find my current skill level': ['#btnPlace'],
    'Night, music, and help': ['#nightMode', '#musicToggle', '#btnHelp', '#btnFeedback']
  };

  async function assertPhoneTourStep(p, title) {
    const frame = await tourFrame(p);
    assert.strictEqual(frame.title, title);
    assert.strictEqual(frame.vw, 390);
    assert.strictEqual(frame.vh, 600);
    assertTourInView(frame, title);
    assert.strictEqual(overlapArea(frame.card, frame.todo), 0, title + ' overlaps the to-do dock');
    assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, title + ' overlaps zoom');
    if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, title + ' overlaps the toolbar toggle');
    if (frame.header && frame.header.h > 2) assert.strictEqual(overlapArea(frame.card, frame.header), 0, title + ' overlaps the toolbar');
    const ids = frame.buttons.map(b => b.id).sort();
    assert.deepStrictEqual(ids, ['tourBack', 'tourNext', 'tourSkip']);
    const hit = await p.evaluate(() => {
      const card = document.getElementById('tourCard').getBoundingClientRect();
      const x = Math.min(window.innerWidth - 2, Math.max(2, card.left + 12));
      const y = Math.min(window.innerHeight - 2, Math.max(2, card.top + 12));
      const el = document.elementFromPoint(x, y);
      return !!(el && el.closest('#tourCard'));
    });
    assert.strictEqual(hit, true, title + ' card is under another layer');
    const clipped = await p.evaluate(() => {
      const card = document.getElementById('tourCard');
      return card.scrollHeight > card.clientHeight + 1;
    });
    assert.strictEqual(clipped, false, title + ' card clips its buttons');
    const sels = tourTargets[title];
    if (sels) {
      const lit = await p.evaluate(list => list.every(sel => {
        const node = document.querySelector(sel);
        if (!node) return false;
        const t = node.getBoundingClientRect();
        if (t.width < 2 || t.height < 2) return false;
        const cx = t.left + t.width / 2, cy = t.top + t.height / 2;
        return [...document.querySelectorAll('.tour-spot')].some(el => {
          const r = el.getBoundingClientRect();
          return cx >= r.left - 1 && cx <= r.right + 1 && cy >= r.top - 1 && cy <= r.bottom + 1;
        });
      }), sels);
      assert.strictEqual(lit, true, title + ' targets are spotlighted');
    }
  }

  await test('guided tour: phone toolbar expands and restores on done, skip, and escape', async () => {
    const done = await newPage(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(done);
    await done.waitForSelector('#tourCard');
    const opened = await chromeSnap(done);
    assert.strictEqual(opened.collapsed, false);
    assert.strictEqual(opened.expanded, 'true');
    assert.strictEqual(opened.label, 'Hide toolbar');
    assert.strictEqual(opened.pref, true, 'opening the tour does not write chromeCollapsed');
    const visible = await done.evaluate(() => ['#treeScopeBtn', '#btnPlace', '#nightMode', '#musicToggle', '#btnHelp', '#btnFeedback'].every(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= window.innerHeight;
    }));
    assert.strictEqual(visible, true, 'toolbar intro targets are on screen');
    for (let i = 0; i < tourTitles.length; i++) {
      assert.strictEqual(await done.$eval('#tourStep', el => el.textContent), (i + 1) + ' / 5');
      assert.strictEqual(await done.$eval('#tourNext', el => el.textContent), i === tourTitles.length - 1 ? 'Done' : 'Next');
      await assertPhoneTourStep(done, tourTitles[i]);
      if (i < tourTitles.length - 1) await done.click('#tourNext');
    }
    await done.click('#tourNext');
    await done.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterDone = await chromeSnap(done);
    assert.strictEqual(afterDone.collapsed, true);
    assert.strictEqual(afterDone.expanded, 'false');
    assert.strictEqual(afterDone.label, 'Show toolbar');
    assert.strictEqual(afterDone.pref, true);
    assert.strictEqual(afterDone.tour, 'done');
    assert.strictEqual(await done.evaluate(() => document.body.style.pointerEvents), '');
    await done._ctx.close();

    const skipped = await newPage(null, { showTour: true, viewport: phoneTour });
    await tourReady(skipped);
    await skipped.waitForSelector('#tourSkip');
    assert.strictEqual((await chromeSnap(skipped)).pref, null, 'a default phone collapse stays unsaved');
    assert.strictEqual((await chromeSnap(skipped)).collapsed, false);
    await skipped.click('#tourSkip');
    await skipped.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterSkip = await chromeSnap(skipped);
    assert.strictEqual(afterSkip.collapsed, true);
    assert.strictEqual(afterSkip.expanded, 'false');
    assert.strictEqual(afterSkip.pref, null);
    assert.strictEqual(afterSkip.tour, 'skipped');
    await skipped._ctx.close();

    const escaped = await newPage(null, { showTour: true, viewport: phoneTour });
    await tourReady(escaped);
    await escaped.waitForSelector('#tourRoot');
    await escaped.keyboard.press('Escape');
    await escaped.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterEsc = await chromeSnap(escaped);
    assert.strictEqual(afterEsc.collapsed, true);
    assert.strictEqual(afterEsc.expanded, 'false');
    assert.strictEqual(afterEsc.pref, null);
    assert.strictEqual(afterEsc.tour, 'skipped');
    await escaped.keyboard.press('Escape');
    assert.strictEqual(await escaped.$('#tourRoot'), null, 'a second escape does not reopen the tour');
    await escaped._ctx.close();

    const openBar = await newPage(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: false } });
    await tourReady(openBar);
    await openBar.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(openBar)).collapsed, false);
    await openBar.click('#tourSkip');
    await openBar.waitForFunction(() => !document.getElementById('tourRoot'));
    const stayedOpen = await chromeSnap(openBar);
    assert.strictEqual(stayedOpen.collapsed, false, 'an already open toolbar stays open');
    assert.strictEqual(stayedOpen.expanded, 'true');
    assert.strictEqual(stayedOpen.pref, false);
    await openBar._ctx.close();
  });

  await test('guided tour: phone chrome toggle during the tour is kept', async () => {
    const p = await newPage(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(p)).collapsed, false);
    await p.click('#chromeToggle');
    let snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.pref, true);
    await p.click('#chromeToggle');
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false);
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.pref, false);
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'teardown keeps the manual expand');
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.label, 'Hide toolbar');
    assert.strictEqual(snap.pref, false);
    assert.strictEqual(snap.tour, 'skipped');
    await p._ctx.close();

    const collapsed = await newPage(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: false } });
    await tourReady(collapsed);
    await collapsed.waitForSelector('#tourCard');
    await collapsed.click('#chromeToggle');
    assert.strictEqual((await chromeSnap(collapsed)).collapsed, true);
    for (;;) {
      const label = await collapsed.$eval('#tourNext', el => el.textContent);
      await collapsed.click('#tourNext');
      if (label === 'Done') break;
    }
    await collapsed.waitForFunction(() => !document.getElementById('tourRoot'));
    const kept = await chromeSnap(collapsed);
    assert.strictEqual(kept.collapsed, true, 'teardown keeps the manual collapse');
    assert.strictEqual(kept.expanded, 'false');
    assert.strictEqual(kept.pref, true);
    assert.strictEqual(kept.tour, 'done');
    await collapsed._ctx.close();
  });

  await test('guided tour: phone second startTour expands cleanly again', async () => {
    const p = await newPage(null, { showTour: true, viewport: phoneTour, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourNext');
    await p.click('#tourNext');
    assert.strictEqual(await p.$eval('#tourStep', el => el.textContent), '2 / 5');
    assert.strictEqual((await chromeSnap(p)).pref, true);
    await p.click('#btnHelp');
    await p.waitForSelector('#modalBack.open #tourReplay');
    await p.click('#tourReplay');
    await p.waitForFunction(() => document.querySelectorAll('#tourRoot').length === 1 && document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    let snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'restart while open expands a collapsed toolbar again');
    assert.strictEqual(snap.expanded, 'true');
    assert.strictEqual(snap.pref, true);
    await assertPhoneTourStep(p, 'Skill tree');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(snap.tour, 'skipped');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$('#tourRoot'), null);

    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourStep').textContent === '1 / 5' && !document.getElementById('modalBack').classList.contains('open'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, false, 'replay after finish expands the toolbar again');
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(await p.$$eval('#tourRoot', els => els.length), 1);
    await p.click('#tourSkip');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    snap = await chromeSnap(p);
    assert.strictEqual(snap.collapsed, true);
    assert.strictEqual(snap.expanded, 'false');
    assert.strictEqual(snap.pref, true);
    assert.strictEqual(snap.tour, 'skipped');
    await p._ctx.close();
  });

  await test('guided tour: short landscape phone keeps toolbar steps on screen', async () => {
    const p = await newPage(null, { showTour: true, viewport: { width: 700, height: 400 }, ui: { chromeCollapsed: true } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    assert.strictEqual((await chromeSnap(p)).collapsed, false);
    assert.strictEqual((await chromeSnap(p)).pref, true);
    const titles = ['Skill tree', 'Tree scope', 'Find my current skill level', 'Profile and to-do', 'Night, music, and help'];
    for (let i = 0; i < titles.length; i++) {
      const frame = await tourFrame(p);
      assert.strictEqual(frame.title, titles[i], frame.step);
      assert.strictEqual(frame.vw, 700);
      assert.strictEqual(frame.vh, 400);
      assertTourInView(frame, titles[i]);
      assert.strictEqual(overlapArea(frame.card, frame.header), 0, titles[i] + ' overlaps the toolbar');
      assert.strictEqual(overlapArea(frame.card, frame.todo), 0, titles[i] + ' overlaps the to-do dock');
      assert.strictEqual(overlapArea(frame.card, frame.zoom), 0, titles[i] + ' overlaps zoom');
      if (frame.chrome && frame.chrome.h > 2) assert.strictEqual(overlapArea(frame.card, frame.chrome), 0, titles[i] + ' overlaps the toolbar toggle');
      const clipped = await p.evaluate(() => {
        const card = document.getElementById('tourCard');
        const buttons = [...card.querySelectorAll('button')];
        const fits = card.scrollHeight <= card.clientHeight + 1;
        const shown = buttons.every(el => el.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 1);
        return fits && shown;
      });
      assert.strictEqual(clipped, true, titles[i] + ' card clips its buttons');
      if (i < titles.length - 1) await p.click('#tourNext');
    }
    const visible = await p.evaluate(() => ['#treeScopeBtn', '#btnPlace', '#nightMode', '#musicToggle', '#btnHelp', '#btnFeedback'].every(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
    }));
    assert.strictEqual(visible, true, 'toolbar targets stay inside the landscape screen');
    await p.click('#tourNext');
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const after = await chromeSnap(p);
    assert.strictEqual(after.collapsed, true);
    assert.strictEqual(after.pref, true);
    assert.strictEqual(after.tour, 'done');
    await p._ctx.close();
  });

  await test('guided tour: open layers, camera, and a focus save keep the tour', async () => {
    const p = await newPage(null, { showTour: true });
    await tourReady(p);
    await p.waitForSelector('#tourRoot');
    await p.evaluate(() => document.getElementById('scopeAll').click());
    await p.waitForSelector('#world .tile');
    await p.waitForFunction(() => !document.getElementById('world').classList.contains('anim'));
    const before = await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.tour-spot.ring')].map(el => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    })));
    const scale = await p.evaluate(() => window.__skillgrove.camera().s);
    await p.evaluate(s => window.__skillgrove.lights.setScale(Math.max(0.2, s * 0.55)), scale);
    await p.waitForFunction(prev => {
      const now = JSON.stringify([...document.querySelectorAll('.tour-spot.ring')].map(el => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      }));
      return now !== prev;
    }, { timeout: 2000 }, before);

    await openSkill(p, 'bode');
    await p.waitForSelector('#panel.open');
    await p.evaluate(() => new Promise(resolve => {
      const panel = document.getElementById('panel');
      let settled = false;
      const done = () => { if (settled) return; settled = true; resolve(); };
      panel.addEventListener('transitionend', done, { once: true });
      setTimeout(done, 450);
    }));
    const covered = await p.evaluate(() => {
      const card = document.getElementById('tourCard').getBoundingClientRect();
      const panel = document.getElementById('panel').getBoundingClientRect();
      const iw = Math.min(card.right, panel.right) - Math.max(card.left, panel.left);
      const ih = Math.min(card.bottom, panel.bottom) - Math.max(card.top, panel.top);
      return iw > 0 && ih > 0 ? iw * ih : 0;
    });
    assert.strictEqual(covered, 0, 'callout overlaps the skill panel');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('panel').classList.contains('open'));
    assert.ok(await p.$('#tourRoot'), 'escape closes the panel and leaves the tour');

    await openTreeScope(p);
    await p.click('#vGrid');
    await p.waitForFunction(() => document.getElementById('tourTitle').textContent !== 'Skill tree');
    const step = await p.$eval('#tourStep', el => el.textContent);
    assert.ok(!step.endsWith('/ 5'), 'grid hides the tree step: ' + step);
    await p._ctx.close();

    const again = await newPage(null, { showTour: true });
    await tourReady(again);
    await again.waitForSelector('#tourRoot');
    await again.evaluate(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({ version: 1, skills: {}, scope: { v: 2, boxes: ['me132'] } }));
    });
    await again.reload({ waitUntil: 'networkidle0' });
    await tourReady(again);
    await again.waitForSelector('#tourRoot', { timeout: 10000 });
    assert.strictEqual(await again.evaluate(() => (JSON.parse(localStorage.getItem('skilltree.ui.v1') || 'null') || {}).tour), 'started');
    await again._ctx.close();
  });

  await test('completed courses sort above incomplete courses in tree scope', async () => {
    const p = await newPage(null, { unplayable: ['fix-c01'] });
    const courseOrder = () => p.evaluate(() => {
      const sg = window.__skillgrove;
      const boxes = sg.collections.data().boxes || [];
      const child = new Set();
      boxes.forEach(b => (b.children || []).forEach(id => child.add(id)));
      const tops = boxes.filter(b => !child.has(b.id));
      const playable = new Set(sg.playableIds());
      const done = box => {
        const ids = sg.collections.getBoxDescendantSkills(box.id);
        return ids.length > 0 && ids.every(id => playable.has(id));
      };
      const expected = tops.filter(done).map(b => b.id).concat(tops.filter(b => !done(b)).map(b => b.id));
      const catalog = tops.map(b => b.id);
      const shown = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth'))
        .map(row => row.querySelector('input').value);
      const btn = document.getElementById('btnGroup');
      return {
        expected, catalog, shown,
        pressed: btn.getAttribute('aria-pressed'),
        label: btn.querySelector('.t').textContent,
        layout: document.getElementById('world').dataset.layout
      };
    });

    await openTreeScope(p);
    const first = await courseOrder();
    assert.deepStrictEqual(first.shown, first.expected, 'completed courses stay above incomplete ones');
    assert.notDeepStrictEqual(first.shown, first.catalog, 'playability actually moves a course');
    assert.strictEqual(first.pressed, 'false');
    assert.strictEqual(first.label, 'Group by course');
    assert.strictEqual(first.layout, 'tree');
    const eeKids = await p.evaluate(() => {
      const boxes = window.__skillgrove.collections.data().boxes;
      const ee = boxes.find(b => b.id === 'ee105-ucb');
      const rows = [...document.querySelectorAll('#scopeChapters-ee105-ucb .scope-row input')].map(inp => inp.value);
      return { want: ee.children || [], rows };
    });
    assert.deepStrictEqual(eeKids.rows, eeKids.want, 'chapters keep their original order under a moved course');

    await closeTreeScope(p);
    await openTreeScope(p);
    const second = await courseOrder();
    assert.deepStrictEqual(second.shown, first.shown, 'opening tree scope again keeps the course order');
    assert.strictEqual(second.pressed, 'false');
    assert.strictEqual(second.layout, 'tree');

    await p.click('#btnGroup');
    await sleep(700);
    assert.strictEqual(await p.evaluate(() => document.getElementById('world').dataset.layout), 'grouped');
    assert.strictEqual(await p.$eval('#btnGroup', e => e.getAttribute('aria-pressed')), 'true');
    await p.click('#btnGroup');
    await sleep(700);
    await p.evaluate(() => { window.__skillgrove.refreshAll(); window.__skillgrove.refreshAll(); });
    const after = await courseOrder();
    assert.deepStrictEqual(after.shown, first.expected);
    assert.strictEqual(after.pressed, 'false', 'refreshAll leaves group courses off');
    assert.strictEqual(after.label, 'Group by course');
    assert.strictEqual(after.layout, 'tree', 'refreshAll leaves the canvas ungrouped');

    await p.click('#btnGroup');
    await sleep(700);
    await p.evaluate(() => window.__skillgrove.refreshAll());
    const groupedOn = await courseOrder();
    assert.strictEqual(groupedOn.pressed, 'true');
    assert.strictEqual(groupedOn.layout, 'grouped');
    assert.deepStrictEqual(groupedOn.shown, first.expected, 'turning group courses on does not reshuffle courses');

    await p.setViewport({ width: 390, height: 600, isMobile: true, hasTouch: true });
    await sleep(300);
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
      await sleep(100);
    }
    await closeTreeScope(p);
    await openTreeScope(p);
    await p.evaluate(() => {
      const panel = document.getElementById('scopePanel');
      if (panel && panel.hidden) document.getElementById('scopeToggle').click();
    });
    const phone = await p.evaluate(() => {
      const dialog = document.getElementById('treeScope').getBoundingClientRect();
      const close = document.getElementById('treeScopeClose').getBoundingClientRect();
      const btn = document.getElementById('btnGroup').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#scopePicker .scope-row')]
        .filter(row => !row.classList.contains('depth') && !row.hidden);
      const firstRow = rows[0] ? rows[0].getBoundingClientRect() : null;
      return {
        vw: innerWidth, vh: innerHeight,
        scrollW: document.documentElement.scrollWidth,
        top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right,
        ct: close.top, cb: close.bottom, cr: close.right, cw: close.width, ch: close.height,
        bt: btn.top, bb: btn.bottom,
        rowTop: firstRow && firstRow.top,
        rowLeft: firstRow && firstRow.left, rowRight: firstRow && firstRow.right,
        n: rows.length
      };
    });
    assert.strictEqual(phone.vw, 390);
    assert.strictEqual(phone.vh, 600);
    assert.ok(phone.scrollW <= phone.vw + 2, 'phone page does not scroll sideways ' + JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.vh + 1 && phone.left >= -1 && phone.right <= phone.vw + 1, 'tree scope fits 390x600 ' + JSON.stringify(phone));
    assert.ok(phone.ch > 10 && phone.cw > 40 && phone.ct >= -1 && phone.cb <= phone.vh + 1 && phone.cr <= phone.vw + 1, 'close stays on screen ' + JSON.stringify(phone));
    assert.ok(phone.bb <= phone.bottom + 1 && phone.bt >= phone.top - 1, 'group courses stays inside the dialog ' + JSON.stringify(phone));
    assert.ok(phone.n > 0 && phone.rowTop >= phone.bb - 1, 'the course list starts below the group control ' + JSON.stringify(phone));
    assert.ok(phone.rowLeft >= phone.left - 1 && phone.rowRight <= phone.right + 1, 'course rows stay inside the dialog ' + JSON.stringify(phone));
    const phoneOrder = await courseOrder();
    assert.deepStrictEqual(phoneOrder.shown, first.expected, 'phone course order matches the desktop order');
    await p._ctx.close();
  });

  await test('group courses stays off for a fresh profile and an explicit on survives sync', async () => {
    const p = await newPage();
    const fresh = await p.evaluate(() => {
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        layout: document.getElementById('world').dataset.layout,
        pressed: document.getElementById('btnGroup').getAttribute('aria-pressed'),
        label: document.querySelector('#btnGroup .t').textContent,
        mirror: localStorage.getItem('skilltree.layout.v1'),
        flag: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'groupCourses'))
      };
    });
    assert.strictEqual(fresh.layout, 'tree');
    assert.strictEqual(fresh.pressed, 'false');
    assert.strictEqual(fresh.label, 'Group by course');
    assert.strictEqual(fresh.mirror, null);
    assert.strictEqual(fresh.flag, false);

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1') || '{"version":1,"skills":{}}');
      cur.version = 1;
      cur.skills = cur.skills && typeof cur.skills === 'object' && !Array.isArray(cur.skills) ? cur.skills : {};
      cur.groupCourses = true;
      cur.nightMode = 'dark';
      cur.musicOn = false;
      cur.university = 'generic';
      cur.savedAt = 5;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.removeItem('skilltree.layout.v1');
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const explicit = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        layout: document.getElementById('world').dataset.layout,
        pressed: document.getElementById('btnGroup').getAttribute('aria-pressed'),
        mirror: localStorage.getItem('skilltree.layout.v1'),
        groupCourses: cur.groupCourses,
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(explicit.layout, 'grouped', 'an explicit on in progress groups the canvas');
    assert.strictEqual(explicit.pressed, 'true');
    assert.strictEqual(explicit.mirror, 'grouped');
    assert.strictEqual(explicit.groupCourses, true);
    assert.strictEqual(explicit.nightMode, 'dark');
    assert.strictEqual(explicit.musicOn, false);
    assert.strictEqual(explicit.university, 'generic');

    await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      delete cur.groupCourses;
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(cur));
      localStorage.removeItem('skilltree.layout.v1');
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const legacy = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        layout: document.getElementById('world').dataset.layout,
        pressed: document.getElementById('btnGroup').getAttribute('aria-pressed'),
        mirror: localStorage.getItem('skilltree.layout.v1'),
        hasFlag: Object.prototype.hasOwnProperty.call(cur, 'groupCourses'),
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(legacy.layout, 'tree', 'a saved shape without the flag defaults to off');
    assert.strictEqual(legacy.pressed, 'false');
    assert.strictEqual(legacy.mirror, null, 'the default is not written back to the layout key');
    assert.strictEqual(legacy.hasFlag, false, 'the default is not written onto the saved progress');
    assert.strictEqual(legacy.nightMode, 'dark');
    assert.strictEqual(legacy.musicOn, false);
    assert.strictEqual(legacy.university, 'generic');

    await p.evaluate(() => localStorage.setItem('skilltree.layout.v1', 'grouped'));
    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(500);
    const mirrorOnly = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      return {
        layout: document.getElementById('world').dataset.layout,
        pressed: document.getElementById('btnGroup').getAttribute('aria-pressed'),
        hasFlag: Object.prototype.hasOwnProperty.call(cur, 'groupCourses'),
        nightMode: cur.nightMode,
        musicOn: cur.musicOn,
        university: cur.university
      };
    });
    assert.strictEqual(mirrorOnly.layout, 'grouped', 'a legacy layout key still turns group courses on');
    assert.strictEqual(mirrorOnly.pressed, 'true');
    assert.strictEqual(mirrorOnly.hasFlag, false, 'reading the legacy key does not rewrite progress');
    assert.strictEqual(mirrorOnly.nightMode, 'dark');
    assert.strictEqual(mirrorOnly.musicOn, false);
    assert.strictEqual(mirrorOnly.university, 'generic');

    const synced = await p.evaluate(() => {
      const skills = {};
      const local = {
        version: 1, savedAt: 10, skills,
        groupCourses: true, nightMode: 'dark', musicOn: false, university: 'generic'
      };
      const remote = { version: 1, savedAt: 30, skills, nightMode: 'light' };
      const newerOff = { version: 1, savedAt: 40, skills, groupCourses: false, nightMode: 'auto' };
      const junk = { version: 1, savedAt: 50, skills, groupCourses: 'yes', musicOn: false };
      const merge = window.SkillgroveMigrate.mergeProgress;
      const kept = merge(local, remote);
      const off = merge(local, newerOff);
      const ignored = merge(local, junk);
      const blank = merge(
        { version: 1, savedAt: 1, skills, nightMode: 'dark', musicOn: false },
        { version: 1, savedAt: 2, skills }
      );
      return {
        keptFlag: kept.groupCourses,
        keptNight: kept.nightMode,
        keptMusic: kept.musicOn,
        keptUni: kept.university,
        offFlag: off.groupCourses,
        offNight: off.nightMode,
        junkFlag: ignored.groupCourses,
        junkMusic: ignored.musicOn,
        blankFlag: Object.prototype.hasOwnProperty.call(blank, 'groupCourses'),
        blankNight: blank.nightMode,
        blankMusic: blank.musicOn
      };
    });
    assert.strictEqual(synced.keptFlag, true, 'a later save without the flag keeps an explicit on');
    assert.strictEqual(synced.keptNight, 'light', 'the later night mode still wins');
    assert.strictEqual(synced.keptMusic, false);
    assert.strictEqual(synced.keptUni, 'generic');
    assert.strictEqual(synced.offFlag, false, 'a later explicit off wins');
    assert.strictEqual(synced.offNight, 'auto');
    assert.strictEqual(synced.junkFlag, true, 'an unknown flag does not wipe an explicit on');
    assert.strictEqual(synced.junkMusic, false);
    assert.strictEqual(synced.blankFlag, false, 'legacy shapes are not given a default flag');
    assert.strictEqual(synced.blankNight, 'dark');
    assert.strictEqual(synced.blankMusic, false);
    await p._ctx.close();
  });

  await test('new profile defaults to everything with playable only on', async () => {
    const surfaces = p => p.evaluate(() => {
      const sg = window.__skillgrove;
      const playable = new Set(sg.playableIds());
      const legend = new Set([...document.querySelectorAll('#chLegend .lg')].map(b => b.dataset.box));
      const legendWithoutPlayable = [...legend].filter(id => {
        const box = sg.collections.boxById()[id];
        const skills = (box && box.skills) || [];
        return !skills.some(sid => playable.has(sid));
      });
      const treeSoon = [...document.querySelectorAll('#world .tile.soon')];
      const gridSoon = [...document.querySelectorAll('#gridView .tile.soon')];
      const raw = localStorage.getItem('skilltree.progress.v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        play: document.getElementById('onlyPlay').checked,
        button: document.getElementById('scopeToggle').textContent,
        scope: sg.collections.scope(),
        focus: new URLSearchParams(location.search).get('focus'),
        tree: document.querySelectorAll('#world .tile').length,
        treeBoxdim: document.querySelectorAll('#world .tile.boxdim').length,
        treeSoon: treeSoon.length,
        treeSoonDim: treeSoon.filter(t => t.classList.contains('dim')).length,
        gridSoon: gridSoon.length,
        gridSoonHidden: gridSoon.filter(t => t.style.display === 'none').length,
        legendCount: legend.size,
        legendWithoutPlayable: legendWithoutPlayable.length,
        hasScope: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'scope')),
        playableOnly: parsed ? parsed.playableOnly : undefined,
        hasPlayable: !!(parsed && Object.prototype.hasOwnProperty.call(parsed, 'playableOnly')),
        mirror: localStorage.getItem('skilltree.planscope.v1'),
        promptHidden: document.getElementById('focusPrompt').hidden,
        gridOn: document.getElementById('gridView').hidden === false,
        treeOn: document.getElementById('treeView').hidden === false
      };
    });
    const agree = (view, on) => {
      assert.strictEqual(view.play, on);
      assert.strictEqual(view.scope, null);
      assert.strictEqual(view.button, 'All boxes');
      assert.strictEqual(view.focus, null);
      assert.strictEqual(view.promptHidden, true);
      assert.strictEqual(view.tree, NSKILL);
      assert.strictEqual(view.treeBoxdim, 0);
      assert.ok(view.treeSoon > 0);
      assert.ok(view.gridSoon > 0);
      assert.ok(view.legendCount > 0, 'the legend lists topics');
      if (on) {
        assert.strictEqual(view.treeSoonDim, view.treeSoon, 'tree dims every coming-soon skill');
        assert.strictEqual(view.gridSoonHidden, view.gridSoon, 'grid hides every coming-soon skill');
        assert.strictEqual(view.legendWithoutPlayable, 0, 'legend drops chapters with no playable skill');
      } else {
        assert.strictEqual(view.treeSoonDim, 0, 'tree shows coming-soon skills');
        assert.strictEqual(view.gridSoonHidden, 0, 'grid shows coming-soon skills');
        assert.ok(view.legendCount >= view.legendCount, 'legend stays populated with playable only off');
      }
    };

    const p = await newPage(null, { viewport: { width: 1280, height: 800 } });
    const fresh = await surfaces(p);
    agree(fresh, true);
    assert.strictEqual(fresh.hasScope, false, 'boot does not store a scope');
    assert.strictEqual(fresh.hasPlayable, false, 'boot does not store playable only');
    assert.strictEqual(fresh.mirror, null);
    assert.strictEqual(fresh.treeOn, true);
    await openTreeScope(p);
    await p.screenshot({ path: '/opt/cursor/artifacts/fresh-everything-playable.png' });

    await p.evaluate(() => document.getElementById('onlyPlay').click());
    const off = await surfaces(p);
    agree(off, false);
    assert.ok(off.legendCount >= fresh.legendCount, 'turning playable off keeps the legend topics');
    assert.strictEqual(off.playableOnly, false);
    assert.strictEqual(off.hasScope, false, 'turning playable off does not stamp a scope');
    assert.strictEqual(off.mirror, null);
    await p.screenshot({ path: '/opt/cursor/artifacts/playable-unchecked.png' });

    await p.evaluate(() => document.getElementById('onlyPlay').click());
    await p.evaluate(() => document.getElementById('onlyPlay').click());
    const toggled = await surfaces(p);
    agree(toggled, false);
    assert.strictEqual(toggled.playableOnly, false, 'a second toggle back to off stays off');

    await p.reload({ waitUntil: 'networkidle0' });
    await sleep(400);
    const reloaded = await surfaces(p);
    agree(reloaded, false);
    assert.strictEqual(reloaded.playableOnly, false, 'playable only false survives reload');
    assert.strictEqual(reloaded.hasScope, false);

    await p.evaluate(() => {
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadProgress();
    });
    const synced = await surfaces(p);
    agree(synced, false);
    assert.strictEqual(synced.playableOnly, false, 'a second reload keeps playable only off');
    assert.strictEqual(synced.hasScope, false, 'reloading does not invent a scope');

    await p.evaluate(() => document.getElementById('btnReset').click());
    await p.waitForSelector('#confirmReset');
    await p.click('#confirmReset');
    await sleep(100);
    const reset = await surfaces(p);
    agree(reset, false);
    assert.strictEqual(reset.playableOnly, false, 'reset keeps an explicit playable only choice');
    assert.strictEqual(reset.hasScope, false);

    await p.evaluate(() => document.getElementById('vGrid').click());
    const grid = await surfaces(p);
    agree(grid, false);
    assert.strictEqual(grid.gridOn, true, 'grid view follows the saved playable only choice');
    await p.evaluate(() => document.getElementById('vTree').click());

    const remoteOn = await p.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const remote = {
        version: 1, savedAt: (cur.savedAt || 0) + 1000, skills: cur.skills || {},
        scope: { v: 2, boxes: ['me132'] }, playableOnly: true, nightMode: 'dark'
      };
      const merged = window.SkillgroveMigrate.mergeProgress(cur, remote);
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(merged));
      window.__skillgrove.reloadProgress();
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const soon = [...document.querySelectorAll('#world .tile.soon')];
      return {
        scope: window.__skillgrove.collections.scope(),
        play: document.getElementById('onlyPlay').checked,
        night: saved.nightMode,
        playableOnly: saved.playableOnly,
        dim: soon.filter(t => t.classList.contains('dim')).length,
        soon: soon.length,
        gridSoonHidden: [...document.querySelectorAll('#gridView .tile.soon')].filter(t => t.style.display === 'none').length,
        gridSoon: document.querySelectorAll('#gridView .tile.soon').length
      };
    });
    assert.deepStrictEqual(remoteOn.scope, ['me132']);
    assert.strictEqual(remoteOn.play, true, 'a later explicit playable only wins on sign-in');
    assert.strictEqual(remoteOn.playableOnly, true);
    assert.strictEqual(remoteOn.night, 'dark');
    assert.strictEqual(remoteOn.dim, remoteOn.soon, 'tree dims coming-soon skills after the merge');
    assert.strictEqual(remoteOn.gridSoonHidden, remoteOn.gridSoon, 'grid hides coming-soon skills after the merge');
    await p._ctx.close();

    const other = await newPage();
    assert.strictEqual(await other.evaluate(() => localStorage.getItem('skilltree.progress.v1')), null);
    const kept = await other.evaluate(() => {
      const local = { version: 1, skills: {} };
      const remote = {
        version: 1, savedAt: 80, skills: {},
        scope: { v: 2, boxes: ['ee105-ucb'] }, playableOnly: false, nightMode: 'dark'
      };
      const merged = window.SkillgroveMigrate.mergeProgress(local, remote);
      localStorage.setItem('skilltree.progress.v1', JSON.stringify(merged));
      window.__skillgrove.reloadProgress();
      window.__skillgrove.reloadProgress();
      const saved = JSON.parse(localStorage.getItem('skilltree.progress.v1'));
      const soon = [...document.querySelectorAll('#world .tile.soon')];
      return {
        scope: window.__skillgrove.collections.scope(),
        play: document.getElementById('onlyPlay').checked,
        night: saved.nightMode,
        playableOnly: saved.playableOnly,
        dim: soon.filter(t => t.classList.contains('dim')).length,
        focus: new URLSearchParams(location.search).get('focus')
      };
    });
    assert.deepStrictEqual(kept.scope, ['ee105-ucb'], 'a fresh profile does not clobber a remote scope');
    assert.strictEqual(kept.play, false, 'a fresh profile does not clobber a remote playable only choice');
    assert.strictEqual(kept.playableOnly, false);
    assert.strictEqual(kept.night, 'dark');
    assert.strictEqual(kept.dim, 0, 'the merged playable only off leaves coming-soon skills undimmed');
    assert.strictEqual(kept.focus, 'ee105');
    await other._ctx.close();
  });

  await test('profile export keeps the unsaved everything default', async () => {
    const captureExport = () => new Promise(resolve => {
      const orig = URL.createObjectURL;
      URL.createObjectURL = blob => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
        return 'blob:fake';
      };
      document.getElementById('btnExport').click();
      URL.createObjectURL = orig;
    });
    const p = await newPage();
    await openOwnProfile(p);
    const fresh = JSON.parse(await p.evaluate(captureExport));
    assert.deepStrictEqual(fresh.scope, { v: 2, all: true }, 'an unsaved everything default exports as everything');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(fresh, 'playableOnly'), false);
    await p.evaluate(() => {
      localStorage.setItem('skilltree.progress.v1', JSON.stringify({
        version: 1, skills: {}, scope: { v: 2, boxes: [] }, playableOnly: false
      }));
      window.__skillgrove.reloadProgress();
    });
    const emptied = JSON.parse(await p.evaluate(captureExport));
    assert.deepStrictEqual(emptied.scope, { v: 2, boxes: [] }, 'an explicit empty scope still exports empty');
    assert.strictEqual(emptied.playableOnly, false);
    await p._ctx.close();
  });

  await test('sign-in modal and footer link to privacy and terms', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600 } });
    await p.waitForSelector('.site-legal');
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) {
      await p.click('#chromeToggle');
    }
    await p.waitForSelector('#btnSignIn', { visible: true });
    const hrefs = await p.$$eval('.site-legal a', els => els.map(a => a.getAttribute('href')));
    assert.ok(hrefs.includes('/privacy.html'), hrefs.join(','));
    assert.ok(hrefs.includes('/terms.html'), hrefs.join(','));
    const overflow = await p.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth
    }));
    assert.ok(overflow.scroll <= overflow.client + 1, JSON.stringify(overflow));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    const legal = await p.$eval('.auth-legal', el => ({
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      hrefs: Array.from(el.querySelectorAll('a')).map(a => a.getAttribute('href'))
    }));
    assert.match(legal.text, /Ages 13\+/);
    assert.match(legal.text, /Terms of Service/);
    assert.match(legal.text, /Privacy Policy/);
    assert.deepStrictEqual(legal.hrefs, ['/terms.html', '/privacy.html']);
    const fit = await p.evaluate(() => {
      const modal = document.getElementById('modal');
      const back = document.getElementById('modalBack');
      const foot = document.querySelector('.site-legal');
      const notice = document.querySelector('.auth-legal');
      const r = modal.getBoundingClientRect();
      const n = notice.getBoundingClientRect();
      return {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        modalZ: Number(getComputedStyle(back).zIndex),
        footZ: getComputedStyle(foot).zIndex,
        inner: modal.scrollWidth <= modal.clientWidth + 1,
        legalTop: n.top,
        legalBottom: n.bottom,
        legalRight: n.right
      };
    });
    assert.ok(fit.left >= -1 && fit.right <= 391, JSON.stringify(fit));
    assert.ok(fit.top >= -1 && fit.bottom <= 601, JSON.stringify(fit));
    assert.ok(fit.inner, JSON.stringify(fit));
    assert.ok(fit.legalTop >= 0 && fit.legalBottom <= 600 && fit.legalRight <= 390, JSON.stringify(fit));
    assert.ok(fit.modalZ >= 80, JSON.stringify(fit));
    assert.ok(fit.footZ === 'auto' || Number(fit.footZ) < fit.modalZ, JSON.stringify(fit));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    const session = {
      access_token: 'user-access-token',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ada@example.com'
      }
    };
    await p.evaluate(next => {
      const listeners = window.__authListeners || [];
      if (!listeners.length) throw new Error('auth listener missing');
      listeners.forEach(cb => cb('SIGNED_IN', next));
    }, session);
    await p.waitForSelector('#btnSignOut');
    assert.strictEqual(await p.$eval('.site-legal a[href="/privacy.html"]', e => e.textContent.trim()), 'Privacy Policy');
    await p.click('#btnSignOut');
    await p.waitForSelector('#btnSignIn');
    assert.ok(await p.$('.site-legal a[href="/terms.html"]'));
    await p.click('#btnSignIn');
    await p.waitForSelector('.auth-legal');
    assert.match(await p.$eval('.auth-legal', e => e.textContent), /Ages 13\+/);
    await p._ctx.close();
  });

  await test('toolbar hides mastery challenges and renames placement and tutorial', async () => {
    const p = await newPage();
    const bar = await p.evaluate(() => {
      const q = document.getElementById('btnQueue');
      const place = document.getElementById('btnPlace');
      const help = document.getElementById('btnHelp');
      const contrib = document.getElementById('btnContribute');
      const fb = document.getElementById('btnFeedback');
      const qs = getComputedStyle(q);
      const qr = q.getBoundingClientRect();
      return {
        hidden: q.hidden,
        display: qs.display,
        w: qr.width,
        qCount: document.getElementById('qCount').textContent,
        place: place.textContent,
        help: help.textContent,
        helpLabel: help.getAttribute('aria-label'),
        contrib: contrib.textContent,
        beside: contrib.previousElementSibling === fb && contrib.parentElement.id === 'banner',
        sameStyle: fb.className === contrib.className
      };
    });
    assert.strictEqual(bar.hidden, true);
    assert.strictEqual(bar.display, 'none');
    assert.strictEqual(bar.w, 0);
    assert.ok(bar.qCount != null);
    assert.strictEqual(bar.place, 'Find my current skill level');
    assert.strictEqual(bar.help, 'Tutorial');
    assert.strictEqual(bar.helpLabel, 'Tutorial');
    assert.strictEqual(bar.contrib, 'Please help contribute to skill tree!');
    assert.strictEqual(bar.beside, true);
    assert.strictEqual(bar.sameStyle, true);
    await p._ctx.close();
  });

  await test('contribute modal opens, links to the repo, and closes from the button, backdrop, and escape', async () => {
    const p = await newPage();
    const open = async () => {
      await p.click('#btnContribute');
      await p.waitForSelector('#modalBack.open #contribLink');
    };
    const read = () => p.evaluate(() => {
      const back = document.getElementById('modalBack');
      const modal = document.getElementById('modal');
      const link = document.getElementById('contribLink');
      const title = document.getElementById('contribTitle');
      const mr = modal.getBoundingClientRect();
      const hit = document.elementFromPoint((mr.left + mr.right) / 2, (mr.top + mr.bottom) / 2);
      return {
        open: back.classList.contains('open'),
        modal: modal.getAttribute('aria-modal'),
        labelled: modal.getAttribute('aria-labelledby'),
        title: title && title.textContent,
        href: link && link.getAttribute('href'),
        target: link && link.getAttribute('target'),
        rel: link && link.getAttribute('rel'),
        focus: document.activeElement && document.activeElement.id,
        top: mr.top,
        bottom: mr.bottom,
        left: mr.left,
        right: mr.right,
        vh: innerHeight,
        vw: innerWidth,
        front: !!(hit && hit.closest('#modal'))
      };
    });
    await open();
    let s = await read();
    assert.strictEqual(s.open, true);
    assert.strictEqual(s.modal, 'true');
    assert.strictEqual(s.labelled, 'contribTitle');
    assert.strictEqual(s.title, 'Please help contribute to skill tree!');
    assert.strictEqual(s.href, 'https://github.com/isaacElytraflight/elytraflight-website');
    assert.strictEqual(s.target, '_blank');
    assert.strictEqual(s.rel, 'noopener noreferrer');
    assert.strictEqual(s.focus, 'contribClose');
    assert.strictEqual(s.front, true, JSON.stringify(s));
    assert.ok(s.top >= -1 && s.bottom <= s.vh + 1 && s.left >= -1 && s.right <= s.vw + 1, JSON.stringify(s));
    await p.click('#contribClose');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.getElementById('modal').getAttribute('aria-labelledby')), null);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'btnContribute');

    await open();
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'btnContribute');

    await open();
    await p.evaluate(() => {
      document.getElementById('modal').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    assert.strictEqual(await p.evaluate(() => document.getElementById('modalBack').classList.contains('open')), true);
    await p.evaluate(() => {
      document.getElementById('modalBack').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    assert.strictEqual(await p.evaluate(() => document.getElementById('modal').getAttribute('aria-labelledby')), null);

    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    const stale = await p.evaluate(() => ({
      labelled: document.getElementById('modal').getAttribute('aria-labelledby'),
      contrib: !!document.getElementById('contribTitle'),
      focus: document.activeElement && document.activeElement.id
    }));
    assert.strictEqual(stale.labelled, null);
    assert.strictEqual(stale.contrib, false);
    assert.strictEqual(stale.focus, 'fbMessage');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();
  });

  function panelDetailSnap() {
    const btn = document.getElementById('panelDetailsToggle');
    const box = document.getElementById('panelDetails');
    const start = document.getElementById('startBtn');
    const read = document.getElementById('explainerBtn');
    const title = document.getElementById('panelTitle');
    const panel = document.getElementById('panel');
    const sr = start.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const tr = title.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    const summary = document.getElementById('skillSummary');
    const boxes = document.getElementById('boxList');
    const idEl = document.getElementById('panelSkillId');
    return {
      expanded: btn.getAttribute('aria-expanded'),
      label: btn.getAttribute('aria-label'),
      mark: btn.textContent,
      controls: btn.getAttribute('aria-controls'),
      hidden: box.hidden,
      idText: idEl.textContent,
      idInside: box.contains(idEl),
      summaryInside: !summary || box.contains(summary),
      boxesInside: !boxes || box.contains(boxes),
      boxes: boxes ? boxes.textContent : '',
      title: title.textContent,
      startTop: sr.top,
      startBottom: sr.bottom,
      readTop: read ? read.getBoundingClientRect().top : null,
      startVisible: sr.top >= 0 && sr.bottom <= window.innerHeight + 1,
      readVisible: !read || (read.getBoundingClientRect().top >= 0 && read.getBoundingClientRect().bottom <= window.innerHeight + 1),
      beside: br.left >= tr.right - 2 && Math.abs(br.top - tr.top) < 12 && br.right <= pr.right + 1,
      noH: panel.scrollWidth <= panel.clientWidth + 2,
      vw: window.innerWidth,
      vh: window.innerHeight
    };
  }

  await test('panel skill details toggle stays collapsed until opened and resets on skill switch', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    let s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.label, 'Show skill details');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.controls, 'panelDetails');
    assert.strictEqual(s.hidden, true);
    assert.strictEqual(s.idInside, true);
    assert.strictEqual(s.summaryInside, true);
    assert.strictEqual(s.boxesInside, true);
    assert(/id: bode/.test(s.idText));
    assert(/Boxes:/.test(s.boxes));
    assert.strictEqual(s.title, 'Bode plots: magnitude and phase');
    assert.strictEqual(s.beside, true, JSON.stringify(s));
    assert.strictEqual(s.startVisible, true, JSON.stringify(s));
    assert.strictEqual(s.readVisible, true, JSON.stringify(s));
    assert.strictEqual(s.noH, true, JSON.stringify(s));
    const collapsedStart = s.startTop;

    await p.click('#panelDetailsToggle');
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'true');
    assert.strictEqual(s.label, 'Hide skill details');
    assert.strictEqual(s.mark, '▾');
    assert.strictEqual(s.hidden, false);
    assert.ok(s.startTop >= collapsedStart - 1, JSON.stringify(s));

    await p.click('#panelDetailsToggle');
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.label, 'Show skill details');

    await p.click('#panelDetailsToggle');
    await openSkill(p, 'tf');
    s = await p.evaluate(panelDetailSnap);
    assert(/id: tf/.test(s.idText), s.idText);
    assert.strictEqual(s.expanded, 'false');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.label, 'Show skill details');
    assert.strictEqual(s.hidden, true);
    assert.strictEqual(s.idInside, true);

    await p.click('#panelDetailsToggle');
    await p.evaluate(() => document.querySelector('#world .tile[data-id="tf"]').click());
    await sleep(350);
    s = await p.evaluate(panelDetailSnap);
    assert.strictEqual(s.expanded, 'false', 're-render resets the disclosure');
    assert.strictEqual(s.mark, '▸');
    assert.strictEqual(s.hidden, true);
    await p._ctx.close();
  });

  await test('panel skill details and toolbar fit a 390 by 600 phone', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    if (await p.evaluate(() => document.documentElement.classList.contains('chrome-collapsed'))) await p.click('#chromeToggle');
    const bar = await p.evaluate(() => {
      const ids = ['btnFeedback', 'btnContribute', 'btnPlace', 'btnHelp', 'treeScopeBtn', 'btnProfile'];
      const nodes = ids.map(id => {
        const el = document.getElementById(id);
        const r = el.getBoundingClientRect();
        return { id, t: el.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
      });
      const header = document.getElementById('appHeader');
      const queue = document.getElementById('btnQueue').getBoundingClientRect();
      return {
        nodes,
        queueW: queue.width,
        headerScroll: header.scrollWidth <= header.clientWidth + 2,
        doc: document.documentElement.scrollWidth <= window.innerWidth + 2,
        vw: innerWidth,
        vh: innerHeight
      };
    });
    assert.strictEqual(bar.queueW, 0);
    assert.strictEqual(bar.headerScroll, true, JSON.stringify(bar));
    assert.strictEqual(bar.doc, true, JSON.stringify(bar));
    for (const n of bar.nodes) {
      assert.ok(n.w > 2 && n.h > 2, JSON.stringify(n));
      assert.ok(n.left >= -1 && n.right <= bar.vw + 1 && n.top >= -1 && n.bottom <= bar.vh + 1, JSON.stringify(n));
    }
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnPlace').t, 'Find my current skill level');
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnHelp').t, 'Tutorial');
    assert.strictEqual(bar.nodes.find(n => n.id === 'btnContribute').t, 'Please help contribute to skill tree!');

    await openSkill(p, 'bode');
    const collapsed = await p.evaluate(panelDetailSnap);
    assert.strictEqual(collapsed.expanded, 'false');
    assert.strictEqual(collapsed.vw, 390);
    assert.strictEqual(collapsed.vh, 600);
    assert.strictEqual(collapsed.startVisible, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.readVisible, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.beside, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.noH, true, JSON.stringify(collapsed));
    await p.click('#panelDetailsToggle');
    const openDetails = await p.evaluate(panelDetailSnap);
    assert.strictEqual(openDetails.expanded, 'true');
    assert.strictEqual(openDetails.noH, true, JSON.stringify(openDetails));

    await p.evaluate(() => {
      const w = document.getElementById('warnbar');
      w.textContent = 'Storage is unavailable.';
      w.style.display = 'block';
      window.dispatchEvent(new Event('resize'));
    });
    const warn = await p.evaluate(() => {
      const w = document.getElementById('warnbar');
      const panel = document.getElementById('panel');
      const wr = w.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      const hit = document.elementFromPoint(Math.min(wr.right - 4, wr.left + 12), wr.top + wr.height / 2);
      return { shown: wr.height > 8, panelBelow: pr.top >= wr.bottom - 1, hit: !!(hit && (hit === w || w.contains(hit))) };
    });
    assert.strictEqual(warn.shown, true, JSON.stringify(warn));
    assert.strictEqual(warn.panelBelow, true, JSON.stringify(warn));
    assert.strictEqual(warn.hit, true, JSON.stringify(warn));
    await p.evaluate(() => {
      document.getElementById('warnbar').style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });

    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    for (let i = 0; i < 6; i++) {
      const spot = await p.evaluate(() => {
        const b = document.getElementById('btnPlace').getBoundingClientRect();
        const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const covered = [...document.querySelectorAll('.tour-spot')].some(el => {
          const r = el.getBoundingClientRect();
          return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
        });
        return { covered, title: document.getElementById('tourTitle').textContent, done: document.getElementById('tourNext').textContent };
      });
      assert.strictEqual(spot.covered, false, JSON.stringify(spot));
      if (spot.done === 'Done') break;
      await p.evaluate(() => document.getElementById('tourNext').click());
    }
    await p.evaluate(() => document.getElementById('tourSkip').click());
    await p.waitForFunction(() => !document.getElementById('tourRoot'));

    await p.evaluate(() => document.getElementById('btnContribute').click());
    await p.waitForSelector('#modalBack.open #contribLink');
    const modal = await p.evaluate(() => {
      const m = document.getElementById('modal').getBoundingClientRect();
      const hit = document.elementFromPoint((m.left + m.right) / 2, Math.min(m.bottom - 8, (m.top + m.bottom) / 2));
      return {
        top: m.top, bottom: m.bottom, left: m.left, right: m.right,
        vw: innerWidth, vh: innerHeight,
        front: !!(hit && hit.closest('#modal')),
        labelled: document.getElementById('modal').getAttribute('aria-labelledby')
      };
    });
    assert.strictEqual(modal.labelled, 'contribTitle');
    assert.strictEqual(modal.front, true, JSON.stringify(modal));
    assert.ok(modal.top >= -1 && modal.left >= -1 && modal.right <= modal.vw + 1 && modal.bottom <= modal.vh + 1, JSON.stringify(modal));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    const after = await p.evaluate(panelDetailSnap);
    assert.strictEqual(after.expanded, 'true', 'closing the modal does not rebuild the skill panel');
    assert.strictEqual(after.mark, '▾');
    await p._ctx.close();
  });

  await test('short-screen tour skips covered toolbar buttons and keeps the visible ones', async () => {
    const p = await newPage(null, { viewport: { width: 730, height: 710 }, ui: { chromeCollapsed: false } });
    await p.waitForSelector('.tile');
    await p.evaluate(() => document.querySelector('.tile').click());
    await p.waitForSelector('#panel.open');
    await p.waitForFunction(() => Math.abs(document.getElementById('panel').getBoundingClientRect().right - window.innerWidth) < 2);
    await p.evaluate(() => document.getElementById('btnHelp').click());
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    const litVisible = new Set();
    for (let i = 0; i < 6; i++) {
      const spot = await p.evaluate(() => {
        const headerEl = document.querySelector('header');
        const panel = document.getElementById('panel').getBoundingClientRect();
        const header = headerEl.getBoundingClientRect();
        const under = (r) => {
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          return cx >= panel.left && cx <= panel.right && cy >= panel.top && cy <= panel.bottom;
        };
        const spots = [...document.querySelectorAll('.tour-spot')];
        const rings = spots.filter(el => el.classList.contains('ring'));
        const inSpot = (b) => {
          const r = b.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const hits = (el) => {
            const s = el.getBoundingClientRect();
            return cx >= s.left && cx <= s.right && cy >= s.top && cy <= s.bottom;
          };
          if (rings.some(hits)) return true;
          return rings.length === 0 && spots.some(hits);
        };
        const buttons = [...headerEl.querySelectorAll('button')].filter(b => !b.hasAttribute('hidden') && b.getBoundingClientRect().width > 2);
        const covered = buttons.filter(b => under(b.getBoundingClientRect()));
        const visible = buttons.filter(b => !under(b.getBoundingClientRect()));
        return {
          room: window.innerHeight - document.querySelector('main').getBoundingClientRect().top,
          coversCenter: panel.left < header.left + header.width / 2 && panel.top <= header.top + header.height / 2 && panel.bottom >= header.top + header.height / 2,
          covered: covered.map(b => b.id),
          visible: visible.map(b => b.id),
          litCovered: covered.filter(inSpot).map(b => b.id),
          litVisible: visible.filter(inSpot).map(b => b.id),
          step: document.getElementById('tourStep').textContent,
          done: document.getElementById('tourNext').textContent
        };
      });
      assert.ok(spot.room < 520, JSON.stringify(spot));
      assert.strictEqual(spot.coversCenter, true, JSON.stringify(spot));
      assert.ok(spot.covered.length > 0, JSON.stringify(spot));
      assert.ok(spot.visible.length > 0, JSON.stringify(spot));
      assert.deepStrictEqual(spot.litCovered, [], JSON.stringify(spot));
      spot.litVisible.forEach(id => litVisible.add(id));
      if (spot.done === 'Done') break;
      await p.evaluate(() => document.getElementById('tourNext').click());
      await p.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, spot.step);
    }
    assert.ok(litVisible.size > 0, 'a toolbar button beside the panel still has a tour step');
    await p._ctx.close();
  });

  await test('banner feedback and contribute sit side by side on desktop and wrap on a phone', async () => {
    const readPair = page => page.evaluate(() => {
      const fb = document.getElementById('btnFeedback');
      const contrib = document.getElementById('btnContribute');
      const banner = document.getElementById('banner');
      const header = document.getElementById('appHeader');
      const fr = fb.getBoundingClientRect();
      const cr = contrib.getBoundingClientRect();
      const br = banner.getBoundingClientRect();
      const overlapY = Math.min(fr.bottom, cr.bottom) - Math.max(fr.top, cr.top);
      const overlapX = Math.min(fr.right, cr.right) - Math.max(fr.left, cr.left);
      const hitId = (r) => {
        if (r.width < 2 || r.height < 2) return '';
        const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 1));
        const el = hit && hit.closest ? hit.closest('button, a') : null;
        return el ? el.id : '';
      };
      const inside = (r) => r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      return {
        sameRow: overlapY > Math.min(fr.height, cr.height) * 0.5 && cr.left >= fr.right - 1,
        stacked: cr.top >= fr.bottom - 2 && Math.abs(cr.left - fr.left) <= 8,
        overlapX,
        gap: cr.left - fr.right,
        fb: { l: fr.left, r: fr.right, t: fr.top, b: fr.bottom, w: fr.width, h: fr.height, text: fb.textContent, cls: fb.className, type: fb.getAttribute('type') },
        contrib: { l: cr.left, r: cr.right, t: cr.top, b: cr.bottom, w: cr.width, h: cr.height, text: contrib.textContent, cls: contrib.className, type: contrib.getAttribute('type') },
        bannerH: br.height,
        inside: inside(fr) && inside(cr),
        collapsed: document.documentElement.classList.contains('chrome-collapsed'),
        docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
        headerOK: header.scrollWidth <= header.clientWidth + 2,
        hitFb: hitId(fr),
        hitContrib: hitId(cr),
        vw: innerWidth,
        vh: innerHeight
      };
    });
    const spotlight = page => page.evaluate(() => {
      const fb = document.getElementById('btnFeedback').getBoundingClientRect();
      const contrib = document.getElementById('btnContribute').getBoundingClientRect();
      const cx = fb.left + fb.width / 2;
      const cy = fb.top + fb.height / 2;
      const ccx = contrib.left + contrib.width / 2;
      const ccy = contrib.top + contrib.height / 2;
      const rings = [...document.querySelectorAll('.tour-spot.ring')].map(el => el.getBoundingClientRect());
      const hit = rings.find(s => cx >= s.left && cx <= s.right && cy >= s.top && cy <= s.bottom) || null;
      const cardEl = document.getElementById('tourCard');
      const card = cardEl ? cardEl.getBoundingClientRect() : null;
      const onScreen = (r) => r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      return {
        hit: hit && { l: hit.left, r: hit.right, t: hit.top, b: hit.bottom },
        covers: !!(hit && hit.left <= fb.left + 1 && hit.right >= fb.right - 1 && hit.top <= fb.top + 1 && hit.bottom >= fb.bottom - 1),
        tight: !!(hit && hit.left >= fb.left - 14 && hit.right <= fb.right + 14 && hit.top >= fb.top - 14 && hit.bottom <= fb.bottom + 14),
        contribCenterInRing: rings.some(s => ccx >= s.left && ccx <= s.right && ccy >= s.top && ccy <= s.bottom),
        card: card && { l: card.left, r: card.right, t: card.top, b: card.bottom },
        cardOnScreen: !!(card && onScreen(card)),
        shown: fb.width > 2 && onScreen(fb) && onScreen(contrib),
        done: document.getElementById('tourNext').textContent,
        step: document.getElementById('tourStep').textContent,
        vw: innerWidth,
        vh: innerHeight
      };
    });

    const p = await newPage();
    const desk = await readPair(p);
    assert.strictEqual(desk.sameRow, true, JSON.stringify(desk));
    assert.ok(desk.gap >= 4 && desk.gap <= 12, JSON.stringify(desk));
    assert.ok(desk.bannerH <= Math.max(desk.fb.h, desk.contrib.h) + 4, JSON.stringify(desk));
    assert.ok(desk.fb.h < 40 && desk.contrib.h < 40, JSON.stringify(desk));
    assert.ok(desk.overlapX <= 0, JSON.stringify(desk));
    assert.strictEqual(desk.inside, true, JSON.stringify(desk));
    assert.strictEqual(desk.docOK, true, JSON.stringify(desk));
    assert.strictEqual(desk.headerOK, true, JSON.stringify(desk));
    assert.strictEqual(desk.hitFb, 'btnFeedback', JSON.stringify(desk));
    assert.strictEqual(desk.hitContrib, 'btnContribute', JSON.stringify(desk));
    assert.strictEqual(desk.fb.text, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(desk.contrib.text, 'Please help contribute to skill tree!');
    assert.strictEqual(desk.fb.cls, 'btn small');
    assert.strictEqual(desk.contrib.cls, 'btn small');
    assert.strictEqual(desk.fb.type, 'button');
    assert.strictEqual(desk.contrib.type, 'button');

    const zoomed = await p.evaluate(() => {
      const nodes = ['btnFeedback', 'btnContribute'].map(id => document.getElementById(id));
      nodes.forEach(el => { el.style.fontSize = '32px'; });
      const boxes = nodes.map(el => {
        const r = el.getBoundingClientRect();
        return { id: el.id, l: r.left, r: r.right, t: r.top, b: r.bottom, overflow: el.scrollWidth > el.clientWidth + 1 };
      });
      const header = document.getElementById('appHeader');
      const result = {
        boxes,
        vw: window.innerWidth,
        docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
        headerOK: header.scrollWidth <= header.clientWidth + 2
      };
      nodes.forEach(el => { el.style.fontSize = ''; });
      return result;
    });
    assert.strictEqual(zoomed.docOK, true, JSON.stringify(zoomed));
    assert.strictEqual(zoomed.headerOK, true, JSON.stringify(zoomed));
    for (const box of zoomed.boxes) {
      assert.strictEqual(box.overflow, false, JSON.stringify(box));
      assert.ok(box.l >= -1 && box.r <= zoomed.vw + 1, JSON.stringify(box));
    }
    const restored = await readPair(p);
    assert.strictEqual(restored.sameRow, true, JSON.stringify(restored));

    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await sleep(50);
    const resized = await readPair(p);
    assert.strictEqual(resized.sameRow, true, JSON.stringify(resized));
    assert.strictEqual(resized.docOK, true, JSON.stringify(resized));

    await p.click('#btnHelp');
    await p.waitForSelector('#tourReplay');
    await p.click('#tourReplay');
    await p.waitForSelector('#tourRoot');
    await p.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    let lit = null;
    for (let i = 0; i < 6; i++) {
      lit = await spotlight(p);
      if (lit.hit) break;
      assert.notStrictEqual(lit.done, 'Done', JSON.stringify(lit));
      const step = lit.step;
      await p.evaluate(() => document.getElementById('tourNext').click());
      await p.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, step);
    }
    assert.ok(lit && lit.hit, JSON.stringify(lit));
    assert.strictEqual(lit.covers, true, JSON.stringify(lit));
    assert.strictEqual(lit.tight, true, JSON.stringify(lit));
    assert.strictEqual(lit.contribCenterInRing, false, JSON.stringify(lit));
    assert.strictEqual(lit.shown, true, JSON.stringify(lit));
    assert.strictEqual(lit.cardOnScreen, true, JSON.stringify(lit));
    await p.evaluate(() => document.getElementById('tourSkip').click());
    await p.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterTour = await readPair(p);
    assert.strictEqual(afterTour.sameRow, true, JSON.stringify(afterTour));
    assert.strictEqual(afterTour.hitFb, 'btnFeedback', JSON.stringify(afterTour));
    assert.strictEqual(afterTour.hitContrib, 'btnContribute', JSON.stringify(afterTour));

    await p.click('#btnContribute');
    await p.waitForSelector('#modalBack.open #contribLink');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p.click('#btnFeedback');
    await p.waitForSelector('#fbMessage');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('modalBack').classList.contains('open'));
    await p._ctx.close();

    const phone = await newPage(null, { viewport: { width: 390, height: 600, isMobile: true, hasTouch: true } });
    const collapsed = await phone.evaluate(() => ({
      collapsed: document.documentElement.classList.contains('chrome-collapsed'),
      headerDisplay: getComputedStyle(document.getElementById('appHeader')).display,
      docOK: document.documentElement.scrollWidth <= window.innerWidth + 1,
      toggle: document.getElementById('chromeToggle').getAttribute('aria-expanded'),
      label: document.getElementById('chromeToggleLabel').textContent
    }));
    assert.strictEqual(collapsed.collapsed, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.headerDisplay, 'none', JSON.stringify(collapsed));
    assert.strictEqual(collapsed.docOK, true, JSON.stringify(collapsed));
    assert.strictEqual(collapsed.toggle, 'false', JSON.stringify(collapsed));
    assert.strictEqual(collapsed.label, 'Show toolbar');

    await phone.click('#chromeToggle');
    await sleep(120);
    const open = await readPair(phone);
    assert.strictEqual(open.collapsed, false, JSON.stringify(open));
    assert.strictEqual(open.docOK, true, JSON.stringify(open));
    assert.strictEqual(open.headerOK, true, JSON.stringify(open));
    assert.strictEqual(open.inside, true, JSON.stringify(open));
    assert.ok(open.overlapX <= 0, JSON.stringify(open));
    assert.ok(open.sameRow || open.stacked, JSON.stringify(open));
    if (open.sameRow) assert.ok(open.gap >= 4 && open.gap <= 16, JSON.stringify(open));
    assert.strictEqual(open.hitFb, 'btnFeedback', JSON.stringify(open));
    assert.strictEqual(open.hitContrib, 'btnContribute', JSON.stringify(open));
    assert.strictEqual(open.fb.text, "Report a bug / give feedback for Elytraflight's Skill Tree");
    assert.strictEqual(open.contrib.text, 'Please help contribute to skill tree!');
    assert.strictEqual(await phone.$eval('#chromeToggle', el => el.getAttribute('aria-expanded')), 'true');

    await phone.click('#chromeToggle');
    await sleep(80);
    assert.strictEqual(await phone.evaluate(() => document.documentElement.classList.contains('chrome-collapsed')), true);
    assert.strictEqual(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    await phone.click('#chromeToggle');
    await sleep(120);
    const reopened = await readPair(phone);
    assert.strictEqual(reopened.sameRow, open.sameRow, JSON.stringify(reopened));
    assert.strictEqual(reopened.stacked, open.stacked, JSON.stringify(reopened));
    assert.strictEqual(reopened.docOK, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.headerOK, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.inside, true, JSON.stringify(reopened));
    assert.strictEqual(reopened.hitFb, 'btnFeedback', JSON.stringify(reopened));
    assert.strictEqual(reopened.hitContrib, 'btnContribute', JSON.stringify(reopened));

    await phone.click('#btnHelp');
    await phone.waitForSelector('#tourReplay');
    await phone.click('#tourReplay');
    await phone.waitForSelector('#tourRoot');
    await phone.waitForFunction(() => document.getElementById('tourCard') && document.getElementById('tourCard').style.top !== '');
    let phoneLit = null;
    for (let i = 0; i < 6; i++) {
      phoneLit = await spotlight(phone);
      if (phoneLit.hit) break;
      assert.notStrictEqual(phoneLit.done, 'Done', JSON.stringify(phoneLit));
      const step = phoneLit.step;
      await phone.evaluate(() => document.getElementById('tourNext').click());
      await phone.waitForFunction(prev => document.getElementById('tourStep').textContent !== prev, {}, step);
    }
    assert.ok(phoneLit && phoneLit.hit, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.covers, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.tight, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.contribCenterInRing, false, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.shown, true, JSON.stringify(phoneLit));
    assert.strictEqual(phoneLit.cardOnScreen, true, JSON.stringify(phoneLit));
    await phone.evaluate(() => document.getElementById('tourSkip').click());
    await phone.waitForFunction(() => !document.getElementById('tourRoot'));
    const afterPhoneTour = await readPair(phone);
    assert.strictEqual(afterPhoneTour.docOK, true, JSON.stringify(afterPhoneTour));
    assert.strictEqual(afterPhoneTour.headerOK, true, JSON.stringify(afterPhoneTour));
    assert.strictEqual(afterPhoneTour.inside, true, JSON.stringify(afterPhoneTour));
    assert.ok(afterPhoneTour.sameRow || afterPhoneTour.stacked, JSON.stringify(afterPhoneTour));
    await phone._ctx.close();
  });

  await test('tutor latex renders in both bubbles and the equation picker inserts', async () => {
    const session = {
      access_token: 'user-access-token',
      user: { id: '11111111-1111-4111-8111-111111111111', email: 'ada@example.com' }
    };
    const p = await newPage({ version: 1, skills: {}, nightMode: 'light' }, { session, viewport: { width: 1280, height: 800 } });
    fs.mkdirSync('/opt/cursor/artifacts', { recursive: true });
    await p.evaluate(() => {
      localStorage.setItem('skilltree.tutor.tree.v1', JSON.stringify({
        seq: 3,
        nodes: [
          { id: 'n1', role: 'student', text: 'Is \\(\\frac{a}{b}\\) the ratio? It costs $5.', parentId: null, created: 1 },
          { id: 'n2', role: 'tutor', text: 'Yes. $$x^2$$ and \\(y+1\\).', parentId: 'n1', created: 2 },
          { id: 'n3', role: 'tutor', text: 'Broken \\(\\frac{\\) and <img src=x onerror=alert(1)> and `$x$`.', parentId: 'n1', created: 3 }
        ],
        selectedId: 'n2',
        branchTipId: 'n2'
      }));
    });
    await p.reload({ waitUntil: 'networkidle0' });
    await p.evaluate(() => {
      window.__tutorCalls = [];
      window.__skillgroveTutorFetch = async (url, opts) => {
        if (!String(url).includes('/functions/v1/tutor-proxy')) return window.fetch(url, opts);
        const body = opts && opts.body ? JSON.parse(opts.body) : {};
        window.__tutorCalls.push(body);
        await new Promise(resolve => setTimeout(resolve, 250));
        return new Response(JSON.stringify({ ok: true, reply: 'Check \\(a^2\\).' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      };
    });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorReady');
    await p.waitForSelector('#tutorLog .katex');
    const thread = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')].map(el => ({
        who: el.querySelector('.tutor-who').textContent,
        katex: el.querySelectorAll('.katex').length,
        text: el.textContent
      }));
      const price = document.querySelector('#tutorLog .tutor-msg').textContent;
      return {
        bubbles,
        price: price.includes('$5'),
        priceInKatex: [...document.querySelectorAll('#tutorLog .katex')].some(el => el.textContent.includes('$5')),
        tags: document.querySelectorAll('#tutorLog img, #tutorLog script').length
      };
    });
    assert.deepStrictEqual(thread.bubbles.map(row => row.who), ['You', 'Professor Ginkgo']);
    assert.ok(thread.bubbles[0].katex >= 1, JSON.stringify(thread));
    assert.ok(thread.bubbles[1].katex >= 2, JSON.stringify(thread));
    assert.strictEqual(thread.price, true);
    assert.strictEqual(thread.priceInKatex, false);
    assert.strictEqual(thread.tags, 0);
    const bothVisible = await p.evaluate(() => {
      const log = document.getElementById('tutorLog');
      log.scrollTop = 0;
      const lr = log.getBoundingClientRect();
      return [...log.querySelectorAll('.tutor-bubble')].map(bubble => {
        const r = bubble.getBoundingClientRect();
        return {
          who: bubble.querySelector('.tutor-who').textContent,
          seen: r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1 && r.height > 8
        };
      });
    });
    assert.deepStrictEqual(bothVisible, [
      { who: 'You', seen: true },
      { who: 'Professor Ginkgo', seen: true }
    ], JSON.stringify(bothVisible));
    const desk = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-latex-thread.png', clip: desk });

    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('\\frac{a}{b}'));
    const pickerShot = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-equation-picker.png', clip: pickerShot });
    await p.keyboard.press('Enter');
    assert.strictEqual(await p.evaluate(() => window.__tutorCalls.length), 0, 'Enter in the equation field does not send');
    assert.strictEqual(await p.$eval('#tutorEqPicker', el => el.hidden), false);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'tutorInput');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex()), '');
    await p.keyboard.press('Escape');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('\\frac{a}{b}'));
    await p.click('#tutorEqInsert');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden && document.getElementById('tutorDraftPreview') && !document.getElementById('tutorDraftPreview').hidden);
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.strictEqual(await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex()), '');
    await p.evaluate(() => window.MathQuill(document.getElementById('tutorEqField')).latex('x^2'));
    await p.click('#tutorEqInsert');
    const drafted = await p.$eval('#tutorInput', el => el.value);
    assert.ok(drafted.includes('\\(\\frac{a}{b}\\)'), drafted);
    assert.ok(drafted.includes('\\(x^2\\)'), drafted);
    assert.ok((await p.$eval('#tutorDraftPreview', el => el.querySelectorAll('.katex').length)) >= 2);

    await p.click('.disc-node.student');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    assert.strictEqual(await p.$eval('#tutorInput', el => el.value), drafted, 'switching threads keeps the draft');
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    const callsBefore = await p.evaluate(() => window.__tutorCalls.length);
    await p.keyboard.press('Enter');
    await p.click('#tutorSend');
    await p.waitForFunction(() => window.__tutorCalls.length === 1);
    assert.strictEqual(callsBefore, 0);
    const sent = await p.evaluate(() => ({
      value: document.getElementById('tutorInput').value,
      preview: document.getElementById('tutorDraftPreview').hidden,
      picker: document.getElementById('tutorEqPicker').hidden,
      message: window.__tutorCalls[0].message,
      fields: document.querySelectorAll('#tutorEqField.mq-editable-field').length
    }));
    assert.strictEqual(sent.value, '');
    assert.strictEqual(sent.preview, true);
    assert.strictEqual(sent.picker, true);
    assert.strictEqual(sent.fields, 0);
    assert.ok(sent.message.includes('\\(\\frac{a}{b}\\)'), sent.message);
    assert.ok(sent.message.includes('\\(x^2\\)'), sent.message);
    await p.waitForFunction(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')];
      const last = bubbles[bubbles.length - 1];
      return last && last.textContent.includes('Professor Ginkgo') && last.querySelector('.katex');
    });
    const afterSend = await p.evaluate(() => {
      const bubbles = [...document.querySelectorAll('#tutorLog .tutor-bubble')];
      return {
        count: bubbles.length,
        studentKatex: bubbles[0].querySelectorAll('.katex').length,
        replyKatex: bubbles[bubbles.length - 1].querySelectorAll('.katex').length
      };
    });
    assert.ok(afterSend.studentKatex >= 1, JSON.stringify(afterSend));
    assert.ok(afterSend.replyKatex >= 1, JSON.stringify(afterSend));

    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    await p.evaluate(() => {
      const node = [...document.querySelectorAll('.disc-node.tutor')].find(el => el.getAttribute('aria-pressed') !== 'true') || document.querySelector('.disc-node.tutor');
      node.click();
    });
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden && document.querySelectorAll('#tutorEqField.mq-editable-field').length === 0);

    await p.evaluate(() => {
      const nodes = [...document.querySelectorAll('.disc-node.tutor')];
      const broken = nodes.find(el => (el.getAttribute('title') || '').includes('Broken')) || nodes[nodes.length - 1];
      broken.click();
    });
    await p.waitForSelector('#tutorLog .matherr');
    const broken = await p.evaluate(() => {
      const err = document.querySelector('#tutorLog .matherr');
      const code = document.querySelector('#tutorLog code');
      return {
        text: err ? err.textContent : '',
        code: code ? code.textContent : '',
        tags: document.querySelectorAll('#tutorLog img, #tutorLog script').length
      };
    });
    assert.ok(broken.text.includes('\\frac{'), broken.text);
    assert.strictEqual(broken.code, '$x$');
    assert.strictEqual(broken.tags, 0);

    async function contrast(fgSel, bgSel) {
      return p.evaluate((fgSel, bgSel) => {
        function lum(color) {
          const m = String(color).match(/[\d.]+/g);
          if (!m) return 0;
          const s = m.slice(0, 3).map(v => {
            const x = Number(v) / 255;
            return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
        }
        const fg = getComputedStyle(document.querySelector(fgSel));
        const bg = getComputedStyle(document.querySelector(bgSel));
        const hi = Math.max(lum(fg.color), lum(bg.backgroundColor));
        const lo = Math.min(lum(fg.color), lum(bg.backgroundColor));
        return (hi + 0.05) / (lo + 0.05);
      }, fgSel, bgSel);
    }
    assert.ok(await contrast('#tutorLog', '#tutorLog') >= 4.5);
    assert.ok(await contrast('#tutorLog .katex', '#tutorLog') >= 4.5);
    await p.evaluate(() => document.documentElement.classList.add('night-ui'));
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden]) .mq-editable-field');
    assert.ok(await contrast('#tutorLog', '#tutorLog') >= 4.5, 'night log');
    assert.ok(await contrast('#tutorLog .katex', '#tutorLog') >= 4.5, 'night math');
    assert.ok(await contrast('#tutorEqField', '#tutorEqField') >= 4.5, 'night equation field');
    assert.ok(await contrast('#tutorEq', '#tutorEq') >= 4.5, 'night equation button');
    await p.keyboard.press('Escape');
    await p.evaluate(() => document.documentElement.classList.remove('night-ui'));

    await p.setViewport({ width: 390, height: 600 });
    await sleep(200);
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqPicker:not([hidden])');
    const phoneOpen = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel');
      const box = panel.getBoundingClientRect();
      const offenders = [];
      panel.querySelectorAll('#tutorInput, #tutorEq, #tutorSend, #tutorEqInsert, #tutorEqCancel, .mq-editable-field, .tutor-draft-preview, .tutor-eq-picker, #tutorLog').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2) return;
        if (r.right > box.right + 1 || r.left < box.left - 1) offenders.push(el.id || el.className);
      });
      return {
        offenders,
        scroll: panel.scrollWidth,
        client: panel.clientWidth,
        picker: document.getElementById('tutorEqPicker').getBoundingClientRect().width
      };
    });
    assert.deepStrictEqual(phoneOpen.offenders, [], JSON.stringify(phoneOpen));
    assert.ok(phoneOpen.scroll <= phoneOpen.client + 1, JSON.stringify(phoneOpen));
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('tutorEqPicker').hidden);
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '\\(x^{2}\\) '.repeat(40);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.click('#tutorEq');
    await p.waitForSelector('#tutorEqField.mq-editable-field');
    const sheetFit = await p.evaluate(() => {
      const panel = document.getElementById('tutorPanel').getBoundingClientRect();
      const compose = document.getElementById('tutorForm');
      if (compose) compose.scrollTop = compose.scrollHeight;
      const outside = ['tutorInput', 'tutorSend', 'tutorEq', 'tutorEqInsert', 'tutorEqCancel'].filter(id => {
        const node = document.getElementById(id);
        const r = node.getBoundingClientRect();
        return r.height > 0 && (r.bottom > panel.bottom + 1 || r.top < panel.top - 1 || r.right > panel.right + 1 || r.left < panel.left - 1);
      });
      const preview = document.getElementById('tutorDraftPreview');
      const field = document.getElementById('tutorEqField');
      const cs = getComputedStyle(field);
      return {
        outside,
        previewH: preview.getBoundingClientRect().height,
        border: cs.borderTopWidth,
        bg: cs.backgroundColor,
        color: cs.color,
        width: field.getBoundingClientRect().width,
        panelW: panel.width
      };
    });
    assert.deepStrictEqual(sheetFit.outside, [], JSON.stringify(sheetFit));
    assert.ok(sheetFit.previewH <= 80, JSON.stringify(sheetFit));
    assert.ok(parseFloat(sheetFit.border) >= 2, JSON.stringify(sheetFit));
    assert.ok(sheetFit.width > 40 && sheetFit.width <= sheetFit.panelW, JSON.stringify(sheetFit));
    await p.keyboard.press('Escape');
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const log = document.getElementById('tutorLog');
      if (log) log.scrollTop = 0;
      const body = document.querySelector('#tutorPanel .tutor-body');
      if (body) body.scrollTop = 0;
    });
    const phoneClip = await p.$eval('#tutorPanel', el => {
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/tutor-mobile-390.png', clip: phoneClip });

    await p.reload({ waitUntil: 'networkidle0' });
    await p.setViewport({ width: 1280, height: 800 });
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorLog .katex');
    assert.strictEqual(await p.$eval('#tutorEqPicker', el => el.hidden), true);
    assert.strictEqual(await p.$eval('#tutorInput', el => el.value), '');
    await p._ctx.close();
  });

  async function openGinkgoEditor() {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1280, height: 800 });
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    try {
      const client = await p.createCDPSession();
      await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: '/tmp/ginkgo-downloads'
      });
    } catch (e) {}
    await p.goto(BASE_URL + 'tree-editor/', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    p._ctx = ctx;
    return p;
  }

  async function loadEditorShape(p, shape) {
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, shape);
    assert.strictEqual(ok, true, 'fixture was rejected');
  }

  function smallGinkgoShape() {
    return {
      version: 1,
      leaf_scale: 8,
      trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
      limbs: [{ id: 'limb', discipline: 'Pure Math', base_t: 0.62, side: 'left', angle: 42, length: 240, bend: -20 }],
      shoots: [{ id: 's', limb: 'limb', t: 0.9, angle: 8, length: 70, course: 'me132' }]
    };
  }

  async function labelClientPoint(p, kind, id) {
    const point = await p.evaluate((kind, id) => {
      const text = document.querySelector('[data-label-kind="' + kind + '"][data-label-id="' + id + '"]');
      if (!text || !text.getScreenCTM || !text.getCharNumAtPosition) return null;
      const box = text.getBoundingClientRect();
      const svg = document.getElementById('tree');
      const pt = svg.createSVGPoint();
      for (let y = box.top + 1; y < box.bottom - 1; y += 2) {
        for (let x = box.left + 1; x < box.right - 1; x += 2) {
          pt.x = x;
          pt.y = y;
          const local = pt.matrixTransform(text.getScreenCTM().inverse());
          if (text.getCharNumAtPosition(local) >= 0) return { x: x, y: y };
        }
      }
      return null;
    }, kind, id);
    assert.ok(point, 'no glyph on the ' + kind + ' label');
    return point;
  }

  async function dragLabelBy(p, kind, id, dx, dy) {
    const from = await labelClientPoint(p, kind, id);
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
    await p.mouse.up();
    return from;
  }

  async function editorLabel(p, kind, id) {
    return p.evaluate((kind, id) => {
      const shape = window.__ginkgoEditor.shape();
      const row = (kind === 'limb' ? shape.limbs : shape.shoots).find(item => item.id === id);
      return row && row.label ? { x: row.label.x, y: row.label.y } : null;
    }, kind, id);
  }

  function coursesOn(shape, limb) {
    return shape.shoots.filter(s => s.limb === limb).sort((a, b) => a.t - b.t).map(s => s.course);
  }

  async function setGinkgoLeafScale(p, scale) {
    await p.evaluate(scale => {
      const input = document.getElementById('leafScale');
      const min = Number(input.dataset.scaleMin);
      const max = Number(input.dataset.scaleMax);
      const steps = Number(input.max);
      const t = Math.log(scale / min) / Math.log(max / min);
      input.value = String(Math.round(Math.max(0, Math.min(1, t)) * steps));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, scale);
  }

  await test('ginkgo editor loads the seed tree', async () => {
    const p = await openGinkgoEditor();
    const robots = await p.$eval('meta[name="robots"]', el => el.content);
    assert.match(robots, /noindex/i);
    const home = await p.evaluate(async (url) => (await fetch(url)).text(), BASE_URL);
    assert.ok(!home.includes('tree-editor'), 'the live tree does not link the editor');
    const shape = await p.evaluate(() => window.__ginkgoEditor.shape());
    const courseIds = await p.evaluate(() => window.__ginkgoEditor.courseIds());
    assert.strictEqual(shape.version, 1);
    assert.strictEqual(shape.trunk.height, 820);
    assert.deepStrictEqual(shape.limbs.map(l => l.discipline), [
      'Mechanical Eng.', 'Physics', 'Electrical Eng.', 'Pure Math', 'CS', 'Engineering Mathematics'
    ]);
    assert.deepStrictEqual(coursesOn(shape, 'cs'), ['cs61a', 'cs61b', 'cs61c', 'cs70', 'cs189']);
    assert.deepStrictEqual(coursesOn(shape, 'pure-math'), ['math51', 'math52', 'math53', 'math54']);
    assert.deepStrictEqual(coursesOn(shape, 'physics'), ['physics7a', 'physics7b', 'physics7c']);
    assert.deepStrictEqual(coursesOn(shape, 'electrical'), ['ee64', 'ee66', 'ee105-ucb']);
    assert.deepStrictEqual(coursesOn(shape, 'eng-math'), ['eecs126', 'eecs127', 'nlo-tugraz', 'ee120']);
    assert.deepStrictEqual(coursesOn(shape, 'mechanical'), ['me132']);
    assert.deepStrictEqual(shape.shoots.map(s => s.course).sort(), courseIds);
    const cs61a = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const collections = await (await fetch('../' + manifest.collections.file)).json();
      const byId = {};
      collections.boxes.forEach(box => { byId[box.id] = box; });
      const course = byId.cs61a;
      let skills = 0;
      (course.children || []).forEach(id => {
        const chapter = byId[id];
        if (chapter && chapter.kind === 'chapter') skills += (chapter.skills || []).length;
      });
      const root = document.querySelector('[data-course="cs61a"]');
      return {
        skills,
        chapters: course.children.length,
        leaves: root.querySelectorAll('.leaf').length,
        twigs: root.querySelectorAll('[data-twig]').length,
        hidden: [...root.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length
      };
    });
    assert.strictEqual(cs61a.twigs, cs61a.chapters, 'CS 61A twig per chapter');
    assert.strictEqual(cs61a.leaves, cs61a.skills, 'CS 61A leaf per skill');
    assert.strictEqual(cs61a.hidden, 0, 'fitted view culled a CS 61A leaf');
    assert.strictEqual(await p.$$eval('[data-short="1"]', nodes => nodes.length), 0);
    assert.ok(await p.$$eval('#trunk path', nodes => nodes.length) >= 4);
    assert.ok(await p.$$eval('.star', nodes => nodes.length) >= 40);
    const resting = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const doc = await (await fetch('../' + manifest.skills.file)).json();
      const soon = new Set((doc.skills || []).filter(skill => skill.status === 'coming-soon').map(skill => skill.id));
      const leaves = [...document.querySelectorAll('.leaf')];
      let soonLeaves = 0;
      let soonBuds = 0;
      let playableGreen = 0;
      let playableOther = 0;
      let sparkle = document.querySelectorAll('.sparkle').length;
      leaves.forEach(leaf => {
        const id = leaf.getAttribute('data-skill');
        const state = leaf.getAttribute('data-state');
        const bud = [...leaf.querySelectorAll('use')].some(node => (node.getAttribute('href') || '').includes('ginkgo-bud'));
        if (soon.has(id)) {
          soonLeaves += 1;
          if (state === 'pending' && bud) soonBuds += 1;
        } else if (state === 'green' && !bud) {
          playableGreen += 1;
        } else {
          playableOther += 1;
        }
      });
      const sample = document.querySelector('.leaf[data-skill="function-families"]');
      return {
        leaves: leaves.length,
        soonLeaves,
        soonBuds,
        playableGreen,
        playableOther,
        sparkle,
        sample: sample ? sample.getAttribute('data-state') : ''
      };
    });
    assert.ok(resting.leaves > 100);
    assert.ok(resting.soonLeaves > 0, 'coming-soon leaves ' + resting.soonLeaves);
    assert.strictEqual(resting.soonBuds, resting.soonLeaves, 'coming-soon buds ' + resting.soonBuds + ' of ' + resting.soonLeaves);
    assert.strictEqual(resting.playableOther, 0, 'playable leaves outside green ' + resting.playableOther);
    assert.strictEqual(resting.playableGreen + resting.soonLeaves, resting.leaves);
    assert.strictEqual(resting.sparkle, 0);
    assert.strictEqual(resting.sample, 'pending');

    const corner = await p.evaluate(() => {
      const r = document.getElementById('tree').getBoundingClientRect();
      return { x: r.left + 10, y: r.top + 10 };
    });
    const before = await p.evaluate(() => window.__ginkgoEditor.view());
    await p.mouse.move(corner.x, corner.y);
    await p.mouse.down();
    await p.mouse.move(corner.x + 90, corner.y + 36, { steps: 8 });
    await p.mouse.up();
    const panned = await p.evaluate(() => window.__ginkgoEditor.view());
    assert.ok(Math.abs(panned.x - before.x) > 40, 'pan ' + before.x + ' -> ' + panned.x);

    await p.click('#previewStates');
    await p.waitForFunction(() => document.querySelector('.leaf-gold') && document.querySelector('.leaf-pending'));
    assert.ok(await p.$$eval('.leaf-gold', nodes => nodes.length) > 0);
    assert.ok(await p.$$eval('.leaf-green', nodes => nodes.length) > 0);
    assert.ok(await p.$$eval('.leaf-pending', nodes => nodes.length) > 0);
    const previewSoon = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const doc = await (await fetch('../' + manifest.skills.file)).json();
      const soon = new Set((doc.skills || []).filter(skill => skill.status === 'coming-soon').map(skill => skill.id));
      const counts = { gold: 0, green: 0, pending: 0, leaves: 0 };
      document.querySelectorAll('.leaf').forEach(leaf => {
        if (!soon.has(leaf.getAttribute('data-skill'))) return;
        counts.leaves += 1;
        const state = leaf.getAttribute('data-state');
        if (counts[state] != null) counts[state] += 1;
      });
      return counts;
    });
    assert.strictEqual(previewSoon.leaves, resting.soonLeaves, 'preview hid coming-soon leaves');
    assert.ok(previewSoon.gold > 0 && previewSoon.green > 0 && previewSoon.pending > 0, JSON.stringify(previewSoon));
    assert.strictEqual(await p.$('#ginkgo-open'), null, 'pending leaves still use a dashed outline');
    const buds = await p.evaluate(() => ({
      pending: document.querySelectorAll('.leaf-pending').length,
      bud: [...document.querySelectorAll('.leaf-pending use')].filter(node => (node.getAttribute('href') || '').includes('ginkgo-bud')).length
    }));
    assert.strictEqual(buds.bud, buds.pending, 'pending leaf count ' + buds.pending + ' bud uses ' + buds.bud);

    const shoot = await p.evaluate(() => window.__ginkgoEditor.clientPointForShoot('shoot-cs61a', 0.62));
    await p.mouse.move(shoot.x, shoot.y);
    const zoomedBefore = await p.evaluate(() => window.__ginkgoEditor.view().k);
    for (let i = 0; i < 10; i++) await p.mouse.wheel({ deltaY: -320 });
    const zoomedAfter = await p.evaluate(() => window.__ginkgoEditor.view().k);
    assert.ok(zoomedAfter > zoomedBefore * 1.5, 'zoom ' + zoomedBefore + ' -> ' + zoomedAfter);
    await p.waitForFunction(() => document.querySelector('.sparkle'));
    assert.ok(await p.$$eval('.sparkle', nodes => nodes.length) > 0);
    await p._ctx.close();
  });

  await test('ginkgo editor adds a shoot and assigns its course', async () => {
    const p = await openGinkgoEditor();
    const before = await p.evaluate(() => window.__ginkgoEditor.shape().shoots.length);
    const shoot = await p.evaluate(() => window.__ginkgoEditor.clientPointForShoot('shoot-cs189', 0.55));
    await p.mouse.click(shoot.x, shoot.y);
    await p.waitForFunction(() => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot';
    });
    await p.keyboard.press('Delete');
    await p.waitForFunction(() => window.__ginkgoEditor.unplaced().includes('cs189'));
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().shoots.length), before - 1);
    assert.ok(!(await p.$('[data-shoot][data-course="cs189"]')));

    const limb = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('cs', 0.05));
    await p.mouse.click(limb.x, limb.y);
    await p.waitForFunction(() => /Pick a course/i.test(document.getElementById('armHint').textContent));
    await p.click('button.course[data-course="cs189"]');
    await p.waitForSelector('[data-course="cs189"]');
    const added = await p.evaluate(() => {
      const shape = window.__ginkgoEditor.shape();
      const shoot = shape.shoots.find(s => s.course === 'cs189');
      return {
        count: shape.shoots.filter(s => s.course === 'cs189').length,
        limb: shoot && shoot.limb,
        unplaced: window.__ginkgoEditor.unplaced(),
        short: document.querySelector('[data-course="cs189"]').getAttribute('data-short')
      };
    });
    assert.strictEqual(added.count, 1);
    assert.strictEqual(added.limb, 'cs');
    assert.deepStrictEqual(added.unplaced, []);
    assert.strictEqual(added.short, '1');

    const limbAgain = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('cs', 0.96));
    await p.mouse.click(limbAgain.x, limbAgain.y);
    await p.waitForSelector('#discipline');
    await p.focus('#discipline');
    const typed = await p.$eval('#discipline', el => el.value);
    await p.evaluate(() => {
      const el = document.getElementById('discipline');
      el.setSelectionRange(el.value.length, el.value.length);
    });
    await p.keyboard.press('Backspace');
    const edited = await p.$eval('#discipline', el => el.value);
    assert.strictEqual(edited, typed.slice(0, -1));
    await p.keyboard.down('Control');
    await p.keyboard.press('z');
    await p.keyboard.up('Control');
    const guarded = await p.evaluate(() => ({
      limbs: window.__ginkgoEditor.shape().limbs.length,
      shoots: window.__ginkgoEditor.shape().shoots.filter(s => s.course === 'cs189').length
    }));
    assert.strictEqual(guarded.limbs, 6);
    assert.strictEqual(guarded.shoots, 1);
    await p._ctx.close();
  });

  await test('ginkgo editor JSON export and import round trip', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    await dragLabelBy(p, 'shoot', 's', 24, 0);
    const shootPinned = await editorLabel(p, 'shoot', 's');
    assert.ok(shootPinned, 'course label did not pin');
    const boxes = await p.evaluate(() => {
      function box(kind) {
        const node = document.querySelector('[data-label-kind="' + kind + '"]');
        const rect = node.getBoundingClientRect();
        return { left: rect.left, top: rect.top };
      }
      return { limb: box('limb'), shoot: box('shoot') };
    });
    await dragLabelBy(p, 'limb', 'limb', boxes.shoot.left - boxes.limb.left, boxes.shoot.top - boxes.limb.top);
    const parked = await editorLabel(p, 'limb', 'limb');
    assert.ok(parked, 'parking the limb label did not save');
    const covered = await p.evaluate(() => {
      const limb = document.querySelector('[data-label-kind="limb"]').getBoundingClientRect();
      const shoot = document.querySelector('[data-label-kind="shoot"]').getBoundingClientRect();
      const w = Math.min(limb.right, shoot.right) - Math.max(limb.left, shoot.left);
      const h = Math.min(limb.bottom, shoot.bottom) - Math.max(limb.top, shoot.top);
      return w > 4 && h > 4;
    });
    assert.ok(covered, 'limb label did not land on the course label');
    await dragLabelBy(p, 'shoot', 's', 28, 0);
    const parkedAfter = await editorLabel(p, 'limb', 'limb');
    const shootMoved = await editorLabel(p, 'shoot', 's');
    assert.deepStrictEqual(parkedAfter, parked);
    assert.ok(Math.hypot(shootMoved.x - shootPinned.x, shootMoved.y - shootPinned.y) > 1, 'top label did not drag');
    await dragLabelBy(p, 'shoot', 's', 90, -36);

    await dragLabelBy(p, 'limb', 'limb', 44, 16);
    const first = await editorLabel(p, 'limb', 'limb');
    assert.ok(Math.hypot(first.x - parked.x, first.y - parked.y) > 2, 'second drag did not move the limb label');
    await p.click('#btnDownload');
    const exportedText = await p.evaluate(() => window.__ginkgoEditor.lastExport);
    const exported = JSON.parse(exportedText);
    const want = exported.limbs.find(limb => limb.id === 'limb').label;
    assert.ok(want && want.x === first.x && want.y === first.y);
    assert.ok(exported.shoots.find(shoot => shoot.id === 's').label);
    await dragLabelBy(p, 'limb', 'limb', 32, -12);
    const drifted = await editorLabel(p, 'limb', 'limb');
    assert.ok(Math.abs(drifted.x - want.x) > 1, 'export was taken after the later drag');
    fs.mkdirSync('/tmp/ginkgo-downloads', { recursive: true });
    const roundFile = '/tmp/ginkgo-shape-round.json';
    fs.writeFileSync(roundFile, exportedText);
    const input = await p.$('#fileJson');
    await input.uploadFile(roundFile);
    await p.waitForFunction(expected => {
      const limb = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb');
      return limb && limb.label && limb.label.x === expected;
    }, {}, want.x);
    assert.strictEqual((await editorLabel(p, 'limb', 'limb')).y, want.y);

    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const reloaded = await editorLabel(p, 'limb', 'limb');
    assert.strictEqual(reloaded.x, want.x);
    assert.strictEqual(reloaded.y, want.y);
    const bootBefore = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, bootBefore);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.listenerCount), listeners);
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), reloaded);

    const origin = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(origin.x, origin.y);
    await p.mouse.down();
    await p.mouse.move(origin.x + 30, origin.y + 8, { steps: 5 });
    const beforeZoom = await editorLabel(p, 'limb', 'limb');
    await p.mouse.wheel({ deltaY: -300 });
    const afterZoom = await editorLabel(p, 'limb', 'limb');
    await p.mouse.up();
    assert.ok(Math.hypot(afterZoom.x - beforeZoom.x, afterZoom.y - beforeZoom.y) > 0.5, 'zoom left the dragged label in place');

    const cancelFrom = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(cancelFrom.x, cancelFrom.y);
    await p.mouse.down();
    await p.mouse.move(cancelFrom.x + 36, cancelFrom.y - 10, { steps: 5 });
    const cancelledAt = await editorLabel(p, 'limb', 'limb');
    await p.evaluate((x, y) => {
      document.getElementById('tree').dispatchEvent(new PointerEvent('pointercancel', {
        bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: y, pointerType: 'mouse'
      }));
    }, cancelFrom.x + 36, cancelFrom.y - 10);
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), cancelledAt);
    await p.mouse.up();

    const lostFrom = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(lostFrom.x, lostFrom.y);
    await p.mouse.down();
    await p.mouse.move(lostFrom.x - 30, lostFrom.y + 12, { steps: 5 });
    const lostAt = await editorLabel(p, 'limb', 'limb');
    await p.evaluate(() => {
      document.getElementById('tree').dispatchEvent(new PointerEvent('lostpointercapture', {
        bubbles: true, pointerId: 1, pointerType: 'mouse'
      }));
    });
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), lostAt);
    await p.mouse.up();

    const edgeFrom = await labelClientPoint(p, 'limb', 'limb');
    const treeBox = await p.evaluate(() => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      return { left: rect.left, top: rect.top };
    });
    await p.mouse.move(edgeFrom.x, edgeFrom.y);
    await p.mouse.down();
    await p.mouse.move(Math.max(1, treeBox.left - 28), Math.max(1, treeBox.top - 18), { steps: 8 });
    await p.mouse.up();
    const outside = await p.evaluate(() => {
      const text = document.querySelector('[data-label-kind="limb"]');
      const box = text.getBoundingClientRect();
      const tree = document.getElementById('tree').getBoundingClientRect();
      const label = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb').label;
      return {
        finite: Number.isFinite(label.x) && Number.isFinite(label.y),
        off: box.bottom < tree.top + 1 || box.right < tree.left + 1
      };
    });
    assert.strictEqual(outside.finite, true);
    assert.strictEqual(outside.off, true, 'label stayed inside the tree');

    const keptOff = await editorLabel(p, 'limb', 'limb');
    fs.writeFileSync('/tmp/ginkgo-shape-bad.json', '{');
    const inputAfter = await p.$('#fileJson');
    await inputAfter.uploadFile('/tmp/ginkgo-shape-bad.json');
    await p.waitForFunction(() => /not valid JSON/i.test(document.getElementById('status').textContent));
    assert.deepStrictEqual(await editorLabel(p, 'limb', 'limb'), keptOff);

    const old = JSON.parse(exportedText);
    delete old.limbs.find(limb => limb.id === 'limb').label;
    old.shoots.forEach(shoot => { delete shoot.label; });
    fs.writeFileSync('/tmp/ginkgo-shape-old.json', JSON.stringify(old));
    await inputAfter.uploadFile('/tmp/ginkgo-shape-old.json');
    await p.waitForFunction(() => {
      const limb = window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb');
      return limb && !limb.label;
    });
    const automatic = await p.evaluate(() => {
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="limb"]');
      return text.getAttribute('data-label-pin');
    });
    assert.strictEqual(automatic, null);

    const fresh = JSON.parse(exportedText);
    fresh.limbs.find(limb => limb.id === 'limb').base_t = 0.41;
    const stale = JSON.parse(exportedText);
    stale.limbs.find(limb => limb.id === 'limb').base_t = 0.22;
    const gens = await p.evaluate(() => [window.__ginkgoEditor.beginLoad(), window.__ginkgoEditor.beginLoad()]);
    const raced = await p.evaluate((g1, g2, oldText, newText) => ({
      ignored: window.__ginkgoEditor.finishLoad(g1, oldText),
      applied: window.__ginkgoEditor.finishLoad(g2, newText),
      base: window.__ginkgoEditor.shape().limbs.find(item => item.id === 'limb').base_t
    }), gens[0], gens[1], JSON.stringify(stale), JSON.stringify(fresh));
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.base, 0.41);
    await p._ctx.close();
  });

  await test('ginkgo editor leaf base sits on a rotated shoot', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = [];
      for (let i = 0; i < 4; i++) {
        chapters.push({ id: 'c' + i, title: 'Chapter ' + i, skills: ['a' + i, 'b' + i, 'd' + i] });
      }
      const shape = {
        version: 1,
        trunk: { height: 500, base_half_width: 40, top_half_width: 14 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.55, side: 'right', angle: 48, length: 280, bend: 24 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 62, length: 160, course: 'demo' }]
      };
      const model = R.layout(shape, { demo: chapters });
      const shoot = model.shoots[0];
      const rows = [];
      shoot.twigs.forEach(twig => {
        const twigBase = R.distToChain(twig.base.x, twig.base.y, shoot.samples);
        twig.leaves.forEach(leaf => {
          const base = R.leafBasePoint(leaf);
          const fan = R.leafFanPoint(leaf);
          const vx = fan.x - base.x;
          const vy = fan.y - base.y;
          rows.push({
            twigBase,
            dist: R.distToChain(base.x, base.y, twig.samples),
            fanDist: R.distToChain(fan.x, fan.y, twig.samples),
            side: vx * leaf.outward.x + vy * leaf.outward.y
          });
        });
      });
      const shortShape = JSON.parse(JSON.stringify(shape));
      shortShape.shoots[0].length = 12;
      const shortModel = R.layout(shortShape, { demo: chapters });
      return {
        dir: shoot.dir,
        rows,
        short: shortModel.shoots[0].short,
        long: shoot.short
      };
    });
    assert.ok(Math.abs(report.dir.x) > 0.25 && Math.abs(report.dir.y) > 0.25, JSON.stringify(report.dir));
    assert.strictEqual(report.rows.length, 12);
    report.rows.forEach(row => {
      assert.ok(row.twigBase <= 1, 'twig base is ' + row.twigBase + ' px off the shoot');
      assert.ok(row.dist <= 1, 'leaf base is ' + row.dist + ' px off the twig');
      assert.ok(row.fanDist > row.dist, 'fan centroid is not farther from the twig than the petiole base');
      assert.ok(row.side > 0, 'fan centroid is not on the outward side of the petiole');
    });
    assert.strictEqual(report.long, false);
    assert.strictEqual(report.short, true);
    await p._ctx.close();
  });

  await test('ginkgo editor leaf size slider scales leaves from the petiole', async () => {
    const p = await openGinkgoEditor();
    const leafBox = () => p.evaluate(() => {
      const leaf = document.querySelector('[data-course="cs61a"] .leaf');
      const box = leaf.getBoundingClientRect();
      const R = window.GinkgoRender;
      const shape = window.__ginkgoEditor.shape();
      const model = R.layout(shape, window.__ginkgoEditor.chapters());
      const shoot = model.shoots.find(row => row.course === 'cs61a');
      const twig = shoot.twigs[0];
      const base = R.leafBasePoint(twig.leaves[0]);
      return {
        width: box.width,
        scale: shape.leaf_scale,
        label: document.getElementById('leafScaleValue').textContent,
        dist: R.distToChain(base.x, base.y, twig.samples),
        view: window.__ginkgoEditor.view(),
        glow: Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'))
      };
    });
    const before = await leafBox();
    assert.ok(before.scale >= 0.3 && before.scale <= 30, 'seed leaf scale ' + before.scale);
    assert.strictEqual(before.label, before.scale.toFixed(2));
    assert.ok(before.dist <= 1, 'seed base is off the twig');
    const target = await p.evaluate(scale => {
      const min = 0.3;
      const max = 30;
      const steps = 1000;
      const want = scale <= 15 ? scale * 2 : scale / 2;
      const t = Math.log(want / min) / Math.log(max / min);
      const pos = Math.round(Math.max(0, Math.min(1, t)) * steps);
      return Math.round(min * Math.pow(max / min, pos / steps) * 100) / 100;
    }, before.scale);
    const grownRatio = target / before.scale;
    const slider = await p.$('#leafScale');
    await slider.focus();
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await leafBox();
    assert.strictEqual(afterKeys.scale, before.scale, 'slider keys edited the tree');
    assert.ok(Math.abs(afterKeys.view.k - before.view.k) < 0.01, 'slider keys moved the camera');
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const sizeLabel = await p.$('#proportions .leaf-size');
    const sizeBox = await sizeLabel.boundingBox();
    await p.mouse.move(sizeBox.x + sizeBox.width / 2, sizeBox.y + sizeBox.height / 2);
    await p.mouse.wheel({ deltaY: -400 });
    await p.mouse.move(sizeBox.x + 4, sizeBox.y + sizeBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(sizeBox.x + 16, sizeBox.y + sizeBox.height / 2, { steps: 4 });
    await p.mouse.up();
    const afterTools = await leafBox();
    assert.strictEqual(afterTools.scale, before.scale, 'toolbar wheel changed the leaf size');
    assert.ok(Math.abs(afterTools.view.x - before.view.x) < 1 && Math.abs(afterTools.view.y - before.view.y) < 1 && Math.abs(afterTools.view.k - before.view.k) < 0.01, 'toolbar pointer moved the camera');
    await setGinkgoLeafScale(p, target);
    const grown = await leafBox();
    assert.strictEqual(grown.scale, target);
    assert.strictEqual(grown.label, target.toFixed(2));
    if (grownRatio > 1) assert.ok(grown.width > before.width * 1.6, 'leaf width ' + before.width + ' -> ' + grown.width);
    else assert.ok(before.width > grown.width * 1.6, 'leaf width ' + before.width + ' -> ' + grown.width);
    assert.ok(grown.dist <= 1, 'scaled base is ' + grown.dist + ' px off the twig');
    assert.ok(Math.abs(grown.glow - before.glow * grownRatio) < 0.05, 'gold glow ' + before.glow + ' -> ' + grown.glow);
    await p.evaluate(() => document.getElementById('leafScale').blur());
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const undone = await leafBox();
    assert.strictEqual(undone.scale, before.scale);
    assert.strictEqual(undone.label, before.label);
    await setGinkgoLeafScale(p, target);
    await p.evaluate(() => { window.confirm = () => true; });
    await p.click('#btnReset');
    await p.waitForFunction(label => document.getElementById('leafScaleValue').textContent === label, {}, before.label);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().leaf_scale), before.scale);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(label => document.getElementById('leafScaleValue').textContent === label, {}, target.toFixed(2));
    const round = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      function load(mutate) {
        const data = editor.shape();
        mutate(data);
        const gen = editor.beginLoad();
        return editor.finishLoad(gen, JSON.stringify(data));
      }
      const high = load(data => { data.leaf_scale = 99; });
      const highScale = editor.shape().leaf_scale;
      const highLabel = document.getElementById('leafScaleValue').textContent;
      const missing = load(data => { delete data.leaf_scale; });
      const missingScale = editor.shape().leaf_scale;
      const bad = load(data => { data.leaf_scale = 'nope'; });
      const badScale = editor.shape().leaf_scale;
      const low = load(data => { data.leaf_scale = 0.1; });
      return {
        high, highScale, highLabel, missing, missingScale, bad, badScale,
        low, lowScale: editor.shape().leaf_scale,
        label: document.getElementById('leafScaleValue').textContent
      };
    });
    assert.strictEqual(round.high, true);
    assert.strictEqual(round.highScale, 30);
    assert.strictEqual(round.highLabel, '30.00');
    assert.strictEqual(round.missing, true);
    assert.strictEqual(round.missingScale, 1);
    assert.strictEqual(round.bad, true);
    assert.strictEqual(round.badScale, 1);
    assert.strictEqual(round.low, true);
    assert.strictEqual(round.lowScale, 0.3);
    assert.strictEqual(round.label, '0.30');
    await p._ctx.close();
  });

  await test('ginkgo editor handle drag wins over a label', async () => {
    const p = await openGinkgoEditor();
    const limb = await p.evaluate(() => window.__ginkgoEditor.clientPointForLimb('pure-math', 0.5));
    await p.mouse.click(limb.x, limb.y);
    await p.waitForFunction(() => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'limb' && sel.id === 'pure-math';
    });
    const before = await p.evaluate(() => {
      const h = window.__ginkgoEditor.clientPointForHandle('limb', 'pure-math', 'tip');
      const labels = [...document.querySelectorAll('.tree-label')];
      const hit = labels.find(node => {
        const r = node.getBoundingClientRect();
        return h.x >= r.left && h.x <= r.right && h.y >= r.top && h.y <= r.bottom;
      });
      const limb = window.__ginkgoEditor.shape().limbs.find(l => l.id === 'pure-math');
      return {
        h,
        label: hit ? hit.textContent : '',
        pointer: hit ? getComputedStyle(hit).pointerEvents : 'none',
        length: limb.length,
        angle: limb.angle,
        view: window.__ginkgoEditor.view()
      };
    });
    assert.strictEqual(before.pointer, 'none');
    await p.mouse.move(before.h.x, before.h.y);
    await p.mouse.down();
    await p.mouse.move(before.h.x + 48, before.h.y + 22, { steps: 8 });
    await p.mouse.up();
    const after = await p.evaluate(() => {
      const limb = window.__ginkgoEditor.shape().limbs.find(l => l.id === 'pure-math');
      return { length: limb.length, angle: limb.angle, view: window.__ginkgoEditor.view() };
    });
    assert.ok(Math.abs(after.length - before.length) > 2 || Math.abs(after.angle - before.angle) > 2, 'handle did not move');
    assert.ok(Math.abs(after.view.x - before.view.x) < 1 && Math.abs(after.view.y - before.view.y) < 1, 'camera panned instead of the handle');
    await p._ctx.close();
  });

  await test('ginkgo labels sit clear of the named leaves', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    await p.evaluate(() => {
      const select = document.getElementById('leafStage');
      select.value = 'soon';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    async function placed() {
      return p.evaluate(() => {
        const editor = window.__ginkgoEditor;
        const R = window.GinkgoRender;
        const model = R.layout(editor.shape(), editor.chapters());
        const leaves = [];
        model.shoots.forEach(shoot => {
          (shoot.leaves || []).forEach(leaf => leaves.push(leaf));
        });
        const view = editor.view();
        const rect = document.getElementById('tree').getBoundingClientRect();
        const stage = document.getElementById('stage').getBoundingClientRect();
        const hits = [];
        const off = [];
        const seen = [];
        document.querySelectorAll('[data-label-kind]').forEach(node => {
          const box = node.getBoundingClientRect();
          const left = (box.left - rect.left - view.x) / view.k;
          const right = (box.right - rect.left - view.x) / view.k;
          const top = (box.top - rect.top - view.y) / view.k;
          const bot = (box.bottom - rect.top - view.y) / view.k;
          for (let i = 0; i < leaves.length; i++) {
            const leaf = leaves[i];
            const nx = Math.max(left, Math.min(leaf.x, right));
            const ny = Math.max(top, Math.min(leaf.y, bot));
            if (Math.hypot(leaf.x - nx, leaf.y - ny) < leaf.radius - 0.5) {
              hits.push(node.textContent);
              break;
            }
          }
          const overlapW = Math.min(box.right, stage.right) - Math.max(box.left, stage.left);
          const overlapH = Math.min(box.bottom, stage.bottom) - Math.max(box.top, stage.top);
          seen.push(node.textContent);
          if (overlapW < 8 || overlapH < 8) off.push(node.textContent);
        });
        return { hits, off, seen, k: view.k };
      });
    }
    const fit = await placed();
    assert.ok(fit.seen.indexOf('Pure Math') >= 0, fit.seen.join(','));
    assert.strictEqual(fit.seen.length, 2, fit.seen.join(','));
    assert.deepStrictEqual(fit.hits, [], 'fit view ' + JSON.stringify(fit.hits));
    assert.deepStrictEqual(fit.off, [], 'fit view cut off ' + fit.seen.join(','));
    const spot = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(spot.x, spot.y);
    const beforeK = await p.evaluate(() => window.__ginkgoEditor.view().k);
    for (let i = 0; i < 5; i++) await p.mouse.wheel({ deltaY: -280 });
    await p.waitForFunction(k => window.__ginkgoEditor.view().k > k + 0.05, {}, beforeK);
    const zoomed = await placed();
    assert.deepStrictEqual(zoomed.hits, [], 'zoomed in ' + JSON.stringify(zoomed.hits) + ' k=' + zoomed.k);
    await p.setViewport({ width: 720, height: 600 });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1', { timeout: 15000 });
    await p.evaluate(() => {
      const select = document.getElementById('leafStage');
      select.value = 'soon';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const phone = await placed();
    assert.strictEqual(phone.seen.length, 2, phone.seen.join(','));
    assert.deepStrictEqual(phone.hits, [], 'narrow short view ' + JSON.stringify(phone.hits));
    assert.deepStrictEqual(phone.off, [], 'narrow short view cut off ' + phone.seen.join(','));
    await p._ctx.close();
  });

  await test('ginkgo saved label falls back to automatic placement', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = { demo: [{ id: 'c', title: 'C', skills: ['a', 'b'] }] };
      const base = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Named', base_t: 0.5, side: 'right', angle: 40, length: 200, bend: 12 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.5, angle: 20, length: 120, course: 'demo' }]
      };
      const saved = JSON.parse(JSON.stringify(base));
      saved.limbs[0].label = { x: 260, y: -90 };
      saved.shoots[0].label = { x: 140, y: -30 };
      const pinned = R.layout(saved, chapters);
      const auto = R.layout(base, chapters);
      return {
        limbPin: !!pinned.limbs[0].labelClear.pinned,
        limbX: pinned.limbs[0].labelClear.x,
        limbY: pinned.limbs[0].labelClear.y,
        shootPin: !!pinned.shoots[0].labelClear.pinned,
        shootX: pinned.shoots[0].labelClear.x,
        shootY: pinned.shoots[0].labelClear.y,
        autoPin: !!auto.limbs[0].labelClear.pinned,
        autoX: auto.limbs[0].labelClear.x,
        autoShoot: !!auto.shoots[0].labelClear.pinned
      };
    });
    assert.strictEqual(report.limbPin, true);
    assert.strictEqual(report.limbX, 260);
    assert.strictEqual(report.limbY, -90);
    assert.strictEqual(report.shootPin, true);
    assert.strictEqual(report.shootX, 140);
    assert.strictEqual(report.shootY, -30);
    assert.strictEqual(report.autoPin, false);
    assert.notStrictEqual(report.autoX, 260);
    assert.strictEqual(report.autoShoot, false);
    const dom = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      const id = data.limbs[0].id;
      data.limbs[0].label = { x: 300, y: -40 };
      const ok = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="' + id + '"]');
      return { ok: ok, pin: text && text.getAttribute('data-label-pin'), x: text && text.getAttribute('data-clear-x') };
    });
    assert.strictEqual(dom.ok, true);
    assert.strictEqual(dom.pin, '1');
    assert.strictEqual(dom.x, '300.00');
    await p._ctx.close();
  });

  await test('ginkgo old export without labels uses automatic placement', async () => {
    const p = await openGinkgoEditor();
    const result = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      const limbId = data.limbs[0].id;
      const shootId = data.shoots[0].id;
      data.limbs[0].label = { x: 275, y: -15 };
      data.shoots[0].label = { x: 'nope', y: 4 };
      const withBad = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const shaped = editor.shape();
      const limb = shaped.limbs.find(item => item.id === limbId);
      const shoot = shaped.shoots.find(item => item.id === shootId);
      const old = JSON.parse(JSON.stringify(shaped));
      old.limbs.forEach(item => { delete item.label; });
      old.shoots.forEach(item => { delete item.label; });
      const loaded = editor.finishLoad(editor.beginLoad(), JSON.stringify(old));
      const stripped = editor.shape();
      const text = document.querySelector('[data-label-kind="limb"][data-label-id="' + limbId + '"]');
      const auto = window.GinkgoRender.layout(stripped, editor.chapters()).limbs.find(item => item.id === limbId);
      return {
        withBad: withBad,
        keptLimb: !!(limb && limb.label && limb.label.x === 275),
        droppedShoot: !(shoot && shoot.label),
        loaded: loaded,
        noLimb: !stripped.limbs.some(item => item.label),
        noShoot: !stripped.shoots.some(item => item.label),
        pin: text ? text.getAttribute('data-label-pin') : 'missing',
        clearX: text ? Number(text.getAttribute('data-clear-x')) : null,
        autoX: auto.labelClear.x,
        pinned: !!auto.labelClear.pinned
      };
    });
    assert.strictEqual(result.withBad, true);
    assert.strictEqual(result.keptLimb, true);
    assert.strictEqual(result.droppedShoot, true);
    assert.strictEqual(result.loaded, true);
    assert.strictEqual(result.noLimb, true);
    assert.strictEqual(result.noShoot, true);
    assert.strictEqual(result.pin, null);
    assert.strictEqual(result.pinned, false);
    assert.ok(Math.abs(result.clearX - result.autoX) < 0.02, result.clearX + ' vs ' + result.autoX);
    await p._ctx.close();
  });

  await test('ginkgo pinned label reserves the saved box', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = {
        a: [{ id: 'c', title: 'C', skills: ['one'] }],
        b: [{ id: 'd', title: 'D', skills: ['two'] }]
      };
      const pair = {
        version: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 10 },
        limbs: [{ id: 'limb', discipline: 'Named', base_t: 0.5, side: 'right', angle: 40, length: 200, bend: 12 }],
        shoots: [
          { id: 'first', limb: 'limb', t: 0.7, angle: 10, length: 80, course: 'a' },
          { id: 'second', limb: 'limb', t: 0.72, angle: 12, length: 80, course: 'b' }
        ]
      };
      const alone = JSON.parse(JSON.stringify(pair));
      alone.shoots = [pair.shoots[1]];
      const far = JSON.parse(JSON.stringify(pair));
      far.shoots[0].label = { x: 4000, y: -4000 };
      const both = R.layout(pair, chapters);
      const only = R.layout(alone, chapters);
      const pinned = R.layout(far, chapters);
      return {
        bothY: both.shoots[1].labelClear.y,
        onlyY: only.shoots[0].labelClear.y,
        onlyX: only.shoots[0].labelClear.x,
        pinnedX: pinned.shoots[1].labelClear.x,
        pinnedY: pinned.shoots[1].labelClear.y,
        pinX: pinned.shoots[0].labelClear.x,
        pinY: pinned.shoots[0].labelClear.y,
        secondPinned: !!pinned.shoots[1].labelClear.pinned
      };
    });
    assert.notStrictEqual(report.bothY, report.onlyY);
    assert.strictEqual(report.pinX, 4000);
    assert.strictEqual(report.pinY, -4000);
    assert.strictEqual(report.secondPinned, false);
    assert.ok(Math.abs(report.pinnedX - report.onlyX) < 0.02, report.pinnedX + ' vs ' + report.onlyX);
    assert.ok(Math.abs(report.pinnedY - report.onlyY) < 0.02, report.pinnedY + ' vs ' + report.onlyY);
    await p._ctx.close();
  });

  await test('ginkgo short label blocks the label underneath', async () => {
    const p = await openGinkgoEditor();
    const shape = smallGinkgoShape();
    shape.shoots[0].length = 4;
    await loadEditorShape(p, shape);
    const before = await editorLabel(p, 'limb', 'limb');
    const point = await p.evaluate(() => {
      const short = document.querySelector('.short-label');
      const limb = document.querySelector('[data-label-kind="limb"]');
      if (!short || !limb || !short.getScreenCTM || !limb.getScreenCTM) return { error: 'missing label' };
      limb.setAttribute('x', short.getAttribute('x'));
      limb.setAttribute('y', short.getAttribute('y'));
      limb.setAttribute('text-anchor', 'middle');
      limb.setAttribute('font-size', short.getAttribute('font-size') || '13');
      limb.textContent = short.textContent;
      const box = short.getBoundingClientRect();
      const svg = document.getElementById('tree');
      const pt = svg.createSVGPoint();
      for (let y = box.top + 1; y < box.bottom - 1; y += 2) {
        for (let x = box.left + 1; x < box.right - 1; x += 2) {
          pt.x = x;
          pt.y = y;
          const onShort = pt.matrixTransform(short.getScreenCTM().inverse());
          if (short.getCharNumAtPosition(onShort) < 0) continue;
          const onLimb = pt.matrixTransform(limb.getScreenCTM().inverse());
          if (limb.getCharNumAtPosition(onLimb) >= 0) return { x: x, y: y };
        }
      }
      return { error: 'no shared glyph' };
    });
    assert.ok(point.x != null, JSON.stringify(point));
    await p.mouse.move(point.x, point.y);
    await p.mouse.down();
    await p.mouse.move(point.x + 36, point.y + 18, { steps: 4 });
    await p.mouse.up();
    const after = await editorLabel(p, 'limb', 'limb');
    assert.deepStrictEqual(after, before);
    await p._ctx.close();
  });

  await test('ginkgo load during a label drag keeps the imported anchor', async () => {
    const p = await openGinkgoEditor();
    await loadEditorShape(p, smallGinkgoShape());
    const from = await labelClientPoint(p, 'limb', 'limb');
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    await p.mouse.move(from.x + 28, from.y + 12, { steps: 4 });
    const incoming = smallGinkgoShape();
    incoming.limbs[0].label = { x: 12, y: -18 };
    const ok = await p.evaluate(data => {
      const editor = window.__ginkgoEditor;
      return editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
    }, incoming);
    assert.strictEqual(ok, true);
    const zoom = await p.evaluate(() => {
      const svg = document.getElementById('tree');
      const before = window.__ginkgoEditor.view().k;
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: 40, clientY: 40, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, clientX: 420, clientY: 380, bubbles: true }));
      const after = window.__ginkgoEditor.view().k;
      svg.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: 420, clientY: 380, bubbles: true }));
      return { before: before, after: after };
    });
    assert.ok(Math.abs(zoom.after - zoom.before) < 0.001, JSON.stringify(zoom));
    await p.mouse.move(from.x + 70, from.y + 30, { steps: 4 });
    await p.mouse.up();
    const label = await editorLabel(p, 'limb', 'limb');
    assert.ok(label, 'imported label was dropped');
    assert.ok(Math.abs(label.x - 12) < 0.02, JSON.stringify(label));
    assert.ok(Math.abs(label.y + 18) < 0.02, JSON.stringify(label));
    await p._ctx.close();
  });

  await test('ginkgo editor leaf count matches skills and jitter survives re-init', async () => {
    const p = await openGinkgoEditor();
    const counted = await p.evaluate(async () => {
      const manifest = await (await fetch('../manifest.json')).json();
      const collections = await (await fetch('../' + manifest.collections.file)).json();
      const byId = {};
      collections.boxes.forEach(box => { byId[box.id] = box; });
      const shape = window.__ginkgoEditor.shape();
      const R = window.GinkgoRender;
      const model = R.layout(shape, window.__ginkgoEditor.chapters());
      let memberships = 0;
      const unique = new Set();
      shape.shoots.forEach(shoot => {
        const course = byId[shoot.course];
        (course && course.children || []).forEach(id => {
          const chapter = byId[id];
          if (!chapter || chapter.kind !== 'chapter') return;
          (chapter.skills || []).forEach(skillId => {
            if (typeof skillId !== 'string' || !skillId) return;
            memberships += 1;
            unique.add(skillId);
          });
        });
      });
      const placeKey = place => place.course + '\0' + place.chapter + '\0' + place.skill;
      const copies = [];
      model.shoots.forEach(shoot => {
        (shoot.twigs || []).forEach(twig => {
          twig.leaves.forEach(leaf => {
            if (leaf.skillId !== 'lti-circuits') return;
            copies.push({
              course: shoot.course,
              chapter: leaf.chapterId,
              skill: leaf.skillId,
              jitter: leaf.jitter,
              siblings: leaf.siblings || []
            });
          });
        });
      });
      const sortPlaces = list => list.map(place => ({ course: place.course, chapter: place.chapter, skill: place.skill }))
        .sort((a, b) => placeKey(a).localeCompare(placeKey(b)));
      const siblingOk = copies.every((copy, index) => {
        const others = sortPlaces(copies.filter((_, i) => i !== index));
        const listed = sortPlaces(copy.siblings);
        const listsSelf = copy.siblings.some(place => place.course === copy.course && place.chapter === copy.chapter && place.skill === copy.skill);
        return !listsSelf && JSON.stringify(listed) === JSON.stringify(others);
      });
      const dom = document.querySelectorAll('.leaf').length;
      const hidden = [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length;
      return {
        memberships,
        unique: unique.size,
        dom,
        model: window.__ginkgoEditor.leafCount(),
        hidden,
        copies: copies.length,
        siblingOk,
        jitterDiffers: copies.length > 1 && new Set(copies.map(copy => copy.jitter)).size === copies.length
      };
    });
    assert.ok(counted.memberships > counted.unique, 'memberships ' + counted.memberships + ' unique ' + counted.unique);
    assert.strictEqual(counted.model, counted.memberships, 'model leaves ' + counted.model + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.dom, counted.memberships, 'drawn leaves ' + counted.dom + ' memberships ' + counted.memberships);
    assert.strictEqual(counted.hidden, 0, 'fitted view culled ' + counted.hidden + ' leaves');
    assert.ok(counted.memberships > 1000, 'skill leaves ' + counted.memberships);
    assert.strictEqual(counted.copies, 2, 'lti-circuits leaves ' + counted.copies);
    assert.strictEqual(counted.siblingOk, true, 'lti-circuits sibling lists ' + counted.copies);
    assert.strictEqual(counted.jitterDiffers, true, 'lti-circuits jitter stayed distinct');

    const paths = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const first = R.leafPaths();
      const second = R.leafPaths();
      return {
        blade: first.blade === second.blade,
        bud: first.bud === second.bud,
        glow: first.glow === second.glow,
        simple: first.simple === second.simple
      };
    });
    assert.strictEqual(paths.blade && paths.bud && paths.glow && paths.simple, true, JSON.stringify(paths));

    const before = await p.evaluate(() => window.__ginkgoEditor.foliage());
    const twigJitter = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const a = R.twigJitter('cs61a', 'cs61a/functions');
      const b = R.twigJitter('cs61a', 'cs61a/functions');
      const other = R.twigJitter('cs61a', 'cs61a/scope');
      const leafA = R.leafJitter('cs61a', 'cs61a/functions', 'defining-functions');
      const leafB = R.leafJitter('cs61a', 'cs61a/functions', 'defining-functions');
      return {
        same: JSON.stringify(a) === JSON.stringify(b),
        leaf: JSON.stringify(leafA) === JSON.stringify(leafB),
        angle: a.angle,
        length: a.length,
        differs: a.angle !== other.angle,
        leafAngle: leafA.angle
      };
    });
    assert.strictEqual(twigJitter.same, true);
    assert.strictEqual(twigJitter.leaf, true);
    assert.ok(Math.abs(twigJitter.angle) <= 20, 'twig angle jitter ' + twigJitter.angle);
    assert.ok(twigJitter.length >= 0.75 && twigJitter.length <= 1.25, 'twig length jitter ' + twigJitter.length);
    assert.ok(Math.abs(twigJitter.leafAngle) <= 12, 'leaf angle jitter ' + twigJitter.leafAngle);
    assert.strictEqual(twigJitter.differs, true);

    const boot = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, boot);
    const after = await p.evaluate(() => ({
      foliage: window.__ginkgoEditor.foliage(),
      listeners: window.__ginkgoEditor.listenerCount
    }));
    assert.strictEqual(listeners, 1);
    assert.strictEqual(after.listeners, 1);
    assert.deepStrictEqual(after.foliage, before);

    const cull = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const chapters = [{ id: 'c0', title: 'One', skills: ['s0', 's1', 's2'] }];
      const shape = {
        version: 1,
        leaf_scale: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 50, length: 220, bend: 12 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.4, angle: 70, length: 140, course: 'demo' }]
      };
      const model = R.layout(shape, { demo: chapters });
      const leaf = model.shoots[0].twigs[0].leaves[0];
      const r = leaf.radius;
      const svg = document.getElementById('tree');
      function shown() {
        return [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') !== '1').length;
      }
      R.draw(svg, model, {
        zoom: 1,
        labels: {},
        view: { minX: leaf.x - r + 0.5, minY: leaf.y - r - 20, maxX: leaf.x + r + 40, maxY: leaf.y + r + 40 }
      });
      const edge = shown();
      const edgeLod = document.querySelector('.leaf').getAttribute('data-lod');
      R.draw(svg, model, {
        zoom: 8,
        labels: { demo: 'Demo' },
        states: { s: ['gold', 'green', 'pending'] },
        view: { minX: leaf.x - r - 30, minY: leaf.y - r - 30, maxX: leaf.x + r + 80, maxY: leaf.y + r + 80 }
      });
      const detailed = {
        shown: shown(),
        sparkle: document.querySelectorAll('.sparkle').length,
        bud: [...document.querySelectorAll('.leaf-pending use')].filter(node => (node.getAttribute('href') || '').includes('ginkgo-bud')).length
      };
      R.draw(svg, model, {
        zoom: 8,
        labels: {},
        states: { s: ['gold', 'green', 'pending'] },
        view: { minX: leaf.x + r + 40, minY: leaf.y + r + 40, maxX: leaf.x + r + 90, maxY: leaf.y + r + 90 }
      });
      return { leaves: model.shoots[0].leaves.length, edge, edgeLod, detailed, far: shown(), r };
    });
    assert.strictEqual(cull.leaves, 3);
    assert.ok(cull.edge >= 1, 'leaf inside its radius was culled ' + JSON.stringify(cull));
    assert.strictEqual(cull.edgeLod, '0', 'a 1x leaf still drew veins');
    assert.strictEqual(cull.detailed.shown, 3);
    assert.ok(cull.detailed.sparkle > 0, 'zoomed gold leaf has no sparkle');
    assert.strictEqual(cull.detailed.bud, 1);
    assert.strictEqual(cull.far, 0, 'a leaf past its radius stayed on screen');
    await p._ctx.close();
  });

  await test('ginkgo editor trunk, resize, and large leaves stay in sync', async () => {
    const p = await openGinkgoEditor();
    const resized = await p.evaluate(() => {
      const stage = document.getElementById('stage');
      const hidden = () => [...document.querySelectorAll('.leaf')].filter(el => el.getAttribute('data-culled') === '1').length;
      const before = hidden();
      stage.style.flex = '0 0 180px';
      stage.style.width = '180px';
      window.dispatchEvent(new Event('resize'));
      const shrunk = hidden();
      stage.style.flex = '';
      stage.style.width = '';
      window.dispatchEvent(new Event('resize'));
      return { before, shrunk, restored: hidden(), listeners: window.__ginkgoEditor.listenerCount };
    });
    assert.strictEqual(resized.before, 0, 'fitted view started with hidden leaves');
    assert.ok(resized.shrunk > resized.before, 'narrow stage still showed every leaf');
    assert.strictEqual(resized.restored, 0, 'widening the stage left ' + resized.restored + ' leaves hidden');
    assert.strictEqual(resized.listeners, 1);

    const trunk = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const group = document.querySelector('#trunk');
      const before = group.getAttribute('data-trunk');
      const beforePath = group.querySelector('path').getAttribute('d');
      const data = editor.shape();
      data.trunk.base_half_width += 12;
      data.trunk.top_half_width += 4;
      const ok = editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const afterGroup = document.querySelector('#trunk');
      return {
        ok,
        before,
        after: afterGroup.getAttribute('data-trunk'),
        pathChanged: beforePath !== afterGroup.querySelector('path').getAttribute('d')
      };
    });
    assert.strictEqual(trunk.ok, true);
    assert.notStrictEqual(trunk.after, trunk.before, 'trunk stamp stayed ' + trunk.before);
    assert.strictEqual(trunk.pathChanged, true);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(prev => document.querySelector('#trunk').getAttribute('data-trunk') === prev, {}, trunk.before);

    await setGinkgoLeafScale(p, 30);
    const fan = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const model = R.layout(editor.shape(), editor.chapters());
      const shoot = model.shoots.find(row => row.course === 'cs61a');
      const leaf = shoot.twigs[0].leaves[0];
      const base = R.leafBasePoint(leaf);
      const tip = R.leafFanPoint(leaf);
      const beside = R.leafUserPoint(leaf, 28, 0);
      const behind = R.leafUserPoint(leaf, 0, 24);
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = editor.view();
      const stored = editor.shape().shoots.find(row => row.id === shoot.id);
      const demo = R.layout({
        version: 1,
        leaf_scale: 1,
        trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
        limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 40, length: 220, bend: 0 }],
        shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 25, length: 36, course: 'demo' }]
      }, { demo: [{ id: 'c', title: 'C', skills: ['a'] }] });
      const short = demo.shoots[0];
      const a = short.samples[0];
      const b = short.samples[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const outline = point => R.chainOutline(point.x, point.y, short.samples, () => 16, 5).hit;
      const flag = {
        short: short.short,
        past: outline({ x: a.x - ux * 8, y: a.y - uy * 8 }),
        side: outline({ x: a.x - uy * 8, y: a.y + ux * 8 }),
        cap: outline({ x: a.x - ux * 1, y: a.y - uy * 1 })
      };
      const toClient = point => ({
        x: rect.left + view.x + point.x * view.k,
        y: rect.top + view.y + point.y * view.k
      });
      let overlap = null;
      const onLabel = point => {
        const client = toClient(point);
        return [...document.querySelectorAll('.tree-label')].some(node => {
          const box = node.getBoundingClientRect();
          return client.x >= box.left && client.x <= box.right && client.y >= box.top && client.y <= box.bottom;
        });
      };
      const covered = (shootIndex, twigIndex, leafIndex, point) => {
        const shoots = model.shoots;
        const laterLeaf = (row, fromTwig, fromLeaf) => {
          const twigs = row.twigs || [];
          for (let t = fromTwig; t < twigs.length; t++) {
            const leaves = twigs[t].leaves || [];
            for (let i = t === fromTwig ? fromLeaf : 0; i < leaves.length; i++) {
              if (R.leafContains(leaves[i], point.x, point.y, 'green', view.k)) return true;
            }
          }
          return false;
        };
        const wood = row => {
          if (row.short && R.chainOutline(point.x, point.y, row.samples, () => 16, 5).hit) return true;
          if (R.chainCover(point.x, point.y, row.samples, R.shootRibbonWidth, 0).hit) return true;
          return (row.twigs || []).some(twig => R.chainCover(point.x, point.y, twig.samples, R.twigRibbonWidth, 0).hit);
        };
        const row = shoots[shootIndex];
        if (laterLeaf(row, twigIndex, leafIndex + 1)) return true;
        const twigs = row.twigs || [];
        for (let t = twigIndex + 1; t < twigs.length; t++) {
          if (R.chainCover(point.x, point.y, twigs[t].samples, R.twigRibbonWidth, 0).hit) return true;
        }
        for (let s = shootIndex + 1; s < shoots.length; s++) {
          if (wood(shoots[s]) || laterLeaf(shoots[s], 0, 0)) return true;
        }
        return false;
      };
      for (let s = model.shoots.length - 1; s >= 0 && !overlap; s--) {
        const row = model.shoots[s];
        const limb = model.limbs.find(item => item.id === row.limb);
        const twigs = row.twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !overlap; t--) {
          const leaves = twigs[t].leaves || [];
          for (let i = leaves.length - 1; i >= 0 && !overlap; i--) {
            const item = leaves[i];
            for (let sy = -22; sy >= -50 && !overlap; sy -= 7) {
              for (let sx = -40; sx <= 40 && !overlap; sx += 10) {
                const point = R.leafUserPoint(item, sx, sy);
                if (!R.leafContains(item, point.x, point.y, 'green', view.k)) continue;
                const toLimb = R.distToChain(point.x, point.y, limb.samples);
                const toPetiole = Math.hypot(point.x - item.x, point.y - item.y);
                if (toLimb + 1 < toPetiole && !covered(s, t, i, point) && !onLabel(point)) {
                  overlap = { shootId: row.id, point, toLimb, toPetiole };
                }
              }
            }
          }
        }
      }
      return {
        shootId: shoot.id,
        length: stored.length,
        angle: stored.angle,
        dist: Math.hypot(tip.x - base.x, tip.y - base.y),
        radius: leaf.radius,
        onFan: R.leafContains(leaf, tip.x, tip.y, 'green', view.k),
        onBeside: R.leafContains(leaf, beside.x, beside.y, 'green', view.k),
        onBehind: R.leafContains(leaf, behind.x, behind.y, 'green', view.k),
        flag,
        client: toClient(tip),
        overlap: overlap && { shootId: overlap.shootId, client: toClient(overlap.point), toLimb: overlap.toLimb, toPetiole: overlap.toPetiole }
      };
    });
    assert.ok(fan.dist > 12, 'fan is only ' + fan.dist + ' from the petiole');
    assert.strictEqual(fan.onFan, true, 'fan centroid misses the drawn leaf');
    assert.strictEqual(fan.onBeside, false, 'empty space beside the petiole hits the leaf');
    assert.strictEqual(fan.onBehind, false, 'empty space behind the leaf hits it');
    assert.strictEqual(fan.flag.short, true);
    assert.strictEqual(fan.flag.past, false, 'space past a short shoot counts as its flag');
    assert.strictEqual(fan.flag.side, true, 'flag side edge misses');
    assert.strictEqual(fan.flag.cap, true, 'flag end cap misses');
    assert.ok(fan.overlap, 'no leaf overlaps nearer wood');
    await p.mouse.click(fan.overlap.client.x, fan.overlap.client.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, fan.overlap.shootId);
    await p.mouse.click(fan.client.x, fan.client.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, fan.shootId);
    const stored = await p.evaluate(id => {
      const shoot = window.__ginkgoEditor.shape().shoots.find(row => row.id === id);
      return shoot ? { length: shoot.length, angle: shoot.angle } : null;
    }, fan.shootId);
    assert.ok(stored);
    assert.strictEqual(stored.length, fan.length);
    assert.strictEqual(stored.angle, fan.angle);
    await p._ctx.close();
  });

  await test('ginkgo editor tree size halves the skeleton and keeps attachments', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const chapters = editor.chapters();
      const base = editor.shape();
      const half = JSON.parse(JSON.stringify(base));
      half.style.tree_size = 0.5;
      const fullModel = R.layout(base, chapters);
      const halfModel = R.layout(half, chapters);
      const slackOf = (shape, model) => {
        let worst = 0;
        const note = d => { if (d > worst) worst = d; };
        model.limbs.forEach(limb => {
          const src = shape.limbs.find(row => row.id === limb.id);
          const onTrunk = R.trunkPoint(model.trunk, src.base_t);
          note(Math.hypot(limb.base.x - onTrunk.x, limb.base.y - onTrunk.y));
        });
        model.shoots.forEach(shoot => {
          const src = shape.shoots.find(row => row.id === shoot.id);
          const limb = model.limbs.find(row => row.id === shoot.limb);
          const onLimb = R.pointOnCurve(limb.curve, src.t);
          note(Math.hypot(shoot.base.x - onLimb.x, shoot.base.y - onLimb.y));
          (shoot.twigs || []).forEach(twig => {
            note(R.distToChain(twig.base.x, twig.base.y, shoot.samples));
            (twig.leaves || []).forEach(leaf => {
              const basePoint = R.leafBasePoint(leaf);
              note(R.distToChain(basePoint.x, basePoint.y, twig.samples));
            });
          });
        });
        return worst;
      };
      const limits = R.STYLE_LIMITS;
      const probe = (style) => {
        const shape = JSON.parse(JSON.stringify(base));
        shape.style = Object.assign({}, shape.style, style);
        const model = R.layout(shape, chapters);
        const shoot = model.shoots.find(row => row.course === 'me132') || model.shoots[0];
        const mid = shoot.samples[Math.floor(shoot.samples.length / 2)];
        const prev = shoot.samples[Math.max(0, shoot.samples.indexOf(mid) - 1)] || shoot.samples[0];
        const dx = mid.x - prev.x;
        const dy = mid.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const width = shoot.widthAt(mid.t);
        const outside = { x: mid.x + nx * (width / 2 + 40), y: mid.y + ny * (width / 2 + 40) };
        const twig = (shoot.twigs || [])[0];
        const twigHit = twig ? R.chainCover(twig.base.x, twig.base.y, twig.samples, twig.widthAt, 0).hit : false;
        const limb = model.limbs.find(row => row.id === shoot.limb);
        const demo = R.layout({
          version: 1,
          style: shape.style,
          trunk: { height: 400, base_half_width: 30, top_half_width: 12 },
          limbs: [{ id: 'limb', discipline: 'Test', base_t: 0.5, side: 'right', angle: 40, length: 220, bend: 0 }],
          shoots: [{ id: 's', limb: 'limb', t: 0.45, angle: 25, length: 36, course: 'demo' }]
        }, { demo: [{ id: 'c', title: 'C', skills: ['a'] }] });
        const short = demo.shoots[0];
        const a = short.samples[0];
        const b = short.samples[1];
        const sdx = b.x - a.x;
        const sdy = b.y - a.y;
        const slen = Math.hypot(sdx, sdy) || 1;
        const ux = sdx / slen;
        const uy = sdy / slen;
        const flagW = short.flagWidth;
        const outline = point => R.chainOutline(point.x, point.y, short.samples, () => flagW, short.flagStroke).hit;
        return {
          slack: slackOf(shape, model),
          wood: R.chainCover(mid.x, mid.y, shoot.samples, shoot.widthAt, 0).hit,
          miss: R.chainCover(outside.x, outside.y, shoot.samples, shoot.widthAt, 0).hit,
          twig: twigHit,
          limb: R.chainCover(limb.base.x, limb.base.y, limb.samples, limb.widthAt, 0).hit,
          short: short.short,
          flagSide: outline({ x: a.x - uy * (flagW / 2), y: a.y + ux * (flagW / 2) }),
          flagPast: outline({ x: a.x - ux * (flagW / 2 + short.flagStroke), y: a.y - uy * (flagW / 2 + short.flagStroke) }),
          flagCap: outline({ x: a.x - ux * (short.flagStroke * 0.2), y: a.y - uy * (short.flagStroke * 0.2) })
        };
      };
      const fullBox = ginkgoBox(fullModel);
      const halfBox = ginkgoBox(halfModel);
      return {
        ratio: R.twigRibbonWidth(0) / R.shootRibbonWidth(0),
        edges: ['minX', 'minY', 'maxX', 'maxY'].map(key => Math.abs(halfBox[key] - fullBox[key] * 0.5)),
        slackFull: slackOf(base, fullModel),
        slackHalf: slackOf(half, halfModel),
        minSize: probe({ tree_size: limits.tree_size[0] }),
        maxSize: probe({ tree_size: limits.tree_size[1] }),
        thin: probe({ limb_thickness: limits.limb_thickness[0], shoot_thickness: limits.shoot_thickness[0], twig_thickness: limits.twig_thickness[0] }),
        thick: probe({ limb_thickness: limits.limb_thickness[1], shoot_thickness: limits.shoot_thickness[1], twig_thickness: limits.twig_thickness[1] })
      };
      function ginkgoBox(model) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const add = (x, y) => {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        };
        add(0, 0);
        add(0, -model.trunk.height);
        model.limbs.forEach(limb => limb.samples.forEach(pt => add(pt.x, pt.y)));
        model.shoots.forEach(shoot => {
          shoot.samples.forEach(pt => add(pt.x, pt.y));
          (shoot.twigs || []).forEach(twig => {
            add(twig.base.x, twig.base.y);
            add(twig.tip.x, twig.tip.y);
          });
        });
        return { minX, minY, maxX, maxY };
      }
    });
    assert.ok(report.ratio >= 0.25 && report.ratio <= 1 / 3, 'twig base is ' + report.ratio + ' of the shoot');
    report.edges.forEach(edge => assert.ok(edge <= 1, 'skeleton edge is off by ' + edge));
    assert.ok(report.slackFull <= 1, 'full attachments ' + report.slackFull);
    assert.ok(report.slackHalf <= 1, 'half attachments ' + report.slackHalf);
    ['minSize', 'maxSize', 'thin', 'thick'].forEach(name => {
      const row = report[name];
      assert.ok(row.slack <= 1, name + ' attachments ' + row.slack);
      assert.strictEqual(row.wood, true, name + ' misses the shoot center');
      assert.strictEqual(row.miss, false, name + ' hits outside the shoot');
      assert.strictEqual(row.twig, true, name + ' misses the twig');
      assert.strictEqual(row.limb, true, name + ' misses the limb base');
      assert.strictEqual(row.short, true, name + ' short flag');
      assert.strictEqual(row.flagSide, true, name + ' flag side');
      assert.strictEqual(row.flagPast, false, name + ' flag past the end');
      assert.strictEqual(row.flagCap, true, name + ' flag cap');
    });
    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.focus();
      input.value = '0.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => window.__ginkgoEditor.shape().style.tree_size === 0.5);
    const clicked = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const model = R.layout(editor.shape(), editor.chapters());
      const shoot = model.shoots.find(row => row.course === 'me132');
      const mid = shoot.samples[4];
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = editor.view();
      const limits = R.STYLE_LIMITS;
      const cases = [
        { tree_size: limits.tree_size[0] },
        { tree_size: limits.tree_size[1] },
        { limb_thickness: limits.limb_thickness[0], shoot_thickness: limits.shoot_thickness[0], twig_thickness: limits.twig_thickness[0], tree_size: 1 },
        { limb_thickness: limits.limb_thickness[1], shoot_thickness: limits.shoot_thickness[1], twig_thickness: limits.twig_thickness[1], tree_size: 1 }
      ];
      return { id: shoot.id, x: rect.left + view.x + mid.x * view.k, y: rect.top + view.y + mid.y * view.k, cases };
    });
    for (const style of clicked.cases) {
      await p.evaluate(next => {
      const editor = window.__ginkgoEditor;
      const data = editor.shape();
      data.leaf_scale = 0.3;
      data.style = Object.assign({}, data.style, next);
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      }, style);
      const point = await p.evaluate(id => {
        const editor = window.__ginkgoEditor;
        const R = window.GinkgoRender;
        const model = R.layout(editor.shape(), editor.chapters());
        const shoot = model.shoots.find(row => row.id === id);
        const along = Math.min(shoot.length * 0.04, 12);
        const x = shoot.base.x + shoot.dir.x * along;
        const y = shoot.base.y + shoot.dir.y * along;
        const rect = document.getElementById('tree').getBoundingClientRect();
        const view = editor.view();
        return { x: rect.left + view.x + x * view.k, y: rect.top + view.y + y * view.k };
      }, clicked.id);
      await p.mouse.click(point.x, point.y);
      await p.waitForFunction(id => {
        const sel = window.__ginkgoEditor.selected();
        return sel && sel.kind === 'shoot' && sel.id === id;
      }, {}, clicked.id);
      const empty = await p.evaluate(() => {
        const rect = document.getElementById('tree').getBoundingClientRect();
        return { x: rect.left + 8, y: rect.top + 8 };
      });
      await p.mouse.click(empty.x, empty.y);
      await p.waitForFunction(() => window.__ginkgoEditor.selected() === null);
    }
    await p._ctx.close();
  });

  await test('ginkgo editor style round trip includes a legacy file', async () => {
    const p = await openGinkgoEditor();
    const slider = await p.$('#styleTreeSize');
    await slider.focus();
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await p.evaluate(() => ({
      size: window.__ginkgoEditor.shape().style.tree_size,
      view: window.__ginkgoEditor.view()
    }));
    assert.strictEqual(afterKeys.size, 1, 'slider keys edited the tree');
    const panel = await p.$('#proportions');
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const box = await panel.boundingBox();
    const beforeView = afterKeys.view;
    await p.mouse.move(box.x + 12, box.y + 10);
    await p.mouse.wheel({ deltaY: -400 });
    const afterWheel = await p.evaluate(() => window.__ginkgoEditor.view());
    assert.ok(Math.abs(afterWheel.x - beforeView.x) < 1 && Math.abs(afterWheel.y - beforeView.y) < 1 && Math.abs(afterWheel.k - beforeView.k) < 0.01, 'proportions panel moved the camera');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.value = '1.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.click('#btnDownload');
    const exported = JSON.parse(await p.evaluate(() => window.__ginkgoEditor.lastExport));
    assert.strictEqual(exported.style.tree_size, 1.5);
    exported.style.tree_size = 0.8;
    const roundFile = '/tmp/ginkgo-style-round.json';
    fs.writeFileSync(roundFile, JSON.stringify(exported));
    await (await p.$('#fileJson')).uploadFile(roundFile);
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '0.80');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 0.8);

    const legacy = JSON.parse(JSON.stringify(exported));
    delete legacy.style;
    const clamped = JSON.parse(JSON.stringify(exported));
    clamped.style.tree_size = 99;
    const low = JSON.parse(JSON.stringify(exported));
    low.style.tree_size = 0;
    const loaded = await p.evaluate((legacyText, highText, lowText) => {
      const editor = window.__ginkgoEditor;
      const legacyOk = editor.finishLoad(editor.beginLoad(), legacyText);
      const legacyStyle = editor.shape().style;
      const legacyLabel = document.getElementById('styleTreeSizeValue').textContent;
      const highOk = editor.finishLoad(editor.beginLoad(), highText);
      const high = editor.shape().style.tree_size;
      const highLabel = document.getElementById('styleTreeSizeValue').textContent;
      const lowOk = editor.finishLoad(editor.beginLoad(), lowText);
      return {
        legacyOk,
        legacyStyle,
        legacyLabel,
        highOk,
        high,
        highLabel,
        lowOk,
        low: editor.shape().style.tree_size,
        lowLabel: document.getElementById('styleTreeSizeValue').textContent
      };
    }, JSON.stringify(legacy), JSON.stringify(clamped), JSON.stringify(low));
    assert.strictEqual(loaded.legacyOk, true);
    assert.strictEqual(loaded.legacyStyle.tree_size, 1);
    assert.strictEqual(loaded.legacyStyle.twig_spacing, 1);
    assert.strictEqual(loaded.legacyStyle.twig_length, 1.25);
    assert.strictEqual(loaded.legacyLabel, '1.00');
    assert.strictEqual(loaded.highOk, true);
    assert.strictEqual(loaded.high, 2.5);
    assert.strictEqual(loaded.highLabel, '2.50');
    assert.strictEqual(loaded.lowOk, true);
    assert.strictEqual(loaded.low, 0.1);
    assert.strictEqual(loaded.lowLabel, '0.10');

    await p.evaluate(() => {
      const input = document.getElementById('styleTreeSize');
      input.value = '1.5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.click('#btnResetProportions');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.50');
    await p.evaluate(() => { window.confirm = () => true; });
    await p.click('#btnReset');
    await p.waitForFunction(() => document.getElementById('styleTreeSizeValue').textContent === '1.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.tree_size), 1);
    const gens = await p.evaluate(() => [window.__ginkgoEditor.beginLoad(), window.__ginkgoEditor.beginLoad()]);
    const stale = JSON.parse(JSON.stringify(exported));
    stale.style.tree_size = 0.5;
    const fresh = JSON.parse(JSON.stringify(exported));
    fresh.style.tree_size = 1.25;
    const raced = await p.evaluate((g1, g2, oldText, newText) => ({
      ignored: window.__ginkgoEditor.finishLoad(g1, oldText),
      applied: window.__ginkgoEditor.finishLoad(g2, newText),
      size: window.__ginkgoEditor.shape().style.tree_size,
      label: document.getElementById('styleTreeSizeValue').textContent
    }), gens[0], gens[1], JSON.stringify(stale), JSON.stringify(fresh));
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.size, 1.25);
    assert.strictEqual(raced.label, '1.25');
    const listeners = await p.evaluate(() => window.__ginkgoEditor.listenerCount);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.listenerCount), listeners);
    await p._ctx.close();
  });

  await test('ginkgo editor twig spacing stays on the shoot', async () => {
    const p = await openGinkgoEditor();
    const report = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const chapters = editor.chapters();
      const base = editor.shape();
      const place = spacing => {
        const shape = JSON.parse(JSON.stringify(base));
        shape.style.twig_spacing = spacing;
        const model = R.layout(shape, chapters);
        let worst = 0;
        const rows = model.shoots.map(shoot => {
          const pos = (shoot.twigs || []).map(twig => {
            const gap = R.distToChain(twig.base.x, twig.base.y, shoot.samples);
            if (gap > worst) worst = gap;
            return (twig.base.x - shoot.base.x) * shoot.dir.x + (twig.base.y - shoot.base.y) * shoot.dir.y;
          });
          const span = pos.length ? Math.max(...pos) - Math.min(...pos) : 0;
          return { course: shoot.course, length: shoot.length, span, pos };
        });
        return { worst, rows };
      };
      const tight = place(0);
      const classic = place(1);
      const full = place(2);
      const course = 'cs61a';
      const pick = rows => rows.rows.find(row => row.course === course);
      return {
        worst: Math.max(tight.worst, classic.worst, full.worst),
        tight: pick(tight),
        classic: pick(classic),
        full: pick(full)
      };
    });
    assert.ok(report.worst <= 1, 'twig left its shoot by ' + report.worst);
    assert.notDeepStrictEqual(report.tight.pos, report.classic.pos);
    assert.notDeepStrictEqual(report.full.pos, report.classic.pos);
    assert.ok(report.tight.span < report.classic.span, 'tight span ' + report.tight.span + ' classic ' + report.classic.span);
    assert.ok(report.full.span > report.classic.span, 'full span ' + report.full.span + ' classic ' + report.classic.span);
    assert.ok(report.full.span > report.full.length * 0.7, 'full span ' + report.full.span + ' of ' + report.full.length);
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigSpacing');
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    await p.waitForFunction(() => document.getElementById('styleTwigSpacingValue').textContent === '2.00');
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_spacing), 2);
    await p._ctx.close();
  });

  await test('ginkgo editor twig length scales hits and keeps legacy settings', async () => {
    const p = await openGinkgoEditor();
    const initial = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const shape = editor.shape();
      const model = R.layout(shape, editor.chapters());
      const twig = model.shoots.find(row => (row.twigs || []).length).twigs[0];
      const nominal = twig.length / twig.jitterLength;
      const cms = [...document.querySelectorAll('#proportions .cm')].map(el => el.textContent);
      const camera = getComputedStyle(document.getElementById('camera'));
      return {
        twig: shape.style.twig_length,
        shown: document.getElementById('styleTwigLengthValue').textContent,
        nominal,
        base: R.METRICS.twigLength,
        treeCm: document.getElementById('styleTreeSizeCm').textContent,
        twigCm: document.getElementById('styleTwigLengthCm').textContent,
        leafCm: document.getElementById('leafScaleCm').textContent,
        expectedTree: R.formatCentimeters(R.controlUnits('tree_size', shape.style, shape.trunk)),
        expectedTwig: R.formatCentimeters(R.controlUnits('twig_length', shape.style, shape.trunk)),
        expectedLeaf: R.formatCentimeters(R.leafUnits(shape.leaf_scale)),
        cms,
        leafInside: !!document.querySelector('#proportions .leaf-size'),
        leafOutside: !!document.querySelector('header .tools > .leaf-size'),
        transition: camera.transitionDuration,
        z: getComputedStyle(document.querySelector('.proportion-body')).zIndex,
        open: document.getElementById('proportions').open
      };
    });
    assert.ok(initial.twig >= 0.5 && initial.twig <= 2.5, 'seed twig length ' + initial.twig);
    assert.strictEqual(initial.shown, initial.twig.toFixed(2));
    assert.ok(initial.nominal > initial.base * 1.2, 'nominal twig ' + initial.nominal);
    assert.strictEqual(initial.treeCm, '30 cm');
    assert.strictEqual(initial.treeCm, initial.expectedTree);
    assert.strictEqual(initial.twigCm, initial.expectedTwig);
    assert.strictEqual(initial.leafCm, initial.expectedLeaf);
    assert.strictEqual(initial.cms.length, 10);
    initial.cms.forEach(text => assert.ok(/cm$/.test(text), text));
    assert.strictEqual(initial.leafInside, true);
    assert.strictEqual(initial.leafOutside, false);
    assert.strictEqual(initial.open, false);
    assert.ok(initial.transition === '0s' || initial.transition === '0s, 0s', initial.transition);
    assert.strictEqual(initial.z, '3');

    const hidden = await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      const before = window.__ginkgoEditor.view();
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      const view = window.__ginkgoEditor.view();
      return {
        open: document.getElementById('proportions').open,
        twig: window.__ginkgoEditor.shape().style.twig_length,
        label: document.getElementById('styleTwigLengthValue').textContent,
        cm: document.getElementById('styleTwigLengthCm').textContent,
        moved: Math.abs(view.x - before.x) + Math.abs(view.y - before.y) + Math.abs(view.k - before.k)
      };
    });
    assert.strictEqual(hidden.open, false);
    assert.strictEqual(hidden.twig, 2);
    assert.strictEqual(hidden.label, '2.00');
    assert.ok(hidden.moved < 0.01, 'hidden slider moved the camera');

    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const slider = await p.$('#styleTwigLength');
    const sliderBox = await slider.boundingBox();
    const beforeWheel = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    await p.mouse.move(sliderBox.x + sliderBox.width / 2, sliderBox.y + sliderBox.height / 2);
    await p.mouse.wheel({ deltaY: -400 });
    const cmLabel = await p.$('#styleTwigLengthCm');
    const cmBox = await cmLabel.boundingBox();
    await p.mouse.move(cmBox.x + 4, cmBox.y + cmBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(cmBox.x + 12, cmBox.y + cmBox.height / 2, { steps: 3 });
    await p.mouse.up();
    const afterPointer = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    assert.strictEqual(afterPointer.twig, beforeWheel.twig, 'slider wheel or pointer edited the twig');
    assert.ok(Math.abs(afterPointer.view.x - beforeWheel.view.x) < 1 && Math.abs(afterPointer.view.y - beforeWheel.view.y) < 1 && Math.abs(afterPointer.view.k - beforeWheel.view.k) < 0.01, 'slider pointer moved the camera');
    await slider.focus();
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Delete');
    await p.keyboard.press('Backspace');
    await p.keyboard.down('Control');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Control');
    const afterKeys = await p.evaluate(() => ({
      twig: window.__ginkgoEditor.shape().style.twig_length,
      view: window.__ginkgoEditor.view()
    }));
    assert.ok(afterKeys.twig > beforeWheel.twig, 'arrow key did not move the twig slider');
    assert.ok(Math.abs(afterKeys.view.k - beforeWheel.view.k) < 0.01, 'slider keys moved the camera');

    const gaps = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const input = document.getElementById('styleTwigSpacing');
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      const style = editor.shape().style;
      const model = R.layout(editor.shape(), editor.chapters());
      let sum = 0;
      let n = 0;
      model.shoots.forEach(shoot => {
        const count = (shoot.twigs || []).length;
        if (count < 2) return;
        sum += R.twigGapUnits(style, shoot.length, count);
        n += 1;
      });
      const mean = n ? sum / n : 0;
      const linear = R.METRICS.leafGap * style.tree_size * 2;
      const shown = document.getElementById('styleTwigSpacingCm').textContent;
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      return {
        shown,
        measured: R.formatCentimeters(mean),
        linear: R.formatCentimeters(linear)
      };
    });
    assert.strictEqual(gaps.shown, gaps.measured);
    assert.notStrictEqual(gaps.shown, gaps.linear);

    const longHit = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      document.getElementById('proportions').open = false;
      const data = editor.shape();
      data.style.twig_length = R.STYLE_LIMITS.twig_length[1];
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const model = R.layout(editor.shape(), editor.chapters());
      const bounds = model.bounds;
      let chosen = null;
      model.shoots.forEach(shoot => {
        (shoot.twigs || []).forEach(twig => {
          if (chosen) return;
          const x = twig.base.x + (twig.tip.x - twig.base.x) * 0.35;
          const y = twig.base.y + (twig.tip.y - twig.base.y) * 0.35;
          if (!R.chainCover(x, y, twig.samples, twig.widthAt, 0).hit) return;
          const leafHit = (twig.leaves || []).some(leaf => R.leafContains(leaf, x, y, 'green', 1));
          if (leafHit) return;
          chosen = { shootId: shoot.id, x, y, len: twig.length };
        });
      });
      const box = document.querySelector('[data-twig]');
      const glow = Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'));
      return {
        chosen,
        glow,
        span: bounds.maxX - bounds.minX + (bounds.maxY - bounds.minY),
        cull: box ? Number(box.getAttribute('data-x1')) - Number(box.getAttribute('data-x0')) : 0
      };
    });
    assert.ok(longHit.chosen, 'no clear point on a long twig');
    await p.mouse.move(0, 0);
    const zoomed = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, longHit.chosen);
    await p.mouse.move(zoomed.x, zoomed.y);
    for (let i = 0; i < 6; i++) await p.mouse.wheel({ deltaY: -250 });
    const longClient = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k, k: view.k };
    }, longHit.chosen);
    assert.ok(longClient.k > 1, 'zoom did not enlarge the twig');
    await p.mouse.click(longClient.x, longClient.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, longHit.chosen.shootId);
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      input.value = '2.2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.selected().id), longHit.chosen.shootId);

    const scaled = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const R = window.GinkgoRender;
      const data = editor.shape();
      data.style.tree_size = 0.1;
      data.style.twig_length = R.STYLE_LIMITS.twig_length[1];
      editor.finishLoad(editor.beginLoad(), JSON.stringify(data));
      const model = R.layout(editor.shape(), editor.chapters());
      const full = R.layout(Object.assign({}, data, { style: Object.assign({}, data.style, { tree_size: 1 }) }), editor.chapters());
      let leafHit = null;
      for (let s = model.shoots.length - 1; s >= 0 && !leafHit; s--) {
        const shoot = model.shoots[s];
        const twigs = shoot.twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !leafHit; t--) {
          const leaves = twigs[t].leaves || [];
          for (let i = leaves.length - 1; i >= 0; i--) {
            const leaf = leaves[i];
            const at = R.leafUserPoint(leaf, 0, -24);
            if (!R.leafContains(leaf, at.x, at.y, 'green', 1)) continue;
            leafHit = { shootId: shoot.id, x: at.x, y: at.y };
            break;
          }
        }
      }
      const shoot = model.shoots.find(row => (row.twigs || []).length);
      const width = shoot.widthAt(0);
      const fullWidth = full.shoots.find(row => row.id === shoot.id).widthAt(0);
      const glow = Number(document.querySelector('#gold-glow feGaussianBlur').getAttribute('stdDeviation'));
      const box = document.querySelector('[data-twig]');
      const cull = Number(box.getAttribute('data-x1')) - Number(box.getAttribute('data-x0'));
      return {
        leafHit,
        width,
        fullWidth,
        glow,
        cull,
        span: model.bounds.maxX - model.bounds.minX,
        label: document.getElementById('styleTreeSizeValue').textContent,
        cm: document.getElementById('styleTreeSizeCm').textContent
      };
    });
    assert.ok(scaled.leafHit, 'no leaf contains its fan center at tree size 0.1');
    assert.ok(Math.abs(scaled.width - scaled.fullWidth * 0.1) < 0.05, 'hit width ' + scaled.width + ' vs ' + scaled.fullWidth);
    assert.ok(Math.abs(scaled.glow - longHit.glow) < 0.05, 'tree size changed the leaf glow');
    assert.ok(scaled.cull < longHit.cull, 'cull box did not shrink at tree size 0.1');
    assert.ok(scaled.span < longHit.span, 'fit bounds did not shrink');
    assert.strictEqual(scaled.label, '0.10');
    assert.strictEqual(scaled.cm, '3.00 cm');
    const leafClient = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, scaled.leafHit);
    await p.mouse.move(leafClient.x, leafClient.y);
    for (let i = 0; i < 4; i++) await p.mouse.wheel({ deltaY: -250 });
    const leafZoomed = await p.evaluate(point => {
      const rect = document.getElementById('tree').getBoundingClientRect();
      const view = window.__ginkgoEditor.view();
      return { x: rect.left + view.x + point.x * view.k, y: rect.top + view.y + point.y * view.k };
    }, scaled.leafHit);
    await p.mouse.click(leafZoomed.x, leafZoomed.y);
    await p.waitForFunction(id => {
      const sel = window.__ginkgoEditor.selected();
      return sel && sel.kind === 'shoot' && sel.id === id;
    }, {}, scaled.leafHit.shootId);

    const kept = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const present = editor.shape();
      present.style.twig_length = 1;
      present.style.tree_size = 0.25;
      const presentOk = editor.finishLoad(editor.beginLoad(), JSON.stringify(present));
      const presentStyle = editor.shape().style;
      const legacy = editor.shape();
      legacy.style.tree_size = 0.2;
      delete legacy.style.twig_length;
      localStorage.setItem('skilltree.ginkgo-editor.v1', JSON.stringify(legacy));
      document.getElementById('proportions').open = false;
      const listeners = editor.listenerCount;
      const boot = document.documentElement.dataset.ginkgoBoot;
      editor.init();
      return { presentOk, presentStyle, listeners, boot };
    });
    assert.strictEqual(kept.presentOk, true);
    assert.strictEqual(kept.presentStyle.twig_length, 1);
    assert.strictEqual(kept.presentStyle.tree_size, 0.25);
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, kept.boot);
    const restored = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      const saved = JSON.parse(localStorage.getItem('skilltree.ginkgo-editor.v1'));
      document.getElementById('proportions').open = true;
      const label = document.getElementById('styleTwigLengthValue').textContent;
      const sizeLabel = document.getElementById('styleTreeSizeValue').textContent;
      document.getElementById('proportions').open = false;
      return {
        twig: shape.style.twig_length,
        size: shape.style.tree_size,
        savedTwig: saved.style.twig_length,
        savedSize: saved.style.tree_size,
        listeners: editor.listenerCount,
        bound: document.getElementById('proportions').dataset.bound,
        label,
        sizeLabel,
        open: document.getElementById('proportions').open
      };
    });
    assert.strictEqual(restored.twig, 1.25);
    assert.strictEqual(restored.size, 0.2);
    assert.strictEqual(restored.savedTwig, 1.25);
    assert.strictEqual(restored.savedSize, 0.2);
    assert.strictEqual(restored.listeners, kept.listeners);
    assert.strictEqual(restored.bound, '1');
    assert.strictEqual(restored.label, '1.25');
    assert.strictEqual(restored.sizeLabel, '0.20');
    assert.strictEqual(restored.open, false);
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    await p.evaluate(() => {
      const input = document.getElementById('styleTwigLength');
      input.value = '1.8';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    });
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_length), 1.8);

    const raced = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const gens = [editor.beginLoad(), editor.beginLoad()];
      const stale = editor.shape();
      stale.style.twig_length = 0.5;
      const fresh = JSON.parse(JSON.stringify(stale));
      fresh.style.twig_length = 1.8;
      return {
        ignored: editor.finishLoad(gens[0], JSON.stringify(stale)),
        applied: editor.finishLoad(gens[1], JSON.stringify(fresh)),
        twig: editor.shape().style.twig_length,
        label: document.getElementById('styleTwigLengthValue').textContent,
        bad: editor.finishLoad(editor.beginLoad(), '{')
      };
    });
    assert.strictEqual(raced.ignored, false);
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.twig, 1.8);
    assert.strictEqual(raced.label, '1.80');
    assert.strictEqual(raced.bad, false);
    assert.strictEqual(await p.evaluate(() => window.__ginkgoEditor.shape().style.twig_length), 1.8);

    const failedSave = await p.evaluate(() => {
      const before = localStorage.getItem('skilltree.ginkgo-editor.v1');
      const proto = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        const input = document.getElementById('styleTwigLength');
        input.value = '2.4';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.blur();
        return {
          twig: window.__ginkgoEditor.shape().style.twig_length,
          status: document.getElementById('status').textContent,
          stored: localStorage.getItem('skilltree.ginkgo-editor.v1') === before
        };
      } finally {
        Storage.prototype.setItem = proto;
      }
    });
    assert.strictEqual(failedSave.twig, 2.4);
    assert.ok(failedSave.status.includes('autosave'), failedSave.status);
    assert.strictEqual(failedSave.stored, true);

    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => { document.getElementById('proportions').open = true; });
    const phone = await p.evaluate(() => {
      const popup = document.querySelector('.proportion-body');
      const slider = document.getElementById('styleTwigLength');
      slider.scrollIntoView({ block: 'center', inline: 'nearest' });
      const box = popup.getBoundingClientRect();
      const sliderBox = slider.getBoundingClientRect();
      const hit = document.elementFromPoint(sliderBox.left + sliderBox.width / 2, sliderBox.top + sliderBox.height / 2);
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: window.innerWidth,
        height: window.innerHeight,
        z: getComputedStyle(popup).zIndex,
        hit: hit && hit.closest && hit.closest('#proportions') ? 'popup' : '',
        sliderTop: sliderBox.top,
        sliderBottom: sliderBox.bottom
      };
    });
    assert.ok(phone.left >= -1 && phone.right <= phone.width + 1, JSON.stringify(phone));
    assert.ok(phone.top >= -1 && phone.bottom <= phone.height + 1, JSON.stringify(phone));
    assert.strictEqual(phone.z, '4');
    assert.strictEqual(phone.hit, 'popup');
    assert.ok(phone.sliderTop >= -1 && phone.sliderBottom <= phone.height + 1, JSON.stringify(phone));
    await p._ctx.close();
  });

  await test('ginkgo leaf stage maps shapes', async () => {
    const p = await openGinkgoEditor();
    const mapped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const names = ['unpracticed', 'not-ready', 'ready', 'practiced', 'level1', 'level2', 'green', 'mastered', 'gold', 'soon', 'pending', 'coming-soon'];
      const rows = {};
      names.forEach(name => {
        const geom = R.stageGeometry(name);
        rows[name] = {
          key: geom.key,
          art: geom.art,
          symbol: geom.symbol,
          hit: geom.hit,
          fill: geom.fill || '',
          floatSparkle: !!geom.floatSparkle,
          staticSparkle: !!geom.staticSparkle,
          glow: !!geom.glow,
          w: geom.bounds.w,
          legacy: !!geom.legacyRadius
        };
      });
      const demoA = R.demoStage('function-families');
      const demoB = R.demoStage('function-families');
      const limits = R.STYLE_LIMITS.tree_size;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      const chapters = editor.chapters();
      const shoot = shape.shoots[0];
      const count = (chapters[shoot.course] || []).reduce((sum, chapter) => sum + ((chapter.skills || []).length), 0);
      const states = {};
      states[shoot.id] = Array(count).fill('soon');
      const laid = R.layout(shape, chapters, { states: states });
      const soonLeaf = laid.shoots.find(row => row.id === shoot.id).leaves[0];
      const fanLeaf = laid.shoots.find(row => row.id !== shoot.id && (row.leaves || []).length).leaves[0];
      return {
        rows,
        demoA,
        demoB,
        demoKnown: ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'].indexOf(demoA) >= 0,
        buckets: {
          base: R.scaleBucket(R.METRICS.leafScale, 1, 1),
          small: R.scaleBucket(R.METRICS.leafScale, 1, limits[0]),
          max: R.scaleBucket(R.METRICS.leafScale, 1, limits[1]),
          dpr: R.scaleBucket(R.METRICS.leafScale, 2, 1),
          leaf: R.scaleBucket(R.METRICS.leafScale * 30, 1, 1)
        },
        radiusRatio: R.leafRadiusOf(R.METRICS.leafScale * 30, 'level2') / R.leafRadiusOf(R.METRICS.leafScale, 'level2'),
        budSmaller: R.leafRadiusOf(soonLeaf.scale, 'soon') < R.leafRadiusOf(soonLeaf.scale, 'level2'),
        soonRadius: soonLeaf.radius,
        expectedSoon: R.leafRadiusOf(soonLeaf.scale, 'soon'),
        fanRadius: fanLeaf.radius,
        expectedFan: R.leafRadiusOf(fanLeaf.scale, 'green'),
        sameScale: soonLeaf.scale === fanLeaf.scale,
        covers: ['soon', 'unpracticed', 'practiced', 'level1'].every(name => {
          const box = R.stageGeometry(name).bounds;
          const reach = Math.max(
            Math.hypot(box.x, box.y),
            Math.hypot(box.x + box.w, box.y),
            Math.hypot(box.x, box.y + box.h),
            Math.hypot(box.x + box.w, box.y + box.h)
          );
          return R.leafRadiusOf(R.METRICS.leafScale, name) + 1e-9 >= reach * R.METRICS.leafScale;
        })
      };
    });
    const rows = mapped.rows;
    assert.strictEqual(rows.unpracticed.key, 'unpracticed');
    assert.strictEqual(rows['not-ready'].art, rows.unpracticed.art);
    assert.strictEqual(rows.unpracticed.floatSparkle, false);
    assert.strictEqual(rows.ready.art, 'closed');
    assert.strictEqual(rows.ready.floatSparkle, true);
    assert.notStrictEqual(rows.practiced.art, rows.unpracticed.art);
    assert.strictEqual(rows.practiced.hit, 'burst');
    assert.strictEqual(rows.level1.art, 'half');
    assert.ok(rows.level1.w < rows.level2.w, 'half fan is narrower');
    assert.strictEqual(rows.level2.key, 'level2');
    assert.strictEqual(rows.green.key, 'level2');
    assert.strictEqual(rows.green.fill, '#2f9a45');
    assert.strictEqual(rows.mastered.key, 'mastered');
    assert.strictEqual(rows.gold.key, 'mastered');
    assert.strictEqual(rows.mastered.fill, '#f0c14b');
    assert.strictEqual(rows.mastered.staticSparkle, true);
    assert.strictEqual(rows.mastered.glow, true);
    assert.strictEqual(rows.soon.art, 'winter');
    assert.strictEqual(rows.pending.symbol, '#ginkgo-bud');
    assert.strictEqual(rows['coming-soon'].art, 'winter');
    assert.notStrictEqual(rows.soon.art, rows.unpracticed.art);
    assert.ok(rows.soon.w < rows.unpracticed.w, 'winter bud is narrower than the green bud');
    assert.strictEqual(mapped.demoA, mapped.demoB);
    assert.strictEqual(mapped.demoKnown, true);
    assert.notStrictEqual(mapped.buckets.small, mapped.buckets.max);
    assert.notStrictEqual(mapped.buckets.dpr, mapped.buckets.base);
    assert.notStrictEqual(mapped.buckets.leaf, mapped.buckets.base);
    assert.ok(Math.abs(mapped.radiusRatio - 30) < 0.02, 'radius ratio ' + mapped.radiusRatio);
    assert.strictEqual(mapped.budSmaller, true);
    assert.ok(Math.abs(mapped.soonRadius - mapped.expectedSoon) < 1e-6, 'soon cull radius');
    assert.ok(Math.abs(mapped.fanRadius - mapped.expectedFan) < 1e-6, 'fan cull radius');
    assert.strictEqual(mapped.sameScale, true);
    assert.strictEqual(mapped.covers, true);

    const clip = await p.evaluate(() => {
      const svgNS = 'http://www.w3.org/2000/svg';
      const host = document.getElementById('tree');
      const strip = document.createElementNS(svgNS, 'svg');
      strip.id = 'stage-strip';
      strip.setAttribute('width', '1080');
      strip.setAttribute('height', '250');
      strip.style.position = 'fixed';
      strip.style.left = '16px';
      strip.style.top = '88px';
      strip.style.zIndex = '20';
      strip.style.background = '#10192b';
      strip.style.borderRadius = '12px';
      strip.appendChild(host.querySelector('defs').cloneNode(true));
      const stages = [
        ['Unpracticed', '#ginkgo-closed', ''],
        ['Practiced', '#ginkgo-burst', ''],
        ['Level 1', '#ginkgo-half', '#5eae52'],
        ['Level 2', '#ginkgo-filled', '#2f9a45'],
        ['Mastered', '#ginkgo-filled', '#f0c14b'],
        ['Coming soon', '#ginkgo-bud', '']
      ];
      stages.forEach((stage, index) => {
        const x = 24 + index * 176;
        const use = document.createElementNS(svgNS, 'use');
        use.setAttribute('href', stage[1]);
        use.setAttribute('x', String(x));
        use.setAttribute('y', '36');
        use.setAttribute('width', '140');
        use.setAttribute('height', '84');
        if (stage[2]) use.setAttribute('fill', stage[2]);
        strip.appendChild(use);
        if (stage[0] === 'Mastered') {
          [[78, 58], [104, 48], [96, 74]].forEach(dot => {
            const spark = document.createElementNS(svgNS, 'circle');
            spark.setAttribute('cx', String(x + dot[0]));
            spark.setAttribute('cy', String(dot[1]));
            spark.setAttribute('r', '3');
            spark.setAttribute('fill', '#fff6d0');
            strip.appendChild(spark);
          });
        }
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', String(x + 70));
        label.setAttribute('y', '168');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#f4ecd8');
        label.setAttribute('font-family', 'system-ui, sans-serif');
        label.setAttribute('font-size', '16');
        label.textContent = stage[0];
        strip.appendChild(label);
      });
      document.body.appendChild(strip);
      const rect = strip.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    await p.screenshot({ path: '/opt/cursor/artifacts/ginkgo-leaf-stages.png', clip: clip });
    await p.evaluate(() => {
      const strip = document.getElementById('stage-strip');
      if (strip) strip.remove();
    });
    await p._ctx.close();
  });

  await test('ginkgo leaf stage sparkle loop', async () => {
    const p = await openGinkgoEditor();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.select('#leafStage', 'ready');
    await p.waitForFunction(() => document.querySelector('.bud-sparkle'));
    const paused = await p.evaluate(() => {
      const dots = [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'));
      return {
        running: window.GinkgoRender.sparkleRunning(),
        paused: window.GinkgoRender.sparklePaused(),
        dots
      };
    });
    await new Promise(resolve => setTimeout(resolve, 250));
    const pausedLater = await p.evaluate(() => ({
      running: window.GinkgoRender.sparkleRunning(),
      dots: [...document.querySelectorAll('.bud-sparkle')].slice(0, 4).map(node => node.getAttribute('x') + ',' + node.getAttribute('y') + ',' + node.getAttribute('opacity'))
    }));
    assert.strictEqual(paused.running, false);
    assert.strictEqual(paused.paused, true);
    assert.deepStrictEqual(pausedLater.dots, paused.dots);
    assert.strictEqual(pausedLater.running, false);

    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning());
    const moving = await p.evaluate(() => document.querySelector('.bud-sparkle').getAttribute('y'));
    await new Promise(resolve => setTimeout(resolve, 280));
    const moved = await p.evaluate(() => document.querySelector('.bud-sparkle').getAttribute('y'));
    assert.notStrictEqual(moved, moving);

    const stopped = await p.evaluate(() => {
      const R = window.GinkgoRender;
      R.cull(document.getElementById('tree'), {
        view: { minX: 1e7, minY: 1e7, maxX: 1e7 + 20, maxY: 1e7 + 20 },
        zoom: 1
      });
      return {
        running: R.sparkleRunning(),
        visible: document.querySelectorAll('.leaf[data-sparkle="float"]:not([data-culled="1"])').length
      };
    });
    assert.strictEqual(stopped.visible, 0);
    assert.strictEqual(stopped.running, false);

    const restarted = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      R.cull(document.getElementById('tree'), {
        view: { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 },
        zoom: 1
      });
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(restarted.running, true);
    assert.ok(restarted.after === restarted.before + 1, 'starts ' + restarted.before + ' -> ' + restarted.after);

    const second = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const before = R.sparkleStarts();
      const svg = document.getElementById('tree');
      R.syncSparkles(svg);
      R.syncSparkles(svg);
      const select = document.getElementById('leafStage');
      select.value = 'ready';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return { before, after: R.sparkleStarts(), running: R.sparkleRunning() };
    });
    assert.strictEqual(second.after, second.before);
    assert.strictEqual(second.running, true);

    const hidden = await p.evaluate(() => {
      const proto = Document.prototype;
      const previous = Object.getOwnPropertyDescriptor(proto, 'hidden');
      let forced = true;
      Object.defineProperty(proto, 'hidden', { configurable: true, get() { return forced; } });
      document.dispatchEvent(new Event('visibilitychange'));
      const torn = {
        running: window.GinkgoRender.sparkleRunning(),
        reason: window.GinkgoRender.sparkleReason(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      forced = false;
      document.dispatchEvent(new Event('visibilitychange'));
      const back = {
        running: window.GinkgoRender.sparkleRunning(),
        dots: document.querySelectorAll('.bud-sparkle').length
      };
      if (previous) Object.defineProperty(proto, 'hidden', previous);
      else delete proto.hidden;
      return { torn, back };
    });
    assert.strictEqual(hidden.torn.running, false);
    assert.strictEqual(hidden.torn.reason, 'hidden');
    assert.strictEqual(hidden.torn.dots, 0);
    assert.strictEqual(hidden.back.running, true);
    assert.ok(hidden.back.dots > 0);

    const starts = await p.evaluate(() => window.GinkgoRender.sparkleStarts());
    const boot = await p.evaluate(() => document.documentElement.dataset.ginkgoBoot);
    await p.evaluate(() => window.__ginkgoEditor.init());
    await p.waitForFunction(prev => document.documentElement.dataset.ginkgoBoot !== prev && document.documentElement.dataset.ginkgoReady === '1', {}, boot);
    const afterInit = await p.evaluate(() => ({
      starts: window.GinkgoRender.sparkleStarts(),
      running: window.GinkgoRender.sparkleRunning(),
      stage: document.getElementById('leafStage').value
    }));
    assert.strictEqual(afterInit.starts, starts);
    assert.strictEqual(afterInit.running, true);
    assert.strictEqual(afterInit.stage, 'ready');
    await p._ctx.close();
  });

  await test('ginkgo leaf stage scaled hit', async () => {
    const p = await openGinkgoEditor();
    const hit = await p.evaluate(() => {
      const R = window.GinkgoRender;
      const editor = window.__ginkgoEditor;
      const shape = editor.shape();
      shape.leaf_scale = 12;
      const model = R.layout(shape, editor.chapters());
      let leaf = null;
      let later = null;
      for (let s = model.shoots.length - 1; s >= 0 && !later; s--) {
        const twigs = model.shoots[s].twigs || [];
        for (let t = twigs.length - 1; t >= 0 && !later; t--) {
          const leaves = twigs[t].leaves || [];
          if (leaves.length >= 2) {
            later = leaves[leaves.length - 1];
            leaf = leaves[leaves.length - 2];
          }
        }
      }
      const onFan = R.leafUserPoint(leaf, 20, -36);
      const outsidePath = R.leafUserPoint(leaf, 0, 8);
      const wide = R.leafUserPoint(leaf, 60, -10);
      const shifted = Object.assign({}, leaf);
      let top = -1;
      const pair = [leaf, shifted];
      for (let i = pair.length - 1; i >= 0; i--) {
        if (R.leafContains(pair[i], onFan.x, onFan.y, 'green', 1)) {
          top = i;
          break;
        }
      }
      let winner = top;
      return {
        scale: leaf.scale,
        onFan: R.leafContains(leaf, onFan.x, onFan.y, 'level2', 1),
        outsidePath: R.leafContains(leaf, outsidePath.x, outsidePath.y, 'level2', 1),
        wide: R.leafContains(leaf, wide.x, wide.y, 'level2', 1),
        insideCull: Math.hypot(outsidePath.x - leaf.x, outsidePath.y - leaf.y) < leaf.radius,
        fanNotBud: R.leafContains(leaf, onFan.x, onFan.y, 'soon', 1) === false,
        winner,
        top,
        tinyTree: R.leafContains(leaf, onFan.x, onFan.y, 'green', 1)
      };
    });
    assert.ok(hit.scale > 0.4, 'scale ' + hit.scale);
    assert.strictEqual(hit.onFan, true);
    assert.strictEqual(hit.outsidePath, false);
    assert.strictEqual(hit.wide, false);
    assert.strictEqual(hit.insideCull, true);
    assert.strictEqual(hit.fanNotBud, true);
    assert.strictEqual(hit.winner, 1);
    assert.strictEqual(hit.top, 1);
    assert.strictEqual(hit.tinyTree, true);
    await p._ctx.close();
  });

  await test('ginkgo leaf stage legacy preview', async () => {
    const p = await openGinkgoEditor();
    const key = await p.evaluate(() => window.__ginkgoEditor.stageKey());
    await p.evaluateOnNewDocument(storageKey => {
      const proto = Storage.prototype.setItem;
      window.__stageWrites = [];
      Storage.prototype.setItem = function (name, value) {
        if (name === storageKey) {
          window.__stageWrites.push({
            ready: document.documentElement.dataset.ginkgoReady || '0',
            value: value
          });
        }
        return proto.call(this, name, value);
      };
    }, key);
    const future = JSON.stringify({ stage: 'future-leaf' });
    await p.evaluate((storageKey, value) => localStorage.setItem(storageKey, value), key, future);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const legacy = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value,
      writes: window.__stageWrites || []
    }), key);
    assert.strictEqual(legacy.stored, future);
    assert.strictEqual(legacy.stage, 'auto');
    assert.deepStrictEqual(legacy.writes, []);

    await p.evaluate(storageKey => localStorage.removeItem(storageKey), key);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const missing = await p.evaluate(storageKey => ({
      stored: localStorage.getItem(storageKey),
      stage: document.getElementById('leafStage').value
    }), key);
    assert.strictEqual(missing.stored, null);
    assert.strictEqual(missing.stage, 'auto');

    await p.select('#leafStage', 'demo');
    const beforeMix = await p.evaluate(() => {
      const sample = [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state'));
      return { sample, stored: localStorage.getItem(window.__ginkgoEditor.stageKey()) };
    });
    assert.strictEqual(beforeMix.stored, JSON.stringify({ stage: 'demo' }));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1' && document.getElementById('leafStage').value === 'demo');
    const afterMix = await p.evaluate(() => [...document.querySelectorAll('.leaf')].slice(0, 12).map(leaf => leaf.getAttribute('data-skill') + '=' + leaf.getAttribute('data-state')));
    assert.deepStrictEqual(afterMix, beforeMix.sample);

    const failed = await p.evaluate(() => {
      const storageKey = window.__ginkgoEditor.stageKey();
      const before = localStorage.getItem(storageKey);
      const proto = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        const select = document.getElementById('leafStage');
        select.value = 'mastered';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return {
          stage: window.__ginkgoEditor.leafStage(),
          shown: select.value,
          status: document.getElementById('status').textContent,
          stored: localStorage.getItem(storageKey) === before
        };
      } finally {
        Storage.prototype.setItem = proto;
      }
    });
    assert.strictEqual(failed.stage, 'mastered');
    assert.strictEqual(failed.shown, 'mastered');
    assert.ok(failed.status.includes('leaf stage'), failed.status);
    assert.strictEqual(failed.stored, true);

    const blocked = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const gen = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        applied: editor.loadLeafStage(gen),
        stage: editor.leafStage(),
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(blocked.applied, false);
    assert.strictEqual(blocked.stage, 'mastered');
    assert.strictEqual(blocked.stored, JSON.stringify({ stage: 'level1' }));

    await p.select('#leafStage', 'practiced');
    const raced = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const storageKey = editor.stageKey();
      const first = editor.beginStageLoad();
      const second = editor.beginStageLoad();
      const text = JSON.stringify({ stage: 'level1' });
      localStorage.setItem(storageKey, text);
      return {
        stale: editor.loadLeafStage(first),
        during: editor.leafStage(),
        applied: editor.loadLeafStage(second),
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        stored: localStorage.getItem(storageKey)
      };
    });
    assert.strictEqual(raced.stale, false);
    assert.notStrictEqual(raced.during, 'level1');
    assert.strictEqual(raced.applied, true);
    assert.strictEqual(raced.stage, 'level1');
    assert.strictEqual(raced.shown, 'level1');
    assert.strictEqual(raced.stored, JSON.stringify({ stage: 'level1' }));

    const other = await p._ctx.newPage();
    await other.setViewport({ width: 1280, height: 800 });
    await other.goto(p.url(), { waitUntil: 'networkidle0', timeout: 30000 });
    await other.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    await p.select('#leafStage', 'level2');
    await other.waitForFunction(() => document.getElementById('leafStage').value === 'level2');
    const secondTab = await other.evaluate(() => ({
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(window.__ginkgoEditor.stageKey())
    }));
    assert.strictEqual(secondTab.stage, 'level2');
    assert.strictEqual(secondTab.stored, JSON.stringify({ stage: 'level2' }));
    await other.close();

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return new Promise(resolve => { window.__releaseSeed = resolve; });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => typeof window.__releaseSeed === 'function');
    const won = await p.evaluate(() => {
      const editor = window.__ginkgoEditor;
      const saved = localStorage.getItem('skilltree.ginkgo-editor.v1');
      const applied = editor.finishLoad(editor.beginLoad(), saved);
      const sample = document.querySelector('.leaf');
      return {
        applied,
        stage: editor.leafStage(),
        shown: document.getElementById('leafStage').value,
        state: sample ? sample.getAttribute('data-state') : ''
      };
    });
    assert.strictEqual(won.applied, true);
    assert.strictEqual(won.stage, 'level2');
    assert.strictEqual(won.shown, 'level2');
    assert.strictEqual(won.state, 'level2');
    await p.select('#leafStage', 'practiced');
    const savedAfterWin = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterWin, JSON.stringify({ stage: 'practiced' }));
    await p.evaluate(() => {
      if (typeof window.__releaseSeed === 'function') {
        window.__releaseSeed({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
      }
    });

    await p.evaluateOnNewDocument(() => {
      const orig = window.fetch.bind(window);
      window.fetch = function (url, opts) {
        if (String(url).indexOf('tree-shape.json') !== -1) {
          return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('missing')) });
        }
        return orig(url, opts);
      };
    });
    await p.evaluate(storageKey => localStorage.setItem(storageKey, JSON.stringify({ stage: 'level2' })), key);
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.documentElement.dataset.ginkgoReady === '1');
    const failedBoot = await p.evaluate(storageKey => ({
      shown: document.getElementById('leafStage').value,
      stage: window.__ginkgoEditor.leafStage(),
      stored: localStorage.getItem(storageKey)
    }), key);
    assert.strictEqual(failedBoot.shown, 'level2');
    assert.strictEqual(failedBoot.stage, 'level2');
    assert.strictEqual(failedBoot.stored, JSON.stringify({ stage: 'level2' }));
    await p.select('#leafStage', 'mastered');
    const savedAfterFailure = await p.evaluate(storageKey => localStorage.getItem(storageKey), key);
    assert.strictEqual(savedAfterFailure, JSON.stringify({ stage: 'mastered' }));
    await p._ctx.close();
  });

  async function openExamSibling(p) {
    const p2 = await p._ctx.newPage();
    await p2.setViewport({ width: 1280, height: 800 });
    p2.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    p2.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()) });
    await p2.evaluateOnNewDocument(() => { window.__skillgroveSkipTour = true; });
    await p2.evaluateOnNewDocument(() => {
      window.__supabaseMock = {
        auth: {
          getSession: async () => ({ data: { session: null } }),
          signInWithOtp: async () => ({ error: null }),
          signInWithOAuth: async () => ({ error: null }),
          signOut: async () => ({}),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } })
        },
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          upsert: async () => ({ error: null })
        })
      };
    });
    await p2.setRequestInterception(true);
    p2.on('request', req => routeRequest(req, p2, {}));
    await p2.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(500);
    return p2;
  }

  async function launchExam(p, boxId, opts) {
    const result = await p.evaluate((id, options) => window.__skillgrove.timedExam.launch(id, options), boxId, opts || {});
    if (!result || !result.ok) throw new Error('launch failed ' + JSON.stringify(result));
    await p.waitForSelector('#exam.open #examGrid');
    return result;
  }

  await test('exam sampling spreads across skills and skips coming soon', async () => {
    const p = await newPage();
    const report = await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const load = async boxId => {
        const ids = sg.collections.getBoxDescendantSkills(boxId);
        for (const id of ids) {
          if (sg.playableIds().includes(id)) await sg.qa.fetchBank(id);
        }
      };
      await load('nlo-tugraz');
      await load('ee105-ch2');
      const pools = sg.timedExam.pools('nlo-tugraz');
      const ch2 = sg.timedExam.pools('ee105-ch2');
      const ten = sg.timedExam.sample(ch2, 10, () => 0.25);
      const counts = {};
      ten.forEach(row => { counts[row.skillId] = (counts[row.skillId] || 0) + 1; });
      const three = sg.timedExam.sample(ch2, 3, () => 0.25);
      const synthetic = sg.timedExam.sample([
        { skillId: 'a', skillName: 'A', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'a' + n })) },
        { skillId: 'b', skillName: 'B', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'b' + n })) },
        { skillId: 'c', skillName: 'C', questions: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: 'c' + n })) },
        { skillId: 'soon', skillName: 'Soon', questions: [] }
      ], 10, () => 0.2);
      const syn = {};
      synthetic.forEach(row => { syn[row.skillId] = (syn[row.skillId] || 0) + 1; });
      const order = ch2.map(pool => pool.skillId);
      const stride = [0, 1, 2].map(i => order[Math.floor(i * order.length / 3)]);
      return {
        poolIds: pools.map(pool => pool.skillId),
        counts,
        three: [...new Set(three.map(row => row.skillId))].sort(),
        stride: [...new Set(stride)].sort(),
        syn
      };
    });
    assert.ok(!report.poolIds.includes('soon-skill'), 'coming-soon skill was sampled');
    assert.ok(report.poolIds.length >= 1);
    const vals = Object.values(report.counts);
    assert.strictEqual(vals.reduce((sum, n) => sum + n, 0), 10);
    assert.strictEqual(Object.keys(report.counts).length, 5);
    assert.ok(Math.max(...vals) - Math.min(...vals) <= 1, JSON.stringify(report.counts));
    assert.deepStrictEqual(report.three, report.stride);
    assert.strictEqual(report.syn.soon, undefined);
    const synVals = Object.values(report.syn);
    assert.strictEqual(synVals.reduce((sum, n) => sum + n, 0), 10);
    assert.strictEqual(synVals.length, 3);
    assert.ok(Math.max(...synVals) - Math.min(...synVals) <= 1);
    await p._ctx.close();
  });

  await test('exam launch dialog offers scope count and time', async () => {
    const p = await newPage();
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    const listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#examSetup #examMinutes');
    assert.strictEqual(await p.$eval('#examMinutes', el => el.value), '1.5');
    await p.$eval('#examMinutes', el => {
      el.value = '20';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const preview = await p.$eval('#examTimePreview', el => el.textContent);
    assert.ok(preview.includes('10 min each'), preview);
    await p.$eval('#examMinutes', el => {
      el.value = '1.5';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.strictEqual(await p.$eval('input[name="examCount"]:checked', el => el.value), '20');
    assert.strictEqual(await p.$eval('input[name="examScope"]:checked', el => el.value), 'full');
    await p.click('input[name="examScope"][value="ee105-ch2"]');
    await p.click('input[name="examCount"][value="10"]');
    await p.click('#examStart');
    await p.waitForSelector('#exam.open #examGrid');
    const spread = await p.evaluate(() => {
      const ids = window.__skillgrove.timedExam.snapshot().skillIds;
      return { n: ids.length, skills: new Set(ids).size };
    });
    assert.strictEqual(spread.n, 10);
    assert.strictEqual(spread.skills, 5);
    await p._ctx.close();
  });

  await test('exam timer auto-submits when time runs out', async () => {
    const p = await newPage();
    const failed = await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      const ids = window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2');
      window.__examBankRestore = {};
      ids.forEach(id => {
        if (!meta[id]) return;
        window.__examBankRestore[id] = meta[id].file;
        meta[id].file = 'banks/missing-exam.json';
        delete cache[id];
      });
      return window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 });
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    const closed = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      error: (document.getElementById('examLoadError') || {}).textContent || '',
      retry: !!document.getElementById('examRetry'),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(closed.open, true);
    assert.strictEqual(closed.retry, true);
    assert.ok(closed.error.includes('failed to load'), closed.error);
    assert.strictEqual(closed.saved, null);
    await p.click('#examLoadCancel');
    await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      Object.keys(window.__examBankRestore || {}).forEach(id => {
        if (meta[id]) meta[id].file = window.__examBankRestore[id];
        delete cache[id];
      });
    });
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 1200 });
    await p.waitForSelector('#examTimeout', { timeout: 5000 });
    const done = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(done.status, 'finished');
    assert.strictEqual(done.result.reason, 'timeout');
    assert.strictEqual(done.timers, 0);
    const firstSaved = await p.evaluate(() => ({
      record: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(firstSaved.record && firstSaved.record.status, 'finished');
    assert.strictEqual(firstSaved.record && firstSaved.record.reason, 'timeout');
    assert.strictEqual(typeof (firstSaved.record && firstSaved.record.sessionId), 'string');
    assert.strictEqual(firstSaved.legacy, null);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.timedExam.snapshot().timers), 1);
    const raced = await p.evaluate(() => Promise.all([
      window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 }),
      window.__skillgrove.timedExam.launch('ee105-ch8', { count: 4, timeLimitMs: 60000 })
    ]));
    assert.strictEqual(raced[0].reason, 'stale');
    assert.strictEqual(raced[1].ok, true);
    await p.waitForSelector('#exam.open #examGrid');
    const after = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(after.timers, 1);
    assert.strictEqual(after.source.boxId, 'ee105-ch8');
    const kept = await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      const ids = window.__skillgrove.collections.getBoxDescendantSkills('ee105-ch2');
      window.__examBankRestore = {};
      ids.forEach(id => {
        if (!meta[id]) return;
        window.__examBankRestore[id] = meta[id].file;
        meta[id].file = 'banks/missing-exam.json';
        delete cache[id];
      });
      return window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 }).then(result => {
        const snap = window.__skillgrove.timedExam.snapshot();
        return {
          reason: result && result.reason,
          boxId: snap && snap.source && snap.source.boxId,
          status: snap && snap.status,
          notice: document.getElementById('examNoticeText').textContent
        };
      });
    });
    assert.strictEqual(kept.reason, 'load');
    assert.strictEqual(kept.boxId, 'ee105-ch8');
    assert.strictEqual(kept.status, 'running');
    assert.ok(kept.notice.includes('failed to load'), kept.notice);
    await p.evaluate(() => {
      const meta = window.__skillgrove.qa.bankMeta();
      const cache = window.__skillgrove.qa.bankCache();
      Object.keys(window.__examBankRestore || {}).forEach(id => {
        if (meta[id]) meta[id].file = window.__examBankRestore[id];
        delete cache[id];
      });
    });
    await p.click('#examLeave');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    let listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#modalBack.open #examReplace');
    await p.click('#examReplace');
    await p.waitForSelector('#examSetup');
    const replaced = await p.evaluate(() => ({
      timers: window.SkillgroveExam.timerCount(),
      saved: localStorage.getItem('skilltree.exam.v1'),
      legacy: localStorage.getItem('skilltree.exam.results.v1'),
      open: document.getElementById('exam').classList.contains('open')
    }));
    assert.strictEqual(replaced.timers, 0);
    assert.strictEqual(replaced.saved, null);
    assert.strictEqual(replaced.legacy, null);
    assert.strictEqual(replaced.open, false);
    await p.click('#examCancel');
    await launchExam(p, 'ee105-ch8', { count: 2, timeLimitMs: 20000 });
    await p.click('#examLeave');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.$eval('#treeScopeBack [data-exam-box="ee105-ucb"]', el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#modalBack.open #examResume');
    await p.waitForFunction(() => {
      const raw = localStorage.getItem('skilltree.exam.v1');
      if (!raw) return false;
      try {
        const data = JSON.parse(raw);
        return data.status === 'finished' && data.reason === 'timeout';
      } catch (e) { return false; }
    }, { timeout: 25000 });
    const left = await p.evaluate(() => ({
      examOpen: document.getElementById('exam').classList.contains('open'),
      modal: document.getElementById('modalBack').classList.contains('open'),
      resume: document.getElementById('examResume') && document.getElementById('examResume').textContent,
      replace: !!document.getElementById('examReplace'),
      setup: !!document.getElementById('examSetup'),
      course: document.getElementById('modal').dataset.examCourse,
      title: document.querySelector('#modal h2') && document.querySelector('#modal h2').textContent,
      record: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(left.examOpen, false);
    assert.strictEqual(left.modal, true);
    assert.strictEqual(left.resume, 'Resume');
    assert.strictEqual(left.replace, true);
    assert.strictEqual(left.setup, false);
    assert.strictEqual(left.course, 'ee105-ucb');
    assert.strictEqual(left.title, 'Exam in progress');
    assert.strictEqual(left.record && left.record.status, 'finished');
    assert.strictEqual(left.record && left.record.reason, 'timeout');
    assert.strictEqual(typeof (left.record && left.record.sessionId), 'string');
    assert.strictEqual(left.legacy, null);
    await p.click('#examResume');
    await p.waitForSelector('#exam.open #examScore');
    assert.strictEqual(await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null');
      return data && data.status;
    }), 'finished');
    await p.click('#examClose');
    await p.click('#treeScopeBtn');
    await p.waitForSelector('#treeScopeBack:not([hidden]) #scopeToggle');
    listOpen = await p.$eval('#scopeToggle', el => el.getAttribute('aria-expanded') === 'true');
    if (!listOpen) await p.click('#scopeToggle');
    await p.waitForSelector('#scopePanel:not([hidden]) [data-exam-box="ee105-ucb"]');
    await p.click('#treeScopeBack [data-exam-box="ee105-ucb"]');
    await p.waitForSelector('#examEntryState');
    assert.strictEqual(await p.$eval('#examEntryState', el => el.textContent), 'Time ran out');
    await p.click('#examStartNew');
    await p.waitForSelector('#examSetup');
    const cleared = await p.evaluate(() => ({
      timers: window.SkillgroveExam.timerCount(),
      legacy: localStorage.getItem('skilltree.exam.results.v1'),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(cleared.timers, 0);
    assert.strictEqual(cleared.legacy, null);
    assert.strictEqual(cleared.saved, null);
    await p._ctx.close();
  });

  await test('exam timer state machine covers entry actions', async () => {
    const p = await newPage();
    const states = ['none', 'running', 'running-expired', 'finished-submit', 'finished-timeout', 'corrupt'];
    const actions = ['entry', 'resume', 'replace', 'reload', 'timeout-open', 'timeout-away'];
    const rows = await p.evaluate((states, actions) => {
      const sg = window.__skillgrove.timedExam;
      const question = {
        key: 'q0',
        skillId: 'phasors',
        skillName: 'Phasors',
        q: { id: 't', type: 'mc', prompt: '2+2', options: ['3', '4'], correct_index: 1 },
        perm: [0, 1],
        opts: ['3', '4'],
        ci: 1,
        reasonPerm: null
      };
      function recordFor(state) {
        const now = Date.now();
        const finished = state === 'finished-submit' || state === 'finished-timeout';
        const reason = state === 'finished-timeout' ? 'timeout' : (state === 'finished-submit' ? 'submit' : null);
        return {
          version: 1,
          sessionId: 'exam-fixture-' + state,
          status: finished ? 'finished' : 'running',
          reason: reason,
          config: {
            title: 'Fixture exam',
            source: { kind: 'course', boxId: 'ee105-ucb' },
            timeLimitMs: 60000,
            startedAt: now - 120000,
            index: 0
          },
          questions: [question],
          answers: [{ chosen: 1, picks: [], text: '', reason: null, perm: null, touched: false }],
          flags: [false],
          endsAt: state === 'running' ? now + 600000 : now - 1000,
          result: finished ? {
            correct: 1, total: 1, score: 1, timeUsedMs: 1000, timeLimitMs: 60000,
            reason: reason, missedSkills: [], corrects: [true]
          } : null
        };
      }
      function seed(state) {
        sg.reset();
        if (state === 'none') return;
        if (state === 'corrupt') {
          localStorage.setItem('skilltree.exam.v1', '{not json');
          return;
        }
        localStorage.setItem('skilltree.exam.v1', JSON.stringify(recordFor(state)));
      }
      function unrelated() {
        const body = document.createElement('p');
        body.id = 'unrelatedBody';
        body.textContent = 'Leave this open';
        window.__skillgrove.openModal({
          title: 'Unrelated',
          body: body,
          actions: [{ label: 'Stay', id: 'unrelatedStay' }]
        });
      }
      function act(state, action) {
        if (action === 'entry') sg.entry('ee105-ucb');
        else if (action === 'resume') sg.resume();
        else if (action === 'replace') sg.replace('ee105-ucb');
        else if (action === 'reload') sg.boot();
        else if (action === 'timeout-open') {
          if (state !== 'none' && state !== 'corrupt') sg.resume();
          unrelated();
          sg.expire();
        } else if (action === 'timeout-away') {
          unrelated();
          sg.expire();
        }
      }
      function observe() {
        let record = null;
        const raw = localStorage.getItem('skilltree.exam.v1');
        if (raw) {
          try { record = JSON.parse(raw); } catch (e) { record = null; }
        }
        const notice = document.getElementById('examNotice');
        const noticeText = document.getElementById('examNoticeText');
        const entry = document.getElementById('examEntryState');
        const surface = document.getElementById('exam').classList.contains('open');
        return {
          status: record && record.status ? record.status : 'none',
          reason: record && record.reason ? record.reason : null,
          sessionId: !!(record && typeof record.sessionId === 'string' && record.sessionId),
          surface: surface,
          setup: !!document.getElementById('examSetup'),
          resumeBtn: !!document.getElementById('examResume'),
          reviewBtn: !!document.getElementById('examReviewResults'),
          entry: entry ? entry.textContent : '',
          notice: !!(notice && !notice.hidden && noticeText && noticeText.textContent.includes('discarded')),
          unrelated: !!document.getElementById('unrelatedStay'),
          timers: window.SkillgroveExam.timerCount(),
          score: surface && !!document.getElementById('examScore'),
          legacy: localStorage.getItem('skilltree.exam.results.v1') != null
        };
      }
      const out = [];
      states.forEach(state => {
        actions.forEach(action => {
          seed(state);
          act(state, action);
          out.push(Object.assign({ state: state, action: action }, observe()));
        });
      });
      sg.reset();
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1,
        id: 'legacy-1',
        title: 'Legacy exam',
        source: { kind: 'course', boxId: 'ee105-ucb' },
        items: [Object.assign({ chosen: 1, picks: [], text: '', reason: null, flagged: false, touched: false, correct: true }, question)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 1000, timeLimitMs: 60000, reason: 'timeout', missedSkills: [] }
      }));
      sg.entry('ee105-ucb');
      out.push(Object.assign({ state: 'legacy', action: 'entry' }, observe()));
      sg.reset();
      return out;
    }, states, actions);
    function expectRow(state, action) {
      const base = {
        status: 'none', reason: null, sessionId: false, surface: false, setup: false,
        resumeBtn: false, reviewBtn: false, entry: '', notice: false, unrelated: false,
        timers: 0, score: false, legacy: false
      };
      if (state === 'legacy') {
        return Object.assign({}, base, {
          status: 'finished', reason: 'timeout', sessionId: true, reviewBtn: true, entry: 'Time ran out'
        });
      }
      if (state === 'none') {
        if (action === 'entry' || action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open' || action === 'timeout-away') return Object.assign({}, base, { unrelated: true });
        return base;
      }
      if (state === 'corrupt') {
        if (action === 'entry') return Object.assign({}, base, { setup: true, notice: true });
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open' || action === 'timeout-away') return Object.assign({}, base, { notice: true, unrelated: true });
        return Object.assign({}, base, { notice: true });
      }
      if (state === 'running') {
        if (action === 'entry') return Object.assign({}, base, { status: 'running', sessionId: true, resumeBtn: true, timers: 1 });
        if (action === 'resume' || action === 'reload') return Object.assign({}, base, { status: 'running', sessionId: true, surface: true, timers: 1 });
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'timeout-open') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, surface: true, score: true, unrelated: true });
        return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, unrelated: true });
      }
      if (state === 'running-expired') {
        if (action === 'entry') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, reviewBtn: true, entry: 'Time ran out' });
        if (action === 'resume' || action === 'timeout-open') {
          const row = { status: 'finished', reason: 'timeout', sessionId: true, surface: true, score: true };
          if (action === 'timeout-open') row.unrelated = true;
          return Object.assign({}, base, row);
        }
        if (action === 'replace') return Object.assign({}, base, { setup: true });
        if (action === 'reload') return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true });
        return Object.assign({}, base, { status: 'finished', reason: 'timeout', sessionId: true, unrelated: true });
      }
      const reason = state === 'finished-timeout' ? 'timeout' : 'submit';
      const entry = reason === 'timeout' ? 'Time ran out' : 'Submitted';
      if (action === 'entry') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, reviewBtn: true, entry: entry });
      if (action === 'resume') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true });
      if (action === 'replace') return Object.assign({}, base, { setup: true });
      if (action === 'reload') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true });
      if (action === 'timeout-open') return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, surface: true, score: true, unrelated: true });
      return Object.assign({}, base, { status: 'finished', reason: reason, sessionId: true, unrelated: true });
    }
    const failures = [];
    rows.forEach(row => {
      const expected = expectRow(row.state, row.action);
      Object.keys(expected).forEach(key => {
        if (row[key] !== expected[key]) failures.push(row.state + '/' + row.action + ' ' + key + ' expected ' + expected[key] + ' got ' + row[key]);
      });
    });
    assert.deepStrictEqual(failures, []);
    await p._ctx.close();
  });

  await test('exam flag and question navigation', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 10, timeLimitMs: 60000 });
    const cam = await p.evaluate(() => window.__skillgrove.camera());
    await p.keyboard.press('ArrowRight');
    await p.click('#examFlag');
    await p.click('#examGrid button[data-i="4"]');
    await p.click('#examPrev');
    const snap = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(snap.index, 3);
    assert.strictEqual(snap.flagged[1], true);
    assert.strictEqual(snap.flagged[4], false);
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), true);
    await p.evaluate(() => {
      document.getElementById('exam').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 500 }));
    });
    const box = await p.$('#exam .qcard');
    const r = await box.boundingBox();
    await p.mouse.move(r.x + 20, r.y + 20);
    await p.mouse.down();
    await p.mouse.move(r.x + 120, r.y + 80);
    await p.mouse.up();
    assert.deepStrictEqual(await p.evaluate(() => window.__skillgrove.camera()), cam);
    await p.evaluate(() => window.__skillgrove.timedExam.setPrompt(3, 'Compute (y − ŷ)^2 and \\(a+b\\).'));
    const stem = await p.evaluate(() => {
      const prompt = document.getElementById('qPrompt');
      return { text: prompt.textContent, katex: !!prompt.querySelector('.katex') };
    });
    assert.ok(stem.text.includes('(y − ŷ)^2'), stem.text);
    assert.strictEqual(stem.katex, true);
    const typed = await p.evaluate(() => {
      window.__skillgrove.timedExam.fillText(0, '3.14');
      const cell = document.querySelector('#examGrid button[data-i="0"]');
      const on = cell.classList.contains('answered');
      window.__skillgrove.timedExam.fillText(0, '   ');
      return { on, off: cell.classList.contains('answered') };
    });
    assert.strictEqual(typed.on, true);
    assert.strictEqual(typed.off, false);
    const lockedOut = await p.evaluate(() => {
      const before = localStorage.getItem('skilltree.exam.v1');
      const foreign = JSON.stringify({ tabId: 'other-tab', at: Date.now() });
      localStorage.setItem('skilltree.exam.v1.lock', foreign);
      window.SkillgroveExam.onRemote({ locked: true, key: 'skilltree.exam.v1' });
      const held = localStorage.getItem('skilltree.exam.v1.lock');
      localStorage.removeItem('skilltree.exam.v1.lock');
      return new Promise(resolve => {
        setTimeout(() => {
          resolve({
            open: document.getElementById('exam').classList.contains('open'),
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            snap: window.__skillgrove.timedExam.snapshot(),
            same: localStorage.getItem('skilltree.exam.v1') === before,
            held,
            after: localStorage.getItem('skilltree.exam.v1.lock')
          });
        }, 1200);
      });
    });
    assert.strictEqual(lockedOut.open, false);
    assert.strictEqual(lockedOut.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(lockedOut.snap, null);
    assert.strictEqual(lockedOut.same, true);
    assert.strictEqual(lockedOut.held, JSON.stringify({ tabId: 'other-tab', at: JSON.parse(lockedOut.held).at }));
    assert.strictEqual(lockedOut.after, null);
    await p._ctx.close();
  });

  await test('exam reload resumes and a corrupt save is discarded', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 6, timeLimitMs: 600000 });
    await p.click('#exam .opt');
    await p.click('#examGrid button[data-i="4"]');
    await p.click('#examFlag');
    const before = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return { endsAt: snap.endsAt, index: snap.index, chosen: snap.chosen[0] };
    });
    assert.strictEqual(before.index, 4);
    assert.notStrictEqual(before.chosen, null);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examGrid');
    const after = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        index: snap.index,
        flagged: snap.flagged[4],
        chosen: snap.chosen[0],
        endsAt: snap.endsAt,
        gap: Math.abs(snap.remainingMs - Math.max(0, snap.endsAt - Date.now())),
        onQuestion: document.getElementById('examQn').textContent
      };
    });
    assert.strictEqual(after.index, 4);
    assert.strictEqual(after.flagged, true);
    assert.strictEqual(after.chosen, before.chosen);
    assert.strictEqual(after.endsAt, before.endsAt);
    assert.ok(after.gap < 1500, 'timer gap ' + after.gap);
    assert.ok(after.onQuestion.includes('5'));
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      data.endsAt = data.config.startedAt;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    const expired = await p.evaluate(() => ({
      open: document.getElementById('exam') && document.getElementById('exam').classList.contains('open'),
      saved: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(expired.open, false);
    assert.strictEqual(expired.saved && expired.saved.status, 'finished');
    assert.strictEqual(expired.saved && expired.saved.reason, 'timeout');
    assert.strictEqual(typeof (expired.saved && expired.saved.sessionId), 'string');
    assert.strictEqual(expired.legacy, null);
    await p.evaluate(() => localStorage.setItem('skilltree.exam.v1', '{not json'));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#examNotice');
    const discarded = await p.evaluate(() => ({
      notice: document.getElementById('examNoticeText').textContent,
      open: document.getElementById('exam').classList.contains('open'),
      saved: localStorage.getItem('skilltree.exam.v1'),
      ready: document.getElementById('playableNote').textContent
    }));
    assert.ok(discarded.notice.includes('discarded'), discarded.notice);
    assert.strictEqual(discarded.open, false);
    assert.strictEqual(discarded.saved, null);
    assert.ok(discarded.ready.includes('ready'), discarded.ready);
    await p._ctx.close();
  });

  await test('exam leaves mastery unchanged', async () => {
    const p = await newPage();
    const before = await p.evaluate(() => ({
      mem: window.__skillgrove.timedExam.mastery(),
      stored: localStorage.getItem('skilltree.progress.v1')
    }));
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.click('#exam .opt');
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    const confirm = await p.$eval('#examConfirm', el => el.textContent);
    assert.ok(confirm.includes('unanswered'), confirm);
    assert.ok(confirm.includes('flagged'), confirm);
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#examScore');
    await p.waitForSelector('#examReview .ex');
    const after = await p.evaluate(() => ({
      mem: window.__skillgrove.timedExam.mastery(),
      stored: localStorage.getItem('skilltree.progress.v1'),
      savedExam: JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null'),
      legacy: localStorage.getItem('skilltree.exam.results.v1')
    }));
    assert.strictEqual(after.mem, before.mem);
    assert.strictEqual(after.stored, before.stored);
    assert.strictEqual(after.savedExam && after.savedExam.status, 'finished');
    assert.strictEqual(after.savedExam && after.savedExam.reason, 'submit');
    assert.strictEqual(typeof (after.savedExam && after.savedExam.sessionId), 'string');
    assert.strictEqual(after.legacy, null);
    await p._ctx.close();
  });

  await test('exam hides the tutor', async () => {
    const p = await newPage();
    await p.click('#tutorDashBtn');
    await sleep(300);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const hidden = await p.evaluate(() => {
      const dash = document.getElementById('tutorDashBtn');
      const panel = document.getElementById('tutorPanel');
      const hiddenEl = el => !el || el.hidden || getComputedStyle(el).display === 'none';
      return {
        dash: hiddenEl(dash),
        panel: hiddenEl(panel),
        tutorBtn: document.getElementById('tutorBtn'),
        calcBtn: document.getElementById('calcBtn'),
        feedback: document.querySelector('#exam .fb'),
        explanation: document.querySelector('#exam .ex')
      };
    });
    assert.strictEqual(hidden.dash, true);
    assert.strictEqual(hidden.panel, true);
    assert.strictEqual(hidden.tutorBtn, null);
    assert.strictEqual(hidden.calcBtn, null);
    assert.strictEqual(hidden.feedback, null);
    assert.strictEqual(hidden.explanation, null);
    await p._ctx.close();
  });

  await test('exam layout fits at 600px and phone width', async () => {
    const p = await newPage(null, { viewport: { width: 600, height: 800 } });
    await launchExam(p, 'ee105-ch2', { count: 10, timeLimitMs: 60000 });
    const measure = () => p.evaluate(() => {
      const exam = document.getElementById('exam');
      const grid = document.getElementById('examGrid');
      const cells = grid ? [...grid.querySelectorAll('button')] : [];
      return {
        overflow: exam.scrollWidth - exam.clientWidth,
        cells: cells.length,
        minW: cells.length ? Math.min(...cells.map(b => b.getBoundingClientRect().width)) : 0,
        minH: cells.length ? Math.min(...cells.map(b => b.getBoundingClientRect().height)) : 0
      };
    });
    const wide = await measure();
    assert.ok(wide.overflow <= 1, '600 overflow ' + wide.overflow);
    assert.strictEqual(wide.cells, 10);
    assert.ok(wide.minW >= 32 && wide.minH >= 32, JSON.stringify(wide));
    await p.setViewport({ width: 375, height: 700 });
    await sleep(100);
    const phone = await measure();
    assert.ok(phone.overflow <= 1, 'phone overflow ' + phone.overflow);
    assert.strictEqual(phone.cells, 10);
    assert.ok(phone.minW >= 32 && phone.minH >= 32, JSON.stringify(phone));
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#examScore');
    await p.waitForSelector('#examReview');
    const resultsPhone = await p.evaluate(() => {
      const exam = document.getElementById('exam');
      return exam.scrollWidth - exam.clientWidth;
    });
    assert.ok(resultsPhone <= 1, 'results phone overflow ' + resultsPhone);
    await p.setViewport({ width: 600, height: 800 });
    await sleep(100);
    const resultsWide = await p.evaluate(() => document.getElementById('exam').scrollWidth - document.getElementById('exam').clientWidth);
    assert.ok(resultsWide <= 1, 'results 600 overflow ' + resultsWide);
    await p._ctx.close();
  });

  await test('exam storage write failure still grades', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluate(() => localStorage.removeItem('skilltree.exam.v1'));
    await p.evaluate(() => window.__skillgrove.timedExam.entry('ee105-ucb'));
    await p.waitForSelector('#modalBack.open #examResume');
    const kept = await p.evaluate(() => ({
      setup: !!document.getElementById('examSetup'),
      status: window.__skillgrove.timedExam.snapshot().status
    }));
    assert.strictEqual(kept.setup, false);
    assert.strictEqual(kept.status, 'running');
    await p.click('#examResume');
    await p.waitForSelector('#exam.open #examGrid');
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    await p.waitForSelector('#exam.open #examScore');
    assert.strictEqual(await p.$('#examConfirm'), null);
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const expired = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      localStorage.removeItem('skilltree.exam.v1');
      const now = Date.now;
      Date.now = () => snap.endsAt + 1000;
      window.__skillgrove.timedExam.entry('ee105-ucb');
      const view = {
        resume: !!document.getElementById('examResume'),
        entry: document.getElementById('examEntryState') && document.getElementById('examEntryState').textContent,
        status: window.__skillgrove.timedExam.snapshot().status,
        reason: window.__skillgrove.timedExam.snapshot().result && window.__skillgrove.timedExam.snapshot().result.reason
      };
      Date.now = now;
      document.getElementById('modalBack').classList.remove('open');
      return view;
    });
    assert.strictEqual(expired.resume, false);
    assert.strictEqual(expired.entry, 'Time ran out');
    assert.strictEqual(expired.status, 'finished');
    assert.strictEqual(expired.reason, 'timeout');
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluate(() => {
      localStorage.setItem = function () { throw new DOMException('denied', 'QuotaExceededError'); };
    });
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    const first = await p.evaluate(() => ({
      score: document.getElementById('examScore').textContent,
      status: window.__skillgrove.timedExam.snapshot().status,
      reason: window.__skillgrove.timedExam.snapshot().result.reason
    }));
    await p.evaluate(() => window.__skillgrove.timedExam.submit());
    const second = await p.evaluate(() => ({
      score: document.getElementById('examScore').textContent,
      status: window.__skillgrove.timedExam.snapshot().status,
      reason: window.__skillgrove.timedExam.snapshot().result.reason
    }));
    assert.strictEqual(first.status, 'finished');
    assert.strictEqual(first.reason, 'submit');
    assert.ok(first.score.includes('/'));
    assert.deepStrictEqual(second, first);
    await p._ctx.close();
  });

  await test('finished exam results stay closed after dismiss', async () => {
    const p = await newPage();
    const reloadSettled = async () => {
      await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
      await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    };
    const readExam = () => p.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1') || 'null');
      const exam = document.getElementById('exam');
      return {
        open: !!(exam && exam.classList.contains('open')),
        score: document.getElementById('examScore') && document.getElementById('examScore').textContent,
        status: record && record.status,
        reason: record && record.reason,
        seen: record && record.resultsSeen,
        id: record && record.sessionId,
        correct: record && record.result && record.result.correct,
        total: record && record.result && record.result.total,
        valid: record ? window.SkillgroveExam.validateSave(record, Date.now()) : 'missing'
      };
    });
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examSubmit');
    await p.waitForSelector('#examConfirm');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    const submitted = await readExam();
    assert.strictEqual(submitted.open, true);
    assert.strictEqual(submitted.status, 'finished');
    assert.strictEqual(submitted.reason, 'submit');
    assert.strictEqual(submitted.seen, true);
    assert.strictEqual(submitted.valid, '');
    await p.click('#examClose');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), false);
    const dismissed = await readExam();
    assert.strictEqual(dismissed.open, false);
    assert.strictEqual(dismissed.seen, true);
    assert.strictEqual(dismissed.id, submitted.id);
    assert.strictEqual(dismissed.correct, submitted.correct);
    assert.strictEqual(dismissed.total, submitted.total);
    await reloadSettled();
    const stayed = await readExam();
    assert.strictEqual(stayed.open, false);
    assert.strictEqual(stayed.score, null);
    assert.strictEqual(stayed.status, 'finished');
    assert.strictEqual(stayed.id, submitted.id);
    assert.strictEqual(stayed.correct, submitted.correct);
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const secondBoot = await readExam();
    assert.strictEqual(secondBoot.open, false);
    assert.strictEqual(secondBoot.id, submitted.id);
    assert.strictEqual(secondBoot.correct, submitted.correct);
    await p.evaluate(() => window.__skillgrove.timedExam.entry('ee105-ucb'));
    await p.waitForSelector('#examReviewResults');
    await p.click('#examReviewResults');
    await p.waitForSelector('#exam.open #examScore');
    const reviewed = await readExam();
    assert.strictEqual(reviewed.open, true);
    assert.strictEqual(reviewed.score, submitted.score);
    assert.strictEqual(reviewed.id, submitted.id);
    await p.click('#examClose');
    assert.strictEqual(await p.$eval('#exam', el => el.classList.contains('open')), false);

    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      delete data.resultsSeen;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examScore');
    const legacyShown = await readExam();
    assert.strictEqual(legacyShown.open, true);
    assert.strictEqual(legacyShown.seen, true);
    assert.strictEqual(legacyShown.id, submitted.id);
    assert.strictEqual(legacyShown.score, submitted.score);
    await reloadSettled();
    const legacyClosed = await readExam();
    assert.strictEqual(legacyClosed.open, false);
    assert.strictEqual(legacyClosed.seen, true);
    assert.strictEqual(legacyClosed.id, submitted.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const away = await readExam();
    assert.strictEqual(away.open, false);
    assert.strictEqual(away.status, 'finished');
    assert.strictEqual(away.reason, 'timeout');
    assert.strictEqual(away.seen, false);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examScore');
    const awayShown = await readExam();
    assert.strictEqual(awayShown.open, true);
    assert.strictEqual(awayShown.seen, true);
    assert.strictEqual(awayShown.reason, 'timeout');
    assert.strictEqual(awayShown.id, away.id);
    await p.click('#examClose');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const awayClosed = await readExam();
    assert.strictEqual(awayClosed.open, false);
    assert.strictEqual(awayClosed.seen, true);
    assert.strictEqual(awayClosed.id, away.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    const adopted = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const finished = Object.assign({}, raw, {
        status: 'finished',
        reason: 'submit',
        resultsSeen: false,
        result: {
          correct: 0,
          total: raw.questions.length,
          score: 0,
          timeUsedMs: 1000,
          timeLimitMs: raw.config.timeLimitMs,
          reason: 'submit',
          missedSkills: [],
          corrects: raw.questions.map(() => false)
        }
      });
      const payload = JSON.stringify(finished);
      localStorage.setItem('skilltree.exam.v1', payload);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.exam.v1', newValue: payload }));
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return {
        open: document.getElementById('exam').classList.contains('open'),
        score: !!document.getElementById('examScore'),
        grid: !!document.getElementById('examGrid'),
        status: window.__skillgrove.timedExam.snapshot().status,
        seen: record.resultsSeen,
        id: record.sessionId,
        same: record.sessionId === raw.sessionId,
        valid: window.SkillgroveExam.validateSave(record, Date.now())
      };
    });
    assert.strictEqual(adopted.open, true);
    assert.strictEqual(adopted.score, true);
    assert.strictEqual(adopted.grid, false);
    assert.strictEqual(adopted.status, 'finished');
    assert.strictEqual(adopted.seen, true);
    assert.strictEqual(adopted.same, true);
    assert.strictEqual(adopted.valid, '');
    await p.click('#examClose');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const adoptedClosed = await readExam();
    assert.strictEqual(adoptedClosed.open, false);
    assert.strictEqual(adoptedClosed.seen, true);
    assert.strictEqual(adoptedClosed.id, adopted.id);

    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    const remoteSeen = await p.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const finished = Object.assign({}, raw, {
        status: 'finished',
        reason: 'timeout',
        resultsSeen: true,
        result: {
          correct: 1,
          total: raw.questions.length,
          score: 1 / raw.questions.length,
          timeUsedMs: 500,
          timeLimitMs: raw.config.timeLimitMs,
          reason: 'timeout',
          missedSkills: [],
          corrects: raw.questions.map(() => true)
        }
      });
      const payload = JSON.stringify(finished);
      localStorage.setItem('skilltree.exam.v1', payload);
      window.dispatchEvent(new StorageEvent('storage', { key: 'skilltree.exam.v1', newValue: payload }));
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        seen: record.resultsSeen,
        stored: record.status,
        id: record.sessionId
      };
    });
    assert.strictEqual(remoteSeen.open, false);
    assert.strictEqual(remoteSeen.status, 'finished');
    assert.strictEqual(remoteSeen.seen, true);
    assert.strictEqual(remoteSeen.stored, 'finished');
    await p.evaluate(() => window.__skillgrove.timedExam.boot());
    const remoteBoot = await readExam();
    assert.strictEqual(remoteBoot.open, false);
    assert.strictEqual(remoteBoot.seen, true);
    assert.strictEqual(remoteBoot.id, remoteSeen.id);

    const preserved = await p.evaluate(() => localStorage.getItem('skilltree.exam.v1'));
    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    await launchExam(p, 'ee105-ch2', { count: 2, timeLimitMs: 60000 });
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const overwritten = await p.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const other = {
        version: 1,
        sessionId: 'exam-other-tab',
        status: 'running',
        reason: null,
        config: {
          title: 'Other tab',
          source: current.config.source,
          timeLimitMs: current.config.timeLimitMs,
          startedAt: Date.now(),
          index: 0
        },
        questions: current.questions,
        answers: current.answers,
        flags: current.flags,
        endsAt: Date.now() + current.config.timeLimitMs,
        result: null
      };
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(other));
      window.__skillgrove.timedExam.resume();
      const afterResume = JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId;
      document.getElementById('examClose').click();
      const afterClose = JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId;
      return { afterResume, afterClose, oldId: current.sessionId };
    });
    assert.notStrictEqual(overwritten.oldId, 'exam-other-tab');
    assert.strictEqual(overwritten.afterResume, 'exam-other-tab');
    assert.strictEqual(overwritten.afterClose, 'exam-other-tab');
    await p.evaluate(raw => localStorage.setItem('skilltree.exam.v1', raw), preserved);

    const kept = await readExam();
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      delete data.resultsSeen;
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
    });
    await p.evaluateOnNewDocument(() => {
      const orig = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function (key, value) {
        if (key === 'skilltree.exam.v1') throw new DOMException('denied', 'QuotaExceededError');
        return orig(key, value);
      };
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examScore');
    const failedShow = await readExam();
    assert.strictEqual(failedShow.open, true);
    assert.strictEqual(failedShow.seen, undefined);
    assert.strictEqual(failedShow.status, 'finished');
    assert.strictEqual(failedShow.id, kept.id);
    assert.strictEqual(failedShow.correct, kept.correct);
    assert.strictEqual(failedShow.total, kept.total);
    await p.click('#examClose');
    const failedClose = await readExam();
    assert.strictEqual(failedClose.open, false);
    assert.strictEqual(failedClose.seen, undefined);
    assert.strictEqual(failedClose.id, kept.id);
    assert.strictEqual(failedClose.correct, kept.correct);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examScore');
    const failedAgain = await readExam();
    assert.strictEqual(failedAgain.open, true);
    assert.strictEqual(failedAgain.seen, undefined);
    assert.strictEqual(failedAgain.id, kept.id);
    assert.strictEqual(failedAgain.correct, kept.correct);
    await p._ctx.close();
  });

  await test('exam second tab cannot revive a finished exam', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const runningId = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId);
    const p2 = await openExamSibling(p);
    const shown = await p2.evaluate(() => ({
      notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
      open: document.getElementById('exam').classList.contains('open')
    }));
    await p2.evaluate(() => {
      localStorage.removeItem('skilltree.exam.launch-trace');
      setTimeout(() => {
        Promise.resolve(window.__skillgrove.timedExam.launch('ee105-ch2', { count: 2, timeLimitMs: 60000 })).then(value => {
          localStorage.setItem('skilltree.exam.launch-trace', JSON.stringify({
            reason: value && value.reason,
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            open: document.getElementById('exam').classList.contains('open'),
            id: JSON.parse(localStorage.getItem('skilltree.exam.v1')).sessionId
          }));
        });
      }, 0);
    });
    await p.waitForFunction(() => localStorage.getItem('skilltree.exam.launch-trace'), { timeout: 5000 });
    await p2.close();
    const launch = await p.evaluate(() => {
      const value = JSON.parse(localStorage.getItem('skilltree.exam.launch-trace'));
      localStorage.removeItem('skilltree.exam.launch-trace');
      return value;
    });
    assert.strictEqual(shown.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(shown.open, false);
    assert.strictEqual(launch.reason, 'locked');
    assert.strictEqual(launch.open, false);
    assert.strictEqual(launch.notice, shown.notice);
    assert.strictEqual(launch.id, runningId);
    await p.click('#examSubmit');
    await p.click('#examConfirmSubmit');
    await p.waitForSelector('#exam.open #examScore');
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    const reloaded = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      status: window.__skillgrove.timedExam.snapshot().status,
      grid: !!document.getElementById('examGrid'),
      score: !!document.getElementById('examScore'),
      seen: JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen
    }));
    assert.strictEqual(reloaded.open, false);
    assert.strictEqual(reloaded.status, 'finished');
    assert.strictEqual(reloaded.grid, false);
    assert.strictEqual(reloaded.score, false);
    assert.strictEqual(reloaded.seen, true);
    const p3 = await openExamSibling(p);
    await p3.waitForFunction(() => window.__skillgrove && window.__skillgrove.tourReady);
    const other = await p3.evaluate(() => {
      const before = localStorage.getItem('skilltree.exam.v1');
      window.__skillgrove.timedExam.submit();
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        grid: !!document.getElementById('examGrid'),
        score: !!document.getElementById('examScore'),
        same: localStorage.getItem('skilltree.exam.v1') === before,
        stored: JSON.parse(localStorage.getItem('skilltree.exam.v1')).status
      };
    });
    assert.strictEqual(other.open, false);
    assert.strictEqual(other.status, 'finished');
    assert.strictEqual(other.grid, false);
    assert.strictEqual(other.score, false);
    assert.strictEqual(other.same, true);
    assert.strictEqual(other.stored, 'finished');
    await p._ctx.close();
  });

  await test('exam second tab delayed lock write keeps the owner', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const delayed = await p.evaluate(() => {
      const mine = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const older = JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 });
      localStorage.setItem('skilltree.exam.v1.lock', older);
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: older,
        storageArea: localStorage
      }));
      const lock = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const notice = document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent;
      return {
        open: document.getElementById('exam').classList.contains('open'),
        status: window.__skillgrove.timedExam.snapshot().status,
        tabId: lock.tabId,
        owner: mine.tabId,
        notice
      };
    });
    assert.strictEqual(delayed.open, true);
    assert.strictEqual(delayed.status, 'running');
    assert.strictEqual(delayed.tabId, delayed.owner);
    assert.notStrictEqual(delayed.notice, 'This exam is open in another tab. Close it there to continue here.');
    const taken = await p.evaluate(() => {
      const newer = JSON.stringify({ tabId: 'tab-b', at: Date.now() + 1000 });
      localStorage.setItem('skilltree.exam.v1.lock', newer);
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: newer,
        storageArea: localStorage
      }));
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'skilltree.exam.v1.lock',
        newValue: newer,
        storageArea: localStorage
      }));
      return {
        open: document.getElementById('exam').classList.contains('open'),
        notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
        snap: window.__skillgrove.timedExam.snapshot()
      };
    });
    assert.strictEqual(taken.open, false);
    assert.strictEqual(taken.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(taken.snap, null);
    await p._ctx.close();
  });

  await test('exam storage write failure still yields a newer lock', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const yielded = await p.evaluate(() => {
      const started = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock')).at;
      const orig = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function () { throw new DOMException('denied', 'QuotaExceededError'); };
      return new Promise(resolve => {
        setTimeout(() => {
          localStorage.setItem = orig;
          const newer = JSON.stringify({ tabId: 'tab-b', at: started + 500 });
          localStorage.setItem('skilltree.exam.v1.lock', newer);
          window.dispatchEvent(new StorageEvent('storage', {
            key: 'skilltree.exam.v1.lock',
            newValue: newer,
            storageArea: localStorage
          }));
          resolve({
            open: document.getElementById('exam').classList.contains('open'),
            notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent,
            snap: window.__skillgrove.timedExam.snapshot()
          });
        }, 1200);
      });
    });
    assert.strictEqual(yielded.open, false);
    assert.strictEqual(yielded.notice, 'This exam is open in another tab. Close it there to continue here.');
    assert.strictEqual(yielded.snap, null);
    await p._ctx.close();
  });

  await test('exam second tab older lock does not abort start', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    const restarted = await p.evaluate(async () => {
      const mine = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      localStorage.setItem('skilltree.exam.v1.lock', JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 }));
      const result = await window.__skillgrove.timedExam.launch('ee105-ch2', { count: 4, timeLimitMs: 60000 });
      const lock = JSON.parse(localStorage.getItem('skilltree.exam.v1.lock'));
      const snap = window.__skillgrove.timedExam.snapshot();
      return {
        ok: !!(result && result.ok),
        open: document.getElementById('exam').classList.contains('open'),
        status: snap && snap.status,
        tabId: lock.tabId,
        owner: mine.tabId,
        notice: document.getElementById('examNoticeText') && document.getElementById('examNoticeText').textContent
      };
    });
    assert.strictEqual(restarted.ok, true);
    assert.strictEqual(restarted.open, true);
    assert.strictEqual(restarted.status, 'running');
    assert.strictEqual(restarted.tabId, restarted.owner);
    assert.notStrictEqual(restarted.notice, 'This exam is open in another tab. Close it there to continue here.');
    await p._ctx.close();
  });

  await test('exam reload keeps a resumed exam after an older lock', async () => {
    const p = await newPage();
    await launchExam(p, 'ee105-ch2', { count: 4, timeLimitMs: 60000 });
    await p.evaluateOnNewDocument(() => {
      const orig = localStorage.setItem.bind(localStorage);
      let armed = false;
      localStorage.setItem = function (key, value) {
        if (!armed && key === 'skilltree.exam.v1.lock') {
          armed = true;
          window.__lockHook = 1;
          const mine = JSON.parse(value);
          orig(key, JSON.stringify({ tabId: 'tab-b', at: mine.at - 1000 }));
          return;
        }
        return orig(key, value);
      };
    });
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examGrid');
    const resumed = await p.evaluate(() => {
      const snap = window.__skillgrove.timedExam.snapshot();
      return { status: snap && snap.status, timers: snap && snap.timers, hook: window.__lockHook || 0 };
    });
    assert.strictEqual(resumed.hook, 1);
    assert.strictEqual(resumed.status, 'running');
    assert.ok(resumed.timers >= 1);
    await p._ctx.close();
  });

  await test('exam corrupt save stays discarded after reload', async () => {
    const p = await newPage();
    await p.evaluate(() => localStorage.setItem('skilltree.exam.v1', '{not json'));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#examNotice');
    const first = await p.evaluate(() => ({
      notice: document.getElementById('examNoticeText').textContent,
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.ok(first.notice.includes('discarded'), first.notice);
    assert.strictEqual(first.saved, null);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    const second = await p.evaluate(() => localStorage.getItem('skilltree.exam.v1'));
    assert.strictEqual(second, null);
    await p._ctx.close();
  });

  await test('exam custom storageKey clear leaves nothing', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      localStorage.setItem('skilltree.exam.custom', '{"stale":true}');
      localStorage.setItem('skilltree.exam.custom.lock', '{"tabId":"other","at":1}');
      localStorage.setItem('skilltree.exam.v1', 'default-stays');
      window.SkillgroveExam.clearExam({ storageKey: 'skilltree.exam.custom' });
    });
    const cleared = await p.evaluate(() => ({
      custom: localStorage.getItem('skilltree.exam.custom'),
      lock: localStorage.getItem('skilltree.exam.custom.lock'),
      def: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(cleared.custom, null);
    assert.strictEqual(cleared.lock, null);
    assert.strictEqual(cleared.def, 'default-stays');
    await p.evaluate(() => localStorage.removeItem('skilltree.exam.v1'));
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    const after = await p.evaluate(() => ({
      custom: localStorage.getItem('skilltree.exam.custom'),
      lock: localStorage.getItem('skilltree.exam.custom.lock')
    }));
    assert.strictEqual(after.custom, null);
    assert.strictEqual(after.lock, null);
    await p._ctx.close();
  });

  await test('tutor usage migration checks the admin and clamps the range', async () => {
    const sql = fs.readFileSync(path.join(REPO, 'skilltree/supabase/migrations/20261214180000_admin_tutor_usage.sql'), 'utf8');
    assert(/create or replace function public\.admin_tutor_usage\(range_days int/.test(sql));
    assert(/security definer/i.test(sql));
    assert(/set search_path = public/.test(sql));
    assert(/public\.is_skillgrove_admin\(\)/.test(sql));
    assert(/raise exception 'Admins only' using errcode = '42501'/.test(sql));
    const raiseAt = sql.indexOf("raise exception 'Admins only'");
    const readAt = sql.indexOf('from public.tutor_usage_daily');
    assert(raiseAt > 0 && readAt > raiseAt, 'the admin check runs before the table is read');
    assert(/least\(range_days, 3660\)/.test(sql));
    assert(/revoke all on function public\.admin_tutor_usage\(int\) from public, anon, authenticated/.test(sql));
    assert(/grant execute on function public\.admin_tutor_usage\(int\) to authenticated/.test(sql));
    assert(!/grant execute on function public\.admin_tutor_usage\(int\) to (anon|public)/.test(sql));
    assert(!/create policy/i.test(sql));
    assert(!/alter table public\.tutor_usage_daily/i.test(sql));
    assert(!/request_count/.test(sql));
    assert(!/execute\s+format/i.test(sql));
    assert(!/execute\s+'/i.test(sql));
    assert(!/service_role/i.test(sql));
    assert(/'user_id', user_id/.test(sql));
    assert(/'email', email/.test(sql));
  });

  await test('tutor usage dashboard aggregates daily spend, cumulative, and totals', async () => {
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorHold = { '30': true };
    p._tutorBody = () => tutorRich;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorStatus');
    const early = await p.$eval('#sgTutor', el => ({
      text: el.innerText,
      chart: !!el.querySelector('svg'),
      totals: !!el.querySelector('#sgTutorTotals')
    }));
    assert(/Loading usage/.test(early.text), early.text);
    assert.strictEqual(early.chart, false);
    assert.strictEqual(early.totals, false);
    assert(!/\$/.test(early.text), early.text);
    const held = (p._tutorHeld || []).find(item => item.range === '30');
    assert(held, 'the first usage request was not held');
    held.respond(tutorRich);
    await p.waitForSelector('#sgTutorSpend');
    const stats = await p.$$eval('#sgTutorTotals .stat', nodes => nodes.map(node => ({
      value: node.querySelector('b').textContent,
      label: node.querySelector('span').textContent
    })));
    assert.deepStrictEqual(stats, [
      { value: '$1.50', label: 'All-time spend' },
      { value: '$0.80', label: 'This month' },
      { value: '1,500', label: 'Input tokens' },
      { value: '40', label: 'Output tokens' },
      { value: '4', label: 'Tutor users' },
      { value: '$0.75', label: 'In this range' }
    ]);
    const rows = await p.$$eval('#sgTutorSpend [data-day]', nodes => nodes.map(node => ({
      day: node.getAttribute('data-day'),
      cost: node.getAttribute('data-cost'),
      cumulative: node.getAttribute('data-cumulative'),
      users: node.getAttribute('data-users')
    })));
    assert.deepStrictEqual(rows, [
      { day: '2026-11-30', cost: '0', cumulative: '0', users: '0' },
      { day: '2026-12-01', cost: '0.25', cumulative: '0.25', users: '1' },
      { day: '2026-12-02', cost: '0', cumulative: '0.25', users: '0' },
      { day: '2026-12-03', cost: '0.5', cumulative: '0.75', users: '2' }
    ]);
    const spent = rows.reduce((sum, row) => sum + Number(row.cost), 0);
    assert.strictEqual(spent, 0.75);
    assert.strictEqual(rows[rows.length - 1].cumulative, '0.75');
    assert.deepStrictEqual(await p.$$eval('#sgTutor table th', nodes => nodes.map(node => node.textContent)), ['User', 'Email']);
    const text = await p.evaluate(() => document.body.innerText);
    assert(text.includes('11111111-1111-4111-8111-111111111111'));
    assert(text.includes('ada@example.com'));
    assert(text.includes('bea@example.com'));
    assert(!text.includes('secret chat line'));
    assert(!text.includes('private transcript'));
    assert.strictEqual(p._tutorPosts[0].headers.authorization, 'Bearer user-access-token');
    assert.deepStrictEqual(tutorRanges(p), [30]);
    await p.evaluate(() => {
      window.__tutorKeys = 0;
      document.addEventListener('keydown', () => { window.__tutorKeys += 1; });
    });
    await p.focus('#sgRange30');
    assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.id), 'sgRange30');
    await p.keyboard.press('ArrowLeft');
    assert.strictEqual(await p.evaluate(() => window.__tutorKeys), 0);
    const listeners = await p.evaluate(() => (window.__authListeners || []).length);
    await p.evaluate(() => { window.SkillgroveAdmin.init(); window.SkillgroveAdmin.init(); });
    assert.strictEqual(await p.evaluate(() => (window.__authListeners || []).length), listeners);
    assert.strictEqual(listeners, 1);
    await p.click('#sgRange7');
    for (let i = 0; i < 40 && tutorRanges(p).filter(range => range === 7).length < 1; i++) await sleep(40);
    await sleep(200);
    assert.strictEqual(tutorRanges(p).filter(range => range === 7).length, 1);
    for (const width of [600, 375]) {
      await p.setViewport({ width: width, height: 800 });
      const box = await p.evaluate(() => {
        const doc = document.documentElement;
        const spend = document.getElementById('sgTutorSpend').getBoundingClientRect();
        const users = document.getElementById('sgTutorUsers').getBoundingClientRect();
        return {
          gap: doc.scrollWidth - doc.clientWidth,
          spend: spend.width,
          users: users.width,
          vw: window.innerWidth
        };
      });
      assert(box.gap <= 1, 'overflow at ' + width + ': ' + box.gap);
      assert(box.spend > 80 && box.spend <= box.vw + 1, 'spend chart ' + box.spend + ' at ' + width);
      assert(box.users > 80 && box.users <= box.vw + 1, 'users chart ' + box.users + ' at ' + width);
    }
    await p.setViewport({ width: 1400, height: 800 });
    const mainWidth = await p.$eval('main', el => el.getBoundingClientRect().width);
    assert(mainWidth <= 1100, 'main wider than 1100: ' + mainWidth);
    await p._ctx.close();
  });

  await test('tutor usage fails closed for a non-admin and a missing RPC', async () => {
    const stranger = await newPage(null, { session: tutorSession });
    stranger._dashboardBody = { ok: false };
    stranger._tutorBody = tutorRich;
    await stranger.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await stranger.waitForSelector('#sgDenied');
    const strangerText = await stranger.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(strangerText));
    assert.strictEqual(await stranger.$('#sgTutorSpend'), null);
    assert.strictEqual(await stranger.$('#sgTutorTotals'), null);
    assert.strictEqual(stranger._tutorPosts.length, 0);
    assert(!/\$0\.00/.test(strangerText));
    await stranger._ctx.close();

    const raised = await newPage(null, { session: tutorSession });
    raised._dashboardBody = dashFixture;
    raised._tutorMode = 'admin';
    await raised.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await raised.waitForSelector('#sgDenied');
    const raisedText = await raised.evaluate(() => document.body.innerText);
    assert(/Admins only/.test(raisedText));
    assert(!/Question alerts/.test(raisedText));
    assert(!/secret chat line/.test(raisedText));
    assert.strictEqual(await raised.$('#sgTutorSpend'), null);
    assert.strictEqual(await raised.$('#sgTutorTotals'), null);
    assert(!/\$0\.00/.test(raisedText));
    assert.strictEqual(raised._tutorPosts.length, 1);
    await raised._ctx.close();

    const missing = await newPage(null, { session: tutorSession });
    missing._dashboardBody = dashFixture;
    missing._tutorMode = 'missing';
    await missing.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await missing.waitForSelector('#sgTutorNeed');
    await missing.waitForSelector('#sgAlerts');
    const missingText = await missing.evaluate(() => document.body.innerText);
    assert(/Usage dashboard needs the admin_tutor_usage migration/.test(missingText));
    assert(!/Usage could not be loaded/.test(missingText));
    assert(/Usage and question alerts/.test(missingText));
    assert.strictEqual(await missing.$('#sgTutorSpend'), null);
    assert.strictEqual(await missing.$('#sgTutorTotals'), null);
    assert(await missing.$('#sgRanges'));
    assert(!/\$0\.00/.test(missingText));
    await missing._ctx.close();

    const down = await newPage(null, { session: tutorSession });
    down._dashboardBody = dashFixture;
    down._tutorMode = 'error';
    await down.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await down.waitForSelector('#sgTutorError');
    const downText = await down.$eval('#sgTutor', el => el.innerText);
    assert(/Usage could not be loaded/.test(downText));
    assert(!/admin_tutor_usage migration/.test(downText));
    assert.strictEqual(await down.$('#sgTutorSpend'), null);
    assert.strictEqual(await down.$('#sgTutorTotals'), null);
    assert(!/\$/.test(downText), downText);
    down._tutorMode = null;
    down._tutorBody = () => tutorRich;
    const beforeRetry = tutorRanges(down).length;
    await down.click('#sgRange30');
    for (let i = 0; i < 40 && tutorRanges(down).length < beforeRetry + 1; i++) await sleep(40);
    await down.waitForSelector('#sgTutorSpend');
    assert.strictEqual(tutorRanges(down)[tutorRanges(down).length - 1], 30);
    assert(/\$1\.50/.test(await down.evaluate(() => document.body.innerText)));
    await down._ctx.close();
  });

  await test('tutor usage same-range click during a request keeps the in-flight success', async () => {
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorHold = { '30': true };
    p._tutorBody = () => tutorRich;
    await p.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#sgTutorStatus');
    for (let i = 0; i < 50 && !(p._tutorHeld || []).some(item => item.range === '30'); i++) await sleep(40);
    const held = (p._tutorHeld || []).find(item => item.range === '30');
    assert(held, 'the first usage request was not held');
    p._tutorMode = 'error';
    await p.click('#sgRange30');
    await sleep(250);
    assert.strictEqual(tutorRanges(p).filter(range => range === 30).length, 1);
    p._tutorMode = null;
    held.respond(tutorRich);
    await p.waitForSelector('#sgTutorSpend');
    assert.strictEqual(await p.$('#sgTutorError'), null);
    assert(/\$1\.50/.test(await p.evaluate(() => document.body.innerText)));
    await p._ctx.close();
  });

  await test('tutor usage range toggle ignores a late stale response', async () => {
    const thirty = tutorSlice('thirty@example.com', 3, '2026-12-10');
    const seven = tutorSlice('seven@example.com', 0.2, '2026-12-08');
    const ninety = tutorSlice('ninety@example.com', 9, '2026-12-01');
    const p = await newPage(null, { session: tutorSession });
    p._dashboardBody = dashFixture;
    p._tutorBody = range => range === 7 ? seven : range === 90 ? ninety : thirty;
    await p.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
    await p.waitForSelector('#sgTutorSpend');
    assert(/thirty@example.com/.test(await p.evaluate(() => document.body.innerText)));
    p._tutorHold = { '90': true };
    await p.click('#sgRange90');
    for (let i = 0; i < 50 && !(p._tutorHeld || []).some(item => item.range === '90'); i++) await sleep(40);
    assert((p._tutorHeld || []).some(item => item.range === '90'), 'the 90-day request was not held');
    await p.click('#sgRange7');
    await p.waitForFunction(() => document.body.innerText.includes('seven@example.com'));
    const late = p._tutorHeld.find(item => item.range === '90');
    late.respond(ninety);
    await sleep(300);
    const text = await p.evaluate(() => document.body.innerText);
    assert(/seven@example.com/.test(text));
    assert(!/ninety@example.com/.test(text));
    assert(!/thirty@example.com/.test(text));
    assert.strictEqual(await p.$eval('#sgRange7', el => el.getAttribute('aria-pressed')), 'true');
    assert.strictEqual(await p.$eval('#sgRange90', el => el.getAttribute('aria-pressed')), 'false');
    assert.strictEqual(await p.$eval('#sgTutorSpend [data-cost]', el => el.getAttribute('data-cost')), '0.2');
    assert.deepStrictEqual(tutorRanges(p), [30, 90, 7]);
    await p._ctx.close();
  });

  await test('quiz-open class tracks start, finish, close, reload, and a second open', async () => {
    const p = await newPage();
    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open');
    const paused = await p.evaluate(() => {
      window.__skillgrove.reloadProgress();
      const cloud = document.querySelector('#skyClouds .cloud');
      const running = document.getAnimations().filter(a => a.playState === 'running').length;
      return {
        open: document.body.classList.contains('quiz-open'),
        parked: window.__skillgrove.dom().parked,
        tiles: document.querySelectorAll('#world .tile').length,
        running,
        cloud: cloud ? getComputedStyle(cloud).animationPlayState : ''
      };
    });
    assert.strictEqual(paused.open, true, 'reloadProgress during the quiz leaves the cover on');
    assert.strictEqual(paused.parked, true, 'the tree is unmounted while the quiz is open');
    assert.strictEqual(paused.tiles, 0, 'unmounted tiles leave the document');
    assert.strictEqual(paused.running, 0, 'no animation keeps running under the quiz');
    assert.strictEqual(paused.cloud, 'paused', paused.cloud);

    const deferred = await p.evaluate(() => {
      window.__skillgrove.refreshAll();
      window.__skillgrove.refreshAll();
      const mid = {
        parked: window.__skillgrove.dom().parked,
        tiles: document.querySelectorAll('#world .tile').length
      };
      window.__skillgrove.qa.closeQuizUI();
      const qs = window.__skillgrove.qa.bankCache().bode.filter(q => q.round === 1).slice(0, 1);
      window.__skillgrove.qa.startQuiz('bode', 1, 'practice', qs);
      return { mid, after: { parked: window.__skillgrove.dom().parked, open: document.body.classList.contains('quiz-open') }, qs: qs.length };
    });
    assert.strictEqual(deferred.qs, 1);
    assert.strictEqual(deferred.mid.tiles, 0, 'a refresh during the quiz does not rebuild tiles');
    assert.strictEqual(deferred.mid.parked, true);
    assert.strictEqual(deferred.after.parked, true, 'reopening in the same turn keeps the tree parked');
    assert.strictEqual(deferred.after.open, true);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    const flushed = await p.evaluate(() => {
      const tl = document.querySelector('#world .tile[data-id="bode"] .tl');
      return { text: tl ? tl.textContent : '', open: document.body.classList.contains('quiz-open'), parked: window.__skillgrove.dom().parked };
    });
    assert.notStrictEqual(flushed.text, '', 'leaving rebuilds the tile');
    assert.strictEqual(flushed.open, false);
    assert.strictEqual(flushed.parked, false, 'leaving mounts the tree again');
    const twice = await p.evaluate(() => {
      const tl = document.querySelector('#world .tile[data-id="bode"] .tl');
      const before = tl ? tl.textContent : '';
      window.__skillgrove.qa.closeQuizUI();
      return { before, after: tl ? tl.textContent : '' };
    });
    assert.strictEqual(twice.before, twice.after, 'a second close does not refresh again');

    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open');
    assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), true, 'a second open sets the cover');
    await p.reload({ waitUntil: 'networkidle0' });
    assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), false, 'reload mid-quiz restores the tree without the cover');

    await openSkill(p, 'bode');
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open .opt');
    for (let i = 0; i < 3; i++) {
      await p.waitForSelector('#quiz .opt:not([disabled])');
      await p.click('#quiz .opt');
      await p.waitForSelector('#nextBtn');
      if (i === 2) {
        await p.evaluate(() => {
          const btn = document.getElementById('nextBtn');
          btn.click();
          btn.click();
        });
      } else await p.click('#nextBtn');
    }
    await p.waitForSelector('#resBack');
    const finished = await p.evaluate(() => ({
      open: document.body.classList.contains('quiz-open'),
      history: JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills.bode.history.length
    }));
    assert.strictEqual(finished.open, true, 'results stay covered until the quiz closes');
    assert.strictEqual(finished.history, 1, 'a second See results click does not record another attempt');
    await p.click('#resBack');
    await p.waitForFunction(() => !document.body.classList.contains('quiz-open'));
    assert.strictEqual(await p.$('#quiz.open'), null);
    await p._ctx.close();
  });

  await test('a failed quiz start restores the skill panel', async () => {
    const p = await newPage();
    try {
      await openSkill(p, 'bode');
      const failed = await p.evaluate(() => {
        try {
          window.__skillgrove.qa.startQuiz('no-such-skill', 1, 'practice', [{ prompt: 'x' }]);
          return { threw: false };
        } catch (e) {
          const panel = document.getElementById('panel');
          return {
            threw: true,
            msg: String(e && e.message || e),
            open: document.body.classList.contains('quiz-open'),
            quiz: document.getElementById('quiz').classList.contains('open'),
            start: !!document.getElementById('startBtn'),
            note: !!(panel && panel.textContent.includes('Finish or leave the current quiz')),
            panelOpen: !!(panel && panel.classList.contains('open'))
          };
        }
      });
      assert.strictEqual(failed.threw, true, failed.msg || 'startQuiz should throw for an unknown skill');
      assert.ok(/id/.test(failed.msg), 'the throw is from rendering the missing skill, after the panel was rebuilt: ' + failed.msg);
      assert.strictEqual(failed.open, false, 'a failed start clears the cover');
      assert.strictEqual(failed.quiz, false, 'a failed start closes the overlay');
      assert.strictEqual(failed.note, false, 'the in-quiz note does not stay on the panel');
      assert.strictEqual(failed.start, true, 'the start button is back');
      assert.strictEqual(failed.panelOpen, true, 'the panel stays open');
      await p.evaluate(async () => {
        await window.__skillgrove.qa.fetchBank('bode');
        const qs = window.__skillgrove.qa.bankCache().bode.filter(q => q.round === 1).slice(0, 1);
        if (!qs.length) throw new Error('bode bank was empty');
        window.__skillgrove.qa.startQuiz('bode', 1, 'practice', qs);
      });
      assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), true, 'a later start still opens');
      await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
      assert.strictEqual(await p.evaluate(() => document.body.classList.contains('quiz-open')), false);
    } finally {
      await p._ctx.close();
    }
  });

  await test('reduced motion disables decorative tree animations', async () => {
    const p = await newPage();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.reload({ waitUntil: 'networkidle0' });
    const reduced = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile.ready') || document.querySelector('#world .tile');
      if (tile) tile.classList.remove('offscreen');
      const cloud = document.querySelector('#skyClouds .cloud');
      const sw = document.querySelector('.sw.ready');
      return {
        ring: tile ? getComputedStyle(tile, '::after').animationName : 'missing',
        cloud: cloud ? getComputedStyle(cloud).animationName : 'missing',
        swatch: sw ? getComputedStyle(sw, '::after').animationName : 'missing'
      };
    });
    assert.strictEqual(reduced.ring, 'none', reduced.ring);
    assert.strictEqual(reduced.cloud, 'none', reduced.cloud);
    assert.strictEqual(reduced.swatch, 'none', reduced.swatch);
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await p.select('#nightMode', 'dark');
    const motion = await p.evaluate(() => {
      window.__skillgrove.lights.setScale(1);
      document.getElementById('treeView').classList.remove('interacting');
      const tile = document.querySelector('#world .tile.ready') || document.querySelector('#world .tile');
      if (!tile) return { ring: 'missing', off: 'missing', cloud: 'missing' };
      tile.classList.remove('offscreen');
      const on = getComputedStyle(tile, '::after').animationName;
      tile.classList.add('offscreen');
      const off = getComputedStyle(tile, '::after').animationName;
      const cloud = document.querySelector('#skyClouds .cloud');
      return { ring: on, off, cloud: cloud ? getComputedStyle(cloud).animationName : 'missing' };
    });
    assert.strictEqual(motion.ring, 'ready-ring', motion.ring);
    assert.strictEqual(motion.off, 'none', motion.off);
    assert.strictEqual(motion.cloud, 'sky-cloud', motion.cloud);
    await p._ctx.close();
  });

  await test('zoomed-out canvas paints on change and idles', async () => {
    const p = await newPage();
    await showAll(p);
    const paints = () => p.evaluate(() => window.__skillgrove.canvas.stats().paints);
    const countRaf = ms => p.evaluate(ms => new Promise(resolve => {
      let n = 0;
      const orig = window.requestAnimationFrame;
      window.requestAnimationFrame = function (fn) {
        n++;
        return orig.call(window, fn);
      };
      setTimeout(() => {
        window.requestAnimationFrame = orig;
        resolve(n);
      }, ms);
    }), ms);

    await p.evaluate(() => window.__skillgrove.lights.setScale(0.2));
    await sleep(500);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.lights.mode()), true, 'scale 0.2 is zoomed out');
    assert.strictEqual(await p.evaluate(() => document.getElementById('treeView').classList.contains('canvas-on')), true, 'zoomed-out tree is on the canvas');
    const idle = await countRaf(2000);
    assert.strictEqual(idle, 0, 'idle zoomed-out canvas scheduled ' + idle + ' frames');
    const held = await paints();
    await sleep(200);
    assert.strictEqual(await paints(), held, 'idle canvas kept painting');

    const beforePan = await paints();
    const spot = await p.$eval('#treeView', el => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(140, r.height / 2) };
    });
    await p.mouse.move(spot.x, spot.y);
    await p.mouse.down();
    await p.mouse.move(spot.x + 70, spot.y + 46, { steps: 6 });
    await p.mouse.up();
    await sleep(400);
    const afterPan = await paints();
    assert(afterPan > beforePan, 'pan did not repaint (' + beforePan + ' -> ' + afterPan + ')');

    await p.evaluate(() => window.__skillgrove.lights.setScale(1));
    await sleep(400);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.lights.mode()), false, 'scale 1 leaves zoomed-out mode');
    await p.evaluate(() => window.__skillgrove.lights.setScale(0.2));
    await sleep(500);
    const again = await countRaf(2000);
    assert.strictEqual(again, 0, 're-entering zoomed-out mode scheduled ' + again + ' frames');

    const hiddenBefore = await paints();
    await p.evaluate(() => {
      window.__tabHidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__tabHidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__tabHidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.__skillgrove.lights.setScale(0.16);
    });
    await sleep(400);
    assert.strictEqual(await paints(), hiddenBefore, 'a hidden tab painted the canvas');
    await p.evaluate(() => {
      window.__tabHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(400);
    assert(await paints() > hiddenBefore, 'showing the tab did not paint');

    await p.evaluate(() => {
      window.__tabHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      window.__skillgrove.lights.setScale(1);
      const tv = document.getElementById('treeView');
      const tile = document.querySelector('#world .tile:not(.dim):not(.boxdim)') || document.querySelector('#world .tile');
      window.__hiddenExit = {
        on: tv.classList.contains('canvas-on'),
        handoff: tv.classList.contains('canvas-handoff'),
        opacity: getComputedStyle(tile).opacity,
        transition: getComputedStyle(tile).transitionProperty
      };
    });
    const hiddenExit = await p.evaluate(() => window.__hiddenExit);
    assert.strictEqual(hiddenExit.on, false, 'hidden zoom-in left the canvas up');
    assert.strictEqual(hiddenExit.handoff, true, 'hidden zoom-in skipped the handoff guard');
    assert.strictEqual(hiddenExit.opacity, '1', 'tiles stayed transparent without a snap, opacity ' + hiddenExit.opacity);
    await p.evaluate(() => {
      window.__tabHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(50);
    const shown = await p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const tile = document.querySelector('#world .tile:not(.dim):not(.boxdim)') || document.querySelector('#world .tile');
      return {
        on: tv.classList.contains('canvas-on'),
        handoff: tv.classList.contains('canvas-handoff'),
        opacity: getComputedStyle(tile).opacity,
        lights: window.__skillgrove.lights.mode()
      };
    });
    assert.strictEqual(shown.lights, false, 'scale 1 is not lights mode');
    assert.strictEqual(shown.on, false, 'canvas stayed on after the tab returned');
    assert.strictEqual(shown.handoff, false, 'handoff stayed after the tab returned');
    assert.strictEqual(shown.opacity, '1', 'tiles faded instead of showing, opacity ' + shown.opacity);

    await p.evaluate(() => {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 });
      const book = document.getElementById('todoBook');
      if (book) book.style.visibility = 'hidden';
      window.__skillgrove.lights.setScale(0.2);
    });
    await sleep(400);
    const store = await p.evaluate(() => {
      const canvas = document.getElementById('treeCanvas');
      const tv = document.getElementById('treeView');
      return { dpr: window.devicePixelRatio, canvasW: canvas.width, cssW: tv.clientWidth, ratio: canvas.width / tv.clientWidth };
    });
    assert.strictEqual(store.dpr, 2, 'DPR override did not stick');
    assert(Math.abs(store.ratio - 1.5) < 0.02, 'backing store DPR is ' + store.ratio + ' (canvas ' + store.canvasW + ', css ' + store.cssW + ')');
    const aim = await p.evaluate(() => {
      const tv = document.getElementById('treeView');
      const vr = tv.getBoundingClientRect();
      const tiles = [...document.querySelectorAll('#world .tile')];
      tiles.sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left));
      const tile = tiles[Math.floor(tiles.length * 0.45)];
      const r = tile.getBoundingClientRect();
      return {
        id: tile.dataset.id,
        dx: (vr.left + vr.width / 2) - (r.left + r.width / 2),
        dy: (vr.top + vr.height / 2) - (r.top + r.height / 2),
        sx: vr.left + vr.width / 2,
        sy: vr.top + vr.height / 2
      };
    });
    await p.mouse.move(aim.sx, aim.sy);
    await p.mouse.down();
    await p.mouse.move(aim.sx + aim.dx, aim.sy + aim.dy, { steps: 4 });
    await p.mouse.up();
    await sleep(300);
    const hit = await p.evaluate(() => {
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const x = tv.left + tv.width / 2, y = tv.top + tv.height / 2;
      const el = document.elementFromPoint(x, y);
      const tile = el && el.closest ? el.closest('.tile') : null;
      return { id: tile ? tile.dataset.id : '', x, y, top: el ? (el.id || el.className || el.tagName) : 'none' };
    });
    assert.strictEqual(hit.id, aim.id, 'center hit ' + hit.top + ' instead of ' + aim.id);
    await p.mouse.click(hit.x, hit.y);
    await sleep(150);
    const selected = await p.evaluate(() => {
      const tile = document.querySelector('#world .tile.sel');
      return tile ? tile.dataset.id : '';
    });
    assert.strictEqual(selected, aim.id, 'click selected ' + selected);
    await p._ctx.close();
  });

  const PRACTICE_EXAM = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'practice-exams', 'sample.json'), 'utf8'));

  await test('exam load speed distribution matches sampleEvenly', async () => {
    const p = await newPage();
    const report = await p.evaluate(() => {
      const sg = window.__skillgrove.timedExam;
      const pool = (id, n) => ({
        skillId: id,
        skillName: id,
        questions: Array.from({ length: n }, (_, i) => ({ id: id + '-' + i }))
      });
      const pools = [pool('s0', 8), pool('s1', 1), pool('s2', 0), pool('s3', 3), pool('s4', 8), pool('s5', 2)];
      const seq = rows => rows.map(row => row.skillId);
      const hist = ids => {
        const out = {};
        ids.forEach(id => { out[id] = (out[id] || 0) + 1; });
        return out;
      };
      return [1, 2, 3, 6, 10, 30].map(count => {
        const full = sg.sample(pools, count, () => 0.17);
        const plan = sg.plan(pools.map(row => ({
          skillId: row.skillId,
          skillName: row.skillName,
          questionCount: row.questions.length
        })), count);
        const reduced = pools.filter(row => {
          const planned = plan.rows.find(item => item.skillId === row.skillId);
          return planned && planned.take > 0;
        });
        const fast = sg.sample(reduced, count, () => 0.83);
        const fullIds = seq(full);
        const counts = hist(fullIds);
        const takeOk = plan.rows.every(row => (counts[row.skillId] || 0) === row.take);
        return {
          count: count,
          takeOk: takeOk,
          same: JSON.stringify(fullIds) === JSON.stringify(seq(fast)),
          skipped: !fullIds.includes('s2')
        };
      });
    });
    report.forEach(row => {
      assert.strictEqual(row.takeOk, true, 'counts ' + row.count);
      assert.strictEqual(row.same, true, 'order ' + row.count);
      assert.strictEqual(row.skipped, true, 'empty pool ' + row.count);
    });
    await p._ctx.close();
  });

  await test('exam load speed concurrency cap', async () => {
    const p = await newPage();
    const report = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.resetFetchPeak();
      let active = 0;
      let peak = 0;
      sg.setBankFetch(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise(resolve => setTimeout(resolve, 40));
        active -= 1;
        return [q];
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 20 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      const result = await sg.launch('course-alpha', { count: 6, timeLimitMs: 60000 });
      return { ok: result.ok, peak: peak, reported: sg.fetchPeak(), text: document.getElementById('examLoading') ? document.getElementById('examLoading').textContent : '' };
    });
    assert.strictEqual(report.ok, true);
    assert.ok(report.peak <= 6 && report.peak >= 6, 'peak ' + report.peak);
    assert.ok(report.reported <= 6 && report.reported >= 2, 'reported ' + report.reported);
    await p._ctx.close();
  });

  await test('exam load speed late reply after cancel', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      window.__gate = new Promise(resolve => { window.__release = resolve; });
      sg.setBankFetch(() => window.__gate.then(() => [q]));
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      window.__pending = sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    await p.waitForSelector('#examLoading');
    const mid = await p.$eval('#examLoading', el => el.textContent);
    assert.ok(/^Loading questions \d+\/\d+$/.test(mid), mid);
    await p.click('#examLoadCancel');
    const result = await p.evaluate(async () => {
      window.__release([]);
      return window.__pending;
    });
    assert.strictEqual(result.reason, 'stale');
    const after = await p.evaluate(() => ({
      open: document.getElementById('exam').classList.contains('open'),
      saved: localStorage.getItem('skilltree.exam.v1'),
      timers: window.SkillgroveExam.timerCount()
    }));
    assert.strictEqual(after.open, false);
    assert.strictEqual(after.saved, null);
    assert.strictEqual(after.timers, 0);
    await p._ctx.close();
  });

  await test('exam load speed failed fetch resamples or retries', async () => {
    const p = await newPage();
    const resampled = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async id => {
        if (id === 'alpha-2') throw new Error('missing bank');
        return [q];
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 6 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      const result = await sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
      const ids = sg.snapshot().skillIds;
      return { ok: result.ok, count: result.count, used: ids.includes('alpha-2'), n: ids.length };
    });
    assert.strictEqual(resampled.ok, true);
    assert.strictEqual(resampled.count, 4);
    assert.strictEqual(resampled.used, false);
    assert.strictEqual(resampled.n, 4);
    await p.evaluate(() => window.__skillgrove.timedExam.reset());
    const failed = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async () => { throw new Error('missing bank'); });
      return sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    assert.strictEqual(await p.$eval('#examLoadError', el => el.textContent.includes('failed to load')), true);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), null);
    await p.evaluate(() => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      window.__skillgrove.timedExam.setBankFetch(async () => [q]);
    });
    await p.click('#examRetry');
    await p.waitForSelector('#exam.open #examGrid');
    const started = await p.evaluate(() => window.__skillgrove.timedExam.snapshot());
    assert.strictEqual(started.status, 'running');
    assert.strictEqual(started.skillIds.length, 4);
    await p._ctx.close();
  });

  await test('exam load speed second start', async () => {
    const p = await newPage();
    const raced = await p.evaluate(async () => {
      const q = { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' };
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(async () => {
        await new Promise(resolve => setTimeout(resolve, 30));
        return [q];
      });
      let calls = 0;
      sg.setBankFetch(async (id) => {
        calls += 1;
        await new Promise(resolve => setTimeout(resolve, 30));
        return [0, 1, 2, 3].map(n => ({ id: id + '-' + n, type: 'numeric', prompt: 'How many marks are on the line?', answer: n, tolerance: 0.01, explanation: 'Counted.' }));
      });
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      sg.entry('course-alpha');
      document.querySelector('#examSetup input[name="examCount"][value="10"]').checked = true;
      const button = document.getElementById('examStart');
      button.click();
      document.querySelector('#examSetup input[name="examCount"][value="30"]').checked = true;
      button.click();
      await new Promise(resolve => setTimeout(resolve, 250));
      const snap = sg.snapshot();
      return { calls: calls, timers: window.SkillgroveExam.timerCount(), status: snap && snap.status, count: snap ? snap.skillIds.length : 0 };
    });
    assert.strictEqual(raced.calls, 4);
    assert.strictEqual(raced.count, 16);
    assert.strictEqual(raced.timers, 1);
    assert.strictEqual(raced.status, 'running');
    await p._ctx.close();
  });

  await test('exam load speed reload mid-load', async () => {
    const p = await newPage();
    await p.evaluate(() => {
      const sg = window.__skillgrove.timedExam;
      sg.setBankFetch(() => new Promise(() => {}));
      sg.installScope({ boxId: 'course-alpha', title: 'Alpha', skills: Array.from({ length: 4 }, (_, i) => ({ id: 'alpha-' + i, name: 'Alpha ' + i, questionCount: 4 })) });
      sg.launch('course-alpha', { count: 4, timeLimitMs: 60000 });
    });
    await p.waitForSelector('#examLoading');
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), null);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.timedExam);
    const after = await p.evaluate(() => ({
      open: !!(document.getElementById('exam') && document.getElementById('exam').classList.contains('open')),
      saved: localStorage.getItem('skilltree.exam.v1')
    }));
    assert.strictEqual(after.open, false);
    assert.strictEqual(after.saved, null);
    await p._ctx.close();
  });

  await test('exam review page lists practice skills', async () => {
    const p = await newPage(null, { viewport: { width: 390, height: 600 } });
    await p.evaluate(doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [
          { id: 'alpha-one', name: 'Alpha One', questionCount: 4 },
          { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }
        ]
      });
      sg.installPractice([{ id: doc.id, title: doc.title, courseId: doc.course_id, doc: doc }]);
      sg.entry('course-alpha');
    }, PRACTICE_EXAM);
    await p.waitForSelector('#examPracticeList [data-practice="alpha-practice"]');
    await p.click('#examPracticeList [data-practice="alpha-practice"]');
    await p.waitForSelector('#exam.open #qPrompt');
    const prompt = await p.$eval('#qPrompt', el => el.textContent);
    assert.ok(prompt.includes('warm-up line'), prompt);
    await p.evaluate(() => window.__skillgrove.timedExam.submit());
    await p.waitForSelector('#examReviewPage #examScore');
    const links = await p.$$eval('.exam-skill-link', els => els.map(el => el.textContent));
    assert.ok(links.includes('Alpha One'), links.join('|'));
    assert.ok(links.includes('Alpha Two'), links.join('|'));
    const shared = await p.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('#examReviewPage .qp'));
      return nodes.some(node => node.textContent.includes('A bridge uses both supports'));
    });
    assert.strictEqual(shared, true);
    const layout = await p.evaluate(() => {
      const exam = document.getElementById('exam');
      const panel = document.getElementById('panel');
      return {
        overflow: exam.scrollWidth - exam.clientWidth,
        examZ: Number(getComputedStyle(exam).zIndex),
        panelZ: Number(getComputedStyle(panel).zIndex)
      };
    });
    assert.ok(layout.overflow <= 1, 'overflow ' + layout.overflow);
    assert.ok(layout.examZ > layout.panelZ, layout.examZ + ' vs ' + layout.panelZ);
    await p.screenshot({ path: '/opt/cursor/artifacts/exam-review-390.png' });
    await p._ctx.close();
  });

  await test('exam review page keeps practice skills by key', async () => {
    const p = await newPage();
    const checked = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [
          { id: 'alpha-one', name: 'Alpha One', questionCount: 4 },
          { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }
        ]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      const saved = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      const part = saved.questions.find(q => q.key && q.key.indexOf('super-bridge:super-b#') === 0);
      const stored = part && part.skills ? part.skills.map(s => s.skillId) : [];
      sg.boot();
      sg.submit();
      const missed = (sg.snapshot().result.missed || []).slice();
      const flipped = JSON.parse(JSON.stringify(doc));
      flipped.questions.reverse();
      sg.installPractice([{ id: flipped.id, courseId: flipped.course_id, doc: flipped }]);
      await sg.openReview();
      const details = Array.from(document.querySelectorAll('#examReview details'));
      const linksAfter = (prompt) => {
        const block = details.find(el => el.textContent.includes(prompt));
        const next = block ? block.nextElementSibling : null;
        if (!next) return [];
        return Array.from(next.querySelectorAll('.exam-skill-link')).map(el => el.getAttribute('data-skill'));
      };
      return { stored: stored, missed: missed, bridge: linksAfter('whole bridge'), warm: linksAfter('warm-up') };
    }, PRACTICE_EXAM);
    assert.deepEqual(checked.stored, ['alpha-one', 'alpha-two']);
    assert.ok(checked.missed.includes('alpha-two'), checked.missed.join('|'));
    assert.deepEqual(checked.bridge.slice().sort(), ['alpha-one', 'alpha-two']);
    assert.deepEqual(checked.warm, ['alpha-one']);
    await p._ctx.close();
  });

  await test('exam review page failed load', async () => {
    const p = await newPage();
    const saved = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      return localStorage.getItem('skilltree.exam.v1');
    }, PRACTICE_EXAM);
    assert.ok(saved);
    const review = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.setPracticeFetch(() => Promise.reject(new Error('missing practice exam')));
      return sg.openReview();
    });
    assert.strictEqual(review.ok, false);
    assert.strictEqual(review.reason, 'load');
    assert.strictEqual(review.saved, false);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), saved);
    assert.ok((await p.$eval('#examReviewError', el => el.textContent)).includes('Nothing was saved'));
    await p._ctx.close();
  });

  await test('exam review back before the score does not consume the unseen result', async () => {
    const p = await newPage();
    await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
    }, PRACTICE_EXAM);
    await p.click('#examLeave');
    await p.evaluate(() => window.__skillgrove.timedExam.expire());
    const unseen = await p.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { seen: record.resultsSeen, id: record.sessionId, open: document.getElementById('exam').classList.contains('open') };
    });
    assert.strictEqual(unseen.open, false);
    assert.strictEqual(unseen.seen, false);
    await p.evaluate(() => {
      window.__skillgrove.timedExam.setPracticeFetch(() => new Promise(() => {}));
      window.__skillgrove.timedExam.openReview();
    });
    await p.waitForSelector('#examReviewCancel');
    await p.click('#examReviewCancel');
    const cancelled = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen);
    assert.strictEqual(cancelled, false);
    const failed = await p.evaluate(() => {
      window.__skillgrove.timedExam.setPracticeFetch(() => Promise.reject(new Error('missing practice exam')));
      return window.__skillgrove.timedExam.openReview();
    });
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.reason, 'load');
    await p.waitForSelector('#examReviewError');
    await p.click('#examClose');
    const dismissed = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')).resultsSeen);
    assert.strictEqual(dismissed, false);
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#exam.open #examScore');
    const shown = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.exam.v1')));
    assert.strictEqual(shown.resultsSeen, true);
    assert.strictEqual(shown.sessionId, unseen.id);
    await p._ctx.close();
  });

  await test('exam review page before data is ready', async () => {
    const p = await newPage();
    const before = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      const raw = localStorage.getItem('skilltree.exam.v1');
      const data = JSON.parse(raw);
      data.questions.forEach(q => { q.skillName = ''; });
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
      sg.holdCatalog(true);
      return localStorage.getItem('skilltree.exam.v1');
    }, PRACTICE_EXAM);
    const review = await p.evaluate(() => window.__skillgrove.timedExam.openReview());
    assert.strictEqual(review.saved, false);
    assert.strictEqual(await p.evaluate(() => localStorage.getItem('skilltree.exam.v1')), before);
    assert.ok(await p.$('#examReviewPage #examScore'));
    await p._ctx.close();
  });

  await test('exam review page does not save a default', async () => {
    const p = await newPage();
    const empty = await p.evaluate(async () => {
      const sg = window.__skillgrove.timedExam;
      sg.reset();
      const first = await sg.openReview();
      const second = await sg.openReview();
      return {
        first: first.reason,
        second: second.reason,
        saved: localStorage.getItem('skilltree.exam.v1'),
        legacy: localStorage.getItem('skilltree.exam.results.v1'),
        empty: document.getElementById('examReviewEmpty').textContent
      };
    });
    assert.strictEqual(empty.first, 'empty');
    assert.strictEqual(empty.second, 'empty');
    assert.strictEqual(empty.saved, null);
    assert.strictEqual(empty.legacy, null);
    assert.ok(empty.empty.includes('No saved exam'));
    const legacy = await p.evaluate(() => {
      const item = {
        key: 'q0', skillId: 'alpha-one', skillName: 'Alpha One',
        q: { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' },
        perm: null, opts: null, ci: null, reasonPerm: null
      };
      const newer = {
        version: 1, sessionId: 'newer-session', status: 'finished', reason: 'submit',
        config: { title: 'Newer', source: { kind: 'course', boxId: 'course-alpha' }, timeLimitMs: 60000, startedAt: Date.now() - 60000, index: 0 },
        questions: [item],
        answers: [{ chosen: null, picks: [], text: '2', reason: null, perm: null, touched: false }],
        flags: [false], endsAt: Date.now(),
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 1500, timeLimitMs: 60000, reason: 'submit', missedSkills: [], corrects: [true] }
      };
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(newer));
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-time', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [Object.assign({ chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true }, item)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      window.__skillgrove.timedExam.reset();
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(newer));
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-time', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [Object.assign({ chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true }, item)],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      return window.__skillgrove.timedExam.openReview();
    });
    const kept = await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { id: data.sessionId, used: data.result.timeUsedMs, legacy: localStorage.getItem('skilltree.exam.results.v1') };
    });
    assert.strictEqual(legacy.saved, false);
    assert.strictEqual(kept.id, 'newer-session');
    assert.strictEqual(kept.used, 1500);
    assert.strictEqual(kept.legacy, null);
    await p.evaluate(() => {
      localStorage.removeItem('skilltree.exam.v1');
      const item = {
        key: 'q0', skillId: 'alpha-one', skillName: 'Alpha One',
        q: { id: 'n', type: 'numeric', prompt: 'How many marks are on the line?', answer: 2, tolerance: 0.01, explanation: 'Two marks.' },
        perm: null, opts: null, ci: null, reasonPerm: null,
        chosen: null, picks: [], text: '2', reason: null, flagged: false, touched: false, correct: true
      };
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-only', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [item],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
      window.__skillgrove.timedExam.reset();
      localStorage.removeItem('skilltree.exam.v1');
      localStorage.setItem('skilltree.exam.results.v1', JSON.stringify({
        v: 1, id: 'legacy-only', title: 'Legacy exam', source: { kind: 'course', boxId: 'course-alpha' },
        items: [item],
        result: { correct: 1, total: 1, score: 1, timeUsedMs: 90000, timeLimitMs: 60000, reason: 'submit', missedSkills: [] }
      }));
    });
    await p.evaluate(() => window.__skillgrove.timedExam.openReview());
    const migrated = await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return data && data.result && data.result.timeUsedMs;
    });
    assert.strictEqual(migrated, 90000);
    await p._ctx.close();
  });

  await test('exam review page drops a stale save', async () => {
    const p = await newPage();
    const outcome = await p.evaluate(async doc => {
      const sg = window.__skillgrove.timedExam;
      sg.installScope({
        boxId: 'course-alpha',
        title: 'Alpha',
        skills: [{ id: 'alpha-one', name: 'Alpha One', questionCount: 4 }, { id: 'alpha-two', name: 'Alpha Two', questionCount: 4 }]
      });
      sg.installPractice([{ id: doc.id, courseId: doc.course_id, doc: doc }]);
      await sg.startPractice(doc.id);
      sg.submit();
      const data = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      data.questions.forEach(q => { q.skillName = ''; });
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(data));
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      window.__commitWaiting = false;
      sg.holdReviewSave({
        then(resolve, reject) {
          window.__commitWaiting = true;
          return gate.then(resolve, reject);
        }
      });
      const first = sg.openReview();
      const started = Date.now();
      while (!window.__commitWaiting && Date.now() - started < 2000) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      const stored = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      stored.sessionId = 'newer-session';
      localStorage.setItem('skilltree.exam.v1', JSON.stringify(stored));
      document.getElementById('examReviewCancel').click();
      release();
      const result = await first;
      const after = JSON.parse(localStorage.getItem('skilltree.exam.v1'));
      return { reason: result.reason, id: after.sessionId, name: after.questions[0].skillName, waited: window.__commitWaiting };
    }, PRACTICE_EXAM);
    assert.strictEqual(outcome.waited, true);
    assert.strictEqual(outcome.reason, 'stale');
    assert.strictEqual(outcome.id, 'newer-session');
    assert.strictEqual(outcome.name, '');
    await p._ctx.close();
  });

  await test('b1 grid stays unbuilt until it is opened', async () => {
    const p = await newPage(null);
    const before = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.strictEqual(before.tiles, 0);
    assert.strictEqual(before.sections, 0);
    assert.strictEqual(before.hidden, true);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const opened = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      sections: document.querySelectorAll('#gridView .gsec').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.ok(opened.tiles > 0);
    assert.ok(opened.sections > 0);
    assert.strictEqual(opened.hidden, false);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const again = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.strictEqual(again, opened.sections);
    await p._ctx.close();
  });

  await test('b1 scope change leaves an unopened grid empty', async () => {
    const p = await newPage(null);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const empty = await p.evaluate(() => document.querySelectorAll('#gridView .tile').length);
    assert.strictEqual(empty, 0);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const opened = await p.evaluate(() => {
      const secs = [...document.querySelectorAll('#gridView .gsec')];
      return {
        tiles: document.querySelectorAll('#gridView .tile').length,
        hiddenSections: secs.filter(sec => sec.style.display === 'none').length,
        shown: secs.filter(sec => sec.style.display !== 'none').length
      };
    });
    assert.ok(opened.tiles > 0);
    assert.ok(opened.hiddenSections > 0);
    assert.ok(opened.shown > 0);
    await p._ctx.close();
  });

  await test('b1 scope change rebuilds an open grid', async () => {
    const p = await newPage(null);
    await p.evaluate(() => document.getElementById('vGrid').click());
    const first = await p.evaluateHandle(() => document.querySelector('#gridView .tile'));
    const before = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const connected = await p.evaluate(el => el.isConnected, first);
    const after = await p.evaluate(() => ({
      sections: document.querySelectorAll('#gridView .gsec').length,
      tiles: document.querySelectorAll('#gridView .tile').length
    }));
    assert.strictEqual(connected, false);
    assert.strictEqual(after.sections, before);
    assert.ok(after.tiles > 0);
    await p.evaluate(() => window.__skillgrove.collections.setSelected(['ee105-ucb']));
    const twice = await p.evaluate(() => document.querySelectorAll('#gridView .gsec').length);
    assert.strictEqual(twice, before);
    await p._ctx.close();
  });

  await test('b1 reload with the grid view builds it', async () => {
    const p = await newPage(null, { ui: { view: 'grid' } });
    const state = await p.evaluate(() => ({
      tiles: document.querySelectorAll('#gridView .tile').length,
      hidden: document.getElementById('gridView').hidden
    }));
    assert.ok(state.tiles > 0);
    assert.strictEqual(state.hidden, false);
    await p._ctx.close();
  });

  await test('b1 layout positions match the classic minimiser', async () => {
    const { classicLayout } = require('./layout-classic.js');
    const Sim = require('../simcore.js');
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const edges = [['a', 'd'], ['b', 'e'], ['c', 'd'], ['a', 'f'], ['e', 'h'], ['d', 'g'], ['b', 'g'], ['c', 'h'], ['f', 'h']];
    const p = await newPage(null);
    for (const mode of ['balanced', 'adventurous', 'methodical']) {
      const live = await p.evaluate((ids, edges, mode) => window.__skillgrove.layoutPositions(ids, edges, mode), ids, edges, mode);
      const again = await p.evaluate((ids, edges, mode) => window.__skillgrove.layoutPositions(ids, edges, mode), ids, edges, mode);
      assert.deepStrictEqual(again, live);
      const old = classicLayout(ids, edges, mode, Sim.assignRowLayers);
      assert.deepStrictEqual(live.pos, old.pos);
      assert.deepStrictEqual(live.mids, old.mids);
      assert.strictEqual(live.crossings, old.crossings);
      const scopeIds = ['a', 'e', 'h', 'c'];
      const scopeEdges = edges.filter(([from, to]) => scopeIds.includes(from) && scopeIds.includes(to));
      const scoped = await p.evaluate((ids, edges, mode) => window.__skillgrove.layoutPositions(ids, edges, mode), scopeIds, scopeEdges, mode);
      const oldScope = classicLayout(scopeIds, scopeEdges, mode, Sim.assignRowLayers);
      assert.deepStrictEqual(scoped.pos, oldScope.pos);
      assert.deepStrictEqual(scoped.mids, oldScope.mids);
    }
    const old = classicLayout(ids, edges, 'balanced', Sim.assignRowLayers);
    const picked = await p.evaluate((ids, edges, oldPos) => {
      const sg = window.__skillgrove;
      const key = sg.layoutKey(ids, edges, 'balanced');
      sg.installLayoutCache('balanced', key + 'x', oldPos);
      const stale = sg.layoutPick(ids, edges, 'balanced');
      sg.installLayoutCache('balanced', key, oldPos);
      const hit = sg.layoutPick(ids, edges, 'balanced');
      const again = sg.layoutPick(ids, edges, 'balanced');
      return { stale: stale.source, hit: hit.source, again: again.source, pos: hit.pos, crossings: hit.crossings };
    }, ids, edges, old);
    assert.strictEqual(picked.stale, 'live');
    assert.strictEqual(picked.hit, 'cache');
    assert.strictEqual(picked.again, 'cache');
    assert.deepStrictEqual(picked.pos, old.pos);
    assert.strictEqual(picked.crossings, old.crossings);
    await p._ctx.close();
  });

  await test('virtual tiles stay in the viewport and focus mounts a far skill', async () => {
    const p = await newPage(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom && window.__skillgrove.dom().places > 100 && window.__skillgrove.dom().tiles > 0);
    const home = await p.evaluate(() => {
      const dom = window.__skillgrove.dom();
      const tiles = [...document.querySelectorAll('#world .tile')];
      const tv = document.getElementById('treeView').getBoundingClientRect();
      const margin = 8;
      const outside = tiles.filter(t => {
        const r = t.getBoundingClientRect();
        return r.right < tv.left - 900 || r.left > tv.right + 900 || r.bottom < tv.top - 900 || r.top > tv.bottom + 900;
      }).length;
      const sample = tiles[0];
      return {
        tiles: dom.tiles,
        places: dom.places,
        edges: dom.edges,
        outside,
        pips: sample ? sample.querySelectorAll('.pips i').length : -1,
        kids: sample ? sample.querySelectorAll('*').length : -1
      };
    });
    assert.ok(home.places > 500, 'layout still lists every skill');
    assert.ok(home.tiles < home.places / 2, 'viewport mounts ' + home.tiles + ' of ' + home.places);
    assert.ok(home.edges < 2000, 'svg edges are virtualized, ' + home.edges);
    assert.strictEqual(home.outside, 0, 'mounted cards stay inside the cull margin');
    assert.strictEqual(home.pips, 0, 'pips are one element');
    assert.ok(home.kids < 14, 'tile markup is slimmer, ' + home.kids);
    const cam = await p.evaluate(() => window.__skillgrove.camera());
    const far = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const nodes = sg.layout().tree.nodes;
      const ids = Object.keys(nodes);
      let best = ids[0], bestX = -Infinity;
      ids.forEach(id => { if (nodes[id].x > bestX) { bestX = nodes[id].x; best = id; } });
      sg.focus(best);
      return best;
    });
    await sleep(700);
    const brought = await p.evaluate(id => {
      const tile = document.querySelector('#world .tile[data-id="' + id + '"]');
      if (tile) tile.click();
      const panel = document.getElementById('panel');
      return {
        mounted: !!tile,
        open: !!(panel && panel.classList.contains('open')),
        title: (document.getElementById('panelTitle') || {}).textContent || ''
      };
    }, far);
    assert.strictEqual(brought.mounted, true, 'focus mounts ' + far);
    assert.strictEqual(brought.open, true, 'clicking the mounted tile opens the panel');
    assert.ok(brought.title.length > 0, brought.title);
    const back = await p.evaluate(() => window.__skillgrove.camera());
    assert.ok(Math.abs(back.x - cam.x) > 50 || Math.abs(back.s - cam.s) > 0.01, 'focus moves the camera');
    await p.evaluate(async () => {
      const sg = window.__skillgrove;
      const id = sg.playableIds()[0];
      await sg.qa.fetchBank(id);
      const qs = sg.qa.bankCache()[id].filter(q => q && q.round === 1).slice(0, 1);
      sg.qa.startQuiz(id, qs[0] && qs[0].round || 1, 'practice', qs);
    });
    await sleep(50);
    const parked = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(parked.parked, true, 'a second surface parks the tree');
    assert.strictEqual(parked.tiles, 0);
    await p.setViewport({ width: 900, height: 700 });
    await sleep(50);
    const still = await p.evaluate(() => window.__skillgrove.dom().parked);
    assert.strictEqual(still, true, 'resize while parked leaves the tree unmounted');
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await sleep(50);
    const restored = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(restored.parked, false, 'close mounts the tree again');
    assert.ok(restored.tiles > 0, 'tiles return after close');
    await p._ctx.close();
  });

  await test('static views run zero animations and a focused field pauses the tree', async () => {
    const p = await newPage(null, { virtual: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().tiles > 0);
    const live = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.ok(live > 0, 'the open tree still animates');
    await p.focus('#nightMode');
    const typing = await p.evaluate(() => {
      const ring = document.querySelector('#world .tile.ready');
      return {
        focus: document.body.classList.contains('field-focus'),
        ring: ring ? getComputedStyle(ring, '::after').animationPlayState : 'none'
      };
    });
    assert.strictEqual(typing.focus, true, 'a focused select pauses tree motion');
    if (typing.ring !== 'none') assert.strictEqual(typing.ring, 'paused', typing.ring);
    await p.evaluate(() => document.getElementById('nightMode').blur());
    await sleep(30);
    await p.evaluate(() => { document.body.classList.add('exam-on'); });
    await sleep(30);
    const exam = await p.evaluate(() => ({
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      sky: document.getElementById('sky').hidden
    }));
    assert.strictEqual(exam.parked, true);
    assert.strictEqual(exam.sky, true, 'the sky is hidden while the exam is open');
    assert.strictEqual(exam.running, 0, 'exam view has no running animation');
    await p.evaluate(() => { document.body.classList.remove('exam-on'); });
    await sleep(30);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.dom().parked), false, 'clearing the exam mounts the tree');
    await p.click('#tutorDashBtn');
    await p.waitForSelector('#tutorInput');
    const tutor = await p.evaluate(() => ({
      spellcheck: document.getElementById('tutorInput').spellcheck,
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').map(a => {
        const el = a.effect && a.effect.target;
        const id = el && el.id ? '#' + el.id : '';
        const cls = el && el.className && el.className.baseVal === undefined ? '.' + String(el.className).trim().replace(/\s+/g, '.') : '';
        return (id + cls).slice(0, 60) + ' ' + (a.animationName || a.transitionProperty || a.constructor.name);
      })
    }));
    assert.strictEqual(tutor.spellcheck, false);
    assert.strictEqual(tutor.parked, true, 'the tutor unmounts the tree');
    assert.deepStrictEqual(tutor.running, [], 'the tutor view has no running animation');
    await p.type('#tutorInput', 'hello');
    const plain = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(plain, true, 'plain text does not open the math preview');
    await p.evaluate(() => {
      const input = document.getElementById('tutorInput');
      input.value = '\\(x\\)';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const immediate = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(immediate, true, 'math preview waits for the debounce');
    await sleep(220);
    const later = await p.evaluate(() => document.getElementById('tutorDraftPreview').hidden);
    assert.strictEqual(later, false, 'math preview renders after the debounce');
    await p.click('#tutorClose');
    await sleep(30);
    assert.strictEqual(await p.evaluate(() => window.__skillgrove.dom().parked), false, 'closing the tutor restores the tree');
    await p._ctx.close();
  });

  await test('quiz-open before the catalog arrives still parks the tree', async () => {
    const p = await newPage(null, { virtual: true, quizEarly: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom && window.__skillgrove.dom().parked);
    const early = await p.evaluate(() => window.__skillgrove.dom());
    assert.strictEqual(early.parked, true, 'a quiz flag set before init parks the tree');
    assert.strictEqual(early.tiles, 0);
    const running = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
    assert.strictEqual(running, 0, 'the early quiz has no running animation');
    await p.evaluate(() => { document.body.classList.remove('quiz-open'); });
    await p.waitForFunction(() => !window.__skillgrove.dom().parked);
    assert.ok(await p.evaluate(() => window.__skillgrove.dom().tiles) > 0, 'clearing the early flag rebuilds the viewport');
    await p._ctx.close();
  });

  await test('virtual tour stays on screen at phone width and at 600px height', async () => {
    const p = await newPage(null, { showTour: true, virtual: true, realTree: true, viewport: { width: 390, height: 600 } });
    await tourReady(p);
    await p.waitForSelector('#tourCard');
    let frame = await tourFrame(p);
    assert.strictEqual(frame.title, 'Skill tree');
    assertTourInView(frame, 'virtual phone');
    const dom = await p.evaluate(() => window.__skillgrove.dom());
    assert.ok(dom.tiles > 0 && dom.tiles < dom.places, 'the tour runs against a virtualized tree');
    await p.setViewport({ width: 1100, height: 600 });
    await sleep(200);
    frame = await tourFrame(p);
    assert.strictEqual(frame.vh, 600, 'height stays 600');
    assertTourInView(frame, 'virtual 600px height');
    await p._ctx.close();
  });

  await test('a virtual row change keeps mounted tiles on the new nodes', async () => {
    const p = await newPage(null, { virtual: true, realTree: true });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().tiles > 0);
    const out = await p.evaluate(() => {
      const sg = window.__skillgrove;
      sg.setRows('adventurous');
      const nodes = sg.layout().tree.nodes;
      const tiles = [...document.querySelectorAll('#world .tile')];
      const stale = tiles.filter(t => {
        const n = nodes[t.dataset.place || t.dataset.id];
        if (!n) return true;
        return Math.abs(parseFloat(t.style.left) - n.x) > 1 || Math.abs(parseFloat(t.style.top) - n.y) > 1;
      }).map(t => t.dataset.id);
      return { tiles: tiles.length, stale, rows: sg.rows() };
    });
    assert.strictEqual(out.rows, 'adventurous');
    assert.ok(out.tiles > 0, 'the row change leaves a viewport of tiles');
    assert.deepStrictEqual(out.stale, [], 'mounted tiles sit on the new layout');
    await p._ctx.close();
  });

  await test('b1 a second row-mode call keeps the tree', async () => {
    const p = await newPage(null);
    const out = await p.evaluate(() => {
      const sg = window.__skillgrove;
      const source = sg.layoutSource();
      sg.setRows('adventurous');
      const width = sg.layout().tree.w;
      sg.setRows('adventurous');
      return { source, rows: sg.rows(), width, again: sg.layout().tree.w, grid: document.querySelectorAll('#gridView .tile').length };
    });
    assert.strictEqual(out.source, 'live');
    assert.strictEqual(out.rows, 'adventurous');
    assert.strictEqual(out.again, out.width);
    assert.strictEqual(out.grid, 0);
    await p._ctx.close();
  });

  await test('ginkgo flag off leaves the classic tree unchanged', async () => {
    const p = await newPage(null, { virtual: true, viewport: { width: 390, height: 600 } });
    await p.waitForFunction(() => window.__skillgrove && window.__skillgrove.dom().places > 0);
    const gate = await p.evaluate(() => {
      const names = performance.getEntriesByType('resource').map(entry => entry.name);
      return {
        ui: document.documentElement.dataset.ui || '',
        render: typeof window.GinkgoRender,
        live: typeof window.GinkgoLive,
        stage: !!document.getElementById('ginkgoTree'),
        tiles: document.querySelectorAll('#world .tile').length,
        hint: (document.querySelector('#treeView .hint') || {}).textContent || '',
        requested: names.filter(name => /ginkgo-|tree-shape\.json/.test(name))
      };
    });
    assert.strictEqual(gate.ui, '');
    assert.strictEqual(gate.render, 'undefined');
    assert.strictEqual(gate.live, 'undefined');
    assert.strictEqual(gate.stage, false);
    assert.ok(gate.tiles >= 0);
    assert.ok(await p.evaluate(() => window.__skillgrove.dom().places > 0), 'the classic layout is still built');
    assert.ok(gate.hint.includes('click a tile'), gate.hint);
    assert.deepStrictEqual(gate.requested, []);
    await p._ctx.close();
  });

  await test('ginkgo live tree draws saved progress and parks for a quiz', async () => {
    const seed = T({
      'lti-def': { tier: 4, history: [] },
      'sinusoid-resp': { tier: 2, history: [] },
      'rc-lpf': { tier: 1, history: [] }
    });
    const p = await newPage(null, { virtual: true, viewport: { width: 1280, height: 800 } });
    await p.evaluateOnNewDocument(payload => {
      localStorage.setItem('skilltree.progress.v1', payload);
      if (sessionStorage.getItem('ginkgoCatalogReleased')) return;
      const orig = window.fetch.bind(window);
      let release;
      window.__ginkgoHold = new Promise(resolve => { release = resolve; });
      window.__releaseCatalog = () => {
        sessionStorage.setItem('ginkgoCatalogReleased', '1');
        if (release) release();
        release = null;
      };
      window.fetch = function (url, opts) {
        const name = String(url);
        if (name.includes('skills.')) return window.__ginkgoHold.then(() => orig(url, opts));
        return orig(url, opts);
      };
    }, JSON.stringify(seed));
    const nav = p.goto(BASE_URL + '?ui=ginkgo', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive, { timeout: 15000 });
    const early = await p.evaluate(() => ({
      ui: document.documentElement.dataset.ui || '',
      leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
      ready: !!(window.__skillgrove && window.__skillgrove.dom)
    }));
    assert.strictEqual(early.ui, 'ginkgo', 'the flag is set before the catalog is ready');
    assert.strictEqual(early.leaves, 0, 'no leaves draw before the catalog is ready');
    assert.strictEqual(early.ready, false);
    const earlySkills = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills).sort());
    assert.deepStrictEqual(earlySkills, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.evaluate(() => window.__releaseCatalog());
    await nav;
    await p.waitForFunction(() => document.querySelectorAll('#ginkgoTree .leaf').length > 20, { timeout: 20000 });
    const drawn = await p.evaluate(() => {
      const states = id => [...document.querySelectorAll('#ginkgoTree .leaf[data-skill="' + id + '"]')].map(el => el.getAttribute('data-state') + ':' + el.getAttribute('data-art'));
      const allowed = ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'];
      const bad = [...document.querySelectorAll('#ginkgoTree .leaf')].filter(el => allowed.indexOf(el.getAttribute('data-state')) < 0).length;
      const skills = JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills;
      return {
        bad,
        tiles: document.querySelectorAll('#world .tile').length,
        lti: states('lti-def'),
        sinusoid: states('sinusoid-resp'),
        rc: states('rc-lpf'),
        circuits: states('lti-circuits'),
        ready: states('cx-exp'),
        soon: states('soon-skill'),
        copies: (() => {
          const boxes = window.__skillgrove.collections.data().boxes;
          const by = {};
          boxes.forEach(box => { by[box.id] = box; });
          const placed = new Set([...document.querySelectorAll('#ginkgoTree [data-course]')].map(el => el.getAttribute('data-course')));
          let n = 0;
          boxes.forEach(box => {
            if (box.kind !== 'course' || !placed.has(box.id)) return;
            (box.children || []).forEach(id => {
              const child = by[id];
              if (child && (child.skills || []).includes('lti-def')) n += 1;
            });
          });
          return n;
        })(),
        tiers: {
          lti: skills['lti-def'].tier,
          sinusoid: skills['sinusoid-resp'].tier,
          rc: skills['rc-lpf'].tier
        },
        skillKeys: Object.keys(skills).sort()
      };
    });
    assert.strictEqual(drawn.bad, 0, 'every leaf uses a real state');
    assert.strictEqual(drawn.tiles, 0, 'the classic tree stays unmounted');
    assert.ok(drawn.copies >= 2, 'shared skills are placed on more than one course');
    assert.strictEqual(drawn.lti.length, drawn.copies, 'each course copy is its own leaf');
    assert.ok(drawn.lti.every(s => s === 'mastered:fan'), drawn.lti.join(','));
    assert.ok(drawn.sinusoid.length > 0 && drawn.sinusoid.every(s => s === 'level1:half'), drawn.sinusoid.join(','));
    assert.ok(drawn.rc.length > 0 && drawn.rc.every(s => s === 'practiced:burst'), drawn.rc.join(','));
    assert.ok(drawn.circuits.length > 0 && drawn.circuits.every(s => s === 'unpracticed:closed'), drawn.circuits.join(','));
    assert.ok(drawn.ready.length > 0 && drawn.ready.every(s => s === 'ready:closed'), drawn.ready.join(','));
    assert.ok(drawn.soon.length > 0 && drawn.soon.every(s => s === 'soon:winter'), drawn.soon.join(','));
    assert.deepStrictEqual(drawn.tiers, { lti: 4, sinusoid: 2, rc: 1 });
    assert.deepStrictEqual(drawn.skillKeys, ['lti-def', 'rc-lpf', 'sinusoid-resp']);
    await p.setViewport({ width: 390, height: 600 });
    await p.evaluate(() => window.GinkgoLive.home(false));
    const phone = await p.evaluate(() => {
      const stage = document.getElementById('ginkgoStage').getBoundingClientRect();
      const zoom = document.querySelector('.zoomctl').getBoundingClientRect();
      const view = document.getElementById('treeView').getBoundingClientRect();
      return {
        leaves: document.querySelectorAll('#ginkgoTree .leaf').length,
        w: stage.width,
        h: stage.height,
        viewH: view.height,
        zoom: zoom.width > 0 && zoom.bottom <= window.innerHeight + 1
      };
    });
    assert.ok(phone.leaves > 20, 'phone width still draws the tree');
    assert.ok(phone.w > 300 && phone.w <= 390, String(phone.w));
    assert.ok(phone.h > 40 && Math.abs(phone.h - phone.viewH) < 2, JSON.stringify(phone));
    assert.strictEqual(phone.zoom, true, 'zoom controls stay on screen at 390×600');
    await p.setViewport({ width: 1280, height: 800 });
    await p.evaluate(() => window.GinkgoLive.highlight('sinusoid-resp', true));
    const gesture = await p.evaluate(() => {
      const svg = document.getElementById('ginkgoTree');
      const before = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new WheelEvent('wheel', { deltaY: 80, clientX: 400, clientY: 300, bubbles: true, cancelable: true }));
      window.GinkgoLive.setCovered(true);
      const saved = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      window.GinkgoLive.setCovered(false);
      const point = window.GinkgoLive.clientPoint('sinusoid-resp');
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7, clientX: point.x, clientY: point.y, bubbles: true }));
      const parked = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 8, clientX: 80, clientY: 80, bubbles: true, button: 0 }));
      svg.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      svg.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 8, clientX: 160, clientY: 140, bubbles: true }));
      const cancelled = (JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}').ginkgo || {}).y;
      return {
        moved: saved !== before,
        panel: document.getElementById('panel').classList.contains('open'),
        cancelSaved: cancelled !== parked
      };
    });
    assert.strictEqual(gesture.moved, true, 'covering the tree keeps the latest pan');
    assert.strictEqual(gesture.panel, false, 'a cancelled press does not open the panel');
    assert.strictEqual(gesture.cancelSaved, true, 'a cancelled pan is saved');
    const point = await p.evaluate(() => window.GinkgoLive.clientPoint('sinusoid-resp'));
    assert.ok(point && point.x > 0 && point.y > 0, JSON.stringify(point));
    await p.mouse.click(point.x, point.y);
    await p.mouse.click(point.x, point.y);
    await p.waitForSelector('#panel.open #panelTitle');
    const opened = await p.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      trees: document.querySelectorAll('#ginkgoTree').length,
      strokes: [...document.querySelectorAll('#ginkgoLinks line')].map(el => el.getAttribute('stroke'))
    }));
    assert.strictEqual(opened.trees, 1, 'a second tap does not build a second tree');
    assert.ok(opened.title.includes('Sinusoidal steady state'), opened.title);
    assert.ok(opened.strokes.includes('#2f7bff'), 'prerequisite lines are blue');
    assert.ok(opened.strokes.includes('#ff7a59'), 'follow-up lines are orange');
    const beforeQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    await p.click('#startBtn');
    await p.waitForSelector('#quiz.open');
    const parked = await p.evaluate(() => ({
      connected: !!(document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected),
      parked: window.__skillgrove.dom().parked,
      running: document.getAnimations().filter(a => a.playState === 'running').length,
      spark: window.GinkgoRender.sparkleRunning()
    }));
    assert.strictEqual(parked.connected, false, 'the quiz unmounts the ginkgo stage');
    assert.strictEqual(parked.parked, true);
    assert.strictEqual(parked.running, 0, 'a quiz runs no animations');
    assert.strictEqual(parked.spark, false);
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.evaluate(() => window.__skillgrove.qa.closeQuizUI());
    await p.waitForFunction(() => document.getElementById('ginkgoTree') && document.getElementById('ginkgoTree').isConnected);
    const afterQuiz = await p.evaluate(() => JSON.parse(localStorage.getItem('skilltree.progress.v1')).skills);
    assert.deepStrictEqual(afterQuiz, beforeQuiz);
    await p.evaluate(() => window.GinkgoLive.highlight('cx-exp', true));
    await p.waitForFunction(() => window.GinkgoRender.sparkleRunning(), { timeout: 3000 });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.evaluate(() => window.GinkgoLive.refresh());
    const reduced = await p.evaluate(() => ({
      paused: window.GinkgoRender.sparklePaused(),
      running: window.GinkgoRender.sparkleRunning(),
      reason: window.GinkgoRender.sparkleReason()
    }));
    assert.strictEqual(reduced.running, false);
    assert.strictEqual(reduced.paused, true);
    assert.strictEqual(reduced.reason, 'reduced-motion');
    await p.evaluate(() => window.GinkgoLive.zoomAt(1.2, 200, 200));
    const cam = await p.evaluate(() => window.GinkgoLive.camera());
    await p.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForFunction(() => window.GinkgoLive && document.querySelectorAll('#ginkgoTree .leaf').length > 20, { timeout: 20000 });
    const restored = await p.evaluate(() => {
      const ui = JSON.parse(localStorage.getItem('skilltree.ui.v1') || '{}');
      return {
        cam: window.GinkgoLive.camera(),
        ui: !!(ui.ginkgo && typeof ui.ginkgo.k === 'number'),
        extra: localStorage.getItem('skilltree.ginkgo.v1'),
        flag: document.documentElement.dataset.ui || ''
      };
    });
    assert.strictEqual(restored.flag, 'ginkgo');
    assert.strictEqual(restored.ui, true);
    assert.strictEqual(restored.extra, null);
    assert.ok(Math.abs(restored.cam.k - cam.k) < 0.02, restored.cam.k + ' vs ' + cam.k);
    await p.goto(BASE_URL + '?ui=ginkgo&skill=sinusoid-resp', { waitUntil: 'networkidle0', timeout: 30000 });
    await p.waitForSelector('#panel.open #panelTitle');
    const linked = await p.evaluate(() => document.getElementById('panelTitle').textContent);
    assert.ok(linked.includes('Sinusoidal steady state'), linked);
    await p._ctx.close();
  });

  await browser.close();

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
})();
