/* Tutor session HTTP API. Bind to 0.0.0.0 and $PORT when this process is the server.
   The static site does not run this file. Tests and a later host do.
   Sessions stay in memory. The Supabase migration is the durable mailbox. */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHub } from './hub.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept',
  'Access-Control-Max-Age': '600'
};

function bearer(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('too_large'), { code: 'too_large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(Object.assign(new Error('invalid'), { code: 'invalid' }));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, extra) {
  const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS, extra || {});
  res.writeHead(status, headers);
  res.end(body == null ? '' : JSON.stringify(body));
}

function statusFor(result) {
  if (!result || result.ok) return 200;
  if (result.error === 'unauthorized' || result.error === 'expired') return 401;
  if (result.error === 'rate') return 429;
  if (result.error === 'too_large') return 413;
  return 400;
}

export function createTutorServer(hub) {
  const sessions = hub || createHub();
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      send(res, 204, null);
      return;
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] !== 'api' || parts[1] !== 'agent' || parts[2] !== 'session') {
      send(res, 404, { ok: false, error: 'not_found' });
      return;
    }
    try {
      if (req.method === 'POST' && parts.length === 3) {
        const body = await readBody(req, 4000);
        const created = sessions.createSession(body);
        send(res, statusFor(created), created);
        return;
      }
      const id = parts[3] || '';
      const token = bearer(req);
      const action = parts[4] || '';
      if (!id) {
        send(res, 404, { ok: false, error: 'not_found' });
        return;
      }
      if (req.method === 'GET' && !action) {
        const current = sessions.status(id, token);
        send(res, statusFor(current), current);
        return;
      }
      if (req.method === 'POST' && action === 'messages') {
        const body = await readBody(req, 20000);
        const posted = sessions.postStudent(id, token, body);
        send(res, statusFor(posted), posted);
        return;
      }
      if (req.method === 'GET' && action === 'messages') {
        const polled = await sessions.pollMessages(id, token, url.searchParams.get('cursor'), url.searchParams.get('wait'));
        send(res, statusFor(polled), polled);
        return;
      }
      if (req.method === 'POST' && action === 'ack') {
        const body = await readBody(req, 2000);
        const acked = sessions.ack(id, token, body.cursor);
        send(res, statusFor(acked), acked);
        return;
      }
      if (req.method === 'POST' && action === 'reply') {
        const body = await readBody(req, 8000);
        const sent = sessions.reply(id, token, body.text);
        send(res, statusFor(sent), sent);
        return;
      }
      if (req.method === 'POST' && action === 'bind') {
        const body = await readBody(req, 20000);
        const bound = sessions.bind(id, token, body.context);
        send(res, statusFor(bound), bound);
        return;
      }
      if (req.method === 'POST' && action === 'report') {
        const body = await readBody(req, 4000);
        const filed = sessions.report(id, token, body);
        send(res, statusFor(filed), filed);
        return;
      }
      if (req.method === 'POST' && action === 'undo') {
        const body = await readBody(req, 2000);
        const undone = sessions.undo(id, token, body.question_id || body.questionId);
        send(res, statusFor(undone), undone);
        return;
      }
      if (req.method === 'GET' && action === 'context') {
        const got = sessions.context(id, token);
        send(res, statusFor(got), got);
        return;
      }
      if (req.method === 'GET' && action === 'client') {
        const polled = await sessions.pollClient(id, token, url.searchParams.get('cursor'), url.searchParams.get('wait'));
        send(res, statusFor(polled), polled);
        return;
      }
      if (req.method === 'POST' && action === 'mcp') {
        const body = await readBody(req, 8000);
        const found = sessions.status(id, token);
        if (!found.ok) {
          send(res, statusFor(found), found);
          return;
        }
        const result = await sessions.mcp(id, token, body);
        send(res, 200, result);
        return;
      }
      if (req.method === 'GET' && action === 'events') {
        const sub = sessions.subscribe(id, token, note => {
          res.write('event: message\ndata: ' + JSON.stringify(note) + '\n\n');
        });
        if (!sub.ok) {
          send(res, statusFor(sub), sub);
          return;
        }
        res.writeHead(200, Object.assign({
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        }, CORS));
        res.write(': ok\n\n');
        (sub.pending || []).forEach(message => {
          const note = { jsonrpc: '2.0', method: 'notifications/tutor/message', params: message };
          res.write('event: message\ndata: ' + JSON.stringify(note) + '\n\n');
        });
        const beat = setInterval(() => {
          sessions.touch(id, token);
          res.write(': ping\n\n');
        }, 15000);
        req.on('close', () => {
          clearInterval(beat);
          sub.close();
        });
        return;
      }
      send(res, 404, { ok: false, error: 'not_found' });
    } catch (err) {
      const code = err && err.code === 'too_large' ? 413 : 400;
      send(res, code, { ok: false, error: err && err.code ? err.code : 'invalid' });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(process.env.PORT) || 8787;
  const server = createTutorServer(createHub());
  server.listen(port, '0.0.0.0', () => {
    process.stdout.write('tutor session API on 0.0.0.0:' + port + '\n');
  });
}
