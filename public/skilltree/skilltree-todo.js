/* Skill Tree — To-do list and exam dates edited from the plan.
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


/* ====================== to-do list ====================== */
/* Marks follow the five tiers: 0 Unpracticed, P Practiced, 1 Level 1, 2 Level 2, crown Mastered.
   A line shows the step up from the skill's current tier. `from` is that tier when the line
   was added (older lines pick up the current tier). The line leaves once the skill climbs past it. */
let todoCollapsed = !!(window.matchMedia && matchMedia('(max-width: 720px)').matches);
let todoEditing = false;
let todoDrag = null;
const TIER_MARK = ['0', 'P', '1', '2'];

function todoStartLevel(item) {
  const n = item && item.from;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 4) return null;
  return n;
}
function settleTodos() {
  if (!Array.isArray(app.progress.todo) || !app.byId) return false;
  let changed = false;
  const next = [];
  for (const it of app.progress.todo) {
    if (!it || !app.byId[it.id]) { next.push(it); continue; }
    let from = todoStartLevel(it);
    if (from == null) { from = app.tierOf(it.id); it.from = from; changed = true; }
    if (app.tierOf(it.id) > from) { changed = true; continue; }
    next.push(it);
  }
  if (!changed) return false;
  app.progress.todo = next;
  app.saveProgress();
  if (app.panelOpen()) app.renderPanel();
  return true;
}
function todoTransition(id) {
  const tier = app.byId[id] ? app.tierOf(id) : 0;
  if (tier >= 4) return { mark: '👑', label: 'Mastered', crownOnly: true };
  const from = TIER_MARK[tier];
  const toCrown = tier === 3;
  const to = toCrown ? '👑' : TIER_MARK[tier + 1];
  const labels = ['unpracticed to practiced', 'practiced to level 1', 'level 1 to level 2', 'level 2 to mastered'];
  return { mark: from + ' → ' + to, label: labels[tier], from, to, toCrown };
}
function todoMarkNode(tr) {
  const mark = app.el('span', {
    class: 'todo-mark' + (tr.crownOnly || tr.toCrown ? ' crown' : ''),
    'aria-hidden': 'true',
    'data-mark': tr.mark
  });
  mark.append(document.createTextNode(tr.crownOnly ? '👑' : (tr.from + (tr.toCrown ? ' → 👑' : ' → ' + tr.to))));
  return mark;
}
function nextTodoType(id) {
  if (!app.byId[id]) return null;
  const t = app.tierOf(id);
  if (t <= 0) return 'skill';
  if (t >= 4 || !app.roundQsCount(id, t + 1)) return null;
  return 'challenge';
}

function todoList() {
  return (Array.isArray(app.progress.todo) ? app.progress.todo : []).map(it => {
    const out = { type: it.type, id: it.id };
    const from = todoStartLevel(it);
    if (from != null) out.from = from;
    if (it && it.source === 'plan') out.source = 'plan';
    return out;
  });
}
function todoHas(type, id) {
  return Array.isArray(app.progress.todo) && app.progress.todo.some(it => it.type === type && it.id === id);
}
function addTodo(type, id) {
  if (!app.byId[id] || (type !== 'skill' && type !== 'challenge') || todoHas(type, id)) return false;
  if (!Array.isArray(app.progress.todo)) app.progress.todo = [];
  app.progress.todo.push({ type, id, from: app.tierOf(id) });
  app.saveProgress();
  renderTodo();
  if (app.panelOpen()) app.renderPanel();
  const quizBtn = app.$('addTodoQuiz');
  if (quizBtn && type === 'challenge' && app.quiz && app.quiz.id === id) {
    quizBtn.disabled = true;
    quizBtn.textContent = 'On to-do list';
  }
  app.toast('Added to your to-do list.');
  return true;
}
function removeTodo(type, id) {
  if (!Array.isArray(app.progress.todo)) return false;
  const next = app.progress.todo.filter(it => !(it.type === type && it.id === id));
  if (next.length === app.progress.todo.length) return false;
  app.progress.todo = next;
  app.saveProgress();
  renderTodo();
  if (app.panelOpen()) app.renderPanel();
  return true;
}
function moveTodo(from, to) {
  if (!Array.isArray(app.progress.todo)) return false;
  if (from === to || from < 0 || to < 0 || from >= app.progress.todo.length || to >= app.progress.todo.length) return false;
  const next = app.progress.todo.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  app.progress.todo = next;
  app.saveProgress();
  renderTodo();
  return true;
}
function openTodoItem(item) {
  if (!item || !app.byId[item.id]) { app.toast('That item is no longer in the tree.'); return; }
  if (app.quizOpen && app.quiz && !app.quiz.result) {
    app.selectSkill(item.id, true);
    app.toast('Finish or leave the current quiz first.');
    return;
  }
  if (app.quizOpen) app.closeQuizUI();
  app.selectSkill(item.id, true);
}
/* Queue the next incomplete part of a split session, or, for a session with
   no parts, the earliest incomplete session that is not already fully on the
   to-do list. A second click does not pull the following part. Course
   highlights are not a fallback. */
