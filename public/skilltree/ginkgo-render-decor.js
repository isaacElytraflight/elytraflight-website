/* Ginkgo renderer decorative crown foliage.
   Loads after ginkgo-render-labels.js.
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
  var LABEL_EDGES = C.LABEL_EDGES;
  var LABEL_HYST = C.LABEL_HYST;
  var labelCache = C.labelCache;
  var BADGE_PAD = C.BADGE_PAD;
  var BADGE_ICON = C.BADGE_ICON;
  var BADGE_GAP = C.BADGE_GAP;
  var BADGE_H = C.BADGE_H;
  var BADGE_FONT = C.BADGE_FONT;
  var nearScratch = C.nearScratch;
  var BADGE_NUDGE = C.BADGE_NUDGE;
  var sparkle = C.sparkle;

  /* Background foliage stays translucent so it never reads as a skill,
     but strong enough to read as a crown behind the real leaves. */
  var DECOR_OPACITY = 0.55;
  var DECOR_OPACITY_NIGHT = 0.64;
  var DECOR_CACHE_MAX = 3;
  var DECOR_STATES = ['soon', 'unpracticed', 'practiced', 'level1', 'level2', 'mastered'];
  /* Symbol-space radius from a fan centroid to the drawn blade tip. The side
     tip sits about 55 units out, so a shorter disk lets a background fan
     cover a real leaf tip. Label clearance is much larger than the leaf and
     must not be used as this reach. */
  var DECOR_REAL_REACH = 56;
  var DECOR_SELF_REACH = 56;
  var decorStates = typeof WeakMap === 'function' ? new WeakMap() : null;
  var decorMemo = { key: '', plan: null };
  C.decorInkCache = null;


  /**
   * Map a displayed leaf state onto one of the six decorative states.
   * Ready shares the closed green bud with unpracticed, and decorative
   * leaves never sparkle, so ready counts join unpracticed.
   * `state` is the string `leafState` returns. Returns a key in DECOR_STATES.
   */
  function decorStateKey(state) {
    var key = C.stageGeometry(state).key;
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
        counts[decorStateKey(C.leafState(options, shoots[s], leaves[i].index))] += 1;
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
    var h = C.mixHash(0x811c9dc5, learner || '');
    var shoots = model && model.shoots || [];
    for (var s = 0; s < shoots.length; s++) {
      h = C.mixHash(h, shoots[s].id);
      h = C.mixHash(h, shoots[s].course || '');
      var leaves = shoots[s].leaves || [];
      for (var i = 0; i < leaves.length; i++) h = C.mixHash(h, leaves[i].key);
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
        var scale = Math.abs(C.leafDrawScale(leaf));
        if (!(scale > 0)) scale = 0.044;
        /* clearRadius includes label padding and is several times the drawn
           fan. A disk that size, repeated out to the badge, paves the crown.
           Block the fan body and the badge anchor instead, so the gaps
           between twigs stay open. */
        var fan = C.leafFanPoint(leaf);
        var fanReach = scale * DECOR_REAL_REACH;
        if (!(fanReach > 1)) fanReach = 4;
        index.addDisk({ x: fan.x, y: fan.y, r: fanReach });
        index.addDisk({ x: leaf.x, y: leaf.y, r: Math.max(3, scale * 16) });
        var outward = leaf.outward || { x: 1, y: 0 };
        var skillClear = C.labelClearPoint({ x: leaf.x, y: leaf.y }, outward, [leaf]);
        index.addDisk({ x: skillClear.x, y: skillClear.y, r: Math.max(12, scale * 18) });
      }
      var twigs = shoot.twigs || [];
      for (var t = 0; t < twigs.length; t++) {
        var twig = twigs[t];
        if (!twig.tip) continue;
        var chapterClear = C.labelClearPoint(
          twig.tip,
          C.labelOutward(twig.tip.x, twig.dir ? twig.dir.x : 1),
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
    var axis = C.rotateVec(C.norm(dir.x, dir.y), spin);
    var start = { x: origin.x, y: origin.y };
    var tip = { x: start.x + axis.x * twigLen, y: start.y + axis.y * twigLen };
    var side = C.norm(-axis.y, axis.x);
    var count = rand() > 0.72 ? 3 : 2;
    var made = [];
    for (var i = 0; i < count; i++) {
      if (leaves.length + made.length >= cap) break;
      var along = twigLen * (0.70 + i * 0.12);
      var lateral = (i % 2 === 0 ? 1 : -1) * twigLen * (0.08 + rand() * 0.12);
      var scale = leafScale * (0.46 + rand() * 0.18);
      var px = start.x + axis.x * along + side.x * lateral;
      var py = start.y + axis.y * along + side.y * lateral;
      var leafDir = C.rotateVec(axis, (i - (count - 1) / 2) * 16);
      var rot = Math.atan2(leafDir.y, leafDir.x) * 180 / Math.PI + 90;
      var leaf = { x: px, y: py, rot: rot, scale: scale };
      var fan = C.leafUserPoint(leaf, 0, -34);
      /* The blade tip is measured from the fan centroid. Testing the older
         (0, -34) sample leaves the centroids close enough for tips to meet. */
      var body = C.leafFanPoint(leaf);
      var reach = Math.abs(scale) * DECOR_SELF_REACH;
      if (!decorInCrown(bounds, fan.x, fan.y) || !decorInCrown(bounds, px, py)) continue;
      if (index.blocked(body.x, body.y, reach) || index.blocked(fan.x, fan.y, reach) || index.blocked(px, py, reach * 0.35)) continue;
      leaf.fanX = fan.x;
      leaf.fanY = fan.y;
      leaf.bodyX = body.x;
      leaf.bodyY = body.y;
      leaf.reach = reach;
      made.push(leaf);
    }
    if (!made.length) return false;
    /* The inner half of an attached side twig sits beside the parent wood.
       Test the outer stem, where the decorative leaves actually hang. */
    if (index.blocked(start.x + (tip.x - start.x) * 0.72, start.y + (tip.y - start.y) * 0.72, 2)) return false;
    twigs.push({ x0: start.x, y0: start.y, x1: tip.x, y1: tip.y });
    for (var m = 0; m < made.length; m++) {
      leaves.push(made[m]);
      index.addDisk({ x: made[m].bodyX, y: made[m].bodyY, r: made[m].reach });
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
        var reach = leaf.clearRadius > 0 ? leaf.clearRadius : C.leafRadiusOf(leaf.scale, 'green');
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
   * Place one decorative side twig rooted on real wood.
   * Tries the preferred outward side first, then the other side, so a blocked
   * gap can still grow a twig without leaving the shoot, limb, or parent twig.
   * Returns true when a cluster was placed.
   */
  function decorTryAttached(index, bounds, leaves, twigs, origin, outward, twigLen, leafScale, rand, cap) {
    if (decorTryCluster(index, bounds, leaves, twigs, origin, outward, twigLen, leafScale, rand, cap)) return true;
    var flipped = { x: -outward.x, y: -outward.y };
    return decorTryCluster(index, bounds, leaves, twigs, origin, flipped, twigLen, leafScale, rand, cap);
  }

  /**
   * Place decorative twigs in the gaps between real twigs.
   * Every decorative twig starts on a real shoot, limb, or twig and grows
   * outward like a side twig. `rand` is the position stream, so a later state
   * shuffle cannot move them. The crown is `decorCrownBox`, not `model.bounds`,
   * so stage radii cannot change which candidates are kept. Returns
   * `{ leaves, twigs }`. Leaves do not yet have states.
   */
  function placeDecorative(model, rand) {
    var leaves = [];
    var twigs = [];
    var bounds = decorCrownBox(model);
    var shoots = model && model.shoots || [];
    if (!shoots.length || !bounds) return { leaves: leaves, twigs: twigs };
    var index = decorBlocks(model);
    var style = model.style || C.STYLE_DEFAULTS;
    var treeSize = style.tree_size > 0 ? style.tree_size : 1;
    var twigMul = style.twig_length > 0 ? style.twig_length : C.STYLE_DEFAULTS.twig_length;
    var baseTwig = C.METRICS.twigLength * treeSize * twigMul;
    var leafScale = C.modelLeafScale(model);
    var realCount = 0;
    for (var n = 0; n < shoots.length; n++) realCount += (shoots[n].leaves || []).length;
    var cap = Math.max(8, Math.min(180, Math.round(Math.max(realCount, 4) * 0.85)));
    var thickness = (style.twig_thickness > 0 ? style.twig_thickness : 1) * treeSize;
    for (var s = 0; s < shoots.length; s++) {
      var shoot = shoots[s];
      if (!shoot.base || !shoot.dir || !(shoot.length > 0)) continue;
      var side = C.norm(-shoot.dir.y, shoot.dir.x);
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
        var neighbor = marks[gap].dir || marks[gap + 1].dir;
        var sign = 1;
        if (neighbor) {
          var dot = neighbor.x * side.x + neighbor.y * side.y;
          sign = dot >= 0 ? -1 : 1;
        } else if (rand() < 0.5) sign = -1;
        var outward = { x: side.x * sign, y: side.y * sign };
        var twigLen = baseTwig * (1.28 + rand() * 0.28);
        var alongFracs = [0.5, 0.34, 0.66, 0.22, 0.78];
        for (var fi = 0; fi < alongFracs.length; fi++) {
          var at = marks[gap].dist + span * alongFracs[fi];
          var origin = {
            x: shoot.base.x + shoot.dir.x * at,
            y: shoot.base.y + shoot.dir.y * at
          };
          if (decorTryAttached(index, bounds, leaves, twigs, origin, outward, twigLen, leafScale, rand, cap)) break;
        }
      }
      for (var tw = 0; tw < ranked.length; tw++) {
        if (leaves.length >= cap) break;
        var hostTwig = ranked[tw];
        if (!hostTwig.base || !hostTwig.tip || !hostTwig.dir) continue;
        var hostLen = hostTwig.length > 0 ? hostTwig.length : Math.hypot(hostTwig.tip.x - hostTwig.base.x, hostTwig.tip.y - hostTwig.base.y);
        if (!(hostLen > baseTwig * 0.35)) continue;
        var hostSide = C.norm(-hostTwig.dir.y, hostTwig.dir.x);
        var hostSign = rand() < 0.5 ? -1 : 1;
        var hostOut = { x: hostSide.x * hostSign, y: hostSide.y * hostSign };
        var hostOrigin = {
          x: hostTwig.base.x + (hostTwig.tip.x - hostTwig.base.x) * 0.58,
          y: hostTwig.base.y + (hostTwig.tip.y - hostTwig.base.y) * 0.58
        };
        var hostLenDecor = baseTwig * (0.72 + rand() * 0.18);
        decorTryAttached(index, bounds, leaves, twigs, hostOrigin, hostOut, hostLenDecor, leafScale, rand, cap);
        if (leaves.length >= cap) break;
        /* Continue past the real tip into the outer crown, still rooted on
           that twig, so packed fans beside the shoot do not empty the crown. */
        var tipOut = C.norm(hostTwig.dir.x, hostTwig.dir.y);
        var tipLen = baseTwig * (0.55 + rand() * 0.2);
        if (!decorTryCluster(index, bounds, leaves, twigs, hostTwig.tip, tipOut, tipLen, leafScale, rand, cap)) {
          var tipSide = C.norm(-tipOut.y, tipOut.x);
          if (!decorTryCluster(index, bounds, leaves, twigs, hostTwig.tip, tipSide, tipLen, leafScale, rand, cap)) {
            decorTryCluster(index, bounds, leaves, twigs, hostTwig.tip, { x: -tipSide.x, y: -tipSide.y }, tipLen, leafScale, rand, cap);
          }
        }
      }
      if (leaves.length < cap && shoot.tip) {
        var shootOut = C.norm(shoot.dir.x, shoot.dir.y);
        if (!decorTryCluster(index, bounds, leaves, twigs, shoot.tip, shootOut, baseTwig * (0.5 + rand() * 0.18), leafScale, rand, cap)) {
          var shootSide = C.norm(-shootOut.y, shootOut.x);
          decorTryCluster(index, bounds, leaves, twigs, shoot.tip, shootSide, baseTwig * (0.48 + rand() * 0.16), leafScale, rand, cap);
        }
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
      var limbMarks = [0.18];
      for (var m = 0; m < onLimb.length; m++) limbMarks.push(onLimb[m].t);
      limbMarks.push(0.88);
      for (var limbGap = 0; limbGap < limbMarks.length - 1; limbGap++) {
        if (leaves.length >= cap) break;
        if (limbMarks[limbGap + 1] - limbMarks[limbGap] < 0.14) continue;
        var len = baseTwig * (1.28 + rand() * 0.28);
        var limbFracs = [0.5, 0.34, 0.66, 0.22, 0.78];
        for (var lf = 0; lf < limbFracs.length; lf++) {
          var limbAt = limbMarks[limbGap] + (limbMarks[limbGap + 1] - limbMarks[limbGap]) * limbFracs[lf];
          var point = C.pointOnCurve(limb.curve, limbAt);
          var tangent = C.tangentOnCurve(limb.curve, limbAt);
          var perp = C.upwardPerp(tangent);
          if (decorTryAttached(index, bounds, leaves, twigs, point, perp, len, leafScale, rand, cap)) break;
        }
      }
      if (leaves.length < cap && limb.tip) {
        var limbTipDir = C.tangentOnCurve(limb.curve, 1);
        decorTryCluster(index, bounds, leaves, twigs, limb.tip, limbTipDir, baseTwig * (0.7 + rand() * 0.2), leafScale, rand, cap);
      }
    }
    for (var w = 0; w < twigs.length; w++) twigs[w].width = Math.max(1.1, 2.4 * thickness);
    return { leaves: leaves, twigs: twigs };
  }

  function decorLayoutStamp(leaves, twigs) {
    var h = 0x811c9dc5;
    for (var i = 0; i < leaves.length; i++) {
      h = C.mixHash(h, leaves[i].x.toFixed(2));
      h = C.mixHash(h, leaves[i].y.toFixed(2));
      h = C.mixHash(h, leaves[i].rot.toFixed(2));
      h = C.mixHash(h, leaves[i].scale.toFixed(4));
    }
    for (var t = 0; t < twigs.length; t++) {
      h = C.mixHash(h, twigs[t].x0.toFixed(2));
      h = C.mixHash(h, twigs[t].y0.toFixed(2));
      h = C.mixHash(h, twigs[t].x1.toFixed(2));
      h = C.mixHash(h, twigs[t].y1.toFixed(2));
    }
    return h.toString(16);
  }

  function decorStateStamp(leaves) {
    var h = 0x811c9dc5;
    for (var i = 0; i < leaves.length; i++) h = C.mixHash(h, leaves[i].state || '');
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
    var memoKey = seed + '|' + C.poseStamp(model) + '|' + decorCrownKey(decorCrownBox(model)) + '|' + ratio;
    if (decorMemo.key === memoKey && decorMemo.plan) return decorMemo.plan;
    var placed = placeDecorative(model, C.mulberry32(seed));
    var deck = decorDeal(placed.leaves.length, source, C.mulberry32(C.mixHash(seed, 'states')));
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
    if (C.decorInkCache) return C.decorInkCache;
    var Ctor = typeof Path2D === 'function' ? Path2D : function PathStub(d) { this.d = d; };
    C.decorInkCache = {
      budScales: new Ctor(C.BUD_SCALES),
      closedScales: new Ctor(C.CLOSED_SCALES),
      burstScales: new Ctor(C.BURST_SCALES),
      burstTips: new Ctor(C.BURST_TIPS),
      burstPetiole: new Ctor(C.BURST_PETIOLE),
      halfPetiole: new Ctor(C.HALF_PETIOLE)
    };
    return C.decorInkCache;
  }

  /**
   * Paint one decorative leaf in symbol space. No glow and no sparkle.
   * `state` is one of the six keys. `night` lightens the ink on a dark sky.
   */
  function paintDecorLeaf(ctx, state, night) {
    var geom = C.stageGeometry(state);
    var paths = C.leafPaths();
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
      fo = C.svgEl('foreignObject', { 'pointer-events': 'none' });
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
    var outside = !!(view && C.boxOutside(view, host));
    if (outside) host.setAttribute('data-culled', '1');
    else host.removeAttribute('data-culled');
    if (host.getAttribute('data-pan') === '1' || outside) host.setAttribute('display', 'none');
    else host.removeAttribute('display');
  }

  function ensureDecorHost(svg, world, plan) {
    var parent = world.parentNode || svg;
    var host = parent.querySelector('#decorLayer');
    if (!host) {
      host = C.svgEl('g', {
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
    var night = C.labelNight();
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
    var night = C.labelNight();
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

  C.buildDecorEntry = buildDecorEntry;
  C.compositeDecor = compositeDecor;
  C.cullDecorHost = cullDecorHost;
  C.decorBitmapFor = decorBitmapFor;
  C.decorBlankCounts = decorBlankCounts;
  C.decorBlocks = decorBlocks;
  C.decorBoundsOf = decorBoundsOf;
  C.decorCacheKey = decorCacheKey;
  C.decorCrownBox = decorCrownBox;
  C.decorCrownKey = decorCrownKey;
  C.decorDeal = decorDeal;
  C.decorHex = decorHex;
  C.decorInCrown = decorInCrown;
  C.decorIndex = decorIndex;
  C.decorInk = decorInk;
  C.decorLabelPad = decorLabelPad;
  C.decorLayoutStamp = decorLayoutStamp;
  C.decorPanToken = decorPanToken;
  C.decorPixels = decorPixels;
  C.decorSeed = decorSeed;
  C.decorSnapshot = decorSnapshot;
  C.decorSourceCounts = decorSourceCounts;
  C.decorStateKey = decorStateKey;
  C.decorStateOf = decorStateOf;
  C.decorStateStamp = decorStateStamp;
  C.decorTryCluster = decorTryCluster;
  C.decorZoomBucket = decorZoomBucket;
  C.decorativePlan = decorativePlan;
  C.ensureDecor = ensureDecor;
  C.ensureDecorHost = ensureDecorHost;
  C.findDecorEntry = findDecorEntry;
  C.fitDecorFrame = fitDecorFrame;
  C.mountDecorCanvas = mountDecorCanvas;
  C.paintDecorLeaf = paintDecorLeaf;
  C.placeDecorative = placeDecorative;
  C.rememberDecorEntry = rememberDecorEntry;
  C.removeDecor = removeDecor;
  C.scheduleDecorBuild = scheduleDecorBuild;
  C.setDecorPanHidden = setDecorPanHidden;
  C.syncDecorative = syncDecorative;
  C.DECOR_OPACITY = DECOR_OPACITY;
  C.DECOR_OPACITY_NIGHT = DECOR_OPACITY_NIGHT;
  C.DECOR_CACHE_MAX = DECOR_CACHE_MAX;
  C.DECOR_STATES = DECOR_STATES;
  C.DECOR_REAL_REACH = DECOR_REAL_REACH;
  C.DECOR_SELF_REACH = DECOR_SELF_REACH;
  C.decorStates = decorStates;
  C.decorMemo = decorMemo;
})(typeof window !== 'undefined' ? window : globalThis);
