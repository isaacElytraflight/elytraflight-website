/**
 * Node unit tests for sparse university tree-shape overrides.
 * Uses fixture shapes only. Does not read public/skilltree/tree-shape.json.
 *
 * Run from the repo root: node public/skilltree/tests/test-ginkgo-override.js
 */
'use strict';

const assert = require('assert');
const {
  universitySlug,
  applyShapeOverride,
  diffShapeOverride
} = require('../ginkgo-override.js');

function fixtureShape() {
  return {
    version: 1,
    leaf_scale: 8,
    trunk: { height: 420, base_half_width: 36, top_half_width: 12 },
    limbs: [
      { id: 'mech', discipline: 'Mechanical Eng.', base_t: 0.4, side: 'right', angle: 50, length: 240, bend: -20 }
    ],
    shoots: [
      { id: 'shoot-feedback', limb: 'mech', t: 0.7, angle: -20, length: 120, course: 'me132' },
      { id: 'shoot-ee', limb: 'mech', t: 0.4, angle: 15, length: 90, course: 'ee105-ucb' }
    ]
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('✓ ' + name);
}

test('universitySlug normalizes display names', () => {
  assert.strictEqual(universitySlug('Berkeley'), 'berkeley');
  assert.strictEqual(universitySlug('TU Graz'), 'tu-graz');
  assert.strictEqual(universitySlug('  '), '');
  assert.strictEqual(universitySlug(null), '');
});

test('applyShapeOverride does not mutate the base and moves a shoot', () => {
  const base = fixtureShape();
  const frozen = JSON.stringify(base);
  const next = applyShapeOverride(base, {
    version: 1,
    shoots: { 'shoot-feedback': { t: 0.55, length: 160, angle: -8 } }
  });
  assert.strictEqual(JSON.stringify(base), frozen);
  assert.strictEqual(next.shoots[0].t, 0.55);
  assert.strictEqual(next.shoots[0].length, 160);
  assert.strictEqual(next.shoots[0].angle, -8);
  assert.strictEqual(base.shoots[0].t, 0.7);
});

test('applyShapeOverride matches a shoot by course and hides or removes shoots', () => {
  const hidden = applyShapeOverride(fixtureShape(), {
    shoots: { 'ee105-ucb': { hidden: true } }
  });
  assert.deepStrictEqual(hidden.shoots.map(shoot => shoot.id), ['shoot-feedback']);

  const removed = applyShapeOverride(fixtureShape(), {
    shoots: [{ id: 'shoot-ee', remove: true }]
  });
  assert.deepStrictEqual(removed.shoots.map(shoot => shoot.id), ['shoot-feedback']);
});

test('applyShapeOverride adds a shoot and overrides a limb field', () => {
  const next = applyShapeOverride(fixtureShape(), {
    limbs: { mech: { angle: 62, bend: -10 } },
    addShoots: [
      { id: 'shoot-nlo', limb: 'mech', t: 0.25, angle: 30, length: 80, course: 'nlo-tugraz' }
    ]
  });
  assert.strictEqual(next.limbs[0].angle, 62);
  assert.strictEqual(next.limbs[0].bend, -10);
  assert.strictEqual(next.shoots.length, 3);
  assert.strictEqual(next.shoots[2].course, 'nlo-tugraz');
});

test('applyShapeOverride ignores unknown and malformed entries', () => {
  const base = fixtureShape();
  const next = applyShapeOverride(base, {
    limbs: {
      missing: { angle: 12 },
      mech: { angle: 'wide', length: -4, side: 'up' }
    },
    shoots: {
      'shoot-feedback': { t: 4, length: 'long', limb: 'no-such-limb' },
      broken: 'nope'
    },
    addShoots: [{ id: 'bad' }, null, { id: 'shoot-ee', limb: 'mech', t: 0.2, angle: 1, length: 10, course: 'cs61a' }]
  });
  assert.strictEqual(next.limbs[0].angle, 50);
  assert.strictEqual(next.limbs[0].length, 240);
  assert.strictEqual(next.shoots[0].t, 0.7);
  assert.strictEqual(next.shoots.length, 2);
  assert.strictEqual(applyShapeOverride(base, null).shoots.length, 2);
  assert.strictEqual(applyShapeOverride(base, 'bad').limbs[0].id, 'mech');
});

test('diffShapeOverride keeps trunk, style, and added limbs', () => {
  const base = fixtureShape();
  const edited = applyShapeOverride(base, {
    trunk: { height: 500 },
    leaf_scale: 10,
    style: { tree_size: 1.2 },
    addLimbs: [{ id: 'phys', discipline: 'Physics', base_t: 0.6, side: 'left', angle: 40, length: 180, bend: -8 }]
  });
  const diff = diffShapeOverride(base, edited);
  assert.strictEqual(diff.trunk.height, 500);
  assert.strictEqual(diff.leaf_scale, 10);
  assert.strictEqual(diff.style.tree_size, 1.2);
  assert.strictEqual(diff.addLimbs[0].id, 'phys');
  const round = applyShapeOverride(base, diff);
  assert.strictEqual(round.trunk.height, 500);
  assert.strictEqual(round.leaf_scale, 10);
  assert.strictEqual(round.style.tree_size, 1.2);
  assert.ok(round.limbs.find(limb => limb.id === 'phys'));
});

test('diffShapeOverride round-trips through applyShapeOverride', () => {
  const base = fixtureShape();
  const edited = applyShapeOverride(base, {
    limbs: { mech: { angle: 70 } },
    shoots: {
      'shoot-feedback': { t: 0.5, label: { x: 12, y: -8 } },
      'shoot-ee': { remove: true }
    },
    addShoots: [
      { id: 'shoot-nlo', limb: 'mech', t: 0.2, angle: 18, length: 70, course: 'nlo-tugraz' }
    ]
  });
  const diff = diffShapeOverride(base, edited);
  assert.ok(diff.limbs.mech);
  assert.strictEqual(diff.limbs.mech.angle, 70);
  assert.strictEqual(diff.shoots['shoot-ee'].remove, true);
  assert.strictEqual(diff.addShoots[0].id, 'shoot-nlo');
  const round = applyShapeOverride(base, diff);
  assert.strictEqual(round.limbs[0].angle, 70);
  assert.strictEqual(round.shoots.find(shoot => shoot.id === 'shoot-feedback').t, 0.5);
  assert.ok(!round.shoots.find(shoot => shoot.id === 'shoot-ee'));
  assert.ok(round.shoots.find(shoot => shoot.id === 'shoot-nlo'));
});

console.log(passed + ' passed');