function queueNextSession() {
  const plan = app.savedPlanNow();
  if (!plan) {
    app.toast('Add an exam, then calculate and save a plan.');
    return 0;
  }
  const blocks = app.planBlocks(plan);
  let pending = null;
  for (const block of blocks) {
    if (app.blockComplete(block)) continue;
    const left = (block.items || []).filter(app.planItemPending);
    if (block.part) {
      pending = left;
      break;
    }
    if (!left.length || left.every(it => todoHas(it.type, it.id))) continue;
    pending = left;
    break;
  }
  if (!pending || !pending.length) {
    const anyLeft = blocks.some(block => !app.blockComplete(block));
    app.toast(anyLeft ? 'Those items are already on your to-do list.' : 'Nothing left to queue in this learning plan.');
    return 0;
  }
  const items = pending.filter(it => app.byId[it.id]).map(it => ({ type: it.type, id: it.id, from: it.from, source: 'plan' }));
  if (!items.length) {
    app.toast('Nothing left to queue in this learning plan.');
    return 0;
  }
  const before = window.SkillgroveMigrate.appendTodo(app.progress.todo, []).todo;
  const res = window.SkillgroveMigrate.appendTodo(app.progress.todo, items);
  if (JSON.stringify(before) !== JSON.stringify(res.todo)) {
    app.progress.todo = res.todo;
    app.saveProgress();
    renderTodo();
    if (app.panelOpen()) app.renderPanel();
  }
  if (!res.added) {
    app.toast('Those items are already on your to-do list.');
    return 0;
  }
  const noun = res.added === 1 ? 'item' : 'items';
  app.toast('Added ' + res.added + ' ' + noun + ' from the exam plan.');
  return res.added;
}
function todoAddButton(type, id, opts) {
  opts = opts || {};
  const on = todoHas(type, id);
  const label = opts.compact
    ? (on ? (opts.id === 'addTodoQuiz' ? 'On to-do list' : 'Added') : (opts.queue ? 'Add' : 'Add to to-do list'))
    : (on ? 'Already on your to-do list' : 'Add to to-do list');
  const props = {
    type: 'button',
    class: 'btn todo-add' + (opts.compact ? ' small' : ''),
    disabled: on,
    title: label,
    onclick: e => {
      if (!addTodo(type, id)) return;
      if (opts.compact && e.currentTarget) { e.currentTarget.disabled = true; e.currentTarget.textContent = opts.id === 'addTodoQuiz' ? 'On to-do list' : 'Added'; }
    }
  };
  if (!opts.compact) props.id = 'addTodoSkill';
  else if (opts.id) props.id = opts.id;
  if (!opts.compact) props.style = 'width:100%;justify-content:center;margin-top:8px';
  return app.el('button', props, label);
}
function bindTodoGrip(grip, from) {
  grip.addEventListener('pointerdown', e => {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const line = grip.closest('.todo-line');
    if (line) line.classList.add('dragging');
    todoDrag = { from, over: from };
    const move = ev => {
      const lines = [...document.querySelectorAll('#todoPaper .todo-line')];
      let over = lines.length;
      for (let i = 0; i < lines.length; i++) {
        const r = lines[i].getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) { over = i; break; }
      }
      todoDrag.over = over;
      lines.forEach((ln, i) => ln.classList.toggle('drop-target', i === over));
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      const over = todoDrag ? todoDrag.over : from;
      todoDrag = null;
      let to = over;
      if (from < to) to -= 1;
      to = Math.max(0, Math.min(to, (app.progress.todo || []).length - 1));
      if (to !== from) moveTodo(from, to);
      else if (line) line.classList.remove('dragging');
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}
/* Exam dates stay on progress.exams and are edited in the plan. Notebook cards
   (#todoExams) are a read-only summary that opens the plan. They are computed,
   not written into the to-do list, so a focus change cannot clear them. */
function newExamId() {
  return 'ex-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function examsNow() {
  const Mig = window.SkillgroveMigrate;
  const list = Mig && Mig.normalizeExams ? Mig.normalizeExams(app.progress.exams) : null;
  return list || [];
}
function saveExam(exam) {
  const list = examsNow();
  const i = list.findIndex(e => e.id === exam.id);
  if (i >= 0) list[i] = exam;
  else list.push(exam);
  app.progress.exams = list;
  app.saveProgress();
  renderTodo();
  refreshPlanExams();
  if (app.$('planResults')) app.planResults(app.$('planResults'));
}
function addExamRecord(spec) {
  const exam = window.SkillgroveMigrate.normalizeExam(Object.assign({ id: newExamId() }, spec || {}));
  if (!exam) return null;
  saveExam(exam);
  return exam.id;
}
function updateExamRecord(id, spec) {
  const cur = examsNow().find(e => e.id === id);
  if (!cur) return false;
  const exam = window.SkillgroveMigrate.normalizeExam(Object.assign({}, cur, spec || {}, { id }));
  if (!exam) return false;
  saveExam(exam);
  return true;
}
function removeExam(id) {
  const next = examsNow().filter(e => e.id !== id);
  if (next.length === examsNow().length) return false;
  app.progress.exams = next;
  app.saveProgress();
  const editor = app.$('planExamEditor');
  if (editor && editor.dataset.examId === id) hideExamEditor();
  renderTodo();
  refreshPlanExams();
  if (app.$('planResults')) app.planResults(app.$('planResults'));
  app.toast('Exam date removed.');
  return true;
}
function examTitle(exam) {
  if (exam.label) return exam.label;
  if (exam.box) {
    const box = app.boxById[exam.box];
    return (box && box.title) || exam.box;
  }
  const n = (exam.skills || []).length;
  return n === 1 ? '1 skill' : n + ' skills';
}
function formatExamDate(iso) {
  const dt = app.Sim.parseISODate(iso);
  if (!dt) return iso || '';
  const opts = { month: 'short', day: 'numeric' };
  if (dt.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString([], opts);
}
function soonIdSet() {
  const out = new Set();
  app.skills.forEach(s => { if (!app.isPlayable(s.id)) out.add(s.id); });
  return out;
}
function graphForSkillIds(targetIds) {
  const ids = (targetIds || []).filter(id => app.byId[id] && app.isPlayable(id));
  return app.Sim.planSkillGraph(ids, app.planLookup(), app.outsidePrereqsNow());
}
function examPlan(exam) {
  if (exam.box) {
    if (!app.boxById[exam.box]) return { ok: true, rows: [], sessions: 0, missing: true, extras: [] };
    const result = app.runPlan(false, exam.box);
    result.missing = false;
    return result;
  }
  const ids = (exam.skills || []).filter(id => app.byId[id] && app.isPlayable(id));
  const g = graphForSkillIds(ids);
  const start = {};
  g.ids.forEach(id => { start[id] = app.tierOf(id); });
  const result = app.Sim.simulate(g, start, app.simulateOpts(g));
  result.extras = g.extras || [];
  result.missing = false;
  return result;
}
function dedupeTodoItems(items) {
  const seen = new Set();
  const out = [];
  items.forEach(it => {
    const key = it.type + '\0' + it.id;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(it);
  });
  return out;
}
function examView(exam, today) {
  today = today || app.Sim.localISODate(new Date());
  const plan = examPlan(exam);
  const rows = (plan && plan.rows) || [];
  const dayCount = app.Sim.studyDayCount(today, exam.date);
  const count = app.Sim.examCountdown(today, exam.date);
  const lastMap = {};
  app.skills.forEach(s => { lastMap[s.id] = app.lastOf(s.id) || 0; });
  const soon = soonIdSet();
  const itemsFor = indexes => {
    const items = [];
    indexes.forEach(i => {
      const raw = window.SkillgroveMigrate.sessionTodoItems(rows[i], soon);
      app.Sim.orderSessionItems(raw, lastMap).forEach(it => { if (app.byId[it.id]) items.push(it); });
    });
    return dedupeTodoItems(items);
  };
  const todayItems = dayCount ? itemsFor(app.Sim.sessionsOnDay(rows.length, dayCount, 0)) : [];
  const nextDay = app.Sim.nextSessionDay(rows.length, dayCount, 0);
  let next = null;
  if (nextDay > 0) {
    const nextItems = itemsFor(app.Sim.sessionsOnDay(rows.length, dayCount, nextDay));
    if (nextItems.length) next = { date: app.Sim.addISODays(today, nextDay), items: nextItems };
  }
  return {
    id: exam.id,
    label: examTitle(exam),
    date: exam.date,
    box: exam.box || null,
    countdown: count.text,
    days: count.days,
    sessions: rows.length,
    today: todayItems,
    next,
    missing: !!(plan && plan.missing),
    ok: !!(plan && plan.ok)
  };
}
function examSessionsLeft(examId) {
  const plan = app.savedPlanNow();
  if (!plan) return null;
  const known = (plan.exams || []).some(e => e.id === examId);
  const mine = plan.sessions.filter(s => s.examId === examId);
  if (!known && !mine.length) return null;
  return mine.filter(s => !app.sessionComplete(s)).length;
}
function renderExamCard(exam, opts) {
  opts = opts || {};
  const today = app.Sim.localISODate(new Date());
  const count = app.Sim.examCountdown(today, exam.date);
  const label = examTitle(exam);
  const card = app.el('div', { class: 'todo-exam', 'data-exam': exam.id, 'data-days': String(count.days) });
  const nameEl = app.el('span', { class: 'todo-exam-name', text: label, title: label });
  const countEl = app.el('span', { class: 'todo-exam-count', text: count.text });
  if (opts.summary) {
    card.append(app.el('button', {
      type: 'button',
      class: 'todo-exam-open',
      'aria-label': label + ', ' + count.text + '. Open the plan',
      onclick: () => app.openPlan()
    }, nameEl, countEl));
  } else {
    card.append(app.el('div', { class: 'todo-exam-top' }, nameEl, countEl));
  }
  const when = formatExamDate(exam.date);
  const leftN = examSessionsLeft(exam.id);
  let left = 'no saved plan';
  if (leftN != null) left = leftN ? leftN + ' session' + (leftN === 1 ? '' : 's') + ' left' : 'nothing left';
  card.append(app.el('div', { class: 'todo-exam-meta', text: (when ? when + ' · ' : '') + left }));
  if (!opts.summary) {
    card.append(app.el('div', { class: 'todo-exam-actions' },
      app.el('button', { type: 'button', class: 'todo-exam-edit', onclick: () => showExamEditor(exam) }, 'Edit'),
      app.el('button', { type: 'button', class: 'todo-exam-remove', 'aria-label': 'Remove ' + label, onclick: () => removeExam(exam.id) }, 'Remove')));
  }
  return card;
}
function refreshPlanExams() {
  const list = app.$('planExamList');
  if (!list) return;
  list.innerHTML = '';
  const exams = examsNow();
  if (!exams.length) {
    list.append(app.el('p', { class: 'kv', id: 'planExamEmpty', text: 'No exam dates yet.' }));
    return;
  }
  exams.forEach(exam => list.append(renderExamCard(exam)));
}
function syncExamEditorOpen() {
  const btn = app.$('planAddExam');
  const editor = app.$('planExamEditor');
  if (btn && editor) btn.setAttribute('aria-expanded', editor.hidden ? 'false' : 'true');
}
function hideExamEditor() {
  const editor = app.$('planExamEditor');
  if (!editor) return;
  editor.hidden = true;
  editor.innerHTML = '';
  delete editor.dataset.examId;
  syncExamEditorOpen();
}
function showExamEditor(existing) {
  if (!app.$('planExamEditor')) {
    app.openPlan({ exam: existing || null });
    return;
  }
  const id = existing ? existing.id : newExamId();
  const skillsMode = !!(existing && !existing.box && existing.skills && existing.skills.length);
  const boxWrap = app.el('label', { class: 'exam-field', id: 'examBoxWrap', hidden: skillsMode }, 'Course');
  const boxSel = app.el('select', { id: 'examBox', 'aria-label': 'Course' }, app.el('option', { value: '', text: 'Choose a course' }));
  const seenBox = new Set();
  app.topLevelBoxes().forEach(box => {
    seenBox.add(box.id);
    const opt = app.el('option', { value: box.id, text: box.title || box.id });
    if (existing && existing.box === box.id) opt.selected = true;
    boxSel.append(opt);
  });
  if (existing && existing.box && !seenBox.has(existing.box)) {
    const box = app.boxById[existing.box];
    const opt = app.el('option', { value: existing.box, text: (box && box.title) || existing.box, selected: true });
    boxSel.append(opt);
  }
  boxWrap.append(boxSel);
  const picked = new Set((existing && existing.skills) || []);
  const skillWrap = app.el('div', { id: 'examSkillsWrap', hidden: !skillsMode });
  const filter = app.el('input', { type: 'text', id: 'examSkillFilter', placeholder: 'Filter skills', 'aria-label': 'Filter skills' });
  const skillList = app.el('div', { class: 'exam-skills', id: 'examSkillList' });
  const rows = app.playable.slice().sort((a, b) => a.name.localeCompare(b.name));
  (existing && existing.skills || []).forEach(sid => {
    if (!rows.some(s => s.id === sid) && app.byId[sid]) rows.push(app.byId[sid]);
  });
  rows.forEach(s => {
    const input = app.el('input', { type: 'checkbox', value: s.id });
    if (picked.has(s.id)) input.checked = true;
    const lab = app.el('label', { 'data-name': s.name.toLowerCase() }, input, app.el('span', { text: s.name }));
    skillList.append(lab);
  });
  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    skillList.querySelectorAll('label').forEach(lab => {
      const on = lab.querySelector('input').checked;
      lab.hidden = !!(q && !on && (lab.dataset.name || '').indexOf(q) === -1);
    });
  });
  skillWrap.append(app.el('label', { class: 'exam-field', for: 'examSkillFilter', text: 'Skills' }), filter, skillList);
  const modeBox = app.el('input', { type: 'radio', name: 'examMode', id: 'examModeBox', value: 'box' });
  const modeSkills = app.el('input', { type: 'radio', name: 'examMode', id: 'examModeSkills', value: 'skills' });
  modeBox.checked = !skillsMode;
  modeSkills.checked = skillsMode;
  const syncMode = () => {
    const on = modeSkills.checked;
    boxWrap.hidden = on;
    skillWrap.hidden = !on;
  };
  modeBox.addEventListener('change', syncMode);
  modeSkills.addEventListener('change', syncMode);
  const err = app.el('p', { id: 'examError', class: 'auth-msg error', hidden: true });
  const save = app.el('button', { type: 'button', class: 'btn primary', id: 'examSave', onclick: () => commitExam(id) }, 'Save exam date');
  const cancel = app.el('button', { type: 'button', class: 'btn', id: 'examCancel', onclick: () => hideExamEditor() }, 'Cancel');
  const body = app.el('div', { class: 'exam-form' },
    app.el('p', { class: 'pintro', text: 'Pick a course, or the skills you want ready for the exam. Calculate and save new plan locks those sessions into the plan. The notebook keeps the countdown and how many saved sessions are left.' }),
    app.el('label', { class: 'exam-field', text: 'Name (optional)' }, app.el('input', { type: 'text', id: 'examLabel', maxlength: '80', value: (existing && existing.label) || '' })),
    app.el('div', { class: 'exam-modes', role: 'radiogroup', 'aria-label': 'What the exam covers' },
      app.el('label', {}, modeBox, 'A course'),
      app.el('label', {}, modeSkills, 'Chosen skills')),
    boxWrap,
    skillWrap,
    app.el('label', { class: 'exam-field', text: 'Exam date' }, app.el('input', { type: 'date', id: 'examDate', value: (existing && existing.date) || '', required: true })),
    err,
    app.el('div', { class: 'exam-actions' }, save, cancel));
  const host = app.$('planExamEditor');
  host.hidden = false;
  host.innerHTML = '';
  host.dataset.examId = id;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', existing ? 'Edit exam date' : 'Add exam date');
  host.append(body);
  syncExamEditorOpen();
  const name = app.$('examLabel');
  if (name) {
    name.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    name.focus();
  }
  host.scrollIntoView({ block: 'nearest' });
}
function commitExam(id) {
  const skillsMode = app.$('examModeSkills').checked;
  const spec = { id, date: app.$('examDate').value, label: app.$('examLabel').value };
  if (skillsMode) spec.skills = [...document.querySelectorAll('#examSkillList input:checked')].map(inp => inp.value);
  else spec.box = app.$('examBox').value;
  const exam = window.SkillgroveMigrate.normalizeExam(spec);
  const err = app.$('examError');
  if (!exam) {
    err.hidden = false;
    err.textContent = skillsMode ? 'Enter a date and pick at least one skill.' : 'Enter a date and pick a course.';
    return;
  }
  saveExam(exam);
  hideExamEditor();
  app.toast('Exam date saved.');
}
function renderTodo() {
  const host = app.$('todoBook');
  if (!host || !host.isConnected) return;
  settleTodos();
  host.classList.toggle('collapsed', todoCollapsed);
  const items = Array.isArray(app.progress.todo) ? app.progress.todo : [];
  host.innerHTML = '';
  const toggle = app.el('button', {
    type: 'button', class: 'todo-collapse', id: 'todoToggle',
    'aria-expanded': String(!todoCollapsed),
    'aria-controls': 'todoPaper',
    'aria-label': todoCollapsed ? 'Expand to-do list' : 'Collapse to-do list',
    onclick: () => { todoCollapsed = !todoCollapsed; renderTodo(); }
  }, todoCollapsed ? '▸' : '▾');
  const edit = app.el('button', {
    type: 'button', class: 'todo-edit', id: 'todoEdit',
    'aria-pressed': String(todoEditing),
    onclick: () => { todoEditing = !todoEditing; renderTodo(); }
  }, todoEditing ? 'Done' : 'Edit');
  const head = app.el('div', { class: 'todo-head' },
    toggle,
    app.el('span', { class: 'todo-title', text: 'To-do list' }),
    app.el('span', { class: 'todo-count', id: 'todoCount', text: String(items.length) }),
    edit);
  const spiral = app.el('div', { class: 'todo-spiral', 'aria-hidden': 'true' });
  for (let i = 0; i < 12; i++) spiral.append(app.el('i'));
  const paper = app.el('div', { class: 'todo-paper' + (todoEditing ? ' editing' : ''), id: 'todoPaper', role: 'list' });
  if (!items.length) paper.append(app.el('div', { class: 'todo-empty', text: 'Nothing here yet.' }));
  items.forEach((item, index) => {
    const skill = app.byId[item.id];
    const name = skill ? skill.name : item.id;
    const kind = item.type === 'challenge' ? 'Mastery challenge' : 'Skill';
    const tr = todoTransition(item.id);
    const line = app.el('div', {
      class: 'todo-line ' + (item.type === 'challenge' ? 'challenge' : 'skill'),
      role: 'listitem',
      'data-type': item.type,
      'data-id': item.id,
      'data-index': String(index)
    });
    if (todoEditing) {
      const grip = app.el('button', { type: 'button', class: 'todo-grip', 'aria-label': 'Drag to reorder ' + name, title: 'Drag to reorder' }, '⋮⋮');
      line.append(grip);
      bindTodoGrip(grip, index);
    }
    const hitKids = [todoMarkNode(tr), app.el('span', { class: 'todo-name', text: name })];
    if (item.source === 'plan') {
      hitKids.push(app.el('span', { class: 'todo-plan-tag' },
        app.el('span', { 'aria-hidden': 'true', text: 'Plan' }),
        app.el('span', { class: 'sr', text: 'From exam plan' })));
    }
    line.append(app.el('button', {
      type: 'button', class: 'todo-hit', title: kind + ': ' + name + ' · ' + tr.mark,
      'aria-label': name + ', ' + tr.label + (item.source === 'plan' ? ', from exam plan' : ''),
      onclick: () => { if (!todoEditing && !todoDrag) openTodoItem(item); }
    }, hitKids));
    if (todoEditing) {
      line.append(app.el('button', {
        type: 'button', class: 'todo-remove', 'aria-label': 'Remove ' + name,
        onclick: () => removeTodo(item.type, item.id)
      }, '×'));
    }
    paper.append(line);
  });
  const blanks = Math.max(0, 4 - Math.max(items.length, 1));
  for (let i = 0; i < blanks; i++) paper.append(app.el('div', { class: 'todo-blank', 'aria-hidden': 'true' }));
  const examList = examsNow();
  let examsEl = null;
  if (examList.length) {
    examsEl = app.el('div', { class: 'todo-exams', id: 'todoExams' });
    examList.forEach(exam => examsEl.append(renderExamCard(exam, { summary: true })));
  }
  const actions = app.el('div', { class: 'todo-actions' },
    app.el('button', {
      type: 'button', class: 'btn todo-queue', id: 'todoPlan', title: 'Plan',
      'aria-haspopup': 'dialog', onclick: () => app.openPlan()
    }, 'Plan ', app.el('span', { class: 'badge pl', id: 'planCount', text: '–' })),
    app.el('button', {
      type: 'button', class: 'btn todo-queue', id: 'todoQueueSession',
      'aria-label': 'Queue up learning session from exam plan',
      onclick: queueNextSession
    }, 'Queue up learning session from exam plan'));
  app.syncPlanDailyNow();
  const dailyGoal = app.todoDailyGoalNode();
  const body = app.el('div', { class: 'todo-body' });
  if (dailyGoal) body.append(dailyGoal);
  if (examsEl) body.append(examsEl);
  body.append(paper, actions);
  host.append(head, spiral, body);
  app.renderPlanBadge();
}

app.addExamRecord = addExamRecord;
app.addTodo = addTodo;
app.examPlan = examPlan;
app.examView = examView;
app.examsNow = examsNow;
app.formatExamDate = formatExamDate;
app.graphForSkillIds = graphForSkillIds;
app.moveTodo = moveTodo;
app.nextTodoType = nextTodoType;
app.queueNextSession = queueNextSession;
app.refreshPlanExams = refreshPlanExams;
app.removeExam = removeExam;
app.removeTodo = removeTodo;
app.renderTodo = renderTodo;
app.showExamEditor = showExamEditor;
app.todoAddButton = todoAddButton;
app.todoList = todoList;
app.todoStartLevel = todoStartLevel;
app.updateExamRecord = updateExamRecord;
});
