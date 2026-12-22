/**
 * Per-test timeout in harness.test: a hung test fails under its own name,
 * and a second call still runs.
 *
 *   node public/skilltree/tests/test-harness-timeout.js
 */
'use strict';

process.env.SKILLTREE_TEST_TIMEOUT_MS = '80';

const harness = require('./harness');

(async () => {
  await harness.ctx.test('hung sample timeout', () => new Promise(() => {}));
  await harness.ctx.test('fast sample after timeout', async () => {});
  await harness.ctx.test('hung sample timeout again', () => new Promise(() => {}));

  const rows = harness.ctx.results;
  const hung = rows.filter((row) => row[1].indexOf('hung sample timeout') === 0);
  const fast = rows.find((row) => row[1] === 'fast sample after timeout');
  if (hung.length !== 2) {
    throw new Error('expected two hung failures, got ' + JSON.stringify(rows));
  }
  for (const row of hung) {
    if (row[0] !== 'FAIL' || row[1].indexOf('timed out after 80 ms') === -1) {
      throw new Error('hung test did not name itself: ' + row[1]);
    }
  }
  if (!fast || fast[0] !== 'PASS') {
    throw new Error('second call after timeout did not run: ' + JSON.stringify(rows));
  }
  console.log('ok harness timeout names the hung test and a second call still runs');
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
