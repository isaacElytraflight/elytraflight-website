/* Placement checks and effort points.
   A placement question is not a quiz: it never changes mastery and never
   earns points. Effort is the best correct count at each skill level,
   times 1 + the longest chain of mastered prerequisites below that skill.
   The multiplier is not stored. It is recomputed from current mastery. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PlacementNav = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LEVEL2 = 3;
  const READY = 3;

  function depths(ids, prereqs) {
    const set = new Set(ids);
    const memo = {};
    function walk(id, stack) {
      if (Object.prototype.hasOwnProperty.call(memo, id)) return memo[id];
      if (stack.has(id)) return 0;
      stack.add(id);
      let best = 0;
      const ps = prereqs[id] || [];
      for (let i = 0; i < ps.length; i++) {
        if (!set.has(ps[i])) continue;
        best = Math.max(best, 1 + walk(ps[i], stack));
      }
      stack.delete(id);
      memo[id] = best;
      return best;
    }
    ids.forEach(id => walk(id, new Set()));
    return memo;
  }

  function dependentsOf(ids, prereqs) {
    const dep = {};
    ids.forEach(id => { dep[id] = []; });
    ids.forEach(id => {
      (prereqs[id] || []).forEach(p => { if (dep[p]) dep[p].push(id); });
    });
    return dep;
  }

  function masteredChain(id, prereqs, isMastered, memo, stack) {
    if (Object.prototype.hasOwnProperty.call(memo, id)) return memo[id];
    if (stack.has(id)) return 0;
    stack.add(id);
    let best = 0;
    const ps = prereqs[id] || [];
    for (let i = 0; i < ps.length; i++) {
      if (!isMastered(ps[i])) continue;
      best = Math.max(best, 1 + masteredChain(ps[i], prereqs, isMastered, memo, stack));
    }
    stack.delete(id);
    memo[id] = best;
    return best;
  }

  function effortMultiplier(id, prereqs, isMastered) {
    return 1 + masteredChain(id, prereqs, isMastered, {}, new Set());
  }

  function effortFromBest(bestMap, prereqs, isMastered) {
    const memo = {};
    const stack = new Set();
    let total = 0;
    const map = bestMap || {};
    Object.keys(map).forEach(skill => {
      const levels = map[skill] || {};
      const mult = 1 + masteredChain(skill, prereqs, isMastered, memo, stack);
      Object.keys(levels).forEach(level => {
        const n = Number(levels[level]);
        if (Number.isFinite(n) && n > 0) total += n * mult;
      });
    });
    return total;
  }

  function recordBest(map, skill, level, correct) {
    const next = {};
    Object.keys(map || {}).forEach(id => { next[id] = Object.assign({}, map[id]); });
    const lvl = String(level);
    if (!next[skill]) next[skill] = {};
    const prev = Number(next[skill][lvl]) || 0;
    const n = Math.max(0, Math.round(Number(correct) || 0));
    const stored = n > prev ? n : prev;
    next[skill][lvl] = stored;
    return { map: next, stored: stored, improved: n > prev };
  }

  function showable(ids, playable, tier, visited) {
    const skip = new Set(visited || []);
    return ids.filter(id => playable(id) && (tier(id) || 0) === 0 && !skip.has(id));
  }

  function sameSection(a, b, sections) {
    const key = sections && sections[a];
    return !!key && key === sections[b];
  }

  function byPreference(from, sections) {
    return (a, b) => {
      const as = sameSection(a, from, sections) ? 0 : 1;
      const bs = sameSection(b, from, sections) ? 0 : 1;
      if (as !== bs) return as - bs;
      return a < b ? -1 : a > b ? 1 : 0;
    };
  }

  function closure(start, nexts) {
    const out = [];
    const seen = new Set();
    const stack = (nexts[start] || []).slice();
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id) || id === start) continue;
      seen.add(id);
      out.push(id);
      (nexts[id] || []).forEach(n => { if (!seen.has(n)) stack.push(n); });
    }
    return out;
  }

  function nearest(dir, from, pool, depth, nexts) {
    const here = depth[from] || 0;
    const reach = new Set(closure(from, nexts));
    const cand = pool.filter(id => reach.has(id) && (dir === 'down' ? (depth[id] || 0) < here : (depth[id] || 0) > here));
    if (!cand.length) return [];
    const target = dir === 'down'
      ? Math.max.apply(null, cand.map(id => depth[id] || 0))
      : Math.min.apply(null, cand.map(id => depth[id] || 0));
    return cand.filter(id => (depth[id] || 0) === target);
  }

  function feed(from, opts) {
    const pool = showable(opts.ids, opts.playable, opts.tier, opts.visited).filter(id => id !== from);
    const here = (opts.depth && opts.depth[from]) || 0;
    pool.sort((a, b) => {
      const as = sameSection(a, from, opts.sections) ? 0 : 1;
      const bs = sameSection(b, from, opts.sections) ? 0 : 1;
      if (as !== bs) return as - bs;
      const ad = Math.abs(((opts.depth && opts.depth[a]) || 0) - here);
      const bd = Math.abs(((opts.depth && opts.depth[b]) || 0) - here);
      if (ad !== bd) return ad - bd;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return pool[0] || null;
  }

  function step(dir, from, opts) {
    const pool = showable(opts.ids, opts.playable, opts.tier, opts.visited);
    const depth = opts.depth || {};
    if (dir === 'parallel') {
      const same = pool.filter(id => id !== from && (depth[id] || 0) === (depth[from] || 0));
      same.sort(byPreference(from, opts.sections));
      return same[0] || null;
    }
    const nexts = dir === 'down' ? opts.prereqs : (opts.dependents || dependentsOf(opts.ids, opts.prereqs));
    const cand = nearest(dir, from, pool, depth, nexts);
    cand.sort(byPreference(from, opts.sections));
    return cand[0] || null;
  }

  function choose(dir, from, opts) {
    return step(dir, from, opts) || feed(from, opts);
  }

  function startingSkill(opts) {
    const pool = showable(opts.ids, opts.playable, opts.tier, opts.visited || []);
    if (!pool.length) return null;
    const depth = opts.depth || {};
    const ds = pool.map(id => depth[id] || 0).sort((a, b) => a - b);
    const mid = ds[Math.floor((ds.length - 1) / 2)];
    const at = pool.filter(id => (depth[id] || 0) === mid);
    at.sort();
    return at[0];
  }

  function applyMove(state, dir, opts) {
    const current = state && state.current;
    const visited = ((state && state.visited) || []).slice();
    if (current && visited.indexOf(current) < 0) visited.push(current);
    if (dir === 'done') {
      const next = feed(current, Object.assign({}, opts, { visited: visited }));
      if (!next) return { current: null, visited: visited, paused: false, done: true, tier: null };
      return { current: next, visited: visited, paused: true, done: false, tier: null };
    }
    let tier = null;
    let tierOf = opts.tier;
    if (dir === 'up' && current) {
      const now = opts.tier(current) || 0;
      if (now < LEVEL2) {
        tier = { id: current, tier: LEVEL2 };
        tierOf = id => id === current ? LEVEL2 : opts.tier(id);
      }
    }
    const next = choose(dir, current, Object.assign({}, opts, { visited: visited, tier: tierOf }));
    if (!next) return { current: null, visited: visited, paused: false, done: true, tier: tier };
    return { current: next, visited: visited, paused: false, done: false, tier: tier };
  }

  function resumeTarget(state, opts) {
    if (!state || state.done) return null;
    const visited = state.visited || [];
    const seen = new Set(visited);
    const current = state.current;
    // A merged save can name a current skill that the other device already left.
    if (current && !seen.has(current) && opts.playable(current) && (opts.tier(current) || 0) === 0) return current;
    const pool = showable(opts.ids, opts.playable, opts.tier, visited);
    if (!pool.length) return null;
    if (current) {
      const next = feed(current, Object.assign({}, opts, { visited: visited }));
      if (next) return next;
    }
    return pool.slice().sort()[0];
  }

  function summary(opts) {
    const name = opts.name || (id => id);
    const level2 = opts.ids.filter(id => (opts.tier(id) || 0) === LEVEL2);
    const start = opts.ids.filter(id => {
      if (!opts.playable(id) || (opts.tier(id) || 0) !== 0) return false;
      const ps = (opts.prereqs[id] || []).filter(p => opts.playable(p));
      return ps.every(p => (opts.tier(p) || 0) >= READY);
    });
    const byName = (a, b) => String(name(a)).localeCompare(String(name(b))) || (a < b ? -1 : a > b ? 1 : 0);
    level2.sort(byName);
    start.sort(byName);
    return { level2: level2, start: start };
  }

  function normalizePlacement(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const visited = Array.isArray(raw.visited)
      ? raw.visited.filter(x => typeof x === 'string' && x && x.length <= 80).slice(0, 5000)
      : [];
    const current = typeof raw.current === 'string' && raw.current && raw.current.length <= 80 ? raw.current : null;
    const out = { current: current, visited: visited, paused: raw.paused === true, done: raw.done === true };
    if (!out.current && !out.visited.length && !out.paused && !out.done) return null;
    return out;
  }

  function normalizeBest(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    Object.keys(raw).forEach(skill => {
      if (!/^[A-Za-z0-9_.:/-]{1,80}$/.test(skill)) return;
      const levels = raw[skill];
      if (!levels || typeof levels !== 'object' || Array.isArray(levels)) return;
      const row = {};
      Object.keys(levels).forEach(level => {
        const lv = Number(level);
        const n = Number(levels[level]);
        if (!Number.isInteger(lv) || lv < 1 || lv > 6) return;
        if (!Number.isInteger(n) || n < 0 || n > 40) return;
        row[String(lv)] = n;
      });
      if (Object.keys(row).length) out[skill] = row;
    });
    return Object.keys(out).length ? out : null;
  }

  function mergeBest(a, b) {
    const left = normalizeBest(a) || {};
    const right = normalizeBest(b) || {};
    const out = {};
    Object.keys(left).concat(Object.keys(right)).forEach(skill => {
      const row = Object.assign({}, left[skill]);
      const other = right[skill] || {};
      Object.keys(other).forEach(level => { row[level] = Math.max(row[level] || 0, other[level]); });
      if (Object.keys(row).length) out[skill] = row;
    });
    return Object.keys(out).length ? out : null;
  }

  function mergePlacement(local, remote) {
    const a = normalizePlacement(local && local.placement);
    const b = normalizePlacement(remote && remote.placement);
    if (!a) return b;
    if (!b) return a;
    const seen = new Set();
    const visited = [];
    a.visited.concat(b.visited).forEach(id => {
      if (!seen.has(id)) { seen.add(id); visited.push(id); }
    });
    const lt = Number(local && local.savedAt) || 0;
    const rt = Number(remote && remote.savedAt) || 0;
    const newer = rt >= lt ? b : a;
    return { current: newer.current, visited: visited, paused: !!newer.paused, done: !!newer.done };
  }

  return {
    LEVEL2: LEVEL2,
    depths: depths,
    dependentsOf: dependentsOf,
    effortMultiplier: effortMultiplier,
    effortFromBest: effortFromBest,
    recordBest: recordBest,
    showable: showable,
    step: step,
    choose: choose,
    feed: feed,
    startingSkill: startingSkill,
    applyMove: applyMove,
    resumeTarget: resumeTarget,
    summary: summary,
    normalizePlacement: normalizePlacement,
    normalizeBest: normalizeBest,
    mergeBest: mergeBest,
    mergePlacement: mergePlacement
  };
});
