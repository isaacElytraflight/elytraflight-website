/* Skill Tree — Quiz session, grading, placement, and quiz sounds. Calculator state lets are declared here and live-exported.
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


/* ====================== quiz (with lazy bank loading) ====================== */
let quizEl;
let quiz = null;
let quizToolKey = '';
let bankLoading = false;

/* Session-only calculator state. It is not a bank field and it is not saved. */
const CALC_COLORS = ['#6c5ce7', '#ff7a59', '#1fb26b', '#22b8e6', '#e5484d', '#f5a524'];
const calcState = {
  open: false,
  rows: [''],
  rowColors: [0],
  exprs: [''],
  view: null,
  viewPinned: false,
  fitKey: null
};
function resetQuizCalculator() {
  calcState.rows = [''];
  calcState.rowColors = [0];
  calcState.exprs = [''];
  calcState.view = null;
  calcState.viewPinned = false;
  calcState.fitKey = null;
  if (app.$('calcRows')) app.renderCalcRows();
  if (app.$('calcExprs')) app.renderCalcExprs();
  if (calcState.open) app.drawCalc();
}
let calcFields = [];
let calcFnFields = [];
let calcResize = null;
const CALC_WIDTH_KEY = 'skilltree.calcWidth.v1';
const CALC_EXPR_MAX = 12;

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a }
const POSITIONAL = /(all|none|both|neither) of the (above|these|options)|none of these|all of these/i;

function prepareQ(q) {
  const p = { q, chosen: null, text: '', correct: null, done: false, picks: [] };
  if (q.type === 'mc' || q.type === 'multi') {
    let perm = q.options.map((_, i) => i);
    if (!q.options.some(o => POSITIONAL.test(o))) perm = shuffle(perm);
    p.perm = perm; p.opts = perm.map(i => q.options[i]);
    if (q.type === 'mc') p.ci = perm.indexOf(q.correct_index);
  } else if (q.type === 'order') {
    const perm = shuffle(q.steps.map((_, i) => i));
    if (perm.length > 1 && perm.every((orig, i) => orig === i)) [perm[0], perm[1]] = [perm[1], perm[0]];
    p.perm = perm;
  } else if (q.type === 'error' && q.reasons && q.reasons.length) {
    p.reasonPerm = shuffle(q.reasons.map((_, i) => i));
    p.reason = null;
  } else if (q.type === 'code') {
    p.text = q.starter_code == null ? '' : String(q.starter_code);
    p.codeRun = null;
    p.codeRunSource = '';
  }
  return p;
}

async function doStartQuiz(id, round, mode) {
  if (bankLoading) return;
  // Claim the start before the runtime download so a second click cannot
  // pass the same guard and fetch the bank twice.
  bankLoading = true;
  try {
    if (typeof app.ensureQuizRuntime === 'function') await app.ensureQuizRuntime();
  } catch (e) {
    bankLoading = false;
    throw e;
  }
  const epoch = app.quizEpoch;
  if (mode === 'practice' || mode === 'challenge') {
    stopQuizSounds();
    primeQuizSound();
  }

  const meta = app.bankMeta[id];
  if (!meta) {
    bankLoading = false;
    app.toast('No question bank for this skill.');
    return;
  }
  
  if (!app.bankCache[id]) {
    app.renderPanel();
    const btn = app.$('startBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading questions…'; }
    
    try {
      await app.fetchBank(id);
    } catch (e) {
      bankLoading = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Retry loading'; }
      if (epoch !== app.quizEpoch) return;
      app.openModal({
        title: 'Failed to load questions',
        body: app.el('p', { text: `Could not load the question bank for this skill: ${e.message || e}. Check your network connection and try again.` }),
        actions: [{ label: 'OK' }]
      });
      return;
    }
  }
  bankLoading = false;
  
  if (epoch !== app.quizEpoch) return;
  const qs = app.bankCache[id].filter(q => q.round === round);
  if (!qs.length) { app.toast('No questions for this round.'); return; }
  startQuiz(id, round, mode, qs);
}

const DIAG_DOWN = 'I think I need to check my fundamental skills first before this';
const DIAG_PARALLEL = 'I feel good about the fundamentals but I want to learn more about this problem before moving on';
const DIAG_UP = "I feel confident about this problem, let's move forward";
const DIAG_DONE = "I'm done";
let diagBusy = false;
// Choice guide visibility. Not saved. A new question, the summary, and closing
// the quiz start it closed. Re-rendering the same question keeps it.
let diagInfoOpen = false;

function applyDiagInfo(open) {
  diagInfoOpen = !!open;
  const btn = document.getElementById('diagInfoToggle');
  const panel = document.getElementById('diagInfoPanel');
  if (!btn || !panel) return;
  btn.setAttribute('aria-expanded', diagInfoOpen ? 'true' : 'false');
  panel.hidden = !diagInfoOpen;
}

function toggleDiagInfo() {
  // A new question's bank loads while the previous button is still on screen.
  // Ignore clicks until that load finishes, or the next question can open the guide.
  if (diagBusy) return;
  applyDiagInfo(!diagInfoOpen);
}

function resetDiagInfo() {
  applyDiagInfo(false);
}

function sectionKey(id) {
  const chs = (app.skillToBoxes[id] || []).map(bid => app.boxById[bid]).filter(b => b && b.kind === 'chapter').map(b => b.id).sort();
  if (chs.length) return chs.join('\0');
  const s = app.byId[id];
  if (s && s.chapter != null) return 'chapter:' + s.chapter;
  return '';
}

function placementOpts() {
  const ids = app.skills.map(s => s.id);
  const prereqs = {};
  ids.forEach(id => { prereqs[id] = (app.byId[id].prereqs || []).slice(); });
  const sections = {};
  ids.forEach(id => { sections[id] = sectionKey(id); });
  const place = app.progress.placement || { visited: [] };
  return {
    ids: ids,
    prereqs: prereqs,
    depth: window.PlacementNav.depths(ids, prereqs),
    sections: sections,
    playable: app.isPlayable,
    tier: app.tierOf,
    visited: place.visited || [],
    name: id => app.byId[id] ? app.byId[id].name : id
  };
}

function syncPlaceButton() {
  const b = app.$('btnPlace');
  if (!b) return;
  const p = app.progress.placement;
  if (p && p.done) b.textContent = 'Placement summary';
  else if (p && (p.paused || p.current)) b.textContent = 'Continue placement';
  else b.textContent = 'Find my current skill level';
}

function showPlacementSummary() {
  resetDiagInfo();
  const place = app.progress.placement || {};
  quiz = { id: place.current, mode: 'diagnostic', items: [], i: 0, result: null, summary: true, t0: Date.now() };
  app.quizOpen = true;
  document.body.classList.add('quiz-open');
  if (quizEl) quizEl.classList.add('open');
  document.body.style.overflow = 'hidden';
  app.closeModal();
  if (app.panelOpen()) { app.panel.classList.remove('open'); app.panel.setAttribute('aria-hidden', 'true'); }
  try { renderQuiz(); }
  catch (e) { closeQuizUI(); throw e; }
}

