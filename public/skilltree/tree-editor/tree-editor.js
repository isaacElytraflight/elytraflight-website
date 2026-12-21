/* Hidden ginkgo tree editor. Authors tree-shape.json. Does not touch the live tree. */
(function () {
  'use strict';

  var STORAGE_KEY = 'skilltree.ginkgo-editor.v1';
  var UNIVERSITY_KEY = 'skilltree.ginkgo-editor.university.v1';
  var STAGE_KEY = 'skilltree.ginkgo-editor.leaf-stage.v1';
  var STAGE_VALUES = {
    auto: true,
    demo: true,
    unpracticed: true,
    ready: true,
    practiced: true,
    level1: true,
    level2: true,
    mastered: true,
    soon: true
  };
  var DEFAULT_SHOOT_LENGTH = 150;
  var R = window.GinkgoRender;

  var shape = null;
  var catalog = {};
  var model = null;
  var view = { x: 40, y: 40, k: 0.5 };
  var selected = null;
  var arm = null;
  var undo = [];
  var listenersBound = false;
  var listenerCount = 0;
  var applyGen = 0;
  var fileGen = 0;
  var pendingLoad = null;
  var catalogPromise = null;
  var loadError = '';
  var bootSerial = 0;
  var drag = null;
  var pinch = null;
  var pointers = new Map();
  var previewOn = false;
  var previewStates = {};
  var previewSeed = 1;
  var leafStage = 'auto';
  var stageReady = false;
  var stageDirty = false;
  var stageLoadGen = 0;
  var stageRecord = null;
  var comingSoon = Object.create(null);
  var lastExport = null;
  var seedShape = null;
  var seedNote = '';
  var editorUniversity = '';
  var editorUniversities = [];
  var universitySwitchGen = 0;
  var serverOverrides = Object.create(null);
  var svg = null;
  var camera = null;

  function clamp(n, a, b) {
    return Math.max(a, Math.min(b, n));
  }

  function setStatus(text) {
    var node = document.getElementById('status');
    if (node) node.textContent = text || '';
  }

  function markReady() {
    document.documentElement.dataset.ginkgoReady = '1';
    document.documentElement.dataset.ginkgoBoot = String(bootSerial);
    var sel = document.getElementById('editorUniversity');
    if (sel) sel.disabled = false;
  }

  function markLoading() {
    document.documentElement.dataset.ginkgoReady = '0';
    var sel = document.getElementById('editorUniversity');
    if (sel) sel.disabled = true;
  }

  function chaptersOf(courseId) {
    var course = catalog[courseId];
    return course && course.chapters ? course.chapters : [];
  }

  function skillsOf(courseId) {
    var out = [];
    chaptersOf(courseId).forEach(function (chapter) {
      (chapter.skills || []).forEach(function (id) { out.push(id); });
    });
    return out;
  }

  function chaptersByCourse() {
    var map = {};
    Object.keys(catalog).forEach(function (id) {
      map[id] = catalog[id].chapters;
    });
    return map;
  }

  function num(n) {
    return Math.round(n * 10000) / 10000;
  }

  function exportLabel(node) {
    var label = node && node.label;
    if (!label || !isFiniteNumber(label.x) || !isFiniteNumber(label.y)) return null;
    return { x: num(label.x), y: num(label.y) };
  }

  function exportShape(source) {
    return {
      version: 1,
      leaf_scale: num(source.leaf_scale),
      style: (function () {
        var style = R.resolveStyle(source);
        var out = {};
        Object.keys(style).forEach(function (key) { out[key] = num(style[key]); });
        return out;
      })(),
      trunk: {
        height: num(source.trunk.height),
        base_half_width: num(source.trunk.base_half_width),
        top_half_width: num(source.trunk.top_half_width)
      },
      limbs: source.limbs.map(function (limb) {
        var row = {
          id: limb.id,
          discipline: limb.discipline,
          base_t: num(limb.base_t),
          side: limb.side,
          angle: num(limb.angle),
          length: num(limb.length),
          bend: num(limb.bend)
        };
        var label = exportLabel(limb);
        if (label) row.label = label;
        return row;
      }),
      shoots: source.shoots.map(function (shoot) {
        var row = {
          id: shoot.id,
          limb: shoot.limb,
          t: num(shoot.t),
          angle: num(shoot.angle),
          length: num(shoot.length),
          course: shoot.course
        };
        var label = exportLabel(shoot);
        if (label) row.label = label;
        return row;
      })
    };
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  var LEAF_SCALE_MIN = R.LEAF_SCALE_MIN;
  var LEAF_SCALE_MAX = R.LEAF_SCALE_MAX;
  var SLIDER_STEPS = 1000;

  function readLabel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (!isFiniteNumber(raw.x) || !isFiniteNumber(raw.y)) return null;
    return { x: raw.x, y: raw.y };
  }

  function leafScaleOf(value) {
    if (!isFiniteNumber(value)) return 1;
    if (value < LEAF_SCALE_MIN) return LEAF_SCALE_MIN;
    if (value > LEAF_SCALE_MAX) return LEAF_SCALE_MAX;
    return value;
  }

  /* Log slider so 0.3× and 2× stay usable across a 30× range. The thumb position
     is 0..SLIDER_STEPS; the stored leaf_scale is the rounded multiplier. */
  function scaleToSlider(scale) {
    var s = leafScaleOf(scale);
    var t = Math.log(s / LEAF_SCALE_MIN) / Math.log(LEAF_SCALE_MAX / LEAF_SCALE_MIN);
    return String(Math.round(clamp(t, 0, 1) * SLIDER_STEPS));
  }

  function sliderToScale(pos) {
    var t = clamp(Number(pos) / SLIDER_STEPS, 0, 1);
    var scale = LEAF_SCALE_MIN * Math.pow(LEAF_SCALE_MAX / LEAF_SCALE_MIN, t);
    return leafScaleOf(Math.round(scale * 100) / 100);
  }

  function fail(message) {
    return { ok: false, error: message };
  }

  /* Structural problems reject the file. Duplicate and unknown courses are removed
     and reported, and the rest of the file is kept. */
  function validateShape(data, courses) {
    var parsed = data;
    if (typeof data === 'string') {
      try {
        parsed = JSON.parse(data);
      } catch (err) {
        return fail('That file is not valid JSON.');
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail('That file is not a tree shape.');
    }
    if (parsed.version !== 1) return fail('That file is not a version 1 tree shape.');
    var trunk = parsed.trunk;
    if (!trunk || typeof trunk !== 'object' || Array.isArray(trunk)) return fail('That file is missing a trunk.');
    if (!isFiniteNumber(trunk.height) || trunk.height <= 0) return fail('The trunk height is not usable.');
    if (!isFiniteNumber(trunk.base_half_width) || trunk.base_half_width <= 0) return fail('The trunk base width is not usable.');
    if (!isFiniteNumber(trunk.top_half_width) || trunk.top_half_width <= 0) return fail('The trunk top width is not usable.');
    if (!Array.isArray(parsed.limbs) || !Array.isArray(parsed.shoots)) return fail('That file is not a tree shape.');

    var limbIds = Object.create(null);
    var limbs = [];
    for (var i = 0; i < parsed.limbs.length; i++) {
      var limb = parsed.limbs[i];
      if (!limb || typeof limb !== 'object' || Array.isArray(limb)) return fail('A limb in that file is not usable.');
      if (typeof limb.id !== 'string' || !limb.id) return fail('A limb is missing an id.');
      if (limbIds[limb.id]) return fail('That file has two limbs with the same id.');
      limbIds[limb.id] = true;
      if (typeof limb.discipline !== 'string') return fail('A limb is missing its discipline.');
      if (!isFiniteNumber(limb.base_t) || limb.base_t < 0 || limb.base_t > 1) return fail('A limb base is off the trunk.');
      if (limb.side !== 'left' && limb.side !== 'right') return fail('A limb side is not left or right.');
      if (!isFiniteNumber(limb.angle)) return fail('A limb angle is not usable.');
      if (!isFiniteNumber(limb.length) || limb.length <= 0) return fail('A limb length is not usable.');
      if (!isFiniteNumber(limb.bend)) return fail('A limb bend is not usable.');
      var limbRow = {
        id: limb.id,
        discipline: limb.discipline,
        base_t: limb.base_t,
        side: limb.side,
        angle: limb.angle,
        length: limb.length,
        bend: limb.bend
      };
      var limbLabel = readLabel(limb.label);
      if (limbLabel) limbRow.label = limbLabel;
      limbs.push(limbRow);
    }

    var shootIds = Object.create(null);
    var seenCourse = Object.create(null);
    var shoots = [];
    var notes = [];
    var duplicateCourses = [];
    var unknownCourses = [];
    var unknownLimbs = 0;
    for (var s = 0; s < parsed.shoots.length; s++) {
      var shoot = parsed.shoots[s];
      if (!shoot || typeof shoot !== 'object' || Array.isArray(shoot)) return fail('A shoot in that file is not usable.');
      if (typeof shoot.id !== 'string' || !shoot.id) return fail('A shoot is missing an id.');
      if (shootIds[shoot.id]) return fail('That file has two shoots with the same id.');
      shootIds[shoot.id] = true;
      if (typeof shoot.limb !== 'string' || !limbIds[shoot.limb]) {
        unknownLimbs++;
        continue;
      }
      if (!isFiniteNumber(shoot.t) || shoot.t < 0 || shoot.t > 1) return fail('A shoot is off its limb.');
      if (!isFiniteNumber(shoot.angle)) return fail('A shoot angle is not usable.');
      if (!isFiniteNumber(shoot.length) || shoot.length <= 0) return fail('A shoot length is not usable.');
      if (typeof shoot.course !== 'string' || !shoot.course) return fail('A shoot is missing its course.');
      if (!courses[shoot.course]) {
        unknownCourses.push(shoot.course);
        continue;
      }
      if (seenCourse[shoot.course]) {
        duplicateCourses.push(shoot.course);
        continue;
      }
      seenCourse[shoot.course] = true;
      var shootRow = {
        id: shoot.id,
        limb: shoot.limb,
        t: shoot.t,
        angle: shoot.angle,
        length: shoot.length,
        course: shoot.course
      };
      var shootLabel = readLabel(shoot.label);
      if (shootLabel) shootRow.label = shootLabel;
      shoots.push(shootRow);
    }
    if (unknownLimbs) notes.push('Dropped ' + unknownLimbs + ' shoot' + (unknownLimbs === 1 ? '' : 's') + ' on an unknown limb.');
    if (duplicateCourses.length) notes.push('Dropped duplicate course ' + uniqueList(duplicateCourses) + '.');
    if (unknownCourses.length) notes.push('Dropped unknown course ' + uniqueList(unknownCourses) + '.');
    return {
      ok: true,
      shape: {
        version: 1,
        leaf_scale: leafScaleOf(parsed.leaf_scale),
        style: R.resolveStyle(parsed),
        trunk: {
          height: trunk.height,
          base_half_width: trunk.base_half_width,
          top_half_width: trunk.top_half_width
        },
        limbs: limbs,
        shoots: shoots
      },
      note: notes.join(' ')
    };
  }

  function uniqueList(ids) {
    var seen = Object.create(null);
    var out = [];
    ids.forEach(function (id) {
      if (seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out.join(', ');
  }

  function pushUndo() {
    if (!shape) return;
    var snap = JSON.stringify(shape);
    if (undo.length && undo[undo.length - 1] === snap) return;
    undo.push(snap);
    if (undo.length > 80) undo.shift();
  }

  function overrideApi() {
    return window.GinkgoOverride || null;
  }

  function universitySlug(name) {
    var api = overrideApi();
    return api && api.universitySlug ? api.universitySlug(name) : '';
  }

  function storageKey() {
    if (!editorUniversity) return STORAGE_KEY;
    var slug = universitySlug(editorUniversity);
    return slug ? STORAGE_KEY + '.' + slug : STORAGE_KEY;
  }

  function autosave() {
    if (!shape) return;
    try {
      if (!editorUniversity) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(shape));
        return;
      }
      var api = overrideApi();
      var payload = api && seedShape ? api.diffShapeOverride(seedShape, shape) : shape;
      localStorage.setItem(storageKey(), JSON.stringify(payload));
    } catch (err) {
      setStatus('Could not autosave in this browser.');
    }
  }

  function downloadName() {
    if (!editorUniversity) return 'tree-shape.json';
    var slug = universitySlug(editorUniversity);
    return slug ? 'tree-shape.' + slug + '.json' : 'tree-shape.json';
  }

  function syncDownloadLabel() {
    var button = document.getElementById('btnDownload');
    if (button) button.textContent = 'Download ' + downloadName();
    var input = document.getElementById('fileJson');
    if (input) input.setAttribute('aria-label', 'Load ' + downloadName());
  }

  function findLimb(id) {
    return shape.limbs.find(function (limb) { return limb.id === id; });
  }

  function findShoot(id) {
    return shape.shoots.find(function (shoot) { return shoot.id === id; });
  }

  function selectionStillThere() {
    if (!selected) return;
    if (selected.kind === 'limb' && !findLimb(selected.id)) selected = null;
    if (selected && selected.kind === 'shoot' && !findShoot(selected.id)) selected = null;
  }

  function courseLabel(id) {
    var course = catalog[id];
    if (!course) return id;
    var tab = course.tab_title || course.title || id;
    var match = tab.match(/\b(EECS|EE|CS|ME|Math|Physics)\s*(\d+[A-Za-z]?)/i);
    if (match) {
      var key = match[1].toLowerCase();
      var names = { eecs: 'EECS', ee: 'EE', cs: 'CS', me: 'ME', math: 'Math', physics: 'Physics' };
      return names[key] + ' ' + match[2].toUpperCase();
    }
    if (id.indexOf('nlo') === 0) return 'NLO';
    return course.title || id;
  }

  function placedCourses() {
    var set = Object.create(null);
    shape.shoots.forEach(function (shoot) { set[shoot.course] = true; });
    return set;
  }

  function unplacedIds() {
    var placed = placedCourses();
    return Object.keys(catalog).filter(function (id) { return !placed[id]; }).sort();
  }

  function relayout() {
    if (!shape) {
      model = null;
      return;
    }
    model = R.layout(shape, chaptersByCourse(), drawOptions());
  }

  function applyCamera() {
    camera.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
  }

  function worldToClient(x, y) {
    var rect = svg.getBoundingClientRect();
    return { x: rect.left + view.x + x * view.k, y: rect.top + view.y + y * view.k };
  }

  function clientToWorld(x, y) {
    var rect = svg.getBoundingClientRect();
    return { x: (x - rect.left - view.x) / view.k, y: (y - rect.top - view.y) / view.k };
  }

  function fit() {
    if (!shape || !model) return;
    var b = model.bounds;
    var pad = 56;
    var w = svg.clientWidth || 800;
    var h = svg.clientHeight || 600;
    var bw = Math.max(1, b.maxX - b.minX);
    var bh = Math.max(1, b.maxY - b.minY);
    view.k = clamp(Math.min((w - pad * 2) / bw, (h - pad * 2) / bh), 0.05, 8);
    var cx = (b.minX + b.maxX) / 2;
    var cy = (b.minY + b.maxY) / 2;
    view.x = w / 2 - cx * view.k;
    view.y = h / 2 - cy * view.k;
    applyCamera();
    R.draw(svg, model, drawOptions());
    drawHandles();
  }

  function viewportWorld() {
    var w = Math.max(1, svg.clientWidth || 1);
    var h = Math.max(1, svg.clientHeight || 1);
    var k = view.k || 1;
    /* Screen-pixel cushion so a leaf does not pop in at the edge mid-drag. */
    var pad = 240 / k;
    return {
      minX: (0 - view.x) / k - pad,
      minY: (0 - view.y) / k - pad,
      maxX: (w - view.x) / k + pad,
      maxY: (h - view.y) / k + pad
    };
  }

  function indexComingSoon(doc) {
    var set = Object.create(null);
    var list = doc && doc.skills || [];
    list.forEach(function (skill) {
      if (skill && skill.id && skill.status === 'coming-soon') set[skill.id] = true;
    });
    return set;
  }

  /* Preview off: coming-soon skills are buds, the same as not-ready. Everything else is available. */
  function restingStates(courseId) {
    return skillsOf(courseId).map(function (id) {
      return comingSoon[id] ? 'pending' : 'green';
    });
  }

  function drawOptions() {
    var labels = {};
    Object.keys(catalog).forEach(function (id) { labels[id] = courseLabel(id); });
    var states = null;
    if (shape) {
      if (leafStage === 'demo' || (leafStage !== 'auto' && STAGE_VALUES[leafStage])) {
        states = {};
        shape.shoots.forEach(function (shoot) {
          states[shoot.id] = skillsOf(shoot.course).map(function (id) {
            return leafStage === 'demo' ? R.demoStage(id) : leafStage;
          });
        });
      } else if (previewOn) states = previewStates;
      else {
        states = {};
        shape.shoots.forEach(function (shoot) {
          states[shoot.id] = restingStates(shoot.course);
        });
      }
    }
    return {
      states: states,
      selected: selected,
      zoom: view.k,
      labels: labels,
      view: viewportWorld()
    };
  }

  function paintCanvas() {
    if (!shape) return;
    relayout();
    if (!model) return;
    R.draw(svg, model, drawOptions());
    drawHandles();
  }

  function drawHandles() {
    var layer = svg.querySelector('#handles');
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    if (!selected || !model) return;
    var r = 8 / view.k;
    var sw = 1.6 / view.k;
    function dot(x, y, part) {
      layer.appendChild(handleCircle(x, y, r, sw, part));
    }
    if (selected.kind === 'limb') {
      var limb = model.limbs.find(function (item) { return item.id === selected.id; });
      if (!limb) return;
      dot(limb.base.x, limb.base.y, 'base');
      dot(limb.mid.x, limb.mid.y, 'mid');
      dot(limb.tip.x, limb.tip.y, 'tip');
    } else if (selected.kind === 'shoot') {
      var shoot = model.shoots.find(function (item) { return item.id === selected.id; });
      if (!shoot) return;
      dot(shoot.base.x, shoot.base.y, 'base');
      dot(shoot.tip.x, shoot.tip.y, 'tip');
    }
  }

  function handleCircle(x, y, r, sw, part) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    node.setAttribute('cx', String(x));
    node.setAttribute('cy', String(y));
    node.setAttribute('r', String(r));
    node.setAttribute('fill', '#f3d48a');
    node.setAttribute('stroke', '#1a120c');
    node.setAttribute('stroke-width', String(sw));
    node.setAttribute('data-handle', part);
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function paintPanel() {
    if (!shape) return;
    var title = document.getElementById('selTitle');
    var body = document.getElementById('selBody');
    var hint = document.getElementById('armHint');
    var list = document.getElementById('unplaced');
    var counts = document.getElementById('counts');
    selectionStillThere();
    if (counts && shape) {
      var leaves = 0;
      if (model) {
        model.shoots.forEach(function (shoot) { leaves += shoot.leaves ? shoot.leaves.length : 0; });
      }
      counts.textContent = shape.limbs.length + ' limbs · ' + shape.shoots.length + ' shoots · ' + leaves + ' leaves';
    }
    clearNode(body);
    if (!selected) {
      title.textContent = 'Nothing selected';
    } else if (selected.kind === 'limb') {
      var limb = findLimb(selected.id);
      title.textContent = limb ? limb.discipline : 'Limb';
      if (limb) {
        var label = document.createElement('label');
        label.setAttribute('for', 'discipline');
        label.textContent = 'Discipline';
        var input = document.createElement('input');
        input.id = 'discipline';
        input.type = 'text';
        input.value = limb.discipline;
        input.autocomplete = 'off';
        input.addEventListener('focus', function () {
          if (!input.dataset.undo) {
            pushUndo();
            input.dataset.undo = '1';
          }
        });
        input.addEventListener('input', function () {
          limb.discipline = input.value;
          title.textContent = input.value || 'Limb';
          autosave();
          requestEditorFrame('canvas');
        });
        body.appendChild(label);
        body.appendChild(input);
        var meta = document.createElement('p');
        meta.className = 'meta';
        meta.textContent = (limb.side === 'left' ? 'Left' : 'Right') + ' side · drag the handles to reshape';
        body.appendChild(meta);
      }
    } else if (selected.kind === 'shoot') {
      var shoot = findShoot(selected.id);
      title.textContent = shoot ? courseLabel(shoot.course) : 'Shoot';
      if (shoot) {
        var info = document.createElement('p');
        info.className = 'meta';
        var count = chaptersOf(shoot.course).length;
        var skills = skillsOf(shoot.course).length;
        info.textContent = count + ' chapter' + (count === 1 ? '' : 's') + ' · ' + skills + ' skill' + (skills === 1 ? '' : 's') + ' · ' + (model && model.shoots.some(function (item) {
          return item.id === shoot.id && item.short;
        }) ? 'too short for its twigs' : 'twig spacing fits');
        body.appendChild(info);
      }
    }
    if (selected) {
      var del = document.createElement('button');
      del.type = 'button';
      del.id = 'btnDelete';
      del.textContent = selected.kind === 'limb' ? 'Delete limb' : 'Delete shoot';
      del.addEventListener('click', deleteSelected);
      body.appendChild(del);
    }

    var open = unplacedIds();
    if (arm && findLimb(arm.limbId)) {
      hint.textContent = 'Adding a shoot on ' + findLimb(arm.limbId).discipline + '. Pick a course.';
    } else if (!open.length) {
      hint.textContent = 'Every course has a shoot. Delete one to place it again.';
    } else {
      hint.textContent = 'Click a limb, then pick a course.';
    }
    clearNode(list);
    open.forEach(function (id) {
      var item = document.createElement('li');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'course';
      button.dataset.course = id;
      button.textContent = courseLabel(id);
      var small = document.createElement('span');
      small.textContent = chaptersOf(id).length + ' chapters';
      button.appendChild(small);
      button.addEventListener('click', function () { placeCourse(id); });
      item.appendChild(button);
      list.appendChild(item);
    });
  }

  function ensureSky() {
    if (!svg) return;
    R.drawSky(svg, svg.clientWidth || 1, svg.clientHeight || 1);
  }

  function paintAll() {
    ensureSky();
    paintCanvas();
    paintPanel();
    syncLeafScale();
    syncStyle();
  }

  /* Pan, zoom, handle drag, and slider input can fire many times a frame.
     The shape updates immediately. The SVG paint runs once per frame, and
     again on pointerup so a gesture always finishes drawn. A hidden document
     paints immediately because animation frames are paused there. */
  var frameId = 0;
  var frameWant = 0;
  var paintCount = 0;

  /**
   * Ask for one paint. `kind` is 'all', 'canvas', or 'camera'.
   * The first request in a frame paints now. Later requests share one frame.
   */
  function requestEditorFrame(kind) {
    if (kind === 'all') frameWant |= 4;
    else if (kind === 'canvas') frameWant |= 2;
    else frameWant |= 1;
    if (frameId) return;
    if (document.hidden) {
      flushEditorFrame();
      return;
    }
    /* The first request in a frame paints before the caller returns, so one
       slider step or one wheel tick is on screen immediately. Later requests
       in that frame share the animation frame even when the first paint
       itself takes longer than 16 ms. */
    flushEditorFrame();
    if (frameId) return;
    frameId = requestAnimationFrame(flushEditorFrame);
  }

  /** Apply any coalesced camera or canvas paint now. Safe to call twice. */
  function flushEditorFrame() {
    if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
    var want = frameWant;
    frameWant = 0;
    if (!want) return;
    paintCount += 1;
    if (want & 4) {
      paintAll();
      return;
    }
    if (want & 1) applyCamera();
    if (want & 2) paintCanvas();
    else if ((want & 1) && model) R.cull(svg, drawOptions());
  }

  function applyStyleKey(key, raw) {
    if (!shape || !R.STYLE_LIMITS[key]) return;
    var style = R.resolveStyle(shape);
    var value = Math.round(Number(raw) * 100) / 100;
    style[key] = value;
    shape.style = R.resolveStyle({ style: style });
    autosave();
    requestEditorFrame('all');
  }

  function drawnTwigGap(style) {
    if (!model || !model.shoots) return 0;
    var sum = 0;
    var n = 0;
    model.shoots.forEach(function (shoot) {
      var count = shoot.twigs ? shoot.twigs.length : 0;
      if (count < 2) return;
      sum += R.twigGapUnits(style, shoot.length, count);
      n += 1;
    });
    return n ? sum / n : 0;
  }

  function syncStyle() {
    if (!shape) return;
    var style = R.resolveStyle(shape);
    shape.style = style;
    var inputs = document.querySelectorAll('[data-style-key]');
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      var key = input.getAttribute('data-style-key');
      var value = style[key];
      if (typeof value !== 'number') continue;
      var shown = value.toFixed(2);
      var label = document.getElementById(input.id + 'Value');
      if (label) label.textContent = shown;
      var units = key === 'twig_spacing' ? drawnTwigGap(style) : R.controlUnits(key, style, shape.trunk);
      var cmText = R.formatCentimeters(units);
      var cm = document.getElementById(input.id + 'Cm');
      if (cm) cm.textContent = cmText;
      input.setAttribute('aria-valuetext', shown + ', ' + cmText);
      var lim = R.STYLE_LIMITS[key];
      if (lim) {
        input.min = String(lim[0]);
        input.max = String(lim[1]);
        input.step = '0.01';
      }
      if (document.activeElement !== input && input.value !== shown) input.value = shown;
    }
  }

  function resetProportions() {
    if (!shape) return;
    var next = R.resolveStyle({});
    if (JSON.stringify(R.resolveStyle(shape)) === JSON.stringify(next)) {
      syncStyle();
      return;
    }
    pushUndo();
    shape.style = next;
    autosave();
    paintAll();
    setStatus('Proportions reset.');
  }

  function bindStyleControls() {
    var root = document.getElementById('proportions');
    if (!root || root.dataset.bound === '1') return;
    root.dataset.bound = '1';
    var gesture = false;
    function armUndo() {
      if (gesture) return;
      pushUndo();
      gesture = true;
    }
    function endGesture() {
      gesture = false;
    }
    var inputs = root.querySelectorAll('[data-style-key]');
    for (var i = 0; i < inputs.length; i++) {
      (function (input) {
        input.addEventListener('pointerdown', armUndo);
        input.addEventListener('keydown', function (event) {
          var key = event.key;
          var undoKey = (event.ctrlKey || event.metaKey) && !event.shiftKey && key.toLowerCase() === 'z';
          if (key === 'Delete' || key === 'Backspace' || undoKey) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
            armUndo();
          }
        });
        input.addEventListener('input', function () {
          armUndo();
          applyStyleKey(input.getAttribute('data-style-key'), input.value);
        });
        input.addEventListener('pointerup', endGesture);
        input.addEventListener('pointercancel', endGesture);
        input.addEventListener('keyup', endGesture);
        input.addEventListener('change', endGesture);
        input.addEventListener('blur', function () {
          endGesture();
          syncStyle();
        });
        input.addEventListener('wheel', function (event) {
          event.preventDefault();
          event.stopPropagation();
        }, { passive: false });
      })(inputs[i]);
    }
    var reset = document.getElementById('btnResetProportions');
    if (reset) reset.addEventListener('click', resetProportions);
    root.addEventListener('wheel', function (event) {
      var slider = event.target && event.target.getAttribute && event.target.getAttribute('type') === 'range';
      if (slider) event.preventDefault();
      event.stopPropagation();
    }, { passive: false });
  }

  function syncLeafScale() {
    var input = document.getElementById('leafScale');
    var label = document.getElementById('leafScaleValue');
    if (!input || !label || !shape) return;
    var value = leafScaleOf(shape.leaf_scale);
    shape.leaf_scale = value;
    var shown = value.toFixed(2);
    label.textContent = shown;
    var cmText = R.formatCentimeters(R.leafUnits(value));
    var cm = document.getElementById('leafScaleCm');
    if (cm) cm.textContent = cmText;
    input.setAttribute('aria-valuetext', shown + '×, ' + cmText);
    input.setAttribute('aria-valuemin', String(LEAF_SCALE_MIN));
    input.setAttribute('aria-valuemax', String(LEAF_SCALE_MAX));
    if (document.activeElement !== input) {
      var pos = scaleToSlider(value);
      if (input.value !== pos) input.value = pos;
    }
  }

  function applyLeafScale(value) {
    if (!shape) return;
    shape.leaf_scale = leafScaleOf(value);
    autosave();
    requestEditorFrame('all');
  }

  function ensurePreview(shootId) {
    if (!previewOn) return;
    var shoot = findShoot(shootId);
    if (!shoot || previewStates[shootId]) return;
    previewStates[shootId] = randomStates(skillsOf(shoot.course).length, previewSeed + shootId.length);
  }

  function randomStates(count, seed) {
    var choices = ['gold', 'green', 'pending'];
    var rand = mulberry(seed >>> 0);
    var start = Math.floor(rand() * 3);
    var row = [];
    for (var i = 0; i < count; i++) {
      row.push(choices[(start + i + Math.floor(rand() * 2)) % 3]);
    }
    var have = { gold: false, green: false, pending: false };
    row.forEach(function (state) { have[state] = true; });
    ['gold', 'green', 'pending'].forEach(function (state, index) {
      if (!have[state] && row.length > index) row[index] = state;
    });
    return row;
  }

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function rebuildPreview() {
    previewStates = {};
    if (!previewOn || !shape) return;
    previewSeed++;
    shape.shoots.forEach(function (shoot, index) {
      previewStates[shoot.id] = randomStates(skillsOf(shoot.course).length, previewSeed * 1000 + index * 17);
    });
  }

  function hitHandle(world) {
    if (!selected || !model) return null;
    var limit = 14 / view.k;
    var best = null;
    var bestD = limit;
    function consider(point, part) {
      var d = Math.hypot(world.x - point.x, world.y - point.y);
      if (d <= bestD) {
        bestD = d;
        best = part;
      }
    }
    if (selected.kind === 'limb') {
      var limb = model.limbs.find(function (item) { return item.id === selected.id; });
      if (!limb) return null;
      consider(limb.base, 'base');
      consider(limb.mid, 'mid');
      consider(limb.tip, 'tip');
    } else {
      var shoot = model.shoots.find(function (item) { return item.id === selected.id; });
      if (!shoot) return null;
      consider(shoot.base, 'base');
      consider(shoot.tip, 'tip');
    }
    return best;
  }

  function leafPreviewState(shoot, leaf) {
    if (leafStage === 'demo') return R.demoStage(leaf.skillId);
    if (leafStage !== 'auto' && STAGE_VALUES[leafStage]) return leafStage;
    if (!previewOn) return comingSoon[leaf.skillId] ? 'pending' : 'green';
    var row = previewStates[shoot.id];
    var state = row && row[leaf.index];
    if (state === 'gold' || state === 'green' || state === 'pending') return state;
    return 'green';
  }

  function treeScale() {
    var s = model && model.style && model.style.tree_size;
    if (typeof s !== 'number' || !isFinite(s) || s <= 0) return 1;
    return s;
  }

  function hitShoot(world) {
    if (!model) return null;
    /* Grab radius for empty space near wood. The floor scales with the tree.
       Only the painted ribbon covers a leaf. */
    var limit = Math.max(12 / view.k, 8 * treeScale());
    var shoots = model.shoots;
    var near = null;
    var nearD = limit;
    var picked = selected && selected.kind === 'shoot' ? selected.id : '';
    function consider(owner, samples, widthAt, pad) {
      var cover = R.chainCover(world.x, world.y, samples, widthAt, pad);
      if (cover.d < nearD) {
        nearD = cover.d;
        near = owner;
      }
      return cover;
    }
    for (var s = shoots.length - 1; s >= 0; s--) {
      var shoot = shoots[s];
      var twigs = shoot.twigs || [];
        var stroke = shoot.id === picked ? 1.25 * treeScale() : 0;
      for (var t = twigs.length - 1; t >= 0; t--) {
        var twig = twigs[t];
        var leaves = twig.leaves || [];
        for (var i = leaves.length - 1; i >= 0; i--) {
          if (R.leafContains(leaves[i], world.x, world.y, leafPreviewState(shoot, leaves[i]), view.k)) {
            return { shoot: shoot, d: 0 };
          }
        }
        var twigCover = consider(shoot, twig.samples, twig.widthAt || R.twigRibbonWidth, 0);
        if (twigCover.hit) return { shoot: shoot, d: 0 };
      }
      var wood = consider(shoot, shoot.samples, shoot.widthAt || R.shootRibbonWidth, stroke);
      if (wood.hit) return { shoot: shoot, d: 0 };
      if (shoot.short) {
        var flagAt = shoot.flagWidthAt || function () { return shoot.flagWidth == null ? 16 : shoot.flagWidth; };
        var flagS = shoot.flagStroke == null ? 5 : shoot.flagStroke;
        var flag = R.chainOutline(world.x, world.y, shoot.samples, flagAt, flagS);
        if (flag.hit) return { shoot: shoot, d: 0 };
      }
    }
    return near ? { shoot: near, d: nearD } : null;
  }

  function hitLimb(world) {
    if (!model) return null;
    var best = null;
    var bestD = Infinity;
    var bestOn = false;
    model.limbs.forEach(function (limb) {
      var limit = Math.max(16 / view.k, 14 * treeScale());
      var widthAt = limb.widthAt || function (t) { return 28 * (1 - t) + 8 * t; };
      var cover = R.chainCover(world.x, world.y, limb.samples, widthAt, 0);
      var onWood = cover.hit;
      if (!onWood && !(cover.d < limit)) return;
      var better = !best || (onWood && !bestOn) || (onWood === bestOn && cover.d < bestD);
      if (better) {
        best = limb;
        bestD = cover.d;
        bestOn = onWood;
      }
    });
    /* Painted limb wood beats a shoot that is only nearby. */
    return best ? { limb: best, d: bestOn ? 0 : bestD } : null;
  }

  function shootGrab(shootId, world) {
    var shoot = findShoot(shootId);
    if (!shoot || !model) return null;
    var limbModel = model.limbs.find(function (item) { return item.id === shoot.limb; });
    if (!limbModel) return null;
    return {
      grabT: shoot.t,
      pointerT: R.closestT(limbModel.samples, world.x, world.y)
    };
  }

  function onPointerDown(event) {
    if (!shape) return;
    if (event.button != null && event.button !== 0) return;
    try { svg.setPointerCapture(event.pointerId); } catch (err) { /* the pointer is already gone */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      if (drag && drag.kind === 'label' && drag.moved) {
        placeDraggedLabel(drag, drag.lastX, drag.lastY);
        autosave();
      }
      drag = null;
      startPinch();
      return;
    }
    var world = clientToWorld(event.clientX, event.clientY);
    /* Handles win over shoots, limbs, and labels. A label is painted on top and does not drag. */
    var handle = hitHandle(world);
    if (handle) {
      drag = {
        kind: 'handle',
        part: handle,
        id: selected.id,
        target: selected.kind,
        moved: false,
        undoPushed: false,
        x: event.clientX,
        y: event.clientY
      };
      if (selected.kind === 'shoot' && handle === 'base') {
        var baseGrab = shootGrab(selected.id, world);
        if (baseGrab) {
          drag.grabT = baseGrab.grabT;
          drag.pointerT = baseGrab.pointerT;
        }
      }
      return;
    }
    var labelHit = hitLabel(event.clientX, event.clientY);
    if (labelHit) {
      if (labelHit.blocked) {
        drag = null;
        return;
      }
      var anchor = labelAnchorClient(labelHit.text);
      drag = {
        kind: 'label',
        target: labelHit.kind,
        id: labelHit.id,
        moved: false,
        undoPushed: false,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        grabDx: event.clientX - anchor.x,
        grabDy: event.clientY - anchor.y
      };
      return;
    }
    /* A twig can reach back toward its limb. The closer wood wins. */
    var shootHit = hitShoot(world);
    var limbHit = hitLimb(world);
    var shoot = shootHit && (!limbHit || shootHit.d <= limbHit.d) ? shootHit.shoot : null;
    if (shoot) {
      var bodyGrab = shootGrab(shoot.id, world);
      drag = {
        kind: 'shoot',
        id: shoot.id,
        moved: false,
        undoPushed: false,
        x: event.clientX,
        y: event.clientY,
        grabT: bodyGrab ? bodyGrab.grabT : shoot.t,
        pointerT: bodyGrab ? bodyGrab.pointerT : shoot.t
      };
      return;
    }
    var limb = limbHit ? limbHit.limb : null;
    if (limb) {
      var t = R.closestT(limb.samples, world.x, world.y);
      drag = {
        kind: 'limb',
        id: limb.id,
        t: t,
        moved: false,
        x: event.clientX,
        y: event.clientY
      };
      return;
    }
    drag = { kind: 'pan', moved: false, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY };
    pinch = null;
  }

  function hitLabel(clientX, clientY) {
    if (!svg || !svg.createSVGPoint) return null;
    var labels = svg.querySelectorAll('.tree-label');
    var pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    for (var i = labels.length - 1; i >= 0; i--) {
      var text = labels[i];
      if (!text.getCharNumAtPosition || !text.getScreenCTM) continue;
      var ctm = text.getScreenCTM();
      if (!ctm) continue;
      var local = pt.matrixTransform(ctm.inverse());
      if (text.getCharNumAtPosition(local) < 0) continue;
      var kind = text.getAttribute('data-label-kind');
      var id = text.getAttribute('data-label-id');
      if ((kind === 'limb' || kind === 'shoot') && id) return { kind: kind, id: id, text: text };
      return { blocked: true };
    }
    return null;
  }

  function labelAnchorClient(text) {
    var x = parseFloat(text.getAttribute('x'));
    var y = parseFloat(text.getAttribute('y'));
    if (!isFinite(x) || !isFinite(y)) return { x: 0, y: 0 };
    return worldToClient(x, y);
  }

  function placeDraggedLabel(state, clientX, clientY) {
    if (!state || state.kind !== 'label') return;
    var world = clientToWorld(clientX - state.grabDx, clientY - state.grabDy);
    if (!isFinite(world.x) || !isFinite(world.y)) return;
    var node = state.target === 'limb' ? findLimb(state.id) : findShoot(state.id);
    if (!node) return;
    node.label = { x: world.x, y: world.y };
  }

  function startPinch() {
    var pts = Array.from(pointers.values());
    if (pts.length < 2) return;
    var midX = (pts[0].x + pts[1].x) / 2;
    var midY = (pts[0].y + pts[1].y) / 2;
    pinch = {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
      k: view.k,
      world: clientToWorld(midX, midY)
    };
  }

  function movePinch() {
    var pts = Array.from(pointers.values());
    if (pts.length < 2 || !pinch) return;
    var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
    var midX = (pts[0].x + pts[1].x) / 2;
    var midY = (pts[0].y + pts[1].y) / 2;
    view.k = clamp(pinch.k * dist / pinch.dist, 0.05, 8);
    var rect = svg.getBoundingClientRect();
    view.x = midX - rect.left - pinch.world.x * view.k;
    view.y = midY - rect.top - pinch.world.y * view.k;
    requestEditorFrame('camera');
    requestEditorFrame('canvas');
  }

  function rememberUndo() {
    if (!drag.undoPushed) {
      pushUndo();
      drag.undoPushed = true;
    }
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      movePinch();
      return;
    }
    if (!drag) return;
    var dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    if (drag.kind === 'pan') {
      view.x += event.clientX - drag.lastX;
      view.y += event.clientY - drag.lastY;
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) drag.moved = true;
      requestEditorFrame('camera');
      return;
    }
    if (drag.kind === 'label') {
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      rememberUndo();
      placeDraggedLabel(drag, event.clientX, event.clientY);
      requestEditorFrame('canvas');
      return;
    }
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    var world = clientToWorld(event.clientX, event.clientY);
    if (drag.kind === 'handle') {
      rememberUndo();
      if (drag.target === 'limb') dragLimb(drag.id, drag.part, world);
      else dragShoot(drag.id, drag.part, world);
    } else if (drag.kind === 'shoot') {
      rememberUndo();
      dragShoot(drag.id, 'body', world);
    }
    requestEditorFrame('canvas');
  }

  function dragLimb(id, part, world) {
    var limb = findLimb(id);
    if (!limb || !shape) return;
    var style = R.resolveStyle(shape);
    var trunk = R.visualTrunk(shape.trunk, style);
    if (part === 'base') {
      limb.base_t = clamp(-world.y / trunk.height, 0.02, 0.98);
      return;
    }
    if (part === 'tip') {
      var base = R.trunkPoint(trunk, limb.base_t);
      var dx = world.x - base.x;
      var dy = world.y - base.y;
      limb.length = clamp(Math.hypot(dx, dy) / style.tree_size, 48, 4000);
      if (Math.abs(dx) > 0.5) limb.side = dx >= 0 ? 'right' : 'left';
      limb.angle = Math.atan2(Math.abs(dx), -dy) * 180 / Math.PI;
      return;
    }
    if (part === 'mid') {
      var visual = {
        base_t: limb.base_t,
        side: limb.side,
        angle: limb.angle,
        length: limb.length * style.tree_size,
        bend: limb.bend * style.tree_size
      };
      var curve = R.limbCurve(visual, trunk);
      var vx = world.x - curve.chordMid.x;
      var vy = world.y - curve.chordMid.y;
      limb.bend = clamp(2 * (vx * curve.perp.x + vy * curve.perp.y) / style.tree_size, -400, 400);
    }
  }

  function dragShoot(id, part, world) {
    var shoot = findShoot(id);
    if (!shoot) return;
    var limbModel = model.limbs.find(function (item) { return item.id === shoot.limb; });
    if (!limbModel) return;
    if (part === 'base' || part === 'body') {
      var nowT = R.closestT(limbModel.samples, world.x, world.y);
      var originT = drag && drag.grabT != null ? drag.grabT : shoot.t;
      var startT = drag && drag.pointerT != null ? drag.pointerT : nowT;
      shoot.t = clamp(originT + (nowT - startT), 0.03, 0.97);
      return;
    }
    var origin = R.pointOnCurve(limbModel.curve, shoot.t);
    var tangent = R.tangentOnCurve(limbModel.curve, shoot.t);
    var parent = Math.atan2(tangent.y, tangent.x);
    var ang = Math.atan2(world.y - origin.y, world.x - origin.x);
    var rel = (ang - parent) * 180 / Math.PI;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    shoot.angle = rel;
    var treeSize = R.resolveStyle(shape).tree_size;
    shoot.length = clamp(Math.hypot(world.x - origin.x, world.y - origin.y) / treeSize, 36, 4000);
  }

  function onPointerUp(event) {
    flushEditorFrame();
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (pointers.size >= 2) return;
    if (pointers.size === 1) {
      if (drag && drag.kind === 'label' && drag.moved) {
        placeDraggedLabel(drag, drag.lastX, drag.lastY);
        autosave();
        paintCanvas();
      }
      pinch = null;
      drag = null;
      return;
    }
    pinch = null;
    var ended = drag;
    drag = null;
    if (!ended) return;
    if (ended.kind === 'label') {
      if (event.type === 'pointerup' && isFinite(event.clientX) && isFinite(event.clientY)) {
        ended.lastX = event.clientX;
        ended.lastY = event.clientY;
      }
      if (ended.moved) {
        placeDraggedLabel(ended, ended.lastX, ended.lastY);
        autosave();
        paintCanvas();
      }
      return;
    }
    if (ended.kind === 'pan') {
      if (!ended.moved) {
        selected = null;
        arm = null;
        paintAll();
      }
      return;
    }
    if (ended.kind === 'limb') {
      selected = { kind: 'limb', id: ended.id };
      arm = { limbId: ended.id, t: clamp(ended.t, 0.05, 0.95) };
      paintAll();
      setStatus('Pick an unplaced course to grow a shoot here.');
      return;
    }
    if (!ended.moved && ended.kind === 'shoot') {
      selected = { kind: 'shoot', id: ended.id };
      arm = null;
      paintAll();
      return;
    }
    if (ended.moved && (ended.kind === 'handle' || ended.kind === 'shoot')) {
      if (ended.kind === 'shoot') selected = { kind: 'shoot', id: ended.id };
      arm = null;
      autosave();
      paintAll();
    }
  }

  function onWheel(event) {
    if (!shape) return;
    event.preventDefault();
    var dy = event.deltaY;
    if (event.deltaMode === 1) dy *= 16;
    else if (event.deltaMode === 2) dy *= svg.clientHeight || 600;
    var factor = Math.exp(-dy * 0.0012);
    var before = clientToWorld(event.clientX, event.clientY);
    view.k = clamp(view.k * factor, 0.05, 8);
    var rect = svg.getBoundingClientRect();
    view.x = event.clientX - rect.left - before.x * view.k;
    view.y = event.clientY - rect.top - before.y * view.k;
    if (drag && drag.kind === 'label' && drag.moved) {
      placeDraggedLabel(drag, drag.lastX, drag.lastY);
    }
    requestEditorFrame('camera');
    requestEditorFrame('canvas');
  }

  function typingTarget(event) {
    var target = event.target;
    if (!target || !target.closest) return false;
    return !!target.closest('input, textarea, select, [contenteditable="true"]');
  }

  function onKeyDown(event) {
    if (typingTarget(event)) return;
    if (!shape) return;
    var key = event.key;
    if (key === 'Delete' || key === 'Backspace') {
      if (!selected) return;
      event.preventDefault();
      deleteSelected();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && key.toLowerCase() === 'z') {
      event.preventDefault();
      // End the gesture first so later pointer moves do not edit the restored tree.
      drag = null;
      pinch = null;
      undoOnce();
    }
  }

  function deleteSelected() {
    if (!selected || !shape) return;
    pushUndo();
    var removed = selected.id;
    if (selected.kind === 'shoot') {
      shape.shoots = shape.shoots.filter(function (shoot) { return shoot.id !== removed; });
      delete previewStates[removed];
    } else if (selected.kind === 'limb') {
      shape.shoots.forEach(function (shoot) {
        if (shoot.limb === removed) delete previewStates[shoot.id];
      });
      shape.limbs = shape.limbs.filter(function (limb) { return limb.id !== removed; });
      shape.shoots = shape.shoots.filter(function (shoot) { return shoot.limb !== removed; });
    }
    selected = null;
    arm = null;
    autosave();
    paintAll();
    setStatus('Deleted.');
  }

  function undoOnce() {
    if (!undo.length) return;
    var snap = undo.pop();
    try {
      shape = JSON.parse(snap);
    } catch (err) {
      return;
    }
    selectionStillThere();
    arm = null;
    rebuildPreview();
    autosave();
    paintAll();
    setStatus('Undone.');
  }

  function uniqueId(prefix, exists) {
    var n = 1;
    var id = prefix + n;
    while (exists(id)) {
      n++;
      id = prefix + n;
    }
    return id;
  }

  function addLimb() {
    if (!shape) return;
    pushUndo();
    var id = uniqueId('limb-', function (candidate) {
      return shape.limbs.some(function (limb) { return limb.id === candidate; });
    });
    var side = shape.limbs.length % 2 ? 'left' : 'right';
    shape.limbs.push({
      id: id,
      discipline: 'New discipline',
      base_t: 0.5,
      side: side,
      angle: 55,
      length: 360,
      bend: 0
    });
    selected = { kind: 'limb', id: id };
    arm = null;
    autosave();
    paintAll();
    setStatus('Limb added. Drag its handles, and name the discipline.');
  }

  function placeCourse(courseId) {
    if (!shape) return;
    if (!arm || !findLimb(arm.limbId)) {
      setStatus('Click a limb to choose where the shoot grows.');
      return;
    }
    if (shape.shoots.some(function (shoot) { return shoot.course === courseId; })) return;
    if (!catalog[courseId]) return;
    pushUndo();
    var count = shape.shoots.filter(function (shoot) { return shoot.limb === arm.limbId; }).length;
    var preferred = 'shoot-' + courseId;
    var id = shape.shoots.some(function (shoot) { return shoot.id === preferred; })
      ? uniqueId(preferred + '-', function (candidate) {
        return shape.shoots.some(function (shoot) { return shoot.id === candidate; });
      })
      : preferred;
    shape.shoots.push({
      id: id,
      limb: arm.limbId,
      t: arm.t,
      angle: count % 2 ? -42 : 50,
      length: DEFAULT_SHOOT_LENGTH,
      course: courseId
    });
    selected = { kind: 'shoot', id: id };
    ensurePreview(id);
    arm = null;
    autosave();
    paintAll();
    setStatus('Shoot added for ' + courseLabel(courseId) + '.');
  }

  function download() {
    if (!shape) return;
    var payload = exportShape(shape);
    if (editorUniversity) {
      var api = overrideApi();
      payload = api && seedShape ? api.diffShapeOverride(seedShape, shape) : payload;
    }
    var text = JSON.stringify(payload, null, 2);
    lastExport = text;
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = downloadName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function beginLoad() {
    return ++fileGen;
  }

  function loadCatalog() {
    if (catalog && Object.keys(catalog).length) return Promise.resolve(catalog);
    if (!catalogPromise) {
      catalogPromise = fetchJson('../manifest.json').then(function (manifest) {
        return Promise.all([
          fetchJson('../' + manifest.collections.file),
          fetchJson('../' + manifest.skills.file)
        ]);
      }).then(function (pair) {
        var indexed = indexCatalog(pair[0]);
        if (Object.keys(indexed).length) catalog = indexed;
        comingSoon = indexComingSoon(pair[1]);
        return catalog;
      }).catch(function (err) {
        catalogPromise = null;
        throw err;
      });
    }
    return catalogPromise;
  }

  function drainPendingLoad() {
    if (!pendingLoad || pendingLoad.gen !== fileGen) return false;
    if (!catalog || !Object.keys(catalog).length) return false;
    var pending = pendingLoad;
    pendingLoad = null;
    return finishLoad(pending.gen, pending.text);
  }

  function cancelDrag() {
    var ids = [];
    pointers.forEach(function (_point, id) { ids.push(id); });
    drag = null;
    pinch = null;
    ids.forEach(function (id) { pointers.delete(id); });
    if (!svg || !svg.releasePointerCapture) return;
    ids.forEach(function (id) {
      try {
        if (!svg.hasPointerCapture || svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
      } catch (err) { /* the pointer was already released */ }
    });
  }

  function finishLoad(gen, text) {
    if (gen !== fileGen) return false;
    if (!catalog || !Object.keys(catalog).length) {
      pendingLoad = { gen: gen, text: text };
      setStatus('The course list is still loading. The file will apply when it is ready.');
      loadCatalog().then(function () {
        drainPendingLoad();
      }).catch(function () {
        if (pendingLoad && pendingLoad.gen === fileGen && (!catalog || !Object.keys(catalog).length)) {
          setStatus('Could not load the course list, so that file was not applied.');
        }
      });
      return false;
    }
    pendingLoad = null;
    var result;
    if (editorUniversity) {
      result = loadUniversityFile(text);
    } else {
      result = validateShape(text, catalog);
    }
    if (!result.ok) {
      loadError = result.error;
      setStatus(result.error);
      return false;
    }
    loadError = '';
    // A newer load wins over a boot that is still fetching the seed.
    // The gesture that was in progress belonged to the previous shape.
    cancelDrag();
    applyGen++;
    pushUndo();
    shape = result.shape;
    selected = null;
    arm = null;
    rebuildPreview();
    finishStageBoot();
    autosave();
    paintAll();
    fit();
    setStatus(result.note || ('Loaded ' + downloadName() + '.'));
    markReady();
    return true;
  }

  function onFile(event) {
    var input = event.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    var gen = beginLoad();
    var reader = new FileReader();
    reader.onload = function () {
      finishLoad(gen, String(reader.result || ''));
    };
    reader.onerror = function () {
      if (gen !== fileGen) return;
      setStatus('Could not read that file.');
    };
    reader.readAsText(file);
  }

  function onPreview() {
    previewOn = !!document.getElementById('previewStates').checked;
    if (previewOn) rebuildPreview();
    else previewStates = {};
    paintCanvas();
  }

  function stageFromRecord(record) {
    if (!record || record.invalid) return 'auto';
    if (typeof record.stage !== 'string' || !STAGE_VALUES[record.stage]) return 'auto';
    return record.stage;
  }

  function readStageRecord() {
    try {
      var text = localStorage.getItem(STAGE_KEY);
      if (text == null) return null;
      var parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { invalid: true };
      return parsed;
    } catch (err) {
      return { invalid: true };
    }
  }

  function applyStageRecord(record) {
    stageRecord = record;
    leafStage = stageFromRecord(record);
    var select = document.getElementById('leafStage');
    if (select && select.value !== leafStage) select.value = leafStage;
  }

  function saveLeafStage() {
    if (!stageReady || !STAGE_VALUES[leafStage]) return;
    try {
      var next = { stage: leafStage };
      localStorage.setItem(STAGE_KEY, JSON.stringify(next));
      stageRecord = next;
      stageDirty = false;
    } catch (err) {
      stageDirty = true;
      setStatus('Could not save the leaf stage in this browser.');
    }
  }

  function finishStageBoot() {
    if (stageDirty) {
      stageReady = true;
      saveLeafStage();
      return;
    }
    if (!stageReady) applyStageRecord(readStageRecord());
    stageReady = true;
  }

  function loadLeafStage(gen) {
    if (typeof gen === 'number' && gen !== stageLoadGen) return false;
    if (stageDirty) return false;
    var before = null;
    try { before = localStorage.getItem(STAGE_KEY); } catch (err) { before = null; }
    applyStageRecord(readStageRecord());
    var after = null;
    try { after = localStorage.getItem(STAGE_KEY); } catch (err) { after = null; }
    if (stageReady && shape) paintCanvas();
    return before === after;
  }

  function beginStageLoad() {
    return ++stageLoadGen;
  }

  function onLeafStage() {
    var select = document.getElementById('leafStage');
    var value = select && select.value;
    if (!value || !STAGE_VALUES[value]) return;
    leafStage = value;
    if (!stageReady) {
      stageDirty = true;
      return;
    }
    stageDirty = false;
    saveLeafStage();
    paintCanvas();
  }

  function onStageStorage(event) {
    if (!event || event.key !== STAGE_KEY || !stageReady || stageDirty) return;
    applyStageRecord(readStageRecord());
    if (shape) paintCanvas();
  }

  async function resetToSeed() {
    if (!shape) return;
    if (!window.confirm('Replace the current tree with the seed? You can undo this.')) return;
    if (!seedShape) {
      setStatus('The seed tree is not available.');
      return;
    }
    /* Cancel an older boot or file load that resolves after this replacement. */
    applyGen++;
    var gen = applyGen;
    var switchGen = universitySwitchGen;
    var uni = editorUniversity;
    pushUndo();
    var published = null;
    if (uni) published = await fetchUniversityOverride(uni);
    if (gen !== applyGen || switchGen !== universitySwitchGen || uni !== editorUniversity) return;
    shape = universityWorkingShape(published);
    selected = null;
    arm = null;
    cancelDrag();
    loadError = '';
    rebuildPreview();
    autosave();
    paintAll();
    fit();
    setStatus(seedNote ? 'Reset to the seed tree. ' + seedNote : 'Reset to the seed tree.');
  }

  function bindLeafScale() {
    var input = document.getElementById('leafScale');
    if (!input || input.dataset.bound === '1') return;
    input.dataset.bound = '1';
    var gesture = false;
    function armUndo() {
      if (gesture) return;
      pushUndo();
      gesture = true;
    }
    function endGesture() {
      gesture = false;
    }
    input.addEventListener('pointerdown', armUndo);
    input.addEventListener('keydown', function (event) {
      var key = event.key;
      var undoKey = (event.ctrlKey || event.metaKey) && !event.shiftKey && key.toLowerCase() === 'z';
      if (key === 'Delete' || key === 'Backspace' || undoKey) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
        armUndo();
      }
    });
    input.addEventListener('input', function () {
      armUndo();
      applyLeafScale(sliderToScale(input.value));
    });
    input.addEventListener('pointerup', endGesture);
    input.addEventListener('pointercancel', endGesture);
    input.addEventListener('keyup', endGesture);
    input.addEventListener('change', endGesture);
    input.addEventListener('blur', function () {
      endGesture();
      syncLeafScale();
    });
    input.addEventListener('wheel', function (event) {
      event.preventDefault();
      event.stopPropagation();
    }, { passive: false });
    var tools = document.querySelector('.tools');
    if (tools && tools.dataset.bound !== '1') {
      tools.dataset.bound = '1';
      tools.addEventListener('wheel', function (event) {
        var popup = event.target && event.target.closest && event.target.closest('.proportion-body');
        var slider = event.target && event.target.getAttribute && event.target.getAttribute('type') === 'range';
        if (popup && !slider && popup.scrollHeight > popup.clientHeight + 1) return;
        event.preventDefault();
        event.stopPropagation();
      }, { passive: false });
    }
  }

  function bind() {
    if (listenersBound) return;
    listenersBound = true;
    listenerCount++;
    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerUp);
    svg.addEventListener('lostpointercapture', function (event) {
      if (!drag || drag.kind !== 'label') return;
      if (pointers.size > 1 && event.pointerId != null && drag.pointerId != null && event.pointerId !== drag.pointerId) return;
      onPointerUp(event);
    });
    svg.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('keydown', onKeyDown);
    document.getElementById('btnAddLimb').addEventListener('click', addLimb);
    document.getElementById('btnDownload').addEventListener('click', download);
    document.getElementById('btnLoad').addEventListener('click', function () {
      document.getElementById('fileJson').click();
    });
    document.getElementById('btnReset').addEventListener('click', resetToSeed);
    bindUniversityPicker();
    document.getElementById('fileJson').addEventListener('change', onFile);
    document.getElementById('previewStates').addEventListener('change', onPreview);
    document.getElementById('leafStage').addEventListener('change', onLeafStage);
    window.addEventListener('storage', onStageStorage);
    bindLeafScale();
    bindStyleControls();
    window.addEventListener('resize', function () {
      if (!svg) return;
      R.drawSky(svg, svg.clientWidth, svg.clientHeight);
      if (drag && drag.kind === 'label' && drag.moved) {
        placeDraggedLabel(drag, drag.lastX, drag.lastY);
        paintCanvas();
        return;
      }
      if (model) R.cull(svg, drawOptions());
    });
  }

  function indexCatalog(collections) {
    var boxes = collections.boxes || [];
    var byId = Object.create(null);
    boxes.forEach(function (box) { byId[box.id] = box; });
    var courses = {};
    boxes.forEach(function (box) {
      if (box.kind !== 'course') return;
      var chapters = [];
      (box.children || []).forEach(function (childId) {
        var child = byId[childId];
        if (child && child.kind === 'chapter') {
          var skills = [];
          (child.skills || []).forEach(function (skillId) {
            if (typeof skillId === 'string' && skillId) skills.push(skillId);
          });
          chapters.push({ id: child.id, title: child.title || child.id, skills: skills });
        }
      });
      courses[box.id] = {
        id: box.id,
        title: box.title || box.id,
        tab_title: box.tab_title || box.title || box.id,
        chapters: chapters
      };
    });
    return courses;
  }

  function readSaved() {
    try {
      var text = localStorage.getItem(storageKey());
      if (!text) return null;
      return text;
    } catch (err) {
      return null;
    }
  }

  function looksLikeFullShape(data) {
    return !!(data && typeof data === 'object' && data.trunk && Array.isArray(data.limbs) && Array.isArray(data.shoots));
  }

  function universityWorkingShape(override) {
    var api = overrideApi();
    if (!seedShape) return null;
    if (!editorUniversity || !api || !api.applyShapeOverride) {
      return JSON.parse(JSON.stringify(seedShape));
    }
    return api.applyShapeOverride(seedShape, override);
  }

  function loadUniversityFile(text) {
    var parsed;
    try {
      parsed = typeof text === 'string' ? JSON.parse(text) : text;
    } catch (err) {
      return fail('That file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail('That file is not a tree shape override.');
    }
    if (!seedShape) return fail('The seed tree is not available.');
    if (looksLikeFullShape(parsed)) {
      var full = validateShape(parsed, catalog);
      if (!full.ok) return full;
      return { ok: true, shape: full.shape, note: full.note };
    }
    var applied = universityWorkingShape(parsed);
    var checked = validateShape(applied, catalog);
    if (!checked.ok) return checked;
    return { ok: true, shape: checked.shape, note: 'Loaded ' + downloadName() + '.' };
  }

  function universitiesFromCollections(collections) {
    var names = [];
    ((collections && collections.boxes) || []).forEach(function (box) {
      var name = box && typeof box.university === 'string' ? box.university.trim() : '';
      if (name && names.indexOf(name) === -1) names.push(name);
    });
    return names;
  }

  function fillUniversityPicker() {
    var sel = document.getElementById('editorUniversity');
    if (!sel) return;
    var current = editorUniversity;
    sel.replaceChildren();
    var base = document.createElement('option');
    base.value = '';
    base.textContent = 'Base (generic)';
    sel.appendChild(base);
    editorUniversities.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    });
    sel.value = current;
    if (sel.value !== current) {
      editorUniversity = '';
      sel.value = '';
    }
  }

  function readSavedUniversity() {
    try {
      var raw = localStorage.getItem(UNIVERSITY_KEY);
      return typeof raw === 'string' ? raw : '';
    } catch (err) {
      return '';
    }
  }

  function writeSavedUniversity() {
    try {
      localStorage.setItem(UNIVERSITY_KEY, editorUniversity || '');
    } catch (err) { /* picker still works for this visit */ }
  }

  async function fetchUniversityOverride(name) {
    var slug = universitySlug(name);
    if (!slug) return null;
    if (Object.prototype.hasOwnProperty.call(serverOverrides, slug)) return serverOverrides[slug];
    try {
      var response = await fetch('../tree-shape.' + slug + '.json');
      if (response.status === 404) {
        serverOverrides[slug] = null;
        return null;
      }
      if (!response.ok) return null;
      var data = await response.json();
      serverOverrides[slug] = data && typeof data === 'object' ? data : null;
      return serverOverrides[slug];
    } catch (err) {
      return null;
    }
  }

  function applyLoadedShape(next, note) {
    shape = next;
    undo = [];
    selected = null;
    arm = null;
    rebuildPreview();
    paintAll();
    fit();
    autosave();
    if (note) setStatus(note);
  }

  async function switchEditorUniversity(nextName) {
    var gen = ++universitySwitchGen;
    autosave();
    editorUniversity = nextName || '';
    writeSavedUniversity();
    fillUniversityPicker();
    syncDownloadLabel();
    if (!seedShape) return;
    var override = null;
    if (editorUniversity) {
      var savedText = readSaved();
      if (savedText) {
        try { override = JSON.parse(savedText); } catch (err) { override = null; }
      }
      if (!override) override = await fetchUniversityOverride(editorUniversity);
      if (gen !== universitySwitchGen) return;
    } else {
      var baseSaved = readSaved();
      if (baseSaved) {
        var restored = validateShape(baseSaved, catalog);
        if (gen !== universitySwitchGen) return;
        if (restored.ok) {
          applyLoadedShape(restored.shape, 'Restored the saved tree.');
          finishStageBoot();
          markReady();
          return;
        }
      }
    }
    if (gen !== universitySwitchGen) return;
    var nextShape;
    if (!editorUniversity) nextShape = JSON.parse(JSON.stringify(seedShape));
    else if (looksLikeFullShape(override)) {
      var full = validateShape(override, catalog);
      nextShape = full.ok ? full.shape : universityWorkingShape(null);
    } else {
      nextShape = universityWorkingShape(override);
    }
    var checked = validateShape(nextShape, catalog);
    if (!checked.ok) {
      setStatus(checked.error || 'Could not apply that university shape.');
      finishStageBoot();
      markReady();
      return;
    }
    applyLoadedShape(checked.shape, editorUniversity
      ? 'Showing the ' + editorUniversity + ' tree.'
      : 'Showing the base tree.');
    finishStageBoot();
    markReady();
  }

  function bindUniversityPicker() {
    var sel = document.getElementById('editorUniversity');
    if (!sel || sel.dataset.bound === '1') return;
    sel.dataset.bound = '1';
    sel.addEventListener('change', function () {
      switchEditorUniversity(sel.value);
    });
  }

  async function fetchJson(url) {
    var response = await fetch(url);
    if (!response.ok) throw new Error('missing ' + url);
    return response.json();
  }

  /** Fetch the catalog files and index universities, courses, and coming-soon skills. */
  async function loadEditorCatalog(gen) {
    var manifest = await fetchJson('../manifest.json');
    if (gen !== applyGen) return false;
    var collections = await fetchJson('../' + manifest.collections.file);
    if (gen !== applyGen) return false;
    var skillsDoc = await fetchJson('../' + manifest.skills.file);
    if (gen !== applyGen) return false;
    editorUniversities = universitiesFromCollections(collections);
    catalog = indexCatalog(collections);
    catalogPromise = Promise.resolve(catalog);
    comingSoon = indexComingSoon(skillsDoc);
    return true;
  }

  /** Load the published seed tree and keep a copy when it validates. */
  async function loadEditorSeed(gen) {
    var seed = await fetchJson('../tree-shape.json');
    if (gen !== applyGen) return null;
    var seeded = validateShape(seed, catalog);
    if (gen !== applyGen) return null;
    if (seeded.ok) {
      seedShape = JSON.parse(JSON.stringify(seeded.shape));
      seedNote = seeded.note || '';
    } else {
      seedShape = null;
      seedNote = '';
    }
    return seeded;
  }

  /** Restore the saved university when it is still in the catalog, then refresh the picker. */
  function restoreEditorUniversity() {
    var savedUniversity = readSavedUniversity();
    if (savedUniversity && editorUniversities.indexOf(savedUniversity) !== -1) {
      editorUniversity = savedUniversity;
    } else {
      editorUniversity = '';
    }
    fillUniversityPicker();
    syncDownloadLabel();
  }

  /**
   * Choose the working shape from a university save, a base save, or the seed.
   * Returns null when a newer boot or university switch cancelled this load.
   */
  async function chooseBootShape(gen, seeded) {
    var savedText = readSaved();
    var loaded = null;
    var note = '';
    var fromSave = false;
    var bootSwitchGen;
    if (editorUniversity) {
      var override = null;
      if (savedText) {
        try { override = JSON.parse(savedText); } catch (err) { override = null; }
      }
      bootSwitchGen = universitySwitchGen;
      var published = await fetchUniversityOverride(editorUniversity);
      if (!override) override = published;
      if (gen !== applyGen) return null;
      if (bootSwitchGen !== universitySwitchGen) return null;
      if (seedShape) {
        if (looksLikeFullShape(override)) {
          var savedFull = validateShape(override, catalog);
          if (savedFull.ok) {
            loaded = savedFull.shape;
            note = savedFull.note;
            fromSave = !!savedText;
          }
        } else {
          var applied = universityWorkingShape(override);
          var checkedApplied = applied ? validateShape(applied, catalog) : { ok: false };
          if (checkedApplied.ok) {
            loaded = checkedApplied.shape;
            note = checkedApplied.note;
            fromSave = !!savedText;
          }
        }
      }
    } else if (savedText) {
      var saved = validateShape(savedText, catalog);
      if (saved.ok) {
        loaded = saved.shape;
        note = saved.note;
        fromSave = true;
      }
    }
    if (!loaded) {
      if (!seedShape) {
        setStatus(seeded.error || 'Could not load the tree.');
        finishStageBoot();
        markReady();
        return null;
      }
      loaded = editorUniversity ? universityWorkingShape(null) : JSON.parse(JSON.stringify(seedShape));
      if (!note) note = seedNote;
    }
    if (gen !== applyGen) return null;
    if (typeof bootSwitchGen === 'number' && bootSwitchGen !== universitySwitchGen) return null;
    return { loaded: loaded, note: note, fromSave: fromSave };
  }

  /** Paint the chosen boot shape and report whether it came from a save. */
  function paintBootedShape(choice) {
    finishStageBoot();
    shape = choice.loaded;
    undo = [];
    selected = null;
    arm = null;
    rebuildPreview();
    R.drawSky(svg, svg.clientWidth, svg.clientHeight);
    paintAll();
    fit();
    autosave();
    var lead = choice.fromSave ? 'Restored the saved tree.' : 'Seed tree loaded.';
    if (loadError) {
      var fallback = choice.fromSave ? 'Restored the saved tree instead.' : 'Showing the seed tree instead.';
      setStatus(loadError + ' ' + fallback);
    } else {
      setStatus(choice.note ? lead + ' ' + choice.note : lead);
    }
    markReady();
  }

  /** Load the catalog, seed, and saved editor tree, then paint the first frame. */
  async function boot() {
    var gen = ++applyGen;
    bootSerial++;
    loadError = '';
    markLoading();
    setStatus('Loading the tree…');
    try {
      if (!(await loadEditorCatalog(gen))) return;
      R.drawSky(svg, svg.clientWidth, svg.clientHeight);
      if (drainPendingLoad()) {
        markReady();
        return;
      }
      if (gen !== applyGen) return;
      var seeded = await loadEditorSeed(gen);
      if (!seeded) return;
      restoreEditorUniversity();
      var choice = await chooseBootShape(gen, seeded);
      if (!choice) return;
      paintBootedShape(choice);
    } catch (err) {
      if (gen !== applyGen) return;
      setStatus('Could not load the tree.');
      finishStageBoot();
      markReady();
    }
  }

  function pointForLimb(id, t) {
    var limb = model && model.limbs.find(function (item) { return item.id === id; });
    if (!limb) return null;
    var p = R.pointOnCurve(limb.curve, t);
    return worldToClient(p.x, p.y);
  }

  function pointForShoot(id, along) {
    var shoot = model && model.shoots.find(function (item) { return item.id === id; });
    if (!shoot) return null;
    var u = along == null ? 0.45 : along;
    return worldToClient(shoot.base.x + shoot.dir.x * shoot.length * u, shoot.base.y + shoot.dir.y * shoot.length * u);
  }

  function pointForHandle(kind, id, part) {
    if (!model) return null;
    if (kind === 'limb') {
      var limb = model.limbs.find(function (item) { return item.id === id; });
      if (!limb) return null;
      var point = part === 'base' ? limb.base : part === 'mid' ? limb.mid : limb.tip;
      return worldToClient(point.x, point.y);
    }
    var shoot = model.shoots.find(function (item) { return item.id === id; });
    if (!shoot) return null;
    var at = part === 'tip' ? shoot.tip : shoot.base;
    return worldToClient(at.x, at.y);
  }

  function init() {
    svg = document.getElementById('tree');
    camera = document.getElementById('camera');
    bind();
    boot();
  }

  window.__ginkgoEditor = {
    init: init,
    get listenerCount() { return listenerCount; },
    get ready() { return document.documentElement.dataset.ginkgoReady === '1'; },
    shape: function () { return shape ? exportShape(shape) : null; },
    chapters: function () { return chaptersByCourse(); },
    leafCount: function () {
      if (!model) return 0;
      var n = 0;
      model.shoots.forEach(function (shoot) { n += shoot.leaves ? shoot.leaves.length : 0; });
      return n;
    },
    foliage: function () {
      if (!model) return [];
      return model.shoots.map(function (shoot) {
        return {
          id: shoot.id,
          course: shoot.course,
          twigs: (shoot.twigs || []).map(function (twig) {
            return {
              id: twig.chapterId,
              angle: twig.angle,
              length: twig.length,
              jitterAngle: twig.jitterAngle,
              leaves: twig.leaves.map(function (leaf) {
                return { id: leaf.skillId, rot: leaf.rot, jitter: leaf.jitter, siblings: leaf.siblings || [] };
              })
            };
          })
        };
      });
    },
    courseIds: function () { return Object.keys(catalog).sort(); },
    unplaced: function () { return shape ? unplacedIds() : []; },
    selected: function () { return selected ? { kind: selected.kind, id: selected.id } : null; },
    get lastExport() { return lastExport; },
    view: function () { return { x: view.x, y: view.y, k: view.k }; },
    get paintCount() { return paintCount; },
    flushFrame: flushEditorFrame,
    clientPointForLimb: pointForLimb,
    clientPointForShoot: pointForShoot,
    clientPointForHandle: pointForHandle,
    beginLoad: beginLoad,
    finishLoad: finishLoad,
    university: function () { return editorUniversity; },
    storageKey: storageKey,
    leafStage: function () { return leafStage; },
    beginStageLoad: beginStageLoad,
    loadLeafStage: loadLeafStage,
    stageKey: function () { return STAGE_KEY; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
