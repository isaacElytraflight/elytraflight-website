/* Skill Tree — In-quiz graphing calculator.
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


/* In-house graphing calculator for every quiz question.
   Expressions go through SkillExpr (expr.js), the same language as symbolic
   answers. Graph functions and expression rows are edited with MathQuill
   (MPL-2.0). LaTeX is converted to SkillExpr and evaluated live.
   No Desmos embed, no network call, no API key. SkillExpr and this
   panel are project code under Apache-2.0 (see NOTICE). */
function mountQuestionTools(flagNode) {
  const row = app.el('div', { class: 'qtools', id: 'qTools' });
  if (flagNode) {
    const btn = flagNode.querySelector('.qflag-btn');
    if (btn) row.append(btn);
  }
  row.append(calcToggleButton());
  if (window.ElytraTutor && window.ElytraTutor.button) row.append(window.ElytraTutor.button());
  if (!flagNode) return row;
  flagNode.insertBefore(row, flagNode.firstChild);
  return flagNode;
}

function tutorDashboard() {
  const total = Array.isArray(app.skills) ? app.skills.length : 0;
  const mastered = total ? app.skills.filter(s => app.tierOf(s.id) >= 4).length : 0;
  const scope = app.scopeForPlan();
  const goals = [];
  if (Array.isArray(scope) && scope.length) goals.push(app.scopeName(scope));
  app.todoList().slice(0, 6).forEach(item => {
    const skill = app.byId[item.id];
    if (skill && skill.name) goals.push(skill.name);
  });
  const weak = app.queue().slice(0, 4).map(s => s.name);
  const next = app.readySkillsOrdered()[0];
  return {
    where: 'dashboard',
    progress: total ? (mastered + '/' + total + ' mastered') : '',
    goals: goals.join(', '),
    weak: weak.join(', '),
    next: next ? next.name : ''
  };
}

function tutorSnapshot() {
  if (!app.quiz || !app.byId[app.quiz.id]) return null;
  const skill = app.byId[app.quiz.id];
  const it = app.quiz.items && app.quiz.items[app.quiz.i];
  const q = it && it.q;
  let choiceText = '';
  if (it && it.done && q) {
    if ((q.type === 'mc' || q.type === 'multi') && it.opts) {
      const picks = q.type === 'mc' ? [it.chosen] : (it.picks || []);
      choiceText = picks.filter(i => i != null && it.opts[i]).map(i => it.opts[i]).join('; ');
    } else if (it.text) choiceText = String(it.text);
  }
  const meta = app.bankMeta[app.quiz.id];
  const version = q && Number.isInteger(Number(q.version)) ? Number(q.version) : (meta && Number.isInteger(Number(meta.version)) ? Number(meta.version) : null);
  const rec = app.progress.skills[app.quiz.id];
  return {
    mode: app.quiz.mode,
    round: app.quiz.round,
    skill: {
      id: skill.id,
      name: skill.name,
      summary: skill.summary || '',
      tier: app.tierOf(app.quiz.id),
      prereqs: (skill.prereqs || []).map(id => ({
        id: id,
        name: app.byId[id] ? app.byId[id].name : id,
        tier: app.tierOf(id)
      })),
      history: rec && rec.history ? rec.history.map(h => ({
        round: h.round,
        correct: h.correct,
        total: h.total,
        passed: h.passed
      })) : []
    },
    question: q ? {
      id: q.id,
      version: version,
      type: q.type,
      prompt: q.prompt || '',
      choices: (it.opts || q.options || q.steps || []).slice(),
      explanation: q.explanation || '',
      figure: !!q.figure,
      figureAlt: q.figure_alt || '',
      answerText: app.answerLine(it)
    } : null,
    attempt: it ? { done: !!it.done, correct: !!it.correct, choiceText: choiceText } : null,
    currentMisses: (app.quiz.items || []).filter(item => item.done && !item.correct && item.q).map(item => item.q.id),
    placement: app.progress.placement ? {
      done: !!app.progress.placement.done,
      paused: !!app.progress.placement.paused,
      visited: (app.progress.placement.visited || []).map(id => ({ id: id, name: app.byId[id] ? app.byId[id].name : id }))
    } : null
  };
}

function quizSurface() {
  let body = app.$('quizBody');
  if (!body || body.parentNode !== app.quizEl) {
    const keepCalc = app.$('calcPanel');
    app.quizEl.innerHTML = '';
    body = app.el('div', { id: 'quizBody' });
    app.quizEl.append(body);
    if (keepCalc) app.quizEl.append(keepCalc);
  }
  if (app.calcState.open) {
    if (!app.$('calcPanel')) mountCalcPanel();
    app.quizEl.classList.add('calc-open');
  }
  if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) {
    app.quizEl.classList.add('tutor-open');
  }
  return body;
}

function calcToggleButton() {
  const open = app.calcState.open;
  return app.el('button', {
    type: 'button',
    class: 'btn small',
    id: 'calcBtn',
    'aria-expanded': open ? 'true' : 'false',
    'aria-controls': 'calcPanel',
    'aria-label': open ? 'Close graphing calculator' : 'Open graphing calculator',
    onclick: () => {
      if (!app.$('calcPanel')) mountCalcPanel();
      setCalcOpen(!app.calcState.open, { restoreFocus: true });
    }
  }, 'Calculator');
}

function setCalcOpen(open, opts) {
  opts = opts || {};
  app.calcState.open = !!open;
  const panel = app.$('calcPanel');
  const btn = app.$('calcBtn');
  if (btn) {
    btn.setAttribute('aria-expanded', app.calcState.open ? 'true' : 'false');
    btn.setAttribute('aria-label', app.calcState.open ? 'Close graphing calculator' : 'Open graphing calculator');
  }
  if (!app.calcState.open) {
    clearCalcPointers();
    endCalcResize();
    calcCancelRowDrag();
  }
  if (!app.quizEl) return;
  if (!app.calcState.open) {
    if (opts.restoreFocus && btn) btn.focus();
    if (panel) panel.hidden = true;
    app.quizEl.classList.remove('calc-open');
    return;
  }
  syncCalcWidthFromStore();
  if (!panel) mountCalcPanel();
  const shown = app.$('calcPanel');
  if (!shown) return;
  shown.hidden = false;
  app.quizEl.classList.add('calc-open');
  drawCalc();
  requestAnimationFrame(() => { if (app.calcState.open) drawCalc(); });
  reflowPendingCalcFields();
  if (opts.focus !== false) {
    const field = app.calcFnFields[0];
    if (field && field.focus) field.focus();
    else {
      const first = shown.querySelector('.calc-fn');
      if (first) first.focus();
    }
  }
}