async function openDiagnosticQuestion(id) {
  resetDiagInfo();
  const epoch = app.quizEpoch;
  const guide = document.getElementById('diagInfoToggle');
  if (guide) guide.disabled = true;
  if (!app.byId[id] || !window.PlacementNav) { showPlacementSummary(); return; }
  let bank;
  try { bank = await app.fetchBank(id); }
  catch (e) {
    if (epoch !== app.quizEpoch) return;
    app.toast('Could not load that question. You can come back later.');
    showPlacementSummary();
    return;
  }
  if (epoch !== app.quizEpoch) return;
  const qs = (bank || []).filter(q => q.round === 1);
  const place = app.progress.placement || { visited: [], current: null, paused: false, done: false };
  const visited = (place.visited || []).slice();
  if (!qs.length) {
    if (visited.indexOf(id) < 0) visited.push(id);
    const opts = placementOpts();
    opts.visited = visited;
    const next = window.PlacementNav.feed(id, opts);
    app.progress.placement = { current: next, visited: visited, paused: !next, done: !next };
    app.saveProgress();
    if (!next) { showPlacementSummary(); return; }
    return openDiagnosticQuestion(next);
  }
  app.progress.placement = { current: id, visited: visited, paused: false, done: false };
  app.saveProgress();
  syncPlaceButton();
  // Clear again after the bank load. A click during the wait must not stick.
  resetDiagInfo();
  if (epoch !== app.quizEpoch) return;
  startQuiz(id, 1, 'diagnostic', [qs[0]]);
}

async function startDiagnostic(force) {
  if (diagBusy || !window.PlacementNav) return;
  // Claim placement before the runtime download so a second click cannot start another pass.
  diagBusy = true;
  try {
    if (typeof app.ensureQuizRuntime === 'function') await app.ensureQuizRuntime();
    const place = app.progress.placement;
    const opts = placementOpts();
    // "I'm done" keeps the summary. Continue is the only way back in, including
    // when a skill becomes playable after the earlier pass was finished.
    if (place && place.done && !force) { showPlacementSummary(); return; }
    const resumeState = place && place.done ? Object.assign({}, place, { done: false }) : place;
    let id = resumeState ? window.PlacementNav.resumeTarget(resumeState, opts) : null;
    if (!id) id = window.PlacementNav.startingSkill(opts);
    if (!id) {
      app.progress.placement = { current: null, visited: (place && place.visited) || [], paused: false, done: true };
      app.saveProgress();
      showPlacementSummary();
      return;
    }
    await openDiagnosticQuestion(id);
  } finally { diagBusy = false; }
}

async function moveDiagnostic(dir) {
  if (diagBusy || !quiz || quiz.mode !== 'diagnostic' || quiz.summary || !window.PlacementNav) return;
  diagBusy = true;
  try {
    const opts = placementOpts();
    const state = app.progress.placement || { current: quiz.id, visited: [], paused: false, done: false };
    if (!state.current) state.current = quiz.id;
    const result = window.PlacementNav.applyMove(state, dir, opts);
    if (result.tier && app.byId[result.tier.id]) {
      const rec = app.sk(result.tier.id);
      if (rec.tier < 3) rec.tier = 3;
    }
    app.progress.placement = {
      current: result.current,
      visited: result.visited.slice(),
      paused: !!result.paused,
      done: !!result.done
    };
    app.saveProgress();
    app.refreshAll();
    if (dir === 'done' || result.paused || result.done || !result.current) {
      showPlacementSummary();
      return;
    }
    await openDiagnosticQuestion(result.current);
  } finally { diagBusy = false; }
}

function diagnosticInfo() {
  const open = diagInfoOpen;
  return app.el('div', { class: 'diag-info', id: 'diagInfo' },
    app.el('button', {
      type: 'button',
      class: 'btn diag-info-toggle',
      id: 'diagInfoToggle',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': 'diagInfoPanel',
      onclick: toggleDiagInfo
    },
      app.el('span', { class: 'diag-info-label', text: 'What these choices do' }),
      app.el('span', { class: 'diag-info-caret', 'aria-hidden': 'true' })),
    app.el('div', {
      class: 'diag-info-panel',
      id: 'diagInfoPanel',
      role: 'region',
      'aria-labelledby': 'diagInfoToggle',
      hidden: !open
    },
      app.el('ul', { class: 'diag-info-notes', id: 'diagInfoNotes' },
        app.el('li', { id: 'diagInfoAnswer', text: 'Answering this question right or wrong does not change your placement. Only the choice buttons do.' }),
        app.el('li', { id: 'diagInfoScore', text: 'A placement check earns no score, no points, and no mastery. Every skill still needs its mastery challenge to be mastered.' }),
        app.el('li', { id: 'diagInfoAsk', text: 'Only fully unpracticed skills are asked, and a skill you already finished in placement is not asked again.' })),
      app.el('h3', { id: 'diagInfoDownLabel', text: DIAG_DOWN }),
      app.el('p', { id: 'diagInfoDown', text: 'Your level on this skill does not change. The next question is the closest unpracticed prerequisite below this skill, preferring the same section. Practiced or already finished skills in between are skipped, so it can be more than one level lower. If there is none, the next question is another unpracticed skill, preferring the same section and a nearby depth. If no unpracticed skill is left, the placement summary opens.' }),
      app.el('h3', { id: 'diagInfoParallelLabel', text: DIAG_PARALLEL }),
      app.el('p', { id: 'diagInfoParallel', text: 'Your level on this skill does not change. The next question is another unpracticed skill at the same depth, preferring the same section. If there is none, the next question is another unpracticed skill. If no unpracticed skill is left, the placement summary opens.' }),
      app.el('h3', { id: 'diagInfoUpLabel', text: DIAG_UP }),
      app.el('p', { id: 'diagInfoUp', text: 'This skill is set to Level 2, and never to Mastered. Only this one skill is leveled up, not its prerequisites. The next question is the closest unpracticed skill that builds on this one, preferring the same section. Practiced or already finished skills in between are skipped, so it can be more than one level higher. If there is none, the next question is another unpracticed skill. If no unpracticed skill is left, the placement summary opens.' }),
      app.el('h3', { id: 'diagInfoDoneLabel', text: DIAG_DONE }),
      app.el('p', { id: 'diagInfoDone', text: 'Your level does not change. Your place is saved and the placement summary opens.' }),
      app.el('p', { id: 'diagInfoSummary', text: 'The summary lists the skills placed at Level 2, and "Where to start": unpracticed skills whose prerequisites are all at Level 2 or higher.' })));
}

function diagnosticActions() {
  return app.el('div', { class: 'diag-actions', id: 'diagActions' },
    app.el('button', { type: 'button', class: 'btn', id: 'diagDown', onclick: () => moveDiagnostic('down') }, DIAG_DOWN),
    app.el('button', { type: 'button', class: 'btn', id: 'diagParallel', onclick: () => moveDiagnostic('parallel') }, DIAG_PARALLEL),
    app.el('button', { type: 'button', class: 'btn', id: 'diagUp', onclick: () => moveDiagnostic('up') }, DIAG_UP),
    app.el('button', { type: 'button', class: 'btn', id: 'diagDone', onclick: () => moveDiagnostic('done') }, DIAG_DONE),
    app.el('div', { class: 'kv diag-note', id: 'diagNote', text: 'You can come back later. Your place is saved, and a skill you already finished is not asked again.' }));
}

