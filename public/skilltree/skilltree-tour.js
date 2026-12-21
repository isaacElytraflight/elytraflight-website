/* Skill Tree — First-visit tour.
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


/* ====================== first-visit tour ====================== */
let tourActive = false, tourIndex = 0, tourStepsNow = [], tourChromeRestore = false;

function tourSeen() {
  const v = app.readUi().tour;
  return v === 'done' || v === 'skipped';
}
function tourShown(node) {
  if (!node || !node.isConnected) return false;
  if (node.closest('[hidden]')) return false;
  const st = getComputedStyle(node);
  if (st.display === 'none' || st.visibility === 'hidden') return false;
  const r = node.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return false;
  if (panelCoversTarget(node, r)) return false;
  return true;
}
function panelCoversTarget(node, r) {
  if (!app.panelOpen() || !app.panel || node.matches('header, #chromeBar')) return false;
  if (!node.closest('header, #chromeBar')) return false;
  const p = app.panel.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return cx >= p.left && cx <= p.right && cy >= p.top && cy <= p.bottom;
}
function tourBox(node) {
  const r = node.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

// The skill panel slides in over 280ms. Its transformed rect is still off-screen
// on the frame the tour lays out, so measure the settled dock instead.
function tourDockBox(node) {
  const width = Math.min(node.offsetWidth || 0, window.innerWidth);
  const left = window.innerWidth - width;
  return { left, top: 0, right: left + width, bottom: window.innerHeight, width, height: window.innerHeight };
}

function tourWatchPanel() {
  if (tourWatchPanel.on || !app.panel) return;
  tourWatchPanel.on = true;
  app.panel.addEventListener('transitionend', ev => {
    if (ev.target !== app.panel || ev.propertyName !== 'transform' || !tourActive) return;
    tourLayout();
  });
}
function tourHits(a, b) {
  const iw = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const ih = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return iw > 4 && ih > 4;
}
function tourEls(sels) {
  const out = [];
  sels.forEach(sel => {
    const node = document.querySelector(sel);
    if (tourShown(node)) out.push(node);
  });
  return out;
}
function tourPickFrom(nodes) {
  let best = null;
  const ax = window.innerWidth / 2, ay = window.innerHeight / 2;
  const docks = ['#todoBook', '#chLegend', '#ginkgoLinksToggle', '#ginkgoCoursePanel', '#chromeBar', 'header', '.zoomctl'];
  for (const node of nodes) {
    if (!tourShown(node)) continue;
    const r = tourBox(node);
    let covered = false;
    for (const sel of docks) {
      const dock = document.querySelector(sel);
      if (dock && tourShown(dock) && tourHits(r, tourBox(dock))) { covered = true; break; }
    }
    if (covered) continue;
    const d = (r.left + r.width / 2 - ax) ** 2 + (r.top + r.height / 2 - ay) ** 2;
    if (!best || d < best.d) best = { d, el: node };
  }
  return best && best.el;
}
function tourPickTile() {
  if (app.ginkgoOwnsTree()) return tourPickFrom(document.querySelectorAll('#ginkgoTree .leaf'));
  return tourPickFrom(document.querySelectorAll('#world .tile'));
}
function tourStepDefs() {
  const ginkgo = app.ginkgoOwnsTree();
  return [
    {
      id: 'tree',
      title: 'Skill tree',
      body: ginkgo
        ? 'Pan and zoom the Ginkgo tree. Click a discipline, course, or chapter badge to zoom. Tap a leaf to practice. Links shows prerequisite lines.'
        : 'Pan and zoom the tree. Click any skill to read its explainer or take its mastery quiz.',
      els() {
        const out = [];
        const tile = tourPickTile();
        if (tile) out.push(tile);
        const zoom = document.querySelector('.zoomctl');
        if (tourShown(zoom)) out.push(zoom);
        if (ginkgo) {
          const links = document.querySelector('#ginkgoLinksToggle');
          if (tourShown(links)) out.push(links);
        }
        const tree = app.$('treeView');
        if (tourShown(tree)) out.push(tree);
        return out;
      }
    },
    {
      id: 'scope',
      title: 'Tree scope',
      body: ginkgo
        ? 'Choose your university and courses. The camera frames the selected branches, and Playable only hides skills that are still coming soon.'
        : 'Choose your university, courses, or filter what is shown on the tree.',
      els() { return tourEls(['#treeScopeBtn']); }
    },
    {
      id: 'place',
      title: 'Find my current skill level',
      body: 'Find your current skill level, or continue where you left off, to place out of skills you already know.',
      els() { return tourEls(['#btnPlace']); }
    },
    {
      id: 'plan',
      title: 'Profile and to-do',
      body: 'Plan study sessions for exams, track your daily goal, and sign in to sync progress.',
      els() { return tourEls(['#todoBook', '#btnProfile', '#todoPlan']); }
    },
    {
      id: 'prefs',
      title: 'Night, settings, and help',
      body: 'Customize visuals, open Settings for sound and sky location, replay this tour from Tutorial, or report an issue.',
      els() { return tourEls(['#nightMode', '#settingsBtn', '#btnHelp', '#btnFeedback']); }
    }
  ];
}
function tourCollect() {
  const out = [];
  tourStepDefs().forEach(step => {
    const nodes = step.els().filter(tourShown);
    if (!nodes.length) return;
    out.push({ id: step.id, title: step.title, body: step.body, rects: nodes.map(tourBox) });
  });
  return out;
}
function tourSpot(root, card, r, ring) {
  const pad = ring ? 4 : 6;
  const m = 2;
  const left = Math.max(m, r.left - pad);
  const top = Math.max(m, r.top - pad);
  const right = Math.min(window.innerWidth - m, r.right + pad);
  const bottom = Math.min(window.innerHeight - m, r.bottom + pad);
  const spot = app.el('div', { class: 'tour-spot' + (ring ? ' ring' : '') });
  spot.style.left = left + 'px';
  spot.style.top = top + 'px';
  spot.style.width = Math.max(8, right - left) + 'px';
  spot.style.height = Math.max(8, bottom - top) + 'px';
  root.insertBefore(spot, card);
}
function tourAnchor(rects) {
  const small = rects.find(r => r.width < window.innerWidth * 0.7 && r.height < window.innerHeight * 0.7);
  const r = small || rects[0];
  if (!r) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}
function tourPlaceCard(card, avoid, anchor) {
  const margin = 8;
  const vw = window.innerWidth, vh = window.innerHeight;
  const tight = tourTight();
  const width = tight ? Math.min(160, vw - margin * 2) : Math.min(300, Math.max(160, vw - margin * 2));
  const stride = tight ? 4 : Math.max(12, Math.round(Math.min(vw, vh) / 30));
  card.style.width = width + 'px';
  card.style.maxHeight = 'none';
  const acts = card.querySelector('.tour-acts');
  const actsFloor = (acts ? acts.offsetHeight : 36) + 32;
  let maxH = vh - margin * 2;
  if (tight) {
    const shownBottom = node => {
      if (!node || getComputedStyle(node).display === 'none') return 0;
      return node.getBoundingClientRect().bottom;
    };
    const topLimit = Math.max(margin, shownBottom(document.querySelector('header')), shownBottom(app.$('chromeBar')));
    maxH = Math.min(220, Math.max(actsFloor, vh - margin - topLimit - stride));
  }
  card.style.maxHeight = maxH + 'px';
  const height = card.offsetHeight;
  const gap = 6;
  let best = null;
  for (let top = margin; top <= vh - margin - height + 0.5; top += stride) {
    for (let left = margin; left <= vw - margin - width + 0.5; left += stride) {
      const box = { left, top, right: left + width, bottom: top + height };
      let area = 0;
      for (const r of avoid) {
        const iw = Math.min(box.right, r.right + gap) - Math.max(box.left, r.left - gap);
        const ih = Math.min(box.bottom, r.bottom + gap) - Math.max(box.top, r.top - gap);
        if (iw > 0 && ih > 0) area += iw * ih;
      }
      const dist = (left + width / 2 - anchor.x) ** 2 + (top + height / 2 - anchor.y) ** 2;
      const score = area * 1000 + dist;
      if (!best || score < best.score) best = { left, top, score };
    }
  }
  if (!best) {
    card.style.left = margin + 'px';
    card.style.top = Math.max(margin, vh - margin - height) + 'px';
    return;
  }
  card.style.left = Math.round(best.left) + 'px';
  card.style.top = Math.round(best.top) + 'px';
}
function tourPaint(rects) {
  const root = app.$('tourRoot');
  const card = app.$('tourCard');
  if (!root || !card) return;
  root.querySelectorAll('.tour-spot').forEach(n => n.remove());
  if (rects.length) {
    const union = rects.reduce((u, r) => ({
      left: Math.min(u.left, r.left),
      top: Math.min(u.top, r.top),
      right: Math.max(u.right, r.right),
      bottom: Math.max(u.bottom, r.bottom)
    }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
    union.width = union.right - union.left;
    union.height = union.bottom - union.top;
    tourSpot(root, card, union, false);
    rects.forEach(r => {
      if (r.width > union.width * 0.92 && r.height > union.height * 0.92) return;
      tourSpot(root, card, r, true);
    });
  }
  const avoid = [];
  const tightTour = tourTight();
  rects.forEach(r => {
    const wideBackdrop = tightTour && r.width >= window.innerWidth * 0.7 && r.height >= 80;
    if (wideBackdrop) return;
    if (r.width < window.innerWidth * 0.7 || r.height < window.innerHeight * 0.7) avoid.push(r);
  });
  ['#todoBook', '.zoomctl', '#chLegend', '#ginkgoLinksToggle', '#ginkgoCoursePanel', '#chromeBar', 'header', '.hint', '#panel'].forEach(sel => {
    const node = document.querySelector(sel);
    if (node && node.id === 'panel' && node.classList.contains('open')) {
      avoid.push(tourDockBox(node));
      return;
    }
    if (tourShown(node)) avoid.push(tourBox(node));
  });
  tourPlaceCard(card, avoid, tourAnchor(rects));
}
function tourPaintStep() {
  const step = tourStepsNow[tourIndex];
  const card = app.$('tourCard');
  if (!step || !card) return;
  const fresh = tourCollect().find(s => s.id === step.id);
  const last = tourIndex >= tourStepsNow.length - 1;
  app.$('tourStep').textContent = (tourIndex + 1) + ' / ' + tourStepsNow.length;
  app.$('tourTitle').textContent = step.title;
  app.$('tourBody').textContent = step.body;
  app.$('tourBack').disabled = tourIndex === 0;
  app.$('tourNext').textContent = last ? 'Done' : 'Next';
  tourPaint(fresh ? fresh.rects : step.rects);
}
function tourSync() {
  if (!tourActive) return;
  const steps = tourCollect();
  if (!steps.length) { teardownTour(); return; }
  const id = tourStepsNow[tourIndex] && tourStepsNow[tourIndex].id;
  let idx = id ? steps.findIndex(s => s.id === id) : 0;
  if (idx < 0) idx = Math.min(Math.max(tourIndex, 0), steps.length - 1);
  tourStepsNow = steps;
  tourIndex = idx;
  tourPaintStep();
}
function tourLayout() {
  if (!tourActive || tourLayout.frame) return;
  tourLayout.frame = requestAnimationFrame(() => {
    tourLayout.frame = 0;
    if (tourActive) tourSync();
  });
}
function tourAdvance() {
  if (!tourActive) return;
  if (tourIndex >= tourStepsNow.length - 1) { finishTour('done'); return; }
  tourIndex += 1;
  tourPaintStep();
}
function tourBack() {
  if (!tourActive || tourIndex <= 0) return;
  tourIndex -= 1;
  tourPaintStep();
}
function tourLayerOpen() {
  if (app.cloneLayer && app.cloneLayer.querySelector('.clone-menu')) return true;
  if (app.mb && app.mb.classList.contains('open')) return true;
  if (app.treeScopeOpen()) return true;
  if (document.querySelector('.qflag-form:not([hidden])')) return true;
  if (window.ElytraTutor && window.ElytraTutor.isOpen && window.ElytraTutor.isOpen()) return true;
  if (app.calcState.open) return true;
  if (app.quizOpen) return true;
  if (app.leaderboardOpen) return true;
  if (app.panelOpen()) return true;
  return false;
}
function tourKey(e) {
  if (!tourActive || e.key !== 'Escape') return;
  if (tourLayerOpen()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  finishTour('skipped');
}
function tourTight() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w <= 768 && h <= 700) return true;
  try { return !!window.matchMedia && matchMedia('(pointer: coarse) and (max-height: 520px)').matches } catch (e) { return false }
}
function tourChromeRefresh() {
  if (app.panelOpen()) app.placePanel();
  app.refreshEdgeHi();
  app.scheduleTreeCanvas();
  app.scheduleTreeCull();
  if (tourActive) tourLayout();
}
function tourHoldChrome() {
  tourChromeRestore = false;
  if (!document.documentElement.classList.contains('chrome-collapsed')) return;
  tourChromeRestore = true;
  app.applyChrome(false);
  tourChromeRefresh();
}
function tourReleaseChrome() {
  if (!tourChromeRestore) return;
  tourChromeRestore = false;
  app.applyChrome(true);
  tourChromeRefresh();
}
function teardownTour() {
  const releaseChrome = tourChromeRestore;
  tourChromeRestore = false;
  tourActive = false;
  tourStepsNow = [];
  tourIndex = 0;
  if (tourLayout.frame) { cancelAnimationFrame(tourLayout.frame); tourLayout.frame = 0; }
  document.removeEventListener('keydown', tourKey, true);
  window.removeEventListener('resize', tourLayout);
  const root = app.$('tourRoot');
  if (root) root.remove();
  document.body.style.pointerEvents = '';
  document.documentElement.style.pointerEvents = '';
  const hadTourClass = document.documentElement.classList.contains('tour-active');
  if (releaseChrome) app.applyChrome(true);
  document.documentElement.classList.remove('tour-active');
  if (releaseChrome || (hadTourClass && !document.documentElement.classList.contains('chrome-collapsed'))) tourChromeRefresh();
}
function finishTour(state) {
  if (state === 'done' || state === 'skipped') app.writeUi({ tour: state });
  teardownTour();
}
function startTour() {
  teardownTour();
  document.documentElement.classList.add('tour-active');
  tourHoldChrome();
  if (!tourChromeRestore && tourTight()) tourChromeRefresh();
  if (!tourCollect().length) {
    tourReleaseChrome();
    document.documentElement.classList.remove('tour-active');
    return;
  }
  app.writeUi({ tour: 'started' });
  tourActive = true;
  tourIndex = 0;
  tourStepsNow = [];
  const root = app.el('div', { id: 'tourRoot' });
  const card = app.el('div', {
    id: 'tourCard', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'tourTitle'
  });
  card.append(
    app.el('div', { class: 'tour-scroll' },
      app.el('p', { id: 'tourStep' }),
      app.el('h2', { id: 'tourTitle' }),
      app.el('p', { id: 'tourBody' })),
    app.el('div', { class: 'tour-acts' },
      app.el('button', { type: 'button', class: 'btn', id: 'tourBack', onclick: tourBack }, 'Back'),
      app.el('button', { type: 'button', class: 'btn', id: 'tourSkip', onclick: () => finishTour('skipped') }, 'Skip'),
      app.el('button', { type: 'button', class: 'btn primary', id: 'tourNext', onclick: tourAdvance }, 'Next')));
  root.append(card);
  document.body.append(root);
  document.addEventListener('keydown', tourKey, true);
  window.addEventListener('resize', tourLayout);
  tourWatchPanel();
  tourSync();
  const next = app.$('tourNext');
  if (next) next.focus({ preventScroll: true });
  if (tourChromeRestore) tourLayout();
}
function maybeAutoTour() {
  if (window.__skillgroveSkipTour) return;
  if (app.profileStandalone()) return;
  if (!app.storageOK || tourSeen()) return;
  // A focus link saves scope during boot. An unfinished tour is marked started
  // so that reload still shows it; any other saved progress stays a returning visit.
  if (app.readUi().tour !== 'started' && app.storedProgressAtLoad) return;
  startTour();
}

app.maybeAutoTour = maybeAutoTour;
app.startTour = startTour;
Object.defineProperty(app, "tourActive", {
    get: function () { return tourActive; },
    set: function (v) { tourActive = v; },
    enumerable: true,
    configurable: true
  });
Object.defineProperty(app, "tourChromeRestore", {
    get: function () { return tourChromeRestore; },
    set: function (v) { tourChromeRestore = v; },
    enumerable: true,
    configurable: true
  });
app.tourLayout = tourLayout;
});
