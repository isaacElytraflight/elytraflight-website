/* Live sky: NOAA solar position (low precision, about a minute) and a compact
   lunar theory. The default observer is on the Tropic of Cancer; longitude
   comes from the device time zone. A stored latitude/longitude overrides that
   default and stays in localStorage only. No network. Works in the browser
   and in Node. */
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
  const LOCATION_KEY = 'skilltree.sky.location.v1';
  const HORIZON = 50;
  /* Grass sits this far, in world pixels, under the bottom of the lowest skill.
     It is not the screen horizon above: that line stays HORIZON px from the
     bottom so the sun and moon path does not jump when the tree pans. */
  const GROUND_GAP = 36;
  const GROUND_DEPTH = 12000;
  const RISE_ALT = -0.833;
  const TWILIGHT = 6;
  /* A crescent is lost in the sun's glare until it stands about 12° away.
     That is between the Danjon limit near 7° and a clearly visible crescent
     nearer 15°. Below this angular distance, including new moon, the moon
     is not drawn. */
  const MOON_MIN_ELONGATION = 12;
  const STAR_W = 640;
  const STAR_H = 360;
  const STAR_SEED = 232139;

  function wrap(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function wrap180(deg) {
    const w = wrap(deg);
    return w > 180 ? w - 360 : w;
  }

  function clampLat(lat) {
    if (lat == null || lat === '') return null;
    const n = Number(lat);
    if (!Number.isFinite(n)) return null;
    return Math.max(-90, Math.min(90, n));
  }

  function clampLon(lon) {
    if (lon == null || lon === '') return null;
    const n = Number(lon);
    if (!Number.isFinite(n)) return null;
    /* Keep both -180 and 180 so a map click on either edge stays on that edge. */
    let wrapped = n % 360;
    if (wrapped > 180) wrapped -= 360;
    else if (wrapped < -180) wrapped += 360;
    return wrapped;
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

  /* Default observer: Tropic of Cancer, longitude from the device time zone. */
  function defaultObserver(date) {
    const when = date || new Date();
    return {
      lat: LAT,
      lon: clampLon(longitudeFromOffset(when.getTimezoneOffset())),
      source: 'default'
    };
  }

  /* Stored coordinates, or null when unset or unreadable. Never reads progress. */
  function readStoredObserver() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = JSON.parse(localStorage.getItem(LOCATION_KEY) || 'null');
      const lat = clampLat(raw && raw.lat);
      const lon = clampLon(raw && raw.lon);
      if (lat == null || lon == null) return null;
      return { lat: lat, lon: lon, source: 'stored' };
    } catch (e) {
      return null;
    }
  }

  /* Used when localStorage cannot keep the chosen place, so the live sky still follows it. */
  let sessionObserver = null;

  /* Active observer for sky calculations. A failed save's session place wins over an older stored record. */
  function observer(date) {
    return sessionObserver || readStoredObserver() || defaultObserver(date);
  }

  /* Persist a clamped observer in localStorage and refresh the live sky. */
  function setObserver(lat, lon) {
    const nextLat = clampLat(lat);
    const nextLon = clampLon(lon);
    if (nextLat == null || nextLon == null) return observer();
    let persisted = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCATION_KEY, JSON.stringify({ lat: nextLat, lon: nextLon }));
        persisted = true;
      }
    } catch (e) { /* private mode can throw */ }
    sessionObserver = persisted ? null : { lat: nextLat, lon: nextLon, source: 'session' };
    if (mounted) tick();
    return persisted ? { lat: nextLat, lon: nextLon, source: 'stored' } : sessionObserver;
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

  /* Sun on the ecliptic, converted to right ascension and declination. */
  function sunEquatorial(date) {
    const t = julianCentury(julianDay(date));
    const lam = sunAppLong(t) * RAD;
    const eps = obliquityCorr(t) * RAD;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    return { ra: wrap(ra * DEG), dec: dec * DEG };
  }

  function hourAngleDeg(jd, lon, ra) {
    let hour = wrap(gmst(jd) + lon - ra);
    if (hour > 180) hour -= 360;
    return hour;
  }

  /* Position angle of the bright limb, from celestial north toward east. */
  function brightLimbPositionAngle(sunRa, sunDec, moonRa, moonDec) {
    const as = sunRa * RAD;
    const ds = sunDec * RAD;
    const am = moonRa * RAD;
    const dm = moonDec * RAD;
    const y = Math.cos(ds) * Math.sin(as - am);
    const x = Math.sin(ds) * Math.cos(dm) - Math.cos(ds) * Math.sin(dm) * Math.cos(as - am);
    return wrap(Math.atan2(y, x) * DEG);
  }

  /* Angle at the body between celestial north and the local zenith. */
  function parallacticAngle(hourAngle, lat, dec) {
    const hour = hourAngle * RAD;
    const phi = lat * RAD;
    const decR = dec * RAD;
    return Math.atan2(Math.sin(hour), Math.tan(phi) * Math.cos(decR) - Math.sin(decR) * Math.cos(hour)) * DEG;
  }

  function horizUnit(alt, az) {
    const al = alt * RAD;
    const azr = az * RAD;
    return {
      east: Math.cos(al) * Math.sin(azr),
      north: Math.cos(al) * Math.cos(azr),
      up: Math.sin(al)
    };
  }

  /* Local direction from the moon toward the sun, 0° at the zenith and +90° toward east.
     Uses the moon's tangent plane so a wide Sun-Moon separation stays accurate. */
  function moonSunZenithAngle(sunAlt, sunAz, moonAlt, moonAz) {
    const moon = horizUnit(moonAlt, moonAz);
    const sun = horizUnit(sunAlt, sunAz);
    const upDot = moon.up;
    let skyUp = { east: -upDot * moon.east, north: -upDot * moon.north, up: 1 - upDot * moon.up };
    const skyUpLen = Math.hypot(skyUp.east, skyUp.north, skyUp.up) || 1;
    skyUp = { east: skyUp.east / skyUpLen, north: skyUp.north / skyUpLen, up: skyUp.up / skyUpLen };
    const skyEast = {
      east: moon.north * skyUp.up - moon.up * skyUp.north,
      north: moon.up * skyUp.east - moon.east * skyUp.up,
      up: moon.east * skyUp.north - moon.north * skyUp.east
    };
    const vx = sun.east - moon.east;
    const vy = sun.north - moon.north;
    const vz = sun.up - moon.up;
    const towardUp = vx * skyUp.east + vy * skyUp.north + vz * skyUp.up;
    const towardEast = vx * skyEast.east + vy * skyEast.north + vz * skyEast.up;
    return Math.atan2(towardEast, towardUp) * DEG;
  }

  /* South-facing canvas: +x is west, +y is down. 0 rad points right. */
  function canvasAngleFromZenith(zenithAngleDeg) {
    const psi = zenithAngleDeg * RAD;
    return Math.atan2(-Math.cos(psi), -Math.sin(psi));
  }

  /* Bright-limb geometry for the observer's local sky, plus the canvas rotation
     that turns the unrotated waxing-right / waning-left disc toward the Sun. */
  function moonBrightLimb(date, lat, lon) {
    const jd = julianDay(date);
    const sunEq = sunEquatorial(date);
    const moonEq = moonEquatorial(jd);
    const sun = sunAltAz(date, lat, lon);
    const moonPos = altAzFromEquatorial(moonEq.ra, moonEq.dec, jd, lat, lon);
    const phase = moonPhase(date);
    const positionAngle = brightLimbPositionAngle(sunEq.ra, sunEq.dec, moonEq.ra, moonEq.dec);
    const parallactic = parallacticAngle(hourAngleDeg(jd, lon, moonEq.ra), lat, moonEq.dec);
    /* Local bright-limb angle: 0° toward the zenith, +90° toward east. */
    const zenithAngle = wrap180(parallactic - positionAngle);
    const skyZenithAngle = moonSunZenithAngle(sun.alt, sun.az, moonPos.alt, moonPos.az);
    const canvasAngle = canvasAngleFromZenith(zenithAngle);
    const canonical = phase.phase < 0.5 ? 0 : Math.PI;
    return {
      positionAngle: positionAngle,
      parallacticAngle: parallactic,
      zenithAngle: zenithAngle,
      skyZenithAngle: skyZenithAngle,
      canvasAngle: canvasAngle,
      rotation: canvasAngle - canonical,
      phase: phase.phase,
      sunAlt: sun.alt,
      sunAz: sun.az,
      moonAlt: moonPos.alt,
      moonAz: moonPos.az
    };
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

  /* Smallest angle between the moon and the sun, 0° at new moon and 180° at full. */
  function moonSeparation(elongationDeg) {
    const e = wrap(elongationDeg);
    return e > 180 ? 360 - e : e;
  }

  function moonShown(elongationDeg) {
    return moonSeparation(elongationDeg) >= MOON_MIN_ELONGATION;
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

  let mounted = false;
  let clockMs = null;
  let pref = 'auto';
  let timer = 0;
  let sunEl = null;
  let moonEl = null;
  let moonCanvas = null;
  let cloudsEl = null;
  let starsEl = null;
  let starsCanvas = null;
  let starsDrawn = false;
  let bgHorizonEl = null;
  let bgHorizonSvg = null;
  let bgHorizonFill = null;
  let bgHorizonStroke = null;
  let bgHorizonSize = '';
  let lastViewTop = null;
  let lastViewTopKey = '';
  let lastMoonKey = '';

  function nowDate() {
    return new Date(clockMs == null ? Date.now() : clockMs);
  }

  function readStoredPref() {
    try {
      const raw = JSON.parse(localStorage.getItem('skilltree.progress.v1') || 'null');
      const mode = raw && raw.nightMode;
      if (mode === 'auto' || mode === 'light' || mode === 'dark') return mode;
    } catch (e) { /* signed-out storage can throw */ }
    return 'auto';
  }

  // Same limb the canvas moon uses. Gibbous bows the terminator past center.
  function moonDisc(phase) {
    const p = ((phase % 1) + 1) % 1;
    const waxing = p < 0.5;
    const gibbous = p > 0.25 && p < 0.75;
    return {
      p: p,
      waxing: waxing,
      gibbous: gibbous,
      dark: p < 0.02,
      full: p > 0.48 && p < 0.52,
      rx: Math.abs(Math.cos(p * 2 * Math.PI)),
      terminatorAnticlockwise: waxing !== gibbous
    };
  }

  /* x and y are disc coordinates, -1..1, +x east (right). Outside the disc is false. */
  function moonLit(phase, x, y) {
    if (x * x + y * y > 1) return false;
    const d = moonDisc(phase);
    if (d.dark) return false;
    if (d.full) return true;
    const sign = d.terminatorAnticlockwise ? 1 : -1;
    const edge = sign * d.rx * Math.sqrt(Math.max(0, 1 - y * y));
    return d.waxing ? x >= edge : x <= edge;
  }

  function moonCoverage(phase) {
    const d = moonDisc(phase);
    if (d.dark) return { lit: 0, right: 0 };
    if (d.full) return { lit: 1, right: 0.5 };
    let n = 0;
    let lit = 0;
    let right = 0;
    const steps = 64;
    for (let iy = 0; iy < steps; iy++) {
      for (let ix = 0; ix < steps; ix++) {
        const x = (ix + 0.5) / steps * 2 - 1;
        const y = (iy + 0.5) / steps * 2 - 1;
        if (x * x + y * y > 1) continue;
        n++;
        if (!moonLit(phase, x, y)) continue;
        lit++;
        if (x >= 0) right++;
      }
    }
    return { lit: n ? lit / n : 0, right: lit ? right / lit : 0 };
  }

  /* 'lit' is the sunlit limb. By day, and through twilight, the unlit side is
     'clear' so the sky shows through. At night that side is faint earthshine.
     Under MOON_MIN_ELONGATION the whole disc stays clear: no dark circle. */
  function moonPixel(phase, x, y, daytime) {
    if (x * x + y * y > 1) return 'clear';
    if (!moonShown(phase * 360)) return 'clear';
    if (moonLit(phase, x, y)) return 'lit';
    return daytime ? 'clear' : 'earthshine';
  }

  function renderMoon(canvas, phase, daytime, rotation) {
    if (!canvas || !canvas.getContext) return;
    const s = 64;
    if (canvas.width !== s) {
      canvas.width = s;
      canvas.height = s;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cx = s / 2;
    const cy = s / 2;
    const r = s / 2 - 1;
    const turn = typeof rotation === 'number' && isFinite(rotation) ? rotation : 0;
    ctx.clearRect(0, 0, s, s);
    if (!moonShown(phase * 360)) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(turn);
    ctx.translate(-cx, -cy);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (!daytime) {
      ctx.fillStyle = 'rgba(186, 196, 214, 0.22)';
      ctx.fillRect(0, 0, s, s);
    }
    const d = moonDisc(phase);
    if (!d.dark) {
      ctx.fillStyle = '#f4f1e4';
      ctx.beginPath();
      if (d.full) {
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      } else {
        ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !d.waxing);
        ctx.ellipse(cx, cy, Math.max(d.rx * r, 0.5), r, 0, Math.PI / 2, -Math.PI / 2, d.terminatorAnticlockwise);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  /* Darker at night, warmer at sunset and sunrise. The tick writes these onto
     the root once a minute; the grass element only reads the variables. */
  function groundTint(phase) {
    if (phase === 'night') return { line: '#1e5c3e', fill: '#10281c' };
    if (phase === 'sunset') return { line: '#e0a05a', fill: '#a67c32' };
    if (phase === 'sunrise') return { line: '#e6c36a', fill: '#7ea044' };
    return { line: '#2f8a42', fill: '#3eae58' };
  }

  /* Distant land stays darker than the draggable foreground grass so the two
     bands read as separate depths. Night and lights-off share the darkest fill. */
  function bgHorizonTint(phase) {
    if (phase === 'night') return { fill: '#07140e', edge: '#0d2418' };
    if (phase === 'sunset') return { fill: '#2a3318', edge: '#1c2410' };
    if (phase === 'sunrise') return { fill: '#1e3d24', edge: '#16301c' };
    return { fill: '#1c5c32', edge: '#143f24' };
  }

  /* Ridge samples across the sky, left to right. Valleys sit on HORIZON so the
     sun and moon still rise and set at that line. Peaks rise a few pixels so
     the band reads as far hills. Future trees or extra ridges can sit on these
     points without moving the occlusion line. */
  function bgHorizonProfile(width, height) {
    const w = Math.max(1, Number(width) || 0);
    const h = Math.max(1, Number(height) || 0);
    const base = h - HORIZON;
    const samples = [
      [0, 0], [0.08, 5], [0.16, 1], [0.27, 8], [0.39, 2],
      [0.50, 6], [0.62, 1], [0.74, 9], [0.85, 3], [0.93, 6], [1, 0]
    ];
    return samples.map(function (sample) {
      return { x: sample[0] * w, y: base - sample[1] };
    });
  }

  /* Closed fill from the ridge down to the bottom of the sky. */
  function bgHorizonRidge(width, height) {
    const pts = bgHorizonProfile(width, height);
    const h = Math.max(1, Number(height) || 0);
    let d = 'M' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      d += ' L' + pts[i].x.toFixed(1) + ' ' + pts[i].y.toFixed(1);
    }
    d += ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + h.toFixed(1);
    d += ' L' + pts[0].x.toFixed(1) + ' ' + h.toFixed(1) + ' Z';
    return d;
  }

  /* Open stroke along the ridge only, so the distant skyline stays readable. */
  function bgHorizonEdge(width, height) {
    const pts = bgHorizonProfile(width, height);
    let d = 'M' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      d += ' L' + pts[i].x.toFixed(1) + ' ' + pts[i].y.toFixed(1);
    }
    return d;
  }

  /* Bottom edge of the lowest skill. Tile height is the fallback when a node
     has no h. Returns null when there is nothing to sit under. */
  function lowestSkillBottom(nodes, tileH) {
    let low = null;
    const fallback = tileH > 0 ? tileH : 0;
    if (!nodes) return null;
    for (const key in nodes) {
      const n = nodes[key];
      if (!n || typeof n.y !== 'number' || !isFinite(n.y)) continue;
      const h = typeof n.h === 'number' && isFinite(n.h) ? n.h : fallback;
      const bottom = n.y + h;
      if (low == null || bottom > low) low = bottom;
    }
    return low;
  }

  function groundWorldY(lowestBottom) {
    return lowestBottom + GROUND_GAP;
  }

  /* The live camera is translate(pan) then scale, so a world y lands on
     screen at panY + worldY * scale. */
  function groundScreenY(worldY, panY, scale) {
    return panY + worldY * scale;
  }

  function groundBox(nodes, tileW, tileH) {
    const bottom = lowestSkillBottom(nodes, tileH);
    if (bottom == null) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    const wide = tileW > 0 ? tileW : 0;
    for (const key in nodes) {
      const n = nodes[key];
      if (!n || typeof n.x !== 'number' || !isFinite(n.x)) continue;
      const w = typeof n.w === 'number' && isFinite(n.w) ? n.w : wide;
      if (n.x < minX) minX = n.x;
      if (n.x + w > maxX) maxX = n.x + w;
    }
    if (!isFinite(minX)) { minX = 0; maxX = wide; }
    const pad = 2400;
    return {
      top: groundWorldY(bottom),
      left: minX - pad,
      width: (maxX - minX) + pad * 2,
      height: GROUND_DEPTH
    };
  }

  /* Daytime clouds fade as the sun nears the horizon, then through sunset.
     Stars do the opposite and reach full strength only at night. */
  function skyDecor(phase, alt) {
    let cloudOpacity = 0;
    let starOpacity = 0;
    if (phase === 'day') cloudOpacity = 0.34 + 0.66 * clamp01((alt - TWILIGHT) / 24);
    else if (phase === 'sunrise' || phase === 'sunset') cloudOpacity = clamp01((alt + TWILIGHT) / (TWILIGHT * 2)) * 0.34;
    if (phase === 'night') starOpacity = 0.8;
    else if (phase === 'sunrise' || phase === 'sunset') starOpacity = clamp01((TWILIGHT - alt) / (TWILIGHT * 2)) * 0.8;
    return {
      clouds: cloudOpacity > 0.02,
      stars: starOpacity > 0.02,
      cloudOpacity: cloudOpacity,
      starOpacity: starOpacity
    };
  }

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* One static draw. The seed is fixed so the field does not reshuffle.
     The band is dimmer than the stars, and the stars stay dimmer than the tree. */
  function paintStars(canvas) {
    if (!canvas || !canvas.getContext) return;
    canvas.width = STAR_W;
    canvas.height = STAR_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, STAR_W, STAR_H);
    ctx.save();
    ctx.translate(STAR_W * 0.5, STAR_H * 0.46);
    ctx.rotate(-0.62);
    const haze = ctx.createLinearGradient(0, -130, 0, 130);
    haze.addColorStop(0, 'rgba(150,166,220,0)');
    haze.addColorStop(0.5, 'rgba(186,198,240,0.10)');
    haze.addColorStop(1, 'rgba(150,166,220,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(-STAR_W, -130, STAR_W * 2, 260);
    const band = ctx.createLinearGradient(0, -70, 0, 70);
    band.addColorStop(0, 'rgba(176,188,235,0)');
    band.addColorStop(0.42, 'rgba(198,208,245,0.12)');
    band.addColorStop(0.5, 'rgba(226,230,255,0.30)');
    band.addColorStop(0.58, 'rgba(198,208,245,0.12)');
    band.addColorStop(1, 'rgba(176,188,235,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-STAR_W, -70, STAR_W * 2, 140);
    ctx.restore();
    const rnd = makeRng(STAR_SEED);
    for (let i = 0; i < 280; i++) {
      const x = rnd() * STAR_W;
      const y = rnd() * STAR_H;
      const bright = rnd() < 0.08;
      const radius = bright ? 1.15 : 0.55;
      const alpha = bright ? 0.42 + rnd() * 0.22 : 0.16 + rnd() * 0.28;
      ctx.fillStyle = 'rgba(255,255,255,' + alpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function placeOne(el, pos, size) {
    const on = !!(pos && pos.visible);
    const was = el.classList.contains('on');
    if (was !== on) el.classList.toggle('on', on);
    if (!on) return;
    const x = (pos.x - size / 2).toFixed(1);
    const y = (pos.y - size / 2).toFixed(1);
    const next = 'translate3d(' + x + 'px,' + y + 'px,0)';
    if (el.style.transform === next) return;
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

  /* Dedicated SVG host for the distant horizon. The empty details group is
     the hook for later silhouettes such as trees; this pass only draws the ridge. */
  function buildBgHorizon() {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    bgHorizonEl = document.createElement('div');
    bgHorizonEl.id = 'skyBgHorizon';
    bgHorizonEl.setAttribute('aria-hidden', 'true');
    bgHorizonSvg = document.createElementNS(SVG_NS, 'svg');
    bgHorizonSvg.setAttribute('preserveAspectRatio', 'none');
    bgHorizonSvg.setAttribute('focusable', 'false');
    bgHorizonFill = document.createElementNS(SVG_NS, 'path');
    bgHorizonFill.setAttribute('class', 'sky-bg-ridge');
    bgHorizonStroke = document.createElementNS(SVG_NS, 'path');
    bgHorizonStroke.setAttribute('class', 'sky-bg-ridge-edge');
    const details = document.createElementNS(SVG_NS, 'g');
    details.setAttribute('class', 'sky-bg-details');
    bgHorizonSvg.appendChild(bgHorizonFill);
    bgHorizonSvg.appendChild(bgHorizonStroke);
    bgHorizonSvg.appendChild(details);
    bgHorizonEl.appendChild(bgHorizonSvg);
    return bgHorizonEl;
  }

  /* Keep the distant ridge locked to the viewport sky horizon. A second call
     with the same size leaves the path alone. Pan and zoom never move it. */
  function placeBgHorizon() {
    if (!bgHorizonEl || !bgHorizonSvg || !bgHorizonFill || !bgHorizonStroke) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!(w > 0) || !(h > 0)) return;
    const key = w + 'x' + h;
    const horizonY = String(h - HORIZON);
    if (bgHorizonEl.dataset.horizonY !== horizonY) bgHorizonEl.dataset.horizonY = horizonY;
    if (key === bgHorizonSize) return;
    bgHorizonSize = key;
    bgHorizonSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    bgHorizonSvg.setAttribute('width', String(w));
    bgHorizonSvg.setAttribute('height', String(h));
    bgHorizonFill.setAttribute('d', bgHorizonRidge(w, h));
    bgHorizonStroke.setAttribute('d', bgHorizonEdge(w, h));
  }

  function tick() {
    if (!mounted || (typeof document !== 'undefined' && document.hidden)) return;
    const date = nowDate();
    const place = observer(date);
    const sky = skyAt(date, place.lat, place.lon);
    const moon = moonAltAz(date, place.lat, place.lon);
    const limb = moonBrightLimb(date, place.lat, place.lon);
    const html = document.documentElement;
    if (html.classList.contains('sky-day') !== (sky.phase === 'day')) html.classList.toggle('sky-day', sky.phase === 'day');
    if (html.classList.contains('sky-sunrise') !== (sky.phase === 'sunrise')) html.classList.toggle('sky-sunrise', sky.phase === 'sunrise');
    if (html.classList.contains('sky-sunset') !== (sky.phase === 'sunset')) html.classList.toggle('sky-sunset', sky.phase === 'sunset');
    if (html.classList.contains('sky-night') !== (sky.phase === 'night')) html.classList.toggle('sky-night', sky.phase === 'night');
    const nightUI = pref === 'dark' || (pref !== 'light' && sky.phase === 'night');
    const was = html.classList.contains('night-ui');
    if (was !== nightUI) html.classList.toggle('night-ui', nightUI);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const view = document.getElementById('treeView');
    const topKey = w + 'x' + h + ':' + (view ? '1' : '0');
    let top = 0;
    if (view && view.getBoundingClientRect) {
      if (lastViewTopKey === topKey && lastViewTop != null) top = lastViewTop;
      else {
        top = view.getBoundingClientRect().top;
        lastViewTop = top;
        lastViewTopKey = topKey;
      }
    } else {
      lastViewTop = 0;
      lastViewTopKey = topKey;
    }
    placeOne(sunEl, project(sky.alt, sky.az, w, h, top), 54);
    const moonPos = project(moon.alt, moon.az, w, h, top);
    const showMoon = moonShown(moon.elongation) && moonPos.visible;
    if (showMoon) {
      placeOne(moonEl, moonPos, 46);
      const rotation = limb.rotation.toFixed(4);
      const zenith = limb.zenithAngle.toFixed(2);
      if (moonEl.dataset.limbRotation !== rotation) moonEl.dataset.limbRotation = rotation;
      if (moonEl.dataset.limbZenith !== zenith) moonEl.dataset.limbZenith = zenith;
      /* Twilight still has a bright sky, so the unlit limb stays clear until night. */
      const moonKey = moon.phase.toFixed(4) + '|' + (sky.phase !== 'night' ? '1' : '0') + '|' + rotation;
      if (moonKey !== lastMoonKey) {
        renderMoon(moonCanvas, moon.phase, sky.phase !== 'night', limb.rotation);
        lastMoonKey = moonKey;
      }
    } else {
      placeOne(moonEl, { visible: false }, 46);
      if (moonEl.dataset.limbRotation) moonEl.dataset.limbRotation = '';
      if (moonEl.dataset.limbZenith) moonEl.dataset.limbZenith = '';
      if (lastMoonKey && moonCanvas && moonCanvas.getContext) {
        const ctx = moonCanvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, moonCanvas.width || 0, moonCanvas.height || 0);
      }
      lastMoonKey = '';
    }
    const decor = skyDecor(sky.phase, sky.alt);
    const tint = groundTint(sky.phase);
    const distant = bgHorizonTint(nightUI ? 'night' : sky.phase);
    if (html.style && typeof html.style.setProperty === 'function') {
      if (html.style.getPropertyValue('--ground-line') !== tint.line) html.style.setProperty('--ground-line', tint.line);
      if (html.style.getPropertyValue('--ground') !== tint.fill) html.style.setProperty('--ground', tint.fill);
      if (html.style.getPropertyValue('--bg-horizon') !== distant.fill) html.style.setProperty('--bg-horizon', distant.fill);
      if (html.style.getPropertyValue('--bg-horizon-edge') !== distant.edge) html.style.setProperty('--bg-horizon-edge', distant.edge);
    }
    placeBgHorizon();
    const cloudOpacity = decor.cloudOpacity.toFixed(3);
    const starOpacity = decor.starOpacity.toFixed(3);
    if (cloudsEl && cloudsEl.style.opacity !== cloudOpacity) cloudsEl.style.opacity = cloudOpacity;
    if (starsEl && starsEl.style.opacity !== starOpacity) starsEl.style.opacity = starOpacity;
    if (!starsDrawn && starsCanvas) {
      paintStars(starsCanvas);
      starsDrawn = true;
    }
    if (was !== nightUI) {
      document.dispatchEvent(new CustomEvent('skillgrove-sky', { detail: { nightChanged: true, night: nightUI } }));
    }
  }

  function arm() {
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 60000);
  }

  function mount() {
    if (mounted || !document.body) return;
    mounted = true;
    const sky = document.createElement('div');
    sky.id = 'sky';
    sky.setAttribute('aria-hidden', 'true');
    cloudsEl = document.createElement('div');
    cloudsEl.id = 'skyClouds';
    for (let i = 1; i <= 5; i++) {
      const cloud = document.createElement('span');
      cloud.className = 'cloud c' + i;
      cloudsEl.appendChild(cloud);
    }
    starsEl = document.createElement('div');
    starsEl.id = 'skyStars';
    starsCanvas = document.createElement('canvas');
    starsEl.appendChild(starsCanvas);
    sunEl = document.createElement('div');
    sunEl.id = 'skySun';
    sunEl.className = 'sky-body';
    moonEl = document.createElement('div');
    moonEl.id = 'skyMoon';
    moonEl.className = 'sky-body';
    moonCanvas = document.createElement('canvas');
    moonEl.appendChild(moonCanvas);
    sky.appendChild(starsEl);
    sky.appendChild(cloudsEl);
    sky.appendChild(sunEl);
    sky.appendChild(moonEl);
    sky.appendChild(buildBgHorizon());
    document.body.insertBefore(sky, document.body.firstChild);
    paintStars(starsCanvas);
    starsDrawn = true;
    pref = readStoredPref();
    tick();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.documentElement.classList.add('sky-ready');
        });
      });
    }
    arm();
    document.addEventListener('visibilitychange', () => {
      document.documentElement.classList.toggle('sky-paused', !!document.hidden);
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
      resizeT = setTimeout(tick, 250);
    });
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
    LOCATION_KEY: LOCATION_KEY,
    HORIZON: HORIZON,
    GROUND_GAP: GROUND_GAP,
    RISE_ALT: RISE_ALT,
    MOON_MIN_ELONGATION: MOON_MIN_ELONGATION,
    julianDay: julianDay,
    longitudeFromOffset: longitudeFromOffset,
    clampLat: clampLat,
    clampLon: clampLon,
    defaultObserver: defaultObserver,
    observer: observer,
    setObserver: setObserver,
    sunTimes: sunTimes,
    sunAltAz: sunAltAz,
    sunEquatorial: sunEquatorial,
    moonAltAz: moonAltAz,
    moonPhase: moonPhase,
    moonBrightLimb: moonBrightLimb,
    brightLimbPositionAngle: brightLimbPositionAngle,
    parallacticAngle: parallacticAngle,
    moonSunZenithAngle: moonSunZenithAngle,
    moonSeparation: moonSeparation,
    moonShown: moonShown,
    moonPixel: moonPixel,
    moonCoverage: moonCoverage,
    renderMoon: renderMoon,
    skyDecor: skyDecor,
    groundTint: groundTint,
    bgHorizonTint: bgHorizonTint,
    bgHorizonProfile: bgHorizonProfile,
    bgHorizonRidge: bgHorizonRidge,
    bgHorizonEdge: bgHorizonEdge,
    lowestSkillBottom: lowestSkillBottom,
    groundWorldY: groundWorldY,
    groundScreenY: groundScreenY,
    groundBox: groundBox,
    paintStars: paintStars,
    phaseOf: phaseOf,
    skyAt: skyAt,
    project: project,
    mount: mount,
    setPref: setPref,
    setClock: setClock,
    refresh: function () { if (mounted) tick(); }
  };
});
