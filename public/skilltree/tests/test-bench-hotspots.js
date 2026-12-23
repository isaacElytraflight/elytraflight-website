/**
 * Hot-spot bench coverage and time limit. Does not launch Chrome for the
 * coverage list. The time-limit case starts the bench with a 1 ms cap so
 * it must fail before a hung wait.
 *
 *   node public/skilltree/tests/test-bench-hotspots.js
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');

const BENCH = path.join(__dirname, 'bench-hotspots.js');
const REQUIRED = [
  'idleRaf',
  'panEfp',
  'hoverEfp',
  'filterLayouts',
  'filterRestoreLayouts',
  'firstPanMs',
  'gridOpenMs',
  'gridCloseMs',
  'quizOpenMs',
  'quizCloseMs',
  'coveredQuizNodes',
  'coveredGridNodes',
  'coveredProfileNodes'
];

function runBench(args, env) {
  return spawnSync(process.execPath, [BENCH].concat(args), {
    cwd: path.join(__dirname, '..', '..', '..'),
    env: Object.assign({}, process.env, env || {}),
    encoding: 'utf8',
    timeout: 15000
  });
}

const listed = runBench(['--list-metrics']);
assert.strictEqual(listed.status, 0, listed.stderr || listed.stdout);
const keys = listed.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
for (const key of REQUIRED) {
  assert.ok(keys.indexOf(key) !== -1, 'missing metric ' + key + ' in ' + keys.join(','));
}

const listedAgain = runBench(['--list-metrics']);
assert.strictEqual(listedAgain.status, 0, 'a second --list-metrics call still succeeds');
assert.strictEqual(listedAgain.stdout, listed.stdout);

const timed = runBench(['--median'], { HOTSPOT_TIMEOUT_MS: '1' });
assert.notStrictEqual(timed.status, 0, 'a 1 ms cap must fail the bench');
const timedText = (timed.stdout || '') + (timed.stderr || '');
assert.ok(
  /time limit exceeded/.test(timedText),
  'timeout output should name the time limit: ' + timedText
);

const source = require('fs').readFileSync(BENCH, 'utf8');
assert.ok(source.indexOf('requestAnimationFrame') !== -1, 'idle rAF count is measured');
assert.ok(source.indexOf('elementFromPoint') !== -1, 'elementFromPoint count is measured');
assert.ok(source.indexOf('LayoutCount') !== -1, 'filter layouts are measured');
assert.ok(source.indexOf('page.mouse') !== -1, 'first pan uses a real mouse');
assert.ok(source.indexOf('page.mouse.move(point.x, point.y)') !== -1, 'hover uses a real mouse move');
assert.ok(source.indexOf('await settle(page)') !== -1, 'hover waits a frame before reading elementFromPoint');
assert.ok(source.indexOf('gridOpenMs') !== -1 && source.indexOf('gridCloseMs') !== -1, 'Grid open and close are timed separately');
assert.ok(source.indexOf('quizOpenMs') !== -1 && source.indexOf('quizCloseMs') !== -1, 'Quiz open and close are timed separately');
assert.ok(source.indexOf('coveredQuizNodes') !== -1, 'covered node counts are measured');
assert.ok(source.indexOf('HOTSPOT_TIMEOUT_MS') !== -1, 'the bench has an internal time limit');
assert.ok(source.indexOf('async function shutdown') !== -1, 'timeout cleanup closes Chrome and the bench server');
assert.ok(source.indexOf('shutdown().finally') !== -1, 'the hard timer cleans up before exit');
assert.ok(source.indexOf('closeBrowserBounded') !== -1, 'browser close is bounded');
assert.ok(source.indexOf('pending.catch') !== -1, 'withDeadline handles a late rejection');

console.log('ok bench-hotspots coverage, second list-metrics call, and 1 ms time limit');
