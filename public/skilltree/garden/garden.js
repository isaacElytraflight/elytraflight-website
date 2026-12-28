/**
 * Bliss Garden preview bootstrap. Wires catalog, plot state, astronomical
 * lighting, camera fly-overs, and Professor Ginkgo. Rendering runs only
 * while a flight or interaction needs another frame.
 */

import {
  loadCatalog,
  readLearnerProgress,
  masteryBreakdown,
  starterSaplings
} from './garden-catalog.js';
import {
  loadGardenState,
  saveGardenState,
  plantSapling,
  firstEmptyPlot
} from './garden-state.js';
import {
  currentObserver,
  skySnapshot,
  dayPresets,
  minutesOfDay,
  dateAtMinutes
} from './garden-sky.js';
import { proposeSapling } from './garden-builder.js';
import { createCameraRig } from './garden-camera.js';
import { createGardenScene, saplingViewpoint } from './garden-scene.js';

const LIVE_REFRESH_MS = 30000;

const canvas = document.getElementById('gardenCanvas');
const fallback = document.getElementById('gardenFallback');
const panel = document.getElementById('gardenPanel');
const chat = document.getElementById('ginkgoChat');
const statusEl = document.getElementById('gardenStatus');

const runtime = {
  ready: false,
  webgl: false,
  catalog: null,
  progress: { skills: {} },
  garden: loadGardenState(),
  scene: null,
  rig: null,
  raf: 0,
  rafFrames: 0,
  liveTimer: 0,
  mode: 'live',
  previewDate: new Date(),
  snap: null,
  proposal: null,
  chatGen: 0,
  reduceMotion: false
};

/**
 * True when this browser can create a WebGL context.
 * @returns {boolean}
 */
function webglAvailable() {
  try {
    const probe = document.createElement('canvas');
    return !!(probe.getContext('webgl2') || probe.getContext('webgl'));
  } catch (e) {
    return false;
  }
}

function setStatus(text) {
  statusEl.textContent = text || '';
}

function persistGarden() {
  saveGardenState(runtime.garden);
}

function currentDate() {
  return runtime.mode === 'live' ? new Date() : new Date(runtime.previewDate.getTime());
}

function refreshSky() {
  const date = currentDate();
  const observer = currentObserver(date);
  runtime.snap = skySnapshot(date, observer);
  runtime.snap.observer = observer;
  if (runtime.scene) runtime.scene.applySky(runtime.snap);
  updateTimeHud(date, observer);
}

function updateTimeHud(date, observer) {
  const readout = document.getElementById('timeReadout');
  const scrub = document.getElementById('timeScrub');
  const liveBtn = document.getElementById('timeLive');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const phase = runtime.snap ? runtime.snap.phase : '';
  readout.textContent = (runtime.mode === 'live' ? 'Live ' : '') + hh + ':' + mm + ' · ' + phase;
  scrub.value = String(minutesOfDay(date));
  liveBtn.classList.toggle('is-on', runtime.mode === 'live');
  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.classList.toggle('is-on', runtime.mode === btn.getAttribute('data-preset'));
  });
  readout.title = observer ? ('Observer ' + observer.lat.toFixed(2) + ', ' + observer.lon.toFixed(2)) : '';
}

function stageOf(plot) {
  if (!plot || !plot.sapling || !runtime.catalog) return 0;
  return masteryBreakdown(plot.sapling.skillIds, runtime.progress.skills, runtime.catalog.skillById).stage;
}

function syncSaplings() {
  if (runtime.scene) runtime.scene.syncSaplings(runtime.garden.plots, stageOf);
}

function requestFrame() {
  if (runtime.raf) return;
  runtime.raf = requestAnimationFrame(onFrame);
}

function onFrame(now) {
  runtime.raf = 0;
  runtime.rafFrames += 1;
  let moving = false;
  if (runtime.rig) moving = runtime.rig.update(now);
  if (runtime.scene) runtime.scene.render();
  if (moving) requestFrame();
}

function renderOnce() {
  if (runtime.scene) runtime.scene.render();
}

function flyTo(name) {
  if (!runtime.rig) {
    highlightFly(name);
    if (name === 'greenhouse') openChat();
    else closeChatKeepPanel();
    return;
  }
  runtime.rig.flyTo(name, { reduceMotion: runtime.reduceMotion, now: performance.now() });
  highlightFly(name);
  if (name === 'greenhouse') openChat();
  else closeChatKeepPanel();
  requestFrame();
}

