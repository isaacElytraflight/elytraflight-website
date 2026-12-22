/**
 * Static server helper for the Skill Tree bench scripts.
 *
 * By default the helper binds 127.0.0.1 on an ephemeral port, so a bench
 * never inspects, kills, or starts a server on port 5000. Set SKILLTREE_URL
 * to reuse an already-running tree. Set SKILLTREE_PORT to bind or reuse
 * that port only. Profile URLs rewrite to the skill tree shell, matching
 * public/serve.json.
 *
 * ensureBenchServer() returns { url, port, stop }. stop() closes only a
 * server this helper started.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', '..');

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

/**
 * Start the rewrite server on `port`. Port 0 asks the OS for an ephemeral
 * port. Returns the listening http.Server.
 */
function startRewriteServer(port) {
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
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function pageUrlFor(port) {
  return 'http://127.0.0.1:' + port + '/skilltree/';
}

/**
 * Resolve the page URL a bench should load.
 * Reuses SKILLTREE_URL when that page answers. Otherwise binds
 * SKILLTREE_PORT when set, or an ephemeral port. Never touches port 5000
 * unless the caller asked for that port.
 */
async function ensureBenchServer() {
  if (process.env.SKILLTREE_URL) {
    const url = process.env.SKILLTREE_URL;
    if (await urlReachable(url)) {
      return { url: url, port: null, stop: function () {} };
    }
    throw new Error('bench-serve: SKILLTREE_URL is set but not reachable: ' + url);
  }

  const requested = process.env.SKILLTREE_PORT ? Number(process.env.SKILLTREE_PORT) : 0;
  if (process.env.SKILLTREE_PORT && !(requested > 0)) {
    throw new Error('bench-serve: SKILLTREE_PORT must be a positive port');
  }

  if (requested > 0) {
    const existing = pageUrlFor(requested);
    if (await urlReachable(existing)) {
      return { url: existing, port: requested, stop: function () {} };
    }
  }

  const server = await startRewriteServer(requested);
  const port = server.address().port;
  const url = pageUrlFor(port);
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await urlReachable(url)) {
      return {
        url: url,
        port: port,
        stop: function () {
          try { server.close(); } catch (e) { /* already gone */ }
        }
      };
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  try { server.close(); } catch (e) { /* already gone */ }
  throw new Error('bench-serve: static server did not come up on :' + port);
}

function medianOnly() {
  return process.argv.indexOf('--median') !== -1;
}

module.exports = {
  ensureBenchServer: ensureBenchServer,
  startRewriteServer: startRewriteServer,
  urlReachable: urlReachable,
  medianOnly: medianOnly,
  pageUrlFor: pageUrlFor
};
