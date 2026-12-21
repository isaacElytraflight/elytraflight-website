/* Ginkgo renderer geometry and layout.
   Loaded first among the split renderer modules. Owns world geometry,
   style resolution, leaf hit shapes, and layout.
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

  var C = root.__GinkgoRenderCore = root.__GinkgoRenderCore || {};
  C.root = root;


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
  var frameWork = { draws: 0, leafVisits: 0, badgeWrites: 0, panBlits: 0 };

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
      return Math.hypot(C.SYMBOL_BOX.width, C.SYMBOL_BOX.height) * 0.5 * s + 2.7 * ratio;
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
    var ink = C.LEAF_INK_HEIGHT > 0 ? C.LEAF_INK_HEIGHT : 1;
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

  /** Lay out each limb curve and grow the fit bounds to the sampled wood. */
  function layoutLimbs(shape, trunk, style, bounds, limbWidth) {
    return shape.limbs.map(function (limb) {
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
  }

  /** Place one skill leaf on a twig and record its fit bounds. */
  function layoutTwigLeaf(ctx, skillId, sIndex, n, denom, cluster) {
    var alongT = n === 1 ? ctx.twigLen * 0.92 : (ctx.twigLen - cluster) + (sIndex / denom) * cluster;
    if (alongT < 0) alongT = 0;
    if (alongT > ctx.twigLen) alongT = ctx.twigLen;
    var px = ctx.along.x + ctx.twigDir.x * alongT;
    var py = ctx.along.y + ctx.twigDir.y * alongT;
    var leafJ = leafJitter(ctx.shoot.course, ctx.chapterId, skillId);
    var spread = (sIndex - (n - 1) / 2) * (42 / denom);
    var sideSign = sIndex % 2 === 0 ? 1 : -1;
    var raw = norm(
      ctx.twigDir.x + ctx.twigSide.x * sideSign * 0.85,
      ctx.twigDir.y + ctx.twigSide.y * sideSign * 0.85
    );
    var leafDir = rotateVec(raw, spread + leafJ.angle);
    var alpha = Math.atan2(leafDir.y, leafDir.x) * 180 / Math.PI;
    var leaf = {
      x: px,
      y: py,
      rot: alpha + 90,
      scale: ctx.leafScale,
      radius: leafRadiusOf(ctx.leafScale, leafState(ctx.options, ctx.shoot, ctx.leafIndex)),
      clearRadius: leafRadiusOf(ctx.leafScale, 'green'),
      outward: { x: leafDir.x, y: leafDir.y },
      title: skillId,
      skillId: skillId,
      chapterId: ctx.chapterId,
      index: ctx.leafIndex,
      jitter: leafJ.angle,
      siblings: siblingsFor(ctx.bySkill, ctx.siblingCursor, ctx.shoot.course || '', ctx.chapterId, skillId),
      key: ctx.shoot.id + '::' + ctx.chapterId + '::' + skillId + '::' + sIndex,
      savedLabel: savedPoint(ctx.chapter.skillLabels && ctx.chapter.skillLabels[skillId])
    };
    ctx.leafIndex += 1;
    ctx.flat.push(leaf);
    var reach = leaf.radius;
    include(ctx.bounds, px - reach, py - reach);
    include(ctx.bounds, px + reach, py + reach);
    return leaf;
  }

  /** Lay out one chapter twig and the skill leaves clustered on its tip. */
  function layoutTwig(ctx, chapter, index) {
    var dist = ctx.dists[index];
    var along = {
      x: ctx.origin.x + ctx.dir.x * dist,
      y: ctx.origin.y + ctx.dir.y * dist
    };
    var side = index % 2 === 0 ? 1 : -1;
    var ox = ctx.sideN.x * side + ctx.dir.x * 0.35;
    var oy = ctx.sideN.y * side + ctx.dir.y * 0.35;
    var outward = norm(ox, oy);
    var chapterId = chapter.id || ('chapter-' + index);
    var jitter = twigJitter(ctx.shoot.course, chapterId);
    var twigDir = rotateVec(outward, jitter.angle);
    var twigLen = ctx.metrics.twigLength * jitter.length;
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
    var baseCluster = Math.min(twigLen * 0.4, ctx.metrics.clusterCap);
    var cluster = Math.min(twigLen * 0.92, baseCluster * ctx.style.leaf_spacing);
    var denom = Math.max(n - 1, 1);
    ctx.along = along;
    ctx.twigDir = twigDir;
    ctx.twigLen = twigLen;
    ctx.twigSide = twigSide;
    ctx.chapter = chapter;
    ctx.chapterId = chapterId;
    var leaves = skills.map(function (skillId, sIndex) {
      return layoutTwigLeaf(ctx, skillId, sIndex, n, denom, cluster);
    });
    include(ctx.bounds, along.x, along.y);
    include(ctx.bounds, twigTip.x, twigTip.y);
    return {
      id: ctx.shoot.id + '::' + chapterId,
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
      widthAt: ctx.twigWidth
    };
  }

  /** Lay out one shoot, its chapter twigs, and the short-shoot flag widths. */
  function layoutShoot(shoot, limbById, ctx) {
    var limb = limbById[shoot.limb];
    if (!limb) return null;
    var origin = pointOnCurve(limb.curve, shoot.t);
    var tangent = tangentOnCurve(limb.curve, shoot.t);
    var rad = Math.atan2(tangent.y, tangent.x) + shoot.angle * Math.PI / 180;
    var dir = { x: Math.cos(rad), y: Math.sin(rad) };
    var visualLen = shoot.length * ctx.style.tree_size;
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
    var chapters = (ctx.chaptersByCourse && ctx.chaptersByCourse[shoot.course]) || [];
    var need = requiredLength(chapters.length) * ctx.style.tree_size;
    var short = visualLen + 0.5 * ctx.style.tree_size < need;
    var dists = twigDistances(chapters.length, visualLen, ctx.style);
    var sideN = norm(-dir.y, dir.x);
    ctx.shoot = shoot;
    ctx.origin = origin;
    ctx.dir = dir;
    ctx.dists = dists;
    ctx.sideN = sideN;
    ctx.leafIndex = 0;
    ctx.flat = [];
    var twigs = chapters.map(function (chapter, index) {
      return layoutTwig(ctx, chapter, index);
    });
    samples.forEach(function (p) { include(ctx.bounds, p.x, p.y); });
    include(ctx.bounds, tip.x, tip.y);
    return {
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
      leaves: ctx.flat,
      short: short,
      chapterCount: chapters.length,
      widthAt: ctx.shootWidth,
      flagWidth: 16 * ctx.style.tree_size,
      flagStroke: 5 * ctx.style.tree_size,
      flagWidthAt: (function (woodAt, pad, stroke) {
        return function (t) {
          var outer = woodAt(t) + stroke;
          return outer > pad ? outer : pad;
        };
      })(ctx.shootWidth, 16 * ctx.style.tree_size, 5 * ctx.style.tree_size),
      labelReach: 16 * ctx.style.tree_size,
      shortReach: 22 * ctx.style.tree_size,
      savedLabel: savedPoint(shoot.label)
    };
  }

  /** Axis-aligned box a label occupies after it has been placed. */
  function layoutLabelBox(clear, chars) {
    var span = 24 + chars * 16;
    var x0 = clear.ox < 0 ? clear.x - span : clear.x;
    var x1 = clear.ox < 0 ? clear.x : clear.x + span;
    return { x0: x0, x1: x1, y0: clear.y - 20, y1: clear.y + 16 };
  }

  /** True when two placed label boxes overlap. */
  function layoutBoxesHit(a, b) {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  }

  /** Place limb and shoot labels, nudging a shoot label up when it hits an earlier box. */
  function placeLayoutLabels(limbs, shoots, bounds) {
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
    var placed = limbs.map(function (limb) {
      return layoutLabelBox(limb.labelClear, (limb.discipline || limb.id).length);
    });
    shoots.forEach(function (shoot) {
      var chars = String(shoot.course || '').length + 2;
      var origin = { x: shoot.tip.x, y: shoot.tip.y };
      var outward = labelOutward(shoot.tip.x, shoot.dir.x);
      var clear = labelClearPoint(origin, outward, leavesOnLine(origin.y));
      var guard = 0;
      while (guard < 8 && placed.some(function (box) { return layoutBoxesHit(box, layoutLabelBox(clear, chars)); })) {
        origin = { x: shoot.tip.x, y: origin.y - 44 };
        clear = labelClearPoint(origin, outward, leavesOnLine(origin.y));
        guard += 1;
      }
      shoot.labelClear = placedLabel(shoot.savedLabel, clear);
      placed.push(layoutLabelBox(shoot.labelClear, chars));
      includeLabel(bounds, shoot.labelClear, chars);
    });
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

    var limbs = layoutLimbs(shape, trunk, style, bounds, limbWidth);
    var limbById = {};
    limbs.forEach(function (limb) { limbById[limb.id] = limb; });
    var bySkill = placementsBySkill(shape, chaptersByCourse, limbById);
    var siblingCursor = Object.create(null);
    var shootCtx = {
      style: style,
      metrics: metrics,
      bounds: bounds,
      leafScale: leafScale,
      shootWidth: shootWidth,
      twigWidth: twigWidth,
      chaptersByCourse: chaptersByCourse,
      options: options,
      bySkill: bySkill,
      siblingCursor: siblingCursor
    };

    var shoots = [];
    shape.shoots.forEach(function (shoot) {
      var laidShoot = layoutShoot(shoot, limbById, shootCtx);
      if (laidShoot) shoots.push(laidShoot);
    });

    if (options && options.startHere) {
      var rootShoot = startHereShoot(trunk, leafScale, options, style);
      shoots.push(rootShoot);
      var rootLeaf = rootShoot.leaves[0];
      include(bounds, rootLeaf.x - rootLeaf.radius, rootLeaf.y - rootLeaf.radius);
      include(bounds, rootLeaf.x + rootLeaf.radius, rootLeaf.y + rootLeaf.radius);
    }

    placeLayoutLabels(limbs, shoots, bounds);

    if (!isFinite(bounds.minX)) {
      bounds = { minX: -200 * style.tree_size, minY: -trunk.height, maxX: 200 * style.tree_size, maxY: 40 * style.tree_size };
    }
    var laid = { trunk: trunk, limbs: limbs, shoots: shoots, bounds: bounds, style: style };
    if (root.GinkgoScale && typeof root.GinkgoScale.buildIndex === 'function') {
      laid.leafIndex = root.GinkgoScale.buildIndex(laid);
    }
    return laid;
  }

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
    return C.STAGE_LIST[hashString(String(skillId)) % C.STAGE_LIST.length];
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
    var ox = (-C.PETIOLE_BASE.x * s).toFixed(2);
    var oy = (-C.PETIOLE_BASE.y * s).toFixed(2);
    return 'translate(' + leaf.x.toFixed(2) + ' ' + leaf.y.toFixed(2) + ') rotate(' + leaf.rot.toFixed(2) + ') translate(' + ox + ' ' + oy + ')';
  }

  function leafUserPoint(leaf, x, y) {
    var s = leafDrawScale(leaf);
    var px = (x - C.PETIOLE_BASE.x) * s;
    var py = (y - C.PETIOLE_BASE.y) * s;
    var rad = leaf.rot * Math.PI / 180;
    var c = Math.cos(rad);
    var sn = Math.sin(rad);
    return {
      x: leaf.x + px * c - py * sn,
      y: leaf.y + px * sn + py * c
    };
  }

  function leafBasePoint(leaf) {
    return leafUserPoint(leaf, C.PETIOLE_BASE.x, C.PETIOLE_BASE.y);
  }

  function leafFanPoint(leaf) {
    return leafUserPoint(leaf, C.FAN_CENTROID.x, C.FAN_CENTROID.y);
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
      x: (dx * c + dy * sn) / s + C.PETIOLE_BASE.x,
      y: (-dx * sn + dy * c) / s + C.PETIOLE_BASE.y
    };
  }

  C.leafHitCtx = null;

  function leafHitContext() {
    if (C.leafHitCtx) return C.leafHitCtx;
    if (typeof document === 'undefined' || typeof Path2D !== 'function') return null;
    var canvas = document.createElement('canvas');
    C.leafHitCtx = canvas.getContext('2d');
    return C.leafHitCtx;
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
    var detail = Math.abs(leafDrawScale(leaf)) * C.SYMBOL_BOX.width * (zoom || 1) >= DETAIL_PX;
    var kind = geom.kind === 'fan' && !detail ? geom.simpleHit : geom.hit;
    if (nearPetiole(local, kind)) return true;
    var path = C.leafPaths()[kind];
    var ctx = leafHitContext();
    if (ctx && path && typeof ctx.isPointInPath === 'function') return ctx.isPointInPath(path, local.x, local.y);
    var box = geom.kind === 'fan' && !detail
      ? { x: -32, y: -48, w: 64, h: 48 }
      : geom.bounds;
    return local.x >= box.x && local.x <= box.x + box.w && local.y >= box.y && local.y <= box.y + box.h;
  }

  function symbolViewBox() {
    return C.SYMBOL_BOX.x + ' ' + C.SYMBOL_BOX.y + ' ' + C.SYMBOL_BOX.width + ' ' + C.SYMBOL_BOX.height;
  }

  C.capGap = capGap;
  C.chainCover = chainCover;
  C.chainOutline = chainOutline;
  C.clamp = clamp;
  C.closestT = closestT;
  C.controlUnits = controlUnits;
  C.demoStage = demoStage;
  C.deviceRatio = deviceRatio;
  C.distToChain = distToChain;
  C.distToSeg = distToSeg;
  C.drawnLeafScale = drawnLeafScale;
  C.formatCentimeters = formatCentimeters;
  C.hashString = hashString;
  C.include = include;
  C.includeLabel = includeLabel;
  C.inkHeight = inkHeight;
  C.labelClearPoint = labelClearPoint;
  C.labelOutward = labelOutward;
  C.layout = layout;
  C.leafBasePoint = leafBasePoint;
  C.leafContains = leafContains;
  C.leafDrawScale = leafDrawScale;
  C.leafFanPoint = leafFanPoint;
  C.leafHitContext = leafHitContext;
  C.leafJitter = leafJitter;
  C.leafMultiplier = leafMultiplier;
  C.leafRadiusOf = leafRadiusOf;
  C.leafReach = leafReach;
  C.leafState = leafState;
  C.leafToSymbol = leafToSymbol;
  C.leafTransform = leafTransform;
  C.leafUnits = leafUnits;
  C.leafUserPoint = leafUserPoint;
  C.limbCurve = limbCurve;
  C.limbDirection = limbDirection;
  C.limbWidthFn = limbWidthFn;
  C.metricsOf = metricsOf;
  C.mulberry32 = mulberry32;
  C.nearPetiole = nearPetiole;
  C.norm = norm;
  C.placedLabel = placedLabel;
  C.placementsBySkill = placementsBySkill;
  C.pointOnCurve = pointOnCurve;
  C.projectSeg = projectSeg;
  C.requiredLength = requiredLength;
  C.resolveStyle = resolveStyle;
  C.ribbon = ribbon;
  C.rotateVec = rotateVec;
  C.sampleCurve = sampleCurve;
  C.savedPoint = savedPoint;
  C.scaleBucket = scaleBucket;
  C.shootRibbonWidth = shootRibbonWidth;
  C.shootWidthFn = shootWidthFn;
  C.siblingsFor = siblingsFor;
  C.skillIdsOf = skillIdsOf;
  C.stageGeometry = stageGeometry;
  C.startHereShoot = startHereShoot;
  C.svgEl = svgEl;
  C.symbolViewBox = symbolViewBox;
  C.tangentOnCurve = tangentOnCurve;
  C.treeSizeOf = treeSizeOf;
  C.trunkHorizonY = trunkHorizonY;
  C.trunkPoint = trunkPoint;
  C.twigDistances = twigDistances;
  C.twigGapUnits = twigGapUnits;
  C.twigJitter = twigJitter;
  C.twigRibbonWidth = twigRibbonWidth;
  C.twigWidthFn = twigWidthFn;
  C.upwardPerp = upwardPerp;
  C.visualTrunk = visualTrunk;
  C.widthAtProjection = widthAtProjection;
  C.METRICS = METRICS;
  C.LEAF_SCALE_MIN = LEAF_SCALE_MIN;
  C.LEAF_SCALE_MAX = LEAF_SCALE_MAX;
  C.TWIG_ANGLE = TWIG_ANGLE;
  C.TWIG_LENGTH_JITTER = TWIG_LENGTH_JITTER;
  C.LEAF_ANGLE = LEAF_ANGLE;
  C.DETAIL_PX = DETAIL_PX;
  C.frameWork = frameWork;
  C.STYLE_KEYS = STYLE_KEYS;
  C.STYLE_DEFAULTS = STYLE_DEFAULTS;
  C.STYLE_LIMITS = STYLE_LIMITS;
  C.CM_PER_UNIT = CM_PER_UNIT;
})(typeof window !== 'undefined' ? window : globalThis);
