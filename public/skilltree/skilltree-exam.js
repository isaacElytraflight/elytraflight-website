/* Skill Tree — Timed exam and practice-exam host UI.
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


/* ====================== timed exam ====================== */
let examSession = null;
let examOpen = false;
let examGen = 0;
let examTimerHidden = false;
let examResumed = false;
let examLaunch = null;
// Test hooks can be set on app before this module loads. Keep those values
// when the accessors below replace the plain properties.
let examBankFetch = typeof app.examBankFetch === 'function' ? app.examBankFetch : null;
let examFetchActive = typeof app.examFetchActive === 'number' ? app.examFetchActive : 0;
let examFetchPeak = typeof app.examFetchPeak === 'number' ? app.examFetchPeak : 0;
let practiceExamMeta = {};
let practiceFetch = typeof app.practiceFetch === 'function' ? app.practiceFetch : null;
let reviewGen = 0;
let reviewHoldCatalog = !!app.reviewHoldCatalog;
let reviewGate = app.reviewGate || null;
const EXAM_FETCH_LIMIT = 6;

function formatExamDuration(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return h + ':' + String(m % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  return m + ':' + String(s % 60).padStart(2, '0');
}

function examMinutesPerQuestion(value) {
  let minutes = Number(value);
  if (!Number.isFinite(minutes)) minutes = 1.5;
  return Math.min(10, Math.max(0.5, minutes));
}

function examNotice(msg) {
  let n = app.$('examNotice');
  if (!n) {
    n = app.el('div', { id: 'examNotice', class: 'exam-notice', role: 'status' });
    n.append(app.el('span', { id: 'examNoticeText' }), app.el('button', { type: 'button', class: 'btn small', onclick: () => { n.hidden = true; } }, 'Dismiss'));
    document.body.append(n);
  }
  const text = app.$('examNoticeText');
  if (!msg) { n.hidden = true; if (text) text.textContent = ''; return; }
  if (text) text.textContent = msg;
  n.hidden = false;
}

function haltTreeGesture() {
  app.drag.on = false;
  app.drag.kind = '';
  app.pinch = null;
  if (app.touchPts && app.touchPts.clear) app.touchPts.clear();
  if (app.tv) app.tv.classList.remove('drag');
}

function syncExamChrome() {
  document.body.classList.toggle('exam-on', !!examOpen);
  const dash = app.$('tutorDashBtn');
  if (dash) dash.hidden = !!examOpen;
  if (examOpen && window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) {
    try { window.ElytraTutor.close(true); } catch (e) { }
  }
  if (examOpen) haltTreeGesture();
  app.syncTreeMount();
}

function ensureExamRoot() {
  let root = app.$('exam');
  if (root) return root;
  root = app.el('div', { id: 'exam', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Timed exam' });
  document.body.append(root);
  return root;
}

function examStep(dir) {
  if (!examSession || examSession.status !== 'running') return;
  if (dir < 0) examSession.prev(); else examSession.next();
  renderExam();
}

function examKeyCapture(e) {
  if (!examOpen) return;
  const tag = e.target && e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  if (e.key === 'Escape') {
    e.stopPropagation();
    if (app.mb && app.mb.classList.contains('open')) app.closeModal();
    return;
  }
  if (app.mb && app.mb.classList.contains('open')) { e.stopPropagation(); return; }
  if (typing) { e.stopPropagation(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); examStep(1); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); examStep(-1); return; }
  if (examSession && examSession.status === 'running' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const it = examSession.items[examSession.index];
    if (it && it.q && it.q.type === 'mc' && /^[1-4a-dA-D]$/.test(e.key)) {
      const i = '1234'.includes(e.key) ? +e.key - 1 : 'abcd'.indexOf(e.key.toLowerCase());
      if (it.opts && i >= 0 && i < it.opts.length) {
        e.preventDefault();
        e.stopPropagation();
        examSession.answer(examSession.index, { chosen: i });
        renderExam();
        return;
      }
    }
  }
  e.stopPropagation();
}

function bindExamGuards() {
  if (bindExamGuards.done) return;
  bindExamGuards.done = true;
  document.addEventListener('keydown', examKeyCapture, true);
  const root = ensureExamRoot();
  const stop = e => { if (examOpen) e.stopPropagation(); };
  root.addEventListener('pointerdown', stop);
  root.addEventListener('pointermove', stop);
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('wheel', stop, { passive: true });
}

function markExamResultsSeen() {
  const session = examSession;
  if (!session || session.status !== 'finished' || session.resultsSeen === true) return;
  const key = session.storageKey || (window.SkillgroveExam && window.SkillgroveExam.STORAGE_KEY) || 'skilltree.exam.v1';
  let raw = null;
  try { raw = localStorage.getItem(key); }
  catch (e) { return; }
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; }
  catch (e) { return; }
  if (!data || data.sessionId !== session.id || data.status !== 'finished') return;
  if (data.resultsSeen === true) {
    session.resultsSeen = true;
    return;
  }
  data.resultsSeen = true;
  try {
    if (localStorage.getItem(key) !== raw) return;
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) { return; }
  session.resultsSeen = true;
}

function closeExamSurface() {
  const showingResults = examOpen && examSession && examSession.status === 'finished' && !!app.$('examScore');
  if (!finishExam.running && typeof app.disposeCodeRunner === 'function') app.disposeCodeRunner();
  examOpen = false;
  const root = app.$('exam');
  if (root) {
    if (typeof app.releaseFormulaTree === 'function') app.releaseFormulaTree(root);
    root.classList.remove('open');
    root.replaceChildren();
  }
  syncExamChrome();
  if (showingResults) markExamResultsSeen();
}

function installPracticeIndex(listed) {
  practiceExamMeta = {};
  Object.keys(listed || {}).forEach(id => {
    const row = listed[id] || {};
    practiceExamMeta[id] = {
      id: id,
      title: row.title || id,
      courseId: row.courseId || row.course_id || '',
      file: row.file || '',
      questionCount: row.questionCount || 0,
      doc: null
    };
  });
}

function installExamScope(spec) {
  const boxId = spec && spec.boxId;
  if (!boxId) return;
  const skills = Array.isArray(spec.skills) ? spec.skills : [];
  app.boxById[boxId] = { id: boxId, title: spec.title || boxId, skills: skills.map(skill => skill.id), children: [] };
  skills.forEach(skill => {
    if (!skill || !skill.id) return;
    app.byId[skill.id] = { id: skill.id, name: skill.name || skill.id, prereqs: [] };
    const count = Math.max(0, Math.round(Number(skill.questionCount) || 0));
    app.bankMeta[skill.id] = { file: 'banks/' + skill.id + '.json', questionCount: count, rounds: { 1: count } };
    delete app.bankCache[skill.id];
  });
  if (typeof app.invalidatePlayable === 'function') app.invalidatePlayable();
  if (typeof app.invalidateDescendantSkills === 'function') app.invalidateDescendantSkills();
  if (typeof app.invalidateGridCaches === 'function') app.invalidateGridCaches();
}

function installPracticeExams(list) {
  (list || []).forEach(row => {
    if (!row || !row.id) return;
    const doc = row.doc || null;
    practiceExamMeta[row.id] = {
      id: row.id,
      title: row.title || doc && doc.title || row.id,
      courseId: row.courseId || row.course_id || (doc && doc.course_id) || '',
      file: row.file || '',
      questionCount: row.questionCount || practicePartCount(doc),
      doc: doc
    };
  });
}

function practicePartCount(doc) {
  if (!doc || !Array.isArray(doc.questions)) return 0;
  let n = 0;
  doc.questions.forEach(q => {
    if (!q) return;
    if (q.type === 'super') n += Array.isArray(q.parts) ? q.parts.length : 0;
    else n += 1;
  });
  return n;
}

function practiceRows(doc) {
  const rows = [];
  (doc && doc.questions || []).forEach((q, index) => {
    if (!q) return;
    if (q.type === 'super') {
      (q.parts || []).forEach(part => rows.push(practiceRow(part, q, rows.length)));
    } else rows.push(practiceRow(q, null, index));
  });
  return rows;
}

function practiceRow(q, shared, index) {
  const ids = Array.isArray(q.skills) ? q.skills.map(id => String(id)) : [];
  const skills = ids.filter(Boolean).map(id => ({
    skillId: id,
    skillName: (app.byId[id] && app.byId[id].name) || id
  }));
  const skillId = skills.length ? skills[0].skillId : 'practice';
  const skillName = skills.length ? skills.map(skill => skill.skillName).join(', ') : skillId;
  const prompt = shared && shared.prompt ? shared.prompt + '\n\n' + (q.prompt || '') : (q.prompt || '');
  const question = Object.assign({}, q, { prompt: prompt });
  delete question.skills;
  delete question.parts;
  if (shared && shared.figure && !question.figure) {
    question.figure = shared.figure;
    question.figure_alt = shared.figure_alt || '';
  }
  const key = (shared && shared.id ? shared.id + ':' : '') + (q.id || index);
  return { skillId: skillId, skillName: skillName, skills: skills, question: question, key: key };
}

function examsForCourse(boxId) {
  return Object.keys(practiceExamMeta).map(id => practiceExamMeta[id]).filter(row => row && row.courseId === boxId);
}

function paintExamProgress(loaded, total) {
  const node = app.$('examLoading');
  if (!node) return;
  node.textContent = 'Loading questions ' + loaded + '/' + total;
}

function showExamLoading(loaded, total) {
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'loading';
  const wrap = app.el('div', { class: 'qwrap' });
  wrap.append(app.el('p', { id: 'examLoading', text: 'Loading questions ' + (loaded || 0) + '/' + (total || 0) }));
  wrap.append(app.el('div', { class: 'exam-actions' },
    app.el('button', { type: 'button', class: 'btn', id: 'examLoadCancel', onclick: () => cancelExamLoad() }, 'Cancel')));
  root.replaceChildren(wrap);
  syncExamChrome();
}

function showExamLoadError(text) {
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'error';
  const wrap = app.el('div', { class: 'qwrap' });
  wrap.append(app.el('p', { id: 'examLoadError', text: text }));
  wrap.append(app.el('div', { class: 'exam-actions' },
    app.el('button', { type: 'button', class: 'btn primary', id: 'examRetry', onclick: () => retryExamLoad() }, 'Retry'),
    app.el('button', { type: 'button', class: 'btn', id: 'examLoadCancel', onclick: () => cancelExamLoad() }, 'Back')));
  root.replaceChildren(wrap);
  syncExamChrome();
}

function cancelExamLoad() {
  examGen += 1;
  reviewGen += 1;
  examLaunch = null;
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) restoreExamSurface();
  else closeExamSurface();
}

