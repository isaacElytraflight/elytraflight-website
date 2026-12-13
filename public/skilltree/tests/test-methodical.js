/**
 * Methodical course order, lowest-follow-up-row placement, and start-here gating.
 * Run: node public/skilltree/tests/test-methodical.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../simcore.js');

const REPO = path.join(__dirname, '..', '..', '..');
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

function overlapFrom(pairs) {
  return function(a, b) {
    if (!a || !b || a === b) return 0;
    const key = a < b ? a + '|' + b : b + '|' + a;
    return pairs[key] || 0;
  };
}

function chainPairs(ids) {
  const pairs = {};
  for (let i = 0; i < ids.length - 1; i++) pairs[ids[i] + '|' + ids[i + 1]] = 100;
  return pairs;
}

test('course order brute-forces eight or fewer and breaks ties lexically', () => {
  const overlap = overlapFrom({ 'A|B': 10, 'A|C': 1 });
  assert.deepStrictEqual(Sim.orderCourses(['C', 'A', 'B'], overlap), ['B', 'A', 'C']);
  assert.deepStrictEqual(Sim.orderCourses(['only'], overlap), ['only']);
  assert.deepStrictEqual(Sim.orderCourses([], overlap), []);
  const eight = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];
  assert.deepStrictEqual(Sim.orderCourses(eight.slice().reverse(), overlapFrom(chainPairs(eight))), eight);
  assert.deepStrictEqual(Sim.orderCourses(eight, overlapFrom(chainPairs(eight))), Sim.orderCourses(eight, overlapFrom(chainPairs(eight))));
});

test('course order uses greedy plus 2-opt above eight courses', () => {
  const nine = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];
  const overlap = overlapFrom(chainPairs(nine));
  const order = Sim.orderCourses(nine.slice().reverse(), overlap);
  assert.deepStrictEqual(order, Sim.orderCourses(nine, overlap));
  for (let i = 0; i < order.length - 1; i++) {
    const a = Number(order[i].slice(1));
    const b = Number(order[i + 1].slice(1));
    assert.strictEqual(Math.abs(a - b), 1, order.join(','));
  }
  assert.ok(order[0] === 'c0' || order[0] === 'c8');
});

test('a prerequisite uses only the lowest follow-up row', () => {
  const ids = ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'UA', 'UB', 'UC', 'UD', 'UE', 'UF'];
  const edges = [
    ['A', 'UA'], ['B', 'UB'], ['C', 'UC'], ['D', 'UD'], ['E', 'UE'], ['F', 'UF'],
    ['S', 'A'], ['S', 'B'], ['S', 'C'], ['S', 'D'], ['S', 'E'], ['S', 'F']
  ];
  const layerOf = {
    S: 4,
    A: 5, B: 5, C: 6,
    D: 7, E: 7, F: 7,
    UA: 8, UB: 8, UC: 8, UD: 8, UE: 8, UF: 8
  };
  const band = { UA: 0, UB: 40, UC: 200, UD: 1000, UE: 1040, UF: 1080 };
  const x = Sim.placeMethodicalRows(ids, edges, layerOf, id => band[id] == null ? null : band[id], 2);
  const closest = (x.A + x.B) / 2;
  assert.ok(Math.abs(x.S - closest) < 1e-6, 'S ' + x.S + ' vs ' + closest);
  assert.ok(Math.abs(x.S - x.C) > 50, 'row 6 follow-up leaked into S');
  assert.ok(Math.abs(x.S - x.D) > 100, 'row 7 follow-up leaked into S');
  assert.ok(x.UA < x.UB, 'top-row order follows the course bands');
  const tight = Sim.placeMethodicalRows(['L', 'R'], [], { L: 3, R: 3 }, id => id === 'L' ? 0 : 0.1, 10);
  assert.ok(tight.R - tight.L >= 10 - 1e-6, 'overlap removal kept a gap');
  assert.ok(tight.L < tight.R, 'overlap removal kept left-to-right order');
});

test('start-here is pinned to the bottom row without reordering other skills', () => {
  const already = Sim.pinStartHereBottom(['a', 'start-here'], { a: 1, 'start-here': 0 }, 'start-here');
  assert.deepStrictEqual(already, { a: 1, 'start-here': 0 });
  const tied = Sim.pinStartHereBottom(['a', 'b', 'start-here'], { a: 0, b: 2, 'start-here': 2 }, 'start-here');
  assert.strictEqual(tied['start-here'], 0);
  assert.ok(tied.a < tied.b);
  assert.strictEqual(tied.b - tied.a, 2);
  const alone = Sim.pinStartHereBottom(['start-here'], { 'start-here': 4 }, 'start-here');
  assert.deepStrictEqual(alone, { 'start-here': 0 });
});

test('prerequisite gating treats start-here as satisfied and leaves every other gap', () => {
  const gaps = Sim.prereqGapIds(['start-here', 'lti-def', 'soon-skill'], {
    playable: id => id !== 'soon-skill',
    tier: id => id === 'lti-def' ? 1 : 0,
    readyTier: 3
  });
  assert.deepStrictEqual(gaps, ['lti-def']);
  const roots = Sim.prereqGapIds(['start-here'], {
    playable: () => true,
    tier: () => 0,
    readyTier: 3
  });
  assert.deepStrictEqual(roots, []);
  const mastered = Sim.prereqGapIds(['other'], {
    playable: () => true,
    tier: () => 3,
    readyTier: 3
  });
  assert.deepStrictEqual(mastered, []);
});

test('a study plan does not schedule start-here or hold roots for it', () => {
  const lookup = {
    prereqs: id => id === 'root' ? ['start-here'] : id === 'next' ? ['root'] : [],
    playable: () => true,
    top: () => 4
  };
  const graph = Sim.planSkillGraph(['next'], lookup, 'level2');
  assert.ok(!graph.ids.includes('start-here'));
  assert.deepStrictEqual(graph.extras, ['root']);
  assert.deepStrictEqual(graph.prereqs.root, []);
  assert.deepStrictEqual(graph.prereqs.next, ['root']);
  const sim = Sim.simulate(graph, {}, { practiceMin: 10, challengeMin: 10 });
  assert.strictEqual(sim.ok, true);
  assert.ok(sim.rows[0].practiced.includes('root'));
  const chosen = Sim.planSkillGraph(['start-here', 'root'], lookup, 'level2');
  assert.ok(chosen.ids.includes('start-here'));
  assert.deepStrictEqual(chosen.prereqs.root, []);
});

test('the built overlap file is a symmetric lookup and is not a skill scan', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'public/skilltree/manifest.json'), 'utf8'));
  assert.ok(manifest.courseOverlap && manifest.courseOverlap.file, 'manifest lists courseOverlap');
  assert.ok(/^course-overlap\.[0-9a-f]{8}\.json$/.test(manifest.courseOverlap.file));
  const overlap = JSON.parse(fs.readFileSync(path.join(REPO, 'public/skilltree', manifest.courseOverlap.file), 'utf8'));
  const courses = overlap.courses.slice().sort();
  assert.deepStrictEqual(overlap.courses, courses);
  assert.ok(courses.includes('me132') && courses.includes('ee105-ucb'));
  assert.strictEqual(overlap.pairs['ee105-ucb|me132'], 16);
  const shell = fs.readFileSync(path.join(REPO, 'public/skilltree/skilltree.js'), 'utf8');
  assert.ok(shell.includes('courseOverlap.pairs'), 'the page reads the overlap file');
  assert.ok(!shell.includes('sharedSkillCount'), 'the page has no overlap counter of its own');
});

if (failed) {
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(1);
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