function mountCalcPanel() {
  if (app.$('calcPanel') || !app.quizEl) return;
  const canvas = app.el('canvas', {
    id: 'calcCanvas',
    tabindex: '0',
    role: 'img',
    'aria-label': 'Empty graph. Enter a function of x. Arrow keys pan. Plus and minus zoom.'
  });
  canvas.addEventListener('pointerdown', calcPointerDown);
  canvas.addEventListener('pointermove', calcPointerMove);
  canvas.addEventListener('pointerup', calcPointerEnd);
  canvas.addEventListener('pointercancel', calcPointerEnd);
  canvas.addEventListener('lostpointercapture', calcPointerEnd);
  canvas.addEventListener('wheel', calcWheel, { passive: false });
  canvas.addEventListener('keydown', calcKey);
  canvas.addEventListener('dblclick', () => resetCalcView());
  const panel = app.el('aside', {
    id: 'calcPanel',
    class: 'calc-panel',
    hidden: !app.calcState.open,
    'aria-label': 'Graphing calculator'
  },
    app.el('div', {
      id: 'calcResize',
      class: 'calc-resize',
      role: 'separator',
      tabindex: '0',
      'aria-orientation': 'vertical',
      'aria-label': 'Resize calculator',
      'aria-valuemin': '280',
      'aria-valuemax': '680'
    }),
    app.el('div', { class: 'calc-grab', 'aria-hidden': 'true' }),
    app.el('div', { class: 'calc-bar' },
      app.el('h2', { id: 'calcTitle', text: 'Calculator' }),
      app.el('button', { type: 'button', class: 'calc-close', id: 'calcClose', 'aria-label': 'Close calculator', onclick: () => setCalcOpen(false, { restoreFocus: true }) }, '×')),
    app.el('div', { class: 'calc-body' },
      app.el('p', { class: 'calc-hint', text: 'Functions of x graph above. Each row below is one expression or a definition such as a = 3 or b = a^2. Later rows can use those names, and the result sits to the right. Drag a row handle to reorder. Drag the graph to pan. Drag the left edge to resize.' }),
      app.el('div', { id: 'calcLive', class: 'calc-live', role: 'status', 'aria-live': 'polite' }),
      app.el('div', { id: 'calcRows' }),
      app.el('button', { type: 'button', class: 'btn small', id: 'calcAdd', onclick: calcAddRow }, 'Add function'),
      app.el('div', { class: 'calc-graph' },
        canvas,
        app.el('div', { class: 'calc-zoom' },
          app.el('button', { type: 'button', class: 'btn small', id: 'calcZoomIn', 'aria-label': 'Zoom in', onclick: () => zoomCalc(1.25) }, '+'),
          app.el('button', { type: 'button', class: 'btn small', id: 'calcZoomOut', 'aria-label': 'Zoom out', onclick: () => zoomCalc(1 / 1.25) }, '−'),
          app.el('button', { type: 'button', class: 'btn small', id: 'calcReset', 'aria-label': 'Reset graph view', onclick: () => resetCalcView() }, 'Reset'))),
      app.el('div', { id: 'calcExprs', class: 'calc-exprs' })));
  app.quizEl.append(panel);
  renderCalcRows();
  renderCalcExprs();
  bindCalcResize();
}

function renderCalcRows() {
  const host = app.$('calcRows');
  if (!host) return;
  calcCancelRowDrag();
  dropCalcFnFields();
  host.replaceChildren();
  ensureCalcRowColors();
  app.calcState.rows.forEach((src, i) => {
    const span = app.el('span', {
      id: 'calcFn' + i,
      class: 'calc-math',
      'aria-label': 'Function ' + (i + 1) + ' of x',
      'aria-describedby': 'calcErr' + i
    });
    const many = app.calcState.rows.length > 1;
    host.append(app.el('div', { class: 'calc-row' },
      calcDragHandle('rows', i, many),
      app.el('span', { class: 'calc-swatch', style: 'background:' + calcRowPaint(i), 'aria-hidden': 'true' }),
      app.el('span', { class: 'calc-field' },
        app.el('span', { class: 'calc-ph', 'aria-hidden': 'true', text: i === 0 ? 'sin(x) or y = x^2' : 'another function of x' }),
        span),
      app.el('button', {
        type: 'button',
        class: 'btn small calc-remove',
        'aria-label': many ? 'Remove function ' + (i + 1) : 'Clear function 1',
        onclick: () => {
          if (app.calcState.rows.length > 1) {
            app.calcState.rows.splice(i, 1);
            ensureCalcRowColors();
            app.calcState.rowColors.splice(i, 1);
          } else app.calcState.rows[0] = '';
          renderCalcRows();
          drawCalc();
          const field = app.calcFnFields[Math.min(i, app.calcFnFields.length - 1)];
          if (field && field.focus) field.focus();
        }
      }, many ? '×' : 'Clear'),
      app.el('p', { id: 'calcErr' + i, class: 'calc-err' })));
    app.calcFnFields[i] = mountCalcMath(span, i, 'rows');
  });
  const add = app.$('calcAdd');
  if (add) add.disabled = app.calcState.rows.length >= app.CALC_COLORS.length;
}

function calcAddRow() {
  if (app.calcState.rows.length >= app.CALC_COLORS.length) return;
  app.calcState.rows.push('');
  ensureCalcRowColors();
  renderCalcRows();
  const field = app.calcFnFields[app.calcState.rows.length - 1];
  if (field && field.focus) field.focus();
}

/** First palette tone that no current graph row is using. */
function nextCalcRowTone() {
  const used = {};
  (app.calcState.rowColors || []).forEach(tone => { used[tone] = true; });
  for (let i = 0; i < app.CALC_COLORS.length; i++) {
    if (!used[i]) return i;
  }
  return 0;
}

/** Keep a color index beside each graph row so a reorder carries the curve color with the equation. */
function ensureCalcRowColors() {
  if (!Array.isArray(app.calcState.rowColors)) app.calcState.rowColors = [];
  while (app.calcState.rowColors.length < app.calcState.rows.length) {
    app.calcState.rowColors.push(nextCalcRowTone());
  }
  if (app.calcState.rowColors.length > app.calcState.rows.length) {
    app.calcState.rowColors.length = app.calcState.rows.length;
  }
}

/** Order-independent key of plotted rows, so a reorder does not unpin the graph view. */
function calcFitKey() {
  return app.calcState.rows.map(s => String(s).trim()).slice().sort().join('\n');
}

/** Paint color for graph row `i`, following the row's stored tone rather than its current slot. */
function calcRowPaint(i) {
  ensureCalcRowColors();
  const tone = app.calcState.rowColors[i];
  const index = tone == null ? i : tone;
  return app.CALC_COLORS[index % app.CALC_COLORS.length];
}

/** Trailing blank evaluation row stays last, so only filled rows can move. */
function calcExprMovableCount() {
  const list = app.calcState.exprs;
  if (list.length > 1 && exprBlank(list[list.length - 1])) return list.length - 1;
  return list.length;
}

function calcMovableCount(kind) {
  return kind === 'rows' ? app.calcState.rows.length : calcExprMovableCount();
}

function calcListFor(kind) {
  return kind === 'rows' ? app.calcState.rows : app.calcState.exprs;
}

/** Drag handle for one calculator row. A single row still shows a spacer so the grid stays aligned. */
function calcDragHandle(kind, index, enabled) {
  if (!enabled) {
    return app.el('span', { class: 'calc-drag-spacer', 'aria-hidden': 'true' });
  }
  const noun = kind === 'rows' ? 'function' : 'expression';
  const handle = app.el('button', {
    type: 'button',
    class: 'calc-drag',
    'aria-label': 'Reorder ' + noun + ' ' + (index + 1) + '. Arrow keys move it up or down.',
    title: 'Drag to reorder'
  }, '⋮⋮');
  handle.addEventListener('pointerdown', e => calcRowDragDown(e, kind, index));
  handle.addEventListener('keydown', e => calcRowDragKey(e, kind, index));
  return handle;
}

