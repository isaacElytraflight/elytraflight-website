/* Skill Tree — Progress load, save, and normalization, plus the early profile-route lets that live beside storage.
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


/* ====================== storage ====================== */
let storageOK = true, memStore = null, progress = { version: 1, skills: {} };
let storedProgressAtLoad = false;
let leaderboardRows = null, leaderboardReady = false, leaderboardOpen = false, profileLoadGen = 0, profileRouteGen = 0, profileRouteInflight = 0, latestProfileRoute = null;

function probeStorage() { try { const k = 'skilltree.__probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true } catch (e) { return false } }

function normalizeSkill(o) {
  if (!o || typeof o !== 'object') return null;
  let t = Number(o.tier); if (!Number.isFinite(t)) return null; t = Math.max(0, Math.min(4, Math.round(t)));
  let lp = (o.lastPracticed == null) ? null : Number(o.lastPracticed); if (lp != null && !Number.isFinite(lp)) lp = null;
  const hist = Array.isArray(o.history) ? o.history.filter(h => h && typeof h === 'object' && Number.isFinite(Number(h.t))).slice(-60) : [];
  return { tier: t, lastPracticed: lp, history: hist };
}

function normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.skills || typeof raw.skills !== 'object' || Array.isArray(raw.skills)) return null;
  const out = { version: 1, skills: {} };
  for (const id of Object.keys(raw.skills)) { const n = normalizeSkill(raw.skills[id]); if (n) out.skills[id] = n; }
  if (Array.isArray(raw.todo)) out.todo = raw.todo;
  if (raw.scope != null) out.scope = raw.scope;
  if (raw.exams != null) out.exams = raw.exams;
  if (raw.outsidePrereqs === 'ignore' || raw.outsidePrereqs === 'level2' || raw.outsidePrereqs === 'master') out.outsidePrereqs = raw.outsidePrereqs;
  if (raw.nightMode === 'auto' || raw.nightMode === 'light' || raw.nightMode === 'dark') out.nightMode = raw.nightMode;
  if (window.SkillgroveMigrate && window.SkillgroveMigrate.knownUniversity) {
    const university = window.SkillgroveMigrate.knownUniversity(raw.university);
    if (university) out.university = university;
  } else if (typeof raw.university === 'string' && raw.university) {
    /* migrate.js may still be off the anonymous tree-ready path. Keep the
       stored school so a later save cannot drop it before migration reloads. */
    out.university = raw.university;
  }
  if (raw.musicOn === true || raw.musicOn === false) out.musicOn = raw.musicOn;
  if (raw.groupCourses === true || raw.groupCourses === false) out.groupCourses = raw.groupCourses;
  if (raw.playableOnly === true || raw.playableOnly === false) out.playableOnly = raw.playableOnly;
  if (app.knownMusicVolume(raw.musicVolume) != null) out.musicVolume = app.knownMusicVolume(raw.musicVolume);
  if (raw.savedPlan != null && window.SkillgroveMigrate && window.SkillgroveMigrate.normalizeSavedPlan) {
    const plan = window.SkillgroveMigrate.normalizeSavedPlan(raw.savedPlan);
    if (plan) out.savedPlan = plan;
  } else if (raw.savedPlan != null && typeof raw.savedPlan === 'object') {
    out.savedPlan = raw.savedPlan;
  }
  if (raw.savedAt != null && Number.isFinite(Number(raw.savedAt))) out.savedAt = Number(raw.savedAt);
  if (window.PlacementNav) {
    const best = window.PlacementNav.normalizeBest(raw.bestAttempts);
    if (best) out.bestAttempts = best;
    const place = window.PlacementNav.normalizePlacement(raw.placement);
    if (place) out.placement = place;
  }
  return out;
}

let knownSkillIdCache = null;
let knownSkillSource = null;
function knownSkillIds() {
  if (!Array.isArray(app.skills) || !app.skills.length) return null;
  if (knownSkillIdCache && knownSkillSource === app.skills) return knownSkillIdCache;
  knownSkillSource = app.skills;
  knownSkillIdCache = app.skills.map(s => s.id);
  return knownSkillIdCache;
}

