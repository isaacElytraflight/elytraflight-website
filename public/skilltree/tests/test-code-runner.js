/**
 * Node unit tests for the language-runner registry.
 * Run from the repo root: node public/skilltree/tests/test-code-runner.js
 */
const assert = require('assert');
const api = require('../skilltree-code-runner.js');

async function check(name, fn) {
  await fn();
  console.log('ok', name);
}

(async () => {
  await check('python is registered by default', () => {
    assert.deepStrictEqual(api.listRunners(), ['python']);
    assert.ok(api.getRunner('python'));
    assert.strictEqual(api.getRunner('PYTHON').label, 'Python');
  });

  await check('registerRunner adds and replaces an adapter', () => {
    const mock = { label: 'Mock', run: async () => ({ ok: true, tests: [] }) };
    api.registerRunner('python', mock);
    assert.strictEqual(api.getRunner('python'), mock);
    api.registerRunner('python', {
      language: 'python',
      label: 'Python',
      run: async () => ({ ok: false, tests: [] })
    });
  });

  await check('unknown language returns a failed result, not a rejection', async () => {
    const result = await api.runQuestion({ language: 'cobol', tests: [] }, 'x');
    assert.strictEqual(result.ok, false);
    assert.match(result.error, /cobol/);
  });

  await check('clampTimeout defaults and bounds', () => {
    assert.strictEqual(api.clampTimeout(undefined), 5000);
    assert.strictEqual(api.clampTimeout(50), 100);
    assert.strictEqual(api.clampTimeout(90000), 30000);
    assert.strictEqual(api.clampTimeout(1200), 1200);
  });

  await check('dispose is safe before any worker exists', () => {
    api.dispose();
    api.dispose();
    assert.strictEqual(api.stats().liveWorker, false);
  });

  console.log('all code-runner registry checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