let calcRowDrag = null;

function calcAnnounce(text) {
  const live = app.$('calcLive');
  if (live) live.textContent = text;
}

function calcClearDropMarks() {
  document.querySelectorAll('.calc-drop').forEach(el => el.classList.remove('calc-drop'));
}

function calcMarkDrop(kind, index) {
  calcClearDropMarks();
  const host = kind === 'rows' ? app.$('calcRows') : app.$('calcExprs');
  if (!host || !host.children[index]) return;
  host.children[index].classList.add('calc-drop');
}

function calcDropIndex(kind, clientY) {
  const host = kind === 'rows' ? app.$('calcRows') : app.$('calcExprs');
  if (!host) return 0;
  const movable = calcMovableCount(kind);
  for (let i = 0; i < movable; i++) {
    const row = host.children[i];
    if (!row) break;
    const box = row.getBoundingClientRect();
    if (clientY < box.bottom) return i;
  }
  return Math.max(0, movable - 1);
}

function calcFocusHandle(kind, index) {
  const host = kind === 'rows' ? app.$('calcRows') : app.$('calcExprs');
  const row = host && host.children[index];
  const handle = row && row.querySelector('.calc-drag');
  if (handle && handle.focus) handle.focus();
}

function calcUnbindDrag(handle) {
  if (!handle) return;
  handle.removeEventListener('pointermove', calcRowDragMove);
  handle.removeEventListener('pointerup', calcRowDragUp);
  handle.removeEventListener('pointercancel', calcRowDragCancel);
  handle.removeEventListener('lostpointercapture', calcRowDragLost);
  handle.classList.remove('dragging');
}

/** Abort an in-progress row drag and leave the saved order unchanged. */
function calcCancelRowDrag() {
  if (!calcRowDrag) return;
  const drag = calcRowDrag;
  calcRowDrag = null;
  calcUnbindDrag(drag.handle);
  calcClearDropMarks();
}

function calcRowDragDown(e, kind, index) {
  if (e.button != null && e.button !== 0) return;
  if (calcRowDrag) return;
  if (calcMovableCount(kind) < 2) return;
  const handle = e.currentTarget;
  e.preventDefault();
  if (handle.focus) handle.focus();
  try { handle.setPointerCapture(e.pointerId); } catch (err) { }
  calcRowDrag = { kind: kind, from: index, to: index, pointerId: e.pointerId, handle: handle };
  handle.classList.add('dragging');
  calcMarkDrop(kind, index);
  handle.addEventListener('pointermove', calcRowDragMove);
  handle.addEventListener('pointerup', calcRowDragUp);
  handle.addEventListener('pointercancel', calcRowDragCancel);
  handle.addEventListener('lostpointercapture', calcRowDragLost);
}

function calcRowDragMove(e) {
  if (!calcRowDrag || e.pointerId !== calcRowDrag.pointerId) return;
  const to = calcDropIndex(calcRowDrag.kind, e.clientY);
  if (to === calcRowDrag.to) return;
  calcRowDrag.to = to;
  calcMarkDrop(calcRowDrag.kind, to);
}

function calcFinishRowDrag(commit) {
  if (!calcRowDrag) return;
  const drag = calcRowDrag;
  calcRowDrag = null;
  calcUnbindDrag(drag.handle);
  calcClearDropMarks();
  try { drag.handle.releasePointerCapture(drag.pointerId); } catch (err) { }
  if (commit) calcReorder(drag.kind, drag.from, drag.to, true);
}

function calcRowDragUp(e) {
  if (!calcRowDrag || (e && e.pointerId !== calcRowDrag.pointerId)) return;
  calcFinishRowDrag(true);
}

function calcRowDragCancel(e) {
  if (!calcRowDrag || (e && e.pointerId != null && e.pointerId !== calcRowDrag.pointerId)) return;
  calcFinishRowDrag(false);
}

function calcRowDragLost(e) {
  if (!calcRowDrag || (e && e.pointerId !== calcRowDrag.pointerId)) return;
  calcFinishRowDrag(true);
}

function calcRowDragKey(e, kind, index) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault();
  e.stopPropagation();
  calcReorder(kind, index, index + (e.key === 'ArrowUp' ? -1 : 1), true);
}

/**
 * Move one calculator row from `from` to `to`, then redraw.
 * Graph rows keep their stored colors. Evaluation rows recompute in the new order.
 * Returns true when the order changed.
 */
function calcReorder(kind, from, to, focusHandle) {
  const max = calcMovableCount(kind);
  if (from === to || from < 0 || to < 0 || from >= max || to >= max) return false;
  const list = calcListFor(kind);
  const item = list.splice(from, 1)[0];
  list.splice(to, 0, item);
  if (kind === 'rows') {
    ensureCalcRowColors();
    const tone = app.calcState.rowColors.splice(from, 1)[0];
    app.calcState.rowColors.splice(to, 0, tone);
    const pinned = !!app.calcState.viewPinned;
    const view = app.calcState.view ? {
      x0: app.calcState.view.x0,
      x1: app.calcState.view.x1,
      y0: app.calcState.view.y0,
      y1: app.calcState.view.y1
    } : null;
    renderCalcRows();
    drawCalc();
    if (pinned && view) {
      app.calcState.view = view;
      app.calcState.viewPinned = true;
      app.calcState.fitKey = calcFitKey();
      drawCalc();
    }
  } else {
    ensureExprTail();
    renderCalcExprs();
    refreshExprResults();
    drawCalc();
  }
  const noun = kind === 'rows' ? 'Function' : 'Expression';
  calcAnnounce(noun + ' moved to position ' + (to + 1) + ' of ' + calcMovableCount(kind) + '.');
  if (focusHandle) calcFocusHandle(kind, to);
  return true;
}

function calcView() {
  if (!app.calcState.view) app.calcState.view = { x0: -10, x1: 10, y0: -6, y1: 6 };
  return app.calcState.view;
}

function clampView(v) {
  let xSpan = v.x1 - v.x0;
  let ySpan = v.y1 - v.y0;
  if (!Number.isFinite(xSpan) || xSpan <= 0) { v.x0 = -10; v.x1 = 10; xSpan = 20; }
  if (!Number.isFinite(ySpan) || ySpan <= 0) { v.y0 = -6; v.y1 = 6; ySpan = 12; }
  const cx = (v.x0 + v.x1) / 2;
  const cy = (v.y0 + v.y1) / 2;
  xSpan = Math.min(1e6, Math.max(1e-4, xSpan));
  ySpan = Math.min(1e6, Math.max(1e-4, ySpan));
  v.x0 = cx - xSpan / 2;
  v.x1 = cx + xSpan / 2;
  v.y0 = cy - ySpan / 2;
  v.y1 = cy + ySpan / 2;
}

function calcParse(src) {
  const raw = String(src || '').trim();
  if (!raw) return { empty: true, text: '' };
  let text = raw;
  if (/[\\^_{}]/.test(raw)) {
    const skill = latexToSkill(raw);
    if (skill && skill.incomplete) return { empty: true, text: '' };
    if (skill == null) return { error: "Can't read that math.", text: raw };
    text = String(skill).trim();
  }
  text = text.replace(/^[yY]\s*=\s*/, '');
  if (!text) return { empty: true, text: '' };
  if (typeof SkillExpr === 'undefined') return { error: 'Calculator failed to load.', text };
  try {
    return { ast: SkillExpr.parse(text, ['x']), text };
  } catch (err) {
    return { error: (err && err.message) || 'Could not read that expression.', text };
  }
}