function retryExamLoad() {
  const job = examLaunch;
  if (!job) { closeExamSurface(); return; }
  if (job.kind === 'practice') startPracticeExam(job.examId);
  else startCourseExam(job.boxId, job.opts || {});
}

function failExamLoad(gen, detail, lead) {
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  const text = (lead || 'The exam did not start. A question bank failed to load.') + (detail ? ' ' + detail : '');
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    examNotice(text);
    restoreExamSurface();
    return { ok: false, reason: 'load' };
  }
  examNotice('');
  showExamLoadError(text);
  return { ok: false, reason: 'load' };
}

async function readExamBank(skillId) {
  if (app.bankCache[skillId] && app.bankCache[skillId].length) return app.bankCache[skillId];
  if (examBankFetch) return examBankFetch(skillId);
  return app.fetchBank(skillId);
}

async function fetchExamBanks(ids, gen, onStep) {
  const loaded = new Map();
  const failed = [];
  let cursor = 0;
  const limit = Math.min(EXAM_FETCH_LIMIT, ids.length);
  async function one(id) {
    examFetchActive += 1;
    if (examFetchActive > examFetchPeak) examFetchPeak = examFetchActive;
    try {
      const bank = await readExamBank(id);
      if (gen !== examGen) return;
      if (!Array.isArray(bank) || !bank.length) failed.push(id);
      else loaded.set(id, bank);
    } catch (e) {
      if (gen !== examGen) return;
      failed.push(id);
    } finally {
      examFetchActive = Math.max(0, examFetchActive - 1);
    }
    if (gen === examGen && onStep) onStep();
  }
  async function worker() {
    while (gen === examGen) {
      const i = cursor;
      cursor += 1;
      if (i >= ids.length) return;
      await one(ids[i]);
    }
  }
  if (limit > 0) await Promise.all(Array.from({ length: limit }, () => worker()));
  return { loaded: loaded, failed: failed };
}

function restoreExamSurface() {
  if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    examOpen = true;
    renderExam();
  } else closeExamSurface();
}

