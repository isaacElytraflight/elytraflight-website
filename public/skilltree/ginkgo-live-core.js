/* Live Ginkgo shared state, layout, and catalog stats.
   Loads first among the split live modules and creates root.__GinkgoLiveCore.
   Camera, snapshots, input, and the public API load after this file.
   This file does not write progress. */
(function (root) {
  'use strict';

  var C = root.__GinkgoLiveCore = root.__GinkgoLiveCore || {};
  C.root = root;

  C.NS = 'http://www.w3.org/2000/svg';
  C.TAP = 8;
  C.IN = '#2f7bff';
  C.OUT = '#ff7a59';
  C.DUP = '#c9a227';

  C.api = null;
  C.shape = null;
  C.model = null;
  C.svg = null;
  C.camera = null;
  C.world = null;
  C.links = null;
  C.view = { x: 40, y: 40, k: 0.2 };
  C.motionBound = false;
  C.covered = false;
  C.bound = false;
  C.anchorId = '';
  C.anchorKey = '';
  C.leafByKey = {};
  C.leavesBySkill = {};
  C.pointers = {};
  C.drag = null;
  C.pressHit = null;
  C.pinch = null;
  C.rememberTimer = 0;
  C.fastCamera = false;
  C.overviewHold = false;
  C.bitmapTimer = 0;
  C.wheelPanTimer = 0;
  C.zoomSettleTimer = 0;
  C.zoomGen = 0;
  C.paintedLod = '';
  C.settledCam = null;
  C.zoomBitmapTimer = 0;
  C.zoomBitmapGen = 0;
  C.overviewWatch = false;
  C.target = null;
  C.flyGen = 0;
  C.flying = false;
  C.crispHold = false;
  C.fontWatch = false;
  C.pinCanvas = false;
  C.hoverX = 0;
  C.hoverY = 0;
  C.hoverPointerType = '';
  C.hoverKey = '';
  C.hoverOnTree = false;
  C.hoverRaf = 0;
  C.linksOn = true;
  C.linksToggle = null;
  C.treeCursor = '';
  C.docHoverBound = false;
  C.svgRect = null;
  C.sizeCache = null;
  C.panelOpenSeen = null;
  C.hostHeightCache = 0;
  C.paintSize = null;
  C.paintRaf = 0;
  C.interacting = false;
  C.readLiveSize = false;
  C.interactTimer = 0;
  C.groundStamp = '';
  C.cachedStates = null;
  C.stateGen = 0;
  C.bitmapShow = 0;

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function svgEl(name, attrs) {
    var node = document.createElementNS(C.NS, name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function rounds(n) { return Math.round(n * 100) / 100; }

  function stateRows() {
    if (C.cachedStates) return C.cachedStates;
    var rows = {};
    if (!C.shape || !C.api) return rows;
    var chapters = C.api.chapters() || {};
    (C.shape.shoots || []).forEach(function (shoot) {
      var list = chapters[shoot.course] || [];
      var row = [];
      list.forEach(function (chapter) {
        var skills = chapter && chapter.skills || [];
        for (var i = 0; i < skills.length; i++) {
          if (typeof skills[i] === 'string' && skills[i]) row.push(C.api.stateOf(skills[i]));
        }
      });
      rows[shoot.id] = row;
    });
    if (C.api.stateOf) rows['start-here'] = [C.api.stateOf('start-here')];
    C.cachedStates = rows;
    return rows;
  }

  function indexLeaves() {
    C.leafByKey = {};
    C.leavesBySkill = {};
    if (!C.model) return;
    (C.model.shoots || []).forEach(function (shoot) {
      (shoot.leaves || []).forEach(function (leaf) {
        C.leafByKey[leaf.key] = leaf;
        var list = C.leavesBySkill[leaf.skillId];
        if (!list) C.leavesBySkill[leaf.skillId] = list = [];
        list.push(leaf);
      });
    });
  }

  function relayout() {
    if (!C.shape || !C.api || !root.GinkgoRender) return;
    /* A new layout replaces the twig hosts, so a parked world is stale.
       Uncover recreates `#treeWorld` when the parked node was dropped. */
    C.parkedLeaves = null;
    C.parkedWorld = null;
    C.worldDropped = true;
    C.cachedStates = null;
    C.stateGen += 1;
    C.model = root.GinkgoRender.layout(C.shape, C.api.chapters(), {
      states: C.stateRows(),
      startHere: !!(C.api.startHere && C.api.startHere())
    });
    if (root.GinkgoScale && C.model && !C.model.leafIndex) C.model.leafIndex = root.GinkgoScale.buildIndex(C.model);
    C.indexLeaves();
    if (C.svg) root.GinkgoRender.invalidatePanBitmap(C.svg);
  }

  function reducedMotionOn() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** Drop the cached SVG client rect after a resize, park, or cover change. */
  function invalidateSvgRect() {
    C.svgRect = null;
    C.sizeCache = null;
    C.hostHeightCache = 0;
    C.panelOpenSeen = null;
  }

  /** SVG client box, cached until the next layout invalidation. */
  function svgBox() {
    if (!C.svg) return { left: 0, top: 0, width: 1, height: 1 };
    if (!C.svgRect) C.svgRect = C.svg.getBoundingClientRect();
    return C.svgRect;
  }

  function clientSize() {
    /* Re-reading clientWidth flushes layout of the whole tree. The cached box
       stays valid until a resize, park, or cover clears it. Fit and home set
       readLiveSize so a resize cannot leave a stale camera. */
    if (C.paintSize) return C.paintSize;
    /* Opening the skill panel can shrink the SVG in the same turn. The
       resize observer has not fired yet, so a cached box would center the
       leaf on the old width. */
    var dock = document.getElementById('panel');
    var panelOpen = !!(dock && dock.classList.contains('open'));
    if (C.panelOpenSeen !== null && C.panelOpenSeen !== panelOpen) {
      C.sizeCache = null;
      C.hostHeightCache = 0;
      C.svgRect = null;
    }
    C.panelOpenSeen = panelOpen;
    if (!C.readLiveSize && C.sizeCache) return C.sizeCache;
    var next = {
      w: Math.max(1, C.svg && C.svg.clientWidth || 1),
      h: Math.max(1, C.svg && C.svg.clientHeight || 1)
    };
    if (next.w > 1 && next.h > 1) C.sizeCache = next;
    /* Record the host height in the same clean layout pass. placeGround
       reuses it so a later camera paint does not flush the tree again. */
    var host = C.api && C.api.host && C.api.host();
    if (!host) host = document.getElementById('treeView');
    if (host && host.clientHeight > 1) C.hostHeightCache = host.clientHeight;
    return next;
  }

  /**
   * Refresh leaf states. A skill id updates only that skill's mounted node
   * and the canvas frame. A bare call reuses the current layout.
   */
  function refreshLeafRadii(skillId) {
    if (!C.model || !root.GinkgoRender || !root.GinkgoRender.leafRadiusOf) return;
    var shoots = C.model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var leaves = shoots[s].leaves || [];
      for (var i = 0; i < leaves.length; i++) {
        var leaf = leaves[i];
        if (skillId && leaf.skillId !== skillId) continue;
        var state = C.api && C.api.stateOf ? C.api.stateOf(leaf.skillId) : 'level2';
        leaf.radius = root.GinkgoRender.leafRadiusOf(leaf.scale, state);
      }
    }
    if (root.GinkgoScale) C.model.leafIndex = root.GinkgoScale.buildIndex(C.model);
  }

  function refresh(skillId) {
    C.cachedStates = null;
    C.stateGen += 1;
    if (!C.shape || !C.api || C.covered) return;
    if (C.api.ready && !C.api.ready()) return;
    C.refreshLeafRadii(skillId);
    if (!C.model) C.relayout();
    if (C.anchorId && (!C.leafByKey[C.anchorKey] || C.leafByKey[C.anchorKey].skillId !== C.anchorId)) {
      var next = C.firstLeaf(C.anchorId);
      C.anchorKey = next ? next.key : '';
    }
    if (skillId && C.svg && C.model && root.GinkgoRender) {
      var opts = C.drawOptions();
      opts.onlySkill = skillId;
      root.GinkgoRender.draw(C.svg, C.model, opts);
      /* Hover hit-testing after a draw waits a frame so it does not flush
         layout of the tree that paint just dirtied. */
      if (C.scheduleHoverSync) C.scheduleHoverSync();
      else {
        C.applyHoverCursor();
        C.refreshHoverKey();
      }
      C.drawLinks();
      return;
    }
    C.paint();
  }

  function leafCopies(skillId) {
    var list = C.leavesBySkill[skillId] || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var leaf = list[i];
      var state = C.api && C.api.stateOf ? C.api.stateOf(leaf.skillId) : 'level2';
      var art = root.GinkgoRender && root.GinkgoRender.stageGeometry
        ? root.GinkgoRender.stageGeometry(state).art
        : '';
      out.push({ key: leaf.key, state: state, art: art, x: leaf.x, y: leaf.y });
    }
    return out;
  }

  function stateCounts() {
    var counts = { soon: 0, unpracticed: 0, practiced: 0, level1: 0, level2: 0, mastered: 0, ready: 0 };
    var list = C.model && C.model.leafIndex && C.model.leafIndex.list || [];
    for (var i = 0; i < list.length; i++) {
      var state = C.api && C.api.stateOf ? C.api.stateOf(list[i].skillId) : 'unpracticed';
      if (counts[state] == null) counts[state] = 0;
      counts[state] += 1;
    }
    return counts;
  }

  function stats() {
    var domLeaves = 0;
    if (C.svg) {
      var worldNode = C.svg.querySelector('#treeWorld');
      var band = worldNode && worldNode.dataset.lod;
      var leafNodes = C.svg.querySelectorAll('#treeWorld .leaf');
      for (var di = 0; di < leafNodes.length; di++) {
        var leafNode = leafNodes[di];
        if (band && band !== 'near' && leafNode.getAttribute('data-keep') !== '1') continue;
        if (leafNode.style.display !== 'none') domLeaves += 1;
      }
    }
    var leaves = C.model && C.model.leafIndex ? C.model.leafIndex.count : 0;
    var lod = C.model && root.GinkgoScale ? root.GinkgoScale.lodForModel(C.model, C.view.k) : '';
    var paint = root.GinkgoScale ? root.GinkgoScale.paintSnapshot() : {};
    return {
      leaves: leaves,
      domLeaves: domLeaves,
      lod: lod,
      zoom: C.view.k,
      queried: paint.queried || 0,
      painted: paint.painted || 0,
      atlasEntries: paint.atlasEntries || 0,
      atlasMax: paint.atlasMax || 0,
      covered: C.covered,
      sparkle: !!(root.GinkgoRender && root.GinkgoRender.sparkleRunning && root.GinkgoRender.sparkleRunning())
    };
  }

  /** Replace the live catalog with a synthetic tree of `count` leaves. */
  function loadStress(count) {
    if (!root.GinkgoScale || !root.GinkgoRender || !C.svg) return C.stats();
    var pack = root.GinkgoScale.stressCatalog(count);
    C.cachedStates = null;
    C.stateGen += 1;
    C.shape = pack.shape;
    var states = {};
    var row = [];
    var chapters = pack.chapters['stress-course'] || [];
    for (var c = 0; c < chapters.length; c++) {
      var skills = chapters[c].skills || [];
      for (var i = 0; i < skills.length; i++) row.push(i % 7 === 0 ? 'mastered' : (i % 3 === 0 ? 'level1' : 'unpracticed'));
    }
    states['stress-shoot'] = row;
    C.model = root.GinkgoRender.layout(pack.shape, pack.chapters, { states: states });
    if (C.model && !C.model.leafIndex) C.model.leafIndex = root.GinkgoScale.buildIndex(C.model);
    C.indexLeaves();
    C.api = C.api || {};
    var prevChapters = C.api.chapters;
    var prevLabels = C.api.labels;
    var prevState = C.api.stateOf;
    C.api.chapters = function () { return pack.chapters; };
    C.api.labels = function () { return pack.labels; };
    C.api.stateOf = function (id) {
      var n = parseInt(String(id).split('-').pop(), 10);
      if (!isFinite(n)) return 'unpracticed';
      if (n % 7 === 0) return 'mastered';
      if (n % 3 === 0) return 'level1';
      return 'unpracticed';
    };
    C.loadStress.restore = function () {
      C.api.chapters = prevChapters;
      C.api.labels = prevLabels;
      C.api.stateOf = prevState;
    };
    C.fit();
    return C.stats();
  }

  function nightNow() {
    var el = document.documentElement;
    if (!el || !el.classList) return true;
    if (el.classList.contains('night-ui') || el.classList.contains('sky-night')) return true;
    if (el.classList.contains('sky-day')) return false;
    return true;
  }

  C.clamp = clamp;
  C.svgEl = svgEl;
  C.rounds = rounds;
  C.stateRows = stateRows;
  C.indexLeaves = indexLeaves;
  C.relayout = relayout;
  C.reducedMotionOn = reducedMotionOn;
  C.invalidateSvgRect = invalidateSvgRect;
  C.svgBox = svgBox;
  C.clientSize = clientSize;
  C.refreshLeafRadii = refreshLeafRadii;
  C.refresh = refresh;
  C.leafCopies = leafCopies;
  C.stateCounts = stateCounts;
  C.stats = stats;
  C.loadStress = loadStress;
  C.nightNow = nightNow;

})(typeof window !== 'undefined' ? window : globalThis);
