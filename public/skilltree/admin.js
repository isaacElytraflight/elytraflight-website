/* Owner-only usage, question alerts, and Professor Ginkgo spend. */
(function() {
'use strict';

const main = document.getElementById('sgMain');
const who = document.getElementById('sgWho');
let labels = { skills: {}, boxes: {} };
let client = null;
let started = false;
let usageGen = 0;
let usageRange = 30;
let usageReady = false;
let usageInFlight = false;

function el(tag, props) {
  const node = document.createElement(tag);
  if (props) Object.keys(props).forEach(key => {
    const value = props[key];
    if (value == null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  });
  for (let i = 2; i < arguments.length; i++) {
    const kid = arguments[i];
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function show(node) {
  clear(main);
  main.append(node);
}

function skillLabel(id) {
  if (id == null || id === '') return '—';
  return labels.skills[id] || id;
}
function boxLabel(id) {
  if (id == null || id === '' || id === 'all') return 'All boxes';
  if (id === 'none') return 'Nothing selected';
  if (id === 'focus') return 'Focus';
  return labels.boxes[id] || id;
}
function num(value) {
  if (value == null || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : '—';
}
function pct(value) {
  if (value == null || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return (Math.round(n * 1000) / 10).toFixed(1) + '%';
}

function stat(label, value) {
  return el('div', { class: 'stat' }, el('b', { text: num(value) }), el('span', { text: label }));
}

function table(headers, rows) {
  const wrap = el('table');
  const head = el('tr');
  headers.forEach(name => head.append(el('th', { text: name })));
  wrap.append(el('thead', null, head));
  const body = el('tbody');
  if (!rows.length) body.append(el('tr', null, el('td', { colspan: String(headers.length), text: 'None yet.' })));
  rows.forEach(cells => {
    const tr = el('tr');
    cells.forEach(cell => tr.append(el('td', { text: cell == null ? '—' : String(cell) })));
    body.append(tr);
  });
  wrap.append(body);
  return wrap;
}

function choiceLine(choice) {
  let role = '';
  if (choice.picks > 0 && choice.correct_picks === choice.picks) role = 'key';
  else if (choice.correct_picks === 0) role = 'distractor';
  const bits = ['Choice ' + choice.choice, num(choice.picks) + ' picks'];
  if (role) bits.push(role);
  return bits.join(' · ');
}

const ALERT_TEXT = {
  distractor: 'A distractor is picked more often than the key',
  too_hard: 'Very hard',
  too_easy: 'Very easy',
  many_flags: 'Many flags'
};

function alertCard(item) {
  const tags = el('div', { class: 'tags' });
  (item.alerts || []).forEach(code => {
    const cls = code === 'too_hard' ? 'tag hard' : code === 'too_easy' ? 'tag easy' : code === 'many_flags' ? 'tag flag' : 'tag';
    tags.append(el('span', { class: cls, text: ALERT_TEXT[code] || code }));
  });
  const card = el('article', { class: 'alert' },
    el('header', null,
      el('h3', { text: (item.question_id || 'Question') + ' · ' + skillLabel(item.skill_id) }),
      el('span', { class: 'meta', text: num(item.attempts) + ' attempts' })),
    tags,
    el('p', { class: 'meta', text: 'Correct ' + pct(item.p_correct) + ' · flags ' + num(item.flags) + ' · flag rate ' + pct(item.flag_rate) }));
  const choices = item.choices || [];
  if (choices.length) {
    const list = el('ul', { class: 'comments' });
    choices.forEach(choice => list.append(el('li', { text: choiceLine(choice) })));
    card.append(list);
  }
  const comments = item.comments || [];
  if (comments.length) {
    const list = el('ul', { class: 'comments' });
    comments.forEach(text => list.append(el('li', { text: text })));
    card.append(list);
  }
  return card;
}

function section(title, node) {
  return el('section', { class: 'card' }, el('h2', { text: title }), node);
}

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}
function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const v = round6(n);
  if (v === 0 || Math.abs(v) >= 0.01) return '$' + v.toFixed(2);
  return '$' + v.toFixed(4);
}
function tokens(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('en-US');
}
function textStat(label, value) {
  return el('div', { class: 'stat' }, el('b', { text: value }), el('span', { text: label }));
}
function parseDay(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}
function isoDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
function shortDay(iso) {
  const ms = parseDay(iso);
  if (ms == null) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const date = new Date(ms);
  return months[date.getUTCMonth()] + ' ' + date.getUTCDate();
}

function seriesFrom(days, startDay, endDay) {
  const byDay = new Map();
  (Array.isArray(days) ? days : []).forEach(raw => {
    if (!raw) return;
    const day = String(raw.usage_day || '');
    if (parseDay(day) == null) return;
    const cost = Number(raw.cost_usd);
    const users = Number(raw.users);
    const prev = byDay.get(day) || { day: day, cost: 0, users: 0 };
    prev.cost = round6(prev.cost + (Number.isFinite(cost) ? cost : 0));
    prev.users += Number.isFinite(users) ? Math.max(0, Math.round(users)) : 0;
    byDay.set(day, prev);
  });
  const keys = Array.from(byDay.keys()).sort();
  let lo = keys.length ? parseDay(keys[0]) : null;
  let hi = keys.length ? parseDay(keys[keys.length - 1]) : null;
  const start = parseDay(startDay);
  const end = parseDay(endDay);
  if (start != null) lo = lo == null ? start : Math.min(lo, start);
  if (end != null) hi = hi == null ? end : Math.max(hi, end);
  const rows = [];
  if (lo != null && hi != null && hi >= lo && (hi - lo) / 86400000 <= 3660) {
    for (let cursor = lo; cursor <= hi; cursor += 86400000) {
      const day = isoDay(cursor);
      rows.push(byDay.get(day) || { day: day, cost: 0, users: 0 });
    }
  } else {
    keys.forEach(day => rows.push(byDay.get(day)));
  }
  let cumulative = 0;
  rows.forEach(row => {
    cumulative = round6(cumulative + row.cost);
    row.cumulative = cumulative;
  });
  return rows;
}

function svgEl(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (attrs) Object.keys(attrs).forEach(key => node.setAttribute(key, String(attrs[key])));
  for (let i = 2; i < arguments.length; i++) {
    const kid = arguments[i];
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function chartApi() {
  return window.SkillgroveAdminChart;
}

/**
 * Largest finite value in `values`, or 0 when the list is empty or invalid.
 */
function seriesMax(values) {
  let max = 0;
  (values || []).forEach(value => {
    const n = Number(value);
    if (Number.isFinite(n) && n > max) max = n;
  });
  return max;
}

/**
 * Map a data value onto the SVG plot, using the nice scale max as the top.
 */
function plotY(value, scaleMax, height, padY, plotH) {
  const n = Number(value);
  const top = scaleMax > 0 && Number.isFinite(n) ? (Math.max(0, n) / scaleMax) * plotH : 0;
  return height - padY - top;
}

/**
 * Percent from the top of the SVG viewBox to a tick's gridline.
 * Matches chartSvg: height 220, padY 16.
 */
function tickTopPercent(tick, scaleMax) {
  const height = 220;
  const padY = 16;
  const plotH = height - padY * 2;
  const ratio = scaleMax > 0 ? Math.max(0, Math.min(1, Number(tick) / scaleMax)) : 0;
  const y = padY + (1 - ratio) * plotH;
  return (y / height) * 100;
}

/**
 * Axis title with units. Desktop CSS rotates it; phone CSS leaves it horizontal
 * so a long title cannot grow the plot row past the SVG.
 */
function chartAxisTitle(title, side) {
  return el('div', {
    class: 'chart-y-title chart-y-title-' + side,
    text: title
  });
}

/**
 * Tick labels placed on the same y as the SVG gridlines. Absolute positions
 * keep each label centered on its line instead of stretching with space-between.
 */
function chartAxisTicks(scale, kind, side) {
  const api = chartApi();
  const col = el('div', {
    class: 'chart-y-ticks chart-y-ticks-' + side,
    'data-axis': side,
    'data-kind': kind
  });
  let widest = 1;
  scale.ticks.forEach(tick => {
    const label = api.formatChartTick(tick, kind, scale);
    if (label.length > widest) widest = label.length;
    col.append(el('span', {
      class: 'chart-y-tick',
      'data-tick': String(tick),
      style: 'top:' + tickTopPercent(tick, scale.max).toFixed(3) + '%',
      text: label
    }));
  });
  // Absolute ticks do not size the column, so reserve room for the longest label.
  col.style.minWidth = widest + 'ch';
  return col;
}

/**
 * Draw the bar (and spend-line) plot. Bars use `primary.max`; the cumulative
 * line uses `secondary.max` so each series lines up with its own axis.
 */
function chartSvg(rows, mode, primary, secondary) {
  const w = 640;
  const h = 220;
  const padX = 8;
  const padY = 16;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;
  const n = Math.max(rows.length, 1);
  const spend = mode === 'spend';
  const label = spend
    ? 'Daily tutor spend and cumulative spend'
    : 'Daily active tutor users';
  const svg = svgEl('svg', {
    id: spend ? 'sgTutorSpend' : 'sgTutorUsers',
    class: 'chart',
    viewBox: '0 0 ' + w + ' ' + h,
    role: 'img',
    focusable: 'false',
    'aria-label': label
  });
  svg.append(svgEl('title', null, label));
  primary.ticks.forEach(tick => {
    const y = plotY(tick, primary.max, h, padY, plotH);
    svg.append(svgEl('line', {
      class: 'chart-grid',
      x1: padX, x2: w - padX, y1: y.toFixed(2), y2: y.toFixed(2),
      stroke: tick === 0 ? '#e3e7ef' : '#eef1f6',
      'stroke-width': tick === 0 ? '2' : '1'
    }));
  });
  const slot = plotW / n;
  rows.forEach((row, i) => {
    const value = spend ? row.cost : row.users;
    const y = plotY(value, primary.max, h, padY, plotH);
    const barH = Math.max(0, h - padY - y);
    const rect = svgEl('rect', {
      x: (padX + i * slot + slot * 0.19).toFixed(2),
      y: y.toFixed(2),
      width: Math.max(slot * 0.62, 0.5).toFixed(2),
      height: barH.toFixed(2),
      rx: '2',
      fill: spend ? '#6c5ce7' : '#1fb26b'
    });
    if (spend) {
      rect.setAttribute('data-day', row.day);
      rect.setAttribute('data-cost', String(row.cost));
      rect.setAttribute('data-cumulative', String(row.cumulative));
      rect.setAttribute('data-users', String(row.users));
    } else {
      rect.setAttribute('data-day', row.day);
      rect.setAttribute('data-users', String(row.users));
    }
    svg.append(rect);
  });
  if (spend && rows.length && secondary) {
    const points = rows.map((row, i) => {
      const cx = padX + i * slot + slot / 2;
      const cy = plotY(row.cumulative, secondary.max, h, padY, plotH);
      return cx.toFixed(2) + ',' + cy.toFixed(2);
    }).join(' ');
    svg.append(svgEl('polyline', {
      class: 'chart-cum',
      points: points,
      fill: 'none',
      stroke: '#ff7a59',
      'stroke-width': '3',
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round'
    }));
    const last = rows.length - 1;
    const cx = padX + last * slot + slot / 2;
    const cy = plotY(rows[last].cumulative, secondary.max, h, padY, plotH);
    svg.append(svgEl('circle', {
      cx: cx.toFixed(2),
      cy: cy.toFixed(2),
      r: '4',
      fill: '#ff7a59'
    }));
  }
  return svg;
}

/**
 * Wrap a chart SVG with its y-axis titles and tick labels.
 * Spend charts get a left daily-spend axis and a right cumulative axis
 * because those two series use independent scales.
 */
function chartPlot(rows, mode) {
  const api = chartApi();
  const spend = mode === 'spend';
  const primary = api.chartScale(
    seriesMax(rows.map(row => spend ? row.cost : row.users)),
    spend ? 'usd' : 'count'
  );
  const secondary = spend
    ? api.chartScale(seriesMax(rows.map(row => row.cumulative)), 'usd')
    : null;
  const first = rows.length ? shortDay(rows[0].day) : '';
  const last = rows.length ? shortDay(rows[rows.length - 1].day) : '';
  const frame = el('div', {
    class: 'chart-frame',
    'data-chart': spend ? 'spend' : 'users'
  });
  frame.append(chartAxisTitle(spend ? 'Spend (USD)' : 'Active learners', 'left'));
  frame.append(chartAxisTicks(primary, spend ? 'usd' : 'count', 'left'));
  frame.append(chartSvg(rows, mode, primary, secondary));
  if (secondary) {
    frame.append(chartAxisTicks(secondary, 'usd', 'right'));
    frame.append(chartAxisTitle('Cumulative (USD)', 'right'));
  }
  frame.append(el('div', { class: 'axis' }, el('span', { text: first }), el('span', { text: rows.length > 1 ? last : '' })));
  return frame;
}

function rangeButtons(active) {
  const bar = el('div', { class: 'ranges', id: 'sgRanges', role: 'group', 'aria-label': 'Date range' });
  [[7, '7 days'], [30, '30 days'], [90, '90 days'], [null, 'All']].forEach(item => {
    bar.append(el('button', {
      type: 'button',
      class: 'btn',
      id: item[0] == null ? 'sgRangeAll' : 'sgRange' + item[0],
      'data-range': item[0] == null ? 'all' : String(item[0]),
      'aria-pressed': item[0] === active ? 'true' : 'false',
      text: item[1]
    }));
  });
  return bar;
}

function chartBlock(title, plot, legend) {
  return el('div', { class: 'chart-block' },
    el('h3', { class: 'tutor-sub', text: title }),
    plot,
    legend);
}

function spendLegend() {
  return el('p', { class: 'legend' },
    el('span', null, el('i', { class: 'swatch spend' }), 'Daily spend'),
    el('span', null, el('i', { class: 'swatch total' }), 'Cumulative'));
}
function usersLegend() {
  return el('p', { class: 'legend' },
    el('span', null, el('i', { class: 'swatch users' }), 'Active tutors'));
}

function tutorShell(range) {
  return el('section', { class: 'card', id: 'sgTutor', 'aria-busy': 'true' },
    el('h2', { text: 'Professor Ginkgo' }),
    rangeButtons(range),
    el('p', { class: 'meta', id: 'sgTutorStatus', text: 'Loading usage…' }));
}

function tutorMissing(range) {
  return el('section', { class: 'card', id: 'sgTutor' },
    el('h2', { text: 'Professor Ginkgo' }),
    rangeButtons(range),
    el('p', { class: 'tutor-need', id: 'sgTutorNeed', text: 'Usage dashboard needs the admin_tutor_usage migration' }));
}

function tutorError(range) {
  return el('section', { class: 'card', id: 'sgTutor' },
    el('h2', { text: 'Professor Ginkgo' }),
    rangeButtons(range),
    el('p', { class: 'tutor-need', id: 'sgTutorError', text: 'Usage could not be loaded.' }));
}

function tutorPanel(data, range) {
  const totals = data.totals || {};
  const rows = seriesFrom(data.days, data.start_day, data.end_day);
  const rangeSpend = rows.length ? rows[rows.length - 1].cumulative : 0;
  const card = el('section', { class: 'card', id: 'sgTutor' },
    el('h2', { text: 'Professor Ginkgo' }),
    el('p', { class: 'lead', text: 'Tutor usage and spend. Totals are all-time. Graphs follow the selected range.' }),
    rangeButtons(range),
    el('div', { class: 'stats', id: 'sgTutorTotals' },
      textStat('All-time spend', money(totals.cost_usd)),
      textStat('This month', money(totals.month_cost_usd)),
      textStat('Input tokens', tokens(totals.input_tokens)),
      textStat('Output tokens', tokens(totals.output_tokens)),
      textStat('Tutor users', tokens(totals.users)),
      textStat('In this range', money(rangeSpend))));
  if (!rows.length) card.append(el('p', { class: 'meta', text: 'No tutor usage in this range.' }));
  else {
    card.append(chartBlock('Daily spend', chartPlot(rows, 'spend'), spendLegend()));
    card.append(chartBlock('Daily active tutors', chartPlot(rows, 'users'), usersLegend()));
  }
  const people = Array.isArray(data.top_users) ? data.top_users.slice(0, 20) : [];
  const tableRows = people.map(user => [
    user && user.user_id ? String(user.user_id) : '—',
    user && user.email ? String(user.email) : '—'
  ]);
  card.append(el('h3', { class: 'tutor-sub', text: 'Top users by cost' }));
  card.append(el('div', { class: 'tutor-users' }, table(['User', 'Email'], tableRows)));
  return card;
}

function replaceTutor(node) {
  const old = document.getElementById('sgTutor');
  if (old) old.replaceWith(node);
  else {
    const dash = document.getElementById('sgDash');
    if (dash) dash.insertBefore(node, dash.firstChild);
  }
}

function markRange(range) {
  const buttons = document.querySelectorAll('#sgTutor [data-range]');
  for (let i = 0; i < buttons.length; i++) {
    const raw = buttons[i].getAttribute('data-range');
    const value = raw === 'all' ? null : Number(raw);
    buttons[i].setAttribute('aria-pressed', value === range ? 'true' : 'false');
  }
}

function isAdminRefusal(data) {
  if (!data || typeof data !== 'object') return false;
  if (String(data.code || '') === '42501') return true;
  return /admins only/i.test(String(data.message || ''));
}

function isMissingRpc(res, data) {
  if (res && res.status === 404) return true;
  if (!data || typeof data !== 'object') return false;
  if (String(data.code || '') === 'PGRST202') return true;
  const message = String(data.message || '');
  return /could not find the function/i.test(message) && /admin_tutor_usage/i.test(message);
}

async function fetchTutor(range, token) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey || !token) return { state: 'missing' };
  let res;
  try {
    res = await fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/rpc/admin_tutor_usage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify({ range_days: range == null ? null : range }),
      referrerPolicy: 'no-referrer'
    });
  } catch (e) {
    return { state: 'error' };
  }
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { data = null; }
  }
  if (isAdminRefusal(data)) return { state: 'denied' };
  if (isMissingRpc(res, data)) return { state: 'missing' };
  if (!res.ok || !data || data.ok !== true) return { state: 'error' };
  return { state: 'ok', data: data };
}

async function refreshTutor(range) {
  const gen = ++usageGen;
  const sessionGen = viewGen;
  const token = appliedToken;
  usageRange = range;
  usageInFlight = true;
  markRange(range);
  const result = await fetchTutor(range, token);
  if (gen !== usageGen || sessionGen !== viewGen) return;
  usageInFlight = false;
  if (result.state === 'denied') {
    usageReady = false;
    renderDenied();
    return;
  }
  if (result.state === 'missing') {
    usageReady = false;
    replaceTutor(tutorMissing(range));
    return;
  }
  if (result.state !== 'ok') {
    usageReady = false;
    replaceTutor(tutorError(range));
    return;
  }
  usageReady = true;
  replaceTutor(tutorPanel(result.data, range));
}

function onMainClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('[data-range]') : null;
  if (!btn || !main || !main.contains(btn)) return;
  const raw = btn.getAttribute('data-range');
  let range = null;
  if (raw !== 'all') {
    range = Number(raw);
    if (range !== 7 && range !== 30 && range !== 90) return;
  }
  if (range === usageRange && (usageReady || usageInFlight)) return;
  refreshTutor(range);
}

function onMainKey(e) {
  const node = e.target;
  if (node && node.closest && node.closest('#sgTutor')) e.stopPropagation();
}

function renderDashboard(data) {
  const usage = data.usage || {};
  const thresholds = data.thresholds || {};
  const root = el('div', { id: 'sgDash' });
  root.append(tutorShell(usageRange));
  root.append(el('h2', { text: 'Usage and question alerts', style: 'margin:0 0 12px' }));
  const summary = el('section', { class: 'card', id: 'sgUsage' },
    el('h2', { text: 'Usage' }),
    el('div', { class: 'stats' },
      stat('Installs', usage.installs),
      stat('Returning', usage.returning_installs),
      stat('Signed-in people', usage.signed_in_users),
      stat('Sessions', usage.sessions),
      stat('Quiz starts', usage.quiz_starts),
      stat('Quiz finishes', usage.quiz_finishes),
      stat('Left early', usage.quiz_leaves),
      stat('Answers', usage.answers)));
  const accuracy = el('p', { class: 'meta', text: 'Answer accuracy ' + pct(usage.answer_accuracy) });
  summary.append(accuracy);
  root.append(summary);

  const courses = (usage.courses || []).map(row => [boxLabel(row.id), num(row.opens)]);
  const focus = (usage.focus || []).map(row => [boxLabel(row.id), num(row.sets)]);
  const skills = (usage.skills || []).map(row => [skillLabel(row.id), num(row.opens)]);
  const leaves = (usage.skill_dropoff || []).map(row => [
    skillLabel(row.skill_id),
    'Question ' + (Number(row.question_index) + 1),
    num(row.leaves)
  ]);
  const stops = (usage.course_stops || []).map(row => [boxLabel(row.box_id), skillLabel(row.skill_id), num(row.learners)]);

  const split = el('div', { class: 'split' },
    section('Courses opened', table(['Course', 'Opens'], courses)),
    section('Focus choices', table(['Focus', 'Times'], focus)));
  root.append(split);
  root.append(section('Skills opened', table(['Skill', 'Opens'], skills)));
  root.append(el('div', { class: 'split' },
    section('Where quizzes stop', table(['Skill', 'Stopped on', 'Leaves'], leaves)),
    section('Where a course stops', table(['Course', 'Last skill', 'Learners'], stops))));

  const alerts = el('section', { class: 'card', id: 'sgAlerts' }, el('h2', { text: 'Question alerts' }));
  const items = data.alerts || [];
  if (!items.length) alerts.append(el('p', { class: 'meta', text: 'No alerts.' }));
  items.forEach(item => alerts.append(alertCard(item)));
  const hard = thresholds.hard_below == null ? '20%' : pct(thresholds.hard_below);
  const easy = thresholds.easy_above == null ? '95%' : pct(thresholds.easy_above);
  alerts.append(el('p', { class: 'foot', text:
    'Difficulty alerts need at least ' + num(thresholds.min_attempts_difficulty || 20) +
    ' attempts and a correct rate under ' + hard + ' or over ' + easy +
    '. A distractor alert needs at least ' + num(thresholds.min_attempts_distractor || 15) +
    ' attempts. Many flags means ' + num(thresholds.many_flags || 5) + ' or more.' }));
  root.append(alerts);

  const questions = (data.questions || []).map(row => [
    row.question_id,
    skillLabel(row.skill_id),
    num(row.attempts),
    pct(row.p_correct),
    pct(row.flag_rate),
    (row.choices || []).map(choiceLine).join('; ') || '—',
    (row.alerts || []).map(code => ALERT_TEXT[code] || code).join(', ') || '—'
  ]);
  root.append(section('Question stats', el('div', { class: 'qstats' }, table(
    ['Question', 'Skill', 'Attempts', 'Correct', 'Flag rate', 'Choices', 'Alerts'],
    questions
  ))));
  show(root);
}

function renderEmpty() {
  if (who) who.textContent = '';
  show(el('div', { class: 'empty', id: 'sgEmpty' }, el('p', { text: 'Nothing to show.' })));
}

function renderDenied() {
  show(el('div', { class: 'empty', id: 'sgDenied' }, el('p', { text: 'Admins only' })));
}

function renderSignIn() {
  if (who) who.textContent = '';
  const msg = el('p', { class: 'msg', id: 'sgAuthMsg' });
  const email = el('input', { type: 'email', id: 'sgEmail', placeholder: 'you@example.com', autocomplete: 'email', 'aria-label': 'Email' });
  const send = el('button', { class: 'btn primary', type: 'button', id: 'sgSend', text: 'Send magic link' });
  const card = el('section', { class: 'card signin', id: 'sgSign' },
    el('h2', { text: 'Sign in' }),
    el('p', { class: 'lead', text: 'Sign in to continue.' }),
    el('div', { class: 'row' }, email, send),
    msg);
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.auth;
  if (cfg && cfg.googleEnabled) {
    card.insertBefore(el('button', { class: 'btn', type: 'button', id: 'sgGoogle', text: 'Continue with Google' }), msg);
  }
  show(card);
  send.addEventListener('click', async () => {
    msg.className = 'msg';
    const address = email.value.trim();
    if (!address || address.indexOf('@') < 0) {
      msg.className = 'msg bad';
      msg.textContent = 'Enter a valid email.';
      return;
    }
    if (!client) {
      msg.className = 'msg bad';
      msg.textContent = 'Sign-in is unavailable in this session.';
      return;
    }
    send.disabled = true;
    try {
      const { error } = await client.auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: location.origin + location.pathname }
      });
      if (error) throw error;
      msg.className = 'msg ok';
      msg.textContent = 'Check your email for the sign-in link.';
    } catch (e) {
      send.disabled = false;
      msg.className = 'msg bad';
      msg.textContent = 'Could not send the link.';
    }
  });
  const google = document.getElementById('sgGoogle');
  if (google) google.addEventListener('click', async () => {
    if (!client) return;
    try {
      await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname }
      });
    } catch (e) {
      msg.className = 'msg bad';
      msg.textContent = 'Could not start Google sign-in.';
    }
  });
}