function sampleFn(ast, x0, x1, n) {
  const pts = new Array(n);
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i / denom);
    pts[i] = { x: x, y: SkillExpr.evaluate(ast, { x: x }) };
  }
  return pts;
}

function fitY(v, samples) {
  const ys = [];
  for (let r = 0; r < samples.length; r++) {
    const row = samples[r];
    if (!row) continue;
    for (let i = 0; i < row.length; i++) {
      const y = row[i].y;
      if (y == null || !Number.isFinite(y) || Math.abs(y) > 1e6) continue;
      ys.push(y);
    }
  }
  if (ys.length < 8) return;
  ys.sort((a, b) => a - b);
  let lo = ys[Math.floor((ys.length - 1) * 0.05)];
  let hi = ys[Math.ceil((ys.length - 1) * 0.95)];
  if (!(hi > lo)) { lo -= 1; hi += 1; }
  const span = hi - lo;
  const pad = span * 0.12;
  lo -= pad;
  hi += pad;
  if (lo > 0 && lo < span) lo = -pad;
  if (hi < 0 && -hi < span) hi = pad;
  v.y0 = lo;
  v.y1 = hi;
}

function niceStep(span) {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const rough = span / 6;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  if (!Number.isFinite(pow) || pow === 0) return 1;
  const err = rough / pow;
  const m = err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
  return m * pow;
}

function axisTicks(a, b, step) {
  const out = [];
  if (!(step > 0) || !Number.isFinite(a) || !Number.isFinite(b)) return out;
  let t = Math.ceil((a / step) - 1e-9) * step;
  for (let n = 0; t <= b + step * 1e-6 && n < 40; t += step, n++) out.push(t);
  return out;
}

function tickLabel(n, step) {
  if (!Number.isFinite(n)) return '';
  const gap = step > 0 && Number.isFinite(step) ? step : 0;
  const a = Math.abs(n);
  if (a <= 1e-15 || (gap > 0 && a < gap * 1e-6)) return '0';
  if (a >= 10000 || a < 0.001) {
    let digits = 0;
    if (gap > 0) {
      const exp = Math.floor(Math.log10(Math.max(a, gap)));
      const stepExp = Math.floor(Math.log10(gap));
      digits = Math.max(0, Math.min(8, exp - stepExp));
    }
    return n.toExponential(digits).replace(/(\.\d*?)0+e/, '$1e').replace(/\.e/, 'e').replace(/e\+/, 'e');
  }
  const places = gap > 0 ? Math.max(0, Math.min(8, Math.ceil(-Math.log10(gap * 0.99)))) : 6;
  const scale = Math.pow(10, places);
  return String(Math.round(n * scale) / scale);
}

function sizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.max(1, Math.round(rect.width * dpr));
  const bh = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx: ctx, w: rect.width, h: rect.height };
}

/**
 * Canvas colors for the graph. Day mode keeps the original white plot.
 * Night mode reads the tutor night CSS variables so the plot matches the panel.
 */
function calcPalette() {
  const html = document.documentElement;
  if (!html.classList.contains('night-ui')) {
    return { bg: '#ffffff', grid: '#e7ebf3', axis: '#1d2433', label: '#8a93a7' };
  }
  const css = getComputedStyle(html);
  const read = (name, fallback) => {
    const value = css.getPropertyValue(name).trim();
    return value || fallback;
  };
  return {
    bg: read('--night-inset', '#101722'),
    grid: read('--night-line', '#3a465c'),
    axis: read('--night-ink', '#f4f7fb'),
    label: read('--night-mute', '#c5d0e0')
  };
}

function drawCalc(retry) {
  const canvas = app.$('calcCanvas');
  if (!canvas || !app.calcState.open) return;
  const parsed = app.calcState.rows.map(calcParse);
  parsed.forEach((p, i) => {
    const err = app.$('calcErr' + i);
    const input = app.$('calcFn' + i);
    if (err) err.textContent = p.error || '';
    if (input) input.setAttribute('aria-invalid', p.error ? 'true' : 'false');
  });
  const sized = sizeCanvas(canvas);
  if (sized.w < 2 || sized.h < 2) {
    if (!retry) requestAnimationFrame(() => { if (app.calcState.open) drawCalc(true); });
    return;
  }
  const v = calcView();
  const key = calcFitKey();
  if (key !== app.calcState.fitKey) {
    app.calcState.fitKey = key;
    app.calcState.viewPinned = false;
  }
  const n = Math.max(180, Math.floor(sized.w));
  const samples = parsed.map(p => p.ast ? sampleFn(p.ast, v.x0, v.x1, n) : null);
  if (!app.calcState.viewPinned) fitY(v, samples);
  clampView(v);
  paintCalc(sized.ctx, sized.w, sized.h, v, parsed, samples);
}

