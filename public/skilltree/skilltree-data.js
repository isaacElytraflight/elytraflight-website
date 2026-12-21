/* Skill Tree — Catalog fetchers and the mutable graph caches (DATA, banks, explainers).
   Shares live state through the non-enumerable globalThis.SkillgroveApp object.
   Other modules reach its bindings through the factory parameter. */
(function (root, factory) {
  if (!Object.prototype.hasOwnProperty.call(root, 'SkillgroveApp')) {
    Object.defineProperty(root, 'SkillgroveApp', {
      value: Object.create(null),
      writable: true,
      configurable: true
    });
  }
  factory(root.SkillgroveApp);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (app) {
  'use strict';


/* ====================== data loading ====================== */
let DATA = null;       // loaded from skills.*.json
let COLLECTIONS = null; // loaded from collections.*.json
let bankCache = {};    // skill_id -> loaded bank questions
let bankMeta = {};     // skill_id -> {file, hash, questionCount, rounds}
let explainerCache = {};  // skill_id -> loaded explainer
let explainerMeta = {};   // skill_id -> {file, hash, sectionCount}
let boxById = {};      // box_id -> box object
let skillToBoxes = {}; // skill_id -> [box_ids] (all boxes containing this skill)
let skillToBoxSet = {}; // skill_id -> Set of box_ids, for O(1) membership
let parentOfBox = {};  // box_id -> parent box_id
let descendantSkillsCache = {}; // box_id -> skill ids under that box
let dataReady = false;
let loadError = null;
const EMPTY_BOX_SET = new Set();

async function fetchJson(url, label) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((label || url) + ': ' + res.status);
  return res.json();
}

/** Use the head prefetch when it is present; otherwise fetch the catalog now. */
async function readCatalog() {
  const boot = typeof window !== 'undefined' ? window.__skillgroveBoot : null;
  if (boot && boot.catalog) {
    try {
      return await boot.catalog;
    } catch (e) {
      boot.catalog = null;
    }
  }
  const manifest = await fetchJson(app.BASE_URL + 'manifest.json', 'manifest.json');
  const skills = await fetchJson(app.BASE_URL + manifest.skills.file, manifest.skills.file);
  let collections = null;
  if (manifest.collections) {
    const cRes = await fetch(app.BASE_URL + manifest.collections.file);
    if (cRes.ok) collections = await cRes.json();
  }
  return { manifest: manifest, skills: skills, collections: collections };
}

async function loadManifest() {
  try {
    const packed = await readCatalog();
    const manifest = packed.manifest;
    DATA = packed.skills;
    if (packed.collections) {
      COLLECTIONS = packed.collections;
      initCollections();
    }

    bankMeta = DATA.banks || {};
    explainerMeta = DATA.explainers || {};
    app.installPracticeIndex(manifest.practiceExams || {});
    dataReady = true;
    return true;
  } catch (e) {
    loadError = e.message || String(e);
    console.error("Elytraflight's Skill Tree load error:", e);
    return false;
  }
}

function initCollections() {
  if (!COLLECTIONS || !COLLECTIONS.boxes) return;
  boxById = {};
  skillToBoxes = {};
  skillToBoxSet = {};
  parentOfBox = {};
  descendantSkillsCache = {};
  
  for (const box of COLLECTIONS.boxes) {
    boxById[box.id] = box;
    for (const sid of (box.skills || [])) {
      if (!skillToBoxes[sid]) skillToBoxes[sid] = [];
      skillToBoxes[sid].push(box.id);
      if (!skillToBoxSet[sid]) skillToBoxSet[sid] = new Set();
      skillToBoxSet[sid].add(box.id);
    }
    for (const cid of (box.children || [])) parentOfBox[cid] = box.id;
  }
  if (typeof app.invalidateGridCaches === 'function') app.invalidateGridCaches();
  if (typeof app.invalidateSearchIndex === 'function') app.invalidateSearchIndex();
}

function getSkillBox(skillId) {
  const boxIds = skillToBoxes[skillId];
  if (!boxIds || boxIds.length === 0) return null;
  return boxById[boxIds[0]];
}

/** True when `skillId` is listed on `boxId` itself. */
function skillListedOnBox(skillId, boxId) {
  const set = skillToBoxSet[skillId];
  return !!(set && set.has(boxId));
}

/** Drop the cached descendant skill lists after the catalog is rebuilt. */
function invalidateDescendantSkills() {
  descendantSkillsCache = {};
}

/**
 * Skill ids under `boxId`, including nested chapters. The list is cached
 * until `invalidateDescendantSkills` runs. A missing box or catalog
 * returns an empty list.
 */
function cachedDescendantSkills(boxId) {
  if (descendantSkillsCache[boxId]) return descendantSkillsCache[boxId];
  const box = boxById[boxId];
  if (!box) return [];
  if (!app.byId) return [];
  const seen = new Set();
  const out = [];
  const walk = (id) => {
    const node = boxById[id];
    if (!node) return;
    const skills = node.skills || [];
    for (let i = 0; i < skills.length; i++) {
      const sid = skills[i];
      if (!app.byId || !app.byId[sid] || seen.has(sid)) continue;
      seen.add(sid);
      out.push(sid);
    }
    const children = node.children || [];
    for (let c = 0; c < children.length; c++) walk(children[c]);
  };
  walk(boxId);
  descendantSkillsCache[boxId] = out;
  return out;
}

function getSkillColorIndex(skillId) {
  const chapters = app.chaptersFor(skillId, null);
  let box = null;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i] && chapters[i].color_index != null) {
      box = chapters[i];
      break;
    }
  }
  if (!box) box = getSkillBox(skillId);
  if (box && box.color_index != null) return box.color_index;
  const s = app.byId[skillId];
  return (s && s.chapter) || 1;
}

