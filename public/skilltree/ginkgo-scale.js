/* Ginkgo Phase 7 scale helpers. Loaded on the default view after the split ginkgo-render modules.
   Spatial grid, three-tier LOD, a bounded sprite atlas, and a viewport canvas.
   The editor never loads this file, so its full SVG leaf DOM stays unchanged. */
(function (root) {
  'use strict';

  var LEAF_CELL = 120;
  var ATLAS_MAX = 192;
  var ATLAS_SIZE = 64;
  var ANGLE_BUCKETS = 16;
  var FAR_PX = 5;
  var NEAR_PX = 14;
  var VIEW_PAD = 48;
  var STATE_FILL = {
    unpracticed: '#3f8f46',
    ready: '#3f8f46',
    practiced: '#6ea85a',
    level1: '#5eae52',
    level2: '#2f9a45',
    mastered: '#f0c14b',
    soon: '#8a5a32',
    green: '#2f9a45',
    gold: '#f0c14b',
    pending: '#8a5a32'
  };

  var atlas = Object.create(null);
  var atlasOrder = [];
  var atlasBuilds = 0;
  var canvasCaches = [];
  var CANVAS_CACHE_MAX = 4;
  var pinnedCanvas = null;
  var lastPaint = {
    lod: '',
    queried: 0,
    painted: 0,
    clusters: 0,
    atlasEntries: 0
  };

  function fillOf(state) {
    return STATE_FILL[state] || STATE_FILL.level2;
  }

  function leafPx(leaf, zoom) {
    var scale = leaf && isFinite(leaf.scale) ? Math.abs(leaf.scale) : 0.044;
    return scale * 128 * (zoom || 1);
  }

  /**
   * LOD tier from the drawn leaf size in CSS pixels.
   * Far: dots or twig clusters. Mid: atlas sprites. Near: interactive DOM.
   */
  function lodTier(leaf, zoom) {
    var px = leafPx(leaf, zoom);
    if (px < FAR_PX) return 'far';
    if (px < NEAR_PX) return 'mid';
    return 'near';
  }

  function lodForModel(model, zoom) {
    var shoots = model && model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var leaves = shoots[s].leaves || [];
      if (leaves.length) return lodTier(leaves[0], zoom);
    }
    return lodTier({ scale: 0.044 }, zoom);
  }

  function cellKey(cx, cy) {
    return cx + ',' + cy;
  }

  /**
   * Index every placed leaf (and its twig) in a uniform grid.
   * Viewport queries then touch only cells that overlap the camera.
   */
  function buildIndex(model) {
    var cols = Object.create(null);
    var twigs = Object.create(null);
    var byKey = Object.create(null);
    var bySkill = Object.create(null);
    var list = [];
    var order = 0;
    var maxRadius = 0;
    var shoots = model && model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      var twigList = shoot.twigs || [];
      for (var t = 0; t < twigList.length; t++) {
        var twig = twigList[t];
        var leaves = twig.leaves || [];
        var minX = Math.min(twig.base.x, twig.tip.x);
        var minY = Math.min(twig.base.y, twig.tip.y);
        var maxX = Math.max(twig.base.x, twig.tip.x);
        var maxY = Math.max(twig.base.y, twig.tip.y);
        for (var i = 0; i < leaves.length; i++) {
          var leaf = leaves[i];
          var reach = leaf.radius || 0;
          if (reach > maxRadius) maxRadius = reach;
          if (leaf.x - reach < minX) minX = leaf.x - reach;
          if (leaf.y - reach < minY) minY = leaf.y - reach;
          if (leaf.x + reach > maxX) maxX = leaf.x + reach;
          if (leaf.y + reach > maxY) maxY = leaf.y + reach;
          leaf.shootId = shoot.id;
          leaf.twigId = twig.id;
          leaf.paintOrder = order++;
          byKey[leaf.key] = leaf;
          (bySkill[leaf.skillId] || (bySkill[leaf.skillId] = [])).push(leaf);
          list.push(leaf);
          var key = cellKey(Math.floor(leaf.x / LEAF_CELL), Math.floor(leaf.y / LEAF_CELL));
          (cols[key] || (cols[key] = [])).push(leaf);
        }
        var twigItem = {
          id: twig.id,
          x: (twig.base.x + twig.tip.x) / 2,
          y: (twig.base.y + twig.tip.y) / 2,
          minX: minX,
          minY: minY,
          maxX: maxX,
          maxY: maxY,
          shoot: shoot,
          twig: twig,
          leaves: leaves
        };
        var c0 = Math.floor(minX / LEAF_CELL);
        var c1 = Math.floor(maxX / LEAF_CELL);
        var r0 = Math.floor(minY / LEAF_CELL);
        var r1 = Math.floor(maxY / LEAF_CELL);
        for (var cy = r0; cy <= r1; cy++) {
          for (var cx = c0; cx <= c1; cx++) {
            var tk = cellKey(cx, cy);
            (twigs[tk] || (twigs[tk] = [])).push(twigItem);
          }
        }
      }
    }
    return { cell: LEAF_CELL, cols: cols, twigs: twigs, byKey: byKey, bySkill: bySkill, list: list, count: list.length, maxRadius: maxRadius };
  }

  function queryCells(buckets, cell, x0, y0, x1, y1, pad) {
    var out = [];
    if (!buckets) return out;
    var extra = pad || 0;
    var c0 = Math.floor((x0 - extra) / cell);
    var c1 = Math.floor((x1 + extra) / cell);
    var r0 = Math.floor((y0 - extra) / cell);
    var r1 = Math.floor((y1 + extra) / cell);
    for (var cy = r0; cy <= r1; cy++) {
      for (var cx = c0; cx <= c1; cx++) {
        var bucket = buckets[cellKey(cx, cy)];
        if (!bucket) continue;
        for (var i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
    return out;
  }

  /** Leaves whose petiole sits in the view box, plus a small pad. */
  function queryLeaves(index, view, pad) {
    if (!index || !view) return [];
    var extra = (pad == null ? VIEW_PAD : pad) + (index.maxRadius || 0);
    var raw = queryCells(index.cols, index.cell, view.minX, view.minY, view.maxX, view.maxY, extra);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var leaf = raw[i];
      var r = leaf.radius || 0;
      if (leaf.x + r < view.minX - extra || leaf.x - r > view.maxX + extra) continue;
      if (leaf.y + r < view.minY - extra || leaf.y - r > view.maxY + extra) continue;
      out.push(leaf);
    }
    return out;
  }

  function queryTwigs(index, view, pad) {
    if (!index || !view) return [];
    var extra = pad == null ? VIEW_PAD : pad;
    var raw = queryCells(index.twigs, index.cell, view.minX, view.minY, view.maxX, view.maxY, extra);
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i];
      if (!item || seen[item.id]) continue;
      seen[item.id] = 1;
      if (item.maxX < view.minX - extra || item.minX > view.maxX + extra) continue;
      if (item.maxY < view.minY - extra || item.minY > view.maxY + extra) continue;
      out.push(item);
    }
    return out;
  }

  /**
   * Candidate leaves near a world point. Hit testing then uses drawn geometry
   * on this short list, never a scan of every leaf.
   */
  function queryPoint(index, x, y, pad) {
    if (!index) return [];
    var reach = (pad == null ? 36 : pad) + (index.maxRadius || 0);
    return queryLeaves(index, { minX: x, minY: y, maxX: x, maxY: y }, reach);
  }

  function angleBucket(rot) {
    var deg = ((rot % 360) + 360) % 360;
    return Math.floor(deg / (360 / ANGLE_BUCKETS)) % ANGLE_BUCKETS;
  }

  function atlasKey(state, bucket) {
    return (state || 'level2') + '|' + bucket;
  }

  function dropAtlasOldest() {
    while (atlasOrder.length > ATLAS_MAX) {
      var old = atlasOrder.shift();
      delete atlas[old];
    }
  }

  /**
   * One offscreen sprite for (state, angleBucket). The atlas never grows past
   * ATLAS_MAX entries; the oldest sprite is dropped first.
   */
  function spriteFor(state, bucket) {
    var key = atlasKey(state, bucket);
    if (atlas[key]) return atlas[key];
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = ATLAS_SIZE;
    canvas.height = ATLAS_SIZE;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var fill = fillOf(state);
    ctx.translate(ATLAS_SIZE / 2, ATLAS_SIZE - 8);
    ctx.rotate((bucket + 0.5) * (Math.PI * 2 / ANGLE_BUCKETS) - Math.PI / 2);
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (state === 'soon' || state === 'pending') {
      ctx.ellipse(0, -18, 5, 16, 0, 0, Math.PI * 2);
    } else if (state === 'unpracticed' || state === 'ready' || state === 'practiced') {
      ctx.ellipse(0, -14, 8, 12, 0, 0, Math.PI * 2);
    } else if (state === 'level1') {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-16, -18, -10, -32);
      ctx.quadraticCurveTo(0, -24, 4, -34);
      ctx.quadraticCurveTo(10, -18, 0, 0);
    } else {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-22, -16, -18, -34);
      ctx.quadraticCurveTo(0, -28, 18, -34);
      ctx.quadraticCurveTo(22, -16, 0, 0);
    }
    ctx.fill();
    atlas[key] = canvas;
    atlasOrder.push(key);
    atlasBuilds += 1;
    dropAtlasOldest();
    return canvas;
  }

  function atlasSize() {
    return atlasOrder.length;
  }

  function ensureCanvas(stage) {
    if (!stage) return null;
    var svg = stage.querySelector('#ginkgoTree');
    var world = svg && svg.querySelector('#treeWorld');
    if (!world) return stage.querySelector('#ginkgoLeafCanvas');
    var host = world.querySelector('#ginkgoLeafFo');
    if (!host) {
      host = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
      host.id = 'ginkgoLeafFo';
      host.setAttribute('pointer-events', 'none');
      var canvas = document.createElement('canvas');
      canvas.id = 'ginkgoLeafCanvas';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      var labels = world.querySelector('#labelLayers');
      if (labels) world.insertBefore(host, labels);
      else world.appendChild(host);
    }
    return host.querySelector('#ginkgoLeafCanvas');
  }

  function hideCanvas(stage) {
    var host = stage && (stage.querySelector('#ginkgoLeafFo') || stage.querySelector('#ginkgoLeafCanvas'));
    var canvas = stage && stage.querySelector('#ginkgoLeafCanvas');
    if (host && host.id === 'ginkgoLeafFo' && host.getAttribute('display') !== 'none') {
      host.setAttribute('display', 'none');
    }
    if (!canvas) return;
    if (canvas.style.display !== 'none') canvas.style.display = 'none';
    /* Keep the backing store. Zeroing it makes the next overview paint
       reallocate a viewport canvas on the filter-restore frame. */
  }

  function stateOfLeaf(leaf, options) {
    if (options && typeof options.stateOfLeaf === 'function') return options.stateOfLeaf(leaf);
    var shootId = leaf.shootId;
    var row = options && options.states && shootId && options.states[shootId];
    var state = row && row[leaf.index];
    return typeof state === 'string' && state ? state : 'level2';
  }

  /**
   * Paint far or mid leaves onto the viewport canvas. Only the queried
   * visible set is drawn. Far zoom merges each visible twig into one cluster.
   * options.viewW and options.viewH, when both are greater than 1, size the
   * canvas. Callers that already measured the SVG pass those values so this
   * paint does not read clientWidth and flush layout again.
   */
  function paintCanvas(stage, svg, model, options) {
    var canvas = ensureCanvas(stage);
    if (!canvas || !model || !options) return lastPaint;
    var view = options.view;
    var zoom = options.zoom || 1;
    var cam = options.camera || { x: 0, y: 0, k: zoom };
    var sized = options.viewW > 1 && options.viewH > 1;
    var w = sized ? options.viewW : Math.max(1, svg && svg.clientWidth || stage.clientWidth || 1);
    var h = sized ? options.viewH : Math.max(1, svg && svg.clientHeight || stage.clientHeight || 1);
    var host = canvas.parentNode;
    var k = cam.k || 1;
    if (host && host.id === 'ginkgoLeafFo') {
      host.removeAttribute('display');
      var fox = String((0 - cam.x) / k);
      var foy = String((0 - cam.y) / k);
      var fow = String(w / k);
      var foh = String(h / k);
      if (host.getAttribute('x') !== fox) host.setAttribute('x', fox);
      if (host.getAttribute('y') !== foy) host.setAttribute('y', foy);
      if (host.getAttribute('width') !== fow) host.setAttribute('width', fow);
      if (host.getAttribute('height') !== foh) host.setAttribute('height', foh);
      var labels = host.parentNode && host.parentNode.querySelector('#labelLayers');
      if (labels && host.nextSibling !== labels) host.parentNode.insertBefore(host, labels);
    }
    var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (!(k > 0)) k = 1;
    if (canvas.style.display !== 'block') canvas.style.display = 'block';
    if (canvas.style.width !== '100%') canvas.style.width = '100%';
    if (canvas.style.height !== '100%') canvas.style.height = '100%';
    var nextW = Math.max(1, Math.round(w * dpr));
    var nextH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== nextW) canvas.width = nextW;
    if (canvas.height !== nextH) canvas.height = nextH;
    var ctx = canvas.getContext('2d');
    if (!ctx) return lastPaint;
    /* The foreign object lives in the camera-scaled world, so draw in world
       units. The camera transform then maps those units onto the viewport. */
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * cam.x, dpr * cam.y);
    ctx.clearRect((0 - cam.x) / k, (0 - cam.y) / k, w / k, h / k);
    var index = model.leafIndex;
    var lod = lodForModel(model, zoom);
    var cacheKey = [
      lod,
      cam.x, cam.y, cam.k,
      nextW, nextH,
      options.stateGen || '',
      index && index.count || 0
    ].join('|');
    var cached = null;
    var cachedSlot = null;
    for (var ci = 0; ci < canvasCaches.length; ci++) {
      if (canvasCaches[ci].key === cacheKey && canvasCaches[ci].canvas.width === nextW && canvasCaches[ci].canvas.height === nextH) {
        cached = canvasCaches[ci].canvas;
        cachedSlot = canvasCaches[ci];
        break;
      }
    }
    if (cached) {
      if (options.pinCache) pinnedCanvas = cachedSlot;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cached, 0, 0);
      lastPaint = {
        lod: lod,
        queried: lastPaint.queried,
        painted: lastPaint.painted,
        clusters: lastPaint.clusters,
        atlasEntries: atlasOrder.length
      };
      return lastPaint;
    }
    var queried = 0;
    var painted = 0;
    var clusters = 0;
    if (lod === 'far') {
      var twigs = queryTwigs(index, view, VIEW_PAD);
      queried = twigs.length;
      for (var t = 0; t < twigs.length; t++) {
        var item = twigs[t];
        var leaves = item.leaves || [];
        if (!leaves.length) continue;
        var counts = Object.create(null);
        var best = 'level2';
        var bestN = 0;
        var sx = 0;
        var sy = 0;
        var n = 0;
        for (var i = 0; i < leaves.length; i++) {
          var leaf = leaves[i];
          var st = stateOfLeaf(leaf, options);
          counts[st] = (counts[st] || 0) + 1;
          if (counts[st] > bestN) {
            bestN = counts[st];
            best = st;
          }
          sx += leaf.x;
          sy += leaf.y;
          n += 1;
        }
        if (!n) continue;
        var px = sx / n;
        var py = sy / n;
        var radius = Math.max(2.2, Math.min(9, 1.6 + Math.sqrt(n) * 1.4)) / k;
        ctx.beginPath();
        ctx.fillStyle = fillOf(best);
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        clusters += 1;
        painted += 1;
      }
    } else if (lod === 'mid') {
      var visible = queryLeaves(index, view, VIEW_PAD);
      queried = visible.length;
      for (var v = 0; v < visible.length; v++) {
        var mid = visible[v];
        var state = stateOfLeaf(mid, options);
        var sprite = spriteFor(state, angleBucket(mid.rot || 0));
        var size = Math.max(6, leafPx(mid, zoom) * 0.55) / k;
        if (sprite) ctx.drawImage(sprite, mid.x - size / 2, mid.y - size, size, size);
        else {
          ctx.fillStyle = fillOf(state);
          ctx.beginPath();
          ctx.arc(mid.x, mid.y, Math.max(2 / k, size / 3), 0, Math.PI * 2);
          ctx.fill();
        }
        painted += 1;
      }
    }
    lastPaint = {
      lod: lod,
      queried: queried,
      painted: painted,
      clusters: clusters,
      atlasEntries: atlasOrder.length
    };
    var slot = null;
    for (var si = 0; si < canvasCaches.length; si++) {
      if (canvasCaches[si].key === cacheKey) slot = canvasCaches[si];
    }
    if (!slot) {
      slot = { key: cacheKey, canvas: document.createElement('canvas') };
      canvasCaches.push(slot);
      if (canvasCaches.length > CANVAS_CACHE_MAX) {
        var evict = 0;
        if (canvasCaches[0] === pinnedCanvas && canvasCaches.length > 1) evict = 1;
        canvasCaches.splice(evict, 1);
      }
    }
    if (options.pinCache) pinnedCanvas = slot;
    if (slot.canvas.width !== nextW) slot.canvas.width = nextW;
    if (slot.canvas.height !== nextH) slot.canvas.height = nextH;
    var cacheCtx = slot.canvas.getContext('2d');
    if (cacheCtx) {
      cacheCtx.setTransform(1, 0, 0, 1, 0, 0);
      cacheCtx.clearRect(0, 0, nextW, nextH);
      cacheCtx.drawImage(canvas, 0, 0);
      slot.key = cacheKey;
    }
    return lastPaint;
  }

  function paintSnapshot() {
    return {
      lod: lastPaint.lod,
      queried: lastPaint.queried,
      painted: lastPaint.painted,
      clusters: lastPaint.clusters,
      atlasEntries: atlasOrder.length,
      atlasBuilds: atlasBuilds,
      atlasMax: ATLAS_MAX
    };
  }

  /**
   * Synthetic catalog with `count` leaves. Chapters stay few so twig DOM
   * stays small while leaf count grows to 10k or 100k.
   */
  function stressCatalog(count) {
    var n = Math.max(1, count | 0);
    var per = n >= 100000 ? 250 : 100;
    var chapters = [];
    var left = n;
    var c = 0;
    while (left > 0) {
      var take = Math.min(per, left);
      var skills = [];
      for (var i = 0; i < take; i++) skills.push('stress-' + n + '-' + c + '-' + i);
      chapters.push({ id: 'stress-ch-' + c, title: 'Stress ' + c, skills: skills });
      left -= take;
      c += 1;
    }
    var shootLen = Math.max(800, 40 + chapters.length * 28);
    return {
      shape: {
        version: 1,
        leaf_scale: 8,
        trunk: { height: 520, base_half_width: 36, top_half_width: 12 },
        limbs: [{ id: 'stress-limb', discipline: 'Stress', base_t: 0.62, side: 'left', angle: 38, length: 360, bend: -16 }],
        shoots: [{ id: 'stress-shoot', limb: 'stress-limb', t: 0.5, angle: 6, length: shootLen, course: 'stress-course' }]
      },
      chapters: { 'stress-course': chapters },
      labels: { 'stress-course': 'Stress' }
    };
  }

  function percentile(samples, p) {
    if (!samples || !samples.length) return 0;
    var sorted = samples.slice().sort(function (a, b) { return a - b; });
    var idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
    return sorted[idx];
  }

  root.GinkgoScale = {
    LEAF_CELL: LEAF_CELL,
    ATLAS_MAX: ATLAS_MAX,
    FAR_PX: FAR_PX,
    NEAR_PX: NEAR_PX,
    VIEW_PAD: VIEW_PAD,
    fillOf: fillOf,
    leafPx: leafPx,
    lodTier: lodTier,
    lodForModel: lodForModel,
    buildIndex: buildIndex,
    queryLeaves: queryLeaves,
    queryTwigs: queryTwigs,
    queryPoint: queryPoint,
    spriteFor: spriteFor,
    atlasSize: atlasSize,
    ensureCanvas: ensureCanvas,
    hideCanvas: hideCanvas,
    paintCanvas: paintCanvas,
    paintSnapshot: paintSnapshot,
    stressCatalog: stressCatalog,
    percentile: percentile,
    stateOfLeaf: stateOfLeaf
  };
})(typeof window !== 'undefined' ? window : globalThis);