function paintCalc(ctx, w, h, v, parsed, samples) {
  const canvas = app.$('calcCanvas');
  const pal = calcPalette();
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);
  const xSpan = v.x1 - v.x0;
  const ySpan = v.y1 - v.y0;
  const X = x => (x - v.x0) / xSpan * w;
  const Y = y => (v.y1 - y) / ySpan * h;
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = pal.label;
  const xStep = niceStep(xSpan);
  const yStep = niceStep(ySpan);
  const xTicks = axisTicks(v.x0, v.x1, xStep);
  const yTicks = axisTicks(v.y0, v.y1, yStep);
  ctx.strokeStyle = pal.grid;
  ctx.beginPath();
  xTicks.forEach(t => { const px = X(t); ctx.moveTo(px, 0); ctx.lineTo(px, h); });
  yTicks.forEach(t => { const py = Y(t); ctx.moveTo(0, py); ctx.lineTo(w, py); });
  ctx.stroke();
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (v.y0 < 0 && v.y1 > 0) { const py = Y(0); ctx.moveTo(0, py); ctx.lineTo(w, py); }
  if (v.x0 < 0 && v.x1 > 0) { const px = X(0); ctx.moveTo(px, 0); ctx.lineTo(px, h); }
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let prevX = '';
  xTicks.forEach(t => {
    if (Math.abs(t) < xSpan * 1e-6) return;
    const px = X(t);
    if (px < 16 || px > w - 16) return;
    const label = tickLabel(t, xStep);
    if (!label || label === prevX) return;
    prevX = label;
    ctx.fillText(label, px, Math.min(h - 16, Math.max(2, Y(0) + 3)));
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let prevY = '';
  yTicks.forEach(t => {
    if (Math.abs(t) < ySpan * 1e-6) return;
    const py = Y(t);
    if (py < 10 || py > h - 10) return;
    const label = tickLabel(t, yStep);
    if (!label || label === prevY) return;
    prevY = label;
    ctx.fillText(label, Math.min(w - 36, Math.max(4, X(0) + 4)), py);
  });
  let curves = 0;
  const names = [];
  samples.forEach((row, i) => {
    if (!row || !parsed[i].ast) return;
    names.push(parsed[i].text);
    ctx.beginPath();
    ctx.strokeStyle = calcRowPaint(i);
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let pen = false;
    let prev = null;
    let finite = 0;
    for (let k = 0; k < row.length; k++) {
      const p = row[k];
      if (p.y == null || !Number.isFinite(p.y)) { pen = false; prev = null; continue; }
      finite++;
      if (prev && Math.abs(p.y - prev.y) > ySpan * 1.25) pen = false;
      const px = X(p.x);
      const py = Y(p.y);
      if (!pen) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
      pen = true;
      prev = p;
    }
    ctx.stroke();
    if (finite >= 2) curves++;
  });
  if (canvas) {
    canvas.dataset.curves = String(curves);
    canvas.setAttribute('aria-label', (names.length ? 'Graph of ' + names.join(' and ') : 'Empty graph') + '. Arrow keys pan. Plus and minus zoom.');
  }
}

function panCalc(dx, dy) {
  const v = calcView();
  v.x0 += dx; v.x1 += dx; v.y0 += dy; v.y1 += dy;
  app.calcState.viewPinned = true;
  clampView(v);
  drawCalc();
}

function panByPixels(dxPx, dyPx) {
  const canvas = app.$('calcCanvas');
  const v = calcView();
  const w = (canvas && canvas.clientWidth) || 1;
  const h = (canvas && canvas.clientHeight) || 1;
  panCalc(-(dxPx / w) * (v.x1 - v.x0), (dyPx / h) * (v.y1 - v.y0));
}

function zoomCalc(factor, px, py) {
  if (!Number.isFinite(factor) || factor <= 0) return;
  const canvas = app.$('calcCanvas');
  const v = calcView();
  const w = (canvas && canvas.clientWidth) || 1;
  const h = (canvas && canvas.clientHeight) || 1;
  const fx = px == null ? 0.5 : px / w;
  const fy = py == null ? 0.5 : py / h;
  const x = v.x0 + fx * (v.x1 - v.x0);
  const y = v.y1 - fy * (v.y1 - v.y0);
  const nx = (v.x1 - v.x0) / factor;
  const ny = (v.y1 - v.y0) / factor;
  v.x0 = x - fx * nx;
  v.x1 = v.x0 + nx;
  v.y1 = y + fy * ny;
  v.y0 = v.y1 - ny;
  app.calcState.viewPinned = true;
  clampView(v);
  drawCalc();
}

function resetCalcView() {
  app.calcState.view = { x0: -10, x1: 10, y0: -6, y1: 6 };
  app.calcState.viewPinned = true;
  app.calcState.fitKey = calcFitKey();
  drawCalc();
}

const calcPointers = new Map();
let calcPinch = null;

function calcPointerDown(e) {
  if (e.button != null && e.button !== 0) return;
  const canvas = app.$('calcCanvas');
  if (!canvas) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
  calcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (calcPointers.size === 2) {
    const pts = [...calcPointers.values()];
    calcPinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1 };
  }
}

