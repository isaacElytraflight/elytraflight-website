/* Read-only live Ginkgo tree. Loaded on the default view.
   Calls the page's tierOf / isReady / isPlayable / prereqGaps through the
   hooks it is given. It does not write progress or add progress keys.
   Camera memory goes through readCamera / writeCamera (skilltree.ui.v1).
   Highlight-link memory goes through readLinksOn / writeLinksOn (same key). */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var TAP = 8;
  var IN = '#2f7bff';
  var OUT = '#ff7a59';
  var DUP = '#c9a227';

  var api = null;
  var shape = null;
  var model = null;
  var svg = null;
  var camera = null;
  var world = null;
  var links = null;
  var view = { x: 40, y: 40, k: 0.2 };
  var motionBound = false;
  var covered = false;
  var bound = false;
  var anchorId = '';
  var anchorKey = '';
  var leafByKey = {};
  var leavesBySkill = {};
  var pointers = {};
  var drag = null;
  var pressHit = null;
  var pinch = null;
  var rememberTimer = 0;
  var fastCamera = false;
  var overviewHold = false;
  var bitmapTimer = 0;
  var wheelPanTimer = 0;
  var zoomSettleTimer = 0;
  var zoomGen = 0;
  var paintedLod = '';
  var settledCam = null;
  var zoomBitmapTimer = 0;
  var zoomBitmapGen = 0;
  var overviewWatch = false;
  var target = null;
  var flyGen = 0;
  var flying = false;
  var crispHold = false;
  var fontWatch = false;
  var pinCanvas = false;
  var hoverX = 0;
  var hoverY = 0;
  var hoverPointerType = '';
  var hoverKey = '';
  var linksOn = true;
  var linksToggle = null;
  var treeCursor = '';
  var docHoverBound = false;
  var svgRect = null;
  var sizeCache = null;
  var panelOpenSeen = null;
  var hostHeightCache = 0;
  var paintSize = null;
  var paintRaf = 0;
  var interacting = false;
  var readLiveSize = false;
  var interactTimer = 0;
  var groundStamp = '';

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function svgEl(name, attrs) {
    var node = document.createElementNS(NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function rounds(n) { return Math.round(n * 100) / 100; }

  var cachedStates = null;
  var stateGen = 0;

  function stateRows() {
    if (cachedStates) return cachedStates;
    var rows = {};
    if (!shape || !api) return rows;
    var chapters = api.chapters() || {};
    (shape.shoots || []).forEach(function (shoot) {
      var list = chapters[shoot.course] || [];
      var row = [];
      list.forEach(function (chapter) {
        var skills = chapter && chapter.skills || [];
        for (var i = 0; i < skills.length; i++) {
          if (typeof skills[i] === 'string' && skills[i]) row.push(api.stateOf(skills[i]));
        }
      });
      rows[shoot.id] = row;
    });
    if (api.stateOf) rows['start-here'] = [api.stateOf('start-here')];
    cachedStates = rows;
    return rows;
  }

  function indexLeaves() {
    leafByKey = {};
    leavesBySkill = {};
    if (!model) return;
    (model.shoots || []).forEach(function (shoot) {
      (shoot.leaves || []).forEach(function (leaf) {
        leafByKey[leaf.key] = leaf;
        var list = leavesBySkill[leaf.skillId];
        if (!list) leavesBySkill[leaf.skillId] = list = [];
        list.push(leaf);
      });
    });
  }

  function relayout() {
    if (!shape || !api || !root.GinkgoRender) return;
    cachedStates = null;
    stateGen += 1;
    model = root.GinkgoRender.layout(shape, api.chapters(), {
      states: stateRows(),
      startHere: !!(api.startHere && api.startHere())
    });
    if (root.GinkgoScale && model && !model.leafIndex) model.leafIndex = root.GinkgoScale.buildIndex(model);
    indexLeaves();
    if (svg) root.GinkgoRender.invalidatePanBitmap(svg);
  }

  function reducedMotionOn() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** Drop the cached SVG client rect after a resize, park, or cover change. */
  function invalidateSvgRect() {
    svgRect = null;
    sizeCache = null;
    hostHeightCache = 0;
    panelOpenSeen = null;
  }

  /** SVG client box, cached until the next layout invalidation. */
  function svgBox() {
    if (!svg) return { left: 0, top: 0, width: 1, height: 1 };
    if (!svgRect) svgRect = svg.getBoundingClientRect();
    return svgRect;
  }

  /** GPU-composited camera transform for the live tree. */
  function cameraTransform() {
    return 'translate3d(' + view.x + 'px,' + view.y + 'px,0) scale(' + view.k + ')';
  }

  /**
   * Mark the camera as actively panning or zooming.
   * will-change stays on only while that interaction is live.
   */
  function setInteracting(on) {
    interacting = !!on;
    if (interactTimer) {
      clearTimeout(interactTimer);
      interactTimer = 0;
    }
    if (!camera) return;
    if (interacting) {
      if (camera.style.willChange !== 'transform') camera.style.willChange = 'transform';
      return;
    }
    if (camera.style.willChange) camera.style.willChange = '';
  }

  /** Keep will-change through a short wheel/zoom burst, then drop it. */
  function holdInteraction() {
    setInteracting(true);
    interactTimer = setTimeout(function () {
      interactTimer = 0;
      if (drag && drag.moved || pinch || flying) return;
      setInteracting(false);
    }, 180);
  }

  /** Coalesce pan/zoom redraws to one paint on the next animation frame. */
  function scheduleInteractionPaint() {
    if (paintRaf) return;
    paintRaf = requestAnimationFrame(function () {
      paintRaf = 0;
      if (!covered && model) paint();
    });
  }

  /** Apply any coalesced pan/zoom paint immediately, then draw. */
  function flushInteractionPaint() {
    if (paintRaf) {
      cancelAnimationFrame(paintRaf);
      paintRaf = 0;
    }
    if (!covered && model) paint();
  }

  function viewport(size) {
    size = size || clientSize();
    var w = size.w;
    var h = size.h;
    var k = view.k || 1;
    var pad = 240 / k;
    return {
      minX: (0 - view.x) / k - pad,
      minY: (0 - view.y) / k - pad,
      maxX: (w - view.x) / k + pad,
      maxY: (h - view.y) / k + pad
    };
  }

  /** Leaf that currently holds keyboard focus, or the leaf waiting on settle. */
  function keyboardFocusKey() {
    var active = document.activeElement;
    if (active && svg && svg.contains(active) && active.classList && active.classList.contains('leaf')
      && active.getAttribute('data-skill')) {
      return active.getAttribute('data-leaf') || '';
    }
    if (svg && root.GinkgoRender && root.GinkgoRender.zoomPendingFocusKey) {
      return root.GinkgoRender.zoomPendingFocusKey(svg) || '';
    }
    return '';
  }

  function drawOptions() {
    /* One size read per draw. The overview canvas reuses it so a restore
       paint does not flush layout again just to size the leaf canvas. */
    var size = clientSize();
    return {
      states: stateRows(),
      zoom: view.k,
      labels: api && api.labels ? api.labels() : {},
      view: viewport(size),
      viewW: size.w,
      viewH: size.h,
      labelLayers: true,
      reducedMotion: reducedMotionOn(),
      decor: true,
      learner: api && api.learner ? api.learner() : '',
      selected: target ? { kind: target.kind === 'leaf' ? 'skill' : target.kind, id: target.id } : null,
      scaleLod: true,
      camera: { x: view.x, y: view.y, k: view.k },
      focusKey: keyboardFocusKey() || hoverKey || anchorKey || '',
      stateGen: stateGen,
      pinCanvas: pinCanvas
    };
  }

  /**
   * Screen y of the grass line for the current camera. The line is the
   * trunk buttress, so it pans and zooms with the tree. Returns null
   * until a model exists.
   */
  function groundLine() {
    if (!model || !model.trunk || !root.GinkgoRender || !root.GinkgoRender.trunkHorizonY) return null;
    var worldY = root.GinkgoRender.trunkHorizonY(model.trunk);
    var Sky = root.SkillgroveSky;
    if (Sky && typeof Sky.groundScreenY === 'function') return Sky.groundScreenY(worldY, view.y, view.k || 1);
    return view.y + worldY * (view.k || 1);
  }

  /**
   * Place the shared grass strip on the trunk base. One element, moved
   * with a transform while the horizon is on screen. Hidden when the
   * stage is covered or the line is below the view. No per-frame drawing.
   */
  function placeGround() {
    var host = api && api.host && api.host();
    if (!host) host = document.getElementById('treeView');
    if (!host) return;
    var el = document.getElementById('skyGround');
    if (!el) {
      el = document.createElement('div');
      el.id = 'skyGround';
      el.setAttribute('aria-hidden', 'true');
    }
    if (el.parentNode !== host) host.insertBefore(el, host.firstChild);
    /* The cached height was read with the SVG box, before a snapshot hide
       dirtied the tree. Reading clientHeight here would lay the SVG out again. */
    var vh = hostHeightCache > 1 ? hostHeightCache : host.clientHeight;
    var screenY = groundLine();
    if (covered || !host.isConnected || host.hidden || vh < 2 || screenY == null || screenY >= vh) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var lineH = screenY <= 0 ? '0px' : (4 * (view.k || 1)) + 'px';
    var transform = screenY <= 0 ? 'translate3d(0px,0px,0)' : 'translate3d(0px,' + screenY + 'px,0)';
    var stamp = vh + '|' + transform + '|' + lineH + '|' + (interacting ? '1' : '0');
    if (stamp === groundStamp && el.parentNode === host) return;
    groundStamp = stamp;
    /* Rewriting width and height on every pan frame dirties layout of the
       stage. The ground only needs a new transform while the camera moves. */
    if (el.style.left !== '0px') el.style.left = '0px';
    if (el.style.width !== '100%') el.style.width = '100%';
    if (el.style.top !== '0px') el.style.top = '0px';
    var height = vh + 'px';
    if (el.style.height !== height) el.style.height = height;
    var willChange = interacting ? 'transform' : '';
    if (el.style.willChange !== willChange) el.style.willChange = willChange;
    if (el.style.transform !== transform) el.style.transform = transform;
    if (el.style.getPropertyValue('--ground-line-h') !== lineH) el.style.setProperty('--ground-line-h', lineH);
  }

  function applyCamera() {
    if (!camera) {
      placeGround();
      return;
    }
    if (fastCamera || interacting || flying) {
      if (camera.style.transformBox !== 'view-box') camera.style.transformBox = 'view-box';
      if (camera.style.transformOrigin !== '0 0') camera.style.transformOrigin = '0 0';
      if (interacting && camera.style.willChange !== 'transform') camera.style.willChange = 'transform';
      if (!interacting && camera.style.willChange) camera.style.willChange = '';
      if (camera.hasAttribute('transform')) camera.removeAttribute('transform');
      var next = cameraTransform();
      if (camera.style.transform !== next) camera.style.transform = next;
      placeGround();
      /* Wheel and API zoom do not move the pointer. Hit-testing every leaf
         on those frames costs more than the camera transform itself. */
      if (!interacting && !flying) {
        applyHoverCursor();
        syncHoverHighlight();
      }
      return;
    }
    if (camera.style.willChange) camera.style.willChange = '';
    if (camera.style.transform) camera.style.transform = '';
    if (camera.style.transformOrigin) camera.style.transformOrigin = '';
    camera.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
    placeGround();
    applyHoverCursor();
    syncHoverHighlight();
  }

  function panOptions() {
    var size = clientSize();
    return {
      zoom: view.k,
      reducedMotion: reducedMotionOn(),
      viewW: size.w,
      viewH: size.h,
      viewX: view.x,
      viewY: view.y
    };
  }

  /* The whole tree is inside the viewport, so a pan cannot reveal new leaves. */
  function treeOnScreen() {
    if (!model || !model.bounds || !svg) return false;
    var b = model.bounds;
    var size = clientSize();
    var k = view.k || 1;
    var pad = 8;
    var x0 = view.x + b.minX * k;
    var y0 = view.y + b.minY * k;
    var x1 = view.x + b.maxX * k;
    var y1 = view.y + b.maxY * k;
    return x0 >= -pad && y0 >= -pad && x1 <= size.w + pad && y1 <= size.h + pad;
  }

  /* A reveal waits one frame so a night-mode rebuild cannot re-hold sparkles
     in the same turn that released them. paint and zoom cancel the wait. */
  var bitmapShow = 0;

  function cancelBitmapShow() {
    bitmapShow += 1;
  }

  function showReadyBitmap() {
    if (!svg || !model || covered || !root.GinkgoRender) return;
    cancelBitmapShow();
    var gen = bitmapShow;
    requestAnimationFrame(function () {
      if (gen !== bitmapShow || covered || !svg || !model || !root.GinkgoRender) return;
      /* The overview signature is zoom-only: the bitmap is the whole tree and
         the canvas position applies the camera. A same-zoom build can finish
         after a badge click and would cover the vector highlight, so a fly or
         a held target keeps the vectors up. */
      if (flying || crispHold) return;
      if (!overviewHold && !treeOnScreen()) return;
      var opts = panOptions();
      if (!root.GinkgoRender.usePanBitmap(svg, model, view.k, true, opts)) return;
      fastCamera = true;
      root.GinkgoRender.holdSparkles(true);
      applyCamera();
    });
  }

  function scheduleBitmap() {
    if (!treeOnScreen()) {
      if (bitmapTimer) {
        clearTimeout(bitmapTimer);
        bitmapTimer = 0;
      }
      return;
    }
    if (bitmapTimer) clearTimeout(bitmapTimer);
    bitmapTimer = setTimeout(function () {
      bitmapTimer = 0;
      if (covered || !svg || !model || !root.GinkgoRender) return;
      if (flying || crispHold || !treeOnScreen()) return;
      var opts = panOptions();
      if (!root.GinkgoRender.panBitmapEligible(model, view.k, 0, svg)) return;
      root.GinkgoRender.ensurePanBitmap(svg, model, opts).then(function (ok) {
        if (!ok || !svg || !root.GinkgoRender) return;
        if (flying || crispHold) return;
        if (!root.GinkgoRender.panBitmapMatches(svg, view.k, panOptions())) {
          root.GinkgoRender.invalidatePanBitmap(svg);
          return;
        }
        showReadyBitmap();
      });
    }, 0);
  }

  function remember() {
    if (!api || !api.writeCamera || covered) return;
    api.writeCamera({ x: rounds(view.x), y: rounds(view.y), k: rounds(view.k) });
  }

  function rememberSoon() {
    if (rememberTimer) clearTimeout(rememberTimer);
    rememberTimer = setTimeout(function () {
      rememberTimer = 0;
      remember();
    }, 160);
  }

  function clientSize() {
    /* Re-reading clientWidth flushes layout of the whole tree. The cached box
       stays valid until a resize, park, or cover clears it. Fit and home set
       readLiveSize so a resize cannot leave a stale camera. */
    if (paintSize) return paintSize;
    /* Opening the skill panel can shrink the SVG in the same turn. The
       resize observer has not fired yet, so a cached box would center the
       leaf on the old width. */
    var dock = document.getElementById('panel');
    var panelOpen = !!(dock && dock.classList.contains('open'));
    if (panelOpenSeen !== null && panelOpenSeen !== panelOpen) {
      sizeCache = null;
      hostHeightCache = 0;
      svgRect = null;
    }
    panelOpenSeen = panelOpen;
    if (!readLiveSize && sizeCache) return sizeCache;
    var next = {
      w: Math.max(1, svg && svg.clientWidth || 1),
      h: Math.max(1, svg && svg.clientHeight || 1)
    };
    if (next.w > 1 && next.h > 1) sizeCache = next;
    /* Record the host height in the same clean layout pass. placeGround
       reuses it so a later camera paint does not flush the tree again. */
    var host = api && api.host && api.host();
    if (!host) host = document.getElementById('treeView');
    if (host && host.clientHeight > 1) hostHeightCache = host.clientHeight;
    return next;
  }

  function zoomBitmapOptions() {
    var size = clientSize();
    return {
      camera: { x: view.x, y: view.y, k: view.k },
      /* The settled camera is the only crop a new snapshot show may use.
         The live camera has already moved by the first zoom frame. */
      anchor: settledCam || { x: view.x, y: view.y, k: view.k },
      lod: currentLodBand(),
      viewW: size.w,
      viewH: size.h
    };
  }

  function hideZoomBitmap() {
    if (svg && root.GinkgoRender && root.GinkgoRender.useZoomBitmap) {
      root.GinkgoRender.useZoomBitmap(svg, false);
    }
  }

  /** Show the settled viewport snapshot when it matches the painted LOD. */
  function showZoomBitmap() {
    if (!svg || !root.GinkgoRender || !root.GinkgoRender.useZoomBitmap) return false;
    return root.GinkgoRender.useZoomBitmap(svg, true, zoomBitmapOptions());
  }

  function cancelZoomBitmap() {
    zoomBitmapGen += 1;
    if (zoomBitmapTimer) {
      clearTimeout(zoomBitmapTimer);
      zoomBitmapTimer = 0;
    }
  }

  /** Capture the settled tree after paint so the next zoom can scale a bitmap. */
  function scheduleZoomBitmap() {
    if (!svg || !model || covered || !root.GinkgoRender || !root.GinkgoRender.ensureZoomBitmap) return;
    /* A pan paint runs every frame. Capturing then would serialize the tree
       on the gesture and the snapshot would be stale as soon as the camera moved.
       An active pointer press holds capture too, so a queued timeout cannot
       snapshot while the pointer is down. */
    if (drag || wheelPanTimer) return;
    cancelZoomBitmap();
    var gen = zoomBitmapGen;
    zoomBitmapTimer = setTimeout(function () {
      zoomBitmapTimer = 0;
      if (gen !== zoomBitmapGen || covered || flying || zoomSettleTimer || !svg || !model) return;
      /* A pan can start after this capture was queued. Serializing then would
         snapshot a camera the gesture has already left. */
      if (drag || wheelPanTimer) return;
      if (root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(svg)) return;
      /* Recapture when the settled camera, tree, or progress no longer matches.
         A sweep still scales the snapshot captured for this same tree. */
      var opts = zoomBitmapOptions();
      if (root.GinkgoRender.zoomBitmapMatches && root.GinkgoRender.zoomBitmapMatches(svg, opts)) return;
      root.GinkgoRender.ensureZoomBitmap(svg, opts);
    }, 0);
  }

  /**
   * Update leaf DOM and the overview canvas for a new LOD band without
   * rebuilding labels. The settle frame does the full paint.
   */
  function paintLodBand() {
    if (!svg || !model || covered || !root.GinkgoRender) return;
    fastCamera = true;
    applyCamera();
    /* Cover the vector world before the LOD CSS change so showing or hiding
       every leaf does not land in this zoom frame. */
    var coveredByBitmap = showZoomBitmap();
    var worldNode = svg.querySelector('#treeWorld');
    if (worldNode && root.GinkgoRender.applyLodBand) {
      root.GinkgoRender.applyLodBand(svg, worldNode, model, drawOptions());
    } else if (worldNode && root.GinkgoRender.syncScaleLod) {
      root.GinkgoRender.syncScaleLod(svg, worldNode, model, drawOptions());
    }
    paintedLod = currentLodBand();
    if (!coveredByBitmap && !showZoomBitmap()) hideZoomBitmap();
    scheduleZoomSettle();
  }

  function paint() {
    if (!svg || !model || covered || !root.GinkgoRender) return;
    hideZoomBitmap();
    if (paintRaf) {
      cancelAnimationFrame(paintRaf);
      paintRaf = 0;
    }
    cancelBitmapShow();
    overviewHold = false;
    var opts = panOptions();
    root.GinkgoRender.holdSparkles(false);
    /* Live scale LOD paints leaves on a viewport canvas, so the overview
       bitmap would snapshot wood without the current leaf layer. */
    if (!root.GinkgoScale) {
      root.GinkgoRender.usePanBitmap(svg, model, view.k, false, opts);
      if (root.GinkgoRender.panBitmapReady(svg) && !root.GinkgoRender.panBitmapMatches(svg, view.k, opts)) {
        root.GinkgoRender.invalidatePanBitmap(svg);
      }
    } else {
      root.GinkgoRender.usePanBitmap(svg, model, view.k, false, opts);
      root.GinkgoRender.invalidatePanBitmap(svg);
    }
    fastCamera = !flying && !crispHold && treeOnScreen();
    applyCamera();
    root.GinkgoRender.draw(svg, model, drawOptions());
    /* The settle draw marks the keyboard leaf kept. Restore focus after that,
       and only when the leaf is still a visible stop. */
    if (root.GinkgoRender.restoreZoomFocus) root.GinkgoRender.restoreZoomFocus(svg);
    applyHoverCursor();
    refreshHoverKey();
    drawLinks();
    paintedLod = currentLodBand();
    settledCam = { x: view.x, y: view.y, k: view.k };
    if (!root.GinkgoScale && !flying && !crispHold) scheduleBitmap();
    if (!flying) scheduleZoomBitmap();
  }

  /** Current scale-LOD band for the live camera, or '' before the catalog exists. */
  function currentLodBand() {
    if (!model || !root.GinkgoScale) return '';
    return root.GinkgoScale.lodForModel(model, view.k);
  }

  /* Pure translation while the whole tree is on screen, or a bitmap already
     matches this zoom. Skips the per-leaf redraw. */
  function tryOverviewPan() {
    if (root.GinkgoScale) return false;
    if (!svg || !model || !root.GinkgoRender || covered) return false;
    cancelBitmapShow();
    var onScreen = treeOnScreen();
    if (!onScreen && !overviewHold) return false;
    var opts = panOptions();
    var bitmap = root.GinkgoRender.usePanBitmap(svg, model, view.k, true, opts);
    if (!bitmap) root.GinkgoRender.usePanBitmap(svg, model, view.k, false, opts);
    overviewHold = true;
    fastCamera = true;
    root.GinkgoRender.holdSparkles(true);
    applyCamera();
    return true;
  }

  /**
   * Scale-LOD pan: move the camera with a CSS transform and leave leaf DOM,
   * labels, and the overview canvas until the gesture settles.
   * When the settled viewport snapshot is ready, the pan scales that bitmap
   * instead of transforming every near-zoom leaf. Returns true when the live
   * scale renderer owns the pan.
   */
  function tryScalePan() {
    if (!root.GinkgoScale) return false;
    if (!svg || !model || !root.GinkgoRender || covered) return false;
    cancelBitmapShow();
    /* A zoom or pinch may have queued an 80 ms settle. That paint would
       redraw the leaves and hide the snapshot in the middle of the pan. */
    cancelZoomSettle();
    overviewHold = true;
    fastCamera = true;
    root.GinkgoRender.holdSparkles(true);
    applyCamera();
    if (!showZoomBitmap()) hideZoomBitmap();
    return true;
  }

  /* The bitmap on screen is the one for this zoom and these label measurements. */
  function overviewBitmapCurrent() {
    if (!svg || !root.GinkgoRender || !root.GinkgoRender.panBitmapVisible(svg)) return false;
    return root.GinkgoRender.panBitmapMatches(svg, view.k, panOptions());
  }

  function endWheelPan() {
    wheelPanTimer = 0;
    if (!overviewHold) {
      flushInteractionPaint();
      return;
    }
    overviewHold = false;
    if (overviewBitmapCurrent()) return;
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(false);
    fastCamera = treeOnScreen();
    paint();
  }

  function restore() {
    var cam = api && api.readCamera && api.readCamera();
    if (!cam) return false;
    view.x = cam.x;
    view.y = cam.y;
    view.k = clamp(cam.k, 0.05, 8);
    applyCamera();
    paint();
    return true;
  }

  function cancelZoomSettle() {
    zoomGen += 1;
    if (zoomSettleTimer) clearTimeout(zoomSettleTimer);
    zoomSettleTimer = 0;
  }

  /* One crisp draw after a burst of zoomed-in steps. Each step only moves the
     camera; packing every skill badge on the step itself takes long enough
     to stall the gesture. */
  function scheduleZoomSettle() {
    zoomGen += 1;
    var gen = zoomGen;
    if (zoomSettleTimer) clearTimeout(zoomSettleTimer);
    zoomSettleTimer = setTimeout(function () {
      zoomSettleTimer = 0;
      if (gen !== zoomGen || covered || !svg || !model) return;
      /* A pan that started after this timer was queued owns the camera
         until pointer-up or the wheel-pan timeout. */
      if (overviewHold || wheelPanTimer || (drag && drag.moved)) return;
      paint();
      remember();
    }, 80);
  }

  /**
   * Apply a camera whose zoom just changed.
   * The camera stays on a CSS transform for the whole sweep. Labels, leaf
   * DOM, and the far/mid canvas redraw on the 80 ms settle, or immediately
   * when the LOD band changes.
   */
  function noteZoom() {
    cancelBitmapShow();
    if (svg && model && root.GinkgoRender) {
      root.GinkgoRender.usePanBitmap(svg, model, view.k, false, panOptions());
      root.GinkgoRender.holdSparkles(true);
    }
    holdInteraction();
    var lod = currentLodBand();
    /* Keep the GPU camera during a continuous sweep. Labels, leaf DOM, and
       the far/mid canvas catch up on the settle frame. A LOD band change
       paints immediately so a zoom-out still mounts the canvas before the
       caller reads stats. */
    fastCamera = true;
    applyCamera();
    if (lod && paintedLod && lod !== paintedLod) {
      cancelZoomSettle();
      cancelZoomBitmap();
      paintLodBand();
      return;
    }
    if (!showZoomBitmap()) hideZoomBitmap();
    scheduleZoomSettle();
  }

  function fit() {
    cancelZoomSettle();
    crispHold = false;
    pressHit = null;
    if (!model || !svg || covered) {
      stopFly();
      return;
    }
    var b = model.bounds;
    var pad = 48;
    /* Measure before stopFly hides the zoom snapshot. That hide dirties the
       tree, and the size read would otherwise lay the whole SVG out. */
    readLiveSize = true;
    var size = clientSize();
    readLiveSize = false;
    stopFly();
    var bw = Math.max(1, b.maxX - b.minX);
    var bh = Math.max(1, b.maxY - b.minY);
    view.k = clamp(Math.min((size.w - pad * 2) / bw, (size.h - pad * 2) / bh), 0.05, 8);
    view.x = size.w / 2 - ((b.minX + b.maxX) / 2) * view.k;
    view.y = size.h / 2 - ((b.minY + b.maxY) / 2) * view.k;
    applyCamera();
    paintSize = size;
    pinCanvas = true;
    try { paint(); }
    finally {
      paintSize = null;
      pinCanvas = false;
    }
    remember();
  }

  function home(preferSaved) {
    cancelZoomSettle();
    crispHold = false;
    pressHit = null;
    if (preferSaved) {
      stopFly();
      if (restore()) return;
    }
    if (!model || !svg || covered) {
      if (!preferSaved) stopFly();
      return;
    }
    /* Same order as fit: measure before the snapshot hide dirties layout. */
    readLiveSize = true;
    var size = clientSize();
    readLiveSize = false;
    if (!preferSaved) stopFly();
    var trunkH = model.trunk && model.trunk.height || 800;
    view.k = clamp(size.h * 0.62 / trunkH, 0.05, 8);
    view.x = size.w / 2;
    var startLeaf = firstLeaf('start-here');
    if (startLeaf) view.y = size.h - 64 - startLeaf.y * view.k;
    else view.y = size.h - 36;
    applyCamera();
    paintSize = size;
    try { paint(); }
    finally { paintSize = null; }
    remember();
  }

  function stopFly() {
    var wasFlying = flying;
    flyGen += 1;
    flying = false;
    if (wasFlying) hideZoomBitmap();
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(false);
  }

  /* Width reserved by the open skill panel on a wide viewport. */
  function panelOffset() {
    var size = clientSize();
    var dock = document.getElementById('panel');
    if (dock && dock.classList.contains('open') && size.w >= 700) return Math.min(372, size.w * 0.94);
    return 0;
  }

  function leafCamera(leaf) {
    if (!leaf || !svg) return null;
    var size = clientSize();
    var panel = panelOffset();
    var reach = Math.max(leaf.radius || 10, 10);
    var k = clamp(120 / (reach * 2), 0.05, 8);
    return {
      k: k,
      x: (size.w - panel) / 2 - leaf.x * k,
      y: size.h / 2 - leaf.y * k
    };
  }

  function growBox(box, x, y, r) {
    var pad = r || 0;
    if (x - pad < box.minX) box.minX = x - pad;
    if (y - pad < box.minY) box.minY = y - pad;
    if (x + pad > box.maxX) box.maxX = x + pad;
    if (y + pad > box.maxY) box.maxY = y + pad;
  }

  function addTwigBox(box, twig) {
    if (!twig) return;
    growBox(box, twig.base.x, twig.base.y, 8);
    growBox(box, twig.tip.x, twig.tip.y, 8);
    var leaves = twig.leaves || [];
    for (var i = 0; i < leaves.length; i++) {
      var leaf = leaves[i];
      growBox(box, leaf.x, leaf.y, leaf.radius || 12);
    }
  }

  function addShootBox(box, shoot) {
    if (!shoot) return;
    growBox(box, shoot.base.x, shoot.base.y, 12);
    growBox(box, shoot.tip.x, shoot.tip.y, 12);
    var twigs = shoot.twigs || [];
    for (var i = 0; i < twigs.length; i++) addTwigBox(box, twigs[i]);
  }

  /** Return the laid-out shoot with this id, or null. */
  function shootById(id) {
    var shoots = model && model.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      if (shoots[i].id === id) return shoots[i];
    }
    return null;
  }

  function clusterBox(kind, id) {
    var box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var shoots = model && model.shoots || [];
    if (kind === 'limb') {
      var limbs = model.limbs || [];
      for (var i = 0; i < limbs.length; i++) {
        var limb = limbs[i];
        if (limb.id !== id) continue;
        growBox(box, limb.base.x, limb.base.y, 20);
        if (limb.mid) growBox(box, limb.mid.x, limb.mid.y, 20);
        growBox(box, limb.tip.x, limb.tip.y, 20);
      }
      for (var s = 0; s < shoots.length; s++) {
        if (shoots[s].limb === id) addShootBox(box, shoots[s]);
      }
    } else if (kind === 'shoot') {
      for (var n = 0; n < shoots.length; n++) {
        if (shoots[n].id === id) addShootBox(box, shoots[n]);
      }
    } else if (kind === 'twig') {
      for (var t = 0; t < shoots.length; t++) {
        var twigs = shoots[t].twigs || [];
        for (var u = 0; u < twigs.length; u++) {
          if (twigs[u].id === id) addTwigBox(box, twigs[u]);
        }
      }
    }
    if (!isFinite(box.minX) || box.maxX <= box.minX || box.maxY <= box.minY) return null;
    return box;
  }

  function cameraForBox(box) {
    if (!box || !svg) return null;
    /* Scope flights use this path directly. Measure the live SVG so a stale
       cache cannot frame the course against the previous viewport. */
    invalidateSvgRect();
    var size = clientSize();
    var panel = panelOffset();
    var pad = 56;
    var bw = Math.max(1, box.maxX - box.minX);
    var bh = Math.max(1, box.maxY - box.minY);
    var availW = Math.max(80, size.w - panel - pad * 2);
    var availH = Math.max(80, size.h - pad * 2);
    var k = clamp(Math.min(availW / bw, availH / bh), 0.05, 8);
    return {
      k: k,
      x: (size.w - panel) / 2 - ((box.minX + box.maxX) / 2) * k,
      y: size.h / 2 - ((box.minY + box.maxY) / 2) * k
    };
  }

  function cameraFor(kind, id) {
    /* A fly centers on the viewport the user sees now. Drop the cached box
       so a resize or panel open in the previous turn cannot aim the camera
       at the old width. */
    invalidateSvgRect();
    if (kind === 'leaf') return leafCamera(anchorLeaf() || firstLeaf(id));
    return cameraForBox(clusterBox(kind, id));
  }

  /* Move the camera to `cam`. Jumps when reduced motion is on. A later fly, zoom, or pan cancels this one. */
  function flyTo(cam) {
    if (!cam || !svg || covered) return;
    cancelZoomSettle();
    flyGen += 1;
    var gen = flyGen;
    flying = true;
    crispHold = true;
    fastCamera = true;
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(true);
    applyCamera();
    /* The flight itself stays on the snapshot. The selection stroke still has
       to land before the caller reads the limb, the same as the old fly paint. */
    if (root.GinkgoRender && root.GinkgoRender.highlightTarget) {
      root.GinkgoRender.highlightTarget(svg, drawOptions().selected, model);
    }
    showZoomBitmap();
    if (reducedMotionOn() || !window.requestAnimationFrame) {
      flying = false;
      view.x = cam.x;
      view.y = cam.y;
      view.k = cam.k;
      paint();
      remember();
      return;
    }
    var from = { x: view.x, y: view.y, k: view.k };
    var t0 = performance.now();
    var step = function (now) {
      if (gen !== flyGen) return;
      var t = Math.min(1, (now - t0) / 420);
      var e = 1 - Math.pow(1 - t, 3);
      var ratio = from.k > 0 ? cam.k / from.k : 1;
      view.k = from.k * Math.pow(ratio, e);
      view.x = from.x + (cam.x - from.x) * e;
      view.y = from.y + (cam.y - from.y) * e;
      if (t < 1) {
        fastCamera = true;
        applyCamera();
        /* Scope flights keep the snapshot until the camera lands. LOD and
           labels catch up on the final paint, which the filter bench does
           not wait for. */
        if (!showZoomBitmap()) hideZoomBitmap();
        requestAnimationFrame(step);
      } else {
        flying = false;
        view.x = cam.x;
        view.y = cam.y;
        view.k = cam.k;
        paint();
        remember();
      }
    };
    requestAnimationFrame(step);
  }

  function showTarget(kind, id, fly) {
    target = kind && id ? { kind: kind, id: id } : null;
    /* A held target stays on vectors. Clearing it lets the overview bitmap return. */
    crispHold = !!target;
    var cam = fly ? cameraFor(kind, id) : null;
    if (cam) flyTo(cam);
    else paint();
  }

  function firstLeaf(skillId) {
    var list = leavesBySkill[skillId];
    return list && list.length ? list[0] : null;
  }

  function anchorLeaf() {
    var leaf = anchorKey && leafByKey[anchorKey];
    if (leaf && leaf.skillId === anchorId) return leaf;
    return firstLeaf(anchorId);
  }

  function highlight(id, focus) {
    anchorId = id || '';
    if (!model) return;
    if (!id) {
      anchorKey = '';
      showTarget('', '', false);
      return;
    }
    var keep = anchorKey && leafByKey[anchorKey];
    if (!keep || keep.skillId !== id) {
      var next = firstLeaf(id);
      anchorKey = next ? next.key : '';
    }
    showTarget('leaf', id, !!focus);
  }

  function nearest(list, x, y) {
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < list.length; i++) {
      var leaf = list[i];
      var d = (leaf.x - x) * (leaf.x - x) + (leaf.y - y) * (leaf.y - y);
      if (d < bestD) {
        bestD = d;
        best = leaf;
      }
    }
    return best;
  }

  function crossesView(x1, y1, x2, y2) {
    if (!svg) return true;
    var size = clientSize();
    var ax = view.x + x1 * view.k;
    var ay = view.y + y1 * view.k;
    var bx = view.x + x2 * view.k;
    var by = view.y + y2 * view.k;
    var minX = -80, minY = -80, maxX = size.w + 80, maxY = size.h + 80;
    var dx = bx - ax, dy = by - ay;
    var p = [-dx, dx, -dy, dy];
    var q = [ax - minX, maxX - ax, ay - minY, maxY - ay];
    var u1 = 0, u2 = 1;
    for (var i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) {
        if (q[i] < 0) return false;
      } else {
        var t = q[i] / p[i];
        if (p[i] < 0) {
          if (t > u2) return false;
          if (t > u1) u1 = t;
        } else {
          if (t < u1) return false;
          if (t < u2) u2 = t;
        }
      }
    }
    return u1 <= u2;
  }

  function addLine(x1, y1, x2, y2, kind) {
    if (!crossesView(x1, y1, x2, y2)) return;
    var sw = (3 / (view.k || 1)).toFixed(2);
    links.appendChild(svgEl('line', {
      x1: x1.toFixed(2),
      y1: y1.toFixed(2),
      x2: x2.toFixed(2),
      y2: y2.toFixed(2),
      class: kind,
      stroke: kind === 'in' ? IN : OUT,
      'stroke-width': sw,
      'stroke-linecap': 'round',
      fill: 'none'
    }));
  }

  /* True when the quadratic arc, not only its chord, can meet the padded view. */
  function arcCrossesView(from, to, cx, cy) {
    return crossesView(from.x, from.y, to.x, to.y)
      || crossesView(from.x, from.y, cx, cy)
      || crossesView(cx, cy, to.x, to.y);
  }

  /* Dashed gold arc from the focused copy to another copy of the same skill. */
  function addDup(from, to) {
    if (!from || !to) return;
    var sw = (2.4 / (view.k || 1)).toFixed(2);
    var dash = (7 / (view.k || 1)).toFixed(2) + ' ' + (5 / (view.k || 1)).toFixed(2);
    var mx = (from.x + to.x) / 2;
    var my = (from.y + to.y) / 2;
    var dx = to.x - from.x;
    var dy = to.y - from.y;
    var len = Math.hypot(dx, dy) || 1;
    var bow = Math.min(48, len * 0.18);
    var cx = mx - (dy / len) * bow;
    var cy = my + (dx / len) * bow;
    if (!arcCrossesView(from, to, cx, cy)) return;
    links.appendChild(svgEl('path', {
      class: 'dup',
      d: 'M' + from.x.toFixed(2) + ' ' + from.y.toFixed(2)
        + ' Q' + cx.toFixed(2) + ' ' + cy.toFixed(2)
        + ' ' + to.x.toFixed(2) + ' ' + to.y.toFixed(2),
      stroke: DUP,
      'stroke-width': sw,
      'stroke-dasharray': dash,
      'stroke-linecap': 'round',
      fill: 'none'
    }));
  }

  function drawHotRings(skillId) {
    if (!skillId) return;
    var copies = leavesBySkill[skillId] || [];
    var sw = (2.5 / (view.k || 1)).toFixed(2);
    copies.forEach(function (leaf) {
      links.appendChild(svgEl('circle', {
        class: 'leaf-hot',
        cx: leaf.x.toFixed(2),
        cy: leaf.y.toFixed(2),
        r: Math.max(leaf.radius, 8).toFixed(2),
        fill: 'none',
        stroke: IN,
        'stroke-width': sw
      }));
    });
  }

  /* Links follow the hovered leaf when one is under a mouse or pen, otherwise
     the selected skill. Rings stay on the selected copies even when lines
     are toggled off, so the selection remains visible. */
  function drawLinks() {
    if (!links) return;
    while (links.firstChild) links.removeChild(links.firstChild);
    if (!model) return;
    var hovered = hoverKey && leafByKey[hoverKey];
    if (hovered && hovered.skillId !== anchorId) drawHotRings(hovered.skillId);
    if (anchorId) drawHotRings(anchorId);
    if (!linksOn) return;
    var focus = hovered || (anchorId ? anchorLeaf() : null);
    if (!focus || !api) return;
    var focusId = focus.skillId;
    var copies = leavesBySkill[focusId] || [];
    if (copies.length > 1) {
      copies.forEach(function (leaf) {
        if (leaf.key !== focus.key) addDup(focus, leaf);
      });
    }
    var pres = api.prereqs ? api.prereqs(focusId) : [];
    var deps = api.dependents ? api.dependents(focusId) : [];
    pres.forEach(function (id) {
      var leaf = nearest(leavesBySkill[id] || [], focus.x, focus.y);
      if (leaf) addLine(leaf.x, leaf.y, focus.x, focus.y, 'in');
    });
    deps.forEach(function (id) {
      var leaf = nearest(leavesBySkill[id] || [], focus.x, focus.y);
      if (leaf) addLine(focus.x, focus.y, leaf.x, leaf.y, 'out');
    });
  }

  function worldPoint(clientX, clientY) {
    var rect = svgBox();
    return {
      x: (clientX - rect.left - view.x) / view.k,
      y: (clientY - rect.top - view.y) / view.k
    };
  }

  /* Badge or leaf under this client point, using the camera right now. */
  function hitAt(clientX, clientY) {
    if (!svg || !root.GinkgoRender) return null;
    var at = worldPoint(clientX, clientY);
    var badge = root.GinkgoRender.hitBadge(svg, at.x, at.y);
    if (badge) return { badge: badge };
    var leaf = hitSkill(clientX, clientY);
    if (leaf) return { leaf: leaf };
    return null;
  }

  function hitSkill(clientX, clientY) {
    if (!model || !world || !root.GinkgoRender) return null;
    var at = worldPoint(clientX, clientY);
    if (root.GinkgoScale && model.leafIndex) {
      var pad = 48 / Math.max(view.k || 1, 0.05);
      var cand = root.GinkgoScale.queryPoint(model.leafIndex, at.x, at.y, pad);
      cand.sort(function (a, b) { return (a.paintOrder || 0) - (b.paintOrder || 0); });
      for (var c = cand.length - 1; c >= 0; c--) {
        var item = cand[c];
        var state = api && api.stateOf ? api.stateOf(item.skillId) : 'level2';
        if (root.GinkgoRender.leafContains(item, at.x, at.y, state, view.k)) return item;
      }
      if (root.GinkgoScale.lodForModel(model, view.k) === 'far') {
        var twigs = root.GinkgoScale.queryTwigs(model.leafIndex, {
          minX: at.x, minY: at.y, maxX: at.x, maxY: at.y
        }, pad);
          var best = null;
          var bestD = Infinity;
          for (var t = 0; t < twigs.length; t++) {
            var leaves = twigs[t].leaves || [];
            if (!leaves.length) continue;
            var sx = 0;
            var sy = 0;
            for (var li = 0; li < leaves.length; li++) {
              sx += leaves[li].x;
              sy += leaves[li].y;
            }
            var cx = sx / leaves.length;
            var cy = sy / leaves.length;
            var dx = at.x - cx;
            var dy = at.y - cy;
            var dist = dx * dx + dy * dy;
            var reach = Math.max(2.2, Math.min(9, 1.6 + Math.sqrt(leaves.length) * 1.4)) / Math.max(view.k || 1, 0.05);
            if (dist <= reach * reach && dist < bestD) {
              bestD = dist;
              var nearest = leaves[0];
              var nearestD = Infinity;
              for (var ni = 0; ni < leaves.length; ni++) {
                var ndx = at.x - leaves[ni].x;
                var ndy = at.y - leaves[ni].y;
                var nd = ndx * ndx + ndy * ndy;
                if (nd < nearestD) {
                  nearestD = nd;
                  nearest = leaves[ni];
                }
              }
              best = nearest;
            }
          }
          if (best) return best;
      }
      return null;
    }
    var nodes = world.querySelectorAll('.leaf');
    for (var i = nodes.length - 1; i >= 0; i--) {
      var node = nodes[i];
      if (node.closest && node.closest('#decorLayer')) continue;
      if (node.getAttribute('data-culled') === '1') continue;
      var leaf = leafByKey[node.getAttribute('data-leaf')];
      if (!leaf) continue;
      if (root.GinkgoRender.leafContains(leaf, at.x, at.y, node.getAttribute('data-state') || 'green', view.k)) return leaf;
    }
    return null;
  }

  /* Zoom around a screen point. The camera is saved immediately so a reload
     during the zoomed-in redraw settle still restores this zoom. */
  function zoomAt(factor, cx, cy) {
    stopFly();
    crispHold = false;
    pressHit = null;
    if (!model || covered || !isFinite(factor) || factor <= 0) return;
    var next = clamp(view.k * factor, 0.05, 8);
    var k = next / view.k;
    if (!(k > 0) || k === 1) return;
    view.x = cx - (cx - view.x) * k;
    view.y = cy - (cy - view.y) * k;
    view.k = next;
    noteZoom();
    remember();
  }

  function pointerCount() {
    return Object.keys(pointers).length;
  }

  function pinchSpan() {
    var ids = Object.keys(pointers);
    if (ids.length < 2) return 0;
    var a = pointers[ids[0]];
    var b = pointers[ids[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /* True while a pan or pinch is moving the camera. A press that has not
     crossed TAP is still a click, so the hover cursor stays. */
  function draggingNow() {
    return !!(pinch || (drag && drag.moved));
  }

  /* Apply grab / pointer / grabbing on #ginkgoTree. Same class names as
     the CSS rules; a second call with the same kind is a no-op. */
  function setTreeCursor(kind) {
    if (!svg) return;
    if (treeCursor === kind) return;
    treeCursor = kind;
    svg.classList.toggle('hit', kind === 'pointer');
    svg.classList.toggle('drag', kind === 'grabbing');
  }

  /* True when the last pointer sample is over the live tree, not a parked
     stage or a chrome overlay such as the to-do book. */
  function pointerOnTree() {
    if (!svg || !svg.isConnected || hoverPointerType === 'touch' || !hoverPointerType) return false;
    var top = document.elementFromPoint(hoverX, hoverY);
    return !!(top && (top === svg || svg.contains(top)));
  }

  /* Hover uses the click hit test (badge, then playable leaf). Touch never
     sticks a pointer cursor. Does not relayout badges or redraw. Camera
     moves and paints call this too, so a stationary pointer stays honest. */
  function applyHoverCursor() {
    if (!svg || covered) {
      setTreeCursor('grab');
      return;
    }
    if (draggingNow()) {
      setTreeCursor('grabbing');
      return;
    }
    if (!pointerOnTree()) {
      setTreeCursor('grab');
      return;
    }
    setTreeCursor(hitAt(hoverX, hoverY) ? 'pointer' : 'grab');
  }

  function noteHover(e) {
    if (!e) return;
    hoverX = e.clientX;
    hoverY = e.clientY;
    hoverPointerType = e.pointerType || 'mouse';
    /* A press owns the pointer until release. Hit-testing, including the
       capture-phase sample, would otherwise run on every pan frame. */
    if (drag) {
      if (drag.moved) setTreeCursor('grabbing');
      return;
    }
    applyHoverCursor();
    syncHoverHighlight();
  }

  /* Playable leaves only. Decorative crown leaves and coming-soon buds
     never preview highlight links. */
  function playableLeaf(leaf) {
    if (!leaf) return false;
    if (!api || !api.stateOf) return true;
    return api.stateOf(leaf.skillId) !== 'soon';
  }

  /* Update hoverKey from the last mouse/pen sample. Touch, drag, cover,
     and hits on sky, badges, or #decorLayer clear the preview. */
  function refreshHoverKey() {
    var next = '';
    if (!covered && !draggingNow() && hoverPointerType && hoverPointerType !== 'touch' && pointerOnTree()) {
      var hit = hitAt(hoverX, hoverY);
      if (hit && hit.leaf && playableLeaf(hit.leaf)) next = hit.leaf.key;
    }
    hoverKey = next;
  }

  /* Redraw #ginkgoLinks only when the hovered leaf key actually changes. */
  function syncHoverHighlight() {
    var prev = hoverKey;
    refreshHoverKey();
    if (hoverKey !== prev) drawLinks();
  }

  function readLinksPref() {
    if (api && api.readLinksOn) return api.readLinksOn() !== false;
    return true;
  }

  function writeLinksPref(on) {
    if (api && api.writeLinksOn) api.writeLinksOn(!!on);
  }

  function syncLinksToggle() {
    if (!linksToggle) return;
    linksToggle.setAttribute('aria-pressed', linksOn ? 'true' : 'false');
  }

  /* Persist the Highlight links switch in skilltree.ui.v1 and redraw lines. */
  function setLinksOn(on) {
    linksOn = !!on;
    writeLinksPref(linksOn);
    syncLinksToggle();
    drawLinks();
  }

  function ensureLinksToggle(host) {
    if (!host) return;
    if (linksToggle && linksToggle.isConnected) {
      syncLinksToggle();
      return;
    }
    var existing = host.querySelector('#ginkgoLinksToggle');
    if (existing) {
      linksToggle = existing;
      syncLinksToggle();
      return;
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ginkgoLinksToggle';
    btn.className = 'ginkgo-links-toggle';
    btn.setAttribute('aria-label', 'Highlight links');
    btn.title = 'Highlight links';
    btn.textContent = 'Links';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setLinksOn(!linksOn);
    });
    host.appendChild(btn);
    linksToggle = btn;
    syncLinksToggle();
  }

  /* Keep the last mouse/pen sample while the tree is parked, so uncovering
     can restore the cursor without a stale hit from before the quiz. Touch
     is ignored so a tap elsewhere cannot wipe a mouse hover. Capture so an
     exam that stops bubble still updates the sample. */
  function onDocPointerMove(e) {
    if (!e || e.pointerType === 'touch') return;
    noteHover(e);
  }

  function onPointerLeave() {
    if (!draggingNow()) setTreeCursor('grab');
    if (draggingNow()) return;
    if (!hoverKey) return;
    hoverKey = '';
    drawLinks();
  }

  function onPointerDown(e) {
    if (covered || (e.button != null && e.button !== 0)) return;
    if (e.target && e.target.closest && e.target.closest('.zoomctl')) return;
    noteHover(e);
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    if (svg.setPointerCapture) {
      try { svg.setPointerCapture(e.pointerId); } catch (err) { }
    }
    if (pointerCount() === 1) {
      drag = { x: view.x, y: view.y, k: view.k, cx: e.clientX, cy: e.clientY, moved: false };
      pinch = null;
      pressHit = hitAt(e.clientX, e.clientY);
      /* A press can become a pan. Drop any capture already queued so the
         timeout cannot serialize the tree after the camera starts moving.
         Keep a ready snapshot: the pan can scale it instead of the leaf DOM.
         Show it now so the first pan frame does not hide the leaf world. */
      cancelZoomBitmap();
      if (root.GinkgoRender && root.GinkgoRender.zoomBitmapReady && root.GinkgoRender.zoomBitmapReady(svg)) {
        showZoomBitmap();
      }
    } else if (pointerCount() === 2) {
      pinch = { dist: Math.max(1, pinchSpan()), k: view.k };
      drag = null;
      pressHit = null;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  function onPointerMove(e) {
    noteHover(e);
    var pt = pointers[e.pointerId];
    if (!pt || covered) return;
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (pinch && pointerCount() >= 2) {
      var dist = Math.max(1, pinchSpan());
      if (flying) {
        stopFly();
        pinch.k = view.k;
        pinch.dist = dist;
      }
      var rect = svgBox();
      var ids = Object.keys(pointers);
      var cx = (pointers[ids[0]].x + pointers[ids[1]].x) / 2 - rect.left;
      var cy = (pointers[ids[0]].y + pointers[ids[1]].y) / 2 - rect.top;
      var next = clamp(pinch.k * dist / pinch.dist, 0.05, 8);
      var k = next / view.k;
      view.x = cx - (cx - view.x) * k;
      view.y = cy - (cy - view.y) * k;
      view.k = next;
      holdInteraction();
      noteZoom();
      return;
    }
    if (!drag) return;
    var dx = e.clientX - drag.cx;
    var dy = e.clientY - drag.cy;
    if (!drag.moved && Math.hypot(dx, dy) > TAP) {
      drag.moved = true;
      cancelZoomBitmap();
      /* Take over at the camera the user has now. A finished fly, wheel, zoom,
         Fit, or Home may have moved it since the press. */
      if (flying || view.x !== drag.x || view.y !== drag.y || view.k !== drag.k) {
        stopFly();
        drag.x = view.x;
        drag.y = view.y;
        drag.k = view.k;
        drag.cx = e.clientX;
        drag.cy = e.clientY;
        dx = 0;
        dy = 0;
      }
    }
    if (!drag.moved) return;
    if (hoverKey) {
      hoverKey = '';
      drawLinks();
    }
    setTreeCursor('grabbing');
    if (flying) stopFly();
    crispHold = false;
    view.x = drag.x + dx;
    view.y = drag.y + dy;
    setInteracting(true);
    if (tryOverviewPan() || tryScalePan()) return;
    applyCamera();
    scheduleInteractionPaint();
  }

  function onPointerUp(e) {
    var pt = pointers[e.pointerId];
    delete pointers[e.pointerId];
    if (!pt) return;
    var wasDrag = drag && drag.moved;
    var wasPinch = !!pinch;
    if (pointerCount() === 0) {
      var heldPan = overviewHold;
      drag = null;
      pinch = null;
      overviewHold = false;
      rememberSoon();
      if (heldPan && root.GinkgoRender && !overviewBitmapCurrent()) {
        root.GinkgoRender.holdSparkles(false);
        fastCamera = treeOnScreen();
        paint();
      } else if (wasDrag || wasPinch) {
        flushInteractionPaint();
      } else if (!flying) {
        if (root.GinkgoRender && root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(svg)) {
          hideZoomBitmap();
        }
        scheduleZoomBitmap();
      }
      setInteracting(false);
    } else if (pointerCount() === 1) {
      var id = Object.keys(pointers)[0];
      var left = pointers[id];
      drag = { x: view.x, y: view.y, cx: left.x, cy: left.y, moved: true };
      pinch = null;
    }
    var hit = pressHit;
    pressHit = null;
    noteHover(e);
    if (wasDrag || wasPinch || covered) return;
    if (Math.hypot(e.clientX - pt.sx, e.clientY - pt.sy) > TAP) return;
    /* Use the node from pointerdown. The fly can move the tree before release. */
    if (hit && hit.badge) {
      activateBadge(hit.badge);
      return;
    }
    if (!hit || !hit.leaf || !api || !api.select) return;
    anchorKey = hit.leaf.key;
    anchorId = hit.leaf.skillId;
    api.select(hit.leaf.skillId);
  }

  function onPointerCancel(e) {
    var moved = (drag && drag.moved) || !!pinch;
    delete pointers[e.pointerId];
    if (pointerCount() === 0) {
      var heldPan = overviewHold;
      drag = null;
      pinch = null;
      pressHit = null;
      overviewHold = false;
      if (moved) remember();
      if (heldPan && root.GinkgoRender && !overviewBitmapCurrent()) {
        root.GinkgoRender.holdSparkles(false);
        fastCamera = treeOnScreen();
        paint();
      } else if (moved) {
        flushInteractionPaint();
      } else if (!flying) {
        if (root.GinkgoRender && root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(svg)) {
          hideZoomBitmap();
        }
        scheduleZoomBitmap();
      }
      setInteracting(false);
      noteHover(e);
      return;
    }
    if (pointerCount() === 1) {
      var id = Object.keys(pointers)[0];
      var left = pointers[id];
      drag = { x: view.x, y: view.y, cx: left.x, cy: left.y, moved: true };
      pinch = null;
    }
  }

  function activateBadge(badge) {
    if (!badge || !root.GinkgoRender) return;
    var action = root.GinkgoRender.labelClick(badge);
    if (action === 'select') {
      if (!badge.skillId || !api || !api.select) return;
      anchorKey = '';
      anchorId = badge.skillId;
      api.select(badge.skillId);
      return;
    }
    var kind = badge.kind === 'discipline' ? 'limb' : badge.kind === 'course' ? 'shoot' : badge.kind === 'chapter' ? 'twig' : '';
    if (!kind || !badge.id) return;
    showTarget(kind, badge.id, true);
    if (badge.kind === 'course' && api && api.openCourse) {
      var shoot = shootById(badge.id);
      if (shoot && shoot.course) api.openCourse(resolvedShootCourse(shoot) || shoot.course, badge.id);
    }
  }

  function visibleLeafNodes() {
    if (!svg) return [];
    var size = clientSize();
    var nodes = svg.querySelectorAll('#treeWorld .leaf[data-skill]');
    var worldNode = svg.querySelector('#treeWorld');
    var band = worldNode && worldNode.dataset.lod;
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.closest && node.closest('#decorLayer')) continue;
      if (band && band !== 'near' && node.getAttribute('data-keep') !== '1') continue;
      if (node.style.display === 'none') continue;
      var leaf = leafByKey[node.getAttribute('data-leaf')];
      if (!leaf) continue;
      var sx = view.x + leaf.x * view.k;
      var sy = view.y + leaf.y * view.k;
      if (sx < -24 || sy < -24 || sx > size.w + 24 || sy > size.h + 24) continue;
      out.push(node);
    }
    return out;
  }

  function focusLeafNode(node) {
    if (!node) return;
    /* A zoom snapshot hides the vector world. A hidden leaf cannot take focus. */
    hideZoomBitmap();
    var nodes = visibleLeafNodes();
    for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('tabindex', nodes[i] === node ? '0' : '-1');
    if (node.focus) node.focus({ preventScroll: true });
    hoverKey = node.getAttribute('data-leaf') || '';
    var skill = node.getAttribute('data-skill');
    if (skill) highlight(skill, false);
  }

  function onKeyDown(e) {
    if (covered) return;
    var leafNode = e.target && e.target.closest && e.target.closest('#treeWorld .leaf[data-skill]');
    if (!leafNode && svg && (e.target === svg || (e.target && svg.contains(e.target) && e.target.id === 'ginkgoTree'))) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        var first = visibleLeafNodes()[0];
        if (first) {
          e.preventDefault();
          focusLeafNode(first);
          return;
        }
      }
    }
    if (leafNode && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      var nodes = visibleLeafNodes();
      if (!nodes.length) return;
      var idx = nodes.indexOf(leafNode);
      var next = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? idx - 1 : idx + 1;
      if (next < 0) next = nodes.length - 1;
      if (next >= nodes.length) next = 0;
      e.preventDefault();
      focusLeafNode(nodes[next]);
      return;
    }
    if (leafNode && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) {
      e.preventDefault();
      var skillId = leafNode.getAttribute('data-skill');
      if (skillId && api && api.select) api.select(skillId);
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var node = e.target && e.target.closest && e.target.closest('.label-badge');
    if (!node || !svg || !svg.contains(node)) return;
    e.preventDefault();
    activateBadge({
      kind: node.getAttribute('data-kind'),
      id: node.getAttribute('data-id'),
      skillId: node.getAttribute('data-skill') || ''
    });
  }

  function onWheel(e) {
    if (covered) return;
    stopFly();
    crispHold = false;
    pressHit = null;
    if (e.target && e.target.closest && e.target.closest('.zoomctl')) return;
    e.preventDefault();
    e.stopPropagation();
    var rect = svgBox();
    holdInteraction();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    if (e.shiftKey && !e.deltaX) view.x -= e.deltaY;
    else {
      view.x -= e.deltaX;
      view.y -= e.deltaY;
    }
    if (tryOverviewPan() || tryScalePan()) {
      if (wheelPanTimer) clearTimeout(wheelPanTimer);
      wheelPanTimer = setTimeout(endWheelPan, 160);
      cancelZoomBitmap();
      rememberSoon();
      return;
    }
    if (wheelPanTimer) clearTimeout(wheelPanTimer);
    wheelPanTimer = setTimeout(endWheelPan, 160);
    cancelZoomBitmap();
    applyCamera();
    if (!showZoomBitmap()) hideZoomBitmap();
    scheduleInteractionPaint();
    rememberSoon();
  }

  function bind() {
    if (bound || !svg) return;
    bound = true;
    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerCancel);
    svg.addEventListener('pointerleave', onPointerLeave);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('keydown', onKeyDown);
    if (!docHoverBound) {
      docHoverBound = true;
      document.addEventListener('pointermove', onDocPointerMove, true);
    }
  }

  function watchSize(host) {
    var paintSize = function () {
      invalidateSvgRect();
      groundStamp = '';
      if (svg && root.GinkgoRender) {
        root.GinkgoRender.invalidatePanBitmap(svg);
        if (root.GinkgoRender.invalidateLabelLayout) root.GinkgoRender.invalidateLabelLayout();
        else if (root.GinkgoRender.invalidateLabelCache) root.GinkgoRender.invalidateLabelCache();
      }
      if (!covered && model) paint();
    };
    /* Window resize must drop the size cache before the next camera read.
       ResizeObserver is async, so a highlight in the same turn as a viewport
       change would otherwise center on the previous box. */
    window.addEventListener('resize', function () {
      invalidateSvgRect();
    });
    if (window.ResizeObserver) {
      var lastW = -1, lastH = -1;
      new ResizeObserver(function () {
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
    if (svg) return;
    var host = api && api.host && api.host();
    if (!host) host = document.getElementById('treeView');
    if (!host) return;
    var stage = document.createElement('div');
    stage.id = 'ginkgoStage';
    svg = svgEl('svg', {
      id: 'ginkgoTree',
      role: 'img',
      'aria-label': 'Ginkgo skill tree',
      tabindex: '0'
    });
    camera = svgEl('g', { id: 'ginkgoCamera' });
    world = svgEl('g', { id: 'treeWorld' });
    links = svgEl('g', { id: 'ginkgoLinks', 'pointer-events': 'none' });
    camera.appendChild(world);
    camera.appendChild(links);
    svg.appendChild(camera);
    stage.appendChild(svg);
    host.appendChild(stage);
    var hint = host.querySelector('.hint');
    if (hint) hint.textContent = 'Pan and zoom · click a discipline, course, or chapter badge to zoom · tap a leaf to practice · Links shows prerequisite lines';
    bind();
    watchSize(host);
    ensureLinksToggle(host);
  }

  function pauseMotion() {
    if (paintRaf) {
      cancelAnimationFrame(paintRaf);
      paintRaf = 0;
    }
    setInteracting(false);
    invalidateSvgRect();
    groundStamp = '';
    cancelZoomSettle();
    cancelBitmapShow();
    var pending = !!rememberTimer || (drag && drag.moved) || !!pinch;
    if (rememberTimer) {
      clearTimeout(rememberTimer);
      rememberTimer = 0;
    }
    if (pending && api && api.writeCamera) api.writeCamera({ x: rounds(view.x), y: rounds(view.y), k: rounds(view.k) });
    stopFly();
    crispHold = false;
    drag = null;
    pinch = null;
    pointers = {};
    overviewHold = false;
    fastCamera = false;
    if (bitmapTimer) {
      clearTimeout(bitmapTimer);
      bitmapTimer = 0;
    }
    if (wheelPanTimer) {
      clearTimeout(wheelPanTimer);
      wheelPanTimer = 0;
    }
    if (svg && root.GinkgoRender) {
      root.GinkgoRender.holdSparkles(false);
      root.GinkgoRender.invalidatePanBitmap(svg);
    }
    if (svg && root.GinkgoScale && svg.parentNode) {
      root.GinkgoScale.hideCanvas(svg.parentNode);
      var liveLeaves = svg.querySelectorAll('#treeWorld .leaf');
      for (var li = 0; li < liveLeaves.length; li++) liveLeaves[li].remove();
      if (root.GinkgoRender.invalidateWorldIndex) {
        root.GinkgoRender.invalidateWorldIndex(svg.querySelector('#treeWorld'));
      }
    }
    if (!svg || !root.GinkgoRender) return;
    var nodes = svg.querySelectorAll('.leaf[data-sparkle="float"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('data-culled', '1');
    root.GinkgoRender.syncSparkles(svg);
  }

  function setCovered(on) {
    var next = !!on;
    /* Boot calls setView while the tree is already uncovered. A second
       uncover must not paint the live tree again. */
    if (next === covered) return;
    covered = next;
    invalidateSvgRect();
    if (covered) {
      hoverKey = '';
      pauseMotion();
      setTreeCursor('grab');
      drawLinks();
      if (api && api.closeCourse) api.closeCourse();
    } else if (model) {
      refreshLeafRadii();
      paint();
    }
  }

  /**
   * Frame the camera on the selected course shoots and chapter twigs.
   * ids is a list of box ids, or null/empty to fit the whole tree.
   * Other limbs and leaves stay fully painted.
   */
  function resolvedShootCourse(shoot) {
    var raw = shoot && shoot.course ? shoot.course : '';
    if (!raw) return '';
    if (api && api.resolveCourse) return api.resolveCourse(raw) || raw;
    return raw;
  }

  function frameScope(ids) {
    if (!model || !svg || covered) return;
    if (!ids || !ids.length) {
      fit();
      return;
    }
    var want = {};
    for (var i = 0; i < ids.length; i++) want[ids[i]] = true;
    var box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var shoots = model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      var course = resolvedShootCourse(shoot);
      if (want[shoot.course] || want[course]) {
        addShootBox(box, shoot);
        continue;
      }
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        if (want[twigs[t].chapterId]) addTwigBox(box, twigs[t]);
      }
    }
    if (!isFinite(box.minX) || box.maxX <= box.minX || box.maxY <= box.minY) {
      fit();
      return;
    }
    var cam = cameraForBox(box);
    if (cam) flyTo(cam);
  }

  /** Course box id for a shoot id, resolved to the active university version. */
  function courseForShoot(shootId) {
    return resolvedShootCourse(shootById(shootId));
  }

  /** Limbs from the laid-out shape, for search: id plus discipline label. */
  function limbs() {
    var list = model && model.limbs || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      out.push({ id: list[i].id, discipline: list[i].discipline || list[i].id });
    }
    return out;
  }

  /**
   * Fit the camera to a search hit. `kind` is course, chapter, or discipline
   * (or the live shoot/twig/limb names). Does not dim leaves.
   */
  function fitSearchTarget(kind, id) {
    if (!model || !id) return false;
    if (kind === 'course' || kind === 'shoot') {
      var shoots = model.shoots || [];
      for (var s = 0; s < shoots.length; s++) {
        if (shoots[s].course === id || shoots[s].id === id || resolvedShootCourse(shoots[s]) === id) {
          showTarget('shoot', shoots[s].id, true);
          return true;
        }
      }
      return false;
    }
    if (kind === 'chapter' || kind === 'twig') {
      var hosts = model.shoots || [];
      for (var t = 0; t < hosts.length; t++) {
        var twigs = hosts[t].twigs || [];
        for (var u = 0; u < twigs.length; u++) {
          if (twigs[u].chapterId === id || twigs[u].id === id) {
            showTarget('twig', twigs[u].id, true);
            return true;
          }
        }
      }
      return false;
    }
    if (kind === 'discipline' || kind === 'limb') {
      var limbList = model.limbs || [];
      for (var i = 0; i < limbList.length; i++) {
        if (limbList[i].discipline === id || limbList[i].id === id) {
          showTarget('limb', limbList[i].id, true);
          return true;
        }
      }
      return false;
    }
    return false;
  }

  /**
   * Refresh leaf states. A skill id updates only that skill's mounted node
   * and the canvas frame. A bare call reuses the current layout.
   */
  function refreshLeafRadii(skillId) {
    if (!model || !root.GinkgoRender || !root.GinkgoRender.leafRadiusOf) return;
    var shoots = model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var leaves = shoots[s].leaves || [];
      for (var i = 0; i < leaves.length; i++) {
        var leaf = leaves[i];
        if (skillId && leaf.skillId !== skillId) continue;
        var state = api && api.stateOf ? api.stateOf(leaf.skillId) : 'level2';
        leaf.radius = root.GinkgoRender.leafRadiusOf(leaf.scale, state);
      }
    }
    if (root.GinkgoScale) model.leafIndex = root.GinkgoScale.buildIndex(model);
  }

  function refresh(skillId) {
    cachedStates = null;
    stateGen += 1;
    if (!shape || !api || covered) return;
    if (api.ready && !api.ready()) return;
    refreshLeafRadii(skillId);
    if (!model) relayout();
    if (anchorId && (!leafByKey[anchorKey] || leafByKey[anchorKey].skillId !== anchorId)) {
      var next = firstLeaf(anchorId);
      anchorKey = next ? next.key : '';
    }
    if (skillId && svg && model && root.GinkgoRender) {
      var opts = drawOptions();
      opts.onlySkill = skillId;
      root.GinkgoRender.draw(svg, model, opts);
      applyHoverCursor();
      refreshHoverKey();
      drawLinks();
      return;
    }
    paint();
  }

  function leafCopies(skillId) {
    var list = leavesBySkill[skillId] || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var leaf = list[i];
      var state = api && api.stateOf ? api.stateOf(leaf.skillId) : 'level2';
      var art = root.GinkgoRender && root.GinkgoRender.stageGeometry
        ? root.GinkgoRender.stageGeometry(state).art
        : '';
      out.push({ key: leaf.key, state: state, art: art, x: leaf.x, y: leaf.y });
    }
    return out;
  }

  function stateCounts() {
    var counts = { soon: 0, unpracticed: 0, practiced: 0, level1: 0, level2: 0, mastered: 0, ready: 0 };
    var list = model && model.leafIndex && model.leafIndex.list || [];
    for (var i = 0; i < list.length; i++) {
      var state = api && api.stateOf ? api.stateOf(list[i].skillId) : 'unpracticed';
      if (counts[state] == null) counts[state] = 0;
      counts[state] += 1;
    }
    return counts;
  }

  function stats() {
    var domLeaves = 0;
    if (svg) {
      var worldNode = svg.querySelector('#treeWorld');
      var band = worldNode && worldNode.dataset.lod;
      var leafNodes = svg.querySelectorAll('#treeWorld .leaf');
      for (var di = 0; di < leafNodes.length; di++) {
        var leafNode = leafNodes[di];
        if (band && band !== 'near' && leafNode.getAttribute('data-keep') !== '1') continue;
        if (leafNode.style.display !== 'none') domLeaves += 1;
      }
    }
    var leaves = model && model.leafIndex ? model.leafIndex.count : 0;
    var lod = model && root.GinkgoScale ? root.GinkgoScale.lodForModel(model, view.k) : '';
    var paint = root.GinkgoScale ? root.GinkgoScale.paintSnapshot() : {};
    return {
      leaves: leaves,
      domLeaves: domLeaves,
      lod: lod,
      zoom: view.k,
      queried: paint.queried || 0,
      painted: paint.painted || 0,
      atlasEntries: paint.atlasEntries || 0,
      atlasMax: paint.atlasMax || 0,
      covered: covered,
      sparkle: !!(root.GinkgoRender && root.GinkgoRender.sparkleRunning && root.GinkgoRender.sparkleRunning())
    };
  }

  /** Replace the live catalog with a synthetic tree of `count` leaves. */
  function loadStress(count) {
    if (!root.GinkgoScale || !root.GinkgoRender || !svg) return stats();
    var pack = root.GinkgoScale.stressCatalog(count);
    cachedStates = null;
    stateGen += 1;
    shape = pack.shape;
    var states = {};
    var row = [];
    var chapters = pack.chapters['stress-course'] || [];
    for (var c = 0; c < chapters.length; c++) {
      var skills = chapters[c].skills || [];
      for (var i = 0; i < skills.length; i++) row.push(i % 7 === 0 ? 'mastered' : (i % 3 === 0 ? 'level1' : 'unpracticed'));
    }
    states['stress-shoot'] = row;
    model = root.GinkgoRender.layout(pack.shape, pack.chapters, { states: states });
    if (model && !model.leafIndex) model.leafIndex = root.GinkgoScale.buildIndex(model);
    indexLeaves();
    api = api || {};
    var prevChapters = api.chapters;
    var prevLabels = api.labels;
    var prevState = api.stateOf;
    api.chapters = function () { return pack.chapters; };
    api.labels = function () { return pack.labels; };
    api.stateOf = function (id) {
      var n = parseInt(String(id).split('-').pop(), 10);
      if (!isFinite(n)) return 'unpracticed';
      if (n % 7 === 0) return 'mastered';
      if (n % 3 === 0) return 'level1';
      return 'unpracticed';
    };
    loadStress.restore = function () {
      api.chapters = prevChapters;
      api.labels = prevLabels;
      api.stateOf = prevState;
    };
    fit();
    return stats();
  }

  /** Pan and zoom the current camera and return p50/p95 frame times in ms. */
  function benchPanZoom() {
    var pan = [];
    var zoom = [];
    var i;
    for (i = 0; i < 12; i++) {
      var t0 = performance.now();
      view.x += 18;
      view.y += 6;
      paint();
      pan.push(performance.now() - t0);
    }
    for (i = 0; i < 8; i++) {
      var t1 = performance.now();
      zoomAt(i % 2 ? 1.08 : 0.92, 400, 300);
      paint();
      zoom.push(performance.now() - t1);
    }
    var Scale = root.GinkgoScale;
    return {
      panP50: Scale.percentile(pan, 50),
      panP95: Scale.percentile(pan, 95),
      zoomP50: Scale.percentile(zoom, 50),
      zoomP95: Scale.percentile(zoom, 95),
      stats: stats()
    };
  }

  function clientPoint(skillId) {
    var leaf = (skillId && leafByKey[anchorKey] && leafByKey[anchorKey].skillId === skillId)
      ? leafByKey[anchorKey]
      : firstLeaf(skillId);
    if (!leaf || !svg || !root.GinkgoRender) return null;
    var state = api && api.stateOf ? api.stateOf(leaf.skillId) : 'level2';
    var fan = state === 'level1' || state === 'level2' || state === 'mastered';
    var spots = fan ? [[0, -23], [0, -41.08], [0, -12]] : [[0, -36], [0, -20], [0, -8]];
    var rect = svgBox();
    var pt = null;
    for (var i = 0; i < spots.length; i++) {
      var next = root.GinkgoRender.leafUserPoint(leaf, spots[i][0], spots[i][1]);
      if (root.GinkgoRender.leafContains(leaf, next.x, next.y, state, view.k)) { pt = next; break; }
    }
    if (!pt) pt = root.GinkgoRender.leafUserPoint(leaf, spots[0][0], spots[0][1]);
    return {
      x: rect.left + view.x + pt.x * view.k,
      y: rect.top + view.y + pt.y * view.k,
      key: leaf.key
    };
  }

  function nightNow() {
    var el = document.documentElement;
    if (!el || !el.classList) return true;
    if (el.classList.contains('night-ui') || el.classList.contains('sky-night')) return true;
    if (el.classList.contains('sky-day')) return false;
    return true;
  }

  function watchDpr() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)');
    var onChange = function () {
      if (svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(svg);
      if (!covered && model) paint();
      watchDpr();
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
  }

  function watchOverview() {
    if (overviewWatch || typeof document === 'undefined') return;
    overviewWatch = true;
    var night = nightNow();
    if (window.MutationObserver) {
      new MutationObserver(function () {
        var next = nightNow();
        if (next === night) return;
        night = next;
        if (svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(svg);
        if (!covered && model && !overviewHold) paint();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      if (bitmapTimer) {
        clearTimeout(bitmapTimer);
        bitmapTimer = 0;
      }
      overviewHold = false;
      cancelBitmapShow();
      if (!svg || !root.GinkgoRender) return;
      root.GinkgoRender.holdSparkles(false);
      root.GinkgoRender.usePanBitmap(svg, model, view.k, false, panOptions());
    });
    watchDpr();
  }

  function start(nextApi, nextShape) {
    if (!nextApi || !nextShape || !root.GinkgoRender) return;
    watchOverview();
    if (nextApi.ready && !nextApi.ready()) return;
    api = nextApi;
    shape = nextShape;
    linksOn = readLinksPref();
    ensureStage();
    ensureLinksToggle((api && api.host && api.host()) || document.getElementById('treeView'));
    syncLinksToggle();
      if (!fontWatch && document.fonts && document.fonts.ready) {
      fontWatch = true;
      /* A resolved font set already measured the first paint. Repainting then
         only repeats the boot draw. Late fonts still invalidate and redraw. */
      var fontsWereReady = document.fonts.status === 'loaded';
      document.fonts.ready.then(function () {
        if (root.GinkgoRender && root.GinkgoRender.invalidateLabelCache) root.GinkgoRender.invalidateLabelCache();
        if (svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(svg);
        if (!fontsWereReady && !covered && model && !flying) paint();
      });
    }
    if (!motionBound && window.matchMedia) {
      motionBound = true;
      var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      var onMotion = function () {
        if (svg && root.GinkgoRender) root.GinkgoRender.invalidatePanBitmap(svg);
        paint();
      };
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
    }
    relayout();
    if (!model) return;
    if (!restore()) home(false);
  }

  /**
   * Replace the laid-out shape and redraw.
   * Used when a university override changes shoot placement. Camera stays put.
   */
  function setShape(nextShape) {
    if (!nextShape || !api || !root.GinkgoRender) return;
    shape = nextShape;
    relayout();
    if (svg) root.GinkgoRender.invalidatePanBitmap(svg);
    if (!covered && model) paint();
  }

  /**
   * Rebuild leaves from the current shape and the current university's chapters.
   * Camera stays put. Used as soon as the university changes, before an override file returns.
   */
  function rebuildLayout() {
    if (!shape || !api || !root.GinkgoRender) return;
    relayout();
    if (svg) root.GinkgoRender.invalidatePanBitmap(svg);
    if (!covered && model) paint();
  }

  root.GinkgoLive = {
    start: start,
    setShape: setShape,
    rebuildLayout: rebuildLayout,
    highlight: highlight,
    setLinksOn: setLinksOn,
    linksOn: function () { return linksOn; },
    refresh: refresh,
    stats: stats,
    leafCopies: leafCopies,
    stateCounts: stateCounts,
    loadStress: loadStress,
    benchPanZoom: benchPanZoom,
    setCovered: setCovered,
    zoomAt: zoomAt,
    fit: fit,
    home: home,
    camera: function () { return { x: view.x, y: view.y, k: view.k }; },
    flushPaint: flushInteractionPaint,
    groundLine: groundLine,
    placeGround: placeGround,
    clientPoint: clientPoint,
    leaf: function (skillId) { return firstLeaf(skillId); },
    covered: function () { return covered; },
    frameScope: frameScope,
    courseForShoot: courseForShoot,
    showTarget: showTarget,
    fitSearchTarget: fitSearchTarget,
    limbs: limbs
  };
})(typeof window !== 'undefined' ? window : globalThis);