async function loadLabels() {
  try {
    const manifestRes = await fetch(new URL('manifest.json', location.href));
    if (!manifestRes.ok) return;
    const manifest = await manifestRes.json();
    if (manifest.skills && manifest.skills.file) {
      const data = await fetch(new URL(manifest.skills.file, location.href)).then(r => r.json());
      (data.skills || []).forEach(skill => {
        if (skill && skill.id) labels.skills[skill.id] = skill.name || skill.id;
      });
    }
    if (manifest.collections && manifest.collections.file) {
      const data = await fetch(new URL(manifest.collections.file, location.href)).then(r => r.json());
      (data.boxes || []).forEach(box => {
        if (box && box.id) labels.boxes[box.id] = box.title || box.id;
      });
    }
  } catch (e) { }
}

async function loadDashboard(token, anonKey, url) {
  let res;
  try {
    res = await fetch(String(url).replace(/\/$/, '') + '/rest/v1/rpc/analytics_dashboard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: 'Bearer ' + token
      },
      body: '{}',
      referrerPolicy: 'no-referrer'
    });
  } catch (e) {
    return null;
  }
  if (!res.ok) return { error: true };
  let data = null;
  try { data = await res.json(); } catch (e) { return { error: true }; }
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { return { error: true }; }
  }
  if (!data || typeof data !== 'object') return { error: true };
  return data;
}

