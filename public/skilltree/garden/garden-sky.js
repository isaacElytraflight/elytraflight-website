/**
 * Preview clock and astronomical lighting derived from SkillgroveSky.
 * Live mode follows the real clock. Scrub and presets stay on this page
 * and never call SkillgroveSky.setClock, so the live tree sky is untouched.
 */

const RAD = Math.PI / 180;

/**
 * Convert solar altitude and azimuth into a Three.js Y-up direction.
 * Azimuth is degrees from north, east 90, matching SkillgroveSky.sunAltAz.
 * World axes: +X east, +Y up, -Z north.
 * @param {number} altDeg
 * @param {number} azDeg
 * @returns {{ x: number, y: number, z: number }}
 */
export function altAzToDirection(altDeg, azDeg) {
  const alt = Number(altDeg) * RAD;
  const az = Number(azDeg) * RAD;
  const cosAlt = Math.cos(alt);
  return {
    x: cosAlt * Math.sin(az),
    y: Math.sin(alt),
    z: -cosAlt * Math.cos(az)
  };
}

/**
 * Active observer: stored skilltree.sky.location.v1 when present, otherwise
 * SkillgroveSky's default (Tropic of Cancer, device-timezone longitude).
 * @param {Date} date
 * @returns {{ lat: number, lon: number, source: string }}
 */
export function currentObserver(date) {
  const sky = window.SkillgroveSky;
  if (sky && typeof sky.observer === 'function') return sky.observer(date);
  return { lat: 23.44, lon: 0, source: 'fallback' };
}

/**
 * Snapshot of sun, moon, phase, and decor for one instant and observer.
 * @param {Date} date
 * @param {{ lat: number, lon: number }} observer
 * @returns {object}
 */
export function skySnapshot(date, observer) {
  const sky = window.SkillgroveSky;
  const lat = observer.lat;
  const lon = observer.lon;
  if (!sky) {
    return {
      date: date,
      phase: 'day',
      sun: { alt: 45, az: 180 },
      moon: { alt: -20, az: 0, phase: 0, illuminated: 0 },
      decor: { clouds: true, stars: false, cloudOpacity: 0.8, starOpacity: 0 },
      ground: { line: '#2f8a42', fill: '#3eae58' }
    };
  }
  const at = sky.skyAt(date, lat, lon);
  const moon = sky.moonAltAz(date, lat, lon);
  const decor = sky.skyDecor(at.phase, at.alt);
  const ground = sky.groundTint(at.phase);
  return {
    date: date,
    phase: at.phase,
    sun: { alt: at.alt, az: at.az, hourAngle: at.hourAngle },
    moon: moon,
    decor: decor,
    ground: ground
  };
}

/**
 * Sunrise, solar noon, and sunset for the observer's civil date.
 * Noon is the midpoint of sunrise and sunset from SkillgroveSky.sunTimes.
 * @param {Date} date
 * @param {{ lat: number, lon: number }} observer
 * @returns {{ sunrise: Date, noon: Date, sunset: Date, night: Date }}
 */
export function dayPresets(date, observer) {
  const sky = window.SkillgroveSky;
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  let sunrise;
  let sunset;
  if (sky && typeof sky.sunTimes === 'function') {
    const times = sky.sunTimes(year, month, day, observer.lat, observer.lon);
    sunrise = times.sunrise;
    sunset = times.sunset;
  } else {
    sunrise = new Date(date);
    sunrise.setHours(6, 30, 0, 0);
    sunset = new Date(date);
    sunset.setHours(18, 30, 0, 0);
  }
  const noon = new Date((sunrise.getTime() + sunset.getTime()) / 2);
  const night = new Date(sunset.getTime() + 90 * 60000);
  return { sunrise: sunrise, noon: noon, sunset: sunset, night: night };
}

/**
 * Local minutes past midnight, used by the time-of-day slider.
 * @param {Date} date
 * @returns {number}
 */
export function minutesOfDay(date) {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Build a Date on the same civil day as `base` at `minutes` past midnight.
 * @param {Date} base
 * @param {number} minutes
 * @returns {Date}
 */
export function dateAtMinutes(base, minutes) {
  const next = new Date(base.getTime());
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(Number(minutes) || 0)));
  next.setHours(Math.floor(clamped / 60), clamped % 60, 0, 0);
  return next;
}

/**
 * Sky clear-color and light intensities for a snapshot. Kept here so the
 * scene module only applies numbers.
 * @param {object} snap
 * @returns {object}
 */
export function lightingFromSnapshot(snap) {
  const alt = snap.sun.alt;
  const phase = snap.phase;
  let zenith = '#4ea3ea';
  let horizon = '#c9e7ff';
  let sunIntensity = 1.15;
  let hemiIntensity = 0.55;
  let ambient = 0.28;
  if (phase === 'sunset' || phase === 'sunrise') {
    zenith = phase === 'sunset' ? '#3b4f86' : '#6a8ec4';
    horizon = phase === 'sunset' ? '#f0a15a' : '#f2c98a';
    sunIntensity = 0.55;
    hemiIntensity = 0.38;
    ambient = 0.22;
  } else if (phase === 'night') {
    zenith = '#070b18';
    horizon = '#12182a';
    sunIntensity = 0.04;
    hemiIntensity = 0.12;
    ambient = 0.1;
  } else if (alt < 20) {
    zenith = '#5aa0dc';
    horizon = '#e7f3ff';
    sunIntensity = 0.9;
  }
  const moonLit = snap.moon && snap.moon.alt > 0 ? Math.max(0.08, snap.moon.illuminated || 0) : 0;
  return {
    zenith: zenith,
    horizon: horizon,
    sunIntensity: sunIntensity,
    hemiIntensity: hemiIntensity,
    ambient: ambient,
    moonIntensity: phase === 'night' ? 0.22 * moonLit : 0.04 * moonLit,
    cloudOpacity: snap.decor.cloudOpacity,
    starOpacity: snap.decor.starOpacity,
    groundFill: snap.ground.fill
  };
}
