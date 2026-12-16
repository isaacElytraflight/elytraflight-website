/**
 * The crossing minimiser as it behaved before the cached scan.
 * Synthetic graphs only. Live skill ids do not belong here.
 */
const TW = 168, TH = 72, GX = 18, GYR = 46, DW = 14, DGAP = 12;

function pav(targets, seps, weights) {
  const n = targets.length, off = [0];
  for (let i = 1; i < n; i++) off[i] = off[i - 1] + seps[i - 1];
  const bl = [];
  for (let i = 0; i < n; i++) {
    bl.push({ s: weights[i] * (targets[i] - off[i]), W: weights[i], n: 1 });
    while (bl.length > 1 && bl[bl.length - 2].s / bl[bl.length - 2].W > bl[bl.length - 1].s / bl[bl.length - 1].W) {
      const b = bl.pop(), a = bl[bl.length - 1];
      a.s += b.s; a.W += b.W; a.n += b.n;
    }
  }
  const out = [];
  bl.forEach(b => { const m = b.s / b.W; for (let k = 0; k < b.n; k++) out.push(m + off[out.length]); });
  return out;
}

function classicLayout(ids, edges, mode, assignRowLayers) {
  const rowMode = mode === 'structured' ? 'balanced' : mode;
  const layerOf = assignRowLayers(ids, edges, rowMode);
  const nl = Math.max(0, ...ids.map(i => layerOf[i] || 0)) + 1;
  const nodes = [], nid = {};
  const link = (a, b) => { nodes[a].down.push(b); nodes[b].up.push(a); };
  ids.forEach(id => { nid[id] = nodes.length; nodes.push({ id, real: true, layer: layerOf[id], up: [], down: [], w: TW, wt: 1 }); });
  const chains = [];
  edges.forEach(([p, c]) => {
    let prev = nid[p]; const mids = [];
    for (let l = layerOf[p] + 1; l < layerOf[c]; l++) {
      const k = nodes.length;
      nodes.push({ real: false, layer: l, up: [], down: [], w: DW, wt: 3 });
      mids.push(k); link(prev, k); prev = k;
    }
    link(prev, nid[c]); chains.push({ key: p + '>' + c, mids });
  });
  const pos = new Array(nodes.length).fill(0);
  let ord = Array.from({ length: nl }, () => []);
  const reindex = l => ord[l].forEach((k, i) => pos[k] = i);
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function init(rev) {
    ord = Array.from({ length: nl }, () => []);
    const ks = nodes.map((_, k) => k).filter(k => nodes[k].real && nodes[k].layer === 0);
    if (rev) ks.reverse();
    ord[0] = ks; reindex(0);
    for (let l = 1; l < nl; l++) {
      const ks2 = nodes.map((_, k) => k).filter(k => nodes[k].layer === l);
      ord[l] = ks2; ks2.forEach((k, i) => pos[k] = i);
      const key = new Map(ks2.map(k => [k, mean(nodes[k].up.map(m => pos[m]))]));
      ord[l] = ks2.map((k, i) => [k, i]).sort((a, b) => key.get(a[0]) - key.get(b[0]) || a[1] - b[1]).map(a => a[0]);
      reindex(l);
    }
  }
  function layerCross(l) {
    const es = [];
    ord[l].forEach(u => nodes[u].down.forEach(v => es.push([pos[u], pos[v]])));
    let c = 0;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) c++;
    return c;
  }
  const total = () => { let c = 0; for (let l = 0; l < nl - 1; l++) c += layerCross(l); return c; };
  function sweep(down) {
    for (let s = 0; s < nl - 1; s++) {
      const l = down ? s + 1 : nl - 2 - s, nb = down ? 'up' : 'down';
      const key = new Map(ord[l].map(k => [k, nodes[k][nb].length ? mean(nodes[k][nb].map(m => pos[m])) : pos[k]]));
      ord[l] = ord[l].map((k, i) => [k, i]).sort((a, b) => key.get(a[0]) - key.get(b[0]) || a[1] - b[1]).map(a => a[0]);
      reindex(l);
    }
  }
  function pairCross(u, v) {
    let c = 0;
    for (const nb of ['up', 'down']) for (const a of nodes[u][nb]) for (const b of nodes[v][nb]) if (pos[a] > pos[b]) c++;
    return c;
  }
  function transpose() {
    let improved = true, guard = 0;
    while (improved && guard++ < 12) {
      improved = false;
      for (let l = 0; l < nl; l++) {
        for (let i = 0; i < ord[l].length - 1; i++) {
          const u = ord[l][i], v = ord[l][i + 1];
          if (pairCross(u, v) > pairCross(v, u)) { ord[l][i] = v; ord[l][i + 1] = u; pos[v] = i; pos[u] = i + 1; improved = true; }
        }
      }
    }
  }
  let best = null, bestC = Infinity;
  for (const rev of [false, true]) {
    init(rev);
    for (let it = 0; it < 30; it++) {
      sweep(it % 2 === 0); transpose();
      const c = total();
      if (c < bestC) { bestC = c; best = ord.map(a => a.slice()); }
    }
  }
  ord = best;
  for (let l = 0; l < nl; l++) reindex(l);
  const cx = new Array(nodes.length).fill(0);
  const sepOf = (a, b) => (nodes[a].w + nodes[b].w) / 2 + (nodes[a].real && nodes[b].real ? GX : DGAP);
  ord.forEach(arr => {
    let x = 0;
    arr.forEach((k, i) => { if (i) x += sepOf(arr[i - 1], k); cx[k] = x; });
    const m = (cx[arr[arr.length - 1]] || 0) / 2;
    arr.forEach(k => cx[k] -= m);
  });
  const placeLayer = (l, nbOf) => {
    const arr = ord[l];
    if (!arr.length) return;
    const t = arr.map(k => { const ns = nbOf(k); return ns.length ? mean(ns.map(m => cx[m])) : cx[k]; });
    const seps = arr.slice(1).map((k, i) => sepOf(arr[i], k));
    const out = pav(t, seps, arr.map(k => nodes[k].wt));
    arr.forEach((k, i) => cx[k] = out[i]);
  };
  for (let it = 0; it < 10; it++) {
    for (let l = 1; l < nl; l++) placeLayer(l, k => nodes[k].up);
    for (let l = nl - 2; l >= 0; l--) placeLayer(l, k => nodes[k].down);
    for (let l = 0; l < nl; l++) placeLayer(l, k => nodes[k].up.concat(nodes[k].down));
  }
  let minX = Infinity, maxX = -Infinity;
  nodes.forEach((n, k) => { minX = Math.min(minX, cx[k] - n.w / 2); maxX = Math.max(maxX, cx[k] + n.w / 2); });
  const rowY = l => l * (TH + GYR);
  const pp = {}, mids = {};
  ids.forEach(id => { const k = nid[id]; pp[id] = { x: cx[k] - TW / 2 - minX, y: rowY(layerOf[id]) }; });
  chains.forEach(c => { if (c.mids.length) mids[c.key] = c.mids.map(k => [cx[k] - minX, rowY(nodes[k].layer) + TH / 2]); });
  return { pos: pp, mids, w: maxX - minX, h: nl * TH + (nl - 1) * GYR, nl, crossings: bestC, layerOf };
}

module.exports = { classicLayout };
