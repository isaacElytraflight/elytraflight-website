/* Skill Tree — Explainer modal.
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


/* ====================== explainer modal ====================== */
let explainerLoading = false;

function appendExplainerHtml(node, html) {
  const decode = window.SkilltreeExplainer.decodeHtml;
  const re = /<strong>([\s\S]*?)<\/strong>/g;
  let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last) node.append(document.createTextNode(decode(html.slice(last, m.index))));
    const strong = document.createElement('strong');
    strong.textContent = decode(m[1]);
    node.append(strong);
    last = m.index + m[0].length;
  }
  if (last < html.length) node.append(document.createTextNode(decode(html.slice(last))));
}

function fillExplainerBody(node, text) {
  node.textContent = '';
  for (const part of window.SkilltreeExplainer.pieces(text)) {
    if (part.type === 'math') app.appendMathSpan(node, part.tex, part.display);
    else if (part.html) appendExplainerHtml(node, part.html);
  }
  return node;
}

/* Drop a mounted player. Safe to call when none is present. */
function tearDownExplainerVideo() {
  const frame = document.getElementById('explainerVideoFrame');
  if (!frame) return;
  frame.src = 'about:blank';
  frame.remove();
}

/* Mount one iframe for a chosen start (and optional end). Replaces any
   player already in the stage so a segment switch leaves one iframe. */
function mountExplainerVideo(parsed, start, end) {
  const stage = document.getElementById('explainerVideoStage');
  if (!stage || !parsed) return;
  tearDownExplainerVideo();
  const frame = document.createElement('iframe');
  frame.id = 'explainerVideoFrame';
  frame.className = 'exp-video-frame';
  frame.title = parsed.title || 'Skill video';
  frame.src = window.SkilltreeVideo.embedSrc(parsed.id, start, end);
  frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
  frame.setAttribute('allowfullscreen', '');
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  stage.append(frame);
  const poster = document.getElementById('explainerVideoPlay');
  if (poster) poster.hidden = true;
}

/* Lightweight poster and chapter buttons. No iframe until Play or a segment. */
function renderExplainerVideo(video) {
  const parsed = window.SkilltreeVideo.parseExplainerVideo(video);
  if (!parsed) return null;
  const wrap = app.el('div', { class: 'exp-video', id: 'explainerVideo' });
  if (parsed.title) wrap.append(app.el('p', { class: 'exp-video-title', text: parsed.title }));
  const poster = app.el('button', {
    type: 'button',
    class: 'exp-video-poster',
    id: 'explainerVideoPlay',
    'aria-label': parsed.title ? 'Play video: ' + parsed.title : 'Play video'
  },
    app.el('img', { class: 'exp-video-thumb', src: window.SkilltreeVideo.thumbSrc(parsed.id), alt: '' }),
    app.el('span', { class: 'exp-video-play', text: 'Play video' })
  );
  poster.addEventListener('click', () => mountExplainerVideo(parsed, parsed.start, null));
  wrap.append(poster);
  if (parsed.chapters.length) {
    const row = app.el('div', { class: 'exp-video-chapters', id: 'explainerVideoChapters' });
    parsed.chapters.forEach((chapter, index) => {
      const btn = app.el('button', {
        type: 'button',
        class: 'btn small exp-video-chapter',
        'data-chapter': String(index),
        'data-start': String(chapter.start)
      }, chapter.label);
      btn.addEventListener('click', () => mountExplainerVideo(parsed, chapter.start, chapter.end));
      row.append(btn);
    });
    wrap.append(row);
  }
  wrap.append(app.el('div', { class: 'exp-video-stage', id: 'explainerVideoStage' }));
  return wrap;
}

function renderExplainerSection(sec) {
  const div = app.el('div', { class: 'exp-section' });
  div.append(app.el('h3', { text: sec.heading }));
  
  const body = app.el('div', { class: 'exp-body' });
  fillExplainerBody(body, sec.body_md);
  div.append(body);
  
  if (sec.figure) {
    const fig = app.figureNode({ figure: sec.figure, figure_alt: sec.figure_alt, id: 'exp-fig' });
    if (fig) div.append(fig);
  }
  
  return div;
}

