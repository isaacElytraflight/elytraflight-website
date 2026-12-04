/* In-memory tutor session mailbox.
   One token, one session, one student, expired after 24 hours.
   Pending messages are a queue, not a transcript. They are deleted when delivered. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const core = loadCore();

function loadCore() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.join(here, '..', '..', 'public', 'skilltree', 'tutor-core.js');
  const context = { console };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return context.SkillgroveTutorCore;
}

function hexToken() {
  return crypto.randomBytes(32).toString('hex');
}

function sameToken(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function createHub(opts) {
  const options = opts || {};
  const now = options.now || (() => Date.now());
  const sessions = new Map();
  const expired = new Map();
  const creates = [];

  function sweepCreates(studentId) {
    const cutoff = now() - 60 * 60 * 1000;
    for (let i = creates.length - 1; i >= 0; i--) {
      if (creates[i].t < cutoff) creates.splice(i, 1);
    }
    return creates.filter(row => row.studentId === studentId).length;
  }

  function drop(session) {
    sessions.delete(session.id);
    session.waiters.splice(0).forEach(wake => wake());
    session.clientWaiters.splice(0).forEach(wake => wake());
    session.listeners.length = 0;
  }

  function live(id, token) {
    const session = sessions.get(id);
    if (!session) {
      const old = expired.get(id);
      if (old && sameToken(old, token)) return { error: 'expired' };
      return { error: 'unauthorized' };
    }
    if (!sameToken(session.token, token)) return { error: 'unauthorized' };
    if (now() >= session.expiresAt) {
      expired.set(id, session.token);
      if (expired.size > 200) expired.delete(expired.keys().next().value);
      drop(session);
      return { error: 'expired' };
    }
    return { session };
  }

  function seeAgent(session) {
    session.agentSeenAt = now();
  }

  function pushClient(session, type, data) {
    session.clientSeq += 1;
    session.clientFeed.push(Object.assign({ n: session.clientSeq, type: type }, data));
    if (session.clientFeed.length > 30) session.clientFeed.splice(0, session.clientFeed.length - 30);
    session.clientWaiters.splice(0).forEach(wake => wake());
  }

  function currentQuestionId(session) {
    const question = session.lastContext && session.lastContext.question;
    return question && question.id ? question.id : null;
  }

  function createSession(body) {
    const studentId = body && body.student_id != null ? String(body.student_id) : '';
    if (!studentId || studentId.length > 80 || !/^[A-Za-z0-9_.:/-]+$/.test(studentId)) {
      return { ok: false, error: 'student' };
    }
    if (sweepCreates(studentId) >= 20) return { ok: false, error: 'rate' };
    creates.push({ studentId: studentId, t: now() });
    const id = crypto.randomUUID();
    const token = hexToken();
    const session = {
      id: id,
      token: token,
      studentId: studentId,
      expiresAt: now() + core.SESSION_MS,
      agentSeenAt: null,
      lastContext: null,
      reports: core.emptyReportState(),
      seq: 0,
      inbox: [],
      waiters: [],
      listeners: [],
      clientSeq: 0,
      clientFeed: [],
      clientWaiters: []
    };
    sessions.set(id, session);
    return {
      ok: true,
      id: id,
      token: token,
      expires_at: new Date(session.expiresAt).toISOString(),
      student_id: studentId
    };
  }

  function status(id, token) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    return {
      ok: true,
      connected: core.agentFresh(found.session.agentSeenAt, now()),
      expires_at: new Date(found.session.expiresAt).toISOString(),
      student_id: found.session.studentId
    };
  }

  function postStudent(id, token, envelope) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    const session = found.session;
    if (!envelope || typeof envelope !== 'object') return { ok: false, error: 'context' };
    const text = core.clip(envelope.studentText, 2000);
    const context = envelope.context;
    if (!context || typeof context !== 'object' || Array.isArray(context)) return { ok: false, error: 'context' };
    const personal = core.containsPersonalContext(context);
    if (personal.length) return { ok: false, error: 'personal' };
    const body = { studentText: text, context: context };
    if (JSON.stringify(body).length > 12000) return { ok: false, error: 'too_large' };
    const deep = envelope.deepContext && typeof envelope.deepContext === 'object' ? envelope.deepContext : context;
    if (core.containsPersonalContext(deep).length) return { ok: false, error: 'personal' };
    session.lastContext = JSON.stringify(deep).length > 16000 ? context : deep;
    session.seq += 1;
    const message = { n: session.seq, body: body };
    session.inbox.push(message);
    if (session.inbox.length > 20) session.inbox.splice(0, session.inbox.length - 20);
    session.waiters.splice(0).forEach(wake => wake());
    const note = { jsonrpc: '2.0', method: 'notifications/tutor/message', params: message };
    session.listeners.slice().forEach(listener => {
      try { listener(note); } catch (e) { /* one listener cannot block the others */ }
    });
    return { ok: true, n: message.n };
  }

  function takeInbox(session, cursor) {
    const fresh = session.inbox.filter(message => message.n > cursor);
    const ids = new Set(fresh.map(message => message.n));
    session.inbox = session.inbox.filter(message => !ids.has(message.n));
    const next = fresh.length ? fresh[fresh.length - 1].n : cursor;
    return { messages: fresh, cursor: next };
  }

  function pollMessages(id, token, cursor, waitMs) {
    const found = live(id, token);
    if (found.error) return Promise.resolve({ ok: false, error: found.error });
    const session = found.session;
    seeAgent(session);
    const after = Number(cursor) || 0;
    const ready = session.inbox.filter(message => message.n > after);
    const wait = Math.max(0, Math.min(25000, Number(waitMs) || 0));
    if (ready.length || wait === 0) {
      const taken = takeInbox(session, after);
      return Promise.resolve({ ok: true, messages: taken.messages, cursor: taken.cursor });
    }
    return new Promise(resolve => {
      let timer = null;
      const finish = () => {
        if (timer) clearTimeout(timer);
        session.waiters = session.waiters.filter(item => item !== finish);
        const again = live(id, token);
        if (again.error) {
          resolve({ ok: false, error: again.error });
          return;
        }
        seeAgent(again.session);
        const taken = takeInbox(again.session, after);
        resolve({ ok: true, messages: taken.messages, cursor: taken.cursor });
      };
      timer = setTimeout(finish, wait);
      session.waiters.push(finish);
    });
  }

  function ack(id, token, cursor) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    seeAgent(found.session);
    const after = Number(cursor) || 0;
    found.session.inbox = found.session.inbox.filter(message => message.n > after);
    return { ok: true };
  }

  function subscribe(id, token, listener) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    seeAgent(found.session);
    found.session.listeners.push(listener);
    const pending = found.session.inbox.slice();
    return {
      ok: true,
      pending: pending,
      close: () => {
        found.session.listeners = found.session.listeners.filter(item => item !== listener);
      }
    };
  }

  function touch(id, token) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    seeAgent(found.session);
    return { ok: true, connected: true };
  }

  function bind(id, token, context) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    if (!context || typeof context !== 'object' || Array.isArray(context)) return { ok: false, error: 'context' };
    if (core.containsPersonalContext(context).length) return { ok: false, error: 'personal' };
    const question = context.question && context.question.id;
    if (!question) return { ok: false, error: 'question' };
    found.session.lastContext = context;
    return { ok: true };
  }

  function reply(id, token, text) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    seeAgent(found.session);
    const message = core.clip(text, 4000);
    if (!message) return { ok: false, error: 'text' };
    pushClient(found.session, 'reply', { text: message });
    return { ok: true };
  }

  function report(id, token, input) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    const session = found.session;
    seeAgent(session);
    const qid = currentQuestionId(session);
    if (!qid) return { ok: false, error: 'context' };
    const validated = core.validateReport(input, qid);
    if (!validated.ok) return validated;
    const applied = core.applyReport(session.reports, validated.report);
    session.reports = applied.state;
    if (!applied.ok) return { ok: false, error: applied.error };
    const skillId = session.lastContext && session.lastContext.skill && session.lastContext.skill.id
      ? String(session.lastContext.skill.id) : '';
    pushClient(session, 'report', { report: applied.report, updated: applied.updated, skillId: skillId });
    return { ok: true, report: applied.report, updated: applied.updated };
  }

  function undo(id, token, questionId) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    const applied = core.undoReport(found.session.reports, questionId);
    found.session.reports = applied.state;
    if (!applied.ok) return { ok: false, error: applied.error };
    pushClient(found.session, 'undo', { questionId: String(questionId) });
    return { ok: true, report: applied.report };
  }

  function context(id, token) {
    const found = live(id, token);
    if (found.error) return { ok: false, error: found.error };
    seeAgent(found.session);
    if (!found.session.lastContext) return { ok: false, error: 'context' };
    return { ok: true, context: found.session.lastContext };
  }

  function takeClient(session, cursor) {
    const fresh = session.clientFeed.filter(event => event.n > cursor);
    const ids = new Set(fresh.map(event => event.n));
    session.clientFeed = session.clientFeed.filter(event => !ids.has(event.n));
    const next = fresh.length ? fresh[fresh.length - 1].n : cursor;
    return { events: fresh, cursor: next };
  }

  function pollClient(id, token, cursor, waitMs) {
    const found = live(id, token);
    if (found.error) return Promise.resolve({ ok: false, error: found.error });
    const session = found.session;
    const after = Number(cursor) || 0;
    const wait = Math.max(0, Math.min(25000, Number(waitMs) || 0));
    const ready = session.clientFeed.filter(event => event.n > after);
    const pack = (target) => {
      const taken = takeClient(target, after);
      return {
        ok: true,
        events: taken.events,
        cursor: taken.cursor,
        connected: core.agentFresh(target.agentSeenAt, now()),
        expires_at: new Date(target.expiresAt).toISOString()
      };
    };
    if (ready.length || wait === 0) return Promise.resolve(pack(session));
    return new Promise(resolve => {
      let timer = null;
      const finish = () => {
        if (timer) clearTimeout(timer);
        session.clientWaiters = session.clientWaiters.filter(item => item !== finish);
        const again = live(id, token);
        if (again.error) {
          resolve({ ok: false, error: again.error });
          return;
        }
        resolve(pack(again.session));
      };
      timer = setTimeout(finish, wait);
      session.clientWaiters.push(finish);
    });
  }

  async function mcp(id, token, rpc) {
    if (!rpc || rpc.jsonrpc !== '2.0' || !rpc.method) return { jsonrpc: '2.0', id: rpc && rpc.id, error: { code: -32600, message: 'invalid' } };
    if (rpc.method === 'tools/list') {
      const found = live(id, token);
      if (found.error) return { jsonrpc: '2.0', id: rpc.id, error: { code: -32001, message: found.error } };
      seeAgent(found.session);
      return {
        jsonrpc: '2.0',
        id: rpc.id,
        result: {
          tools: [
            { name: 'receive_message', description: 'Wait for the next student message. It already includes learner context. Uses a pushed notification when the events stream is open, and a long-poll otherwise.', inputSchema: { type: 'object', properties: { cursor: { type: 'integer' }, wait_ms: { type: 'integer' } } } },
            { name: 'send_reply', description: 'Send the tutor reply to the quiz panel.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
            { name: 'report_question', description: core.PROACTIVE_RULES, inputSchema: { type: 'object', properties: { question_id: { type: 'string' }, version: { type: 'integer' }, category: { type: 'string' }, reason: { type: 'string' } }, required: ['question_id', 'category', 'reason'] } },
            { name: 'get_learner_context', description: 'Optional deep dive. The student message already includes a short learner context.', inputSchema: { type: 'object', properties: {} } }
          ]
        }
      };
    }
    if (rpc.method !== 'tools/call') {
      return { jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message: 'method' } };
    }
    const name = rpc.params && rpc.params.name;
    const args = (rpc.params && rpc.params.arguments) || {};
    if (name === 'receive_message') {
      const polled = await pollMessages(id, token, args.cursor || 0, args.wait_ms == null ? 20000 : args.wait_ms);
      if (!polled.ok) return { jsonrpc: '2.0', id: rpc.id, error: { code: -32001, message: polled.error } };
      return { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: JSON.stringify(polled) }] } };
    }
    if (name === 'send_reply') {
      const sent = reply(id, token, args.text);
      if (!sent.ok) return { jsonrpc: '2.0', id: rpc.id, error: { code: -32001, message: sent.error } };
      return { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: 'sent' }] } };
    }
    if (name === 'report_question') {
      const filed = report(id, token, args);
      if (!filed.ok) return { jsonrpc: '2.0', id: rpc.id, error: { code: -32001, message: filed.error } };
      return { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: JSON.stringify({ ok: true, updated: filed.updated }) }] } };
    }
    if (name === 'get_learner_context') {
      const got = context(id, token);
      if (!got.ok) return { jsonrpc: '2.0', id: rpc.id, error: { code: -32001, message: got.error } };
      return { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: JSON.stringify(got.context) }] } };
    }
    return { jsonrpc: '2.0', id: rpc.id, error: { code: -32602, message: 'tool' } };
  }

  return {
    createSession: createSession,
    status: status,
    postStudent: postStudent,
    pollMessages: pollMessages,
    ack: ack,
    subscribe: subscribe,
    touch: touch,
    reply: reply,
    report: report,
    bind: bind,
    undo: undo,
    context: context,
    pollClient: pollClient,
    mcp: mcp
  };
}

export { core as tutorCore };