function renderPlacementSummaryBody() {
  const surface = app.quizSurface();
  surface.replaceChildren();
  const wrap = app.el('div', { class: 'qwrap' });
  surface.append(wrap);
  const place = app.progress.placement || {};
  const opts = placementOpts();
  const sum = window.PlacementNav.summary(opts);
  const remaining = window.PlacementNav.showable(opts.ids, opts.playable, opts.tier, place.visited || []).length;
  wrap.append(app.el('div', { class: 'qtop' },
    app.el('button', { class: 'btn small', type: 'button', id: 'placeBack', onclick: () => closeQuizUI() }, '← Back to the tree'),
    app.el('h2', { text: 'Placement summary' })));
  const card = app.el('div', { class: 'qcard result', id: 'placeSummary' });
  card.append(app.el('p', { class: 'kv', id: 'placeNote', text: remaining
    ? 'You can come back later. Your place is saved, and a skill you already finished is not asked again.'
    : 'That covers every unpracticed skill. Mastery still needs a mastery challenge.' }));
  card.append(app.el('h3', { text: 'At Level 2' }));
  if (!sum.level2.length) card.append(app.el('p', { class: 'kv', id: 'placeLevel2Empty', text: 'No skill is at Level 2 yet.' }));
  else card.append(app.el('div', { class: 'diag-actions', id: 'placeLevel2' }, sum.level2.map(id => app.el('button', {
    type: 'button', class: 'btn', onclick: () => { closeQuizUI(); app.selectSkill(id, true); }
  }, app.byId[id] ? app.byId[id].name : id))));
  card.append(app.el('h3', { text: 'Where to start' }));
  if (!sum.start.length) card.append(app.el('p', { class: 'kv', id: 'placeStartEmpty', text: 'Nothing is ready to start yet.' }));
  else card.append(app.el('div', { class: 'diag-actions', id: 'placeStart' }, sum.start.map(id => app.el('button', {
    type: 'button', class: 'btn primary', onclick: () => { closeQuizUI(); app.selectSkill(id, true); }
  }, app.byId[id] ? app.byId[id].name : id))));
  if (remaining) card.append(app.el('button', { type: 'button', class: 'btn hot', id: 'placeContinue', onclick: () => startDiagnostic(true) }, 'Continue placement'));
  wrap.append(card);
  quizEl.scrollTop = 0;
}

function startQuiz(id, round, mode, qs) {
  if (window.SkillgroveLazy && typeof app.ensureQuizRuntime === 'function' && !window.SkillgroveLazy.loaded('calc')) {
    return app.ensureQuizRuntime(qs).then(() => startQuiz(id, round, mode, qs));
  }
  if (qs && qs.some(q => q && q.type === 'code') && window.SkillgroveLazy && !window.SkillgroveLazy.loaded('code')) {
    return window.SkillgroveLazy.load('code').then(() => startQuiz(id, round, mode, qs));
  }
  app.quizEpoch++;
  quiz = { id, round, mode, items: qs.map(prepareQ), i: 0, result: null, t0: Date.now() };
  app.quizOpen = true;
  document.body.classList.add('quiz-open');
  quizEl.classList.add('open');
  app.syncTreeMount();
  document.body.style.overflow = 'hidden';
  try {
    app.closeModal(); app.renderPanel(); renderQuiz();
    if (app.panelOpen()) { app.panel.classList.remove('open'); app.panel.setAttribute('aria-hidden', 'true') }
    if (mode !== 'diagnostic') app.sgEmit('quiz_start', { skill_id: id, round: round, mode: mode, q_count: qs.length });
  } catch (e) {
    closeQuizUI();
    // renderPanel ran while the quiz was open, so it showed the in-quiz note
    // and left out the start button. Rebuild it now that the quiz is gone.
    app.renderPanel();
    throw e;
  }
}

function parseNum(s) {
  if (s == null) return NaN;
  s = String(s).trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/,/g, '').replace(/\s+/g, '').replace(/%$/, '');
  if (!s) return NaN;
  let m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))(?:[eE]([+-]?\d+))?$/);
  if (m) return parseFloat(m[1] + (m[2] ? 'e' + m[2] : ''));
  m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))[x×*·]10\^?\(?([+-]?\d+)\)?$/i);
  if (m) return parseFloat(m[1] + 'e' + m[2]);
  m = s.match(/^([+-]?\d+\.?\d*)\/(\d+\.?\d*)$/);
  if (m && parseFloat(m[2]) !== 0) return parseFloat(m[1]) / parseFloat(m[2]);
  return NaN;
}

function checkNumeric(q, txt) {
  const x = parseNum(txt); if (!Number.isFinite(x)) return null;
  const a = q.answer, tol = (q.tolerance != null ? q.tolerance : 0.02);
  if (a === 0) return Math.abs(x) <= 1e-6;
  return Math.abs(x - a) <= tol * Math.abs(a) * (1 + 1e-9);
}

function fmtAns(a) {
  if (a === 0) return '0';
  const ab = Math.abs(a);
  if (ab >= 1e6 || ab < 1e-3) { const [m, e] = a.toExponential(3).split('e'); return m.replace(/\.?0+$/, '') + '×10^' + Number(e) }
  return String(Number(a.toPrecision(6)));
}

function hasUnit(u) {
  return u && u !== '(unitless)' && u.trim() !== '1';
}

function answerLine(it) {
  const q = it.q;
  if (q.type === 'mc') return `Answer: ${'ABCD'[it.ci]}. ${it.opts[it.ci]}`;
  if (q.type === 'numeric') return `Answer: ${fmtAns(q.answer)}${hasUnit(q.unit) ? ' ' + q.unit : ''}`;
  if (q.type === 'symbolic') {
    const alt = q.alternates && q.alternates.length ? ` (also ${q.alternates.join(' or ')})` : '';
    return `Answer: ${q.answer}${alt}`;
  }
  if (q.type === 'order') return 'Answer: ' + q.steps.map((s, i) => `${i + 1}. ${s}`).join('   ');
  if (q.type === 'error') {
    let line = `Answer: step ${q.flaw_index + 1}. ${q.steps[q.flaw_index]}`;
    if (q.reasons && q.correct_reason != null) line += ` — ${q.reasons[q.correct_reason]}`;
    return line;
  }
  if (q.type === 'multi') {
    const texts = q.correct_indices.slice().sort((a, b) => a - b).map(i => q.options[i]);
    return 'Answer: ' + texts.join('; ');
  }
  if (q.type === 'code') {
    return q.solution_code ? 'Answer: see the reference solution.' : 'Answer: every test must pass.';
  }
  return 'Answer recorded.';
}

function quizToolKeyOf(Q) {
  if (!Q) return '';
  if (Q.summary) return 'summary:' + (Q.t0 || 0);
  if (Q.result) return 'finish:' + (Q.t0 || 0) + ':' + Q.id + ':' + Q.round;
  const it = Q.items && Q.items[Q.i];
  const qid = it && it.q && it.q.id != null ? String(it.q.id) : '';
  return 'q:' + (Q.t0 || 0) + ':' + Q.i + ':' + qid;
}
function noteQuizTools() {
  const key = quizToolKeyOf(quiz);
  if (!key || key === quizToolKey) return;
  quizToolKey = key;
  resetQuizCalculator();
  const tutor = window.ElytraTutor;
  if (tutor && typeof tutor.clearDiscussion === 'function') tutor.clearDiscussion();
}
/** Drop the previous symbolic field before the next question body is built. */
function releaseQuestionField() {
  if (fillQuestionBody.field && typeof fillQuestionBody.field.revert === 'function') {
    try { fillQuestionBody.field.revert(); } catch (e) { /* previous field already left the document */ }
  }
  fillQuestionBody.field = null;
}

