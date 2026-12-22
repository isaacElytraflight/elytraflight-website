/* Live Ginkgo hit testing, pointer pan, keyboard focus, and selection.
   Loads after ginkgo-live-snap.js.
   This file does not write progress. */
(function (root) {
  'use strict';

  var C = root.__GinkgoLiveCore;
  if (!C) throw new Error('ginkgo-live-core.js must load first');

  function showTarget(kind, id, fly) {
    C.target = kind && id ? { kind: kind, id: id } : null;
    /* A held target stays on vectors. Clearing it lets the overview bitmap return. */
    C.crispHold = !!C.target;
    var cam = fly ? C.cameraFor(kind, id) : null;
    if (cam) C.flyTo(cam);
    else C.paint();
  }

  function firstLeaf(skillId) {
    var list = C.leavesBySkill[skillId];
    return list && list.length ? list[0] : null;
  }

  function anchorLeaf() {
    var leaf = C.anchorKey && C.leafByKey[C.anchorKey];
    if (leaf && leaf.skillId === C.anchorId) return leaf;
    return C.firstLeaf(C.anchorId);
  }

  function highlight(id, focus) {
    C.anchorId = id || '';
    if (!C.model) return;
    if (!id) {
      C.anchorKey = '';
      C.showTarget('', '', false);
      return;
    }
    var keep = C.anchorKey && C.leafByKey[C.anchorKey];
    if (!keep || keep.skillId !== id) {
      var next = C.firstLeaf(id);
      C.anchorKey = next ? next.key : '';
    }
    C.showTarget('leaf', id, !!focus);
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
    if (!C.svg) return true;
    var size = C.clientSize();
    var ax = C.view.x + x1 * C.view.k;
    var ay = C.view.y + y1 * C.view.k;
    var bx = C.view.x + x2 * C.view.k;
    var by = C.view.y + y2 * C.view.k;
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
    if (!C.crossesView(x1, y1, x2, y2)) return;
    var sw = (3 / (C.view.k || 1)).toFixed(2);
    C.links.appendChild(C.svgEl('line', {
      x1: x1.toFixed(2),
      y1: y1.toFixed(2),
      x2: x2.toFixed(2),
      y2: y2.toFixed(2),
      class: kind,
      stroke: kind === 'in' ? C.IN : C.OUT,
      'stroke-width': sw,
      'stroke-linecap': 'round',
      fill: 'none'
    }));
  }

  /* True when the quadratic arc, not only its chord, can meet the padded view. */
  function arcCrossesView(from, to, cx, cy) {
    return C.crossesView(from.x, from.y, to.x, to.y)
      || C.crossesView(from.x, from.y, cx, cy)
      || C.crossesView(cx, cy, to.x, to.y);
  }

  /* Dashed gold arc from the focused copy to another copy of the same skill. */
  function addDup(from, to) {
    if (!from || !to) return;
    var sw = (2.4 / (C.view.k || 1)).toFixed(2);
    var dash = (7 / (C.view.k || 1)).toFixed(2) + ' ' + (5 / (C.view.k || 1)).toFixed(2);
    var mx = (from.x + to.x) / 2;
    var my = (from.y + to.y) / 2;
    var dx = to.x - from.x;
    var dy = to.y - from.y;
    var len = Math.hypot(dx, dy) || 1;
    var bow = Math.min(48, len * 0.18);
    var cx = mx - (dy / len) * bow;
    var cy = my + (dx / len) * bow;
    if (!C.arcCrossesView(from, to, cx, cy)) return;
    C.links.appendChild(C.svgEl('path', {
      class: 'dup',
      d: 'M' + from.x.toFixed(2) + ' ' + from.y.toFixed(2)
        + ' Q' + cx.toFixed(2) + ' ' + cy.toFixed(2)
        + ' ' + to.x.toFixed(2) + ' ' + to.y.toFixed(2),
      stroke: C.DUP,
      'stroke-width': sw,
      'stroke-dasharray': dash,
      'stroke-linecap': 'round',
      fill: 'none'
    }));
  }

  function drawHotRings(skillId) {
    if (!skillId) return;
    var copies = C.leavesBySkill[skillId] || [];
    var sw = (2.5 / (C.view.k || 1)).toFixed(2);
    copies.forEach(function (leaf) {
      C.links.appendChild(C.svgEl('circle', {
        class: 'leaf-hot',
        cx: leaf.x.toFixed(2),
        cy: leaf.y.toFixed(2),
        r: Math.max(leaf.radius, 8).toFixed(2),
        fill: 'none',
        stroke: C.IN,
        'stroke-width': sw
      }));
    });
  }

  /* Links follow the hovered leaf when one is under a mouse or pen, otherwise
     the selected skill. Rings stay on the selected copies even when lines
     are toggled off, so the selection remains visible. */
  function drawLinks() {
    if (!C.links) return;
    while (C.links.firstChild) C.links.removeChild(C.links.firstChild);
    if (!C.model) return;
    var hovered = C.hoverKey && C.leafByKey[C.hoverKey];
    if (hovered && hovered.skillId !== C.anchorId) C.drawHotRings(hovered.skillId);
    if (C.anchorId) C.drawHotRings(C.anchorId);
    if (!C.linksOn) return;
    var focus = hovered || (C.anchorId ? C.anchorLeaf() : null);
    if (!focus || !C.api) return;
    var focusId = focus.skillId;
    var copies = C.leavesBySkill[focusId] || [];
    if (copies.length > 1) {
      copies.forEach(function (leaf) {
        if (leaf.key !== focus.key) C.addDup(focus, leaf);
      });
    }
    var pres = C.api.prereqs ? C.api.prereqs(focusId) : [];
    var deps = C.api.dependents ? C.api.dependents(focusId) : [];
    pres.forEach(function (id) {
      var leaf = C.nearest(C.leavesBySkill[id] || [], focus.x, focus.y);
      if (leaf) C.addLine(leaf.x, leaf.y, focus.x, focus.y, 'in');
    });
    deps.forEach(function (id) {
      var leaf = C.nearest(C.leavesBySkill[id] || [], focus.x, focus.y);
      if (leaf) C.addLine(focus.x, focus.y, leaf.x, leaf.y, 'out');
    });
  }

  function worldPoint(clientX, clientY) {
    var rect = C.svgBox();
    return {
      x: (clientX - rect.left - C.view.x) / C.view.k,
      y: (clientY - rect.top - C.view.y) / C.view.k
    };
  }

  /* Badge or leaf under this client point, using the camera right now. */
  function hitAt(clientX, clientY) {
    if (!C.svg || !root.GinkgoRender) return null;
    var at = C.worldPoint(clientX, clientY);
    var badge = root.GinkgoRender.hitBadge(C.svg, at.x, at.y);
    if (badge) return { badge: badge };
    var leaf = C.hitSkill(clientX, clientY);
    if (leaf) return { leaf: leaf };
    return null;
  }

  function hitSkill(clientX, clientY) {
    if (!C.model || !C.world || !root.GinkgoRender) return null;
    var at = C.worldPoint(clientX, clientY);
    if (root.GinkgoScale && C.model.leafIndex) {
      var pad = 48 / Math.max(C.view.k || 1, 0.05);
      var cand = root.GinkgoScale.queryPoint(C.model.leafIndex, at.x, at.y, pad);
      cand.sort(function (a, b) { return (a.paintOrder || 0) - (b.paintOrder || 0); });
      for (var c = cand.length - 1; c >= 0; c--) {
        var item = cand[c];
        var state = C.api && C.api.stateOf ? C.api.stateOf(item.skillId) : 'level2';
        if (root.GinkgoRender.leafContains(item, at.x, at.y, state, C.view.k)) return item;
      }
      if (root.GinkgoScale.lodForModel(C.model, C.view.k) === 'far') {
        var twigs = root.GinkgoScale.queryTwigs(C.model.leafIndex, {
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
            var reach = Math.max(2.2, Math.min(9, 1.6 + Math.sqrt(leaves.length) * 1.4)) / Math.max(C.view.k || 1, 0.05);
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
    var nodes = C.world.querySelectorAll('.leaf');
    for (var i = nodes.length - 1; i >= 0; i--) {
      var node = nodes[i];
      if (node.closest && node.closest('#decorLayer')) continue;
      if (node.getAttribute('data-culled') === '1') continue;
      var leaf = C.leafByKey[node.getAttribute('data-leaf')];
      if (!leaf) continue;
      if (root.GinkgoRender.leafContains(leaf, at.x, at.y, node.getAttribute('data-state') || 'green', C.view.k)) return leaf;
    }
    return null;
  }

  function pointerCount() {
    return Object.keys(C.pointers).length;
  }

  function pinchSpan() {
    var ids = Object.keys(C.pointers);
    if (ids.length < 2) return 0;
    var a = C.pointers[ids[0]];
    var b = C.pointers[ids[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /* True while a pan or pinch is moving the camera. A press that has not
     crossed TAP is still a click, so the hover cursor stays. */
  function draggingNow() {
    return !!(C.pinch || (C.drag && C.drag.moved));
  }

  /* Apply grab / pointer / grabbing on #ginkgoTree. Same class names as
     the CSS rules; a second call with the same kind is a no-op. */
  function setTreeCursor(kind) {
    if (!C.svg) return;
    if (C.treeCursor === kind) return;
    C.treeCursor = kind;
    C.svg.classList.toggle('hit', kind === 'pointer');
    C.svg.classList.toggle('drag', kind === 'grabbing');
  }

  /* True when the last pointer sample is over the live tree, not a parked
     stage or a chrome overlay such as the to-do book. The flag comes from
     the event target, so hover does not call elementFromPoint after a pan
     or a course-filter paint. */
  function pointerOnTree() {
    if (!C.svg || !C.svg.isConnected || C.hoverPointerType === 'touch' || !C.hoverPointerType) return false;
    return !!C.hoverOnTree;
  }

  /* Record whether this pointer event landed on the live SVG. Overlay chrome
     such as the to-do book, panel, and zoom controls is not a tree hit.
     Pointer capture retargets events to the SVG, so a captured sample does
     not update the flag. */
  function noteHoverTarget(e) {
    if (!e || !C.svg) {
      C.hoverOnTree = false;
      return;
    }
    if (e.pointerId != null && C.svg.hasPointerCapture && C.svg.hasPointerCapture(e.pointerId)) return;
    var target = e.target;
    if (!target) return;
    if (target === C.svg || (C.svg.contains && C.svg.contains(target))) {
      C.hoverOnTree = true;
      return;
    }
    if (target.closest && target.closest('#ginkgoTree') === C.svg) {
      C.hoverOnTree = true;
      return;
    }
    C.hoverOnTree = false;
  }

  /* One clean-layout hit test for a stationary pointer or a released capture.
     Pan frames never call this. */
  function sampleHoverOnTree() {
    if (!C.svg || !C.svg.isConnected) {
      C.hoverOnTree = false;
      return;
    }
    var top = document.elementFromPoint(C.hoverX, C.hoverY);
    C.hoverOnTree = !!(top && (top === C.svg || C.svg.contains(top)));
  }

  /* After a settle paint, refresh the cursor on the next frame. Calling it
     in the same turn as the draw would hit-test a dirty tree. */
  function scheduleHoverSync() {
    if (C.hoverRaf) return;
    if (typeof requestAnimationFrame !== 'function') {
      C.sampleHoverOnTree();
      C.applyHoverCursor();
      C.syncHoverHighlight();
      return;
    }
    C.hoverRaf = requestAnimationFrame(function () {
      C.hoverRaf = 0;
      if (C.covered || C.draggingNow()) return;
      C.sampleHoverOnTree();
      C.applyHoverCursor();
      C.syncHoverHighlight();
    });
  }

  /* Hover uses the click hit test (badge, then playable leaf). Touch never
     sticks a pointer cursor. Does not relayout badges or redraw. Camera
     moves and paints call this too, so a stationary pointer stays honest. */
  function applyHoverCursor() {
    if (!C.svg || C.covered) {
      C.setTreeCursor('grab');
      return;
    }
    if (C.draggingNow()) {
      C.setTreeCursor('grabbing');
      return;
    }
    if (!C.pointerOnTree()) {
      C.setTreeCursor('grab');
      return;
    }
    C.setTreeCursor(C.hitAt(C.hoverX, C.hoverY) ? 'pointer' : 'grab');
  }

  function noteHover(e) {
    if (!e) return;
    C.hoverX = e.clientX;
    C.hoverY = e.clientY;
    C.hoverPointerType = e.pointerType || 'mouse';
    C.noteHoverTarget(e);
    /* A press owns the pointer until release. Hit-testing, including the
       capture-phase sample, would otherwise run on every pan frame. */
    if (C.drag) {
      if (C.drag.moved) C.setTreeCursor('grabbing');
      return;
    }
    C.applyHoverCursor();
    C.syncHoverHighlight();
  }

  /* Playable leaves only. Decorative crown leaves and coming-soon buds
     never preview highlight links. */
  function playableLeaf(leaf) {
    if (!leaf) return false;
    if (!C.api || !C.api.stateOf) return true;
    return C.api.stateOf(leaf.skillId) !== 'soon';
  }

  /* Update hoverKey from the last mouse/pen sample. Touch, drag, cover,
     and hits on sky, badges, or #decorLayer clear the preview. */
  function refreshHoverKey() {
    var next = '';
    if (!C.covered && !C.draggingNow() && C.hoverPointerType && C.hoverPointerType !== 'touch' && C.pointerOnTree()) {
      var hit = C.hitAt(C.hoverX, C.hoverY);
      if (hit && hit.leaf && C.playableLeaf(hit.leaf)) next = hit.leaf.key;
    }
    C.hoverKey = next;
  }

  /* Redraw #ginkgoLinks only when the hovered leaf key actually changes. */
  function syncHoverHighlight() {
    var prev = C.hoverKey;
    C.refreshHoverKey();
    if (C.hoverKey !== prev) C.drawLinks();
  }

  function readLinksPref() {
    if (C.api && C.api.readLinksOn) return C.api.readLinksOn() !== false;
    return true;
  }

  function writeLinksPref(on) {
    if (C.api && C.api.writeLinksOn) C.api.writeLinksOn(!!on);
  }

  function syncLinksToggle() {
    if (!C.linksToggle) return;
    C.linksToggle.setAttribute('aria-pressed', C.linksOn ? 'true' : 'false');
  }

  /* Persist the Highlight links switch in skilltree.ui.v1 and redraw lines. */
  function setLinksOn(on) {
    C.linksOn = !!on;
    C.writeLinksPref(C.linksOn);
    C.syncLinksToggle();
    C.drawLinks();
  }

  function ensureLinksToggle(host) {
    if (!host) return;
    if (C.linksToggle && C.linksToggle.isConnected) {
      C.syncLinksToggle();
      return;
    }
    var existing = host.querySelector('#ginkgoLinksToggle');
    if (existing) {
      C.linksToggle = existing;
      C.syncLinksToggle();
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
      C.setLinksOn(!C.linksOn);
    });
    host.appendChild(btn);
    C.linksToggle = btn;
    C.syncLinksToggle();
  }

  /* Keep the last mouse/pen sample while the tree is parked, so uncovering
     can restore the cursor without a stale hit from before the quiz. Touch
     is ignored so a tap elsewhere cannot wipe a mouse hover. Capture so an
     exam that stops bubble still updates the sample. */
  function onDocPointerMove(e) {
    if (!e || e.pointerType === 'touch') return;
    C.noteHover(e);
  }

  function onPointerLeave() {
    if (!C.draggingNow()) C.hoverOnTree = false;
    if (!C.draggingNow()) C.setTreeCursor('grab');
    if (C.draggingNow()) return;
    if (!C.hoverKey) return;
    C.hoverKey = '';
    C.drawLinks();
  }

  function onPointerDown(e) {
    if (C.covered || (e.button != null && e.button !== 0)) return;
    if (e.target && e.target.closest && e.target.closest('.zoomctl')) return;
    C.noteHover(e);
    C.pointers[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    if (C.svg.setPointerCapture) {
      try { C.svg.setPointerCapture(e.pointerId); } catch (err) { }
    }
    if (C.pointerCount() === 1) {
      C.drag = { x: C.view.x, y: C.view.y, k: C.view.k, cx: e.clientX, cy: e.clientY, moved: false };
      C.pinch = null;
      C.pressHit = C.hitAt(e.clientX, e.clientY);
      /* A press can become a pan. Drop any capture already queued so the
         timeout cannot serialize the tree after the camera starts moving.
         Keep a ready snapshot: the pan can scale it instead of the leaf DOM.
         Show it now so the first pan frame does not hide the leaf world. */
      C.cancelZoomBitmap();
      if (root.GinkgoRender && root.GinkgoRender.zoomBitmapReady && root.GinkgoRender.zoomBitmapReady(C.svg)) {
        C.showZoomBitmap();
      }
    } else if (C.pointerCount() === 2) {
      C.pinch = { dist: Math.max(1, C.pinchSpan()), k: C.view.k };
      C.drag = null;
      C.pressHit = null;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  function onPointerMove(e) {
    /* Capture-phase document pointermove already recorded mouse and pen
       hover. Touch never hovers, so a second sample here only repeats work. */
    if (!e || e.pointerType === 'touch') C.noteHover(e);
    var pt = C.pointers[e.pointerId];
    if (!pt || C.covered) return;
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (C.pinch && C.pointerCount() >= 2) {
      var dist = Math.max(1, C.pinchSpan());
      if (C.flying) {
        C.stopFly();
        C.pinch.k = C.view.k;
        C.pinch.dist = dist;
      }
      var rect = C.svgBox();
      var ids = Object.keys(C.pointers);
      var cx = (C.pointers[ids[0]].x + C.pointers[ids[1]].x) / 2 - rect.left;
      var cy = (C.pointers[ids[0]].y + C.pointers[ids[1]].y) / 2 - rect.top;
      var next = C.clamp(C.pinch.k * dist / C.pinch.dist, 0.05, 8);
      var k = next / C.view.k;
      C.view.x = cx - (cx - C.view.x) * k;
      C.view.y = cy - (cy - C.view.y) * k;
      C.view.k = next;
      C.holdInteraction();
      C.noteZoom();
      return;
    }
    if (!C.drag) return;
    var dx = e.clientX - C.drag.cx;
    var dy = e.clientY - C.drag.cy;
    if (!C.drag.moved && Math.hypot(dx, dy) > C.TAP) {
      C.drag.moved = true;
      C.cancelZoomBitmap();
      /* Take over at the camera the user has now. A finished fly, wheel, zoom,
         Fit, or Home may have moved it since the press. */
      if (C.flying || C.view.x !== C.drag.x || C.view.y !== C.drag.y || C.view.k !== C.drag.k) {
        C.stopFly();
        C.drag.x = C.view.x;
        C.drag.y = C.view.y;
        C.drag.k = C.view.k;
        C.drag.cx = e.clientX;
        C.drag.cy = e.clientY;
        dx = 0;
        dy = 0;
      }
    }
    if (!C.drag.moved) return;
    if (C.hoverKey) {
      C.hoverKey = '';
      C.drawLinks();
    }
    C.setTreeCursor('grabbing');
    if (C.flying) C.stopFly();
    C.crispHold = false;
    C.view.x = C.drag.x + dx;
    C.view.y = C.drag.y + dy;
    C.setInteracting(true);
    if (C.tryOverviewPan() || C.tryScalePan()) return;
    C.applyCamera();
    C.scheduleInteractionPaint();
  }

  function onPointerUp(e) {
    var pt = C.pointers[e.pointerId];
    delete C.pointers[e.pointerId];
    if (!pt) return;
    var wasDrag = C.drag && C.drag.moved;
    var wasPinch = !!C.pinch;
    if (C.pointerCount() === 0) {
      var heldPan = C.overviewHold;
      C.drag = null;
      C.pinch = null;
      C.overviewHold = false;
      C.rememberSoon();
      if (heldPan && root.GinkgoRender && !C.overviewBitmapCurrent()) {
        root.GinkgoRender.holdSparkles(false);
        C.fastCamera = C.treeOnScreen();
        C.paint();
      } else if (wasDrag || wasPinch) {
        C.flushInteractionPaint();
      } else if (!C.flying) {
        if (root.GinkgoRender && root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(C.svg)) {
          C.hideZoomBitmap();
        }
        C.scheduleZoomBitmap();
      }
      C.setInteracting(false);
    } else if (C.pointerCount() === 1) {
      var id = Object.keys(C.pointers)[0];
      var left = C.pointers[id];
      C.drag = { x: C.view.x, y: C.view.y, cx: left.x, cy: left.y, moved: true };
      C.pinch = null;
    }
    var hit = C.pressHit;
    C.pressHit = null;
    C.sampleHoverOnTree();
    C.noteHover(e);
    if (wasDrag || wasPinch || C.covered) return;
    if (Math.hypot(e.clientX - pt.sx, e.clientY - pt.sy) > C.TAP) return;
    /* Use the node from pointerdown. The fly can move the tree before release. */
    if (hit && hit.badge) {
      C.activateBadge(hit.badge);
      return;
    }
    if (!hit || !hit.leaf || !C.api || !C.api.select) return;
    C.anchorKey = hit.leaf.key;
    C.anchorId = hit.leaf.skillId;
    C.api.select(hit.leaf.skillId);
  }

  function onPointerCancel(e) {
    var moved = (C.drag && C.drag.moved) || !!C.pinch;
    delete C.pointers[e.pointerId];
    if (C.pointerCount() === 0) {
      var heldPan = C.overviewHold;
      C.drag = null;
      C.pinch = null;
      C.pressHit = null;
      C.overviewHold = false;
      if (moved) C.remember();
      if (heldPan && root.GinkgoRender && !C.overviewBitmapCurrent()) {
        root.GinkgoRender.holdSparkles(false);
        C.fastCamera = C.treeOnScreen();
        C.paint();
      } else if (moved) {
        C.flushInteractionPaint();
      } else if (!C.flying) {
        if (root.GinkgoRender && root.GinkgoRender.zoomBitmapVisible && root.GinkgoRender.zoomBitmapVisible(C.svg)) {
          C.hideZoomBitmap();
        }
        C.scheduleZoomBitmap();
      }
      C.setInteracting(false);
      C.sampleHoverOnTree();
      C.noteHover(e);
      return;
    }
    if (C.pointerCount() === 1) {
      var id = Object.keys(C.pointers)[0];
      var left = C.pointers[id];
      C.drag = { x: C.view.x, y: C.view.y, cx: left.x, cy: left.y, moved: true };
      C.pinch = null;
    }
  }

  function activateBadge(badge) {
    if (!badge || !root.GinkgoRender) return;
    var action = root.GinkgoRender.labelClick(badge);
    if (action === 'select') {
      if (!badge.skillId || !C.api || !C.api.select) return;
      C.anchorKey = '';
      C.anchorId = badge.skillId;
      C.api.select(badge.skillId);
      return;
    }
    var kind = badge.kind === 'discipline' ? 'limb' : badge.kind === 'course' ? 'shoot' : badge.kind === 'chapter' ? 'twig' : '';
    if (!kind || !badge.id) return;
    C.showTarget(kind, badge.id, true);
    if (badge.kind === 'course' && C.api && C.api.openCourse) {
      var shoot = C.shootById(badge.id);
      if (shoot && shoot.course) C.api.openCourse(C.resolvedShootCourse(shoot) || shoot.course, badge.id);
    }
  }

  function visibleLeafNodes() {
    if (!C.svg) return [];
    var size = C.clientSize();
    var nodes = C.svg.querySelectorAll('#treeWorld .leaf[data-skill]');
    var worldNode = C.svg.querySelector('#treeWorld');
    var band = worldNode && worldNode.dataset.lod;
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.closest && node.closest('#decorLayer')) continue;
      if (band && band !== 'near' && node.getAttribute('data-keep') !== '1') continue;
      if (node.style.display === 'none') continue;
      var leaf = C.leafByKey[node.getAttribute('data-leaf')];
      if (!leaf) continue;
      var sx = C.view.x + leaf.x * C.view.k;
      var sy = C.view.y + leaf.y * C.view.k;
      if (sx < -24 || sy < -24 || sx > size.w + 24 || sy > size.h + 24) continue;
      out.push(node);
    }
    return out;
  }

  function focusLeafNode(node) {
    if (!node) return;
    /* A zoom snapshot hides the vector world. A hidden leaf cannot take focus. */
    C.hideZoomBitmap();
    var nodes = C.visibleLeafNodes();
    for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('tabindex', nodes[i] === node ? '0' : '-1');
    if (node.focus) node.focus({ preventScroll: true });
    C.hoverKey = node.getAttribute('data-leaf') || '';
    var skill = node.getAttribute('data-skill');
    if (skill) C.highlight(skill, false);
  }

  function onKeyDown(e) {
    if (C.covered) return;
    var leafNode = e.target && e.target.closest && e.target.closest('#treeWorld .leaf[data-skill]');
    if (!leafNode && C.svg && (e.target === C.svg || (e.target && C.svg.contains(e.target) && e.target.id === 'ginkgoTree'))) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        var first = C.visibleLeafNodes()[0];
        if (first) {
          e.preventDefault();
          C.focusLeafNode(first);
          return;
        }
      }
    }
    if (leafNode && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      var nodes = C.visibleLeafNodes();
      if (!nodes.length) return;
      var idx = nodes.indexOf(leafNode);
      var next = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? idx - 1 : idx + 1;
      if (next < 0) next = nodes.length - 1;
      if (next >= nodes.length) next = 0;
      e.preventDefault();
      C.focusLeafNode(nodes[next]);
      return;
    }
    if (leafNode && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) {
      e.preventDefault();
      var skillId = leafNode.getAttribute('data-skill');
      if (skillId && C.api && C.api.select) C.api.select(skillId);
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var node = e.target && e.target.closest && e.target.closest('.label-badge');
    if (!node || !C.svg || !C.svg.contains(node)) return;
    e.preventDefault();
    C.activateBadge({
      kind: node.getAttribute('data-kind'),
      id: node.getAttribute('data-id'),
      skillId: node.getAttribute('data-skill') || ''
    });
  }

  function onWheel(e) {
    if (C.covered) return;
    C.stopFly();
    C.crispHold = false;
    C.pressHit = null;
    if (e.target && e.target.closest && e.target.closest('.zoomctl')) return;
    e.preventDefault();
    e.stopPropagation();
    var rect = C.svgBox();
    C.holdInteraction();
    if (e.ctrlKey || e.metaKey) {
      C.zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    if (e.shiftKey && !e.deltaX) C.view.x -= e.deltaY;
    else {
      C.view.x -= e.deltaX;
      C.view.y -= e.deltaY;
    }
    if (C.tryOverviewPan() || C.tryScalePan()) {
      if (C.wheelPanTimer) clearTimeout(C.wheelPanTimer);
      C.wheelPanTimer = setTimeout(C.endWheelPan, 160);
      C.cancelZoomBitmap();
      C.rememberSoon();
      return;
    }
    if (C.wheelPanTimer) clearTimeout(C.wheelPanTimer);
    C.wheelPanTimer = setTimeout(C.endWheelPan, 160);
    C.cancelZoomBitmap();
    C.applyCamera();
    if (!C.showZoomBitmap()) C.hideZoomBitmap();
    C.scheduleInteractionPaint();
    C.rememberSoon();
  }

  function bind() {
    if (C.bound || !C.svg) return;
    C.bound = true;
    C.svg.addEventListener('pointerdown', C.onPointerDown);
    C.svg.addEventListener('pointermove', C.onPointerMove);
    C.svg.addEventListener('pointerup', C.onPointerUp);
    C.svg.addEventListener('pointercancel', C.onPointerCancel);
    C.svg.addEventListener('pointerleave', C.onPointerLeave);
    C.svg.addEventListener('wheel', C.onWheel, { passive: false });
    C.svg.addEventListener('keydown', C.onKeyDown);
    if (!C.docHoverBound) {
      C.docHoverBound = true;
      document.addEventListener('pointermove', C.onDocPointerMove, true);
    }
  }

  function pauseMotion() {
    if (C.paintRaf) {
      cancelAnimationFrame(C.paintRaf);
      C.paintRaf = 0;
    }
    C.setInteracting(false);
    C.invalidateSvgRect();
    C.groundStamp = '';
    C.cancelZoomSettle();
    C.cancelBitmapShow();
    var pending = !!C.rememberTimer || (C.drag && C.drag.moved) || !!C.pinch;
    if (C.rememberTimer) {
      clearTimeout(C.rememberTimer);
      C.rememberTimer = 0;
    }
    if (pending && C.api && C.api.writeCamera) C.api.writeCamera({ x: C.rounds(C.view.x), y: C.rounds(C.view.y), k: C.rounds(C.view.k) });
    C.stopFly();
    C.crispHold = false;
    C.drag = null;
    C.pinch = null;
    C.pointers = {};
    C.overviewHold = false;
    C.fastCamera = false;
    if (C.bitmapTimer) {
      clearTimeout(C.bitmapTimer);
      C.bitmapTimer = 0;
    }
    if (C.wheelPanTimer) {
      clearTimeout(C.wheelPanTimer);
      C.wheelPanTimer = 0;
    }
    if (C.svg && root.GinkgoRender) {
      root.GinkgoRender.holdSparkles(false);
      root.GinkgoRender.invalidatePanBitmap(C.svg);
    }
    if (C.svg && root.GinkgoScale && C.svg.parentNode) {
      root.GinkgoScale.hideCanvas(C.svg.parentNode);
      parkLiveWorld();
      if (root.GinkgoRender.invalidateWorldIndex) {
        root.GinkgoRender.invalidateWorldIndex(C.svg.querySelector('#treeWorld'));
      }
    }
    if (!C.svg || !root.GinkgoRender) return;
    var nodes = C.svg.querySelectorAll('.leaf[data-sparkle="float"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('data-culled', '1');
    root.GinkgoRender.syncSparkles(C.svg);
  }

  function setCovered(on) {
    var next = !!on;
    /* Boot calls setView while the tree is already uncovered. A second
       uncover must not paint the live tree again. */
    if (next === C.covered) return;
    C.covered = next;
    C.invalidateSvgRect();
    if (C.covered) {
      C.hoverKey = '';
      C.pauseMotion();
      C.setTreeCursor('grab');
      C.drawLinks();
      if (C.api && C.api.closeCourse) C.api.closeCourse();
    } else if (C.model) {
      restoreParkedWorld();
      /* Radii and the spatial index only change when a refresh bumped
         stateGen while the tree was covered. */
      var world = C.svg && C.svg.querySelector('#treeWorld');
      if (!world || world.dataset.stateGen !== String(C.stateGen)) C.refreshLeafRadii();
      if (C.paintUncovered) C.paintUncovered();
      else C.paint();
    }
  }

  /**
   * Detach `#treeWorld` so cover drops every live leaf in one move and
   * uncover can put the same world back without cloning leaves.
   */
  function parkLiveWorld() {
    if (!C.svg || C.parkedWorld) return;
    var world = C.svg.querySelector('#treeWorld');
    if (!world) return;
    C.parkedWorld = { node: world, parent: world.parentNode, next: world.nextSibling };
    world.remove();
    C.parkedLeaves = null;
  }

  /**
   * Reattach the world parked by the last cover. A rebuilt SVG drops the
   * parked node so paint can draw a fresh world.
   */
  function restoreParkedWorld() {
    var parked = C.parkedWorld;
    C.parkedWorld = null;
    C.parkedLeaves = null;
    if (!C.svg) return;
    if (C.svg.querySelector('#treeWorld')) {
      C.worldDropped = false;
      return;
    }
    if (!parked || !parked.node) {
      ensureLiveWorld();
      return;
    }
    if (parked && parked.parent && (parked.parent === C.svg || parked.parent === C.camera || C.svg.contains(parked.parent))) {
      var next = parked.next && parked.next.parentNode === parked.parent ? parked.next : null;
      parked.parent.insertBefore(parked.node, next);
      C.worldDropped = false;
      if (root.GinkgoRender && root.GinkgoRender.invalidateWorldIndex) {
        root.GinkgoRender.invalidateWorldIndex(parked.node);
      }
      return;
    }
    ensureLiveWorld();
  }

  /** Recreate an empty `#treeWorld` after a covered relayout dropped the parked node. */
  function ensureLiveWorld() {
    if (!C.svg || C.svg.querySelector('#treeWorld')) return;
    /* A fresh node has no ident stamp, so the next paint rebuilds the twigs. */
    var world = document.createElementNS(C.NS, 'g');
    world.setAttribute('id', 'treeWorld');
    C.world = world;
    if (C.camera) C.camera.insertBefore(world, C.links || null);
    else C.svg.appendChild(world);
    C.worldDropped = false;
  }

  C.showTarget = showTarget;
  C.firstLeaf = firstLeaf;
  C.anchorLeaf = anchorLeaf;
  C.highlight = highlight;
  C.nearest = nearest;
  C.crossesView = crossesView;
  C.addLine = addLine;
  C.arcCrossesView = arcCrossesView;
  C.addDup = addDup;
  C.drawHotRings = drawHotRings;
  C.drawLinks = drawLinks;
  C.worldPoint = worldPoint;
  C.hitAt = hitAt;
  C.hitSkill = hitSkill;
  C.pointerCount = pointerCount;
  C.pinchSpan = pinchSpan;
  C.draggingNow = draggingNow;
  C.setTreeCursor = setTreeCursor;
  C.pointerOnTree = pointerOnTree;
  C.noteHoverTarget = noteHoverTarget;
  C.sampleHoverOnTree = sampleHoverOnTree;
  C.scheduleHoverSync = scheduleHoverSync;
  C.applyHoverCursor = applyHoverCursor;
  C.noteHover = noteHover;
  C.playableLeaf = playableLeaf;
  C.refreshHoverKey = refreshHoverKey;
  C.syncHoverHighlight = syncHoverHighlight;
  C.readLinksPref = readLinksPref;
  C.writeLinksPref = writeLinksPref;
  C.syncLinksToggle = syncLinksToggle;
  C.setLinksOn = setLinksOn;
  C.ensureLinksToggle = ensureLinksToggle;
  C.onDocPointerMove = onDocPointerMove;
  C.onPointerLeave = onPointerLeave;
  C.onPointerDown = onPointerDown;
  C.onPointerMove = onPointerMove;
  C.onPointerUp = onPointerUp;
  C.onPointerCancel = onPointerCancel;
  C.activateBadge = activateBadge;
  C.visibleLeafNodes = visibleLeafNodes;
  C.focusLeafNode = focusLeafNode;
  C.onKeyDown = onKeyDown;
  C.onWheel = onWheel;
  C.bind = bind;
  C.pauseMotion = pauseMotion;
  C.setCovered = setCovered;

})(typeof window !== 'undefined' ? window : globalThis);