async function fetchBank(skillId) {
  if (bankCache[skillId]) return bankCache[skillId];
  const meta = bankMeta[skillId];
  if (!meta) return null;
  
  try {
    const res = await fetch(app.BASE_URL + meta.file);
    if (!res.ok) throw new Error(`${meta.file}: ${res.status}`);
    const data = await res.json();
    bankCache[skillId] = data.questions || [];
    return bankCache[skillId];
  } catch (e) {
    console.error(`Failed to load bank ${skillId}:`, e);
    throw e;
  }
}

async function fetchExplainer(skillId) {
  if (explainerCache[skillId]) return explainerCache[skillId];
  const meta = explainerMeta[skillId];
  if (!meta) return null;
  
  try {
    const res = await fetch(app.BASE_URL + meta.file);
    if (!res.ok) throw new Error(`${meta.file}: ${res.status}`);
    const data = await res.json();
    explainerCache[skillId] = data;
    return data;
  } catch (e) {
    console.error(`Failed to load explainer ${skillId}:`, e);
    throw e;
  }
}

Object.defineProperty(app, "COLLECTIONS", {
    get: function () { return COLLECTIONS; },
    set: function (v) { COLLECTIONS = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "DATA", {
    get: function () { return DATA; },
    set: function (v) { DATA = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "bankCache", {
    get: function () { return bankCache; },
    set: function (v) { bankCache = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "bankMeta", {
    get: function () { return bankMeta; },
    set: function (v) { bankMeta = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "boxById", {
    get: function () { return boxById; },
    set: function (v) { boxById = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "dataReady", {
    get: function () { return dataReady; },
    set: function (v) { dataReady = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "explainerCache", {
    get: function () { return explainerCache; },
    set: function (v) { explainerCache = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "explainerMeta", {
    get: function () { return explainerMeta; },
    set: function (v) { explainerMeta = v; },
    enumerable: true,
    configurable: true
  });
app.cachedDescendantSkills = cachedDescendantSkills;
app.invalidateDescendantSkills = invalidateDescendantSkills;
app.fetchBank = fetchBank;
app.fetchExplainer = fetchExplainer;
app.getSkillBox = getSkillBox;
app.getSkillColorIndex = getSkillColorIndex;
app.skillListedOnBox = skillListedOnBox;
Object.defineProperty(app, "skillToBoxSet", {
    get: function () { return skillToBoxSet; },
    set: function (v) { skillToBoxSet = v; },
    enumerable: true,
    configurable: true
  });
app.EMPTY_BOX_SET = EMPTY_BOX_SET;
Object.defineProperty(app, "loadError", {
    get: function () { return loadError; },
    set: function (v) { loadError = v; },
    enumerable: true,
    configurable: true
  });
app.loadManifest = loadManifest;
Object.defineProperty(app, "parentOfBox", {
    get: function () { return parentOfBox; },
    set: function (v) { parentOfBox = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "skillToBoxes", {
    get: function () { return skillToBoxes; },
    set: function (v) { skillToBoxes = v; },
    enumerable: true,
    configurable: true
  });
});
