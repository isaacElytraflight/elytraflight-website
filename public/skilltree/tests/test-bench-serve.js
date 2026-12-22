/**
 * Bench server helper: ephemeral bind, no collision with a listener on 5000,
 * and SKILLTREE_URL reuse. Does not launch Chrome.
 *
 *   node public/skilltree/tests/test-bench-serve.js
 */
'use strict';

const http = require('http');
const assert = require('assert');
const benchServe = require('./bench-serve');

function listen(port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('held');
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
  });
}

(async () => {
  let holder = null;
  let startedHolder = false;
  let bench = null;
  try {
    try {
      holder = await listen(5000);
      startedHolder = true;
    } catch (err) {
      // ui_test.sh --serve may already hold 5000. Reuse that listener and
      // leave it running; the bench must still bind an ephemeral port.
      if (!err || err.code !== 'EADDRINUSE') throw err;
      assert.strictEqual(await benchServe.urlReachable('http://127.0.0.1:5000/'), true, 'existing 5000 holder answers');
    }
    const first = await benchServe.ensureBenchServer();
    bench = first;
    assert.ok(first.port > 0, 'ephemeral port assigned');
    assert.notStrictEqual(first.port, 5000, 'bench must not bind 5000 by default');
    assert.strictEqual(await benchServe.urlReachable(first.url), true, 'ephemeral tree answers');
    assert.strictEqual(await benchServe.urlReachable('http://127.0.0.1:5000/'), true, 'port 5000 holder stays up');

    first.stop();
    bench = null;
    assert.strictEqual(await benchServe.urlReachable('http://127.0.0.1:5000/'), true, 'stopping the bench leaves 5000 alone');

    process.env.SKILLTREE_URL = 'http://127.0.0.1:5000/';
    const reused = await benchServe.ensureBenchServer();
    assert.strictEqual(reused.url, 'http://127.0.0.1:5000/', 'SKILLTREE_URL is reused');
    reused.stop();
    assert.strictEqual(await benchServe.urlReachable('http://127.0.0.1:5000/'), true, 'reuse stop does not close the holder');
    delete process.env.SKILLTREE_URL;

    const second = await benchServe.ensureBenchServer();
    bench = second;
    assert.notStrictEqual(second.port, 5000, 'second call still avoids 5000');
    second.stop();
    bench = null;

    console.log('ok bench-serve ephemeral port, 5000 coexistence, URL reuse, second call');
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  } finally {
    delete process.env.SKILLTREE_URL;
    if (bench) bench.stop();
    if (startedHolder) await close(holder);
  }
})();