function calcPointerMove(e) {
  if (!calcPointers.has(e.pointerId)) return;
  const prev = calcPointers.get(e.pointerId);
  calcPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (calcPointers.size >= 2 && calcPinch) {
    const pts = [...calcPointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
    const canvas = app.$('calcCanvas');
    const rect = canvas.getBoundingClientRect();
    const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
    const my = (pts[0].y + pts[1].y) / 2 - rect.top;
    const factor = dist / calcPinch.dist;
    calcPinch.dist = dist;
    if (factor > 0 && Number.isFinite(factor)) zoomCalc(factor, mx, my);
    return;
  }
  panByPixels(e.clientX - prev.x, e.clientY - prev.y);
}

function clearCalcPointers() {
  calcPointers.clear();
  calcPinch = null;
}

function calcPointerEnd(e) {
  calcPointers.delete(e.pointerId);
  if (calcPointers.size < 2) calcPinch = null;
}

function calcWheel(e) {
  e.preventDefault();
  const canvas = app.$('calcCanvas');
  const rect = canvas.getBoundingClientRect();
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  zoomCalc(factor, e.clientX - rect.left, e.clientY - rect.top);
}

function calcKey(e) {
  const v = calcView();
  const xSpan = v.x1 - v.x0;
  const ySpan = v.y1 - v.y0;
  let used = true;
  if (e.key === 'ArrowLeft') panCalc(xSpan * -0.12, 0);
  else if (e.key === 'ArrowRight') panCalc(xSpan * 0.12, 0);
  else if (e.key === 'ArrowUp') panCalc(0, ySpan * 0.12);
  else if (e.key === 'ArrowDown') panCalc(0, ySpan * -0.12);
  else if (e.key === '+' || e.key === '=') zoomCalc(1.25);
  else if (e.key === '-' || e.key === '_') zoomCalc(1 / 1.25);
  else if (e.key === '0' || e.key === 'Home') resetCalcView();
  else used = false;
  if (used) e.preventDefault();
}

function calcFmt(v) {
  if (!Number.isFinite(v)) return 'undefined';
  if (Object.is(v, -0) || v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-4) {
    return v.toExponential(6).replace(/\.?0+e/, 'e').replace(/e\+/, 'e');
  }
  return String(Number(v.toPrecision(8)));
}

function readStoredCalcWidth() {
  try {
    const n = parseFloat(localStorage.getItem(app.CALC_WIDTH_KEY));
    return Number.isFinite(n) ? n : null;
  } catch (e) { return null; }
}
function writeStoredCalcWidth(px) {
  try { localStorage.setItem(app.CALC_WIDTH_KEY, String(Math.round(px))); } catch (e) { }
}
function calcPreferredLimits() {
  const vw = document.documentElement.clientWidth || window.innerWidth || 400;
  const max = Math.min(680, Math.max(160, Math.floor(vw - 240)));
  const min = Math.min(280, max);
  return { min: min, max: max };
}

function calcWidthLimits() {
  const base = calcPreferredLimits();
  const vw = document.documentElement.clientWidth || window.innerWidth || 400;
  let beside = 240;
  const quiz = app.$('quiz');
  const tutor = app.$('tutorPanel');
  if (vw > 720 && quiz && quiz.classList.contains('tutor-open') && tutor && !tutor.hidden) {
    const tutorW = Math.ceil(tutor.getBoundingClientRect().width);
    if (tutorW > 0) beside += tutorW;
  }
  const room = Math.floor(vw - beside);
  const max = Math.min(base.max, Math.max(160, room));
  const min = Math.min(base.min, max);
  return { min: min, max: max };
}
function calcCurrentWidth() {
  const panel = app.$('calcPanel');
  if (panel) {
    const w = panel.getBoundingClientRect().width;
    if (w > 40) return w;
  }
  const custom = parseFloat(document.documentElement.style.getPropertyValue('--calc-w'));
  if (Number.isFinite(custom)) return custom;
  return Math.min(400, calcWidthLimits().max);
}
function applyCalcWidth(px, save) {
  const prefer = calcPreferredLimits();
  const preferred = Math.round(Math.min(prefer.max, Math.max(prefer.min, px)));
  const limits = calcWidthLimits();
  const width = Math.round(Math.min(limits.max, Math.max(limits.min, preferred)));
  const prev = document.documentElement.style.getPropertyValue('--calc-w');
  document.documentElement.style.setProperty('--calc-w', width + 'px');
  const handle = app.$('calcResize');
  if (handle) {
    handle.setAttribute('aria-valuemin', String(limits.min));
    handle.setAttribute('aria-valuemax', String(limits.max));
    handle.setAttribute('aria-valuenow', String(width));
  }
  if (save) writeStoredCalcWidth(width);
  if (prev !== width + 'px') drawCalc();
  return width;
}
let calcWidthListen = false;
function syncCalcWidthFromStore() {
  const stored = readStoredCalcWidth();
  if (stored != null) applyCalcWidth(stored, false);
  if (calcWidthListen) return;
  calcWidthListen = true;
  window.addEventListener('resize', reclampCalcWidth);
  document.addEventListener('skilltree-tutor-layout', reclampCalcWidth);
}

function reclampCalcWidth() {
  if (app.calcResize) return;
  if ((document.documentElement.clientWidth || window.innerWidth || 0) <= 720) return;
  const stored = readStoredCalcWidth();
  const custom = document.documentElement.style.getPropertyValue('--calc-w');
  if (stored == null && !custom) return;
  applyCalcWidth(stored != null ? stored : calcCurrentWidth(), false);
}
function endCalcResize(e) {
  if (!app.calcResize) return;
  const gesture = app.calcResize;
  app.calcResize = null;
  const handle = app.$('calcResize');
  if (handle) handle.classList.remove('dragging');
  let moved = !!gesture.moved;
  let target = gesture.last != null ? gesture.last : gesture.start;
  if (e && e.clientX != null && e.pointerId === gesture.id && e.type !== 'lostpointercapture') {
    const delta = gesture.x - e.clientX;
    if (Math.abs(delta) >= 12) moved = true;
    if (moved) target = gesture.start + delta;
  }
  if (!moved) return;
  const next = applyCalcWidth(target, false);
  // Pushing into the tutor clamp does not move the edge, so leave the saved width alone.
  if (Math.abs(next - gesture.start) >= 1) writeStoredCalcWidth(next);
}
function calcResizeDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.isPrimary === false) return;
  const handle = e.currentTarget;
  try { handle.setPointerCapture(e.pointerId); } catch (err) { }
  app.calcResize = { id: e.pointerId, x: e.clientX, start: calcCurrentWidth(), moved: false };
  handle.classList.add('dragging');
  e.preventDefault();
}
function calcResizeMove(e) {
  if (!app.calcResize || e.pointerId !== app.calcResize.id) return;
  const delta = app.calcResize.x - e.clientX;
  if (Math.abs(delta) >= 12) app.calcResize.moved = true;
  if (app.calcResize.moved) {
    app.calcResize.last = app.calcResize.start + delta;
    applyCalcWidth(app.calcResize.last, false);
  }
  e.preventDefault();
}
function calcResizeKey(e) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  const step = e.shiftKey ? 48 : 16;
  const from = calcCurrentWidth();
  const next = applyCalcWidth(from + (e.key === 'ArrowLeft' ? step : -step), false);
  if (Math.abs(next - from) >= 1) writeStoredCalcWidth(next);
}
function bindCalcResize() {
  const handle = app.$('calcResize');
  if (!handle || handle.dataset.bound) return;
  handle.dataset.bound = '1';
  handle.addEventListener('pointerdown', calcResizeDown);
  handle.addEventListener('pointermove', calcResizeMove);
  handle.addEventListener('pointerup', endCalcResize);
  handle.addEventListener('pointercancel', endCalcResize);
  handle.addEventListener('lostpointercapture', endCalcResize);
  handle.addEventListener('keydown', calcResizeKey);
}
function latexToSkill(src) {
  const s = String(src || '');
  let i = 0;
  let bad = false;
  let incomplete = false;
  const names = {
    pi: 'pi', theta: 'theta', alpha: 'alpha', beta: 'beta', gamma: 'gamma',
    delta: 'delta', epsilon: 'epsilon', varepsilon: 'epsilon', lambda: 'lambda',
    mu: 'mu', nu: 'nu', xi: 'xi', rho: 'rho', sigma: 'sigma', tau: 'tau',
    phi: 'phi', varphi: 'phi', chi: 'chi', psi: 'psi', omega: 'omega',
    Gamma: 'Gamma', Delta: 'Delta', Theta: 'Theta', Lambda: 'Lambda',
    Xi: 'Xi', Pi: 'Pi', Sigma: 'Sigma', Phi: 'Phi', Psi: 'Psi', Omega: 'Omega',
    sin: 'sin', cos: 'cos', tan: 'tan', ln: 'ln', log: 'log', exp: 'exp', abs: 'abs',
    cdot: '*', times: '*', div: '/'
  };
  function skip() { while (s[i] === ' ' || s[i] === '\t') i++; }
  function parseSeq(stop) {
    let out = '';
    while (i < s.length && s[i] !== stop) {
      const from = i;
      skip();
      const spaced = i > from;
      if (i >= s.length || s[i] === stop) break;
      // MathQuill writes a space after a command. That space separates tokens
      // (\pi r is pi times r), so keep it as multiplication instead of gluing names.
      if (spaced && out && /[A-Za-z0-9_)]$/.test(out) && /[A-Za-z0-9({\\]/.test(s[i])) out += '*';
      if (s[i] === '^') {
        i++;
        const exp = parseGroup();
        if (!exp) { incomplete = true; continue; }
        out += '^(' + exp + ')';
        continue;
      }
      if (s[i] === '_') {
        i++;
        const sub = parseGroup();
        if (!sub) { incomplete = true; continue; }
        if (/^[A-Za-z0-9]+$/.test(sub)) out += '_' + sub;
        else bad = true;
        continue;
      }
      const before = i;
      out += parseAtom();
      if (i === before) { bad = true; i++; }
    }
    return out;
  }
  function parseGroup() {
    skip();
    if (s[i] === '{') { i++; const inner = parseSeq('}'); if (s[i] === '}') i++; return inner; }
    return parseAtom();
  }
  function parseAtom() {
    skip();
    if (i >= s.length) return '';
    if (s[i] === '{') return parseGroup();
    if (s[i] === '\\') return parseCommand();
    if (s[i] === '^' || s[i] === '_') return '';
    if (s[i] === '}') { bad = true; i++; return ''; }
    return s[i++];
  }
  function parseCommand() {
    i++;
    if (s[i] === ' ' || s[i] === ',' || s[i] === ';' || s[i] === '!' || s[i] === ':') { i++; return ''; }
    if (s[i] === '\\') { i++; return ''; }
    if (s[i] && '\\{}()[]|%&'.includes(s[i])) return s[i++];
    let name = '';
    while (i < s.length && /[A-Za-z]/.test(s[i])) name += s[i++];
    if (!name) { bad = true; return ''; }
    if (name === 'left' || name === 'right') return '';
    if (name === 'frac' || name === 'dfrac' || name === 'cfrac' || name === 'tfrac') {
      const num = parseGroup();
      const den = parseGroup();
      if (!num || !den) { incomplete = true; return ''; }
      return '(' + num + ')/(' + den + ')';
    }
    if (name === 'sqrt') {
      let n = '';
      skip();
      if (s[i] === '[') { i++; n = parseSeq(']'); if (s[i] === ']') i++; }
      const body = parseGroup();
      if (!body) { incomplete = true; return ''; }
      if (String(n).trim()) return '(' + body + ')^(1/(' + n + '))';
      return 'sqrt(' + body + ')';
    }
    if (name === 'operatorname') return parseGroup();
    if (Object.prototype.hasOwnProperty.call(names, name)) return names[name];
    bad = true;
    return '';
  }
  const text = parseSeq('');
  if (bad) return null;
  if (incomplete) return { incomplete: true };
  return text.trim();
}
function splitCalcDef(text) {
  let depth = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '=' && depth === 0) {
      const name = text.slice(0, k).trim();
      const expr = text.slice(k + 1).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return { error: 'Use a name, then =.' };
      if (name === 'e' || name === 'E' || name === 'pi') return { error: name + ' is reserved.' };
      if (typeof SkillExpr !== 'undefined' && SkillExpr.FUNCS.indexOf(name) >= 0) return { error: name + ' is a function.' };
      if (!expr) return { incomplete: true };
      return { name: name, expr: expr };
    }
  }
  return { expr: text };
}
function calcExprResults() {
  const defined = [];
  const env = {};
  return app.calcState.exprs.map(latex => {
    const skill = latexToSkill(latex);
    if (skill && skill.incomplete) return { kind: 'quiet', text: 'incomplete' };
    if (skill == null) return { kind: 'bad', text: "Can't read that math." };
    if (!skill) return { kind: 'empty', text: '' };
    const split = splitCalcDef(skill);
    if (split.error) return { kind: 'bad', text: split.error };
    if (split.incomplete) return { kind: 'quiet', text: 'incomplete' };
    if (typeof SkillExpr === 'undefined') return { kind: 'bad', text: 'Calculator failed to load.' };
    let ast;
    try { ast = SkillExpr.parse(split.expr, defined.slice()); }
    catch (err) {
      const msg = (err && err.message) || 'Could not read that expression.';
      if (/ended early|expected|enter an expression/.test(msg)) return { kind: 'quiet', text: 'incomplete' };
      return { kind: 'bad', text: msg };
    }
    const val = SkillExpr.evaluate(ast, env);
    if (val == null) return { kind: 'bad', text: 'Not a finite number.' };
    if (split.name) {
      env[split.name] = val;
      if (defined.indexOf(split.name) < 0) defined.push(split.name);
    }
    return { kind: 'ok', text: calcFmt(val) };
  });
}
function refreshExprResults() {
  calcExprResults().forEach((row, i) => {
    const out = app.$('calcRes' + i);
    const field = app.$('calcExpr' + i);
    if (out) {
      out.classList.toggle('quiet', row.kind === 'quiet');
      out.classList.toggle('bad', row.kind === 'bad');
      out.textContent = row.text;
    }
    if (field) field.setAttribute('aria-invalid', row.kind === 'bad' ? 'true' : 'false');
  });
}
function calcMathQuill() {
  try { return window.MathQuill && window.MathQuill.getInterface && window.MathQuill.getInterface(2); }
  catch (e) { return null; }
}
/* KaTeX faces load after the first MathQuill layout. Delimiter and radical
   scales are measured once, so a field keeps fallback metrics until something
   reflows it. A hidden panel reports 0 height, including the mount that
   happens before setCalcOpen unhides it, so that reflow waits until open. */