function paintExamTimer() {
  const node = app.$('examTime');
  if (!node || !examSession) return;
  node.textContent = formatExamDuration(examSession.remainingMs());
}

function examCallbacks() {
  return {
    grade: app.gradePrepared,
    onTick() {
      if (!examSession || examSession.status !== 'running' || !examOpen) return;
      paintExamTimer();
    },
    onExpire() {
      finishExam('timeout');
    }
  };
}

function courseExamPools(boxId) {
  return app.getBoxDescendantSkills(boxId).filter(app.isPlayable).map(id => {
    const questions = app.bankCache[id];
    if (!questions || !questions.length) return null;
    const skill = app.byId[id];
    return { skillId: id, skillName: skill ? skill.name : id, questions: questions.slice() };
  }).filter(Boolean);
}

function prepareExamItem(row, i) {
  const prepared = app.prepareQ(row.question);
  const item = {
    key: (row.key || row.skillId || 'q') + '#' + i,
    skillId: row.skillId,
    skillName: row.skillName || row.skillId,
    q: prepared.q,
    perm: prepared.perm || null,
    opts: prepared.opts || null,
    ci: prepared.ci == null ? null : prepared.ci,
    reasonPerm: prepared.reasonPerm || null,
    chosen: null,
    picks: [],
    text: prepared.text || '',
    reason: null,
    flagged: false,
    touched: false
  };
  if (row.skills && row.skills.length) item.skills = row.skills.map(skill => ({
    skillId: String(skill.skillId),
    skillName: skill.skillName || String(skill.skillId)
  }));
  return item;
}

function examEntries(skillIds, failedIds) {
  return skillIds.map(id => ({
    skillId: id,
    skillName: (app.byId[id] && app.byId[id].name) || id,
    questionCount: failedIds.has(id) ? 0 : ((app.bankMeta[id] && app.bankMeta[id].questionCount) || 0)
  }));
}

