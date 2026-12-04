/* Tutor rules, the in-memory session API, and the unapplied SQL. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createHub } from './hub.js';
import { createTutorServer } from './server.mjs';
import { toolList } from './mcp-stdio.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const core = loadCore();

function loadCore() {
  const file = path.join(root, 'public', 'skilltree', 'tutor-core.js');
  const context = { console };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return context.SkillgroveTutorCore;
}

function prereqs(n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push({ id: 'p' + i, name: 'Prereq ' + i, tier: i % 2 === 0 ? 0 : 4 });
  }
  return rows;
}

function snapshot(mode) {
  return {
    mode: mode,
    round: mode === 'challenge' ? 2 : 1,
    skill: {
      id: 'cs-intro',
      name: 'Common-source amplifier',
      summary: 'A first amplifier.',
      tier: 1,
      prereqs: prereqs(8),
      history: [
        { round: 1, correct: 2, total: 3, passed: false },
        { round: 1, correct: 3, total: 3, passed: true }
      ]
    },
    question: {
      id: 'cs-intro-r1-q1',
      version: 3,
      type: 'numeric',
      prompt: 'The fixture bias is 2 volts.',
      choices: [],
      explanation: 'The fixture numeric prompt is 2 volts.',
      figure: false,
      figureAlt: '',
      answerText: 'Answer: 2 V'
    },
    attempt: { done: false },
    currentMisses: ['cs-intro-r1-q9'],
    placement: { done: false, paused: false, visited: [{ id: 'tf', name: 'Transfer functions' }] },
    topics: ['bias point', 'load line']
  };
}

function listen(server) {
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function request(port, method, pathname, body, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: port,
      method: method,
      path: pathname,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: token ? 'Bearer ' + token : ''
      }
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) { json = { raw: text }; }
        resolve({ status: res.statusCode, json: json });
      });
    });
    req.on('error', reject);
    if (body != null) req.write(JSON.stringify(body));
    req.end();
  });
}

test('hints are only for a scored mastery round, and every message carries learner context', () => {
  assert.equal(core.hintOnly('challenge'), true);
  assert.equal(core.hintOnly('practice'), false);
  assert.equal(core.hintOnly('review'), false);
  assert.equal(core.hintOnly('diagnostic'), false);
  const packed = core.envelope(snapshot('practice'), 'why is the bias 2?', snapshot('practice').topics);
  const ctx = packed.context;
  assert.equal(ctx.hintOnly, false);
  assert.equal(ctx.skill.id, 'cs-intro');
  assert.equal(ctx.question.id, 'cs-intro-r1-q1');
  assert.equal(ctx.question.version, 3);
  assert.equal(ctx.question.explainer.includes('2 volts'), true);
  assert.equal(ctx.question.tutorOnly.answer, 'Answer: 2 V');
  assert.equal(ctx.weakPrerequisites.length, 4);
  assert.equal(ctx.masteredPrerequisites.length, 4);
  assert.equal(ctx.recentMistakes.some(row => row.correct === 2), true);
  assert.deepEqual(ctx.recentTopics, ['bias point', 'load line']);
  assert.equal(ctx.placement.visited, undefined);
  assert.equal(core.containsPersonalContext(ctx).length, 0);
  const deep = core.deepContext(snapshot('challenge'), snapshot('challenge').topics);
  assert.equal(deep.hintOnly, true);
  assert.equal(deep.weakPrerequisites.length, 4);
  assert.equal(deep.masteredPrerequisites.length, 4);
  const wide = snapshot('practice');
  wide.skill.prereqs = prereqs(14);
  const shortWide = core.envelope(wide, 'more', []).context;
  const deepWide = core.deepContext(wide, []);
  assert.equal(shortWide.weakPrerequisites.length, 6);
  assert.equal(deepWide.weakPrerequisites.length, 7);
  assert.equal(deep.placement.visited.length, 1);
  const mastery = core.systemPrompt(true);
  const practice = core.systemPrompt(false);
  assert.equal(mastery.includes(core.PROACTIVE_RULES), true);
  assert.equal(mastery.includes('Give hints only'), true);
  assert.equal(practice.includes('explained fully'), true);
  assert.equal(core.TOOLS.map(tool => tool.function.name).join(','), 'report_question,get_learner_context');
});

test('a report is one per question, rate limited, undoable, and rejects personal data', () => {
  const good = core.validateReport({
    question_id: 'cs-intro-r1-q1',
    version: 3,
    category: 'wording',
    reason: 'The prompt never defines the symbol.'
  }, 'cs-intro-r1-q1');
  assert.equal(good.ok, true);
  assert.equal(good.report.flagReason, 'unclear');
  assert.equal(core.flagComment(good.report), 'Wording: The prompt never defines the symbol.');
  assert.equal(core.validateReport({ question_id: 'other-q', category: 'wording', reason: 'no' }, 'cs-intro-r1-q1').error, 'question');
  assert.equal(core.validateReport({ question_id: 'cs-intro-r1-q1', category: 'wording', reason: 'see ada@example.com' }, 'cs-intro-r1-q1').error, 'personal');
  assert.equal(core.validateReport({ question_id: 'cs-intro-r1-q1', category: 'wording', reason: 'x', transcript: 'secret' }, 'cs-intro-r1-q1').error, 'personal');
  let state = core.emptyReportState();
  let first = core.applyReport(state, good.report);
  state = first.state;
  const again = core.applyReport(state, Object.assign({}, good.report, { reason: 'Still ambiguous.' }));
  assert.equal(again.updated, true);
  assert.equal(again.state.count, 2);
  state = again.state;
  for (let i = state.count; i < 12; i++) {
    const next = core.applyReport(state, Object.assign({}, good.report, { questionId: 'q' + i, reason: 'Reason ' + i }));
    assert.equal(next.ok, true);
    state = next.state;
  }
  const blocked = core.applyReport(state, good.report);
  assert.equal(blocked.error, 'rate');
  const undone = core.undoReport(state, good.report.questionId);
  assert.equal(undone.ok, true);
  assert.equal(undone.state.count, 12);
  assert.equal(core.applyReport(undone.state, good.report).error, 'rate');
});

test('the pasted skill tells the agent to report on its own', () => {
  const template = fs.readFileSync(path.join(root, 'public', 'skilltree', 'tutor-skill.md'), 'utf8');
  assert.equal(template.includes('{{PROACTIVE_RULES}}'), true);
  assert.equal(template.includes('report_question'), true);
  const doc = core.skillDocument(template, {
    transport: 'http',
    apiBase: 'http://127.0.0.1:8787',
    token: 'abc123token',
    id: '11111111-1111-1111-1111-111111111111',
    expires: '2026-12-05T00:00:00.000Z'
  });
  assert.equal(doc.includes(core.PROACTIVE_RULES), true);
  assert.equal(doc.includes('{{PROACTIVE_RULES}}'), false);
  assert.equal(doc.includes('without waiting to be asked'), true);
  assert.equal(doc.includes('abc123token'), true);
  assert.equal(doc.includes('notifications/tutor/message'), true);
  assert.equal(doc.includes('wait=20000'), true);
  assert.equal(doc.includes('one student'), true);
  const rpc = core.skillDocument(template, {
    transport: 'rpc',
    apiBase: 'http://127.0.0.1',
    token: 'rpc-token',
    id: '22222222-2222-2222-2222-222222222222',
    expires: '2026-12-05T00:00:00.000Z',
    supabaseUrl: 'https://example.supabase.co',
    anonKey: 'anon-key'
  });
  assert.equal(rpc.includes('about every 2 seconds'), true);
  assert.equal(rpc.includes('tutor_agent_call'), true);
});

test('a session token is one student, expires, pushes, and long-polls', async () => {
  let clock = 1_000_000;
  const hub = createHub({ now: () => clock });
  const made = hub.createSession({ student_id: 'install:anon' });
  assert.equal(made.ok, true);
  const other = hub.status(made.id, 'not-the-token');
  assert.equal(other.error, 'unauthorized');
  const second = hub.createSession({ student_id: 'user:11111111-1111-1111-1111-111111111111' });
  assert.equal(hub.postStudent(second.id, made.token, core.envelope(snapshot('practice'), 'nope', [])).error, 'unauthorized');
  assert.equal(hub.status(made.id, made.token).connected, false);
  const notes = [];
  const sub = hub.subscribe(made.id, made.token, note => notes.push(note));
  assert.equal(hub.status(made.id, made.token).connected, true);
  const packed = core.envelope(snapshot('practice'), 'why is the bias 2?', ['bias point']);
  const posted = hub.postStudent(made.id, made.token, packed);
  assert.equal(posted.ok, true);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].method, 'notifications/tutor/message');
  assert.equal(notes[0].params.body.context.question.id, 'cs-intro-r1-q1');
  assert.equal(notes[0].params.body.context.hintOnly, false);
  const personal = hub.postStudent(made.id, made.token, {
    studentText: 'hi',
    context: { user_id: 'secret', question: { id: 'cs-intro-r1-q1' } }
  });
  assert.equal(personal.error, 'personal');
  const waiting = hub.pollMessages(made.id, made.token, 0, 500);
  const got = await waiting;
  assert.equal(got.messages.length, 1);
  assert.equal(got.messages[0].body.studentText, 'why is the bias 2?');
  const empty = await hub.pollMessages(made.id, made.token, got.cursor, 0);
  assert.equal(empty.messages.length, 0);
  const slow = hub.pollMessages(made.id, made.token, got.cursor, 2000);
  const started = Date.now();
  setTimeout(() => hub.postStudent(made.id, made.token, packed), 30);
  const woke = await slow;
  assert.equal(woke.messages.length, 1);
  assert.ok(Date.now() - started < 1500);
  assert.equal(hub.reply(made.id, made.token, 'Look at the definition.').ok, true);
  const client = await hub.pollClient(made.id, made.token, 0, 0);
  assert.equal(client.events[0].type, 'reply');
  assert.equal(client.events[0].text, 'Look at the definition.');
  const filed = hub.report(made.id, made.token, {
    question_id: 'cs-intro-r1-q1',
    version: 3,
    category: 'diagram',
    reason: 'The figure shows the wrong node.'
  });
  assert.equal(filed.ok, true);
  assert.equal(filed.report.flagReason, 'figure');
  const afterReport = await hub.pollClient(made.id, made.token, client.cursor, 0);
  const reportEvent = afterReport.events.find(event => event.type === 'report');
  assert.equal(reportEvent.skillId, 'cs-intro');
  hub.postStudent(made.id, made.token, packed);
  const queued = hub.subscribe(made.id, made.token, () => {});
  assert.equal(queued.pending.length, 1);
  assert.equal(queued.pending[0].body.context.question.id, 'cs-intro-r1-q1');
  queued.close();
  clock += 40000;
  assert.equal(hub.touch(made.id, made.token).ok, true);
  assert.equal(hub.status(made.id, made.token).connected, true);
  clock += 50000;
  assert.equal(hub.status(made.id, made.token).connected, false);
  const updated = hub.report(made.id, made.token, {
    question_id: 'cs-intro-r1-q1',
    category: 'diagram',
    reason: 'The figure shows the wrong node.'
  });
  assert.equal(updated.updated, true);
  assert.equal(hub.report(made.id, made.token, {
    question_id: 'somewhere-else',
    category: 'other',
    reason: 'not this question'
  }).error, 'question');
  const deep = hub.context(made.id, made.token);
  assert.equal(deep.context.question.id, 'cs-intro-r1-q1');
  const listed = await hub.mcp(made.id, made.token, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.deepEqual(listed.result.tools.map(tool => tool.name), ['receive_message', 'send_reply', 'report_question', 'get_learner_context']);
  assert.equal(listed.result.tools[2].description, core.PROACTIVE_RULES);
  const called = await hub.mcp(made.id, made.token, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'send_reply', arguments: { text: 'From MCP.' } }
  });
  assert.equal(called.result.content[0].text, 'sent');
  sub.close();
  clock += 24 * 60 * 60 * 1000 + 1;
  assert.equal(hub.status(made.id, made.token).error, 'expired');
  assert.equal(hub.postStudent(made.id, made.token, packed).error, 'expired');
});

test('the HTTP API streams a notification and rejects the wrong token', async () => {
  const hub = createHub();
  const server = createTutorServer(hub);
  const port = await listen(server);
  try {
    const created = await request(port, 'POST', '/api/agent/session', { student_id: 'install:anon' });
    assert.equal(created.status, 200);
    const id = created.json.id;
    const token = created.json.token;
    const denied = await request(port, 'GET', '/api/agent/session/' + id, null, 'wrong-token');
    assert.equal(denied.status, 401);
      const events = await new Promise((resolve, reject) => {
        let posted = false;
        const req = http.get({
          hostname: '127.0.0.1',
          port: port,
          path: '/api/agent/session/' + id + '/events',
          headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' }
        }, res => {
          let buf = '';
          res.on('data', chunk => {
            buf += chunk.toString('utf8');
            if (!posted && buf.includes(': ok')) {
              posted = true;
              request(port, 'POST', '/api/agent/session/' + id + '/messages', core.envelope(snapshot('review'), 'explain it', []), token).catch(reject);
            }
            if (buf.includes('notifications/tutor/message')) {
              res.destroy();
              resolve(buf);
            }
          });
        });
        req.on('error', err => {
          if (err.code !== 'ECONNRESET') reject(err);
        });
      });
    assert.equal(events.includes('notifications/tutor/message'), true);
    await request(port, 'POST', '/api/agent/session/' + id + '/messages', core.envelope(snapshot('practice'), 'already waiting', []), token);
    const replay = await new Promise((resolve, reject) => {
      const req = http.get({
        hostname: '127.0.0.1',
        port: port,
        path: '/api/agent/session/' + id + '/events',
        headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' }
      }, res => {
        let buf = '';
        res.on('data', chunk => {
          buf += chunk.toString('utf8');
          if (buf.includes('already waiting')) {
            res.destroy();
            resolve(buf);
          }
        });
      });
      req.on('error', err => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
    });
    assert.equal(replay.includes('already waiting'), true);
    const acked = await request(port, 'POST', '/api/agent/session/' + id + '/ack', { cursor: 1 }, token);
    assert.equal(acked.json.ok, true);
    const names = toolList().map(tool => tool.name);
    assert.deepEqual(names, ['receive_message', 'send_reply', 'report_question', 'get_learner_context']);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('the tutor migration is present and does not edit question content', () => {
  const sql = fs.readFileSync(path.join(root, 'skilltree', 'supabase', 'migrations', '20261204120000_tutor_session.sql'), 'utf8');
  assert.equal(sql.includes('tutor_agent_call'), true);
  assert.equal(sql.includes('tutor_flag_revise'), true);
  assert.equal(sql.includes('install_id = sess.install_id'), true);
  assert.equal(sql.includes('tutor_session_id = sess.id'), true);
  assert.equal(sql.includes('if owned is distinct from sess.id then'), true);
  const reviseSql = sql.slice(sql.indexOf('function public.tutor_flag_revise'), sql.indexOf('function public.tutor_agent_call'));
  assert.equal(reviseSql.includes('last_context'), false);
  assert.equal(reviseSql.includes('sess.reports ? question'), true);
  const undoSql = sql.slice(sql.indexOf("if op = 'undo'"), sql.indexOf("if op = 'context'"));
  const undoDelete = undoSql.indexOf('delete from public.analytics_flags');
  const undoDrop = undoSql.indexOf('reports = reports - qid');
  assert.equal(undoDelete >= 0 && undoDelete < undoDrop, true);
  assert.equal(undoSql.includes('tutor_session_id = sess.id'), true);
  assert.equal(sql.includes('tutor_session_id is null or tutor_session_id = sess.id'), false);
  const flagUpdate = sql.slice(sql.indexOf('update public.analytics_flags'));
  assert.equal(flagUpdate.slice(0, flagUpdate.indexOf('where')).includes('tutor_session_id'), false);
  assert.equal(sql.includes("set_config('skillgrove.tutor_session'"), true);
  assert.equal(sql.includes('new.tutor_session_id := null'), true);
  assert.equal(sql.includes('owner_id = auth.uid()'), true);
  assert.equal(sql.includes('token_hash = encode(digest(token, \'sha256\'), \'hex\')'), true);
  assert.equal(sql.includes('coalesce(tutor_flag_revise.question_version, analytics_flags.question_version)'), true);
  assert.equal(sql.includes("'deleted', touched"), true);
  assert.equal(sql.includes('revoke update, delete on table public.analytics_flags'), true);
  assert.equal(sql.includes('drop policy if exists analytics_flags_update'), true);
  assert.equal(sql.includes('drop policy if exists analytics_flags_delete'), true);
  assert.equal(sql.includes('create policy analytics_flags_update'), false);
  assert.equal(/grant update/i.test(sql), false);
  assert.equal(/grant delete/i.test(sql), false);
  assert.equal(sql.includes('question_version'), true);
  assert.equal(sql.includes('report_count >= 12'), true);
  assert.equal(/update\s+[\w.]*explainers/i.test(sql), false);
  assert.equal(/update\s+[\w.]*questions/i.test(sql), false);
  assert.equal(sql.includes('Do not run it from the app'), true);
});

test('a late report keeps reports that arrived while it was saving', () => {
  const first = core.applyReport(core.emptyReportState(), { questionId: 'a', reason: 'one' });
  const during = core.applyReport(first.state, { questionId: 'c', reason: 'three' });
  const merged = core.mergeReport(during.state, { questionId: 'b', reason: 'two' });
  assert.equal(merged.byQuestion.a.reason, 'one');
  assert.equal(merged.byQuestion.b.reason, 'two');
  assert.equal(merged.byQuestion.c.reason, 'three');
  assert.equal(merged.count, 3);
  const again = core.mergeReport(merged, { questionId: 'b', reason: 'two revised' });
  assert.equal(again.byQuestion.c.reason, 'three');
  assert.equal(again.byQuestion.b.reason, 'two revised');
  assert.equal(again.count, 3);
});

test('a reply is a child of the selected node, or the latest node on the branch', () => {
  let tree = core.emptyDiscussion();
  const first = core.discussionAdd(tree, { role: 'student', text: 'Why is the bias 2?', parentId: null });
  tree = first.tree;
  const reply = core.discussionAdd(tree, { role: 'tutor', text: 'Start from the bias point.', parentId: first.node.id });
  tree = reply.tree;
  assert.equal(reply.node.parentId, first.node.id);
  assert.equal(tree.selectedId, reply.node.id);

  const back = core.discussionSelect(tree, first.node.id);
  const branch = core.discussionAdd(back, { role: 'student', text: 'What about the load line?' });
  assert.equal(branch.node.parentId, first.node.id);
  const branchReply = core.discussionAdd(branch.tree, { role: 'tutor', text: 'The load line is the resistor.', parentId: branch.node.id });
  const path = core.discussionPath(branchReply.tree, branchReply.node.id).map(node => node.text);
  assert.equal(path.join(' | '), 'Why is the bias 2? | What about the load line? | The load line is the resistor.');
  assert.equal(path.includes('Start from the bias point.'), false);

  const cleared = core.discussionSelect(branchReply.tree, branchReply.node.id);
  assert.equal(cleared.selectedId, null);
  assert.equal(cleared.branchTipId, branchReply.node.id);
  const continued = core.discussionAdd(cleared, { role: 'student', text: 'And the intercept?' });
  assert.equal(continued.node.parentId, branchReply.node.id);

  const mid = core.discussionSelect(continued.tree, first.node.id);
  const off = core.discussionSelect(mid, first.node.id);
  assert.equal(off.selectedId, null);
  assert.equal(off.branchTipId, continued.node.id);
  assert.equal(core.discussionAdd(off, { role: 'tutor', text: 'Later.' }).node.parentId, continued.node.id);

  const long = [];
  let chain = core.emptyDiscussion();
  let parent = null;
  for (let i = 0; i < 12; i++) {
    const added = core.discussionAdd(chain, { role: i % 2 ? 'tutor' : 'student', text: 'turn ' + i, parentId: parent });
    chain = added.tree;
    parent = added.node.id;
    long.push(added.node.id);
  }
  const recent = core.discussionPath(chain, parent, core.DISCUSSION_PATH_LIMIT);
  assert.equal(recent.length, 8);
  assert.equal(recent[recent.length - 1].text, 'turn 11');
  assert.equal(recent[0].text, 'turn 4');
  assert.equal(core.discussionPath(chain, parent).some(node => node.text === 'turn 0'), true);

  const layout = core.discussionLayout(branchReply.tree);
  const byId = Object.fromEntries(layout.nodes.map(node => [node.id, node]));
  assert.equal(byId[first.node.id].role, 'student');
  assert.equal(byId[first.node.id].leaf, false);
  assert.equal(byId[reply.node.id].role, 'tutor');
  assert.equal(byId[reply.node.id].leaf, true);
  assert.ok(byId[branch.node.id].y > byId[first.node.id].y);
  assert.ok(byId[reply.node.id].x !== byId[branch.node.id].x);
  assert.equal(layout.edges.length, 3);
  const stored = core.discussionNormalize(JSON.parse(JSON.stringify(branchReply.tree)));
  assert.equal(stored.nodes.length, 4);
  assert.equal(stored.selectedId, branchReply.node.id);
  assert.equal(stored.nodes.some(node => node.raw), false);
});

test('a tutor reply keeps its line breaks', () => {
  const added = core.discussionAdd(core.emptyDiscussion(), {
    role: 'tutor',
    text: 'First line.\r\n\r\nSecond line.',
    parentId: null
  });
  assert.equal(added.node.text, 'First line.\n\nSecond line.');
  const updated = core.discussionUpdate(added.tree, added.node.id, 'One\nTwo');
  assert.equal(updated.nodes[0].text, 'One\nTwo');
  const stored = core.discussionNormalize(JSON.parse(JSON.stringify(updated)));
  assert.equal(stored.nodes[0].text, 'One\nTwo');
});