let calcMathFontsDone = false;
let calcMathFontPromise = null;
function whenCalcMathFonts() {
  if (calcMathFontPromise) return calcMathFontPromise;
  if (!document.fonts || !document.fonts.load) {
    calcMathFontsDone = true;
    calcMathFontPromise = Promise.resolve();
    return calcMathFontPromise;
  }
  const sample = '√()αβπλ∑';
  calcMathFontPromise = Promise.all([
    document.fonts.load('16px KaTeX_Main', sample),
    document.fonts.load('italic 16px KaTeX_Math', sample),
    document.fonts.load('16px KaTeX_AMS', sample),
    document.fonts.load('16px KaTeX_Size1', sample)
  ]).then(() => { calcMathFontsDone = true; }, () => { calcMathFontsDone = true; });
  return calcMathFontPromise;
}
function reflowCalcFieldWhenShown(field) {
  const root = field && field.__controller && field.__controller.root;
  if (!root || !root.postOrder) return;
  const apply = () => {
    const panel = app.$('calcPanel');
    if (!calcMathFontsDone || !app.calcState.open || !panel || panel.hidden) return;
    field._katexReflow = false;
    try { root.postOrder('reflow'); } catch (e) {}
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(apply));
  else apply();
}
function reflowPendingCalcFields() {
  app.calcFnFields.concat(app.calcFields).forEach(field => { if (field && field._katexReflow) reflowCalcFieldWhenShown(field); });
}
function watchCalcMathFonts() {
  if (watchCalcMathFonts.armed) return;
  watchCalcMathFonts.armed = true;
  whenCalcMathFonts().then(() => reflowPendingCalcFields());
}
/** Read a mounted math field's current list index from its span id, so a reorder cannot write into the old slot. */
function calcMathLiveIndex(span, bucket, fallback) {
  const prefix = bucket === 'rows' ? 'calcFn' : 'calcExpr';
  const id = span && span.id ? span.id : '';
  if (id.indexOf(prefix) === 0) {
    const n = parseInt(id.slice(prefix.length), 10);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return fallback;
}
function mountCalcMath(span, index, bucket) {
  bucket = bucket === 'rows' ? 'rows' : 'exprs';
  const list = () => app.calcState[bucket];
  const liveIndex = () => calcMathLiveIndex(span, bucket, index);
  const MQ = calcMathQuill();
  if (!MQ) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'calc-fn';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = list()[index] || '';
    input.setAttribute('aria-label', span.getAttribute('aria-label') || 'Expression');
    input.addEventListener('input', () => {
      const at = liveIndex();
      if (bucket === 'rows') {
        if (app.calcState.rows[at] === input.value) return;
        app.calcState.rows[at] = input.value;
        drawCalc();
      } else noteExprLatex(at, input.value);
    });
    span.append(input);
    return {
      latex: function (v) {
        const at = liveIndex();
        if (arguments.length) { input.value = v; list()[at] = v; return this; }
        return input.value;
      },
      focus: function () { input.focus(); return this; },
      revert: function () { input.remove(); }
    };
  }
  let mute = true;
  const field = MQ.MathField(span, {
    spaceBehavesLikeTab: true,
    autoCommands: 'pi theta sqrt alpha beta gamma delta epsilon lambda mu nu sigma phi omega',
    handlers: {
      edit: function (mf) {
        if (mute || !mf || typeof mf.latex !== 'function') return;
        const latex = mf.latex();
        const at = liveIndex();
        if (bucket === 'rows') {
          if (app.calcState.rows[at] === latex) return;
          app.calcState.rows[at] = latex;
          drawCalc();
          return;
        }
        noteExprLatex(at, latex);
      }
    }
  });
  const saved = list()[index];
  if (saved) {
    try { field.latex(saved); } catch (e) { list()[index] = ''; }
  }
  mute = false;
  const panel = app.$('calcPanel');
  if (!calcMathFontsDone || !app.calcState.open || !panel || panel.hidden) {
    field._katexReflow = true;
    if (!calcMathFontsDone) watchCalcMathFonts();
  }
  return field;
}
function dropCalcFields() {
  const fields = app.calcFields.splice(0, app.calcFields.length);
  fields.forEach(field => { try { if (field && field.revert) field.revert(); } catch (e) { } });
}
function dropCalcFnFields() {
  const fields = app.calcFnFields.splice(0, app.calcFnFields.length);
  fields.forEach(field => { try { if (field && field.revert) field.revert(); } catch (e) { } });
}
function exprBlank(latex) {
  return !String(latex || '').trim();
}
function ensureExprTail() {
  const rows = app.calcState.exprs;
  if (!rows.length) { app.calcState.exprs = ['']; return; }
  while (rows.length > 1 && exprBlank(rows[rows.length - 1]) && exprBlank(rows[rows.length - 2])) rows.pop();
  if (!exprBlank(rows[rows.length - 1]) && rows.length < app.CALC_EXPR_MAX) rows.push('');
}
function syncExprRowChrome() {
  const host = app.$('calcExprs');
  if (!host) return;
  const last = app.calcState.exprs.length - 1;
  const only = last === 0;
  [...host.children].forEach((row, i) => {
    const tail = i === last && exprBlank(app.calcState.exprs[i]);
    row.classList.toggle('calc-expr-tail', tail);
    syncExprDragHandle(row, i, !tail && calcExprMovableCount() > 1);
    const btn = row.querySelector('.calc-remove');
    if (!btn) return;
    btn.hidden = !only && tail;
    btn.textContent = only ? 'Clear' : '×';
    btn.setAttribute('aria-label', only ? 'Clear expression 1' : 'Delete expression ' + (i + 1));
  });
}

