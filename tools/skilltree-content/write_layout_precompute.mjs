#!/usr/bin/env node
/**
 * Build public/skilltree/layout-precompute.json from the live layered layout.
 *
 *   node tools/skilltree-content/write_layout_precompute.mjs --write
 *   node tools/skilltree-content/write_layout_precompute.mjs --check
 *
 * The stored hash is sha256 of the canonical mode payload. --check exits 1
 * when that hash does not match a fresh layout of the current skill graph.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outPath = path.join(root, 'public/skilltree/layout-precompute.json');
const Sim = require(path.join(root, 'public/skilltree/simcore.js'));

function productionLayout() {
  const src = fs.readFileSync(path.join(root, 'public/skilltree/skilltree-layout.js'), 'utf8');
  const start = src.indexOf('const TW = 168');
  const end = src.indexOf('function topLevelBoxes(');
  if (start < 0 || end < start) throw new Error('could not extract layeredLayout');
  const chunk = src.slice(start, end);
  return new Function('Sim', `
    let rowMode = 'methodical';
    const app = {
      get rowMode() { return rowMode; },
      set rowMode(v) { rowMode = v; },
      get Sim() { return Sim; }
    };
    ${chunk}
    function layoutCacheKey(ids, edges, mode) {
      let h1 = 0x811c9dc5 >>> 0;
      let h2 = 0x9e3779b9 >>> 0;
      const mix = (s) => {
        h1 ^= 124; h1 = Math.imul(h1, 0x01000193);
        h2 ^= 124; h2 = Math.imul(h2, 0x01000193);
        for (let i = 0; i < s.length; i++) {
          const c = s.charCodeAt(i);
          h1 ^= c; h1 = Math.imul(h1, 0x01000193);
          h2 ^= c; h2 = Math.imul(h2, 0x01000193);
        }
      };
      mix(mode);
      mix(TW + ',' + TH + ',' + GX + ',' + GYR + ',' + DW + ',' + DGAP);
      for (let i = 0; i < ids.length; i++) mix(String(ids[i]));
      for (let i = 0; i < edges.length; i++) mix(edges[i][0] + '>' + edges[i][1]);
      return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    }
    return function(ids, edges, mode) {
      rowMode = mode;
      const layout = layeredLayout(ids, edges);
      const key = layoutCacheKey(ids, edges, mode);
      return { layout, key };
    };
  `)(Sim);
}

function skillGraph() {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'skilltree/skills.json'), 'utf8'));
  const skills = data.skills || [];
  const ids = skills.map(s => s.id);
  const edges = [];
  skills.forEach(s => (s.prereqs || []).forEach(p => edges.push([p, s.id])));
  return { ids, edges };
}

function packMode(built) {
  const r = built.layout;
  const pos = {};
  Object.keys(r.pos).forEach(id => { pos[id] = [r.pos[id].x, r.pos[id].y]; });
  return {
    key: built.key,
    w: r.w,
    h: r.h,
    nl: r.nl,
    crossings: r.crossings,
    pos,
    mids: r.mids
  };
}

function freshModes() {
  const layout = productionLayout();
  const { ids, edges } = skillGraph();
  const modes = {};
  for (const mode of ['balanced', 'adventurous', 'methodical']) {
    modes[mode] = packMode(layout(ids, edges, mode));
  }
  return modes;
}

function canonical(modes) {
  return JSON.stringify(modes);
}

function hashOf(modes) {
  return crypto.createHash('sha256').update(canonical(modes)).digest('hex');
}

function readStored() {
  if (!fs.existsSync(outPath)) return null;
  return JSON.parse(fs.readFileSync(outPath, 'utf8'));
}

function sameModes(a, b) {
  return canonical(a) === canonical(b);
}

function writeFile(modes, hash) {
  const stored = readStored();
  if (stored && stored.hash === hash && sameModes(stored.modes, modes)) return false;
  if (stored && sameModes(stored.modes, modes)) {
    const raw = fs.readFileSync(outPath, 'utf8');
    const next = raw.includes('"hash"')
      ? raw.replace(/"hash":"[0-9a-f]+"/, `"hash":"${hash}"`)
      : raw.replace(/^\{/, `{"hash":"${hash}",`);
    if (next !== raw) fs.writeFileSync(outPath, next);
    return next !== raw;
  }
  const body = JSON.stringify({ hash, modes });
  fs.writeFileSync(outPath, body);
  return true;
}

const check = process.argv.includes('--check');
const write = process.argv.includes('--write') || !check;
const modes = freshModes();
const hash = hashOf(modes);
const stored = readStored();

if (check) {
  if (!stored || stored.hash !== hash || !sameModes(stored.modes, modes)) {
    const why = !stored ? 'missing file' : (stored.hash !== hash ? 'stored hash ' + (stored.hash || '(none)') + ' != ' + hash : 'mode payload mismatch');
    console.error('layout-precompute.json is stale: ' + why);
    process.exit(1);
  }
  console.log('layout-precompute.json hash ' + hash.slice(0, 16) + ' matches');
}

if (write && !check) {
  const changed = writeFile(modes, hash);
  console.log((changed ? 'wrote' : 'kept') + ' layout-precompute.json hash ' + hash.slice(0, 16));
}
