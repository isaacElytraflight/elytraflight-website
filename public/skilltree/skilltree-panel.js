/* Skill Tree — Skill side panel.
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


/* ====================== skill panel ====================== */
function selectSkill(id, focus) {
  if (app.closeGinkgoCourse) app.closeGinkgoCourse();
  const opened = app.selected !== id;
  app.selected = id;
  document.querySelectorAll('.tile[data-id]').forEach(app.refreshTile);
  placePanel(); app.panel.classList.add('open'); app.panel.setAttribute('aria-hidden', 'false');
  renderPanel(); app.applyEdgeHighlight();
  if (focus && app.filter.view === 'tree') app.focusTile(id);
  if (focus && app.filter.view === 'grid') {
    const t = [...document.querySelectorAll(`#gridView .tile[data-id="${id}"]`)].find(el => el.offsetParent);
    t && t.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (opened) sgEmit('skill_open', { skill_id: id });
  if (app.tourActive) app.tourLayout();
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.highlight(id, !!focus);
}

function placePanel() {
  const bar = document.getElementById('warnbar');
  const barH = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().height : 0;
  const mainTop = document.querySelector('main').getBoundingClientRect().top;
  const room = window.innerHeight - mainTop;
  app.panel.style.top = (app.quizOpen || room < 520) ? barH + 'px' : Math.max(mainTop, barH) + 'px';
}

function closePanel() {
  const was = app.selected;
  app.panel.classList.remove('open'); app.panel.setAttribute('aria-hidden', 'true');
  app.selected = null; document.querySelectorAll('.tile[data-id]').forEach(app.refreshTile); app.applyEdgeHighlight();
  if (was && !app.quizOpen) { const vis = [...document.querySelectorAll(`.tile[data-id="${was}"]`)].find(x => x.offsetParent); vis && vis.focus({ preventScroll: true }) }
  if (app.tourActive) app.tourLayout();
  if (app.ginkgoOwnsTree() && window.GinkgoLive) window.GinkgoLive.highlight('', false);
}

function tierPill(id) {
  const s = app.byId[id], t = app.tierOf(id);
  const outside = !app.skillInSelection(id) && !app.selectionIsAll() && app.selectedBoxes.size > 0;
  return app.el('button', { class: 'pill' + (outside ? ' ext' : ''), style: app.colorOf(id), onclick: () => selectSkill(id, true), title: app.TIERS[t] + (app.isPlayable(id) ? '' : ' · coming soon') + (outside ? ' · prerequisite outside this scope' : '') },
    app.el('span', { class: 'sw t' + t, style: `--f:${app.FILL[t]}%;width:14px;height:14px;border-color:${app.chColor(app.getSkillColorIndex(id))}` }), (outside ? '☆ ' : '') + app.short(s.name, 40))
}

const need = n => Math.ceil(n * 2 / 3);

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_WATCH = 'https://www.youtube.com/watch?v=';
const YT_THUMB = 'https://i.ytimg.com/vi/';

/* Optional skill.video: {url, title?, start?, endorsed?}. Returns a sidebar card, or null. */
function recommendedVideoCard(video) {
  if (!video || typeof video !== 'object' || Array.isArray(video)) return null;
  const keys = Object.keys(video);
  if (keys.some(k => k !== 'url' && k !== 'title' && k !== 'start' && k !== 'endorsed')) return null;
  if (typeof video.url !== 'string' || !video.url || /\s/.test(video.url)) return null;
  let u;
  try { u = new URL(video.url); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password || (u.port && u.port !== '80' && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  let id = '';
  if (host === 'youtube.com' || host === 'www.youtube.com') {
    if ((u.pathname.replace(/\/+$/, '') || '/') !== '/watch') return null;
    const vs = u.searchParams.getAll('v');
    if (vs.length !== 1) return null;
    id = vs[0];
  } else if (host === 'youtu.be' || host === 'www.youtu.be') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length !== 1) return null;
    id = parts[0];
  } else return null;
  if (!YT_ID.test(id)) return null;
  if (video.start != null && (typeof video.start !== 'number' || !Number.isInteger(video.start) || video.start < 0)) return null;
  if (video.title != null && (typeof video.title !== 'string' || !video.title.trim())) return null;
  if ('endorsed' in video && typeof video.endorsed !== 'boolean') return null;
  let href = YT_WATCH + id;
  if (video.start != null) href += '&t=' + video.start;
  const kicker = video.endorsed === true ? 'Recommended 3rd party video' : 'Relevant 3rd party video (not endorsed)';
  const copy = [app.el('span', { class: 'video-kicker', text: kicker })];
  if (video.title != null) copy.push(app.el('span', { class: 'video-title', text: video.title.trim() }));
  return app.el('a', {
    class: 'video-card', id: 'videoCard', href: href, target: '_blank', rel: 'noopener noreferrer'
  }, app.el('img', { class: 'video-thumb', src: YT_THUMB + id + '/mqdefault.jpg', alt: '' }), app.el('span', { class: 'video-copy' }, copy));
}

function togglePanelDetails() {
  const btn = app.$('panelDetailsToggle');
  const box = app.$('panelDetails');
  if (!btn || !box) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.setAttribute('aria-label', open ? 'Hide skill details' : 'Show skill details');
  btn.textContent = open ? '▾' : '▸';
  box.hidden = !open;
}
function renderPanel() {
  const id = app.selected; app.panel.innerHTML = ''; if (!id) return;
  const s = app.byId[id], t = app.tierOf(id), soon = !app.isPlayable(id), ready = app.isReady(id);
  const nextR = t + 1, kids = [];
  kids.push(app.el('button', { class: 'close', 'aria-label': 'Close panel', onclick: closePanel }, '×'));
  kids.push(app.el('div', { style: app.colorOf(id) }, app.el('span', { class: 'cpill', id: 'panelChapter', text: app.chapterLabel(id) })));
  kids.push(app.el('div', { class: 'panel-head' },
    app.el('h2', { text: s.name, id: 'panelTitle' }),
    app.el('button', {
      type: 'button', class: 'panel-details-toggle', id: 'panelDetailsToggle',
      'aria-expanded': 'false', 'aria-controls': 'panelDetails', 'aria-label': 'Show skill details',
      onclick: togglePanelDetails
    }, '▸')));
  const boxNames = (app.skillToBoxes[id] || []).map(bid => app.boxById[bid] && app.boxById[bid].title).filter(Boolean);
  kids.push(app.el('div', { id: 'panelDetails', hidden: true },
    app.el('div', { class: 'kv', id: 'panelSkillId', text: 'id: ' + s.id }),
    s.summary ? app.el('p', { class: 'kv', id: 'skillSummary', text: s.summary }) : null,
    boxNames.length ? app.el('div', { class: 'kv', id: 'boxList', text: 'Boxes: ' + boxNames.join(' · ') }) : null));
  if (soon) {
    kids.push(app.el('div', { class: 'note soon', role: 'note' }, app.el('b', { text: 'Coming soon. ' }), "This skill is in the tree, but its questions haven't been written yet, so it can't be practiced in this demo."));
    const soonCard = recommendedVideoCard(s.video);
    if (soonCard) kids.push(soonCard);
  } else {
    kids.push(app.el('div', { class: 'steps', style: app.colorOf(s.id), role: 'img', 'aria-label': 'Tier: ' + app.TIERS[t] },
      app.TIERS.map((n, i) => app.el('div', { class: 'step' + (i <= t && i > 0 ? ' done' : '') + (i === t ? ' cur' : '') }, app.el('div', { class: 'dot', text: i > 0 && i <= t ? '✓' : '' }), n))));
    kids.push(app.el('div', { class: 'kv', id: 'panelTier' }, app.el('b', { text: 'Tier: ' }), app.TIERS[t], ready ? ' · ready to learn' : ''));
    kids.push(app.el('div', { class: 'kv', id: 'panelLast', title: app.lastOf(id) ? app.fmtDate(app.lastOf(id)) : '' }, app.el('b', { text: 'Last practiced: ' }), app.lastOf(id) ? `${app.ago(app.lastOf(id))} (${app.fmtDate(app.lastOf(id))})` : 'never'));
    if (app.hasExplainer(id)) {
      kids.push(app.el('button', { class: 'btn explainer-btn', style: 'width:100%;justify-content:center;margin-top:10px', id: 'explainerBtn', onclick: () => app.openExplainer(id) }, app.el('span', { class: 'exp-icon', 'aria-hidden': 'true', text: '📖' }), t === 0 ? 'Read first' : 'Explainer'));
    }
    const videoCard = recommendedVideoCard(s.video);
    if (videoCard) kids.push(videoCard);
    const gaps = app.prereqGaps(id), soonP = s.prereqs.filter(p => p !== 'start-here' && !app.isPlayable(p));
    const practicePrereqs = s.prereqs.filter(p => p !== 'start-here' && app.isPlayable(p));
    if (t === 0 && ready) kids.push(app.el('div', { class: 'note ok', id: 'readyNote' }, app.el('b', { text: 'Ready to learn: ' }), practicePrereqs.length ? 'all its prerequisites are at Level 2 or Mastered.' : 'it has no prerequisites you can practice yet, so you can start right away.'));
    if (gaps.length && t === 0) kids.push(app.el('div', { class: 'note warn', id: 'prereqNote' }, app.el('b', { text: 'Gentle heads-up: ' }), `this skill is recommended once its prerequisites reach Level 2. Still to go: ${gaps.map(p => `${app.byId[p].name} (${app.TIERS[app.tierOf(p)]})`).join('; ')}. Nothing is locked, so start whenever you like.`));
    if (soonP.length) kids.push(app.el('div', { class: 'note info', id: 'soonNote' }, `${soonP.length} prerequisite${soonP.length > 1 ? 's are' : ' is'} coming soon (${soonP.map(p => app.byId[p].name).join('; ')}). ${soonP.length > 1 ? 'They have' : 'It has'} no questions yet, so ${soonP.length > 1 ? 'they are' : 'it is'} ignored when deciding whether this skill is ready.`));
    if (app.quizOpen) kids.push(app.el('div', { class: 'note info', text: 'Finish or leave the current quiz to start something new.' }));
    else if (t < 4) {
      const n = app.roundQsCount(id, nextR);
      if (!n) kids.push(app.el('div', { class: 'note soon', text: `Round ${nextR} questions aren't written yet for this skill.` }));
      else if (nextR === 1) {
        kids.push(app.el('button', { class: 'btn primary', style: 'width:100%;justify-content:center;margin-top:10px;padding:11px', id: 'startBtn', onclick: () => app.doStartQuiz(id, 1, 'practice') }, `Start Round 1 quiz · ${n} questions`));
        kids.push(app.el('div', { class: 'kv', style: 'margin-top:6px', text: 'A practice quiz, not a mastery challenge — available any time. Finish it to color the skill in as Practiced.' }));
      } else {
        kids.push(app.el('button', { class: 'btn hot', style: 'width:100%;justify-content:center;margin-top:10px;padding:11px', id: 'startBtn', onclick: () => app.doStartQuiz(id, nextR, 'challenge') }, `Start mastery challenge → ${app.TIERS[nextR]} · ${n} questions`));
        kids.push(app.el('div', { class: 'kv', style: 'margin-top:6px', text: `Get at least ${need(n)} of ${n} right to level up. If you miss, you keep your tier — no penalty, retry any time.` }));
      }
    } else {
      kids.push(app.el('div', { class: 'note ok', text: 'Mastered! This skill is fully colored in.' }));
      if (app.hasRound(id, 4)) kids.push(app.el('button', { class: 'btn', style: 'width:100%;justify-content:center', id: 'startBtn', onclick: () => app.doStartQuiz(id, 4, 'review') }, 'Review round 4 (no tier change)'));
    }
  }
  const task = app.nextTodoType(id);
  if (task) kids.push(app.todoAddButton(task, id));
  kids.push(app.el('h3', { text: 'Prerequisites' }));
  kids.push(s.prereqs.length ? app.el('div', { class: 'chips', id: 'prereqChips' }, s.prereqs.map(tierPill)) : app.el('div', { class: 'kv', text: 'None — a starting point.' }));
  const deps = app.dependents[id];
  kids.push(app.el('h3', { text: 'Leads to' }));
  kids.push(deps.length ? app.el('div', { class: 'chips' }, deps.map(tierPill)) : app.el('div', { class: 'kv', text: 'Nothing yet in this draft tree.' }));
  const hist = (app.progress.skills[id] && app.progress.skills[id].history || []).slice(-6).reverse();
  if (hist.length) {
    kids.push(app.el('h3', { text: 'Recent attempts' }));
    kids.push(app.el('div', { class: 'hist' }, hist.map(h => app.el('div', {}, `Round ${h.round}: ${h.correct}/${h.total} · `, app.el('span', { class: h.passed ? 'p' : 'f', text: h.round === 1 ? 'completed' : (h.passed ? 'passed' : 'not yet') }), ` · ${app.fmtDate(h.t)}`))));
  }
  app.panel.append(...kids);
  app.panel.scrollTop = 0;
}

/* Optional listener for usage measurement. Events before the listener attaches are kept and replayed once. */
const sgListeners = [];
const sgPending = [];
function sgEmit(type, detail) {
  const payload = detail || {};
  if (!sgListeners.length) {
    sgPending.push({ type: type, detail: payload });
    if (sgPending.length > 30) sgPending.shift();
    return;
  }
  for (let i = 0; i < sgListeners.length; i++) {
    try { sgListeners[i](type, payload); } catch (err) { }
  }
}

app.closePanel = closePanel;
app.need = need;
app.placePanel = placePanel;
app.renderPanel = renderPanel;
app.selectSkill = selectSkill;
app.sgEmit = sgEmit;
app.sgListeners = sgListeners;
app.sgPending = sgPending;
});