function applyRetirement(p) {
  if (!p || !window.SkillgroveMigrate) return { progress: p, changed: false };
  return window.SkillgroveMigrate.migrateRetiredProgress(p, (app.DATA && app.DATA.retired) || {}, knownSkillIds());
}

function loadProgress() {
  storageOK = probeStorage();
  if (!storageOK) { showWarn('Browser storage is unavailable here, so progress will be lost when you close this tab. Use Export on your profile to save a backup file.'); return }
  let raw = null;
  try { raw = localStorage.getItem(app.KEY) } catch (e) { storageOK = false }
  if (!raw) return;
  storedProgressAtLoad = true;
  try {
    const p = normalizeProgress(JSON.parse(raw));
    if (p) {
      const mig = applyRetirement(p);
      progress = mig.progress;
      if (mig.changed) saveProgress();
      return;
    }
  } catch (e) { }
  try { localStorage.setItem(app.KEY + '.backup-' + Date.now(), raw) } catch (e) { }
  setTimeout(() => app.toast('Saved progress could not be read; a backup copy was kept and you start fresh.'), 300);
}

function saveProgress() {
  progress.savedAt = Date.now();
  app.refreshProfileStats();
  if (storageOK) {
    try { localStorage.setItem(app.KEY, JSON.stringify(progress)); flashSaved(); return true } catch (e) { storageOK = false; showWarn('Could not save to browser storage. Progress is kept in memory only — open your profile and Export a backup now.') }
  }
  memStore = JSON.stringify(progress);
  return false;
}

function showWarn(msg) {
  const w = document.getElementById('warnbar');
  w.textContent = '⚠ ' + msg;
  w.style.display = 'block';
  if (app.panelOpen()) app.placePanel();
}
function flashSaved() { const s = document.getElementById('saveInd'); s.classList.add('on'); clearTimeout(flashSaved.t); flashSaved.t = setTimeout(() => s.classList.remove('on'), 1600) }
const sk = id => progress.skills[id] || (progress.skills[id] = { tier: 0, lastPracticed: null, history: [] });
const tierOf = id => progress.skills[id] ? progress.skills[id].tier : 0;
const lastOf = id => progress.skills[id] ? progress.skills[id].lastPracticed : null;

app.applyRetirement = applyRetirement;
app.lastOf = lastOf;
Object.defineProperty(app, "latestProfileRoute", {
    get: function () { return latestProfileRoute; },
    set: function (v) { latestProfileRoute = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "leaderboardOpen", {
    get: function () { return leaderboardOpen; },
    set: function (v) { leaderboardOpen = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "leaderboardReady", {
    get: function () { return leaderboardReady; },
    set: function (v) { leaderboardReady = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "leaderboardRows", {
    get: function () { return leaderboardRows; },
    set: function (v) { leaderboardRows = v; },
    enumerable: true,
    configurable: true
  });
app.loadProgress = loadProgress;
app.normalizeProgress = normalizeProgress;
Object.defineProperty(app, "profileLoadGen", {
    get: function () { return profileLoadGen; },
    set: function (v) { profileLoadGen = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "profileRouteGen", {
    get: function () { return profileRouteGen; },
    set: function (v) { profileRouteGen = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "profileRouteInflight", {
    get: function () { return profileRouteInflight; },
    set: function (v) { profileRouteInflight = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "progress", {
    get: function () { return progress; },
    set: function (v) { progress = v; },
    enumerable: true,
    configurable: true
  });
app.saveProgress = saveProgress;
app.sk = sk;
Object.defineProperty(app, "storageOK", {
    get: function () { return storageOK; },
    set: function (v) { storageOK = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "storedProgressAtLoad", {
    get: function () { return storedProgressAtLoad; },
    set: function (v) { storedProgressAtLoad = v; },
    enumerable: true,
    configurable: true
  });
app.tierOf = tierOf;
});
