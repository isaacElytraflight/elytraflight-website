/* Shared ginkgo tree renderer.
   The live skill tree will reuse this later. The editor at tree-editor/ authors the shape.
   This file does not read progress, Supabase, or the live layout.

   Coordinate space (SVG, y grows downward):
   - Trunk base is (0, 0). Trunk top is (0, -trunk.height). Up the trunk is decreasing y.
   - A limb's angle is degrees away from straight up. 0 is up, 90 is horizontal.
     side "right" grows toward +x, side "left" toward -x.
   - A limb's bend is the upward offset, in world units, of the quadratic control
     point from the chord midpoint. Positive bend bulges upward. The drawn
     midpoint sits halfway between the chord and that control point.
   - A shoot's angle is degrees relative to the limb tangent at its attachment.
     Positive rotates clockwise on screen. 0 continues along the limb.

   tree-shape.json
   {
     "version": 1,
     "leaf_scale": optional number, drawn multiplier clamped to 0.3..30,
     "style": optional proportions. Missing or invalid keys use the defaults below.
       tree_size, trunk_width, trunk_height, limb_thickness, shoot_thickness,
       twig_thickness, and leaf_spacing default to 1.
       twig_length defaults to 1.25, one multiplier for every twig, a little
       longer than the original 22-unit twigs. It scales twig length, the leaves
       on those twigs, hit ribbons, cull boxes, and fit bounds.
       twig_spacing defaults to 1, which keeps today's gaps. 0 packs a shoot's
       twigs into a tight cluster; the maximum spreads them along the whole shoot.
       tree_size scales the trunk, limbs, shoots, and twigs — lengths and widths —
       uniformly about the trunk base. Its minimum is 0.1.
       CM_PER_UNIT converts drawing units to centimeters so the seed trunk base
       is 30 cm across at tree size 1 and trunk width 1.
     "trunk": { "height": number > 0, "base_half_width": number > 0, "top_half_width": number > 0 },
   "limbs": [{ "id", "discipline", "base_t": 0..1 up the trunk, "side": "left"|"right",
                 "angle": degrees, "length": number > 0, "bend": number,
                 "label": optional { "x", "y" } world anchor, hand-placed }],
   "shoots": [{ "id", "limb": limb id, "t": 0..1 along the limb, "angle": degrees,
                  "length": number > 0, "course": course id,
                  "label": optional { "x", "y" } world anchor, hand-placed }]
   A missing or unusable label is placed automatically. A saved label is the
   text anchor in world units and does not move when the camera zooms.
   }
   Twigs and leaves are not stored. Each chapter of the shoot's course grows one
   short twig, spaced along the shoot the way a chapter leaf used to be. The twig
   starts in that chapter's outward direction, then a deterministic jitter of
   ±20° and ±25% length is applied. The seed is a string hash of course id and
   chapter id, so it does not depend on walk order and it matches on every reload.

   Each skill on the chapter is its own leaf, clustered along the twig tip.
   Leaf angle jitter is seeded by course id, chapter id, and skill id. The
   petiole base sits on the twig and the fan opens outward, away from the twig.
   A shoot shorter than GinkgoRender.requiredLength is flagged; the flag is
   amber, never grey, and never a lock.

   Courses in the seed are placed by id prefix: math -> Pure Math, physics -> Physics,
   ee -> Electrical Eng., me -> Mechanical Eng., cs -> CS.
   EECS 126, EECS 127, and NLO (nlo-tugraz) sit on Engineering Mathematics.
   Shoots on a limb are ordered intro-first, so a smaller t sits closer to the trunk.
   CS 61A, 61B, and 61C are the first three shoots on the CS limb.
*/
(function (root) {
  'use strict';

  var METRICS = Object.freeze({
    leafGap: 18,
    leafBase: 26,
    leafTip: 14,
    /* One fifth of the previous fan. Small at fit-to-screen zoom; detail is for zoom. */
    leafScale: 0.044,
    /* World-unit reach of the fan past the petiole base, for fit bounds. */
    leafReach: 5,
    twigLength: 22,
    samples: 28
  });

  var LEAF_SCALE_MIN = 0.3;
  var LEAF_SCALE_MAX = 30;
  var TWIG_ANGLE = 20;
  var TWIG_LENGTH_JITTER = 0.25;
  var LEAF_ANGLE = 12;
  var DETAIL_PX = 6;
  /* Overview pans blit one image instead of repainting every leaf.
     The cap is the whole tree at this zoom, so a zoomed-in view stays vector. */
  var PAN_BITMAP_MAX_EDGE = 4096;
  var PAN_BITMAP_MAX_PIXELS = 2560 * 1440 * 2;
  /* Background foliage is faint enough that it never reads as a skill. */
  var DECOR_OPACITY = 0.36;
  var DECOR_OPACITY_NIGHT = 0.44;
  var DECOR_CACHE_MAX = 3;
  var DECOR_STATES = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
  /* Symbol-space reach used to keep decorative fans off real leaves. */
  var DECOR_REAL_REACH = 48;
  var DECOR_SELF_REACH = 46;
  var frameWork = { draws: 0, leafVisits: 0, badgeWrites: 0, panBlits: 0 };
  var panStates = typeof WeakMap === 'function' ? new WeakMap() : null;
  var decorStates = typeof WeakMap === 'function' ? new WeakMap() : null;
  var decorMemo = { key: '', plan: null };
  var decorInkCache = null;

  function requiredLength(chapterCount) {
    var n = chapterCount | 0;
    if (n <= 0) return METRICS.leafBase;
    return METRICS.leafBase + METRICS.leafTip + (n - 1) * METRICS.leafGap;
  }

  function clamp(n, a, b) {
    return Math.max(a, Math.min(b, n));
  }

  function svgEl(name, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', name);
    if (attrs) {
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] != null) {
          node.setAttribute(key, String(attrs[key]));
        }
      }
    }
    return node;
  }

  function trunkPoint(trunk, t) {
    return { x: 0, y: -trunk.height * t };
  }

  function limbDirection(limb) {
    var rad = limb.angle * Math.PI / 180;
    var out = limb.side === 'left' ? -1 : 1;
    return { x: out * Math.sin(rad), y: -Math.cos(rad) };
  }

  function norm(x, y) {
    var len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  }

  function rotateVec(v, deg) {
    var rad = deg * Math.PI / 180;
    var c = Math.cos(rad);
    var s = Math.sin(rad);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
  }

  /* Unit perpendicular that points upward (decreasing y). */
  function upwardPerp(dir) {
    var a = { x: -dir.y, y: dir.x };
    var b = { x: dir.y, y: -dir.x };
    if (a.y < b.y) return norm(a.x, a.y);
    if (b.y < a.y) return norm(b.x, b.y);
    return norm(a.x, a.y);
  }

  function limbCurve(limb, trunk) {
    var base = trunkPoint(trunk, limb.base_t);
    var dir = limbDirection(limb);
    var end = { x: base.x + dir.x * limb.length, y: base.y + dir.y * limb.length };
    var mid = { x: (base.x + end.x) / 2, y: (base.y + end.y) / 2 };
    var perp = upwardPerp(dir);
    var c = { x: mid.x + perp.x * limb.bend, y: mid.y + perp.y * limb.bend };
    return { s: base, c: c, e: end, dir: dir, perp: perp, chordMid: mid };
  }

  function pointOnCurve(curve, t) {
    var u = 1 - t;
    return {
      x: u * u * curve.s.x + 2 * u * t * curve.c.x + t * t * curve.e.x,
      y: u * u * curve.s.y + 2 * u * t * curve.c.y + t * t * curve.e.y
    };
  }

  function tangentOnCurve(curve, t) {
    var u = 1 - t;
    var x = 2 * u * (curve.c.x - curve.s.x) + 2 * t * (curve.e.x - curve.c.x);
    var y = 2 * u * (curve.c.y - curve.s.y) + 2 * t * (curve.e.y - curve.c.y);
    return norm(x, y);
  }

  function sampleCurve(curve) {
    var out = [];
    var n = METRICS.samples;
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      var p = pointOnCurve(curve, t);
      p.t = t;
      out.push(p);
    }
    return out;
  }

  function projectSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    var len2 = dx * dx + dy * dy;
    var u = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    u = clamp(u, 0, 1);
    var x = ax + dx * u;
    var y = ay + dy * u;
    return { d: Math.hypot(px - x, py - y), u: u };
  }

  function distToSeg(px, py, ax, ay, bx, by) {
    return projectSeg(px, py, ax, ay, bx, by).d;
  }

  function distToChain(px, py, samples) {
    var best = Infinity;
    for (var i = 1; i < samples.length; i++) {
      var d = distToSeg(px, py, samples[i - 1].x, samples[i - 1].y, samples[i].x, samples[i].y);
      if (d < best) best = d;
    }
    return best;
  }

  function shootRibbonWidth(t) { return 10 * (1 - t) + 2.4 * t; }
  /* About 30% of the shoot's base width, tapering toward the tip. */
  function twigRibbonWidth(t) { return 3 * (1 - t) + 0.93 * t; }

  function widthAtProjection(widthAt, a, b, u) {
    var ta = a.t == null ? 0 : a.t;
    var tb = b.t == null ? 1 : b.t;
    return widthAt(ta) * (1 - u) + widthAt(tb) * u;
  }

  /* True when the point lies on the painted ribbon. widthAt is the full width at t. pad is extra outside it. */
  function chainCover(px, py, samples, widthAt, pad) {
    var best = Infinity;
    var hit = false;
    var extra = pad || 0;
    if (!samples || samples.length < 2) return { d: best, hit: false };
    for (var i = 1; i < samples.length; i++) {
      var a = samples[i - 1];
      var b = samples[i];
      var proj = projectSeg(px, py, a.x, a.y, b.x, b.y);
      if (proj.d < best) best = proj.d;
      if (proj.d <= widthAtProjection(widthAt, a, b, proj.u) / 2 + extra) hit = true;
    }
    return { d: best, hit: hit };
  }

  function capGap(px, py, sample, toward, widthAt) {
    var dx = toward.x - sample.x;
    var dy = toward.y - sample.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len;
    var ny = dx / len;
    var half = widthAt(sample.t == null ? 0 : sample.t) / 2;
    return distToSeg(px, py, sample.x - nx * half, sample.y - ny * half, sample.x + nx * half, sample.y + ny * half);
  }

  /* A stroked outline of the ribbon, such as the short-shoot flag. stroke is the full stroke width.
     Side edges use the width at the closest interior point. The butts are the end caps, not a ring past the end. */
  function chainOutline(px, py, samples, widthAt, stroke) {
    var best = Infinity;
    var hit = false;
    var halfStroke = (stroke || 0) / 2;
    if (!samples || samples.length < 2) return { d: best, hit: false };
    function note(gap) {
      if (gap < best) best = gap;
      if (gap <= halfStroke) hit = true;
    }
    for (var i = 1; i < samples.length; i++) {
      var a = samples[i - 1];
      var b = samples[i];
      var proj = projectSeg(px, py, a.x, a.y, b.x, b.y);
      if (proj.u <= 0 || proj.u >= 1) continue;
      note(Math.abs(proj.d - widthAtProjection(widthAt, a, b, proj.u) / 2));
    }
    note(capGap(px, py, samples[0], samples[1], widthAt));
    var last = samples.length - 1;
    note(capGap(px, py, samples[last], samples[last - 1], widthAt));
    return { d: best, hit: hit };
  }

  function closestT(samples, x, y) {
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < samples.length; i++) {
      var d = (samples[i].x - x) * (samples[i].x - x) + (samples[i].y - y) * (samples[i].y - y);
      if (d < bestD) {
        bestD = d;
        best = samples[i].t;
      }
    }
    return best;
  }

  function ribbon(samples, widthAt) {
    var left = [];
    var right = [];
    for (var i = 0; i < samples.length; i++) {
      var prev = samples[Math.max(0, i - 1)];
      var next = samples[Math.min(samples.length - 1, i + 1)];
      var tx = next.x - prev.x;
      var ty = next.y - prev.y;
      var len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      var nx = -ty;
      var ny = tx;
      var w = widthAt(samples[i].t) / 2;
      left.push((samples[i].x + nx * w).toFixed(2) + ' ' + (samples[i].y + ny * w).toFixed(2));
      right.push((samples[i].x - nx * w).toFixed(2) + ' ' + (samples[i].y - ny * w).toFixed(2));
    }
    right.reverse();
    return 'M ' + left.concat(right).join(' L ') + ' Z';
  }

  function include(bounds, x, y) {
    if (x < bounds.minX) bounds.minX = x;
    if (y < bounds.minY) bounds.minY = y;
    if (x > bounds.maxX) bounds.maxX = x;
    if (y > bounds.maxY) bounds.maxY = y;
  }

  /* FNV-1a. The same string always yields the same seed, in any walk order. */
  function hashString(text) {
    var h = 0x811c9dc5;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function twigJitter(courseId, chapterId) {
    var rand = mulberry32(hashString(String(courseId) + '\0' + String(chapterId)));
    return {
      angle: (rand() * 2 - 1) * TWIG_ANGLE,
      length: 1 + (rand() * 2 - 1) * TWIG_LENGTH_JITTER
    };
  }

  function leafJitter(courseId, chapterId, skillId) {
    var rand = mulberry32(hashString(String(courseId) + '\0' + String(chapterId) + '\0' + String(skillId)));
    return { angle: (rand() * 2 - 1) * LEAF_ANGLE };
  }

  function skillIdsOf(chapter) {
    var list = chapter && chapter.skills || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      if (typeof list[i] === 'string' && list[i]) out.push(list[i]);
    }
    return out;
  }

  /* One entry per (course, chapter, skill) leaf. A skill in several chapters is one leaf on each twig. */
  function placementsBySkill(shape, chaptersByCourse, limbById) {
    var bySkill = Object.create(null);
    var shoots = shape.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      var shoot = shoots[i];
      if (!limbById[shoot.limb]) continue;
      var chapters = (chaptersByCourse && chaptersByCourse[shoot.course]) || [];
      for (var c = 0; c < chapters.length; c++) {
        var chapter = chapters[c];
        var chapterId = chapter.id || ('chapter-' + c);
        var skills = skillIdsOf(chapter);
        for (var s = 0; s < skills.length; s++) {
          var skillId = skills[s];
          var list = bySkill[skillId];
          if (!list) bySkill[skillId] = list = [];
          list.push({ course: shoot.course || '', chapter: chapterId, skill: skillId });
        }
      }
    }
    return bySkill;
  }

  function siblingsFor(bySkill, cursor, course, chapter, skill) {
    var key = course + '\0' + chapter + '\0' + skill;
    var selfIndex = cursor[key] || 0;
    cursor[key] = selfIndex + 1;
    var all = bySkill[skill] || [];
    var seen = 0;
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var place = all[i];
      if (place.course === course && place.chapter === chapter && place.skill === skill) {
        if (seen === selfIndex) {
          seen += 1;
          continue;
        }
        seen += 1;
      }
      out.push({ course: place.course, chapter: place.chapter, skill: place.skill });
    }
    out.sort(function (a, b) {
      if (a.course !== b.course) return a.course < b.course ? -1 : 1;
      if (a.chapter !== b.chapter) return a.chapter < b.chapter ? -1 : 1;
      if (a.skill !== b.skill) return a.skill < b.skill ? -1 : 1;
      return 0;
    });
    return out;
  }

  function leafMultiplier(shape) {
    var value = shape && shape.leaf_scale;
    if (typeof value !== 'number' || !isFinite(value)) return 1;
    if (value < LEAF_SCALE_MIN) return LEAF_SCALE_MIN;
    if (value > LEAF_SCALE_MAX) return LEAF_SCALE_MAX;
    return value;
  }

  function drawnLeafScale(shape) {
    return METRICS.leafScale * leafMultiplier(shape);
  }

  function leafRadiusOf(scale, state) {
    var s = Math.abs(scale);
    if (!isFinite(s)) s = METRICS.leafScale;
    var geom = stageGeometry(state || 'green');
    var ratio = s / METRICS.leafScale;
    if (!isFinite(ratio) || ratio <= 0) ratio = 1;
    if (geom.legacyRadius) {
      return Math.hypot(SYMBOL_BOX.width, SYMBOL_BOX.height) * 0.5 * s + 2.7 * ratio;
    }
    /* The petiole base is the origin, not the center of the drawn box. */
    var box = geom.bounds;
    var reach = Math.max(
      Math.hypot(box.x, box.y),
      Math.hypot(box.x + box.w, box.y),
      Math.hypot(box.x, box.y + box.h),
      Math.hypot(box.x + box.w, box.y + box.h)
    );
    var glow = geom.glow ? 2.7 * ratio : 0;
    return reach * s + glow + 3 * s;
  }

  var STYLE_KEYS = [
    'tree_size',
    'trunk_width',
    'trunk_height',
    'limb_thickness',
    'shoot_thickness',
    'twig_thickness',
    'twig_length',
    'leaf_spacing',
    'twig_spacing'
  ];

  var STYLE_DEFAULTS = {
    tree_size: 1,
    trunk_width: 1,
    trunk_height: 1,
    limb_thickness: 1,
    shoot_thickness: 1,
    twig_thickness: 1,
    twig_length: 1.25,
    leaf_spacing: 1,
    twig_spacing: 1
  };

  var STYLE_LIMITS = {
    tree_size: [0.1, 2.5],
    trunk_width: [0.25, 2.5],
    trunk_height: [0.25, 2.5],
    limb_thickness: [0.25, 2.5],
    shoot_thickness: [0.25, 2.5],
    twig_thickness: [0.25, 2.5],
    twig_length: [0.5, 2.5],
    leaf_spacing: [0.25, 3],
    twig_spacing: [0, 2]
  };

  /* Seed trunk base is 2 * 96 drawing units. That width is 30 cm at tree size 1. */
  var CM_PER_UNIT = 30 / 192;

  function resolveStyle(shape) {
    var raw = shape && shape.style;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    var out = {};
    for (var i = 0; i < STYLE_KEYS.length; i++) {
      var key = STYLE_KEYS[i];
      var value = raw[key];
      var lim = STYLE_LIMITS[key];
      if (typeof value !== 'number' || !isFinite(value)) value = STYLE_DEFAULTS[key];
      if (value < lim[0]) value = lim[0];
      if (value > lim[1]) value = lim[1];
      out[key] = value;
    }
    return out;
  }

  function visualTrunk(trunk, style) {
    var resolved = style && typeof style.tree_size === 'number' ? style : resolveStyle({ style: style });
    return {
      height: trunk.height * resolved.tree_size * resolved.trunk_height,
      base_half_width: trunk.base_half_width * resolved.tree_size * resolved.trunk_width,
      top_half_width: trunk.top_half_width * resolved.tree_size * resolved.trunk_width,
      xScale: resolved.tree_size * resolved.trunk_width,
      yScale: resolved.tree_size * resolved.trunk_height
    };
  }

  /**
   * World y of the grass line, positive downward.
   * Buttress corners sit at 10 * yScale and the base center dips to
   * 34 * yScale. The line is a little above the corners so both flanks
   * are in the grass, not in the sky. `trunk` is a visual trunk (`yScale`).
   * Returns that world y.
   */
  function trunkHorizonY(trunk) {
    var ys = trunk && trunk.yScale > 0 ? trunk.yScale : 1;
    return 7 * ys;
  }

  function metricsOf(style) {
    var s = style.tree_size;
    var twig = style.twig_length;
    if (typeof twig !== 'number' || !isFinite(twig)) twig = STYLE_DEFAULTS.twig_length;
    return {
      leafBase: METRICS.leafBase * s,
      leafTip: METRICS.leafTip * s,
      leafGap: METRICS.leafGap * s,
      twigLength: METRICS.twigLength * s * twig,
      clusterCap: 10 * s
    };
  }

  /* Nominal drawn length, in world units, for one proportions control. */
  function controlUnits(key, style, trunk) {
    var resolved = style && typeof style.tree_size === 'number' ? style : resolveStyle({ style: style });
    var size = resolved.tree_size;
    var base = trunk && trunk.base_half_width > 0 ? trunk.base_half_width : 96;
    var height = trunk && trunk.height > 0 ? trunk.height : 820;
    if (key === 'tree_size' || key === 'trunk_width') return base * 2 * size * resolved.trunk_width;
    if (key === 'trunk_height') return height * size * resolved.trunk_height;
    if (key === 'limb_thickness') return 28 * size * resolved.limb_thickness;
    if (key === 'shoot_thickness') return shootRibbonWidth(0) * size * resolved.shoot_thickness;
    if (key === 'twig_thickness') return twigRibbonWidth(0) * size * resolved.twig_thickness;
    if (key === 'twig_length') return METRICS.twigLength * size * resolved.twig_length;
    if (key === 'leaf_spacing') {
      var twigLen = METRICS.twigLength * size * resolved.twig_length;
      var baseCluster = Math.min(twigLen * 0.4, 10 * size);
      return Math.min(twigLen * 0.92, baseCluster * resolved.leaf_spacing);
    }
    return 0;
  }

  /* Mean center-to-center gap from the same placement as the drawn twigs. */
  function twigGapUnits(style, shootLen, count) {
    var dists = twigDistances(count, shootLen, style);
    if (!dists || dists.length < 2) return 0;
    var sum = 0;
    for (var i = 1; i < dists.length; i++) sum += dists[i] - dists[i - 1];
    return sum / (dists.length - 1);
  }

  function leafUnits(leafScale) {
    var ink = LEAF_INK_HEIGHT > 0 ? LEAF_INK_HEIGHT : 1;
    return ink * METRICS.leafScale * leafMultiplier({ leaf_scale: leafScale });
  }

  /* Vertical span of the drawn fan, sampled along the blade curves. */
  function inkHeight(d) {
    var tokens = d.match(/[MLCZ]|-?\d*\.?\d+/g);
    var i = 0;
    var y = 0;
    var minY = Infinity;
    var maxY = -Infinity;
    function add(py) {
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    while (tokens && i < tokens.length) {
      var cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') continue;
      if (cmd === 'M' || cmd === 'L') {
        i += 1;
        y = +tokens[i++];
        add(y);
        continue;
      }
      if (cmd === 'C') {
        var y1 = +tokens[i + 1];
        var y2 = +tokens[i + 3];
        var y3 = +tokens[i + 5];
        i += 6;
        for (var s = 0; s <= 16; s++) {
          var u = s / 16;
          var v = 1 - u;
          add(v * v * v * y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3);
        }
        y = y3;
      }
    }
    var height = maxY - minY;
    return isFinite(height) && height > 0 ? height : 0;
  }

  function formatCentimeters(units) {
    var cm = units * CM_PER_UNIT;
    if (!isFinite(cm) || cm < 0) cm = 0;
    var rounded = Math.round(cm * 100) / 100;
    if (rounded >= 10 && Math.abs(rounded - Math.round(rounded)) < 0.001) return Math.round(rounded) + ' cm';
    if (rounded >= 10) return (Math.round(rounded * 10) / 10).toFixed(1) + ' cm';
    return rounded.toFixed(2) + ' cm';
  }

  function limbWidthFn(style) {
    var scale = style.tree_size * style.limb_thickness;
    return function (t) { return (28 * (1 - t) + 8 * t) * scale; };
  }

  function shootWidthFn(style) {
    var scale = style.tree_size * style.shoot_thickness;
    return function (t) { return shootRibbonWidth(t) * scale; };
  }

  function twigWidthFn(style) {
    var scale = style.tree_size * style.twig_thickness;
    return function (t) { return twigRibbonWidth(t) * scale; };
  }

  /* Distances from the shoot base. spacing 1 is the historical gap, then clamped onto the shoot. */
  function twigDistances(count, shootLen, style) {
    var m = metricsOf(style);
    var gap = m.leafGap;
    var need = count <= 0 ? m.leafBase : m.leafBase + m.leafTip + Math.max(count - 1, 0) * m.leafGap;
    if (count > 1 && shootLen + 0.5 * style.tree_size < need) {
      gap = Math.max(shootLen - m.leafBase - m.leafTip, m.leafGap) / (count - 1);
    }
    var classic = [];
    for (var i = 0; i < count; i++) classic.push(m.leafBase + i * gap);
    var spacing = style.twig_spacing;
    var raw = classic;
    if (count > 0 && spacing !== 1) {
      raw = [];
      if (spacing < 1) {
        var tightStart = Math.min(m.leafBase * 0.35, shootLen);
        var tightSpan = Math.min(m.leafGap * 0.35, shootLen * 0.12);
        var tightGap = count > 1 ? tightSpan / (count - 1) : 0;
        for (var t = 0; t < count; t++) {
          var tight = tightStart + t * tightGap;
          raw.push(tight + (classic[t] - tight) * spacing);
        }
      } else {
        var inset = Math.min(m.leafBase * 0.2, shootLen * 0.08);
        var end = Math.max(shootLen - inset, inset);
        var fullGap = count > 1 ? (end - inset) / (count - 1) : 0;
        var span = STYLE_LIMITS.twig_spacing[1] - 1;
        var u = span ? (spacing - 1) / span : 1;
        if (u < 0) u = 0;
        if (u > 1) u = 1;
        for (var f = 0; f < count; f++) {
          var full = count === 1 ? Math.min(Math.max(m.leafBase, inset), shootLen) : inset + f * fullGap;
          raw.push(classic[f] + (full - classic[f]) * u);
        }
      }
    }
    var out = [];
    for (var k = 0; k < raw.length; k++) {
      var d = raw[k];
      if (d < 0) d = 0;
      if (d > shootLen) d = shootLen;
      out.push(d);
    }
    return out;
  }

  /* Text grows away from the trunk, from a point just outside the local leaves. */
  function labelOutward(x, dirX) {
    var side = Math.abs(x) >= 24 ? x : dirX;
    return side < 0 ? { x: -1, y: 0 } : { x: 1, y: 0 };
  }

  /* Clear the full fan, not the bud drawn for the current stage. The label's
     screen size stays put while zoom grows the leaves, so a bud-sized gap
     overlaps the fan once the zoom pad shrinks. */
  function leafReach(leaf) {
    var reach = leaf && leaf.clearRadius;
    if (!(reach >= 0)) reach = leaf ? leaf.radius : 0;
    return reach;
  }

  function savedPoint(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (typeof raw.x !== 'number' || typeof raw.y !== 'number') return null;
    if (!isFinite(raw.x) || !isFinite(raw.y)) return null;
    return { x: raw.x, y: raw.y };
  }

  function placedLabel(saved, auto) {
    if (!saved) return auto;
    return {
      x: saved.x,
      y: saved.y,
      ox: auto.ox,
      oy: auto.oy,
      anchor: auto.anchor,
      pinned: true
    };
  }

  function labelClearPoint(origin, outward, leaves) {
    var best = origin.x * outward.x + origin.y * outward.y;
    for (var i = 0; i < leaves.length; i++) {
      var leaf = leaves[i];
      var proj = leaf.x * outward.x + leaf.y * outward.y + leafReach(leaf) + 10;
      if (proj > best) best = proj;
    }
    var base = origin.x * outward.x + origin.y * outward.y;
    var dist = best - base;
    if (dist < 8) dist = 8;
    return {
      x: origin.x + outward.x * dist,
      y: origin.y + outward.y * dist,
      ox: outward.x,
      oy: outward.y,
      anchor: outward.x < 0 ? 'end' : 'start'
    };
  }

  function includeLabel(bounds, clear, chars) {
    var room = 48 + chars * 11;
    include(bounds, clear.x, clear.y);
    include(bounds, clear.x + clear.ox * room, clear.y - 20);
    include(bounds, clear.x + clear.ox * room, clear.y + 16);
  }

  /**
   * One interactive leaf for start-here at the trunk base.
   * The shoot has no wood and no course label. Coordinates come from the
   * laid-out trunk, not from tree-shape.json. `trunk` is a visual trunk.
   */
  function startHereShoot(trunk, leafScale, options, style) {
    var horizon = trunkHorizonY(trunk);
    var host = { id: 'start-here' };
    var state = leafState(options, host, 0);
    var radius = leafRadiusOf(leafScale, state);
    var y = horizon + Math.max(10, radius * 0.2);
    var leaf = {
      x: 0,
      y: y,
      rot: 0,
      scale: leafScale,
      radius: radius,
      clearRadius: leafRadiusOf(leafScale, 'green'),
      outward: { x: 0, y: -1 },
      title: 'start-here',
      skillId: 'start-here',
      chapterId: 'start-here',
      index: 0,
      jitter: 0,
      siblings: [],
      key: 'start-here::start-here::start-here::0',
      savedLabel: null
    };
    var twig = {
      id: 'start-here::start-here',
      chapterId: 'start-here',
      title: 'Start here!',
      base: { x: 0, y: y },
      tip: { x: 0, y: y },
      dir: { x: 0, y: -1 },
      length: 0,
      angle: -90,
      jitterAngle: 0,
      jitterLength: 1,
      samples: [
        { x: 0, y: y, t: 0 },
        { x: 0, y: y, t: 1 }
      ],
      leaves: [leaf],
      savedLabel: null,
      widthAt: twigWidthFn(style)
    };
    return {
      id: 'start-here',
      limb: '',
      course: '',
      t: 0,
      angle: 0,
      length: 0,
      base: { x: 0, y: y },
      tip: { x: 0, y: y },
      dir: { x: 0, y: -1 },
      samples: [
        { x: 0, y: y, t: 0 },
        { x: 0, y: y, t: 1 }
      ],
      twigs: [twig],
      leaves: [leaf],
      short: false,
      chapterCount: 0,
      widthAt: shootWidthFn(style),
      flagWidth: 16 * style.tree_size,
      flagStroke: 5 * style.tree_size,
      flagWidthAt: function () { return 0; },
      labelReach: 16 * style.tree_size,
      shortReach: 22 * style.tree_size,
      savedLabel: null,
      startHere: true
    };
  }

  function layout(shape, chaptersByCourse, options) {
    var style = resolveStyle(shape);
    var trunk = visualTrunk(shape.trunk, style);
    var metrics = metricsOf(style);
    var bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var flare = trunk.base_half_width * 2.05;
    var ys = trunk.yScale || 1;
    var cap = Math.max(16 * style.tree_size, 10 * ys);
    var root = Math.max(trunk.base_half_width * 0.55, 42 * ys);
    include(bounds, -flare, root);
    include(bounds, flare, -trunk.height - cap);
    var leafScale = drawnLeafScale(shape);
    var limbWidth = limbWidthFn(style);
    var shootWidth = shootWidthFn(style);
    var twigWidth = twigWidthFn(style);

    var limbs = shape.limbs.map(function (limb) {
      var drawn = {
        base_t: limb.base_t,
        side: limb.side,
        angle: limb.angle,
        length: limb.length * style.tree_size,
        bend: limb.bend * style.tree_size
      };
      var curve = limbCurve(drawn, trunk);
      var samples = sampleCurve(curve);
      samples.forEach(function (p) { include(bounds, p.x, p.y); });
      return {
        id: limb.id,
        discipline: limb.discipline,
        side: limb.side,
        curve: curve,
        samples: samples,
        base: curve.s,
        tip: curve.e,
        mid: pointOnCurve(curve, 0.5),
        widthAt: limbWidth,
        savedLabel: savedPoint(limb.label)
      };
    });
    var limbById = {};
    limbs.forEach(function (limb) { limbById[limb.id] = limb; });
    var bySkill = placementsBySkill(shape, chaptersByCourse, limbById);
    var siblingCursor = Object.create(null);

    var shoots = [];
    shape.shoots.forEach(function (shoot) {
      var limb = limbById[shoot.limb];
      if (!limb) return;
      var origin = pointOnCurve(limb.curve, shoot.t);
      var tangent = tangentOnCurve(limb.curve, shoot.t);
      var rad = Math.atan2(tangent.y, tangent.x) + shoot.angle * Math.PI / 180;
      var dir = { x: Math.cos(rad), y: Math.sin(rad) };
      var visualLen = shoot.length * style.tree_size;
      var tip = { x: origin.x + dir.x * visualLen, y: origin.y + dir.y * visualLen };
      var samples = [];
      var steps = 8;
      for (var i = 0; i <= steps; i++) {
        var u = i / steps;
        samples.push({
          x: origin.x + dir.x * visualLen * u,
          y: origin.y + dir.y * visualLen * u,
          t: u
        });
      }
      var chapters = (chaptersByCourse && chaptersByCourse[shoot.course]) || [];
      var need = requiredLength(chapters.length) * style.tree_size;
      var short = visualLen + 0.5 * style.tree_size < need;
      var dists = twigDistances(chapters.length, visualLen, style);
      var sideN = norm(-dir.y, dir.x);
      var leafIndex = 0;
      var flat = [];
      var twigs = chapters.map(function (chapter, index) {
        var dist = dists[index];
        var along = {
          x: origin.x + dir.x * dist,
          y: origin.y + dir.y * dist
        };
        var side = index % 2 === 0 ? 1 : -1;
        var ox = sideN.x * side + dir.x * 0.35;
        var oy = sideN.y * side + dir.y * 0.35;
        var outward = norm(ox, oy);
        var chapterId = chapter.id || ('chapter-' + index);
        var jitter = twigJitter(shoot.course, chapterId);
        var twigDir = rotateVec(outward, jitter.angle);
        var twigLen = metrics.twigLength * jitter.length;
        var twigTip = {
          x: along.x + twigDir.x * twigLen,
          y: along.y + twigDir.y * twigLen
        };
        var twigSamples = [
          { x: along.x, y: along.y, t: 0 },
          { x: twigTip.x, y: twigTip.y, t: 1 }
        ];
        var twigSide = norm(-twigDir.y, twigDir.x);
        var skills = skillIdsOf(chapter);
        var n = skills.length;
        var baseCluster = Math.min(twigLen * 0.4, metrics.clusterCap);
        var cluster = Math.min(twigLen * 0.92, baseCluster * style.leaf_spacing);
        var denom = Math.max(n - 1, 1);
        var leaves = skills.map(function (skillId, sIndex) {
          var alongT = n === 1 ? twigLen * 0.92 : (twigLen - cluster) + (sIndex / denom) * cluster;
          if (alongT < 0) alongT = 0;
          if (alongT > twigLen) alongT = twigLen;
          var px = along.x + twigDir.x * alongT;
          var py = along.y + twigDir.y * alongT;
          var leafJ = leafJitter(shoot.course, chapterId, skillId);
          var spread = (sIndex - (n - 1) / 2) * (42 / denom);
          var sideSign = sIndex % 2 === 0 ? 1 : -1;
          var raw = norm(
            twigDir.x + twigSide.x * sideSign * 0.85,
            twigDir.y + twigSide.y * sideSign * 0.85
          );
          var leafDir = rotateVec(raw, spread + leafJ.angle);
          var alpha = Math.atan2(leafDir.y, leafDir.x) * 180 / Math.PI;
          var leaf = {
            x: px,
            y: py,
            rot: alpha + 90,
            scale: leafScale,
            radius: leafRadiusOf(leafScale, leafState(options, shoot, leafIndex)),
            clearRadius: leafRadiusOf(leafScale, 'green'),
            outward: { x: leafDir.x, y: leafDir.y },
            title: skillId,
            skillId: skillId,
            chapterId: chapterId,
            index: leafIndex,
            jitter: leafJ.angle,
            siblings: siblingsFor(bySkill, siblingCursor, shoot.course || '', chapterId, skillId),
            key: shoot.id + '::' + chapterId + '::' + skillId + '::' + sIndex,
            savedLabel: savedPoint(chapter.skillLabels && chapter.skillLabels[skillId])
          };
          leafIndex += 1;
          flat.push(leaf);
          var reach = leaf.radius;
          include(bounds, px - reach, py - reach);
          include(bounds, px + reach, py + reach);
          return leaf;
        });
        include(bounds, along.x, along.y);
        include(bounds, twigTip.x, twigTip.y);
        return {
          id: shoot.id + '::' + chapterId,
          chapterId: chapterId,
          title: chapter.title || chapterId,
          base: along,
          tip: twigTip,
          dir: twigDir,
          length: twigLen,
          angle: Math.atan2(twigDir.y, twigDir.x) * 180 / Math.PI,
          jitterAngle: jitter.angle,
          jitterLength: jitter.length,
          samples: twigSamples,
          leaves: leaves,
          savedLabel: savedPoint(chapter.label),
          widthAt: twigWidth
        };
      });
      samples.forEach(function (p) { include(bounds, p.x, p.y); });
      include(bounds, tip.x, tip.y);
      shoots.push({
        id: shoot.id,
        limb: shoot.limb,
        course: shoot.course,
        t: shoot.t,
        angle: shoot.angle,
        length: visualLen,
        base: origin,
        tip: tip,
        dir: dir,
        samples: samples,
        twigs: twigs,
        leaves: flat,
        short: short,
        chapterCount: chapters.length,
        widthAt: shootWidth,
        flagWidth: 16 * style.tree_size,
        flagStroke: 5 * style.tree_size,
        flagWidthAt: (function (woodAt, pad, stroke) {
          return function (t) {
            var outer = woodAt(t) + stroke;
            return outer > pad ? outer : pad;
          };
        })(shootWidth, 16 * style.tree_size, 5 * style.tree_size),
        labelReach: 16 * style.tree_size,
        shortReach: 22 * style.tree_size,
        savedLabel: savedPoint(shoot.label)
      });
    });

    if (options && options.startHere) {
      var rootShoot = startHereShoot(trunk, leafScale, options, style);
      shoots.push(rootShoot);
      var rootLeaf = rootShoot.leaves[0];
      include(bounds, rootLeaf.x - rootLeaf.radius, rootLeaf.y - rootLeaf.radius);
      include(bounds, rootLeaf.x + rootLeaf.radius, rootLeaf.y + rootLeaf.radius);
    }

    var allLeaves = [];
    shoots.forEach(function (shoot) {
      (shoot.leaves || []).forEach(function (leaf) { allLeaves.push(leaf); });
    });
    function leavesOnLine(y) {
      var out = [];
      for (var i = 0; i < allLeaves.length; i++) {
        var leaf = allLeaves[i];
        if (Math.abs(leaf.y - y) < leafReach(leaf) + 72) out.push(leaf);
      }
      return out;
    }
    limbs.forEach(function (limb) {
      var dir = tangentOnCurve(limb.curve, 1);
      var limbAuto = labelClearPoint(limb.tip, labelOutward(limb.tip.x, dir.x), leavesOnLine(limb.tip.y));
      limb.labelClear = placedLabel(limb.savedLabel, limbAuto);
      includeLabel(bounds, limb.labelClear, (limb.discipline || limb.id).length);
    });
    function labelBox(clear, chars) {
      var span = 24 + chars * 16;
      var x0 = clear.ox < 0 ? clear.x - span : clear.x;
      var x1 = clear.ox < 0 ? clear.x : clear.x + span;
      return { x0: x0, x1: x1, y0: clear.y - 20, y1: clear.y + 16 };
    }
    function boxesHit(a, b) {
      return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    }
    var placed = limbs.map(function (limb) {
      return labelBox(limb.labelClear, (limb.discipline || limb.id).length);
    });
    shoots.forEach(function (shoot) {
      var chars = String(shoot.course || '').length + 2;
      var origin = { x: shoot.tip.x, y: shoot.tip.y };
      var outward = labelOutward(shoot.tip.x, shoot.dir.x);
      var clear = labelClearPoint(origin, outward, leavesOnLine(origin.y));
      var guard = 0;
      while (guard < 8 && placed.some(function (box) { return boxesHit(box, labelBox(clear, chars)); })) {
        origin = { x: shoot.tip.x, y: origin.y - 44 };
        clear = labelClearPoint(origin, outward, leavesOnLine(origin.y));
        guard += 1;
      }
      shoot.labelClear = placedLabel(shoot.savedLabel, clear);
      placed.push(labelBox(shoot.labelClear, chars));
      includeLabel(bounds, shoot.labelClear, chars);
    });

    if (!isFinite(bounds.minX)) {
      bounds = { minX: -200 * style.tree_size, minY: -trunk.height, maxX: 200 * style.tree_size, maxY: 40 * style.tree_size };
    }
    var laid = { trunk: trunk, limbs: limbs, shoots: shoots, bounds: bounds, style: style };
    if (root.GinkgoScale && typeof root.GinkgoScale.buildIndex === 'function') {
      laid.leafIndex = root.GinkgoScale.buildIndex(laid);
    }
    return laid;
  }

  /* Symbol space. The petiole base is the origin, and the fan grows toward -Y.
     leafTransform rotates about that base, then places it on the twig. */
  var PETIOLE_BASE = { x: 0, y: 0 };
  var SYMBOL_BOX = { x: -64, y: -66, width: 128, height: 76 };
  /* Mean of the blade path. Symbol -Y is the outward axis once the leaf is placed. */
  var FAN_CENTROID = { x: 0, y: -41.08 };

  var BLADE = "M 0 -16 C -17.4 -18, -35.9 -32.1, -49.8 -19.7 L -51.3 -21.9 L -52.4 -24.2 L -52.7 -26.4 L -52.1 -28.5 L -50.7 -30.4 L -48.5 -32.0 L -46.0 -33.3 L -43.4 -34.4 L -41.0 -35.5 L -39.2 -36.7 L -37.9 -38.2 L -37.2 -40.0 L -36.9 -42.2 L -36.7 -44.6 L -36.5 -47.2 L -35.8 -49.6 L -34.6 -51.6 L -32.7 -53.1 L -30.4 -54.0 L -27.6 -54.2 L -24.7 -54.0 L -21.8 -53.5 L -19.1 -53.1 L -16.7 -52.9 L -14.5 -53.2 L -12.5 -53.7 L -10.4 -54.1 L -8.2 -53.5 L -5.8 -51.5 L -3.5 -48.2 L -1.6 -45.0 L 0.0 -43.7 L 1.6 -45.0 L 3.5 -48.2 L 5.8 -51.5 L 8.2 -53.5 L 10.4 -54.1 L 12.5 -53.7 L 14.5 -53.2 L 16.7 -52.9 L 19.1 -53.1 L 21.8 -53.5 L 24.7 -54.0 L 27.6 -54.2 L 30.4 -54.0 L 32.7 -53.1 L 34.6 -51.6 L 35.8 -49.6 L 36.5 -47.2 L 36.7 -44.6 L 36.9 -42.2 L 37.2 -40.0 L 37.9 -38.2 L 39.2 -36.7 L 41.0 -35.5 L 43.4 -34.4 L 46.0 -33.3 L 48.5 -32.0 L 50.7 -30.4 L 52.1 -28.5 L 52.7 -26.4 L 52.4 -24.2 L 51.3 -21.9 L 49.8 -19.7 C 35.9 -32.1, 17.4 -18, 0 -16 Z";

  /* Dichotomous veins from the petiole junction. No midrib, so the fan does not read as a feather. */
  var VEINS = "M -0.6 -16.9 L -11.5 -32.1 M -11.9 -29.8 L -23.9 -43.6 M -8.9 -31.4 L -16.9 -45.3 M -0.4 -17.0 L -6.9 -34.0 M -8.0 -31.8 L -15.9 -47.5 M -4.6 -32.7 L -8.7 -47.8 M -0.1 -17.0 L -2.6 -34.8 M -4.2 -32.8 L -8.3 -49.6 M -0.6 -33.2 L -1.1 -48.7 M 0.1 -17.0 L 2.6 -34.8 M 0.6 -33.2 L 1.2 -50.4 M 4.2 -32.8 L 7.9 -48.0 M 0.4 -17.0 L 6.9 -34.0 M 4.6 -32.7 L 9.1 -49.5 M 8.0 -31.8 L 15.1 -46.0 M 0.6 -16.9 L 11.5 -32.1 M 8.9 -31.4 L 17.8 -46.8 M 11.9 -29.8 L 22.7 -42.2";

  var PETIOLE = 'M 0 0 C 0.7 -6, -0.5 -12, 0 -18';

  /* Cheap two-lobe fan for leaves that are only a few pixels on screen. No veins. */
  var LEAF_INK_HEIGHT = inkHeight(BLADE);
  var SIMPLE_BLADE = 'M 0 -14 C -16 -18 -30 -34 -22 -46 C -12 -42 -6 -36 0 -32 C 6 -36 12 -42 22 -46 C 30 -34 16 -18 0 -14 Z';
  var SIMPLE_PETIOLE = 'M 0 0 C 0.5 -6 -0.4 -11 0 -16';

  /* Coming soon: a closed brown winter bud. Pointed and narrow, so it does not
     read as the round green bud. Same origin, and it stays inside the symbol box. */
  var BUD_PETIOLE = 'M 0 0 C 0.4 -5 -0.3 -9 0 -13';
  var BUD_BODY = 'M 0 -11 C -5.5 -20 -10 -34 -7 -48 C -5 -58 -2 -63 0 -64 C 2 -63 5 -58 7 -48 C 10 -34 5.5 -20 0 -11 Z';
  var BUD_SCALES = 'M -6 -24 L 0 -30 L 6 -24 M -4.6 -38 L 0 -46 L 4.6 -38 M -3 -50 L 0 -58 L 3 -50';

  /* Unpracticed and not-ready: a closed green bud, rounder and fatter than winter. */
  var CLOSED_PETIOLE = 'M 0 0 C 0.45 -4 -0.35 -8 0 -12';
  var CLOSED_BODY = 'M 0 -14 C -9 -16 -12 -24 -9 -30 C -6 -34 -3 -36 0 -36 C 3 -36 6 -34 9 -30 C 12 -24 9 -16 0 -14 Z M 0 -28 C -11 -30 -14 -38 -11 -44 C -8 -49 -4 -51 0 -51 C 4 -51 8 -49 11 -44 C 14 -38 11 -30 0 -28 Z M 0 -42 C -7 -44 -9 -50 -6 -55 C -4 -58 -2 -59 0 -59 C 2 -58 4 -58 6 -55 C 9 -50 7 -44 0 -42 Z';
  var CLOSED_SCALES = 'M -5 -22 C -2 -20 2 -20 5 -22 M -6 -34 C -2 -32 2 -32 6 -34 M -4 -46 C -1 -44 1 -44 4 -46';

  /* Practiced: spur-bud scales peeling back, with two leaf tips coming out. */
  var BURST_PETIOLE = 'M 0 0 C 0.5 -5 -0.4 -9 0 -13';
  var BURST_SCALES = 'M -1 -12 C -10 -16 -18 -30 -15 -44 C -11 -34 -5 -22 -1 -16 Z M 1 -12 C 10 -16 18 -30 15 -44 C 11 -34 5 -22 1 -16 Z';
  var BURST_TIPS = 'M -1.5 -28 C -12 -33 -16 -46 -8 -52 C -4 -44 -2 -38 -1 -32 Z M 1.5 -28 C 12 -33 16 -46 8 -52 C 4 -44 2 -38 1 -32 Z';

  /* Level 1: a half-opened fan. Narrower than the full blade, notch still visible. */
  var HALF_PETIOLE = 'M 0 0 C 0.4 -6 -0.3 -11 0 -16';
  var HALF_BLADE = 'M 0 -16 C -9 -18 -22 -30 -26 -22 C -29 -32 -22 -42 -14 -46 C -8 -39 -4 -35 0 -33 C 4 -35 8 -39 14 -46 C 22 -42 29 -32 26 -22 C 22 -30 9 -18 0 -16 Z';
  var HALF_VEINS = 'M 0 -17 L -7 -34 M 0 -17 L 0 -32 M 0 -17 L 7 -34 M -5 -24 L -11 -40 M 5 -24 L 11 -40';

  var SPARKLES = [[-16, -44], [18, -42], [1, -32], [7, -54]];
  var SPARKLE_R = 1.5;

  var pathCache = null;
  var spriteCache = Object.create(null);
  var STAGE_LIST = ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'];

  /* One lookup for every drawn stage. Phase 1 passes a skill state in; gold, green,
     and pending stay as the editor's older names for the same shapes. */
  function stageGeometry(state) {
    if (!stageGeometry.table) {
      stageGeometry.table = {
        unpracticed: {
          key: 'unpracticed',
          art: 'closed',
          symbol: '#ginkgo-closed',
          hit: 'closed',
          kind: 'bud',
          floatSparkle: false,
          staticSparkle: false,
          glow: false,
          legacyRadius: false,
          bounds: { x: -14, y: -59, w: 28, h: 59 }
        },
        ready: {
          key: 'ready',
          art: 'closed',
          symbol: '#ginkgo-closed',
          hit: 'closed',
          kind: 'bud',
          floatSparkle: true,
          staticSparkle: false,
          glow: false,
          legacyRadius: false,
          bounds: { x: -14, y: -59, w: 28, h: 59 }
        },
        practiced: {
          key: 'practiced',
          art: 'burst',
          symbol: '#ginkgo-burst',
          hit: 'burst',
          kind: 'burst',
          floatSparkle: false,
          staticSparkle: false,
          glow: false,
          legacyRadius: false,
          bounds: { x: -18, y: -52, w: 36, h: 52 }
        },
        level1: {
          key: 'level1',
          art: 'half',
          symbol: '#ginkgo-half',
          hit: 'half',
          kind: 'half',
          fill: '#5eae52',
          floatSparkle: false,
          staticSparkle: false,
          glow: false,
          legacyRadius: false,
          bounds: { x: -29, y: -46, w: 58, h: 46 }
        },
        level2: {
          key: 'level2',
          art: 'fan',
          symbol: '#ginkgo-filled',
          simple: '#ginkgo-simple',
          hit: 'blade',
          simpleHit: 'simple',
          kind: 'fan',
          fill: '#2f9a45',
          floatSparkle: false,
          staticSparkle: false,
          glow: false,
          legacyRadius: true,
          bounds: { x: -53, y: -54, w: 106, h: 54 }
        },
        mastered: {
          key: 'mastered',
          art: 'fan',
          symbol: '#ginkgo-filled',
          simple: '#ginkgo-simple',
          hit: 'blade',
          simpleHit: 'simple',
          kind: 'fan',
          fill: '#f0c14b',
          floatSparkle: false,
          staticSparkle: true,
          glow: true,
          legacyRadius: true,
          bounds: { x: -53, y: -54, w: 106, h: 54 }
        },
        soon: {
          key: 'soon',
          art: 'winter',
          symbol: '#ginkgo-bud',
          hit: 'bud',
          kind: 'bud',
          floatSparkle: false,
          staticSparkle: false,
          glow: false,
          legacyRadius: false,
          bounds: { x: -10, y: -64, w: 20, h: 64 }
        }
      };
    }
    var key = state;
    if (key === 'not-ready' || key === 'notready') key = 'unpracticed';
    else if (key === 'level-1') key = 'level1';
    else if (key === 'green' || key === 'level-2') key = 'level2';
    else if (key === 'gold') key = 'mastered';
    else if (key === 'pending' || key === 'coming' || key === 'coming-soon') key = 'soon';
    return stageGeometry.table[key] || stageGeometry.table.level2;
  }

  function demoStage(skillId) {
    return STAGE_LIST[hashString(String(skillId)) % STAGE_LIST.length];
  }

  function deviceRatio() {
    var dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
    if (!isFinite(dpr) || dpr <= 0) return 1;
    return dpr;
  }

  function scaleBucket(scale, dpr, treeSize) {
    var px = Math.abs(scale) * (dpr || 1) * (treeSize || 1);
    if (!isFinite(px) || px <= 0) px = METRICS.leafScale;
    var bucket = Math.round(Math.log(px / METRICS.leafScale) / Math.log(1.5));
    if (bucket < -8) bucket = -8;
    if (bucket > 24) bucket = 24;
    return bucket;
  }

  function treeSizeOf(svg) {
    var n = parseFloat(svg && svg.getAttribute('data-tree-size'));
    return isFinite(n) && n > 0 ? n : 1;
  }

  function leafPaths() {
    if (pathCache) return pathCache;
    var Ctor = typeof Path2D === 'function' ? Path2D : function PathStub(d) { this.d = d; };
    pathCache = {
      blade: new Ctor(BLADE),
      veins: new Ctor(VEINS),
      petiole: new Ctor(PETIOLE),
      simple: new Ctor(SIMPLE_BLADE),
      simplePetiole: new Ctor(SIMPLE_PETIOLE),
      bud: new Ctor(BUD_BODY),
      budScales: new Ctor(BUD_SCALES),
      budPetiole: new Ctor(BUD_PETIOLE),
      closed: new Ctor(CLOSED_BODY),
      closedPetiole: new Ctor(CLOSED_PETIOLE),
      burst: new Ctor(BURST_SCALES + ' ' + BURST_TIPS),
      half: new Ctor(HALF_BLADE),
      glow: new Ctor(BLADE)
    };
    return pathCache;
  }

  function leafSymbols() {
    var compiled = leafPaths();
    if (!compiled.blade || !compiled.bud || !compiled.glow || !compiled.simple || !compiled.closed || !compiled.burst || !compiled.half) {
      throw new Error('leaf paths');
    }
    var filled = svgEl('symbol', { id: 'ginkgo-filled', viewBox: symbolViewBox() });
    filled.appendChild(svgEl('path', { class: 'blade', d: BLADE }));
    filled.appendChild(svgEl('path', {
      class: 'veins',
      d: VEINS,
      fill: 'none',
      stroke: '#5a3d14',
      'stroke-opacity': '0.4',
      'stroke-width': '6',
      'stroke-linecap': 'round'
    }));
    filled.appendChild(svgEl('path', {
      class: 'petiole',
      d: PETIOLE,
      fill: 'none',
      stroke: '#4a3018',
      'stroke-width': '3.2',
      'stroke-linecap': 'round'
    }));

    var simple = svgEl('symbol', { id: 'ginkgo-simple', viewBox: symbolViewBox() });
    simple.appendChild(svgEl('path', { class: 'blade', d: SIMPLE_BLADE }));
    simple.appendChild(svgEl('path', {
      class: 'petiole',
      d: SIMPLE_PETIOLE,
      fill: 'none',
      stroke: '#4a3018',
      'stroke-width': '3.2',
      'stroke-linecap': 'round'
    }));

    var bud = svgEl('symbol', { id: 'ginkgo-bud', viewBox: symbolViewBox() });
    bud.appendChild(svgEl('path', {
      class: 'bud',
      d: BUD_BODY,
      fill: '#8a5a32',
      stroke: '#4a2c16',
      'stroke-width': '2.2',
      'stroke-linejoin': 'round'
    }));
    bud.appendChild(svgEl('path', {
      class: 'bud-scale',
      d: BUD_SCALES,
      fill: 'none',
      stroke: '#e4c39a',
      'stroke-width': '1.7',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }));
    bud.appendChild(svgEl('path', {
      class: 'petiole',
      d: BUD_PETIOLE,
      fill: 'none',
      stroke: '#6b4a2a',
      'stroke-width': '3',
      'stroke-linecap': 'round'
    }));

    var closed = svgEl('symbol', { id: 'ginkgo-closed', viewBox: symbolViewBox() });
    closed.appendChild(svgEl('path', {
      class: 'bud',
      d: CLOSED_BODY,
      fill: '#3f8f46',
      stroke: '#1e5a28',
      'stroke-width': '2.2',
      'stroke-linejoin': 'round'
    }));
    closed.appendChild(svgEl('path', {
      class: 'bud-scale',
      d: CLOSED_SCALES,
      fill: 'none',
      stroke: '#d7f5c8',
      'stroke-width': '1.5',
      'stroke-linecap': 'round'
    }));
    closed.appendChild(svgEl('path', {
      class: 'petiole',
      d: CLOSED_PETIOLE,
      fill: 'none',
      stroke: '#2f6b32',
      'stroke-width': '3',
      'stroke-linecap': 'round'
    }));

    var burst = svgEl('symbol', { id: 'ginkgo-burst', viewBox: symbolViewBox() });
    burst.appendChild(svgEl('path', {
      class: 'bud-scale',
      d: BURST_SCALES,
      fill: '#6ea85a',
      stroke: '#2f6a32',
      'stroke-width': '1.6',
      'stroke-linejoin': 'round'
    }));
    burst.appendChild(svgEl('path', {
      class: 'leaf-tip',
      d: BURST_TIPS,
      fill: '#b6e38a',
      stroke: '#3d8a40',
      'stroke-width': '1.3',
      'stroke-linejoin': 'round'
    }));
    burst.appendChild(svgEl('path', {
      class: 'petiole',
      d: BURST_PETIOLE,
      fill: 'none',
      stroke: '#3d6b34',
      'stroke-width': '3',
      'stroke-linecap': 'round'
    }));

    var half = svgEl('symbol', { id: 'ginkgo-half', viewBox: symbolViewBox() });
    half.appendChild(svgEl('path', { class: 'blade', d: HALF_BLADE }));
    half.appendChild(svgEl('path', {
      class: 'veins',
      d: HALF_VEINS,
      fill: 'none',
      stroke: '#2d5a24',
      'stroke-opacity': '0.45',
      'stroke-width': '2.4',
      'stroke-linecap': 'round'
    }));
    half.appendChild(svgEl('path', {
      class: 'petiole',
      d: HALF_PETIOLE,
      fill: 'none',
      stroke: '#4a3018',
      'stroke-width': '3.2',
      'stroke-linecap': 'round'
    }));
    return [filled, simple, bud, closed, burst, half];
  }

  function ensureDefs(svg) {
    var defs = svg.querySelector('defs');
    if (!defs) {
      defs = svgEl('defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    leafPaths();
    if (!svg.querySelector('#ginkgo-filled') || !svg.querySelector('#ginkgo-simple') || !svg.querySelector('#ginkgo-bud') || !svg.querySelector('#ginkgo-closed') || !svg.querySelector('#ginkgo-burst') || !svg.querySelector('#ginkgo-half')) {
      leafSymbols().forEach(function (node) {
        if (!svg.querySelector('#' + node.id)) defs.appendChild(node);
      });
    }
    if (!svg.querySelector('#gold-glow')) {
      var glow = svgEl('filter', {
        id: 'gold-glow',
        x: '-40%',
        y: '-40%',
        width: '180%',
        height: '180%'
      });
      glow.appendChild(svgEl('feGaussianBlur', { stdDeviation: '0.9', result: 'blur' }));
      var merge = svgEl('feMerge');
      merge.appendChild(svgEl('feMergeNode', { in: 'blur' }));
      merge.appendChild(svgEl('feMergeNode', { in: 'SourceGraphic' }));
      glow.appendChild(merge);
      defs.appendChild(glow);
    }
    return defs;
  }

  function woodGradient(defs, id, top, mid, bot) {
    var old = defs.querySelector('#' + id);
    if (old) old.remove();
    var grad = svgEl('linearGradient', { id: id, x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(svgEl('stop', { offset: '0', 'stop-color': top }));
    grad.appendChild(svgEl('stop', { offset: '0.55', 'stop-color': mid }));
    grad.appendChild(svgEl('stop', { offset: '1', 'stop-color': bot }));
    defs.appendChild(grad);
  }

  /* One vertical color field so the trunk, joints, and limbs share a height. */
  function alignWood(defs, trunk) {
    if (!trunk) return;
    var top = -trunk.height - Math.max(trunk.top_half_width || 16, 12) * 2.6;
    ['wood-deep', 'wood-mid', 'wood-front'].forEach(function (id) {
      var grad = defs.querySelector('#' + id);
      if (!grad) return;
      grad.setAttribute('gradientUnits', 'userSpaceOnUse');
      grad.setAttribute('x1', '0');
      grad.setAttribute('x2', '0');
      grad.setAttribute('y1', String(top));
      grad.setAttribute('y2', '28');
    });
  }

  function ensureWood(defs) {
    if (defs.querySelector('#wood-front')) return;
    woodGradient(defs, 'wood-deep', '#5a341c', '#3d2414', '#24150d');
    woodGradient(defs, 'wood-mid', '#8a5a32', '#6a4124', '#3a2416');
    woodGradient(defs, 'wood-front', '#c0844e', '#7a4e2c', '#4a2c18');
  }

  /* Wide at the roots, narrowing through the upper trunk, with a rounded leader. */
  function trunkProfile(ox, height, baseW, topW, lean, yScale) {
    if (!yScale) yScale = 1;
    var topY = -height;
    var botY = 16 * yScale;
    var midW = baseW * 0.62 + topW * 0.05;
    var neckW = baseW * 0.3 + topW * 0.35;
    var crown = Math.max(topW * 2.6, 20 * yScale);
    return {
      topY: topY,
      botY: botY,
      crown: crown,
      ox: ox,
      lean: lean,
      baseW: baseW,
      topL: ox - topW + lean,
      topR: ox + topW + lean,
      botL: ox - baseW,
      botR: ox + baseW,
      midL: ox - midW + lean * 0.22,
      midR: ox + midW + lean * 0.22,
      neckL: ox - neckW + lean * 0.62,
      neckR: ox + neckW + lean * 0.62,
      midY: -height * 0.34,
      neckY: -height * 0.7
    };
  }

  function frontProfile(trunk) {
    var xs = trunk.xScale || 1;
    var ys = trunk.yScale || 1;
    return trunkProfile(0, trunk.height, trunk.base_half_width * 0.78, trunk.top_half_width, 6 * xs, ys);
  }

  function bez3(a, b, c, d, t) {
    var u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }

  function profilePath(profile) {
    var p = profile;
    return [
      'M', p.topL, p.topY,
      'C', p.neckL, p.neckY, p.midL, p.midY, p.botL, p.botY,
      'Q', p.ox, p.botY + p.baseW * 0.35, p.botR, p.botY,
      'C', p.midR, p.midY, p.neckR, p.neckY, p.topR, p.topY,
      'Q', p.ox + p.lean, p.topY - p.crown, p.topL, p.topY,
      'Z'
    ].join(' ');
  }

  /* x of the front silhouette at world y. side is -1 (left) or +1 (right). */
  function trunkSideX(trunk, y, side) {
    var p = frontProfile(trunk);
    var y0 = p.botY;
    var y1 = p.midY;
    var y2 = p.neckY;
    var y3 = p.topY;
    var x0 = side < 0 ? p.botL : p.botR;
    var x1 = side < 0 ? p.midL : p.midR;
    var x2 = side < 0 ? p.neckL : p.neckR;
    var x3 = side < 0 ? p.topL : p.topR;
    if (y >= y0) return x0;
    if (y <= y3) return x3;
    var lo = 0;
    var hi = 1;
    for (var i = 0; i < 18; i++) {
      var mid = (lo + hi) / 2;
      if (bez3(y0, y1, y2, y3, mid) > y) lo = mid;
      else hi = mid;
    }
    return bez3(x0, x1, x2, x3, (lo + hi) / 2);
  }

  /* Shoulder from the trunk silhouette into the limb, same wood as the trunk front. */
  function limbJointPath(limb, trunk) {
    var dir = tangentOnCurve(limb.curve, 0);
    var side = dir.x < 0 ? -1 : 1;
    var w0 = limb.widthAt(0) / 2;
    var u = Math.min(0.42, limbExitT(limb, trunk) * 1.35);
    var at = pointOnCurve(limb.curve, u);
    var tan = tangentOnCurve(limb.curve, u);
    var nx = -tan.y;
    var ny = tan.x;
    var w = limb.widthAt(u) / 2;
    var edgeA = { x: at.x + nx * w, y: at.y + ny * w };
    var edgeB = { x: at.x - nx * w, y: at.y - ny * w };
    var upper = edgeA.y <= edgeB.y ? edgeA : edgeB;
    var lower = edgeA.y <= edgeB.y ? edgeB : edgeA;
    var spread = Math.max(w0 * 1.45, 20);
    var top = { x: trunkSideX(trunk, limb.base.y - spread, side), y: limb.base.y - spread };
    var bot = { x: trunkSideX(trunk, limb.base.y + spread, side), y: limb.base.y + spread };
    var reach = w0 * 0.9;
    var bulge = w0 * 0.7;
    var upperOut = upper === edgeA ? 1 : -1;
    var cUpper = {
      x: upper.x - tan.x * reach + nx * upperOut * bulge,
      y: upper.y - tan.y * reach + ny * upperOut * bulge
    };
    var cLower = {
      x: lower.x - tan.x * reach - nx * upperOut * bulge,
      y: lower.y - tan.y * reach - ny * upperOut * bulge
    };
    function f(v) { return v.toFixed(2); }
    return [
      'M', f(top.x), f(top.y),
      'C', f(top.x), f(top.y + spread * 0.35), f(cUpper.x), f(cUpper.y), f(upper.x), f(upper.y),
      'L', f(lower.x), f(lower.y),
      'C', f(cLower.x), f(cLower.y), f(bot.x), f(bot.y - spread * 0.35), f(bot.x), f(bot.y),
      'C', f(bot.x * 0.35), f(bot.y), f(top.x * 0.35), f(top.y), f(top.x), f(top.y),
      'Z'
    ].join(' ');
  }

  function trunkStamp(trunk) {
    var yScale = trunk.yScale || 1;
    var xScale = trunk.xScale || 1;
    return trunk.height.toFixed(2) + ':' + trunk.base_half_width.toFixed(2) + ':' + trunk.top_half_width.toFixed(2) + ':' + yScale.toFixed(3) + ':' + xScale.toFixed(3);
  }

  function drawTrunk(parent, trunk) {
    var g = svgEl('g', { id: 'trunk', 'data-trunk': trunkStamp(trunk) });
    var H = trunk.height;
    var bw = trunk.base_half_width;
    var tw = trunk.top_half_width;
    var ys = trunk.yScale || 1;
    var xs = trunk.xScale || 1;
    var buttress = svgEl('path', {
      d: [
        'M', -bw * 1.95, 10 * ys,
        'C', -bw * 1.15, -70 * ys, -bw * 0.35, -110 * ys, 0, -48 * ys,
        'C', bw * 0.35, -110 * ys, bw * 1.15, -70 * ys, bw * 1.95, 10 * ys,
        'C', bw * 0.7, 42 * ys, -bw * 0.7, 42 * ys, -bw * 1.95, 10 * ys,
        'Z'
      ].join(' '),
      fill: 'url(#wood-deep)'
    });
    g.appendChild(buttress);
    g.appendChild(svgEl('path', {
      d: profilePath(trunkProfile(-bw * 0.28, H * 0.9, bw * 0.62, tw * 0.7, -16 * xs, ys)),
      fill: 'url(#wood-deep)'
    }));
    g.appendChild(svgEl('path', {
      d: profilePath(trunkProfile(bw * 0.34, H * 0.78, bw * 0.5, tw * 0.55, 18 * xs, ys)),
      fill: 'url(#wood-mid)'
    }));
    g.appendChild(svgEl('path', {
      d: profilePath(frontProfile(trunk)),
      fill: 'url(#wood-front)'
    }));
    var bark = [];
    [-0.42, -0.16, 0.08, 0.28, 0.46].forEach(function (frac, i) {
      var x = bw * frac;
      bark.push(
        'M ' + (x * 0.25).toFixed(1) + ' ' + (-H * (0.72 + (i % 2) * 0.08)).toFixed(1) +
        ' Q ' + (x * 0.8).toFixed(1) + ' ' + (-H * 0.38).toFixed(1) +
        ' ' + (x * 1.15).toFixed(1) + ' ' + (-H * 0.05).toFixed(1)
      );
    });
    g.appendChild(svgEl('path', {
      d: bark.join(' '),
      fill: 'none',
      stroke: '#2a160e',
      'stroke-opacity': '0.28',
      'stroke-width': '1.4',
      'stroke-linecap': 'round'
    }));
    parent.appendChild(g);
    return g;
  }

  /* Where the limb centerline has left the trunk. The ribbon starts here; the joint covers the cap. */
  function limbExitT(limb, trunk) {
    var dir = tangentOnCurve(limb.curve, 0);
    var side = dir.x < 0 ? -1 : 1;
    var chord = Math.hypot(limb.tip.x - limb.base.x, limb.tip.y - limb.base.y) || 1;
    var w0 = (limb.widthAt ? limb.widthAt(0) : 28) / 2;
    var radius = Math.abs(trunkSideX(trunk, limb.base.y, side));
    var exit = radius / Math.max(Math.abs(dir.x), 0.32);
    var u = (exit + w0 * 0.35) / chord;
    if (u < 0.06) u = 0.06;
    if (u > 0.3) u = 0.3;
    return u;
  }

  function limbRibbon(limb, trunk) {
    var widthAt = limb.widthAt || function (t) { return 28 * (1 - t) + 8 * t; };
    var samples = limb.samples;
    if (trunk && samples && samples.length) {
      var start = limbExitT(limb, trunk);
      var cut = [];
      for (var i = 0; i < samples.length; i++) {
        if (samples[i].t < start) continue;
        if (!cut.length) {
          var p = pointOnCurve(limb.curve, start);
          cut.push({ x: p.x, y: p.y, t: start });
        }
        cut.push(samples[i]);
      }
      if (cut.length >= 2) samples = cut;
    }
    return ribbon(samples, widthAt);
  }

  function shootRibbon(shoot) {
    return ribbon(shoot.samples, shoot.widthAt || shootRibbonWidth);
  }

  function flagWidthOf(shoot) {
    return shoot.flagWidth == null ? 16 : shoot.flagWidth;
  }

  function flagStrokeOf(shoot) {
    return shoot.flagStroke == null ? 5 : shoot.flagStroke;
  }

  function flagDashOf(shoot) {
    var scale = flagWidthOf(shoot) / 16;
    return (10 * scale) + ' ' + (7 * scale);
  }

  function flagWidthAt(shoot) {
    if (shoot.flagWidthAt) return shoot.flagWidthAt;
    var pad = flagWidthOf(shoot);
    return function () { return pad; };
  }

  function flagRibbon(shoot) {
    return ribbon(shoot.samples, flagWidthAt(shoot));
  }

  function twigRibbon(twig) {
    return ribbon(twig.samples, twig.widthAt || twigRibbonWidth);
  }

  function applyLabelClear(text, clear) {
    text.setAttribute('data-clear-x', clear.x.toFixed(2));
    text.setAttribute('data-clear-y', clear.y.toFixed(2));
    text.setAttribute('data-clear-ox', String(clear.ox));
    text.setAttribute('data-clear-oy', String(clear.oy));
    if (clear.pinned) text.setAttribute('data-label-pin', '1');
    else text.removeAttribute('data-label-pin');
    text.setAttribute('text-anchor', clear.anchor || 'middle');
    text.setAttribute('dominant-baseline', 'central');
  }

  function drawLimb(parent, limb, selected, trunk) {
    var g = svgEl('g', { 'data-limb': limb.id });
    g.appendChild(svgEl('path', {
      'data-role': 'limb-wood',
      d: limbRibbon(limb, trunk),
      fill: 'url(#wood-front)',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 3 : 0
    }));
    if (trunk) {
      g.appendChild(svgEl('path', {
        'data-role': 'limb-joint',
        d: limbJointPath(limb, trunk),
        fill: 'url(#wood-front)',
        stroke: 'none',
        'pointer-events': 'none'
      }));
    }
    var label = limb.labelClear || { x: limb.tip.x, y: limb.tip.y, ox: 0, oy: 0, anchor: 'middle' };
    var text = svgEl('text', {
      class: 'tree-label',
      'data-label-kind': 'limb',
      'data-label-id': limb.id,
      x: label.x,
      y: label.y,
      'font-size': '15',
      'pointer-events': 'none',
      fill: '#f4ecd8',
      stroke: '#070b16',
      'stroke-width': '4',
      'paint-order': 'stroke',
      'font-family': 'system-ui, sans-serif',
      'text-anchor': label.anchor || 'middle',
      'dominant-baseline': 'central'
    });
    if (limb.labelClear) applyLabelClear(text, limb.labelClear);
    text.textContent = limb.discipline || limb.id;
    g.appendChild(text);
    parent.appendChild(g);
  }

  function leafState(options, shoot, index) {
    var row = options && options.states && options.states[shoot.id];
    var state = row && row[index];
    if (typeof state !== 'string' || !state) return 'green';
    var geom = stageGeometry(state);
    if (geom.key === 'level2' && state !== 'level2' && state !== 'green' && state !== 'level-2') return 'green';
    return state;
  }

  /* Same translate / rotate / origin as leafBasePoint. Scale sits on the inner group. */
  function leafDrawScale(leaf) {
    return leaf && isFinite(leaf.scale) ? leaf.scale : METRICS.leafScale;
  }

  function leafTransform(leaf) {
    var s = leafDrawScale(leaf);
    var ox = (-PETIOLE_BASE.x * s).toFixed(2);
    var oy = (-PETIOLE_BASE.y * s).toFixed(2);
    return 'translate(' + leaf.x.toFixed(2) + ' ' + leaf.y.toFixed(2) + ') rotate(' + leaf.rot.toFixed(2) + ') translate(' + ox + ' ' + oy + ')';
  }

  function leafUserPoint(leaf, x, y) {
    var s = leafDrawScale(leaf);
    var px = (x - PETIOLE_BASE.x) * s;
    var py = (y - PETIOLE_BASE.y) * s;
    var rad = leaf.rot * Math.PI / 180;
    var c = Math.cos(rad);
    var sn = Math.sin(rad);
    return {
      x: leaf.x + px * c - py * sn,
      y: leaf.y + px * sn + py * c
    };
  }

  function leafBasePoint(leaf) {
    return leafUserPoint(leaf, PETIOLE_BASE.x, PETIOLE_BASE.y);
  }

  function leafFanPoint(leaf) {
    return leafUserPoint(leaf, FAN_CENTROID.x, FAN_CENTROID.y);
  }

  /* Inverse of leafUserPoint. Symbol space, petiole base at the origin, fan toward -Y. */
  function leafToSymbol(leaf, x, y) {
    var s = leafDrawScale(leaf);
    if (!isFinite(s) || s === 0) return null;
    var dx = x - leaf.x;
    var dy = y - leaf.y;
    var rad = leaf.rot * Math.PI / 180;
    var c = Math.cos(rad);
    var sn = Math.sin(rad);
    return {
      x: (dx * c + dy * sn) / s + PETIOLE_BASE.x,
      y: (-dx * sn + dy * c) / s + PETIOLE_BASE.y
    };
  }

  var leafHitCtx = null;

  function leafHitContext() {
    if (leafHitCtx) return leafHitCtx;
    if (typeof document === 'undefined' || typeof Path2D !== 'function') return null;
    var canvas = document.createElement('canvas');
    leafHitCtx = canvas.getContext('2d');
    return leafHitCtx;
  }

  /* The stem is a stroke, so the filled blade path does not cover it. */
  function nearPetiole(local, kind) {
    var tip = kind === 'blade' || kind === 'simple' || kind === 'half' ? -18 : -14;
    var half = kind === 'blade' || kind === 'simple' ? 5 : 3.5;
    return Math.abs(local.x) <= half && local.y <= 3 && local.y >= tip;
  }

  function leafContains(leaf, x, y, state, zoom) {
    var local = leafToSymbol(leaf, x, y);
    if (!local || !isFinite(local.x) || !isFinite(local.y)) return false;
    var geom = stageGeometry(state);
    var detail = Math.abs(leafDrawScale(leaf)) * SYMBOL_BOX.width * (zoom || 1) >= DETAIL_PX;
    var kind = geom.kind === 'fan' && !detail ? geom.simpleHit : geom.hit;
    if (nearPetiole(local, kind)) return true;
    var path = leafPaths()[kind];
    var ctx = leafHitContext();
    if (ctx && path && typeof ctx.isPointInPath === 'function') return ctx.isPointInPath(path, local.x, local.y);
    var box = geom.kind === 'fan' && !detail
      ? { x: -32, y: -48, w: 64, h: 48 }
      : geom.bounds;
    return local.x >= box.x && local.x <= box.x + box.w && local.y >= box.y && local.y <= box.y + box.h;
  }

  function symbolViewBox() {
    return SYMBOL_BOX.x + ' ' + SYMBOL_BOX.y + ' ' + SYMBOL_BOX.width + ' ' + SYMBOL_BOX.height;
  }

  /* Map the symbol viewBox so symbol (0, 0) — the petiole base — stays on the holder origin. */
  function leafUse(href, fill) {
    var attrs = {
      href: href,
      x: String(SYMBOL_BOX.x),
      y: String(SYMBOL_BOX.y),
      width: String(SYMBOL_BOX.width),
      height: String(SYMBOL_BOX.height)
    };
    if (fill) attrs.fill = fill;
    return svgEl('use', attrs);
  }

  /**
   * Paint one leaf symbol. A wrapper group is kept only when detail sparkles
   * need sibling circles; otherwise the `<use>` itself is the `.leaf-art` node.
   */
  function fillLeafArt(holder, state, scale, detail) {
    var geom = stageGeometry(state);
    var art = holder.querySelector('.leaf-art');
    if (art) art.remove();
    var use;
    if (geom.kind === 'fan' && !detail) {
      use = leafUse(geom.simple || '#ginkgo-simple', geom.fill);
    } else if (geom.kind === 'fan' || geom.kind === 'half') {
      use = leafUse(geom.symbol, geom.fill);
    } else {
      use = leafUse(geom.symbol);
    }
    var sparkleKids = !!(detail && geom.staticSparkle && (geom.kind === 'fan' || geom.kind === 'half'));
    if (sparkleKids) {
      art = svgEl('g', { class: 'leaf-art', transform: 'scale(' + scale + ')' });
      art.appendChild(use);
      SPARKLES.forEach(function (dot) {
        art.appendChild(svgEl('circle', {
          class: 'sparkle',
          cx: String(dot[0]),
          cy: String(dot[1]),
          r: String(SPARKLE_R),
          fill: '#fff6d0',
          opacity: '0.8'
        }));
      });
    } else {
      use.setAttribute('class', 'leaf-art');
      use.setAttribute('transform', 'scale(' + scale + ')');
      art = use;
    }
    if (detail && geom.glow) holder.setAttribute('filter', 'url(#gold-glow)');
    else holder.removeAttribute('filter');
    if (geom.floatSparkle) holder.setAttribute('data-sparkle', 'float');
    else holder.removeAttribute('data-sparkle');
    holder.setAttribute('data-art', geom.art);
    holder.appendChild(art);
  }

  function writeLeafPose(node, leaf) {
    var transform = leafTransform(leaf);
    var wx = leaf.x.toFixed(3);
    var wy = leaf.y.toFixed(3);
    var wr = leaf.radius.toFixed(3);
    var scale = String(leaf.scale);
    if (node.getAttribute('transform') === transform
      && node.getAttribute('data-wx') === wx
      && node.getAttribute('data-wy') === wy
      && node.getAttribute('data-wr') === wr
      && node.getAttribute('data-scale') === scale) return;
    node.setAttribute('transform', transform);
    node.setAttribute('data-wx', wx);
    node.setAttribute('data-wy', wy);
    node.setAttribute('data-wr', wr);
    node.setAttribute('data-scale', scale);
    var art = node.querySelector('.leaf-art');
    if (art) art.setAttribute('transform', 'scale(' + leaf.scale + ')');
    var sparks = node.querySelector('.bud-sparkles');
    if (sparks) sparks.setAttribute('transform', 'scale(' + leaf.scale + ')');
  }

  function twigBounds(twig) {
    var minX = Math.min(twig.base.x, twig.tip.x);
    var maxX = Math.max(twig.base.x, twig.tip.x);
    var minY = Math.min(twig.base.y, twig.tip.y);
    var maxY = Math.max(twig.base.y, twig.tip.y);
    twig.leaves.forEach(function (leaf) {
      var r = leaf.radius;
      if (leaf.x - r < minX) minX = leaf.x - r;
      if (leaf.y - r < minY) minY = leaf.y - r;
      if (leaf.x + r > maxX) maxX = leaf.x + r;
      if (leaf.y + r > maxY) maxY = leaf.y + r;
    });
    var pad = 2;
    if (twig.widthAt) pad = Math.max(pad, twig.widthAt(0) / 2);
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  function writeBox(node, box) {
    node.setAttribute('data-x0', box.minX.toFixed(2));
    node.setAttribute('data-y0', box.minY.toFixed(2));
    node.setAttribute('data-x1', box.maxX.toFixed(2));
    node.setAttribute('data-y1', box.maxY.toFixed(2));
  }

  var leafShells = Object.create(null);

  /**
   * One detached leaf shell per state and detail flag. Callers clone it so a
   * near-zoom mount does not rebuild the same `<use>` tree hundreds of times.
   */
  function leafShell(state, detail) {
    var key = state + (detail ? ':1' : ':0');
    if (leafShells[key]) return leafShells[key];
    var holder = svgEl('g', {
      class: 'leaf leaf-' + state,
      'data-state': state
    });
    fillLeafArt(holder, state, 1, !!detail);
    leafShells[key] = holder;
    return holder;
  }

  function makeLeaf(leaf, state) {
    var holder = leafShell(state, false).cloneNode(true);
    holder.setAttribute('data-leaf', leaf.key);
    holder.setAttribute('data-skill', leaf.skillId);
    writeLeafPose(holder, leaf);
    /* Native SVG tooltips duplicated the accessible name and cost one node
       plus a text node on every mounted leaf. Live leaves already set
       aria-label in makeLiveLeaf; editor leaves get the same name here. */
    if (leaf.title) holder.setAttribute('aria-label', leaf.title);
    return holder;
  }

  /** Interactive near-zoom leaf: hover, click, keyboard, and a screen-reader name. */
  function makeLiveLeaf(leaf, state, labels) {
    var holder = leafShell(state, true).cloneNode(true);
    var name = (labels && labels[leaf.skillId]) || leaf.title || leaf.skillId;
    holder.setAttribute('data-leaf', leaf.key);
    holder.setAttribute('data-skill', leaf.skillId);
    holder.setAttribute('role', 'button');
    holder.setAttribute('tabindex', '-1');
    holder.setAttribute('aria-label', name);
    holder.setAttribute('data-art', stageGeometry(state).art);
    writeLeafPose(holder, leaf);
    return holder;
  }

  function twigNodeOf(world, twigId) {
    if (!world || !twigId || /["\\]/.test(twigId)) return null;
    var index = worldIndex(world);
    return index.twigs[twigId] || world.querySelector('[data-twig="' + twigId + '"]');
  }

  /**
   * Mount near-zoom leaf DOM for the visible set plus the selected skill.
   * Offscreen leaf nodes are removed, not hidden, so live DOM stays bounded.
   */
  function syncLiveLeafDom(world, model, options) {
    if (!world || !model || !root.GinkgoScale) return { mounted: 0, lod: '' };
    if (!model.leafIndex) model.leafIndex = root.GinkgoScale.buildIndex(model);
    var zoom = options && options.zoom || 1;
    var lod = root.GinkgoScale.lodForModel(model, zoom);
    var view = options && options.view;
    var want = Object.create(null);
    var selected = options && options.selected;
    var selectedId = selected && (selected.kind === 'skill' || selected.kind === 'leaf') ? selected.id : '';
    var focusKey = options && options.focusKey || '';
    var deferCull = !!(options && options.deferCull);
    if (lod === 'near') {
      var visible = root.GinkgoScale.queryLeaves(model.leafIndex, view, root.GinkgoScale.VIEW_PAD);
      frameWork.leafVisits += visible.length;
      for (var i = 0; i < visible.length; i++) want[visible[i].key] = visible[i];
    } else {
      frameWork.leafVisits += 0;
    }
    if (focusKey && model.leafIndex.byKey && model.leafIndex.byKey[focusKey]) {
      want[focusKey] = model.leafIndex.byKey[focusKey];
    }
    if (selectedId && model.leafIndex.bySkill && model.leafIndex.bySkill[selectedId]) {
      var copies = model.leafIndex.bySkill[selectedId];
      for (var s = 0; s < copies.length; s++) want[copies[s].key] = copies[s];
    }
    var index = worldIndex(world);
    var mountedKeys = Object.keys(index.leaves);
    var mutated = false;
    for (var m = 0; m < mountedKeys.length; m++) {
      var node = index.leaves[mountedKeys[m]];
      if (!node) continue;
      if (!want[mountedKeys[m]]) {
        /* Mid and far keep the leaf nodes hidden so the next near zoom can
           show them again. Near still drops offscreen leaves, except a zoom
           LOD cross leaves that cull to the settle paint. */
        if (lod !== 'near' || deferCull) {
          if (node.getAttribute('data-keep') === '1') node.removeAttribute('data-keep');
        } else {
          node.remove();
          mutated = true;
        }
      } else if (lod !== 'near') {
        if (node.getAttribute('data-keep') !== '1') node.setAttribute('data-keep', '1');
      } else if (node.hasAttribute('data-keep')) {
        node.removeAttribute('data-keep');
      }
    }
    if (mutated) {
      invalidateWorldIndex(world);
      index = worldIndex(world);
    }
    var labels = options && options.labels || {};
    var count = 0;
    var keys = Object.keys(want);
    var pending = [];
    for (var k = 0; k < keys.length; k++) {
      var leaf = want[keys[k]];
      var host = twigNodeOf(world, leaf.twigId);
      if (!host) continue;
      var state = leafState(options, leafShoot(model, leaf), leaf.index);
      var existing = index.leaves[leaf.key] || host.querySelector('.leaf[data-leaf="' + leaf.key + '"]');
      if (existing && existing.isConnected === false) existing = null;
      if (!existing) {
        existing = makeLiveLeaf(leaf, state, labels);
        existing.setAttribute('data-lod', '1');
        pending.push({ host: host, node: existing });
        mutated = true;
      } else if (existing.getAttribute('data-state') !== state) {
        existing.setAttribute('data-state', state);
        existing.setAttribute('class', 'leaf leaf-' + state);
        fillLeafArt(existing, state, leafDrawScale(leaf), true);
      }
      writeLeafPose(existing, leaf);
      existing.setAttribute('tabindex', '-1');
      count += 1;
    }
    /* One append per twig keeps a near-zoom mount off a per-leaf layout pass. */
    if (pending.length) {
      var batchHost = pending[0].host;
      var frag = document.createDocumentFragment();
      for (var p = 0; p < pending.length; p++) {
        if (pending[p].host !== batchHost) {
          batchHost.appendChild(frag);
          batchHost = pending[p].host;
          frag = document.createDocumentFragment();
        }
        frag.appendChild(pending[p].node);
      }
      batchHost.appendChild(frag);
    }
    if (mutated) invalidateWorldIndex(world);
    var active = typeof document !== 'undefined' ? document.activeElement : null;
    var focusNode = null;
    if (active && active.getAttribute && active.closest && active.closest('#treeWorld .leaf[data-skill]')) {
      focusNode = active;
    } else if (focusKey && !/["\\]/.test(focusKey)) {
      focusNode = world.querySelector('.leaf[data-leaf="' + focusKey + '"]');
    }
    if (!focusNode) {
      var live = world.querySelectorAll('.leaf[data-skill]');
      for (var fi = 0; fi < live.length; fi++) {
        if (live[fi].closest && live[fi].closest('#decorLayer')) continue;
        focusNode = live[fi];
        break;
      }
    }
    if (focusNode && world.contains(focusNode)) focusNode.setAttribute('tabindex', '0');
    world.dataset.lod = lod;
    return { mounted: count, lod: lod };
  }

  function leafShoot(model, leaf) {
    var shoots = model && model.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      if (shoots[i].id === leaf.shootId) return shoots[i];
    }
    return shoots[0] || { id: '', leaves: [] };
  }

  function syncScaleLod(svg, world, model, options) {
    var stage = svg && svg.parentNode;
    var Scale = root.GinkgoScale;
    if (!Scale || !stage) return;
    if (!model.leafIndex) model.leafIndex = Scale.buildIndex(model);
    var zoom = options && options.zoom || 1;
    var lod = Scale.lodForModel(model, zoom);
    var camera = options && options.camera || { x: 0, y: 0, k: zoom };
    if (lod === 'near') {
      Scale.hideCanvas(stage);
      syncLiveLeafDom(world, model, options);
      return;
    }
    /* Mid and far hide leaf nodes with CSS. Walking every mounted leaf on
       each overview paint costs more than the canvas raster itself. */
    world.dataset.lod = lod;
    var selected = options && options.selected;
    var selectedId = selected && (selected.kind === 'skill' || selected.kind === 'leaf') ? selected.id : '';
    var focusKey = options && options.focusKey || '';
    if (selectedId || focusKey) syncLiveLeafDom(world, model, options);
    var paintOpts = {
      view: options && options.view,
      viewW: options && options.viewW,
      viewH: options && options.viewH,
      zoom: zoom,
      camera: camera,
      states: options && options.states,
      stateGen: options && options.stateGen,
      stateOfLeaf: function (leaf) {
        return leafState(options, leafShoot(model, leaf), leaf.index);
      }
    };
    Scale.paintCanvas(stage, svg, model, paintOpts);
  }

  /**
   * Paint the LOD band a zoom crosses into. Mid and far only flip the hidden
   * leaf CSS and redraw the overview canvas. Near remounts missing leaves and
   * leaves the offscreen cull to the settle paint.
   */
  function applyLodBand(svg, world, model, options) {
    var stage = svg && svg.parentNode;
    var Scale = root.GinkgoScale;
    if (!Scale || !stage || !world || !model) return;
    if (!model.leafIndex) model.leafIndex = Scale.buildIndex(model);
    var zoom = options && options.zoom || 1;
    var lod = Scale.lodForModel(model, zoom);
    var camera = options && options.camera || { x: 0, y: 0, k: zoom };
    world.dataset.lod = lod;
    if (lod === 'near') {
      var host = stage.querySelector('#ginkgoLeafFo');
      var canvas = stage.querySelector('#ginkgoLeafCanvas');
      if (host && host.getAttribute('display') !== 'none') host.setAttribute('display', 'none');
      if (canvas && canvas.style.display !== 'none') canvas.style.display = 'none';
      /* Remount and pose the leaves this camera can hit. Offscreen nodes stay
         until the settle paint so the zoom frame does not detach them. */
      syncLiveLeafDom(world, model, Object.assign({}, options || {}, { deferCull: true }));
      return;
    }
    var selected = options && options.selected;
    var selectedId = selected && (selected.kind === 'skill' || selected.kind === 'leaf') ? selected.id : '';
    var focusKey = options && options.focusKey || '';
    var index = worldIndex(world);
    if (selectedId && model.leafIndex.bySkill && model.leafIndex.bySkill[selectedId]) {
      var copies = model.leafIndex.bySkill[selectedId];
      for (var s = 0; s < copies.length; s++) {
        var kept = index.leaves[copies[s].key];
        if (kept && kept.getAttribute('data-keep') !== '1') kept.setAttribute('data-keep', '1');
      }
    }
    if (focusKey && index.leaves[focusKey] && index.leaves[focusKey].getAttribute('data-keep') !== '1') {
      index.leaves[focusKey].setAttribute('data-keep', '1');
    }
    /* The settle paint redraws the canvas. While a zoom snapshot covers the
       tree, skip that raster so the LOD-out frame stays on the compositor. */
    if (zoomBitmapVisible(svg) && stage.querySelector('#ginkgoLeafCanvas')) return;
    Scale.paintCanvas(stage, svg, model, {
      view: options && options.view,
      viewW: options && options.viewW,
      viewH: options && options.viewH,
      zoom: zoom,
      camera: camera,
      states: options && options.states,
      stateGen: options && options.stateGen,
      stateOfLeaf: function (leaf) {
        return leafState(options, leafShoot(model, leaf), leaf.index);
      }
    });
  }

  function drawShoot(parent, shoot, options) {
    var selected = options && options.selected && options.selected.kind === 'shoot' && options.selected.id === shoot.id;
    var g = svgEl('g', {
      'data-shoot': shoot.id,
      'data-course': shoot.course || '',
      'data-short': shoot.short ? '1' : '0'
    });
    if (shoot.startHere) {
      (shoot.twigs || []).forEach(function (twig) {
        var tg = svgEl('g', {
          'data-twig': twig.id,
          'data-chapter': twig.chapterId
        });
        writeBox(tg, twigBounds(twig));
        /* aria-label keeps the twig name without a title node on every chapter. */
        if (twig.title) tg.setAttribute('aria-label', twig.title);
        if (!(options && options.scaleLod)) {
          twig.leaves.forEach(function (leaf) {
            tg.appendChild(makeLeaf(leaf, leafState(options, shoot, leaf.index)));
          });
        }
        g.appendChild(tg);
      });
      parent.appendChild(g);
      return;
    }
    if (shoot.short) {
      g.appendChild(svgEl('path', {
        class: 'short-flag',
        'data-role': 'shoot-flag',
        d: flagRibbon(shoot),
        fill: 'none',
        stroke: '#e7b15a',
        'stroke-width': String(flagStrokeOf(shoot)),
        'stroke-dasharray': flagDashOf(shoot)
      }));
    }
    g.appendChild(svgEl('path', {
      'data-role': 'shoot-wood',
      d: shootRibbon(shoot),
      fill: '#6b4428',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 2.5 : 0
    }));
    (shoot.twigs || []).forEach(function (twig) {
      var tg = svgEl('g', {
        'data-twig': twig.id,
        'data-chapter': twig.chapterId
      });
      writeBox(tg, twigBounds(twig));
      tg.appendChild(svgEl('path', {
        'data-role': 'twig-wood',
        d: twigRibbon(twig),
        fill: '#9a6840'
      }));
      /* aria-label keeps the twig name without a title node on every chapter. */
      if (twig.title) tg.setAttribute('aria-label', twig.title);
      /* Live scale mode mounts leaf DOM later, and only for the near-zoom viewport. */
      if (!(options && options.scaleLod)) {
        twig.leaves.forEach(function (leaf) {
          tg.appendChild(makeLeaf(leaf, leafState(options, shoot, leaf.index)));
        });
      }
      g.appendChild(tg);
    });
    var label = options && options.labels && options.labels[shoot.course];
    if (label) {
      var clear = shoot.labelClear;
      var reach = shoot.labelReach == null ? 16 : shoot.labelReach;
      var name = svgEl('text', {
        class: 'course-label tree-label',
        'data-role': 'course-label',
        'data-label-kind': 'shoot',
        'data-label-id': shoot.id,
        'pointer-events': 'none',
        x: clear ? clear.x.toFixed(2) : (shoot.tip.x + shoot.dir.x * reach).toFixed(2),
        y: clear ? clear.y.toFixed(2) : (shoot.tip.y + shoot.dir.y * reach).toFixed(2),
        fill: '#f6f0e4',
        stroke: '#070b16',
        'stroke-width': '4',
        'paint-order': 'stroke',
        'font-family': 'system-ui, sans-serif',
        'text-anchor': clear ? (clear.anchor || 'middle') : 'middle',
        'dominant-baseline': 'central'
      });
      if (clear) applyLabelClear(name, clear);
      name.textContent = label;
      g.appendChild(name);
    }
    if (shoot.short) {
      var flag = svgEl('text', {
        class: 'short-label tree-label',
        'data-role': 'short-label',
        'pointer-events': 'none',
        x: (shoot.tip.x - shoot.dir.y * (shoot.shortReach == null ? 22 : shoot.shortReach)).toFixed(2),
        y: (shoot.tip.y + shoot.dir.x * (shoot.shortReach == null ? 22 : shoot.shortReach)).toFixed(2),
        fill: '#f0c56a',
        'font-size': '13',
        'font-family': 'system-ui, sans-serif',
        'text-anchor': 'middle'
      });
      flag.textContent = 'short';
      g.appendChild(flag);
    }
    parent.appendChild(g);
  }

  var worldIndexCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  /** Drop the cached limb/shoot/twig/leaf node maps after the world mutates. */
  function invalidateWorldIndex(world) {
    if (worldIndexCache && world) worldIndexCache.delete(world);
    if (world) world.__ginkgoIndex = null;
  }

  function indexNodes(world) {
    var limbs = {};
    var shoots = {};
    var twigs = {};
    var leaves = {};
    var bySkill = {};
    var limbNodes = world.querySelectorAll('[data-limb]');
    var shootNodes = world.querySelectorAll('[data-shoot]');
    var twigNodes = world.querySelectorAll('[data-twig]');
    var leafNodes = world.querySelectorAll('[data-leaf]');
    for (var i = 0; i < limbNodes.length; i++) limbs[limbNodes[i].getAttribute('data-limb')] = limbNodes[i];
    for (var s = 0; s < shootNodes.length; s++) shoots[shootNodes[s].getAttribute('data-shoot')] = shootNodes[s];
    for (var t = 0; t < twigNodes.length; t++) twigs[twigNodes[t].getAttribute('data-twig')] = twigNodes[t];
    for (var n = 0; n < leafNodes.length; n++) {
      var leafNode = leafNodes[n];
      if (leafNode.closest && leafNode.closest('#decorLayer')) continue;
      var key = leafNode.getAttribute('data-leaf');
      leaves[key] = leafNode;
      var skillId = leafNode.getAttribute('data-skill');
      if (!skillId) continue;
      var list = bySkill[skillId];
      if (!list) bySkill[skillId] = list = [];
      list.push(leafNode);
    }
    return { limbs: limbs, shoots: shoots, twigs: twigs, leaves: leaves, bySkill: bySkill, leafNodes: leafNodes };
  }

  /** Cached node maps for one world. Rebuilt after a redraw or university switch. */
  function worldIndex(world) {
    if (!world) return { limbs: {}, shoots: {}, twigs: {}, leaves: {}, bySkill: {}, leafNodes: [] };
    if (worldIndexCache) {
      var cached = worldIndexCache.get(world);
      if (cached) return cached;
      cached = indexNodes(world);
      worldIndexCache.set(world, cached);
      return cached;
    }
    if (world.__ginkgoIndex) return world.__ginkgoIndex;
    world.__ginkgoIndex = indexNodes(world);
    return world.__ginkgoIndex;
  }

  function updateTrunk(world, trunk) {
    var stamp = trunkStamp(trunk);
    var g = world.querySelector('#trunk');
    if (g && g.getAttribute('data-trunk') === stamp) return true;
    if (g) g.remove();
    g = drawTrunk(world, trunk);
    if (world.firstChild !== g) world.insertBefore(g, world.firstChild);
    return !!g;
  }

  function updatePoses(world, model) {
    if (!model.trunk || !updateTrunk(world, model.trunk)) return false;
    var nodes = indexNodes(world);
    for (var i = 0; i < model.limbs.length; i++) {
      var limb = model.limbs[i];
      var limbNode = nodes.limbs[limb.id];
      if (!limbNode) return false;
      var limbWood = limbNode.querySelector('[data-role="limb-wood"]');
      var limbText = limbNode.querySelector('text');
      if (!limbWood || !limbText) return false;
      limbWood.setAttribute('d', limbRibbon(limb, model.trunk));
      var joint = limbNode.querySelector('[data-role="limb-joint"]');
      if (!joint) return false;
      joint.setAttribute('d', limbJointPath(limb, model.trunk));
      if (limb.labelClear) applyLabelClear(limbText, limb.labelClear);
      else {
        limbText.setAttribute('x', limb.tip.x.toFixed(2));
        limbText.setAttribute('y', limb.tip.y.toFixed(2));
      }
    }
    for (var s = 0; s < model.shoots.length; s++) {
      var shoot = model.shoots[s];
      var shootNode = nodes.shoots[shoot.id];
      if (!shootNode) return false;
      if (!shoot.startHere) {
        var wood = shootNode.querySelector('[data-role="shoot-wood"]');
        if (!wood) return false;
        wood.setAttribute('d', shootRibbon(shoot));
        var flagPath = shootNode.querySelector('[data-role="shoot-flag"]');
        if (shoot.short) {
          if (!flagPath) return false;
          flagPath.setAttribute('d', flagRibbon(shoot));
          flagPath.setAttribute('stroke-width', String(flagStrokeOf(shoot)));
          flagPath.setAttribute('stroke-dasharray', flagDashOf(shoot));
        }
        var course = shootNode.querySelector('[data-role="course-label"]');
        if (course) {
          if (shoot.labelClear) applyLabelClear(course, shoot.labelClear);
          else {
            var reach = shoot.labelReach == null ? 16 : shoot.labelReach;
            course.setAttribute('x', (shoot.tip.x + shoot.dir.x * reach).toFixed(2));
            course.setAttribute('y', (shoot.tip.y + shoot.dir.y * reach).toFixed(2));
          }
        }
        var shortLabel = shootNode.querySelector('[data-role="short-label"]');
        if (shortLabel) {
          var side = shoot.shortReach == null ? 22 : shoot.shortReach;
          shortLabel.setAttribute('x', (shoot.tip.x - shoot.dir.y * side).toFixed(2));
          shortLabel.setAttribute('y', (shoot.tip.y + shoot.dir.x * side).toFixed(2));
        }
      }
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        var twig = twigs[t];
        var twigNode = nodes.twigs[twig.id];
        if (!twigNode) return false;
        if (!shoot.startHere) {
          var twigWood = twigNode.querySelector('[data-role="twig-wood"]');
          if (!twigWood) return false;
          twigWood.setAttribute('d', twigRibbon(twig));
        }
        writeBox(twigNode, twigBounds(twig));
        for (var k = 0; k < twig.leaves.length; k++) {
          var leaf = twig.leaves[k];
          var leafNode = nodes.leaves[leaf.key];
          /* Virtualized live leaves are absent until the near-zoom mount. */
          if (!leafNode) continue;
          writeLeafPose(leafNode, leaf);
        }
      }
    }
    return true;
  }

  function mixHash(h, value) {
    var s = String(value);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function identityStamp(model, options) {
    var labelKey = '';
    if (options && options.labels) {
      var shoots = model && model.shoots || [];
      for (var li = 0; li < shoots.length; li++) {
        labelKey += (options.labels[shoots[li].course] || '') + '|';
      }
    }
    if (model && model._identStamp && model._identLabels === labelKey) return model._identStamp;
    var h = 0x811c9dc5;
    /* Selection stays out of this stamp. applyTargetHighlight paints it, so a
       badge key does not rebuild the world and drop keyboard focus. */
    model.limbs.forEach(function (limb) {
      h = mixHash(h, limb.id);
      h = mixHash(h, limb.discipline || '');
    });
    model.shoots.forEach(function (shoot) {
      h = mixHash(h, shoot.id);
      h = mixHash(h, shoot.course || '');
      h = mixHash(h, shoot.short ? '1' : '0');
      var label = options && options.labels && options.labels[shoot.course];
      h = mixHash(h, label || '');
      (shoot.twigs || []).forEach(function (twig) {
        h = mixHash(h, twig.id);
        h = mixHash(h, twig.title || '');
        twig.leaves.forEach(function (leaf) {
          h = mixHash(h, leaf.key);
        });
      });
    });
    var stamp = h.toString(16);
    if (model) {
      model._identStamp = stamp;
      model._identLabels = labelKey;
    }
    return stamp;
  }

  function poseStamp(model) {
    if (model && model._poseStamp) return model._poseStamp;
    var h = 0x811c9dc5;
    if (model.style) {
      for (var s = 0; s < STYLE_KEYS.length; s++) {
        h = mixHash(h, STYLE_KEYS[s]);
        h = mixHash(h, Number(model.style[STYLE_KEYS[s]]).toFixed(4));
      }
    }
    if (model.trunk) {
      h = mixHash(h, model.trunk.height.toFixed(2));
      h = mixHash(h, model.trunk.base_half_width.toFixed(2));
      h = mixHash(h, model.trunk.top_half_width.toFixed(2));
    }
    model.limbs.forEach(function (limb) {
      h = mixHash(h, limb.base.x.toFixed(2));
      h = mixHash(h, limb.base.y.toFixed(2));
      h = mixHash(h, limb.mid.x.toFixed(2));
      h = mixHash(h, limb.mid.y.toFixed(2));
      h = mixHash(h, limb.tip.x.toFixed(2));
      h = mixHash(h, limb.tip.y.toFixed(2));
      if (limb.labelClear) {
        h = mixHash(h, limb.labelClear.x.toFixed(2));
        h = mixHash(h, limb.labelClear.y.toFixed(2));
        h = mixHash(h, limb.labelClear.pinned ? '1' : '0');
      }
    });
    model.shoots.forEach(function (shoot) {
      h = mixHash(h, shoot.base.x.toFixed(2));
      h = mixHash(h, shoot.base.y.toFixed(2));
      h = mixHash(h, shoot.tip.x.toFixed(2));
      h = mixHash(h, shoot.tip.y.toFixed(2));
      if (shoot.labelClear) {
        h = mixHash(h, shoot.labelClear.x.toFixed(2));
        h = mixHash(h, shoot.labelClear.y.toFixed(2));
        h = mixHash(h, shoot.labelClear.pinned ? '1' : '0');
      }
      (shoot.twigs || []).forEach(function (twig) {
        h = mixHash(h, twig.base.x.toFixed(2));
        h = mixHash(h, twig.base.y.toFixed(2));
        h = mixHash(h, twig.tip.x.toFixed(2));
        h = mixHash(h, twig.tip.y.toFixed(2));
        twig.leaves.forEach(function (leaf) {
          h = mixHash(h, leaf.x.toFixed(2));
          h = mixHash(h, leaf.y.toFixed(2));
          h = mixHash(h, leaf.rot.toFixed(2));
          h = mixHash(h, leaf.scale.toFixed(4));
        });
      });
    });
    var stamp = h.toString(16);
    if (model) model._poseStamp = stamp;
    return stamp;
  }

  function pointOutside(view, x, y, r) {
    return x + r < view.minX || x - r > view.maxX || y + r < view.minY || y - r > view.maxY;
  }

  function boxOutside(view, node) {
    var x0 = parseFloat(node.getAttribute('data-x0'));
    var y0 = parseFloat(node.getAttribute('data-y0'));
    var x1 = parseFloat(node.getAttribute('data-x1'));
    var y1 = parseFloat(node.getAttribute('data-y1'));
    if (!isFinite(x0) || !isFinite(y0) || !isFinite(x1) || !isFinite(y1)) return false;
    return x1 < view.minX || x0 > view.maxX || y1 < view.minY || y0 > view.maxY;
  }

  function setCulled(node, culled) {
    var was = node.getAttribute('data-culled') === '1';
    if (was === culled) return;
    if (culled) {
      node.setAttribute('data-culled', '1');
      node.style.display = 'none';
    } else {
      node.removeAttribute('data-culled');
      node.style.display = '';
    }
  }

  function applyLod(holder, zoom) {
    var scale = parseFloat(holder.getAttribute('data-scale'));
    if (!isFinite(scale)) scale = METRICS.leafScale;
    var px = Math.abs(scale) * SYMBOL_BOX.width * (zoom || 1);
    var detail = px >= DETAIL_PX ? '1' : '0';
    if (holder.getAttribute('data-lod') === detail && holder.querySelector('.leaf-art')) return;
    holder.setAttribute('data-lod', detail);
    fillLeafArt(holder, holder.getAttribute('data-state') || 'green', scale, detail === '1');
  }

  function cullAndLod(world, options) {
    var view = options && options.view;
    var zoom = options && options.zoom || 1;
    var cullIndex = worldIndex(world);
    var twigIds = Object.keys(cullIndex.twigs);
    for (var t = 0; t < twigIds.length; t++) {
      setCulled(cullIndex.twigs[twigIds[t]], !!(view && boxOutside(view, cullIndex.twigs[twigIds[t]])));
    }
    var leafKeys = Object.keys(cullIndex.leaves);
    for (var i = 0; i < leafKeys.length; i++) {
      frameWork.leafVisits += 1;
      var leaf = cullIndex.leaves[leafKeys[i]];
      var x = parseFloat(leaf.getAttribute('data-wx'));
      var y = parseFloat(leaf.getAttribute('data-wy'));
      var r = parseFloat(leaf.getAttribute('data-wr'));
      var outside = !!(view && isFinite(x) && isFinite(y) && pointOutside(view, x, y, isFinite(r) ? r : 0));
      setCulled(leaf, outside);
      if (outside) {
        if (leaf.getAttribute('data-lod') === '1') {
          leaf.setAttribute('data-lod', '0');
          var hiddenScale = parseFloat(leaf.getAttribute('data-scale'));
          fillLeafArt(leaf, leaf.getAttribute('data-state') || 'green', isFinite(hiddenScale) ? hiddenScale : METRICS.leafScale, false);
        }
      } else {
        applyLod(leaf, zoom);
      }
    }
  }

  /* Screen-pixel font sizes. Call after the camera scale is known. */
  function scaleLabels(world, zoom) {
    var k = zoom || 1;
    world.querySelectorAll('text').forEach(function (text) {
      if (text.closest && text.closest('#labelLayers')) return;
      var base = text.classList.contains('short-label') ? 12 : 13;
      text.setAttribute('font-size', String(base / k));
      if (text.getAttribute('stroke')) text.setAttribute('stroke-width', String(3.5 / k));
      if (text.getAttribute('data-clear-ox') == null) return;
      /* A hand-placed anchor stays in world space. Automatic labels keep a
         screen-pixel gap that is divided by zoom, on top of the fan clearance. */
      var pad = text.getAttribute('data-label-pin') === '1' ? 0 : (base * 0.45 + 6) / k;
      var x = +text.getAttribute('data-clear-x') + (+text.getAttribute('data-clear-ox')) * pad;
      var y = +text.getAttribute('data-clear-y') + (+text.getAttribute('data-clear-oy')) * pad;
      text.setAttribute('x', x.toFixed(2));
      text.setAttribute('y', y.toFixed(2));
    });
    world.dataset.drawZoom = String(k);
  }

  function syncGoldGlow(svg, scale) {
    var blur = svg.querySelector('#gold-glow feGaussianBlur');
    if (!blur) return;
    var ratio = scale / METRICS.leafScale;
    if (!isFinite(ratio) || ratio <= 0) ratio = 1;
    blur.setAttribute('stdDeviation', (0.9 * ratio).toFixed(3));
  }

  function modelLeafScale(model) {
    var shoots = model && model.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      var leaves = shoots[i].leaves || [];
      if (leaves.length && isFinite(leaves[0].scale)) return leaves[0].scale;
    }
    return METRICS.leafScale;
  }

  function rebuildWorld(world, model, options) {
    world.dataset.target = '';
    world.dataset.drawZoom = '';
    world.dataset.stateGen = '';
    world.dataset.labelsHidden = '';
    invalidateWorldIndex(world);
    while (world.firstChild) world.removeChild(world.firstChild);
    var frag = document.createDocumentFragment();
    drawTrunk(frag, model.trunk);
    var selectedLimb = options && options.selected && options.selected.kind === 'limb' ? options.selected.id : null;
    model.limbs.forEach(function (limb) {
      drawLimb(frag, limb, limb.id === selectedLimb, model.trunk);
    });
    model.shoots.forEach(function (shoot) {
      drawShoot(frag, shoot, options || {});
    });
    world.appendChild(frag);
  }

  var LABEL_EDGES = [170, 360, 680];
  var LABEL_HYST = 0.16;
  var labelCache = { model: null, built: {} };
  var shownLevel = -1;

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
  var measureGen = 0;
  var textWidths = Object.create(null);
  var measureSvg = null;
  var measureTextNode = null;

  /* Width of `text` in the badge font, in screen pixels. Cached until
     invalidateLabelCache. Falls back to a per-character estimate when the
     SVG measurer is not in the document yet. */
  function measureBadgeText(text) {
    var value = String(text || '');
    var key = measureGen + '\0' + value;
    if (textWidths[key] > 0) return textWidths[key];
    var width = 0;
    var node = badgeMeasureNode();
    if (node) {
      node.textContent = value;
      width = node.getComputedTextLength();
    }
    if (!(width > 0)) width = Math.max(1, value.length) * 6.6;
    textWidths[key] = width;
    return width;
  }

  /* Hidden SVG text using the same family and size as a drawn badge. */
  function badgeMeasureNode() {
    if (measureTextNode) return measureTextNode;
    if (typeof document === 'undefined' || !document.body || !document.createElementNS) return null;
    measureSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    measureSvg.setAttribute('id', 'ginkgoBadgeMeasure');
    measureSvg.setAttribute('aria-hidden', 'true');
    measureSvg.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden';
    measureTextNode = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    measureTextNode.setAttribute('font-family', 'system-ui, sans-serif');
    measureTextNode.setAttribute('font-size', '12');
    measureSvg.appendChild(measureTextNode);
    document.body.appendChild(measureSvg);
    return measureTextNode;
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

  /* Drop measured widths and the per-zoom badge cache. Call after a font
     load or a resize so the next draw measures and packs again. */
  function invalidateLabelCache() {
    measureGen += 1;
    textWidths = Object.create(null);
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
      var reach = leafReach(leaf);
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
        var radius = leafReach(leaf);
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
          var outward = labelOutward(twig.tip.x, twig.dir ? twig.dir.x : 1);
          var chapterAuto = labelClearPoint(twig.tip, outward, host.leaves || []);
          var chapterClear = placedLabel(twig.savedLabel, chapterAuto);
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
        var skillAuto = labelClearPoint({ x: leaf.x, y: leaf.y }, dir, [leaf]);
        var skillClear = placedLabel(leaf.savedLabel, skillAuto);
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
      var radius = leafReach(leaf);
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
    frameWork.badgeWrites += 1;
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
    var node = svgEl('g', {
      class: 'label-badge',
      'data-key': badge.key,
      'data-kind': badge.kind,
      'data-id': badge.id,
      'data-skill': badge.skillId || '',
      role: 'button',
      tabindex: '0',
      'pointer-events': 'auto'
    });
    node.appendChild(svgEl('rect', { class: 'badge-back' }));
    node.appendChild(svgEl('path', { class: 'badge-icon', fill: 'none' }));
    var text = svgEl('text', {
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
    return svgEl('g', { class: 'label-layer', 'data-level': String(level) });
  }

  function syncLabelLayers(world, model, options) {
    if (!world || !model) return;
    var zoom = options && options.zoom || 1;
    var px = featurePx(model, zoom);
    var prev = shownLevel < 0 ? 0 : shownLevel;
    var next = chooseLabelLevel(px, prev);
    var reduced = !!(options && options.reducedMotion);
    if (!reduced && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) reduced = true;
    var night = labelNight();
    if (labelCache.model !== model) {
      labelCache.model = model;
      labelCache.built = {};
    }
    var packed = labelCache.built[next];
    if (!packed || packed.zoom !== zoom || packed.measureGen !== measureGen) {
      /* Close zoom levels have one badge per leaf. Place the ones that can
         overlap this view now, and place the rest when the camera reaches them,
         so a zoom step does not collide the whole tree. */
      packed = next >= 2
        ? badgeSources(model, next, zoom, options && options.labels)
        : packBadges(model, next, zoom, options && options.labels);
      packed.measureGen = measureGen;
      labelCache.built[next] = packed;
    }
    if (next >= 2) placeVisibleBadges(packed, options && options.view, zoom);
    var visible = badgesInView(packed, options && options.view, zoom);
    var host = world.querySelector('#labelLayers');
    if (!host) {
      host = svgEl('g', { id: 'labelLayers' });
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
      shownLevel = next;
    }
    var current = host.querySelector('.label-layer:last-child');
    if (shownLevel < 0 || !current) {
      snapLayer();
      return;
    }
    if (reduced) {
      if (next !== shownLevel || host.children.length !== 1) snapLayer();
      else fillLayer(current, visible, zoom, night);
      return;
    }
    if (next !== shownLevel) {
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
      shownLevel = next;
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
    var nodes = indexNodes(world);
    var shoots = model.shoots || [];
    var only = options && options.onlySkill;
    if (options && options.scaleLod) {
      var liveIndex = worldIndex(world);
      var mountedKeys = Object.keys(liveIndex.leaves);
      for (var mi = 0; mi < mountedKeys.length; mi++) {
        var liveNode = liveIndex.leaves[mountedKeys[mi]];
        var liveKey = mountedKeys[mi];
        var liveLeaf = model.leafIndex && model.leafIndex.byKey ? model.leafIndex.byKey[liveKey] : null;
        if (!liveLeaf || (only && liveLeaf.skillId !== only)) continue;
        var liveShoot = leafShoot(model, liveLeaf);
        var liveState = leafState(options, liveShoot, liveLeaf.index);
        if (liveNode.getAttribute('data-state') === liveState) continue;
        changed = true;
        liveNode.setAttribute('data-state', liveState);
        liveNode.setAttribute('class', 'leaf leaf-' + liveState);
        writeLeafPose(liveNode, liveLeaf);
        fillLeafArt(liveNode, liveState, leafDrawScale(liveLeaf), liveNode.getAttribute('data-lod') === '1');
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
          var state = leafState(options, shoot, leaf.index);
          if (node.getAttribute('data-state') === state) continue;
          changed = true;
          node.setAttribute('data-state', state);
          node.setAttribute('class', 'leaf leaf-' + state);
          writeLeafPose(node, leaf);
          fillLeafArt(node, state, leafDrawScale(leaf), node.getAttribute('data-lod') === '1');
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
      layer = svgEl('g', { id: 'ginkgoTargets', 'pointer-events': 'none' });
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
    var index = worldIndex(world);
    var leaves = index.bySkill[id] || [];
    if (!leaves.length && index.leaves[id]) leaves = [index.leaves[id]];
    if (leaves.length) {
      for (var n = 0; n < leaves.length; n++) {
        var leaf = leaves[n];
        var x = parseFloat(leaf.getAttribute('data-wx'));
        var y = parseFloat(leaf.getAttribute('data-wy'));
        var r = parseFloat(leaf.getAttribute('data-wr'));
        if (!isFinite(x) || !isFinite(y)) continue;
        layer.appendChild(svgEl('circle', {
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
      layer.appendChild(svgEl('circle', {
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


  /**
   * Map a displayed leaf state onto one of the six decorative states.
   * Ready shares the closed green bud with unpracticed, and decorative
   * leaves never sparkle, so ready counts join unpracticed.
   * `state` is the string `leafState` returns. Returns a key in DECOR_STATES.
   */
  function decorStateKey(state) {
    var key = stageGeometry(state).key;
    if (key === 'ready') return 'unpracticed';
    if (DECOR_STATES.indexOf(key) < 0) return 'level2';
    return key;
  }

  function decorBlankCounts() {
    return { soon: 0, unpracticed: 0, practiced: 0, level1: 0, level2: 0, mastered: 0 };
  }

  /**
   * Count the six states the real leaves are showing.
   * `model` is a layout result and `options.states` is the same map `draw` uses.
   * Returns a count object. An empty tree counts nothing.
   */
  function decorSourceCounts(model, options) {
    if (model && model._decorSource && model._decorStatesRef === (options && options.states)) {
      return model._decorSource;
    }
    var counts = decorBlankCounts();
    var shoots = model && model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var leaves = shoots[s].leaves || [];
      for (var i = 0; i < leaves.length; i++) {
        counts[decorStateKey(leafState(options, shoots[s], leaves[i].index))] += 1;
      }
    }
    if (model) {
      model._decorSource = counts;
      model._decorStatesRef = options && options.states;
    }
    return counts;
  }

  /**
   * Stable seed for decorative placement.
   * `learner` is the signed-in id, or '' when signed out. Leaf keys keep the
   * same learner on the same tree from reshuffling. Returns an unsigned hash.
   */
  function decorSeed(model, learner) {
    var h = mixHash(0x811c9dc5, learner || '');
    var shoots = model && model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      h = mixHash(h, shoots[s].id);
      h = mixHash(h, shoots[s].course || '');
      var leaves = shoots[s].leaves || [];
      for (var i = 0; i < leaves.length; i++) h = mixHash(h, leaves[i].key);
    }
    return h >>> 0;
  }

  /**
   * Deal `n` decorative states so the counts follow `source`.
   * Largest remainder keeps the ratio, then a seeded shuffle assigns which
   * leaf receives which state. `rand` is a mulberry32 stream. Returns an array.
   */
  function decorDeal(n, source, rand) {
    var deck = [];
    if (!(n > 0)) return deck;
    var total = 0;
    for (var i = 0; i < DECOR_STATES.length; i++) total += source[DECOR_STATES[i]] || 0;
    var parts = [];
    var used = 0;
    for (var s = 0; s < DECOR_STATES.length; s++) {
      var exact = total > 0 ? n * ((source[DECOR_STATES[s]] || 0) / total) : n / DECOR_STATES.length;
      var take = Math.floor(exact);
      parts.push({ key: DECOR_STATES[s], exact: exact, n: take, index: s });
      used += take;
    }
    var rest = parts.slice().sort(function (a, b) {
      var gap = (b.exact - b.n) - (a.exact - a.n);
      if (gap) return gap;
      return a.index - b.index;
    });
    var cursor = 0;
    while (used < n) {
      rest[cursor % rest.length].n += 1;
      used += 1;
      cursor += 1;
    }
    for (var p = 0; p < parts.length; p++) {
      for (var c = 0; c < parts[p].n; c++) deck.push(parts[p].key);
    }
    for (var j = deck.length - 1; j > 0; j--) {
      var swap = Math.floor(rand() * (j + 1));
      var tmp = deck[j];
      deck[j] = deck[swap];
      deck[swap] = tmp;
    }
    return deck;
  }

  /**
   * Wide pad around a course or limb label anchor.
   * `clear` is a labelClear point and `chars` is the label length.
   * Returns a world box, or null when the anchor is missing.
   */
  function decorLabelPad(clear, chars) {
    if (!clear || !isFinite(clear.x) || !isFinite(clear.y)) return null;
    var span = 24 + (chars || 1) * 16;
    var x0 = clear.ox < 0 ? clear.x - span : clear.x - 6;
    var x1 = clear.ox < 0 ? clear.x + 6 : clear.x + span;
    return { x0: x0, y0: clear.y - 22, x1: x1, y1: clear.y + 18 };
  }

  /**
   * Spatial index of disks and pads decorative leaves must miss.
   * `cell` is the bin size in world units. Returns `{ addDisk, addPad, blocked }`.
   */
  function decorIndex(cell) {
    var bins = Object.create(null);
    var disks = [];
    var pads = [];
    function cover(x0, y0, x1, y1, fn) {
      var ix0 = Math.floor(x0 / cell);
      var ix1 = Math.floor(x1 / cell);
      var iy0 = Math.floor(y0 / cell);
      var iy1 = Math.floor(y1 / cell);
      for (var ix = ix0; ix <= ix1; ix++) {
        for (var iy = iy0; iy <= iy1; iy++) fn(ix + ':' + iy);
      }
    }
    function push(key, item) {
      (bins[key] || (bins[key] = [])).push(item);
    }
    return {
      addDisk: function (disk) {
        var index = disks.length;
        disks.push(disk);
        cover(disk.x - disk.r, disk.y - disk.r, disk.x + disk.r, disk.y + disk.r, function (key) {
          push(key, { kind: 'd', i: index });
        });
      },
      addPad: function (pad) {
        var index = pads.length;
        pads.push(pad);
        cover(pad.x0, pad.y0, pad.x1, pad.y1, function (key) {
          push(key, { kind: 'p', i: index });
        });
      },
      blocked: function (x, y, r) {
        var seenD = Object.create(null);
        var seenP = Object.create(null);
        var hit = false;
        cover(x - r, y - r, x + r, y + r, function (key) {
          var list = bins[key];
          if (!list || hit) return;
          for (var n = 0; n < list.length; n++) {
            var item = list[n];
            if (item.kind === 'd') {
              if (seenD[item.i]) continue;
              seenD[item.i] = 1;
              var disk = disks[item.i];
              if (Math.hypot(disk.x - x, disk.y - y) < disk.r + r) hit = true;
            } else {
              if (seenP[item.i]) continue;
              seenP[item.i] = 1;
              var pad = pads[item.i];
              if (x >= pad.x0 - r && x <= pad.x1 + r && y >= pad.y0 - r && y <= pad.y1 + r) hit = true;
            }
          }
        });
        return hit;
      }
    };
  }

  /**
   * Blockers for real leaves and for label anchors the badges sit on.
   * `model` is a layout result. Returns a decorIndex.
   */
  function decorBlocks(model) {
    var index = decorIndex(28);
    var shoots = model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      var leaves = shoot.leaves || [];
      var shootPad = decorLabelPad(shoot.labelClear, String(shoot.course || shoot.id || '').length + 2);
      if (shootPad) index.addPad(shootPad);
      for (var i = 0; i < leaves.length; i++) {
        var leaf = leaves[i];
        var fan = leafFanPoint(leaf);
        var reach = leaf.clearRadius > 0 ? leaf.clearRadius * 0.72 : Math.abs(leafDrawScale(leaf)) * DECOR_REAL_REACH;
        if (!(reach > 1)) reach = 4;
        var outward = leaf.outward || { x: 1, y: 0 };
        var skillClear = labelClearPoint({ x: leaf.x, y: leaf.y }, outward, [leaf]);
        /* A corridor from the petiole through the fan to the badge anchor.
           Lateral gaps between twigs stay open. */
        for (var step = 0; step <= 4; step++) {
          var u = step / 4;
          index.addDisk({
            x: leaf.x + (skillClear.x - leaf.x) * u,
            y: leaf.y + (skillClear.y - leaf.y) * u,
            r: reach
          });
        }
      }
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        var twig = twigs[t];
        if (!twig.tip) continue;
        var chapterClear = labelClearPoint(
          twig.tip,
          labelOutward(twig.tip.x, twig.dir ? twig.dir.x : 1),
          leaves
        );
        index.addDisk({ x: chapterClear.x, y: chapterClear.y, r: 14 });
      }
    }
    var limbs = model.limbs || [];
    for (var n = 0; n < limbs.length; n++) {
      var limb = limbs[n];
      var limbPad = decorLabelPad(limb.labelClear, String(limb.discipline || limb.id || '').length);
      if (limbPad) index.addPad(limbPad);
    }
    return index;
  }

  function decorInCrown(bounds, x, y) {
    if (!bounds || !isFinite(bounds.minX)) return false;
    var margin = 3;
    return x > bounds.minX + margin && x < bounds.maxX - margin && y > bounds.minY + margin && y < bounds.maxY - margin;
  }

  /**
   * One short background twig with two or three leaves, or nothing if it hits
   * a real leaf or a label pad. `index` gains the leaves that are kept.
   * Returns true when the cluster is placed.
   */
  function decorTryCluster(index, bounds, leaves, twigs, origin, dir, twigLen, leafScale, rand, cap) {
    if (leaves.length >= cap) return false;
    var spin = (rand() * 2 - 1) * 20;
    var axis = rotateVec(norm(dir.x, dir.y), spin);
    var start = { x: origin.x, y: origin.y };
    var tip = { x: start.x + axis.x * twigLen, y: start.y + axis.y * twigLen };
    var side = norm(-axis.y, axis.x);
    var count = rand() > 0.72 ? 3 : 2;
    var made = [];
    for (var i = 0; i < count; i++) {
      if (leaves.length + made.length >= cap) break;
      var along = twigLen * (0.58 + i * 0.16);
      var lateral = (i % 2 === 0 ? 1 : -1) * twigLen * (0.08 + rand() * 0.12);
      var scale = leafScale * (0.58 + rand() * 0.22);
      var px = start.x + axis.x * along + side.x * lateral;
      var py = start.y + axis.y * along + side.y * lateral;
      var leafDir = rotateVec(axis, (i - (count - 1) / 2) * 16);
      var rot = Math.atan2(leafDir.y, leafDir.x) * 180 / Math.PI + 90;
      var leaf = { x: px, y: py, rot: rot, scale: scale };
      var fan = leafUserPoint(leaf, 0, -34);
      var reach = Math.abs(scale) * DECOR_SELF_REACH;
      if (!decorInCrown(bounds, fan.x, fan.y) || !decorInCrown(bounds, px, py)) continue;
      if (index.blocked(fan.x, fan.y, reach) || index.blocked(px, py, reach * 0.35)) continue;
      leaf.fanX = fan.x;
      leaf.fanY = fan.y;
      leaf.reach = reach;
      made.push(leaf);
    }
    if (!made.length) return false;
    if (index.blocked((start.x + tip.x) / 2, (start.y + tip.y) / 2, 2)) return false;
    twigs.push({ x0: start.x, y0: start.y, x1: tip.x, y1: tip.y });
    for (var m = 0; m < made.length; m++) {
      leaves.push(made[m]);
      index.addDisk({ x: made[m].fanX, y: made[m].fanY, r: made[m].reach });
    }
    return true;
  }

  /**
   * Crown box for decorative placement.
   * Live `model.bounds` grows with the current leaf stage. This box uses the
   * full fan reach (`clearRadius`) so a progress update does not accept or
   * reject a different set of candidates. Returns a bounds object, or null.
   */
  function decorCrownBox(model) {
    if (!model) return null;
    var box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var any = false;
    function add(x, y, r) {
      if (!isFinite(x) || !isFinite(y)) return;
      if (!(r > 0)) r = 0;
      any = true;
      if (x - r < box.minX) box.minX = x - r;
      if (y - r < box.minY) box.minY = y - r;
      if (x + r > box.maxX) box.maxX = x + r;
      if (y + r > box.maxY) box.maxY = y + r;
    }
    var trunk = model.trunk;
    if (trunk) {
      add(0, 0, trunk.base_half_width || 0);
      add(0, -(trunk.height || 0), trunk.top_half_width || 0);
    }
    var limbs = model.limbs || [];
    for (var i = 0; i < limbs.length; i++) {
      var limb = limbs[i];
      if (limb.base) add(limb.base.x, limb.base.y, 0);
      if (limb.mid) add(limb.mid.x, limb.mid.y, 0);
      if (limb.tip) add(limb.tip.x, limb.tip.y, 0);
      if (limb.labelClear) add(limb.labelClear.x, limb.labelClear.y, 0);
    }
    var shoots = model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      if (shoot.base) add(shoot.base.x, shoot.base.y, 0);
      if (shoot.tip) add(shoot.tip.x, shoot.tip.y, 0);
      if (shoot.labelClear) add(shoot.labelClear.x, shoot.labelClear.y, 0);
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        if (twigs[t].base) add(twigs[t].base.x, twigs[t].base.y, 0);
        if (twigs[t].tip) add(twigs[t].tip.x, twigs[t].tip.y, 0);
      }
      var leaves = shoot.leaves || [];
      for (var n = 0; n < leaves.length; n++) {
        var leaf = leaves[n];
        var reach = leaf.clearRadius > 0 ? leaf.clearRadius : leafRadiusOf(leaf.scale, 'green');
        add(leaf.x, leaf.y, reach);
      }
    }
    if (!any || !isFinite(box.minX)) return model.bounds || null;
    return box;
  }

  function decorCrownKey(box) {
    if (!box || !isFinite(box.minX)) return '0';
    return [box.minX, box.minY, box.maxX, box.maxY].map(function (n) { return n.toFixed(2); }).join(',');
  }

  /**
   * Place decorative twigs in the open parts of the crown.
   * `rand` is the position stream, so a later state shuffle cannot move them.
   * The crown is `decorCrownBox`, not `model.bounds`, so stage radii cannot
   * change which candidates are kept. Returns `{ leaves, twigs }`.
   * Leaves do not yet have states.
   */
  function placeDecorative(model, rand) {
    var leaves = [];
    var twigs = [];
    var bounds = decorCrownBox(model);
    var shoots = model && model.shoots || [];
    if (!shoots.length || !bounds) return { leaves: leaves, twigs: twigs };
    var index = decorBlocks(model);
    var style = model.style || STYLE_DEFAULTS;
    var treeSize = style.tree_size > 0 ? style.tree_size : 1;
    var twigMul = style.twig_length > 0 ? style.twig_length : STYLE_DEFAULTS.twig_length;
    var baseTwig = METRICS.twigLength * treeSize * twigMul;
    var leafScale = modelLeafScale(model);
    var realCount = 0;
    for (var n = 0; n < shoots.length; n++) realCount += (shoots[n].leaves || []).length;
    var cap = Math.max(8, Math.min(180, Math.round(Math.max(realCount, 4) * 0.85)));
    var thickness = (style.twig_thickness > 0 ? style.twig_thickness : 1) * treeSize;
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      if (!shoot.base || !shoot.dir || !(shoot.length > 0)) continue;
      var side = norm(-shoot.dir.y, shoot.dir.x);
      var ranked = (shoot.twigs || []).slice().sort(function (a, b) {
        var da = (a.base.x - shoot.base.x) * shoot.dir.x + (a.base.y - shoot.base.y) * shoot.dir.y;
        var db = (b.base.x - shoot.base.x) * shoot.dir.x + (b.base.y - shoot.base.y) * shoot.dir.y;
        return da - db;
      });
      var marks = [{ dist: shoot.length * 0.14, dir: null }];
      for (var twigIndex = 0; twigIndex < ranked.length; twigIndex++) {
        var realTwig = ranked[twigIndex];
        if (!realTwig.base) continue;
        var dist = (realTwig.base.x - shoot.base.x) * shoot.dir.x + (realTwig.base.y - shoot.base.y) * shoot.dir.y;
        marks.push({ dist: dist, dir: realTwig.dir || null });
      }
      marks.push({ dist: shoot.length * 0.8, dir: null });
      for (var gap = 0; gap < marks.length - 1; gap++) {
        if (leaves.length >= cap) break;
        var span = marks[gap + 1].dist - marks[gap].dist;
        if (span < baseTwig * 0.28) continue;
        var at = (marks[gap].dist + marks[gap + 1].dist) / 2;
        var along = {
          x: shoot.base.x + shoot.dir.x * at,
          y: shoot.base.y + shoot.dir.y * at
        };
        var neighbor = marks[gap].dir || marks[gap + 1].dir;
        var sign = 1;
        if (neighbor) {
          var dot = neighbor.x * side.x + neighbor.y * side.y;
          sign = dot >= 0 ? -1 : 1;
        } else if (rand() < 0.5) sign = -1;
        var outward = { x: side.x * sign, y: side.y * sign };
        var twigLen = baseTwig * (0.32 + rand() * 0.12);
        var near = baseTwig * (0.36 + rand() * 0.08);
        var origin = { x: along.x + outward.x * near, y: along.y + outward.y * near };
        if (decorTryCluster(index, bounds, leaves, twigs, origin, outward, twigLen, leafScale, rand, cap)) continue;
        var far = baseTwig * (0.72 + rand() * 0.1);
        var fallback = { x: along.x + outward.x * far, y: along.y + outward.y * far };
        decorTryCluster(index, bounds, leaves, twigs, fallback, outward, twigLen, leafScale, rand, cap);
      }
    }
    var limbs = model.limbs || [];
    for (var limbIndex = 0; limbIndex < limbs.length; limbIndex++) {
      var limb = limbs[limbIndex];
      if (!limb.curve) continue;
      var onLimb = [];
      for (var k = 0; k < shoots.length; k++) {
        if (shoots[k].limb === limb.id) onLimb.push(shoots[k]);
      }
      onLimb.sort(function (a, b) { return a.t - b.t; });
      var marks = [0.18];
      for (var m = 0; m < onLimb.length; m++) marks.push(onLimb[m].t);
      marks.push(0.88);
      for (var gap = 0; gap < marks.length - 1; gap++) {
        if (leaves.length >= cap) break;
        if (marks[gap + 1] - marks[gap] < 0.14) continue;
        var at = (marks[gap] + marks[gap + 1]) / 2;
        var point = pointOnCurve(limb.curve, at);
        var tangent = tangentOnCurve(limb.curve, at);
        var perp = upwardPerp(tangent);
        var len = baseTwig * (0.34 + rand() * 0.12);
        var origin = { x: point.x + perp.x * len, y: point.y + perp.y * len };
        decorTryCluster(index, bounds, leaves, twigs, origin, perp, len, leafScale, rand, cap);
      }
    }
    for (var w = 0; w < twigs.length; w++) twigs[w].width = Math.max(1.1, 2.4 * thickness);
    return { leaves: leaves, twigs: twigs };
  }

  function decorLayoutStamp(leaves, twigs) {
    var h = 0x811c9dc5;
    for (var i = 0; i < leaves.length; i++) {
      h = mixHash(h, leaves[i].x.toFixed(2));
      h = mixHash(h, leaves[i].y.toFixed(2));
      h = mixHash(h, leaves[i].rot.toFixed(2));
      h = mixHash(h, leaves[i].scale.toFixed(4));
    }
    for (var t = 0; t < twigs.length; t++) {
      h = mixHash(h, twigs[t].x0.toFixed(2));
      h = mixHash(h, twigs[t].y0.toFixed(2));
      h = mixHash(h, twigs[t].x1.toFixed(2));
      h = mixHash(h, twigs[t].y1.toFixed(2));
    }
    return h.toString(16);
  }

  function decorStateStamp(leaves) {
    var h = 0x811c9dc5;
    for (var i = 0; i < leaves.length; i++) h = mixHash(h, leaves[i].state || '');
    return h.toString(16);
  }

  function decorBoundsOf(leaves, twigs) {
    var box = null;
    function grow(x, y, r) {
      if (!isFinite(x) || !isFinite(y)) return;
      if (!(r > 0)) r = 1;
      if (!box) box = { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
      else {
        if (x - r < box.minX) box.minX = x - r;
        if (y - r < box.minY) box.minY = y - r;
        if (x + r > box.maxX) box.maxX = x + r;
        if (y + r > box.maxY) box.maxY = y + r;
      }
    }
    for (var i = 0; i < leaves.length; i++) {
      grow(leaves[i].x, leaves[i].y, leaves[i].reach || 4);
      grow(leaves[i].fanX, leaves[i].fanY, leaves[i].reach || 4);
    }
    for (var t = 0; t < twigs.length; t++) {
      grow(twigs[t].x0, twigs[t].y0, twigs[t].width || 2);
      grow(twigs[t].x1, twigs[t].y1, twigs[t].width || 2);
    }
    if (!box) return null;
    box.minX -= 4;
    box.minY -= 4;
    box.maxX += 4;
    box.maxY += 4;
    return box;
  }

  /**
   * Plan the decorative crown for `model`.
   * `options.states` matches `draw`. `options.learner` is the signed-in id,
   * or '' for the signed-out tree. Positions depend on the tree and learner
   * only; state counts change which art each leaf uses. Returns the plan.
   */
  function decorativePlan(model, options) {
    var empty = {
      seed: 0,
      learner: '',
      opacity: DECOR_OPACITY,
      leaves: [],
      twigs: [],
      source: decorBlankCounts(),
      counts: decorBlankCounts(),
      box: null,
      layoutStamp: '0',
      stateStamp: '0'
    };
    if (!model || !model.shoots) return empty;
    options = options || {};
    var learner = options.learner || '';
    var source = decorSourceCounts(model, options);
    var seed = decorSeed(model, learner);
    var ratio = DECOR_STATES.map(function (key) { return source[key]; }).join(',');
    var memoKey = seed + '|' + poseStamp(model) + '|' + decorCrownKey(decorCrownBox(model)) + '|' + ratio;
    if (decorMemo.key === memoKey && decorMemo.plan) return decorMemo.plan;
    var placed = placeDecorative(model, mulberry32(seed));
    var deck = decorDeal(placed.leaves.length, source, mulberry32(mixHash(seed, 'states')));
    var counts = decorBlankCounts();
    for (var i = 0; i < placed.leaves.length; i++) {
      var state = deck[i] || 'level2';
      placed.leaves[i].state = state;
      counts[state] += 1;
    }
    var plan = {
      seed: seed,
      learner: learner,
      opacity: DECOR_OPACITY,
      leaves: placed.leaves,
      twigs: placed.twigs,
      source: source,
      counts: counts,
      box: decorBoundsOf(placed.leaves, placed.twigs),
      layoutStamp: decorLayoutStamp(placed.leaves, placed.twigs),
      stateStamp: decorStateStamp(placed.leaves)
    };
    decorMemo.key = memoKey;
    decorMemo.plan = plan;
    return plan;
  }

  /**
   * Zoom bucket for the decorative bitmap. A factor near 1.2 stays put.
   * `zoom` is the camera scale. Returns an integer from -2 to 3.
   */
  function decorZoomBucket(zoom) {
    var z = zoom > 0 && isFinite(zoom) ? zoom : 1;
    var bucket = Math.round(Math.log(z) / Math.LN2);
    if (bucket < -2) bucket = -2;
    if (bucket > 3) bucket = 3;
    return bucket;
  }

  function decorHex(hex, night) {
    if (!night) return hex;
    var n = parseInt(String(hex).slice(1), 16);
    if (!isFinite(n)) return hex;
    function lift(channel) {
      return Math.max(0, Math.min(255, Math.round(channel * 0.78 + 58)));
    }
    function byte(channel) {
      var text = lift(channel).toString(16);
      return text.length < 2 ? '0' + text : text;
    }
    return '#' + byte((n >> 16) & 255) + byte((n >> 8) & 255) + byte(n & 255);
  }

  function decorInk() {
    if (decorInkCache) return decorInkCache;
    var Ctor = typeof Path2D === 'function' ? Path2D : function PathStub(d) { this.d = d; };
    decorInkCache = {
      budScales: new Ctor(BUD_SCALES),
      closedScales: new Ctor(CLOSED_SCALES),
      burstScales: new Ctor(BURST_SCALES),
      burstTips: new Ctor(BURST_TIPS),
      burstPetiole: new Ctor(BURST_PETIOLE),
      halfPetiole: new Ctor(HALF_PETIOLE)
    };
    return decorInkCache;
  }

  /**
   * Paint one decorative leaf in symbol space. No glow and no sparkle.
   * `state` is one of the six keys. `night` lightens the ink on a dark sky.
   */
  function paintDecorLeaf(ctx, state, night) {
    var geom = stageGeometry(state);
    var paths = leafPaths();
    var extra = decorInk();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (geom.kind === 'fan') {
      ctx.fillStyle = decorHex(geom.fill || '#2f9a45', night);
      ctx.fill(paths.blade);
      ctx.strokeStyle = decorHex('#4a3018', night);
      ctx.lineWidth = 3.2;
      ctx.stroke(paths.petiole);
      return;
    }
    if (geom.kind === 'half') {
      ctx.fillStyle = decorHex(geom.fill || '#5eae52', night);
      ctx.fill(paths.half);
      ctx.strokeStyle = decorHex('#4a3018', night);
      ctx.lineWidth = 3.2;
      ctx.stroke(extra.halfPetiole);
      return;
    }
    if (geom.art === 'burst') {
      ctx.fillStyle = decorHex('#6ea85a', night);
      ctx.strokeStyle = decorHex('#2f6a32', night);
      ctx.lineWidth = 1.6;
      ctx.fill(extra.burstScales);
      ctx.stroke(extra.burstScales);
      ctx.fillStyle = decorHex('#b6e38a', night);
      ctx.strokeStyle = decorHex('#3d8a40', night);
      ctx.fill(extra.burstTips);
      ctx.stroke(extra.burstTips);
      ctx.strokeStyle = decorHex('#3d6b34', night);
      ctx.lineWidth = 3;
      ctx.stroke(extra.burstPetiole);
      return;
    }
    if (geom.key === 'soon') {
      ctx.fillStyle = decorHex('#8a5a32', night);
      ctx.strokeStyle = decorHex('#4a2c16', night);
      ctx.lineWidth = 2.2;
      ctx.fill(paths.bud);
      ctx.stroke(paths.bud);
      ctx.strokeStyle = decorHex('#e4c39a', night);
      ctx.lineWidth = 1.7;
      ctx.stroke(extra.budScales);
      ctx.strokeStyle = decorHex('#6b4a2a', night);
      ctx.lineWidth = 3;
      ctx.stroke(paths.budPetiole);
      return;
    }
    ctx.fillStyle = decorHex('#3f8f46', night);
    ctx.strokeStyle = decorHex('#1e5a28', night);
    ctx.lineWidth = 2.2;
    ctx.fill(paths.closed);
    ctx.stroke(paths.closed);
    ctx.strokeStyle = decorHex('#d7f5c8', night);
    ctx.lineWidth = 1.5;
    ctx.stroke(extra.closedScales);
    ctx.strokeStyle = decorHex('#2f6b32', night);
    ctx.lineWidth = 3;
    ctx.stroke(paths.closedPetiole);
  }

  function decorPixels(box, bucket) {
    var zoom = Math.pow(2, bucket);
    var w = Math.ceil((box.maxX - box.minX) * zoom);
    var h = Math.ceil((box.maxY - box.minY) * zoom);
    var edge = bucket >= 2 ? 1280 : (bucket >= 0 ? 960 : 640);
    var maxPx = 1280 * 720;
    var longEdge = Math.max(w, h);
    var scale = longEdge > edge ? edge / longEdge : 1;
    w = Math.max(2, Math.round(w * scale));
    h = Math.max(2, Math.round(h * scale));
    if (w * h > maxPx) {
      var fit = Math.sqrt(maxPx / (w * h));
      w = Math.max(2, Math.round(w * fit));
      h = Math.max(2, Math.round(h * fit));
    }
    return { w: w, h: h };
  }

  function decorCacheKey(plan, bucket, night) {
    return plan.layoutStamp + '|' + plan.stateStamp + '|' + bucket + '|' + (night ? 'n' : 'd');
  }

  /**
   * Rasterize `plan` once. The caller caches the canvas by zoom bucket.
   * `bucket` selects the pixel cap and `night` selects the ink.
   * Returns `{ canvas, box, bucket, night, opacity, pixels }`.
   */
  function buildDecorEntry(plan, bucket, night) {
    var px = decorPixels(plan.box, bucket);
    var canvas = document.createElement('canvas');
    canvas.width = px.w;
    canvas.height = px.h;
    canvas.setAttribute('data-decor', '1');
    var ctx = canvas.getContext('2d');
    var bw = plan.box.maxX - plan.box.minX;
    var bh = plan.box.maxY - plan.box.minY;
    var opacity = night ? DECOR_OPACITY_NIGHT : DECOR_OPACITY;
    ctx.setTransform(px.w / bw, 0, 0, px.h / bh, -plan.box.minX * px.w / bw, -plan.box.minY * px.h / bh);
    ctx.globalAlpha = opacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = decorHex(night ? '#c4a07a' : '#9a6840', false);
    for (var t = 0; t < plan.twigs.length; t++) {
      var twig = plan.twigs[t];
      ctx.lineWidth = twig.width || 2;
      ctx.beginPath();
      ctx.moveTo(twig.x0, twig.y0);
      ctx.lineTo(twig.x1, twig.y1);
      ctx.stroke();
    }
    for (var i = 0; i < plan.leaves.length; i++) {
      var leaf = plan.leaves[i];
      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.rot * Math.PI / 180);
      ctx.scale(leaf.scale, leaf.scale);
      paintDecorLeaf(ctx, leaf.state, night);
      ctx.restore();
    }
    return {
      canvas: canvas,
      box: plan.box,
      bucket: bucket,
      night: !!night,
      opacity: opacity,
      pixels: px.w * px.h
    };
  }

  function decorStateOf(svg) {
    if (!decorStates || !svg) return null;
    var state = decorStates.get(svg);
    if (!state) {
      state = {
        entries: [],
        builds: 0,
        token: 0,
        pending: '',
        plan: null,
        enabled: false,
        wantKey: ''
      };
      decorStates.set(svg, state);
    }
    return state;
  }

  function findDecorEntry(state, key) {
    if (!state) return null;
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].key === key) return state.entries[i];
    }
    return null;
  }

  function rememberDecorEntry(state, entry) {
    state.entries.push(entry);
    while (state.entries.length > DECOR_CACHE_MAX) {
      var victim = -1;
      for (var i = 0; i < state.entries.length; i++) {
        var item = state.entries[i];
        if (item === entry) continue;
        if (item.canvas && item.canvas.parentNode) continue;
        victim = i;
        break;
      }
      if (victim < 0) break;
      var drop = state.entries.splice(victim, 1)[0];
      if (drop.canvas) {
        drop.canvas.width = 0;
        drop.canvas.height = 0;
      }
    }
  }

  function decorPanToken(svg) {
    var state = svg && decorStates && decorStates.get(svg);
    if (!state || !state.enabled || !state.plan) return '0';
    return state.plan.layoutStamp + '.' + state.plan.stateStamp;
  }

  function removeDecor(svg) {
    var host = svg && svg.querySelector && svg.querySelector('#decorLayer');
    if (host && host.parentNode) host.parentNode.removeChild(host);
  }

  function fitDecorFrame(host, box) {
    host.setAttribute('data-x0', box.minX.toFixed(2));
    host.setAttribute('data-y0', box.minY.toFixed(2));
    host.setAttribute('data-x1', box.maxX.toFixed(2));
    host.setAttribute('data-y1', box.maxY.toFixed(2));
    var fo = host.querySelector('foreignObject');
    if (!fo) {
      fo = svgEl('foreignObject', { 'pointer-events': 'none' });
      host.appendChild(fo);
    }
    fo.setAttribute('x', String(box.minX));
    fo.setAttribute('y', String(box.minY));
    fo.setAttribute('width', String(Math.max(1, box.maxX - box.minX)));
    fo.setAttribute('height', String(Math.max(1, box.maxY - box.minY)));
    fo.setAttribute('pointer-events', 'none');
    return fo;
  }

  /**
   * Keep the decorative host behind `#treeWorld` and cull it like a twig.
   * A pan bitmap hides it with `data-pan` so the snapshot is not drawn twice.
   */
  function cullDecorHost(host, view) {
    if (!host) return;
    var outside = !!(view && boxOutside(view, host));
    if (outside) host.setAttribute('data-culled', '1');
    else host.removeAttribute('data-culled');
    if (host.getAttribute('data-pan') === '1' || outside) host.setAttribute('display', 'none');
    else host.removeAttribute('display');
  }

  function ensureDecorHost(svg, world, plan) {
    var parent = world.parentNode || svg;
    var host = parent.querySelector('#decorLayer');
    if (!host) {
      host = svgEl('g', {
        id: 'decorLayer',
        class: 'decor-layer',
        'pointer-events': 'none',
        'aria-hidden': 'true'
      });
      host.style.pointerEvents = 'none';
    }
    if (host.parentNode !== parent || host.nextSibling !== world) parent.insertBefore(host, world);
    fitDecorFrame(host, plan.box);
    host.setAttribute('data-layout', plan.layoutStamp);
    host.setAttribute('data-states', plan.stateStamp);
    host.setAttribute('pointer-events', 'none');
    return host;
  }

  function mountDecorCanvas(svg, entry) {
    var host = svg.querySelector('#decorLayer');
    if (!host || !entry || !entry.canvas) return;
    var fo = host.querySelector('foreignObject') || fitDecorFrame(host, entry.box);
    var canvas = entry.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    var shown = fo.querySelectorAll('canvas');
    for (var i = 0; i < shown.length; i++) {
      if (shown[i] !== canvas && shown[i].parentNode) shown[i].parentNode.removeChild(shown[i]);
    }
    if (canvas.parentNode !== fo) fo.appendChild(canvas);
    host.setAttribute('data-ready', '1');
    host.setAttribute('data-bucket', String(entry.bucket));
    host.setAttribute('data-night', entry.night ? '1' : '0');
    host.setAttribute('data-opacity', String(entry.opacity));
    host.setAttribute('data-key', entry.key || '');
  }

  function setDecorPanHidden(svg, hidden) {
    var host = svg && svg.querySelector && svg.querySelector('#decorLayer');
    if (!host) return;
    if (hidden) {
      host.setAttribute('data-pan', '1');
      host.setAttribute('display', 'none');
      return;
    }
    host.removeAttribute('data-pan');
    cullDecorHost(host, null);
  }

  /**
   * Bitmap for this svg, plan, bucket, and night, building it on a miss.
   * Returns the cache entry, or null when there is nothing to paint.
   */
  function decorBitmapFor(svg, bucket, night) {
    var state = decorStateOf(svg);
    if (!state || !state.enabled || !state.plan || !state.plan.box || !state.plan.leaves.length) return null;
    if (typeof document === 'undefined') return null;
    var key = decorCacheKey(state.plan, bucket, night);
    var hit = findDecorEntry(state, key);
    if (hit) return hit;
    var entry = buildDecorEntry(state.plan, bucket, night);
    entry.key = key;
    state.builds += 1;
    rememberDecorEntry(state, entry);
    return entry;
  }

  function scheduleDecorBuild(svg, bucket, night, key) {
    var state = decorStateOf(svg);
    if (!state || state.pending === key || findDecorEntry(state, key)) return;
    state.token += 1;
    var token = state.token;
    state.pending = key;
    setTimeout(function () {
      if (!state || state.token !== token || state.pending !== key) return;
      state.pending = '';
      if (typeof document !== 'undefined' && document.hidden) return;
      var entry = decorBitmapFor(svg, bucket, night);
      if (!entry || state.wantKey !== key) return;
      mountDecorCanvas(svg, entry);
    }, 0);
  }

  /**
   * Mount the decorative layer for this draw, or remove it when decor is off.
   * The bitmap build is scheduled so a zoom step does not rasterize inline.
   * `options.decor === true` turns the layer on. Other draws leave it off.
   */
  function syncDecorative(svg, world, model, options) {
    var state = decorStateOf(svg);
    if (!state || !world) return;
    if (!options || options.decor !== true || !model) {
      state.enabled = false;
      state.plan = null;
      state.wantKey = '';
      removeDecor(svg);
      return;
    }
    var plan = decorativePlan(model, options);
    state.enabled = true;
    state.plan = plan;
    if (!plan.leaves.length || !plan.box) {
      state.wantKey = '';
      removeDecor(svg);
      return;
    }
    var bucket = decorZoomBucket(options.zoom || 1);
    var night = labelNight();
    var key = decorCacheKey(plan, bucket, night);
    state.wantKey = key;
    var host = ensureDecorHost(svg, world, plan);
    cullDecorHost(host, options.view);
    var hit = findDecorEntry(state, key);
    if (hit) mountDecorCanvas(svg, hit);
    else if (host.getAttribute('data-key') !== key) host.setAttribute('data-ready', '0');
    if (!hit) scheduleDecorBuild(svg, bucket, night, key);
  }

  /**
   * Rasterize and mount the decorative bitmap for `options.zoom`.
   * Resolves true when a bitmap is showing. A second call in the same bucket,
   * with the same layout, ratio, and night mode, does not paint again.
   */
  function ensureDecor(svg, model, options) {
    if (!svg || !model) return Promise.resolve(false);
    var world = svg.querySelector('#treeWorld');
    if (!world) return Promise.resolve(false);
    options = options || {};
    var opts = {};
    Object.keys(options).forEach(function (key) { opts[key] = options[key]; });
    opts.decor = true;
    syncDecorative(svg, world, model, opts);
    var state = decorStateOf(svg);
    if (!state || !state.wantKey || !state.plan || !state.plan.box) return Promise.resolve(false);
    state.token += 1;
    state.pending = '';
    var night = labelNight();
    var entry = decorBitmapFor(svg, decorZoomBucket(opts.zoom || 1), night);
    if (!entry) return Promise.resolve(false);
    mountDecorCanvas(svg, entry);
    var host = svg.querySelector('#decorLayer');
    if (host) cullDecorHost(host, opts.view);
    return Promise.resolve(true);
  }

  /**
   * Read the mounted decorative layer for tests.
   * `svg` is the tree svg. Returns null when decor was never enabled.
   */
  function decorSnapshot(svg) {
    var state = svg && decorStates && decorStates.get(svg);
    if (!state || !state.plan) return null;
    var host = svg.querySelector('#decorLayer');
    var leaves = [];
    for (var i = 0; i < state.plan.leaves.length; i++) {
      var leaf = state.plan.leaves[i];
      leaves.push({
        x: leaf.x,
        y: leaf.y,
        rot: leaf.rot,
        scale: leaf.scale,
        state: leaf.state,
        fanX: leaf.fanX,
        fanY: leaf.fanY
      });
    }
    return {
      leaves: leaves,
      twigs: state.plan.twigs.length,
      source: state.plan.source,
      counts: state.plan.counts,
      layoutStamp: state.plan.layoutStamp,
      stateStamp: state.plan.stateStamp,
      opacity: host ? host.getAttribute('data-opacity') : '',
      pointerEvents: host ? (host.getAttribute('pointer-events') || '') : '',
      ready: host ? host.getAttribute('data-ready') : '',
      night: host ? host.getAttribute('data-night') : '',
      bucket: host ? host.getAttribute('data-bucket') : '',
      culled: host ? host.getAttribute('data-culled') === '1' : false,
      sparkles: host ? host.querySelectorAll('.sparkle, [data-sparkle]').length : 0,
      leafNodes: host ? host.querySelectorAll('.leaf').length : 0,
      builds: state.builds,
      entries: state.entries.length
    };
  }

  /**
   * Draw the decorative bitmap under the tree raster.
   * `canvas` is the overview bitmap, `panBox` its world box, `entry` the decor cache.
   */
  function compositeDecor(canvas, panBox, entry) {
    if (!canvas || !panBox || !entry || !entry.canvas || !entry.box) return;
    if (!(canvas.width > 0) || !(entry.canvas.width > 0)) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var held = document.createElement('canvas');
    held.width = canvas.width;
    held.height = canvas.height;
    var heldCtx = held.getContext('2d');
    if (!heldCtx) return;
    heldCtx.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var pw = panBox.maxX - panBox.minX;
    var ph = panBox.maxY - panBox.minY;
    if (!(pw > 0) || !(ph > 0)) {
      ctx.drawImage(held, 0, 0);
      held.width = 0;
      held.height = 0;
      return;
    }
    var dx = (entry.box.minX - panBox.minX) / pw * canvas.width;
    var dy = (entry.box.minY - panBox.minY) / ph * canvas.height;
    var dw = (entry.box.maxX - entry.box.minX) / pw * canvas.width;
    var dh = (entry.box.maxY - entry.box.minY) / ph * canvas.height;
    ctx.drawImage(entry.canvas, dx, dy, dw, dh);
    ctx.drawImage(held, 0, 0);
    held.width = 0;
    held.height = 0;
  }

  function draw(svg, model, options) {
    if (!model) return;
    frameWork.draws += 1;
    if (model.style && isFinite(model.style.tree_size)) svg.setAttribute('data-tree-size', String(model.style.tree_size));
    var defs = ensureDefs(svg);
    syncGoldGlow(svg, modelLeafScale(model));
    ensureWood(defs);
    alignWood(defs, model.trunk);
    var world = svg.querySelector('#treeWorld');
    if (!world) return;
    var focusKey = badgeFocusKey(world);
    var ident = identityStamp(model, options);
    var pose = poseStamp(model);
    if (world.dataset.ident !== ident) {
      rebuildWorld(world, model, options);
      world.dataset.ident = ident;
      world.dataset.pose = pose;
    } else if (world.dataset.pose !== pose) {
      world.dataset.target = '';
      if (!updatePoses(world, model)) {
        rebuildWorld(world, model, options);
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
        refreshChangedLeaves(world, model, options);
      }
      scaleLabels(world, zoomNow);
      if (stateGen) world.dataset.stateGen = stateGen;
    }
    if (options && options.scaleLod && root.GinkgoScale) {
      syncScaleLod(svg, world, model, options);
    } else {
      cullAndLod(world, options);
    }
    if (options && options.labelLayers) {
      if (world.dataset.labelsHidden !== '1') {
        var plain = world.querySelectorAll('.tree-label');
        for (var pi = 0; pi < plain.length; pi++) {
          if (plain[pi].getAttribute('data-role') === 'short-label') continue;
          if (plain[pi].getAttribute('display') !== 'none') plain[pi].setAttribute('display', 'none');
        }
        world.dataset.labelsHidden = '1';
      }
      syncLabelLayers(world, model, options);
    }
    syncDecorative(svg, world, model, options || {});
    restoreBadgeFocus(world, focusKey);
    applyTargetHighlight(world, options && options.selected, model);
    syncSparkles(svg);
  }

  function cull(svg, options) {
    var world = svg && svg.querySelector('#treeWorld');
    if (!world) return;
    scaleLabels(world, options && options.zoom);
    cullAndLod(world, options || {});
    syncSparkles(svg);
  }

  function drawSky(svg, width, height) {
    var sky = svg.querySelector('#sky');
    if (!sky) return;
    while (sky.firstChild) sky.removeChild(sky.firstChild);
    sky.appendChild(svgEl('rect', {
      class: 'sky-hit',
      x: '0',
      y: '0',
      width: String(width || 1),
      height: String(height || 1),
      fill: 'transparent'
    }));
    var rand = mulberry32(0x91a2c3);
    var count = 150;
    for (var i = 0; i < count; i++) {
      var x = rand() * (width || 1);
      var y = rand() * (height || 1);
      var bright = rand();
      sky.appendChild(svgEl('circle', {
        class: 'star',
        cx: x.toFixed(1),
        cy: y.toFixed(1),
        r: (bright > 0.92 ? 1.5 : 0.7 + rand() * 0.5).toFixed(2),
        fill: '#f7f1e4',
        opacity: (0.18 + bright * 0.45).toFixed(2)
      }));
    }
  }

  var sparkle = {
    raf: 0,
    starts: 0,
    svg: null,
    paused: false,
    held: false,
    listening: false,
    mq: null,
    reason: ''
  };

  function motionReduced() {
    return !!(sparkle.mq && sparkle.mq.matches);
  }

  function tearDownSparkles(reason) {
    if (sparkle.raf) {
      cancelAnimationFrame(sparkle.raf);
      sparkle.raf = 0;
    }
    sparkle.paused = false;
    sparkle.reason = reason || '';
    if (typeof document === 'undefined') return;
    var groups = document.querySelectorAll('#tree .bud-sparkles');
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].parentNode) groups[i].parentNode.removeChild(groups[i]);
    }
  }

  function ensureSparkleListeners() {
    if (sparkle.listening || typeof document === 'undefined' || typeof window === 'undefined') return;
    sparkle.listening = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) tearDownSparkles('hidden');
      else syncSparkles(sparkle.svg);
    });
    window.addEventListener('pagehide', function () { tearDownSparkles('pagehide'); });
    window.addEventListener('pageshow', function () { syncSparkles(sparkle.svg); });
    if (typeof window.matchMedia !== 'function') return;
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    sparkle.mq = mq;
    var onMotion = function () {
      if (mq.matches) {
        sparkle.paused = true;
        if (sparkle.raf) {
          cancelAnimationFrame(sparkle.raf);
          sparkle.raf = 0;
        }
        sparkle.reason = 'reduced-motion';
        if (sparkle.svg && !document.hidden) freezeSparkles();
      } else {
        sparkle.paused = false;
        syncSparkles(sparkle.svg);
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onMotion);
    else if (mq.addListener) mq.addListener(onMotion);
  }

  function sparkleSprite(scale, dpr, treeSize) {
    var bucket = scaleBucket(scale, dpr, treeSize);
    var key = bucket + ':' + (Math.round((dpr || 1) * 100) / 100);
    if (spriteCache[key]) return spriteCache[key];
    var keys = Object.keys(spriteCache);
    if (keys.length >= 16) delete spriteCache[keys[0]];
    var px = Math.max(4, Math.min(48, Math.round(8 * (dpr || 1))));
    var canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    var ctx = canvas.getContext('2d');
    var sprite = { url: '', bucket: bucket, px: px };
    if (ctx) {
      var g = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
      g.addColorStop(0, 'rgba(255, 252, 230, 1)');
      g.addColorStop(0.45, 'rgba(210, 245, 170, 0.9)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, px, px);
      sprite.url = canvas.toDataURL();
    }
    spriteCache[key] = sprite;
    return sprite;
  }

  function visibleFloatBuds(svg) {
    if (!svg) return [];
    var nodes = svg.querySelectorAll('.leaf[data-sparkle="float"]');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var leaf = nodes[i];
      var group = leaf.querySelector('.bud-sparkles');
      if (leaf.getAttribute('data-culled') === '1') {
        if (group && group.parentNode) group.parentNode.removeChild(group);
        continue;
      }
      if (out.length >= 36) {
        if (group && group.parentNode) group.parentNode.removeChild(group);
        continue;
      }
      out.push(leaf);
    }
    return out;
  }

  function clearStaleSparkles(svg) {
    var groups = svg.querySelectorAll('.bud-sparkles');
    for (var i = 0; i < groups.length; i++) {
      var leaf = groups[i].parentNode;
      if (!leaf || leaf.getAttribute('data-sparkle') !== 'float' || leaf.getAttribute('data-culled') === '1') {
        leaf.removeChild(groups[i]);
      }
    }
  }

  function ensureParticles(leaf, sprite) {
    var group = leaf.querySelector('.bud-sparkles');
    var scale = leaf.getAttribute('data-scale') || '1';
    var token = sprite.bucket + ':' + sprite.px;
    if (group && group.getAttribute('data-bucket') === token && group.childNodes.length) {
      group.setAttribute('transform', 'scale(' + scale + ')');
      return group;
    }
    if (group && group.parentNode) group.parentNode.removeChild(group);
    group = svgEl('g', {
      class: 'bud-sparkles',
      'data-bucket': token,
      transform: 'scale(' + scale + ')',
      'pointer-events': 'none'
    });
    var key = leaf.getAttribute('data-leaf') || leaf.getAttribute('data-skill') || 'leaf';
    var seed = hashString(key) / 4294967296;
    for (var i = 0; i < 4; i++) {
      var phase = (seed + i * 0.23) % 1;
      var dot = svgEl('image', {
        class: 'bud-sparkle',
        'data-phase': phase.toFixed(4),
        href: sprite.url,
        width: '7',
        height: '7',
        x: '0',
        y: '-16',
        opacity: '0',
        'pointer-events': 'none'
      });
      group.appendChild(dot);
    }
    leaf.appendChild(group);
    return group;
  }

  function stepSparkles(now) {
    if (!sparkle.svg) return;
    var nodes = sparkle.svg.querySelectorAll('.leaf[data-sparkle="float"] .bud-sparkle');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var phase = parseFloat(node.getAttribute('data-phase')) || 0;
      var life = ((now / 1700) + phase) % 1;
      var alpha = Math.sin(life * Math.PI);
      var rise = 8 + life * 26;
      var sway = Math.sin(now / 420 + phase * 6.283185307) * (2 + life * 4);
      node.setAttribute('x', (sway - 3.5).toFixed(2));
      node.setAttribute('y', (-12 - rise).toFixed(2));
      node.setAttribute('opacity', alpha.toFixed(3));
    }
  }

  function freezeSparkles() {
    stepSparkles(900);
  }

  function startSparkleLoop() {
    if (sparkle.raf) return;
    if (sparkle.held) return;
    if (motionReduced()) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    sparkle.starts += 1;
    sparkle.reason = 'running';
    sparkle.raf = requestAnimationFrame(sparkleFrame);
  }

  function sparkleFrame(now) {
    if (sparkle.held) {
      sparkle.raf = 0;
      sparkle.reason = 'pan';
      return;
    }
    if (!sparkle.svg || (typeof document !== 'undefined' && document.hidden) || motionReduced()) {
      sparkle.raf = 0;
      if (typeof document !== 'undefined' && document.hidden) tearDownSparkles('hidden');
      else sparkle.paused = motionReduced();
      return;
    }
    var buds = visibleFloatBuds(sparkle.svg);
    if (!buds.length) {
      sparkle.raf = 0;
      sparkle.reason = 'offscreen';
      return;
    }
    stepSparkles(now);
    sparkle.raf = requestAnimationFrame(sparkleFrame);
  }

  function syncSparkles(svg) {
    if (!svg) return;
    sparkle.svg = svg;
    ensureSparkleListeners();
    if (typeof document !== 'undefined' && document.hidden) {
      tearDownSparkles('hidden');
      return;
    }
    clearStaleSparkles(svg);
    var buds = visibleFloatBuds(svg);
    if (!buds.length) {
      if (sparkle.raf) {
        cancelAnimationFrame(sparkle.raf);
        sparkle.raf = 0;
      }
      /* Reduced motion stays paused even when no float bud is on screen.
         Clearing the flag made a zoom into an empty patch look unpaused. */
      sparkle.paused = motionReduced();
      sparkle.reason = sparkle.paused ? 'reduced-motion' : 'offscreen';
      return;
    }
    var dpr = deviceRatio();
    var treeSize = treeSizeOf(svg);
    for (var i = 0; i < buds.length; i++) {
      var scale = parseFloat(buds[i].getAttribute('data-scale'));
      var sprite = sparkleSprite(isFinite(scale) ? scale : METRICS.leafScale, dpr, treeSize);
      ensureParticles(buds[i], sprite);
    }
    if (motionReduced()) {
      sparkle.paused = true;
      if (sparkle.raf) {
        cancelAnimationFrame(sparkle.raf);
        sparkle.raf = 0;
      }
      sparkle.reason = 'reduced-motion';
      freezeSparkles();
      return;
    }
    sparkle.paused = false;
    startSparkleLoop();
  }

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
    var ratio = dpr > 0 ? dpr : deviceRatio();
    return !!panPixels(overviewBox(model.bounds, svg), zoom, ratio);
  }

  function panSignature(zoom, options, svg) {
    options = options || {};
    var dpr = options.dpr > 0 ? options.dpr : deviceRatio();
    var reduced = options.reducedMotion ? '1' : '0';
    var night = labelNight() ? '1' : '0';
    var w = options.viewW || 0;
    var h = options.viewH || 0;
    return night + '|' + reduced + '|' + dpr.toFixed(3) + '|' + Number(zoom).toFixed(4) + '|' + w + 'x' + h + '|m' + measureGen + '|d' + decorPanToken(svg);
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
    setDecorPanHidden(svg, false);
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
    var dpr = options.dpr > 0 ? options.dpr : deviceRatio();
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
      var decorEntry = decorBitmapFor(svg, decorZoomBucket(zoom), labelNight());
      if (decorEntry) compositeDecor(canvas, box, decorEntry);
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
    setDecorPanHidden(svg, true);
    var world = svg.querySelector('#treeWorld');
    if (world && world.style.display !== 'none') {
      world.style.display = 'none';
      state.hidWorld = true;
    }
    frameWork.panBlits += 1;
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
    var world = svg.querySelector('#treeWorld');
    var active = document.activeElement;
    if (active && world && world.contains(active)) state.focusLeaf = active;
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

  /**
   * Pause or resume bud sparkles. `on` true cancels the animation frame so a
   * pan does not dirty the tree. Returns nothing.
   */
  function holdSparkles(on) {
    sparkle.held = !!on;
    if (!sparkle.held) return;
    if (sparkle.raf) {
      cancelAnimationFrame(sparkle.raf);
      sparkle.raf = 0;
    }
    sparkle.reason = 'pan';
  }

  function resetFrameWork() {
    frameWork.draws = 0;
    frameWork.leafVisits = 0;
    frameWork.badgeWrites = 0;
    frameWork.panBlits = 0;
  }

  function frameWorkSnapshot() {
    return {
      draws: frameWork.draws,
      leafVisits: frameWork.leafVisits,
      badgeWrites: frameWork.badgeWrites,
      panBlits: frameWork.panBlits
    };
  }

  watchBadgeFonts();

  root.GinkgoRender = {
    METRICS: METRICS,
    CM_PER_UNIT: CM_PER_UNIT,
    LEAF_SCALE_MIN: LEAF_SCALE_MIN,
    LEAF_SCALE_MAX: LEAF_SCALE_MAX,
    requiredLength: requiredLength,
    resolveStyle: resolveStyle,
    controlUnits: controlUnits,
    twigGapUnits: twigGapUnits,
    leafUnits: leafUnits,
    formatCentimeters: formatCentimeters,
    visualTrunk: visualTrunk,
    trunkHorizonY: trunkHorizonY,
    STYLE_DEFAULTS: STYLE_DEFAULTS,
    STYLE_LIMITS: STYLE_LIMITS,
    layout: layout,
    draw: draw,
    syncLiveLeafDom: syncLiveLeafDom,
    syncScaleLod: syncScaleLod,
    applyLodBand: applyLodBand,
    lodForModel: function (model, zoom) {
      return root.GinkgoScale ? root.GinkgoScale.lodForModel(model, zoom) : 'near';
    },
    panBitmapEligible: panBitmapEligible,
    ensurePanBitmap: ensurePanBitmap,
    usePanBitmap: usePanBitmap,
    invalidatePanBitmap: invalidatePanBitmap,
    panBitmapVisible: panBitmapVisible,
    panBitmapReady: panBitmapReady,
    panBitmapMatches: panBitmapMatches,
    ensureZoomBitmap: ensureZoomBitmap,
    useZoomBitmap: useZoomBitmap,
    restoreZoomFocus: restoreZoomFocus,
    zoomPendingFocusKey: zoomPendingFocusKey,
    invalidateZoomBitmap: invalidateZoomBitmap,
    zoomBitmapVisible: zoomBitmapVisible,
    zoomBitmapReady: zoomBitmapReady,
    zoomBitmapMatches: zoomBitmapMatches,
    panBitmapPixels: function (svg) {
      var state = svg && panStates && panStates.get(svg);
      return state && state.ready ? state.pixels : 0;
    },
    panBitmapBuilds: function (svg) {
      var state = svg && panStates && panStates.get(svg);
      return state ? state.builds : 0;
    },
    PAN_BITMAP_MAX_EDGE: PAN_BITMAP_MAX_EDGE,
    PAN_BITMAP_MAX_PIXELS: PAN_BITMAP_MAX_PIXELS,
    holdSparkles: holdSparkles,
    resetFrameWork: resetFrameWork,
    frameWork: frameWorkSnapshot,
    featurePx: featurePx,
    chooseLabelLevel: chooseLabelLevel,
    layoutBadges: layoutBadges,
    hitBadge: hitBadge,
    highlightTarget: highlightTarget,
    labelClick: labelClick,
    invalidateLabelCache: invalidateLabelCache,
    invalidateWorldIndex: invalidateWorldIndex,
    cull: cull,
    drawSky: drawSky,
    trunkPoint: trunkPoint,
    limbCurve: limbCurve,
    pointOnCurve: pointOnCurve,
    tangentOnCurve: tangentOnCurve,
    distToChain: distToChain,
    chainCover: chainCover,
    chainOutline: chainOutline,
    shootRibbonWidth: shootRibbonWidth,
    twigRibbonWidth: twigRibbonWidth,
    leafBasePoint: leafBasePoint,
    leafFanPoint: leafFanPoint,
    leafUserPoint: leafUserPoint,
    leafContains: leafContains,
    leafRadiusOf: leafRadiusOf,
    decorativePlan: decorativePlan,
    decorZoomBucket: decorZoomBucket,
    ensureDecor: ensureDecor,
    decorSnapshot: decorSnapshot,
    decorStats: function (svg) {
      var state = svg && decorStates && decorStates.get(svg);
      if (!state) return { builds: 0, entries: 0, pending: '' };
      return { builds: state.builds, entries: state.entries.length, pending: state.pending || '' };
    },
    decorComposited: function (svg) {
      var state = svg && panStates && panStates.get(svg);
      return !!(state && state.ready && state.composited);
    },
    panPixel: function (svg, x, y) {
      var state = svg && panStates && panStates.get(svg);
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
    DECOR_OPACITY: DECOR_OPACITY,
    DECOR_CACHE_MAX: DECOR_CACHE_MAX,
    leafPaths: leafPaths,
    stageGeometry: stageGeometry,
    demoStage: demoStage,
    scaleBucket: scaleBucket,
    syncSparkles: syncSparkles,
    sparkleRunning: function () { return sparkle.raf !== 0; },
    sparkleStarts: function () { return sparkle.starts; },
    sparklePaused: function () { return !!sparkle.paused; },
    sparkleReason: function () { return sparkle.reason; },
    twigJitter: twigJitter,
    leafJitter: leafJitter,
    closestT: closestT,
    upwardPerp: upwardPerp,
    limbDirection: limbDirection
  };
})(typeof window !== 'undefined' ? window : globalThis);
