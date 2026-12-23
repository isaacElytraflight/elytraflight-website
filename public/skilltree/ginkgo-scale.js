/* Ginkgo Phase 7 scale helpers. Loaded on the default view after the split ginkgo-render modules.
   Spatial grid, three-tier LOD, a bounded sprite atlas, and a viewport canvas.
   The editor never loads this file, so its full SVG leaf DOM stays unchanged. */
(function (root) {
  'use strict';

  var LEAF_CELL = 120;
  var ATLAS_MAX = 192;
  /* Symbol viewBox of the near-LOD `<use>` leaf. Petiole is the origin. */
  var SPRITE_W = 128;
  var SPRITE_H = 76;
  var SPRITE_OX = 64;
  var SPRITE_OY = 66;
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

  function leafWorldScale(leaf) {
    var scale = leaf && isFinite(leaf.scale) ? Math.abs(leaf.scale) : 0.044;
    return scale > 0 ? scale : 0.044;
  }

  function leafPx(leaf, zoom) {
    return leafWorldScale(leaf) * SPRITE_W * (zoom || 1);
  }

  /**
   * Where a symbol-space point lands under the mid-LOD sprite.
   * Same translate / rotate / scale as the near-LOD leaf: petiole at the
   * leaf, one symbol unit equals `leaf.scale` world units, rotation clockwise
   * about the petiole. `sx` and `sy` are symbol units. Returns a world point.
   */
  function midSymbolPoint(leaf, sx, sy) {
    var s = leafWorldScale(leaf);
    var lx = sx * s;
    var ly = sy * s;
    var rad = ((leaf && leaf.rot) || 0) * Math.PI / 180;
    var c = Math.cos(rad);
    var sn = Math.sin(rad);
    return {
      x: leaf.x + lx * c - ly * sn,
      y: leaf.y + lx * sn + ly * c
    };
  }

  /**
   * World placement of the mid-LOD sprite for `leaf`.
   * `width` and `height` are the symbol box in world units, matching the
   * near-LOD `<use>`. Returns the petiole, rotation, and sprite box.
   */
  function midLeafPlacement(leaf) {
    var s = leafWorldScale(leaf);
    return {
      x: leaf.x,
      y: leaf.y,
      rot: (leaf && leaf.rot) || 0,
      scale: s,
      width: SPRITE_W * s,
      height: SPRITE_H * s
    };
  }

  /**
   * LOD tier from the drawn leaf size in CSS pixels.
   * Far: leaf sprites, or a small leaf stamp when a sprite would be sub-pixel.
   * Mid: atlas sprites. Near: interactive DOM.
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

  function atlasKey(state) {
    return state || 'level2';
  }

  function spritePaths() {
    var render = root.GinkgoRender;
    if (!render || typeof render.leafPaths !== 'function' || typeof Path2D !== 'function') return null;
    return render.leafPaths();
  }

  /** Fill one unrotated leaf in symbol space. The petiole sits at the origin. */
  function paintSpriteLeaf(ctx, state) {
    var paths = spritePaths();
    var fill = fillOf(state);
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#4a3018';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    if (paths && (state === 'soon' || state === 'pending') && paths.bud) {
      ctx.fill(paths.bud);
      if (paths.budPetiole) ctx.stroke(paths.budPetiole);
      return;
    }
    if (paths && (state === 'unpracticed' || state === 'ready') && paths.closed) {
      ctx.fill(paths.closed);
      if (paths.closedPetiole) ctx.stroke(paths.closedPetiole);
      return;
    }
    if (paths && state === 'practiced' && paths.burst) {
      ctx.fill(paths.burst);
      return;
    }
    if (paths && state === 'level1' && paths.half) {
      ctx.fill(paths.half);
      if (paths.petiole) ctx.stroke(paths.petiole);
      return;
    }
    if (paths && paths.blade && state !== 'soon' && state !== 'pending' && state !== 'unpracticed' && state !== 'ready' && state !== 'practiced' && state !== 'level1') {
      ctx.fill(paths.blade);
      if (paths.petiole) ctx.stroke(paths.petiole);
      return;
    }
    ctx.beginPath();
    if (state === 'soon' || state === 'pending') {
      ctx.ellipse(0, -32, 8, 28, 0, 0, Math.PI * 2);
    } else if (state === 'unpracticed' || state === 'ready') {
      ctx.ellipse(0, -32, 12, 24, 0, 0, Math.PI * 2);
    } else if (state === 'practiced') {
      ctx.ellipse(0, -30, 16, 22, 0, 0, Math.PI * 2);
    } else if (state === 'level1') {
      ctx.moveTo(0, -16);
      ctx.quadraticCurveTo(-26, -24, -20, -46);
      ctx.quadraticCurveTo(0, -36, 20, -46);
      ctx.quadraticCurveTo(26, -24, 0, -16);
    } else {
      ctx.moveTo(0, -16);
      ctx.quadraticCurveTo(-48, -22, -53, -34);
      ctx.quadraticCurveTo(-30, -54, 0, -44);
      ctx.quadraticCurveTo(30, -54, 53, -34);
      ctx.quadraticCurveTo(48, -22, 0, -16);
    }
    ctx.fill();
  }

  function dropAtlasOldest() {
    while (atlasOrder.length > ATLAS_MAX) {
      var old = atlasOrder.shift();
      delete atlas[old];
    }
  }

  /**
   * One offscreen sprite for a leaf state, drawn unrotated in symbol space.
   * Rotation is applied when the sprite is painted so it matches the near-LOD
   * leaf instead of a 22.5° bucket. The atlas never grows past ATLAS_MAX
   * entries; the oldest sprite is dropped first.
   */
  function spriteFor(state) {
    var key = atlasKey(state);
    if (atlas[key]) return atlas[key];
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = SPRITE_W;
    canvas.height = SPRITE_H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(1, 0, 0, 1, SPRITE_OX, SPRITE_OY);
    paintSpriteLeaf(ctx, key);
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
   * Draw one leaf sprite, rotated about the petiole, in the current camera.
   * `place` is `midLeafPlacement(leaf)`. Restores nothing; the caller resets
   * the camera transform after a batch of leaves.
   */
  function paintSpriteAt(ctx, sprite, place, cam, k, dpr) {
    var rad = place.rot * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    ctx.setTransform(
      dpr * k * cos, dpr * k * sin,
      -dpr * k * sin, dpr * k * cos,
      dpr * (cam.x + k * place.x), dpr * (cam.y + k * place.y)
    );
    ctx.drawImage(
      sprite,
      -SPRITE_OX * place.scale,
      -SPRITE_OY * place.scale,
      place.width,
      place.height
    );
  }

  /**
   * Small leaf-shaped stamp in world units, oriented by `leaf.rot`.
   * Used at far LOD when the atlas sprite would land below one CSS pixel.
   * The path is the same fan as the sprite fallback, scaled by leaf size.
   */
  function paintLeafStamp(ctx, leaf, state, cam, k, dpr) {
    var place = midLeafPlacement(leaf);
    var rad = place.rot * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    ctx.setTransform(
      dpr * k * cos, dpr * k * sin,
      -dpr * k * sin, dpr * k * cos,
      dpr * (cam.x + k * place.x), dpr * (cam.y + k * place.y)
    );
    ctx.fillStyle = fillOf(state);
    ctx.beginPath();
    ctx.moveTo(0, -16 * place.scale);
    ctx.quadraticCurveTo(-48 * place.scale, -22 * place.scale, -53 * place.scale, -34 * place.scale);
    ctx.quadraticCurveTo(-30 * place.scale, -54 * place.scale, 0, -44 * place.scale);
    ctx.quadraticCurveTo(30 * place.scale, -54 * place.scale, 53 * place.scale, -34 * place.scale);
    ctx.quadraticCurveTo(48 * place.scale, -22 * place.scale, 0, -16 * place.scale);
    ctx.fill();
  }

  /**
   * Far-LOD leaf stamp in world units, drawn under the camera transform.
   * Avoids a per-leaf canvas transform so a 100k overview stays bounded.
   * The fan matches the sprite outline and keeps `leaf.rot` and state color.
   */
  function paintFarStamp(ctx, leaf, state) {
    var s = leafWorldScale(leaf);
    var rad = ((leaf && leaf.rot) || 0) * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    function wx(sx, sy) {
      return leaf.x + (sx * s) * cos - (sy * s) * sin;
    }
    function wy(sx, sy) {
      return leaf.y + (sx * s) * sin + (sy * s) * cos;
    }
    ctx.fillStyle = fillOf(state);
    ctx.beginPath();
    ctx.moveTo(wx(0, -16), wy(0, -16));
    ctx.quadraticCurveTo(wx(-48, -22), wy(-48, -22), wx(-53, -34), wy(-53, -34));
    ctx.quadraticCurveTo(wx(-30, -54), wy(-30, -54), wx(0, -44), wy(0, -44));
    ctx.quadraticCurveTo(wx(30, -54), wy(30, -54), wx(53, -34), wy(53, -34));
    ctx.quadraticCurveTo(wx(48, -22), wy(48, -22), wx(0, -16), wy(0, -16));
    ctx.fill();
  }

  /**
   * Paint one mid-LOD leaf with the atlas sprite, or a stamp when the sprite
   * is missing. Far LOD uses `paintFarStamp` so large catalogs stay cheap.
   */
  function paintLodLeaf(ctx, leaf, state, cam, k, dpr, zoom) {
    var place = midLeafPlacement(leaf);
    var sprite = spriteFor(state);
    if (sprite) {
      paintSpriteAt(ctx, sprite, place, cam, k, dpr);
      return;
    }
    paintLeafStamp(ctx, leaf, state, cam, k, dpr);
  }

  /**
   * Paint far or mid leaves onto the viewport canvas. Only the queried
   * visible set is drawn. Far and mid both draw leaf shapes at each leaf's
   * real position, rotation, and state. options.viewW and options.viewH, when
   * both are greater than 1, size the canvas. Callers that already measured
   * the SVG pass those values so this paint does not read clientWidth and
   * flush layout again.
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
      var farLeaves = queryLeaves(index, view, VIEW_PAD);
      queried = farLeaves.length;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * cam.x, dpr * cam.y);
      /* Atlas sprites stay readable on the live catalog. A 10k/100k overview
         cannot afford a transform and drawImage per leaf, so those paints
         use the leaf stamp. Sub-pixel leaves always take the stamp. */
      var farSprites = farLeaves.length <= 4000;
      for (var f = 0; f < farLeaves.length; f++) {
        var farLeaf = farLeaves[f];
        var farState = stateOfLeaf(farLeaf, options);
        if (farSprites && leafPx(farLeaf, zoom) >= 1) {
          paintLodLeaf(ctx, farLeaf, farState, cam, k, dpr, zoom);
          ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * cam.x, dpr * cam.y);
        } else {
          paintFarStamp(ctx, farLeaf, farState);
        }
        painted += 1;
      }
    } else if (lod === 'mid') {
      var visible = queryLeaves(index, view, VIEW_PAD);
      queried = visible.length;
      for (var v = 0; v < visible.length; v++) {
        var item = visible[v];
        paintLodLeaf(ctx, item, stateOfLeaf(item, options), cam, k, dpr, zoom);
        painted += 1;
      }
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * cam.x, dpr * cam.y);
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
    leafWorldScale: leafWorldScale,
    midSymbolPoint: midSymbolPoint,
    midLeafPlacement: midLeafPlacement,
    SPRITE_W: SPRITE_W,
    SPRITE_H: SPRITE_H,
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