function highlightFly(name) {
  document.querySelectorAll('[data-fly]').forEach(function (btn) {
    btn.classList.toggle('is-on', btn.getAttribute('data-fly') === name);
  });
}

function closeChatKeepPanel() {
  chat.hidden = true;
}

function openChat() {
  chat.hidden = false;
  if (!document.getElementById('chatLog').children.length) {
    appendChat('Professor Ginkgo', 'Welcome to the greenhouse. Tell me the class or career path you want to grow, and I will shape a sapling from real Skill Tree skills.');
  }
}

function appendChat(who, text) {
  const line = document.createElement('p');
  line.textContent = who + ': ' + text;
  document.getElementById('chatLog').appendChild(line);
}

function showPlotPanel(plotId) {
  const plot = runtime.garden.plots.find(function (row) { return row.id === plotId; });
  if (!plot) return;
  runtime.garden.selectedPlotId = plotId;
  persistGarden();
  panel.hidden = false;
  const title = document.getElementById('panelTitle');
  const meta = document.getElementById('panelMeta');
  const list = document.getElementById('panelSkills');
  list.innerHTML = '';
  if (!plot.sapling) {
    title.textContent = 'Empty bed';
    meta.textContent = 'Plant a starter sapling here, or ask Professor Ginkgo for a custom one.';
    document.getElementById('panelInspect').hidden = true;
    document.getElementById('panelReplant').textContent = 'Plant starter';
    return;
  }
  document.getElementById('panelInspect').hidden = false;
  document.getElementById('panelReplant').textContent = 'Replant';
  const mastery = masteryBreakdown(plot.sapling.skillIds, runtime.progress.skills, runtime.catalog.skillById);
  title.textContent = plot.sapling.title;
  meta.textContent = mastery.mastered + ' of ' + mastery.count + ' skills mastered · growth stage ' + mastery.stage;
  mastery.rows.forEach(function (row) {
    const item = document.createElement('li');
    item.textContent = row.name + ' · tier ' + row.tier;
    item.dataset.skillId = row.id;
    list.appendChild(item);
  });
}

function focusPlot(plotId) {
  const index = runtime.garden.plots.findIndex(function (row) { return row.id === plotId; });
  if (index < 0) return;
  if (runtime.rig && runtime.scene) {
    const layout = runtime.scene.plotLayout[index];
    const view = saplingViewpoint(layout);
    runtime.rig.setView('sapling', view.position, view.lookAt);
    flyTo('sapling');
  }
  closeChatKeepPanel();
  showPlotPanel(plotId);
}

function plantIntoSelected(sapling) {
  if (!sapling || !Array.isArray(sapling.skillIds) || !sapling.skillIds.length) {
    setStatus('That sapling has no skills to plant.');
    return;
  }
  let plotId = runtime.garden.selectedPlotId;
  const selected = runtime.garden.plots.find(function (row) { return row.id === plotId; });
  if (!selected) {
    const empty = firstEmptyPlot(runtime.garden);
    plotId = empty ? empty.id : (runtime.garden.plots[0] && runtime.garden.plots[0].id);
  } else if (selected.sapling) {
    const empty = firstEmptyPlot(runtime.garden);
    if (empty) plotId = empty.id;
  }
  runtime.garden = plantSapling(runtime.garden, plotId, sapling);
  persistGarden();
  syncSaplings();
  renderOnce();
  focusPlot(plotId);
  setStatus('Planted ' + sapling.title);
}

function seedStarterPlots() {
  const anyPlanted = runtime.garden.plots.some(function (plot) { return !!plot.sapling; });
  if (anyPlanted || !runtime.catalog) return;
  const starters = starterSaplings(runtime.catalog);
  for (let i = 0; i < starters.length; i++) {
    runtime.garden = plantSapling(runtime.garden, runtime.garden.plots[i].id, {
      id: 'starter-' + (i + 1),
      title: starters[i].title,
      skillIds: starters[i].skillIds,
      plantedAt: Date.now()
    });
  }
  persistGarden();
}