async function startCourseExam(boxId, opts) {
  opts = opts || {};
  if (!window.SkillgroveExam) {
    examNotice('The exam runner did not load, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  if (!app.dataReady || !app.boxById[boxId]) {
    examNotice('That course is not available, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  const skillIds = app.getBoxDescendantSkills(boxId).filter(app.isPlayable);
  if (!skillIds.length) {
    examNotice('This scope has no playable skills yet, so the exam did not start.');
    return { ok: false, reason: 'empty' };
  }
  if (examLocked()) {
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  const gen = ++examGen;
  examFetchPeak = 0;
  const requested = Math.max(1, Math.round(Number(opts.count) || 20));
  examLaunch = { kind: 'course', boxId: boxId, opts: Object.assign({ count: requested }, opts) };
  await Promise.resolve();
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  app.closeModal();
  const failedIds = new Set();
  const readyBanks = new Map();
  skillIds.forEach(id => {
    if (app.bankCache[id] && app.bankCache[id].length) readyBanks.set(id, app.bankCache[id]);
  });
  const catalogTotal = examEntries(skillIds, failedIds).reduce((sum, row) => sum + row.questionCount, 0);
  const target = Math.min(requested, catalogTotal);
  showExamLoading(0, target);
  const paint = () => {
    if (gen !== examGen || !window.SkillgroveExam) return;
    const plan = window.SkillgroveExam.planEvenly(examEntries(skillIds, failedIds), requested);
    let ready = 0;
    plan.rows.forEach(row => { if (row.take > 0 && readyBanks.has(row.skillId)) ready += row.take; });
    paintExamProgress(ready, plan.total || target);
  };
  let guard = 0;
  let sampled = [];
  while (gen === examGen && guard < skillIds.length + 2) {
    guard += 1;
    const plan = window.SkillgroveExam.planEvenly(examEntries(skillIds, failedIds), requested);
    const need = [];
    plan.rows.forEach(row => {
      if (row.take > 0 && !readyBanks.has(row.skillId)) need.push(row.skillId);
    });
    paint();
    if (!need.length) {
      if (failedIds.size && plan.total < target) return failExamLoad(gen, '');
      const pools = plan.rows.filter(row => row.take > 0).map(row => ({
        skillId: row.skillId,
        skillName: row.skillName,
        questions: readyBanks.get(row.skillId).slice()
      }));
      sampled = window.SkillgroveExam.sampleEvenly(pools, requested);
      if (failedIds.size && sampled.length < target) return failExamLoad(gen, '');
      break;
    }
    const batch = await fetchExamBanks(need, gen, paint);
    if (gen !== examGen) return { ok: false, reason: 'stale' };
    let progressed = false;
    batch.failed.forEach(id => {
      if (!failedIds.has(id)) { failedIds.add(id); progressed = true; }
    });
    batch.loaded.forEach((bank, id) => {
      readyBanks.set(id, bank);
      progressed = true;
    });
    if (!progressed) return failExamLoad(gen, '');
  }
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  if (examLocked()) {
    examNotice(examLockMessage());
    restoreExamSurface();
    return { ok: false, reason: 'locked' };
  }
  if (!sampled.length) {
    examNotice('This scope has no questions to sample, so the exam did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'empty' };
  }
  const items = sampled.map(prepareExamItem);
  let timeLimitMs = Number(opts.timeLimitMs);
  if (!Number.isFinite(timeLimitMs) || timeLimitMs <= 0) {
    const minutes = examMinutesPerQuestion(opts.minutesPerQuestion);
    timeLimitMs = Math.round(minutes * 60 * 1000 * items.length);
  }
  const box = app.boxById[boxId];
  const session = window.SkillgroveExam.create(items, Object.assign({
    title: ((box && box.title) || 'Course') + ' exam',
    source: { kind: 'course', boxId: boxId },
    timeLimitMs: timeLimitMs
  }, examCallbacks()));
  examSession = session;
  examTimerHidden = false;
  if (!session.start()) {
    if (typeof session.dispose === 'function') session.dispose();
    examSession = null;
    closeExamSurface();
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  examOpen = true;
  renderExam();
  if (items.length < requested) examNotice('Only ' + items.length + ' questions were available in this scope.');
  else examNotice('');
  return { ok: true, count: items.length, reason: '' };
}

function catalogReadyForReview() {
  return !!app.dataReady && !reviewHoldCatalog;
}

async function fetchPracticeDoc(examId) {
  const meta = practiceExamMeta[examId];
  if (!meta) throw new Error('missing practice exam');
  if (practiceFetch) return practiceFetch(examId, meta);
  if (meta.doc) return meta.doc;
  if (!meta.file) throw new Error('missing practice exam');
  const res = await fetch(app.BASE_URL + meta.file);
  if (!res.ok) throw new Error(meta.file + ': ' + res.status);
  const doc = await res.json();
  meta.doc = doc;
  return doc;
}

async function startPracticeExam(examId) {
  if (!window.SkillgroveExam) {
    examNotice('The exam runner did not load, so the exam did not start.');
    return { ok: false, reason: 'not-ready' };
  }
  const meta = practiceExamMeta[examId];
  if (!meta) {
    examNotice('That practice exam is not available, so the exam did not start.');
    return { ok: false, reason: 'missing' };
  }
  if (examLocked()) {
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  const gen = ++examGen;
  examLaunch = { kind: 'practice', examId: examId };
  await Promise.resolve();
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  app.closeModal();
  const total = meta.questionCount || practicePartCount(meta.doc) || 1;
  showExamLoading(0, total);
  let doc = null;
  try {
    doc = await fetchPracticeDoc(examId);
  } catch (e) {
    if (gen !== examGen) return { ok: false, reason: 'stale' };
    return failExamLoad(gen, '', 'The practice exam did not load.');
  }
  if (gen !== examGen) return { ok: false, reason: 'stale' };
  if (!app.dataReady) {
    examNotice('The course catalog is not ready, so the exam did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'early' };
  }
  const rows = practiceRows(doc);
  if (!rows.length) {
    examNotice('This practice exam has no questions, so it did not start.');
    restoreExamSurface();
    return { ok: false, reason: 'empty' };
  }
  paintExamProgress(rows.length, rows.length);
  const items = rows.map(prepareExamItem);
  const minutes = examMinutesPerQuestion(1.5);
  const session = window.SkillgroveExam.create(items, Object.assign({
    title: (doc && doc.title) || meta.title || 'Practice exam',
    source: { kind: 'practice', examId: examId, courseId: meta.courseId || (doc && doc.course_id) || '' },
    timeLimitMs: Math.round(minutes * 60 * 1000 * items.length)
  }, examCallbacks()));
  examSession = session;
  examTimerHidden = false;
  if (!session.start()) {
    if (typeof session.dispose === 'function') session.dispose();
    examSession = null;
    closeExamSurface();
    examNotice(examLockMessage());
    return { ok: false, reason: 'locked' };
  }
  examOpen = true;
  renderExam();
  examNotice('');
  return { ok: true, count: items.length, reason: '' };
}

function practicePartKey(key) {
  const text = key == null ? '' : String(key);
  const cut = text.lastIndexOf('#');
  if (cut <= 0) return text;
  return /^\d+$/.test(text.slice(cut + 1)) ? text.slice(0, cut) : text;
}

function applyPracticeTags(session, doc) {
  if (!session || !doc || !catalogReadyForReview()) return;
  const byKey = new Map();
  practiceRows(doc).forEach(row => { if (row && row.key) byKey.set(row.key, row); });
  session.items.forEach(item => {
    const row = byKey.get(practicePartKey(item && item.key));
    if (!row || !row.skills || !row.skills.length) return;
    item.skills = row.skills.map(skill => ({
      skillId: skill.skillId,
      skillName: (app.byId[skill.skillId] && app.byId[skill.skillId].name) || skill.skillName
    }));
    item.skillId = item.skills[0].skillId;
    item.skillName = item.skills.map(skill => skill.skillName).join(', ');
  });
}

async function commitReviewLabels(session, gen) {
  if (gen !== reviewGen || !catalogReadyForReview() || !session || !session.id || !window.SkillgroveExam) return false;
  const key = window.SkillgroveExam.STORAGE_KEY;
  let raw = '';
  try { raw = localStorage.getItem(key) || ''; } catch (e) { return false; }
  if (!raw) return false;
  let data = null;
  try { data = JSON.parse(raw); } catch (e) { return false; }
  const fill = (record) => {
    if (!record || record.version !== 1 || record.sessionId !== session.id || record.status !== 'finished') return false;
    let changed = false;
    (record.questions || []).forEach(q => {
      if (!q || !q.skillId || q.skillName) return;
      const name = app.byId[q.skillId] && app.byId[q.skillId].name;
      if (!name || name === q.skillId) return;
      q.skillName = name;
      changed = true;
    });
    return changed;
  };
  if (!fill(data)) return false;
  if (reviewGate) await reviewGate;
  if (gen !== reviewGen || !catalogReadyForReview()) return false;
  let again = '';
  try { again = localStorage.getItem(key) || ''; } catch (e) { return false; }
  let current = null;
  try { current = again ? JSON.parse(again) : null; } catch (e) { return false; }
  if (!fill(current)) return false;
  try { localStorage.setItem(key, JSON.stringify(current)); } catch (e) { return false; }
  return true;
}

function reviewStorage() {
  try { return localStorage.getItem(window.SkillgroveExam.STORAGE_KEY) || ''; }
  catch (e) { return ''; }
}

function dismissReview() {
  reviewGen += 1;
  closeExamSurface();
}

async function openExamReview() {
  const gen = ++reviewGen;
  const before = reviewStorage();
  examOpen = true;
  const root = ensureExamRoot();
  root.classList.add('open');
  root.dataset.state = 'review-loading';
  root.replaceChildren(app.el('div', { class: 'qwrap', id: 'examReviewPage' },
    app.el('p', { id: 'examReviewStatus', text: 'Loading review…' }),
    app.el('button', { type: 'button', class: 'btn', id: 'examReviewCancel', onclick: () => dismissReview() }, 'Back')));
  syncExamChrome();
  const loaded = loadStoredExam();
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
  const session = loaded && loaded.session;
  if (session && session.status === 'running') {
    if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: false };
    examSession = session;
    renderExam();
    return { ok: true, reason: 'running', saved: reviewStorage() !== before };
  }
  if (!session || session.status !== 'finished') {
    if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: false };
    root.dataset.state = 'review';
    root.replaceChildren(app.el('div', { class: 'qwrap', id: 'examReviewPage' },
      app.el('p', { id: 'examReviewEmpty', text: 'No saved exam to review.' }),
      app.el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => dismissReview() }, 'Back to the tree')));
    return { ok: false, reason: 'empty', saved: reviewStorage() !== before };
  }
  examSession = session;
  const source = session.source || {};
  if (source.kind === 'practice' && source.examId) {
    try {
      const doc = await fetchPracticeDoc(source.examId);
      if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
      applyPracticeTags(session, doc);
    } catch (e) {
      if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
      root.dataset.state = 'review';
      root.replaceChildren(app.el('div', { class: 'qwrap', id: 'examReviewPage' },
        app.el('p', { id: 'examReviewError', text: 'The review did not load. Nothing was saved.' }),
        app.el('button', { type: 'button', class: 'btn primary', id: 'examReviewRetry', onclick: () => openExamReview() }, 'Retry'),
        app.el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => dismissReview() }, 'Back to the tree')));
      return { ok: false, reason: 'load', saved: reviewStorage() !== before };
    }
  }
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: reviewStorage() !== before };
  const wrote = await commitReviewLabels(session, gen);
  if (gen !== reviewGen) return { ok: false, reason: 'stale', saved: wrote };
  renderExam();
  const page = app.$('exam');
  if (page) page.dataset.state = 'review';
  return { ok: true, reason: catalogReadyForReview() ? '' : 'early', saved: !!wrote };
}

function examLockMessage() {
  return (window.SkillgroveExam && window.SkillgroveExam.LOCK_MESSAGE) || 'This exam is open in another tab. Close it there to continue here.';
}

function examLocked() {
  return !!(window.SkillgroveExam && window.SkillgroveExam.lockHeldByOther && window.SkillgroveExam.lockHeldByOther());
}

function loadStoredExam() {
  if (!window.SkillgroveExam || !window.SkillgroveExam.loadExam) {
    return { ok: false, discarded: false, reason: 'empty', session: null, expired: false };
  }
  return window.SkillgroveExam.loadExam(examCallbacks());
}

function applyLoadedExam(loaded) {
  if (!loaded) return null;
  if (loaded.reason === 'locked') {
    examNotice(examLockMessage());
    return null;
  }
  if (loaded.discarded) {
    examNotice('The saved exam was discarded (' + loaded.reason + ').');
    if (examSession && (examSession.status === 'running' || examSession.status === 'finished')) return examSession;
    examSession = null;
    return null;
  }
  if (loaded.reason === 'empty' && examSession && (examSession.status === 'running' || examSession.status === 'finished')) {
    if (examSession.status === 'running' && examSession.remainingMs() <= 0) finishExam('timeout');
    return examSession;
  }
  if (examSession && loaded.session && examSession.id === loaded.session.id && (examSession.status === 'running' || examSession.status === 'finished')) {
    if (loaded.expired && examSession.status === 'running') finishExam('timeout');
    return examSession;
  }
  examSession = loaded.session || null;
  if (loaded.expired && examSession && examSession.status === 'running') finishExam('timeout');
  return examSession;
}

function showLiveExam() {
  if (!examSession || (examSession.status !== 'running' && examSession.status !== 'finished')) return false;
  examTimerHidden = false;
  examOpen = true;
  renderExam();
  return true;
}

function resumeStoredExam() {
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  if (showLiveExam()) return;
  const session = applyLoadedExam(loadStoredExam());
  if (!session) {
    if (examOpen) closeExamSurface();
    return;
  }
  showLiveExam();
}

function beginNewExam(boxId) {
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  examGen += 1;
  closeExamSurface();
  if (examSession && typeof examSession.dispose === 'function') examSession.dispose();
  examSession = null;
  if (window.SkillgroveExam && window.SkillgroveExam.clearExam) window.SkillgroveExam.clearExam();
  openExamSetupForm(boxId || (app.mEl && app.mEl.dataset.examCourse) || '');
}

function openExamSetup(boxId) {
  app.closeTreeScope();
  if (examLocked()) {
    examNotice(examLockMessage());
    return;
  }
  const session = applyLoadedExam(loadStoredExam());
  if (!session) {
    openExamSetupForm(boxId);
    return;
  }
  if (session.status === 'running') {
    app.openModal({
      title: 'Exam in progress',
      body: app.el('p', { text: 'A timed exam is still running on this device. The timer keeps going while you are away from it.' }),
      actions: [
        { label: 'Resume', kind: 'primary', id: 'examResume', onClick: () => resumeStoredExam() },
        { label: 'Replace', id: 'examReplace', onClick: () => beginNewExam(boxId) }
      ]
    });
    app.mEl.dataset.examCourse = boxId;
    return;
  }
  const timedOut = session.result && session.result.reason === 'timeout';
  app.openModal({
    title: timedOut ? 'Time ran out' : 'Submitted',
    body: app.el('p', { id: 'examEntryState', text: timedOut ? 'Time ran out' : 'Submitted' }),
    actions: [
      { label: 'Review results', kind: 'primary', id: 'examReviewResults', onClick: () => openExamReview() },
      { label: 'Start new exam', id: 'examStartNew', onClick: () => beginNewExam(boxId) }
    ]
  });
  app.mEl.dataset.examCourse = boxId;
}

function openExamSetupForm(boxId) {
  const box = app.boxById[boxId];
  if (!box) { examNotice('That course is not available.'); return; }
  const units = (box.children || []).map(id => app.boxById[id]).filter(Boolean);
  const body = app.el('div', { id: 'examSetup' });
  body.append(app.el('p', { text: 'Questions are sampled across the playable skills in the scope you pick. Coming-soon skills are skipped. This does not change mastery.' }));
  const scope = app.el('fieldset', { class: 'exam-field' });
  scope.append(app.el('legend', { text: 'Scope' }));
  const full = app.el('input', { type: 'radio', name: 'examScope', value: 'full' });
  full.checked = true;
  scope.append(app.el('label', {}, full, ' Full course'));
  units.forEach(unit => {
    scope.append(app.el('label', {}, app.el('input', { type: 'radio', name: 'examScope', value: unit.id }), ' ' + (unit.title || unit.id)));
  });
  const counts = app.el('fieldset', { class: 'exam-field' });
  counts.append(app.el('legend', { text: 'Questions' }));
  [10, 20, 30].forEach(n => {
    const input = app.el('input', { type: 'radio', name: 'examCount', value: String(n) });
    if (n === 20) input.checked = true;
    counts.append(app.el('label', {}, input, ' ' + n));
  });
  const minutes = app.el('input', { id: 'examMinutes', type: 'number', min: '0.5', max: '10', step: '0.5', value: '1.5', 'aria-label': 'Minutes per question' });
  const preview = app.el('p', { class: 'kv', id: 'examTimePreview' });
  const paint = () => {
    const countEl = body.querySelector('input[name="examCount"]:checked');
    const count = countEl ? Number(countEl.value) : 20;
    const per = examMinutesPerQuestion(minutes.value);
    const total = Math.round(count * per * 10) / 10;
    preview.textContent = count + ' questions · ' + total + ' minutes at ' + per + ' min each';
  };
  minutes.addEventListener('input', paint);
  counts.addEventListener('change', paint);
  body.append(scope, counts, app.el('label', { class: 'exam-minutes', for: 'examMinutes' }, 'Minutes per question'), minutes, preview);
  paint();
  appendPracticeChoices(body, boxId);
  body.append(app.el('button', { type: 'button', class: 'btn primary', id: 'examStart', onclick: () => beginFromSetup(boxId) }, 'Start exam'));
  app.openModal({ title: (box.title || 'Course') + ' exam', body, wide: true, actions: [{ label: 'Cancel', id: 'examCancel' }] });
}

function appendPracticeChoices(body, boxId) {
  const rows = examsForCourse(boxId);
  if (!rows.length) return;
  const list = app.el('fieldset', { class: 'exam-field', id: 'examPracticeList' });
  list.append(app.el('legend', { text: 'Practice exams' }));
  rows.forEach(row => {
    list.append(app.el('button', {
      type: 'button', class: 'btn exam-practice', 'data-practice': row.id,
      onclick: () => { startPracticeExam(row.id); }
    }, row.title || row.id));
  });
  body.append(list);
}

function beginFromSetup(boxId) {
  const setup = app.$('examSetup');
  let scopeId = boxId;
  let opts = null;
  if (setup) {
    const scopeEl = setup.querySelector('input[name="examScope"]:checked');
    const countEl = setup.querySelector('input[name="examCount"]:checked');
    const minutesEl = app.$('examMinutes');
    scopeId = scopeEl && scopeEl.value && scopeEl.value !== 'full' ? scopeEl.value : boxId;
    const count = countEl ? Number(countEl.value) : 20;
    opts = { count: count || 20, minutesPerQuestion: examMinutesPerQuestion(minutesEl ? minutesEl.value : 1.5) };
  } else if (examLaunch && examLaunch.kind === 'course') {
    scopeId = examLaunch.boxId;
    opts = examLaunch.opts;
  } else return;
  return startCourseExam(scopeId, opts || {});
}

function leaveExam() {
  closeExamSurface();
  if (examSession && examSession.status === 'running') app.toast('The exam timer keeps running. Open Exam on the course to resume.');
}

function confirmSubmitExam() {
  if (!examSession || examSession.status !== 'running') return;
  const items = examSession.items;
  const unanswered = items.filter(it => !window.SkillgroveExam.itemAnswered(it)).length;
  const flagged = items.filter(it => it.flagged).length;
  const flagText = flagged === 1 ? '1 is flagged.' : flagged + ' are flagged.';
  app.openModal({
    title: 'Submit exam?',
    body: app.el('p', { id: 'examConfirm', text: unanswered + ' of ' + items.length + ' questions are unanswered. ' + flagText }),
    actions: [
      { label: 'Submit', kind: 'primary', id: 'examConfirmSubmit', onClick: () => finishExam('submit') },
      { label: 'Keep working', id: 'examConfirmCancel' }
    ]
  });
}

function finishExamNow(reason) {
  const why = reason === 'timeout' ? 'timeout' : 'submit';
  if (examSession && examSession.status === 'running' && typeof examSession.finish === 'function') {
    examSession.finish(why);
  }
  if (app.$('examConfirm') && app.mb && app.mb.classList.contains('open')) app.closeModal();
  if (why === 'timeout' && !examOpen) return;
  if (examOpen && examSession) renderExam();
}

function finishExam(reason) {
  if (app.$('examLoading') || finishExam.running) return;
  const items = examSession && examSession.items;
  const hasCode = !!(items && items.some(it => it && it.q && it.q.type === 'code'));
  // Existing exams have no code items. Keep that path synchronous so submit
  // and timeout still finish in the same turn the tests already expect.
  if (!hasCode || typeof app.gradeCodeItems !== 'function') {
    finishExamNow(reason);
    return;
  }
  finishExam.running = true;
  return Promise.resolve()
    .then(() => app.gradeCodeItems(items))
    .catch(() => { /* a failed code run grades as incorrect */ })
    .then(() => { finishExamNow(reason); })
    .finally(() => {
      finishExam.running = false;
      if (!examOpen && typeof app.disposeCodeRunner === 'function') app.disposeCodeRunner();
    });
}

function renderExamQuestion(wrap, session) {
  const n = session.items.length;
  const index = session.index;
  const it = session.items[index];
  const bar = app.el('div', { class: 'exam-bar' });
  bar.append(app.el('button', { type: 'button', class: 'btn small', id: 'examLeave', onclick: leaveExam }, 'Leave'));
  bar.append(app.el('h2', { id: 'examTitle', text: session.title }));
  const time = app.el('span', { id: 'examTime', class: 'exam-time' + (examTimerHidden ? ' sr' : ''), role: 'timer' });
  time.textContent = formatExamDuration(session.remainingMs());
  bar.append(time);
  bar.append(app.el('button', {
    type: 'button', class: 'btn small', id: 'examTimerToggle', 'aria-pressed': examTimerHidden ? 'true' : 'false',
    onclick: () => { examTimerHidden = !examTimerHidden; renderExam(); }
  }, examTimerHidden ? 'Show timer' : 'Hide timer'));
  bar.append(app.el('button', {
    type: 'button', class: 'btn small' + (it.flagged ? ' hot' : ''), id: 'examFlag', 'aria-pressed': it.flagged ? 'true' : 'false',
    onclick: () => { session.flag(index); renderExam(); }
  }, it.flagged ? 'Flagged' : 'Flag'));
  bar.append(app.el('button', { type: 'button', class: 'btn primary', id: 'examSubmit', onclick: confirmSubmitExam }, 'Submit'));
  wrap.append(bar);
  const grid = app.el('div', { class: 'exam-grid', id: 'examGrid', role: 'navigation', 'aria-label': 'Questions' });
  session.items.forEach((item, i) => {
    const answered = window.SkillgroveExam.itemAnswered(item);
    let cls = 'exam-cell';
    if (i === index) cls += ' cur';
    if (answered) cls += ' answered';
    if (item.flagged) cls += ' flagged';
    const label = 'Question ' + (i + 1) + (item.flagged ? ', flagged' : '') + (answered ? ', answered' : ', unanswered');
    grid.append(app.el('button', {
      type: 'button', class: cls, 'data-i': String(i), 'aria-label': label, 'aria-current': i === index ? 'true' : 'false',
      onclick: () => { session.go(i); renderExam(); }
    }, String(i + 1)));
  });
  wrap.append(grid);
  wrap.append(app.el('div', { class: 'exam-actions' },
    app.el('button', { type: 'button', class: 'btn', id: 'examPrev', disabled: index === 0, onclick: () => { session.prev(); renderExam(); } }, 'Previous'),
    app.el('button', { type: 'button', class: 'btn', id: 'examNext', disabled: index === n - 1, onclick: () => { session.next(); renderExam(); } }, 'Next')));
  const card = app.el('div', { class: 'qcard' });
  card.append(app.el('div', { class: 'qn', id: 'examQn', tabindex: '-1', text: 'Question ' + (index + 1) + ' of ' + n }));
  const fig = app.figureNode(it.q);
  if (fig) card.append(fig);
  card.append(app.el('p', { class: 'qp', math: it.q.prompt, id: 'qPrompt', 'data-qid': it.q.id || '' }));
  try {
    app.fillQuestionBody(card, it, {
      reveal: false,
      showCheck: false,
      focusInput: false,
      onMC: i => { session.answer(index, { chosen: i }); renderExam(); },
      onMulti: i => {
        const picks = it.picks.slice();
        const at = picks.indexOf(i);
        if (at >= 0) picks.splice(at, 1); else picks.push(i);
        session.answer(index, { picks: picks });
        renderExam();
      },
      onMove: (i, dir) => {
        const perm = it.perm.slice();
        const j = i + dir;
        if (j < 0 || j >= perm.length) return;
        const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
        session.answer(index, { perm: perm, touched: true });
        renderExam();
      },
      onErrorStep: i => { session.answer(index, { chosen: i }); renderExam(); },
      onReason: i => { session.answer(index, { reason: i }); renderExam(); },
      onText: value => {
        session.answer(index, { text: value });
        // formulaLatex is session-only display state. The persisted answer is it.text.
        if (it.formulaLatex) session.items[index].formulaLatex = it.formulaLatex;
        syncExamCell(index);
      }
    });
  } catch (e) {
    card.append(app.el('div', { class: 'note warn', text: 'This question could not be shown.' }));
  }
  wrap.append(card);
}

function renderExamResults(wrap, session) {
  const result = session.result;
  const card = app.el('div', { class: 'qcard result' });
  card.append(app.el('div', { class: 'qn', text: 'Exam results' }));
  card.append(app.el('h2', { id: 'examTitle', text: session.title }));
  if (result.reason === 'timeout') card.append(app.el('div', { class: 'note warn', id: 'examTimeout', text: 'Time is up. The exam was submitted.' }));
  const pct = result.total ? Math.round(100 * result.correct / result.total) : 0;
  card.append(app.el('div', { class: 'big', id: 'examScore', text: result.correct + ' / ' + result.total }));
  card.append(app.el('p', { id: 'examPercent', text: pct + '%' }));
  card.append(app.el('p', { id: 'examTimeUsed', text: 'Time used: ' + formatExamDuration(result.timeUsedMs) + ' of ' + formatExamDuration(result.timeLimitMs) }));
  card.append(app.el('button', { type: 'button', class: 'btn', id: 'examClose', onclick: () => closeExamSurface() }, 'Back to the tree'));
  wrap.append(card);
  const missed = app.el('div', { class: 'qcard', id: 'examMissed' });
  missed.append(app.el('h3', { text: 'Missed skills' }));
  if (!result.missedSkills.length) missed.append(app.el('p', { text: 'No missed skills.' }));
  else {
    const list = app.el('div', { class: 'exam-miss' });
    result.missedSkills.forEach(row => {
      list.append(app.el('button', {
        type: 'button', class: 'btn small exam-skill-link', 'data-skill': row.skillId,
        onclick: () => openSkillFromExam(row.skillId)
      }, row.skillName + ' · ' + row.missed + ' missed'));
    });
    missed.append(list);
  }
  wrap.append(missed);
  const review = app.el('div', { id: 'examReview' });
  review.append(app.el('h3', { style: 'margin:18px 0 8px;font-size:14px;color:var(--ink2)', text: 'Explanations' }));
  result.items.forEach((it, i) => {
    const names = it.skills && it.skills.length
      ? it.skills.map(skill => skill.skillName || skill.skillId).join(', ')
      : (it.skillName || it.skillId);
    const label = names + (it.flagged ? ' · flagged' : '');
    review.append(app.questionExplanation(it, i, label));
    if (it.skills && it.skills.length) {
      const links = app.el('div', { class: 'exam-miss' });
      it.skills.forEach(skill => {
        links.append(app.el('button', {
          type: 'button', class: 'btn small exam-skill-link', 'data-skill': skill.skillId,
          onclick: () => openSkillFromExam(skill.skillId)
        }, skill.skillName || skill.skillId));
      });
      review.append(links);
    }
  });
  wrap.append(review);
}

function renderExam() {
  if (window.SkillgroveLazy && typeof app.ensureQuizRuntime === 'function' && !window.SkillgroveLazy.loaded('katex')) {
    const items = examSession && examSession.items;
    return app.ensureQuizRuntime(items).then(() => renderExam());
  }
  const session = examSession;
  const root = ensureExamRoot();
  if (!session) { closeExamSurface(); return; }
  bindExamGuards();
  root.classList.toggle('open', !!examOpen);
  root.dataset.state = session.result ? 'results' : 'running';
  root.setAttribute('aria-label', session.result ? 'Exam results' : 'Timed exam');
  const marker = session.result ? -2 : session.index;
  const wrap = app.el('div', { class: 'qwrap', id: session.result ? 'examReviewPage' : 'examRun' });
  if (session.result) renderExamResults(wrap, session);
  else renderExamQuestion(wrap, session);
  root.replaceChildren(wrap);
  if (renderExam.marker !== marker) root.scrollTop = 0;
  renderExam.marker = marker;
  syncExamChrome();
  if (!session.result) paintExamTimer();
  if (examOpen && session.status === 'finished') markExamResultsSeen();
}

function openSkillFromExam(id) {
  closeExamSurface();
  if (!app.byId[id]) { app.toast('That skill is no longer in the tree.'); return; }
  if (!app.selectionIsAll() && !app.skillInSelection(id)) {
    const next = new Set(app.selectedBoxes);
    (app.skillToBoxes[id] || []).forEach(boxId => {
      let cur = boxId;
      const seen = new Set();
      while (cur && !seen.has(cur)) { seen.add(cur); next.add(cur); cur = app.parentOfBox[cur]; }
    });
    if (next.size) app.setScope([...next]);
  }
  app.selectSkill(id, true);
}

function resumeSavedExam() {
  if (examResumed || app.profileStandalone()) return;
  examResumed = true;
  if (!window.SkillgroveExam) return;
  let loaded;
  try { loaded = loadStoredExam(); }
  catch (e) {
    examNotice('The saved exam could not be read, so it was discarded.');
    return;
  }
  const session = applyLoadedExam(loaded);
  if (examLocked()) {
    examNotice(examLockMessage());
    if (examSession && examSession.status === 'running') {
      if (window.SkillgroveExam.releaseLock) window.SkillgroveExam.releaseLock({ storageKey: examSession.storageKey });
      if (typeof examSession.dispose === 'function') examSession.dispose();
      examSession = null;
    }
    if (examOpen) closeExamSurface();
    return;
  }
  if (!session) return;
  const showFinished = session.status === 'finished' && !(loaded && loaded.expired) && session.resultsSeen !== true;
  if (session.status === 'running' || showFinished) showLiveExam();
}

function syncExamCell(index) {
  const session = examSession;
  if (!session || !session.items[index] || !window.SkillgroveExam) return;
  const cell = document.querySelector('#examGrid button[data-i="' + index + '"]');
  if (!cell) return;
  const item = session.items[index];
  const answered = window.SkillgroveExam.itemAnswered(item);
  cell.classList.toggle('answered', answered);
  cell.setAttribute('aria-label', 'Question ' + (index + 1) + (item.flagged ? ', flagged' : '') + (answered ? ', answered' : ', unanswered'));
}

function bindExamRemote() {
  if (bindExamRemote.done || !window.SkillgroveExam) return;
  bindExamRemote.done = true;
  window.SkillgroveExam.onRemote = function (info) {
    if (!info) return;
    if (info.locked) {
      if (!examSession || examSession.status !== 'running') return;
      if (info.key && examSession.storageKey && info.key !== examSession.storageKey) return;
      examNotice(examLockMessage());
      if (window.SkillgroveExam.releaseLock) window.SkillgroveExam.releaseLock({ storageKey: examSession.storageKey });
      if (typeof examSession.dispose === 'function') examSession.dispose();
      examSession = null;
      if (examOpen) closeExamSurface();
      return;
    }
    if (!info.finished || !examSession || examSession.status !== 'running') return;
    if (info.finished.sessionId !== examSession.id) return;
    if (typeof examSession.adoptFinished === 'function') examSession.adoptFinished(info.finished);
    if (examOpen) renderExam();
  };
}
bindExamRemote();

function resetTimedExam() {
  examGen += 1;
  reviewGen += 1;
  if (examSession && typeof examSession.dispose === 'function') examSession.dispose();
  examSession = null;
  closeExamSurface();
  if (window.SkillgroveExam && window.SkillgroveExam.clearExam) window.SkillgroveExam.clearExam();
  if (app.mb && app.mb.classList.contains('open')) app.closeModal();
  examNotice('');
}

function examSnapshot() {
  const session = examSession;
  if (!session) return null;
  return {
    open: examOpen,
    status: session.status,
    index: session.index,
    title: session.title,
    remainingMs: session.remainingMs(),
    endsAt: session.endsAt,
    startedAt: session.startedAt,
    flagged: session.items.map(it => !!it.flagged),
    answered: session.items.map(it => window.SkillgroveExam.itemAnswered(it)),
    chosen: session.items.map(it => it.chosen),
    skillIds: session.items.map(it => it.skillId),
    source: session.source,
    timers: window.SkillgroveExam.timerCount(),
    result: session.result ? {
      correct: session.result.correct,
      total: session.result.total,
      reason: session.result.reason,
      missed: session.result.missedSkills.map(row => row.skillId)
    } : null
  };
}

function masterySnapshot() {
  return JSON.stringify({
    skills: app.progress.skills,
    bestAttempts: app.progress.bestAttempts || null,
    todo: app.progress.todo || null,
    timing: app.timing
  });
}

app.applyLoadedExam = applyLoadedExam;
app.beginNewExam = beginNewExam;
app.bindExamGuards = bindExamGuards;
app.cancelExamLoad = cancelExamLoad;
app.courseExamPools = courseExamPools;
Object.defineProperty(app, "examBankFetch", {
    get: function () { return examBankFetch; },
    set: function (v) { examBankFetch = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "examFetchActive", {
    get: function () { return examFetchActive; },
    set: function (v) { examFetchActive = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "examFetchPeak", {
    get: function () { return examFetchPeak; },
    set: function (v) { examFetchPeak = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "examOpen", {
    get: function () { return examOpen; },
    set: function (v) { examOpen = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "examResumed", {
    get: function () { return examResumed; },
    set: function (v) { examResumed = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "examSession", {
    get: function () { return examSession; },
    set: function (v) { examSession = v; },
    enumerable: true,
    configurable: true
  });
app.examSnapshot = examSnapshot;
app.finishExam = finishExam;
app.installExamScope = installExamScope;
app.installPracticeExams = installPracticeExams;
app.installPracticeIndex = installPracticeIndex;
app.loadStoredExam = loadStoredExam;
app.masterySnapshot = masterySnapshot;
app.openExamReview = openExamReview;
app.openExamSetup = openExamSetup;
Object.defineProperty(app, "practiceFetch", {
    get: function () { return practiceFetch; },
    set: function (v) { practiceFetch = v; },
    enumerable: true,
    configurable: true
  });
app.renderExam = renderExam;
app.resetTimedExam = resetTimedExam;
app.resumeSavedExam = resumeSavedExam;
app.resumeStoredExam = resumeStoredExam;
Object.defineProperty(app, "reviewGate", {
    get: function () { return reviewGate; },
    set: function (v) { reviewGate = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "reviewHoldCatalog", {
    get: function () { return reviewHoldCatalog; },
    set: function (v) { reviewHoldCatalog = v; },
    enumerable: true,
    configurable: true
  });
app.startCourseExam = startCourseExam;
app.startPracticeExam = startPracticeExam;
app.syncExamCell = syncExamCell;
});