/** Draw the single-choice option buttons for one question. */
function fillMcBody(card, it, reveal, call) {
  const box = app.el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
  it.opts.forEach((o, i) => {
    let cls = 'opt';
    if (reveal) { if (i === it.ci) cls += ' right'; else if (i === it.chosen) cls += ' wrong' } else if (i === it.chosen) cls += ' sel';
    box.append(app.el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, 'data-o': it.perm ? it.perm[i] : i, onclick: () => call('onMC', i) }, app.el('span', { class: 'k', text: 'ABCD'[i] }), app.el('span', { class: 'ot', math: o })));
  });
  card.append(box);
}

/** Draw the multi-select option buttons and the exact-set hint. */
function fillMultiBody(card, it, reveal, showCheck, call) {
  const q = it.q;
  const box = app.el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
  it.opts.forEach((o, i) => {
    const orig = it.perm[i];
    const picked = it.picks.includes(i);
    const key = q.correct_indices.includes(orig);
    let cls = 'opt';
    if (reveal) { if (key && picked) cls += ' right'; else if (picked || key) cls += ' wrong'; }
    else if (picked) cls += ' sel';
    box.append(app.el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, 'aria-pressed': String(picked), onclick: () => call('onMulti', i) }, app.el('span', { class: 'tick', text: (picked || (reveal && key)) ? '✓' : '' }), app.el('span', { class: 'ot', math: o })));
  });
  card.append(box);
  if (!reveal) {
    if (showCheck) card.append(app.el('div', { class: 'numrow', style: 'margin-top:12px' }, app.el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onMultiCheck') }, 'Check selection')));
    card.append(app.el('div', { class: 'kv', style: 'margin-top:8px', text: 'Select every correct option. The question counts only when the set is exact.' }));
  }
}

/** Draw the ordered-step rows and the move-up / move-down controls. */
function fillOrderBody(card, it, reveal, showCheck, call) {
  const q = it.q;
  const box = app.el('div', { class: 'ord', role: 'list', 'aria-labelledby': 'qPrompt' });
  it.perm.forEach((orig, i) => {
    box.append(app.el('div', { class: 'ordrow', role: 'listitem' },
      app.el('span', { class: 'n', text: String(i + 1) }),
      app.el('span', { class: 'tx', math: q.steps[orig] }),
      app.el('span', { class: 'mv' },
        app.el('button', { class: 'btn small', type: 'button', disabled: reveal || i === 0, 'aria-label': 'Move step up', onclick: () => call('onMove', i, -1) }, '↑'),
        app.el('button', { class: 'btn small', type: 'button', disabled: reveal || i === it.perm.length - 1, 'aria-label': 'Move step down', onclick: () => call('onMove', i, 1) }, '↓'))));
  });
  card.append(box);
  if (!reveal) {
    if (showCheck) card.append(app.el('div', { class: 'numrow', style: 'margin-top:12px' }, app.el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onOrderCheck') }, 'Check order')));
    card.append(app.el('div', { class: 'kv', style: 'margin-top:8px', text: 'Arrange the steps from first to last. The whole order has to be right.' }));
  }
}

/** Draw the flawed-step buttons and, when present, the reason choices. */
function fillErrorBody(card, it, reveal, showCheck, call) {
  const q = it.q;
  const box = app.el('div', { class: 'opts', role: 'group', 'aria-labelledby': 'qPrompt' });
  q.steps.forEach((step, i) => {
    let cls = 'opt';
    if (reveal) { if (i === q.flaw_index) cls += ' right'; else if (i === it.chosen) cls += ' wrong'; }
    else if (i === it.chosen) cls += ' sel';
    box.append(app.el('button', { class: cls, type: 'button', disabled: reveal, 'data-i': i, onclick: () => call('onErrorStep', i) }, app.el('span', { class: 'k', text: String(i + 1) }), app.el('span', { class: 'ot', math: step })));
  });
  card.append(box);
  if (q.reasons && q.reasons.length) {
    card.append(app.el('div', { class: 'kv', style: 'margin:12px 0 8px', text: 'Why is that step wrong?' }));
    const reasons = app.el('div', { class: 'opts', role: 'group', 'aria-label': 'Reason' });
    it.reasonPerm.forEach((orig, i) => {
      let cls = 'opt';
      if (reveal) { if (orig === q.correct_reason) cls += ' right'; else if (i === it.reason) cls += ' wrong'; }
      else if (i === it.reason) cls += ' sel';
      reasons.append(app.el('button', { class: cls, type: 'button', disabled: reveal, onclick: () => { if (!reveal) call('onReason', i); } }, app.el('span', { class: 'k', text: 'ABCD'[i] || String(i + 1) }), app.el('span', { class: 'ot', math: q.reasons[orig] })));
    });
    card.append(reasons);
    if (showCheck) card.append(app.el('div', { class: 'numrow', style: 'margin-top:12px' }, app.el('button', { class: 'btn primary', id: 'checkBtn', onclick: () => call('onErrorCheck') }, 'Check')));
  }
}

/** Mount the symbolic formula field and keep `fillQuestionBody.field` current. */
function fillSymbolicBody(card, it, hooks, reveal, showCheck, call) {
  const q = it.q;
  const host = app.el('span', { id: 'exprIn', class: 'formula-field', 'aria-label': 'Your expression' });
  const initial = it.formulaLatex || it.text || '';
  const field = app.mountFormulaField(host, {
    value: initial,
    disabled: reveal,
    ariaLabel: 'Your expression',
    fallbackClass: 'formula-fallback',
    autoCommands: app.FORMULA_QUIZ_AUTO_COMMANDS,
    onEdit: function () {
      app.syncFormulaAnswer(it);
      call('onText', it.text);
    }
  });
  fillQuestionBody.field = field;
  if (!reveal) {
    host.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      // MathQuill commits a backslash command on Enter. Submitting here would drop it.
      if (host.querySelector('.mq-latex-command-input')) return;
      e.preventDefault();
      if (showCheck) call('onExprCheck');
    }, true);
  }
  const check = (showCheck || reveal) ? app.el('button', { class: 'btn primary', id: 'checkBtn', disabled: reveal, onclick: () => call('onExprCheck') }, 'Check') : null;
  card.append(app.el('div', { class: 'numrow exprrow' }, host, check));
  if (!reveal) {
    const names = q.variables.map(v => v.name).join(', ');
    const ranges = q.variables.map(v => `${v.name} from ${v.min} to ${v.max}`).join('; ');
    card.append(app.el('div', { class: 'kv', style: 'margin-top:8px', text: `Use ${names}. + − * / ^ and parentheses. Functions: sqrt, abs, exp, ln, log, sin, cos, tan. pi and e are constants, log is the natural log, and 2e-3 is a number. Checked at random points (${ranges}).` }));
    if (hooks.focusInput) setTimeout(() => { if (field && typeof field.focus === 'function') field.focus(); }, 0);
  }
}

/** Draw the numeric answer field, optional unit, and tolerance hint. */
function fillNumericBody(card, it, hooks, reveal, showCheck, call) {
  const q = it.q;
  const inp = app.el('input', { type: 'text', id: 'numIn', autocomplete: 'off', spellcheck: 'false', placeholder: 'Type a number', disabled: reveal, 'aria-label': 'Your answer' + (hasUnit(q.unit) ? ' in ' + app.mathPlain(q.unit) : '') });
  inp.value = it.text;
  inp.addEventListener('input', () => call('onText', inp.value));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (showCheck) call('onNumCheck'); } });
  const check = (showCheck || reveal) ? app.el('button', { class: 'btn primary', id: 'checkBtn', disabled: reveal, onclick: () => call('onNumCheck') }, 'Check') : null;
  card.append(app.el('div', { class: 'numrow' }, inp, hasUnit(q.unit) ? app.el('span', { class: 'u', math: q.unit }) : null, check));
  if (!reveal) {
    card.append(app.el('div', { class: 'kv', style: 'margin-top:8px', text: `Plain numbers or scientific notation (like 2.5e-3) work. Accepted within ±${((q.tolerance != null ? q.tolerance : .02) * 100).toFixed(0)}%.` }));
    if (hooks.focusInput) setTimeout(() => inp.focus(), 0);
  }
}

