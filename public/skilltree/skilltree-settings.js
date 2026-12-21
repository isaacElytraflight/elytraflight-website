/* Skill Tree — Settings popup: sound controls and a local-only sky location.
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

  const MAP_W = 360;
  const MAP_H = 180;
  /* Coarse equirectangular land. Offline, no tiles and no network. */
  const LAND_PATH = 'M28 52l18-8 22 4 10 14-6 16-18 8-16-6-12-14zm52 8l28-10 24 6 8 16-10 18-26 6-20-10-8-14zm78-18l22-6 18 8 6 14-8 12-20 4-16-8-6-12zm48 22l30-4 16 10 4 16-12 14-28 2-16-12-2-16zm-86 28l20 4 8 14-6 16-18 6-14-8-4-16zm70 6l36-2 14 12-2 16-18 10-28-2-12-14zm-148 18l16 2 6 12-8 10-16-2-6-12zm210-78l18-4 10 10-4 12-16 4-12-8zm-18 86l22 2 8 10-6 12-20 2-10-10z';

  let settingsFocusBack = null;
  let bound = false;

  /** True when the Settings popup is mounted and visible. */
  function settingsOpen() {
    const back = app.$('settingsBack');
    return !!(back && !back.hidden);
  }

  function skyApi() {
    return window.SkillgroveSky || null;
  }

  function currentPlace() {
    const Sky = skyApi();
    if (Sky && typeof Sky.observer === 'function') return Sky.observer(new Date());
    return { lat: 23.44, lon: 0, source: 'default' };
  }

  function pinPoint(lat, lon) {
    return {
      x: ((lon + 180) / 360) * MAP_W,
      y: ((90 - lat) / 180) * MAP_H
    };
  }

  function latLonFromMap(svg, clientX, clientY) {
    const box = svg.getBoundingClientRect();
    const x = box.width ? (clientX - box.left) / box.width : 0.5;
    const y = box.height ? (clientY - box.top) / box.height : 0.5;
    const Sky = skyApi();
    const rawLon = x * 360 - 180;
    const lon = Sky && Sky.clampLon ? Sky.clampLon(rawLon) : rawLon;
    const lat = Sky && Sky.clampLat ? Sky.clampLat(90 - y * 180) : 90 - y * 180;
    return { lat: lat, lon: lon };
  }

  function syncLocationFields(place) {
    const latInput = app.$('settingsLat');
    const lonInput = app.$('settingsLon');
    const pin = app.$('settingsMapPin');
    if (latInput) latInput.value = place.lat.toFixed(2);
    if (lonInput) lonInput.value = place.lon.toFixed(2);
    if (pin) {
      const pt = pinPoint(place.lat, place.lon);
      pin.setAttribute('cx', pt.x.toFixed(2));
      pin.setAttribute('cy', pt.y.toFixed(2));
    }
  }

  /* Apply a validated observer location, refresh the sky, and keep the map and inputs aligned. */
  function applyLocation(lat, lon) {
    const Sky = skyApi();
    if (!Sky || typeof Sky.setObserver !== 'function') return currentPlace();
    const place = Sky.setObserver(lat, lon);
    syncLocationFields(place);
    return place;
  }

  function readTypedLocation() {
    const latInput = app.$('settingsLat');
    const lonInput = app.$('settingsLon');
    if (!latInput || !lonInput) return;
    const Sky = skyApi();
    const lat = Sky && Sky.clampLat ? Sky.clampLat(latInput.value) : Number(latInput.value);
    const lon = Sky && Sky.clampLon ? Sky.clampLon(lonInput.value) : Number(lonInput.value);
    if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      syncLocationFields(currentPlace());
      return;
    }
    applyLocation(lat, lon);
  }

  function mapNode() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('id', 'settingsMap');
    svg.setAttribute('viewBox', '0 0 ' + MAP_W + ' ' + MAP_H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'World map. Click to place the observer pin.');
    const ocean = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    ocean.setAttribute('width', String(MAP_W));
    ocean.setAttribute('height', String(MAP_H));
    ocean.setAttribute('fill', '#c5e4f5');
    const land = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    land.setAttribute('d', LAND_PATH);
    land.setAttribute('fill', '#7dba6a');
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('id', 'settingsMapPin');
    pin.setAttribute('r', '4.5');
    pin.setAttribute('fill', '#e5484d');
    pin.setAttribute('stroke', '#fff');
    pin.setAttribute('stroke-width', '1.5');
    svg.append(ocean, land, pin);
    svg.addEventListener('click', e => {
      const next = latLonFromMap(svg, e.clientX, e.clientY);
      applyLocation(next.lat, next.lon);
    });
    return svg;
  }

  function soundSection() {
    const wrap = app.el('section', { class: 'settings-section', id: 'settingsSound' });
    wrap.append(app.el('h3', { text: 'Sound' }));
    const row = app.el('div', { class: 'settings-sound' });
    if (app.soundToggleButton) row.append(app.soundToggleButton());
    if (app.musicControls) row.append(app.musicControls(false));
    wrap.append(row);
    return wrap;
  }

  function locationSection() {
    const place = currentPlace();
    const wrap = app.el('section', { class: 'settings-section', id: 'settingsLocation' });
    wrap.append(app.el('h3', { text: 'Location / Sky' }));
    wrap.append(app.el('p', {
      class: 'settings-privacy',
      id: 'settingsPrivacy',
      text: 'Location is only stored locally on your device and is not sent to our servers.'
    }));
    wrap.append(mapNode());
    const lat = app.el('input', {
      type: 'number',
      id: 'settingsLat',
      min: '-90',
      max: '90',
      step: '0.01',
      value: place.lat.toFixed(2),
      'aria-label': 'Latitude'
    });
    const lon = app.el('input', {
      type: 'number',
      id: 'settingsLon',
      min: '-180',
      max: '180',
      step: '0.01',
      value: place.lon.toFixed(2),
      'aria-label': 'Longitude'
    });
    lat.addEventListener('change', readTypedLocation);
    lon.addEventListener('change', readTypedLocation);
    wrap.append(app.el('div', { class: 'settings-coords' },
      app.el('label', { class: 'sky-pref' }, 'Latitude', lat),
      app.el('label', { class: 'sky-pref' }, 'Longitude', lon)));
    syncLocationFields(place);
    return wrap;
  }

  /* Build the Settings body on open. The closed popup keeps only the empty shell. */
  function fillSettingsBody() {
    const body = app.$('settingsBody');
    if (!body) return;
    body.replaceChildren(soundSection(), locationSection());
    if (app.syncMusicControls) app.syncMusicControls();
  }

  function releaseSettingsBody() {
    const body = app.$('settingsBody');
    if (body) body.replaceChildren();
  }

  /**
   * Open the Settings popup. Builds the body on open, moves focus to Close,
   * and does nothing when the popup is already open or the shell is missing.
   */
  function openSettings() {
    const back = app.$('settingsBack');
    if (!back || !back.hidden) return;
    settingsFocusBack = document.activeElement;
    fillSettingsBody();
    back.hidden = false;
    const btn = app.$('settingsBtn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    const closeBtn = app.$('settingsClose');
    if (closeBtn) closeBtn.focus();
  }

  /**
   * Close the Settings popup, release its body, and restore the previous
   * focus when that node is still in the document. A second close is a no-op.
   */
  function closeSettings() {
    const back = app.$('settingsBack');
    if (!back || back.hidden) return;
    back.hidden = true;
    releaseSettingsBody();
    const btn = app.$('settingsBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    const backTo = settingsFocusBack;
    settingsFocusBack = null;
    try { if (backTo && backTo.focus && document.contains(backTo)) backTo.focus(); } catch (e) { }
  }

  /**
   * Bind the header button, close control, and backdrop once. A second call
   * adds no duplicate listeners.
   */
  function bindSettings() {
    if (bound) return;
    bound = true;
    const btn = app.$('settingsBtn');
    if (btn) btn.addEventListener('click', e => {
      e.stopPropagation();
      if (settingsOpen()) closeSettings();
      else openSettings();
    });
    const closeBtn = app.$('settingsClose');
    if (closeBtn) closeBtn.addEventListener('click', () => closeSettings());
    const back = app.$('settingsBack');
    if (back) back.addEventListener('click', e => { if (e.target === back) closeSettings(); });
  }

  app.settingsOpen = settingsOpen;
  app.openSettings = openSettings;
  app.closeSettings = closeSettings;
  app.bindSettings = bindSettings;
});
