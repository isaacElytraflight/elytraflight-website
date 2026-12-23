/* Live Ginkgo LOD bands and pan/zoom viewport snapshots.
   Loads after ginkgo-live-camera.js.
   This file does not write progress. */
(function (root) {
  'use strict';

  var C = root.__GinkgoLiveCore;
  if (!C) throw new Error('ginkgo-live-core.js must load first');

  /** Leaf that currently holds keyboard focus, or the leaf waiting on settle. */
  function keyboardFocusKey() {
    var active = document.activeElement;
    if (active && C.svg && C.svg.contains(active) && active.classList && active.classList.contains('leaf')
      && active.getAttribute('data-skill')) {
      return active.getAttribute('data-leaf') || '';
    }
    if (C.svg && root.GinkgoRender && root.GinkgoRender.zoomPendingFocusKey) {
      return root.GinkgoRender.zoomPendingFocusKey(C.svg) || '';
    }
    return '';
  }

  function drawOptions() {
    /* One size read per draw. The overview canvas reuses it so a restore
       paint does not flush layout again just to size the leaf canvas. */
    var size = C.clientSize();
    return {
      states: C.stateRows(),
      zoom: C.view.k,
      labels: C.api && C.api.labels ? C.api.labels() : {},
      view: C.viewport(size),
      viewW: size.w,
      viewH: size.h,
      labelLayers: true,
      reducedMotion: C.reducedMotionOn(),
      decor: true,
      learner: C.api && C.api.learner ? C.api.learner() : '',
      selected: C.target ? { kind: C.target.kind === 'leaf' ? 'skill' : C.target.kind, id: C.target.id } : null,
      scaleLod: true,
      camera: { x: C.view.x, y: C.view.y, k: C.view.k },
      focusKey: C.keyboardFocusKey() || C.hoverKey || C.anchorKey || '',
      stateGen: C.stateGen,
      pinCanvas: C.pinCanvas
    };
  }

  function cancelBitmapShow() {
    C.bitmapShow += 1;
  }

  function showReadyBitmap() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender) return;
    C.cancelBitmapShow();
    var gen = C.bitmapShow;
    requestAnimationFrame(function () {
      if (gen !== C.bitmapShow || C.covered || !C.svg || !C.model || !root.GinkgoRender) return;
      /* The overview signature is zoom-only: the bitmap is the whole tree and
         the canvas position applies the camera. A same-zoom build can finish
         after a badge click and would cover the vector highlight, so a fly or
         a held target keeps the vectors up. */
      if (C.flying || C.crispHold) return;
      if (!C.overviewHold && !C.treeOnScreen()) return;
      var opts = C.panOptions();
      if (!root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, true, opts)) return;
      C.fastCamera = true;
      root.GinkgoRender.holdSparkles(true);
      C.applyCamera();
    });
  }

  function scheduleBitmap() {
    if (!C.treeOnScreen()) {
      if (C.bitmapTimer) {
        clearTimeout(C.bitmapTimer);
        C.bitmapTimer = 0;
      }
      return;
    }
    if (C.bitmapTimer) clearTimeout(C.bitmapTimer);
    C.bitmapTimer = setTimeout(function () {
      C.bitmapTimer = 0;
      if (C.covered || !C.svg || !C.model || !root.GinkgoRender) return;
      if (C.flying || C.crispHold || !C.treeOnScreen()) return;
      var opts = C.panOptions();
      if (!root.GinkgoRender.panBitmapEligible(C.model, C.view.k, 0, C.svg)) return;
      root.GinkgoRender.ensurePanBitmap(C.svg, C.model, opts).then(function (ok) {
        if (!ok || !C.svg || !root.GinkgoRender) return;
        if (C.flying || C.crispHold) return;
        if (!root.GinkgoRender.panBitmapMatches(C.svg, C.view.k, C.panOptions())) {
          root.GinkgoRender.invalidatePanBitmap(C.svg);
          return;
        }
        C.showReadyBitmap();
      });
    }, 0);
  }

  function zoomBitmapOptions() {
    var size = C.clientSize();
    return {
      camera: { x: C.view.x, y: C.view.y, k: C.view.k },
      /* The settled camera is the only crop a new snapshot show may use.
         The live camera has already moved by the first zoom frame. */
      anchor: C.settledCam || { x: C.view.x, y: C.view.y, k: C.view.k },
      lod: C.currentLodBand(),
      viewW: size.w,
      viewH: size.h
    };
  }

  function hideZoomBitmap() {
    if (C.svg && root.GinkgoRender && root.GinkgoRender.useZoomBitmap) {
      root.GinkgoRender.useZoomBitmap(C.svg, false);
    }
  }

  /** Show the settled viewport snapshot when it matches the painted LOD. */
  function showZoomBitmap() {
    if (!C.svg || !root.GinkgoRender || !root.GinkgoRender.useZoomBitmap) return false;
    return root.GinkgoRender.useZoomBitmap(C.svg, true, C.zoomBitmapOptions());
  }

  function cancelZoomBitmap() {
    C.zoomBitmapGen += 1;
    if (C.zoomBitmapTimer) {
      clearTimeout(C.zoomBitmapTimer);
      C.zoomBitmapTimer = 0;
    }
  }

  /** Capture the settled tree after paint so the next zoom can scale a bitmap. */
  function scheduleZoomBitmap() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender || !root.GinkgoRender.ensureZoomBitmap) return;
    /* A pan paint runs every frame. Capturing then would serialize the tree
       on the gesture and the snapshot would be stale as soon as the camera moved.
       An active pointer press holds capture too, so a queued timeout cannot
       snapshot while the pointer is down. */
    if (C.drag || C.wheelPanTimer) return;
    C.cancelZoomBitmap();
    var gen = C.zoomBitmapGen;
    C.zoomBitmapTimer = setTimeout(function () {
      C.zoomBitmapTimer = 0;
      if (gen !== C.zoomBitmapGen || C.covered || C.flying || C.zoomSettleTimer || !C.svg || !C.model) return;
      /* A pan can start after this capture was queued. Serializing then would
         snapshot a camera the gesture has already left. */
      if (C.drag || C.wheelPanTimer) return;
      if (root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(C.svg)) return;
      /* Recapture when the settled camera, tree, or progress no longer matches.
         A sweep still scales the snapshot captured for this same tree. */
      var opts = C.zoomBitmapOptions();
      if (root.GinkgoRender.zoomBitmapMatches && root.GinkgoRender.zoomBitmapMatches(C.svg, opts)) return;
      root.GinkgoRender.ensureZoomBitmap(C.svg, opts);
    }, 0);
  }

  /**
   * Update leaf DOM and the overview canvas for a new LOD band without
   * rebuilding labels. The settle frame does the full paint.
   */
  function paintLodBand() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender) return;
    C.fastCamera = true;
    C.applyCamera();
    /* Cover the vector world before the LOD CSS change so showing or hiding
       every leaf does not land in this zoom frame. */
    var coveredByBitmap = C.showZoomBitmap();
    var worldNode = C.svg.querySelector('#treeWorld');
    if (worldNode && root.GinkgoRender.applyLodBand) {
      root.GinkgoRender.applyLodBand(C.svg, worldNode, C.model, C.drawOptions());
    } else if (worldNode && root.GinkgoRender.syncScaleLod) {
      root.GinkgoRender.syncScaleLod(C.svg, worldNode, C.model, C.drawOptions());
    }
    C.paintedLod = C.currentLodBand();
    if (!coveredByBitmap && !C.showZoomBitmap()) C.hideZoomBitmap();
    C.scheduleZoomSettle();
  }

  function cancelPanFill() {
    if (C.panFillRaf) {
      cancelAnimationFrame(C.panFillRaf);
      C.panFillRaf = 0;
    }
  }

  /**
   * Mount leaves and labels that entered the padded viewport, unmount ones
   * that left, and at mid/far repaint the leaf canvas for the live camera.
   * Runs at most once per animation frame while a scale pan is held.
   */
  function fillPanView() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender || !root.GinkgoRender.fillPanView) return;
    if (!C.overviewHold || C.pinch) return;
    C.hideZoomBitmap();
    root.GinkgoRender.fillPanView(C.svg, C.model, C.drawOptions());
  }

  /** Queue one pan fill on the next animation frame. A second call in the same frame is ignored. */
  function schedulePanFill() {
    if (C.panFillRaf) return;
    C.panFillRaf = requestAnimationFrame(function () {
      C.panFillRaf = 0;
      fillPanView();
    });
  }

  function paint() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender) return;
    cancelPanFill();
    C.hideZoomBitmap();
    if (C.paintRaf) {
      cancelAnimationFrame(C.paintRaf);
      C.paintRaf = 0;
    }
    C.cancelBitmapShow();
    C.overviewHold = false;
    var opts = C.panOptions();
    root.GinkgoRender.holdSparkles(false);
    /* Live scale LOD paints leaves on a viewport canvas, so the overview
       bitmap would snapshot wood without the current leaf layer. */
    if (!root.GinkgoScale) {
      root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, false, opts);
      if (root.GinkgoRender.panBitmapReady(C.svg) && !root.GinkgoRender.panBitmapMatches(C.svg, C.view.k, opts)) {
        root.GinkgoRender.invalidatePanBitmap(C.svg);
      }
    } else {
      root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, false, opts);
      root.GinkgoRender.invalidatePanBitmap(C.svg);
    }
    C.fastCamera = !C.flying && !C.crispHold && C.treeOnScreen();
    C.applyCamera();
    root.GinkgoRender.draw(C.svg, C.model, C.drawOptions());
    /* The settle draw marks the keyboard leaf kept. Restore focus after that,
       and only when the leaf is still a visible stop. */
    if (root.GinkgoRender.restoreZoomFocus) root.GinkgoRender.restoreZoomFocus(C.svg);
    /* Cursor and hover links catch up on the next frame, after this paint's
       style writes have been laid out. Pointer events still update hover
       immediately from the event target. */
    if (C.scheduleHoverSync) C.scheduleHoverSync();
    else {
      C.applyHoverCursor();
      C.refreshHoverKey();
    }
    C.drawLinks();
    C.paintedLod = C.currentLodBand();
    C.settledCam = { x: C.view.x, y: C.view.y, k: C.view.k };
    C.settledSize = C.sizeCache ? { w: C.sizeCache.w, h: C.sizeCache.h } : null;
    C.settledHostH = C.hostHeightCache || 0;
    C.resizeWhileCovered = false;
    if (!root.GinkgoScale && !C.flying && !C.crispHold) C.scheduleBitmap();
    if (!C.flying) C.scheduleZoomBitmap();
  }

  /**
   * Uncover the live tree. Cover already removed the leaf nodes, so this
   * remounts them. The last painted box is reused unless a resize or
   * skill-panel toggle landed while the tree was hidden.
   */
  function paintUncovered() {
    if (!C.svg || !C.model || C.covered || !root.GinkgoRender) return;
    var world = C.svg.querySelector('#treeWorld');
    /* Cover cleared the size cache. Restore the settled box before the
       remount paint so uncover does not flush layout just to read
       clientWidth. */
    var dock = document.getElementById('panel');
    var panelOpen = !!(dock && dock.classList.contains('open'));
    if (C.panelOpenSeen !== null && C.panelOpenSeen !== panelOpen) C.resizeWhileCovered = true;
    if (!C.resizeWhileCovered && C.settledSize) {
      C.sizeCache = { w: C.settledSize.w, h: C.settledSize.h };
      if (C.settledHostH > 1) C.hostHeightCache = C.settledHostH;
    }
    var size = C.settledSize && !C.resizeWhileCovered ? C.settledSize : C.clientSize();
    var reuse = !!(world
      && world.dataset.ident
      && world.dataset.stateGen === String(C.stateGen)
      && C.settledCam
      && C.settledCam.x === C.view.x
      && C.settledCam.y === C.view.y
      && C.settledCam.k === C.view.k
      && C.settledSize
      && C.settledSize.w === size.w
      && C.settledSize.h === size.h
      && world.querySelector('.leaf'));
    if (!reuse) {
      paint();
      return;
    }
    C.hideZoomBitmap();
    cancelPanFill();
    if (C.paintRaf) {
      cancelAnimationFrame(C.paintRaf);
      C.paintRaf = 0;
    }
    C.cancelBitmapShow();
    C.overviewHold = false;
    root.GinkgoRender.holdSparkles(false);
    C.fastCamera = !C.flying && !C.crispHold && C.treeOnScreen();
    C.applyCamera();
    var lod = C.currentLodBand();
    if (lod !== 'near') {
      /* Mid and far still need the overview canvas that cover hid. */
      paint();
      return;
    }
    if (root.GinkgoScale && C.svg.parentNode) root.GinkgoScale.hideCanvas(C.svg.parentNode);
    root.GinkgoRender.syncSparkles(C.svg);
    if (C.scheduleHoverSync) C.scheduleHoverSync();
    else {
      C.applyHoverCursor();
      C.refreshHoverKey();
    }
    C.drawLinks();
    C.paintedLod = lod;
    if (!C.flying) C.scheduleZoomBitmap();
  }

  /** Current scale-LOD band for the live camera, or '' before the catalog exists. */
  function currentLodBand() {
    if (!C.model || !root.GinkgoScale) return '';
    return root.GinkgoScale.lodForModel(C.model, C.view.k);
  }

  /* Pure translation while the whole tree is on screen, or a bitmap already
     matches this zoom. Skips the per-leaf redraw. */
  function tryOverviewPan() {
    if (root.GinkgoScale) return false;
    if (!C.svg || !C.model || !root.GinkgoRender || C.covered) return false;
    C.cancelBitmapShow();
    var onScreen = C.treeOnScreen();
    if (!onScreen && !C.overviewHold) return false;
    var opts = C.panOptions();
    var bitmap = root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, true, opts);
    if (!bitmap) root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, false, opts);
    C.overviewHold = true;
    C.fastCamera = true;
    root.GinkgoRender.holdSparkles(true);
    C.applyCamera();
    return true;
  }

  /**
   * Scale-LOD pan: keep `#treeWorld` visible, move the camera with a CSS
   * transform, and fill newly exposed leaves, labels, and the mid/far canvas
   * once per animation frame. The viewport snapshot stays reserved for zoom
   * and scope flights. Returns true when the live scale renderer owns the pan.
   */
  function tryScalePan() {
    if (!root.GinkgoScale) return false;
    if (!C.svg || !C.model || !root.GinkgoRender || C.covered) return false;
    C.cancelBitmapShow();
    /* A zoom or pinch may have queued an 80 ms settle. That paint would
       rebuild labels in the middle of the pan. */
    C.cancelZoomSettle();
    C.overviewHold = true;
    C.fastCamera = true;
    root.GinkgoRender.holdSparkles(true);
    C.hideZoomBitmap();
    C.applyCamera();
    schedulePanFill();
    return true;
  }

  /* The bitmap on screen is the one for this zoom and these label measurements. */
  function overviewBitmapCurrent() {
    if (!C.svg || !root.GinkgoRender || !root.GinkgoRender.panBitmapVisible(C.svg)) return false;
    return root.GinkgoRender.panBitmapMatches(C.svg, C.view.k, C.panOptions());
  }

  function endWheelPan() {
    C.wheelPanTimer = 0;
    cancelPanFill();
    if (!C.overviewHold) {
      C.flushInteractionPaint();
      return;
    }
    C.overviewHold = false;
    if (C.overviewBitmapCurrent()) return;
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(false);
    C.fastCamera = C.treeOnScreen();
    C.paint();
  }

  function cancelZoomSettle() {
    C.zoomGen += 1;
    if (C.zoomSettleTimer) clearTimeout(C.zoomSettleTimer);
    C.zoomSettleTimer = 0;
  }

  /* One crisp draw after a burst of zoomed-in steps. Each step only moves the
     camera; packing every skill badge on the step itself takes long enough
     to stall the gesture. */
  function scheduleZoomSettle() {
    C.zoomGen += 1;
    var gen = C.zoomGen;
    if (C.zoomSettleTimer) clearTimeout(C.zoomSettleTimer);
    C.zoomSettleTimer = setTimeout(function () {
      C.zoomSettleTimer = 0;
      if (gen !== C.zoomGen || C.covered || !C.svg || !C.model) return;
      /* A pan that started after this timer was queued owns the camera
         until pointer-up or the wheel-pan timeout. */
      if (C.overviewHold || C.wheelPanTimer || (C.drag && C.drag.moved)) return;
      C.paint();
      C.remember();
    }, 80);
  }

  /**
   * Apply a camera whose zoom just changed.
   * The camera stays on a CSS transform for the whole sweep. Labels, leaf
   * DOM, and the far/mid canvas redraw on the 80 ms settle, or immediately
   * when the LOD band changes.
   */
  function noteZoom() {
    C.cancelBitmapShow();
    if (C.svg && C.model && root.GinkgoRender) {
      root.GinkgoRender.usePanBitmap(C.svg, C.model, C.view.k, false, C.panOptions());
      root.GinkgoRender.holdSparkles(true);
    }
    C.holdInteraction();
    var lod = C.currentLodBand();
    /* Keep the GPU camera during a continuous sweep. Labels, leaf DOM, and
       the far/mid canvas catch up on the settle frame. A LOD band change
       paints immediately so a zoom-out still mounts the canvas before the
       caller reads stats. */
    C.fastCamera = true;
    C.applyCamera();
    if (lod && C.paintedLod && lod !== C.paintedLod) {
      C.cancelZoomSettle();
      C.cancelZoomBitmap();
      C.paintLodBand();
      return;
    }
    if (!C.showZoomBitmap()) C.hideZoomBitmap();
    C.scheduleZoomSettle();
  }

  /** Pan and zoom the current camera and return p50/p95 frame times in ms. */
  function benchPanZoom() {
    var pan = [];
    var zoom = [];
    var i;
    for (i = 0; i < 12; i++) {
      var t0 = performance.now();
      C.view.x += 18;
      C.view.y += 6;
      C.paint();
      pan.push(performance.now() - t0);
    }
    for (i = 0; i < 8; i++) {
      var t1 = performance.now();
      C.zoomAt(i % 2 ? 1.08 : 0.92, 400, 300);
      C.paint();
      zoom.push(performance.now() - t1);
    }
    var Scale = root.GinkgoScale;
    return {
      panP50: Scale.percentile(pan, 50),
      panP95: Scale.percentile(pan, 95),
      zoomP50: Scale.percentile(zoom, 50),
      zoomP95: Scale.percentile(zoom, 95),
      stats: C.stats()
    };
  }

  C.keyboardFocusKey = keyboardFocusKey;
  C.drawOptions = drawOptions;
  C.cancelBitmapShow = cancelBitmapShow;
  C.showReadyBitmap = showReadyBitmap;
  C.scheduleBitmap = scheduleBitmap;
  C.zoomBitmapOptions = zoomBitmapOptions;
  C.hideZoomBitmap = hideZoomBitmap;
  C.showZoomBitmap = showZoomBitmap;
  C.cancelZoomBitmap = cancelZoomBitmap;
  C.scheduleZoomBitmap = scheduleZoomBitmap;
  C.paintLodBand = paintLodBand;
  C.cancelPanFill = cancelPanFill;
  C.fillPanView = fillPanView;
  C.schedulePanFill = schedulePanFill;
  C.paint = paint;
  C.paintUncovered = paintUncovered;
  C.currentLodBand = currentLodBand;
  C.tryOverviewPan = tryOverviewPan;
  C.tryScalePan = tryScalePan;
  C.overviewBitmapCurrent = overviewBitmapCurrent;
  C.endWheelPan = endWheelPan;
  C.cancelZoomSettle = cancelZoomSettle;
  C.scheduleZoomSettle = scheduleZoomSettle;
  C.noteZoom = noteZoom;
  C.benchPanZoom = benchPanZoom;

})(typeof window !== 'undefined' ? window : globalThis);
