/* Skill Tree — Night sky preference and music controls.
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

function knownNightMode(raw) {
  return raw === 'auto' || raw === 'light' || raw === 'dark' ? raw : null;
}
function skyNightUI() {
  return document.documentElement.classList.contains('night-ui');
}
function lightenHex(hex) {
  return '#' + app.hex2rgb(hex).map(v => Math.round(v + (255 - v) * 0.62).toString(16).padStart(2, '0')).join('');
}
function edgeColorVar(id) {
  const hex = app.chColor(app.getSkillColorIndex(id));
  return skyNightUI() ? lightenHex(hex) : hex;
}
/** Classic edge recolor is gone; night changes still refresh the sky bodies. */
function applyEdgeColors() {}
function nightEdgeColor(id) {
  const c = app.hex2rgb(app.chColor(app.getSkillColorIndex(id)));
  return 'rgba(' + c.map(v => Math.round(v + (255 - v) * 0.62)).join(',') + ',.82)';
}
function syncSkyBodies() {
  // Ginkgo shows the sun and moon whenever its tree is on screen.
  const treeOn = app.filter.view === 'tree' && app.tv && app.tv.isConnected && !app.tv.hidden;
  const on = app.ginkgoOwnsTree() ? !!treeOn : false;
  document.documentElement.classList.toggle('sky-bodies', on);
}
function syncNightControl() {
  const mode = knownNightMode(app.progress.nightMode) || 'auto';
  const sel = app.$('nightMode');
  if (sel && sel.value !== mode) sel.value = mode;
  if (window.SkillgroveSky) window.SkillgroveSky.setPref(mode);
}
function setNightPref(mode) {
  const next = knownNightMode(mode) || 'auto';
  app.progress.nightMode = next;
  app.saveProgress();
  syncNightControl();
}
const MUSIC_VOLUME_DEFAULT = 0.7;
function knownMusicOn(raw) {
  return raw === true || raw === false ? raw : null;
}
function knownMusicVolume(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return Math.round(n * 1000) / 1000;
}
function musicPrefOn() {
  // A missing value means the student never chose. That defaults to on.
  // An explicit false stays off across reload and sync.
  return app.progress.musicOn !== false;
}
function musicVolume() {
  const v = knownMusicVolume(app.progress.musicVolume);
  return v == null ? MUSIC_VOLUME_DEFAULT : v;
}
function musicLabel(on) { return on ? 'Music on' : 'Music off'; }
function syncMusicControls() {
  const on = musicPrefOn();
  const label = musicLabel(on);
  document.querySelectorAll('.music-toggle').forEach(b => {
    b.textContent = label;
    b.setAttribute('aria-pressed', String(on));
    b.title = label;
  });
  const shown = String(Math.round(musicVolume() * 100));
  document.querySelectorAll('input.music-volume').forEach(input => {
    if (input !== document.activeElement) input.value = shown;
  });
}
function musicSkyAmount() {
  const Sky = window.SkillgroveSky;
  if (!Sky || typeof Sky.skyAt !== 'function' || typeof Sky.skyDecor !== 'function') return 0;
  const date = new Date();
  const place = typeof Sky.observer === 'function' ? Sky.observer(date) : {
    lat: Sky.LAT,
    lon: typeof Sky.longitudeFromOffset === 'function' ? Sky.longitudeFromOffset(date.getTimezoneOffset()) : 0
  };
  const sky = Sky.skyAt(date, place.lat, place.lon);
  const decor = Sky.skyDecor(sky.phase, sky.alt);
  const full = Sky.skyDecor('night', -90);
  const top = full && full.starOpacity > 0 ? full.starOpacity : 1;
  const n = ((decor && decor.starOpacity) || 0) / top;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}
function applyMusicTransport(fromGesture) {
  const Music = window.SkillgroveMusic;
  if (!Music) return;
  Music.setVolume(musicVolume());
  Music.setMuted(!app.soundPrefOn());
  if (musicPrefOn()) Music.start(!!fromGesture);
  else Music.stop();
}
function installMusic() {
  const Music = window.SkillgroveMusic;
  if (!Music || installMusic.done) return;
  installMusic.done = true;
  Music.bind({
    context: () => app.ensureAudio(),
    master: () => app.ensureAudio.master,
    sky: musicSkyAmount
  });
  applyMusicTransport(false);
}
function setMusicPref(on) {
  app.progress.musicOn = !!on;
  app.saveProgress();
  syncMusicControls();
  const apply = () => applyMusicTransport(true);
  if (!window.SkillgroveMusic && window.SkillgroveLazy) {
    window.SkillgroveLazy.load('music').then(apply).catch(() => {});
    return;
  }
  apply();
}
function setMusicVolume(v) {
  const next = knownMusicVolume(v);
  if (next == null) return;
  app.progress.musicVolume = next;
  app.saveProgress();
  if (window.SkillgroveMusic) window.SkillgroveMusic.setVolume(next);
  else if (window.SkillgroveLazy) window.SkillgroveLazy.load('music').catch(() => {});
  syncMusicControls();
}
function musicControls(quiz) {
  const on = musicPrefOn();
  const btn = app.el('button', {
    type: 'button',
    class: 'btn small music-toggle',
    id: quiz ? 'quizMusicToggle' : 'musicToggle',
    'aria-pressed': String(on),
    title: musicLabel(on),
    onclick: () => setMusicPref(!musicPrefOn())
  }, musicLabel(on));
  const vol = app.el('input', {
    type: 'range',
    class: 'music-volume',
    id: quiz ? 'quizMusicVolume' : 'musicVolume',
    min: '0',
    max: '100',
    step: '1',
    value: String(Math.round(musicVolume() * 100)),
    'aria-label': 'Music volume'
  });
  vol.addEventListener('input', () => setMusicVolume(Number(vol.value) / 100));
  return app.el('span', { class: 'music-pref' }, btn, app.el('label', { class: 'sky-pref' }, 'Volume', vol));
}

/** Classic lights canvas is gone. Callers still invoke this after a view change. */
function scheduleTreeCanvas() {}
function onCanvasVisibility() {}

app.applyEdgeColors = applyEdgeColors;
app.applyMusicTransport = applyMusicTransport;
app.edgeColorVar = edgeColorVar;
app.installMusic = installMusic;
app.knownMusicOn = knownMusicOn;
app.knownMusicVolume = knownMusicVolume;
app.knownNightMode = knownNightMode;
app.musicControls = musicControls;
app.nightEdgeColor = nightEdgeColor;
app.onCanvasVisibility = onCanvasVisibility;
app.scheduleTreeCanvas = scheduleTreeCanvas;
app.setMusicPref = setMusicPref;
app.setMusicVolume = setMusicVolume;
app.setNightPref = setNightPref;
app.syncMusicControls = syncMusicControls;
app.syncNightControl = syncNightControl;
app.syncSkyBodies = syncSkyBodies;
});
