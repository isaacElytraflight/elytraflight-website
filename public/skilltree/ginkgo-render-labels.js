/* Ginkgo renderer labels, badges, and selection highlight.
   Loads after ginkgo-render-draw.js.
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
  var frameWork = C.frameWork;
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
  var sparkle = C.sparkle;


  var LABEL_EDGES = [170, 360, 680];
  var LABEL_HYST = 0.16;
  var labelCache = { model: null, built: {} };
  C.shownLevel = -1;

  function featurePx(model, zoom) {
    var k = zoom || 1;
    var limbs = model && model.limbs || [];
    if (!limbs.length) return ((model && model.trunk && model.trunk.height) || 400) * k;
    var lengths = [];
    for (var i = 0; i < limbs.length; i++) {
      var limb = limbs[i];
      var span = (limb.tip && limb.base) ? Math.hypot(limb.tip.x - limb.base.x, limb.tip.y - limb.base.y) : (limb.length || 0);
      lengths.push(span || 0);
    }
    lengths.sort(function (a, b) { return a - b; });
    return lengths[Math.floor((lengths.length - 1) / 2)] * k;
  }

  function chooseLabelLevel(px, prev) {
    var level = prev || 0;
    if (level < 0) level = 0;
    if (level > 3) level = 3;
    while (level < 3 && px >= LABEL_EDGES[level] * (1 + LABEL_HYST)) level += 1;
    while (level > 0 && px < LABEL_EDGES[level - 1] * (1 - LABEL_HYST)) level -= 1;
    return level;
  }

  function labelNight() {
    var el = document.documentElement;
    if (!el || !el.classList) return true;
    if (el.classList.contains('night-ui') || el.classList.contains('sky-night')) return true;
    if (el.classList.contains('sky-day')) return false;
    return true;
  }

  function labelClick(badge) {
    if (!badge) return 'leaf';
    if (badge.kind === 'skill') return 'select';
    return 'keep';
  }

  var BADGE_PAD = 7;
  var BADGE_ICON = 11;
  var BADGE_GAP = 6;
  var BADGE_H = 22;
  var BADGE_FONT = '12px system-ui, sans-serif';
  C.measureGen = 0;
  C.textWidths = Object.create(null);
  C.measureSvg = null;
  C.measureTextNode = null;
  C.measureCanvas = null;
  C.measureCtx = null;

  /* Width of `text` in the badge font, in screen pixels. Cached until
     invalidateLabelCache. Canvas measureText matches the SVG badge font
     without laying out the live tree. Falls back to the hidden SVG
     measurer, then to a per-character estimate. */
  function measureBadgeText(text) {
    var value = String(text || '');
    var key = C.measureGen + '\0' + value;
    if (C.textWidths[key] > 0) return C.textWidths[key];
    var width = 0;
    if (!C.measureCtx && typeof document !== 'undefined') {
      C.measureCanvas = document.createElement('canvas');
      C.measureCtx = C.measureCanvas.getContext('2d');
      if (C.measureCtx) C.measureCtx.font = BADGE_FONT;
    }
    if (C.measureCtx) width = C.measureCtx.measureText(value).width;
    if (!(width > 0)) {
      var node = badgeMeasureNode();
      if (node) {
        node.textContent = value;
        width = node.getComputedTextLength();
      }
    }
    if (!(width > 0)) width = Math.max(1, value.length) * 6.6;
    C.textWidths[key] = width;
    return width;
  }

  /* Hidden SVG text using the same family and size as a drawn badge. */
  function badgeMeasureNode() {
    if (C.measureTextNode) return C.measureTextNode;
    if (typeof document === 'undefined' || !document.body || !document.createElementNS) return null;
    C.measureSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    C.measureSvg.setAttribute('id', 'ginkgoBadgeMeasure');
    C.measureSvg.setAttribute('aria-hidden', 'true');
    C.measureSvg.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden';
    C.measureTextNode = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    C.measureTextNode.setAttribute('font-family', 'system-ui, sans-serif');
    C.measureTextNode.setAttribute('font-size', '12');
    C.measureSvg.appendChild(C.measureTextNode);
    document.body.appendChild(C.measureSvg);
    return C.measureTextNode;
  }

  /* Screen-pixel badge width: symmetric pad, icon, gap, then the measured text. */
  function badgeOuterWidth(textWidth) {
    return BADGE_PAD + BADGE_ICON + BADGE_GAP + textWidth + BADGE_PAD;
  }

  function badgeScreenWidth(chars) {
    return badgeOuterWidth(Math.max(1, chars || 1) * 6.6);
  }

  function badgeWidthPx(badge) {
    if (badge && badge.screenW > 0) return badge.screenW;
    return badgeScreenWidth(badge && badge.chars);
  }

  /* Drop packed badge positions. Text widths stay cached because a resize
     does not change the 12px badge font. */
  function invalidateLabelLayout() {
    labelCache.built = {};
  }

  /* Drop measured widths and the per-zoom badge cache. Call after a font
     load so the next draw measures and packs again. */
  function invalidateLabelCache() {
    C.measureGen += 1;
    C.textWidths = Object.create(null);
    labelCache.built = {};
  }

  function watchBadgeFonts() {
    if (watchBadgeFonts.started || typeof document === 'undefined' || !document.fonts || !document.fonts.ready) return;
    watchBadgeFonts.started = true;
    document.fonts.ready.then(function () {
      invalidateLabelCache();
    });
  }

  function pushBadge(out, badge) {
    if (!badge || !badge.text) return;
    badge.chars = String(badge.text).length;
    badge.textWidth = measureBadgeText(badge.text);
    badge.screenW = badgeOuterWidth(badge.textWidth);
    badge.priority = badge.pinned ? 2 : 1;
    badge.order = out.length;
    badge.hidden = false;
    badge.dx = 0;
    badge.dy = 0;
    out.push(badge);
  }

  function iconPath(ids) {
    var map = root.GinkgoLabelIcons || {};
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] && map[ids[i]]) return map[ids[i]];
    }
    return map['default'] || '';
  }

  /**
   * Leaf centers bucketed for badge clearance. `leaves` is a layout leaf list.
   * Returns a grid whose `maxR` is the largest leaf reach.
   */
  function leafGrid(leaves) {
    var list = leaves || [];
    var cell = 96;
    var cols = Object.create(null);
    var maxR = 0;
    for (var i = 0; i < list.length; i++) {
      var leaf = list[i];
      var reach = C.leafReach(leaf);
      if (reach > maxR) maxR = reach;
      var key = Math.floor(leaf.x / cell) + ':' + Math.floor(leaf.y / cell);
      var bucket = cols[key];
      if (!bucket) cols[key] = bucket = [];
      bucket.push(leaf);
    }
    return { cell: cell, cols: cols, maxR: maxR, leaves: list };
  }

  /* One reused list so a zoom step does not allocate a fresh array per badge.
     Not reentrant: finish the loop before the next gather. */
  var nearScratch = [];

  function gatherLeavesNear(grid, x0, y0, x1, y1, margin) {
    nearScratch.length = 0;
    if (!grid || !grid.leaves || !grid.leaves.length) return nearScratch;
    var pad = (margin || 0) + (grid.maxR || 0);
    var cell = grid.cell;
    var c0 = Math.floor((x0 - pad) / cell);
    var c1 = Math.floor((x1 + pad) / cell);
    var r0 = Math.floor((y0 - pad) / cell);
    var r1 = Math.floor((y1 + pad) / cell);
    var span = (c1 - c0 + 1) * (r1 - r0 + 1);
    /* A wide badge walks its cells. Only an enormous window falls back
       to the full leaf list, so a close zoom does not scan every leaf. */
    if (!(span > 0) || span > 400) {
      var all = grid.leaves;
      for (var i = 0; i < all.length; i++) nearScratch.push(all[i]);
      return nearScratch;
    }
    var cols = grid.cols;
    for (var x = c0; x <= c1; x++) {
      for (var y = r0; y <= r1; y++) {
        var bucket = cols[x + ':' + y];
        if (!bucket) continue;
        for (var n = 0; n < bucket.length; n++) nearScratch.push(bucket[n]);
      }
    }
    return nearScratch;
  }

  function separateBadge(badge, grid, zoom) {
    if (!badge || badge.pinned || !grid || !grid.leaves || !grid.leaves.length) return;
    var ox = badge.ox || 0;
    var oy = badge.oy || 0;
    if (!ox && !oy) return;
    var k = zoom || 1;
    badge.dx = 0;
    badge.dy = 0;
    for (var step = 0; step < 8; step++) {
      var box = badgeWorldBox(badge, k);
      var push = 0;
      var near = gatherLeavesNear(grid, box.x0, box.y0, box.x1, box.y1, 2);
      for (var i = 0; i < near.length; i++) {
        var leaf = near[i];
        var radius = C.leafReach(leaf);
        var cx = box.x0 > leaf.x ? box.x0 : (box.x1 < leaf.x ? box.x1 : leaf.x);
        var cy = box.y0 > leaf.y ? box.y0 : (box.y1 < leaf.y ? box.y1 : leaf.y);
        var gap = Math.hypot(cx - leaf.x, cy - leaf.y);
        if (gap < radius + 2) push = Math.max(push, radius + 2 - gap);
      }
      if (!(push > 0)) return;
      badge.ax += ox * (push + 1);
      badge.ay += oy * (push + 1);
    }
  }

  function layoutBadgeList(model, level, labels, zoom, index) {
    var out = [];
    var limbs = model.limbs || [];
    var shoots = model.shoots || [];
    if (level === 0) {
      for (var i = 0; i < limbs.length; i++) {
        var limb = limbs[i];
        var clear = limb.labelClear;
        if (!clear) continue;
        pushBadge(out, {
          key: 'd:' + limb.id,
          kind: 'discipline',
          id: limb.id,
          text: limb.discipline || limb.id,
          skillId: '',
          icon: iconPath([limb.id]),
          ax: clear.x,
          ay: clear.y,
          anchor: clear.anchor || 'start',
          pinned: !!clear.pinned
        });
      }
      return out;
    }
    if (level === 1) {
      for (var s = 0; s < shoots.length; s++) {
        var shoot = shoots[s];
        var courseClear = shoot.labelClear;
        if (!courseClear) continue;
        var name = (labels && labels[shoot.course]) || shoot.course || shoot.id;
        pushBadge(out, {
          key: 'c:' + shoot.id,
          kind: 'course',
          id: shoot.id,
          text: name,
          skillId: '',
          icon: iconPath([shoot.course, shoot.limb]),
          ax: courseClear.x,
          ay: courseClear.y,
          anchor: courseClear.anchor || 'start',
          pinned: !!courseClear.pinned
        });
      }
      return out;
    }
    if (level === 2) {
      for (var t = 0; t < shoots.length; t++) {
        var host = shoots[t];
        var twigs = host.twigs || [];
        for (var u = 0; u < twigs.length; u++) {
          var twig = twigs[u];
          var outward = C.labelOutward(twig.tip.x, twig.dir ? twig.dir.x : 1);
          var chapterAuto = C.labelClearPoint(twig.tip, outward, host.leaves || []);
          var chapterClear = C.placedLabel(twig.savedLabel, chapterAuto);
          var chapterBadge = {
            key: 'h:' + twig.id,
            kind: 'chapter',
            id: twig.id,
            text: twig.title || twig.chapterId || twig.id,
            skillId: '',
            icon: iconPath([twig.chapterId, host.course, host.limb]),
            ax: chapterClear.x,
            ay: chapterClear.y,
            ox: chapterClear.ox,
            oy: chapterClear.oy,
            anchor: chapterClear.anchor || 'start',
            pinned: !!twig.savedLabel
          };
          pushBadge(out, chapterBadge);
          separateBadge(chapterBadge, index, zoom);
        }
      }
      return out;
    }
    for (var n = 0; n < shoots.length; n++) {
      var owner = shoots[n];
      var leaves = owner.leaves || [];
      for (var f = 0; f < leaves.length; f++) {
        var leaf = leaves[f];
        var dir = leaf.outward || { x: 1, y: 0 };
        var skillAuto = C.labelClearPoint({ x: leaf.x, y: leaf.y }, dir, [leaf]);
        var skillClear = C.placedLabel(leaf.savedLabel, skillAuto);
        var skillBadge = {
          key: 'k:' + (leaf.key || leaf.skillId || f),
          kind: 'skill',
          id: leaf.key || leaf.skillId,
          text: (labels && labels[leaf.skillId]) || leaf.title || leaf.skillId || '',
          skillId: leaf.skillId || '',
          icon: iconPath([leaf.skillId, owner.course, owner.limb]),
          ax: skillClear.x,
          ay: skillClear.y,
          ox: skillClear.ox,
          oy: skillClear.oy,
          anchor: skillClear.anchor || 'start',
          pinned: !!leaf.savedLabel
        };
        pushBadge(out, skillBadge);
        separateBadge(skillBadge, index, zoom);
      }
    }
    return out;
  }

  function coversLeaf(badge, grid, zoom) {
    if (!badge || badge.pinned || !grid || !grid.leaves || !grid.leaves.length) return false;
    if (badge.kind !== 'chapter' && badge.kind !== 'skill') return false;
    var box = badgeWorldBox(badge, zoom || 1);
    var near = gatherLeavesNear(grid, box.x0, box.y0, box.x1, box.y1, 2);
    for (var i = 0; i < near.length; i++) {
      var leaf = near[i];
      var radius = C.leafReach(leaf);
      var cx = box.x0 > leaf.x ? box.x0 : (box.x1 < leaf.x ? box.x1 : leaf.x);
      var cy = box.y0 > leaf.y ? box.y0 : (box.y1 < leaf.y ? box.y1 : leaf.y);
      if (Math.hypot(cx - leaf.x, cy - leaf.y) < radius + 2) return true;
    }
    return false;
  }

  function screenBox(badge, zoom) {
    var k = zoom || 1;
    var w = badgeWidthPx(badge);
    var h = BADGE_H;
    var sx = badge.ax * k + (badge.dx || 0);
    var sy = badge.ay * k + (badge.dy || 0);
    var x0 = badge.anchor === 'end' ? sx - w : sx;
    return { x0: x0, y0: sy - h / 2, x1: x0 + w, y1: sy + h / 2 };
  }

  function boxesOverlap(a, b) {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  }

  /**
   * Screen-pixel bins of placed badge boxes. Overlapping boxes share a cell,
   * so a query only checks the cells it covers. `cell` is the bin size.
   * Returns `{ add, hits }`.
   */
  function badgeBins(cell) {
    var bins = Object.create(null);
    function cellsOf(box, visit) {
      var x0 = Math.floor(box.x0 / cell);
      var x1 = Math.floor(box.x1 / cell);
      var y0 = Math.floor(box.y0 / cell);
      var y1 = Math.floor(box.y1 / cell);
      for (var x = x0; x <= x1; x++) {
        for (var y = y0; y <= y1; y++) visit(x + ':' + y);
      }
    }
    return {
      add: function (box) {
        cellsOf(box, function (key) {
          var bucket = bins[key];
          if (!bucket) bins[key] = bucket = [];
          bucket.push(box);
        });
      },
      hits: function (box) {
        var hit = false;
        cellsOf(box, function (key) {
          if (hit) return;
          var bucket = bins[key];
          if (!bucket) return;
          for (var i = 0; i < bucket.length; i++) {
            if (boxesOverlap(box, bucket[i])) { hit = true; return; }
          }
        });
        return hit;
      }
    };
  }

  /* Closest nudge first, matching the old iy-then-ix scan's tie break. */
  var BADGE_NUDGE = (function () {
    var reach = 16;
    var list = [];
    for (var iy = -reach; iy <= reach; iy++) {
      for (var ix = -reach; ix <= reach; ix++) {
        if (!ix && !iy) continue;
        list.push({ ix: ix, iy: iy, dist: ix * ix + iy * iy });
      }
    }
    list.sort(function (a, b) {
      if (a.dist !== b.dist) return a.dist - b.dist;
      if (a.iy !== b.iy) return a.iy - b.iy;
      return a.ix - b.ix;
    });
    return list;
  })();

  /* Keep a saved anchor when it is free. Otherwise nudge to the nearest
     open grid slot. Hide the badge when every nearby slot is taken.
     Higher priority (pinned, then shorter text, then earlier) is placed first.
     `placed` bins, when passed, already hold badges from earlier in this zoom. */
  function collideBadges(badges, zoom, grid, placed) {
    var k = zoom || 1;
    if (!placed) placed = badgeBins(160);
    var order = badges.slice().sort(function (a, b) {
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.chars !== b.chars) return a.chars - b.chars;
      return a.order - b.order;
    });
    var step = 12;
    for (var i = 0; i < order.length; i++) {
      var badge = order[i];
      var bestDx = 0;
      var bestDy = 0;
      var bestD = Infinity;
      var found = false;
      badge.dx = 0;
      badge.dy = 0;
      var homeBox = screenBox(badge, k);
      var homeHit = placed.hits(homeBox);
      if (!homeHit && coversLeaf(badge, grid, k)) homeHit = true;
      if (!homeHit) {
        badge.hidden = false;
        placed.add(homeBox);
        continue;
      }
      for (var n = 0; n < BADGE_NUDGE.length && BADGE_NUDGE[n].dist < bestD; n++) {
        var nudge = BADGE_NUDGE[n];
        badge.dx = nudge.ix * step;
        badge.dy = nudge.iy * step;
        var box = screenBox(badge, k);
        if (placed.hits(box)) continue;
        if (coversLeaf(badge, grid, k)) continue;
        bestD = nudge.dist;
        bestDx = badge.dx;
        bestDy = badge.dy;
        found = true;
        break;
      }
      if (!found) {
        badge.dx = 0;
        badge.dy = 0;
        badge.hidden = true;
        continue;
      }
      badge.dx = bestDx;
      badge.dy = bestDy;
      badge.hidden = false;
      placed.add(screenBox(badge, k));
    }
    return badges;
  }

  function badgeWorldBox(badge, zoom) {
    var k = zoom || 1;
    var w = badgeWidthPx(badge) / k;
    var h = BADGE_H / k;
    var x = badge.ax + badge.dx / k;
    var y = badge.ay + badge.dy / k;
    var x0 = badge.anchor === 'end' ? x - w : x;
    return { x0: x0, y0: y - h / 2, x1: x0 + w, y1: y + h / 2, w: w, h: h, x: x, y: y };
  }

  function rememberBadge(pack, badge) {
    if (!badge || badge.hidden || badge.filed) return;
    badge.filed = true;
    var key = Math.floor(badge.ax / pack.cell) + ':' + Math.floor(badge.ay / pack.cell);
    (pack.cols[key] || (pack.cols[key] = [])).push(badge);
  }

  /**
   * Lays out every badge at this zoom without resolving overlaps.
   * Chapter and skill badges stay hidden until `placeVisibleBadges`
   * or `packBadges` places them. `model` is a layout result.
   * Returns the pack consumed by the label cache.
   */
  function badgeSources(model, level, zoom, labels) {
    var shoots = model.shoots || [];
    var leaves = [];
    for (var s = 0; s < shoots.length; s++) {
      var pile = shoots[s].leaves || [];
      for (var n = 0; n < pile.length; n++) leaves.push(pile[n]);
    }
    var index = level >= 2 ? leafGrid(leaves) : null;
    /* Separation depends on zoom and only matters for badges we place.
       Doing it here for every leaf makes each zoom step scan the tree. */
    var badges = layoutBadgeList(model, level, labels, zoom, null);
    var cell = 360;
    var maxW = 22;
    for (var i = 0; i < badges.length; i++) {
      var badge = badges[i];
      maxW = Math.max(maxW, badgeWidthPx(badge));
      if (level >= 2) {
        badge.hidden = true;
        badge.solved = false;
      }
    }
    return {
      cell: cell,
      cols: Object.create(null),
      badges: badges,
      maxW: maxW,
      zoom: zoom,
      index: index,
      bins: badgeBins(160),
      level: level
    };
  }

  function packBadges(model, level, zoom, labels) {
    var pack = badgeSources(model, level, zoom, labels);
    if (pack.index) {
      for (var n = 0; n < pack.badges.length; n++) separateBadge(pack.badges[n], pack.index, zoom);
    }
    collideBadges(pack.badges, zoom, pack.index, pack.bins);
    for (var i = 0; i < pack.badges.length; i++) {
      pack.badges[i].solved = true;
      rememberBadge(pack, pack.badges[i]);
    }
    return pack;
  }

  /**
   * Places badges that can overlap the current view.
   * Badges already placed outside this neighborhood stay put. When a new
   * badge enters, the badges inside are separated and collided together,
   * so a pinned badge arriving with them can take the spot a fresh pack
   * would give it. A later pan does not reopen a label that is already placed.
   * Separation can walk an anchor by several leaf-reaches, so the
   * neighborhood includes that slack. `pack` is a `badgeSources` result.
   */
  function placeVisibleBadges(pack, view, zoom) {
    if (!pack || pack.level < 2) return;
    var k = zoom || 1;
    var reach = pack.index && pack.index.maxR > 0 ? pack.index.maxR : 0;
    var margin = ((pack.maxW || 240) + 220) / k + 8 * (reach + 4);
    var minX = view ? view.minX - margin : -1e9;
    var minY = view ? view.minY - margin : -1e9;
    var maxX = view ? view.maxX + margin : 1e9;
    var maxY = view ? view.maxY + margin : 1e9;
    var fresh = [];
    var held = [];
    var pending = 0;
    var badges = pack.badges;
    for (var i = 0; i < badges.length; i++) {
      var badge = badges[i];
      var inside = badge.ax >= minX && badge.ax <= maxX && badge.ay >= minY && badge.ay <= maxY;
      if (!inside) {
        if (badge.solved) held.push(badge);
        continue;
      }
      if (!badge.solved) pending += 1;
      fresh.push(badge);
    }
    /* Re-collide only when a new badge enters. Reopening a pinned label that
       is already nudged would reshuffle the neighborhood on every later pan,
       and its nudged box no longer overlaps the label sitting on its home. */
    if (!pending) return;
    pack.bins = badgeBins(160);
    for (var h = 0; h < held.length; h++) {
      if (!held[h].hidden) pack.bins.add(screenBox(held[h], k));
    }
    for (var s = 0; s < fresh.length; s++) {
      if (!fresh[s].solved) separateBadge(fresh[s], pack.index, zoom);
    }
    collideBadges(fresh, zoom, pack.index, pack.bins);
    for (var p = 0; p < fresh.length; p++) {
      fresh[p].solved = true;
      rememberBadge(pack, fresh[p]);
    }
  }

  function badgeHitsView(badge, view, zoom) {
    if (!badge || badge.hidden) return false;
    if (!view) return true;
    var box = badgeWorldBox(badge, zoom || 1);
    return box.x1 >= view.minX && box.x0 <= view.maxX && box.y1 >= view.minY && box.y0 <= view.maxY;
  }

  function badgesInView(pack, view, zoom) {
    var out = [];
    if (!pack) return out;
    /* Discipline and course labels are the overview snapshot. Mount every
       one, including titles past the viewport, so the bitmap pan can show them. */
    if (pack.level < 2) {
      var all = pack.badges || [];
      for (var a = 0; a < all.length; a++) {
        if (!all[a].hidden) out.push(all[a]);
      }
      return out;
    }
    var k = zoom || 1;
    var margin = ((pack.maxW || badgeScreenWidth(24)) + 22) / k;
    var minX = view ? view.minX - margin : -1e9;
    var minY = view ? view.minY - margin : -1e9;
    var maxX = view ? view.maxX + margin : 1e9;
    var maxY = view ? view.maxY + margin : 1e9;
    var c0 = Math.floor(minX / pack.cell);
    var c1 = Math.floor(maxX / pack.cell);
    var r0 = Math.floor(minY / pack.cell);
    var r1 = Math.floor(maxY / pack.cell);
    var span = (c1 - c0 + 1) * (r1 - r0 + 1);
    var seen = [];
    if (span > 600) {
      if (pack.badges.length > 80) return out;
      seen = pack.badges;
    } else {
      for (var x = c0; x <= c1; x++) {
        for (var y = r0; y <= r1; y++) {
          var bucket = pack.cols[x + ':' + y];
          if (!bucket) continue;
          for (var i = 0; i < bucket.length; i++) seen.push(bucket[i]);
        }
      }
    }
    for (var n = 0; n < seen.length; n++) {
      if (badgeHitsView(seen[n], view, k)) out.push(seen[n]);
    }
    return out;
  }

  function placeBadge(node, badge, zoom, night) {
    C.frameWork.badgeWrites += 1;
    var box = badgeWorldBox(badge, zoom);
    var k = zoom || 1;
    node.setAttribute('data-x0', box.x0.toFixed(2));
    node.setAttribute('data-y0', box.y0.toFixed(2));
    node.setAttribute('data-x1', box.x1.toFixed(2));
    node.setAttribute('data-y1', box.y1.toFixed(2));
    var back = node.querySelector('.badge-back');
    var icon = node.querySelector('.badge-icon');
    var text = node.querySelector('.badge-text');
    var fill = night ? '#10182a' : '#fffaf2';
    var ink = night ? '#f6f0e4' : '#1c2430';
    var mark = night ? '#f0c56a' : '#0e6b4b';
    back.setAttribute('x', box.x0.toFixed(2));
    back.setAttribute('y', box.y0.toFixed(2));
    back.setAttribute('width', box.w.toFixed(2));
    back.setAttribute('height', box.h.toFixed(2));
    back.setAttribute('rx', (8 / k).toFixed(2));
    back.setAttribute('fill', fill);
    back.setAttribute('fill-opacity', '0.92');
    back.setAttribute('stroke', ink);
    back.setAttribute('stroke-opacity', '0.35');
    back.setAttribute('stroke-width', (1 / k).toFixed(2));
    var pad = BADGE_PAD / k;
    var iconSize = BADGE_ICON / k;
    var gap = BADGE_GAP / k;
    var iconX = badge.anchor === 'end' ? box.x1 - pad - iconSize : box.x0 + pad;
    var iconY = box.y - iconSize / 2;
    var textX = badge.anchor === 'end' ? iconX - gap : iconX + iconSize + gap;
    icon.setAttribute('d', badge.icon || '');
    icon.setAttribute('transform', 'translate(' + iconX.toFixed(2) + ' ' + iconY.toFixed(2) + ') scale(' + (iconSize / 16).toFixed(4) + ')');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', mark);
    icon.setAttribute('stroke-width', (2.2).toFixed(2));
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    text.setAttribute('x', textX.toFixed(2));
    text.setAttribute('y', box.y.toFixed(2));
    text.setAttribute('text-anchor', badge.anchor === 'end' ? 'end' : 'start');
    text.setAttribute('fill', ink);
    text.setAttribute('font-size', (12 / k).toFixed(2));
    text.setAttribute('font-family', 'system-ui, sans-serif');
    node.setAttribute('aria-label', badge.text);
  }

  function createBadge(badge) {
    var node = C.svgEl('g', {
      class: 'label-badge',
      'data-key': badge.key,
      'data-kind': badge.kind,
      'data-id': badge.id,
      'data-skill': badge.skillId || '',
      role: 'button',
      tabindex: '0',
      'pointer-events': 'auto'
    });
    node.appendChild(C.svgEl('rect', { class: 'badge-back' }));
    node.appendChild(C.svgEl('path', { class: 'badge-icon', fill: 'none' }));
    var text = C.svgEl('text', {
      class: 'badge-text',
      'font-family': 'system-ui, sans-serif',
      'dominant-baseline': 'central'
    });
    text.textContent = badge.text;
    node.appendChild(text);
    return node;
  }

  function fillLayer(layer, badges, zoom, night) {
    var have = Object.create(null);
    for (var i = 0; i < layer.children.length; i++) {
      have[layer.children[i].getAttribute('data-key')] = layer.children[i];
    }
    var keep = Object.create(null);
    for (var b = 0; b < badges.length; b++) {
      var badge = badges[b];
      keep[badge.key] = true;
      var node = have[badge.key] || createBadge(badge);
      placeBadge(node, badge, zoom, night);
      if (layer.children[b] !== node) layer.appendChild(node);
    }
    Object.keys(have).forEach(function (key) {
      if (!keep[key] && have[key].parentNode) have[key].parentNode.removeChild(have[key]);
    });
  }

  function makeLayer(level) {
    return C.svgEl('g', { class: 'label-layer', 'data-level': String(level) });
  }

  function syncLabelLayers(world, model, options) {
    if (!world || !model) return;
    var zoom = options && options.zoom || 1;
    var px = featurePx(model, zoom);
    var prev = C.shownLevel < 0 ? 0 : C.shownLevel;
    var next = chooseLabelLevel(px, prev);
    var reduced = !!(options && options.reducedMotion);
    if (!reduced && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) reduced = true;
    var night = labelNight();
    if (labelCache.model !== model) {
      labelCache.model = model;
      labelCache.built = {};
    }
    var packed = labelCache.built[next];
    if (!packed || packed.zoom !== zoom || packed.measureGen !== C.measureGen) {
      /* Close zoom levels have one badge per leaf. Place the ones that can
         overlap this view now, and place the rest when the camera reaches them,
         so a zoom step does not collide the whole tree. */
      packed = next >= 2
        ? badgeSources(model, next, zoom, options && options.labels)
        : packBadges(model, next, zoom, options && options.labels);
      packed.measureGen = C.measureGen;
      labelCache.built[next] = packed;
    }
    if (next >= 2) placeVisibleBadges(packed, options && options.view, zoom);
    var visible = badgesInView(packed, options && options.view, zoom);
    var host = world.querySelector('#labelLayers');
    if (!host) {
      host = C.svgEl('g', { id: 'labelLayers' });
      world.appendChild(host);
    }
    function clearAnims(node) {
      if (!node || !node.getAnimations) return;
      var anims = node.getAnimations();
      for (var ai = 0; ai < anims.length; ai++) anims[ai].cancel();
    }
    function dropLayer(node) {
      clearAnims(node);
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }
    function snapLayer() {
      while (host.firstChild) dropLayer(host.firstChild);
      var snapped = makeLayer(next);
      fillLayer(snapped, visible, zoom, night);
      snapped.style.opacity = '1';
      host.appendChild(snapped);
      C.shownLevel = next;
    }
    var current = host.querySelector('.label-layer:last-child');
    if (C.shownLevel < 0 || !current) {
      snapLayer();
      return;
    }
    if (reduced) {
      if (next !== C.shownLevel || host.children.length !== 1) snapLayer();
      else fillLayer(current, visible, zoom, night);
      return;
    }
    if (next !== C.shownLevel) {
      var layers = host.querySelectorAll('.label-layer');
      for (var li = 0; li < layers.length - 1; li++) dropLayer(layers[li]);
      var fading = host.querySelector('.label-layer');
      if (fading) {
        clearAnims(fading);
        fading.style.opacity = '1';
        fading.setAttribute('data-fading', '1');
        var gone = fading.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
        var dropFading = function () {
          if (fading.parentNode) fading.parentNode.removeChild(fading);
        };
        gone.addEventListener('finish', dropFading);
        gone.finished.then(dropFading).catch(function () {});
      }
      var incoming = makeLayer(next);
      fillLayer(incoming, visible, zoom, night);
      incoming.style.opacity = '0';
      host.appendChild(incoming);
      incoming.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'forwards' });
      C.shownLevel = next;
      return;
    }
    if (current.getAttribute('data-fading') === '1') return;
    fillLayer(current, visible, zoom, night);
  }

  function hitBadge(svg, x, y) {
    if (!svg || !svg.querySelectorAll) return null;
    var nodes = svg.querySelectorAll('#labelLayers .label-badge');
    for (var i = nodes.length - 1; i >= 0; i--) {
      var node = nodes[i];
      var x0 = +node.getAttribute('data-x0');
      var y0 = +node.getAttribute('data-y0');
      var x1 = +node.getAttribute('data-x1');
      var y1 = +node.getAttribute('data-y1');
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        return {
          kind: node.getAttribute('data-kind'),
          id: node.getAttribute('data-id'),
          skillId: node.getAttribute('data-skill') || ''
        };
      }
    }
    return null;
  }

  function layoutBadges(model, level, zoom, labels) {
    var packed = packBadges(model, level, zoom || 1, labels);
    return packed.badges.map(function (badge) {
      var box = badgeWorldBox(badge, zoom || 1);
      return {
        kind: badge.kind,
        id: badge.id,
        text: badge.text,
        skillId: badge.skillId,
        icon: badge.icon,
        pinned: badge.pinned,
        hidden: badge.hidden,
        nudged: !badge.hidden && (badge.dx !== 0 || badge.dy !== 0),
        x: badge.ax,
        y: badge.ay,
        x0: box.x0,
        y0: box.y0,
        x1: box.x1,
        y1: box.y1
      };
    });
  }

  /* Update only the leaves whose stage changed, so a quiz finish does not rebuild the tree. */
  function refreshChangedLeaves(world, model, options) {
    if (!world || !model) return;
    var changed = false;
    var nodes = C.indexNodes(world);
    var shoots = model.shoots || [];
    var only = options && options.onlySkill;
    if (options && options.scaleLod) {
      var liveIndex = C.worldIndex(world);
      var mountedKeys = Object.keys(liveIndex.leaves);
      for (var mi = 0; mi < mountedKeys.length; mi++) {
        var liveNode = liveIndex.leaves[mountedKeys[mi]];
        var liveKey = mountedKeys[mi];
        var liveLeaf = model.leafIndex && model.leafIndex.byKey ? model.leafIndex.byKey[liveKey] : null;
        if (!liveLeaf || (only && liveLeaf.skillId !== only)) continue;
        var liveShoot = C.leafShoot(model, liveLeaf);
        var liveState = C.leafState(options, liveShoot, liveLeaf.index);
        if (liveNode.getAttribute('data-state') === liveState) continue;
        changed = true;
        liveNode.setAttribute('data-state', liveState);
        liveNode.setAttribute('class', 'leaf leaf-' + liveState);
        C.writeLeafPose(liveNode, liveLeaf);
        C.fillLeafArt(liveNode, liveState, C.leafDrawScale(liveLeaf), liveNode.getAttribute('data-lod') === '1');
      }
      if (changed) world.dataset.target = '';
      return;
    }
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        var leaves = twigs[t].leaves || [];
        for (var i = 0; i < leaves.length; i++) {
          var leaf = leaves[i];
          if (only && leaf.skillId !== only) continue;
          var node = nodes.leaves[leaf.key];
          if (!node) continue;
          var state = C.leafState(options, shoot, leaf.index);
          if (node.getAttribute('data-state') === state) continue;
          changed = true;
          node.setAttribute('data-state', state);
          node.setAttribute('class', 'leaf leaf-' + state);
          C.writeLeafPose(node, leaf);
          C.fillLeafArt(node, state, C.leafDrawScale(leaf), node.getAttribute('data-lod') === '1');
        }
      }
    }
    if (changed) world.dataset.target = '';
  }

  function woodStroke(node, on, width) {
    if (!node) return;
    node.setAttribute('stroke', on ? '#f0d78c' : 'none');
    node.setAttribute('stroke-width', on ? String(width) : '0');
  }

  /**
   * Paint the selection stroke without a full redraw. A scope or badge flight
   * moves the camera on the snapshot, and the click still has to show the gold
   * limb stroke before the next frame.
   */
  function highlightTarget(svg, selected, model) {
    var world = svg && svg.querySelector('#treeWorld');
    applyTargetHighlight(world, selected, model);
  }

  /* Gold stroke on the selected limb, shoot, or twig, and a ring on each copy of a skill. */
  function applyTargetHighlight(world, selected, model) {
    if (!world) return;
    var kind = selected && selected.kind || '';
    var id = selected && selected.id || '';
    var key = kind && id ? kind + ':' + id : '';
    if (world.dataset.target === key && world.querySelector('#ginkgoTargets')) return;
    world.dataset.target = key;
    var layer = world.querySelector('#ginkgoTargets');
    if (!layer) {
      layer = C.svgEl('g', { id: 'ginkgoTargets', 'pointer-events': 'none' });
      world.appendChild(layer);
    }
    var labels = world.querySelector('#labelLayers');
    if (labels && layer.nextSibling !== labels) world.insertBefore(layer, labels);
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var limbWood = world.querySelectorAll('[data-role="limb-wood"]');
    var shootWood = world.querySelectorAll('[data-role="shoot-wood"]');
    var twigWood = world.querySelectorAll('[data-role="twig-wood"]');
    for (var i = 0; i < limbWood.length; i++) woodStroke(limbWood[i], false, 3);
    for (var s = 0; s < shootWood.length; s++) woodStroke(shootWood[s], false, 2.5);
    for (var t = 0; t < twigWood.length; t++) woodStroke(twigWood[t], false, 2.5);
    if (!key || /["\\]/.test(id)) return;
    if (kind === 'limb' || kind === 'shoot' || kind === 'twig') {
      var attr = kind === 'limb' ? 'data-limb' : kind === 'shoot' ? 'data-shoot' : 'data-twig';
      var host = world.querySelector('[' + attr + '="' + id + '"]');
      var wood = host && host.querySelector('[data-role="' + kind + '-wood"]');
      woodStroke(wood, true, kind === 'limb' ? 3 : 2.5);
      return;
    }
    if (kind !== 'skill' && kind !== 'leaf') return;
    var index = C.worldIndex(world);
    var leaves = index.bySkill[id] || [];
    if (!leaves.length && index.leaves[id]) leaves = [index.leaves[id]];
    if (leaves.length) {
      for (var n = 0; n < leaves.length; n++) {
        var leaf = leaves[n];
        var x = parseFloat(leaf.getAttribute('data-wx'));
        var y = parseFloat(leaf.getAttribute('data-wy'));
        var r = parseFloat(leaf.getAttribute('data-wr'));
        if (!isFinite(x) || !isFinite(y)) continue;
        layer.appendChild(C.svgEl('circle', {
          class: 'leaf-target',
          cx: x.toFixed(2),
          cy: y.toFixed(2),
          r: (isFinite(r) && r > 0 ? r + 4 : 18).toFixed(2),
          fill: 'none',
          stroke: '#f0d78c',
          'stroke-width': '2.5',
          'pointer-events': 'none'
        }));
      }
      return;
    }
    /* Far and mid LOD keep the halo on the laid-out copies, even with no leaf DOM. */
    var copies = model && model.leafIndex && model.leafIndex.bySkill && model.leafIndex.bySkill[id];
    if (!copies && model && model.leafIndex && model.leafIndex.byKey && model.leafIndex.byKey[id]) {
      copies = [model.leafIndex.byKey[id]];
    }
    if (!copies) return;
    for (var pi = 0; pi < copies.length; pi++) {
      var item = copies[pi];
      layer.appendChild(C.svgEl('circle', {
        class: 'leaf-target',
        cx: item.x.toFixed(2),
        cy: item.y.toFixed(2),
        r: ((item.radius || 14) + 4).toFixed(2),
        fill: 'none',
        stroke: '#f0d78c',
        'stroke-width': '2.5',
        'pointer-events': 'none'
      }));
    }
  }

  function badgeFocusKey(world) {
    var node = document.activeElement;
    if (!node || !world || !world.contains(node) || !node.classList || !node.classList.contains('label-badge')) return '';
    return node.getAttribute('data-key') || '';
  }

  /* Put keyboard focus back on a badge a redraw moved or rebuilt. */
  function restoreBadgeFocus(world, key) {
    if (!key || !world || /["\\]/.test(key)) return;
    var node = world.querySelector('.label-badge[data-key="' + key + '"]');
    if (!node || document.activeElement === node) return;
    if (node.focus) node.focus({ preventScroll: true });
  }

  watchBadgeFonts();

  C.applyTargetHighlight = applyTargetHighlight;
  C.badgeBins = badgeBins;
  C.badgeFocusKey = badgeFocusKey;
  C.badgeHitsView = badgeHitsView;
  C.badgeMeasureNode = badgeMeasureNode;
  C.badgeOuterWidth = badgeOuterWidth;
  C.badgeScreenWidth = badgeScreenWidth;
  C.badgeSources = badgeSources;
  C.badgeWidthPx = badgeWidthPx;
  C.badgeWorldBox = badgeWorldBox;
  C.badgesInView = badgesInView;
  C.boxesOverlap = boxesOverlap;
  C.chooseLabelLevel = chooseLabelLevel;
  C.collideBadges = collideBadges;
  C.coversLeaf = coversLeaf;
  C.createBadge = createBadge;
  C.featurePx = featurePx;
  C.fillLayer = fillLayer;
  C.gatherLeavesNear = gatherLeavesNear;
  C.highlightTarget = highlightTarget;
  C.hitBadge = hitBadge;
  C.iconPath = iconPath;
  C.invalidateLabelCache = invalidateLabelCache;
  C.invalidateLabelLayout = invalidateLabelLayout;
  C.labelClick = labelClick;
  C.labelNight = labelNight;
  C.layoutBadgeList = layoutBadgeList;
  C.layoutBadges = layoutBadges;
  C.leafGrid = leafGrid;
  C.makeLayer = makeLayer;
  C.measureBadgeText = measureBadgeText;
  C.packBadges = packBadges;
  C.placeBadge = placeBadge;
  C.placeVisibleBadges = placeVisibleBadges;
  C.pushBadge = pushBadge;
  C.refreshChangedLeaves = refreshChangedLeaves;
  C.rememberBadge = rememberBadge;
  C.restoreBadgeFocus = restoreBadgeFocus;
  C.screenBox = screenBox;
  C.separateBadge = separateBadge;
  C.syncLabelLayers = syncLabelLayers;
  C.watchBadgeFonts = watchBadgeFonts;
  C.woodStroke = woodStroke;
  C.LABEL_EDGES = LABEL_EDGES;
  C.LABEL_HYST = LABEL_HYST;
  C.labelCache = labelCache;
  C.BADGE_PAD = BADGE_PAD;
  C.BADGE_ICON = BADGE_ICON;
  C.BADGE_GAP = BADGE_GAP;
  C.BADGE_H = BADGE_H;
  C.BADGE_FONT = BADGE_FONT;
  C.nearScratch = nearScratch;
  C.BADGE_NUDGE = BADGE_NUDGE;
})(typeof window !== 'undefined' ? window : globalThis);