async function openExplainer(skillId) {
  if (explainerLoading) return;
  
  const s = app.byId[skillId];
  if (!s) return;
  
  if (!app.explainerCache[skillId]) {
    explainerLoading = true;
    const btn = app.$('explainerBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    
    try {
      await app.fetchExplainer(skillId);
    } catch (e) {
      explainerLoading = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Read first'; }
      app.openModal({
        title: 'Failed to load explainer',
        body: app.el('p', { text: `Could not load the explainer: ${e.message || e}` }),
        actions: [{ label: 'OK' }]
      });
      return;
    }
    explainerLoading = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Read first'; }
  }
  
  const exp = app.explainerCache[skillId];
  if (!exp || !exp.sections) return;
  
  const body = app.el('div', { class: 'explainer-body', id: 'explainerContent' });
  const videoBlock = renderExplainerVideo(exp.video);
  if (videoBlock) body.append(videoBlock);
  exp.sections.forEach(sec => body.append(renderExplainerSection(sec)));
  
  app.openModal({
    title: exp.title || s.name,
    body,
    actions: [{ label: 'Close', kind: 'primary', onClick: tearDownExplainerVideo }],
    wide: true
  });
}

function openQueue() {
  const q = app.queue();
  const body = app.el('div', { id: 'queueBody' });
  body.append(app.el('p', { text: 'These skills are Practiced or higher but not yet Mastered. The one you practiced least recently comes first — spacing your reviews out is what makes learning stick. Missing a challenge never drops your tier.' }));
  if (!q.length) body.append(app.el('div', { class: 'note info', text: 'Nothing waiting yet. Finish a Round 1 quiz on any skill to start a queue.' }));
  q.forEach((s, i) => {
    const t = app.tierOf(s.id);
    body.append(app.el('div', { class: 'qrow' + (i === 0 ? ' top' : ''), 'data-id': s.id, style: app.colorOf(s.id) },
      app.el('span', { class: 'rk', text: i + 1 }), app.el('span', { class: 'dotc' }),
      app.el('span', { class: 'nm' }, s.name, app.el('div', { class: 'sm', text: `${app.TIERS[t]} → ${app.TIERS[t + 1]} · last practiced ${app.ago(app.lastOf(s.id))}` })),
      app.el('button', { class: 'btn small ' + (i === 0 ? 'hot' : ''), onclick: () => { app.closeModal(); app.doStartQuiz(s.id, t + 1, 'challenge') } }, i === 0 ? 'Start top challenge' : 'Start'),
      app.todoAddButton('challenge', s.id, { compact: true, queue: true })));
  });
  const ready = app.skills.filter(s => app.isReady(s.id));
  if (ready.length) body.append(app.el('div', { class: 'note info' }, app.el('b', { text: 'Breadth first: ' }), `${ready.length} new skill${ready.length > 1 ? 's are' : ' is'} ready to learn. Picking up a new one now gives your queued skills time to sink in.`));
  app.openModal({ title: 'Mastery challenges', body, actions: [{ label: 'Close' }] });
}

function openHelp() {
  const ginkgo = app.ginkgoOwnsTree();
  const items = [
    app.el('li', {}, app.el('b', { text: 'Five tiers: ' }), ginkgo
      ? 'Unpracticed → Practiced → Level 1 → Level 2 → Mastered. Leaves fill as you climb.'
      : "Unpracticed → Practiced → Level 1 → Level 2 → Mastered. Tiles fill with their chapter's color as you climb."),
    app.el('li', {}, app.el('b', { text: 'Round 1 ' }), 'is a short practice quiz (not a mastery challenge). Finish it to become Practiced.'),
    app.el('li', {}, app.el('b', { text: 'Rounds 2–4 ' }), 'are mastery challenges: 3 questions, get at least 2 right to move up. Round 2 is harder, round 3 hunts for gotchas, round 4 applies the skill to what comes next. An expression, an ordering, a flawed step, or a select-all question is simply right or wrong.'),
    app.el('li', {}, 'Missing a challenge never costs a tier. Retry any time.'),
    app.el('li', {}, 'The mastery queue lists unmastered skills, least recently practiced first. Learn broadly first; come back for mastery.'),
    app.el('li', {}, app.el('b', { text: 'To-do list ' }), 'is the only list of what to do next. Add a skill yourself, or queue the next saved exam-plan session. A line from that plan is marked Plan. Each line shows the step that skill is on — 0 → P, P → 1, 1 → 2, or 2 → 👑 — and drops off once you finish that step. Lines stay until you remove them, including when you change which courses are highlighted. It is saved with your progress.'),
    app.el('li', {}, ginkgo
      ? 'Prerequisites are guidance, not locks. A new skill glows "ready" once all its prerequisites are at Level 2 or Mastered (prerequisites that are still coming soon are ignored). Turn on Links to draw those lines, then tap a leaf to highlight them.'
      : 'Prerequisites are guidance, not locks. A new skill glows "ready" once all its prerequisites are at Level 2 or Mastered (prerequisites that are still coming soon are ignored). Lines show what leads to what; click a tile to highlight them.'),
    app.el('li', {}, app.el('b', { text: 'The tree grows upward: ' }), ginkgo
      ? 'foundations sit at the roots, and later skills grow out along the branches. Pan and zoom, click a discipline, course, or chapter badge to zoom in, and tap a leaf to practice.'
      : 'a skill sits above the prerequisites it builds on.')
  ];
  if (!ginkgo) {
    items.push(app.el('li', {}, app.el('b', { text: 'Balanced ' }), 'is the default. A skill with follow-ups sits on the row just under the nearest one. Adventurous places each skill just above its deepest prerequisite. Methodical places each skill by its longest follow-up chain, with skills that have none on the top row. The choice is remembered on this device with the other view settings. Calculate and save new plan follows the current rows: a ready skill joins a session only when its row is at most one above the lowest row that still has unfinished skills, and skills due today for the nearest exam still come first.'));
  }
  items.push(
    app.el('li', {}, app.el('b', { text: 'Plan ' }), 'opens from the notebook. Exam dates sit at the top. Calculate and save new plan runs a learning plan for every upcoming exam, splits a session longer than an hour into parts at a skill boundary, spreads each exam\'s parts over the days before that exam, then interleaves them by date and locks the result. A skill that two exams need is kept once, on the earliest day. The graphs stay on that saved plan until you calculate again. An existing saved plan is not split later. Highlighted courses are visual only: there is no plan until an exam is added and calculated. The Planner shows sessions or parts behind, left today, all caught up, or ahead. The to-do list shows one block to finish today. Queue up learning session from exam plan adds the earliest saved session you have not finished.'),
    app.el('li', {}, app.el('b', { text: 'Courses ' }), ginkgo
      ? 'is select-all-that-apply. The address bar focus parameter is that list (for example ?focus=me132,nlo). A link with focus uses that list, and a visit with no focus parameter restores your last choice. A new profile starts with nothing focused. The learning plan covers the union of the skills in the selected boxes. The camera frames the selected shoots and twigs, and the rest of the tree stays fully visible. Select all to frame the whole tree. The grid lists only the chapters in that selection. With every course selected, or with nothing selected yet, the grid keeps every chapter. A skill can sit in several boxes, and progress is one record per skill. Prerequisites from outside the selection stay in the plan and are marked with a star. Grid is the list fallback; Tree returns to the Ginkgo stage.'
      : 'is select-all-that-apply. The address bar focus parameter is that list (for example ?focus=me132,nlo). A link with focus uses that list, and a visit with no focus parameter restores your last choice. A new profile starts with nothing focused. The learning plan covers the union of the skills in the selected boxes. Skills outside that selection are hidden. Select all to see the whole tree. A hidden prerequisite shows as a small "needs" label on the skill that requires it. The grid lists only the chapters in that selection. With every course selected, or with nothing selected yet, the grid keeps every chapter. A skill can sit in several boxes, and progress is one record per skill. Prerequisites from outside the selection stay in the plan and are marked with a star.')
  );
  if (!ginkgo) {
    items.push(app.el('li', {}, app.el('b', { text: 'Group by course ' }), 'starts off until you choose a layout. Each selected course and chapter is its own box and lays out its own skills, with prerequisites below the skills that follow them. A skill in several selected boxes is drawn once in each box. Those copies share mastery, and a small ×N tag lists the other copies. Ungroup returns to one prerequisite tree of the selected skills. A layout you choose is remembered on this device.'));
  } else {
    items.push(app.el('li', {}, app.el('b', { text: 'Course badges ' }), 'open a compact course panel with progress and Take exam when that course has exams. Close it with the close button, an outside click, Escape, or by selecting a skill.'));
    items.push(app.el('li', {}, app.el('b', { text: 'Search ' }), 'opens from the toolbar, /, or Ctrl+K / ⌘K. An empty query lists visible courses with Take exam when that course has exams. Arrow keys and Enter pick a result. Escape closes search.'));
  }
  items.push(
    app.el('li', {}, app.el('b', { text: 'Flag a question ' }), 'if the answer seems wrong, the wording is unclear, there is a typo, or the figure is off. A comment is optional.'),
    app.el('li', {}, app.el('b', { text: 'Usage measurement ' }), 'counts which skills and courses you open and how quizzes go. It uses a random id on this device, not a third-party tracker. Turn it off in Profile. A browser Do Not Track signal turns it off too.'),
    app.el('li', {}, 'Progress autosaves in this browser after every quiz. Open Profile to Export a backup you can Import later, or on another device.'),
    app.el('li', {}, 'Skills are organized into courses and chapters. Some skills have questions; the rest say "coming soon".')
  );
  const ul = app.el('ul', {}, ...items);
  app.openModal({
    title: "How Elytraflight's Skill Tree works",
    body: ul,
    actions: [
      { label: 'Replay tour', id: 'tourReplay', onClick: () => app.startTour() },
      { label: 'Got it', kind: 'primary' }
    ]
  });
}

app.fillExplainerBody = fillExplainerBody;
app.openExplainer = openExplainer;
app.tearDownExplainerVideo = tearDownExplainerVideo;
app.openHelp = openHelp;
app.openQueue = openQueue;
});