/** Mount the code box when the runner loaded, or show a load-failure note. */
function fillCodeBody(card, it, hooks, reveal, showCheck, call) {
  if (typeof app.mountCodeQuestion === 'function') {
    app.mountCodeQuestion(card, it, {
      reveal: reveal,
      showCheck: showCheck,
      focusInput: !!hooks.focusInput,
      onText: value => call('onText', value),
      onCodeCheck: result => call('onCodeCheck', result)
    });
  } else {
    card.append(app.el('div', { class: 'note warn', text: 'The code runner failed to load.' }));
  }
}

/** Fill the question card for the current type, releasing any previous formula field. */
function fillQuestionBody(card, it, hooks) {
  hooks = hooks || {};
  releaseQuestionField();
  const q = it.q;
  const reveal = !!hooks.reveal;
  const showCheck = !!hooks.showCheck;
  const call = (name, ...args) => { if (typeof hooks[name] === 'function') hooks[name](...args); };
  if (q.type === 'mc') fillMcBody(card, it, reveal, call);
  else if (q.type === 'multi') fillMultiBody(card, it, reveal, showCheck, call);
  else if (q.type === 'order') fillOrderBody(card, it, reveal, showCheck, call);
  else if (q.type === 'error') fillErrorBody(card, it, reveal, showCheck, call);
  else if (q.type === 'symbolic') fillSymbolicBody(card, it, hooks, reveal, showCheck, call);
  else if (q.type === 'numeric') fillNumericBody(card, it, hooks, reveal, showCheck, call);
  else if (q.type === 'code') fillCodeBody(card, it, hooks, reveal, showCheck, call);
  else card.append(app.el('div', { class: 'note warn', text: 'This question type cannot be graded in this build.' }));
}

function renderQuiz() {
  const Q = quiz; if (!Q) return;
  if (window.SkillgroveLazy && typeof app.ensureQuizRuntime === 'function' && !window.SkillgroveLazy.loaded('calc')) {
    return app.ensureQuizRuntime(Q.items).then(() => renderQuiz());
  }
  noteQuizTools();
  if (Q.summary) { renderPlacementSummaryBody(); return; }
  const s = app.byId[Q.id]; quizEl.style.cssText = app.colorOf(s.id);
  const surface = app.quizSurface();
  surface.replaceChildren();
  // Build the question detached and insert it once, so KaTeX and options
  // do not reflow the open quiz on every append.
  const wrap = app.el('div', { class: 'qwrap' });
  const label = Q.round === 1 ? 'Round 1 · Practice quiz' : `Round ${Q.round} · Mastery challenge → ${app.TIERS[Q.round]}`;
  const qtop = app.el('div', { class: 'qtop' },
    app.el('button', { class: 'btn small', type: 'button', onclick: leaveQuiz, id: 'qLeave' }, Q.mode === 'diagnostic' ? "I'm done" : '← Leave'),
    app.el('h2', { text: s.name }),
    app.el('span', { class: 'rbadge', id: 'rbadge', text: Q.mode === 'review' ? 'Review · no tier change' : (Q.mode === 'diagnostic' ? 'Placement' : label) }));
  if (Q.mode === 'challenge') qtop.append(app.todoAddButton('challenge', Q.id, { id: 'addTodoQuiz', compact: true }));
  qtop.append(app.el('button', {
    type: 'button',
    class: 'btn small',
    id: 'quizSettingsBtn',
    'aria-haspopup': 'dialog',
    'aria-controls': 'settingsPanel',
    onclick: () => { if (app.openSettings) app.openSettings(); }
  }, 'Settings'));
  wrap.append(qtop);
  if (Q.result) { wrap.append(app.mountQuestionTools(null)); renderResult(wrap); surface.append(wrap); quizEl.scrollTop = 0; return }
  const n = Q.items.length;
  wrap.append(app.el('div', { class: 'prog', role: 'img', 'aria-label': `Question ${Q.i + 1} of ${n}` }, Q.items.map((it, i) => app.el('i', { class: it.done ? (it.correct ? 'ok' : 'no') : (i === Q.i ? 'cur' : '') }))));
  if (Q.mode === 'challenge') wrap.append(app.el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: `Mastery challenge: get at least ${app.need(n)} of ${n} right to reach ${app.TIERS[Q.round]}. Missing it never costs you a tier.` }));
  else if (Q.mode === 'practice') wrap.append(app.el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: 'Practice quiz (not a mastery challenge): finish all questions to color this skill in as Practiced.' }));
  else if (Q.mode === 'diagnostic') wrap.append(app.el('div', { class: 'kv', id: 'rule', style: 'margin:-6px 0 10px', text: 'Placement check: no score, no penalty, and no reward. You can answer, or skip straight to a choice.' }));
  const it = Q.items[Q.i], q = it.q;
  const card = app.el('div', { class: 'qcard' });
  const fig = app.figureNode(q);
  card.append(app.el('div', { class: 'qn', text: `Question ${Q.i + 1} of ${n}` }));
  if (window.SkillgroveTelemetry && window.SkillgroveTelemetry.flagControl) card.append(app.mountQuestionTools(window.SkillgroveTelemetry.flagControl(q.id, Q.id, true)));
  else card.append(app.mountQuestionTools(null));
  if (fig) card.append(fig);
  card.append(app.el('p', { class: 'qp', math: q.prompt, id: 'qPrompt', 'data-qid': q.id }));
  fillQuestionBody(card, it, {
    reveal: !!it.done,
    showCheck: !it.done,
    focusInput: !it.done,
    onMC: answerMC,
    onMulti: toggleMulti,
    onMultiCheck: answerMulti,
    onMove: moveStep,
    onOrderCheck: answerOrder,
    onErrorStep: chooseErrorStep,
    onErrorCheck: answerError,
    onReason: i => { if (!it.done) { it.reason = i; renderQuiz(); } },
    onText: value => { it.text = value; },
    onNumCheck: answerNum,
    onExprCheck: answerExpr,
    onCodeCheck: answerCode
  });
  if (it.done) {
    const ok = it.correct;
    const fb = app.el('div', { class: 'fb ' + (ok ? 'ok' : 'no'), role: 'status', id: 'feedback' });
    fb.append(app.el('h4', { text: ok ? '✓ Correct!' : '✗ Not quite' }), app.el('div', { class: 'ans', math: answerLine(it) }), app.el('div', { class: 'ex', math: q.explanation || '' }));
    card.append(fb);
    if (Q.round === 4 && q.preview && q.preview.length) {
      card.append(app.el('div', { class: 'coming', id: 'coming' }, app.el('b', { text: 'Coming up: ' }), 'this skill feeds into ',
        q.preview.map((p, i) => [i ? ', ' : '', app.el('button', { class: 'pill', style: app.colorOf(p), onclick: () => app.selectSkill(p, false), title: 'Open this skill' }, app.byId[p].name)])));
    }
    if (Q.mode !== 'diagnostic') card.append(app.el('div', { class: 'qact' }, app.el('button', { class: 'btn primary', id: 'nextBtn', onclick: nextQ }, Q.i === n - 1 ? 'See results' : 'Next question →')));
  }
  wrap.append(card);
  if (Q.mode === 'diagnostic') {
    wrap.append(diagnosticInfo());
    wrap.append(diagnosticActions());
  }
  surface.append(wrap);
  if (it.done) {
    const nb = app.$('nextBtn');
    if (nb) {
      const stamp = Q.i;
      const quizId = Q.id;
      requestAnimationFrame(() => {
        if (!app.quizOpen || !quiz || quiz.result || quiz.id !== quizId || quiz.i !== stamp) return;
        const btn = app.$('nextBtn');
        if (!btn || !btn.isConnected) return;
        btn.focus({ preventScroll: true });
      });
    }
    setTimeout(() => { const f = card.querySelector('.fb'); f && f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 50);
  }
}

