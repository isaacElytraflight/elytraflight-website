/* Small MCP tutor tool. It speaks MCP on stdin/stdout and the session API over HTTP.
   Push: it keeps the events stream open and receive_message returns the notification.
   Fallback: receive_message long-polls GET /messages when the stream is down.
   Run: node skilltree/tutor/mcp-stdio.mjs --transport http --base https://host --session ID --token TOKEN */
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

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    out[key.slice(2)] = argv[i + 1];
    i += 1;
  }
  return out;
}

function frame(message) {
  const json = JSON.stringify(message);
  return 'Content-Length: ' + Buffer.byteLength(json) + '\r\n\r\n' + json;
}

export function toolList() {
  return [
    { name: 'receive_message', description: 'Wait for the student message. Push notifications fill this immediately. Otherwise it long-polls.', inputSchema: { type: 'object', properties: { cursor: { type: 'integer' } } } },
    { name: 'send_reply', description: 'Send the tutor reply.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
    { name: 'report_question', description: core.PROACTIVE_RULES, inputSchema: { type: 'object', properties: { question_id: { type: 'string' }, version: { type: 'integer' }, category: { type: 'string' }, reason: { type: 'string' } }, required: ['question_id', 'category', 'reason'] } },
    { name: 'get_learner_context', description: 'Optional deep dive. Every student message already includes the short context.', inputSchema: { type: 'object', properties: {} } }
  ];
}

function rpcResult(id, value) {
  return { jsonrpc: '2.0', id: id, result: value };
}

function rpcError(id, message) {
  return { jsonrpc: '2.0', id: id, error: { code: -32001, message: message } };
}

export function createClient(options) {
  const base = String(options.base || '').replace(/\/$/, '');
  const root = base + '/api/agent/session/' + options.session;
  const token = options.token;
  const pushed = [];
  let cursor = 0;
  let streamOn = false;

  async function call(url, opts) {
    const res = await fetch(url, Object.assign({
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream'
      }
    }, opts || {}));
    const type = res.headers.get('content-type') || '';
    if (!type.includes('json')) throw new Error('not_json');
    return res.json();
  }

  async function openStream() {
    try {
      const res = await fetch(root + '/events', { headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' } });
      if (!res.ok || !res.body) return;
      streamOn = true;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        buf += decoder.decode(step.value, { stream: true });
        let split = buf.indexOf('\n\n');
        while (split >= 0) {
          const block = buf.slice(0, split);
          buf = buf.slice(split + 2);
          const data = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
          if (data) {
            try {
              const note = JSON.parse(data);
              if (note.method === 'notifications/tutor/message' && note.params) pushed.push(note.params);
            } catch (e) { /* ignore a partial event */ }
          }
          split = buf.indexOf('\n\n');
        }
      }
    } catch (e) {
      streamOn = false;
    } finally {
      streamOn = false;
    }
  }

  async function receive(waitCursor) {
    const started = Date.now();
    while (Date.now() - started < 20000) {
      if (pushed.length) {
        const message = pushed.shift();
        cursor = message.n || cursor;
        await call(root + '/ack', { method: 'POST', body: JSON.stringify({ cursor: cursor }) }).catch(() => {});
        return { ok: true, messages: [message], cursor: cursor, via: 'push' };
      }
      if (!streamOn) {
        const polled = await call(root + '/messages?cursor=' + encodeURIComponent(waitCursor || cursor) + '&wait=20000');
        if (polled && polled.ok) {
          cursor = polled.cursor || cursor;
          return Object.assign({ via: 'long-poll' }, polled);
        }
      }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    return { ok: true, messages: [], cursor: cursor, via: streamOn ? 'push' : 'long-poll' };
  }

  async function handle(message) {
    if (!message || message.jsonrpc !== '2.0') return rpcError(message && message.id, 'invalid');
    if (message.method === 'initialize') {
      return rpcResult(message.id, { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'skilltree-tutor', version: '1' } });
    }
    if (message.method === 'notifications/initialized') return null;
    if (message.method === 'tools/list') return rpcResult(message.id, { tools: toolList() });
    if (message.method !== 'tools/call') return rpcError(message.id, 'method');
    const name = message.params && message.params.name;
    const toolArgs = (message.params && message.params.arguments) || {};
    if (name === 'receive_message') {
      const got = await receive(toolArgs.cursor);
      return rpcResult(message.id, { content: [{ type: 'text', text: JSON.stringify(got) }] });
    }
    if (name === 'send_reply') {
      const sent = await call(root + '/reply', { method: 'POST', body: JSON.stringify({ text: toolArgs.text || '' }) });
      if (!sent.ok) return rpcError(message.id, sent.error || 'reply');
      return rpcResult(message.id, { content: [{ type: 'text', text: 'sent' }] });
    }
    if (name === 'report_question') {
      const filed = await call(root + '/report', { method: 'POST', body: JSON.stringify(toolArgs) });
      if (!filed.ok) return rpcError(message.id, filed.error || 'report');
      return rpcResult(message.id, { content: [{ type: 'text', text: JSON.stringify(filed) }] });
    }
    if (name === 'get_learner_context') {
      const got = await call(root + '/context');
      if (!got.ok) return rpcError(message.id, got.error || 'context');
      return rpcResult(message.id, { content: [{ type: 'text', text: JSON.stringify(got.context) }] });
    }
    return rpcError(message.id, 'tool');
  }

  openStream();
  return { handle: handle, root: root };
}

function readStdio(onMessage) {
  let buf = Buffer.alloc(0);
  process.stdin.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (true) {
      const headerEnd = buf.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = buf.slice(0, headerEnd).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        buf = buf.slice(headerEnd + 4);
        continue;
      }
      const len = Number(match[1]);
      const start = headerEnd + 4;
      if (buf.length < start + len) return;
      const body = buf.slice(start, start + len).toString('utf8');
      buf = buf.slice(start + len);
      onMessage(JSON.parse(body));
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const flags = args(process.argv.slice(2));
  const client = createClient({ base: flags.base, session: flags.session, token: flags.token });
  readStdio(message => {
    client.handle(message).then(response => {
      if (response) process.stdout.write(frame(response));
    }).catch(err => {
      process.stdout.write(frame(rpcError(message && message.id, err.message || 'error')));
    });
  });
}
