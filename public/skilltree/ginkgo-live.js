/* Read-only live Ginkgo tree. Loaded last among the split live modules.
   Calls the page's tierOf / isReady / isPlayable / prereqGaps through the
   hooks it is given. It does not write progress or add progress keys.
   Camera memory goes through readCamera / writeCamera (skilltree.ui.v1).
   Highlight-link memory goes through readLinksOn / writeLinksOn (same key). */
(function (root) {
  'use strict';

  var C = root.__GinkgoLiveCore;
  if (!C) throw new Error('ginkgo-live-core.js must load first');

  function watchSize(host) {
    var paintSize = function () {
      C.invalidateSvgRect();
      C.groundStamp = '';
      if (C.svg && root.GinkgoRender) {
        root.GinkgoRender.invalidatePanBitmap(C.svg);
        if (root.GinkgoRender.invalidateLabelLayout) root.GinkgoRender.invalidateLabelLayout();
        else if (root.GinkgoRender.invalidateLabelCache) root.GinkgoRender.invalidateLabelCache();
      }
      if (!C.covered && C.model) C.paint();
    };
    /* Window resize must drop the size cache before the next camera read.
       ResizeObserver is async, so a highlight in the same turn as a viewport
       change would otherwise center on the previous box. */
    window.addEventListener('resize', function () {
      C.invalidateSvgRect();
      if (C.covered) C.resizeWhileCovered = true;
    });
    if (window.ResizeObserver) {
      var lastW = -1, lastH = -1;
      new ResizeObserver(function () {
        /* A hidden or covered stage reports a 0 box. Painting that size
           would throw away the settled camera and force a full redraw
           when Grid or Quiz closes. */
        if (C.covered || host.hidden) return;
        var w = host.clientWidth, h = host.clientHeight;
        if (w === lastW && h === lastH) return;
        lastW = w;
        lastH = h;
        paintSize();
      }).observe(host);
      return;
    }
    window.addEventListener('resize', paintSize);
  }

  function ensureStage() {
    if (C.svg) return;
    var host = C.api && C.api.host && C.api.host();
    if (!host) host = document.getElementById('treeView');
    if (!host) return;
    var stage = document.createElement('div');
    stage.id = 'ginkgoStage';
    C.svg = C.svgEl('svg', {
      id: 'ginkgoTree',
      role: 'img',
      'aria-label': 'Ginkgo skill tree',
      tabindex: '0'
    });
    C.camera = C.svgEl('g', { id: 'ginkgoCamera' });
    C.world = C.svgEl('g', { id: 'treeWorld' });
    C.links = C.svgEl('g', { id: 'ginkgoLinks', 'pointer-events': 'none' });
    C.camera.appendChild(C.world);
    C.camera.appendChild(C.links);
    C.svg.appendChild(C.camera);
    stage.appendChild(C.svg);
    host.appendChild(stage);
    var hint = host.querySelector('.hint');
    if (hint) hint.textContent = 'Pan and zoom · click a discipline, course, or chapter badge to zoom · tap a leaf to practice · Links shows prerequisite lines';
    C.bind();
    C.watchSize(host);
    C.ensureLinksToggle(host);
  }

  function watchDpr() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)');
    var onChange = function () {
      if (C.svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(C.svg);
      if (!C.covered && C.model) C.paint();
      C.watchDpr();
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
  }

  function watchOverview() {
    if (C.overviewWatch || typeof document === 'undefined') return;
    C.overviewWatch = true;
    var night = C.nightNow();
    if (window.MutationObserver) {
      new MutationObserver(function () {
        var next = C.nightNow();
        if (next === night) return;
        night = next;
        if (C.svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(C.svg);
        if (!C.covered && C.model && !C.overviewHold) C.paint();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      if (C.bitmapTimer) {
        clearTimeout(C.bitmapTimer);
        C.bitmapTimer = 0;
      }
      C.overviewHold = false;
      C.cancelBitmapShow();
      if (!C.svg || !root.GinkgoRender) return;
      root.GinkgoRender.holdSparkles(false);
      root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, false, C.panOptions());
    });
    C.watchDpr();
  }

  function start(nextApi, nextShape) {
    if (!nextApi || !nextShape || !root.GinkgoRender) return;
    C.watchOverview();
    if (nextApi.ready && !nextApi.ready()) return;
    C.api = nextApi;
    C.shape = nextShape;
    C.linksOn = C.readLinksPref();
    C.ensureStage();
    C.ensureLinksToggle((C.api && C.api.host && C.api.host()) || document.getElementById('treeView'));
    C.syncLinksToggle();
      if (!C.fontWatch && document.fonts && document.fonts.ready) {
      C.fontWatch = true;
      /* A resolved font set already measured the first paint. Repainting then
         only repeats the boot draw. Late fonts still invalidate and redraw. */
      var fontsWereReady = document.fonts.status === 'loaded';
      document.fonts.ready.then(function () {
        if (root.GinkgoRender && root.GinkgoRender.invalidateLabelCache) root.GinkgoRender.invalidateLabelCache();
        if (C.svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(C.svg);
        if (!fontsWereReady && !C.covered && C.model && !C.flying) C.paint();
      });
    }
    if (!C.motionBound && window.matchMedia) {
      C.motionBound = true;
      var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onMotion = function () {
        if (C.svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(C.svg);
        C.paint();
      };
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
    }
    C.relayout();
    if (!C.model) return;
    if (!C.restore()) C.home(false);
  }

  /**
   * Replace the laid-out shape and redraw.
   * Used when a university override changes shoot placement. Camera stays put.
   */
  function setShape(nextShape) {
    if (!nextShape || !C.api || !root.GinkgoRender) return;
    C.shape = nextShape;
    C.relayout();
    if (C.svg) root.GinkgoRender.invalidatePanBitmap(C.svg);
    if (!C.covered && C.model) C.paint();
  }

  /**
   * Rebuild leaves from the current shape and the current university's chapters.
   * Camera stays put. Used as soon as the university changes, before an override file returns.
   */
  function rebuildLayout() {
    if (!C.shape || !C.api || !root.GinkgoRender) return;
    C.relayout();
    if (C.svg) root.GinkgoRender.invalidatePanBitmap(C.svg);
    if (!C.covered && C.model) C.paint();
  }

  C.watchSize = watchSize;
  C.ensureStage = ensureStage;
  C.watchDpr = watchDpr;
  C.watchOverview = watchOverview;
  C.start = start;
  C.setShape = setShape;
  C.rebuildLayout = rebuildLayout;

  root.GinkgoLive = {
    start: C.start,
    setShape: C.setShape,
    rebuildLayout: C.rebuildLayout,
    highlight: C.highlight,
    setLinksOn: C.setLinksOn,
    linksOn: function () { return C.linksOn; },
    refresh: C.refresh,
    stats: C.stats,
    leafCopies: C.leafCopies,
    stateCounts: C.stateCounts,
    loadStress: C.loadStress,
    benchPanZoom: C.benchPanZoom,
    setCovered: C.setCovered,
    zoomAt: C.zoomAt,
    fit: C.fit,
    home: C.home,
    camera: function () { return { x: C.view.x, y: C.view.y, k: C.view.k }; },
    flushPaint: C.flushInteractionPaint,
    groundLine: C.groundLine,
    placeGround: C.placeGround,
    clientPoint: C.clientPoint,
    leaf: function (skillId) { return C.firstLeaf(skillId); },
    covered: function () { return C.covered; },
    frameScope: C.frameScope,
    courseForShoot: C.courseForShoot,
    showTarget: C.showTarget,
    fitSearchTarget: C.fitSearchTarget,
    limbs: C.limbs
  };
})(typeof window !== 'undefined' ? window : globalThis);
