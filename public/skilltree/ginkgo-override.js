/* Sparse per-university tree-shape overrides.
   Shared by the live Ginkgo tree and the hidden tree editor.
   Base tree-shape.json stays the generic shape. An override names only the
   limb and shoot fields that differ, keyed by limb id and shoot id or course.
   applyShapeOverride never mutates the base object. Unknown or malformed
   entries are ignored. */
(function (root) {
  'use strict';

  var LIMB_FIELDS = ['discipline', 'base_t', 'side', 'angle', 'length', 'bend', 'label'];
  var SHOOT_FIELDS = ['limb', 't', 'angle', 'length', 'course', 'label'];

  /**
   * Turn a university display name into a file slug.
   * "TU Graz" becomes "tu-graz". Empty or non-string input becomes "".
   */
  function universitySlug(name) {
    if (typeof name !== 'string') return '';
    return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function readLabel(raw) {
    if (!isObject(raw)) return null;
    if (!isFiniteNumber(raw.x) || !isFiniteNumber(raw.y)) return null;
    return { x: raw.x, y: raw.y };
  }

  function labelsEqual(a, b) {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.x === b.x && a.y === b.y;
  }

  function cloneShape(base) {
    if (!isObject(base)) return { version: 1, trunk: {}, limbs: [], shoots: [] };
    var copy = cloneJson(base);
    if (!Array.isArray(copy.limbs)) copy.limbs = [];
    if (!Array.isArray(copy.shoots)) copy.shoots = [];
    return copy;
  }

  /**
   * Normalize override.limbs or override.shoots into a list of patch objects.
   * Accepts an array of rows or a map keyed by id or course.
   */
  function patchList(raw) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        if (isObject(raw[i])) out.push(raw[i]);
      }
      return out;
    }
    if (!isObject(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      var row = raw[key];
      if (!isObject(row)) return;
      var patch = cloneJson(row);
      if (typeof patch.id !== 'string' || !patch.id) patch.id = key;
      out.push(patch);
    });
    return out;
  }

  function limbById(limbs, id) {
    for (var i = 0; i < limbs.length; i++) {
      if (limbs[i] && limbs[i].id === id) return limbs[i];
    }
    return null;
  }

  function shootIndex(shoots, patch) {
    var id = typeof patch.id === 'string' ? patch.id : '';
    var course = typeof patch.course === 'string' ? patch.course : '';
    var i;
    if (id) {
      for (i = 0; i < shoots.length; i++) {
        if (shoots[i] && shoots[i].id === id) return i;
      }
    }
    if (course) {
      for (i = 0; i < shoots.length; i++) {
        if (shoots[i] && shoots[i].course === course) return i;
      }
    }
    return -1;
  }

  function applyLimbPatch(limb, patch) {
    if (typeof patch.discipline === 'string' && patch.discipline) limb.discipline = patch.discipline;
    if (isFiniteNumber(patch.base_t) && patch.base_t >= 0 && patch.base_t <= 1) limb.base_t = patch.base_t;
    if (patch.side === 'left' || patch.side === 'right') limb.side = patch.side;
    if (isFiniteNumber(patch.angle)) limb.angle = patch.angle;
    if (isFiniteNumber(patch.length) && patch.length > 0) limb.length = patch.length;
    if (isFiniteNumber(patch.bend)) limb.bend = patch.bend;
    if (Object.prototype.hasOwnProperty.call(patch, 'label')) {
      var label = readLabel(patch.label);
      if (label) limb.label = label;
      else if (patch.label == null) delete limb.label;
    }
  }

  function applyShootPatch(shoot, patch, limbIds) {
    if (typeof patch.limb === 'string' && limbIds[patch.limb]) shoot.limb = patch.limb;
    if (isFiniteNumber(patch.t) && patch.t >= 0 && patch.t <= 1) shoot.t = patch.t;
    if (isFiniteNumber(patch.angle)) shoot.angle = patch.angle;
    if (isFiniteNumber(patch.length) && patch.length > 0) shoot.length = patch.length;
    if (typeof patch.course === 'string' && patch.course) shoot.course = patch.course;
    if (Object.prototype.hasOwnProperty.call(patch, 'label')) {
      var label = readLabel(patch.label);
      if (label) shoot.label = label;
      else if (patch.label == null) delete shoot.label;
    }
  }

  function usableNewShoot(patch, limbIds, shootIds) {
    if (typeof patch.id !== 'string' || !patch.id || shootIds[patch.id]) return null;
    if (typeof patch.limb !== 'string' || !limbIds[patch.limb]) return null;
    if (!isFiniteNumber(patch.t) || patch.t < 0 || patch.t > 1) return null;
    if (!isFiniteNumber(patch.angle)) return null;
    if (!isFiniteNumber(patch.length) || patch.length <= 0) return null;
    if (typeof patch.course !== 'string' || !patch.course) return null;
    var shoot = {
      id: patch.id,
      limb: patch.limb,
      t: patch.t,
      angle: patch.angle,
      length: patch.length,
      course: patch.course
    };
    var label = readLabel(patch.label);
    if (label) shoot.label = label;
    return shoot;
  }

  function limbIdSet(limbs) {
    var ids = Object.create(null);
    for (var i = 0; i < limbs.length; i++) {
      if (limbs[i] && typeof limbs[i].id === 'string' && limbs[i].id) ids[limbs[i].id] = true;
    }
    return ids;
  }

  function shootIdSet(shoots) {
    var ids = Object.create(null);
    for (var i = 0; i < shoots.length; i++) {
      if (shoots[i] && typeof shoots[i].id === 'string' && shoots[i].id) ids[shoots[i].id] = true;
    }
    return ids;
  }

  function reorderShoots(shoots, order) {
    if (!Array.isArray(order) || !order.length) return shoots;
    var byId = Object.create(null);
    shoots.forEach(function (shoot) {
      if (shoot && shoot.id) byId[shoot.id] = shoot;
    });
    var next = [];
    var seen = Object.create(null);
    order.forEach(function (id) {
      if (typeof id !== 'string' || !byId[id] || seen[id]) return;
      seen[id] = true;
      next.push(byId[id]);
    });
    shoots.forEach(function (shoot) {
      if (!shoot || !shoot.id || seen[shoot.id]) return;
      next.push(shoot);
    });
    return next;
  }

  /**
   * Apply a sparse university override onto a clone of `base`.
   * `base` is left unchanged. A missing or malformed override returns the clone.
   * `remove: true` or `hidden: true` drops that shoot from the result.
   */
  function applyShapeOverride(base, override) {
    var shape = cloneShape(base);
    if (!isObject(override)) return shape;

    var limbPatches = patchList(override.limbs);
    for (var i = 0; i < limbPatches.length; i++) {
      var limbPatch = limbPatches[i];
      if (typeof limbPatch.id !== 'string' || !limbPatch.id) continue;
      var limb = limbById(shape.limbs, limbPatch.id);
      if (!limb) continue;
      applyLimbPatch(limb, limbPatch);
    }

    var limbIds = limbIdSet(shape.limbs);
    var shootPatches = patchList(override.shoots);
    var drop = Object.create(null);
    var additions = [];
    for (var s = 0; s < shootPatches.length; s++) {
      var shootPatch = shootPatches[s];
      var index = shootIndex(shape.shoots, shootPatch);
      if (index === -1 && typeof shootPatch.id === 'string' && shootPatch.id) {
        index = shootIndex(shape.shoots, { course: shootPatch.id });
      }
      if (shootPatch.remove === true || shootPatch.hidden === true) {
        if (index !== -1) drop[shape.shoots[index].id] = true;
        continue;
      }
      if (index !== -1) {
        applyShootPatch(shape.shoots[index], shootPatch, limbIds);
        continue;
      }
      var added = usableNewShoot(shootPatch, limbIds, shootIdSet(shape.shoots.concat(additions)));
      if (added) additions.push(added);
    }

    var extra = Array.isArray(override.addShoots) ? override.addShoots : [];
    for (var a = 0; a < extra.length; a++) {
      if (!isObject(extra[a])) continue;
      var extraShoot = usableNewShoot(extra[a], limbIds, shootIdSet(shape.shoots.concat(additions)));
      if (extraShoot) additions.push(extraShoot);
    }

    shape.shoots = shape.shoots.filter(function (shoot) {
      return shoot && !drop[shoot.id];
    }).concat(additions);
    shape.shoots = reorderShoots(shape.shoots, override.shootOrder);
    return shape;
  }

  function changedFields(baseRow, editedRow, fields) {
    var patch = {};
    var changed = false;
    for (var i = 0; i < fields.length; i++) {
      var key = fields[i];
      if (key === 'label') {
        var baseLabel = readLabel(baseRow.label);
        var editedLabel = readLabel(editedRow.label);
        if (!labelsEqual(baseLabel, editedLabel)) {
          patch.label = editedLabel;
          changed = true;
        }
        continue;
      }
      if (baseRow[key] !== editedRow[key]) {
        patch[key] = editedRow[key];
        changed = true;
      }
    }
    return changed ? patch : null;
  }

  /**
   * Sparse diff from `base` to `edited`, keyed by limb id and shoot id.
   * Shoots present only in `edited` are listed under addShoots.
   * Shoots missing from `edited` become `{ remove: true }`.
   */
  function diffShapeOverride(base, edited) {
    var diff = { version: 1 };
    if (!isObject(base) || !isObject(edited)) return diff;

    var baseLimbs = Array.isArray(base.limbs) ? base.limbs : [];
    var editedLimbs = Array.isArray(edited.limbs) ? edited.limbs : [];
    var limbDiff = {};
    for (var i = 0; i < editedLimbs.length; i++) {
      var editedLimb = editedLimbs[i];
      if (!editedLimb || typeof editedLimb.id !== 'string') continue;
      var baseLimb = limbById(baseLimbs, editedLimb.id);
      if (!baseLimb) continue;
      var limbPatch = changedFields(baseLimb, editedLimb, LIMB_FIELDS);
      if (limbPatch) limbDiff[editedLimb.id] = limbPatch;
    }
    if (Object.keys(limbDiff).length) diff.limbs = limbDiff;

    var baseShoots = Array.isArray(base.shoots) ? base.shoots : [];
    var editedShoots = Array.isArray(edited.shoots) ? edited.shoots : [];
    var editedById = Object.create(null);
    editedShoots.forEach(function (shoot) {
      if (shoot && typeof shoot.id === 'string' && shoot.id) editedById[shoot.id] = shoot;
    });
    var shootDiff = {};
    var addShoots = [];
    baseShoots.forEach(function (baseShoot) {
      if (!baseShoot || typeof baseShoot.id !== 'string') return;
      var editedShoot = editedById[baseShoot.id];
      if (!editedShoot) {
        shootDiff[baseShoot.id] = { remove: true };
        return;
      }
      if (editedShoot.hidden === true) {
        shootDiff[baseShoot.id] = { hidden: true };
        return;
      }
      var shootPatch = changedFields(baseShoot, editedShoot, SHOOT_FIELDS);
      if (shootPatch) shootDiff[baseShoot.id] = shootPatch;
    });
    editedShoots.forEach(function (shoot) {
      if (!shoot || typeof shoot.id !== 'string' || !shoot.id) return;
      var found = false;
      for (var b = 0; b < baseShoots.length; b++) {
        if (baseShoots[b] && baseShoots[b].id === shoot.id) { found = true; break; }
      }
      if (found) return;
      addShoots.push({
        id: shoot.id,
        limb: shoot.limb,
        t: shoot.t,
        angle: shoot.angle,
        length: shoot.length,
        course: shoot.course,
        label: readLabel(shoot.label) || undefined
      });
      if (!addShoots[addShoots.length - 1].label) delete addShoots[addShoots.length - 1].label;
    });
    if (Object.keys(shootDiff).length) diff.shoots = shootDiff;
    if (addShoots.length) diff.addShoots = addShoots;

    var baseOrder = baseShoots.map(function (shoot) { return shoot && shoot.id; }).filter(Boolean);
    var editedOrder = editedShoots.map(function (shoot) { return shoot && shoot.id; }).filter(Boolean);
    var sameOrder = baseOrder.length === editedOrder.length && baseOrder.every(function (id, index) {
      return id === editedOrder[index];
    });
    if (!sameOrder && editedOrder.length) diff.shootOrder = editedOrder;
    return diff;
  }

  var api = {
    universitySlug: universitySlug,
    applyShapeOverride: applyShapeOverride,
    diffShapeOverride: diffShapeOverride
  };
  root.GinkgoOverride = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