function setPreviewDate(date, mode) {
  runtime.mode = mode;
  runtime.previewDate = date;
  refreshSky();
  renderOnce();
}

function armLiveTimer() {
  if (runtime.liveTimer) clearInterval(runtime.liveTimer);
  runtime.liveTimer = 0;
  if (runtime.mode !== 'live' || document.hidden) return;
  runtime.liveTimer = setInterval(function () {
    if (runtime.mode !== 'live' || document.hidden) return;
    refreshSky();
    renderOnce();
  }, LIVE_REFRESH_MS);
}

function bindUi() {
  document.querySelectorAll('[data-fly]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      flyTo(btn.getAttribute('data-fly'));
    });
  });
  document.getElementById('timeLive').addEventListener('click', function () {
    runtime.mode = 'live';
    refreshSky();
    renderOnce();
    armLiveTimer();
  });
  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const observer = currentObserver(new Date());
      const presets = dayPresets(new Date(), observer);
      const key = btn.getAttribute('data-preset');
      setPreviewDate(presets[key], key);
      armLiveTimer();
    });
  });
  document.getElementById('timeScrub').addEventListener('input', function (event) {
    const next = dateAtMinutes(new Date(), event.target.value);
    setPreviewDate(next, 'scrub');
    armLiveTimer();
  });
  document.getElementById('panelClose').addEventListener('click', function () {
    panel.hidden = true;
  });
  document.getElementById('chatClose').addEventListener('click', function () {
    chat.hidden = true;
  });
  document.getElementById('panelInspect').addEventListener('click', function () {
    const plot = runtime.garden.plots.find(function (row) { return row.id === runtime.garden.selectedPlotId; });
    if (plot) showPlotPanel(plot.id);
  });
  document.getElementById('panelReplant').addEventListener('click', function () {
    const plot = runtime.garden.plots.find(function (row) { return row.id === runtime.garden.selectedPlotId; });
    if (!plot) return;
    if (!plot.sapling) {
      const starters = starterSaplings(runtime.catalog);
      if (!starters.length) return;
      plantIntoSelected({
        id: 'plant-' + Date.now(),
        title: starters[0].title,
        skillIds: starters[0].skillIds,
        plantedAt: Date.now()
      });
      return;
    }
    flyTo('greenhouse');
  });
  document.getElementById('chatForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    const input = document.getElementById('chatInput');
    const query = input.value.trim();
    if (!query || !runtime.catalog) return;
    appendChat('You', query);
    input.value = '';
    const gen = ++runtime.chatGen;
    const proposal = await proposeSapling(query, runtime.catalog);
    if (gen !== runtime.chatGen) return;
    runtime.proposal = proposal;
    appendChat('Professor Ginkgo', proposal.reply);
    const box = document.getElementById('proposal');
    if (!proposal.skillIds.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    document.getElementById('proposalTitle').textContent = proposal.title;
    const list = document.getElementById('proposalSkills');
    list.innerHTML = '';
    proposal.skillIds.forEach(function (id) {
      const skill = runtime.catalog.skillById[id];
      const item = document.createElement('li');
      item.textContent = skill && skill.name ? skill.name : id;
      list.appendChild(item);
    });
  });
  document.getElementById('plantProposal').addEventListener('click', function () {
    if (!runtime.proposal) return;
    plantIntoSelected({
      id: 'custom-' + Date.now(),
      title: runtime.proposal.title,
      skillIds: runtime.proposal.skillIds,
      plantedAt: Date.now()
    });
  });
  canvas.addEventListener('click', function (event) {
    if (!runtime.scene) return;
    const hit = runtime.scene.hitAt(event.clientX, event.clientY);
    if (!hit) return;
    if (hit.kind === 'professor') {
      flyTo('greenhouse');
      return;
    }
    if (hit.plotId) focusPlot(hit.plotId);
  });
  window.addEventListener('resize', function () {
    if (!runtime.scene) return;
    runtime.scene.resize();
    renderOnce();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      runtime.hiddenAt = performance.now();
      if (runtime.raf) {
        cancelAnimationFrame(runtime.raf);
        runtime.raf = 0;
      }
      if (runtime.liveTimer) {
        clearInterval(runtime.liveTimer);
        runtime.liveTimer = 0;
      }
      return;
    }
    if (runtime.hiddenAt && runtime.rig) {
      runtime.rig.delayFlight(performance.now() - runtime.hiddenAt);
    }
    runtime.hiddenAt = 0;
    refreshSky();
    if (runtime.rig && runtime.rig.pose().flying) requestFrame();
    else renderOnce();
    armLiveTimer();
  });
  window.addEventListener('pagehide', teardown);
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    restoreScene();
  });
}