let viewGen = 0;
let appliedToken = '';

async function showForSession(session) {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  const token = session && session.access_token || '';
  if (token && token === appliedToken && (document.getElementById('sgDash') || document.getElementById('sgEmpty') || document.getElementById('sgDenied'))) return;
  const gen = ++viewGen;
  appliedToken = token;
  if (!token || !cfg) {
    if (who) who.textContent = '';
    renderSignIn();
    return;
  }
  if (who && session.user && session.user.email) who.textContent = session.user.email;
  const data = await loadDashboard(token, cfg.anonKey, cfg.url);
  if (gen !== viewGen) return;
  if (!data || data.error || data.ok !== true) {
    if (data && data.ok === false) renderDenied();
    else renderEmpty();
    return;
  }
  await loadLabels();
  if (gen !== viewGen) return;
  renderDashboard(data);
  await refreshTutor(usageRange);
}

async function boot() {
  const cfg = window.SKILLTREE_CONFIG && window.SKILLTREE_CONFIG.supabase;
  if (!cfg || !cfg.url || !cfg.anonKey || !window.supabase) {
    renderEmpty();
    return;
  }
  try {
    client = window.supabase.createClient(cfg.url, cfg.anonKey);
  } catch (e) {
    client = null;
  }
  if (client && client.auth && client.auth.onAuthStateChange) {
    client.auth.onAuthStateChange((event, session) => {
      if (session && session.access_token) showForSession(session);
      else if (event === 'SIGNED_OUT') showForSession(null);
    });
  }
  let session = null;
  if (client && client.auth && client.auth.getSession) {
    try {
      const { data } = await client.auth.getSession();
      session = data && data.session;
    } catch (e) { session = null; }
  }
  if (session && session.access_token) await showForSession(session);
  else if (!appliedToken) renderSignIn();
}

function init() {
  if (started) return;
  started = true;
  if (main) {
    main.addEventListener('click', onMainClick);
    main.addEventListener('keydown', onMainKey);
  }
  boot();
}

window.SkillgroveAdmin = { init: init };
init();
})();
