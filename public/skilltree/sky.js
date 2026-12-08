/* Live sky: NOAA solar position (low precision, about a minute) and a compact
   lunar theory. The observer is on the Tropic of Cancer; longitude comes from
   the device time zone. No network. Works in the browser and in Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SkillgroveSky = api;
  if (typeof document !== 'undefined') api.mount();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const LAT = 23.44;
  const HORIZON = 50;
  const RISE_ALT = -0.833;
  const TWILIGHT = 6;

  function wrap(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function julianDay(date) {
    return date.getTime() / 86400000 + 2440587.5;
  }

  function julianCentury(jd) {
    return (jd - 2451545) / 36525;
  }

  /* Longitude east of Greenwich, from a JS timezone offset (minutes). */
  function longitudeFromOffset(offsetMinutes) {
    return -offsetMinutes / 4;
  }

  function geomMeanLong(t) {
    return wrap(280.46646 + t * (36000.76983 + t * 0.0003032));
  }

  function geomMeanAnomaly(t) {
    return wrap(357.52911 + t * (35999.05029 - 0.0001537 * t));
  }

  function eccentricity(t) {
    return 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  }

  function obliquityCorr(t) {
    const seconds = 21.448 - t * (46.815 + t * (0.00059 - t * 0.001813));
    const e0 = 23 + (26 + seconds / 60) / 60;
    const omega = 125.04 - 1934.136 * t;
    return e0 + 0.00256 * Math.cos(omega * RAD);
  }

  function sunAppLong(t) {
    const m = geomMeanAnomaly(t);
    const mr = m * RAD;
    const c = Math.sin(mr) * (1.914602 - t * (0.004817 + 0.000014 * t))
      + Math.sin(2 * mr) * (0.019993 - 0.000101 * t)
      + Math.sin(3 * mr) * 0.000289;
    const omega = 125.04 - 1934.136 * t;
    return geomMeanLong(t) + c - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  }

  function sunDec(t) {
    const e = obliquityCorr(t) * RAD;
    const lam = sunAppLong(t) * RAD;
    return Math.asin(Math.sin(e) * Math.sin(lam)) * DEG;
  }

  function eqTime(t) {
    const l0 = geomMeanLong(t);
    const e = eccentricity(t);
    const m = geomMeanAnomaly(t);
    const y = Math.tan(obliquityCorr(t) * RAD / 2);
    const y2 = y * y;
    const et = y2 * Math.sin(2 * l0 * RAD)
      - 2 * e * Math.sin(m * RAD)
      + 4 * e * y2 * Math.sin(m * RAD) * Math.cos(2 * l0 * RAD)
      - 0.5 * y2 * y2 * Math.sin(4 * l0 * RAD)
      - 1.25 * e * e * Math.sin(2 * m * RAD);
    return et * DEG * 4;
  }

  function gmst(jd) {
    const d = jd - 2451545;
    const t = d / 36525;
    return wrap(280.46061837 + 360.98564736629 * d + 0.000387933 * t * t - t * t * t / 38710000);
  }

  /* Geometric altitude (degrees, horizon 0) and azimuth (degrees from north, east 90). */
  function sunAltAz(date, lat, lon) {
    const t = julianCentury(julianDay(date));
    const dec = sunDec(t);
    const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000;
    let solar = utcMin + eqTime(t) + 4 * lon;
    solar = ((solar % 1440) + 1440) % 1440;
    let ha = solar / 4 - 180;
    if (ha < -180) ha += 360;
    const ch = Math.cos(ha * RAD);
    const sd = Math.sin(dec * RAD);
    const cd = Math.cos(dec * RAD);
    const sl = Math.sin(lat * RAD);
    const cl = Math.cos(lat * RAD);
    let csz = cl * cd * ch + sl * sd;
    if (csz > 1) csz = 1;
    else if (csz < -1) csz = -1;
    const zenith = Math.acos(csz) * DEG;
    let az;
    const azDenom = cl * Math.sin(zenith * RAD);
    if (Math.abs(azDenom) > 0.001) {
      let azRad = (sl * Math.cos(zenith * RAD) - sd) / azDenom;
      if (azRad > 1) azRad = 1;
      else if (azRad < -1) azRad = -1;
      az = 180 - Math.acos(azRad) * DEG;
      if (ha > 0) az = -az;
    } else az = lat > 0 ? 180 : 0;
    if (az < 0) az += 360;
    return { alt: 90 - zenith, az: az, hourAngle: ha, dec: dec };
  }

  /* Sunrise and sunset for the civil date at the zone meridian `lon` (east positive). */
  function sunTimes(year, month, day, lat, lon) {
    const localMidnight = Date.UTC(year, month - 1, day) - (lon / 15) * 3600000;
    function transit(setting) {
      let mins = 720;
      for (let i = 0; i < 2; i++) {
        const t = julianCentury(julianDay(new Date(localMidnight + mins * 60000)));
        const dec = sunDec(t) * RAD;
        const latR = lat * RAD;
        let h = (Math.cos(90.833 * RAD) - Math.sin(latR) * Math.sin(dec)) / (Math.cos(latR) * Math.cos(dec));
        if (h > 1) h = 1;
        else if (h < -1) h = -1;
        const haMin = Math.acos(h) * DEG * 4;
        const noon = 720 - eqTime(t);
        mins = setting ? noon + haMin : noon - haMin;
      }
      return new Date(localMidnight + mins * 60000);
    }
    return { sunrise: transit(false), sunset: transit(true) };
  }

  /* Schlyter's compact lunar theory. A couple of degrees is the whole budget. */
  function moonEcliptic(jd) {
    const d = jd - 2451543.5;
    const N = wrap(125.1228 - 0.0529538083 * d) * RAD;
    const i = 5.1454 * RAD;
    const w = wrap(318.0634 + 0.1643573223 * d);
    const e = 0.0549;
    const M = wrap(115.3654 + 13.0649929509 * d);
    let E = M * RAD + e * Math.sin(M * RAD) * (1 + e * Math.cos(M * RAD));
    for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M * RAD) / (1 - e * Math.cos(E));
    const xv = 60.2666 * (Math.cos(E) - e);
    const yv = 60.2666 * Math.sqrt(1 - e * e) * Math.sin(E);
    const v = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);
    const vw = v + w * RAD;
    const xg = r * (Math.cos(N) * Math.cos(vw) - Math.sin(N) * Math.sin(vw) * Math.cos(i));
    const yg = r * (Math.sin(N) * Math.cos(vw) + Math.cos(N) * Math.sin(vw) * Math.cos(i));
    const zg = r * Math.sin(vw) * Math.sin(i);
    let lon = Math.atan2(yg, xg) * DEG;
    let lat = Math.atan2(zg, Math.hypot(xg, yg)) * DEG;
    const Ms = wrap(356.0470 + 0.9856002585 * d) * RAD;
    const Mm = M * RAD;
    const Ls = Ms + wrap(282.9404 + 4.70935e-5 * d) * RAD;
    const Lm = Mm + w * RAD + N;
    const D = Lm - Ls;
    const F = Lm - N;
    lon += -1.274 * Math.sin(Mm - 2 * D) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(Ms)
      - 0.059 * Math.sin(2 * Mm - 2 * D) - 0.057 * Math.sin(Mm - 2 * D + Ms)
      + 0.053 * Math.sin(Mm + 2 * D) + 0.046 * Math.sin(2 * D - Ms)
      + 0.041 * Math.sin(Mm - Ms) - 0.035 * Math.sin(D) - 0.031 * Math.sin(Mm + Ms)
      - 0.015 * Math.sin(2 * F - 2 * D) + 0.011 * Math.sin(Mm - 4 * D);
    lat += -0.173 * Math.sin(F - 2 * D) - 0.055 * Math.sin(Mm - F - 2 * D)
      - 0.046 * Math.sin(Mm + F - 2 * D) + 0.033 * Math.sin(F + 2 * D)
      + 0.017 * Math.sin(2 * Mm + F);
    return { lon: wrap(lon), lat: lat };
  }

  function moonEquatorial(jd) {
    const ecl = moonEcliptic(jd);
    const t = julianCentury(jd);
    const eps = obliquityCorr(t) * RAD;
    const lon = ecl.lon * RAD;
    const lat = ecl.lat * RAD;
    const ra = Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(lat) * Math.sin(eps), Math.cos(lon));
    const dec = Math.asin(Math.sin(lat) * Math.cos(eps) + Math.cos(lat) * Math.sin(eps) * Math.sin(lon));
    return { ra: wrap(ra * DEG), dec: dec * DEG };
  }

  function altAzFromEquatorial(ra, dec, jd, lat, lon) {
    let H = wrap(gmst(jd) + lon - ra);
    if (H > 180) H -= 360;
    const Hr = H * RAD;
    const latr = lat * RAD;
    const decr = dec * RAD;
    const sinAlt = Math.sin(latr) * Math.sin(decr) + Math.cos(latr) * Math.cos(decr) * Math.cos(Hr);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;
    let az = Math.atan2(-Math.sin(Hr), Math.tan(decr) * Math.cos(latr) - Math.sin(latr) * Math.cos(Hr)) * DEG;
    if (az < 0) az += 360;
    return { alt: alt, az: az };
  }

  /* 0 = new, 0.5 = full. Elongation series, low precision. */
  function moonPhase(date) {
    const jd = julianDay(date);
    const dt = (jd - 2382148) * (jd - 2382148) / (41048480 * 86400);
    const t = (jd + dt - 2451545) / 36525;
    const t2 = t * t;
    const t3 = t2 * t;
    const d = wrap(297.85 + 445267.1115 * t - 0.00163 * t2 + t3 / 545868) * RAD;
    const m = wrap(357.53 + 35999.0503 * t) * RAD;
    const m1 = wrap(134.96 + 477198.8676 * t + 0.008997 * t2 + t3 / 69699) * RAD;
    let elong = d * DEG + 6.29 * Math.sin(m1) - 2.1 * Math.sin(m) + 1.27 * Math.sin(2 * d - m1) + 0.66 * Math.sin(2 * d);
    elong = wrap(elong);
    return {
      phase: elong / 360,
      illuminated: (1 - Math.cos(elong * RAD)) / 2,
      elongation: elong
    };
  }

  function moonAltAz(date, lat, lon) {
    const jd = julianDay(date);
    const eq = moonEquatorial(jd);
    const pos = altAzFromEquatorial(eq.ra, eq.dec, jd, lat, lon);
    const phase = moonPhase(date);
    return { alt: pos.alt, az: pos.az, phase: phase.phase, illuminated: phase.illuminated, elongation: phase.elongation };
  }

  function phaseOf(altDeg, hourAngleDeg) {
    if (altDeg > TWILIGHT) return 'day';
    if (altDeg < -TWILIGHT) return 'night';
    return hourAngleDeg < 0 ? 'sunrise' : 'sunset';
  }

  function skyAt(date, lat, lon) {
    const sun = sunAltAz(date, lat, lon);
    return { phase: phaseOf(sun.alt, sun.hourAngle), alt: sun.alt, az: sun.az, hourAngle: sun.hourAngle };
  }

  /* South-facing sky. East (az 90) is left of center, west (az 270) is right.
     The horizon sits HORIZON px above the bottom. Below RISE_ALT the body is hidden. */
  function project(altDeg, azDeg, width, height, topInset) {
    if (!(altDeg >= RISE_ALT) || !(width > 0) || !(height > 0)) return { visible: false, x: 0, y: 0 };
    let rel = wrap(azDeg - 180);
    if (rel > 180) rel -= 360;
    const span = 90 - RISE_ALT;
    const frac = Math.max(0, Math.min(1, (altDeg - RISE_ALT) / span));
    const dome = Math.cos(Math.max(altDeg, 0) * RAD);
    const x = width / 2 + (rel / 180) * (width / 2) * dome;
    const top = Math.max(36, (topInset || 0) + 72);
    const y = (height - HORIZON) - Math.sin(frac * Math.PI / 2) * Math.max(40, height - HORIZON - top);
    return { visible: true, x: x, y: y };
  }

  function cloudFade(alt) {
    if (alt >= 10) return 1;
    if (alt <= -3) return 0;
    return (alt + 3) / 13;
  }

  function starFade(alt) {
    if (alt >= 4) return 0;
    if (alt <= -8) return 1;
    return (4 - alt) / 12;
  }

  let mounted = false;
  let clockMs = null;
  let pref = 'auto';
  let timer = 0;
  let stars = null;
  let sunEl = null;
  let moonEl = null;
  let moonCanvas = null;
  let starKey = '';

  function nowDate() {
    return new Date(clockMs == null ? Date.now() : clockMs);
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function readStoredPref() {
    try {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null');
      const mode = raw && raw.nightMode;
      if (mode === 'auto' || mode === 'light' || mode === 'dark') return mode;
    } catch (e) { /* signed-out storage can throw */ }
    return 'auto';
  }

  function drawStars() {
    if (!stars) return;
    const w = stars.clientWidth;
    const h = stars.clientHeight;
    if (w < 2 || h < 2) return;
    const long = Math.max(w, h);
    const scale = Math.min(1, 1200 / long);
    const bw = Math.max(1, Math.round(w * scale));
    const bh = Math.max(1, Math.round(h * scale));
    const key = bw + 'x' + bh;
    if (key === starKey) return;
    starKey = key;
    stars.width = bw;
    stars.height = bh;
    const ctx = stars.getContext('2d');
    ctx.clearRect(0, 0, bw, bh);
    ctx.save();
    ctx.translate(bw * 0.5, bh * 0.46);
    ctx.rotate(-0.45);
    const band = ctx.createLinearGradient(-bw, 0, bw, 0);
    band.addColorStop(0, 'rgba(190,200,255,0)');
    band.addColorStop(0.22, 'rgba(186,198,255,0.22)');
    band.addColorStop(0.5, 'rgba(232,236,255,0.5)');
    band.addColorStop(0.78, 'rgba(186,198,255,0.22)');
    band.addColorStop(1, 'rgba(190,200,255,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-bw, -bh * 0.09, bw * 2, bh * 0.18);
    ctx.restore();
    let seed = 0x51a7c0de;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 520; i++) {
      const x = rnd() * bw;
      const y = rnd() * bh;
      const roll = rnd();
      const r = roll < 0.06 ? 2.6 : roll < 0.22 ? 1.7 : 1.15;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.72 + rnd() * 0.28).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.283185307179586);
      ctx.fill();
    }
  }

  function drawMoon(phase) {
    if (!moonCanvas) return;
    const s = 64;
    if (moonCanvas.width !== s) {
      moonCanvas.width = s;
      moonCanvas.height = s;
    }
    const ctx = moonCanvas.getContext('2d');
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 1;
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#2a3144';
    ctx.fillRect(0, 0, s, s);
    const p = ((phase % 1) + 1) % 1;
    if (p >= 0.02) {
      ctx.fillStyle = '#f3efd0';
      if (p > 0.48 && p < 0.52) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const waxing = p < 0.5;
        const gibbous = p > 0.25 && p < 0.75;
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !waxing);
        const rx = Math.max(Math.abs(Math.cos(p * 2 * Math.PI)) * r, 0.5);
        ctx.ellipse(cx, cy, rx, r, 0, Math.PI / 2, -Math.PI / 2, waxing !== gibbous);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function placeOne(el, pos, size) {
    const on = !!(pos && pos.visible);
    const was = el.classList.contains('on');
    el.classList.toggle('on', on);
    if (!on) return;
    const x = (pos.x - size / 2).toFixed(1);
    const y = (pos.y - size / 2).toFixed(1);
    const next = 'translate3d(' + x + 'px,' + y + 'px,0)';
    let snap = !was;
    const prev = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(el.style.transform || '');
    if (!snap && prev) {
      const dx = parseFloat(prev[1]) - parseFloat(x);
      const dy = parseFloat(prev[2]) - parseFloat(y);
      if (dx * dx + dy * dy > 6400) snap = true;
    }
    if (snap) {
      // Appear, and large jumps (resize, horizon), land immediately. Minute drift still eases.
      el.style.transition = 'none';
      el.style.transform = next;
      void el.offsetWidth;
      el.style.transition = '';
    } else el.style.transform = next;
  }

  function tick() {
    if (!mounted || (typeof document !== 'undefined' && document.hidden)) return;
    const date = nowDate();
    const lon = longitudeFromOffset(date.getTimezoneOffset());
    const sky = skyAt(date, LAT, lon);
    const moon = moonAltAz(date, LAT, lon);
    const html = document.documentElement;
    html.classList.toggle('sky-day', sky.phase === 'day');
    html.classList.toggle('sky-sunrise', sky.phase === 'sunrise');
    html.classList.toggle('sky-sunset', sky.phase === 'sunset');
    html.classList.toggle('sky-night', sky.phase === 'night');
    const nightUI = pref === 'dark' || (pref !== 'light' && sky.phase === 'night');
    const was = html.classList.contains('night-ui');
    html.classList.toggle('night-ui', nightUI);
    html.style.setProperty('--cloud-fade', cloudFade(sky.alt).toFixed(3));
    html.style.setProperty('--star-fade', starFade(sky.alt).toFixed(3));
    drawStars();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const view = document.getElementById('treeView');
    const top = view && view.getBoundingClientRect ? view.getBoundingClientRect().top : 0;
    placeOne(sunEl, project(sky.alt, sky.az, w, h, top), 54);
    placeOne(moonEl, project(moon.alt, moon.az, w, h, top), 46);
    drawMoon(moon.phase);
    if (was !== nightUI) {
      document.dispatchEvent(new CustomEvent('skillgrove-sky', { detail: { nightChanged: true, night: nightUI } }));
    }
  }

  function arm() {
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 60000);
  }

  const CLOUDS = [
    { w: 168, h: 52, top: '27%', left: '8%', dur: '190s', delay: '-40s' },
    { w: 112, h: 38, top: '40%', left: '30%', dur: '240s', delay: '-90s' },
    { w: 196, h: 60, top: '30%', left: '54%', dur: '210s', delay: '-20s' },
    { w: 96, h: 32, top: '46%', left: '72%', dur: '170s', delay: '-60s' }
  ];

  function mount() {
    if (mounted || !document.body) return;
    mounted = true;
    const sky = document.createElement('div');
    sky.id = 'sky';
    sky.setAttribute('aria-hidden', 'true');
    stars = document.createElement('canvas');
    stars.id = 'skyStars';
    sky.appendChild(stars);
    CLOUDS.forEach(c => {
      const node = document.createElement('div');
      node.className = 'cloud';
      node.style.width = c.w + 'px';
      node.style.height = c.h + 'px';
      node.style.setProperty('--top', c.top);
      node.style.setProperty('--left', c.left);
      node.style.setProperty('--dur', c.dur);
      node.style.setProperty('--delay', c.delay);
      sky.appendChild(node);
    });
    sunEl = document.createElement('div');
    sunEl.id = 'skySun';
    sunEl.className = 'sky-body';
    moonEl = document.createElement('div');
    moonEl.id = 'skyMoon';
    moonEl.className = 'sky-body';
    moonCanvas = document.createElement('canvas');
    moonEl.appendChild(moonCanvas);
    sky.appendChild(sunEl);
    sky.appendChild(moonEl);
    document.body.insertBefore(sky, document.body.firstChild);
    pref = readStoredPref();
    tick();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.add('sky-ready');
        starKey = '';
        drawStars();
      });
    });
    arm();
    document.addEventListener('visibilitychange', () => {
      document.documentElement.classList.toggle('sky-paused', document.hidden);
      if (document.hidden) {
        if (timer) clearInterval(timer);
        timer = 0;
        return;
      }
      tick();
      arm();
    });
    let resizeT = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => { starKey = ''; tick(); }, 250);
    });
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => tick();
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
  }

  function setPref(mode) {
    if (mode !== 'auto' && mode !== 'light' && mode !== 'dark') return pref;
    pref = mode;
    if (mounted) tick();
    return pref;
  }

  function setClock(value) {
    clockMs = value == null ? null : new Date(value).getTime();
    if (mounted) tick();
  }

  return {
    LAT: LAT,
    HORIZON: HORIZON,
    RISE_ALT: RISE_ALT,
    julianDay: julianDay,
    longitudeFromOffset: longitudeFromOffset,
    sunTimes: sunTimes,
    sunAltAz: sunAltAz,
    moonAltAz: moonAltAz,
    moonPhase: moonPhase,
    phaseOf: phaseOf,
    skyAt: skyAt,
    project: project,
    mount: mount,
    setPref: setPref,
    setClock: setClock,
    refresh: function () { if (mounted) tick(); }
  };
});
