/* Ginkgo renderer bark, leaves, LOD, sky, and sparkles.
   Loads after ginkgo-render-layout.js.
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
  var LEAF_INK_HEIGHT = C.inkHeight(BLADE);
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

  C.pathCache = null;
  var spriteCache = Object.create(null);
  var STAGE_LIST = ['unpracticed', 'ready', 'practiced', 'level1', 'level2', 'mastered', 'soon'];

  function leafPaths() {
    if (C.pathCache) return C.pathCache;
    var Ctor = typeof Path2D === 'function' ? Path2D : function PathStub(d) { this.d = d; };
    C.pathCache = {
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
    return C.pathCache;
  }

  /** Build one SVG symbol and append the given path nodes. */
  function leafSymbol(id, paths) {
    var symbol = C.svgEl('symbol', { id: id, viewBox: C.symbolViewBox() });
    for (var i = 0; i < paths.length; i++) symbol.appendChild(paths[i]);
    return symbol;
  }

  function filledLeafSymbol() {
    return leafSymbol('ginkgo-filled', [
      C.svgEl('path', { class: 'blade', d: BLADE }),
      C.svgEl('path', {
        class: 'veins',
        d: VEINS,
        fill: 'none',
        stroke: '#5a3d14',
        'stroke-opacity': '0.4',
        'stroke-width': '6',
        'stroke-linecap': 'round'
      }),
      C.svgEl('path', {
        class: 'petiole',
        d: PETIOLE,
        fill: 'none',
        stroke: '#4a3018',
        'stroke-width': '3.2',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function simpleLeafSymbol() {
    return leafSymbol('ginkgo-simple', [
      C.svgEl('path', { class: 'blade', d: SIMPLE_BLADE }),
      C.svgEl('path', {
        class: 'petiole',
        d: SIMPLE_PETIOLE,
        fill: 'none',
        stroke: '#4a3018',
        'stroke-width': '3.2',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function budLeafSymbol() {
    return leafSymbol('ginkgo-bud', [
      C.svgEl('path', {
        class: 'bud',
        d: BUD_BODY,
        fill: '#8a5a32',
        stroke: '#4a2c16',
        'stroke-width': '2.2',
        'stroke-linejoin': 'round'
      }),
      C.svgEl('path', {
        class: 'bud-scale',
        d: BUD_SCALES,
        fill: 'none',
        stroke: '#e4c39a',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }),
      C.svgEl('path', {
        class: 'petiole',
        d: BUD_PETIOLE,
        fill: 'none',
        stroke: '#6b4a2a',
        'stroke-width': '3',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function closedLeafSymbol() {
    return leafSymbol('ginkgo-closed', [
      C.svgEl('path', {
        class: 'bud',
        d: CLOSED_BODY,
        fill: '#3f8f46',
        stroke: '#1e5a28',
        'stroke-width': '2.2',
        'stroke-linejoin': 'round'
      }),
      C.svgEl('path', {
        class: 'bud-scale',
        d: CLOSED_SCALES,
        fill: 'none',
        stroke: '#d7f5c8',
        'stroke-width': '1.5',
        'stroke-linecap': 'round'
      }),
      C.svgEl('path', {
        class: 'petiole',
        d: CLOSED_PETIOLE,
        fill: 'none',
        stroke: '#2f6b32',
        'stroke-width': '3',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function burstLeafSymbol() {
    return leafSymbol('ginkgo-burst', [
      C.svgEl('path', {
        class: 'bud-scale',
        d: BURST_SCALES,
        fill: '#6ea85a',
        stroke: '#2f6a32',
        'stroke-width': '1.6',
        'stroke-linejoin': 'round'
      }),
      C.svgEl('path', {
        class: 'leaf-tip',
        d: BURST_TIPS,
        fill: '#b6e38a',
        stroke: '#3d8a40',
        'stroke-width': '1.3',
        'stroke-linejoin': 'round'
      }),
      C.svgEl('path', {
        class: 'petiole',
        d: BURST_PETIOLE,
        fill: 'none',
        stroke: '#3d6b34',
        'stroke-width': '3',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function halfLeafSymbol() {
    return leafSymbol('ginkgo-half', [
      C.svgEl('path', { class: 'blade', d: HALF_BLADE }),
      C.svgEl('path', {
        class: 'veins',
        d: HALF_VEINS,
        fill: 'none',
        stroke: '#2d5a24',
        'stroke-opacity': '0.45',
        'stroke-width': '2.4',
        'stroke-linecap': 'round'
      }),
      C.svgEl('path', {
        class: 'petiole',
        d: HALF_PETIOLE,
        fill: 'none',
        stroke: '#4a3018',
        'stroke-width': '3.2',
        'stroke-linecap': 'round'
      })
    ]);
  }

  function leafSymbols() {
    var compiled = leafPaths();
    if (!compiled.blade || !compiled.bud || !compiled.glow || !compiled.simple || !compiled.closed || !compiled.burst || !compiled.half) {
      throw new Error('leaf paths');
    }
    return [filledLeafSymbol(), simpleLeafSymbol(), budLeafSymbol(), closedLeafSymbol(), burstLeafSymbol(), halfLeafSymbol()];
  }

  function ensureDefs(svg) {
    var defs = svg.querySelector('defs');
    if (!defs) {
      defs = C.svgEl('defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    leafPaths();
    if (!svg.querySelector('#ginkgo-filled') || !svg.querySelector('#ginkgo-simple') || !svg.querySelector('#ginkgo-bud') || !svg.querySelector('#ginkgo-closed') || !svg.querySelector('#ginkgo-burst') || !svg.querySelector('#ginkgo-half')) {
      leafSymbols().forEach(function (node) {
        if (!svg.querySelector('#' + node.id)) defs.appendChild(node);
      });
    }
    if (!svg.querySelector('#gold-glow')) {
      var glow = C.svgEl('filter', {
        id: 'gold-glow',
        x: '-40%',
        y: '-40%',
        width: '180%',
        height: '180%'
      });
      glow.appendChild(C.svgEl('feGaussianBlur', { stdDeviation: '0.9', result: 'blur' }));
      var merge = C.svgEl('feMerge');
      merge.appendChild(C.svgEl('feMergeNode', { in: 'blur' }));
      merge.appendChild(C.svgEl('feMergeNode', { in: 'SourceGraphic' }));
      glow.appendChild(merge);
      defs.appendChild(glow);
    }
    return defs;
  }

  function woodGradient(defs, id, top, mid, bot) {
    var old = defs.querySelector('#' + id);
    if (old) old.remove();
    var grad = C.svgEl('linearGradient', { id: id, x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.appendChild(C.svgEl('stop', { offset: '0', 'stop-color': top }));
    grad.appendChild(C.svgEl('stop', { offset: '0.55', 'stop-color': mid }));
    grad.appendChild(C.svgEl('stop', { offset: '1', 'stop-color': bot }));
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
    var dir = C.tangentOnCurve(limb.curve, 0);
    var side = dir.x < 0 ? -1 : 1;
    var w0 = limb.widthAt(0) / 2;
    var u = Math.min(0.42, limbExitT(limb, trunk) * 1.35);
    var at = C.pointOnCurve(limb.curve, u);
    var tan = C.tangentOnCurve(limb.curve, u);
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
    var g = C.svgEl('g', { id: 'trunk', 'data-trunk': trunkStamp(trunk) });
    var H = trunk.height;
    var bw = trunk.base_half_width;
    var tw = trunk.top_half_width;
    var ys = trunk.yScale || 1;
    var xs = trunk.xScale || 1;
    var buttress = C.svgEl('path', {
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
    g.appendChild(C.svgEl('path', {
      d: profilePath(trunkProfile(-bw * 0.28, H * 0.9, bw * 0.62, tw * 0.7, -16 * xs, ys)),
      fill: 'url(#wood-deep)'
    }));
    g.appendChild(C.svgEl('path', {
      d: profilePath(trunkProfile(bw * 0.34, H * 0.78, bw * 0.5, tw * 0.55, 18 * xs, ys)),
      fill: 'url(#wood-mid)'
    }));
    g.appendChild(C.svgEl('path', {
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
    g.appendChild(C.svgEl('path', {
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
    var dir = C.tangentOnCurve(limb.curve, 0);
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
          var p = C.pointOnCurve(limb.curve, start);
          cut.push({ x: p.x, y: p.y, t: start });
        }
        cut.push(samples[i]);
      }
      if (cut.length >= 2) samples = cut;
    }
    return C.ribbon(samples, widthAt);
  }

  function shootRibbon(shoot) {
    return C.ribbon(shoot.samples, shoot.widthAt || C.shootRibbonWidth);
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
    return C.ribbon(shoot.samples, flagWidthAt(shoot));
  }

  function twigRibbon(twig) {
    return C.ribbon(twig.samples, twig.widthAt || C.twigRibbonWidth);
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
    var g = C.svgEl('g', { 'data-limb': limb.id });
    g.appendChild(C.svgEl('path', {
      'data-role': 'limb-wood',
      d: limbRibbon(limb, trunk),
      fill: 'url(#wood-front)',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 3 : 0
    }));
    if (trunk) {
      g.appendChild(C.svgEl('path', {
        'data-role': 'limb-joint',
        d: limbJointPath(limb, trunk),
        fill: 'url(#wood-front)',
        stroke: 'none',
        'pointer-events': 'none'
      }));
    }
    var label = limb.labelClear || { x: limb.tip.x, y: limb.tip.y, ox: 0, oy: 0, anchor: 'middle' };
    var text = C.svgEl('text', {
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
    return C.svgEl('use', attrs);
  }

  /**
   * Paint one leaf symbol. A wrapper group is kept only when detail sparkles
   * need sibling circles; otherwise the `<use>` itself is the `.leaf-art` node.
   */
  function fillLeafArt(holder, state, scale, detail) {
    var geom = C.stageGeometry(state);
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
      art = C.svgEl('g', { class: 'leaf-art', transform: 'scale(' + scale + ')' });
      art.appendChild(use);
      SPARKLES.forEach(function (dot) {
        art.appendChild(C.svgEl('circle', {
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
    var transform = C.leafTransform(leaf);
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
    var art = node._leafArt;
    if (!art || art.parentNode !== node) {
      art = node.querySelector('.leaf-art');
      node._leafArt = art;
    }
    if (art) art.setAttribute('transform', 'scale(' + leaf.scale + ')');
    var sparks = node._leafSparks;
    if (sparks === undefined || (sparks && sparks.parentNode !== node && sparks.parentNode !== art)) {
      sparks = node.querySelector('.bud-sparkles');
      node._leafSparks = sparks;
    }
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
    var holder = C.svgEl('g', {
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
    holder.setAttribute('data-art', C.stageGeometry(state).art);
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
      C.frameWork.leafVisits += visible.length;
      for (var i = 0; i < visible.length; i++) want[visible[i].key] = visible[i];
    } else {
      C.frameWork.leafVisits += 0;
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
    /* Cover already removed every live leaf. Skip the mounted-leaf walk
       and the per-twig querySelector fallback on that empty remount. */
    var remountingEmpty = mountedKeys.length === 0;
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
      var state = C.leafState(options, leafShoot(model, leaf), leaf.index);
      var existing = index.leaves[leaf.key] || null;
      if (!existing && !remountingEmpty) existing = host.querySelector('.leaf[data-leaf="' + leaf.key + '"]');
      if (existing && existing.isConnected === false) existing = null;
      if (!existing) {
        existing = makeLiveLeaf(leaf, state, labels);
        existing.setAttribute('data-lod', '1');
        pending.push({ host: host, node: existing });
        mutated = true;
      } else if (existing.getAttribute('data-state') !== state) {
        existing.setAttribute('data-state', state);
        existing.setAttribute('class', 'leaf leaf-' + state);
        fillLeafArt(existing, state, C.leafDrawScale(leaf), true);
        existing._leafArt = null;
        existing._leafSparks = undefined;
        writeLeafPose(existing, leaf);
      } else {
        writeLeafPose(existing, leaf);
      }
      if (existing.getAttribute('tabindex') !== '-1') existing.setAttribute('tabindex', '-1');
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
      pinCache: !!(options && options.pinCanvas),
      stateOfLeaf: function (leaf) {
        return C.leafState(options, leafShoot(model, leaf), leaf.index);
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
    if (C.zoomBitmapVisible(svg) && stage.querySelector('#ginkgoLeafCanvas')) return;
    Scale.paintCanvas(stage, svg, model, {
      view: options && options.view,
      viewW: options && options.viewW,
      viewH: options && options.viewH,
      zoom: zoom,
      camera: camera,
      states: options && options.states,
      stateGen: options && options.stateGen,
      stateOfLeaf: function (leaf) {
        return C.leafState(options, leafShoot(model, leaf), leaf.index);
      }
    });
  }

  function drawShoot(parent, shoot, options) {
    var selected = options && options.selected && options.selected.kind === 'shoot' && options.selected.id === shoot.id;
    var g = C.svgEl('g', {
      'data-shoot': shoot.id,
      'data-course': shoot.course || '',
      'data-short': shoot.short ? '1' : '0'
    });
    if (shoot.startHere) {
      (shoot.twigs || []).forEach(function (twig) {
        var tg = C.svgEl('g', {
          'data-twig': twig.id,
          'data-chapter': twig.chapterId
        });
        writeBox(tg, twigBounds(twig));
        /* aria-label keeps the twig name without a title node on every chapter. */
        if (twig.title) tg.setAttribute('aria-label', twig.title);
        if (!(options && options.scaleLod)) {
          twig.leaves.forEach(function (leaf) {
            tg.appendChild(makeLeaf(leaf, C.leafState(options, shoot, leaf.index)));
          });
        }
        g.appendChild(tg);
      });
      parent.appendChild(g);
      return;
    }
    if (shoot.short) {
      g.appendChild(C.svgEl('path', {
        class: 'short-flag',
        'data-role': 'shoot-flag',
        d: flagRibbon(shoot),
        fill: 'none',
        stroke: '#e7b15a',
        'stroke-width': String(flagStrokeOf(shoot)),
        'stroke-dasharray': flagDashOf(shoot)
      }));
    }
    g.appendChild(C.svgEl('path', {
      'data-role': 'shoot-wood',
      d: shootRibbon(shoot),
      fill: '#6b4428',
      stroke: selected ? '#f0d78c' : 'none',
      'stroke-width': selected ? 2.5 : 0
    }));
    (shoot.twigs || []).forEach(function (twig) {
      var tg = C.svgEl('g', {
        'data-twig': twig.id,
        'data-chapter': twig.chapterId
      });
      writeBox(tg, twigBounds(twig));
      tg.appendChild(C.svgEl('path', {
        'data-role': 'twig-wood',
        d: twigRibbon(twig),
        fill: '#9a6840'
      }));
      /* aria-label keeps the twig name without a title node on every chapter. */
      if (twig.title) tg.setAttribute('aria-label', twig.title);
      /* Live scale mode mounts leaf DOM later, and only for the near-zoom viewport. */
      if (!(options && options.scaleLod)) {
        twig.leaves.forEach(function (leaf) {
          tg.appendChild(makeLeaf(leaf, C.leafState(options, shoot, leaf.index)));
        });
      }
      g.appendChild(tg);
    });
    var label = options && options.labels && options.labels[shoot.course];
    if (label) {
      var clear = shoot.labelClear;
      var reach = shoot.labelReach == null ? 16 : shoot.labelReach;
      var name = C.svgEl('text', {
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
      var flag = C.svgEl('text', {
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
      for (var s = 0; s < C.STYLE_KEYS.length; s++) {
        h = mixHash(h, C.STYLE_KEYS[s]);
        h = mixHash(h, Number(model.style[C.STYLE_KEYS[s]]).toFixed(4));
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
    if (!isFinite(scale)) scale = C.METRICS.leafScale;
    var px = Math.abs(scale) * SYMBOL_BOX.width * (zoom || 1);
    var detail = px >= C.DETAIL_PX ? '1' : '0';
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
      C.frameWork.leafVisits += 1;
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
          fillLeafArt(leaf, leaf.getAttribute('data-state') || 'green', isFinite(hiddenScale) ? hiddenScale : C.METRICS.leafScale, false);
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
    var ratio = scale / C.METRICS.leafScale;
    if (!isFinite(ratio) || ratio <= 0) ratio = 1;
    blur.setAttribute('stdDeviation', (0.9 * ratio).toFixed(3));
  }

  function modelLeafScale(model) {
    var shoots = model && model.shoots || [];
    for (var i = 0; i < shoots.length; i++) {
      var leaves = shoots[i].leaves || [];
      if (leaves.length && isFinite(leaves[0].scale)) return leaves[0].scale;
    }
    return C.METRICS.leafScale;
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

  function drawSky(svg, width, height) {
    var sky = svg.querySelector('#sky');
    if (!sky) return;
    while (sky.firstChild) sky.removeChild(sky.firstChild);
    sky.appendChild(C.svgEl('rect', {
      class: 'sky-hit',
      x: '0',
      y: '0',
      width: String(width || 1),
      height: String(height || 1),
      fill: 'transparent'
    }));
    var rand = C.mulberry32(0x91a2c3);
    var count = 150;
    for (var i = 0; i < count; i++) {
      var x = rand() * (width || 1);
      var y = rand() * (height || 1);
      var bright = rand();
      sky.appendChild(C.svgEl('circle', {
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
    active: false,
    starts: 0,
    svg: null,
    paused: false,
    held: false,
    listening: false,
    mq: null,
    reason: ''
  };

  /* CSS owns the float so an idle tree does not schedule a rAF every frame.
     The editor page does not load skilltree.css, so the renderer injects the
     same rules once. Phase is a custom property set on each spark. */
  /* Rise and fade follow the old 1.7s life. Sway keeps the old 420ms sine,
     whose period is 2π·420ms, so the two motions stay independent. */
  var SPARKLE_LIFE_MS = 1700;
  var SPARKLE_SWAY_MS = 420 * Math.PI * 2;

  function sparkleRiseStops() {
    var stops = [];
    for (var i = 0; i <= 16; i++) {
      var life = i / 16;
      var alpha = Math.sin(life * Math.PI);
      var dy = -4 - life * 26;
      stops.push((life * 100).toFixed(2) + '%{opacity:' + alpha.toFixed(3) +
        ';transform:translate(-3.5px,' + dy.toFixed(2) + 'px)}');
    }
    return stops.join('');
  }

  function sparkleWaveStops() {
    var stops = [];
    for (var i = 0; i <= 16; i++) {
      var turn = i / 16;
      stops.push((turn * 100).toFixed(2) + '%{--sparkle-wave:' + Math.sin(turn * Math.PI * 2).toFixed(4) + '}');
    }
    return stops.join('');
  }

  function ensureSparkleStyle() {
    if (typeof document === 'undefined' || document.getElementById('ginkgoSparkleStyle')) return;
    var style = document.createElement('style');
    style.id = 'ginkgoSparkleStyle';
    var life = (SPARKLE_LIFE_MS / 1000) + 's';
    var sway = (SPARKLE_SWAY_MS / 1000) + 's';
    /* Deltas are relative to the image origin x=0,y=-16. The old rAF loop
       wrote absolute x/y, so the CSS path has to subtract that origin.
       Sway lives on a wrapper so it can keep its own period while the
       image rises and fades. Amplitude grows from 2px to 6px across life. */
    style.textContent =
      '@property --sparkle-amp{syntax:"<number>";inherits:true;initial-value:2}' +
      '@property --sparkle-wave{syntax:"<number>";inherits:false;initial-value:0}' +
      '.bud-sparkle-sway{animation:ginkgo-bud-amp ' + life + ' linear infinite,ginkgo-bud-wave ' + sway + ' linear infinite;' +
      'animation-delay:calc(var(--sparkle-phase,0) * -' + life + '),calc(var(--sparkle-phase,0) * -' + sway + ');' +
      'transform:translateX(calc(var(--sparkle-amp) * var(--sparkle-wave) * 1px))}' +
      '.bud-sparkle{transform-box:fill-box;transform-origin:center;animation:ginkgo-bud-sparkle ' + life + ' linear infinite;' +
      'animation-delay:calc(var(--sparkle-phase,0) * -' + life + ')}' +
      '.sparkle-held .bud-sparkle,.sparkle-held .bud-sparkle-sway,.sparkle-paused .bud-sparkle,.sparkle-paused .bud-sparkle-sway{animation-play-state:paused}' +
      '@keyframes ginkgo-bud-sparkle{' + sparkleRiseStops() + '}' +
      '@keyframes ginkgo-bud-amp{0%{--sparkle-amp:2}100%{--sparkle-amp:6}}' +
      '@keyframes ginkgo-bud-wave{' + sparkleWaveStops() + '}' +
      '@media (prefers-reduced-motion:reduce){.bud-sparkle,.bud-sparkle-sway{animation:none}}';
    (document.head || document.documentElement).appendChild(style);
  }

  function setSparkleClass(name, on) {
    if (!sparkle.svg || !sparkle.svg.classList) return;
    sparkle.svg.classList.toggle(name, !!on);
  }

  function motionReduced() {
    return !!(sparkle.mq && sparkle.mq.matches);
  }

  function tearDownSparkles(reason) {
    if (sparkle.raf) {
      cancelAnimationFrame(sparkle.raf);
      sparkle.raf = 0;
    }
    sparkle.active = false;
    sparkle.paused = false;
    sparkle.reason = reason || '';
    setSparkleClass('sparkle-held', false);
    setSparkleClass('sparkle-paused', false);
    if (typeof document === 'undefined') return;
    /* The live page mounts #ginkgoTree. The editor still mounts #tree.
       Prefer the SVG syncSparkles already stored so a hidden tab drops
       the sparkle nodes instead of leaving the CSS animations running. */
    var roots = [];
    if (sparkle.svg) roots.push(sparkle.svg);
    else {
      var live = document.getElementById('ginkgoTree');
      var editor = document.getElementById('tree');
      if (live) roots.push(live);
      if (editor && editor !== live) roots.push(editor);
    }
    for (var r = 0; r < roots.length; r++) {
      var groups = roots[r].querySelectorAll('.bud-sparkles');
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].parentNode) groups[i].parentNode.removeChild(groups[i]);
      }
    }
  }

  function ensureSparkleListeners() {
    if (sparkle.listening || typeof document === 'undefined' || typeof window === 'undefined') return;
    sparkle.listening = true;
    ensureSparkleStyle();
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
        sparkle.active = false;
        if (sparkle.raf) {
          cancelAnimationFrame(sparkle.raf);
          sparkle.raf = 0;
        }
        sparkle.reason = 'reduced-motion';
        setSparkleClass('sparkle-paused', true);
        if (sparkle.svg && !document.hidden) freezeSparkles();
      } else {
        sparkle.paused = false;
        setSparkleClass('sparkle-paused', false);
        syncSparkles(sparkle.svg);
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onMotion);
    else if (mq.addListener) mq.addListener(onMotion);
  }

  function sparkleSprite(scale, dpr, treeSize) {
    var bucket = C.scaleBucket(scale, dpr, treeSize);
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
    group = C.svgEl('g', {
      class: 'bud-sparkles',
      'data-bucket': token,
      transform: 'scale(' + scale + ')',
      'pointer-events': 'none'
    });
    var key = leaf.getAttribute('data-leaf') || leaf.getAttribute('data-skill') || 'leaf';
    var seed = C.hashString(key) / 4294967296;
    for (var i = 0; i < 4; i++) {
      var phase = (seed + i * 0.23) % 1;
      var sway = C.svgEl('g', {
        class: 'bud-sparkle-sway',
        'pointer-events': 'none'
      });
      var dot = C.svgEl('image', {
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
      if (sway.style) sway.style.setProperty('--sparkle-phase', phase.toFixed(4));
      if (dot.style) dot.style.setProperty('--sparkle-phase', phase.toFixed(4));
      sway.appendChild(dot);
      group.appendChild(sway);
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
    if (sparkle.active && !sparkle.held) {
      sparkle.reason = 'running';
      return;
    }
    if (sparkle.held) return;
    if (motionReduced()) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    ensureSparkleStyle();
    sparkle.starts += 1;
    sparkle.active = true;
    sparkle.raf = 0;
    sparkle.reason = 'running';
    setSparkleClass('sparkle-paused', false);
    setSparkleClass('sparkle-held', false);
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
      sparkle.active = false;
      /* Reduced motion stays paused even when no float bud is on screen.
         Clearing the flag made a zoom into an empty patch look unpaused. */
      sparkle.paused = motionReduced();
      sparkle.reason = sparkle.paused ? 'reduced-motion' : 'offscreen';
      return;
    }
    var dpr = C.deviceRatio();
    var treeSize = C.treeSizeOf(svg);
    for (var i = 0; i < buds.length; i++) {
      var scale = parseFloat(buds[i].getAttribute('data-scale'));
      var sprite = sparkleSprite(isFinite(scale) ? scale : C.METRICS.leafScale, dpr, treeSize);
      ensureParticles(buds[i], sprite);
    }
    if (motionReduced()) {
      sparkle.paused = true;
      sparkle.active = false;
      if (sparkle.raf) {
        cancelAnimationFrame(sparkle.raf);
        sparkle.raf = 0;
      }
      sparkle.reason = 'reduced-motion';
      setSparkleClass('sparkle-paused', true);
      freezeSparkles();
      return;
    }
    sparkle.paused = false;
    setSparkleClass('sparkle-paused', false);
    startSparkleLoop();
  }

  C.alignWood = alignWood;
  C.applyLabelClear = applyLabelClear;
  C.applyLod = applyLod;
  C.applyLodBand = applyLodBand;
  C.bez3 = bez3;
  C.boxOutside = boxOutside;
  C.clearStaleSparkles = clearStaleSparkles;
  C.cullAndLod = cullAndLod;
  C.drawLimb = drawLimb;
  C.drawShoot = drawShoot;
  C.drawSky = drawSky;
  C.drawTrunk = drawTrunk;
  C.ensureDefs = ensureDefs;
  C.ensureParticles = ensureParticles;
  C.ensureSparkleListeners = ensureSparkleListeners;
  C.ensureWood = ensureWood;
  C.fillLeafArt = fillLeafArt;
  C.flagDashOf = flagDashOf;
  C.flagRibbon = flagRibbon;
  C.flagStrokeOf = flagStrokeOf;
  C.flagWidthAt = flagWidthAt;
  C.flagWidthOf = flagWidthOf;
  C.freezeSparkles = freezeSparkles;
  C.frontProfile = frontProfile;
  C.identityStamp = identityStamp;
  C.indexNodes = indexNodes;
  C.invalidateWorldIndex = invalidateWorldIndex;
  C.leafPaths = leafPaths;
  C.leafShell = leafShell;
  C.leafShoot = leafShoot;
  C.leafSymbols = leafSymbols;
  C.leafUse = leafUse;
  C.limbExitT = limbExitT;
  C.limbJointPath = limbJointPath;
  C.limbRibbon = limbRibbon;
  C.makeLeaf = makeLeaf;
  C.makeLiveLeaf = makeLiveLeaf;
  C.mixHash = mixHash;
  C.modelLeafScale = modelLeafScale;
  C.motionReduced = motionReduced;
  C.pointOutside = pointOutside;
  C.poseStamp = poseStamp;
  C.profilePath = profilePath;
  C.rebuildWorld = rebuildWorld;
  C.scaleLabels = scaleLabels;
  C.setCulled = setCulled;
  C.shootRibbon = shootRibbon;
  C.sparkleSprite = sparkleSprite;
  C.startSparkleLoop = startSparkleLoop;
  C.stepSparkles = stepSparkles;
  C.syncGoldGlow = syncGoldGlow;
  C.syncLiveLeafDom = syncLiveLeafDom;
  C.syncScaleLod = syncScaleLod;
  C.syncSparkles = syncSparkles;
  C.tearDownSparkles = tearDownSparkles;
  C.trunkProfile = trunkProfile;
  C.trunkSideX = trunkSideX;
  C.trunkStamp = trunkStamp;
  C.twigBounds = twigBounds;
  C.twigNodeOf = twigNodeOf;
  C.twigRibbon = twigRibbon;
  C.updatePoses = updatePoses;
  C.updateTrunk = updateTrunk;
  C.visibleFloatBuds = visibleFloatBuds;
  C.woodGradient = woodGradient;
  C.worldIndex = worldIndex;
  C.writeBox = writeBox;
  C.writeLeafPose = writeLeafPose;
  C.PETIOLE_BASE = PETIOLE_BASE;
  C.SYMBOL_BOX = SYMBOL_BOX;
  C.FAN_CENTROID = FAN_CENTROID;
  C.BLADE = BLADE;
  C.VEINS = VEINS;
  C.PETIOLE = PETIOLE;
  C.LEAF_INK_HEIGHT = LEAF_INK_HEIGHT;
  C.SIMPLE_BLADE = SIMPLE_BLADE;
  C.SIMPLE_PETIOLE = SIMPLE_PETIOLE;
  C.BUD_PETIOLE = BUD_PETIOLE;
  C.BUD_BODY = BUD_BODY;
  C.BUD_SCALES = BUD_SCALES;
  C.CLOSED_PETIOLE = CLOSED_PETIOLE;
  C.CLOSED_BODY = CLOSED_BODY;
  C.CLOSED_SCALES = CLOSED_SCALES;
  C.BURST_PETIOLE = BURST_PETIOLE;
  C.BURST_SCALES = BURST_SCALES;
  C.BURST_TIPS = BURST_TIPS;
  C.HALF_PETIOLE = HALF_PETIOLE;
  C.HALF_BLADE = HALF_BLADE;
  C.HALF_VEINS = HALF_VEINS;
  C.SPARKLES = SPARKLES;
  C.SPARKLE_R = SPARKLE_R;
  C.spriteCache = spriteCache;
  C.STAGE_LIST = STAGE_LIST;
  C.leafShells = leafShells;
  C.worldIndexCache = worldIndexCache;
  C.sparkle = sparkle;
})(typeof window !== 'undefined' ? window : globalThis);
