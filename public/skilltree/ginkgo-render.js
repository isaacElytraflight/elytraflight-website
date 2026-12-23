/* Shared ginkgo tree renderer entry.
   Loads last among the split renderer modules and publishes window.GinkgoRender.
   Layout, drawing, labels, decorative foliage, and snapshots live in the
   ginkgo-render-*.js modules that load before this file.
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
  var PAN_BITMAP_MAX_EDGE = C.PAN_BITMAP_MAX_EDGE;
  var PAN_BITMAP_MAX_PIXELS = C.PAN_BITMAP_MAX_PIXELS;
  var DECOR_OPACITY = C.DECOR_OPACITY;
  var DECOR_OPACITY_NIGHT = C.DECOR_OPACITY_NIGHT;
  var DECOR_CACHE_MAX = C.DECOR_CACHE_MAX;
  var DECOR_STATES = C.DECOR_STATES;
  var DECOR_REAL_REACH = C.DECOR_REAL_REACH;
  var DECOR_SELF_REACH = C.DECOR_SELF_REACH;
  var frameWork = C.frameWork;
  var panStates = C.panStates;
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
  var zoomStates = C.zoomStates;


  /**
   * Fill newly exposed leaves, labels, and the mid/far canvas for the current
   * camera without rebuilding wood. Pan uses this once per animation frame so
   * `#treeWorld` can stay visible while the pointer is down.
   */
  function fillPanView(svg, model, options) {
    if (!svg || !model) return;
    var world = svg.querySelector('#treeWorld');
    if (!world) return;
    if (options && options.scaleLod && root.GinkgoScale) {
      C.syncScaleLod(svg, world, model, options);
    }
    if (options && options.labelLayers) {
      C.syncLabelLayers(world, model, options);
    }
    C.syncDecorative(svg, world, model, options || {});
  }

  function draw(svg, model, options) {
    if (!model) return;
    C.frameWork.draws += 1;
    if (model.style && isFinite(model.style.tree_size)) svg.setAttribute('data-tree-size', String(model.style.tree_size));
    var defs = C.ensureDefs(svg);
    C.syncGoldGlow(svg, C.modelLeafScale(model));
    C.ensureWood(defs);
    C.alignWood(defs, model.trunk);
    var world = svg.querySelector('#treeWorld');
    if (!world) return;
    var focusKey = C.badgeFocusKey(world);
    var ident = C.identityStamp(model, options);
    var pose = C.poseStamp(model);
    if (world.dataset.ident !== ident) {
      C.rebuildWorld(world, model, options);
      world.dataset.ident = ident;
      world.dataset.pose = pose;
    } else if (world.dataset.pose !== pose) {
      world.dataset.target = '';
      if (!C.updatePoses(world, model)) {
        C.rebuildWorld(world, model, options);
        world.dataset.ident = ident;
      }
      world.dataset.pose = pose;
    }
    var zoomNow = options && options.zoom || 1;
    var stateGen = options && options.stateGen != null ? String(options.stateGen) : '';
    var cameraOnly = world.dataset.ident === ident
      && world.dataset.pose === pose
      && world.dataset.drawZoom === String(zoomNow)
      && !!stateGen
      && world.dataset.stateGen === stateGen
      && !(options && options.onlySkill);
    if (!cameraOnly) {
      /* A camera or zoom change does not alter leaf state. Walking every
         mounted leaf is wasted work on fit and filter restore. */
      if (!stateGen || world.dataset.stateGen !== stateGen || (options && options.onlySkill)) {
        C.refreshChangedLeaves(world, model, options);
      }
      C.scaleLabels(world, zoomNow);
      if (stateGen) world.dataset.stateGen = stateGen;
    }
    if (options && options.labelLayers && world.dataset.labelsHidden !== '1') {
      var plain = world.querySelectorAll('.tree-label');
      for (var pi = 0; pi < plain.length; pi++) {
        if (plain[pi].getAttribute('data-role') === 'short-label') continue;
        if (plain[pi].getAttribute('display') !== 'none') plain[pi].setAttribute('display', 'none');
      }
      world.dataset.labelsHidden = '1';
    }
    if (options && options.scaleLod && root.GinkgoScale) {
      C.syncScaleLod(svg, world, model, options);
    } else {
      C.cullAndLod(world, options);
    }
    if (options && options.labelLayers) {
      C.syncLabelLayers(world, model, options);
    }
    C.syncDecorative(svg, world, model, options || {});
    C.restoreBadgeFocus(world, focusKey);
    C.applyTargetHighlight(world, options && options.selected, model);
    C.syncSparkles(svg);
  }

  function cull(svg, options) {
    var world = svg && svg.querySelector('#treeWorld');
    if (!world) return;
    C.scaleLabels(world, options && options.zoom);
    C.cullAndLod(world, options || {});
    C.syncSparkles(svg);
  }

  /**
   * Pause or resume bud sparkles. `on` true pauses the CSS float so a pan
   * does not dirty the tree. Returns nothing.
   */
  function holdSparkles(on) {
    C.sparkle.held = !!on;
    if (C.sparkle.svg && C.sparkle.svg.classList) {
      C.sparkle.svg.classList.toggle('sparkle-held', !!on);
    }
    if (!C.sparkle.held) {
      if (C.sparkle.active && !C.sparkle.paused) C.sparkle.reason = 'running';
      return;
    }
    if (C.sparkle.raf) {
      cancelAnimationFrame(C.sparkle.raf);
      C.sparkle.raf = 0;
    }
    C.sparkle.reason = 'pan';
  }

  function resetFrameWork() {
    C.frameWork.draws = 0;
    C.frameWork.leafVisits = 0;
    C.frameWork.badgeWrites = 0;
    C.frameWork.panBlits = 0;
  }

  function frameWorkSnapshot() {
    return {
      draws: C.frameWork.draws,
      leafVisits: C.frameWork.leafVisits,
      badgeWrites: C.frameWork.badgeWrites,
      panBlits: C.frameWork.panBlits
    };
  }

  C.cull = cull;
  C.draw = draw;
  C.frameWorkSnapshot = frameWorkSnapshot;
  C.holdSparkles = holdSparkles;
  C.resetFrameWork = resetFrameWork;


  root.GinkgoRender = {
    METRICS: C.METRICS,
    CM_PER_UNIT: C.CM_PER_UNIT,
    LEAF_SCALE_MIN: C.LEAF_SCALE_MIN,
    LEAF_SCALE_MAX: C.LEAF_SCALE_MAX,
    requiredLength: C.requiredLength,
    resolveStyle: C.resolveStyle,
    controlUnits: C.controlUnits,
    twigGapUnits: C.twigGapUnits,
    leafUnits: C.leafUnits,
    formatCentimeters: C.formatCentimeters,
    visualTrunk: C.visualTrunk,
    trunkHorizonY: C.trunkHorizonY,
    STYLE_DEFAULTS: C.STYLE_DEFAULTS,
    STYLE_LIMITS: C.STYLE_LIMITS,
    layout: C.layout,
    draw: draw,
    fillPanView: fillPanView,
    syncLiveLeafDom: C.syncLiveLeafDom,
    syncScaleLod: C.syncScaleLod,
    applyLodBand: C.applyLodBand,
    lodForModel: function (model, zoom) {
      return root.GinkgoScale ? root.GinkgoScale.lodForModel(model, zoom) : 'near';
    },
    panBitmapEligible: C.panBitmapEligible,
    ensurePanBitmap: C.ensurePanBitmap,
    usePanBitmap: C.usePanBitmap,
    invalidatePanBitmap: C.invalidatePanBitmap,
    panBitmapVisible: C.panBitmapVisible,
    panBitmapReady: C.panBitmapReady,
    panBitmapMatches: C.panBitmapMatches,
    ensureZoomBitmap: C.ensureZoomBitmap,
    useZoomBitmap: C.useZoomBitmap,
    restoreZoomFocus: C.restoreZoomFocus,
    zoomPendingFocusKey: C.zoomPendingFocusKey,
    invalidateZoomBitmap: C.invalidateZoomBitmap,
    zoomBitmapVisible: C.zoomBitmapVisible,
    zoomBitmapReady: C.zoomBitmapReady,
    zoomBitmapMatches: C.zoomBitmapMatches,
    panBitmapPixels: function (svg) {
      var state = svg && C.panStates && C.panStates.get(svg);
      return state && state.ready ? state.pixels : 0;
    },
    panBitmapBuilds: function (svg) {
      var state = svg && C.panStates && C.panStates.get(svg);
      return state ? state.builds : 0;
    },
    PAN_BITMAP_MAX_EDGE: C.PAN_BITMAP_MAX_EDGE,
    PAN_BITMAP_MAX_PIXELS: C.PAN_BITMAP_MAX_PIXELS,
    holdSparkles: holdSparkles,
    resetFrameWork: resetFrameWork,
    frameWork: frameWorkSnapshot,
    featurePx: C.featurePx,
    chooseLabelLevel: C.chooseLabelLevel,
    layoutBadges: C.layoutBadges,
    hitBadge: C.hitBadge,
    highlightTarget: C.highlightTarget,
    labelClick: C.labelClick,
    invalidateLabelCache: C.invalidateLabelCache,
    invalidateLabelLayout: C.invalidateLabelLayout,
    invalidateWorldIndex: C.invalidateWorldIndex,
    cull: cull,
    drawSky: C.drawSky,
    trunkPoint: C.trunkPoint,
    limbCurve: C.limbCurve,
    pointOnCurve: C.pointOnCurve,
    tangentOnCurve: C.tangentOnCurve,
    distToChain: C.distToChain,
    chainCover: C.chainCover,
    chainOutline: C.chainOutline,
    shootRibbonWidth: C.shootRibbonWidth,
    twigRibbonWidth: C.twigRibbonWidth,
    leafBasePoint: C.leafBasePoint,
    leafFanPoint: C.leafFanPoint,
    leafUserPoint: C.leafUserPoint,
    leafContains: C.leafContains,
    leafRadiusOf: C.leafRadiusOf,
    decorativePlan: C.decorativePlan,
    decorZoomBucket: C.decorZoomBucket,
    ensureDecor: C.ensureDecor,
    decorSnapshot: C.decorSnapshot,
    decorStats: function (svg) {
      var state = svg && C.decorStates && C.decorStates.get(svg);
      if (!state) return { builds: 0, entries: 0, pending: '' };
      return { builds: state.builds, entries: state.entries.length, pending: state.pending || '' };
    },
    decorComposited: function (svg) {
      var state = svg && C.panStates && C.panStates.get(svg);
      return !!(state && state.ready && state.composited);
    },
    panPixel: function (svg, x, y) {
      var state = svg && C.panStates && C.panStates.get(svg);
      if (!state || !state.ready || !state.image || !state.box) return null;
      var canvas = state.image;
      var box = state.box;
      var bw = box.maxX - box.minX;
      var bh = box.maxY - box.minY;
      if (!(bw > 0) || !(bh > 0) || !(canvas.width > 0)) return null;
      var px = Math.round((x - box.minX) / bw * (canvas.width - 1));
      var py = Math.round((y - box.minY) / bh * (canvas.height - 1));
      if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return null;
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;
      var data = ctx.getImageData(px, py, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2], a: data[3] };
    },
    DECOR_OPACITY: C.DECOR_OPACITY,
    DECOR_CACHE_MAX: C.DECOR_CACHE_MAX,
    leafPaths: C.leafPaths,
    stageGeometry: C.stageGeometry,
    demoStage: C.demoStage,
    scaleBucket: C.scaleBucket,
    syncSparkles: C.syncSparkles,
    sparkleRunning: function () { return !!C.sparkle.active && !C.sparkle.held && !C.sparkle.paused; },
    sparkleStarts: function () { return C.sparkle.starts; },
    sparklePaused: function () { return !!C.sparkle.paused; },
    sparkleReason: function () { return C.sparkle.reason; },
    twigJitter: C.twigJitter,
    leafJitter: C.leafJitter,
    closestT: C.closestT,
    upwardPerp: C.upwardPerp,
    limbDirection: C.limbDirection
  };
})(typeof window !== 'undefined' ? window : globalThis);