function teardown() {
  runtime.chatGen += 1;
  if (runtime.raf) cancelAnimationFrame(runtime.raf);
  runtime.raf = 0;
  if (runtime.liveTimer) clearInterval(runtime.liveTimer);
  runtime.liveTimer = 0;
  if (runtime.scene) runtime.scene.teardown();
  runtime.scene = null;
  runtime.rig = null;
}

/**
 * Rebuild the WebGL world after a back-forward cache restore disposed it.
 */
async function restoreScene() {
  if (runtime.scene || !runtime.webgl) {
    refreshSky();
    renderOnce();
    armLiveTimer();
    return;
  }
  try {
    const THREE = await import('three');
    runtime.scene = createGardenScene(THREE, canvas);
    runtime.rig = createCameraRig(runtime.scene.camera);
    runtime.scene.plotLayout.forEach(function (pos, index) {
      const view = saplingViewpoint(pos);
      runtime.rig.setView('sapling-' + (index + 1), view.position, view.lookAt);
    });
    canvas.hidden = false;
    fallback.hidden = true;
  } catch (e) {
    runtime.webgl = false;
    canvas.hidden = true;
    fallback.hidden = false;
  }
  syncSaplings();
  refreshSky();
  highlightFly('overlook');
  closeChatKeepPanel();
  panel.hidden = true;
  renderOnce();
  armLiveTimer();
}

function publishDebug() {
  window.__blissGarden = {
    get ready() { return runtime.ready; },
    get webgl() { return runtime.webgl; },
    get rafActive() { return runtime.raf !== 0; },
    get rafFrames() { return runtime.rafFrames; },
    snapshot: function () {
      return {
        ready: runtime.ready,
        webgl: runtime.webgl,
        view: runtime.rig ? runtime.rig.currentView() : 'fallback',
        pose: runtime.rig ? runtime.rig.pose() : null,
        sky: runtime.snap,
        garden: runtime.garden,
        proposal: runtime.proposal,
        professor: runtime.scene
          ? { kind: runtime.scene.professor.userData.character, name: 'Professor Ginkgo' }
          : { kind: 'human-professor', name: 'Professor Ginkgo' },
        progressUntouched: true
      };
    },
    flyTo: flyTo,
    focusPlot: focusPlot,
    setPreset: function (key) {
      const btn = document.querySelector('[data-preset="' + key + '"]');
      if (btn) btn.click();
    },
    idle: function () {
      return runtime.raf === 0 && !(runtime.rig && runtime.rig.pose().flying);
    }
  };
}

async function boot() {
  runtime.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  runtime.progress = readLearnerProgress();
  bindUi();
  publishDebug();
  try {
    runtime.catalog = await loadCatalog();
  } catch (e) {
    runtime.catalog = { skills: [], boxes: [], skillById: {}, boxById: {} };
    setStatus('Could not load the skill catalog.');
  }
  if (runtime.catalog.skills.length) seedStarterPlots();
  runtime.webgl = webglAvailable();
  if (runtime.webgl) {
    try {
      const THREE = await import('three');
      runtime.scene = createGardenScene(THREE, canvas);
      runtime.rig = createCameraRig(runtime.scene.camera);
      runtime.scene.plotLayout.forEach(function (pos, index) {
        const view = saplingViewpoint(pos);
        runtime.rig.setView('sapling-' + (index + 1), view.position, view.lookAt);
      });
    } catch (e) {
      runtime.webgl = false;
      runtime.scene = null;
    }
  }
  if (!runtime.webgl) {
    canvas.hidden = true;
    fallback.hidden = false;
  }
  syncSaplings();
  refreshSky();
  highlightFly('overlook');
  renderOnce();
  armLiveTimer();
  runtime.ready = true;
  if (!runtime.catalog.skills.length) setStatus('Could not load the skill catalog.');
  else setStatus(runtime.webgl ? '' : 'Fallback garden');
}

boot();
