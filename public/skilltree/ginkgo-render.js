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
     "trunk": { "height": number > 0, "base_half_width": number > 0, "top_half_width": number > 0 },
     "limbs": [{ "id", "discipline", "base_t": 0..1 up the trunk, "side": "left"|"right",
                 "angle": degrees, "length": number > 0, "bend": number }],
     "shoots": [{ "id", "limb": limb id, "t": 0..1 along the limb, "angle": degrees,
                  "length": number > 0, "course": course id }]
   }
   Leaves are not stored. One fan leaf is drawn per chapter of the shoot's course,
   auto-spaced from the limb outward, alternating sides. Chapter order follows the
   course's children in collections. A shoot shorter than GinkgoRender.requiredLength
   is flagged; the flag is amber, never grey, and never a lock.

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
    samples: 28
  });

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
      Object.keys(attrs).forEach(function (key) {
        if (attrs[key] != null) node.setAttribute(key, String(attrs[key]));
      });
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

  function distToSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    var len2 = dx * dx + dy * dy;
    var u = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    u = clamp(u, 0, 1);
    var x = ax + dx * u;
    var y = ay + dy * u;
    return Math.hypot(px - x, py - y);
  }

  function distToChain(px, py, samples) {
    var best = Infinity;
    for (var i = 1; i < samples.length; i++) {
      var d = distToSeg(px, py, samples[i - 1].x, samples[i - 1].y, samples[i].x, samples[i].y);
      if (d < best) best = d;
    }
    return best;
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

  function layout(shape, chaptersByCourse) {
    var trunk = shape.trunk;
    var bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    var flare = trunk.base_half_width * 2.05;
    include(bounds, -flare, trunk.base_half_width * 0.55);
    include(bounds, flare, -trunk.height - 16);

    var limbs = shape.limbs.map(function (limb) {
      var curve = limbCurve(limb, trunk);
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
        mid: pointOnCurve(curve, 0.5)
      };
    });
    var limbById = {};
    limbs.forEach(function (limb) { limbById[limb.id] = limb; });

    var shoots = [];
    shape.shoots.forEach(function (shoot) {
      var limb = limbById[shoot.limb];
      if (!limb) return;
      var origin = pointOnCurve(limb.curve, shoot.t);
      var tangent = tangentOnCurve(limb.curve, shoot.t);
      var rad = Math.atan2(tangent.y, tangent.x) + shoot.angle * Math.PI / 180;
      var dir = { x: Math.cos(rad), y: Math.sin(rad) };
      var tip = { x: origin.x + dir.x * shoot.length, y: origin.y + dir.y * shoot.length };
      var samples = [];
      var steps = 8;
      for (var i = 0; i <= steps; i++) {
        var u = i / steps;
        samples.push({
          x: origin.x + dir.x * shoot.length * u,
          y: origin.y + dir.y * shoot.length * u,
          t: u
        });
      }
      var chapters = (chaptersByCourse && chaptersByCourse[shoot.course]) || [];
      var need = requiredLength(chapters.length);
      var short = shoot.length + 0.5 < need;
      var gap = METRICS.leafGap;
      if (short && chapters.length > 1) {
        var span = Math.max(shoot.length - METRICS.leafBase - METRICS.leafTip, METRICS.leafGap);
        gap = span / (chapters.length - 1);
      }
      var sideN = norm(-dir.y, dir.x);
      var leaves = chapters.map(function (chapter, index) {
        var dist = METRICS.leafBase + index * gap;
        var along = {
          x: origin.x + dir.x * dist,
          y: origin.y + dir.y * dist
        };
        var side = index % 2 === 0 ? 1 : -1;
        var ox = sideN.x * side + dir.x * 0.35;
        var oy = sideN.y * side + dir.y * 0.35;
        var outward = norm(ox, oy);
        var alpha = Math.atan2(outward.y, outward.x) * 180 / Math.PI;
        /* Petiole base is the slot. Symbol -Y runs outward: petiole, then the fan. */
        var reach = METRICS.leafReach * leafMultiplier(shape);
        include(bounds, along.x + outward.x * reach, along.y + outward.y * reach);
        return {
          x: along.x,
          y: along.y,
          rot: alpha + 90,
          scale: drawnLeafScale(shape),
          outward: { x: outward.x, y: outward.y },
          title: chapter.title || chapter.id || '',
          index: index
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
        length: shoot.length,
        base: origin,
        tip: tip,
        dir: dir,
        samples: samples,
        leaves: leaves,
        short: short,
        chapterCount: chapters.length
      });
    });

    if (!isFinite(bounds.minX)) {
      bounds = { minX: -200, minY: -trunk.height, maxX: 200, maxY: 40 };
    }
    return { trunk: trunk, limbs: limbs, shoots: shoots, bounds: bounds };
  }

  /* Symbol space. The petiole base is the origin, and the fan grows toward -Y.
     leafTransform rotates about that base, then places it on the shoot slot. */
  var PETIOLE_BASE = { x: 0, y: 0 };
  var SYMBOL_BOX = { x: -64, y: -66, width: 128, height: 76 };
  /* Mean of the blade path. Symbol -Y is the outward axis once the leaf is placed. */
  var FAN_CENTROID = { x: 0, y: -41.08 };
  var LEAF_SCALE_MIN = 0.3;
  var LEAF_SCALE_MAX = 3;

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

  var BLADE = "M 0 -16 C -17.4 -18, -35.9 -32.1, -49.8 -19.7 L -51.3 -21.9 L -52.4 -24.2 L -52.7 -26.4 L -52.1 -28.5 L -50.7 -30.4 L -48.5 -32.0 L -46.0 -33.3 L -43.4 -34.4 L -41.0 -35.5 L -39.2 -36.7 L -37.9 -38.2 L -37.2 -40.0 L -36.9 -42.2 L -36.7 -44.6 L -36.5 -47.2 L -35.8 -49.6 L -34.6 -51.6 L -32.7 -53.1 L -30.4 -54.0 L -27.6 -54.2 L -24.7 -54.0 L -21.8 -53.5 L -19.1 -53.1 L -16.7 -52.9 L -14.5 -53.2 L -12.5 -53.7 L -10.4 -54.1 L -8.2 -53.5 L -5.8 -51.5 L -3.5 -48.2 L -1.6 -45.0 L 0.0 -43.7 L 1.6 -45.0 L 3.5 -48.2 L 5.8 -51.5 L 8.2 -53.5 L 10.4 -54.1 L 12.5 -53.7 L 14.5 -53.2 L 16.7 -52.9 L 19.1 -53.1 L 21.8 -53.5 L 24.7 -54.0 L 27.6 -54.2 L 30.4 -54.0 L 32.7 -53.1 L 34.6 -51.6 L 35.8 -49.6 L 36.5 -47.2 L 36.7 -44.6 L 36.9 -42.2 L 37.2 -40.0 L 37.9 -38.2 L 39.2 -36.7 L 41.0 -35.5 L 43.4 -34.4 L 46.0 -33.3 L 48.5 -32.0 L 50.7 -30.4 L 52.1 -28.5 L 52.7 -26.4 L 52.4 -24.2 L 51.3 -21.9 L 49.8 -19.7 C 35.9 -32.1, 17.4 -18, 0 -16 Z";

  /* Dichotomous veins from the petiole junction. No midrib, so the fan does not read as a feather. */
  var VEINS = "M -0.6 -16.9 L -11.5 -32.1 M -11.9 -29.8 L -23.9 -43.6 M -8.9 -31.4 L -16.9 -45.3 M -0.4 -17.0 L -6.9 -34.0 M -8.0 -31.8 L -15.9 -47.5 M -4.6 -32.7 L -8.7 -47.8 M -0.1 -17.0 L -2.6 -34.8 M -4.2 -32.8 L -8.3 -49.6 M -0.6 -33.2 L -1.1 -48.7 M 0.1 -17.0 L 2.6 -34.8 M 0.6 -33.2 L 1.2 -50.4 M 4.2 -32.8 L 7.9 -48.0 M 0.4 -17.0 L 6.9 -34.0 M 4.6 -32.7 L 9.1 -49.5 M 8.0 -31.8 L 15.1 -46.0 M 0.6 -16.9 L 11.5 -32.1 M 8.9 -31.4 L 17.8 -46.8 M 11.9 -29.8 L 22.7 -42.2";

  var PETIOLE = 'M 0 0 C 0.7 -6, -0.5 -12, 0 -18';

  function leafSymbols() {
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

    var open = svgEl('symbol', { id: 'ginkgo-open', viewBox: symbolViewBox() });
    open.appendChild(svgEl('path', {
      d: BLADE,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '6',
      'stroke-dasharray': '14 10',
      'stroke-linejoin': 'round'
    }));
    open.appendChild(svgEl('path', {
      d: PETIOLE,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '4',
      'stroke-dasharray': '10 8',
      'stroke-linecap': 'round'
    }));
    return [filled, open];
  }

  function ensureDefs(svg) {
    var defs = svg.querySelector('defs');
    if (!defs) {
      defs = svgEl('defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    if (!svg.querySelector('#ginkgo-filled')) {
      leafSymbols().forEach(function (node) { defs.appendChild(node); });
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

  function stemPath(ox, height, baseW, topW, lean) {
    var topY = -height;
    var botY = 16;
    var topL = ox - topW + lean;
    var topR = ox + topW + lean;
    var botL = ox - baseW;
    var botR = ox + baseW;
    var midY = -height * 0.46;
    var midL = ox - (baseW * 0.55 + topW * 0.45) + lean * 0.35;
    var midR = ox + (baseW * 0.55 + topW * 0.45) + lean * 0.35;
    return [
      'M', topL, topY,
      'Q', midL, midY, botL, botY,
      'Q', ox, botY + baseW * 0.42, botR, botY,
      'Q', midR, midY, topR, topY,
      'Q', ox + lean, topY - 10, topL, topY,
      'Z'
    ].join(' ');
  }

  function drawTrunk(parent, trunk) {
    var g = svgEl('g', { id: 'trunk' });
    var H = trunk.height;
    var bw = trunk.base_half_width;
    var tw = trunk.top_half_width;
    var buttress = svgEl('path', {
      d: [
        'M', -bw * 1.95, 10,
        'C', -bw * 1.15, -70, -bw * 0.35, -110, 0, -48,
        'C', bw * 0.35, -110, bw * 1.15, -70, bw * 1.95, 10,
        'C', bw * 0.7, 42, -bw * 0.7, 42, -bw * 1.95, 10,
        'Z'
      ].join(' '),
      fill: 'url(#wood-deep)'
    });
    g.appendChild(buttress);
    g.appendChild(svgEl('path', {
      d: stemPath(-bw * 0.28, H * 0.9, bw * 0.62, tw * 0.7, -16),
      fill: 'url(#wood-deep)'
    }));
    g.appendChild(svgEl('path', {
      d: stemPath(bw * 0.34, H * 0.78, bw * 0.5, tw * 0.55, 18),
      fill: 'url(#wood-mid)'
    }));
    g.appendChild(svgEl('path', {
      d: stemPath(0, H, bw * 0.78, tw, 6),
      fill: 'url(#wood-front)'
    }));
    var bark = svgEl('g', { fill: 'none', stroke: '#2a160e', 'stroke-opacity': '0.28', 'stroke-width': '1.4', 'stroke-linecap': 'round' });
    [-0.42, -0.16, 0.08, 0.28, 0.46].forEach(function (frac, i) {
      var x = bw * frac;
      bark.appendChild(svgEl('path', {
        d: 'M ' + (x * 0.25).toFixed(1) + ' ' + (-H * (0.72 + (i % 2) * 0.08)).toFixed(1) +
          ' Q ' + (x * 0.8).toFixed(1) + ' ' + (-H * 0.38).toFixed(1) +
          ' ' + (x * 1.15).toFixed(1) + ' ' + (-H * 0.05).toFixed(1)
      }));
    });
    g.appendChild(bark);
    parent.appendChild(g);
  }

  function drawLimb(parent, limb, selected) {
    var g = svgEl('g', { 'data-limb': limb.id });
    g.appendChild(svgEl('path', {
      d: ribbon(limb.samples, function (t) { return 28 * (1 - t) + 8 * t; }),
      fill: 'url(#wood-mid)',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 3 : 0
    }));
    var label = limb.tip;
      var text = svgEl('text', {
        class: 'tree-label',
        x: label.x,
        y: label.y,
        'font-size': '15',
        'pointer-events': 'none',
        fill: '#f4ecd8',
      stroke: '#070b16',
      'stroke-width': '4',
      'paint-order': 'stroke',
      'font-family': 'system-ui, sans-serif',
      'text-anchor': 'middle'
    });
    text.textContent = limb.discipline || limb.id;
    g.appendChild(text);
    parent.appendChild(g);
  }

  function leafState(options, shoot, index) {
    var row = options && options.states && options.states[shoot.id];
    var state = row && row[index];
    if (state === 'gold' || state === 'green' || state === 'pending') return state;
    return 'green';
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

  function drawShoot(parent, shoot, options) {
    var selected = options && options.selected && options.selected.kind === 'shoot' && options.selected.id === shoot.id;
    var g = svgEl('g', {
      'data-shoot': shoot.id,
      'data-course': shoot.course || '',
      'data-short': shoot.short ? '1' : '0'
    });
    if (shoot.short) {
      g.appendChild(svgEl('path', {
        class: 'short-flag',
        d: ribbon(shoot.samples, function () { return 16; }),
        fill: 'none',
        stroke: '#e7b15a',
        'stroke-width': '5',
        'stroke-dasharray': '10 7'
      }));
    }
    g.appendChild(svgEl('path', {
      d: ribbon(shoot.samples, function (t) { return 10 * (1 - t) + 2.4 * t; }),
      fill: '#6b4428',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 2.5 : 0
    }));
    shoot.leaves.forEach(function (leaf) {
      var state = leafState(options, shoot, leaf.index);
      var holder = svgEl('g', {
        class: 'leaf leaf-' + state,
        transform: leafTransform(leaf)
      });
      if (state === 'gold') holder.setAttribute('filter', 'url(#gold-glow)');
      if (leaf.title) {
        var title = svgEl('title');
        title.textContent = leaf.title;
        holder.appendChild(title);
      }
      var leafScale = leafDrawScale(leaf);
      var scaled = svgEl('g', { transform: 'scale(' + leafScale + ')' });
      if (state === 'pending') {
        holder.setAttribute('color', '#d7e6bf');
        scaled.appendChild(leafUse('#ginkgo-open'));
      } else {
        scaled.appendChild(leafUse('#ginkgo-filled', state === 'gold' ? '#f0c14b' : '#2f9a45'));
      }
      holder.appendChild(scaled);
      if (state === 'gold') {
        [[-24, -46], [24, -46], [0, -34]].forEach(function (dot) {
          holder.appendChild(svgEl('circle', {
            class: 'sparkle',
            cx: (dot[0] * leafScale).toFixed(2),
            cy: (dot[1] * leafScale).toFixed(2),
            r: (10 * leafScale).toFixed(2),
            fill: '#fff6d0'
          }));
        });
      }
      g.appendChild(holder);
    });
    var label = options && options.labels && options.labels[shoot.course];
    if (label) {
      var name = svgEl('text', {
        class: 'course-label tree-label',
        'pointer-events': 'none',
        x: (shoot.tip.x + shoot.dir.x * 16).toFixed(2),
        y: (shoot.tip.y + shoot.dir.y * 16).toFixed(2),
        fill: '#f6f0e4',
        stroke: '#070b16',
        'stroke-width': '4',
        'paint-order': 'stroke',
        'font-family': 'system-ui, sans-serif',
        'text-anchor': 'middle'
      });
      name.textContent = label;
      g.appendChild(name);
    }
    if (shoot.short) {
      var flag = svgEl('text', {
        class: 'short-label tree-label',
        'pointer-events': 'none',
        x: (shoot.tip.x - shoot.dir.y * 22).toFixed(2),
        y: (shoot.tip.y + shoot.dir.x * 22).toFixed(2),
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

  /* Screen-pixel font sizes. Call after the camera scale is known. */
  function scaleLabels(world, zoom) {
    var k = zoom || 1;
    world.querySelectorAll('text').forEach(function (text) {
      var base = text.classList.contains('short-label') ? 12 : 13;
      text.setAttribute('font-size', String(base / k));
      if (text.getAttribute('stroke')) text.setAttribute('stroke-width', String(3.5 / k));
    });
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

  function draw(svg, model, options) {
    var defs = ensureDefs(svg);
    syncGoldGlow(svg, modelLeafScale(model));
    woodGradient(defs, 'wood-deep', '#5a341c', '#3d2414', '#24150d');
    woodGradient(defs, 'wood-mid', '#8a5a32', '#6a4124', '#3a2416');
    woodGradient(defs, 'wood-front', '#c0844e', '#7a4e2c', '#4a2c18');
    var world = svg.querySelector('#treeWorld');
    if (!world) return;
    while (world.firstChild) world.removeChild(world.firstChild);
    drawTrunk(world, model.trunk);
    var selectedLimb = options && options.selected && options.selected.kind === 'limb' ? options.selected.id : null;
    model.limbs.forEach(function (limb) {
      drawLimb(world, limb, limb.id === selectedLimb);
    });
    model.shoots.forEach(function (shoot) {
      drawShoot(world, shoot, options || {});
    });
    scaleLabels(world, options && options.zoom);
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

  root.GinkgoRender = {
    METRICS: METRICS,
    requiredLength: requiredLength,
    layout: layout,
    draw: draw,
    drawSky: drawSky,
    trunkPoint: trunkPoint,
    limbCurve: limbCurve,
    pointOnCurve: pointOnCurve,
    tangentOnCurve: tangentOnCurve,
    distToChain: distToChain,
    leafBasePoint: leafBasePoint,
    leafFanPoint: leafFanPoint,
    closestT: closestT,
    upwardPerp: upwardPerp,
    limbDirection: limbDirection
  };
})(typeof window !== 'undefined' ? window : globalThis);