/* Quiz sounds are synthesized here. No audio files and no remote host.
   A correct answer is a short rising chime. A passed round is a longer
   arpeggio. A wrong answer, a review, and a hidden tab stay silent.
   The mute flag lives in the local UI record (default on). Music reads it
   too, so a muted page stays silent. Music's own switch and volume live on
   the progress record, the same way night mode does. The progress blob
   drops unknown fields on load and rebuilds known fields on sync. */
const SOUND_CHIME = { wave: 'sine', peak: 0.36, notes: [[523.25, 0, 0.13], [659.25, 0.07, 0.16]] };
const SOUND_TADA = { wave: 'triangle', peak: 0.42, notes: [[523.25, 0, 0.34], [659.25, 0.12, 0.34], [783.99, 0.24, 0.34], [1046.5, 0.36, 0.42]] };

function soundPrefOn() { return app.readUi().sound !== false; }
function setSoundPref(on) { app.writeUi({ sound: !!on }); }
function soundAudible() {
  if (typeof document !== 'undefined' && document.hidden) return false;
  return soundPrefOn();
}
function quizSoundMode() {
  return !!(quiz && (quiz.mode === 'practice' || quiz.mode === 'challenge'));
}
function ensureAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  let ctx = ensureAudio.ctx;
  // Safari leaves a context interrupted after backgrounding. resume() does not
  // bring that state back, so the next answer click builds a fresh one.
  if (ctx && ctx.state === 'interrupted') {
    try { ctx.close(); } catch (e) { }
    ctx = null;
    ensureAudio.ctx = null;
    ensureAudio.nodes = [];
    ensureAudio.master = null;
  }
  if (!ctx || ctx.state === 'closed') {
    try { ctx = ensureAudio.ctx = new AC(); } catch (e) { return null; }
    ensureAudio.master = null;
  }
  // One bus for every tone: master gain, then a limiter, then the speakers.
  // Overlapping ta-da notes can sum past 1. The compressor's default
  // threshold is -24 dB, which would squash this level, so the threshold
  // sits just under full scale and only catches that overlap.
  if (!ensureAudio.master) {
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -2;
    comp.knee.value = 0;
    comp.ratio.value = 20;
    comp.attack.value = 0;
    comp.release.value = 0.2;
    master.connect(comp);
    comp.connect(ctx.destination);
    ensureAudio.master = master;
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    try {
      const pending = ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch (e) { }
  }
  return ctx;
}
function scheduleTone(ctx, wave, freq, when, dur, peak) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(peak, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(gain);
  gain.connect(ensureAudio.master);
  osc.start(when);
  osc.stop(when + dur + 0.03);
  const nodes = ensureAudio.nodes || (ensureAudio.nodes = []);
  nodes.push(osc);
  osc.onended = () => {
    const list = ensureAudio.nodes;
    if (!list) return;
    const i = list.indexOf(osc);
    if (i >= 0) list.splice(i, 1);
  };
}
function playSound(kind) {
  if (!soundAudible() || !quizSoundMode()) return;
  const spec = kind === 'tada' ? SOUND_TADA : SOUND_CHIME;
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const t = ctx.currentTime || 0;
    let end = 0;
    spec.notes.forEach(note => {
      scheduleTone(ctx, spec.wave, note[0], t + note[1], note[2], spec.peak);
      if (note[1] + note[2] > end) end = note[1] + note[2];
    });
    if (window.SkillgroveMusic) window.SkillgroveMusic.duck(end);
  } catch (e) { }
}
function playAnswerSound() { playSound('chime'); }
function playRoundSound() { playSound('tada'); }
function stopQuizSounds() {
  const list = ensureAudio.nodes || [];
  ensureAudio.nodes = [];
  list.forEach(node => { try { node.stop(); } catch (e) { } });
}
function primeQuizSound() {
  if (!soundPrefOn()) return;
  const ctx = ensureAudio();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
    src.connect(ctx.destination);
    src.start(ctx.currentTime || 0);
  } catch (e) { }
}
function soundToggleLabel(on) { return on ? 'Sound on' : 'Sound off'; }
function paintSoundToggle(b, on) {
  b.textContent = soundToggleLabel(on);
  b.setAttribute('aria-pressed', String(on));
  b.removeAttribute('aria-label');
  b.title = soundToggleLabel(on);
}
function soundToggleButton() {
  const on = soundPrefOn();
  return app.el('button', {
    type: 'button',
    class: 'btn small',
    id: 'soundToggle',
    'aria-pressed': String(on),
    title: soundToggleLabel(on),
    onclick: () => {
      const next = !soundPrefOn();
      setSoundPref(next);
      if (next) primeQuizSound();
      const b = app.$('soundToggle');
      if (b) paintSoundToggle(b, next);
      if (window.SkillgroveMusic) {
        window.SkillgroveMusic.noteGesture();
        window.SkillgroveMusic.setMuted(!next);
      }
    }
  }, soundToggleLabel(on));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopQuizSounds(); });

function gradedPayload(it) {
  const q = it.q;
  const detail = {
    skill_id: quiz.id,
    question_id: q.id,
    round: quiz.round,
    mode: quiz.mode,
    correct: !!it.correct,
    q_index: quiz.i,
    q_count: quiz.items.length
  };
  // choice is the multiple-choice option. An error step is not one: correct
  // also depends on the reason, so the step must not be stored as a key.
  if (q.type === 'mc' && it.chosen != null) detail.choice = it.perm ? it.perm[it.chosen] : it.chosen;
  else if (q.type === 'multi' && it.picks && it.picks.length && it.perm) detail.choices = it.picks.map(i => it.perm[i]);
  return detail;
}
function noteGraded(it) {
  if (quiz && quiz.mode === 'diagnostic') return;
  app.sgEmit('quiz_answer', gradedPayload(it));
  if (it.correct) playAnswerSound();
}

