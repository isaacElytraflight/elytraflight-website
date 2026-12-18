/**
 * Old crossing minimiser vs the production scan, on synthetic graphs only.
 * Run: node public/skilltree/tests/test-layout-order.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../simcore.js');
const { classicLayout } = require('./layout-classic.js');

function productionLayout() {
  const src = fs.readFileSync(path.join(__dirname, '../skilltree-layout.js'), 'utf8');
  const start = src.indexOf('const TW = 168');
  const end = src.indexOf('function topLevelBoxes(');
  if (start < 0 || end < start) throw new Error('could not extract layeredLayout');
  const chunk = src.slice(start, end);
  const run = new Function('Sim', `
    let rowMode = 'methodical';
    const app = {
      get rowMode() { return rowMode; },
      set rowMode(v) { rowMode = v; },
      get Sim() { return Sim; }
    };
    ${chunk}
    return function(ids, edges, mode) {
      rowMode = mode;
      return layeredLayout(ids, edges);
    };
  `)(Sim);
  return run;
}

const layout = productionLayout();

function diff(a, b) {
  const ids = Object.keys(a.pos);
  if (ids.length !== Object.keys(b.pos).length) return 'pos count';
  for (const id of ids) {
    if (!b.pos[id]) return 'missing ' + id;
    if (a.pos[id].x !== b.pos[id].x || a.pos[id].y !== b.pos[id].y) return id + ' pos';
  }
  const keys = Object.keys(a.mids);
  if (keys.length !== Object.keys(b.mids).length) return 'mid count';
  for (const k of keys) {
    const A = a.mids[k], B = b.mids[k];
    if (!B || A.length !== B.length) return 'mid ' + k;
    for (let i = 0; i < A.length; i++) if (A[i][0] !== B[i][0] || A[i][1] !== B[i][1]) return 'mid pt ' + k;
  }
  if (a.crossings !== b.crossings) return 'crossings ' + a.crossings + ' vs ' + b.crossings;
  if (a.w !== b.w || a.h !== b.h || a.nl !== b.nl) return 'size';
  return '';
}

function synth(n, seed) {
  const ids = [];
  for (let i = 0; i < n; i++) ids.push('n' + i);
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  const edges = [];
  for (let i = 1; i < n; i++) {
    const parents = 1 + (rnd() * 3 | 0);
    const seen = new Set();
    for (let k = 0; k < parents; k++) {
      const p = rnd() * i | 0;
      const key = p + '>' + i;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([ids[p], ids[i]]);
    }
  }
  if (n > 6) edges.push([ids[0], ids[n - 1]]);
  return { ids, edges };
}

const graphs = [
  { name: 'single', ids: ['only'], edges: [] },
  { name: 'chain', ids: ['a', 'b', 'c'], edges: [['a', 'b'], ['b', 'c']] },
  {
    name: 'cross',
    ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
    edges: [['a', 'd'], ['b', 'e'], ['c', 'd'], ['a', 'f'], ['e', 'h'], ['d', 'g'], ['b', 'g'], ['c', 'h'], ['f', 'h']]
  },
  synth(24, 3),
  synth(40, 11)
];
graphs[3].name = 'synth24';
graphs[4].name = 'synth40';

const modes = ['balanced', 'adventurous', 'methodical'];
let failed = 0;
for (const g of graphs) {
  for (const mode of modes) {
    const oldPos = classicLayout(g.ids, g.edges, mode, Sim.assignRowLayers);
    const neu = layout(g.ids, g.edges, mode);
    const again = layout(g.ids, g.edges, mode);
    const why = diff(oldPos, neu);
    const why2 = diff(neu, again);
    const scopeIds = g.ids.filter((_, i) => i % 2 === 0);
    const scopeSet = new Set(scopeIds);
    const scopeEdges = g.edges.filter(([p, c]) => scopeSet.has(p) && scopeSet.has(c));
    const scopeWhy = diff(
      classicLayout(scopeIds, scopeEdges, mode, Sim.assignRowLayers),
      layout(scopeIds, scopeEdges, mode)
    );
    if (why || why2 || scopeWhy) {
      failed++;
      console.log('FAIL', g.name || g.ids.length, mode, why || why2 || scopeWhy);
    } else {
      console.log('ok', g.name, mode, 'cross', neu.crossings);
    }
  }
}
assert.strictEqual(failed, 0);
console.log('layout order matches classic on synthetic graphs');
