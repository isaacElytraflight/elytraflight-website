/* Ginkgo renderer pan and zoom viewport snapshots.
   Loads after ginkgo-render-decor.js.
   This file does not read progress, Supabase, or the live layout.
*/
(function (root) {
  'use strict';

  var C = root.__GinkgoRenderCore;
  if (!C) throw new Error('ginkgo-render-layout.js must load first');

  var METRICS = C.METRICS;
  var LEAF_SCALE_MIN = C.LEAF_SCALE_MIN;
  var LEAF_SCALE_MAX = C.LEAF_SCALE_MAX;
  var TWIG_ANGLE = C.TWIG_ANGLE;
  var TWIG_LENGTH_JITTER = C.TWIG_LENGTH_JITTER;
  var LEAF_ANGLE = C.LEAF_ANGLE;
  var DETAIL_PX = C.DETAIL_PX;
  var DECOR_OPACITY = C.DECOR_OPACITY;
  var DECOR_OPACITY_NIGHT = C.DECOR_OPACITY_NIGHT;
  var DECOR_CACHE_MAX = C.DECOR_CACHE_MAX;
  var DECOR_STATES = C.DECOR_STATES;
  var DECOR_REAL_REACH = C.DECOR_REAL_REACH;
  var DECOR_SELF_REACH = C.DECOR_SELF_REACH;
  var frameWork = C.frameWork;
  var decorStates = C.decorStates;
  var decorMemo = C.decorMemo;
  var STYLE_KEYS = C.STYLE_KEYS;
  var STYLE_DEFAULTS = C.STYLE_DEFAULTS;
  var STYLE_LIMITS = C.STYLE_LIMITS;
  var CM_PER_UNIT = C.CM_PER_UNIT;
  var PETIOLE_BASE = C.PETIOLE_BASE;
  var SYMBOL_BOX = C.SYMBOL_BOX;
  var FAN_CENTROID = C.FAN_CENTROID;
  var BLADE = C.BLADE;
  var VEINS = C.VEINS;
  var PETIOLE = C.PETIOLE;
  var LEAF_INK_HEIGHT = C.LEAF_INK_HEIGHT;
  var SIMPLE_BLADE = C.SIMPLE_BLADE;
  var SIMPLE_PETIOLE = C.SIMPLE_PETIOLE;
  var BUD_PETIOLE = C.BUD_PETIOLE;
  var BUD_BODY = C.BUD_BODY;
  var BUD_SCALES = C.BUD_SCALES;
  var CLOSED_PETIOLE = C.CLOSED_PETIOLE;
  var CLOSED_BODY = C.CLOSED_BODY;
  var CLOSED_SCALES = C.CLOSED_SCALES;
  var BURST_PETIOLE = C.BURST_PETIOLE;
  var BURST_SCALES = C.BURST_SCALES;
  var BURST_TIPS = C.BURST_TIPS;
  var HALF_PETIOLE = C.HALF_PETIOLE;
  var HALF_BLADE = C.HALF_BLADE;
  var HALF_VEINS = C.HALF_VEINS;
  var SPARKLES = C.SPARKLES;
  var SPARKLE_R = C.SPARKLE_R;
  var spriteCache = C.spriteCache;
  var STAGE_LIST = C.STAGE_LIST;
  var leafShells = C.leafShells;
  var worldIndexCache = C.worldIndexCache;
  var LABEL_EDGES = C.LABEL_EDGES;
  var LABEL_HYST = C.LABEL_HYST;
  var labelCache = C.labelCache;
  var BADGE_PAD = C.BADGE_PAD;
  var BADGE_ICON = C.BADGE_ICON;
  var BADGE_GAP = C.BADGE_GAP;
  var BADGE_H = C.BADGE_H;
  var BADGE_FONT = C.BADGE_FONT;
  var nearScratch = C.nearScratch;
  var BADGE_NUDGE = C.BADGE_NUDGE;
  var sparkle = C.sparkle;

  /* Overview pans blit one image instead of repainting every leaf.
     The cap is the whole tree at this zoom, so a zoomed-in view stays vector. */
  var PAN_BITMAP_MAX_EDGE = 4096;
  var PAN_BITMAP_MAX_PIXELS = 2560 * 1440 * 2;
  var panStates = typeof WeakMap === 'function' ? new WeakMap() : null;

  function panState(svg) {
    if (!svg || !panStates) return null;
    var state = panStates.get(svg);
    if (!state) {
      state = {
        token: 0,
        sig: '',
        url: '',
        box: null,
        pixels: 0,
        ready: false,
        pending: null,
        builds: 0,
        image: null,
        hidWorld: false
      };
      panStates.set(svg, state);
    }
    return state;
  }

  function panBox(bounds) {
    var pad = 16;
    return {
      minX: bounds.minX - pad,
      minY: bounds.minY - pad,
      maxX: bounds.maxX + pad,
      maxY: bounds.maxY + pad
    };
  }

  function unionBox(box, rect) {
    if (!rect) return box;
    if (!box) return { minX: rect.minX, minY: rect.minY, maxX: rect.maxX, maxY: rect.maxY };
    return {
      minX: Math.min(box.minX, rect.minX),
      minY: Math.min(box.minY, rect.minY),
      maxX: Math.max(box.maxX, rect.maxX),
      maxY: Math.max(box.maxY, rect.maxY)
    };
  }

  function badgeWorldRect(node) {
    var bb = null;
    try { bb = node.getBBox(); } catch (err) { bb = null; }
    if (bb && bb.width > 0 && bb.height > 0) {
      return { minX: bb.x, minY: bb.y, maxX: bb.x + bb.width, maxY: bb.y + bb.height };
    }
    var x0 = parseFloat(node.getAttribute('data-x0'));
    var y0 = parseFloat(node.getAttribute('data-y0'));
    var x1 = parseFloat(node.getAttribute('data-x1'));
    var y1 = parseFloat(node.getAttribute('data-y1'));
    if (!(x1 > x0) || !(y1 > y0)) return null;
    return { minX: x0, minY: y0, maxX: x1, maxY: y1 };
  }

  /**
   * World box of the label badges an overview snapshot keeps.
   * Fading layers are omitted, matching `panMarkup`. `svg` is the tree svg.
   * Returns a bounds object, or null when no badge is measurable.
   */
  function labelLayerBox(svg) {
    if (!svg || !svg.querySelector) return null;
    var host = svg.querySelector('#labelLayers');
    if (!host) return null;
    var layers = host.querySelectorAll('.label-layer');
    var box = null;
    for (var i = 0; i < layers.length; i++) {
      var layer = layers[i];
      if (layer.getAttribute('data-fading') === '1') continue;
      var badges = layer.querySelectorAll('.label-badge');
      for (var b = 0; b < badges.length; b++) {
        var node = badges[b];
        if (node.getAttribute('display') === 'none') continue;
        box = unionBox(box, badgeWorldRect(node));
      }
    }
    return box;
  }

  /**
   * Overview bitmap bounds: padded tree geometry unioned with padded badges.
   * `bounds` is `model.bounds`. `svg` may be omitted when labels are absent.
   * Returns a bounds object.
   */
  function overviewBox(bounds, svg) {
    var box = panBox(bounds);
    var labels = labelLayerBox(svg);
    if (!labels) return box;
    var pad = 16;
    return {
      minX: Math.min(box.minX, labels.minX - pad),
      minY: Math.min(box.minY, labels.minY - pad),
      maxX: Math.max(box.maxX, labels.maxX + pad),
      maxY: Math.max(box.maxY, labels.maxY + pad)
    };
  }

  function panPixels(box, zoom, dpr) {
    var w = Math.ceil((box.maxX - box.minX) * zoom * dpr);
    var h = Math.ceil((box.maxY - box.minY) * zoom * dpr);
    if (!(w > 1) || !(h > 1)) return null;
    if (w > PAN_BITMAP_MAX_EDGE || h > PAN_BITMAP_MAX_EDGE) return null;
    if (w * h > PAN_BITMAP_MAX_PIXELS) return null;
    return { w: w, h: h };
  }

  /**
   * True when a raster of the whole tree at this zoom and device pixel ratio
   * stays inside the overview bitmap cap. Zoomed-in views return false.
   * `model` is a layout result, `zoom` is the camera scale, `dpr` defaults
   * to the current device ratio. `svg`, when given, expands the raster so
   * visible label badges are inside it. Returns a boolean.
   */
  function panBitmapEligible(model, zoom, dpr, svg) {
    if (!model || !model.bounds || !(zoom > 0)) return false;
    var ratio = dpr > 0 ? dpr : C.deviceRatio();
    return !!panPixels(overviewBox(model.bounds, svg), zoom, ratio);
  }

  function panSignature(zoom, options, svg) {
    options = options || {};
    var dpr = options.dpr > 0 ? options.dpr : C.deviceRatio();
    var reduced = options.reducedMotion ? '1' : '0';
    var night = C.labelNight() ? '1' : '0';
    var w = options.viewW || 0;
    var h = options.viewH || 0;
    return night + '|' + reduced + '|' + dpr.toFixed(3) + '|' + Number(zoom).toFixed(4) + '|' + w + 'x' + h + '|m' + C.measureGen + '|d' + C.decorPanToken(svg);
  }

  function panMarkup(svg, box, px) {
    var defs = svg.querySelector('defs');
    var world = svg.querySelector('#treeWorld');
    if (!world) return '';
    var groups = world.querySelectorAll('.bud-sparkles');
    var parked = [];
    for (var i = 0; i < groups.length; i++) {
      parked.push({ node: groups[i], parent: groups[i].parentNode, next: groups[i].nextSibling });
      if (groups[i].parentNode) groups[i].parentNode.removeChild(groups[i]);
    }
    var hidden = world.style.display === 'none';
    if (hidden) world.style.display = '';
    /* A fade leaves the incoming layer at opacity 0 and animates it in.
       The snapshot should show the settled layer, then the live styles return. */
    var labelRestore = [];
    var host = world.querySelector('#labelLayers');
    if (host) {
      var layers = host.querySelectorAll('.label-layer');
      for (var n = 0; n < layers.length; n++) {
        var layer = layers[n];
        if (layer.getAttribute('data-fading') === '1') {
          labelRestore.push({ node: layer, parent: layer.parentNode, next: layer.nextSibling, hidden: true });
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        } else {
          labelRestore.push({ node: layer, opacity: layer.style.opacity, hidden: false });
          layer.style.opacity = '1';
        }
      }
    }
    var bw = box.maxX - box.minX;
    var bh = box.maxY - box.minY;
    var markup = '<svg xmlns="http://www.w3.org/2000/svg" width="' + px.w + '" height="' + px.h
      + '" viewBox="' + box.minX + ' ' + box.minY + ' ' + bw + ' ' + bh + '">'
      + (defs ? defs.outerHTML : '') + world.outerHTML + '</svg>';
    for (var r = 0; r < labelRestore.length; r++) {
      var item = labelRestore[r];
      if (item.hidden) {
        if (!item.parent) continue;
        if (item.next && item.next.parentNode === item.parent) item.parent.insertBefore(item.node, item.next);
        else item.parent.appendChild(item.node);
      } else {
        item.node.style.opacity = item.opacity;
      }
    }
    if (hidden) world.style.display = 'none';
    for (var j = 0; j < parked.length; j++) {
      var spot = parked[j];
      if (!spot.parent) continue;
      if (spot.next && spot.next.parentNode === spot.parent) spot.parent.insertBefore(spot.node, spot.next);
      else spot.parent.appendChild(spot.node);
    }
    return markup;
  }

  function bitmapHasInk(ctx, w, h) {
    var stepX = Math.max(1, Math.floor(w / 40));
    var stepY = Math.max(1, Math.floor(h / 40));
    var ink = 0;
    for (var y = 0; y < h; y += stepY) {
      var row = ctx.getImageData(0, y, w, 1).data;
      for (var x = 0; x < w; x += stepX) {
        if (row[(x * 4) + 3] > 12) ink += 1;
      }
      if (ink >= 8) return true;
    }
    return false;
  }

  function rasterizeMarkup(markup, w, h, checkInk) {
    return new Promise(function (resolve, reject) {
      var blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('bitmap'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        /* Zoom snapshots can include blob sparkle sprites, which taint the
           canvas. Those bitmaps are only displayed, never read back. */
        if (checkInk !== false) {
          try {
            if (!bitmapHasInk(ctx, w, h)) {
              canvas.width = 0;
              canvas.height = 0;
              reject(new Error('bitmap'));
              return;
            }
          } catch (err) {
            canvas.width = 0;
            canvas.height = 0;
            reject(err);
            return;
          }
        }
        resolve(canvas);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('bitmap'));
      };
      img.src = url;
    });
  }

  function mountPanCanvas(svg, canvas) {
    canvas.className = 'ginkgo-pan-bitmap';
    canvas.id = 'ginkgoPanBitmap';
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.pointerEvents = 'none';
    canvas.style.transformOrigin = '0 0';
    canvas.style.display = 'none';
    if (svg.parentNode) svg.parentNode.insertBefore(canvas, svg);
    else document.body.appendChild(canvas);
  }

  function placePanCanvas(canvas, box, zoom, viewX, viewY) {
    var cssW = (box.maxX - box.minX) * zoom;
    var cssH = (box.maxY - box.minY) * zoom;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.style.transform = 'translate(' + (viewX + box.minX * zoom) + 'px,' + (viewY + box.minY * zoom) + 'px)';
  }

  function hidePanImage(svg, state) {
    if (state && state.image) state.image.style.display = 'none';
    if (state && state.hidWorld) {
      var world = svg && svg.querySelector('#treeWorld');
      if (world) world.style.display = '';
      state.hidWorld = false;
    }
    C.setDecorPanHidden(svg, false);
  }

  function dropPanCanvas(state) {
    if (!state || !state.image) return;
    state.image.width = 0;
    state.image.height = 0;
    if (state.image.parentNode) state.image.parentNode.removeChild(state.image);
    state.image = null;
  }

  /**
   * Drop the overview bitmap for `svg` and show the vector tree again.
   * A capture that resolves afterwards is ignored. Returns nothing.
   */
  function invalidatePanBitmap(svg) {
    if (!svg || !panStates) return;
    var state = panStates.get(svg);
    if (!state) return;
    state.token += 1;
    state.ready = false;
    state.sig = '';
    state.pending = null;
    state.box = null;
    state.pixels = 0;
    state.composited = false;
    hidePanImage(svg, state);
    dropPanCanvas(state);
  }

  /**
   * Rasterize the current vector tree once for later pans.
   * `svg` holds #treeWorld, `model` is the layout, `options` supplies zoom,
   * reducedMotion, dpr, viewW, and viewH. Resolves true when the bitmap
   * matches that signature, false when it is over the cap or superseded.
   */
  function ensurePanBitmap(svg, model, options) {
    options = options || {};
    var zoom = options.zoom || 1;
    var dpr = options.dpr > 0 ? options.dpr : C.deviceRatio();
    var state = panState(svg);
    if (!state || !panBitmapEligible(model, zoom, dpr, svg)) {
      invalidatePanBitmap(svg);
      return Promise.resolve(false);
    }
    var sig = panSignature(zoom, options, svg);
    if (state.ready && state.sig === sig && state.image && state.image.width > 0) return Promise.resolve(true);
    if (state.pending && state.pending.sig === sig) return state.pending.promise;
    if (state.pending) {
      state.token += 1;
      state.pending = null;
    }
    var box = overviewBox(model.bounds, svg);
    var px = panPixels(box, zoom, dpr);
    if (!px) {
      invalidatePanBitmap(svg);
      return Promise.resolve(false);
    }
    var markup = panMarkup(svg, box, px);
    if (!markup) return Promise.resolve(false);
    var token = state.token;
    state.builds += 1;
    var promise = rasterizeMarkup(markup, px.w, px.h).then(function (canvas) {
      if (state.token !== token) {
        canvas.width = 0;
        canvas.height = 0;
        return false;
      }
      if (state.image && state.image !== canvas) dropPanCanvas(state);
      var decorEntry = C.decorBitmapFor(svg, C.decorZoomBucket(zoom), C.labelNight());
      if (decorEntry) C.compositeDecor(canvas, box, decorEntry);
      state.composited = !!decorEntry;
      state.image = canvas;
      mountPanCanvas(svg, canvas);
      state.box = box;
      state.pixels = px.w * px.h;
      /* Fonts or a label remeasure can bump the signature while the SVG
         rasterizes. Stamp the signature that is current when the bitmap is
         ready so a finished capture still matches the view that asked for it. */
      state.sig = panSignature(zoom, options, svg);
      state.ready = true;
      state.pending = null;
      return true;
    }, function () {
      if (state.pending && state.pending.sig === sig) state.pending = null;
      return false;
    });
    state.pending = { sig: sig, promise: promise };
    return promise;
  }

  /**
   * Show (`on` true) or hide the cached overview bitmap.
   * Showing hides the vector world and counts as one blit, with no leaf walk.
   * `zoom` and `options` must match the capture. Returns whether the bitmap is shown.
   */
  function usePanBitmap(svg, model, zoom, on, options) {
    var state = svg && panStates && panStates.get(svg);
    if (!on) {
      hidePanImage(svg, state);
      return false;
    }
    if (!state || !state.ready || !state.image || state.image.width <= 0 || !state.box) return false;
    if (state.sig !== panSignature(zoom, options, svg)) return false;
    var box = state.box;
    placePanCanvas(state.image, box, zoom, options && options.viewX || 0, options && options.viewY || 0);
    state.image.style.display = '';
    C.setDecorPanHidden(svg, true);
    var world = svg.querySelector('#treeWorld');
    if (world && world.style.display !== 'none') {
      world.style.display = 'none';
      state.hidWorld = true;
    }
    C.frameWork.panBlits += 1;
    return true;
  }

  function panBitmapVisible(svg) {
    var state = svg && panStates && panStates.get(svg);
    var canvas = state && state.image;
    return !!(canvas && canvas.isConnected && canvas.style.display !== 'none' && canvas.width > 0);
  }

  function panBitmapReady(svg) {
    var state = svg && panStates && panStates.get(svg);
    return !!(state && state.ready && state.image && state.image.width > 0);
  }

  function panBitmapMatches(svg, zoom, options) {
    var state = svg && panStates && panStates.get(svg);
    if (!state || !state.ready) return false;
    return state.sig === panSignature(zoom, options, svg);
  }

  var zoomStates = typeof WeakMap === 'function' ? new WeakMap() : null;

  function zoomState(svg) {
    if (!svg || !zoomStates) return null;
    var state = zoomStates.get(svg);
    if (!state) {
      state = { token: 0, pending: null, slots: {}, hidWorld: false, shown: '' };
      zoomStates.set(svg, state);
    }
    return state;
  }

  function zoomSignature(svg, options) {
    var world = svg && svg.querySelector('#treeWorld');
    var cam = options && options.camera || {};
    return [
      cam.x, cam.y, cam.k,
      options && options.lod || '',
      world && world.dataset.ident || '',
      world && world.dataset.pose || '',
      world && world.dataset.stateGen || '',
      options && options.viewW || 0,
      options && options.viewH || 0
    ].join('|');
  }

  /** Tree identity, progress, and viewport size. Camera is left out so a sweep can scale one capture. */
  function zoomContentKey(svg, options) {
    var world = svg && svg.querySelector('#treeWorld');
    return [
      world && world.dataset.ident || '',
      world && world.dataset.pose || '',
      world && world.dataset.stateGen || '',
      options && options.viewW || 0,
      options && options.viewH || 0
    ].join('|');
  }

  function hideZoomImage(svg, state) {
    if (state && state.slots) {
      Object.keys(state.slots).forEach(function (lod) {
        var slot = state.slots[lod];
        if (slot && slot.image) slot.image.style.display = 'none';
      });
    }
    state && (state.shown = '');
    if (state && state.hidWorld) {
      var world = svg && svg.querySelector('#treeWorld');
      /* visibility, not display: tests and hit hooks still see the vector
         world, while the zoom frame skips painting it under the snapshot. */
      if (world) world.style.visibility = '';
      state.hidWorld = false;
    }
    if (state && state.focusLeaf && state.focusLeaf.isConnected && document.activeElement !== state.focusLeaf) {
      var active = document.activeElement;
      /* Restore focus only when the snapshot hid it. A Tab or click that moved
         focus while the snapshot was up keeps the new target. */
      var focusLost = !active || active === document.body || active === document.documentElement;
      if (focusLost && leafIsKeyboardStop(svg, state.focusLeaf) && state.focusLeaf.focus) {
        state.focusLeaf.focus({ preventScroll: true });
      } else if (focusLost) {
        /* Settle hides the snapshot before the draw marks the focused leaf
           kept. Hold that leaf and restore after the draw, and only if it
           is still a visible keyboard stop. */
        state.pendingFocus = state.focusLeaf;
      }
    }
    if (state) state.focusLeaf = null;
  }

  /** True when a leaf can take keyboard focus at the current LOD. */
  function leafIsKeyboardStop(svg, leaf) {
    if (!leaf || !leaf.isConnected || leaf.style.display === 'none') return false;
    var world = svg && svg.querySelector('#treeWorld');
    var band = world && world.dataset.lod;
    if (band && band !== 'near' && leaf.classList && leaf.classList.contains('leaf')
      && leaf.getAttribute('data-keep') !== '1') return false;
    return true;
  }

  /**
   * Restore a leaf focus that was waiting for the settle draw to mark it kept.
   * A leaf that LOD still hides stays unfocused.
   */
  function restoreZoomFocus(svg) {
    var state = svg && zoomStates && zoomStates.get(svg);
    if (!state || !state.pendingFocus) return;
    var leaf = state.pendingFocus;
    state.pendingFocus = null;
    var active = document.activeElement;
    var focusLost = !active || active === document.body || active === document.documentElement;
    if (focusLost && leafIsKeyboardStop(svg, leaf) && leaf.focus) leaf.focus({ preventScroll: true });
  }

  /**
   * Leaf key the settle draw must keep visible. Snapshot hide can drop focus
   * before that draw, so the pending leaf is included as well as the live one.
   */
  function zoomPendingFocusKey(svg) {
    var state = svg && zoomStates && zoomStates.get(svg);
    var leaf = state && state.pendingFocus;
    if (!leaf || !leaf.getAttribute) return '';
    return leaf.getAttribute('data-leaf') || '';
  }

  function dropZoomCanvas(slot) {
    if (!slot || !slot.image) return;
    slot.image.width = 0;
    slot.image.height = 0;
    if (slot.image.parentNode) slot.image.parentNode.removeChild(slot.image);
    slot.image = null;
    slot.ready = false;
  }

  /**
   * Drop the zoom snapshot and show the vector tree. A capture that finishes
   * later is ignored. Returns nothing.
   */
  function invalidateZoomBitmap(svg) {
    var state = svg && zoomStates && zoomStates.get(svg);
    if (!state) return;
    state.token += 1;
    state.pending = null;
    hideZoomImage(svg, state);
    Object.keys(state.slots || {}).forEach(function (lod) {
      dropZoomCanvas(state.slots[lod]);
    });
    state.slots = {};
  }

  function mountZoomCanvas(svg, canvas, lod) {
    canvas.className = 'ginkgo-zoom-bitmap';
    canvas.id = lod === 'near' || !lod ? 'ginkgoZoomBitmap' : 'ginkgoZoomBitmap-' + lod;
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.pointerEvents = 'none';
    canvas.style.transformOrigin = '0 0';
    canvas.style.display = 'none';
    canvas.style.willChange = 'transform';
    if (svg.parentNode) svg.parentNode.insertBefore(canvas, svg);
    else document.body.appendChild(canvas);
  }

  /**
   * Rasterize the current viewport once so a zoom sweep can GPU-scale that
   * snapshot. Resolves true when the bitmap matches `options.camera`.
   */
  function ensureZoomBitmap(svg, options) {
    options = options || {};
    var state = zoomState(svg);
    if (!state || !svg) return Promise.resolve(false);
    var cam = options.camera || {};
    if (!(cam.k > 0)) return Promise.resolve(false);
    var lod = options.lod || 'near';
    var slot = state.slots[lod] || (state.slots[lod] = { ready: false, image: null, cam: null, sig: '' });
    var sig = zoomSignature(svg, options);
    if (slot.ready && slot.sig === sig && slot.image && slot.image.width > 0) return Promise.resolve(true);
    if (state.pending && state.pending.sig === sig) return state.pending.promise;
    /* A newer signature supersedes an in-flight raster. The older completion
       sees the bumped token and drops its canvas. */
    state.token += 1;
    var w = Math.max(1, Math.round(options.viewW || svg.clientWidth || 1));
    var h = Math.max(1, Math.round(options.viewH || svg.clientHeight || 1));
    /* Sparkle sprites are blob URLs. Leaving them in the snapshot taints the
       canvas, and the ink check then throws. Park them for the serialize. */
    var parked = [];
    var sparks = svg.querySelectorAll('.bud-sparkles, image.bud-sparkle');
    for (var i = 0; i < sparks.length; i++) {
      parked.push({ node: sparks[i], parent: sparks[i].parentNode, next: sparks[i].nextSibling });
      if (sparks[i].parentNode) sparks[i].parentNode.removeChild(sparks[i]);
    }
    /* The standalone SVG image does not get page CSS. Mid and far hide leaves
       with a stylesheet rule, so bake that hide into the serialized markup
       instead of writing display on every leaf. */
    var worldNode = svg.querySelector('#treeWorld');
    var band = worldNode && worldNode.dataset.lod;
    var hideLeaves = (band === 'mid' || band === 'far')
      ? '<style>.leaf:not([data-keep="1"]){display:none}</style>'
      : '';
    var svgOpen = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h
      + '" viewBox="0 0 ' + w + ' ' + h + '">';
    /* Live order is wood, then the leaf canvas, then selection rings, then
       labels. One raster keeps that order. Capture-time leaves go on top,
       then the ring boxes and the settled label boxes are painted again. */
    /* A fade leaves the outgoing layer in the tree and the incoming layer at
       opacity 0. The snapshot keeps the settled labels, matching the pan blit. */
    var labelRestore = [];
    var labelHost = svg.querySelector('#labelLayers');
    if (labelHost) {
      var layers = labelHost.querySelectorAll('.label-layer');
      for (var ln = 0; ln < layers.length; ln++) {
        var layer = layers[ln];
        if (layer.getAttribute('data-fading') === '1') {
          labelRestore.push({ node: layer, parent: layer.parentNode, next: layer.nextSibling, hidden: true });
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        } else {
          labelRestore.push({ node: layer, opacity: layer.style.opacity, hidden: false });
          layer.style.opacity = '1';
        }
      }
    }
    var markup = svgOpen + hideLeaves + svg.innerHTML + '</svg>';
    /* Record label and selection-ring boxes now, in viewport pixels. The camera
       can move before the raster finishes. Live order is leaves, then rings,
       then labels. Badge and ring attributes are already world boxes. */
    var labelRects = [];
    var ringRects = [];
    var camK = cam.k;
    var badges = svg.querySelectorAll('#labelLayers .label-badge');
    for (var li = 0; li < badges.length; li++) {
      var badge = badges[li];
      if (badge.getAttribute('display') === 'none') continue;
      var x0 = parseFloat(badge.getAttribute('data-x0'));
      var y0 = parseFloat(badge.getAttribute('data-y0'));
      var x1 = parseFloat(badge.getAttribute('data-x1'));
      var y1 = parseFloat(badge.getAttribute('data-y1'));
      if (!(x1 > x0) || !(y1 > y0)) continue;
      labelRects.push({
        x: cam.x + x0 * camK - 2,
        y: cam.y + y0 * camK - 2,
        w: (x1 - x0) * camK + 4,
        h: (y1 - y0) * camK + 4
      });
    }
    var looseText = svg.querySelectorAll('#labelLayers text');
    for (var ti = 0; ti < looseText.length; ti++) {
      var textNode = looseText[ti];
      if (textNode.closest && textNode.closest('.label-badge')) continue;
      var tx = parseFloat(textNode.getAttribute('x'));
      var ty = parseFloat(textNode.getAttribute('y'));
      var font = parseFloat(textNode.getAttribute('font-size')) || 12;
      if (!isFinite(tx) || !isFinite(ty)) continue;
      var chars = (textNode.textContent || '').length;
      var tw = Math.max(font, chars * font * 0.62);
      var anchor = textNode.getAttribute('text-anchor') || 'start';
      var left = anchor === 'end' ? tx - tw : (anchor === 'middle' ? tx - tw / 2 : tx);
      labelRects.push({
        x: cam.x + left * camK - 2,
        y: cam.y + (ty - font) * camK - 2,
        w: tw * camK + 4,
        h: font * camK * 1.4 + 4
      });
    }
    var rings = svg.querySelectorAll('#ginkgoTargets .leaf-target');
    for (var gi = 0; gi < rings.length; gi++) {
      var ring = rings[gi];
      var rcx = parseFloat(ring.getAttribute('cx'));
      var rcy = parseFloat(ring.getAttribute('cy'));
      var rr = parseFloat(ring.getAttribute('r'));
      var stroke = parseFloat(ring.getAttribute('stroke-width')) || 0;
      if (!isFinite(rcx) || !isFinite(rcy) || !(rr > 0)) continue;
      var reach = (rr + stroke / 2) * camK + 2;
      ringRects.push({
        x: cam.x + rcx * camK - reach,
        y: cam.y + rcy * camK - reach,
        w: reach * 2,
        h: reach * 2
      });
    }
    for (var lr = 0; lr < labelRestore.length; lr++) {
      var labelItem = labelRestore[lr];
      if (labelItem.hidden) {
        if (!labelItem.parent) continue;
        if (labelItem.next && labelItem.next.parentNode === labelItem.parent) labelItem.parent.insertBefore(labelItem.node, labelItem.next);
        else labelItem.parent.appendChild(labelItem.node);
      } else {
        labelItem.node.style.opacity = labelItem.opacity;
      }
    }
    for (var r = 0; r < parked.length; r++) {
      var spot = parked[r];
      if (!spot.parent) continue;
      if (spot.next && spot.next.parentNode === spot.parent) spot.parent.insertBefore(spot.node, spot.next);
      else spot.parent.appendChild(spot.node);
    }
    var token = state.token;
    var leafCanvas = svg.querySelector('#ginkgoLeafCanvas')
      || (svg.parentNode && svg.parentNode.querySelector('#ginkgoLeafCanvas'));
    /* Copy leaf pixels now. The canvas can be repainted for a later camera
       before the SVG raster finishes. */
    var leafCopy = null;
    if (leafCanvas && leafCanvas.style.display !== 'none' && leafCanvas.width > 0) {
      leafCopy = document.createElement('canvas');
      leafCopy.width = leafCanvas.width;
      leafCopy.height = leafCanvas.height;
      var leafCtx = leafCopy.getContext('2d');
      if (leafCtx) leafCtx.drawImage(leafCanvas, 0, 0);
      else leafCopy = null;
    }
    var promise = rasterizeMarkup(markup, w, h, false).then(function (canvas) {
      if (state.token !== token) {
        canvas.width = 0;
        canvas.height = 0;
        return false;
      }
      /* Wood, rings, and labels first, then capture-time leaves, then the
         ring boxes and the label boxes so rings and labels stay above leaves. */
      if (!leafCopy) return canvas;
      var stackCtx = canvas.getContext('2d');
      if (!stackCtx) return canvas;
      var sx = canvas.width / Math.max(1, w);
      var sy = canvas.height / Math.max(1, h);
      function copyPatches(rects) {
        var patches = [];
        for (var ri = 0; ri < rects.length; ri++) {
          var rect = rects[ri];
          var px = rect.x * sx;
          var py = rect.y * sy;
          var pw = Math.max(1, rect.w * sx);
          var ph = Math.max(1, rect.h * sy);
          var patch = document.createElement('canvas');
          patch.width = Math.ceil(pw);
          patch.height = Math.ceil(ph);
          var patchCtx = patch.getContext('2d');
          if (!patchCtx) continue;
          patchCtx.drawImage(canvas, px, py, pw, ph, 0, 0, patch.width, patch.height);
          patches.push({ canvas: patch, x: px, y: py });
        }
        return patches;
      }
      function paintPatches(patches) {
        for (var pi = 0; pi < patches.length; pi++) {
          stackCtx.drawImage(patches[pi].canvas, patches[pi].x, patches[pi].y);
          patches[pi].canvas.width = 0;
          patches[pi].canvas.height = 0;
        }
      }
      var ringPatches = copyPatches(ringRects);
      var labelPatches = copyPatches(labelRects);
      stackCtx.drawImage(leafCopy, 0, 0, canvas.width, canvas.height);
      paintPatches(ringPatches);
      paintPatches(labelPatches);
      return canvas;
    }).then(function (canvas) {
      if (!canvas) return false;
      if (state.token !== token) {
        canvas.width = 0;
        canvas.height = 0;
        return false;
      }
      if (leafCopy) {
        leafCopy.width = 0;
        leafCopy.height = 0;
        leafCopy = null;
      }
      if (slot.image && slot.image !== canvas) dropZoomCanvas(slot);
      slot.image = canvas;
      mountZoomCanvas(svg, canvas, lod);
      slot.cam = { x: cam.x, y: cam.y, k: cam.k };
      slot.sig = sig;
      slot.content = zoomContentKey(svg, options);
      slot.ready = true;
      state.pending = null;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      return true;
    }, function () {
      if (state.pending && state.pending.sig === sig) state.pending = null;
      return false;
    });
    state.pending = { sig: sig, promise: promise };
    return promise;
  }

  /**
   * Show the zoom snapshot for the camera it was captured at, transformed to
   * `options.camera`. Hides the vector world while the snapshot is up.
   * Returns whether the snapshot is showing.
   */
  function useZoomBitmap(svg, on, options) {
    var state = svg && zoomStates && zoomStates.get(svg);
    if (!on) {
      hideZoomImage(svg, state);
      return false;
    }
    var lod = options && options.lod || 'near';
    var content = zoomContentKey(svg, options);
    var anchor = options && options.anchor || options && options.camera;
    var continuing = !!(state && state.shown);
    function slotUsable(candidate) {
      if (!candidate || !candidate.ready || !candidate.image || !candidate.cam || !(candidate.cam.k > 0)) return false;
      if (candidate.content !== content) return false;
      /* A sweep may keep scaling the snapshot it already showed. A new show
         starts only from the camera that snapshot was captured at, so a pan
         or fit cannot reuse the previous viewport crop. */
      if (continuing) return state.slots[state.shown] === candidate;
      return camerasClose(candidate.cam, anchor);
    }
    var slot = state && state.slots && state.slots[lod];
    var shownLod = lod;
    if (!slotUsable(slot)) {
      /* A LOD cross can land before that band's snapshot exists. A snapshot
         of the same tree and progress can still scale with the camera. */
      slot = null;
      var keys = state && state.slots ? Object.keys(state.slots) : [];
      for (var i = 0; i < keys.length; i++) {
        var candidate = state.slots[keys[i]];
        if (slotUsable(candidate)) {
          slot = candidate;
          shownLod = keys[i];
          break;
        }
      }
    }
    if (!slot) return false;
    var cam = options && options.camera || slot.cam;
    var scale = cam.k / slot.cam.k;
    var tx = cam.x - slot.cam.x * scale;
    var ty = cam.y - slot.cam.y * scale;
    if (state.shown && state.shown !== shownLod && state.slots[state.shown] && state.slots[state.shown].image) {
      state.slots[state.shown].image.style.display = 'none';
    }
    slot.image.style.display = '';
    slot.image.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(' + scale + ')';
    state.shown = shownLod;
    var world = state.world && state.world.isConnected ? state.world : svg.querySelector('#treeWorld');
    state.world = world;
    if (!continuing) {
      var active = document.activeElement;
      if (active && world && world.contains(active)) state.focusLeaf = active;
    }
    if (world && world.style.visibility !== 'hidden') {
      world.style.visibility = 'hidden';
      state.hidWorld = true;
    }
    return true;
  }

  function zoomBitmapVisible(svg) {
    var state = svg && zoomStates && zoomStates.get(svg);
    var slot = state && state.shown && state.slots[state.shown];
    var canvas = slot && slot.image;
    return !!(canvas && canvas.isConnected && canvas.style.display !== 'none' && canvas.width > 0);
  }

  function zoomBitmapReady(svg, lod) {
    var state = svg && zoomStates && zoomStates.get(svg);
    if (!state || !state.slots) return false;
    if (lod) {
      var slot = state.slots[lod];
      return !!(slot && slot.ready && slot.image && slot.image.width > 0);
    }
    return Object.keys(state.slots).some(function (key) {
      var slot = state.slots[key];
      return !!(slot && slot.ready && slot.image && slot.image.width > 0);
    });
  }

  function camerasClose(a, b) {
    if (!a || !b) return false;
    return Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05 && Math.abs(a.k - b.k) < 0.0001;
  }

  /** True when a ready snapshot was captured for this camera, tree, and progress. */
  function zoomBitmapMatches(svg, options) {
    var state = svg && zoomStates && zoomStates.get(svg);
    if (!state || !state.slots) return false;
    var sig = zoomSignature(svg, options || {});
    return Object.keys(state.slots).some(function (key) {
      var slot = state.slots[key];
      return !!(slot && slot.ready && slot.image && slot.image.width > 0 && slot.sig === sig);
    });
  }

  C.badgeWorldRect = badgeWorldRect;
  C.bitmapHasInk = bitmapHasInk;
  C.camerasClose = camerasClose;
  C.dropPanCanvas = dropPanCanvas;
  C.dropZoomCanvas = dropZoomCanvas;
  C.ensurePanBitmap = ensurePanBitmap;
  C.ensureZoomBitmap = ensureZoomBitmap;
  C.hidePanImage = hidePanImage;
  C.hideZoomImage = hideZoomImage;
  C.invalidatePanBitmap = invalidatePanBitmap;
  C.invalidateZoomBitmap = invalidateZoomBitmap;
  C.labelLayerBox = labelLayerBox;
  C.leafIsKeyboardStop = leafIsKeyboardStop;
  C.mountPanCanvas = mountPanCanvas;
  C.mountZoomCanvas = mountZoomCanvas;
  C.overviewBox = overviewBox;
  C.panBitmapEligible = panBitmapEligible;
  C.panBitmapMatches = panBitmapMatches;
  C.panBitmapReady = panBitmapReady;
  C.panBitmapVisible = panBitmapVisible;
  C.panBox = panBox;
  C.panMarkup = panMarkup;
  C.panPixels = panPixels;
  C.panSignature = panSignature;
  C.panState = panState;
  C.placePanCanvas = placePanCanvas;
  C.rasterizeMarkup = rasterizeMarkup;
  C.restoreZoomFocus = restoreZoomFocus;
  C.unionBox = unionBox;
  C.usePanBitmap = usePanBitmap;
  C.useZoomBitmap = useZoomBitmap;
  C.zoomBitmapMatches = zoomBitmapMatches;
  C.zoomBitmapReady = zoomBitmapReady;
  C.zoomBitmapVisible = zoomBitmapVisible;
  C.zoomContentKey = zoomContentKey;
  C.zoomPendingFocusKey = zoomPendingFocusKey;
  C.zoomSignature = zoomSignature;
  C.zoomState = zoomState;
  C.PAN_BITMAP_MAX_EDGE = PAN_BITMAP_MAX_EDGE;
  C.PAN_BITMAP_MAX_PIXELS = PAN_BITMAP_MAX_PIXELS;
  C.panStates = panStates;
  C.zoomStates = zoomStates;
})(typeof window !== 'undefined' ? window : globalThis);
