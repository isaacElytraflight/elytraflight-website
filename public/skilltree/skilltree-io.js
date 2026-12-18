/* Skill Tree — Progress export, import, and reset.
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


/* ====================== export / import / reset ====================== */
function exportProgress() {
  const out = {
    version: 1, app: 'skillgrove', exportedAt: new Date().toISOString(),
    skills: app.progress.skills,
    todo: Array.isArray(app.progress.todo) ? app.progress.todo : [],
    scope: app.progress.scope || { v: 2, all: true },
    exams: app.examsNow(),
    timing: { practice: app.timing.practice, challenge: app.timing.challenge }
  };
  if (app.knownOutsidePrereqs(app.progress.outsidePrereqs)) out.outsidePrereqs = app.progress.outsidePrereqs;
  if (app.knownNightMode(app.progress.nightMode)) out.nightMode = app.progress.nightMode;
  if (app.knownSavedUniversity()) out.university = app.knownSavedUniversity();
  if (app.knownMusicOn(app.progress.musicOn) != null) out.musicOn = app.progress.musicOn;
  if (app.knownGroupCourses(app.progress.groupCourses) != null) out.groupCourses = app.progress.groupCourses;
  if (app.knownPlayableOnly(app.progress.playableOnly) != null) out.playableOnly = app.progress.playableOnly;
  if (app.knownMusicVolume(app.progress.musicVolume) != null) out.musicVolume = app.knownMusicVolume(app.progress.musicVolume);
  if (app.progress.savedPlan) out.savedPlan = app.progress.savedPlan;
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = app.el('a', { href: URL.createObjectURL(blob), download: `skill-tree-progress-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 500);
  app.toast('Progress exported.');
}

function importFile(file) {
  const r = new FileReader();
  r.onerror = () => app.toast('Could not read that file.');
  r.onload = () => {
    let raw; try { raw = JSON.parse(r.result) } catch (e) { app.openModal({ title: 'Import failed', body: app.el('p', { id: 'impErr', text: "That file isn't valid JSON." }), actions: [{ label: 'OK' }] }); return }
    const normalized = app.normalizeProgress(raw);
    if (!normalized) { app.openModal({ title: 'Import failed', body: app.el('p', { id: 'impErr', text: "That doesn't look like a progress file from Elytraflight's Skill Tree (expected version 1 with a \"skills\" object)." }), actions: [{ label: 'OK' }] }); return }
    const p = app.applyRetirement(normalized).progress;
    if (!Array.isArray(p.todo)) p.todo = Array.isArray(normalized.todo) ? normalized.todo : [];
    if (raw.savedAt == null && raw.exportedAt) {
      const t = Date.parse(raw.exportedAt);
      if (Number.isFinite(t)) p.savedAt = t;
    }
    const ids = Object.keys(p.skills), known = ids.filter(i => app.byId[i]), unknown = ids.length - known.length;
    const impT = (raw.timing && typeof raw.timing === 'object') ? app.Sim.normalizeTiming(raw.timing) : null;
    const nT = impT ? impT.practice.length + impT.challenge.length : 0;
    const body = app.el('div', {}, app.el('p', { text: `The file has progress for ${known.length} skill${known.length === 1 ? '' : 's'}` + (unknown ? ` (${unknown} unknown skill id${unknown > 1 ? 's' : ''} will be kept but not shown)` : '') + (nT ? ` and ${nT} quiz-timing sample${nT === 1 ? '' : 's'}` : '') + '.' }),
      app.el('p', {}, app.el('b', { text: 'Merge' }), ' keeps the higher tier and latest practice time for each skill. ', app.el('b', { text: 'Replace' }), " discards what's on this device."));
    app.openModal({
      title: 'Import progress', body, actions: [{ label: 'Cancel' },
      { label: 'Replace', kind: 'danger', id: 'impReplace', onClick: () => {
        app.progress = p;
        if (!Array.isArray(app.progress.todo)) app.progress.todo = [];
        if (app.progress.scope && window.SkillgroveMigrate) {
          const norm = window.SkillgroveMigrate.normalizeScope(app.progress.scope);
          if (norm) { app.progress.scope = norm; app.applyScopeValue(norm); }
        }
        if (impT) { app.timing.practice = impT.practice; app.timing.challenge = impT.challenge; app.saveTiming() }
        afterImport('Progress replaced.');
      } },
      {
        label: 'Merge', kind: 'primary', id: 'impMerge', onClick: () => {
          const merged = window.SkillgroveMigrate.mergeProgress(app.progress, p);
          app.progress.skills = merged.skills;
          if (Array.isArray(merged.todo)) app.progress.todo = merged.todo;
          if (Array.isArray(merged.exams)) app.progress.exams = merged.exams;
          else delete app.progress.exams;
          if (merged.savedPlan) app.progress.savedPlan = merged.savedPlan;
          else delete app.progress.savedPlan;
          if (merged.outsidePrereqs) app.progress.outsidePrereqs = merged.outsidePrereqs;
          else delete app.progress.outsidePrereqs;
          if (merged.nightMode) app.progress.nightMode = merged.nightMode;
          else delete app.progress.nightMode;
          if (merged.university) app.progress.university = merged.university;
          else delete app.progress.university;
          if (merged.musicOn === true || merged.musicOn === false) app.progress.musicOn = merged.musicOn;
          else delete app.progress.musicOn;
          if (merged.groupCourses === true || merged.groupCourses === false) app.progress.groupCourses = merged.groupCourses;
          else delete app.progress.groupCourses;
          if (merged.playableOnly === true || merged.playableOnly === false) app.progress.playableOnly = merged.playableOnly;
          else delete app.progress.playableOnly;
          if (typeof merged.musicVolume === 'number') app.progress.musicVolume = merged.musicVolume;
          else delete app.progress.musicVolume;
          if (merged.scope) {
            app.progress.scope = merged.scope;
            app.applyScopeValue(merged.scope);
          }
          if (impT) { app.timing.practice = app.Sim.mergeSamples(app.timing.practice, impT.practice); app.timing.challenge = app.Sim.mergeSamples(app.timing.challenge, impT.challenge); app.saveTiming() }
          afterImport('Progress merged.');
        }
      }]
    });
  };
  r.readAsText(file);
}

function afterImport(msg) {
  app.saveProgress();
  app.applyPlayablePref();
  app.syncPlayableControl();
  app.syncNightControl();
  app.syncMusicControls();
  app.applyMusicTransport(false);
  const outside = app.knownOutsidePrereqs(app.progress.outsidePrereqs);
  if (outside) app.writeOutsideMirror(outside);
  else if (app.storageOK) {
    try { localStorage.removeItem(app.OUTSIDE_KEY); } catch (e) { }
  }
  if (app.maybeMigrateVersions()) app.savePlanScope();
  if (app.progress.scope) {
    try { localStorage.setItem(app.PLAN_SCOPE_KEY, JSON.stringify(app.scopePayloadFromSelection())); } catch (e) { }
    app.writeFocusUrl();
  }
  if (app.world) { app.computeLayouts(); app.updateBlobsDOM(); app.legendBuild(); app.applySavedLayout(false); }
  app.rebuildGridIfReady();
  app.refreshAll();
  app.syncFocusPrompt();
  // The import button's click is still bubbling. Opening the checklist in this
  // turn lets the outside-click listener close it again, which hides the prompt.
  if (app.selectedBoxes.size === 0) {
    setTimeout(() => {
      if (app.selectedBoxes.size !== 0) return;
      app.scopePanelOpen = true;
      app.syncScopePicker();
    }, 0);
  }
  if (app.selected) app.renderPanel();
  app.toast(msg);
}

function resetProgress() {
  app.openModal({
    title: 'Reset all progress?', body: app.el('p', { text: 'This erases every tier and any exam dates on this device. Tip: Export first if you might want them back.' }),
    actions: [{ label: 'Cancel' }, { label: 'Export first', onClick: exportProgress }, { label: 'Reset everything', kind: 'danger', id: 'confirmReset', onClick: () => {
      const scope = app.progress.scope;
      const outsidePrereqs = app.knownOutsidePrereqs(app.progress.outsidePrereqs);
      const nightMode = app.knownNightMode(app.progress.nightMode);
      const university = app.knownSavedUniversity();
      const musicOn = app.knownMusicOn(app.progress.musicOn);
      const musicVol = app.knownMusicVolume(app.progress.musicVolume);
      const groupCourses = app.knownGroupCourses(app.progress.groupCourses);
      const playableOnly = app.knownPlayableOnly(app.progress.playableOnly);
      app.progress = { version: 1, skills: {}, todo: [] };
      if (scope) app.progress.scope = scope;
      if (outsidePrereqs) app.progress.outsidePrereqs = outsidePrereqs;
      if (nightMode) app.progress.nightMode = nightMode;
      if (university) app.progress.university = university;
      if (musicOn != null) app.progress.musicOn = musicOn;
      if (musicVol != null) app.progress.musicVolume = musicVol;
      if (groupCourses != null) app.progress.groupCourses = groupCourses;
      if (playableOnly != null) app.progress.playableOnly = playableOnly;
      app.applyPlayablePref();
      app.syncPlayableControl();
      app.saveProgress(); app.legendBuild(); app.rebuildGridIfReady(); app.refreshAll(); if (app.selected) app.renderPanel(); app.toast('Progress reset.');
    } }]
  });
}

app.exportProgress = exportProgress;
app.importFile = importFile;
app.resetProgress = resetProgress;
});