/** Keep each evaluation row's drag handle in sync when a tail row is added or cleared without a full remount. */
function syncExprDragHandle(row, index, enabled) {
  const current = row.firstElementChild;
  const wantsHandle = !!enabled;
  const hasHandle = current && current.classList.contains('calc-drag');
  if (wantsHandle === hasHandle && current) {
    if (hasHandle) {
      current.setAttribute('aria-label', 'Reorder expression ' + (index + 1) + '. Arrow keys move it up or down.');
    }
    return;
  }
  const next = calcDragHandle('exprs', index, wantsHandle);
  if (current) current.replaceWith(next);
  else row.insertBefore(next, row.firstChild);
}
function appendExprRow(i) {
  const host = app.$('calcExprs');
  if (!host) return;
  const span = app.el('span', {
    id: 'calcExpr' + i,
    class: 'calc-math',
    'aria-label': 'Expression ' + (i + 1)
  });
  const last = app.calcState.exprs.length - 1;
  const tail = i === last && exprBlank(app.calcState.exprs[i]) && last > 0;
  const row = app.el('div', { class: 'calc-expr' },
    calcDragHandle('exprs', i, !tail && calcExprMovableCount() > 1),
    app.el('span', { class: 'calc-field' },
      app.el('span', { class: 'calc-ph', 'aria-hidden': 'true', text: 'type an expression' }),
      span),
    app.el('output', { id: 'calcRes' + i, class: 'calc-result', for: 'calcExpr' + i }),
    app.el('button', {
      type: 'button',
      class: 'btn small calc-remove',
      id: 'calcExprDel' + i,
      onclick: () => calcDeleteExpr(i)
    }, '×'));
  host.append(row);
  span.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    // MathQuill commits a backslash command on Enter. Adding a row here drops it.
    if (span.querySelector('.mq-latex-command-input')) return;
    e.preventDefault();
    e.stopPropagation();
    const at = i;
    setTimeout(() => calcAddExpr(at), 0);
  }, true);
  app.calcFields[i] = mountCalcMath(span, i, 'exprs');
}
function dropLastExprField() {
  const field = app.calcFields.pop();
  try { if (field && field.revert) field.revert(); } catch (e) { }
  const host = app.$('calcExprs');
  if (host && host.lastElementChild) host.lastElementChild.remove();
}
function noteExprLatex(index, latex) {
  if (app.calcState.exprs[index] === latex) return;
  const wasBlank = exprBlank(app.calcState.exprs[index]);
  app.calcState.exprs[index] = latex;
  const last = app.calcState.exprs.length - 1;
  if (index === last && !exprBlank(latex) && app.calcState.exprs.length < app.CALC_EXPR_MAX) {
    app.calcState.exprs.push('');
    appendExprRow(app.calcState.exprs.length - 1);
  } else if (!wasBlank && exprBlank(latex) && index === last - 1 && exprBlank(app.calcState.exprs[last])) {
    app.calcState.exprs.pop();
    dropLastExprField();
  }
  syncExprRowChrome();
  refreshExprResults();
}
function renderCalcExprs() {
  const host = app.$('calcExprs');
  if (!host) return;
  calcCancelRowDrag();
  dropCalcFields();
  ensureExprTail();
  host.replaceChildren();
  app.calcState.exprs.forEach((latex, i) => appendExprRow(i));
  syncExprRowChrome();
  refreshExprResults();
}
function calcAddExpr(after) {
  ensureExprTail();
  if (after == null) {
    const field = app.calcFields[app.calcState.exprs.length - 1];
    if (field && field.focus) field.focus();
    return;
  }
  const at = after + 1;
  const tail = app.calcState.exprs.length - 1;
  if (app.calcFields.length === app.calcState.exprs.length && ((at === tail && exprBlank(app.calcState.exprs[at])) || (at > tail && exprBlank(app.calcState.exprs[after])))) {
    const field = app.calcFields[Math.min(at, tail)];
    if (field && field.focus) field.focus();
    return;
  }
  if (app.calcState.exprs.length >= app.CALC_EXPR_MAX) return;
  app.calcState.exprs.splice(at, 0, '');
  ensureExprTail();
  renderCalcExprs();
  const field = app.calcFields[at];
  if (field && field.focus) field.focus();
}
function calcDeleteExpr(i) {
  if (app.calcState.exprs.length > 1) app.calcState.exprs.splice(i, 1);
  else app.calcState.exprs[0] = '';
  ensureExprTail();
  renderCalcExprs();
  const field = app.calcFields[Math.min(i, app.calcFields.length - 1)];
  if (field && field.focus) field.focus();
}

function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  for (let i = 0; i < 46; i++) {
    const d = app.el('i', { class: 'conf', style: `left:${Math.random() * 100}vw;background:${app.PALETTE[i % app.PALETTE.length]};animation-duration:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s;border-radius:${Math.random() > .5 ? '50%' : '2px'}` });
    document.body.append(d); setTimeout(() => d.remove(), 4000);
  }
}

document.addEventListener('skillgrove-sky', ev => {
  if (ev.detail && ev.detail.nightChanged && app.calcState && app.calcState.open) drawCalc();
});

app.confetti = confetti;
app.drawCalc = drawCalc;
app.dropCalcFields = dropCalcFields;
app.dropCalcFnFields = dropCalcFnFields;
app.mountQuestionTools = mountQuestionTools;
app.quizSurface = quizSurface;
app.renderCalcExprs = renderCalcExprs;
app.renderCalcRows = renderCalcRows;
app.setCalcOpen = setCalcOpen;
app.syncCalcWidthFromStore = syncCalcWidthFromStore;
app.tutorDashboard = tutorDashboard;
app.tutorSnapshot = tutorSnapshot;
});