function gradePrepared(it) {
  const q = it && it.q;
  if (!q) return false;
  if (q.type === 'mc') return it.chosen != null && it.chosen === it.ci;
  if (q.type === 'numeric') return checkNumeric(q, it.text) === true;
  if (q.type === 'multi') {
    if (!it.picks || !it.picks.length || !it.perm) return false;
    const selected = new Set(it.picks.map(i => it.perm[i]));
    const key = new Set(q.correct_indices || []);
    return selected.size === key.size && [...selected].every(i => key.has(i));
  }
  if (q.type === 'order') return Array.isArray(it.perm) && it.perm.length > 0 && it.perm.every((orig, i) => orig === i);
  if (q.type === 'error') {
    if (q.reasons && q.reasons.length) {
      return it.chosen === q.flaw_index && it.reason != null && it.reasonPerm && it.reasonPerm[it.reason] === q.correct_reason;
    }
    return it.chosen === q.flaw_index;
  }
  if (q.type === 'symbolic') {
    if (typeof SkillExpr === 'undefined') return false;
    try {
      // it.text is the SkillExpr string written on each edit. Do not reread
      // #exprIn here: an exam grades every item, and only the open one is mounted.
      const r = SkillExpr.grade(q, it.text || '');
      return !!(r && r.ok && !r.invalid);
    } catch (e) { return false; }
  }
  if (q.type === 'code') {
    return !!(it.codeRun && it.codeRun.ok && it.codeRunSource === (it.text || ''));
  }
  return false;
}

function answerMC(i) {
  const it = quiz.items[quiz.i]; if (it.done) return;
  it.chosen = i; it.done = true; it.correct = gradePrepared(it); noteGraded(it); renderQuiz();
}

function answerNum() {
  const it = quiz.items[quiz.i]; if (it.done) return;
  const r = checkNumeric(it.q, it.text);
  if (r === null) { const inp = app.$('numIn'); inp.setAttribute('aria-invalid', 'true'); app.toast('Enter a number first (like 12.5 or 1e-3).'); inp.focus(); return }
  it.done = true; it.correct = r; noteGraded(it); renderQuiz();
}

function lockAnswer(correct) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  it.done = true; it.correct = !!correct; noteGraded(it); renderQuiz();
}

function toggleMulti(i) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  const k = it.picks.indexOf(i);
  if (k >= 0) it.picks.splice(k, 1); else it.picks.push(i);
  renderQuiz();
}

function answerMulti() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (!it.picks.length) { app.toast('Select at least one option.'); return; }
  lockAnswer(gradePrepared(it));
}

function moveStep(i, dir) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  const j = i + dir;
  if (j < 0 || j >= it.perm.length) return;
  const perm = it.perm.slice();
  [perm[i], perm[j]] = [perm[j], perm[i]];
  it.perm = perm;
  renderQuiz();
}

function answerOrder() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  lockAnswer(gradePrepared(it));
}

function chooseErrorStep(i) {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  it.chosen = i;
  if (it.q.reasons && it.q.reasons.length) renderQuiz();
  else lockAnswer(i === it.q.flaw_index);
}

function answerError() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (it.chosen == null) { app.toast('Pick the flawed step.'); return; }
  if (it.reason == null) { app.toast('Pick a reason.'); return; }
  lockAnswer(gradePrepared(it));
}

/**
 * Grade a code question from the latest run. Check always re-runs the tests
 * against the editor text so a stale pass cannot lock a later edit.
 */
function answerCode(result) {
  const it = quiz.items[quiz.i];
  if (!it || it.done) return;
  if (result && result.retryable && !result.ok) {
    app.toast(result.error || 'The code runner failed. Try again.');
    return;
  }
  it.codeRun = result || it.codeRun;
  it.codeRunSource = it.text || '';
  lockAnswer(gradePrepared(it));
}

function answerExpr() {
  const it = quiz.items[quiz.i];
  if (it.done) return;
  if (typeof SkillExpr === 'undefined') { app.toast('Expression grader failed to load.'); return; }
  const synced = app.syncFormulaAnswer ? app.syncFormulaAnswer(it) : { invalid: false, text: it.text };
  const host = app.$('exprIn');
  const field = host && host._formulaField;
  if (synced && synced.invalid) {
    if (app.markFormulaInvalid) app.markFormulaInvalid(host, true);
    else if (host) host.setAttribute('aria-invalid', 'true');
    if (field && typeof field.focus === 'function') field.focus();
    app.toast(synced.message || 'Could not read that expression.');
    return;
  }
  const r = SkillExpr.grade(it.q, (synced && synced.text) || it.text);
  if (r.invalid) {
    if (app.markFormulaInvalid) app.markFormulaInvalid(host, true);
    else if (host) host.setAttribute('aria-invalid', 'true');
    if (field && typeof field.focus === 'function') field.focus();
    else if (host) host.focus();
    app.toast(r.message || 'Could not read that expression.');
    return;
  }
  lockAnswer(r.ok);
}

function nextQ() {
  if (!quiz || quiz.result) return;
  if (quiz.i < quiz.items.length - 1) { quiz.i++; renderQuiz(); quizEl.scrollTop = 0; return }
  finishQuiz();
}

function finishQuiz() {
  const Q = quiz;
  if (!Q || Q.result || Q.mode === 'diagnostic') return;
  const n = Q.items.length, correct = Q.items.filter(i => i.correct).length;
  const passed = Q.round === 1 ? true : correct >= app.need(n);
  app.sgEmit('quiz_finish', { skill_id: Q.id, round: Q.round, mode: Q.mode, score: correct, n_total: n, passed: !!passed });
  const before = app.tierOf(Q.id); let after = before;
  if (Q.mode !== 'review') {
    const rec = app.sk(Q.id), now = Date.now();
    rec.history.push({ t: now, round: Q.round, correct, total: n, passed }); if (rec.history.length > 60) rec.history.splice(0, rec.history.length - 60);
    rec.lastPracticed = now;
    if (passed && rec.tier < Q.round) rec.tier = Q.round;
    after = rec.tier;
    if ((Q.mode === 'practice' || Q.mode === 'challenge') && window.PlacementNav) {
      const best = window.PlacementNav.recordBest(app.progress.bestAttempts, Q.id, Q.round, correct);
      app.progress.bestAttempts = best.map;
      app.syncEffortAttempt(Q.id, Q.round, best.stored);
    }
    app.saveProgress();
    app.recordTiming(Q.round === 1 ? 'practice' : 'challenge', (Date.now() - Q.t0) / 1000);
  }
  Q.result = { correct, n, passed, before, after };
  app.refreshAll();
  app.renderTodo();
  if (after > before) {
    app.pendingPopId = Q.id;
    app.confetti();
  }
  if (passed) playRoundSound();
  renderQuiz();
}

function questionExplanation(it, i, label) {
  const block = app.el('details', { class: 'qexplain', open: it.correct ? null : true },
    app.el('summary', {}, `${it.correct ? '✓' : '✗'} Q${i + 1}` + (label ? ' · ' + label : '')),
    app.figureNode(it.q, 'small'), app.el('p', { class: 'qp', style: 'font-size:14px;margin:8px 0', math: it.q.prompt }),
    app.el('div', { style: 'font-weight:700', math: answerLine(it) }),
    app.el('div', { class: 'ex', style: 'white-space:pre-wrap;font-size:13.5px', math: it.q.explanation || '' }));
  if (it.q && it.q.type === 'code' && it.q.solution_code) {
    block.append(app.el('pre', { class: 'code-solution', text: it.q.solution_code }));
  }
  return block;
}

