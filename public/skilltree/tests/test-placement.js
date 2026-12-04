/**
 * Placement navigation and effort points.
 * Run: node test-placement.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Placement = require('../placement.js');
const { mergeProgress } = require('../migrate.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('✓ ' + name);
    passed++;
  } catch (e) {
    console.log('✗ ' + name);
    console.error('  ', e && e.stack ? e.stack : e);
    failed++;
  }
}

function graph(rows) {
  const ids = rows.map(s => s.id);
  const prereqs = {};
  const sections = {};
  const tiers = {};
  const play = {};
  rows.forEach(s => {
    prereqs[s.id] = (s.prereqs || []).slice();
    sections[s.id] = s.section || '';
    tiers[s.id] = s.tier || 0;
    play[s.id] = s.playable !== false;
  });
  return {
    ids: ids,
    prereqs: prereqs,
    sections: sections,
    depth: Placement.depths(ids, prereqs),
    playable: id => !!play[id],
    tier: id => tiers[id] || 0,
    tiers: tiers,
    name: id => id,
    visited: []
  };
}

test('step down follows the unpracticed branch and prefers the same section', () => {
  const opts = graph([
    { id: 'rootA', prereqs: [], section: 'S' },
    { id: 'rootB', prereqs: [], section: 'T' },
    { id: 'mid', prereqs: ['rootA', 'rootB'], section: 'S', tier: 1 },
    { id: 'top', prereqs: ['mid'], section: 'S' }
  ]);
  assert.strictEqual(Placement.showable(opts.ids, opts.playable, opts.tier, []).includes('mid'), false);
  const down = Placement.step('down', 'top', opts);
  assert.strictEqual(down, 'rootA');
});

test('parallel stays at the same depth and prefers the same section', () => {
  const opts = graph([
    { id: 'p1', prereqs: [], section: 'S' },
    { id: 'p2', prereqs: [], section: 'S' },
    { id: 'p3', prereqs: [], section: 'T' }
  ]);
  assert.strictEqual(Placement.step('parallel', 'p1', opts), 'p2');
});

test('step up moves one level and sets Level 2 directly, never Mastered', () => {
  const opts = graph([
    { id: 'a', prereqs: [], section: 'S' },
    { id: 'd', prereqs: ['a'], section: 'S' },
    { id: 'e', prereqs: ['a'], section: 'T' },
    { id: 'f', prereqs: ['d'], section: 'S' }
  ]);
  const moved = Placement.applyMove({ current: 'a', visited: [] }, 'up', opts);
  assert.deepStrictEqual(moved.tier, { id: 'a', tier: 3 });
  assert.notStrictEqual(moved.tier.tier, 4);
  assert.strictEqual(moved.current, 'd');
  opts.tiers.a = 3;
  const sum = Placement.summary(opts);
  assert.deepStrictEqual(sum.level2, ['a']);
  assert.ok(sum.start.includes('d'));
});

test('resume keeps the open skill and does not repeat one the learner left', () => {
  const opts = graph([
    { id: 'a', prereqs: [], section: 'S' },
    { id: 'b', prereqs: ['a'], section: 'S' },
    { id: 'c', prereqs: ['b'], section: 'S' }
  ]);
  const left = Placement.applyMove({ current: 'b', visited: [] }, 'down', opts);
  assert.strictEqual(left.current, 'a');
  assert.deepStrictEqual(left.visited, ['b']);
  assert.strictEqual(Placement.resumeTarget(left, opts), 'a');
  const again = Placement.choose('up', 'a', Object.assign({}, opts, { visited: left.visited }));
  assert.notStrictEqual(again, 'b');
  assert.strictEqual(again, 'c');
});

test("I'm done saves the next unvisited skill", () => {
  const opts = graph([
    { id: 'p1', prereqs: [], section: 'S' },
    { id: 'p2', prereqs: [], section: 'S' },
    { id: 'p3', prereqs: [], section: 'T' }
  ]);
  const done = Placement.applyMove({ current: 'p1', visited: [] }, 'done', opts);
  assert.strictEqual(done.paused, true);
  assert.strictEqual(done.done, false);
  assert.ok(done.visited.includes('p1'));
  assert.notStrictEqual(done.current, 'p1');
  assert.strictEqual(Placement.resumeTarget(done, opts), done.current);
  const back = Placement.choose('parallel', done.current, Object.assign({}, opts, { visited: done.visited }));
  assert.notStrictEqual(back, 'p1');
});

test('only fully unpracticed skills are offered', () => {
  const opts = graph([
    { id: 'fresh', prereqs: [], section: 'S' },
    { id: 'practiced', prereqs: [], section: 'S', tier: 1 },
    { id: 'level2', prereqs: [], section: 'S', tier: 3 },
    { id: 'mastered', prereqs: [], section: 'S', tier: 4 },
    { id: 'soon', prereqs: [], section: 'S', playable: false }
  ]);
  assert.deepStrictEqual(Placement.showable(opts.ids, opts.playable, opts.tier, []), ['fresh']);
  assert.strictEqual(Placement.startingSkill(opts), 'fresh');
});

test('effort is 1 plus the longest mastered-prerequisite chain', () => {
  const pre = { s1: [], s2: ['s1'], s3: ['s2'], s4: ['s3'] };
  const chain = id => ['s1', 's2', 's3'].includes(id);
  assert.strictEqual(Placement.effortMultiplier('s1', pre, chain), 1);
  assert.strictEqual(Placement.effortMultiplier('s2', pre, chain), 2);
  assert.strictEqual(Placement.effortMultiplier('s4', pre, chain), 4);
  const wide = { a: [], b: [], c: ['a', 'b'], d: ['c'] };
  const all = () => true;
  assert.strictEqual(Placement.effortMultiplier('c', wide, all), 2);
  assert.strictEqual(Placement.effortMultiplier('d', wide, all), 3);
  const broken = { a: [], b: ['a'], c: ['b'] };
  assert.strictEqual(Placement.effortMultiplier('c', broken, id => id === 'a'), 1);
  const attempts = { s1: { '1': 3 }, s2: { '1': 2 } };
  assert.strictEqual(Placement.effortFromBest(attempts, pre, id => id === 's1'), 3 * 1 + 2 * 2);
});

test('only the best attempt per skill level counts', () => {
  let map = {};
  let rec = Placement.recordBest(map, 's2', 1, 2);
  map = rec.map;
  rec = Placement.recordBest(map, 's2', 1, 3);
  map = rec.map;
  assert.strictEqual(map.s2['1'], 3);
  assert.strictEqual(rec.improved, true);
  rec = Placement.recordBest(map, 's2', 1, 1);
  map = rec.map;
  assert.strictEqual(map.s2['1'], 3);
  assert.strictEqual(rec.improved, false);
  rec = Placement.recordBest(map, 's2', 2, 1);
  map = rec.map;
  const pre = { s1: [], s2: ['s1'] };
  assert.strictEqual(Placement.effortFromBest(map, pre, id => id === 's1'), 3 * 2 + 1 * 2);
});

test('later mastery raises points from earlier quizzes', () => {
  const pre = { a: [], b: ['a'] };
  const attempts = { b: { '1': 2 } };
  assert.strictEqual(Placement.effortFromBest(attempts, pre, () => false), 2);
  assert.strictEqual(Placement.effortFromBest(attempts, pre, id => id === 'a'), 4);
});

test('resume skips a current skill that a merge already marked visited', () => {
  const opts = graph([
    { id: 'a', prereqs: [], section: 'S' },
    { id: 'b', prereqs: [], section: 'S' },
    { id: 'c', prereqs: [], section: 'T' }
  ]);
  const merged = { current: 'b', visited: ['a', 'b'], paused: false, done: false };
  assert.strictEqual(Placement.resumeTarget(merged, opts), 'c');
});

test('signed-in merge keeps the better attempt and the newer placement position', () => {
  const skill = { tier: 1, lastPracticed: 1, history: [] };
  const merged = mergeProgress(
    { version: 1, skills: { a: skill }, bestAttempts: { a: { '1': 2 } }, placement: { current: 'a', visited: ['a'], paused: true }, savedAt: 1 },
    { version: 1, skills: { a: skill }, bestAttempts: { a: { '1': 1, '2': 2 } }, placement: { current: 'b', visited: ['b'], paused: false }, savedAt: 5 }
  );
  assert.strictEqual(merged.bestAttempts.a['1'], 2);
  assert.strictEqual(merged.bestAttempts.a['2'], 2);
  assert.strictEqual(merged.placement.current, 'b');
  assert.deepStrictEqual(merged.placement.visited, ['a', 'b']);
});

test('migration stores best correct counts and recomputes points', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'skilltree', 'supabase', 'migrations', '20261204000000_effort_points.sql'), 'utf8');
  const table = sql.slice(sql.indexOf('create table if not exists public.effort_best_attempts'), sql.indexOf('create index if not exists effort_best_attempts_user_idx'));
  assert(table.includes('user_id'), 'best-attempt table has a user');
  assert(table.includes('skill_id'), 'best-attempt table has a skill');
  assert(table.includes('level'), 'best-attempt table has a level');
  assert(table.includes('best_correct'), 'best-attempt table stores the best correct count');
  assert(!/multiplier/i.test(table), 'the multiplier is not a column');
  assert(/enable row level security/i.test(sql));
  assert(sql.includes('user_id = auth.uid()'));
  assert(sql.includes('function public.profile_effort_points'));
  const fn = sql.slice(sql.indexOf('function public.profile_effort_points'), sql.indexOf('drop function if exists public.public_leaderboard'));
  assert(!/union\s+all/i.test(fn), 'effort points do not expand every prerequisite path');
  assert(sql.includes('best_correct * (1 + coalesce(c.depth, 0))'));
  assert(sql.includes("e.mode in ('practice', 'challenge')"));
  assert(sql.includes('from public.analytics_events e'));
  assert(sql.includes('effort_points'));
  assert(sql.includes('order by effort_points desc'));
  assert(/Do not run it from the app/i.test(sql));
  assert(!/service_role/i.test(sql));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
