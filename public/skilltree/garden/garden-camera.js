/**
 * Button-driven camera fly-overs. Position and look-at interpolate with a
 * cubic ease. There is no walking avatar and no WASD controller.
 */

/**
 * Cubic ease-in-out on 0..1.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Named viewpoints around the garden. Sapling views are filled in from plot
 * positions once the scene exists.
 * @returns {Record<string, { position: number[], lookAt: number[] }>}
 */
export function defaultViewpoints() {
  return {
    overlook: { position: [3, 9.2, 26], lookAt: [7, 2.6, 1.5] },
    garden: { position: [0, 6.6, 16.4], lookAt: [0, 1.15, 3.6] },
    greenhouse: { position: [21.5, 6.2, 14.5], lookAt: [18, 1.6, 0.2] }
  };
}

/**
 * Camera rig that owns the current pose and any in-flight interpolation.
 */
export function createCameraRig(camera) {
  const views = defaultViewpoints();
  const pose = {
    position: views.overlook.position.slice(),
    lookAt: views.overlook.lookAt.slice()
  };
  let flight = null;
  let viewName = 'overlook';

  function apply() {
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
  }

  apply();

  return {
    /**
     * Register or replace a named viewpoint.
     * @param {string} name
     * @param {number[]} position
     * @param {number[]} lookAt
     */
    setView: function (name, position, lookAt) {
      views[name] = { position: position.slice(), lookAt: lookAt.slice() };
    },

    /** Current named view, or "flight" while interpolating. */
    currentView: function () {
      return flight ? 'flight' : viewName;
    },

    /** Snapshot of the live pose for tests. */
    pose: function () {
      return {
        view: flight ? 'flight' : viewName,
        position: pose.position.slice(),
        lookAt: pose.lookAt.slice(),
        flying: !!flight
      };
    },

    /**
     * Start a flight to a named view. A second call replaces the in-flight
     * target from the current pose. Reduced motion jumps immediately.
     * @param {string} name
     * @param {{ durationMs?: number, reduceMotion?: boolean, now?: number }} [opts]
     * @returns {boolean} true when a named view exists
     */
    flyTo: function (name, opts) {
      const view = views[name];
      if (!view) return false;
      const options = opts || {};
      viewName = name;
      if (options.reduceMotion) {
        flight = null;
        pose.position = view.position.slice();
        pose.lookAt = view.lookAt.slice();
        apply();
        return true;
      }
      flight = {
        fromPos: pose.position.slice(),
        fromLook: pose.lookAt.slice(),
        toPos: view.position.slice(),
        toLook: view.lookAt.slice(),
        start: options.now != null ? options.now : performance.now(),
        duration: options.durationMs != null ? options.durationMs : 1100
      };
      return true;
    },

    /**
     * Advance an active flight. Returns true while the camera is still moving.
     * @param {number} now
     * @returns {boolean}
     */
    update: function (now) {
      if (!flight) return false;
      const t = (now - flight.start) / flight.duration;
      const k = easeInOutCubic(t);
      for (let i = 0; i < 3; i++) {
        pose.position[i] = flight.fromPos[i] + (flight.toPos[i] - flight.fromPos[i]) * k;
        pose.lookAt[i] = flight.fromLook[i] + (flight.toLook[i] - flight.fromLook[i]) * k;
      }
      apply();
      if (t >= 1) {
        pose.position = flight.toPos.slice();
        pose.lookAt = flight.toLook.slice();
        flight = null;
        apply();
        return false;
      }
      return true;
    },

    /** Jump to the current named view and cancel any flight. */
    settle: function () {
      const view = views[viewName] || views.overlook;
      flight = null;
      pose.position = view.position.slice();
      pose.lookAt = view.lookAt.slice();
      apply();
    },

    /**
     * Shift an in-flight clock forward so a hidden tab does not skip the ease.
     * @param {number} deltaMs
     */
    delayFlight: function (deltaMs) {
      if (!flight || !(deltaMs > 0)) return;
      flight.start += deltaMs;
    }
  };
}