function renderResult(wrap) {
  const Q = quiz, R = Q.result;
  const up = R.after > R.before;
  const card = app.el('div', { class: 'qcard result' });
  const msg = Q.mode === 'review' ? 'Review done' : up ? (R.after === 4 ? 'Mastered! ★' : `Level up! You're now ${app.TIERS[R.after]}`) : (Q.round === 1 ? 'Done' : "Not this time — and that's fine");
  card.append(app.el('div', { class: 'qn', text: Q.mode === 'review' ? 'Review' : (Q.round === 1 ? 'Practice quiz complete' : 'Mastery challenge result') }));
  card.append(app.el('div', { class: 'big', id: 'score', text: `${R.correct} / ${R.n}` }));
  card.append(app.el('h3', { style: 'margin:0 0 6px;font-size:21px', id: 'resMsg', text: msg }));
  if (Q.mode === 'challenge' && !R.passed) card.append(app.el('div', { class: 'kv', id: 'failNote', text: `You needed ${app.need(R.n)} of ${R.n}. Your tier stays at ${app.TIERS[R.before]} — read the explanations below and try again whenever you are ready.` }));
  if (Q.mode === 'practice' && R.correct < app.need(R.n)) card.append(app.el('div', { class: 'kv', text: 'Practiced is about showing up — but the explanations below are worth another look before you try a mastery challenge.' }));
  if (Q.mode !== 'review') {
    card.append(app.el('div', { class: 'tu' }, app.el('span', { class: 'tierchip', text: app.TIERS[R.before] }), up ? [app.el('span', { text: '→' }), app.el('span', { class: 'tierchip', id: 'newTier', text: app.TIERS[R.after] })] : app.el('span', { style: 'font-weight:600;color:var(--ink2)', text: '(unchanged)' })));
    card.append(app.el('div', { class: 'kv', text: app.storageOK ? 'Progress saved on this device ✓' : 'Progress kept in memory only (storage unavailable) — open your profile and Export a backup.' }));
  }
  const recap = app.el('div', { class: 'recap' });
  Q.items.forEach((it, i) => recap.append(app.el('div', {}, app.el('span', { class: 'm ' + (it.correct ? 'ok' : 'no'), text: it.correct ? '✓' : '✗' }), app.el('span', { math: `Q${i + 1}: ` + app.shortMath(it.q.prompt, 150) }))));
  card.append(recap);
  const btns = app.el('div', { class: 'rbtns' });
  btns.append(app.el('button', { class: 'btn', id: 'resBack', onclick: () => exitQuiz(Q.id) }, 'Back to the tree'));
  if (Q.mode === 'review' || (Q.mode === 'challenge' && !R.passed) || (Q.mode === 'practice' && R.correct < app.need(R.n))) btns.append(app.el('button', { class: 'btn', id: 'resRetry', onclick: () => doStartQuiz(Q.id, Q.round, Q.mode) }, 'Try this round again'));
  const qn = app.queue().filter(x => x.id !== Q.id)[0];
  const rd = app.readySkillsOrdered()[0];
  if (qn) btns.append(app.el('button', { class: 'btn hot', id: 'resNextQ', onclick: () => doStartQuiz(qn.id, app.tierOf(qn.id) + 1, 'challenge') }, `Next in queue: ${app.short(qn.name, 30)}`));
  if (rd && up) btns.append(app.el('button', { class: 'btn primary', id: 'resLearn', onclick: () => exitQuiz(rd.id) }, `Learn something new: ${app.short(rd.name, 26)}`));
  const t = app.tierOf(Q.id);
  if (up && t < 4 && app.hasRound(Q.id, t + 1)) btns.append(app.el('button', { class: 'btn', id: 'resSame', onclick: () => doStartQuiz(Q.id, t + 1, 'challenge') }, 'Challenge this skill again now'));
  card.append(btns);
  if (up && Q.mode !== 'review') card.append(app.el('div', { class: 'kv', style: 'margin-top:12px', text: 'Tip: spaced practice works best. Go learn something new, and this skill will wait in your mastery queue.' }));
  wrap.append(card);
  const ex = app.el('div', { style: 'margin-top:18px' });
  ex.append(app.el('h3', { style: 'margin:0 0 8px;font-size:14px;color:var(--ink2)', text: 'Explanations' }));
  Q.items.forEach((it, i) => {
    const block = questionExplanation(it, i);
    if (window.SkillgroveTelemetry && window.SkillgroveTelemetry.flagControl) block.append(window.SkillgroveTelemetry.flagControl(it.q.id, Q.id, false));
    ex.append(block);
  });
  wrap.append(ex);
}

function closeQuizUI() {
  resetDiagInfo();
  stopQuizSounds();
  if (typeof app.disposeCodeRunner === 'function') app.disposeCodeRunner();
  app.setCalcOpen(false, { restoreFocus: false });
  if (typeof app.releaseFormulaTree === 'function') app.releaseFormulaTree(quizEl);
  app.dropCalcFields();
  app.dropCalcFnFields();
  if (window.ElytraTutor && window.ElytraTutor.close) window.ElytraTutor.close(false);
  if (app.quizOpen) app.quizEpoch++;
  quiz = null; app.quizOpen = false;
  document.body.classList.remove('quiz-open');
  quizToolKey = '';
  quizEl.classList.remove('open', 'calc-open', 'tutor-open');
  quizEl.replaceChildren();
  document.body.style.overflow = '';
  app.syncTreeMount();
  app.scheduleTreeFlush();
}
function exitQuiz(id) { closeQuizUI(); app.selectSkill(id, true) }

function leaveQuiz() {
  if (quiz && quiz.mode === 'diagnostic') {
    if (quiz.summary) { closeQuizUI(); return; }
    moveDiagnostic('done');
    return;
  }
  if (quiz && quiz.result) { exitQuiz(quiz.id); return }
  app.openModal({ title: 'Leave this quiz?', body: app.el('p', { text: "Your answers in this attempt won't be saved, and your tier stays as it is." }), actions: [{ label: 'Keep going' }, { label: 'Leave quiz', kind: 'danger', id: 'confirmLeave', onClick: () => {
    if (quiz && !quiz.result) app.sgEmit('quiz_leave', { skill_id: quiz.id, q_index: quiz.i, q_count: quiz.items.length, round: quiz.round, mode: quiz.mode });
    const id = quiz.id; closeQuizUI(); app.selectSkill(id, false);
  } }] });
}

app.CALC_COLORS = CALC_COLORS;
app.CALC_EXPR_MAX = CALC_EXPR_MAX;
app.CALC_WIDTH_KEY = CALC_WIDTH_KEY;
app.answerLine = answerLine;
app.answerMC = answerMC;
Object.defineProperty(app, "calcFields", {
    get: function () { return calcFields; },
    set: function (v) { calcFields = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "calcFnFields", {
    get: function () { return calcFnFields; },
    set: function (v) { calcFnFields = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "calcResize", {
    get: function () { return calcResize; },
    set: function (v) { calcResize = v; },
    enumerable: true,
    configurable: true
  });
app.calcState = calcState;
app.closeQuizUI = closeQuizUI;
app.doStartQuiz = doStartQuiz;
app.ensureAudio = ensureAudio;
app.fillQuestionBody = fillQuestionBody;
app.gradePrepared = gradePrepared;
app.answerCode = answerCode;
app.leaveQuiz = leaveQuiz;
app.prepareQ = prepareQ;
app.questionExplanation = questionExplanation;
Object.defineProperty(app, "quiz", {
    get: function () { return quiz; },
    set: function (v) { quiz = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "quizEl", {
    get: function () { return quizEl; },
    set: function (v) { quizEl = v; },
    enumerable: true,
    configurable: true
  });
app.renderQuiz = renderQuiz;
app.resetQuizCalculator = resetQuizCalculator;
app.soundPrefOn = soundPrefOn;
app.soundToggleButton = soundToggleButton;
app.setSoundPref = setSoundPref;
app.startDiagnostic = startDiagnostic;
app.startQuiz = startQuiz;
app.syncPlaceButton = syncPlaceButton;
});
