/* Skill Tree — Global keyboard shortcuts.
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



/* ====================== keyboard ====================== */
function setupKeyboard() {
  document.addEventListener('keydown', e => {
    if (app.examOpen) {
      if (e.key === 'Escape' && app.mb && app.mb.classList.contains('open')) app.closeModal();
      return;
    }
    if (e.key === 'Escape') {
      if (app.cloneLayer && app.cloneLayer.querySelector('.clone-menu')) { app.closeCloneMenu(); return; }
      const openFlag = document.querySelector('.qflag-form:not([hidden])');
      if (app.mb.classList.contains('open')) app.closeModal();
      else if (app.settingsOpen && app.settingsOpen()) app.closeSettings();
      else if (app.ginkgoSearchOpen && app.ginkgoSearchOpen()) app.closeGinkgoSearch();
      else if (app.treeScopeOpen()) app.closeTreeScope();
      else if (app.ginkgoCourseOpen && app.ginkgoCourseOpen()) app.closeGinkgoCourse();
      else if (openFlag && window.SkillgroveTelemetry && window.SkillgroveTelemetry.dismissFlag) window.SkillgroveTelemetry.dismissFlag(openFlag);
      else if (openFlag) openFlag.hidden = true;
      else if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) window.ElytraTutor.close(true);
      else if (app.calcState.open) app.setCalcOpen(false, { restoreFocus: true });
      else if (app.quizOpen) app.leaveQuiz();
      else if (app.leaderboardOpen) app.closeLeaderboard(true);
      else if (app.panelOpen()) app.closePanel();
      return;
    }
    if (app.ginkgoSearchShortcut && app.ginkgoSearchShortcut(e)) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.target && (e.target.isContentEditable || (e.target.closest && e.target.closest('[contenteditable]')))) return;
    if (app.quiz && !app.quiz.result && !app.mb.classList.contains('open') && !(app.settingsOpen && app.settingsOpen())) {
      const it = app.quiz.items[app.quiz.i];
      if (it.q.type === 'mc' && !it.done && /^[1-4a-dA-D]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = '1234'.includes(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase()); if (i < it.opts.length) app.answerMC(i) }
    }
  });
}

app.setupKeyboard = setupKeyboard;
});
