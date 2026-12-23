/* Skill Tree — Settings popup: sound controls and a local-only sky location.
   Shares live state through the non-enumerable globalThis.SkillgroveApp object.
   Other modules reach its bindings through the factory parameter.
   Leaflet and Natural Earth land load only when Settings first opens. */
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
  const LAND_FILE = 'vendor/world/land-110m.json';
  const LEAFLET_JS = 'vendor/leaflet/leaflet.js';
  const LEAFLET_CSS = 'vendor/leaflet/leaflet.css';
  const WORLD_BOUNDS = [[-90, -180], [90, 180]];

  let settingsFocusBack = null;
  let bound = false;
  let mapGeneration = 0;
  let landFeature = null;
  let landInflight = null;
  let leafletInflight = null;
  let leafletMap = null;
  let leafletPin = null;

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

  function markPin(el, lat, lon) {
    if (!el) return;
    el.setAttribute('data-lat', Number(lat).toFixed(2));
    el.setAttribute('data-lon', Number(lon).toFixed(2));
  }

  function syncLocationFields(place) {
    const latInput = app.$('settingsLat');
    const lonInput = app.$('settingsLon');
    const pin = app.$('settingsMapPin');
    if (latInput) latInput.value = place.lat.toFixed(2);
    if (lonInput) lonInput.value = place.lon.toFixed(2);
    if (leafletPin) {
      leafletPin.setLatLng([place.lat, place.lon]);
      const marker = leafletPin.getElement();
      if (marker) {
        marker.id = 'settingsMapPin';
        markPin(marker, place.lat, place.lon);
      }
    } else if (pin) {
      const pt = pinPoint(place.lat, place.lon);
      if (pin.tagName && pin.tagName.toLowerCase() === 'circle') {
        pin.setAttribute('cx', pt.x.toFixed(2));
        pin.setAttribute('cy', pt.y.toFixed(2));
      }
      markPin(pin, place.lat, place.lon);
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

  function lazyApi() {
    return window.SkillgroveLazy || null;
  }

  function assetUrl(file) {
    const lazy = lazyApi();
    if (lazy && typeof lazy.assetUrl === 'function') return lazy.assetUrl(file);
    return file;
  }

  /** Decode one quantized TopoJSON arc into lon/lat pairs. */
  function decodeArc(arc, transform) {
    const scale = transform && transform.scale;
    const translate = transform && transform.translate;
    let x = 0;
    let y = 0;
    return arc.map(function (point) {
      if (!scale) return [point[0], point[1]];
      x += point[0];
      y += point[1];
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  }

  function arcPoints(arcs, index) {
    if (index < 0) return arcs[~index].slice().reverse();
    return arcs[index].slice();
  }

  function ringFromArcs(arcs, ring) {
    const coords = [];
    ring.forEach(function (index, ringIndex) {
      const points = arcPoints(arcs, index);
      const start = ringIndex === 0 ? 0 : 1;
      for (let i = start; i < points.length; i++) coords.push(points[i]);
    });
    return coords;
  }

  function unwrapRing(ring) {
    if (!ring.length) return [];
    const out = [[ring[0][0], ring[0][1]]];
    for (let i = 1; i < ring.length; i++) {
      let lon = ring[i][0];
      const prev = out[i - 1][0];
      while (lon - prev > 180) lon -= 360;
      while (prev - lon > 180) lon += 360;
      out.push([lon, ring[i][1]]);
    }
    return out;
  }

  function ringMedianLon(ring) {
    const lons = ring.map(function (point) { return point[0]; }).sort(function (a, b) { return a - b; });
    return lons[Math.floor(lons.length / 2)] || 0;
  }

  function shiftRing(ring, delta) {
    if (!delta) return ring.map(function (point) { return [point[0], point[1]]; });
    return ring.map(function (point) { return [point[0] + delta, point[1]]; });
  }

  function intersectLon(a, b, lon) {
    const span = b[0] - a[0];
    const t = span === 0 ? 0 : (lon - a[0]) / span;
    return [lon, a[1] + t * (b[1] - a[1])];
  }

  function clipRingAgainstLon(ring, lon, keepGreater) {
    if (ring.length < 2) return [];
    const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
    const verts = closed ? ring.slice(0, -1) : ring.slice();
    const inside = function (point) {
      return keepGreater ? point[0] >= lon - 1e-9 : point[0] <= lon + 1e-9;
    };
    const out = [];
    for (let i = 0; i < verts.length; i++) {
      const cur = verts[i];
      const prev = verts[(i + verts.length - 1) % verts.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) out.push(intersectLon(prev, cur, lon));
        out.push([cur[0], cur[1]]);
      } else if (prevIn) {
        out.push(intersectLon(prev, cur, lon));
      }
    }
    if (out.length) out.push([out[0][0], out[0][1]]);
    return out;
  }

  function clipRingToWorld(ring) {
    return clipRingAgainstLon(clipRingAgainstLon(ring, -180, true), 180, false);
  }

  /**
   * Close a ring. If unwrap left one end on +180 and the other on -180,
   * snap the last point onto the first meridian so the close does not
   * streak across the map.
   */
  function closeWorldRing(ring) {
    if (ring.length < 2) return ring;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (Math.abs(first[0] - last[0]) > 180) {
      ring[ring.length - 1] = [first[0], last[1]];
    }
    const end = ring[ring.length - 1];
    if (first[0] !== end[0] || first[1] !== end[1]) ring.push([first[0], first[1]]);
    return ring;
  }

  /**
   * Keep a land ring inside [-180, 180]. Rings that Natural Earth cut on the
   * antimeridian are unwrapped, then clipped so fills do not streak the map.
   */
  function worldRings(ring) {
    const unwrapped = unwrapRing(ring);
    let shift = 0;
    const median = ringMedianLon(unwrapped);
    while (median + shift < -180) shift += 360;
    while (median + shift > 180) shift -= 360;
    const shifted = shiftRing(unwrapped, shift);
    let minLon = Infinity;
    let maxLon = -Infinity;
    shifted.forEach(function (point) {
      if (point[0] < minLon) minLon = point[0];
      if (point[0] > maxLon) maxLon = point[0];
    });
    if (minLon >= -180 - 1e-6 && maxLon <= 180 + 1e-6) {
      return [closeWorldRing(shifted.map(function (point) {
        return [Math.max(-180, Math.min(180, point[0])), point[1]];
      }))];
    }
    const pieces = [];
    [-360, 0, 360].forEach(function (offset) {
      const clipped = clipRingToWorld(shiftRing(shifted, offset));
      if (clipped.length >= 4) pieces.push(closeWorldRing(clipped));
    });
    return pieces.length ? pieces : [closeWorldRing(shifted)];
  }

  function ringCentroid(ring) {
    let lon = 0;
    let lat = 0;
    const last = ring.length > 1 ? ring.length - 1 : ring.length;
    for (let i = 0; i < last; i++) {
      lon += ring[i][0];
      lat += ring[i][1];
    }
    const n = last || 1;
    return [lon / n, lat / n];
  }

  function pointInRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const crosses = ((yi > point[1]) !== (yj > point[1]))
        && (point[0] < (xj - xi) * (point[1] - yi) / ((yj - yi) || 1e-12) + xi);
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function normalizePolygon(rings) {
    const outerPieces = worldRings(rings[0] || []);
    const holes = rings.slice(1).map(function (hole) { return worldRings(hole); });
    return outerPieces.map(function (outer) {
      const polygon = [outer];
      holes.forEach(function (holePieces) {
        holePieces.forEach(function (hole) {
          if (pointInRing(ringCentroid(hole), outer)) polygon.push(hole);
        });
      });
      return polygon;
    });
  }

  /**
   * Decode world-atlas land-110m TopoJSON into one GeoJSON FeatureCollection.
   * The result is cached in landFeature for the rest of the page lifetime.
   */
  function decodeLandTopology(topology) {
    const transform = topology && topology.transform;
    const rawArcs = (topology && topology.arcs) || [];
    const arcs = rawArcs.map(function (arc) { return decodeArc(arc, transform); });
    const land = topology && topology.objects && topology.objects.land;
    const geometries = land && land.geometries ? land.geometries : (land ? [land] : []);
    const polygons = [];
    geometries.forEach(function (geometry) {
      const rawPolygons = geometry.type === 'Polygon' ? [geometry.arcs] : (geometry.arcs || []);
      rawPolygons.forEach(function (rawPolygon) {
        const rings = rawPolygon.map(function (ring) { return ringFromArcs(arcs, ring); });
        normalizePolygon(rings).forEach(function (polygon) { polygons.push(polygon); });
      });
    });
    return {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {},
        geometry: { type: 'MultiPolygon', coordinates: polygons }
      }]
    };
  }

  /** Fetch and decode the bundled land once. Concurrent callers share one promise. */
  function loadLandFeature() {
    if (landFeature) return Promise.resolve(landFeature);
    if (landInflight) return landInflight;
    landInflight = fetch(assetUrl(LAND_FILE)).then(function (response) {
      if (!response.ok) throw new Error('Failed to load ' + LAND_FILE);
      return response.json();
    }).then(function (topology) {
      landFeature = decodeLandTopology(topology);
      landInflight = null;
      return landFeature;
    }).catch(function (err) {
      landInflight = null;
      throw err;
    });
    return landInflight;
  }

  function leafletCssReady() {
    const href = assetUrl(LEAFLET_CSS);
    const link = document.querySelector('link[rel="stylesheet"][href="' + href.replace(/"/g, '\\"') + '"]');
    return !!(link && (link.dataset.lazyLoaded === '1' || link.sheet));
  }

  /** Load vendored Leaflet JS and CSS through the shared lazy tag loader. */
  function loadLeafletAssets() {
    if (window.L && typeof window.L.map === 'function' && leafletCssReady()) return Promise.resolve();
    if (leafletInflight) return leafletInflight;
    const lazy = lazyApi();
    if (!lazy || typeof lazy.loadScript !== 'function' || typeof lazy.loadCss !== 'function') {
      return Promise.reject(new Error('Lazy loader missing'));
    }
    leafletInflight = Promise.all([
      lazy.loadCss(LEAFLET_CSS),
      lazy.loadScript(LEAFLET_JS)
    ]).then(function () {
      if (!window.L || typeof window.L.map !== 'function') throw new Error('Leaflet missing');
      if (!leafletCssReady()) throw new Error('Leaflet CSS missing');
      if (window.L.Icon && window.L.Icon.Default) {
        window.L.Icon.Default.mergeOptions({
          iconUrl: '',
          iconRetinaUrl: '',
          shadowUrl: ''
        });
      }
    }).catch(function (err) {
      leafletInflight = null;
      throw err;
    });
    return leafletInflight;
  }

  function destroyLeafletMap() {
    if (leafletMap) {
      try {
        leafletMap.off();
        leafletMap.remove();
      } catch (e) { }
    }
    leafletMap = null;
    leafletPin = null;
    setMapZoomEnabled(false);
  }

  function landLayerStyle() {
    return {
      color: '#3f7a38',
      weight: 0.6,
      fillColor: '#7dba6a',
      fillOpacity: 1,
      interactive: false
    };
  }

  function mountLeafletMap(host, land, place) {
    destroyLeafletMap();
    host.replaceChildren();
    host.classList.remove('settings-map-fallback');
    const crs = window.L.extend({}, window.L.CRS.EPSG4326, {
      wrapLng: null,
      wrapLat: null
    });
    const map = window.L.map(host, {
      crs: crs,
      zoomControl: false,
      attributionControl: false,
      minZoom: -2,
      maxZoom: 6,
      zoomSnap: 0,
      worldCopyJump: false,
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      inertia: false
    });
    leafletMap = map;
    map.fitBounds(WORLD_BOUNDS, { padding: [0, 0], animate: false });
    map.invalidateSize({ animate: false });
    if (land) {
      window.L.geoJSON(land, { style: landLayerStyle, interactive: false }).addTo(map);
    }
    const pin = window.L.circleMarker([place.lat, place.lon], {
      radius: 6,
      color: '#ffffff',
      weight: 1.5,
      fillColor: '#e5484d',
      fillOpacity: 1,
      interactive: false
    }).addTo(map);
    map.on('click', function (event) {
      const Sky = skyApi();
      const lat = Sky && Sky.clampLat ? Sky.clampLat(event.latlng.lat) : event.latlng.lat;
      const edgeLon = Math.max(-180, Math.min(180, event.latlng.lng));
      const lon = Sky && Sky.clampLon ? Sky.clampLon(edgeLon) : edgeLon;
      applyLocation(lat, lon);
    });
    leafletPin = pin;
    setMapZoomEnabled(true);
    const marker = pin.getElement();
    if (marker) marker.id = 'settingsMapPin';
    host.setAttribute('data-map-ready', 'leaflet');
    syncLocationFields(place);
  }

  /**
   * Enable or disable the map zoom buttons. They stay off until Leaflet mounts,
   * and they turn off again for the SVG fallback and when the map is destroyed.
   */
  function setMapZoomEnabled(on) {
    const zoomIn = app.$('settingsMapZoomIn');
    const zoomOut = app.$('settingsMapZoomOut');
    if (zoomIn) zoomIn.disabled = !on;
    if (zoomOut) zoomOut.disabled = !on;
  }

  function zoomStep(map, event) {
    const delta = map.options.zoomDelta || 1;
    return event && event.shiftKey ? delta * 3 : delta;
  }

  /** Zoom around the selected pin so that pin stays on screen. */
  function zoomMapAroundPin(map, delta) {
    const pin = leafletPin && leafletPin.getLatLng();
    const next = map.getZoom() + delta;
    if (pin) map.setZoomAround(pin, next);
    else if (delta > 0) map.zoomIn(delta);
    else map.zoomOut(-delta);
  }

  function onMapZoomClick(direction) {
    return function (event) {
      if (!leafletMap) return;
      zoomMapAroundPin(leafletMap, direction * zoomStep(leafletMap, event));
    };
  }

  /**
   * Zoom buttons sit under the map so they cannot cover a pin anywhere
   * on the fitted world, including California and Australia.
   */
  function mapZoomNode() {
    const zoomIn = app.el('button', {
      type: 'button',
      id: 'settingsMapZoomIn',
      'aria-label': 'Zoom in',
      disabled: true,
      text: '+'
    });
    const zoomOut = app.el('button', {
      type: 'button',
      id: 'settingsMapZoomOut',
      'aria-label': 'Zoom out',
      disabled: true,
      text: '−'
    });
    zoomIn.addEventListener('click', onMapZoomClick(1));
    zoomOut.addEventListener('click', onMapZoomClick(-1));
    return app.el('div', { class: 'settings-map-zoom' }, zoomIn, zoomOut);
  }

  function ringPath(ring) {
    return ring.map(function (point, index) {
      const projected = pinPoint(point[1], point[0]);
      return (index ? 'L' : 'M') + projected.x.toFixed(2) + ' ' + projected.y.toFixed(2);
    }).join('') + 'Z';
  }

  function landPathFromFeature(land) {
    if (!land || !land.features || !land.features[0]) return '';
    const geometry = land.features[0].geometry;
    const polygons = geometry && geometry.coordinates ? geometry.coordinates : [];
    return polygons.map(function (polygon) {
      return polygon.map(ringPath).join('');
    }).join('');
  }

  /** Draw the same Natural Earth land as an inline SVG when Leaflet cannot load. */
  function mountSvgFallback(host, land, place) {
    destroyLeafletMap();
    host.replaceChildren();
    host.classList.add('settings-map-fallback');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + MAP_W + ' ' + MAP_H);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('preserveAspectRatio', 'none');
    const ocean = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    ocean.setAttribute('width', String(MAP_W));
    ocean.setAttribute('height', String(MAP_H));
    ocean.setAttribute('fill', '#c5e4f5');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', landPathFromFeature(land));
    path.setAttribute('fill', '#7dba6a');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('stroke', '#3f7a38');
    path.setAttribute('stroke-width', '0.4');
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('id', 'settingsMapPin');
    pin.setAttribute('r', '4.5');
    pin.setAttribute('fill', '#e5484d');
    pin.setAttribute('stroke', '#fff');
    pin.setAttribute('stroke-width', '1.5');
    svg.append(ocean, path, pin);
    svg.addEventListener('click', function (event) {
      const next = latLonFromMap(svg, event.clientX, event.clientY);
      applyLocation(next.lat, next.lon);
    });
    host.append(svg);
    host.setAttribute('data-map-ready', 'svg');
    setMapZoomEnabled(false);
    syncLocationFields(place);
  }

  function mapHostNode() {
    return app.el('div', {
      id: 'settingsMap',
      role: 'img',
      'aria-label': 'World map. Click to place the observer pin.',
      'data-map-ready': 'pending'
    });
  }

  /**
   * Load land and Leaflet after Settings opens, then mount the map.
   * A close or a newer open drops the result of a late reply.
   */
  async function mountSettingsMap() {
    const generation = mapGeneration;
    const host = app.$('settingsMap');
    if (!host) return;
    let land = landFeature;
    try {
      land = await loadLandFeature();
    } catch (err) {
      land = landFeature;
    }
    if (generation !== mapGeneration || !settingsOpen()) return;
    try {
      await loadLeafletAssets();
      if (generation !== mapGeneration || !settingsOpen()) return;
      const liveHost = app.$('settingsMap');
      if (!liveHost) return;
      mountLeafletMap(liveHost, land, currentPlace());
    } catch (err) {
      if (generation !== mapGeneration || !settingsOpen()) return;
      const liveHost = app.$('settingsMap');
      if (!liveHost) return;
      mountSvgFallback(liveHost, land, currentPlace());
    }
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
    wrap.append(mapHostNode());
    wrap.append(mapZoomNode());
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
    destroyLeafletMap();
    const body = app.$('settingsBody');
    if (body) body.replaceChildren();
  }

  /**
   * Open the Settings popup. Builds the body on open, starts the lazy map
   * load, moves focus to Close, and does nothing when the popup is already
   * open or the shell is missing.
   */
  function openSettings() {
    const back = app.$('settingsBack');
    if (!back || !back.hidden) return;
    settingsFocusBack = document.activeElement;
    mapGeneration += 1;
    back.hidden = false;
    fillSettingsBody();
    mountSettingsMap();
    const btn = app.$('settingsBtn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    const closeBtn = app.$('settingsClose');
    if (closeBtn) closeBtn.focus();
  }

  /**
   * Close the Settings popup, destroy the map, release its body, and restore
   * the previous focus when that node is still in the document. A second
   * close is a no-op. An in-flight map load sees the bumped generation and
   * does not remount.
   */
  function closeSettings() {
    const back = app.$('settingsBack');
    if (!back || back.hidden) return;
    mapGeneration += 1;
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
