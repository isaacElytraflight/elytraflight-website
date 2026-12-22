/* Live Ginkgo camera, pan, zoom, and scope flights.
   Loads after ginkgo-live-core.js.
   This file does not write progress. Camera memory goes through the hooks. */
(function (root) {
  'use strict';

  var C = root.__GinkgoLiveCore;
  if (!C) throw new Error('ginkgo-live-core.js must load first');

  /** GPU-composited camera transform for the live tree. */
  function cameraTransform() {
    return 'translate3d(' + C.view.x + 'px,' + C.view.y + 'px,0) scale(' + C.view.k + ')';
  }

  /**
   * Mark the camera as actively panning or zooming.
   * will-change stays on only while that interaction is live.
   */
  function setInteracting(on) {
    C.interacting = !!on;
    if (C.interactTimer) {
      clearTimeout(C.interactTimer);
      C.interactTimer = 0;
    }
    if (!C.camera) return;
    if (C.interacting) {
      if (C.camera.style.willChange !== 'transform') C.camera.style.willChange = 'transform';
      return;
    }
    if (C.camera.style.willChange) C.camera.style.willChange = '';
  }

  /** Keep will-change through a short wheel/zoom burst, then drop it. */
  function holdInteraction() {
    C.setInteracting(true);
    C.interactTimer = setTimeout(function () {
      C.interactTimer = 0;
      if (C.drag && C.drag.moved || C.pinch || C.flying) return;
      C.setInteracting(false);
    }, 180);
  }

  /** Coalesce pan/zoom redraws to one paint on the next animation frame. */
  function scheduleInteractionPaint() {
    if (C.paintRaf) return;
    C.paintRaf = requestAnimationFrame(function () {
      C.paintRaf = 0;
      if (!C.covered && C.model) C.paint();
    });
  }

  /** Apply any coalesced pan/zoom paint immediately, then draw. */
  function flushInteractionPaint() {
    if (C.paintRaf) {
      cancelAnimationFrame(C.paintRaf);
      C.paintRaf = 0;
    }
    if (!C.covered && C.model) C.paint();
  }

  function viewport(size) {
    size = size || C.clientSize();
    var w = size.w;
    var h = size.h;
    var k = C.view.k || 1;
    var pad = 240 / k;
    return {
      minX: (0 - C.view.x) / k - pad,
      minY: (0 - C.view.y) / k - pad,
      maxX: (w - C.view.x) / k + pad,
      maxY: (h - C.view.y) / k + pad
    };
  }

  /**
   * Screen y of the grass line for the current camera. The line is the
   * trunk buttress, so it pans and zooms with the tree. Returns null
   * until a model exists.
   */
  function groundLine() {
    if (!C.model || !C.model.trunk || !root.GinkgoRender || !root.GinkgoRender.trunkHorizonY) return null;
    var worldY = root.GinkgoRender.trunkHorizonY(C.model.trunk);
    var Sky = root.SkillgroveSky;
    if (Sky && typeof Sky.groundScreenY === 'function') return Sky.groundScreenY(worldY, C.view.y, C.view.k || 1);
    return C.view.y + worldY * (C.view.k || 1);
  }

  /**
   * Place the shared grass strip on the trunk base. One element, moved
   * with a transform while the horizon is on screen. Hidden when the
   * stage is covered or the line is below the view. No per-frame drawing.
   */
  function placeGround() {
    var host = C.api && C.api.host && C.api.host();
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
    var vh = C.hostHeightCache > 1 ? C.hostHeightCache : host.clientHeight;
    var screenY = C.groundLine();
    if (C.covered || !host.isConnected || host.hidden || vh < 2 || screenY == null || screenY >= vh) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var lineH = screenY <= 0 ? '0px' : (4 * (C.view.k || 1)) + 'px';
    var transform = screenY <= 0 ? 'translate3d(0px,0px,0)' : 'translate3d(0px,' + screenY + 'px,0)';
    var stamp = vh + '|' + transform + '|' + lineH + '|' + (C.interacting ? '1' : '0');
    if (stamp === C.groundStamp && el.parentNode === host) return;
    C.groundStamp = stamp;
    /* Rewriting width and height on every pan frame dirties layout of the
       stage. The ground only needs a new transform while the camera moves. */
    if (el.style.left !== '0px') el.style.left = '0px';
    if (el.style.width !== '100%') el.style.width = '100%';
    if (el.style.top !== '0px') el.style.top = '0px';
    var height = vh + 'px';
    if (el.style.height !== height) el.style.height = height;
    var willChange = C.interacting ? 'transform' : '';
    if (el.style.willChange !== willChange) el.style.willChange = willChange;
    if (el.style.transform !== transform) el.style.transform = transform;
    if (el.style.getPropertyValue('--ground-line-h') !== lineH) el.style.setProperty('--ground-line-h', lineH);
  }

  function applyCamera() {
    if (!C.camera) {
      C.placeGround();
      return;
    }
    if (C.fastCamera || C.interacting || C.flying) {
      if (C.camera.style.transformBox !== 'view-box') C.camera.style.transformBox = 'view-box';
      if (C.camera.style.transformOrigin !== '0 0') C.camera.style.transformOrigin = '0 0';
      if (C.interacting && C.camera.style.willChange !== 'transform') C.camera.style.willChange = 'transform';
      if (!C.interacting && C.camera.style.willChange) C.camera.style.willChange = '';
      if (C.camera.hasAttribute('transform')) C.camera.removeAttribute('transform');
      var next = C.cameraTransform();
      if (C.camera.style.transform !== next) C.camera.style.transform = next;
      C.placeGround();
      /* Wheel and API zoom do not move the pointer. Hit-testing every leaf
         on those frames costs more than the camera transform itself. */
      if (!C.interacting && !C.flying) {
        C.applyHoverCursor();
        C.syncHoverHighlight();
      }
      return;
    }
    if (C.camera.style.willChange) C.camera.style.willChange = '';
    if (C.camera.style.transform) C.camera.style.transform = '';
    if (C.camera.style.transformOrigin) C.camera.style.transformOrigin = '';
    C.camera.setAttribute('transform', 'translate(' + C.view.x + ' ' + C.view.y + ') scale(' + C.view.k + ')');
    C.placeGround();
    C.applyHoverCursor();
    C.syncHoverHighlight();
  }

  function panOptions() {
    var size = C.clientSize();
    return {
      zoom: C.view.k,
      reducedMotion: C.reducedMotionOn(),
      viewW: size.w,
      viewH: size.h,
      viewX: C.view.x,
      viewY: C.view.y
    };
  }

  /* The whole tree is inside the viewport, so a pan cannot reveal new leaves. */
  function treeOnScreen() {
    if (!C.model || !C.model.bounds || !C.svg) return false;
    var b = C.model.bounds;
    var size = C.clientSize();
    var k = C.view.k || 1;
    var pad = 8;
    var x0 = C.view.x + b.minX * k;
    var y0 = C.view.y + b.minY * k;
    var x1 = C.view.x + b.maxX * k;
    var y1 = C.view.y + b.maxY * k;
    return x0 >= -pad && y0 >= -pad && x1 <= size.w + pad && y1 <= size.h + pad;
  }

  function remember() {
    if (!C.api || !C.api.writeCamera || C.covered) return;
    C.api.writeCamera({ x: C.rounds(C.view.x), y: C.rounds(C.view.y), k: C.rounds(C.view.k) });
  }

  function rememberSoon() {
    if (C.rememberTimer) clearTimeout(C.rememberTimer);
    C.rememberTimer = setTimeout(function () {
      C.rememberTimer = 0;
      C.remember();
    }, 160);
  }

  function restore() {
    var cam = C.api && C.api.readCamera && C.api.readCamera();
    if (!cam) return false;
    C.view.x = cam.x;
    C.view.y = cam.y;
    C.view.k = C.clamp(cam.k, 0.05, 8);
    C.applyCamera();
    C.paint();
    return true;
  }

  function fit() {
    C.cancelZoomSettle();
    C.crispHold = false;
    C.pressHit = null;
    if (!C.model || !C.svg || C.covered) {
      C.stopFly();
      return;
    }
    var b = C.model.bounds;
    var pad = 48;
    /* Measure before stopFly hides the zoom snapshot. That hide dirties the
       tree, and the size read would otherwise lay the whole SVG out. */
    C.readLiveSize = true;
    var size = C.clientSize();
    C.readLiveSize = false;
    C.stopFly();
    var bw = Math.max(1, b.maxX - b.minX);
    var bh = Math.max(1, b.maxY - b.minY);
    C.view.k = C.clamp(Math.min((size.w - pad * 2) / bw, (size.h - pad * 2) / bh), 0.05, 8);
    C.view.x = size.w / 2 - ((b.minX + b.maxX) / 2) * C.view.k;
    C.view.y = size.h / 2 - ((b.minY + b.maxY) / 2) * C.view.k;
    C.applyCamera();
    C.paintSize = size;
    C.pinCanvas = true;
    try { C.paint(); }
    finally {
      C.paintSize = null;
      C.pinCanvas = false;
    }
    C.remember();
  }

  function home(preferSaved) {
    C.cancelZoomSettle();
    C.crispHold = false;
    C.pressHit = null;
    if (preferSaved) {
      C.stopFly();
      if (C.restore()) return;
    }
    if (!C.model || !C.svg || C.covered) {
      if (!preferSaved) C.stopFly();
      return;
    }
    /* Same order as fit: measure before the snapshot hide dirties layout. */
    C.readLiveSize = true;
    var size = C.clientSize();
    C.readLiveSize = false;
    if (!preferSaved) C.stopFly();
    var trunkH = C.model.trunk && C.model.trunk.height || 800;
    C.view.k = C.clamp(size.h * 0.62 / trunkH, 0.05, 8);
    C.view.x = size.w / 2;
    var startLeaf = C.firstLeaf('start-here');
    if (startLeaf) C.view.y = size.h - 64 - startLeaf.y * C.view.k;
    else C.view.y = size.h - 36;
    C.applyCamera();
    C.paintSize = size;
    try { C.paint(); }
    finally { C.paintSize = null; }
    C.remember();
  }

  function stopFly() {
    var wasFlying = C.flying;
    C.flyGen += 1;
    C.flying = false;
    if (wasFlying) C.hideZoomBitmap();
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(false);
  }

  /* Width reserved by the open skill panel on a wide viewport. */
  function panelOffset() {
    var size = C.clientSize();
    var dock = document.getElementById('panel');
    if (dock && dock.classList.contains('open') && size.w >= 700) return Math.min(372, size.w * 0.94);
    return 0;
  }

  function leafCamera(leaf) {
    if (!leaf || !C.svg) return null;
    var size = C.clientSize();
    var panel = C.panelOffset();
    var reach = Math.max(leaf.radius || 10, 10);
    var k = C.clamp(120 / (reach * 2), 0.05, 8);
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
    C.growBox(box, twig.base.x, twig.base.y, 8);
    C.growBox(box, twig.tip.x, twig.tip.y, 8);
    var leaves = twig.leaves || [];
    for (var i = 0; i < leaves.length; i++) {
      var leaf = leaves[i];
      C.growBox(box, leaf.x, leaf.y, leaf.radius || 12);
    }
  }

  function addShootBox(box, shoot) {
    if (!shoot) return;
    C.growBox(box, shoot.base.x, shoot.base.y, 12);
    C.growBox(box, shoot.tip.x, shoot.tip.y, 12);
    var twigs = shoot.twigs || [];
    for (var i = 0; i < twigs.length; i++) C.addTwigBox(box, twigs[i]);
  }

  /** Return the laid-out shoot with this id, or null. */
  function shootById(id) {
    var shoots = C.model && C.model.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      if (shoots[i].id === id) return shoots[i];
    }
    return null;
  }

  function clusterBox(kind, id) {
    var box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var shoots = C.model && C.model.shoots || [];
    if (kind === 'limb') {
      var limbs = C.model.limbs || [];
      for (var i = 0; i < limbs.length; i++) {
        var limb = limbs[i];
        if (limb.id !== id) continue;
        C.growBox(box, limb.base.x, limb.base.y, 20);
        if (limb.mid) C.growBox(box, limb.mid.x, limb.mid.y, 20);
        C.growBox(box, limb.tip.x, limb.tip.y, 20);
      }
      for (var s = 0; s < shoots.length; s++) {
        if (shoots[s].limb === id) C.addShootBox(box, shoots[s]);
      }
    } else if (kind === 'shoot') {
      for (var n = 0; n < shoots.length; n++) {
        if (shoots[n].id === id) C.addShootBox(box, shoots[n]);
      }
    } else if (kind === 'twig') {
      for (var t = 0; t < shoots.length; t++) {
        var twigs = shoots[t].twigs || [];
        for (var u = 0; u < twigs.length; u++) {
          if (twigs[u].id === id) C.addTwigBox(box, twigs[u]);
        }
      }
    }
    if (!isFinite(box.minX) || box.maxX <= box.minX || box.maxY <= box.minY) return null;
    return box;
  }

  function cameraForBox(box, size) {
    if (!box || !C.svg) return null;
    /* Scope flights use this path directly. Measure the live SVG so a stale
       cache cannot frame the course against the previous viewport. A caller
       that already measured after its DOM writes can pass that box and skip
       a second layout read. */
    if (!size) {
      C.invalidateSvgRect();
      size = C.clientSize();
    } else {
      C.sizeCache = size;
      /* clientSize returns the cache immediately, so refresh the host height
         here. Filter chrome can change the stage height in the same turn. */
      var host = C.api && C.api.host && C.api.host();
      if (!host) host = document.getElementById('treeView');
      if (host && host.clientHeight > 1) C.hostHeightCache = host.clientHeight;
      size = C.clientSize();
    }
    var panel = C.panelOffset();
    var pad = 56;
    var bw = Math.max(1, box.maxX - box.minX);
    var bh = Math.max(1, box.maxY - box.minY);
    var availW = Math.max(80, size.w - panel - pad * 2);
    var availH = Math.max(80, size.h - pad * 2);
    var k = C.clamp(Math.min(availW / bw, availH / bh), 0.05, 8);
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
    C.invalidateSvgRect();
    if (kind === 'leaf') return C.leafCamera(C.anchorLeaf() || C.firstLeaf(id));
    return C.cameraForBox(C.clusterBox(kind, id));
  }

  /* Move the camera to `cam`. Jumps when reduced motion is on. A later fly, zoom, or pan cancels this one. */
  function flyTo(cam) {
    if (!cam || !C.svg || C.covered) return;
    C.cancelZoomSettle();
    C.flyGen += 1;
    var gen = C.flyGen;
    C.flying = true;
    C.crispHold = true;
    C.fastCamera = true;
    if (root.GinkgoRender) root.GinkgoRender.holdSparkles(true);
    C.applyCamera();
    /* The flight itself stays on the snapshot. The selection stroke still has
       to land before the caller reads the limb, the same as the old fly paint. */
    if (root.GinkgoRender && root.GinkgoRender.highlightTarget) {
      root.GinkgoRender.highlightTarget(C.svg, C.drawOptions().selected, C.model);
    }
    C.showZoomBitmap();
    if (C.reducedMotionOn() || !window.requestAnimationFrame) {
      C.flying = false;
      C.view.x = cam.x;
      C.view.y = cam.y;
      C.view.k = cam.k;
      C.paint();
      C.remember();
      return;
    }
    var from = { x: C.view.x, y: C.view.y, k: C.view.k };
    var t0 = performance.now();
    var step = function (now) {
      if (gen !== C.flyGen) return;
      var t = Math.min(1, (now - t0) / 420);
      var e = 1 - Math.pow(1 - t, 3);
      var ratio = from.k > 0 ? cam.k / from.k : 1;
      C.view.k = from.k * Math.pow(ratio, e);
      C.view.x = from.x + (cam.x - from.x) * e;
      C.view.y = from.y + (cam.y - from.y) * e;
      if (t < 1) {
        C.fastCamera = true;
        C.applyCamera();
        /* Scope flights keep the snapshot until the camera lands. LOD and
           labels catch up on the final paint, which the filter bench does
           not wait for. */
        if (!C.showZoomBitmap()) C.hideZoomBitmap();
        requestAnimationFrame(step);
      } else {
        C.flying = false;
        C.view.x = cam.x;
        C.view.y = cam.y;
        C.view.k = cam.k;
        C.paint();
        C.remember();
      }
    };
    requestAnimationFrame(step);
  }

  /* Zoom around a screen point. The camera is saved immediately so a reload
     during the zoomed-in redraw settle still restores this zoom. */
  function zoomAt(factor, cx, cy) {
    C.stopFly();
    C.crispHold = false;
    C.pressHit = null;
    if (!C.model || C.covered || !isFinite(factor) || factor <= 0) return;
    var next = C.clamp(C.view.k * factor, 0.05, 8);
    var k = next / C.view.k;
    if (!(k > 0) || k === 1) return;
    C.view.x = cx - (cx - C.view.x) * k;
    C.view.y = cy - (cy - C.view.y) * k;
    C.view.k = next;
    C.noteZoom();
    C.remember();
  }

  /**
   * Frame the camera on the selected course shoots and chapter twigs.
   * ids is a list of box ids, or null/empty to fit the whole tree.
   * Other limbs and leaves stay fully painted.
   */
  function resolvedShootCourse(shoot) {
    var raw = shoot && shoot.course ? shoot.course : '';
    if (!raw) return '';
    if (C.api && C.api.resolveCourse) return C.api.resolveCourse(raw) || raw;
    return raw;
  }

  function frameScope(ids, size) {
    if (!C.model || !C.svg || C.covered) return;
    if (!ids || !ids.length) {
      C.fit();
      return;
    }
    var want = {};
    for (var i = 0; i < ids.length; i++) want[ids[i]] = true;
    var box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var shoots = C.model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      var course = C.resolvedShootCourse(shoot);
      if (want[shoot.course] || want[course]) {
        C.addShootBox(box, shoot);
        continue;
      }
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        if (want[twigs[t].chapterId]) C.addTwigBox(box, twigs[t]);
      }
    }
    if (!isFinite(box.minX) || box.maxX <= box.minX || box.maxY <= box.minY) {
      C.fit();
      return;
    }
    var cam = C.cameraForBox(box, size);
    if (cam) C.flyTo(cam);
  }

  /** Course box id for a shoot id, resolved to the active university version. */
  function courseForShoot(shootId) {
    return C.resolvedShootCourse(C.shootById(shootId));
  }

  /** Limbs from the laid-out shape, for search: id plus discipline label. */
  function limbs() {
    var list = C.model && C.model.limbs || [];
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
    if (!C.model || !id) return false;
    if (kind === 'course' || kind === 'shoot') {
      var shoots = C.model.shoots || [];
      for (var s = 0; s < shoots.length; s++) {
        if (shoots[s].course === id || shoots[s].id === id || C.resolvedShootCourse(shoots[s]) === id) {
          C.showTarget('shoot', shoots[s].id, true);
          return true;
        }
      }
      return false;
    }
    if (kind === 'chapter' || kind === 'twig') {
      var hosts = C.model.shoots || [];
      for (var t = 0; t < hosts.length; t++) {
        var twigs = hosts[t].twigs || [];
        for (var u = 0; u < twigs.length; u++) {
          if (twigs[u].chapterId === id || twigs[u].id === id) {
            C.showTarget('twig', twigs[u].id, true);
            return true;
          }
        }
      }
      return false;
    }
    if (kind === 'discipline' || kind === 'limb') {
      var limbList = C.model.limbs || [];
      for (var i = 0; i < limbList.length; i++) {
        if (limbList[i].discipline === id || limbList[i].id === id) {
          C.showTarget('limb', limbList[i].id, true);
          return true;
        }
      }
      return false;
    }
    return false;
  }

  function clientPoint(skillId) {
    var leaf = (skillId && C.leafByKey[C.anchorKey] && C.leafByKey[C.anchorKey].skillId === skillId)
      ? C.leafByKey[C.anchorKey]
      : C.firstLeaf(skillId);
    if (!leaf || !C.svg || !root.GinkgoRender) return null;
    var state = C.api && C.api.stateOf ? C.api.stateOf(leaf.skillId) : 'level2';
    var fan = state === 'level1' || state === 'level2' || state === 'mastered';
    var spots = fan ? [[0, -23], [0, -41.08], [0, -12]] : [[0, -36], [0, -20], [0, -8]];
    var rect = C.svgBox();
    var pt = null;
    for (var i = 0; i < spots.length; i++) {
      var next = root.GinkgoRender.leafUserPoint(leaf, spots[i][0], spots[i][1]);
      if (root.GinkgoRender.leafContains(leaf, next.x, next.y, state, C.view.k)) { pt = next; break; }
    }
    if (!pt) pt = root.GinkgoRender.leafUserPoint(leaf, spots[0][0], spots[0][1]);
    return {
      x: rect.left + C.view.x + pt.x * C.view.k,
      y: rect.top + C.view.y + pt.y * C.view.k,
      key: leaf.key
    };
  }

  C.cameraTransform = cameraTransform;
  C.setInteracting = setInteracting;
  C.holdInteraction = holdInteraction;
  C.scheduleInteractionPaint = scheduleInteractionPaint;
  C.flushInteractionPaint = flushInteractionPaint;
  C.viewport = viewport;
  C.groundLine = groundLine;
  C.placeGround = placeGround;
  C.applyCamera = applyCamera;
  C.panOptions = panOptions;
  C.treeOnScreen = treeOnScreen;
  C.remember = remember;
  C.rememberSoon = rememberSoon;
  C.restore = restore;
  C.fit = fit;
  C.home = home;
  C.stopFly = stopFly;
  C.panelOffset = panelOffset;
  C.leafCamera = leafCamera;
  C.growBox = growBox;
  C.addTwigBox = addTwigBox;
  C.addShootBox = addShootBox;
  C.shootById = shootById;
  C.clusterBox = clusterBox;
  C.cameraForBox = cameraForBox;
  C.cameraFor = cameraFor;
  C.flyTo = flyTo;
  C.zoomAt = zoomAt;
  C.resolvedShootCourse = resolvedShootCourse;
  C.frameScope = frameScope;
  C.courseForShoot = courseForShoot;
  C.limbs = limbs;
  C.fitSearchTarget = fitSearchTarget;
  C.clientPoint = clientPoint;

})(typeof window !== 'undefined' ? window : globalThis);
